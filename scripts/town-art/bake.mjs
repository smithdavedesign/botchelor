/**
 * The bake: the town's code-drawn art (scripts/town-art/art.mjs) turned into the two pictures the game loads and the
 * manifest that says what is in them (docs/town-art.md).
 *
 *   ground-<hash>.png   the whole ground in one picture, 16 art pixels a tile, the sea left empty
 *   atlas-<hash>.png    every other picture on one sheet, laid out by scripts/town-art/atlas.mjs
 *
 * Pure: it writes nothing and reads no clock, so the same art gives the same manifest on every machine.
 * tests/town-art.test.ts runs it, writes what it returns when asked (`npm run town:art`) and pins it otherwise.
 */
import { createHash } from "node:crypto";
import { crc32, deflateSync } from "node:zlib";
import { drawGround, drawRoomGround, drawSprites } from "./art.mjs";
import { packAtlas } from "./atlas.mjs";

/** One ground tile's side in art pixels. The game shows each art pixel as three of the world's (lib/town-walk.ts TILE = 48). */
export const TILE = 16;

/** A sprite's name: lower-case words joined by dots, underscores or hyphens. It is also a file name in previews. */
const NAME = /^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/;

const isPicture = (p) => p != null && Number.isInteger(p.w) && Number.isInteger(p.h) && p.w > 0 && p.h > 0 && ArrayBuffer.isView(p.data) && p.data.length === p.w * p.h * 4;
/** Whether anything at all is drawn on a picture: an empty one would be an invisible building that passes every other check. */
const isDrawnOn = (p) => p.data.some((v, i) => i % 4 === 3 && v > 0);

/**
 * The fingerprint of a picture: the sha256 of its size and its RGBA pixels, as hex. Of the pixels, never of a PNG's
 * bytes: two machines can pack the same picture into different bytes. Its first ten letters go in the file's name.
 */
export function pixelHash(w, h, rgba) {
  if (rgba.length !== w * h * 4) throw new Error(`town art: ${w} by ${h} needs ${w * h * 4} bytes of RGBA, got ${rgba.length}`);
  return createHash("sha256").update(`${w}x${h}\n`).update(rgba).digest("hex");
}

/** A picture's pixels as plain RGBA, every empty pixel truly empty: colour left under a zero alpha shows nowhere, but it would change the fingerprint. */
function pixelsOf(pix) {
  const out = new Uint8Array(pix.data);
  for (let i = 3; i < out.length; i += 4) if (!out[i]) out[i - 3] = out[i - 2] = out[i - 1] = 0;
  return out;
}

function chunk(type, body) {
  const out = Buffer.alloc(body.length + 12);
  out.writeUInt32BE(body.length, 0);
  out.write(type, 4, "latin1");
  out.set(body, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + body.length)), 8 + body.length);
  return out;
}

/**
 * RGBA pixels as a PNG, every pixel kept exactly. Pixel art has few colours, so a picture with 256 or fewer is written
 * with a palette: one byte a pixel instead of four before it is squeezed, which halves the stand-in ground's download.
 * One with more colours is written in full colour.
 */
