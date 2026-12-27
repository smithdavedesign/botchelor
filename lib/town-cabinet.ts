/**
 * Keep the Light, the game on the arcade's one lit cabinet (the town-art lab's SPEC-F; app/town/Cabinet.tsx draws it).
 * At night boats come out of the fog towards the rocks in three lanes. You swing the lighthouse's beam a lane left or
 * right; a boat that stays in the beam a moment turns and goes home. Three on the rocks and the game is over. The boats
 * come a little faster as it goes on, and that is all the difficulty there is.
 *
 * Pure: a game is its seed and the inputs it was given, stepped by `step`, so the same game always plays out the same.
 * No clock, no Math.random. The score is the visitor's own, kept by the page on their browser: nothing here is sent.
 */

export type Lane = 0 | 1 | 2;
export const LANES: readonly Lane[] = [0, 1, 2];

/** Where a boat is between the fog (0) and the rocks (1). */
export type Boat = { id: number; lane: Lane; y: number; lit: number; fate: "coming" | "home" | "rocks"; since: number };
/** What happened in a step, for the page's live region and its picture. */
export type CabinetEvent = { kind: "boat" | "home" | "rocks"; lane: Lane } | { kind: "over"; home: number };

export type CabinetGame = {
  /** Seconds since the start. */
  t: number;
  /** The dice's state: the seed, moved on each throw. */
  dice: number;
  slow: boolean;
  beam: Lane;
  /** When the beam last moved: it moves at most three times a second, so the lit lane never flashes faster. */
  swung: number;
  boats: Boat[];
  /** When the next boat comes out of the fog. */
  next: number;
  made: number;
  home: number;
  rocks: number;
  over: boolean;
  /** What happened in the last step. */
  events: CabinetEvent[];
};

/** Three on the rocks and it is over. */
export const ROCKS_TO_END = 3;
/** The least time between two swings of the beam: three a second at most (WCAG's flash threshold). */
export const SWING_GAP = 1 / 3;
/** How long a boat has to be in the beam to turn for home. */
export const TURN_AFTER = 0.3;
/** How far down the beam reaches from the fog: a boat in the fog is out of its reach. */
export const BEAM_FROM = 0.2;
/** How fast a boat comes, in crossings a second, at the start and at most; and how much faster each second. */
const SPEED = { start: 1 / 6, most: 1 / 2.4, gain: 1 / 600 };
/** Seconds between boats at the start and at the least. */
const EVERY = { start: 2.6, least: 0.9, gain: 1 / 40 };
/** With less motion asked for, everything at this much of the pace. */
export const SLOW_PACE = 0.6;
/** A step is never longer than this: a tab coming back from the background doesn't jump the boats onto the rocks. */
const LONGEST_STEP = 0.1;

/** A steady number from 0 to 1, and the dice moved on (mulberry32). */
function throwDice(dice: number): [number, number] {
  const next = (dice + 0x6d2b79f5) | 0;
  let h = Math.imul(next ^ (next >>> 15), 1 | next);
  h = (h + Math.imul(h ^ (h >>> 7), 61 | h)) ^ h;
  return [((h ^ (h >>> 14)) >>> 0) / 4294967296, next];
}

export function newGame(seed: number, { slow = false } = {}): CabinetGame {
  return { t: 0, dice: seed | 0, slow, beam: 1, swung: -SWING_GAP, boats: [], next: 1, made: 0, home: 0, rocks: 0, over: false, events: [] };
}

const pace = (g: CabinetGame) => (g.slow ? SLOW_PACE : 1);
/** How fast boats come at time `t`. */
export const speedAt = (t: number, slow: boolean): number => Math.min(SPEED.most, SPEED.start + SPEED.gain * t) * (slow ? SLOW_PACE : 1);

/**
 * The game `dt` seconds on, with the beam swung a lane (`swing`: -1 left, 1 right) if it may move yet. A finished game
 * stays as it is. Returns a new game; the old one is untouched.
 */
export function step(game: CabinetGame, dt: number, swing: -1 | 0 | 1 = 0): CabinetGame {
  if (game.over) return { ...game, events: [] };
  const g: CabinetGame = { ...game, boats: game.boats.map((b) => ({ ...b })), events: [] };

  if (swing && g.t - g.swung >= SWING_GAP) {
    const beam = Math.max(0, Math.min(2, g.beam + swing)) as Lane;

    if (beam !== g.beam) [g.beam, g.swung] = [beam, g.t];
  }

  let left = Math.max(0, dt);

  while (left > 0 && !g.over) {
    const d = Math.min(left, LONGEST_STEP);
    left -= d;
    g.t += d;
    const speed = speedAt(g.t, g.slow);

    for (const b of g.boats) {
      if (b.fate === "home") {
        b.y -= speed * 1.5 * d;
        continue;
      }

      if (b.fate === "rocks") continue;
      b.y += speed * d;
      b.lit = b.lane === g.beam && b.y >= BEAM_FROM ? b.lit + d : 0;

      if (b.lit >= TURN_AFTER) {
        [b.fate, b.since] = ["home", g.t];
        g.home++;
        g.events.push({ kind: "home", lane: b.lane });
      } else if (b.y >= 1) {
        [b.fate, b.since, b.y] = ["rocks", g.t, 1];
        g.rocks++;
        g.events.push({ kind: "rocks", lane: b.lane });

        if (g.rocks >= ROCKS_TO_END) {
          g.over = true;
          g.events.push({ kind: "over", home: g.home });
        }
      }
    }

    // Gone home past the fog, or a second on the rocks: off the board.
    g.boats = g.boats.filter((b) => (b.fate === "home" ? b.y > -0.1 : b.fate === "rocks" ? g.t - b.since < 1 : true));

    if (!g.over && g.t >= g.next) {
      const [r1, d1] = throwDice(g.dice);
      const [r2, d2] = throwDice(d1);
      g.dice = d2;
      // Never straight behind a boat still in the first stretch of the same lane: they'd be one boat.
      const crowded = new Set(g.boats.filter((b) => b.fate === "coming" && b.y < 0.18).map((b) => b.lane));
      const open = LANES.filter((l) => !crowded.has(l));
      const lane = open.length ? open[Math.floor(r1 * open.length)] : LANES[Math.floor(r1 * 3)];
      g.boats.push({ id: g.made++, lane, y: 0, lit: 0, fate: "coming", since: g.t });
      g.events.push({ kind: "boat", lane });
      const every = Math.max(EVERY.least, EVERY.start - EVERY.gain * g.t) / pace(g);
      // From when it was due, not when this step got there: the game is the same however it is stepped.
      g.next += every * (0.75 + r2 * 0.5);
    }
  }

  return g;
}
