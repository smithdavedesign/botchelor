/**
 * The light over the walkable town (docs/town-art.md): one set of rules for the browser's picture
 * (app/town/TownWorldScene.ts) and for the art's own previews (scripts/town-art/compose.mjs), so what an artist looks
 * at is what a visitor sees.
 *
 * By day everything is multiplied by the hour's tint. At night the ground is dark except in the pools under lamps and
 * in front of lit doors, which step back toward warm daylight in three hard bands. Whatever small stands in a pool takes
 * the light of the spot its foot is on, all over; a building stays in the dark and shows its own lit windows; people stay
 * clearly brighter than the dark round them, so a face is never lost. Light never lies on the sea or a lake: a lamp by
 * the water throws its pool on the deck and a broken column of warm dashes on the water under it (`glints`). Pure and
 * browser-safe: no imports; everything is in art pixels.
 */
export type Rgb = readonly [r: number, g: number, b: number];
/** What the hour does: the colour everything is multiplied by, and how strongly lamps and windows glow (0 by day, 1 late). */
export type HourLight = { tint: Rgb; glow: number };
/**
 * An ellipse of light on the ground, round x, y. A lamp's says so: by the water it also glints on it. One of a row of
 * lamps along the pier is drawn out `up` and `down` (straight, before it rounds off) to halfway to the next lamp in its
 * row, on the jetty's boards only, so the pools meet along it as one lit strip; on the sand beside it they stay round.
 */
export type Pool = { x: number; y: number; rx: number; ry: number; colour: Rgb; lamp?: boolean; up?: number; down?: number };
/**
 * The map's ground under an art pixel, as lib/town-walk.ts has it: "~" the sea, "l" a lake, "w" the boardwalk, and so
 * on. Given, light keeps off the water and the pier's lamps light the whole jetty.
 */
export type GroundAt = (x: number, y: number) => string;
const wetAt = (ground: GroundAt | undefined, x: number, y: number): boolean => {
  const c = ground?.(x, y);
  return c === "~" || c === "l";
};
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

/** How far apart two lamps of the pier's rows may stand for their pools to be drawn out to meet. */
const PIER_ROW = 96;

/**
 * The pools of light on the ground: a wide one under each lamp, one in front of anything big whose windows are lit, a
 * small one at the foot of anything else that glows. `spill` says what colour a thing throws, or null when it has no
 * lights of its own. A lamp beside the boardwalk (`ground`) throws a deeper pool, drawn out halfway to the next lamp of
 * its row each way (`up`, `down`), so the pier's meet along the jetty as one lit strip, with no dark diamonds between.
 */
export function poolsFor(things: readonly Lit[], spill: (name: string) => Rgb | null, ground?: GroundAt): Pool[] {
  const out: Pool[] = [];
  const pier: Pool[] = [];
  for (const t of things) {
    if (isLamp(t.name)) {
      const x = t.x + t.w / 2;
      const y = t.y + t.h - 3;
      const onPier = ground !== undefined && [x - 16, x + 16].some((side) => ground(side, y) === "w");
      const pool: Pool = onPier ? { x, y, rx: 52, ry: 44, colour: LAMP_LIGHT, lamp: true } : { x, y, rx: 42, ry: 21, colour: LAMP_LIGHT, lamp: true };
      out.push(pool);
      if (onPier) pier.push(pool);
      continue;
    }
    const colour = spill(t.name);
    if (!colour) continue;
    if (big(t)) out.push({ x: t.x + t.w / 2, y: t.y + t.h + 4, rx: Math.min(40, Math.round(t.w * 0.36)), ry: 14, colour });
    else out.push({ x: t.x + t.w / 2, y: t.y + t.h - 2, rx: Math.round(t.w / 2) + 10, ry: 10, colour });
  }
  for (const p of pier) {
    const row = pier.filter((q) => q !== p && Math.abs(q.x - p.x) < 8 && Math.abs(q.y - p.y) <= PIER_ROW);
    const below = Math.min(...row.filter((q) => q.y > p.y).map((q) => q.y - p.y));
    const above = Math.min(...row.filter((q) => q.y < p.y).map((q) => p.y - q.y));
    if (Number.isFinite(below)) p.down = below / 2;
    if (Number.isFinite(above)) p.up = above / 2;
  }
  return out;
}

/** A pool's three hard bands, from its edge in: how far out each reaches (squared, 1 is the edge), and how strong it is. */
const BANDS: readonly (readonly [edge: number, strength: number])[] = [[1, 0.33], [0.56, 0.66], [0.22, 1]];

/**
 * The run of pixels one of a pool's bands covers on row `y` (whose middle is y + 0.5), or null where it doesn't reach;
 * `along` the pier's boards, drawn out straight for `up` and `down` before it rounds off.
 */
