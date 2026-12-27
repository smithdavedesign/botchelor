import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AT_HOME_NEAR, HOURS, SETTLE, SKIES, STAY_NEAR, STROLL_SPEED, TURN_BEAT, away, homeTown, makeTown, ruled, stepTown, type Mood, type Stroller, type Strolling, type Town, type Way } from "@/lib/town-stroll";
import { TOWN_PHASES } from "@/lib/town-shared";
import { TOWN_WEATHERS } from "@/lib/town-map";
import { FIXED_STEP, TILE, WALK_TILES_PER_SECOND } from "@/lib/town-walk";

// People strolling (lib/town-stroll.ts; spec: town-art-lab SPEC-C-people-walk.v2.md section 7, tests 1-13): the rules on
// their own, on folk standing far apart on an open field, with no server and no screen.

const ALL: Way[] = [{ way: "up" }, { way: "down" }, { way: "left" }, { way: "right" }];
const FAR = { x: -1000 * TILE, y: -1000 * TILE };
const CLEAR: Mood = { phase: "afternoon", weather: "clear" };
const UP: Way[] = [{ way: "up" }];

/** Forty-odd folk on a grid 12 tiles apart, each free to step every way. */
function field(n = 42, ways: readonly Way[] = ALL): Stroller[] {
  return Array.from({ length: n }, (_, i) => ({ id: `p${i}`, x: (i % 7) * 12 * TILE + TILE / 2, y: Math.floor(i / 7) * 12 * TILE + TILE / 2, ways }));
}

/** Seconds of fixed steps, with you at `you` (or where `at` puts you each step), calling `each` after every step. */
function run(town: Town, seconds: number, you: { x: number; y: number } | ((t: number) => { x: number; y: number }), chosen: string | null = null, each?: (t: number) => void) {
  const steps = Math.round(seconds / FIXED_STEP);

  for (let k = 0; k < steps; k++) {
    const t = k * FIXED_STEP;
    stepTown(town, "x" in you ? you : you(t), chosen);
    each?.(t);
  }
}

const offset = (s: Strolling) => [s.x - s.hx, s.y - s.hy] as const;
const out = (s: Strolling) => Math.abs(s.x - s.hx) + Math.abs(s.y - s.hy);
const plain = (town: Town) => JSON.stringify(town.folk.map(({ dice: _dice, ...s }) => s));