export function encodePng(w, h, rgba) {
  if (rgba.length !== w * h * 4) throw new Error(`town art: ${w} by ${h} needs ${w * h * 4} bytes of RGBA, got ${rgba.length}`);
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0);
  head.writeUInt32BE(h, 4);
  head[8] = 8;
  // The palette in the order its colours first appear, so the same pixels always give the same file on one machine.
  const palette = new Map();
  let rows = Buffer.alloc((w + 1) * h);
  for (let i = 0; i < w * h && palette.size <= 256; i++) {
    const colour = ((rgba[i * 4] << 24) | (rgba[i * 4 + 1] << 16) | (rgba[i * 4 + 2] << 8) | rgba[i * 4 + 3]) >>> 0;
    let n = palette.get(colour);
    if (n === undefined) palette.set(colour, (n = palette.size));
    // Each row starts with a zero byte: "these bytes are the pixels as they are".
    rows[Math.floor(i / w) * (w + 1) + 1 + (i % w)] = n;
  }
  const parts = [];
  if (palette.size <= 256) {
    head[9] = 3;
    const colours = [...palette.keys()];
    const rgb = Buffer.alloc(colours.length * 3);
    const alpha = Buffer.alloc(colours.length);
    colours.forEach((c, n) => {
      rgb.writeUIntBE(c >>> 8, n * 3, 3);
      alpha[n] = c & 255;
    });
    // Alphas are listed up to the last colour that is not solid; the rest are solid by default.
    let seeThrough = colours.length;
    while (seeThrough && alpha[seeThrough - 1] === 255) seeThrough--;
    parts.push(chunk("PLTE", rgb));
    if (seeThrough) parts.push(chunk("tRNS", alpha.subarray(0, seeThrough)));
  } else {
    head[9] = 6;
    rows = Buffer.alloc((w * 4 + 1) * h);
    for (let y = 0; y < h; y++) rows.set(rgba.subarray(y * w * 4, (y + 1) * w * 4), y * (w * 4 + 1) + 1);
  }
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", head), ...parts, chunk("IDAT", deflateSync(rows, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

/** How far outside its picture a sprite's anchor may lie: a tile and a half. */
const ANCHOR_OUT = 24;
/** A colour as the page and the light read it: "#rrggbb". */
const COLOUR = /^#[0-9a-f]{6}$/i;
/** Throws, saying what to fix, when a sprite breaks the contract (docs/town-art.md): its name, its picture, its anchor, its lights, its sign board. */
export function checkSprite(sprite) {
  const name = sprite?.name;
  if (typeof name !== "string" || !NAME.test(name)) throw new Error(`town art: a sprite's name is lower-case words joined by dots, like "b.retro_arcade" or "ui.ring.0" (got ${JSON.stringify(name)})`);
  if (name.endsWith(".lights")) throw new Error(`town art: "${name}": a name ending ".lights" is kept for a sprite's own lights layer (hand it back as that sprite's \`lights\`)`);
  const { pix, anchor, lights, sign, spill } = sprite;
  if (!isPicture(pix)) throw new Error(`town art: "${name}": pix must be a Pix of at least one pixel`);
  // Below zero when the picture is smaller than the ground it stands on (a bench on two tiles), but never by much.
  if (!(Array.isArray(anchor) && anchor.length === 2 && anchor.every(Number.isInteger) && anchor[0] >= -ANCHOR_OUT && anchor[1] >= -ANCHOR_OUT && anchor[0] <= pix.w && anchor[1] <= pix.h)) {
    throw new Error(`town art: "${name}": anchor must be two whole numbers on its ${pix.w} by ${pix.h} picture, or at most ${ANCHOR_OUT} pixels above or left of it (got ${JSON.stringify(anchor)})`);
  }
  if (lights != null && !(isPicture(lights) && lights.w === pix.w && lights.h === pix.h)) throw new Error(`town art: "${name}": lights must be a Pix the same size as the picture, ${pix.w} by ${pix.h}`);
  if (!isDrawnOn(pix)) throw new Error(`town art: "${name}": the picture is empty: nothing is drawn on it`);
  if (lights != null && !isDrawnOn(lights)) throw new Error(`town art: "${name}": its lights are empty: draw what shines at night, or hand back no lights`);
  if (sign != null) {
    const box = [sign.x, sign.y, sign.w, sign.h];
    if (!box.every(Number.isInteger) || sign.x < 0 || sign.y < 0 || sign.w < 1 || sign.h < 1 || sign.x + sign.w > pix.w || sign.y + sign.h > pix.h) {
      throw new Error(`town art: "${name}": its sign board must be a box of whole pixels inside the ${pix.w} by ${pix.h} picture (got ${JSON.stringify(sign)})`);
    }
    if (!COLOUR.test(sign.ink ?? "")) throw new Error(`town art: "${name}": its sign needs the colour its words are written in, like "#2a1a2b" (got ${JSON.stringify(sign.ink)})`);
  }
  if (spill != null && !(lights && COLOUR.test(spill))) throw new Error(`town art: "${name}": a spill is the colour its lights throw on the ground, like "#ff5fa8", on a picture that has lights (got ${JSON.stringify(spill)})`);
}