function spanOf(p: Pool, edge: number, y: number, along = false): [number, number] | null {
  const d = y + 0.5 - p.y;
  const dy = (along ? (d < 0 ? Math.min(0, d + (p.up ?? 0)) : Math.max(0, d - (p.down ?? 0))) : d) / p.ry;
  const room = edge - dy * dy;
  if (room < 0) return null;
  const half = Math.sqrt(room) * p.rx;
  const x0 = Math.ceil(p.x - half - 0.5);
  const x1 = Math.floor(p.x + half - 0.5);
  return x1 >= x0 ? [x0, x1] : null;
}

/**
 * Whether a band lights pixel x, y: inside its run on that row, or one pixel out from its edge on every other pixel (a
 * pixel's dither, so the bands step softly on pale ground): past either end of the run, or over the run of the row next
 * to it where this row has none.
 */
function inBand(p: Pool, edge: number, x: number, y: number, along: boolean): boolean {
  const run = spanOf(p, edge, y, along);
  if (run && x >= run[0] && x <= run[1]) return true;
  if ((x + y) % 2 !== 0) return false;
  if (run) return x === run[0] - 1 || x === run[1] + 1;
  return [y - 1, y + 1].some((n) => {
    const next = spanOf(p, edge, n, along);
    return next !== null && x >= next[0] && x <= next[1];
  });
}

/** The pier's boards (lib/town-walk.ts "w"), where a pool of its lamps is drawn out to meet the next. */
const BOARDS = "w";

