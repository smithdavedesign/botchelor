import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { beforeAll, describe, expect, it } from "vitest";
import type { TownPhase } from "@/lib/town-map";
import { isLamp } from "@/lib/town-light";
import { hslHex, worldLight } from "@/lib/town-scene-plan";
import { ROOM_IDS, buildRoom } from "@/lib/town-rooms";
import { ANIMATED, thingsOn } from "@/lib/town-things";
import { buildWorld, type World } from "@/lib/town-world";
import { drawGround, drawRoomGround, drawSprites, type TownSprite } from "../scripts/town-art/art.mjs";
import { packAtlas } from "../scripts/town-art/atlas.mjs";
import { bake, encodePng, pixelHash } from "../scripts/town-art/bake.mjs";
import { faults } from "../scripts/town-art/closeup.mjs";
import { HOURS } from "../scripts/town-art/compose.mjs";
import { isTree, shadeOf } from "../scripts/town-art/ground/plan.mjs";
import { Pix, decodePNG, icos, isin, rgba, wave } from "../scripts/town-art/pix.mjs";

// The walkable town's pictures are drawn by code and baked to the files the game loads (docs/town-art.md). The art is
// scripts/town-art/art.mjs and the files it gathers, drawn with scripts/town-art/pix.mjs for the map lib/town-world.ts
// builds, laid out by scripts/town-art/atlas.mjs and baked by scripts/town-art/bake.mjs. `npm run town:art` bakes again
// and rewrites public/town/art/*.png, lib/town-art.json and scripts/town-art/world.sample.json (the map the previews
// draw for); without it this file pins the pictures and the manifest, the way `npm run sdk:types` and tests/sdk.test.ts
// pin the SDK's types. Change the art and bake again, never a PNG by hand.
//
// `npm run gate` runs this file when a path or a folder written in it changes, so everything that shapes the pictures is
// named here, and a test below fails when something is missing: the art, scripts/town-art/**, and the map's own sources,
// lib/town-walk.ts, lib/town-map.ts, lib/town-scene-plan.ts, lib/social/world.ts; and lib/town-light.ts, which says what
// a lamp is to the ground's painters and lights the previews; and lib/town-rooms.ts, the rooms you walk into, whose
// grounds are baked beside the town's.
const ART_DIR = "public/town/art";
const MANIFEST = "lib/town-art.json";
const SAMPLE = "scripts/town-art/world.sample.json";
const STALE = "the town's art is stale: run npm run town:art";

// The map the art is drawn for. Every building is on it, Bot Island's villa too, because each needs its picture. The
// ground's letters are the town's without the villa: it stands only while that show runs, and the game lays this one
// ground all year, so its plot is painted as the grass that is there when it isn't.
const map: World = { ...buildWorld({ villa: true }), grid: buildWorld().grid };
/** What stands where, back to front: the list the game's scene draws. */
const things = thingsOn(map, map.buildings);
/** The map with what stands on it: the art reads where things are, to shade the ground under them and face one another. */
const world = { ...map, things };
// Kept, so the tests can look for these very pictures in the atlas.
const sprites = drawSprites(world);
/** The rooms you walk into: each has a ground of its own, and what stands in it is on the atlas. */
const rooms = ROOM_IDS.map(buildRoom);
const { manifest, files } = bake(world, { drawGround, drawSprites: () => sprites, drawRoomGround }, rooms);
/** Every file the manifest names: the town's ground, the atlas and each room's ground. */
const images = [manifest.ground, manifest.atlas, ...Object.values(manifest.rooms ?? {})];

/** A PNG's pixels as RGBA, whatever wrote it. Pixels are what is compared, never a PNG's bytes: encoders differ between machines. */
async function pixels(png: Buffer): Promise<{ w: number; h: number; rgba: Buffer }> {
  const { data, info } = await sharp(png).ensureAlpha().toColourspace("srgb").raw().toBuffer({ resolveWithObject: true });
  expect(info.channels).toBe(4);
  return { w: info.width, h: info.height, rgba: data };
}
const committed = (image: { file: string }) => pixels(readFileSync(join(ART_DIR, image.file)));

