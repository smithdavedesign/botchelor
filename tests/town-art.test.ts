import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { beforeAll, describe, expect, it } from "vitest";
import { hslHex, worldLight } from "@/lib/town-scene-plan";
import { buildWorld, type World } from "@/lib/town-world";
import { drawGround, drawSprites, type TownSprite } from "../scripts/town-art/art.mjs";
import { packAtlas } from "../scripts/town-art/atlas.mjs";
import { bake, encodePng, pixelHash } from "../scripts/town-art/bake.mjs";
import { Pix, decodePNG, icos, isin, rgba, wave } from "../scripts/town-art/pix.mjs";

// The walkable town's pictures are drawn by code and baked to the files the game loads (docs/town-art.md). The art is
// scripts/town-art/art.mjs (today's stand-ins: scripts/town-art/standins.mjs), drawn with scripts/town-art/pix.mjs for
// the map lib/town-world.ts builds, laid out by scripts/town-art/atlas.mjs and baked by scripts/town-art/bake.mjs.
// `npm run town:art` bakes again and rewrites public/town/art/*.png, lib/town-art.json and
// scripts/town-art/world.sample.json (the map scripts/town-art/preview.mjs draws for); without it this file pins the
// pictures and the manifest, the way `npm run sdk:types` and tests/sdk.test.ts pin the SDK's types. Change the art and
// bake again, never a PNG by hand.
//
// `npm run gate` runs this file when a file whose path is written in it changes, so every file that shapes the pictures
// is named here in full, and a test below fails when one is missing.
//   The map's own sources: lib/town-walk.ts, lib/town-map.ts, lib/town-scene-plan.ts, lib/social/world.ts.
//   The real art's modules, named before they land: scripts/town-art/palette.mjs, scripts/town-art/ground.mjs,
//   scripts/town-art/marks.mjs, scripts/town-art/props/trees.mjs, scripts/town-art/props/street.mjs,
//   scripts/town-art/props/neon.mjs, scripts/town-art/props/old.mjs, scripts/town-art/props/front.mjs,
//   scripts/town-art/props/park.mjs, scripts/town-art/props/hill.mjs, scripts/town-art/props/docks.mjs,
//   scripts/town-art/buildings/kit.mjs, scripts/town-art/buildings/newsstand.mjs,
//   scripts/town-art/buildings/neon-mile.mjs, scripts/town-art/buildings/old-town.mjs,
//   scripts/town-art/buildings/the-docks.mjs, scripts/town-art/buildings/gardenside.mjs,
//   scripts/town-art/buildings/the-heights.mjs, scripts/town-art/buildings/the-front.mjs.
const ART_DIR = "public/town/art";
const MANIFEST = "lib/town-art.json";
const SAMPLE = "scripts/town-art/world.sample.json";
const STALE = "the town's art is stale: run npm run town:art";

// The map the art is drawn for. Every building is on it, Bot Island's villa too, because each needs its picture. The
// ground's letters are the town's without the villa: it stands only while that show runs, and the game lays this one
// ground all year, so its plot is painted as the grass that is there when it isn't.
const world: World = { ...buildWorld({ villa: true }), grid: buildWorld().grid };
// Kept, so the tests can look for these very pictures in the atlas.
const sprites = drawSprites(world);
const { manifest, files } = bake(world, { drawGround, drawSprites: () => sprites });

/** A PNG's pixels as RGBA, whatever wrote it. Pixels are what is compared, never a PNG's bytes: encoders differ between machines. */
async function pixels(png: Buffer): Promise<{ w: number; h: number; rgba: Buffer }> {
  const { data, info } = await sharp(png).ensureAlpha().toColourspace("srgb").raw().toBuffer({ resolveWithObject: true });
  expect(info.channels).toBe(4);
  return { w: info.width, h: info.height, rgba: data };
}
const committed = (image: { file: string }) => pixels(readFileSync(join(ART_DIR, image.file)));

/** The map as JSON a person can read and a diff can follow: a line for each row of tiles, each building, each thing. */
const sampleJson = (w: World): string =>
  `{\n${Object.entries(w)
    .map(([key, value]) => `  ${JSON.stringify(key)}: ${Array.isArray(value) ? `[\n${value.map((v) => `    ${JSON.stringify(v)}`).join(",\n")}\n  ]` : JSON.stringify(value)}`)
    .join(",\n")}\n}\n`;