/** How strongly a pool lights a pixel: 0 outside it, then a third, two thirds, and 1 in the middle. */
function band(p: Pool, x: number, y: number, ground?: GroundAt): number {
  const along = (p.up !== undefined || p.down !== undefined) && ground?.(x, y) === BOARDS;
  let k = 0;
  for (const [edge, strength] of BANDS) if (inBand(p, edge, x, y, along)) k = strength;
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

/**
 * The colour something is multiplied by when it stands at x, y (the pixel it is on). `lift` keeps it that much brighter
 * than the dark: people, who in a coloured pool (the fountain's cyan) take its brightness but keep warm skin, its colour
 * two thirds of the way to a lamp's. Nothing lights a spot on the water (`ground`).
 */
export function tintAt(hour: HourLight, pools: readonly Pool[], x: number, y: number, lift = 0, ground?: GroundAt): [number, number, number] {
  let best = 0;
  let colour: Rgb = LAMP_LIGHT;
  const px = Math.floor(x);
  const py = Math.floor(y);
  if (hour.glow > 0 && !wetAt(ground, px, py))
    for (const p of pools) {
      const k = band(p, px, py, ground);
      if (k > best) {
        best = k;
        colour = p.colour;
      }
    }
  if (lift > 0) colour = colour.map((c, i) => Math.round(c + ((LAMP_LIGHT[i] - c) * 2) / 3)) as unknown as Rgb;
  return lit(hour, colour, best, lift);
}

/**
 * The colour a thing standing on the map is multiplied by: the light at its foot, or the hour's own for anything big.
 * Given the ground, on the pier's boards that is their lit strip, as the boards under it have; afloat (a boat, a buoy),
 * still the light round it, its own lantern's too, though none of that lies on the water.
 */
export const tintOf = (hour: HourLight, pools: readonly Pool[], t: Lit, ground?: GroundAt): [number, number, number] => {
  if (big(t)) return [...hour.tint];
  const x = t.x + t.w / 2;
  const y = t.y + t.h - 2;
  return tintAt(hour, pools, x, y, 0, wetAt(ground, Math.floor(x), Math.floor(y)) ? undefined : ground);
};

/** A run of one colour on one row of the light over the ground: from x, y, w pixels wide. */
export type LightRow = { x: number; y: number; w: number; colour: Rgb };

/**
 * The light over the ground as rows to paint, one after another, over a sheet filled with the hour's tint: the edges of
 * the pools first and their middles last, so where two pools meet the stronger light wins, as it does in `tintAt`. The
 * browser paints them on a canvas and multiplies the ground by it; `lightGround` below does the same in plain numbers.
 */
export function lightRows(hour: HourLight, pools: readonly Pool[], w: number, h: number, ground?: GroundAt): LightRow[] {
  const out: LightRow[] = [];
  if (hour.glow <= 0) return out;
  /**
   * A run of a row, less what of it lies on the water (or, drawn out `along` the pier, what lies off its boards): cut at
   * the tiles' edges, where the water or the boards start and stop.
   */
  const put = (x0: number, x1: number, y: number, colour: Rgb, along = false) => {
    const a = Math.max(0, x0);
    const b = Math.min(w - 1, x1);
    if (y < 0 || y >= h || b < a) return;
    if (!ground) {
      out.push({ x: a, y, w: b - a + 1, colour });
      return;
    }
    for (let x = a; x <= b; ) {
      const end = Math.min(b, (Math.floor(x / 16) + 1) * 16 - 1);
      if (along ? ground(x, y) === BOARDS : !wetAt(ground, x, y)) {
        const last = out[out.length - 1];
        if (last && last.y === y && last.colour === colour && last.x + last.w === x) last.w += end - x + 1;
        else out.push({ x, y, w: end - x + 1, colour });
      }
      x = end + 1;
    }
  };
  for (const [edge, k] of BANDS)
    // Backwards, because of two lights as strong as each other the first one counts.
    for (let i = pools.length - 1; i >= 0; i--) {
      const p = pools[i];
      const colour = lit(hour, p.colour, k, 0);
      // Round, then (on the pier's boards only) drawn out to meet the next lamp's.
      for (const along of ground && (p.up !== undefined || p.down !== undefined) ? [false, true] : [false])
        for (let y = Math.floor(p.y - (along ? (p.up ?? 0) : 0) - p.ry) - 1; y <= p.y + (along ? (p.down ?? 0) : 0) + p.ry + 1; y++) {
          const run = spanOf(p, edge, y, along);
          if (run) {
            // The band's own run, and its dither one pixel past each end.
            for (const x of [run[0] - 1, run[1] + 1]) if ((x + y) % 2 === 0) put(x, x, y, colour, along);
            put(run[0], run[1], y, colour, along);
            continue;
          }
          // A row it doesn't reach, beside one it does: every other pixel over that one's run.
          for (const n of [y - 1, y + 1]) {
            const next = spanOf(p, edge, n, along);
            if (!next) continue;
            for (let x = next[0] + ((next[0] + y) % 2 === 0 ? 0 : 1); x <= next[1]; x += 2) put(x, x, y, colour, along);
            break;
          }
        }
    }
  return out;
}

/**
 * The whole ground at an hour: every pixel of `data` (RGBA, w by h) multiplied by the light that falls on it, none of it
 * on the water (`ground`). A new array.
 */
export function lightGround(data: ArrayLike<number>, w: number, h: number, hour: HourLight, pools: readonly Pool[], ground?: GroundAt): Uint8ClampedArray {
  const light = new Uint8Array(w * h * 3);
  for (let i = 0; i < light.length; i++) light[i] = hour.tint[i % 3];
  for (const row of lightRows(hour, pools, w, h, ground))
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

/** A short warm dash of a lamp's light on the water by it, in art pixels: laid over the water at `alpha`, which still shows through it. */
export type Glint = { x: number; y: number; w: number; h: number; alpha: number; colour: Rgb };

/**
 * A lamp's light on the dark water by it, where light never lies as a pool: a broken column of five short dashes in the
 * lamp's own colour, from the deck down, two pixels tall and eight wide under the lamp, narrowing to one pixel by two
 * and fading a little over the next twenty-odd pixels. Each is laid over the water, nine tenths of the way to the lamp's
 * colour at the top and seven tenths at the foot: added to the dark blue, that colour came out pale blue, and laid over
 * it much under two thirds of the way, the blue still wins. Each dash shifts a pixel to one side or the other every
 * 0.4 s (`clock`, in seconds; still at 0, for a visitor who asked for less motion). Only over the water (`ground`), and
 * only while the lamps are lit (the hour's glow).
 */
export function glints(hour: HourLight, pools: readonly Pool[], ground: GroundAt, clock: number): Glint[] {
  const out: Glint[] = [];
  if (hour.glow <= 0) return out;
  const beat = Math.floor(clock / 0.4);
  // Down from the deck, wide, tall, and how far over the water to the lamp's colour.
  const DASHES = [
    [1, 8, 2, 0.9],
    [6, 6, 2, 0.85],
    [11, 5, 1, 0.8],
    [16, 3, 1, 0.75],
    [21, 2, 1, 0.7],
  ] as const;
  for (const p of pools) {
    if (!p.lamp) continue;
    // Where the water starts under the lamp, if it does within its pool: the deck's edge.
    const x = Math.round(p.x);
    let deck = -1;
    for (let y = Math.round(p.y); y <= p.y + p.ry; y++)
      if (wetAt(ground, x, y)) {
        deck = y;
        break;
      }
    if (deck < 0) continue;
    DASHES.forEach(([down, w, h, alpha], i) => {
      const y = deck + down;
      const shift = (((beat + i * 2 + x) % 3) + 3) % 3 - 1;
      const left = x - Math.floor(w / 2) + shift;
      if (!wetAt(ground, left, y) || !wetAt(ground, left + w - 1, y + h - 1)) return;
      out.push({ x: left, y, w, h, alpha, colour: p.colour });
    });
  }
  return out;
}