describe("people strolling (lib/town-stroll.ts)", () => {
  it("keeps everybody where they stand until the town wakes, then sets each out 1 to 8 s (times their temper and the mood) later, each on their own dice", () => {
    const town = makeTown(field(), FAR, null, CLEAR);

    for (const s of town.folk) {
      expect(away(s)).toBe(false);
      expect(s.wait).toBeGreaterThanOrEqual(1 * 0.7);
      expect(s.wait).toBeLessThanOrEqual(8 * 1.4);
    }

    const first = new Map<string, number>();

    run(town, 60, FAR, null, (t) => {
      for (const s of town.folk) if (s.beat > 0 && !first.has(s.id)) first.set(s.id, t);
    });
    expect(first.size).toBe(town.folk.length);
    expect(Math.max(...first.values())).toBeLessThan(8 * 1.4);
    expect(new Set([...first.values()].map((t) => t.toFixed(2))).size).toBeGreaterThan(30);
    const again = makeTown(field(), FAR, null, CLEAR);

    run(again, 60, FAR);
    expect(plain(again)).toBe(plain(town));
  });

  it("takes nobody further than a tile, along a way the town gave them, and back", () => {
    const ways: Way[] = [{ way: "down" }, { way: "left" }];
    const town = makeTown(field(21, ways), FAR, null, CLEAR);
    const ended = town.ended;

    // Plain checks on every step, one expect at the end: millions of expect calls outran CI's limit.
    const wrong: string[] = [];

    run(town, 600, FAR, null, (t) => {
      for (const s of town.folk) {
        const [dx, dy] = offset(s);
        const far = out(s);
        const still = !s.moving && !s.to;

        if ((dx !== 0 && dy !== 0) || far > TILE + 1e-9 || dy < 0 || dx > 0 || (still && far !== 0 && Math.abs(far - TILE) >= 1e-9)) {
          wrong.push(`${s.id} at ${t.toFixed(2)}s: (${dx}, ${dy})${still ? " standing" : ""}`);
        }
      }
    });
    expect(wrong.slice(0, 5)).toEqual([]);
    expect(town.ended - ended).toBeGreaterThan(200);
  });

  for (const [side, dx, dy] of [["north", 0, -1], ["south", 0, 1], ["west", -1, 0], ["east", 1, 0]] as const) {
    it(`sets nobody out within STAY_NEAR tiles of you, and turns back whoever is out as you come (from the ${side})`, () => {
      // One stroller, caught at every point of a stroll: you set off at each of many moments, 12 tiles away.
      for (let start = 0; start < 12; start += 0.25) {
        const town = makeTown([{ id: "p", x: 0, y: 0, ways: ALL }], FAR, null, CLEAR);

        run(town, start, FAR);
        const s = town.folk[0];
        const from = { x: dx * 12 * TILE, y: dy * 12 * TILE };
        const pace = WALK_TILES_PER_SECOND * TILE;
        let was = Infinity;

        run(
          town,
          12 / WALK_TILES_PER_SECOND,
          (t) => ({ x: from.x - dx * pace * t, y: from.y - dy * pace * t }),
          null,
          (t) => {
            const near = Math.hypot(from.x - dx * pace * t, from.y - dy * pace * t) / TILE;

            if (near <= STAY_NEAR) {
              expect(out(s)).toBeLessThanOrEqual(was + 1e-9);
              was = out(s);
            }

            if (near <= AT_HOME_NEAR) {
              expect([s.x, s.y, s.wasX, s.wasY]).toEqual([s.hx, s.hy, s.hx, s.hy]);
            }
          },
        );
      }
    });
  }

  it("has everybody within AT_HOME_NEAR of you where they stand, however you came", () => {
    const town = makeTown([{ id: "p", x: 0, y: 0, ways: [{ way: "right" }] }], FAR, null, CLEAR);
    const s = town.folk[0];

    run(town, 20, FAR, null);

    // Caught standing a tile out, then you are put down a tile from them (a new view, a jump).
    while (!(out(s) === TILE && !s.moving)) stepTown(town, FAR, null);
    stepTown(town, { x: 2 * TILE, y: TILE }, null);
    expect([s.x, s.y, s.wasX, s.wasY]).toEqual([0, 0, 0, 0]);
    expect(ruled(s)).toBe(false);
  });

  it("brings home the one you walk up to, with no beat first, and keeps them there while chosen", () => {
    const town = makeTown([{ id: "p", x: 0, y: 0, ways: [{ way: "up" }] }], FAR, null, CLEAR);
    const s = town.folk[0];

    while (!(out(s) === TILE && !s.moving)) stepTown(town, FAR, null);
    let home = -1;

    run(town, 60, FAR, "p", (t) => {
      if (home < 0 && !away(s)) home = t;

      if (home >= 0) expect(away(s)).toBe(false);
    });
    expect(home).toBeGreaterThanOrEqual(0);
    expect(home).toBeLessThan(0.6);
  });

  it("lets a crowd you stood among go one at a time when you leave", () => {
    const crowd: Stroller[] = Array.from({ length: 5 }, (_, i) => ({ id: `c${i}`, x: (i - 2) * 2 * TILE, y: 3 * TILE, ways: ALL }));
    const town = makeTown(crowd, { x: 0, y: 0 }, null, CLEAR);

    run(town, 60, { x: 0, y: 0 });

    for (const s of town.folk) expect(away(s)).toBe(false);
    const left = new Map<string, number>();

    run(town, 30, FAR, null, (t) => {
      for (const s of town.folk) if (s.beat > 0 && !left.has(s.id)) left.set(s.id, t);
    });
    expect(left.size).toBe(5);
    expect(Math.max(...left.values()) - Math.min(...left.values())).toBeGreaterThanOrEqual(2);
  });

  it("keeps whoever strolls the same across a new view of the same hour, and starts again anyone whose place or ways changed", () => {
    const folk = field(4);
    const town = makeTown(folk, FAR, null, CLEAR);

    run(town, 30, FAR);
    const [a, b, c] = town.folk;
    const moved = [{ ...folk[0] }, { ...folk[1], ways: UP }, { ...folk[2], x: folk[2].x + TILE }];
    const next = makeTown(moved, { x: folk[3].x, y: folk[3].y }, town, CLEAR);

    expect(next.folk[0]).toBe(a);
    expect(next.folk[1]).not.toBe(b);
    expect(away(next.folk[1])).toBe(false);
    expect(next.folk[2]).not.toBe(c);
    expect(next.folk.map((s) => s.id)).toEqual(["p0", "p1", "p2"]);
    expect(next.ended).toBe(town.ended);
    // Whoever stands near you in the new view is put home.
    const near = makeTown([folk[0]], { x: folk[0].x + TILE, y: folk[0].y }, next, CLEAR);

    expect(away(near.folk[0])).toBe(false);
    expect(ruled(near.folk[0])).toBe(false);
  });

  it("draws the waits at home again when a new view brings another sky: out of a storm everybody goes, into one nobody does", () => {
    const folk = field(12);
    const storm = makeTown(folk, FAR, null, { phase: "afternoon", weather: "storm" });
    const clear = makeTown(folk, FAR, storm, CLEAR);
    const went = new Set<string>();

    run(clear, 8 * 1.4 + 0.5, FAR, null, () => {
      for (const s of clear.folk) if (s.beat > 0) went.add(s.id);
    });
    expect(went.size).toBe(12);
    const fresh = makeTown(folk, FAR, null, CLEAR);
    const into = makeTown(folk, FAR, fresh, { phase: "afternoon", weather: "storm" });

    run(into, 120, FAR, null, () => {
      for (const s of into.folk) expect(away(s) || s.beat > 0).toBe(false);
    });
  });

  it("puts everybody back at once when the picture goes", () => {
    const town = makeTown(field(), FAR, null, CLEAR);

    run(town, 20, FAR);
    expect(town.folk.some(away)).toBe(true);
    homeTown(town);

    for (const s of town.folk) {
      expect(away(s)).toBe(false);
      expect(s.to).toBeNull();
      expect(s.moving).toBe(false);
      expect(ruled(s)).toBe(false);
      expect(s.wait).toBeGreaterThanOrEqual(4 * 0.7);
    }
  });

  it("turns to go for TURN_BEAT before the first step, walks facing the way they go, stands facing it SETTLE after arriving, and counts every walk that ends", () => {
    const town = makeTown([{ id: "p", x: 0, y: 0, ways: [{ way: "left" }] }], FAR, null, CLEAR);
    const s = town.folk[0];

    while (s.beat <= 0) stepTown(town, FAR, null);
    expect(s.facing).toBe("left");
    expect(away(s)).toBe(false);
    let beat = 0;

    while (s.beat > 0) {
      stepTown(town, FAR, null);
      beat += FIXED_STEP;

      if (s.beat > 0) expect(away(s)).toBe(false);
    }

    expect(beat).toBeCloseTo(TURN_BEAT, 1);
    const ended = town.ended;

    while (s.to) {
      stepTown(town, FAR, null);

      if (s.moving) expect(s.facing).toBe("left");
    }

    expect(town.ended).toBe(ended + 1);
    expect(s.settle).toBeCloseTo(SETTLE, 5);
    expect(ruled(s)).toBe(true);
    expect(s.facing).toBe("left");
  });

  it("looks at what their way says standing a tile out, and at nothing in particular at home or walking", () => {
    const town = makeTown([{ id: "p", x: 0, y: 0, ways: [{ way: "down", gaze: "up" }] }], FAR, null, CLEAR);
    const s = town.folk[0];

    run(town, 120, FAR, null, () => {
      if (s.moving || !away(s)) expect(s.gaze).toBeNull();
      else if (!s.to) expect(s.gaze).toBe("up");
    });
  });

  it("gives each person a pace of 0.9 to 1.1 and a temper of 0.7 to 1.4, the same for an id every time, on dice of their own", () => {
    const town = makeTown(field(60), FAR, null, CLEAR);
    const paces = town.folk.map((s) => s.pace / (STROLL_SPEED * TILE));
    const tempers = town.folk.map((s) => s.temper);

    expect(Math.min(...paces)).toBeGreaterThanOrEqual(0.9);
    expect(Math.max(...paces)).toBeLessThanOrEqual(1.1);
    expect(Math.max(...paces) - Math.min(...paces)).toBeGreaterThan(0.15);
    expect(Math.min(...tempers)).toBeGreaterThanOrEqual(0.7);
    expect(Math.max(...tempers)).toBeLessThanOrEqual(1.4);
    const again = makeTown(field(60), FAR, null, CLEAR);

    expect(again.folk.map((s) => [s.pace, s.temper])).toEqual(town.folk.map((s) => [s.pace, s.temper]));
  });

  it("strolls less late and in fog and rain, and nobody sets out in a storm", () => {
    expect(Object.keys(HOURS).sort()).toEqual([...TOWN_PHASES].sort());

    for (const sky of SKIES.keys()) expect(TOWN_WEATHERS.some((w) => w === sky)).toBe(true);

    const walks = (mood: Mood) => {
      const town = makeTown(field(), FAR, null, mood);

      run(town, 600, FAR);

      return town.ended;
    };

    const clear = walks(CLEAR);

    expect(walks({ phase: "late", weather: "clear" })).toBeLessThan(clear);
    expect(walks({ phase: "afternoon", weather: "rain" })).toBeLessThan(clear);
    expect(walks({ phase: "afternoon", weather: "fog" })).toBeLessThan(clear);
    const storm = makeTown(field(), FAR, null, { phase: "afternoon", weather: "storm" });

    let outInStorm = 0;

    run(storm, 600, FAR, null, () => {
      for (const s of storm.folk) if (away(s) || s.beat > 0) outInStorm++;
    });
    expect(outInStorm).toBe(0);
  });

  it("knows nothing but where people stand, where you are, the hour and the sky", () => {
    const src = readFileSync(join(__dirname, "..", "lib/town-stroll.ts"), "utf8");
    const imports = [...src.matchAll(/from "([^"]+)"/g)].map((m) => m[1]).sort();

    expect(imports).toEqual(["./town-scene-plan", "./town-shared", "./town-walk"]);
    const code = src.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "");

    expect(code).not.toMatch(/\b(aired|TownDate|episode|story|ending)\b/);
  });
});
