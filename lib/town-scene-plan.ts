/**
 * What a street's picture is made of (app/town/TownScene.ts draws it): the sky's colours for the time of day and the
 * weather, two skylines behind the street, each building's front, the lamps, the props and what the weather throws.
 * Pure and seeded by the street's name, so a street looks the same on every visit and a test can read the whole plan
 * without a browser. Browser-safe: it imports types only.
 */
import type { TownPhase } from "./town-shared";

export type SceneWeather = "clear" | "rain" | "fog" | "wind" | "storm";
/** The street's height in its own units, and where the pavement begins (app/ux/town.css draws to the same numbers). */
export const SCENE_HEIGHT = 430;
export const SCENE_GROUND = 72;
export const SCENE_FLOOR = SCENE_HEIGHT - SCENE_GROUND;
/** Where a standing figure's feet are. */
export const SCENE_FEET = SCENE_HEIGHT - 14;

export type Hsl = readonly [h: number, s: number, l: number];
export const hslHex = ([h, s, l]: Hsl): number => {
  const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return (f(0) << 16) | (f(8) << 8) | f(4);
};
export const hslCss = ([h, s, l]: Hsl, alpha = 1): string => `hsl(${h} ${s}% ${l}% / ${alpha})`;

/** A small seeded generator (mulberry32 over a string's hash): the same street, the same picture. */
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

export type ScenePalette = {
  night: boolean;
  /** The sky from top to horizon. */
  sky: readonly [Hsl, Hsl, Hsl];
  /** The far and the near skyline, and the windows lit in them. */
  far: Hsl;
  near: Hsl;
  lit: Hsl;
  /** The sea or the hills at the horizon. */
  horizon: Hsl;
  pavement: Hsl;
  kerb: Hsl;
  /** How much of the day's light is left on a wall: 1 at noon, low at night (a wall's own colour is multiplied by it). */
  daylight: number;
  /** The glow of lamps and windows: 0 by day. */
  glow: number;
  /** The disc in the sky: the sun, the moon, or nothing behind cloud. */
  disc: { kind: "sun" | "moon"; x: number; y: number; r: number; colour: Hsl } | null;
  stars: number;
};

const PHASE: Record<TownPhase, Omit<ScenePalette, "night" | "disc" | "stars">> = {
  morning: { sky: [[207, 72, 70], [196, 74, 82], [34, 92, 84]], far: [214, 32, 78], near: [224, 26, 64], lit: [44, 90, 78], horizon: [198, 54, 66], pavement: [262, 12, 38], kerb: [30, 40, 62], daylight: 0.94, glow: 0 },
  afternoon: { sky: [[211, 76, 58], [202, 76, 72], [190, 70, 86]], far: [212, 32, 74], near: [222, 28, 60], lit: [44, 90, 78], horizon: [200, 62, 60], pavement: [258, 10, 40], kerb: [204, 22, 66], daylight: 1, glow: 0 },
  evening: { sky: [[254, 54, 22], [312, 48, 40], [18, 88, 62]], far: [272, 34, 26], near: [268, 36, 16], lit: [38, 96, 66], horizon: [282, 40, 34], pavement: [268, 26, 14], kerb: [318, 50, 44], daylight: 0.5, glow: 0.85 },
  late: { sky: [[244, 52, 8], [256, 50, 14], [274, 44, 24]], far: [250, 36, 16], near: [252, 40, 10], lit: [40, 94, 64], horizon: [244, 42, 16], pavement: [262, 28, 10], kerb: [300, 44, 36], daylight: 0.34, glow: 1 },
};