/** The map and what stands on it as JSON a person can read and a diff can follow: a line for each row of tiles, each building, each thing. */
const sampleJson = (w: World): string =>
  `{\n${Object.entries({ ...w, things })
    .map(([key, value]) => `  ${JSON.stringify(key)}: ${Array.isArray(value) ? `[\n${value.map((v) => `    ${JSON.stringify(v)}`).join(",\n")}\n  ]` : JSON.stringify(value)}`)
    .join(",\n")}\n}\n`;

beforeAll(async () => {
  if (process.env.TOWN_ART !== "1") return;
  mkdirSync(ART_DIR, { recursive: true });
  for (const f of readdirSync(ART_DIR)) if (f.endsWith(".png") && !(f in files)) rmSync(join(ART_DIR, f));
  for (const image of images) {
    const path = join(ART_DIR, image.file);
    // A file already there with these very pixels stays as it is: another machine packs the same picture into other
    // bytes, and writing it again would only change the history, not the art.
    const same = existsSync(path) && (await pixels(readFileSync(path)).then((p) => pixelHash(p.w, p.h, p.rgba) === image.hash, () => false));
    if (!same) writeFileSync(path, files[image.file]);
  }
  writeFileSync(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`);
  writeFileSync(SAMPLE, sampleJson(world));
});

/** What the scene asks for by name besides what stands on the map (app/town/TownWorldScene.ts). */
const MARKS = [
  ...["water.0", "water.1", "water.2", "water.3"],
  ...["ui.ring.0", "ui.ring.1", "ui.goal", "ui.shadow", "ui.you.0", "ui.you.1", "ui.talk.0", "ui.talk.1", "ui.news", "ui.date"],
  ...["fx.rain", "fx.leaf.0", "fx.leaf.1", "fx.leaf.2", "fx.gull.0", "fx.gull.1", "fx.fog.0", "fx.fog.1", "fx.glow"],
];
/**
 * The ground each picture stands on, in tiles: what lib/town-things.ts deals out, every other frame of what moves, and
 * each kind of lamp lit, which the scene asks for as the lamp's own name and ".lit" (lib/town-light.ts isLamp).
 */
const FOOTPRINTS = new Map(things.map(({ name, w, h }) => [name, { w, h }]));
for (const [first, frames] of Object.entries(ANIMATED)) for (const name of frames) FOOTPRINTS.set(name, FOOTPRINTS.get(first)!);
for (const [name, on] of [...FOOTPRINTS]) if (isLamp(name)) FOOTPRINTS.set(`${name}.lit`, on);
// What stands in the rooms, on the floor their plans give it. The doorway is painted into a room's ground.
for (const room of rooms) for (const { kind, w, h } of room.decor) if (kind !== "doorway") FOOTPRINTS.set(kind, { w, h });
const BUILDINGS = [...FOOTPRINTS.keys()].filter((name) => name.startsWith("b."));

describe("the town's baked art", () => {
  it("is what the code draws today: the manifest and the two pictures it names", async () => {
    // The sample map only has to be there for the previews. It is rewritten with every bake but not compared: a change
    // to the map that no picture shows (where people stand, say) should not ask for a new bake.
    for (const path of [MANIFEST, SAMPLE, ART_DIR]) expect(existsSync(path), `${path}: ${STALE}`).toBe(true);
    expect(JSON.parse(readFileSync(MANIFEST, "utf8")), STALE).toEqual(manifest);
    // The two files the manifest names, and no other picture beside them.
    expect(readdirSync(ART_DIR).filter((f) => f.endsWith(".png")).sort(), STALE).toEqual(images.map((image) => image.file).sort());
    expect(Object.keys(manifest.rooms ?? {})).toEqual(ROOM_IDS);
    for (const image of images) {
      const kind = image === manifest.ground ? "ground" : image === manifest.atlas ? "atlas" : `room-${ROOM_IDS.find((id) => manifest.rooms?.[id] === image)}`;
      expect(image.file).toBe(`${kind}-${image.hash.slice(0, 10)}.png`);
      const { w, h, rgba } = await committed(image);
      expect([w, h]).toEqual([image.w, image.h]);
      expect(pixelHash(w, h, rgba), `${image.file} is not the picture its name says: ${STALE}`).toBe(image.hash);
    }
  });

  it("bakes the same every time: no clock, no dice, nothing left over from the last run", () => {
    const again = bake(world, undefined, rooms);
    expect(again.manifest).toEqual(manifest);
    for (const [name, png] of Object.entries(files)) expect(again.files[name]?.equals(png), name).toBe(true);
  });

  it("has every picture the game asks for and none it doesn't", () => {
    const frames = manifest.frames;
    expect(BUILDINGS.length).toBeGreaterThan(30);
    expect(BUILDINGS).toContain("b.the_villa");
    const asked = new Set([...MARKS, ...FOOTPRINTS.keys()]);
    expect([...asked].filter((name) => !(name in frames))).toEqual([]);
    // A picture's lights are laid over it after dark (the scene's `shine`) by their own name: over what stands on the map,
    // each frame of what moves, and a lamp lit. Never over a mark, nor a lamp unlit, so a "lamp.lights" is one nothing draws.
    const shone = new Set([...FOOTPRINTS.keys()].filter((name) => !isLamp(name) || name.endsWith(".lit")));
    const unasked = Object.keys(frames).filter((name) => (name.endsWith(".lights") ? !shone.has(name.slice(0, -".lights".length)) : !asked.has(name)));
    expect(unasked, "a picture nothing asks for: a misspelt name?").toEqual([]);
    // MARKS is what the scene asks for, not what it once did: each name it writes out in full is there, and each one here is in it.
    const scene = readFileSync("app/town/TownWorldScene.ts", "utf8");
    const written = [...scene.matchAll(/"((?:water|lamp|ui|fx)\.[a-z0-9.]+)"/g)].map(([, name]) => name);
    expect(written.length).toBeGreaterThan(5);
    expect(written.filter((name) => !MARKS.includes(name))).toEqual([]);
    expect(MARKS.filter((name) => !written.includes(name) && !scene.includes(`\`${name.replace(/\d$/, "")}\${`))).toEqual([]);
    // A lights layer lies exactly over its picture: the same size, the same anchor.
    for (const [name, frame] of Object.entries(frames)) {
      if (name.endsWith(".lights")) expect(frame.slice(2), name).toEqual(frames[name.slice(0, -".lights".length)]?.slice(2));
    }
    // The water is four tiles by four, so it repeats under the map without the eye catching it.
    for (let i = 0; i < 4; i++) expect(frames[`water.${i}`].slice(2), `water.${i}`).toEqual([64, 64, 0, 0]);
    expect(Object.keys(frames)).toEqual(Object.keys(frames).sort());
  });

  it("packs every frame inside the atlas with a clear pixel round it, none overlapping, each anchor on its frame or near it", async () => {
    const { w: W, h: H } = manifest.atlas;
    // Old phones stop at textures of 4096: both sides stay at half that.
    expect(Math.max(W, H)).toBeLessThanOrEqual(2048);
    const list = Object.entries(manifest.frames);
    for (const [name, [x, y, w, h, ax, ay]] of list) {
      expect(w > 0 && h > 0 && x >= 1 && y >= 1 && x + w + 1 <= W && y + h + 1 <= H, `${name} is not inside the atlas`).toBe(true);
      // A bench is smaller than the tiles it stands on: their corner lies outside its picture, never by more than a tile and a half.
      expect(Number.isInteger(ax) && Number.isInteger(ay) && ax >= -24 && ay >= -24 && ax <= w && ay <= h, `${name}'s anchor is far outside its frame`).toBe(true);
    }
    const clash: string[] = [];
    const { rgba } = await committed(manifest.atlas);
    const used = new Uint8Array(W * H);
    for (let i = 0; i < list.length; i++) {
      const [x, y, w, h] = list[i][1];
      for (let row = y; row < y + h; row++) used.fill(1, row * W + x, row * W + x + w);
      for (let j = i + 1; j < list.length; j++) {
        const [bx, by, bw, bh] = list[j][1];
        // With a pixel of padding each, two frames are never nearer than two pixels.
        if (x - 1 < bx + bw + 1 && bx - 1 < x + w + 1 && y - 1 < by + bh + 1 && by - 1 < y + h + 1) clash.push(`${list[i][0]} / ${list[j][0]}`);
      }
    }
    expect(clash).toEqual([]);
    // And nothing is drawn between the frames.
    let stray = 0;
    for (let i = 0; i < W * H; i++) if (!used[i] && rgba[i * 4 + 3] !== 0) stray++;
    expect(stray).toBe(0);
  });

  it("holds each picture, and each picture's lights, in its own frame pixel for pixel", async () => {
    // The hash only says the file is what the bake made. This says the bake put the art in it.
    const sheet = await committed(manifest.atlas);
    const isInItsFrame = (name: string, pix: Pix): boolean => {
      const [x, y, w, h] = manifest.frames[name];
      if (w !== pix.w || h !== pix.h) return false;
      for (let i = 0; i < w * h; i++) {
        const at = ((y + Math.floor(i / w)) * sheet.w + x + (i % w)) * 4;
        // An empty pixel only has to be empty: whatever colour is left under it shows nowhere.
        if (pix.data[i * 4 + 3] !== sheet.rgba[at + 3]) return false;
        if (pix.data[i * 4 + 3]) for (let c = 0; c < 3; c++) if (pix.data[i * 4 + c] !== sheet.rgba[at + c]) return false;
      }
      return true;
    };
    const pictures = sprites.flatMap(({ name, pix, lights }) => [{ name, pix }, ...(lights ? [{ name: `${name}.lights`, pix: lights }] : [])]);
    expect(pictures.map(({ name }) => name).sort()).toEqual(Object.keys(manifest.frames));
    const wrong = pictures.filter(({ name, pix }) => !isInItsFrame(name, pix)).map(({ name }) => name);
    expect(wrong, "these frames do not hold their own picture").toEqual([]);
  });

  it("stands everything on its own ground, in the town's colours, every building as wide as its plot with lights and a blank sign", () => {
    // The rules are closeup.mjs's, so an artist hears of a slip from the preview and not from here.
    const wrong = sprites.flatMap((s) => (FOOTPRINTS.has(s.name) ? faults(s, FOOTPRINTS.get(s.name)!).map((fault) => `${s.name} ${fault}`) : []));
    expect(wrong, "see node scripts/town-art/closeup.mjs <out dir> <picture> (docs/town-art.md)").toEqual([]);
    expect(Object.keys(manifest.signs).sort()).toEqual([...BUILDINGS].sort());
    // And the rules do bite: a shop a tile too narrow, with no lights and no board, standing a pixel off its doorstep.
    expect(faults({ name: "b.shop", pix: new Pix(64, 40, "#2a1a2b"), anchor: [0, 9] }, { w: 5, h: 2 })).toEqual([
      "is 64 px wide on 80 px of ground",
      "ends -1 px below its ground",
      "has no lights",
      "has no sign board",
    ]);
  });

  it("paints the ground for whatever the map plants and for every kind of lamp", () => {
    // The ground shades the lawn under what grows and lays a pad under a lamp by the road, by the names lib/town-things.ts
    // deals: a picture it does not know would stand on bare grass.
    const unknown = things.filter((t) => (map.grid[t.ty][t.tx] === "t" && !shadeOf(t.name)) || (map.grid[t.ty][t.tx] === "L" && !isLamp(t.name))).map((t) => t.name);
    expect([...new Set(unknown)]).toEqual([]);
    for (const d of map.decor.filter((one) => /^(tree|hedge|stump)/.test(one.kind))) expect(shadeOf(d.kind), d.kind).not.toBeNull();
    expect(["bench", "lamp", "b.the_house", "fence.h"].map(shadeOf)).toEqual([null, null, null, null]);
    // A big tree's shade is wider than a street tree's, and a bush's is hardly more than its own foot.
    expect(shadeOf("tree.0")![0]).toBeGreaterThan(shadeOf("tree.street.0")![0]);
    expect(shadeOf("tree.street.0")![0]).toBeGreaterThan(shadeOf("fern")![0]);
    expect(["tree.old", "pine.wind", "palm.2", "cypress"].every(isTree) && !["bush.0", "hedge.m", "fern", "lamp"].some(isTree)).toBe(true);
  });

  it("bakes each room's ground at its plan's size, solid all over, and stands its furniture on the floor", async () => {
    for (const room of rooms) {
      const image = manifest.rooms![room.id];
      expect([image.w, image.h]).toEqual([room.cols * 16, room.rows * 16]);
      const { rgba } = await committed(image);
      for (let i = 3; i < rgba.length; i += 4) expect(rgba[i], `${room.id} has a hole in its ground`).toBe(255);
      // Everything in the room has its picture, on the tiles its plan makes solid.
      for (const d of room.decor.filter((one) => one.kind !== "doorway")) {
        expect(manifest.frames[d.kind], d.kind).toBeDefined();
        for (let ty = d.ty; ty < d.ty + d.h; ty++) for (let tx = d.tx; tx < d.tx + d.w; tx++) expect(room.grid[ty][tx], `${d.kind} at ${tx},${ty}`).toBe("d");
      }
    }
    const wrong = { ...rooms[0], cols: rooms[0].cols + 1 };
    expect(() => bake(world, { drawGround, drawSprites: () => [], drawRoomGround: () => drawRoomGround(rooms[0]) }, [wrong])).toThrow(/room arcade's ground must be/);
  });

  it("draws the ground a tile at a time: the sea left empty for the water, every other tile solid all over", async () => {
    expect([manifest.tile, manifest.ground.w, manifest.ground.h]).toEqual([16, world.cols * 16, world.rows * 16]);
    const { rgba } = await committed(manifest.ground);
    const wrong: string[] = [];
    let sea = 0;
    for (let ty = 0; ty < world.rows; ty++) {
      for (let tx = 0; tx < world.cols; tx++) {
        let clear = 0;
        let solid = 0;
        for (let y = ty * 16; y < ty * 16 + 16; y++) {
          for (let x = tx * 16; x < tx * 16 + 16; x++) {
            const alpha = rgba[(y * manifest.ground.w + x) * 4 + 3];
            if (alpha === 0) clear++;
            else if (alpha === 255) solid++;
          }
        }
        const letter = world.grid[ty][tx];
        if (letter === "~") sea++;
        if ((letter === "~" ? clear : solid) !== 256) wrong.push(`${tx},${ty} "${letter}"`);
      }
    }
    expect(sea).toBeGreaterThan(400);
    expect(wrong.slice(0, 10), "a sea tile must be empty, and every other tile solid all over").toEqual([]);
  });

  it("paints the villa's plot as the grass it is when Bot Island isn't running", () => {
    const villa = world.buildings.find((b) => b.kind === "villa")!;
    const plot = world.grid.slice(villa.ty, villa.ty + villa.h).map((row) => row.slice(villa.tx, villa.tx + villa.w));
    expect(plot.join("")).not.toContain("B");
    // The villa is still in world.buildings, for its picture. The ground must not look there: a path, a bed or a shadow
    // painted for it would lie on an empty lawn for most of the year.
    const without = { ...world, buildings: world.buildings.filter((b) => b !== villa) };
    const { ground } = bake(without, { drawGround, drawSprites: () => [] }).manifest;
    expect(ground, "the ground has something on it for the villa").toEqual(manifest.ground);
  });

  it("paints one ground for the town with the villa and without: what the page deals while it stands asks for no other shade", () => {
    // The page builds its own world, the villa on its plot or not, and a plant's picture depends on what grows near it
    // (lib/town-things.ts): with the lawn's palms gone, a neighbour can be dealt its other picture. Shade and long grass
    // are painted into the ground for the baked list, so the ground painted for what the page shows must be this one.
    // The lawn's own plants keep their baked names here: the lawn is painted all year.
    const open = buildWorld({ villa: true });
    const page = new Map(thingsOn(open, open.buildings).map((t) => [`${t.tx},${t.ty}`, t.name]));
    const shown = { ...world, things: things.map((t) => ({ ...t, name: page.get(`${t.tx},${t.ty}`) ?? t.name })) };
    const { ground } = bake(shown, { drawGround, drawSprites: () => [] }).manifest;
    expect(ground, "beside the villa's plot the page deals a picture the ground was not painted for").toEqual(manifest.ground);
  });

  it("stays a small download: the two pictures together are under 1.5 MB", () => {
    const bytes = [manifest.ground, manifest.atlas].reduce((n, image) => n + statSync(join(ART_DIR, image.file)).size, 0);
    expect(bytes).toBeGreaterThan(1000);
    expect(bytes).toBeLessThan(1_500_000);
  });

  it("is checked by `npm run gate` whenever a file that shapes it changes", () => {
    const here = readFileSync("tests/town-art.test.ts", "utf8");
    // The art by its folder. The map's sources, and what stands on it, by name or because this file imports them.
    expect(here).toContain("scripts/town-art/**");
    const map = [...readFileSync("lib/town-world.ts", "utf8").matchAll(/from "\.\/([^"]+)"/g)].map(([, module]) => `lib/${module}`);
    expect(map.length).toBeGreaterThan(3);
    const unnamed = ["lib/town-world", "lib/town-things", ...map].filter((f) => !here.includes(`${f}.ts`) && !here.includes(`"@/${f}"`));
    expect(unnamed, "name it in the comment at the top of this file, so the gate runs this test when it changes").toEqual([]);
  });

  it("is previewed in the game's own light, at every hour", () => {
    const light = (phase: TownPhase) => {
      const { tint, glow } = worldLight(phase, "clear");
      const colour = hslHex(tint);
      return { tint: [colour >> 16, (colour >> 8) & 255, colour & 255], glow };
    };
    expect(HOURS).toEqual(Object.fromEntries((Object.keys(HOURS) as TownPhase[]).map((phase) => [phase, light(phase)])));
    const copied = /const LATE = \[(\d+), (\d+), (\d+)\]/.exec(readFileSync("scripts/town-art/preview.mjs", "utf8"));
    expect(copied?.slice(1).map(Number)).toEqual(light("late").tint);
  });
});

