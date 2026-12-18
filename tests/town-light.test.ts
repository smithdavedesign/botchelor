import { describe, expect, it } from "vitest";
import { LAMP_LIGHT, PERSON_LIFT, WINDOW_LIGHT, isLamp, lightGround, lightRows, poolsFor, tintAt, type HourLight, type Lit, type Rgb } from "@/lib/town-light";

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
