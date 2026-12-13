import { describe, expect, it } from "vitest";
import {
  FIXED_STEP,
  TILE,
  WALK_TILES_PER_SECOND,
  cameraFor,
  centreOf,
  easeCamera,
  findPath,
  fits,
  followPath,
  facingToward,
  inReach,
  stepWalker,
  stepsFor,
  tileKey,
  tileOf,
  type Walker,
  type WorldMap,
} from "@/lib/town-walk";

// A small yard: grass inside a ring of trees, a building in the middle, a lake tile, a fenced corner.
const map: WorldMap = {
  cols: 8,
  rows: 7,
  grid: [
    "tttttttt",
    "tggggggt",
    "tgBBgglt",
    "tgBBgggt",
    "tggggggt",
    "tghhgggt",
    "tttttttt",
  ],
};
const none = new Set<number>();
const at = (tx: number, ty: number): Walker => ({ ...centreOf({ tx, ty }), facing: "down", moving: false });
const run = (w: Walker, dir: { dx: number; dy: number }, seconds: number, blocked = none): Walker => {
  for (let i = 0; i < Math.round(seconds / FIXED_STEP); i++) w = stepWalker(w, dir, FIXED_STEP, map, blocked);
  return w;
};

describe("the town's game core: walking (lib/town-walk.ts)", () => {
  it("walks at the same speed in every direction, a diagonal no faster", () => {
    const a = run(at(4, 4), { dx: 1, dy: 0 }, 0.25);
    expect(a.x - centreOf({ tx: 4, ty: 4 }).x).toBeCloseTo(WALK_TILES_PER_SECOND * TILE * 0.25, 0);
    expect(a.facing).toBe("right");
    expect(a.moving).toBe(true);
    const start = at(4, 4);
    const d = run(start, { dx: 1, dy: -1 }, 0.1);
    expect(Math.hypot(d.x - start.x, d.y - start.y)).toBeCloseTo(WALK_TILES_PER_SECOND * TILE * 0.1, 0);
    // Twice the input is still one walking speed.
    const fast = run(at(4, 4), { dx: 5, dy: 0 }, 0.25);
    expect(fast.x).toBeCloseTo(a.x, 5);
  });

  it("stops at a wall, a building, water and a fence, and never ends up inside one", () => {
    for (const [from, dir] of [
      [at(1, 1), { dx: -1, dy: 0 }],
      [at(1, 2), { dx: 1, dy: 0 }],
      [at(5, 2), { dx: 1, dy: 0 }],
      [at(2, 4), { dx: 0, dy: 1 }],
    ] as const) {
      const w = run(from, dir, 2);
      expect(fits(map, none, w.x, w.y)).toBe(true);
      expect(Math.hypot(w.x - from.x, w.y - from.y)).toBeLessThan(TILE * 0.6);
      expect(w.moving).toBe(false);
    }
  });

  it("slides along a wall when pushed into it at an angle", () => {
    const from = at(1, 4);
    const w = run(from, { dx: -1, dy: -1 }, 0.4);
    expect(w.x).toBeCloseTo(from.x - (0.5 - 0.28) * TILE, 0);
    expect(w.y).toBeLessThan(from.y - TILE);
    expect(w.moving).toBe(true);
  });

  it("treats a tile someone stands on as closed", () => {
    const blocked = new Set([tileKey(5, 4)]);
    const w = run(at(4, 4), { dx: 1, dy: 0 }, 1, blocked);
    expect(tileOf(w.x, w.y)).toEqual({ tx: 4, ty: 4 });
  });

  it("stands still with no input, and says so", () => {
    const w = stepWalker({ ...at(4, 4), moving: true }, { dx: 0, dy: 0 }, FIXED_STEP, map, none);
    expect(w.moving).toBe(false);
    expect(w.x).toBe(at(4, 4).x);
  });
});