describe("the atlas's layout", () => {
  const items = [
    { name: "b", w: 30, h: 20 },
    { name: "tall", w: 4, h: 60 },
    { name: "a", w: 10, h: 20 },
    { name: "long", w: 1000, h: 5 },
  ];

  it("is the same whatever order the pictures come in: tallest first, then by name, a clear pixel round each", () => {
    const layout = packAtlas(items);
    // One row: tall (4 wide), then a and b by name; long does not fit beside them and starts the next row.
    expect(layout).toEqual({ w: 1024, h: 62 + 7, at: { tall: [1, 1], a: [7, 1], b: [19, 1], long: [1, 63] } });
    expect(packAtlas([...items].reverse())).toEqual(layout);
  });

  it("goes to 2048 wide when 1024 is not enough, and says so when the pictures cannot fit", () => {
    expect(packAtlas([...items, { name: "wide", w: 1500, h: 8 }]).w).toBe(2048);
    expect(() => packAtlas([{ name: "huge", w: 2047, h: 8 }])).toThrow(/do not fit/);
    expect(() => packAtlas(Array.from({ length: 40 }, (_, i) => ({ name: `n${i}`, w: 1100, h: 60 })))).toThrow(/do not fit/);
    expect(() => packAtlas([items[0], { ...items[1], name: "b" }])).toThrow(/two pictures are named "b"/);
  });
});

