/**
 * The light over the walkable town (docs/town-art.md): one set of rules for the browser's picture
 * (app/town/TownWorldScene.ts) and for the art's own previews (scripts/town-art/compose.mjs), so what an artist looks
 * at is what a visitor sees.
 *
 * By day everything is multiplied by the hour's tint. At night the ground is dark except in the pools under lamps and
 * in front of lit doors, which step back toward warm daylight in three hard bands. Whatever small stands in a pool takes
 * the light of the spot its foot is on, all over; a building stays in the dark and shows its own lit windows; people stay
 * clearly brighter than the dark round them, so a face is never lost. Pure and browser-safe: no imports; everything is
 * in art pixels.
 */
export type Rgb = readonly [r: number, g: number, b: number];
/** What the hour does: the colour everything is multiplied by, and how strongly lamps and windows glow (0 by day, 1 late). */
export type HourLight = { tint: Rgb; glow: number };
/** An ellipse of light on the ground, round x, y. */
export type Pool = { x: number; y: number; rx: number; ry: number; colour: Rgb };
/** Something standing on the map, in art pixels: the ground it takes up. */
export type Lit = { name: string; x: number; y: number; w: number; h: number };

/** The light of a street lamp, and of a window when a building does not say what colour it throws. */
export const LAMP_LIGHT: Rgb = [255, 232, 184];
export const WINDOW_LIGHT: Rgb = [255, 224, 172];
/** How much brighter than the dark a person stays at night (0: as dark as the ground, 1: full daylight). */
export const PERSON_LIFT = 0.5;

/** A street lamp of any kind: "lamp", or a name that starts "lamp." (the Mile's, the quay's, the pier's). Lit, it is drawn as `<name>.lit`. */
export const isLamp = (name: string): boolean => name === "lamp" || name.startsWith("lamp.");

/** A building, a van, a hoarding: too big for the light at its foot to reach all of it. A bench or a post is not. */
const big = (t: Lit): boolean => t.h > 16 || t.w > 48;

/**
 * The pools of light on the ground: a wide one under each lamp, one in front of anything big whose windows are lit, a
 * small one at the foot of anything else that glows. `spill` says what colour a thing throws, or null when it has no
 * lights of its own.
 */
export function poolsFor(things: readonly Lit[], spill: (name: string) => Rgb | null): Pool[] {
  const out: Pool[] = [];
  for (const t of things) {
    if (isLamp(t.name)) {
      out.push({ x: t.x + t.w / 2, y: t.y + t.h - 3, rx: 42, ry: 21, colour: LAMP_LIGHT });
      continue;
    }
    const colour = spill(t.name);
    if (!colour) continue;
    if (big(t)) out.push({ x: t.x + t.w / 2, y: t.y + t.h + 4, rx: Math.min(40, Math.round(t.w * 0.36)), ry: 14, colour });
    else out.push({ x: t.x + t.w / 2, y: t.y + t.h - 2, rx: Math.round(t.w / 2) + 10, ry: 10, colour });
  }
  return out;
}

/** A pool's three hard bands, from its edge in: how far out each reaches (squared, 1 is the edge), and how strong it is. */
const BANDS: readonly (readonly [edge: number, strength: number])[] = [[1, 0.33], [0.56, 0.66], [0.22, 1]];

/** How strongly a pool lights a spot: 0 outside it, then a third, two thirds, and 1 in the middle. */
function band(p: Pool, x: number, y: number): number {
  const dx = (x - p.x) / p.rx;
  const dy = (y - p.y) / p.ry;
  const d = dx * dx + dy * dy;
  let k = 0;
  for (const [edge, strength] of BANDS) if (d <= edge) k = strength;
  return k;
}

/** The hour's tint, `lift` of the way back to daylight, then `k` of the way on to a light's own colour. */
function lit(hour: HourLight, colour: Rgb, k: number, lift: number): [number, number, number] {
  const one = (c: 0 | 1 | 2): number => {
    const dark = hour.tint[c] + (255 - hour.tint[c]) * lift * hour.glow;
    return Math.round(dark + (colour[c] - dark) * k * hour.glow);
  };
  return [one(0), one(1), one(2)];
}

/** The colour something is multiplied by when it stands at x, y. `lift` keeps it that much brighter than the dark (people). */
export function tintAt(hour: HourLight, pools: readonly Pool[], x: number, y: number, lift = 0): [number, number, number] {
  let best = 0;
  let colour: Rgb = LAMP_LIGHT;
  if (hour.glow > 0)
    for (const p of pools) {
      const k = band(p, x, y);
      if (k > best) {
        best = k;
        colour = p.colour;
      }
    }
  return lit(hour, colour, best, lift);
}

/** The colour a thing standing on the map is multiplied by: the light at its foot, or the hour's own for anything big. */
export const tintOf = (hour: HourLight, pools: readonly Pool[], t: Lit): [number, number, number] => (big(t) ? [...hour.tint] : tintAt(hour, pools, t.x + t.w / 2, t.y + t.h - 2));

/** A run of one colour on one row of the light over the ground: from x, y, w pixels wide. */
export type LightRow = { x: number; y: number; w: number; colour: Rgb };

/**
 * The light over the ground as rows to paint, one after another, over a sheet filled with the hour's tint: the edges of
 * the pools first and their middles last, so where two pools meet the stronger light wins, as it does in `tintAt`. The
 * browser paints them on a canvas and multiplies the ground by it; `lightGround` below does the same in plain numbers.
 */
export function lightRows(hour: HourLight, pools: readonly Pool[], w: number, h: number): LightRow[] {
  const out: LightRow[] = [];
  if (hour.glow <= 0) return out;
  for (const [edge, k] of BANDS)
    // Backwards, because of two lights as strong as each other the first one counts.
    for (let i = pools.length - 1; i >= 0; i--) {
      const p = pools[i];
      const colour = lit(hour, p.colour, k, 0);
      for (let y = Math.max(0, Math.floor(p.y - p.ry)); y < Math.min(h, p.y + p.ry); y++) {
        const dy = (y + 0.5 - p.y) / p.ry;
        const room = edge - dy * dy;
        if (room < 0) continue;
        const half = Math.sqrt(room) * p.rx;
        const x0 = Math.max(0, Math.ceil(p.x - half - 0.5));
        const x1 = Math.min(w - 1, Math.floor(p.x + half - 0.5));
        if (x1 >= x0) out.push({ x: x0, y, w: x1 - x0 + 1, colour });
      }
    }
  return out;
}

/** The whole ground at an hour: every pixel of `data` (RGBA, w by h) multiplied by the light that falls on it. A new array. */
export function lightGround(data: ArrayLike<number>, w: number, h: number, hour: HourLight, pools: readonly Pool[]): Uint8ClampedArray {
  const light = new Uint8Array(w * h * 3);
  for (let i = 0; i < light.length; i++) light[i] = hour.tint[i % 3];
  for (const row of lightRows(hour, pools, w, h))
    for (let x = row.x; x < row.x + row.w; x++) {
      const i = (row.y * w + x) * 3;
      light[i] = row.colour[0];
      light[i + 1] = row.colour[1];
      light[i + 2] = row.colour[2];
    }
  const out = new Uint8ClampedArray(w * h * 4);
  for (let i = 0, j = 0; i < out.length; i += 4, j += 3) {
    out[i] = (data[i] * light[j]) / 255;
    out[i + 1] = (data[i + 1] * light[j + 1]) / 255;
    out[i + 2] = (data[i + 2] * light[j + 2]) / 255;
    out[i + 3] = data[i + 3];
  }
  return out;
}
