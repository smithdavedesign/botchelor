/**
 * What the walkable town sounds like (docs/PRDs/walkable-heartsease.md, "Sound"): decided here, as plain numbers, from
 * the hour, the sky and where you stand, so it can be tested. app/town/TownSound.ts makes the sound itself in the
 * browser (Web Audio: nothing is recorded, there are no sound files).
 *
 * The town is quiet by design: air, the sea when you are near it, rain on a wet day, birds by day and crickets by
 * night, the fountain, and your own feet on whatever you walk on. Nothing speaks, and nothing plays a tune.
 */
import type { SceneWeather } from "./town-scene-plan";
import type { TownPhase } from "./town-shared";
import { TILE, type WorldMap } from "./town-walk";

/** How loud each thing is, 0 (silent) to 1, and whether thunder rolls now and then. */
export type SoundMix = { wind: number; rain: number; sea: number; fountain: number; birds: number; crickets: number; thunder: boolean };

export const QUIET: SoundMix = { wind: 0, rain: 0, sea: 0, fountain: 0, birds: 0, crickets: 0, thunder: false };

/** What a step sounds like, by what is under your feet. */
export type Footfall = "stone" | "wood" | "grass" | "sand" | "floor";

/** How far off each thing is heard, in tiles. */
export const HEAR = { sea: 11, lake: 6, fountain: 8, trees: 6, green: 3 } as const;

/** A lake laps; it doesn't break. */
const LAKE = 0.4;

/** What comes through a room's walls: the weather, faintly, and rain on the roof more than that. */
const INDOORS = { air: 0.18, rain: 0.4, life: 0.08 } as const;

/** A storm is louder than a wet day, and still something you could talk over. */
const AIR: Readonly<Record<SceneWeather, number>> = { clear: 0.14, fog: 0.08, rain: 0.22, wind: 0.42, storm: 0.5 };
const RAIN: Readonly<Record<SceneWeather, number>> = { clear: 0, fog: 0, rain: 0.6, wind: 0, storm: 0.8 };

/** Birds sing in the morning, less after noon, hardly at dusk, and not in the rain. */
const BIRD_HOURS: Readonly<Record<TownPhase, number>> = { morning: 0.55, afternoon: 0.32, evening: 0.1, late: 0 };
const BIRD_SKIES: Readonly<Record<SceneWeather, number>> = { clear: 1, fog: 0.4, rain: 0, wind: 0.5, storm: 0 };

/** Crickets take over once the signs are on. */
const CRICKET_HOURS: Readonly<Record<TownPhase, number>> = { morning: 0, afternoon: 0, evening: 0.4, late: 0.55 };
const CRICKET_SKIES: Readonly<Record<SceneWeather, number>> = { clear: 1, fog: 0.8, rain: 0, wind: 0.4, storm: 0 };

const clamp = (n: number): number => Math.min(1, Math.max(0, n));
const round = (n: number): number => Math.round(clamp(n) * 100) / 100;

/**
 * How near the nearest tile of some kind is: 1 on it, falling in a straight line to 0 at `reach` tiles. By the shortest
 * way as the crow flies, walls or not: sound goes round a corner.
 */
export function nearness(map: WorldMap, tx: number, ty: number, letters: string, reach: number): number {
  let best = Infinity;

  for (let y = Math.max(0, ty - reach); y <= Math.min(map.rows - 1, ty + reach); y++) {
    const row = map.grid[y] ?? "";

    for (let x = Math.max(0, tx - reach); x <= Math.min(map.cols - 1, tx + reach); x++) {
      if (!letters.includes(row[x] ?? " ")) continue;
      const d = Math.hypot(x - tx, y - ty);

      if (d < best) best = d;
    }
  }

  return clamp(1 - best / reach);
}

/** How much of the ground around a tile is green (grass, flowers, trees): 1 when about half of it is. */
export function greenery(map: WorldMap, tx: number, ty: number, reach: number = HEAR.green): number {
  let green = 0;
  let all = 0;

  for (let y = ty - reach; y <= ty + reach; y++) {
    for (let x = tx - reach; x <= tx + reach; x++) {
      all++;

      if ("gft".includes(map.grid[y]?.[x] ?? " ")) green++;
    }
  }

  return clamp((green / all) * 2);
}

/** How near a fountain is: 1 beside it, 0 at HEAR.fountain tiles from its nearest edge. */
export function fountainNear(decor: readonly { kind: string; tx: number; ty: number; w: number; h: number }[], tx: number, ty: number): number {
  let best = Infinity;

  for (const d of decor) {
    if (!d.kind.startsWith("fountain")) continue;
    const dx = Math.max(d.tx - tx, 0, tx - (d.tx + d.w - 1));
    const dy = Math.max(d.ty - ty, 0, ty - (d.ty + d.h - 1));

    best = Math.min(best, Math.hypot(dx, dy));
  }

  return clamp(1 - Math.max(0, best - 1) / HEAR.fountain);
}

