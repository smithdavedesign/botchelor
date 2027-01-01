/**
 * The sky over the walkable town's picture (app/town/TownWorldScene.ts draws it): the light for the time of day and the
 * weather, and what the weather throws. Pure and seeded, so the town looks the same on every visit and a test can read
 * the plan without a browser. Browser-safe: types only.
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
  /** The colour the whole map is multiplied by: white at noon, warm in the morning, lavender in the evening (a pinker one turns the lawns brown), deep blue late. */
  tint: Hsl;
  /** How bright lamps and windows glow: 0 by day, 1 late at night. */
  glow: number;
};

const LIGHT: Record<TownPhase, WorldLight> = {
  morning: { night: false, tint: [36, 60, 94], glow: 0 },
  afternoon: { night: false, tint: [0, 0, 100], glow: 0 },
  evening: { night: true, tint: [256, 50, 78], glow: 0.8 },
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

export type SceneParticles = { kind: "rain" | "leaves" | "fog" | "none"; count: number; /** How thick a pale sheet lies over it all. */ veil: number; lightning: boolean };

/**
 * How many gulls cross the picture: the town is on the sea. Most in the morning, fewer through the day, none late at
 * night; one in the rain, none in fog or a storm. None indoors, and none for a visitor who asked for less motion: a
 * gull is nothing but its moving.
 */
export function sceneBirds(phase: TownPhase, weather: SceneWeather, calm: boolean, indoors: boolean): number {
  if (calm || indoors || weather === "fog" || weather === "storm") return 0;
  const out = { morning: 4, afternoon: 3, evening: 2, late: 0 }[phase];

  return weather === "rain" ? Math.min(1, out) : out;
}

/** Whether a thing rides the water, and so rises and falls on it: the boats at their moorings, the swans on the lake. */
export const afloat = (name: string): boolean => /^(boat|swanboat)(\.|$)/.test(name);

/**
 * What the weather throws across the picture. `calm`: the visitor asked for less motion, so nothing falls or flashes;
 * banks of fog still lie there, and the scene keeps them still.
 */
export function sceneParticles(weather: SceneWeather, calm: boolean): SceneParticles {
  if (weather === "fog") return { kind: "fog", count: 14, veil: 0.2, lightning: false };
  const veil = weather === "rain" || weather === "storm" ? 0.08 : 0;
  if (calm) return { kind: "none", count: 0, veil, lightning: false };
  if (weather === "rain") return { kind: "rain", count: 90, veil, lightning: false };
  if (weather === "storm") return { kind: "rain", count: 160, veil, lightning: true };
  if (weather === "wind") return { kind: "leaves", count: 14, veil, lightning: false };
  return { kind: "none", count: 0, veil, lightning: false };
}