/** The colours of a street at a time of day, in a weather. */
export function scenePalette(phase: TownPhase, weather: SceneWeather): ScenePalette {
  const base = PHASE[phase];
  const night = phase === "evening" || phase === "late";
  const grey = weather === "rain" || weather === "storm" ? 0.5 : weather === "fog" ? 0.62 : 1;
  const dull = (c: Hsl, lift = 0): Hsl => [c[0], Math.round(c[1] * grey), Math.round(Math.min(96, c[2] * (weather === "storm" ? 0.8 : 1) + lift))];
  const overcast = weather === "rain" || weather === "storm" || weather === "fog";
  return {
    ...base,
    night,
    sky: [dull(base.sky[0]), dull(base.sky[1]), dull(base.sky[2], weather === "fog" ? 6 : 0)],
    far: dull(base.far, weather === "fog" ? 8 : 0),
    near: dull(base.near),
    horizon: dull(base.horizon),
    daylight: base.daylight * (weather === "storm" ? 0.8 : overcast ? 0.9 : 1),
    glow: Math.max(base.glow, weather === "storm" ? 0.6 : 0),
    disc: overcast ? null : night ? { kind: "moon", x: 0.78, y: 0.2, r: 20, colour: [48, 60, 90] } : { kind: "sun", x: phase === "morning" ? 0.22 : 0.7, y: phase === "morning" ? 0.3 : 0.16, r: 26, colour: [46, 100, 76] },
    stars: night && !overcast ? (phase === "late" ? 70 : 34) : 0,
  };
}

export type SkylineBlock = { x: number; w: number; h: number; roof: "flat" | "gable" | "step"; windows: { x: number; y: number; lit: boolean }[] };
export type Skyline = { blocks: SkylineBlock[]; landmark: { kind: "wheel" | "lighthouse" | "cranes" | "spire" | "trees" | "villas"; x: number } };

/** What stands behind each street: the pier's wheel, the lighthouse, the cranes... */
const LANDMARK: Record<string, Skyline["landmark"]["kind"]> = {
  "the-front": "wheel",
  "old-town": "spire",
  "neon-mile": "wheel",
  "the-docks": "cranes",
  gardenside: "trees",
  "the-heights": "lighthouse",
};
/** Streets where the sea is at the horizon (the others look inland, at the hills). */
export const SEA_STREETS: readonly string[] = ["the-front", "the-docks", "the-heights"];

/** A row of rooftops `width` wide: `layer` 0 is the far one (low, small), 1 the near one. */
export function skyline(slug: string, layer: 0 | 1, width: number): Skyline {
  const rnd = seeded(`${slug}:skyline:${layer}`);
  const blocks: SkylineBlock[] = [];
  const tall = layer === 0 ? 70 : 120;
  let x = -20;
  while (x < width + 20) {
    const w = Math.round((layer === 0 ? 40 : 64) + rnd() * (layer === 0 ? 50 : 90));
    const h = Math.round(tall * (0.45 + rnd() * 0.75));
    const roof = rnd() < 0.4 ? "gable" : rnd() < 0.5 ? "step" : "flat";
    const windows: SkylineBlock["windows"] = [];
    const step = layer === 0 ? 12 : 16;
    for (let wy = 12; wy < h - 8; wy += step) for (let wx = 8; wx < w - 8; wx += step) if (rnd() < 0.55) windows.push({ x: wx, y: wy, lit: rnd() < 0.45 });
    blocks.push({ x, w, h, roof, windows });
    // Now and then a gap, so the sea or the hills show between the roofs.
    x += w + Math.round(rnd() * (layer === 0 ? 10 : 4)) + (rnd() < 0.22 ? Math.round(50 + rnd() * 110) : 0);
  }
  return { blocks, landmark: { kind: LANDMARK[slug] ?? "spire", x: Math.round(width * (0.25 + rnd() * 0.5)) } };
}

export type FrontStyle = {
  /** The wall's colour, the trim's (cornice, frames, door) and the awning's two stripes. */
  wall: Hsl;
  trim: Hsl;
  awning: readonly [Hsl, Hsl];
  /** Windows on the floor above the shop, 2 to 4. */
  upper: number;
  roof: "flat" | "gable" | "parapet";
  /** A neon tube round the shop window (Neon Mile's signature). */
  neon: Hsl | null;
  /** The hanging sign's side, so two neighbours' signs don't meet. */
  lamp: -1 | 1;
};

const WALLS: readonly Hsl[] = [
  [12, 46, 62],
  [34, 52, 68],
  [168, 30, 52],
  [204, 36, 56],
  [276, 28, 56],
  [340, 40, 62],
  [48, 44, 70],
  [150, 26, 46],
  [20, 30, 48],
  [226, 30, 52],
];