describe("the town's game core: finding the way", () => {
  it("finds the shortest way round a building, over open tiles only, one step at a time", () => {
    const path = findPath(map, none, { tx: 1, ty: 2 }, { tx: 4, ty: 2 })!;
    expect(path[path.length - 1]).toEqual({ tx: 4, ty: 2 });
    expect(path).toHaveLength(5);
    let prev = { tx: 1, ty: 2 };
    for (const t of path) {
      expect(Math.abs(t.tx - prev.tx) + Math.abs(t.ty - prev.ty)).toBe(1);
      expect("g").toContain(map.grid[t.ty][t.tx]);
      prev = t;
    }
  });

  it("leads to the nearest open tile when the goal is a wall, a person or out of reach", () => {
    const toBuilding = findPath(map, none, { tx: 1, ty: 4 }, { tx: 2, ty: 3 })!;
    const end = toBuilding[toBuilding.length - 1];
    expect(Math.abs(end.tx - 2) + Math.abs(end.ty - 3)).toBe(1);
    const person = new Set([tileKey(6, 4)]);
    const toPerson = findPath(map, person, { tx: 1, ty: 4 }, { tx: 6, ty: 4 })!;
    const beside = toPerson[toPerson.length - 1];
    expect(Math.abs(beside.tx - 6) + Math.abs(beside.ty - 4)).toBe(1);
    expect(findPath(map, none, { tx: 3, ty: 4 }, { tx: 3, ty: 4 })).toEqual([]);
  });

  it("walks a found path to its end and stops on the tile's centre", () => {
    let w = at(1, 2);
    let path = findPath(map, none, { tx: 1, ty: 2 }, { tx: 6, ty: 4 })!;
    for (let i = 0; i < 600 && path.length; i++) {
      const f = followPath(w, path);
      path = f.rest;
      w = stepWalker(w, f.dir, FIXED_STEP, map, none);
    }
    expect(path).toEqual([]);
    const c = centreOf({ tx: 6, ty: 4 });
    expect(Math.hypot(w.x - c.x, w.y - c.y)).toBeLessThan(3);
  });
});

describe("the town's game core: camera, reach and the clock", () => {
  it("keeps you in the middle and never shows past the map's edge", () => {
    const big: WorldMap = { cols: 40, rows: 30, grid: [] };
    expect(cameraFor(1000, 700, 400, 300, big)).toEqual({ x: 800, y: 550 });
    expect(cameraFor(10, 10, 400, 300, big)).toEqual({ x: 0, y: 0 });
    expect(cameraFor(40 * TILE, 30 * TILE, 400, 300, big)).toEqual({ x: 40 * TILE - 400, y: 30 * TILE - 300 });
    // A map smaller than the view stays put.
    expect(cameraFor(100, 100, 4000, 3000, big)).toEqual({ x: 0, y: 0 });
  });

  it("eases the camera toward its place, the same however the time is cut up, and lands exactly", () => {
    const want = { x: 500, y: 0 };
    let once = easeCamera({ x: 0, y: 0 }, want, 0.1);
    let twice = easeCamera(easeCamera({ x: 0, y: 0 }, want, 0.05), want, 0.05);
    expect(once.x).toBeCloseTo(twice.x, 5);
    expect(once.x).toBeGreaterThan(0);
    expect(once.x).toBeLessThan(500);
    for (let i = 0; i < 200; i++) once = easeCamera(once, want, 1 / 60);
    expect(once).toEqual(want);
    twice = once;
  });

  it("offers the nearest person in reach, the one you face on a tie, then a doorstep, then nothing", () => {
    const you: Walker = { ...centreOf({ tx: 4, ty: 4 }), facing: "right", moving: false };
    const left = { id: "left", ...centreOf({ tx: 3, ty: 4 }) };
    const right = { id: "right", ...centreOf({ tx: 5, ty: 4 }) };
    const far = { id: "far", ...centreOf({ tx: 1, ty: 1 }) };
    expect(inReach(you, [left, right, far], [])).toEqual({ kind: "person", id: "right" });
    expect(inReach({ ...you, facing: "left" }, [left, right, far], [])).toEqual({ kind: "person", id: "left" });
    // The one you walked up to and face wins over someone a little nearer at your side.
    const beside = { id: "beside", x: you.x, y: you.y - 0.8 * TILE };
    expect(inReach(you, [right, beside], [])).toEqual({ kind: "person", id: "right" });
    expect(facingToward(you, right.x, right.y)).toBe("right");
    expect(facingToward(you, you.x + 3, you.y - 40)).toBe("up");
    expect(inReach(you, [far], [{ key: "cafe", tx: 4, ty: 4 }])).toEqual({ kind: "door", key: "cafe" });
    expect(inReach(you, [far], [{ key: "cafe", tx: 6, ty: 4 }])).toBeNull();
    // Someone behind a gate can be talked to from a little further off.
    const gate = { id: "gate", ...centreOf({ tx: 4, ty: 2 }) };
    expect(inReach(you, [gate], [])).toBeNull();
    expect(inReach(you, [{ ...gate, inside: true }], [])).toEqual({ kind: "person", id: "gate" });
  });

  it("runs whole fixed steps for the time that passed, carries the rest, and never tries to catch up a long absence", () => {
    const a = stepsFor(0, FIXED_STEP * 2.5);
    expect(a.steps).toBe(2);
    expect(a.carry).toBeCloseTo(FIXED_STEP * 0.5, 6);
    expect(stepsFor(a.carry, FIXED_STEP * 0.5).steps).toBe(1);
    expect(stepsFor(0, 30).steps).toBe(15);
  });
});