export type Hearing = {
  phase: TownPhase;
  weather: SceneWeather;
  map: WorldMap;
  decor?: readonly { kind: string; tx: number; ty: number; w: number; h: number }[];
  /** The tile you stand on. */
  tx: number;
  ty: number;
  /** Inside one of the rooms: the street is outside the walls. */
  indoors?: boolean;
};

/** What is heard from a tile, at an hour, under a sky. */
export function mixFor(h: Hearing): SoundMix {
  const sky = h.weather;

  if (h.indoors) {
    return {
      wind: round(AIR[sky] * INDOORS.air),
      rain: round(RAIN[sky] * INDOORS.rain),
      sea: 0,
      fountain: 0,
      birds: round(BIRD_HOURS[h.phase] * BIRD_SKIES[sky] * INDOORS.life),
      crickets: round(CRICKET_HOURS[h.phase] * CRICKET_SKIES[sky] * INDOORS.life),
      thunder: sky === "storm",
    };
  }

  const sea = Math.max(nearness(h.map, h.tx, h.ty, "~", HEAR.sea), nearness(h.map, h.tx, h.ty, "l", HEAR.lake) * LAKE);
  const trees = nearness(h.map, h.tx, h.ty, "t", HEAR.trees);
  const green = greenery(h.map, h.tx, h.ty);
  // A storm's sea is louder than a still day's, and the shore is where the wind is.
  const swell = sky === "storm" ? 1 : sky === "wind" ? 0.9 : 0.7;

  return {
    wind: round(AIR[sky] + sea * 0.1),
    rain: round(RAIN[sky]),
    sea: round(sea * sea * swell),
    fountain: round(fountainNear(h.decor ?? [], h.tx, h.ty) ** 2 * 0.8),
    birds: round(BIRD_HOURS[h.phase] * BIRD_SKIES[sky] * (0.45 + 0.55 * Math.max(trees, green))),
    crickets: round(CRICKET_HOURS[h.phase] * CRICKET_SKIES[sky] * (0.35 + 0.65 * green)),
    thunder: sky === "storm",
  };
}

/** What a step sounds like on a tile's ground (lib/town-walk.ts: a letter a tile). */
export function footfallOn(ground: string): Footfall {
  if (ground === "g" || ground === "f") return "grass";

  if (ground === "s") return "sand";

  if (ground === "w") return "wood";

  if (ground === "i") return "floor";

  return "stone";
}

/** A foot comes down once a tile: what the walking pictures show (app/town/TownWorldScene.ts STEP, two pictures a foot). */
export const STRIDE = TILE;

/** Farther than this between two looks is not a walk (the map was laid out again, you were put somewhere): no feet. */
const LEAP = TILE * 3;

/** Seconds standing before the next walk starts on a fresh foot: a frame that shows no movement isn't a stop. */
const REST = 0.15;

/** Where you are in your stride: how far since the last foot came down, and how long you have stood still. */
export type Gait = { carry: number; still: number };

/**
 * Standing: the first foot of a walk lands a quarter of a stride in (a twentieth of a second at a walk), so a tap of a
 * key is heard. Half a stride took a tenth of a second, longer than a quick tap.
 */
export const STANDING: Gait = { carry: STRIDE * 0.75, still: 0 };

/** A stretch walked: how many feet came down over it, and where it leaves you in your stride. */
export type Walked = { gait: Gait; steps: number };

/** How many feet came down over a stretch walked (world pixels) in `dt` seconds, and the stride after it. */
export function walkOn(gait: Gait, walked: number, dt: number): Walked {
  if (walked > LEAP) return { gait: STANDING, steps: 0 };

  if (!(walked > 0)) {
    const still = gait.still + dt;

    return { gait: still >= REST ? STANDING : { carry: gait.carry, still }, steps: 0 };
  }

  const all = gait.carry + walked;
  const steps = Math.floor(all / STRIDE);

  return { gait: { carry: all - steps * STRIDE, still: 0 }, steps };
}

/** Seconds until the next bird calls: about one every seven at the faintest, better than one a second in full song. `roll` is 0 to 1. */
export const birdGap = (level: number, roll: number): number => (7 - 5.9 * clamp(level)) * (0.5 + roll);

/** Seconds until thunder rolls again. `roll` is 0 to 1. */
export const thunderGap = (roll: number): number => 18 + 30 * roll;