/** How one building's front is dressed, by its own name: the same café is the same café tomorrow. */
export function frontStyle(slug: string, placeId: string): FrontStyle {
  const rnd = seeded(`${slug}:front:${placeId}`);
  const wall = WALLS[Math.floor(rnd() * WALLS.length)];
  const hue = Math.floor(rnd() * 360);
  return {
    wall,
    trim: [wall[0], Math.max(10, wall[1] - 18), Math.max(18, wall[2] - 34)],
    awning: [[hue, 62, 52], [hue, 30, 90]],
    upper: 2 + Math.floor(rnd() * 3),
    roof: rnd() < 0.4 ? "gable" : rnd() < 0.5 ? "parapet" : "flat",
    neon: slug === "neon-mile" ? [[326, 96, 62] as Hsl, [186, 96, 58] as Hsl, [52, 98, 60] as Hsl, [274, 96, 68] as Hsl][Math.floor(rnd() * 4)] : null,
    lamp: rnd() < 0.5 ? -1 : 1,
  };
}

export type SceneProp = { kind: "lamp" | "bench" | "planter" | "bin" | "bollard" | "palm"; x: number };

/** What stands on the pavement between the buildings: a lamp in each gap, and something small beside most of them. */
export function streetProps(slug: string, placeXs: readonly number[], width: number): SceneProp[] {
  const rnd = seeded(`${slug}:props`);
  const xs = [...placeXs].sort((a, b) => a - b);
  const props: SceneProp[] = [];
  const small: SceneProp["kind"][] = slug === "the-front" ? ["bench", "palm", "bollard"] : slug === "the-docks" ? ["bollard", "bin", "bench"] : slug === "gardenside" ? ["planter", "bench", "planter"] : ["bench", "planter", "bin"];
  for (let i = 0; i + 1 < xs.length; i++) {
    const mid = Math.round((xs[i] + xs[i + 1]) / 2);
    props.push({ kind: "lamp", x: mid });
    if (rnd() < 0.7) props.push({ kind: small[Math.floor(rnd() * small.length)], x: mid + (rnd() < 0.5 ? -34 : 34) });
  }
  if (xs.length) {
    props.push({ kind: "lamp", x: Math.max(40, xs[0] - 130) });
    props.push({ kind: "lamp", x: Math.min(width - 40, xs[xs.length - 1] + 130) });
  }
  return props;
}

export type SceneParticles = { kind: "rain" | "leaves" | "none"; count: number; fog: number; lightning: boolean };

/** What the weather throws across the picture. `calm`: the visitor asked for less motion, so nothing falls. */
export function sceneParticles(weather: SceneWeather, calm: boolean): SceneParticles {
  const fog = weather === "fog" ? 0.5 : weather === "rain" || weather === "storm" ? 0.12 : 0;
  if (calm) return { kind: "none", count: 0, fog, lightning: false };
  if (weather === "rain") return { kind: "rain", count: 90, fog, lightning: false };
  if (weather === "storm") return { kind: "rain", count: 160, fog, lightning: true };
  if (weather === "wind") return { kind: "leaves", count: 14, fog, lightning: false };
  return { kind: "none", count: 0, fog, lightning: false };
}

/** How far each layer moves for one unit the camera moves: the far things barely, the street exactly, the foreground more. */
export const PARALLAX = { sky: 0, stars: 0.02, clouds: 0.06, horizon: 0.1, far: 0.22, near: 0.45, street: 1, front: 1.3 } as const;

/**
 * How much of the street a screen shows: a phone sees the street smaller, so three fronts fit where one and a half did.
 * `width` is the frame's width in CSS pixels.
 */
export function sceneScale(width: number): number {
  if (!(width > 0)) return 1;
  return Math.round(Math.max(0.62, Math.min(1, width / 600)) * 100) / 100;
}

/** What stands at a waist-up cut-out's feet, so a figure painted to the waist reads as standing behind something. */
export const STANDS = ["counter", "crate", "barrel", "planter", "table"] as const;
export type Stand = (typeof STANDS)[number];
export const standOf = (id: string): Stand => STANDS[Math.floor(seeded(`stand:${id}`)() * STANDS.length)];
