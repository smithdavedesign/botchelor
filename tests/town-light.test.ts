import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import art from "@/lib/town-art.json";
import { TOWN_WEATHERS } from "@/lib/town-map";
import { LAMP_LIGHT, PERSON_LIFT, WINDOW_LIGHT, glints, isLamp, lightGround, lightRows, poolsFor, tintAt, tintOf, type GroundAt, type HourLight, type Lit, type Pool, type Rgb } from "@/lib/town-light";
import { hslHex, worldLight } from "@/lib/town-scene-plan";
import { TOWN_PHASES } from "@/lib/town-shared";
import { decodePNG } from "../scripts/town-art/pix.mjs";

const DAY: HourLight = { tint: [255, 255, 255], glow: 0 };
const MORNING: HourLight = { tint: [249, 242, 231], glow: 0 };
const LATE: HourLight = { tint: [105, 107, 181], glow: 1 };
const EVENING: HourLight = { tint: [188, 159, 208], glow: 0.8 };
const PINK: Rgb = [255, 179, 214];

/** A street with two lamps whose pools cross (the town's and one of the Mile's), a shop with a pink light and a post that gives none. All in art pixels. */
const things: Lit[] = [
  { name: "lamp", x: 40, y: 40, w: 16, h: 16 },
  { name: "lamp.neon", x: 96, y: 48, w: 16, h: 16 },
  { name: "b.retro_arcade", x: 60, y: 0, w: 112, h: 40 },
  { name: "postbox", x: 10, y: 70, w: 16, h: 16 },
  { name: "vending", x: 150, y: 80, w: 16, h: 16 },
];
const pools = poolsFor(things, (name) => (name === "b.retro_arcade" ? PINK : name === "vending" ? WINDOW_LIGHT : null));
const [W, H] = [192, 112];

describe("light over the town (lib/town-light.ts)", () => {
  it("makes a pool under every lamp and in front of everything that glows, and none for what doesn't", () => {
    expect(pools).toHaveLength(4);
    expect(pools.filter((p) => p.colour === LAMP_LIGHT)).toHaveLength(2);
    // The shop's light falls on the ground in front of its door, not on its roof.
    const shop = pools.find((p) => p.colour === PINK)!;
    expect(shop.x).toBe(116);
    expect(shop.y).toBeGreaterThan(40);
  });

  it("knows every kind of street lamp by its name, and nothing else", () => {
    // What lib/town-things.ts deals: the town's lamp with its basket on either side, the Mile's, the quay's, the pier's.
    for (const name of ["lamp", "lamp.left", "lamp.neon", "lamp.dock", "lamp.pier"]) expect(isLamp(name), name).toBe(true);
    for (const name of ["lamppost", "lam", "fx.glow", "b.lamp", "clamp", "bench"]) expect(isLamp(name), name).toBe(false);
    const one = (name: string) => poolsFor([{ name, x: 0, y: 0, w: 16, h: 16 }], () => null);
    expect(one("lamp.dock")).toEqual(one("lamp"));
    expect(one("lamp.dock")).toHaveLength(1);
    expect(one("bench")).toEqual([]);
  });

  it("is the hour's own colour everywhere by day, with nothing to paint", () => {
    for (const hour of [DAY, MORNING]) {
      expect(lightRows(hour, pools, W, H)).toEqual([]);
      expect(tintAt(hour, pools, 48, 53)).toEqual([...hour.tint]);
      expect(tintAt(hour, pools, 48, 53, PERSON_LIFT)).toEqual([...hour.tint]);
    }
  });

  it("is dark away from the lamps at night, the lamp's own colour under one, and steps between the two", () => {
    expect(tintAt(LATE, pools, 4, 4)).toEqual([...LATE.tint]);
    expect(tintAt(LATE, pools, 48, 53)).toEqual([...LAMP_LIGHT]);
    const steps = new Set<string>();
    for (let x = 48; x > 0; x--) steps.add(String(tintAt(LATE, pools, x, 53)));
    expect(steps.size).toBe(4);
  });

  it("keeps a person brighter than the dark they stand in, and never brighter than daylight", () => {
    for (const hour of [EVENING, LATE])
      for (const [x, y] of [[4, 4], [48, 53], [75, 50]]) {
        const ground = tintAt(hour, pools, x, y);
        const person = tintAt(hour, pools, x, y, PERSON_LIFT);
        person.forEach((v, c) => {
          expect(v).toBeGreaterThanOrEqual(ground[c]);
          expect(v).toBeLessThanOrEqual(255);
        });
      }
    expect(tintAt(LATE, pools, 4, 4, PERSON_LIFT)[0]).toBeGreaterThan(LATE.tint[0] + 20);
  });

  // The browser paints the rows on a canvas; a thing standing there is tinted by the rule. The two must agree, or a
  // bench would be lit differently from the ground under it.
  it("paints the ground, row by row, exactly as it tints what stands on it", () => {
    for (const hour of [EVENING, LATE]) {
      const painted: number[][] = Array.from({ length: W * H }, () => [...hour.tint]);
      for (const r of lightRows(hour, pools, W, H)) {
        expect(r.x >= 0 && r.y >= 0 && r.w > 0 && r.x + r.w <= W && r.y < H, `a row outside the ground: ${JSON.stringify(r)}`).toBe(true);
        for (let x = r.x; x < r.x + r.w; x++) painted[r.y * W + x] = [...r.colour];
      }
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) expect(painted[y * W + x], `at ${x},${y}`).toEqual(tintAt(hour, pools, x + 0.5, y + 0.5));
    }
  });

  it("multiplies a picture by that light and leaves its empty pixels empty", () => {
    const white = new Uint8ClampedArray(W * H * 4).fill(255);
    white[3] = 0;
    const out = lightGround(white, W, H, LATE, pools);
    expect(out[3]).toBe(0);
    const at = (x: number, y: number) => [...out.slice((y * W + x) * 4, (y * W + x) * 4 + 3)];
    expect(at(4, 4)).toEqual([...LATE.tint]);
    expect(at(48, 53)).toEqual([...LAMP_LIGHT]);
  });
});