describe("the bake's rules", () => {
  // A map of two tiles: grass, then sea.
  const tiny: World = { cols: 2, rows: 1, grid: ["g~"], buildings: [], decor: [], districts: [] };
  const ground = () => new Pix(32, 16).rect(0, 0, 16, 16, "#6fae5a");
  const dot = () => new Pix(2, 3, "#e0447a");
  const art = (sprites: TownSprite[], drawGround = ground) => ({ drawGround, drawSprites: () => sprites });

  it("names each file for its pixels, packs a sprite's lights beside it, and keeps the anchor", async () => {
    const baked = bake(tiny, art([{ name: "lamp", pix: dot(), anchor: [1, 3], lights: new Pix(2, 3).set(0, 0, "#ffd97a") }]));
    expect(baked.manifest).toMatchObject({ tile: 16, ground: { w: 32, h: 16 }, atlas: { w: 1024, h: 5 }, frames: { lamp: [1, 1, 2, 3, 1, 3], "lamp.lights": [5, 1, 2, 3, 1, 3] } });
    expect(Object.keys(baked.files).sort()).toEqual([baked.manifest.atlas.file, baked.manifest.ground.file].sort());
    for (const image of [baked.manifest.ground, baked.manifest.atlas]) {
      const { w, h, rgba } = await pixels(baked.files[image.file]);
      expect(pixelHash(w, h, rgba)).toBe(image.hash);
      expect(image.file).toContain(image.hash.slice(0, 10));
    }
    // Other pixels, another name: the name is the cache's key.
    const other = bake(tiny, art([{ name: "lamp", pix: dot().set(0, 0, "#2a1a2b"), anchor: [1, 3] }]));
    expect(other.manifest.atlas.file).not.toBe(baked.manifest.atlas.file);
    expect(other.manifest.ground.file).toBe(baked.manifest.ground.file);
    // Colour left under an empty pixel shows nowhere, so it changes nothing.
    const hidden = bake(tiny, art([{ name: "lamp", pix: dot(), anchor: [1, 3], lights: new Pix(2, 3).set(0, 0, "#ffd97a").set(1, 1, "#ff000000") }]));
    expect(hidden.manifest).toEqual(baked.manifest);
    // An anchor worked out as [-dx, 3] at dx = 0 is a minus zero. The file can only say 0, so the manifest must too, or
    // the two would never be equal again.
    expect(bake(tiny, art([{ name: "lamp", pix: dot(), anchor: [-0, 3] }])).manifest.frames).toEqual({ lamp: [1, 1, 2, 3, 0, 3] });
  });

  it("refuses art that breaks the contract, and says what to fix", () => {
    const one = (sprite: TownSprite) => () => bake(tiny, art([sprite]));
    expect(() => bake(tiny, art([{ name: "a", pix: dot(), anchor: [0, 0] }, { name: "a", pix: dot(), anchor: [0, 0] }]))).toThrow(/two pictures are named "a"/);
    expect(one({ name: "Lamp Post", pix: dot(), anchor: [0, 0] })).toThrow(/name is lower-case words/);
    expect(one({ name: "lamp.lights", pix: dot(), anchor: [0, 0] })).toThrow(/kept for a sprite's own lights/);
    expect(one({ name: "lamp", pix: dot(), anchor: [3, 0] })).toThrow(/anchor must be two whole numbers on its 2 by 3 picture, or at most 24 pixels above or left of it/);
    expect(one({ name: "lamp", pix: dot(), anchor: [0.5, 0] })).toThrow(/anchor must be two whole numbers/);
    expect(one({ name: "lamp", pix: dot(), anchor: [2, 3] })).not.toThrow();
    // A bench is smaller than the two tiles it stands on: the ground's corner lies outside its picture, never by much.
    expect(one({ name: "bench", pix: dot(), anchor: [-4, -24] })).not.toThrow();
    expect(one({ name: "bench", pix: dot(), anchor: [0, -25] })).toThrow(/at most 24 pixels above or left/);
    expect(one({ name: "lamp", pix: dot(), anchor: [0, 0], lights: new Pix(2, 2) })).toThrow(/lights must be a Pix the same size as the picture, 2 by 3/);
    expect(one({ name: "lamp", pix: new Pix(2, 3), anchor: [0, 0] })).toThrow(/"lamp": the picture is empty/);
    expect(one({ name: "lamp", pix: dot(), anchor: [0, 0], lights: new Pix(2, 3) })).toThrow(/"lamp": its lights are empty/);
    expect(() => bake(tiny, art([], () => new Pix(16, 16)))).toThrow(/the ground must be 32 by 16/);
  });

  it("keeps where a building's sign board is and the colour its lights throw, and refuses ones that make no sense", () => {
    const shine = () => new Pix(2, 3).set(0, 0, "#ffd97a");
    const { manifest: made } = bake(tiny, art([
      { name: "b.shop", pix: dot(), anchor: [0, 0], lights: shine(), sign: { x: 0, y: 1, w: 2, h: 2, ink: "#2A1A2B" }, spill: "#FF5FA8" },
      { name: "b.arcade", pix: dot(), anchor: [0, 0], sign: { x: 1, y: 0, w: 1, h: 1, ink: "#ffffff" } },
    ]));
    // By name, whatever order they were drawn in, and one spelling of a colour: the manifest is the same on every bake.
    expect(Object.entries(made.signs)).toEqual([["b.arcade", [1, 0, 1, 1, "#ffffff"]], ["b.shop", [0, 1, 2, 2, "#2a1a2b"]]]);
    expect(made.spills).toEqual({ "b.shop": "#ff5fa8" });
    const one = (over: Partial<TownSprite>) => () => bake(tiny, art([{ name: "b.shop", pix: dot(), anchor: [0, 0], ...over }]));
    expect(one({ sign: { x: 1, y: 0, w: 2, h: 1, ink: "#2a1a2b" } })).toThrow(/sign board must be a box of whole pixels inside the 2 by 3 picture/);
    expect(one({ sign: { x: 0, y: 0, w: 2, h: 1, ink: "black" } })).toThrow(/needs the colour its words are written in/);
    expect(one({ spill: "#ff5fa8" })).toThrow(/on a picture that has lights/);
    expect(one({ lights: shine(), spill: "pink" })).toThrow(/a spill is the colour its lights throw/);
  });

  it("refuses two pictures of one name from two files: one of them would be lost without a word", () => {
    const tree = (colour: string): TownSprite => ({ name: "tree.0", pix: new Pix(16, 16, colour), anchor: [0, 0] });
    expect(drawSprites(world, [() => [tree("#3f8f4f")]])).toEqual([tree("#3f8f4f")]);
    expect(() => drawSprites(world, [() => [tree("#3f8f4f")], () => [tree("#2f7f5a")]])).toThrow(/two pictures are named "tree.0"/);
  });
});

describe("the PNG the bake writes", () => {
  const colourType = (png: Buffer) => png[25];

  it("keeps every pixel: with a palette for pixel art's few colours, in full colour past 256", async () => {
    // Four colours, one of them see-through and one empty: a palette (colour type 3).
    const few = new Uint8Array(8 * 4 * 4);
    for (let i = 0; i < 32; i++) few.set([[224, 68, 122, 255], [42, 26, 43, 255], [42, 26, 43, 85], [0, 0, 0, 0]][(i * 7) % 4], i * 4);
    const small = encodePng(8, 4, few);
    expect(colourType(small)).toBe(3);
    expect([...(await pixels(small)).rgba]).toEqual([...few]);
    expect([...decodePNG(small).data], "the kit reads it too").toEqual([...few]);
    // 300 colours: full colour with alpha (colour type 6).
    const many = new Uint8Array(300 * 2 * 4);
    for (let i = 0; i < 600; i++) many.set([i % 256, (i * 3) % 256, i < 300 ? 10 : 200, 255 - (i % 2) * 100], i * 4);
    const big = encodePng(300, 2, many);
    expect(colourType(big)).toBe(6);
    expect([...(await pixels(big)).rgba]).toEqual([...many]);
    expect([...decodePNG(big).data], "the kit reads it too").toEqual([...many]);
  });
});

describe("the drawing kit", () => {
  /** A picture as rows of letters, "." where nothing is drawn. */
  const rows = (p: Pix, letters: Record<string, string>) => Array.from({ length: p.h }, (_, y) => Array.from({ length: p.w }, (_, x) => letters[p.get(x, y) ?? ""] ?? ".").join(""));

  it("leaves what lies past a picture's edge empty when it cuts or copies: never the next row's pixels", () => {
    const pic = new Pix(4, 3).vline(0, 0, 3, "#ff0000").vline(3, 0, 3, "#0000ff");
    const letters = { "#ff0000": "R", "#0000ff": "B" };
    expect(rows(pic.crop(2, 0, 4, 3), letters)).toEqual([".B..", ".B..", ".B.."]);
    expect(rows(pic.crop(-2, 0, 4, 3), letters)).toEqual(["..R.", "..R.", "..R."]);
    expect(rows(pic.crop(0, -1, 4, 5), letters)).toEqual(["....", "R..B", "R..B", "R..B", "...."]);
    expect(rows(new Pix(6, 3).blit(pic, 0, 0, { sx: 2, sw: 6, flipX: true }), letters)).toEqual(["....B.", "....B.", "....B."]);
  });

  it("draws a slope one pixel further on each row, with no notch in it", () => {
    const slope = new Pix(14, 11).poly([[0, 0], [11, 11], [0, 11]], "#ffffff");
    expect(rows(slope, { "#ffffff": "#" }).map((row) => row.replaceAll(".", "").length)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  });

  it("refuses a colour with a slip in it, instead of drawing another one", () => {
    for (const slip of ["#5b5y66", "#e0447O", "#12345", "red", "tomato"]) expect(() => rgba(slip), slip).toThrow(/bad colour/);
    expect([rgba("#e0447a"), rgba("#fff"), rgba("#2a1a2b55"), rgba(null)]).toEqual([[224, 68, 122, 255], [255, 255, 255, 255], [42, 26, 43, 85], null]);
  });

  it("has curves in whole numbers, because Math.sin can differ in its last digit between machines", () => {
    expect([0, 30, 90, 270, -90, 390].map((deg) => isin(deg))).toEqual([0, 512, 1024, -1024, -1024, 512]);
    expect([0, 60, 180].map((deg) => icos(deg))).toEqual([1024, 512, -1024]);
    expect([0, 1, 2, 5, 6, 8].map((i) => wave(i, 8, 2))).toEqual([0, 1, 2, -1, -2, 0]);
  });
});
