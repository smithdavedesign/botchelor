/**
 * People strolling in the walkable town (docs/PRDs/walkable-heartsease.md, roadmap step 4 "Alive"): pure, no screen, no
 * clock of its own. Where somebody stands is the server's (lib/town-now.ts townWorld: their place, by the hour), and so
 * are the tiles beside it they may step to and what there is to look at from each (`stroll`, given out so that no two
 * people's tiles are ever too close). This only says, step by step, whether each of them is where they stand, on one of
 * those tiles, or on the way between: a tile out and back, never further, and never near you. It knows where you are,
 * who you are walking up to, the hour and the sky, and nothing else: no date, no ending, nothing a visitor did.
 */
import { seeded } from "./town-scene-plan";
import type { TownPhase } from "./town-shared";
import { FIXED_STEP, TILE, WALK_TILES_PER_SECOND, type Facing } from "./town-walk";

/** How fast somebody strolls, in tiles a second: a little under half your pace, a tile in about half a second. */
export const STROLL_SPEED = 0.45 * WALK_TILES_PER_SECOND;

/** Within this many tiles of you (to where they stand) nobody sets out, and whoever is out turns back at once. */
export const STAY_NEAR = 6;

/** Within this many tiles of you nobody is anywhere but where they stand, however you got there: TALK_REACH and a tile. */
export const AT_HOME_NEAR = 3.2;

/** Seconds facing the way they are going before the first step; and, arrived, still facing the way they came before they look about. */
export const TURN_BEAT = 0.35;
export const SETTLE = 0.5;

/** Each person's own pace (of STROLL_SPEED) and temper (on every wait at home): some fidget, some stay put. */
const PACE = [0.9, 1.1] as const;
const TEMPER = [0.7, 1.4] as const;

/** Seconds: the first set-out after the town wakes; standing where they stand; standing a tile out; kept in by you. */
const FIRST = [1, 8] as const;
const AT_HOME = [4, 10] as const;
const OUT = [2, 6] as const;
const LET_GO = [2, 10] as const;

/** The hour and the sky, on every wait at home: mornings a little busier, late slower; fog slower, rain slower still, and nobody sets out in a storm. */
export const HOURS: Readonly<Record<TownPhase, number>> = { morning: 0.85, afternoon: 1, evening: 1, late: 1.5 };

export const SKIES = new Map<string, number>([
  ["fog", 1.3],
  ["rain", 2],
  ["storm", Infinity],
]);