// The judges found the lamps' pools on the sea (green water), dark diamonds between the pier's lamps, hard bands on pale
// ground, and a person in the fountain's cyan pool turned cyan.
describe("light by the water and along the pier (lib/town-light.ts)", () => {
  // A jetty of boards ("w") from x 48 to 95 out into the sea ("~"), which starts on row 160; sand ("s") above it. Its
  // lamps stand either side, 64 apart down it: their feet at x 40 and 104, y 77, 141 (on the sand) and 205 (in the sea).
  const ground: GroundAt = (x, y) => (x >= 48 && x < 96 ? "w" : y >= 160 ? "~" : "s");
  const lamps: Lit[] = [32, 96].flatMap((x) => [64, 128, 192].map((y) => ({ name: "lamp.pier", x, y: y - 16, w: 16, h: 32 })));
  const pools = poolsFor(lamps, () => null, ground);

  it("lights the jetty between the pier's lamps as one strip, with no dark diamonds, and rounds off past the last", () => {
    const middle = tintAt(LATE, pools, 72, 77, 0, ground);
    expect(middle).not.toEqual([...LATE.tint]);
    for (let y = 77; y <= 205; y++) expect(tintAt(LATE, pools, 72, y, 0, ground), `on the jetty's middle at ${y}`).toEqual(middle);
    expect(tintAt(LATE, pools, 72, 205 + 46, 0, ground), "past the last lamp").toEqual([...LATE.tint]);
    // On the sand beside the jetty they stay round: no tall slabs of light either side of it.
    const round = pools.map((p) => ({ ...p, up: undefined, down: undefined }));
    expect(tintAt(LATE, pools, 10, 109, 0, ground)).toEqual(tintAt(LATE, round, 10, 109, 0, ground));
    expect(tintAt(LATE, pools, 72, 109, 0, ground)).not.toEqual(tintAt(LATE, round, 72, 109, 0, ground));
    for (const r of lightRows(LATE, pools, 160, 260, ground)) for (let x = r.x; x < r.x + r.w; x++) if (ground(x, r.y) === "s") expect(tintAt(LATE, round, x, r.y, 0, ground), `${x}, ${r.y}`).not.toEqual([...LATE.tint]);
    // A lamp on its own stays round.
    expect(poolsFor([{ name: "lamp", x: 0, y: 0, w: 16, h: 32 }], () => null)[0]).toEqual({ x: 8, y: 29, rx: 42, ry: 21, colour: LAMP_LIGHT, lamp: true });
  });

  // The final review: a person on the boards between two of the pier's lamps was lit by their round pools alone, darker
  // than the planks under their feet. The same rule for whatever small stands there; and what floats keeps its own light.
  it("lights a small thing on the jetty's boards as the boards under it, all the way down, and one afloat by its own lantern", () => {
    /** The light the ground's picture is painted with at a pixel: the last row over it wins, as on the canvas. */
    const painted = (x: number, y: number): number[] => {
      let colour: number[] = [...LATE.tint];
      for (const r of lightRows(LATE, pools, 160, 260, ground)) if (r.y === y && x >= r.x && x < r.x + r.w) colour = [...r.colour];
      return colour;
    };
    // A crate on the jetty's middle, its foot from the first lamps' row to the last's.
    for (let foot = 77; foot <= 205; foot += 4) {
      const crate: Lit = { name: "crate", x: 64, y: foot + 2 - 16, w: 16, h: 16 };
      expect(tintOf(LATE, pools, crate, ground), `a crate on the boards, its foot at 72,${foot}`).toEqual(painted(72, foot));
    }
    // Between two lamps the round pools alone leave it darker than the strip it stands on.
    const between: Lit = { name: "crate", x: 64, y: 93, w: 16, h: 16 };
    const sum = (c: readonly number[]) => c[0] + c[1] + c[2];
    expect(sum(tintOf(LATE, pools, between))).toBeLessThan(sum(painted(72, 107)));
    // A buoy on the sea by the last lamp, with a red lantern: lit by it, though no light lies on the water round it.
    const LANTERN: Rgb = [255, 96, 80];
    const buoy: Lit = { name: "buoy", x: 8, y: 180, w: 16, h: 16 };
    const afloat = poolsFor([...lamps, buoy], (name) => (name === "buoy" ? LANTERN : null), ground);
    expect(ground(16, 194)).toBe("~");
    expect(tintOf(LATE, afloat, buoy, ground)).toEqual([...LANTERN]);
    expect(tintOf(EVENING, afloat, buoy, ground)).toEqual(tintOf(EVENING, afloat, buoy));
  });

  it("never lays a pool on the water, on the ground's picture or on what stands there", () => {
    const rows = lightRows(LATE, pools, 160, 260, ground);
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) for (let x = r.x; x < r.x + r.w; x++) expect(ground(x, r.y), `${x}, ${r.y}`).not.toBe("~");
    // In the last lamp's pool, on the sea by it.
    expect(tintAt(LATE, pools, 30, 180, 0, ground)).toEqual([...LATE.tint]);
    expect(tintAt(LATE, pools, 30, 180, 0, () => "s")).not.toEqual([...LATE.tint]);
    // A lake is water too.
    expect(tintAt(LATE, pools, 30, 180, 0, () => "l")).toEqual([...LATE.tint]);
  });

  it("throws a broken column of warm dashes on the water under each lamp by it, narrowing and dimming down from the deck", () => {
    const seen = glints(LATE, pools, ground, 0);
    const under = (x: number) => seen.filter((g) => Math.abs(g.x + g.w / 2 - x) <= 5);
    // The lamp in the sea, and the one on the sand a row up (the sea starts 19 under it): five each. Not the first's.
    expect(under(40).length).toBe(2 * 5);
    for (const g of seen) {
      for (let x = g.x; x < g.x + g.w; x++) for (let y = g.y; y < g.y + g.h; y++) expect(ground(x, y)).toBe("~");
      expect(g.colour).toEqual(LAMP_LIGHT);
      // Laid over the water, which still shows through it (how warm it reads is the test after the next).
      expect(g.alpha).toBeLessThan(1);
      expect(g.h === 1 || g.h === 2).toBe(true);
      expect(g.w).toBeGreaterThanOrEqual(2);
      expect(g.w).toBeLessThanOrEqual(8);
    }
    // One lamp's: down from its deck's edge over about twenty pixels, narrower and dimmer each.
    const one = seen.filter((g) => Math.abs(g.x + g.w / 2 - 40) <= 5 && g.y > 205).sort((a, b) => a.y - b.y);
    expect(one.map((g) => g.y - 205)).toEqual([1, 6, 11, 16, 21]);
    for (let i = 1; i < one.length; i++) {
      expect(one[i].w).toBeLessThanOrEqual(one[i - 1].w);
      expect(one[i].alpha).toBeLessThan(one[i - 1].alpha);
    }
    // None by day, and none from a lamp far from the water.
    expect(glints(DAY, pools, ground, 0)).toEqual([]);
    expect(glints(LATE, poolsFor([{ name: "lamp", x: 0, y: 0, w: 16, h: 16 }], () => null), ground, 0)).toEqual([]);
  });

  it("shifts each dash a pixel every 0.4 seconds, and keeps them still for a visitor who asked for less motion", () => {
    const at = (clock: number) => glints(LATE, pools, ground, clock).map((g) => g.x);
    expect(at(0.39)).toEqual(at(0));
    expect(at(0.4)).not.toEqual(at(0));
    const still = at(0);
    for (const clock of [0.4, 0.8, 1.2, 1.6]) at(clock).forEach((x, i) => expect(Math.abs(x - still[i])).toBeLessThanOrEqual(2));
  });

  // The lead's look at the page, 2026-12-18: the dashes were the lamp's colour added at half strength to the dark sea,
  // which came out pale blue (about 149,187,223 late), a cold light where every lamp on land is warm.
  it("lays the dashes over the dark water warm, at every hour the lamps are lit: more red than blue over every colour of the sea", () => {
    // Every colour of the sea's picture: the four water frames the scene shows in turn under the town.
    const atlas = decodePNG(readFileSync(`public/town/art/${art.atlas.file}`));
    const sea = new Map<string, Rgb>();
    for (let i = 0; i < 4; i++) {
      const [fx, fy, w, h] = art.frames[`water.${i}` as keyof typeof art.frames];
      for (let y = fy; y < fy + h; y++)
        for (let x = fx; x < fx + w; x++) {
          const p = (y * atlas.w + x) * 4;
          const rgb: Rgb = [atlas.data[p], atlas.data[p + 1], atlas.data[p + 2]];
          sea.set(rgb.join(","), rgb);
        }
    }
    expect(sea.size).toBeGreaterThan(1);
    let lit = 0;
    for (const phase of TOWN_PHASES)
      for (const weather of TOWN_WEATHERS) {
        const light = worldLight(phase, weather);
        if (light.glow <= 0) continue;
        lit++;
        // The hour as the scene takes it, whose light it multiplies over the sea before the dashes are laid on top.
        const t = hslHex(light.tint);
        const hour: HourLight = { tint: [(t >> 16) & 255, (t >> 8) & 255, t & 255], glow: light.glow };
        const seen = glints(hour, pools, ground, 0);
        expect(seen.length, `${phase}, ${weather}`).toBe(glints(LATE, pools, ground, 0).length);
        for (const g of seen)
          for (const water of sea.values()) {
            const [r, , b] = water.map((c, i) => ((c * hour.tint[i]) / 255) * (1 - g.alpha) + g.colour[i] * g.alpha);
            expect(r, `${phase}, ${weather}: a dash ${g.w} wide over ${water}`).toBeGreaterThan(b);
          }
      }
    // Evening and late in every weather, and a storm by day.
    expect(lit).toBe(2 * TOWN_WEATHERS.length + 2);
  });

  it("steps a pool's bands softly on pale ground: a pixel's dither, every other pixel, just past each band's edge", () => {
    const pool: Pool = { x: 50, y: 50, rx: 20, ry: 10, colour: LAMP_LIGHT };
    // Row 50's outer band runs from 30 to 69: 70 is lit (70 + 50 is even), 29 and 71 are not.
    expect(tintAt(LATE, [pool], 69, 50)).not.toEqual([...LATE.tint]);
    expect(tintAt(LATE, [pool], 70, 50)).toEqual(tintAt(LATE, [pool], 69, 50));
    expect(tintAt(LATE, [pool], 71, 50)).toEqual([...LATE.tint]);
    expect(tintAt(LATE, [pool], 29, 50)).toEqual([...LATE.tint]);
  });

  it("keeps a person in a coloured pool as bright as it makes them, but its colour two thirds of the way to a lamp's", () => {
    const cyan: Pool = { x: 50, y: 50, rx: 20, ry: 10, colour: [0, 200, 255] };
    expect(tintAt(LATE, [cyan], 50, 50)).toEqual([0, 200, 255]);
    expect(tintAt(LATE, [cyan], 50, 50, PERSON_LIFT)).toEqual([170, 221, 208]);
  });
});