beforeAll(async () => {
  if (process.env.TOWN_ART !== "1") return;
  mkdirSync(ART_DIR, { recursive: true });
  for (const f of readdirSync(ART_DIR)) if (f.endsWith(".png") && !(f in files)) rmSync(join(ART_DIR, f));
  for (const image of [manifest.ground, manifest.atlas]) {
    const path = join(ART_DIR, image.file);
    // A file already there with these very pixels stays as it is: another machine packs the same picture into other
    // bytes, and writing it again would only change the history, not the art.
    const same = existsSync(path) && (await pixels(readFileSync(path)).then((p) => pixelHash(p.w, p.h, p.rgba) === image.hash, () => false));
    if (!same) writeFileSync(path, files[image.file]);
  }
  writeFileSync(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`);
  writeFileSync(SAMPLE, sampleJson(world));
});

/** What stands on one tile of the map, by its letter. */
const ON_A_TILE = ["tree.0", "tree.1", "tree.2", "lamp", "lamp.lit", "fence.h", "fence.v", "gate", "crate", "bench"];
/** What only stands there and takes more than a tile (world.decor). */
const DECOR = ["fountain.0", "fountain.1", "home.0", "home.1", "home.small.0", "shed.0", "shed.1", "crane", "boat", "bandstand"];
/** Every picture the game asks for by name, besides the buildings (docs/town-art.md, "The names"). */
const NAMES = [
  ...["water.0", "water.1", "water.2", "water.3"],
  ...ON_A_TILE,
  ...DECOR,
  ...["ui.ring.0", "ui.ring.1", "ui.goal", "ui.you.0", "ui.you.1", "ui.talk.0", "ui.talk.1", "ui.news", "ui.date", "ui.shadow"],
  ...["fx.rain", "fx.leaf.0", "fx.leaf.1", "fx.leaf.2", "fx.glow", "fx.window"],
];
/** A building's picture: b.<key>. The newsstands all share b.newsstand. */
const pictureOf = (b: World["buildings"][number]) => (b.kind === "newsstand" ? "b.newsstand" : `b.${b.key}`);
const BUILDINGS = [...new Set(world.buildings.map(pictureOf))];
/** A thing in world.decor's pictures: some have two to choose between, or two frames. */
const picturesOf = ({ kind, w }: World["decor"][number]) => {
  if (kind === "home") return w === 3 ? ["home.small.0"] : ["home.0", "home.1"];
  return kind === "shed" || kind === "fountain" ? [`${kind}.0`, `${kind}.1`] : [kind];
};

describe("the town's baked art", () => {
  it("is what the code draws today: the manifest and the two pictures it names", async () => {
    // The sample map only has to be there for the previews. It is rewritten with every bake but not compared: a change
    // to the map that no picture shows (where people stand, say) should not ask for a new bake.
    for (const path of [MANIFEST, SAMPLE, ART_DIR]) expect(existsSync(path), `${path}: ${STALE}`).toBe(true);
    expect(JSON.parse(readFileSync(MANIFEST, "utf8")), STALE).toEqual(manifest);
    // The two files the manifest names, and no other picture beside them.
    expect(readdirSync(ART_DIR).filter((f) => f.endsWith(".png")).sort(), STALE).toEqual([manifest.atlas.file, manifest.ground.file].sort());
    for (const image of [manifest.ground, manifest.atlas]) {
      expect(image.file).toBe(`${image === manifest.ground ? "ground" : "atlas"}-${image.hash.slice(0, 10)}.png`);
      const { w, h, rgba } = await committed(image);
      expect([w, h]).toEqual([image.w, image.h]);
      expect(pixelHash(w, h, rgba), `${image.file} is not the picture its name says: ${STALE}`).toBe(image.hash);
    }
  });

  it("bakes the same every time: no clock, no dice, nothing left over from the last run", () => {
    const again = bake(world);
    expect(again.manifest).toEqual(manifest);
    for (const [name, png] of Object.entries(files)) expect(again.files[name]?.equals(png), name).toBe(true);
  });

  it("has every picture the game asks for and none it doesn't, and lights for every building and old house", () => {
    const frames = manifest.frames;
    expect(BUILDINGS.length).toBeGreaterThan(30);
    expect(BUILDINGS).toContain("b.the_villa");
    const asked = new Set([...NAMES, ...BUILDINGS]);
    expect([...asked].filter((name) => !(name in frames))).toEqual([]);
    expect(Object.keys(frames).filter((name) => !asked.has(name.replace(/\.lights$/, ""))), "a picture nothing asks for: a misspelt name?").toEqual([]);
    // Whatever has windows has them lit at night: a house without lights would stand dark beside its neighbours.
    expect([...BUILDINGS, "home.0", "home.1", "home.small.0"].filter((name) => !(`${name}.lights` in frames))).toEqual([]);
    // A lights layer lies exactly over its picture: the same size, the same anchor.
    for (const [name, frame] of Object.entries(frames)) {
      if (name.endsWith(".lights")) expect(frame.slice(2), name).toEqual(frames[name.slice(0, -".lights".length)]?.slice(2));
    }
    // The water is one tile, so it repeats under the map.
    for (let i = 0; i < 4; i++) expect(frames[`water.${i}`].slice(2), `water.${i}`).toEqual([16, 16, 0, 0]);
    expect(Object.keys(frames)).toEqual(Object.keys(frames).sort());
  });

  it("packs every frame inside the atlas with a clear pixel round it, none overlapping, each anchor in or on its frame", async () => {
    const { w: W, h: H } = manifest.atlas;
    // Old phones stop at textures of 4096: both sides stay at half that.
    expect(Math.max(W, H)).toBeLessThanOrEqual(2048);
    const list = Object.entries(manifest.frames);
    for (const [name, [x, y, w, h, ax, ay]] of list) {
      expect(w > 0 && h > 0 && x >= 1 && y >= 1 && x + w + 1 <= W && y + h + 1 <= H, `${name} is not inside the atlas`).toBe(true);
      expect(Number.isInteger(ax) && Number.isInteger(ay) && ax >= 0 && ay >= 0 && ax <= w && ay <= h, `${name}'s anchor is outside its frame`).toBe(true);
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

  it("stands everything on its footprint: the foot of the picture on the footprint's bottom edge, a building no wider than its plot", () => {
    const footprints = new Map<string, [w: number, h: number]>(ON_A_TILE.map((name) => [name, [1, 1]]));
    for (const d of world.decor) for (const name of picturesOf(d)) footprints.set(name, [d.w, d.h]);
    for (const b of world.buildings) footprints.set(pictureOf(b), [b.w, b.h]);
    expect([...footprints.keys()].sort()).toEqual([...ON_A_TILE, ...DECOR, ...BUILDINGS].sort());
    const wrong: string[] = [];
    for (const [name, [tw, th]] of footprints) {
      // The anchor is the footprint's top-left corner: below it lies exactly the footprint's depth, right of it at least
      // its width. One left at [0, 0] under a roof that rises would stand the place on its own doorstep.
      const [, , w, h, ax, ay] = manifest.frames[name];
      const fits = h - ay === th * 16 && w - ax >= tw * 16 && (!name.startsWith("b.") || (ax === 0 && w === tw * 16));
      if (!fits) wrong.push(`${name}: ${w}x${h} anchored at ${ax},${ay} on ${tw}x${th} tiles`);
    }
    expect(wrong, "the anchor is the top-left corner of the footprint, 16 pixels a tile (docs/town-art.md)").toEqual([]);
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

  it("stays a small download: the two pictures together are under 1.5 MB", () => {
    const bytes = [manifest.ground, manifest.atlas].reduce((n, image) => n + statSync(join(ART_DIR, image.file)).size, 0);
    expect(bytes).toBeGreaterThan(1000);
    expect(bytes).toBeLessThan(1_500_000);
  });

  it("is checked by `npm run gate` whenever a file that shapes it changes", () => {
    const here = readFileSync("tests/town-art.test.ts", "utf8");
    const art = readdirSync("scripts/town-art", { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".mjs")).map((f) => `scripts/town-art/${f}`);
    const map = [...readFileSync("lib/town-world.ts", "utf8").matchAll(/from "\.\/([^"]+)"/g)].map(([, module]) => `lib/${module}.ts`);
    expect(art.length).toBeGreaterThan(5);
    expect(map.length).toBeGreaterThan(3);
    const unnamed = [...art, "lib/town-world.ts", ...map].filter((f) => !here.includes(f));
    expect(unnamed, "name it in the comment at the top of this file, so the gate runs this test when it changes").toEqual([]);
  });

  it("is previewed by night in the game's own light", () => {
    const late = hslHex(worldLight("late", "clear").tint);
    const copied = /const LATE = \[(\d+), (\d+), (\d+)\]/.exec(readFileSync("scripts/town-art/preview.mjs", "utf8"));
    expect(copied?.slice(1).map(Number)).toEqual([late >> 16, (late >> 8) & 255, late & 255]);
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

  it("puts a real picture in its stand-in's place, and refuses two real ones of one name", () => {
    const tree = (colour: string): TownSprite => ({ name: "tree.0", pix: new Pix(16, 16, colour), anchor: [0, 0] });
    const drawn = drawSprites(world, [() => [tree("#3f8f4f")]]);
    expect(drawn.filter((s) => s.name === "tree.0")).toEqual([tree("#3f8f4f")]);
    expect(drawn.length).toBe(drawSprites(world, []).length);
    // Drawn by two modules, one of them would be lost without a word.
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
