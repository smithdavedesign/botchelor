/**
 * What the walkable town's picture is made of (app/town/TownWorldScene.ts draws it): the light for the time of day and
 * the weather, each building's colours, and what the weather throws. Pure and seeded by each thing's own name, so the
 * town looks the same on every visit and a test can read the plan without a browser. Browser-safe: types only.
 */
import type { TownPhase } from "./town-shared";

export type SceneWeather = "clear" | "rain" | "fog" | "wind" | "storm";

export type Hsl = readonly [h: number, s: number, l: number];
export const hslHex = ([h, s, l]: Hsl): number => {
  const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return (f(0) << 16) | (f(8) << 8) | f(4);
};

/** A small seeded generator (mulberry32 over a string's hash): the same name, the same picture. */
export function seeded(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type WorldLight = {
  night: boolean;
  /** The colour the whole map is multiplied by: white at noon, warm in the morning, violet in the evening, deep blue late. */
  tint: Hsl;
  /** How bright lamps and windows glow: 0 by day, 1 late at night. */
  glow: number;
};

const LIGHT: Record<TownPhase, WorldLight> = {
  morning: { night: false, tint: [36, 60, 94], glow: 0 },
  afternoon: { night: false, tint: [0, 0, 100], glow: 0 },
  evening: { night: true, tint: [276, 34, 72], glow: 0.8 },
  late: { night: true, tint: [238, 34, 56], glow: 1 },
};

/** The light over the town at a time of day, in a weather: greyer and a little darker under cloud. */
export function worldLight(phase: TownPhase, weather: SceneWeather): WorldLight {
  const base = LIGHT[phase];
  const overcast = weather === "rain" || weather === "storm" || weather === "fog";
  const [h, s, l] = base.tint;
  return {
    night: base.night,
    tint: overcast ? [base.night ? h : 214, base.night ? Math.round(s * 0.7) : 14, Math.round(l * (weather === "storm" ? 0.74 : 0.88))] : base.tint,
    glow: Math.max(base.glow, weather === "storm" ? 0.6 : 0),
  };
}

export type FrontStyle = {
  /** The wall's colour, the roof's, the trim's (frames, door) and the awning's two stripes. */
  wall: Hsl;
  roof: Hsl;
  trim: Hsl;
  awning: readonly [Hsl, Hsl];
  /** Windows in the front wall, 1 or 2 beside the door. */
  windows: number;
  /** A neon tube along the roof's edge (Neon Mile's signature). */
  neon: Hsl | null;
};

const WALLS: readonly Hsl[] = [
  [12, 46, 66],
  [34, 52, 72],
  [168, 30, 58],
  [204, 36, 62],
  [276, 28, 62],
  [340, 40, 68],
  [48, 44, 74],
  [150, 26, 54],
  [20, 30, 56],
  [226, 30, 60],
];
const ROOFS: readonly Hsl[] = [
  [8, 48, 42],
  [20, 40, 36],
  [210, 22, 38],
  [262, 20, 36],
  [160, 22, 32],
  [0, 0, 34],
];

/** How one building is dressed, by its own name: the same café is the same café tomorrow. Each neighbourhood has a lean. */
export function frontStyle(slug: string, placeId: string): FrontStyle {
  const rnd = seeded(`${slug}:front:${placeId}`);
  let wall = WALLS[Math.floor(rnd() * WALLS.length)];
  let roof = ROOFS[Math.floor(rnd() * ROOFS.length)];
  const hue = Math.floor(rnd() * 360);
  if (slug === "the-docks") {
    wall = [[18, 26, 46] as Hsl, [204, 16, 48] as Hsl, [34, 22, 52] as Hsl][Math.floor(rnd() * 3)];
    roof = [210, 12, 34];
  } else if (slug === "neon-mile") {
    wall = [wall[0], Math.max(18, wall[1] - 14), Math.max(30, wall[2] - 22)];
    roof = [258, 22, 22];
  } else if (slug === "old-town") {
    roof = [[8, 48, 42] as Hsl, [20, 40, 36] as Hsl][Math.floor(rnd() * 2)];
  }
  return {
    wall,
    roof,
    trim: [wall[0], Math.max(10, wall[1] - 18), Math.max(18, wall[2] - 38)],
    awning: [[hue, 62, 52], [hue, 30, 90]],
    windows: 1 + Math.floor(rnd() * 2),
    neon: slug === "neon-mile" ? [[326, 96, 62] as Hsl, [186, 96, 58] as Hsl, [52, 98, 60] as Hsl, [274, 96, 68] as Hsl][Math.floor(rnd() * 4)] : null,
  };
}

export type SceneParticles = { kind: "rain" | "leaves" | "none"; count: number; fog: number; lightning: boolean };

/** What the weather throws across the picture. `calm`: the visitor asked for less motion, so nothing falls. */
export function sceneParticles(weather: SceneWeather, calm: boolean): SceneParticles {
  const fog = weather === "fog" ? 0.42 : weather === "rain" || weather === "storm" ? 0.1 : 0;
  if (calm) return { kind: "none", count: 0, fog, lightning: false };
  if (weather === "rain") return { kind: "rain", count: 90, fog, lightning: false };
  if (weather === "storm") return { kind: "rain", count: 160, fog, lightning: true };
  if (weather === "wind") return { kind: "leaves", count: 14, fog, lightning: false };
  return { kind: "none", count: 0, fog, lightning: false };
}