/**
 * Bake the town's art for a world (lib/town-world.ts `buildWorld`) and the rooms you walk into (lib/town-rooms.ts):
 * the manifest and the PNG files by name. `art` is the module that draws; a test hands in its own to try the rules.
 */
export function bake(world, art = { drawGround, drawSprites, drawRoomGround }, rooms = []) {
  const width = world.cols * TILE;
  const height = world.rows * TILE;
  const ground = art.drawGround(world);
  if (!isPicture(ground) || ground.w !== width || ground.h !== height) throw new Error(`town art: the ground must be ${width} by ${height} (${TILE} pixels a tile), got ${ground?.w} by ${ground?.h}`);

  // Every sprite, and each one's lights as a picture of its own with the same anchor, in name order.
  const pictures = [];
  const boards = [];
  const glows = [];
  for (const sprite of art.drawSprites(world)) {
    checkSprite(sprite);
    if (sprite.sign) boards.push([sprite.name, [sprite.sign.x, sprite.sign.y, sprite.sign.w, sprite.sign.h, sprite.sign.ink.toLowerCase()]]);
    if (sprite.spill) glows.push([sprite.name, sprite.spill.toLowerCase()]);
    pictures.push({ name: sprite.name, pix: sprite.pix, anchor: sprite.anchor });
    if (sprite.lights) pictures.push({ name: `${sprite.name}.lights`, pix: sprite.lights, anchor: sprite.anchor });
  }
  pictures.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  const byName = (list) => Object.fromEntries(list.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  const layout = packAtlas(pictures.map(({ name, pix }) => ({ name, w: pix.w, h: pix.h })));
  const sheet = new Uint8Array(layout.w * layout.h * 4);
  /** @type {Record<string, [number, number, number, number, number, number]>} */
  const frames = {};
  for (const { name, pix, anchor } of pictures) {
    const [x, y] = layout.at[name];
    const from = pixelsOf(pix);
    for (let row = 0; row < pix.h; row++) sheet.set(from.subarray(row * pix.w * 4, (row + 1) * pix.w * 4), ((y + row) * layout.w + x) * 4);
    // Adding 0 turns a minus zero (an anchor worked out as [-dx, ...] at dx = 0) into a plain one: JSON writes both as 0,
    // so the manifest would never again equal its own file.
    frames[name] = [x, y, pix.w, pix.h, anchor[0] + 0, anchor[1] + 0];
  }

  // A file's name carries its pixels' fingerprint: new art is a new address, so each file can be kept for a year
  // (next.config.ts). Never a "?v=" instead: this site's CDN skips its cache for any address with a query.
  /** @type {Record<string, Buffer>} */
  const files = {};
  const image = (kind, w, h, rgba) => {
    const hash = pixelHash(w, h, rgba);
    const file = `${kind}-${hash.slice(0, 10)}.png`;
    files[file] = encodePng(w, h, rgba);
    return { file, w, h, hash };
  };
  /** @type {Record<string, [number, number, number, number, string]>} */
  const signs = byName(boards);
  /** @type {Record<string, string>} */
  const spills = byName(glows);
  const manifest = { tile: TILE, ground: image("ground", width, height, pixelsOf(ground)), atlas: image("atlas", layout.w, layout.h, sheet), frames, signs, spills };
  // Each room you walk into has a ground of its own; what stands in it is on the atlas with everything else.
  if (rooms.length) {
    manifest.rooms = {};
    for (const room of rooms) {
      const floor = art.drawRoomGround(room);
      if (!isPicture(floor) || floor.w !== room.cols * TILE || floor.h !== room.rows * TILE) throw new Error(`town art: room ${room.id}'s ground must be ${room.cols * TILE} by ${room.rows * TILE}, got ${floor?.w} by ${floor?.h}`);
      manifest.rooms[room.id] = image(`room-${room.id}`, floor.w, floor.h, pixelsOf(floor));
    }
  }
  return { manifest, files };
}
