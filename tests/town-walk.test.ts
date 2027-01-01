import { afterEach, describe, expect, it, vi } from "vitest";
import { createGame } from "@/app/town/TownGame";
import art from "@/lib/town-art.json";
import { buildWorld } from "@/lib/town-world";
import {
  ART_TILE,
  FIXED_STEP,
  HALF_BODY,
  MAX_DENSITY,
  TILE,
  WALK_TILES_PER_SECOND,
  cameraFor,
  canvasPerArt,
  centreOf,
  doorCamera,
  easeCamera,
  findPath,
  findPathBeside,
  firstCamera,
  fits,
  floorAt,
  floorUnder,
  followPath,
  facingToward,
  inReach,
  leanToward,
  letterScale,
  padLift,
  padPoints,
  padPress,
  raiseFor,
  stepWalker,
  stepsFor,
  tileKey,
  tileOf,
  viewScale,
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

  it("steps over into a gap one tile wide when you walk at it off to one side, and stops at the wall beside it", () => {
    // A way through a row of buildings, and one through a fence beside it.
    const gap: WorldMap = { cols: 7, rows: 5, grid: ["ttttttt", "tgggggt", "tBBgBBt", "tgggggt", "ttttttt"] };
    const side: WorldMap = { cols: 5, rows: 7, grid: ["ttttt", "tghgt", "tghgt", "tgggt", "tghgt", "tghgt", "ttttt"] };
    const walk = (m: WorldMap, w: Walker, dx: number, dy: number, blocked = none) => {
      for (let i = 0; i < 60; i++) {
        const next = stepWalker(w, { dx, dy }, FIXED_STEP, m, blocked);
        expect(Math.hypot(next.x - w.x, next.y - w.y), "no faster than walking").toBeLessThanOrEqual(WALK_TILES_PER_SECOND * TILE * FIXED_STEP + 1e-9);
        w = next;
      }
      return tileOf(w.x, w.y);
    };
    for (let off = 0.02; off < 1; off += 0.06) {
      expect(walk(gap, { ...at(3, 3), x: (3 + off) * TILE }, 0, -1).ty, `up, ${off}`).toBe(1);
      expect(walk(gap, { ...at(3, 1), x: (3 + off) * TILE }, 0, 1).ty, `down, ${off}`).toBe(3);
      expect(walk(side, { ...at(1, 3), y: (3 + off) * TILE }, 1, 0).tx, `across, ${off}`).toBe(3);
    }
    // Your middle in front of the wall, or somebody standing in the gap: that is the end of it.
    expect(walk(gap, { ...at(2, 3), x: 2.9 * TILE }, 0, -1)).toEqual({ tx: 2, ty: 3 });
    expect(walk(gap, { ...at(3, 3), x: 3.1 * TILE }, 0, -1, new Set([tileKey(3, 2)])).ty).toBe(3);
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

describe("the town's game core: walking up to somebody", () => {
  const end = (way: { tx: number; ty: number }[] | null, from: { tx: number; ty: number }) => way?.[way.length - 1] ?? from;

  it("stops two tiles to their side, the nearer one, with clear ground between, so you don't stand in front of them or touch", () => {
    // Someone stands at 4,4 with grass on both sides.
    const them = { tx: 4, ty: 4 };
    const blocked = new Set([tileKey(them.tx, them.ty)]);
    expect(end(findPathBeside(map, blocked, { tx: 1, ty: 4 }, them), { tx: 1, ty: 4 })).toEqual({ tx: 2, ty: 4 });
    expect(end(findPathBeside(map, blocked, { tx: 6, ty: 5 }, them), { tx: 6, ty: 5 })).toEqual({ tx: 6, ty: 4 });
    // From right below them, round to a side. The plain way would have stayed where it is.
    expect(findPath(map, blocked, { tx: 4, ty: 5 }, them)).toEqual([]);
    expect(end(findPathBeside(map, blocked, { tx: 4, ty: 5 }, them), { tx: 4, ty: 5 })).toEqual({ tx: 6, ty: 4 });
    // Already there: nothing to walk.
    expect(findPathBeside(map, blocked, { tx: 2, ty: 4 }, them)).toEqual([]);
    // Two tiles apart, there is about a tile of clear ground between the two outlines, and the Talk button still shows.
    const gap = 2 * TILE - 2 * HALF_BODY;
    expect(gap).toBeGreaterThan(0.8 * TILE);
    expect(inReach({ ...centreOf({ tx: 2, ty: 4 }), facing: "right", moving: false }, [{ id: "them", ...centreOf(them) }], [])).toEqual({ kind: "person", id: "them" });
    // Somebody else on the tile between: never two off past them, with the other one between the two of you.
    const crowd = new Set([tileKey(4, 4), tileKey(3, 4)]);
    expect(end(findPathBeside(map, crowd, { tx: 1, ty: 4 }, them), { tx: 1, ty: 4 })).not.toEqual({ tx: 2, ty: 4 });
    expect(end(findPathBeside(map, crowd, { tx: 6, ty: 5 }, them), { tx: 6, ty: 5 })).toEqual({ tx: 6, ty: 4 });
  });

  // The final review: two on a date stand two along and a row apart (lib/town-now.ts BESIDE). Walked up to from the other
  // one's side, you stopped two off right over them, and from there they were nearer to talk to than the one you came for.
  it("never stops two off where somebody a row up or down is in reach before the one you walked up to", () => {
    const field: WorldMap = { cols: 40, rows: 40, grid: Array.from({ length: 40 }, () => "g".repeat(40)) };
    const ann = { tx: 20, ty: 20 };
    // Beside the spot two off, or beside the ground between: a row up or down, on either side of her.
    for (const dx of [2, 1, -2, -1])
      for (const dy of [1, -1])
        for (const from of [{ tx: 26, ty: 20 }, { tx: 14, ty: 20 }]) {
          const bo = { tx: ann.tx + dx, ty: ann.ty + dy };
          const stop = centreOf(end(findPathBeside(field, new Set([tileKey(ann.tx, ann.ty), tileKey(bo.tx, bo.ty)]), from, ann), from));
          const them = centreOf(ann);
          const you: Walker = { ...stop, facing: facingToward(stop, them.x, them.y), moving: false };
          expect(inReach(you, [{ id: "ann", ...them }, { id: "bo", ...centreOf(bo) }], []), `Bo at ${bo.tx},${bo.ty}, from ${from.tx},${from.ty}`).toEqual({ kind: "person", id: "ann" });
        }
    // Somebody two rows down is in no row of theirs: still two off, on the near side.
    expect(end(findPathBeside(field, new Set([tileKey(ann.tx, ann.ty), tileKey(22, 22)]), { tx: 26, ty: 20 }, ann), { tx: 26, ty: 20 })).toEqual({ tx: 22, ty: 20 });
  });

  it("goes to the nearest tile where a side is taken, shut off or a long way round", () => {
    // Beside the building's corner: one side is its wall, the other is taken by somebody else.
    const them = { tx: 4, ty: 3 };
    const blocked = new Set([tileKey(them.tx, them.ty), tileKey(5, 3)]);
    expect(end(findPathBeside(map, blocked, { tx: 4, ty: 5 }, them), { tx: 4, ty: 5 })).toEqual({ tx: 4, ty: 4 });
    // Inside a building: the way leads to the nearest open ground, as to a doorstep.
    expect(findPathBeside(map, none, { tx: 1, ty: 4 }, { tx: 2, ty: 3 })).toEqual(findPath(map, none, { tx: 1, ty: 4 }, { tx: 2, ty: 3 }));
  });
});

describe("the town's game core: camera, reach and the clock", () => {
  it("keeps you in the middle and never shows past the map's edge", () => {
    const big: WorldMap = { cols: 40, rows: 30, grid: [] };
    expect(cameraFor(1000, 700, 400, 900, big)).toEqual({ x: 800, y: 250 });
    expect(cameraFor(10, 10, 400, 300, big)).toEqual({ x: 0, y: 0 });
    expect(cameraFor(40 * TILE, 30 * TILE, 400, 300, big)).toEqual({ x: 40 * TILE - 400, y: 30 * TILE - 300 });
    // A map smaller than the view stays put.
    expect(cameraFor(100, 100, 4000, 3000, big)).toEqual({ x: 0, y: 0 });
  });

  it("leans just far enough to have somebody in the view too, and never past the map's edge", () => {
    const big: WorldMap = { cols: 40, rows: 30, grid: [] };
    const cam = { x: 800, y: 550 };
    const who = (x: number, y = 700) => leanToward(cam, { x, y }, 400, 300, big);
    // In the view already, a tile from its side: nothing to do.
    expect(who(1200 - TILE)).toEqual(cam);
    // At the right-hand side, and past it: as far as puts them a tile inside. The same to the left.
    expect(who(1200)).toEqual({ x: 800 + TILE, y: 550 });
    expect(who(1250)).toEqual({ x: 850 + TILE, y: 550 });
    expect(who(780)).toEqual({ x: 780 - TILE, y: 550 });
    // Too far off to have both of you in a view this size, or out of sight above or below.
    expect(who(1400)).toEqual(cam);
    expect(who(1250, 549)).toEqual(cam);
    expect(who(1250, 851)).toEqual(cam);
    expect(leanToward({ x: 10, y: 550 }, { x: 20, y: 700 }, 400, 300, big)).toEqual({ x: 0, y: 550 });
    expect(leanToward({ x: 40 * TILE - 410, y: 550 }, { x: 40 * TILE - 20, y: 700 }, 400, 300, big)).toEqual({ x: 40 * TILE - 400, y: 550 });
  });

  // On Neon Mile at 320 by 640 you arrive a tile and a half from the map's west edge, 60 from the window's side, and the
  // camera leant a third of the window toward whoever greets you: you were 40 off the screen.
  it("never leans so far that you come within a tile of the view's side", () => {
    const big: WorldMap = { cols: 40, rows: 30, grid: [] };
    const you = { x: 72, y: 700 };
    const cam = cameraFor(you.x, you.y, 384, 600, big);
    expect(cam.x).toBe(0);
    const greeter = { x: 456, y: 604 };
    expect(leanToward(cam, greeter, 384, 600, big).x, "without you to keep").toBe(120);
    expect(leanToward(cam, greeter, 384, 600, big, 0, you)).toEqual({ x: you.x - TILE, y: cam.y });
    // In the middle of the view, the lean is the same as ever.
    const mid = { x: 1000, y: 700 };
    const there = cameraFor(mid.x, mid.y, 384, 600, big);
    expect(leanToward(there, { x: mid.x + 200, y: 650 }, 384, 600, big, 0, mid)).toEqual(leanToward(there, { x: mid.x + 200, y: 650 }, 384, 600, big));
    // And the first camera of a visit keeps you so.
    expect(firstCamera(you, 384, 600, big, { greeter }).x).toBe(you.x - TILE);
  });

  it("looks past the map's west side by the room a pad takes there, and past no other", () => {
    const big: WorldMap = { cols: 40, rows: 30, grid: [] };
    // At the south-west corner, in a window 400 by 900: without room your feet are 100 from its side and 10 from its foot.
    expect(cameraFor(100, 30 * TILE - 10, 400, 900, big)).toEqual({ x: 0, y: 30 * TILE - 900 });
    // With 200 of it you are in the middle again sideways; the south has none.
    expect(cameraFor(100, 30 * TILE - 10, 400, 900, big, 200)).toEqual({ x: -100, y: 30 * TILE - 900 });
    expect(cameraFor(0, 30 * TILE, 4000, 900, big, 200).x).toBe(-200);
    // Nor have the north and the east, and in the middle of the map nothing changes.
    expect(cameraFor(40 * TILE, 10, 400, 900, big, 200)).toEqual({ x: 40 * TILE - 400, y: 0 });
    expect(cameraFor(1000, 700, 400, 900, big, 200)).toEqual(cameraFor(1000, 700, 400, 900, big));
    // Whoever greets you can pull the camera into that room too, and not past it.
    expect(leanToward({ x: 10, y: 550 }, { x: 20, y: 700 }, 400, 300, big, 200)).toEqual({ x: 20 - TILE, y: 550 });
    expect(leanToward({ x: -190, y: 550 }, { x: -170, y: 700 }, 400, 300, big, 200)).toEqual({ x: -200, y: 550 });
  });

  it("raises the camera just far enough to show all of what somebody says, and never loses you for it", () => {
    const cam = { x: 300, y: 1000 };
    // Their words reach 260 over their feet: with their feet at 1300 that is all in the view already.
    expect(raiseFor(cam, { y: 1300, above: 260 }, 1350, 600, 24)).toBe(cam);
    // Standing higher up, the top of it is 60 out of the view: the camera goes up by that much, and stays where it is sideways.
    expect(raiseFor(cam, { y: 1200, above: 260 }, 1350, 600, 24)).toEqual({ x: 300, y: 940 });
    // In a low window that would put your own feet under its foot: it stops with them 24 above it, and their words are cut.
    expect(raiseFor(cam, { y: 1200, above: 260 }, 1350, 380, 24)).toEqual({ x: 300, y: 994 });
    // You that low already: nothing to give. And never above the top of the map.
    expect(raiseFor(cam, { y: 1200, above: 260 }, 1350, 360, 24)).toBe(cam);
    expect(raiseFor({ x: 0, y: 50 }, { y: 100, above: 260 }, 200, 600, 24)).toEqual({ x: 0, y: 0 });
  });

  it("keeps your feet clear of what stands across the foot of the view where you stand, and of nothing off to the side", () => {
    const box = (left: number, top: number, right: number, bottom: number) => ({ left, top, right, width: right - left, height: bottom - top });
    // A phone 390 by 664 held upright: its pad takes the window's foot, so the view ends 496 down. You stand in the middle,
    // 195 across, drawn 21 either side of your feet and 9 below them.
    const upright = (...boxes: ReturnType<typeof box>[]) => floorUnder(boxes, 195, 21, 496, 9);
    // The first-run hint across the middle, its top 419 down: your feet keep 77 above the view's foot, and your shadow's 9.
    expect(upright(box(12, 419, 378, 496))).toBe(86);
    // The highest of what is there.
    expect(upright(box(12, 419, 378, 496), box(60, 380, 330, 470))).toBe(125);
    // In a corner, clear of you; put away by the stylesheet, with no box, even where the browser puts it in the middle (a
    // box as wide as nothing, or as tall); down in the pad's own strip: nothing to keep above.
    expect(upright(box(230, 300, 378, 496))).toBe(0);
    expect(upright(box(195, 300, 195, 300))).toBe(0);
    expect(upright(box(180, 300, 210, 300), box(195, 300, 195, 496))).toBe(0);
    expect(upright(box(12, 520, 378, 600))).toBe(0);
    // Beside the pad on a phone 320 wide and 453 high, the hint starts 8 past the middle: it is under your side all the same.
    expect(floorUnder([box(168, 331, 308, 441)], 160, 22.5, 453, 10)).toBe(132);
  });

  it("sets your feet lower in a low window, so a building shows whole from its doorstep", () => {
    const big: WorldMap = { cols: 40, rows: 60, grid: [] };
    // Half of this window is 70 short of a building's height: your feet go 70 under the middle.
    expect(cameraFor(1000, 1400, 1200, 700, big).y).toBe(1400 - 420);
    // A very low one would need more than it can give: a seventh of it, and the rest is street in front of you.
    expect(cameraFor(1000, 1400, 1200, 350, big).y).toBe(1400 - 225);
  });

  it("enlarges the world so an art pixel is a whole number of device pixels, about 13 tiles across the shorter side", () => {
    // A laptop: 64-pixel tiles, four screen pixels to an art pixel.
    expect(viewScale(1440, 900, 1)).toBeCloseTo(4 / 3, 10);
    // A big monitor: five to one. A phone at three device pixels a CSS pixel: seven device pixels to an art pixel.
    expect(viewScale(1920, 1080, 1)).toBeCloseTo(5 / 3, 10);
    expect(viewScale(390, 844, 3)).toBeCloseTo(7 / 9, 10);
    expect(viewScale(768, 1024, 2)).toBeCloseTo(7 / 6, 10);
    for (const dpr of [1, 1.25, 1.5, 2, 2.625, 3])
      for (const [w, h] of [[320, 568], [390, 844], [844, 390], [768, 1024], [1280, 720], [1440, 900], [2560, 1440], [5120, 1440]]) {
        const k = viewScale(w, h, dpr);
        const devicePerArt = k * (TILE / ART_TILE) * dpr;
        expect(Math.abs(devicePerArt - Math.round(devicePerArt))).toBeLessThan(1e-9);
        expect(devicePerArt).toBeGreaterThanOrEqual(2);
        // A tile is never smaller than a thumb can hit, and the whole town never fits on one screen.
        expect(k * TILE).toBeGreaterThanOrEqual(30);
        expect(k * TILE).toBeLessThanOrEqual(96);
      }
    // A missing or silly density is read as one.
    expect(viewScale(1440, 900, 0)).toBeCloseTo(4 / 3, 10);
    expect(viewScale(1440, 900, Number.NaN)).toBeCloseTo(4 / 3, 10);
    // A screen denser than the picture is drawn at counts as that dense: the snap is to the pixels the picture really
    // has (seven of them to an art pixel on this phone), which the browser then stretches evenly.
    expect(MAX_DENSITY).toBe(3);
    for (const dpr of [3.5, 4, 5]) expect(viewScale(412, 915, dpr)).toBe(viewScale(412, 915, MAX_DENSITY));
    expect(viewScale(412, 915, 3.5) * (TILE / ART_TILE) * MAX_DENSITY).toBeCloseTo(7, 10);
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
    const gate = { id: "gate", x: you.x, y: you.y - 2.4 * TILE };
    expect(inReach(you, [gate], [])).toBeNull();
    expect(inReach(you, [{ ...gate, inside: true }], [])).toEqual({ kind: "person", id: "gate" });
  });

  it("on a doorstep with people round it, what you face has the button: the door when you are turned to it, somebody in reach any other way", () => {
    const at = { tx: 4, ty: 4 };
    const step = [{ key: "jazz_bar", ...at }];
    const you = (facing: Walker["facing"]): Walker => ({ ...centreOf(at), facing, moving: false });
    // Three of the bar's people, as a street stands them: beside the door on each side, and a tile down the street.

    const crowd = [
      { id: "left", ...centreOf({ tx: 3, ty: 4 }) },
      { id: "right", ...centreOf({ tx: 5, ty: 3 }) },
      { id: "below", ...centreOf({ tx: 4, ty: 5 }) },
    ];

    // Out of the door you face the street, and whoever is nearest that way has the button, as before.
    expect(inReach(you("down"), crowd, step)).toEqual({ kind: "person", id: "below" });
    expect(inReach(you("left"), crowd, step)).toEqual({ kind: "person", id: "left" });
    expect(inReach(you("right"), crowd, step)).toEqual({ kind: "person", id: "right" });
    // Turned to the door (walking up to it, or pressing toward it where you stand), it is the door's.
    expect(inReach(you("up"), crowd, step)).toEqual({ kind: "door", key: "jazz_bar" });
    // Off the doorstep, facing the same way, nothing has changed: there is no door where you stand.
    expect(inReach({ ...centreOf({ tx: 4, ty: 5 }), facing: "up", moving: false }, [crowd[0], crowd[1]], step)).toEqual({ kind: "person", id: "left" });
    // Somebody inside the place, seen through its gate, is who you came to that door for: facing it is facing them.
    const inside = { id: "inside", x: centreOf(at).x, y: centreOf(at).y - 2.4 * TILE, inside: true };
    expect(inReach(you("up"), [inside, ...crowd], step)).toEqual({ kind: "person", id: "inside" });

    // A room's mat is a door the other way: its doorway is below it. You arrive facing down, as everybody stands, so
    // the mat has the button though somebody stands within reach; turned up into the room, they have it.
    const mat = [{ key: "out", ...at, toward: "down" as const }];
    const near = [{ id: "near", ...centreOf({ tx: 5, ty: 3 }) }];
    expect(inReach(you("down"), near, mat)).toEqual({ kind: "door", key: "out" });
    expect(inReach(you("up"), near, mat)).toEqual({ kind: "person", id: "near" });
    expect(inReach(you("right"), near, mat)).toEqual({ kind: "person", id: "near" });
    // With nobody about, a doorstep is the door's whichever way you look.

    for (const facing of ["up", "down", "left", "right"] as const) expect(inReach(you(facing), [], step)).toEqual({ kind: "door", key: "jazz_bar" });
  });

  it("runs whole fixed steps for the time that passed, carries the rest, and never tries to catch up a long absence", () => {
    const a = stepsFor(0, FIXED_STEP * 2.5);
    expect(a.steps).toBe(2);
    expect(a.carry).toBeCloseTo(FIXED_STEP * 0.5, 6);
    expect(stepsFor(a.carry, FIXED_STEP * 0.5).steps).toBe(1);
    expect(stepsFor(0, 30).steps).toBe(15);
  });

  it("walks where the newest finger still on the pad points, and stands once the last one lifts", () => {
    const left = { id: 1, dx: -1, dy: 0 };
    const up = { id: 2, dx: 0, dy: -1 };
    const still = { dx: 0, dy: 0 };
    expect(padPoints([])).toEqual(still);
    // A thumb on Walk left, then a finger on Walk up: the newer press wins.
    let held = padPress([], left);
    expect(padPoints(held)).toEqual({ dx: -1, dy: 0 });
    held = padPress(held, up);
    expect(padPoints(held)).toEqual({ dx: 0, dy: -1 });
    // The thumb lifts and the finger still holds Walk up: you walk on. Any lift used to stop you.
    held = padLift(held, 1);
    expect(padPoints(held)).toEqual({ dx: 0, dy: -1 });
    expect(padPoints(padLift(held, 2))).toEqual(still);
    // The finger lifting first leaves the thumb's direction, which was held all along.
    expect(padPoints(padLift(padPress(padPress([], left), up), 2))).toEqual({ dx: -1, dy: 0 });
    // One finger holds one direction, its newest: pressing again, when its lift went unheard, takes the place of its first.
    held = padPress(padPress(padPress([], left), up), { id: 1, dx: 1, dy: 0 });
    expect(held).toHaveLength(2);
    expect(padPoints(held)).toEqual({ dx: 1, dy: 0 });
    expect(padPoints(padLift(held, 1))).toEqual({ dx: 0, dy: -1 });
    // A lift heard twice (a button hears a finger leave as well as lift) changes nothing the second time.
    expect(padLift(padLift(held, 1), 1)).toEqual([up]);
    // And the list handed in is left as it was: the page keeps it between presses.
    const kept = [left, up];
    padPress(kept, { id: 3, dx: 0, dy: 1 });
    padLift(kept, 1);
    expect(kept).toEqual([left, up]);
  });
});

const SCREENS: readonly (readonly [w: number, h: number, dpr: number, what: string])[] = [
  [1440, 900, 1, "a laptop"],
  [1440, 900, 2, "a retina laptop"],
  [1920, 1080, 1, "a big screen"],
  [2560, 1440, 1, "a bigger one"],
  [390, 844, 3, "a phone"],
  [360, 800, 3, "a small phone"],
  [412, 915, 2.625, "a phone with an odd density"],
  [844, 390, 3, "a phone on its side"],
  [768, 1024, 2, "a tablet"],
  [1280, 720, 1.25, "a laptop at 125%"],
  [1600, 1000, 0.9, "a plain screen zoomed out to 90%"],
  [1920, 1200, 0.75, "one zoomed out to 75%"],
  [2880, 1800, 0.5, "one zoomed out to half"],
];

describe("the town's game core: whole pixels on every screen", () => {
  it("puts every font pixel on a whole number of device pixels, at least one and a quarter CSS pixels big", () => {
    for (const [w, h, dpr, what] of SCREENS) {
      const letter = letterScale(viewScale(w, h, dpr), dpr);
      const device = letter * dpr;
      expect(device, what).toBeCloseTo(Math.round(device), 6);
      // A capital is seven font pixels tall: under nine CSS pixels it stops being readable.
      expect(letter * 7, what).toBeGreaterThanOrEqual(8.75);
    }
  });

  it("keeps letters finer than the art, so words fit over heads and on boards", () => {
    for (const [w, h, dpr, what] of SCREENS) {
      const scale = viewScale(w, h, dpr);
      const artPixel = scale * (TILE / ART_TILE);
      expect(letterScale(scale, dpr), what).toBeLessThanOrEqual(artPixel);
    }
  });

  it("draws an art pixel as a whole number of the canvas's own pixels, at full size and after the picture was found too slow", () => {
    for (const [w, h, dpr, what] of SCREENS) {
      const full = viewScale(w, h, dpr) * (TILE / ART_TILE) * Math.min(dpr, MAX_DENSITY);
      expect(full, what).toBeCloseTo(Math.round(full), 6);
      expect(canvasPerArt(full, 0), what).toBe(Math.round(full));
      for (const halvings of [0, 1, 2, 3]) {
        const per = canvasPerArt(full, halvings);
        expect(Number.isInteger(per) && per >= 2, `${what}, halved ${halvings} times: ${per}`).toBe(true);
        expect(per, what).toBeLessThanOrEqual(canvasPerArt(full, Math.max(0, halvings - 1)));
      }
    }
  });
});

// The camera is the map's own scroll position, and a browser moves that by itself when the map's box changes size. The loop
// has to tell its scroll from a person's: one it answers by going on after you, the other it leaves alone.
describe("the town's loop: whose scroll it was (app/town/TownGame.ts)", () => {
  afterEach(() => vi.unstubAllGlobals());

  const field = {
    cols: 40,
    rows: 30,
    grid: Array.from({ length: 30 }, (_, ty) => (ty === 0 || ty === 29 ? "t".repeat(40) : `t${"g".repeat(38)}t`)),
    districts: [{ x0: 0, y0: 0, x1: 39, y1: 29, spawn: { tx: 2, ty: 15 } }],
  } satisfies WorldMap & { districts: unknown };
  const VIEW = 900;
  const PANEL = 400;
  /** You at this tile (and someone to greet you at that one), in a window 900 across and as tall, on a stand-in for the element the map scrolls in. */
  function town(tx: number, greeter?: { tx: number; ty: number }) {
    let next: ((now: number) => void) | null = null;
    let now = 0;
    vi.stubGlobal("requestAnimationFrame", (fn: (now: number) => void) => ((next = fn), 1));
    vi.stubGlobal("cancelAnimationFrame", () => {});
    vi.stubGlobal("document", { hidden: false, addEventListener() {}, removeEventListener() {} });
    vi.stubGlobal("window", { devicePixelRatio: 1 });
    const heard = new Map<string, () => void>();
    const at = { left: 0, top: 0 };
    const map = { strip: 0 };
    const within = (v: number, room: number) => Math.min(Math.max(v, 0), room);
    const stage = {
      clientWidth: VIEW,
      clientHeight: VIEW,
      get scrollWidth() {
        return field.cols * TILE + map.strip;
      },
      scrollHeight: field.rows * TILE,
      get scrollLeft() {
        return (at.left = within(at.left, this.scrollWidth - VIEW));
      },
      set scrollLeft(v: number) {
        at.left = within(v, this.scrollWidth - VIEW);
      },
      get scrollTop() {
        return at.top;
      },
      set scrollTop(v: number) {
        at.top = within(v, this.scrollHeight - VIEW);
      },
      addEventListener: (type: string, fn: () => void) => void heard.set(type, fn),
      removeEventListener() {},
    };
    const you = { style: {}, dataset: {} };
    const start = centreOf({ tx, ty: 15 });
    const game = createGame({ stage: stage as unknown as HTMLElement, you: you as unknown as HTMLElement, world: { map: field, people: [], doors: [], greeter: greeter && { id: "greeter", ...centreOf(greeter) } }, scale: 1, start, calm: false, onReach() {}, onAction() {}, onStop() {}, onFirstMove() {}, onLost() {} });
    const run = (seconds: number) => {
      for (let i = 0; i < seconds * 60; i++) next?.((now += 1000 / 60));
    };
    run(1);
    return {
      stage,
      game,
      run,
      scrolled: () => heard.get("scroll")?.(),
      // What the page does as the chat beside the map opens and shuts: the map's box grows by the strip, then the loop is told.
      panel(open: boolean) {
        map.strip = open ? PANEL : 0;
        game.setInsets({ right: map.strip });
      },
      /** Where the camera belongs with you standing here. */
      home: (open: boolean) => Math.round(cameraFor(start.x, start.y, open ? VIEW - PANEL : VIEW, VIEW, field).x),
    };
  }

  it("leaves a person's scroll alone, the first one after a panel opened too", () => {
    // At the map's west end the camera is at its edge either way, so the panel opens without a scroll to be heard.
    const west = town(2);
    expect([west.home(false), west.home(true)]).toEqual([0, 0]);
    west.panel(true);
    west.run(1);
    expect(west.stage.scrollLeft).toBe(0);
    // Tab reaches someone off screen, and the browser scrolls to them, once.
    west.stage.scrollLeft = 700;
    west.scrolled();
    west.run(1);
    expect(west.stage.scrollLeft).toBe(700);
  });

  it("goes on after you when it was the browser, fitting the scroll to a smaller box", () => {
    const east = town(29);
    east.panel(true);
    east.run(3);
    expect(east.stage.scrollLeft).toBe(east.home(true));
    // Shut, the panel takes its strip with it: less map to scroll, so the browser stops short of where the camera was.
    east.panel(false);
    expect(east.stage.scrollLeft).toBeLessThan(east.home(true));
    east.scrolled();
    east.run(3);
    expect(east.stage.scrollLeft).toBe(east.home(false));
  });

  it("has whoever greets you in the view until your first step, and you in the middle from then on", () => {
    // Ten tiles off, in a window that ends nine and a bit from you.
    const arrived = town(15, { tx: 25, ty: 14 });
    expect(arrived.stage.scrollLeft).toBe(25.5 * TILE + TILE - VIEW);
    expect(arrived.stage.scrollLeft).toBeGreaterThan(arrived.home(false));
    arrived.game.setPad(0, 1);
    arrived.run(0.5);
    arrived.game.setPad(0, 0);
    arrived.run(3);
    expect(arrived.stage.scrollLeft).toBe(arrived.home(false));
    // Someone who can't be had in it with you leaves the camera to you.
    expect(town(5, { tx: 30, ty: 14 }).stage.scrollLeft).toBe(town(5).home(false));
  });
});

describe("the town's game core: a laptop's window, the first camera and the doorstep's", () => {
  /** How many tiles of the town a window shows across and down, and how many screen pixels an art pixel is. */
  const shows = (w: number, h: number, dpr: number, fine: boolean) => {
    const k = viewScale(w, h, dpr, fine);
    return { k, across: w / (TILE * k), down: h / (TILE * k), art: (TILE / ART_TILE) * k * Math.min(dpr, MAX_DENSITY) };
  };

  it("shows a laptop about thirty tiles across and never fewer than thirteen down, an art pixel a whole number of the screen's", () => {
    // Three screen pixels to an art pixel from 1280 to 1680 wide, four at 1920: it was four at 1440, thirteen tiles down.
    for (const [w, h] of [[1280, 720], [1280, 800], [1366, 768], [1440, 900], [1536, 864], [1680, 1050]]) expect(shows(w, h, 1, true).art, `${w}x${h}`).toBe(3);
    expect(shows(1920, 1080, 1, true).art).toBe(4);
    expect(shows(1440, 900, 1, true).across).toBe(30);
    for (const [w, h, dpr] of [[1000, 700, 1], [1024, 700, 1], [1280, 520, 1], [1280, 720, 1], [1366, 641, 1], [1440, 900, 2], [1920, 1080, 1], [2560, 1440, 1], [1280, 720, 1.25], [1600, 1000, 0.9], [2880, 1800, 0.5]]) {
      const seen = shows(w, h, dpr, true);
      expect(seen.across, `${w}x${h}@${dpr}`).toBeGreaterThanOrEqual(26);
      expect(seen.across, `${w}x${h}@${dpr}`).toBeLessThanOrEqual(41);
      expect(seen.down, `${w}x${h}@${dpr}`).toBeGreaterThanOrEqual(13);
      expect(Math.abs(seen.art - Math.round(seen.art)), `${w}x${h}@${dpr}`).toBeLessThan(1e-9);
    }
  });

  it("leaves phones, tablets, touch screens and narrow or upright windows as they were", () => {
    expect(viewScale(390, 844, 3)).toBe(7 / 9);
    expect(viewScale(844, 390, 3, false)).toBe(viewScale(844, 390, 3));
    // A touch laptop (not fine), a mouse on an upright screen, a mouse in a window under a thousand wide: the old rule.
    expect(viewScale(1440, 900, 1, false)).toBe(4 / 3);
    expect(viewScale(900, 1440, 1, true)).toBe(viewScale(900, 1440, 1));
    expect(viewScale(990, 700, 1, true)).toBe(viewScale(990, 700, 1));
  });

  it("keeps your feet above what stands across the view's foot where you are, not where the middle is", () => {
    // A card from 400 to 700 across, its top 140 above the foot.
    const card = [{ left: 400, right: 700, rise: 140 }];
    expect(floorAt(card, 550)).toBe(140 + TILE / 4);
    // Off its side by more than half of you: only the half tile under your feet.
    expect(floorAt(card, 400 - HALF_BODY - 1)).toBe(TILE / 2);
    // Half of you under its corner is under it.
    expect(floorAt(card, 400 - HALF_BODY + 2)).toBe(140 + TILE / 4);
    expect(floorAt([], 10)).toBe(TILE / 2);
  });

  // The Heights: you arrive at 10,17 beside the newsstand, whoever greets you about two tiles to your left; the House
  // stands at 9,5, eleven tiles wide, its picture rising 60 art pixels above its ground (lib/town-art.json).
  const heights = buildWorld();
  const house = (() => {
    const f = (art.frames as Record<string, number[]>)["b.the_house"];
    return { left: 9 * TILE - f[4] * 3, right: 9 * TILE - f[4] * 3 + f[2] * 3, top: 5 * TILE - f[5] * 3 };
  })();
  // Its heart window, in world pixels: art 62 to 118 across, 38 to 82 down the picture.
  const heart = { left: house.left + 62 * 3, right: house.left + 118 * 3, top: house.top + 38 * 3, bottom: house.top + 82 * 3 };
  const you = centreOf({ tx: 10, ty: 17 });
  const greeter = { x: 8.5 * TILE, y: 16.5 * TILE };
  /** A window, as the page tells the loop: its scale, what the pad leaves, the bar's foot and what stands at the view's foot. */
  const windowOf = (w: number, h: number, dpr: number, fine: boolean, padFoot: number, bar: number, over: { left: number; right: number; top: number }[]) => {
    const k = viewScale(w, h, dpr, fine);
    const viewH = (h - padFoot) / k;
    return { k, viewW: w / k, viewH, look: { greeter, sight: house, ceiling: bar / k, over: over.map((b) => ({ left: b.left / k, right: b.right / k, rise: (h - padFoot - b.top) / k })) } };
  };
  const inView = (cam: { x: number; y: number }, viewW: number, viewH: number, p: { x: number; y: number }) => p.x >= cam.x && p.x <= cam.x + viewW && p.y >= cam.y && p.y <= cam.y + viewH;

  it("as you arrive in the Heights on an upright phone, looks up at the House's heart window and roof, you in the lower third", () => {
    // 390 by 844: the pad and its row (168px) at the foot, the bar's foot at 56, the first-run hint from 598 across it.
    const { k, viewW, viewH, look } = windowOf(390, 844, 3, false, 168, 56, [{ left: 12, right: 378, top: 598 }]);
    const cam = firstCamera(you, viewW, viewH, heights, look);
    expect(cam.y).toBeLessThan(cameraFor(you.x, you.y, viewW, viewH, heights).y);
    // The heart window whole in the view, under the bar.
    expect(heart.left).toBeGreaterThanOrEqual(cam.x);
    expect(heart.right).toBeLessThanOrEqual(cam.x + viewW);
    expect((heart.top - cam.y) * k).toBeGreaterThanOrEqual(56);
    // The roof's top no more than a few art pixels above the window's top.
    expect((house.top - cam.y) * k).toBeGreaterThan(-12 * k * 3);
    // You and whoever greets you in the view; you in its lower third, above the hint.
    expect(inView(cam, viewW, viewH, you) && inView(cam, viewW, viewH, greeter)).toBe(true);
    const feet = (you.y - cam.y) * k;
    expect(feet).toBeGreaterThan((2 / 3) * 844 - 168 / 2);
    expect(feet + (TILE / 4) * k).toBeLessThanOrEqual(598 + 0.5);
  });

  it("on a laptop shows the House's heart window and roof over you and whoever greets you, all above the hint", () => {
    // 1440 by 900 with a mouse: thirty tiles across; the bar's foot at 78, the hint from 446 to 994 across from 775 down.
    const { k, viewW, viewH, look } = windowOf(1440, 900, 1, true, 0, 78, [{ left: 446, right: 994, top: 775 }]);
    expect(k).toBe(1);
    const cam = firstCamera(you, viewW, viewH, heights, look);
    expect(heart.left >= cam.x && heart.right <= cam.x + viewW).toBe(true);
    expect((heart.top - cam.y) * k).toBeGreaterThanOrEqual(78);
    expect(house.top - cam.y).toBeGreaterThan(-24);
    expect(inView(cam, viewW, viewH, you) && inView(cam, viewW, viewH, greeter)).toBe(true);
    expect((you.y - cam.y) * k + (TILE / 4) * k).toBeLessThanOrEqual(775 + 0.5);
  });

  it("on a phone on its side, too short to show the House over you, opens as it always did", () => {
    const { viewW, viewH, look } = windowOf(844, 390, 3, false, 0, 8, [{ left: 600, right: 836, top: 250 }]);
    const plain = firstCamera(you, viewW, viewH, heights, { greeter });
    expect(firstCamera(you, viewW, viewH, heights, look)).toEqual(plain);
    // Which is cameraFor's, leant toward whoever greets you.
    expect(plain).toEqual(leanToward(cameraFor(you.x, you.y, viewW, viewH, heights), greeter, viewW, viewH, heights));
  });

  it("at the House's gate on a laptop shows the whole House over you, your feet above the card of who you met", () => {
    const { k, viewW, viewH, look } = windowOf(1440, 900, 1, true, 0, 78, [{ left: 548, right: 892, top: 760 }]);
    const gate = centreOf({ tx: 14, ty: 16 });
    const plain = cameraFor(gate.x, gate.y, viewW, viewH, heights);
    const cam = doorCamera(plain, gate, house, viewW, viewH, heights, look);
    expect(house.top).toBeGreaterThanOrEqual(cam.y);
    expect(house.left >= cam.x && house.right <= cam.x + viewW).toBe(true);
    expect((gate.y - cam.y) * k + (TILE / 4) * k).toBeLessThanOrEqual(760 + 0.5);
    // A doorstep with a short front: your feet about three quarters of the way down, and no further.
    const door = centreOf({ tx: 30, ty: 40 });
    const low = doorCamera(cameraFor(door.x, door.y, viewW, viewH, heights), door, { left: door.x - 150, right: door.x + 150, top: door.y - 360 }, viewW, viewH, heights, look);
    expect((door.y - low.y) / viewH).toBeCloseTo(3 / 4, 2);
    // Standing anywhere else, nothing moves: the camera only ever looks up from where it was.
    const above = { x: door.x - viewW / 2, y: 0 };
    expect(doorCamera(above, door, null, viewW, viewH, heights, look)).toEqual(above);
  });
});
