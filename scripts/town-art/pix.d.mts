/** Types for scripts/town-art/pix.mjs, the pixel-art drawing kit, which stays plain JS so an artist runs it with plain node. */

/**
 * A colour: "#rgb", "#rrggbb" or "#rrggbbaa" (see-through: blended over what is there), or [r, g, b] / [r, g, b, a] in
 * 0 to 255. null, undefined and "" mean "no colour": that pixel is left alone.
 */
export type Colour = string | readonly number[] | null | undefined;
/** A colour where there has to be one: sums done on "no colour" throw. */
export type RealColour = NonNullable<Colour>;
export type Rgba = [r: number, g: number, b: number, a: number];
/** A seeded random number source: 0 up to (never) 1, the same run of numbers for the same seed. */
export type Random = () => number;

/** A colour as [r, g, b, a], or null for "no colour". Throws on a string that is not a colour. */
export function rgba(c: Colour): Rgba | null;
export function hex(c: readonly [r: number, g: number, b: number, a?: number]): string;
/** Mix two colours (t = 0 gives a, 1 gives b). */
export function mix(a: RealColour, b: RealColour, t: number): string;
/** HSL (h 0-360, s and l 0-100) to hex. */
export function hsl(h: number, s: number, l: number): string;
export function toHsl(c: RealColour): [h: number, s: number, l: number];
/** A ramp of `n` shades round a base colour, dark to light, hue-shifted the way pixel artists do it. */
export function ramp(base: RealColour, n?: number, opts?: { cool?: number; warm?: number; shift?: number; spread?: number; sat?: number; at?: number }): string[];
/** The sine of a whole number of degrees (any size, negative too), 1024 times, as a whole number: the same on every machine. */
export function isin(deg: number): number;
/** The cosine of a whole number of degrees, 1024 times, as a whole number. */
export function icos(deg: number): number;
/** A wave in whole pixels: the offset (-amp to amp) at step `i` of a wave that repeats every `period` steps, starting at `phase` degrees. */
export function wave(i: number, period: number, amp: number, phase?: number): number;
export function seeded(seed: string | number): Random;

/** A picture: a grid of hard-edged pixels to draw on. Every drawing method returns the picture, so calls chain. */
export class Pix {
  constructor(w: number, h: number, fill?: Colour);
  readonly w: number;
  readonly h: number;
  /** The pixels as RGBA, four bytes each, row by row from the top-left. */
  readonly data: Uint8ClampedArray;
  clone(): Pix;
  inside(x: number, y: number): boolean;
  set(x: number, y: number, c: Colour): this;
  clear(x: number, y: number): this;
  /** The colour at a pixel as "#rrggbb" (or "#rrggbbaa"), or null where nothing is drawn. */
  get(x: number, y: number): string | null;
  opaque(x: number, y: number): boolean;
  rect(x: number, y: number, w: number, h: number, c: Colour): this;
  box(x: number, y: number, w: number, h: number, c: Colour): this;
  hline(x: number, y: number, w: number, c: Colour): this;
  vline(x: number, y: number, h: number, c: Colour): this;
  line(x0: number, y0: number, x1: number, y1: number, c: Colour): this;
  ellipse(x: number, y: number, w: number, h: number, c: Colour): this;
  round(x: number, y: number, w: number, h: number, r: number, c: Colour): this;
  poly(points: ReadonlyArray<readonly [x: number, y: number]>, c: Colour): this;
  /** Draw ASCII art: each character of each row is looked up in the legend (a colour, or missing for "leave"). */
  stamp(x: number, y: number, rows: readonly string[], legend: Readonly<Record<string, Colour>>, opts?: { flipX?: boolean }): this;
  /** Draw another picture onto this one (its empty pixels leave ours alone). */
  blit(src: Pix, dx?: number, dy?: number, opts?: { flipX?: boolean; sx?: number; sy?: number; sw?: number; sh?: number }): this;
  /** Every drawn pixel through a function that returns a new colour, null to erase, or nothing to keep. */
  map(fn: (x: number, y: number, c: string) => Colour | void): this;
  recolour(table: Readonly<Record<string, Colour>>): this;
  /** A one-pixel outline round everything drawn: a colour, or a function of the pixel and the colour it borders. */
  outline(c: Colour | ((x: number, y: number, neighbour: string | null) => Colour), opts?: { corners?: boolean }): this;
  shadow(dx: number, dy: number, c?: Colour): this;
  speckle(x: number, y: number, w: number, h: number, c: Colour, density: number, rnd: Random, only?: Colour | ((c: string | null) => boolean)): this;
  dither(x: number, y: number, w: number, h: number, c: Colour, phase?: number): this;
  flipX(): Pix;
  crop(x: number, y: number, w: number, h: number): Pix;
  /** The smallest box that holds everything drawn, or null when the picture is empty. */
  bounds(): { x: number; y: number; w: number; h: number } | null;
  /** Enlarged by a whole number, every pixel a crisp square. */
  scale(n: number): Pix;
  /** The colours used and how many pixels of each, most used first. */
  colours(): [colour: string, count: number][];
  /** Write small text in the built-in 5x7 capitals. Returns the width drawn, in pixels (not the picture). */
  text(x: number, y: number, str: string, c: Colour, opts?: { outline?: Colour }): number;
  toPNG(): Buffer;
  save(path: string): this;
  static load(path: string): Pix;
}

/** The width in pixels a string takes in the built-in capitals. */
export function textWidth(str: string): number;
/** Several pictures side by side on one sheet: for looking at work in progress. */
export function sheet(pics: readonly Pix[], opts?: { gap?: number; bg?: Colour; perRow?: number }): Pix;
export function encodePNG(w: number, h: number, data: Uint8ClampedArray): Buffer;
export function decodePNG(buf: Buffer): { w: number; h: number; data: Uint8ClampedArray };