const STEP: Record<Facing, readonly [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

/** A tile beside where somebody stands that they may step to, by the way it lies, and the way they look standing there (none: the front). */
export type Way = { way: Facing; gaze?: Facing };

/** Somebody who may stroll: where their feet are when they stand (world pixels) and the ways they may step. */
export type Stroller = { id: string; x: number; y: number; ways: readonly Way[] };

/** The view's hour and sky: the same for every visitor, and nothing to do with any date. */
export type Mood = { phase: TownPhase; weather: string };

export type Strolling = {
  readonly id: string;
  readonly hx: number;
  readonly hy: number;
  readonly ways: readonly Way[];
  /** World pixels a second, and how long they stand at home against anybody else: their own, every visit. */
  readonly pace: number;
  readonly temper: number;
  /** Their feet now, and a step ago: drawn between the two, as you are. */
  x: number;
  y: number;
  wasX: number;
  wasY: number;
  /** Where they are walking to (where they stand, or a tile out) and the way they will look there, or null standing. */
  to: { x: number; y: number; gaze: Facing | null } | null;
  /** Seconds: left standing before they go; left turned to go before the first step; left facing the way they came. */
  wait: number;
  beat: number;
  settle: number;
  facing: Facing;
  moving: boolean;
  /** The way they look standing a tile out (a window, a stall, a lamp), or null: the front, as at home. */
  gaze: Facing | null;
  readonly dice: () => number;
};

/** Everybody who may stroll, how many walks have ended (so a page knows when to lay names out again), and the mood's hold on every wait at home. */
export type Town = { folk: Strolling[]; ended: number; idle: number };

type At = { x: number; y: number };

const span = (dice: () => number, [a, b]: readonly [number, number]) => a + dice() * (b - a);
const within = (s: Pick<Strolling, "hx" | "hy">, you: At, tiles: number) => (s.hx - you.x) ** 2 + (s.hy - you.y) ** 2 <= (tiles * TILE) ** 2;
const facingOf = (dx: number, dy: number): Facing => (dx > 0 ? "right" : dx < 0 ? "left" : dy > 0 ? "down" : "up");

const home = (s: Strolling): Strolling => {
  s.x = s.wasX = s.hx;
  s.y = s.wasY = s.hy;
  s.to = null;
  s.moving = false;
  s.beat = 0;
  s.settle = 0;
  s.gaze = null;

  return s;
};

/** Whether the rules say which way somebody looks this step: walking, turned to go, or just come. Otherwise the loop's face() does. */
export const ruled = (s: Strolling): boolean => s.moving || s.beat > 0 || s.settle > 0;

/** Whether somebody is anywhere but where they stand. */
export const away = (s: Strolling): boolean => s.x !== s.hx || s.y !== s.hy;

/**
 * The town for a view: everybody given ways, at home. Whoever was already strolling in `was` with the same place and
 * ways keeps where they are (a new view of the same hour), unless that is near you. The mood holds from each person's next wait.
 */
export function makeTown(folk: readonly Stroller[], you: At, was?: Town | null, mood?: Mood | null): Town {
  const idle = mood ? (HOURS[mood.phase] ?? 1) * (SKIES.get(mood.weather) ?? 1) : 1;
  const old = new Map((was?.folk ?? []).map((s) => [s.id, s]));

  return {
    ended: was?.ended ?? 0,
    idle,
    folk: folk.flatMap((f): Strolling[] => {
      if (f.ways.length === 0) return [];
      const o = old.get(f.id);

      if (o && o.hx === f.x && o.hy === f.y && JSON.stringify(o.ways) === JSON.stringify(f.ways)) {
        if (within(o, you, AT_HOME_NEAR)) return [home(o)];

        // A wait at home drawn under another hour or sky (a storm's never ends) is drawn again under this one.
        if (was && was.idle !== idle && !away(o) && o.beat <= 0) o.wait = span(o.dice, FIRST) * o.temper * idle;

        return [o];
      }

      const dice = o?.dice ?? seeded(`stroll:${f.id}`);
      // Their own pace and temper on dice of their own, so the stroll's dice run as they would without them.
      const own = seeded(`pace:${f.id}`);
      const pace = STROLL_SPEED * TILE * span(own, PACE);
      const temper = span(own, TEMPER);

      return [{ id: f.id, hx: f.x, hy: f.y, ways: f.ways, pace, temper, x: f.x, y: f.y, wasX: f.x, wasY: f.y, to: null, wait: span(dice, FIRST) * temper * idle, beat: 0, settle: 0, facing: "down", moving: false, gaze: null, dice }];
    }),
  };
}

/** Everybody back where they stand at once (the picture is gone: the plain map shows nobody out), each to wait a while at home. */
export function homeTown(town: Town): void {
  for (const s of town.folk) {
    home(s);
    s.wait = span(s.dice, AT_HOME) * s.temper * town.idle;
  }
}

/** One fixed step of everybody's strolling, with you at `you` and walking up to `chosen` (null when to nobody). */
export function stepTown(town: Town, you: At, chosen: string | null, dt = FIXED_STEP): void {
  for (const s of town.folk) {
    s.wasX = s.x;
    s.wasY = s.y;
    const atHome = !away(s);

    if (within(s, you, AT_HOME_NEAR)) {
      // However you came this close (a walk, a new view): they stand where they stand.
      if (!atHome) town.ended++;
      home(s);
      continue;
    }

    const kept = s.id === chosen || within(s, you, STAY_NEAR);

    if (kept) {
      // Near you, or the one you are on your way to: not out at all, or back at once, with no beat first.
      s.beat = 0;
      s.settle = 0;

      if (atHome) s.to = null;
      else if (s.to?.x !== s.hx || s.to?.y !== s.hy) {
        s.to = { x: s.hx, y: s.hy, gaze: null };
        s.gaze = null;
      }
    }

    if (s.beat > 0) {
      s.beat -= dt;
      continue;
    }

    if (s.to) {
      const dx = s.to.x - s.x;
      const dy = s.to.y - s.y;
      const pace = s.pace * dt;

      if (Math.abs(dx) + Math.abs(dy) <= pace) {
        s.x = s.to.x;
        s.y = s.to.y;
        const back = !away(s);
        s.gaze = back ? null : s.to.gaze;
        s.to = null;
        s.moving = false;
        s.settle = SETTLE;
        s.wait = back ? span(s.dice, AT_HOME) * s.temper * town.idle : span(s.dice, OUT);
        town.ended++;
      } else {
        // Along one row or one column: the tile out is beside where they stand.
        s.x += Math.sign(dx) * pace;
        s.y += Math.sign(dy) * pace;
        s.moving = true;
        s.facing = facingOf(dx, dy);
      }

      continue;
    }

    if (s.settle > 0) s.settle -= dt;
    s.wait -= dt;

    if (s.wait > 0) continue;

    if (kept) {
      s.wait = span(s.dice, LET_GO) * s.temper * town.idle;
      continue;
    }

    if (atHome) {
      const w = s.ways[Math.floor(s.dice() * s.ways.length)];
      s.to = { x: s.hx + STEP[w.way][0] * TILE, y: s.hy + STEP[w.way][1] * TILE, gaze: w.gaze ?? null };
    } else s.to = { x: s.hx, y: s.hy, gaze: null };
    s.gaze = null;
    s.facing = facingOf(s.to.x - s.x, s.to.y - s.y);
    s.beat = TURN_BEAT;
    s.settle = 0;
  }
}
