/**
 * The people of Heartsease-on-Sea: a LOOK (plain data) in, a small pixel person out (docs/town-art.md).
 *
 * drawSheet(look) draws 18 cells of 24 by 40: facing down, up and to the side, each with two idle frames and four steps;
 * drawSheet(look, { blink: true }) draws the same cells with the eyes shut.
 * They are adults, about three heads tall, and the order of work is a character designer's: the silhouette (BODIES and
 * how the arms hang), then the hair (HAIR: hand-placed, every style in three facings), then the face, then the clothes.
 *
 * How it paints: every pixel is a ramp (one material: somebody's skin, their hair, their coat) and a tone on it, from 1
 * shade to 4 shine. So light and shadow are steps along a material's own ramp, and the outline, put round everything at
 * the very end, is each material's own dark (tone 0). Light falls from the top left.
 *
 * A leaf on purpose: no imports, no DOM, no clock, only whole-number arithmetic, so the same look gives the same pixels
 * in every browser, in node and in the tests.
 */

export const SPRITE_W = 24;
export const SPRITE_H = 40;
export const SPRITE_FRAMES = 6;
export const SPRITE_FACINGS = ["down", "up", "side"] as const;
export type SpriteFacing = (typeof SPRITE_FACINGS)[number];

export type Look = {
  build: string;
  height?: number;
  stance?: string;
  skin: string;
  hair: { style: string; colour: string; second?: string };
  face?: string;
  faceColour?: string;
  top: { style: string; colour: string; under?: string; trim?: string };
  bottom: { style: string; colour: string };
  shoes: string;
  extras?: { kind: string; colour?: string }[];
};

// ---------------------------------------------------------------------------------------------------------------
// Colours. The first block is the town's own palette (scripts/town-art/palette.mjs), the second is the people's.
// ---------------------------------------------------------------------------------------------------------------

/** One material, dark to light: outline, shade, base, light, shine. */
type Ramp = readonly number[];

const INKS: Record<string, number> = {
  ink: 0x2a1a2b, plum1: 0x45294a, plum2: 0x6c3d68, plum3: 0x99588a, plum4: 0xc78db0,
  wine: 0x6a1f33, berry: 0xa02c52, pink: 0xe0447a, pinkL: 0xf58ba8, pinkP: 0xfbcbd2,
  violet: 0x6e5bb0, lilac: 0xa99ce0, lilacP: 0xd8cff4,
  terra1: 0x8f3b48, terra2: 0xc95a4c, terra3: 0xee916c,
  s0: 0x3a2420, s1: 0x5a3a2a, s2: 0x7d5035, s3: 0xa46e43, s4: 0xc58f62, s5: 0xdcb08a, s7: 0xf6d6ba,
  orange: 0xee8138, honey: 0xdfa548, yellow: 0xf8d364, sand1: 0xe0b878, sand2: 0xf4da9c, sand3: 0xfdeec0,
  stone0: 0x7f6f82, stone1: 0xa18e9a, stone2: 0xcfbab1, stone3: 0xeedfca, cream: 0xfaf0dd, white: 0xfffaf0,
  leaf0: 0x1f4d4d, leaf1: 0x2a7660, leaf2: 0x3d9e74, leaf3: 0x72c98c, leaf4: 0xb2e6a0,
  navy: 0x2a3350, sea1: 0x2b7ba3, sea2: 0x36aab8, sea3: 0x79d5ca, sea4: 0xc6f3e5, blue: 0x3f6cc0, blueL: 0x86aef0,
  coal: 0x39363f, slate1: 0x474c60, slate2: 0x646a7c, slate3: 0x8a8f9c, slate4: 0xbdbfc6, olive1: 0x6f6a55, olive2: 0x948e6e,
  // skin
  light1: 0xd3957a, light2: 0xf0c0a0, fair1: 0xc07f63, fair2: 0xe3aa86, olive3: 0xd3a273, olive4: 0xe9c79c,
  tan2: 0xbd8459, brown2: 0x9a6645, ebony2: 0x6b4739, blush: 0xe8907e, flush: 0xc9705a, shadow: 0xb08d7c,
  // hair
  rust0: 0x5a2e22, rust1: 0x8a4b2e, rust2: 0x9a4324, rust3: 0xc5602f, amber: 0xf8b865,
  sandy2: 0x8f7048, sandy3: 0xbf985f, gold1: 0xb07f3c, plat1: 0xc2a67e, plat2: 0xecd9ae, silver: 0xe6e4e8,
  // cloth
  linen: 0xd0c6d2, jet1: 0x30293a, jet: 0x403c48, steel: 0x6d7c94, red: 0xcf4048, claret: 0x4a1a2c, magenta: 0xc2378f,
  navy2: 0x32406a, indigo: 0x3d4f7c, denim: 0x4c6a96, denimL: 0x7391bd, sky: 0x64b1d8, violet0: 0x4d3f86,
  olive0: 0x4d4a41, moss0: 0x34472a, moss: 0x4a6332, moss2: 0x6d8a45,
};
const ramp = (names: string): Ramp => names.split(" ").map((n) => INKS[n]);
const ramps = (table: Record<string, string>): Record<string, Ramp> => Object.fromEntries(Object.entries(table).map(([k, v]) => [k, ramp(v)]));

const SKINS = ramps({
  light: "s2 light1 light2 s7 cream",
  pale: "s2 fair2 s7 cream white",
  fair: "s2 fair1 fair2 s7 cream",
  olive: "s1 s3 olive3 olive4 cream",
  tan: "s0 brown2 tan2 olive3 stone3",
  brown: "s0 s2 brown2 tan2 s5",
  deep: "ink s1 s2 brown2 s5",
  ebony: "ink s1 ebony2 brown2 s5",
});
/** The warmth in a cheek, by skin. */
const CHEEK: Record<string, number> = { light: INKS.blush, pale: INKS.blush, fair: INKS.blush, olive: INKS.flush, tan: INKS.flush, brown: INKS.flush, deep: INKS.rust2, ebony: INKS.rust1 };

/** The line of a mouth, by skin: warmer and lighter than the outline, so that it is a mouth and not a beard. */
const MOUTH: Record<string, number> = { light: INKS.flush, pale: INKS.flush, fair: INKS.flush, olive: INKS.rust1, tan: INKS.rust1, brown: INKS.rust0, deep: INKS.rust0, ebony: INKS.rust0 };

/** A day's growth on light skin, where the skin's own shade would be a blush. */
const STUBBLE: Record<string, number> = { light: INKS.shadow, pale: INKS.shadow, fair: INKS.shadow };

const HAIRS = ramps({
  brown: "ink s0 s1 s2 s3",
  black: "ink jet1 jet slate1 slate2",
  espresso: "ink ink s0 s1 s2",
  chestnut: "s0 rust0 rust1 s3 s4",
  auburn: "s0 rust0 rust2 rust3 terra3",
  copper: "rust0 rust2 rust3 orange amber",
  sandy: "s1 s2 sandy2 sandy3 sand2",
  blonde: "s1 gold1 honey yellow sand3",
  platinum: "s2 plat1 plat2 sand3 white",
  grey: "slate1 slate2 slate3 slate4 silver",
  silver: "slate2 slate3 slate4 silver white",
  pink: "wine berry pink pinkL pinkP",
  blue: "navy indigo blue blueL lilacP",
  cyan: "navy sea1 sea2 sea3 sea4",
  violet: "plum1 violet0 violet lilac lilacP",
});

const CLOTHS = ramps({
  white: "stone0 linen white white white",
  cream: "stone0 stone2 stone3 cream white",
  stone: "plum1 stone1 stone2 stone3 cream",
  silver: "slate2 slate3 slate4 silver white",
  grey: "slate1 slate2 slate3 slate4 silver",
  steel: "coal slate1 steel slate3 slate4",
  slate: "coal slate1 slate2 slate3 slate4",
  charcoal: "ink coal slate1 slate2 slate3",
  black: "ink jet1 jet slate1 slate2",
  navy: "ink navy navy2 indigo denim",
  indigo: "ink navy indigo denim denimL",
  denim: "navy indigo denim denimL blueL",
  blue: "navy indigo blue blueL lilacP",
  sky: "indigo sea1 sky sea4 white",
  teal: "navy sea1 sea2 sea3 sea4",
  aqua: "sea1 sea2 sea3 sea4 white",
  green: "leaf0 leaf1 leaf2 leaf3 leaf4",
  bottle: "ink leaf0 leaf1 leaf2 leaf3",
  moss: "ink moss0 moss moss2 olive2",
  olive: "ink olive0 olive1 olive2 plat1",
  khaki: "s1 sandy2 plat1 sand1 plat2",
  mustard: "s1 gold1 honey yellow sand3",
  yellow: "s2 honey yellow sand3 white",
  orange: "terra1 terra2 orange amber sand3",
  terracotta: "wine terra1 terra2 terra3 s7",
  coral: "terra1 terra2 terra3 s7 cream",
  red: "wine terra1 red terra3 pinkP",
  burgundy: "ink claret wine terra1 terra2",
  pink: "wine berry pink pinkL pinkP",
  blush: "berry pinkL pinkP white white",
  magenta: "plum1 plum2 magenta pink pinkL",
  violet: "plum1 violet0 violet lilac lilacP",
  lilac: "plum2 violet lilac lilacP white",
  plum: "ink plum1 plum2 plum3 plum4",
  aubergine: "ink jet1 plum1 plum2 plum3",
  mauve: "plum1 plum2 plum3 plum4 pinkP",
  brown: "ink s0 s1 s2 s3",
  leather: "s0 s1 s2 s3 s4",
  tan: "s1 s3 s4 s5 s7",
  sand: "s2 s4 sand1 sand2 sand3",
});
const EYE: Ramp = ramp("ink ink ink ink white");

// ---------------------------------------------------------------------------------------------------------------
// The paper: one cell, where every pixel is a ramp and a tone.
// ---------------------------------------------------------------------------------------------------------------

/** What each letter of a drawing paints: a ramp and a tone on it. */
type Legend = Record<string, readonly [Ramp, number]>;

class Cell {
  ramp: (Ramp | null)[] = new Array(SPRITE_W * SPRITE_H).fill(null);
  tone: Uint8Array = new Uint8Array(SPRITE_W * SPRITE_H);
  put(x: number, y: number, r: Ramp, t: number): void {
    if (x < 0 || y < 0 || x >= SPRITE_W || y >= SPRITE_H) return;
    this.ramp[y * SPRITE_W + x] = r;
    this.tone[y * SPRITE_W + x] = t;
  }
  at(x: number, y: number): Ramp | null {
    return x < 0 || y < 0 || x >= SPRITE_W || y >= SPRITE_H ? null : this.ramp[y * SPRITE_W + x];
  }
  clear(x: number, y: number): void {
    if (x >= 0 && y >= 0 && x < SPRITE_W && y < SPRITE_H) this.ramp[y * SPRITE_W + x] = null;
  }
  row(x0: number, x1: number, y: number, r: Ramp, t: number): void {
    for (let x = x0; x <= x1; x++) this.put(x, y, r, t);
  }
  col(x: number, y0: number, y1: number, r: Ramp, t: number): void {
    for (let y = y0; y <= y1; y++) this.put(x, y, r, t);
  }
  /** One step darker on its own ramp: what a shadow does here. */
  shade(x: number, y: number): void {
    const i = y * SPRITE_W + x;
    if (this.at(x, y) && this.tone[i] > 1) this.tone[i]--;
  }
  stamp(x: number, y: number, rows: readonly string[], legend: Legend): void {
    for (let j = 0; j < rows.length; j++)
      for (let i = 0; i < rows[j].length; i++) {
        const v = legend[rows[j][i]];
        if (v) this.put(x + i, y + j, v[0], v[1]);
      }
  }
  /** Something laid on top: stamped, and it throws a line of shade below itself and to its right. */
  lay(x: number, y: number, rows: readonly string[], legend: Legend): void {
    this.stamp(x, y, rows, legend);
    const solid = (i: number, j: number): boolean => (rows[j]?.[i] ?? ".") in legend;
    for (let j = 0; j <= rows.length; j++)
      for (let i = 0; i <= rows[0].length; i++) if (!solid(i, j) && (solid(i - 1, j) || solid(i, j - 1))) this.shade(x + i, y + j);
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Bodies, hand-placed: half-widths from the middle line (between columns 11 and 12), so a figure and not a box.
// ---------------------------------------------------------------------------------------------------------------

type Pair = readonly [number, number];
type Body = {
  /** The trunk without its arms, from the shoulder row down to the row above the belt, and the belt row. */
  trunk: readonly number[];
  belt: number;
  /** Each leg from the row under the belt to the ankle, feet apart: its outer edge and its inner one. */
  leg: readonly Pair[];
  /** A hanging arm from the shoulder to the fingertips: how far out it reaches, and how thick it is. */
  arm: readonly Pair[];
  /** From the side: the back and the front edge of each trunk row, then of the hips. */
  side: readonly Pair[];
  seat: Pair;
};
const pairs = (list: string): readonly Pair[] => list.split(" ").map((v) => v.split("-").map(Number) as [number, number]);
const halves = (list: string): readonly number[] => list.split(" ").map(Number);

const BODIES: Record<string, Body> = {
  average: {
    trunk: halves("5 6 5 5 5 4 4 4"), belt: 4,
    leg: pairs("4-1 4-1 5-1 5-1 5-1 5-1 5-2 5-3 5-3 5-3 5-3"),
    arm: pairs("6-1 7-2 7-2 7-2 7-2 7-2 8-2 8-2 8-2 8-2"),
    side: pairs("10-13 9-14 8-15 8-15 8-15 9-14 9-14 9-14"), seat: [9, 14],
  },
  slim: {
    trunk: halves("5 5 4 4 4 3 3 3"), belt: 3,
    leg: pairs("3-1 4-1 4-1 4-1 4-1 4-1 4-2 4-2 4-2 4-2 4-2"),
    arm: pairs("6-1 6-2 6-2 6-2 6-2 6-2 7-2 7-2 7-2 7-2"),
    side: pairs("10-13 9-14 9-14 9-14 10-14 10-13 10-13 10-13"), seat: [10, 13],
  },
  athletic: {
    trunk: halves("6 6 6 5 5 4 4 4"), belt: 4,
    leg: pairs("4-1 5-1 5-1 5-1 5-1 5-1 5-2 5-3 5-3 5-3 5-3"),
    arm: pairs("7-1 8-3 8-3 8-3 8-3 8-2 8-2 8-2 8-2 8-2"),
    side: pairs("10-13 9-15 8-16 8-16 8-15 9-15 9-14 9-14"), seat: [9, 14],
  },
  broad: {
    trunk: halves("6 7 7 6 6 6 5 5"), belt: 5,
    leg: pairs("5-1 5-1 6-1 6-1 6-1 6-1 6-2 6-3 6-3 6-3 6-3"),
    arm: pairs("7-1 9-3 9-3 9-3 9-3 9-3 9-2 9-2 9-2 9-2"),
    side: pairs("9-14 8-15 7-16 7-16 7-16 8-16 8-16 8-15"), seat: [8, 15],
  },
  heavy: {
    trunk: halves("6 7 7 7 7 7 7 6"), belt: 6,
    leg: pairs("6-1 6-1 6-1 6-1 6-1 6-1 6-2 6-3 6-3 6-3 6-3"),
    arm: pairs("7-1 9-3 9-3 9-3 9-3 9-2 10-2 10-2 10-2 10-2"),
    side: pairs("9-14 8-15 7-16 7-16 7-17 7-17 7-17 8-16"), seat: [8, 15],
  },
  stout: {
    trunk: halves("5 6 6 6 7 7 7 6"), belt: 6,
    leg: pairs("6-1 6-1 6-1 6-1 5-1 5-1 5-2 5-3 5-3 5-3 5-3"),
    arm: pairs("6-1 7-2 8-2 8-2 9-2 9-2 9-2 9-2 9-2 9-2"),
    side: pairs("10-13 9-14 8-16 8-17 8-17 8-17 8-17 8-16"), seat: [8, 15],
  },
  curvy: {
    trunk: halves("4 5 5 5 4 3 3 4"), belt: 4,
    leg: pairs("5-1 5-1 5-1 5-1 5-1 5-1 4-1 4-2 4-2 4-2 4-2"),
    arm: pairs("5-1 6-2 6-2 6-2 6-2 6-2 7-2 7-2 7-2 7-2"),
    side: pairs("10-13 9-14 9-15 9-15 9-14 10-13 10-13 9-13"), seat: [8, 14],
  },
};
export const BUILDS: readonly string[] = Object.keys(BODIES);
export const STANCES: readonly string[] = ["easy", "hip", "folded", "pockets", "clasped", "hold", "akimbo"];
export const SKIN_TONES: readonly string[] = Object.keys(SKINS);
export const HAIR_COLOURS: readonly string[] = Object.keys(HAIRS);
export const CLOTH_COLOURS: readonly string[] = Object.keys(CLOTHS);

// ---------------------------------------------------------------------------------------------------------------
// Hair: the portrait. Every style is a contact sheet, hand-placed: front, back and side next to each other, 18 wide, so
// that the three can be seen to be one head. It is stamped from column 3 of the cell: the face is columns 5 to 12 of a
// drawing, its eyes on rows 11 and 12. Letters: d shade, h base, l light, w shine; the same in capitals for the second
// colour; 1 to 4 the skin's own tones; t the tie, b a bead. A "-" is an empty row. The rows are for somebody of the
// usual height, and move with the head.
//
// What makes one good: a row of height above the skull and a pixel of width beyond it; ONE big light near the top left,
// a plain middle, two or three long dark locks, a shaded right edge, a dark nape. Never a pattern of single pixels.
// ---------------------------------------------------------------------------------------------------------------

type Art = { y: number; rows: readonly string[] };
type Views = Record<SpriteFacing, Art>;
/** One drawing on its own, as its rows. */
const pack = (drawing: string): readonly string[] => drawing.trim().split("\n").map((r) => r.trim());
/** A contact sheet cut into its drawings. The first line is row y. */
function sheet(y: number, text: string): Art[] {
  const lines = text.trim().split("\n").map((line) => line.trim().split(/ +/));
  return lines[0].map((_, i) => {
    const rows = lines.map((line) => line[i] ?? "-");
    const top = rows.findIndex((r) => r !== "-");
    return { y: y + top, rows: rows.slice(top).filter((r) => r !== "-") };
  });
}
function views(y: number, text: string): Views {
  const [down, up, side] = sheet(y, text);
  return { down, up, side };
}

type Hair = Views & {
  /** From this row down the hair is loose, and swings a pixel with the walk. */
  loose?: number;
  /** The ears are covered. */
  ears?: false;
  /** Under a knot or a crest: the row where the head itself begins, and where the band of headphones sits. */
  crown?: number;
  /** The line of the drawing that somebody small does without, when it is not the fourth. */
  spare?: number;
};
const hair = (y: number, text: string, more: { loose?: number; ears?: false; crown?: number; spare?: number } = {}): Hair => ({ ...views(y, text), ...more });

const HAIR: Record<string, Hair> = {
  // ---- Short ----
  crop: hair(5, `
    ......hhhhhh...... ......hhhhhh...... ......hhhhhh......
    .....hllllhhh..... .....hllllhhh..... .....hlllhhhh.....
    ....hllwlhhhhd.... ....hllwwlhhhd.... ....hllwwlhhhh....
    ....hlllhhhhdd.... ....hllwlhhhhd.... ....hllwlhhhhd....
    ....hhd....hdd.... ....hlllhhhhhd.... ....hhlhhhh.d.....
    ....h........d.... ....hhlhhhhhdd.... ....hhhhhd........
    -                  ....hhhhhhhhdd.... ....hhhhd.........
    -                  .....hhhhhhdd..... ....dhhd..........
    -                  .....ddhhdddd..... .....dhhd.........
    -                  ......dddddd...... .....ddd..........
    -                  -                  ......d...........`),
  bald: hair(7, `
    .......3.......... .......33......... ......33..........
    ......34.......... ......344......... .....344..........
    -                  ......33.......... ......3...........`),
  buzz: hair(6, `
    ......hhhhhh...... ......hhhhhh...... ......hhhhhh......
    .....hhllhhhd..... .....hhllhhhd..... .....hhllhhhh.....
    .....hlhhhhhd..... .....hlhhhhhd..... .....hlhhhhhd.....
    .....H......D..... .....hhhhhhhd..... .....hhhhhd.......
    .....H......D..... .....HhhhhhhD..... .....HHHHH........
    -                  .....HHhhhhDD..... .....HHH..........
    -                  .....DHHHHDDD..... .....DHH..........
    -                  ......DDDDDD...... ......DD..........`),
  fade: hair(4, `
    .........hhh...... .......hhh........ ...........hhh....
    ......hhlllhh..... ......hhllhhh..... ......hhhhllllh...
    .....hllwwlhhh.... .....hllwlhhd..... .....hhllwwllhh...
    .....hlwwllhhd.... .....hlwllhhd..... .....hlwwllhhhd...
    .....hhlhh.hhd.... .....hlhhhhdd..... .....hllhhhhhd....
    .....dh.....dd.... .....dhhhhddd..... .....dhhhh..d.....
    .....1......1..... .....1dhdhdd1..... .....1dhh.........
    .....1......1..... .....11dddd11..... .....11d..........
    -                  .....11111111..... .....11...........
    -                  ......111111...... .....111..........
    -                  -                  ......11..........`),
  sidepart: hair(4, `
    ......hhhhhh...... ......hhhhhh...... -
    ....hhhlllhdhh.... ....hhdhllhhhh.... ......hhhhhh......
    ...hhllwwllhdhd... ...hhhdllwlhhhd... ....hhllllhhhh....
    ...hllwwllhhdhd... ...hhhdhllhhhhd... ...hhllwwllhhhh...
    ...hhllhhhhd.hd... ...hhlhhhhhhhhd... ...hllwwllhhhhd...
    ...hhhhhhd...dd... ...hllhhhhhhhhd... ...hllllhh...d....
    ....hhhd......d... ...hlhhhhhhhhdd... ....hlhhh.........
    ....hd............ ....hhhhhhdhhd.... ....hhhh..........
    -                  ....hhhhhhdhdd.... ....dhhh..........
    -                  .....hhhhdhdd..... ....ddhh..........
    -                  .....dhhhdddd..... .....ddh..........
    -                  ......dddddd...... -`),
  quiff: hair(4, `
    .......hhhhhh..... ......hhhhhh...... .........hhhh.....
    .....hhhlllhhh.... .....hhllhhhh..... ......hhhlllhh....
    ....hhllwwwllhd... ....hhlwwlhhhd.... ....hhhllwwlhhh...
    ....hhhhhhddhhd... ....hlllhhhhhd.... ....hhhhhhhhhd....
    ....hdd...dhhd.... ....hllhhhhhhd.... ....hhhhhhdd......
    ....d......dhd.... ....hhhhhhhhdd.... ....dhhhhd........
    ....d........d.... ....dhhhhhhhdd.... ....dhhhd.........
    -                  .....dhhhhddd..... ....ddhd..........
    -                  .....dddddddd..... .....ddd..........
    -                  ......1dddd1...... .....1dd1.........`),
  tousled: hair(4, `
    .........hh....... .......hh......... ........h.hh......
    ......hhhllhh.h... ...h.hhhllhh...... ......hhhllhh.....
    ....hhhllhwlhhh... ....hhhllwlhhhh... ....hhhllwlhhhh...
    ...hhlhhhdhhhlhd.. ...hhllwlhhhhhhhd. ...hhhlllhhhhhd...
    ..hhhhdhhhhdhhhd.. ..hhhlllhhhhhhhd.. ...hhhhhhhhdhd....
    ...hhd.dhd..dhhhh. ..hhhllhhhhhhhhdd. ..hhhhhhhhd.hd....
    ..hhd........dhd.. ...hhhhhhhdhhhdhh. .h.hhhhhdd..d.....
    ...h..........h... ..hhhhhhhddhhhhd.. ..hhhhhhd.........
    -                  ...hhhdhhdhhhddd.. ...hhhhd..........
    -                  ....hddhhdhhddd... ..hdhhdd..........
    -                  .....d.dd.dd...... ....d.dd..........`),
  // Combed straight back: a high forehead, bare temples and a small peak.
  slick: hair(4, `
    ......hhhhhh...... ......hhhhhh...... .......hhhhhh.....
    .....hhlwwlhh..... .....hhlllhhh..... .....hhlllhhhhh...
    ....hhlwwwlhhd.... ....hhlwwlhhhd.... ....hhlwwwwllhh...
    ....hllhhlhhdd.... ....hllwlhhhhd.... ....hlllwllhhd....
    ....h...hd...d.... ....hllhhhdhhd.... ....hhhllhhd......
    ....h........d.... ....hlhhhhdhdd.... ....hllhhhd.......
    ....h........d.... ....hlhhdhdhdd.... ....hlhhhd........
    ....d........d.... ....hhhhdhdhdd.... ....hhhhd.........
    -                  ....dhhhdhhddd.... ....dhhhd.........
    -                  .....hhhdhhdd..... ....dhhhd.........
    -                  .....ddhhhddd..... .....dhhd.........
    -                  ......dddddd...... .....ddd..........`),
  // Nothing on top: a ring of hair from ear to ear, round the back.
  horseshoe: hair(6, `
    ......333222...... ......222222...... ......22222.......
    .....23432222..... .....23332221..... .....23332222.....
    .....33322221..... .....23442221..... .....23432222.....
    ....h32222221d.... ....hd333221hd.... ....hd3322222.....
    ....hh......dd.... ....hhdddddhhd.... ....hhhddhd.......
    ....h........d.... ....hlhhhhhhhd.... ....hhhlhd........
    -                  .....hhhlhhhd..... ....dhhhd.........
    -                  .....dhhhhhdd..... .....dhdd.........
    -                  ......dddddd...... ......dd..........`),
  // A cloud of it, standing off the head.
  wisps: hair(4, `
    .....h..hh...h.... ....h...hh..h..... .....h..h.h.......
    ...hlwlhhhlllhh... ...hhllhhhhhhhh... ....hlwlhlhh......
    ..hlwhhdhllhhdhh.. ..hhlwwlhhhhhhhh.. ..hhlwhhdhhdh.....
    ...lhhhdhlhhhdd... ...hlwwllhhhhhhd.. ...hlhhhdhhhdh....
    ..lldd..dd.ddlld.. .hhhlllhhhhhhhhh.. ..hlldddhhdddd....
    ...hd........hd... ..hhllhhhhhhhhhdh. ..llhhdhllld......
    ..hhd........dld.. ...hhhhhhhhhhhhd.. .hlhhhdlld........
    ...d..........d... .hhhhhhdhhhhdhhdd. ..hdddhld.........
    -                  ...dhhhdhhhhdhd... ...dllld..........
    -                  ....ddhdhhdhdd.... ....d.d...........
    -                  .....d..dd..d..... -`),

  // ---- Cut to a shape ----
  pixie: hair(5, `
    ......hhhhhh...... ......hhhhhh...... ......hhhhhh......
    ....hhllllhhhh.... ....hhlllhhhhd.... ....hhllllhhhh....
    ...hhllwwllhhhd... ...hhllwwlhhhhd... ...hhllwwllhhhh...
    ...hllwwllhhhhd... ...hllwllhhhhhd... ...hllwwllhhhhd...
    ..hllllhhhh..hd... ...hlllhhhhhhdd... ...hllllhhhhdhd...
    ...hllh.....dhd... ...hhlhhhhhhhdd... ...hllhhhh..d.....
    ..hhh.......dd.... ....hhhhhhhhdd.... ...hhhhhh.........
    ....h........d.... ....dhhhhhhddd.... ....hhhh..........
    ....d............. .....dhhdhddd..... ...h.dhhh.........
    -                  .....dd.dh.dd..... .....dh.d.........
    -                  ......d..d........ ......d...........`),
  undercut: hair(4, `
    ......hh.hhh...... ......hhh.hh...... .......hh.hhh.....
    ....hhllllhhh..... ....hhhllllhhh.... .....hhllllhhh....
    ...hllwwllhhdD.... ...hhllwwlllhhhd.. ....hllwwwllhhhd..
    ..hlwwllhdhhhHD... ...hllwwllhhhhhdd. ...hllwwllhhhhhd..
    ..hlllhdllhh.HH... ...hlllhhhhhhhhhd. ...hllllhhhhllhd..
    .hllhh.hlh...HH... ....hhhhhdhhhdhhd. ...dhhhhhdhhhlhd..
    .hllh...d....HD... ....ddhhdddhddhhd. ....HHdhhd..hhd...
    .hhh.........H.... ....HHddHHHdHHdhd. ....HHHdh....hd...
    ..hd.........D.... ....HHHHHHHHHDdd.. ....HHHH.....d....
    ...d.............. .....HHHHHHHDD.... .....HHH..........
    -                  .....DHHHHHDDD.... .....DHH..........
    -                  ......DDDDDD...... ......D...........`),
  bob: hair(5, `
    ......hhhhhh...... ......hhhhhh...... ......hhhhhh......
    ....hhllllhhhh.... ....hhllllhhhh.... ....hhlllllhhh....
    ...hhllwwlhhhhd... ...hhllwwlhhhhd... ...hhllwwwllhh....
    ...hllwwlhhdhhd... ...hllwwlhhhhhd... ...hllwwllhhhhd...
    ..hlllhh....hhhd.. ..hllllhhhhhhhdd.. ..hllllhhhh..d....
    ..hllh......dhhd.. ..hlllhhhhhhhhdd.. ..hllhhhhhd.......
    ..hllh.......hhd.. ..hllhhhhhdhhhdd.. ..hlhhhhhh........
    ..hlhh.......hhd.. ..hlhhhdhhdhhhdd.. ..hlhhhhhh........
    ..hlhh.......hhd.. ..hlhhddhhdhhhdd.. ..hlhhhhhhd.......
    ..hlhhd.....dhhd.. ..hhhhdhhddhdhdd.. ..hhhdhhhhd.......
    ..hhhhd.....dhdd.. ..hhhddhdddhdddd.. ..dhhddhhhdd......
    ...hhdd.....ddd... ...dddddddddddd... ...ddhd.ddd.......
    ....dd.......d.... -                  -`, { ears: false }),
  fringe: hair(4, `
    ......hhhhhh...... ......hhhhhh...... ......hhhhh.......
    ....hhhllhhhhh.... ....hhhlllhhhh.... ....hhhllhhhh.....
    ...hhhlwllhhhhd... ...hhhlwwlhhhhd... ...hhhlwwlhhhh....
    ...hhlwlllhhhhd... ...hhlwwlhhhhhd... ...hhlwwlhhhhd....
    ...hhllhlhhhhhd... ...hhlllhhhhhhd... ...hhlllhhhhhd....
    ...hhhdhdhhdhhd... ...hhllhhhhhhhd... ...hhllhhhhhhd....
    ...hhd......dhd... ...hhlhhhdhhdhd... ...hhlhhhdhdd.....
    ...hhd......dhd... ...hhlhhhdhhdhd... ...hhlhhhd........
    ...hhd......dhd... ...hhhhhhdhhdhd... ...hhhhhhd........
    ...hhd......dhd... ...hhhhdhhhhdhd... ...hhhhdhd........
    ...hhd......dhd... ...hhhhdhhdhhdd... ...hhhhdhd........
    ...hhd......dhd... ...hhhhdhhdhhdd... ...hhhhdhd........
    ...hhhd....dhhd... ...hhdhdhhdhhdd... ...hhdhdhd........
    ...dhhd....dhdd... ...dhdhdhhdhddd... ...dhdhdhd........
    ....dd......dd.... ....dddddddddd.... ....dddddd........`, { ears: false }),
  shag: hair(4, `
    .......hhhh....... .......hhhh....... .......hhhh.......
    .....hhllhhhhh.... ....hhhllhhhhh.... .....hhlllhhh.....
    ....hhllwlhhhh.... ....hhllwlhhhhh... ....hhlwwlhhhh....
    ...hhlwwlhhhhhd... ...hhllwllhhhhhd.. ...hhlwwllhhhhd...
    ..hhlllhhlhhhhd... ..hhhlllhhhhhhhd.. ..hhllllhhhhhhd...
    ..hlHhhh...hhdHd.. ..hhhllhhhhdhhhdd. ..hhlhhHHhhh.hd...
    .hhHH.......dHHh.. .hHhhhhhhhhdhhHdd. .hhhhhHHh...d.....
    ..HhH.......dHh... ..hHhhdhhhhdhhHd.. ..hhhHHhd.........
    ...H.........H.d.. .hhHhhdhhhdhhhdHd. ..hhHdHh..........
    ..hH.........hH... ..hhhhdhhhdhhdhd.. .hhhHdhhd.........
    .h.d........dh.d.. ..dhhddhhhdhhddhd. ..dhdhhdh.........
    ...d.........d.... ..d.hhdhdhhdhd.d.. ...d.hd.d.........
    -                  ....d..dd.hd.d.... .....d............
    -                  ...........d...... -`),
  mohawk: hair(4, `
    .......h.h........ .......h.h........ .....h..h..h......
    ......hllhh....... ......hllhh....... ...h.hllhhlhh.h...
    ......hlwhhd...... ......hlwhhd...... ..hlhllwwlllllhh..
    .....2hllhhd2..... .....1hllhhd1..... .hhhllwwwlllhhd...
    .....12hhhd21..... .....1hllhhd1..... ..hhhhhhhhhhdd....
    .....1..dd..1..... .....1hlhhdd1..... .hhhd111111.......
    .....1......1..... .....1hlhhdd1..... ..hhd1111.........
    -                  .....1hhhhdd1..... .hhdd111..........
    -                  .....1dhhhdd1..... ..hdd11...........
    -                  .....11dhdd11..... ...dd11...........
    -                  ......11dd11...... ....d.11..........
    -                  -                  ......11..........`, { crown: 7 }),

  // ---- Curls: one big light, and a few round clusters that never line up ----
  cropcurls: hair(4, `
    .....hh.hh.hh..... .....hh.hh.hh..... .....hh.hhh.......
    ....hhllhhhhhhd... ....hhllhhhhhhd... ....hhllhhhh......
    ...hhlwlhhhllhd... ...hhlwlhhhhhhd... ...hhlwlhllhd.....
    ...hlllhhhhlhhhd.. ...hlwllhhhllhhd.. ...hlwllhlhhhd....
    ..hhllhhhdhhhhhd.. ..hhlllhhhhlhhhd.. ..hhlllhhhhhhd....
    ...hhd.d...dhdd... ...hhlhhhhhhhhhd.. ...hhlhhhhhdhd....
    ...hhd.....dhdd... ...hhhhllhhhhhdd.. ...hhhhllhd..d....
    ..hhd.......hhd... ..hllhhlhhdhhhdd.. ..hllhhlhd........
    ...hd.......dhd... ...hlhhhhhdhlhd... ...hlhhhhd........
    ....d........d.... ...dhhddhhhhhdd... ...dhhddhd........
    -                  ....dhhdhhddhd.... ....dhddd.........
    -                  .....d..dd.d...... .....d..d.........`),
  coils: hair(4, `
    ......hhhh.hh..... ......hhhh.hh..... ......hhhhh.......
    ....hhhllhhhhh.... ....hhhllhhhhhh... ....hhhllhhh......
    ...hhllwlhhhllhd.. ...hhllwlhhhhhhd.. ...hhllwlllhh.....
    ..hhllwllhhllhhD.. ..hhllwllhhhllhhD. ..hhllwlllhhhD....
    .hhhllllhhhhhhhhd. .hhhllllhhhhhlhhd. .hhhllllhhhhhD....
    .hhhhllhhddhhhhdD. .hhhhllhhhhhhhhhd. .hhhhllhhddhhD....
    ..hhhd......dhhhD. ..hhhhhhhllhhhhdD. ..hhhhhhhd...d....
    .hllhd.......hhD.. .hllhhhhhlhhhhhhD. .hhllhhhhd........
    .Hlhd........hhdd. .Hlhhddhhhhhddhhd. .Hhlhhllhd........
    ..Hhd........hhD.. ..Hhhhhhhhhhhhhd.. ..Hhhhhlhdd.......
    ..HHhd......dhdd.. ..HHhhllhhddhhdD.. ..HHhddhhdd.......
    ...HHd......ddD... ...HHdhlhhhhhDd... ...HHhhddd........
    ....D........D.... ....HHD.HHD.DDD... ....HHD.D.........`, { ears: false }),
  curls: hair(4, `
    .......hhhh....... .......hhhh....... ......hhhhh.......
    ....hhhllhhhhh.... ....hhhhlhhhhh.... ....hhhllhhhh.....
    ...hhllwllhhllh... ...hhlwllhhhlhh... ...hhllwlhhllh....
    ..hhlllhhhhhhhhhd. .hhhlllhdhhlhhhdd. .hhhllllhhhhhd....
    .hhhllhd..dhhhhdd. .hllhhhdhhhhhhlhd. .hhhhllhhdhhhd....
    .hllhd......dhhhd. .hlhhhdhhllhhhlhhd hhhhhhhhhdd.d.....
    hhlhhd.......hhhhd hhhhhddhhllhhdhhdd hhllhhhlhd........
    .hhhdd.......dhhd. hhllhhhhhhhhhdhhd. .hlhhllhhd........
    .hhhhd.......hlld. .hllhhdhhhhhddhhd. .hhhhhhhdd........
    hhllhd.......hlhhd hhhhhddhhhhddhllhd hhhllhhhhd........
    .hlhhd......dhhdd. hdhhddhhllhhhhllhd hhhlhhhllhd.......
    .hhhhhd.....hhhdd. .dhhhhhhllhhdhhhd. .hhhhhhlhdd.......
    ..hhhdd.....dhdd.. ..dhllhhhhhddhhdd. ..hhhddhhhd.......
    ...dd.d......hd... ...dhlhdhhddhdd... ...dd.hhdd........
    -                  ....dd..ddd.d..... -`, { ears: false }),
  afro: hair(4, `
    .....hhhhhh.hh.... .....hhhhhh.hh.... ....hhhhhhh.......
    ...hhhllhhhhhhh... ...hhhllhhhhhhh... ..hhhllhhhhhh.....
    ..hhllwllhhhhhhhd. ..hhllwllhhhhhhhd. .hhllwllhhhhhh....
    .hhlllllhhhllhhhdd .hhlllllhhhllhhhhd hhlllllhhhhhdd....
    hhhllllhhhhhddhhd. hhhllllhhhhhddhhd. .hhllhhhhdhhdd....
    hhhhllhhddhhhhhhdd hhhhllhhhhhhhhhhdd hhhhhhhhhhhdd.....
    .hhhhd......dhhhdd .hhhhhhhllhhhhhddd .hhhhllhh...d.....
    hhllhd......dhhdd. hhllhhhllhhhhhhhd. hhllhhlhhd........
    .hlhd........hhdd. .hlhhhhhddhhllhdd. .hlhhhddhd........
    .hhhd........hhdd. .hhddhhhhhhllhhdd. .hhhddhhdd........
    ..hhdd......dhdd.. ..hhhhhhhhhhddhd.. ..hhhhhhdd........
    ...hhd......ddd... ...dhhddhhhhhdd... ...dhhdddd........
    ....d........d.... .....ddd.dddd..... .....ddd..........`, { ears: false }),
  // Pulled up smooth into one big ball, wider than the head, with a waist where it is tied.
  puff: hair(4, `
    ......hh.hhh...... ......hh.hhh...... .....hhh.hh.......
    ....hhllwhhhhh.... ....hhllwhhhhh.... ...hhllwhhhhh.....
    ...hhlllhhhhlhd... ...hhlllhhhhlhd... ..hhlllhhhhlhd....
    ....hhhhdhhhdd.... ....hhhhdhhhdd.... ...hhhhdhhhdd.....
    .....dddttddd..... .....dddttddd..... ....dddttddd......
    ....hh......dd.... ....hhlhlhhhhd.... ....hhhllhhhd.....
    ....h........d.... ....hhlhhhhhdd.... ....hhlhhhd.......
    -                  .....hhhhhhdd..... ....hhhhd.........
    -                  ......dhhhdd...... .....hhd..........
    -                  .......dddd....... .....dd...........`, { crown: 8 }),

  // ---- Long ----
  long: hair(4, `
    -                  .......hhhhh...... -
    .......hhhhh...... .....hhhlllhhh.... ......hhhhhh......
    .....hhllllhhhh... ....hhllwwlhhhh... ....hhlllllhhh....
    ....hhlwwlhhhhhd.. ...hhllwwllhhhhd.. ...hhllwwwllhh....
    ...hllwwlhdhhhhd.. ...hlllwllhhhhhd.. ...hllwwllhhhhh...
    ...hlllh....hhhd.. ..hhllllhhhhhhhdd. ...hllwlhhhhh.h...
    ..hllh.......hhd.. ..hhlllhhhhhhhhdd. ..hllllhhh........
    ..hllh.......hhd.. ..hhllhhhhhhhhhdd. ..hlllhhh.........
    ..hlhh.......hhd.. ..hhlhhhhdhhhhhdd. ..hlhhhhh.........
    ..hlhh.......hhd.. ..hhhhhhhdhhhdhdd. ..hlhhhhhd........
    .hhllh.......hhd.. .hhhhhhhddhhhdhhd. ..hlhhhdhd........
    .hllhh.......hhhd. .hhlhhhhdhhhhdhhd. ..hhlhhdhd........
    .hllhd......hhhhd. .hllhhdhdhhhhdhhd. .hhllhhdh.........
    .hllhhd.....hhdd.. .hllhhdhhhllhdhhd. .hllhhdh..........
    .hlhhhd......hdd.. .hllhhdhhhllhdhhd. .hllhhdh..........
    .hlhdhd......dd... .hhlhhdhhhlhhdhdd. .hlhhddh..........
    .hhhdhd......d.... .hhhhhdhhhhhhdhdd. .hlhhddh..........
    ..hhdhd........... ..hhhddhhhhhddhd.. .hhhddhd..........
    ..hhdd............ ..dhhdhhdhhhdhdd.. ..hhddhd..........
    ...ddd............ ...dhddhhdhhddd... ..dhddd...........
    ...d.d............ ....d.dhhd.hd..... ...d.d............
    -                  .......dd..d...... -`, { loose: 17, ears: false }),
  waves: hair(4, `
    ......hhhhhh...... ......hhhhhh...... ......hhhhh.......
    ....hhhllhhhhh.... ....hhhlllhhhh.... ....hhhllhhhh.....
    ...hhllwlhhhhhh... ...hhhlwwlhhhhh... ...hhhlwwhhhhh....
    ..hhllwlhhhdhhhd.. ..hhhlwwllhhhhhd.. ..hhhlwllhhhhd....
    ..hhlllhhhd.dhhd.. ..hhllwllhhhhhhd.. ..hhllhhhdhhhd....
    ..hhlhhhd....hhhd. .hhhlllhhhhhhhhdd. .hhhlhhhhd.dhd....
    ..hllhd......dhhd. .hhhllhhhhhhhhhdd. .hhllhhhhhd.......
    ..hlhd.......dhhd. ..hhhhhhhhdhhhdd.. ..hlhhhdhd........
    .hhlhd........hhd. ..hhhhhhhddhhhdd.. ..hlhhdhhd........
    .hhlhd.......dhd.. .hhlhhhhddhhhhhdd. .hhllhdhhhd.......
    ..hllhd......hhd.. .hllhhhddhhhlhhdd. .hhhlhhdhhd.......
    ..hhllhd....dhhhd. .hllhhhdhhhllhhdd. .hhhllhdhhhd......
    .hhhhlhd.....dhhd. .hhhhhhdhhhllhdd.. ..hhhlhhdhhd......
    .hhlhhlhd.....hhd. ..hhhhhddhhhhhdd.. ..hlhhlhhdhd......
    .hhllhhhd.....hd.. ..hhlhhhddhhhhdd.. .hhllhhhhdhd......
    ..hhllhhd......... ..hllhhhhdhhlhhdd. .hhllhhdhhd.......
    ..dhhllhd......... ..hllhhdhhhllhhdd. .dhhlhhdhd........
    ...dhhhld......... ..hhhhhddhhlhhdd.. ..dhhhhdd.........
    ....ddhd.......... ...dhhdhhhdhhdd... ...ddhhd..........
    ......d........... ....dd.dhd.ddd.... .....dd...........`, { loose: 17 }),
  ponytail: hair(5, `
    ......hhhhhh...... ......hhhhhh...... ......hhhhhh......
    .....hlllLhhh..... .....hLlllhhh..... ....hhllllhhhh....
    ....hlwllLhllh.... ....hLlwwlhhhd.... ...hhlLwwllhhh....
    ....hlwlH.dllh.... ....hLwwllhhhd.... ...hlLlllhhhhd....
    ....hll....dhd.... ....hLllllhhdd.... ...hlllhhhhh.d....
    ....hh......dd.... ....hlhllllhhd.... ...hhlhhhh........
    ....h........d.... ....hhlhlhlhdd.... ..thhhhhh.........
    ....d........h.... ....dhhltthddd.... .hthddh...........
    .............hh... .....ddhttddd..... .hLlh.............
    .............hlh.. ......hhLlhh...... .hLlh.............
    .............hlhd. ......hLllhd...... .hLhh.............
    .............hLhd. ......hLwlhd...... ..hLhd............
    .............hLld. ......hLlhhd...... ..hLhd............
    ............hLlhd. ......hLhhhd...... ..dhhd............
    ............hLhd.. ......hhhhdd...... ...hhd............
    ............hLhd.. .......hhhd....... ...dhd............
    ............hhhd.. .......dhdd....... ....d.............
    .............hhd.. ........dd........ -
    .............dhd.. -                  -
    ..............d... -                  -`, { loose: 17 }),
  plait: hair(5, `
    ......hhhhhh...... ......hhhhhh...... ......hhhhhh......
    .....hhlldhhh..... .....hhllhhhh..... .....hhllhhhh.....
    ....hhlwlhdhhd.... ....hhlwwlhhhd.... ....hhlwwlhhhh....
    ....hllhh.dhhd.... ....hllwlhhhhd.... ....hllwlhhhhd....
    ....hhd....dhd.... ....hlllhhhhhd.... ....hlllhhhhd.....
    ....hd......dd.... ....hhhhhhhhdd.... ....hhhhhd........
    ....d........d.... ....dhhhhhhhdd.... ....hhhhd.........
    -                  .....dhhhhhdd..... ....dhhhd.........
    -                  ......dhhhdd...... .....hhhd.........
    -                  ......hlhhd....... ....hlhhd.........
    ............dhd... ......dhlhd....... ....dhlhd.........
    ............hlhd.. ......hlhdd....... ....hlhd..........
    ............dhhd.. ......dhlhd....... ....dhlhd.........
    ............hlhd.. ......hlhdd....... ....hlhd..........
    ............dhhd.. ......dhlhd....... ....dhlhd.........
    ............hlhd.. ......hlhdd....... ....hlhd..........
    ............dhhd.. ......dhlhd....... ....dhlhd.........
    ............hlhd.. ......hlhdd....... .....ttt..........
    ............dhd... .......ttt........ .....hhd..........
    ............ttt... .......hhd........ ......d...........
    .............hd... .......hd......... -
    .............d.... -                  -`, { loose: 18 }),
  // Box braids, two pixels wide with a dark line between, and a bead on a few.
  braids: hair(5, `
    ......hhhhhh...... ......hhhhhh...... ......hhhhh.......
    ....hhlhdhlhhh.... ....hhllhhhhhh.... ....hhlllhhhh.....
    ...hhlwhdhllhhd... ...hhlwlhdhhdhd... ...hhlwwlhhhhd....
    ...hllhhdhhlhhd... ...hdllhhdhhdhd... ...hlldhhhhhhh....
    ..hhlhhd.dhhlhhd.. ..hhdlhdhhdhhdhd.. ..hhldhhdhhhdd....
    ..hhhd......lhhh.. ..hldhddlhdhhddh.. ..hldhddhh........
    ..dhlh......hldh.. ..hddlhdhlddhdhh.. ..hddlhdhh........
    ..hhhl......hdhh.. ..lhdhldhddhhdhh.. ..lhdhlddh........
    ..hhhd......lhhh.. ..hldhddlhdhhddh.. ..hldhddhh........
    .dhlh........hldh. ..hddlhdhlddhdhh.. ..hddlhdhh........
    .hhhl........hdhh. ..lhdhldhddhhdhh.. ..lhdhlddh........
    .hhhd........lhhh. ..hldhddlhdhhddh.. ..hldhddhh........
    .dhlh........hldh. ..hddlhdhlddhdhh.. ..hddlhdhh........
    .hhhl........hdhh. ..lhdhldhddhhdhh.. ..lhdhlddh........
    .hhhd........lhhh. ..hldhddlhdhhddh.. ..hldhddhh........
    .dhlh........hldh. ..hddlhdhlddhdhh.. ..hddlhdhh........
    .hhhl........hdbb. ..lhdhldhddhhdhh.. ..lhdhl.bb........
    .bbhd........lhhd. ..bb.hddlhdhh.bb.. ..bb.hd.hd........
    .hdbb........bb... ..hd.hd.hl.hd.hd.. ..hd.bb...........
    ...hd........hd... ........bb........ .....hd...........
    -                  ........hd........ -`, { loose: 18, ears: false }),
  // Ropes of it, thicker and looser than braids, the ends in the second colour.
  locs: hair(4, `
    ......hhhhhh...... ......hhhhhh...... ......hhhhh.......
    ....hhllhhhhhh.... ....hhllhhhhhh.... ....hhllhhhh......
    ...hhlwlhdhhhhd... ...hhlwlhhhhhhd... ...hhlwlhhhhd.....
    ...hlwlhdhhdhhd... ...hlwwlhdhhhhd... ...hlwlhdhhhdd....
    ..hhllhdh..hdhhd.. ..hhllhdhhdhhhhd.. ..hhllhdhhdhhd....
    ..hlhdh.....dhhd.. ..hlhdlhdhhdhhdd.. ..hlhdlhdhd.dd....
    .hhlhdh.....hdhhd. .hhlhdlhdhddhhdhd. .hhlhdhhdh........
    .lhdlh......hhddh. .lhdhhdhhdhhdhhdd. .lhdhhdhhd........
    .lhdlh......hddhd. .lhddhdlhdhhdhddd. .lhddhdhhd........
    .hddhh......hhdhd. .hddlhdhhddhdhhdd. .hddlhdhhd........
    .dhdlh......dhdhd. .dhdlhdhhdhhdhhdd. .dhdlhddhd........
    .lhdlh......hhdhd. .lhdhhddhdhhdhhdd. .lhdhhdhhd........
    .lhdhd......hhddh. .lhdhddhhdhhddhdd. .lhdhddhhd........
    .hhddh......hddhd. .hhddhdhhdhddhhdd. .hhddhdhhd........
    .hddbb......hhdhd. .hddhhdhhddhdhhdd. .hddhhdbb.........
    .HHdHH......HHdbb. .HHdbbdHHdHHdHHDD. .HHdHHdHH.........
    .HHdHD......HDdHD. .HHdHHdHHdHHdHHD.. .HHdHHdHD.........
    .HD.D.......D..HD. .HD.HD.HHdHD.HD... .HD.HD..D.........
    .D.............D.. .D..D...HD..D..... .D..D.............`, { loose: 17, ears: false }),

  // ---- Up ----
  bun: hair(4, `
    .......hhhh....... .......hhhh....... ....hhhh..........
    ......hlwhhd...... ......hlwhhd...... ...hlwhhd.........
    ......hlhhdd...... ......hlhhdd...... ...hlhhhdhhh......
    .....hdddddhh..... .....hdddddhh..... ....dddhllhhhh....
    ....hllhhhhhdd.... ....hllhhhdhhd.... ....hhlwlhhhhd....
    ....hhd....dhd.... ....hlhhhdhhhd.... ....hhllhhhddd....
    ....hd......dd.... ....hhhhhdhhdd.... ....hhhhhd...d....
    ....h........d.... ....dhhhdhhddd.... ....dhhhd.........
    -                  .....hhhdhhdd..... .....hhdd.........
    -                  ......dddddd...... .....ddd..........
    -                  .......d..d....... ......d...........`, { crown: 7, spare: 4 }),
  // Swept up, rolled and pinned low; the second colour is streaks, from the brow over the crown to the knot.
  updo: hair(4, `
    ......hHHHhh...... ......hhHHhh...... .......hHHHHh.....
    ....hhHLLHHhhh.... ....hhhHLHHhhh.... .....hhHLLLHHhh...
    ...hhHLWLHhHHhh... ...hhhHLLHhHhhh... ....hhHLWLLHhhhh..
    ..hhHLHhhHHhhhhd.. ..hhhHLLHhhHHhhd.. ...hhHLHhhHHhhhd..
    ..hhHHh....hhhhd.. ..hhhHLHhhhHhhhd.. ...hhHHhhHhhhhd...
    ..hhHh......hhhd.. ..hhhhHHhhHhhhhd.. ...hhhHhHhhh.d....
    ...hh.......hhd... ..hhhhhHhhHhhhdd.. ...hhhhHhhhh......
    ...hd........dd... ...hhhhHhHhhhdd... ..dhhhhHhd........
    -                  ....dhhhHhhhdd.... .hhdd.ddh.........
    -                  .....dhlllhhd..... .hllhd............
    -                  .....hlwwlhhd..... .hllhd............
    -                  .....dhllhhdd..... ..dhhd............
    -                  ......dddddd...... ...dd.............`),
  manbun: hair(4, `
    .......hhh........ ........hhh....... ....hhh...........
    ......hlwhd....... .......hlwhd...... ...hlwhd..........
    ......hlhddh...... ......hhlhdd...... ...hlhhdhhhh......
    .....hdddhhhh..... .....hhhdddhh..... ....dddhllhhhh....
    ....hllhhdhhdd.... ....hllhhdhhdd.... ....hhlllhhhhd....
    ....hd..dd..dd.... ....hlhhdhhhdd.... ....hhhhhhhdd.....
    ....d........d.... ....dhhhdhhddd.... ....dhhhhd........
    -                  .....dhhdhddd..... ....1dhhd.........
    -                  .....11dddd11..... .....1dd..........
    -                  .....11111111..... .....11...........
    -                  ......111111...... ......1...........`, { crown: 7, spare: 4 }),
};
export const HAIR_STYLES: readonly string[] = Object.keys(HAIR);

// ---------------------------------------------------------------------------------------------------------------
// Hats, drawn like hair: d h l w is the hat's cloth, D H L W its band or trim. Hair above `rim` is under the hat.
// ---------------------------------------------------------------------------------------------------------------

/** Hair above `rim` is under the hat, or all of it. `colour` and `trim` are the cloths it comes in. */
type Hat = Views & { rim: number; colour: string; trim: string };
const ALL = 99;
const hat = (y: number, rim: number, colour: string, trim: string, text: string): Hat => ({ ...views(y, text), rim, colour, trim });

const HATS: Record<string, Hat> = {
  cap: hat(4, 9, "olive", "black", `
    ......hhhhhh...... ......hhhhhh...... ......hhhhhh......
    ....hhllhdhhhh.... .....hhllhhhh..... .....hhllhhhh.....
    ....hllhhdhhhd.... ....hhllhhhdhd.... ....hhllhhdhhh....
    ....hhhhhhhhhd.... ....hllhhhhdhd.... ....hllhhhdhhhd...
    ....dllllllldd.... ....hlhhhhhhhd.... ....hhhhhhhhllhhd.
    .....dddddddd..... ....hhhhhhhhhd.... ....hhhhhhddddddd.
    -                  ....hhdddddhhd.... ....dhhhd.........`),
  baseballcap: hat(4, 9, "mustard", "white", `
    ......hWWWWh...... ......hhhhhh...... ......hhdhWW......
    ....hhhWWWWDhh.... ....hhhlwlhhhh.... ....hhlwhdWWWW....
    ....hlhWWWWDhd.... ....hhlwlhhdhd.... ....hlwlhhdWWWD...
    ....hllhWWWhhd.... ....hllhhhhdhd.... ....hllhhhdhWWD...
    ....hhhhhhhhhd.... ....hlhhhhhhhd.... ....hhhhhhhhhhd...
    ....dllllllldd.... ....hhddddddhd.... ....hhhhhdlllllhh.
    .....dddddddd..... ....hd......dd.... ....ddd...dddddd..`),
  beanie: hat(3, 9, "charcoal", "black", `
    ......hhhhhh...... ......hhhhhh...... .....hhhhhh.......
    .....hllhhhhh..... .....hllhhhhh..... ....hllhhhhhh.....
    ....hlwlhhhhhd.... ....hlwlhhhhhd.... ...hlwlhhhhhhd....
    ....hllhhhhhdd.... ....hllhhhhhhd.... ...hllhhhhhhdd....
    ....dddddddddd.... ....hhhhhhhhdd.... ...dddddddddddd...
    ....lhlhlhlhhd.... ....dddddddddd.... ...lhlhlhlhlhhd...
    ....hdhdhdhdhd.... ....lhlhlhlhhd.... ...hdhdhdhdhdhd...
    -                  ....hdhdhdhdhd.... ...dd.............`),
  flatcap: hat(4, 8, "brown", "black", `
    .....hhhhhhhh..... .....hhhhhhhh..... ....hhhhhhh.......
    ...hhllllhhhhhh... ...hhllllhhhhhh... ...hhlllhhhhhh....
    ..hhllhhhhdhhhhd.. ..hhllhhhhdhhhhd.. ..hhllhhhhhhhhhh..
    ..hhlhhhhhdhhhhd.. ..hhlhhhhhdhhhhd.. ..hhlhhhhhhhhhhhd.
    ...hhhhhhhhhhdd... ...hhhhhhhhhhhd... ...hhhhhhhhhhhhdd.
    ....dddddddddd.... ....ddddddddddd... ....dddddd.ddddd..`),
  sunhat: hat(3, 10, "sand", "pink", `
    ......hhhhhh...... ......hhhhhh...... ......hhhhhh......
    .....hllhhhhh..... .....hllhhhhh..... .....hllhhhhh.....
    ....hllhhhhhhd.... ....hllhhhhhhd.... ....hllhhhhhhd....
    ....HHLHHHHHHD.... ....HHLHHHHHHD.... ....HHLHHHHHHD....
    .hhhllllhhhhhhhhd. ....HHHHHHHHHD.... .hhhllllhhhhhhhhd.
    hhlllhhhhhhhhhhhdd .hhhllllhhhhhhhhd. hhlllhhhhhhhhhhhdd
    .dddddddddddddddd. hhlllhhhhhhhhhhhdd .dddddddddddddddd.
    -                  .ddddddddddddddd.. -`),
  cookcap: hat(3, 8, "white", "red", `
    .....wwwwwwww..... .....wwwwwwww..... ......wwwwwww.....
    ....wwwwwwwwwd.... ....wwwwwwwwwd.... ...wwwwwwwwwwww...
    ....wwwwwwwwdd.... ....wwwwwwwwdd.... ..wwwwwwwwwwwwwd..
    ....hhhhhhhhdd.... ....hhhhhhhhdd.... ...hhhhhhhhhhdd...
    ....HHHHHHHHHD.... ....HHHHHHHHHD.... ....HHHHHHHHHD....`),
  captaincap: hat(3, 9, "white", "black", `
    .....wwwwwwww..... .....wwwwwwww..... .....wwwwwwww.....
    ...wwwwwwwwwwww... ...wwwwwwwwwwww... ...wwwwwwwwwwww...
    ..wwwwwwwwwwwwdd.. ..wwwwwwwwwwwwdd.. ..wwwwwwwwwwwwwdd.
    ...dwwwwwwwwddd... ...dwwwwwwwwddd... ...dwwwwwwwwwddd..
    ....HHHYYHHHHD.... ....HHLHHHHHHD.... ....HHLHHHHHHY....
    ...LLLHHHHHHHHH... ....HHHHHHHHHD.... ....HHHHHHHLLHHHH.
    ....DDDDDDDDDD.... -                  ...........DDDDD..`),
  // Tied at the nape, with the hair showing at the brow.
  headscarf: hat(4, 8, "red", "white", `
    ......hhhhhh...... ......hhhhhh...... ......hhhhhh......
    ....hhhllhhhhh.... ....hhhllhhhhh.... ....hhhllhhhhh....
    ...hhlwllhhhhhd... ...hhhlwllhhhhd... ...hhhlwllhhhhd...
    ...dhhhhhhhhddd... ...hhlllhhhhhhd... ...hhlllhhhhhdd...
    -                  ...hhlhhhhhhhhd... ...hhlhhhhhdd.....
    -                  ...hhhhhhhhhhhd... ...hhhhhhhdd......
    -                  ...dhhhhhhhhhdd... ...hhhhhhhd.......
    -                  ....dhhdhhdhdd.... ...dhhhhhd........
    -                  .....dhhllhdd..... ..hldhhdd.........
    -                  .......dhhd....... .hhd.dd...........
    -                  ......hld.hhd..... .hd...............
    -                  ......hd...hd..... -`),
  // Worn over all the hair, the ears and the neck, its ends laid over the chest.
  hijab: hat(4, ALL, "teal", "cream", `
    ......hhhhhh...... ......hhhhhh...... ......hhhhhh......
    ....hhllhhhhhh.... ....hhllhhhhhh.... ....hhllhhhhh.....
    ...hhlwllhhhhhd... ...hhlwllhhhhhd... ...hhlwllhhhhh....
    ...hllwlhhhhhhd... ...hllwlhhhhhhd... ...hllwlhhhhhd....
    ...hllhd..dhhhd... ...hllhhhhhhhhd... ...hllhhhhhhd.....
    ...hlhd....dhhd... ...hlhhhhhhhhhd... ...hlhhhhhd.......
    ...hlh......hhd... ...hlhhhhhhhhdd... ...hlhhhhd........
    ...hlh......hhd... ...hlhhhhhhhhdd... ...hlhhhd.........
    ...hlh......hhd... ...hhhhhhhhhhdd... ...hhhhhd.........
    ...hlh......hhd... ...hhhhhhhhhhdd... ...hhhhhhd........
    ...hlhd....dhhd... ....hhhhhhhhdd.... ...hhhhhhhhd......
    ....hlhd..dhhd.... ....ddhhhhhddd.... ....dhhhhhhhhd....
    ....hhllhhhhdd.... ...hhhddddddhdd... ....hhhllhhhhd....
    ...hhhlllhhhhdd... ...hllhhhhhhhdd... ...hhhlllhhhhd....
    ...hhlllhhhhddd... ...hlhhhhdhhhdd... ...hhlllhhhhdd....
    ....hhhhhhhddd.... ....hhhhhdhhdd.... ....hhhhhhhdd.....
    .....dddddddd..... .....dddddddd..... .....dddddddd.....`),
  partyhat: hat(2, 0, "magenta", "yellow", `
    ...............LW. .LW............... .LW...............
    ..............hhd. .hhd.............. .hhd..............
    ..............LLH. .LLH.............. .LLH..............
    .............lhhhd lhhhd............. lhhhd.............
    .............LLHHD LLHHD............. LLHHD.............
    ............lhhhhd lhhhhd............ lhhhhd............
    ............dddddd dddddd............ dddddd............`),
  cowboyhat: hat(2, 10, "leather", "black", `
    .....hhh.hhh...... .....hhh.hhh...... ......hhhhhh......
    .....hllhhhhd..... .....hllhhhhd..... .....hllhhhhd.....
    .....hllhhhhd..... .....hllhhhhd..... .....hllhhhhd.....
    .....hlhhhhhd..... .....hlhhhhhd..... .....hlhhhhhd.....
    hh...HHLHHHHD...hd hh...HHLHHHHD...hd .....HHLHHHHD.....
    hlll.hhhhhhhd.hhhd hlll.hhhhhhhd.hhhd hhl..hhhhhhhd..hhd
    .hllllhhhhhhhhhdd. .hllllhhhhhhhhhdd. hhlllllhhhhhhhhhhd
    ...dddddddddddd... ...dddddddddddd... ..dddddddddddddd..`),
};

// ---------------------------------------------------------------------------------------------------------------
// Heads
// ---------------------------------------------------------------------------------------------------------------

const SKULL = views(6, `
  ......222222...... ......222222...... ......222222......
  .....23322222..... .....22222221..... .....23322222.....
  .....33222221..... .....22222221..... .....33222222.....
  .....33222221..... .....22222221..... .....32222233.....
  .....32222221..... .....22222221..... .....22222223.....
  ....3222222211.... ....2222222211.... .....22222222.....
  ....1222222211.... ....1222222211.... .....222222223....
  .....22222221..... .....22222221..... .....122222222....
  .....22222211..... .....22222211..... ......2222222.....
  ......222211...... ......222211...... ......1222222.....`);

/**
 * Beards, the front and then the side, from row 13 down. Letters as in hair; m is the lip, in the skin's own tone, so that
 * there is a mouth in every beard; 1 is bare cheek. They follow the jaw in: as wide as the face they would be a bucket.
 */
const BEARD = {
  stubble: sheet(14, `
    .....ss....ss..... ........sss.......
    ......ssssss...... ........ssss......`),
  moustache: sheet(14, `
    .......lhhh....... ..........lhh.....
    ........mm........ ............m.....`),
  handlebar: sheet(13, `
    ......h....h...... .........h........
    .......hllh....... ..........lhh.....
    ........mm........ ............m.....`),
  // A ring round the mouth that narrows to a tuft on the chin, so that a light one is not a muzzle on dark skin.
  goatee: sheet(14, `
    .......dhhd....... ..........lhh.....
    .......hmmd....... .........hh.m.....
    ........hd........ .........dhh......`),
  beard: sheet(13, `
    .....h......d..... ........h.........
    .....h1lhhd1d..... .......dh1lhh.....
    ......hhmmhd...... .......dhhh.m.....
    .......hhhd....... ........dhhh......`),
  fullbeard: sheet(13, `
    .....h......d..... ........h.........
    .....hhlhhhhd..... .......dhllhh.....
    .....hlhmmhhd..... .......dhhh.m.....
    .....hlhhhhdd..... .......dhlhhh.....
    ......hlhhhd...... ........dhlhh.....
    .......hhhd....... .........dhhd.....
    ........hd........ ..........dd......`),
  walrus: sheet(14, `
    ......hwlhhh...... ..........wlhh....
    ......hhmmhd...... ..........hd.m....`),
};
export const BEARDS: readonly string[] = Object.keys(BEARD);

const inked = (r: Ramp): Legend => ({ d: [r, 1], h: [r, 2], l: [r, 3], w: [r, 4] });
const both = (a: Ramp, b: Ramp): Legend => ({ ...inked(a), D: [b, 1], H: [b, 2], L: [b, 3], W: [b, 4] });

function beard(c: Cell, K: Kit, oy: number, facing: "down" | "side"): void {
  if (!K.face) return;
  const drawn = BEARD[K.face][facing === "down" ? 0 : 1];
  // A beard much lighter than the skin round it takes a dark mouth, or its lip would be one more pale pixel in a pale block.
  const lip: readonly [Ramp, number] = light(K.beard[2]) > light(K.skin[2]) + 40 ? [K.mouth, 2] : [K.skin, light(K.skin[2]) < 125 ? 3 : 1];
  c.stamp(3, drawn.y + oy, drawn.rows, { ...inked(K.beard), m: lip, s: [K.stubble, 2], 1: [K.skin, 1] });
}

function faceFront(c: Cell, K: Kit, oy: number): void {
  const s = K.skin;
  const w = K.wears;
  const brim = K.hat !== null && K.hat.rim > 7 && K.hat.rim < ALL;
  for (const [x, f] of [[10, 9], [13, 14]]) {
    // The brow (a frown pulls it down to the nose; under a brim it is out of sight).
    if (w.stern) {
      c.put(f, 9 + oy, K.brow, 1);
      c.put(x, 10 + oy, K.brow, 1);
    } else if (!w.lashes && !brim) c.row(Math.min(f, x), Math.max(f, x), 10 + oy, K.brow, 1);
    if (K.shut) {
      // Shut (the blink sheet): the lid is plain skin, and the eye's dark is one line along its foot. Lashes keep their
      // flick at the outer corner, so the line curls up there; the brows stay where they were.
      c.row(Math.min(f, x), Math.max(f, x), 11 + oy, s, 2);
      c.row(Math.min(f, x), Math.max(f, x), 12 + oy, EYE, 1);
      if (w.lashes) c.put(f < 12 ? f - 1 : f + 1, 11 + oy, EYE, 1);
      continue;
    }
    // The eye: two dark pixels (light eyes show in the lower one) and beside them a soft fleck of the skin's own light.
    // On dark skin only its top pixel catches the light, or the eyes would glow.
    c.col(x, 11 + oy, 12 + oy, EYE, 1);
    if (w.eyes) c.put(x, 12 + oy, w.eyes, 1);
    c.put(f, 11 + oy, s, 4);
    c.put(f, 12 + oy, s, light(s[2]) < 100 ? 3 : 4);
    if (w.lashes) {
      c.row(Math.min(f, x), Math.max(f, x), 10 + oy, EYE, 1);
      c.put(f < 12 ? f - 1 : f + 1, 11 + oy, EYE, 1);
    }
  }
  const bare = K.face === "" || K.face === "stubble";
  // The nose is a lit bridge, with a shaded side unless a smile needs the room.
  c.put(11, 12 + oy, s, 3);
  if (!bare || w.stern || w.grin) c.put(12, 13 + oy, s, 1);
  if (w.blush || w.freckles) {
    c.row(8, 9, 13 + oy, K.cheek, 2);
    c.row(14, 15, 13 + oy, K.cheek, 2);
    if (w.freckles) c.put(12, 13 + oy, K.cheek, 2);
  }
  beard(c, K, oy, "down");
  if (!bare) return;
  if (w.grin) {
    c.row(10, 13, 14 + oy, s, 0);
    c.row(11, 12, 14 + oy, EYE, 4);
    c.row(11, 12, 15 + oy, s, 1);
    return;
  }
  c.row(11, 12, 14 + oy, w.lipstick ?? K.mouth, 2);
  if (w.stern || w.calm) return;
  // The corners turn up: people who are glad to be here.
  c.put(10, 13 + oy, s, 1);
  c.put(13, 13 + oy, s, 1);
}

function faceSide(c: Cell, K: Kit, oy: number): void {
  const s = K.skin;
  const w = K.wears;
  if (K.shut) {
    // Shut, as from the front.
    c.row(13, 14, 11 + oy, s, 2);
    c.row(13, 14, 12 + oy, EYE, 1);
  } else {
    c.col(14, 11 + oy, 12 + oy, EYE, 1);
    if (w.eyes) c.put(14, 12 + oy, w.eyes, 1);
    c.put(13, 11 + oy, s, 4);
    c.put(13, 12 + oy, s, light(s[2]) < 100 ? 3 : 4);
  }
  if (w.lashes && K.shut) c.put(12, 11 + oy, EYE, 1);
  else if (w.lashes) {
    c.row(13, 14, 10 + oy, EYE, 1);
    c.put(12, 11 + oy, EYE, 1);
  } else c.row(13, 14, 10 + oy, K.brow, 1);
  // The ear.
  c.put(11, 11 + oy, s, 3);
  c.put(11, 12 + oy, s, 1);
  if (w.blush || w.freckles) c.row(12, 13, 13 + oy, K.cheek, 2);
  beard(c, K, oy, "side");
  if (K.face !== "" && K.face !== "stubble") return;
  c.put(15, 14 + oy, w.lipstick ?? K.mouth, 2);
  c.put(14, 14 + oy, w.grin ? EYE : w.lipstick ?? s, w.grin ? 4 : 1);
}

/** A pale lens: silver on light skin, and on dark skin a quiet grey, or the eyes would glow. */
const lensFor = (skin: Ramp): Ramp => (light(skin[2]) < 125 ? CLOTHS.grey : CLOTHS.silver);

/** A full thin frame with the eye inside it, or solid dark glass with one glint. */
function glassesFront(c: Cell, K: Kit, oy: number): void {
  const { glasses, shades } = K.wears;
  if (glasses) {
    const lens = lensFor(K.skin);
    for (const [a, b, outer, pane] of [[9, 10, 8, 9], [13, 14, 15, 14]]) {
      c.row(a, b, 10 + oy, glasses, 2);
      c.row(a, b, 13 + oy, glasses, 2);
      c.col(outer, 11 + oy, 12 + oy, glasses, 1);
      c.put(pane, 11 + oy, lens, 4);
      c.put(pane, 12 + oy, lens, 2);
    }
    c.row(11, 12, 11 + oy, glasses, 2);
  }
  if (shades) {
    c.row(8, 15, 11 + oy, shades, 1);
    c.row(8, 10, 12 + oy, shades, 1);
    c.row(13, 15, 12 + oy, shades, 1);
    c.row(9, 10, 13 + oy, shades, 1);
    c.row(13, 14, 13 + oy, shades, 1);
    c.put(9, 11 + oy, shades, 4);
    c.put(13, 11 + oy, shades, 4);
  }
}

function glassesSide(c: Cell, K: Kit, oy: number): void {
  const { glasses, shades } = K.wears;
  if (glasses) {
    c.row(13, 14, 10 + oy, glasses, 2);
    c.row(13, 14, 13 + oy, glasses, 2);
    c.put(11, 11 + oy, glasses, 2);
    c.col(12, 11 + oy, 12 + oy, glasses, 1);
    c.put(15, 11 + oy, glasses, 1);
    c.put(13, 11 + oy, lensFor(K.skin), 4);
    c.put(13, 12 + oy, lensFor(K.skin), 2);
  }
  if (shades) {
    c.row(11, 15, 11 + oy, shades, 1);
    c.row(13, 15, 12 + oy, shades, 1);
    c.row(13, 14, 13 + oy, shades, 1);
    c.put(13, 11 + oy, shades, 4);
  }
}

/** Stamp hair (the part a hat leaves showing), and let it throw a shadow one pixel down and right on what it hangs over. */
function stampHair(c: Cell, K: Kit, oy: number, sway: number, facing: SpriteFacing): void {
  const drawing = K.style[facing];
  const s = K.skin;
  const legend: Legend = { ...both(K.hair, K.hair2), 1: [s, 1], 2: [s, 2], 3: [s, 3], 4: [s, 4], t: [K.tie, 2], b: [CLOTHS.mustard, 3] };
  const rim = K.hat ? K.hat.rim : -1;
  const loose = K.style.loose ?? 99;
  const fresh = new Set<number>();
  drawing.rows.forEach((line, j) => {
    const y = drawing.y + j;
    if (y < rim) return;
    const dx = y >= loose ? sway : 0;
    // A hat holds back whatever hair falls over the brow: in profile there is none in front of the eye.
    const end = rim > 0 && facing === "side" && y < 14 ? 11 : 18;
    for (let i = 0; i < end; i++) {
      const v = legend[line[i]];
      if (!v) continue;
      c.put(3 + i + dx, y + oy, v[0], v[1]);
      // A shaven head is drawn in skin, and skin throws no shadow on itself.
      if (v[0] !== s) fresh.add((y + oy) * SPRITE_W + 3 + i + dx);
    }
  });
  const dark = new Set<number>();
  for (const i of fresh)
    for (const n of [i + SPRITE_W, i + 1]) {
      if (fresh.has(n) || dark.has(n)) continue;
      const r = c.ramp[n];
      if (!r || r === EYE || r === K.hair || r === K.hair2) continue;
      // On the face only the line under the fringe, and never over the light in an eye.
      if (r === s && (facing === "up" || n === i + 1 || c.tone[n] === 4)) continue;
      dark.add(n);
    }
  for (const n of dark) if (c.tone[n] > 1) c.tone[n]--;
}

function drawHead(c: Cell, K: Kit, oy: number, facing: SpriteFacing, sway: number): void {
  const s = K.skin;
  const skull = SKULL[facing];
  c.stamp(3, skull.y + oy, skull.rows, { 1: [s, 1], 2: [s, 2], 3: [s, 3] });
  if (facing === "down") faceFront(c, K, oy);
  if (facing === "side") faceSide(c, K, oy);
  stampHair(c, K, oy, sway, facing);
  if (facing === "down") glassesFront(c, K, oy);
  if (facing === "side") glassesSide(c, K, oy);
  if (K.hat) {
    const h = K.hat[facing];
    c.stamp(3, h.y + oy, h.rows, { ...both(K.hat.cloth, K.hat.band), Y: [CLOTHS.mustard, 3] });
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Poses and legs
// ---------------------------------------------------------------------------------------------------------------

/** Where the body is in one frame. `step` is 0 at rest, then 1 contact, 2 passing, 3 contact, 4 passing. */
type Pose = { facing: SpriteFacing; frame: number; step: number; S: number; B: number };

function poseOf(K: Kit, facing: SpriteFacing, frame: number): Pose {
  const S = 17 - K.height;
  const B = S + 8 + (K.height >= 2 ? 1 : 0) - (K.height <= -2 ? 1 : 0);
  const step = frame < 2 ? 0 : frame - 1;
  // Breathing out drops the shoulders a pixel; a stride drops the whole body one.
  if (frame === 1) return { facing, frame, step, S: S + 1, B };
  if (step === 1 || step === 3) return { facing, frame, step, S: S + 1, B: B + 1 };
  return { facing, frame, step, S, B };
}

/** Row i of a trunk of `rows` rows, read from a list made for eight: tall people repeat the middle, short ones lose it. */
const trunkRow = (i: number, rows: number): number => (rows >= 8 ? (i < 4 ? i : Math.max(4, i - rows + 8)) : i < rows - 4 ? i : i + 8 - rows);

/** Half the width of the body at a row, arms aside. */
function half(g: Body, p: Pose, y: number): number {
  if (y < p.B) return g.trunk[trunkRow(Math.max(0, y - p.S), p.B - p.S)];
  if (y === p.B) return g.belt;
  return g.leg[Math.min(3, y - p.B - 1)][0];
}
/** The column at distance o (1, 2, 3 and so on) from the middle line, on the viewer's left (-1) or right (1). */
const col = (side: number, o: number): number => (side < 0 ? 12 - o : 11 + o);
/** A limb on the far side is a step darker; cloth that is nearly black already keeps its base, or it would be a hole. */
const dim = (r: Ramp): number => (r[1] === r[0] ? 2 : 1);

/** What covers a leg at row i under the belt: trousers, or skin below the hem of shorts, or under a skirt. */
function legRamp(K: Kit, i: number): Ramp {
  if (K.bottomName === "shorts") return i < 6 ? K.bottom : K.skin;
  if (BOTTOMS[K.bottomName]) return K.wears.tights ?? K.skin;
  return K.bottom;
}

/** Row i of `n` from a list of eleven leg rows: long legs repeat the thigh and the shin, short ones lose them. */
function legRow(i: number, n: number): number {
  if (n >= 11) return i < 5 ? i : Math.max(5, i - (n - 11));
  return i < 4 ? i : i + 11 - n;
}

/** Rows of boot above the shoe: over trousers up to the calf, on a bare leg only to the ankle, so that the leg shows. */
const bootTop = (K: Kit): number => (K.wears.boots ? (K.bottomName === "shorts" ? 1 : 3) : 0);

function legsFront(c: Cell, K: Kit, p: Pose): void {
  const { g } = K;
  const back = p.facing === "up";
  const n = 36 - p.B;
  const rest = p.step === 0;
  const contact = p.step === 1 || p.step === 3;
  for (const side of [-1, 1]) {
    const s = K.wears.oddshoe && (back ? side < 0 : side > 0) ? K.wears.oddshoe : K.shoes;
    // On a contact one foot is low and near, the other high and far; on a pass one carries and the other is lifted.
    const lead = rest || (p.step <= 2 ? side < 0 : side > 0);
    const up = lead ? 0 : contact ? 2 : 1;
    const far = !lead && contact;
    let foot = 0;
    for (let i = 0; i < n - up; i++) {
      const y = p.B + 1 + i;
      const r = legRamp(K, i);
      const [o0, o1] = g.leg[legRow(i, n)];
      // A stride brings the feet nearer to the middle line, with a line of shadow left between the legs.
      const close = rest ? 0 : Math.max(0, o1 - 2);
      // A pixel slimmer: a bare calf, and the far leg of a stride, where a block of shade as wide as the near leg reads as a hole.
      const outer = o0 - close - ((r !== K.bottom && i >= n - 6 && o0 - o1 >= 2) || (far && i < n - up - 1 && o0 - o1 >= 3) ? 1 : 0);
      const inner = rest || i < 3 ? (K.bottomName === "shorts" && i > 1 ? Math.max(2, o1) : o1) : 2;
      const hem = K.bottomName === "shorts" && i === 5;
      for (let o = inner; o <= outer; o++) {
        let t = side < 0 ? (o === outer ? 3 : o === inner && i > 2 ? 1 : 2) : o === outer ? 1 : 2;
        if (side > 0 && o === 1 && i > 2) t = 1;
        if (side > 0 && o === outer - 1 && outer - inner > 2 && i > 1) t = 1;
        if (hem) t = Math.min(4, t + 1);
        const cloth = o === outer && r === K.bottom ? K.wears.stripe ?? r : r;
        c.put(col(side, o), y, cloth, far ? Math.min(t, dim(r)) : t);
      }
      foot = o0 - close;
    }
    // The shoe: lit on the toecap, and at rest the toe is turned a little out.
    const y = 37 - up;
    const toe = rest ? 1 : 0;
    for (let k = 0; k < 3 + (rest ? 0 : 1); k++) c.put(col(side, foot - k), y, s, far ? dim(s) : back ? 2 : k === (side < 0 ? 1 : 2) ? 3 : 2);
    for (let k = -toe; k < 4 - toe; k++) c.put(col(side, foot - k), y + 1, s, far || (side > 0 && k <= 0) || k === 3 - toe ? 1 : 2);
    for (let j = 1; j <= bootTop(K); j++)
      for (let k = 0; k < 3; k++) c.put(col(side, foot - k), y - j, s, far ? dim(s) : j === bootTop(K) ? 3 : side < 0 ? (k === 0 ? 3 : 2) : k === 0 ? 1 : 2);
  }
}

/** Legs from the side, hand-placed for each step: l n s the near leg, f the far one, S T U the near shoe, g G the far. */
const STRIDES: readonly (readonly string[])[] = [
  pack(`
    ......lnnnns......
    ......lnnnns......
    ......lnnnns......
    ......flnnns......
    ......flnnns......
    ......flnnns......
    ......flnns.......
    ......flnns.......
    ......flnns.......
    ......flnns.......
    .....fflnns.......
    .....ggSTTS.......
    ......GUUUUU......`),
  // The contacts reach a pixel further each way than they once did (the front toe on column 21, the back heel on column 3),
  // and the passes stand the planted foot under a straight shin (heel on column 10, toe on column 15), for a walker who
  // moves eight pixels a cell: a heel that lands is one pixel on at the pass, and the toe at the pass is where it pushes off.
  pack(`
    ......lnnnns.......
    .....flnnnnns......
    .....fflnnnnns.....
    ....ffff.lnnnns....
    ....fff...lnnns....
    ...ffff....lnns....
    ...fff.....lnnns...
    ..fff.......lnnns..
    .fff.........lnnns.
    gff...........lnsT.
    gggg..........STTTT
    .GGGG.........UUUU.`),
  pack(`
    ......lnnnns......
    ......lnnnns......
    ......lnnnnsf.....
    ......lnnnsfff....
    .......lnnsfff....
    .......lnnsff.....
    .......lnnsf......
    .....fflnns.......
    ....ffflnns.......
    ...gffflnns.......
    ...ggg.lnns.......
    ....gG.STTTSS.....
    .......UUUUUU.....`),
  pack(`
    ......lnnnns.......
    .....lnnnnnsf......
    .....lnnnnsfff.....
    ....lnnnns.ffff....
    ....lnnns...fff....
    ...lnnns....ffff...
    ...lnns......fff...
    ..lnns........fff..
    .lnns.........ffff.
    Slns...........ffg.
    STTS..........ggggg
    .UUUU.........GGGG.`),
  pack(`
    ......lnnnns......
    ......lnnnnns.....
    ......lnnnnnns....
    .......flnnnns....
    .......fflnnns....
    .......ffnnns.....
    ......lnnnsf......
    .....lnnsfff......
    ....lnns.fff......
    ...Slns.ffff......
    ...STS.fff........
    ....TU.gggggg.....
    .......GGGGGG.....`),
];

/** Draws the legs, and says how far back and forward they reach on each row, for a skirt or a coat to fall over. */
function legsSide(c: Cell, K: Kit, p: Pose): (readonly [number, number])[] {
  const rows = STRIDES[p.step].slice();
  const want = 38 - p.B;
  // Long legs repeat a row of the thigh and then one of the shin; short ones lose them.
  while (rows.length < want) rows.splice(rows.length > 13 ? 8 : 4, 0, rows[rows.length > 13 ? 8 : 4]);
  while (rows.length > want) rows.splice(rows.length < 12 ? 7 : 4, 1);
  const thick = K.g.seat[1] - K.g.seat[0] - 5;
  const n = rows.length;
  return rows.map((line, i) => {
    const y = p.B + 1 + i;
    const r = legRamp(K, i);
    const boot = i >= n - 2 - bootTop(K) && i < n - 2;
    const stripe = r === K.bottom && K.wears.stripe ? line.indexOf("n") + 1 : -1;
    let x0 = 24;
    let x1 = -1;
    let back = 24;
    let front = 0;
    for (let k = 0; k < line.length; k++) {
      const ch = line[k];
      if (ch === ".") continue;
      const x = 3 + k;
      back = Math.min(back, x);
      front = Math.max(front, x);
      const s = K.wears.oddshoe && (ch === "g" || ch === "G" || ch === "f") ? K.wears.oddshoe : K.shoes;
      const shoe = ch === "S" ? 2 : ch === "T" ? 3 : ch === "U" || ch === "G" ? 1 : ch === "g" ? dim(s) : 0;
      if (shoe) {
        c.put(x, y, s, shoe);
        continue;
      }
      const t = ch === "f" ? dim(boot ? s : r) : ch === "l" ? 3 : ch === "n" ? 2 : 1;
      c.put(x, y, boot ? s : k === stripe ? K.wears.stripe : r, boot && i === n - 2 - bootTop(K) && ch !== "f" ? 3 : t);
      if (ch !== "f") {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
      }
    }
    // Heavier thighs take another pixel behind, and slim ones give one up, down to the knee.
    if (x1 >= x0 && !boot && (thick < 0 || i < 7 || r !== K.bottom)) {
      if (thick >= 1 && i < 7) {
        c.put(x0 - 1, y, r, 3);
        c.put(x0, y, r, 2);
        back = Math.min(back, x0 - 1);
        if (thick >= 2 && i < 5) {
          c.put(x1 + 1, y, r, 1);
          c.put(x1, y, r, 2);
          front = Math.max(front, x1 + 1);
        }
      } else if ((thick < 0 || r !== K.bottom) && x1 - x0 >= 3 && i < n - 2) {
        c.clear(x0, y);
        c.put(x0 + 1, y, r, 3);
      }
    }
    return [back, front] as const;
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Arms
// ---------------------------------------------------------------------------------------------------------------

/** One row of an arm: how far out it reaches, how thick it is, and whether it is a hand. */
type ArmRow = { o: number; w: number; hand?: boolean };

/** What one arm does: where it goes, and whether it is the far one. */
type Arm = { way: string; far?: boolean };

/** The arm on the viewer's left (-1) or right (1): swinging against the legs, or as the stance or a held thing has it. */
function armOf(K: Kit, p: Pose, side: number): Arm {
  const back = p.facing === "up";
  // Things are held in the right hand: on the viewer's left from the front, on the right from behind.
  const right = back ? side > 0 : side < 0;
  const bent = back ? "elbow" : "bent";
  if (K.grip === "across" || K.grip === "strum" || (right && K.grip === "chest")) return { way: bent };
  if (right && (K.grip === "raised" || K.grip === "under")) return { way: "bent" };
  if (right && K.grip === "low") return { way: "easy" };
  if (p.step === 1 || p.step === 3) {
    // From behind, the arm that goes forward is the one that goes out of sight.
    const forward = p.step === 1 ? side > 0 : side < 0;
    if (back) return forward ? { way: "back", far: true } : { way: "easy" };
    return forward ? { way: "fore" } : { way: "back", far: true };
  }
  if (p.step !== 0) return { way: "easy" };
  switch (K.stance) {
    case "hip":
      return { way: right ? "easy" : "hip" };
    case "akimbo":
      return { way: "hip" };
    case "pockets":
      return { way: "pocket" };
    case "folded":
      return { way: K.grip ? "easy" : bent };
    case "clasped":
      return { way: K.grip ? "easy" : back ? "elbow" : "clasp" };
    default:
      return { way: "easy" };
  }
}

function armRows(K: Kit, p: Pose, way: string): ArmRow[] {
  const T = p.B - p.S + (p.frame === 1 ? 1 : 0);
  const long = T + 2;
  const at = (i: number) => K.g.arm[Math.min(9, i)][0];
  const thick = (i: number) => K.g.arm[Math.min(9, i)][1];
  const A = at(1);
  const up = thick(1);
  const rows: ArmRow[] = [{ o: at(0), w: thick(0) }];
  const add = (o: number, w: number, hand = false) => rows.push({ o: Math.min(11, o), w, hand });
  switch (way) {
    case "fore":
      // Swinging towards us: it crosses in front of the body, and the hand passes the hip.
      for (let i = 1; i < long; i++) add(at(i) - (i >= long - 3 ? 4 : i >= 6 ? 3 : i >= 4 ? 1 : 0), i <= 4 ? Math.max(2, thick(i)) : 2, i >= long - 2);
      return rows;
    case "back":
      // Swinging away: shorter, and a little out from the body.
      for (let i = 1; i < long - 1; i++) add(at(i) + (i >= 5 && at(i) < 8 ? 1 : 0), thick(i), i === long - 2);
      return rows;
    case "hip":
      // A hand on the hip: the elbow leaves the body, and ground shows through the gap.
      add(A, up);
      add(A + 1, up);
      add(A + 2, 2);
      if (T >= 8) add(A + 3, 2);
      add(A + 3, 3);
      add(A + 2, 3);
      add(A, 3);
      add(K.g.belt + 2, 2, true);
      return rows;
    case "pocket":
      // Hands in the pockets: the elbow goes out a little, the wrist turns in at the hip, and the hand is gone.
      for (let i = 1; i < T; i++) add(i > 2 && i < T - 1 ? A + 1 : A, up);
      add(Math.max(A - 1, K.g.leg[0][0] + 1), 2);
      add(Math.max(A - 2, K.g.leg[0][0]), 2, true);
      return rows;
    case "clasp":
      for (let i = 1; i < T - 3; i++) add(A, up);
      add(A, 3);
      add(A - 1, 4);
      add(A - 3, 3);
      return rows;
    case "bent":
      // The upper arm only: the forearm is drawn with what it does.
      for (let i = 1; i < T - 2; i++) add(A, up);
      return rows;
    case "elbow":
      // The same from behind, where the forearm is out of sight.
      for (const d of [0, 0, 1, 1, 1, 0]) add(A + d, up);
      return rows;
    default:
      for (let i = 1; i < long; i++) add(at(i), thick(i), i >= long - 2);
      return rows;
  }
}

function drawArm(c: Cell, K: Kit, p: Pose, side: number, rows: readonly ArmRow[], far: boolean): void {
  const { sleeve, cuff } = K.cut;
  rows.forEach((row, i) => {
    const y = p.S + i;
    // Where an arm crosses the body its edge throws a line of shade.
    const inside = col(side, row.o - row.w);
    if (i > 1 && row.o - row.w > 0 && c.at(inside, y) === K.top) c.put(inside, y, K.top, 1);
    const hem = i === sleeve - 1 || (sleeve > i && rows[i + 1]?.hand === true);
    for (let k = 0; k < row.w; k++) {
      const cloth = !row.hand && i < sleeve;
      const r = cloth ? (hem && cuff ? K.cuff : K.sleeve) : K.skin;
      let t = side < 0 ? (k === 0 ? 3 : k === row.w - 1 && row.w > 2 ? 1 : 2) : k === 0 ? 1 : 2;
      if (i === 0) t = side < 0 ? 3 : 2;
      if (hem && cloth) t = cuff ? (side < 0 ? 3 : 2) : 1;
      if (row.hand && rows[i + 1] === undefined) t = Math.max(1, t - 1);
      c.put(col(side, row.o - k), y, r, far ? Math.min(t, dim(r)) : t);
    }
  });
}

/** What a forearm is drawn with: m n o the sleeve, or the bare arm if it ends above the elbow; numbers are the hand. */
const forearm = (K: Kit): Legend => ({ m: [K.fore, 3], n: [K.fore, 2], o: [K.fore, 1], 1: [K.skin, 1], 2: [K.skin, 2], 3: [K.skin, 3] });

/** Arms folded, for arms that reach 7 from the middle: one hand on the other arm, one tucked under. From three rows down. */
const FOLDED = pack(`
  .3............
  m32mmmmmmmmnno
  mnnnoooooooooo
  .nnnnmmmmm12o.`);

/** Both arms from the front or the back. */
function armsFront(c: Cell, K: Kit, p: Pose): void {
  for (const side of [-1, 1]) {
    const { way, far } = armOf(K, p, side);
    const rows = armRows(K, p, way);
    drawArm(c, K, p, side, rows, far === true);
    // The edge of the pocket, where the hand went.
    if (way === "pocket" && p.facing === "down") for (let k = 0; k < 2; k++) c.put(col(side, K.g.leg[0][0] - k), p.S + rows.length, K.bottom, 1);
  }
  if (p.step !== 0 || p.facing !== "down" || K.grip) return;
  const A = K.g.arm[1][0];
  if (K.stance === "clasped") c.stamp(10, p.S + armRows(K, p, "clasp").length - 1, ["3322", "1211"], forearm(K));
  if (K.stance === "folded") {
    const wide = FOLDED.map((row) => row.slice(0, 7 + Math.min(0, A - 7)) + row[7].repeat(Math.max(0, 2 * (A - 7))) + row.slice(7 - Math.min(0, A - 7)));
    c.lay(12 - A, p.S + 3, wide, forearm(K));
  }
}

/** The near arm from the side, shoulder to hand, as its left edge on each row. */
const SWINGS: Record<string, readonly number[]> = {
  easy: [10, 10, 10, 10, 10, 10, 11, 11, 11],
  fore: [10, 10, 11, 11, 12, 13, 14, 15, 16],
  aft: [10, 9, 9, 8, 8, 7, 6, 5, 5],
  hip: [10, 9, 8, 7, 7, 9, 11, 11],
  akimbo: [10, 9, 8, 7, 7, 9, 11, 11],
  pockets: [10, 10, 9, 9, 10, 11, 12, 12],
  clasped: [10, 10, 10, 10, 11, 12, 14, 14],
  under: [10, 9, 9, 9, 10, 11, 12, 13],
  // The upper arm alone: the forearm is drawn with what it does.
  folded: [10, 10, 10, 10],
  bent: [10, 10, 10, 10, 10],
};

function armSide(c: Cell, K: Kit, p: Pose, way: string, far: boolean): void {
  const xs = SWINGS[way];
  const T = p.B - p.S;
  const { sleeve, cuff } = K.cut;
  const big = K.g.arm[1][1] > 2 ? 1 : 0;
  const short = way === "bent" || way === "folded";
  const n = short ? xs.length : Math.min(xs.length, T + 1) + (T > 8 ? 1 : 0);
  const at = (j: number) => xs[n < xs.length ? (j < 3 ? j : j + xs.length - n) : Math.min(j, xs.length - 1)];
  // Its edge throws a line of shade on the body in front of it, and one behind.
  if (!far)
    for (let j = 1; j < n; j++)
      for (const x of [at(j) - big - 1, at(j) + (j < 5 ? 3 : 2)]) if (c.at(x, p.S + 1 + j) === K.top) c.put(x, p.S + 1 + j, K.top, 1);
  for (let j = 0; j < n; j++) {
    const y = p.S + 1 + j;
    const hand = j >= n - 2 && way !== "pockets" && !short;
    const w = hand ? 2 : j < 5 ? 3 + big : way === "easy" ? 2 : 3;
    const hem = j + 1 === sleeve - 1 || (j + 1 < sleeve && j === n - 3 && !short);
    for (let k = 0; k < w; k++) {
      const cloth = !hand && j + 1 < sleeve;
      const r = cloth ? (hem && cuff ? K.cuff : K.sleeve) : K.skin;
      let t = k === 0 ? 3 : 2;
      if (hem && cloth) t = cuff ? 3 : 1;
      if (hand && j === n - 1) t = Math.max(1, t - 1);
      c.put(at(j) + k - (hand ? 0 : big) + (far ? 1 : 0), y, r, far ? Math.min(t, dim(r)) : t);
    }
  }
  if (way === "folded") {
    const w = K.g.side[3][1] - 8 + big;
    c.lay(10 - big, p.S + 5, ["m".repeat(w - 2) + "23", "n".repeat(w), "." + "o".repeat(w - 2)], forearm(K));
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Clothes: a cut says how a garment is made, and one painter for each facing sews it onto the body.
// ---------------------------------------------------------------------------------------------------------------

type Cut = {
  /** Rows of sleeve from the shoulder down: 0 none, 3 short, 6 rolled to the elbow, 10 to the wrist. */
  sleeve: number;
  /** The sleeve ends in a band (the trim, or a shaded rib), or is turned up and catches the light. */
  cuff?: "band" | "turned";
  /** Rows it falls from the belt row down; 0 is tucked in. */
  hem: number;
  /** How much wider than the body each of those rows is. */
  flare?: readonly number[];
  neck: string;
  front?: "open" | "buttons" | "zip" | "lapel" | "double";
  /** A vest: the sleeves belong to what is worn under it. */
  vest?: true;
  /** Cut loose: it hangs past the waist without going in. */
  loose?: true;
  /** What else is sewn on or in: rib, chest, pouch, strings, dots, brass, quilt, shine, yoke, waist, hem, print, band. */
  with?: string;
};
const KNEE = [0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1];
const HIP = [0, 1, 1, 1, 1];
const CUTS: Record<string, Cut> = {
  tee: { sleeve: 3, hem: 2, neck: "crew" },
  tank: { sleeve: 0, hem: 2, neck: "scoop" },
  shirt: { sleeve: 10, cuff: "band", hem: 2, neck: "collar", front: "buttons", with: "chest" },
  rolled: { sleeve: 6, cuff: "turned", hem: 2, neck: "collar", front: "buttons", with: "chest" },
  jumper: { sleeve: 10, cuff: "band", hem: 2, neck: "crew", with: "rib" },
  turtleneck: { sleeve: 10, hem: 2, neck: "roll" },
  hoodie: { sleeve: 10, cuff: "band", hem: 2, neck: "hood", with: "rib pouch strings" },
  cardigan: { sleeve: 10, cuff: "band", hem: 3, neck: "vee", front: "open", with: "rib dots" },
  waistcoat: { sleeve: 10, cuff: "band", hem: 1, neck: "vest", front: "buttons", vest: true },
  jacket: { sleeve: 7, cuff: "turned", hem: 2, neck: "collar", front: "open", with: "chest" },
  bomber: { sleeve: 10, cuff: "band", hem: 1, neck: "stand", front: "zip", with: "rib shine" },
  blazer: { sleeve: 10, hem: 3, neck: "lapel", front: "lapel" },
  coat: { sleeve: 10, hem: 9, flare: KNEE, neck: "lapel", front: "double", loose: true },
  dress: { sleeve: 6, hem: 8, flare: [0, 0, 1, 0, 1, 1, 2, 2], neck: "boat", with: "waist" },
  sundress: { sleeve: 0, hem: 8, flare: [0, 1, 1, 1, 2, 2, 3, 3], neck: "straps", with: "waist hem" },
  tunic: { sleeve: 3, cuff: "band", hem: 5, flare: [0, 0, 1, 1, 1], neck: "band" },
  gilet: { sleeve: 10, hem: 2, neck: "stand", front: "zip", vest: true, with: "quilt" },
  // What the cast and the visitors needed besides.
  banded: { sleeve: 10, cuff: "band", hem: 2, neck: "crew", with: "rib band" },
  patterned: { sleeve: 10, cuff: "turned", hem: 3, neck: "collar", front: "open", with: "print" },
  ziptop: { sleeve: 3, hem: 2, neck: "stand", front: "zip" },
  track: { sleeve: 10, cuff: "band", hem: 2, neck: "stand", front: "open", with: "rib yoke" },
  hooded: { sleeve: 10, cuff: "band", hem: 2, neck: "hood", front: "open", with: "chest" },
  longcardigan: { sleeve: 10, cuff: "band", hem: 7, flare: KNEE, neck: "vee", front: "open", with: "dots" },
  peacoat: { sleeve: 10, hem: 6, flare: HIP, neck: "lapel", front: "double" },
  opencoat: { sleeve: 10, hem: 5, flare: HIP, neck: "turned", front: "open", loose: true, with: "brass" },
  greatcoat: { sleeve: 10, hem: 7, flare: [0, 0, 0, 1, 1, 1, 1], neck: "lapel", front: "buttons", loose: true },
  duster: { sleeve: 10, hem: 8, flare: [0, 0, 0, 1, 1, 1, 1, 1], neck: "turned", front: "open", loose: true },
  stormcoat: { sleeve: 10, hem: 9, flare: KNEE, neck: "up", front: "double", loose: true },
  sheath: { sleeve: 7, hem: 9, neck: "boat" },
};
export const TOP_STYLES: readonly string[] = Object.keys(CUTS);

/** Trousers are drawn with the legs; a skirt falls from the waist, so much wider on each row. */
const BOTTOMS: Record<string, readonly number[] | null> = {
  trousers: null,
  jeans: null,
  shorts: null,
  skirt: [0, 0, 1, 1, 1, 2, 2],
  midi: [0, 0, 1, 1, 1, 1, 1, 2, 2, 2, 2],
};
export const BOTTOM_STYLES: readonly string[] = Object.keys(BOTTOMS);

const has = (cut: Cut, word: string): boolean => (cut.with ?? "").split(" ").includes(word);

/**
 * Necklines: front, back and side, 12 wide from column 6 of the cell; the shoulders are on row 0. Lower case is the
 * garment's own cloth; capitals are its collar: the trim if it has one, or else the same cloth so many steps lighter;
 * vowels (a e i o, dark to light) are what is worn under it; numbers are skin.
 */
type Neck = Views & { lighter: number };
const neck = (lighter: number, y: number, text: string): Neck => ({ ...views(y, text), lighter });
const NECKS: Record<string, Neck> = {
  crew: neck(-1, 0, `
    ....D11D.... ....LLLL.... ....DDD1....
    .....DD..... ....dddd.... -`),
  scoop: neck(0, 0, `
    ..l222221h.. ..l222221h.. ....lh21....
    ....2222.... ....2222.... ...3....1...
    .....11..... -            -`),
  straps: neck(0, 0, `
    ...h....h... ...h....h... ....2hh1....
    ...h....h... ....h..h.... ...3....1...
    ....llll.... .....hh..... -`),
  boat: neck(0, 0, `
    ...322221... ...222222... ....2221....
    ...ldddd.... -            -`),
  collar: neck(1, 0, `
    ...LL21HH... ....HHHH.... ....LLLH....
    ...dL..Hd... ...dddddd... .......H....`),
  band: neck(1, 0, `
    ...LL11HH... ....HHHH.... ....LLLH....
    .....HD..... ...dddddd... .......H....
    .....HD..... -            -`),
  vee: neck(0, 0, `
    ....2221.... ....LLLL.... ....ddd1....
    -            ...dddddd... -`),
  vest: neck(0, 0, `
    ...io21ie... ....iiii.... ....oooi....
    ....iiie.... ....hhhh.... .......i....
    .....ee..... -            -`),
  lapel: neck(1, 0, `
    ...Lo21eH... ....HHHH.... ....LLLi....
    ..dLiiieHd.. ...dddddd... .......Hi...
    ..dHLeeHHd.. -            -
    ...dHHaHd... -            -`),
  // The lapels of an open coat lie on its two sides, and what is worn under it shows between them.
  turned: neck(1, 0, `
    ...Lo21eH... ....HHHH.... ....LLLH....
    ..LL....HH.. ...dddddd... .......H....
    ..dL....Hd.. -            -
    ..dL....Hd.. -            -
    ...d....d... -            -`),
  roll: neck(0, -1, `
    ....wlhd.... ...llhhhd... ....lhhd....
    ...llllhd... ...dddddd... ....dddd....
    ....dddd.... -            -`),
  stand: neck(0, -1, `
    ...L....H... ...LLHHHD... ....LHHD....
    ...LL11HH... ...dddddd... ....HHHH....
    ....d..d.... -            -`),
  // Turned up against the weather: it stands over the hair at the sides.
  up: neck(1, -2, `
    -            -            ....LH......
    ..HL....HD.. ...LLHHHD... ....LHHD....
    ..HL....HD.. ...dddddd... ....LH.L....
    ...LH..DH... -            -
    ....L..H.... -            -`),
  // Here the capitals are the hood. From behind it is one rounded shape, lit down its left side, with a round foot and no
  // seam under it: a point there, run into a seam, made a Y.
  hood: neck(0, -1, `
    ..LLL..HHD.. ..LLLLLLLL.. .LLLL.......
    ..WWDeeDHH.. .LLLDDDDLLD. .LLLLLLD....
    ...DDDDDD... ..LHHHHHHD.. .HHHHHH.....
    -            ...LHHHHD... ..DDD.......
    -            ....DDDD.... -`),
};

/** The letters of a neckline and of what is sewn on. */
const threads = (K: Kit): Legend => ({
  ...both(K.top, K.collar),
  a: [K.under, 1], e: [K.under, 2], i: [K.under, 3], o: [K.under, 4],
  1: [K.skin, 1], 2: [K.skin, 2], 3: [K.skin, 3],
});

function neckline(c: Cell, K: Kit, p: Pose): void {
  const drawn = NECKS[K.cut.neck][p.facing];
  c.stamp(6, p.S + drawn.y, drawn.rows, threads(K));
}

/** Half the width of a garment j rows under the belt row; `less` of its flare on the side the hem swings away from. */
function hang(K: Kit, j: number, flare: readonly number[], less = 0): number {
  const body = j === 0 ? Math.max(K.g.belt, K.g.trunk[7]) : K.g.leg[Math.min(3, j - 1)][0];
  return Math.min(10, Math.max(body, K.cut.loose ? K.g.belt + 1 : 0) + Math.max(0, flare[Math.min(flare.length - 1, j)] - less));
}

/** A coat is one heavy cloth; skirts, and dresses with a waist, have folds. */
const folded = (K: Kit, r: Ramp): boolean => r === K.bottom || has(K.cut, "waist");

/** Cloth that falls from the waist: lit on the left, folds that open towards the hem, a hem that swings with the step. */
function fallFront(c: Cell, K: Kit, p: Pose, r: Ramp, rows: number, flare: readonly number[] = [0]): void {
  const swing = p.step === 1 ? -1 : p.step === 3 ? 1 : 0;
  const open = r === K.top && K.cut.front === "open" && p.facing === "down";
  for (let j = 0; j < rows; j++) {
    const y = p.B + j;
    if (y > 37) break;
    const x0 = 12 - hang(K, j, flare, swing > 0 ? 1 : 0);
    const x1 = 11 + hang(K, j, flare, swing < 0 ? 1 : 0);
    for (let x = x0; x <= x1; x++) {
      // The two sides of an open coat hang apart below the hips, and the legs show.
      if (open && j > 1 && x > 9 && x < 14) continue;
      const d = x - x0;
      const e = x1 - x;
      let t = d < 2 ? 3 : e < 2 ? 1 : 2;
      if (folded(K, r)) {
        if (j > 2 && (d === 4 || e === 4)) t = 1;
        if (j > 3 && d === 5) t = 3;
      } else if (j > 2 && j > rows - 5 && !open && e === 4) t = 1;
      if (j === rows - 1) t = Math.max(1, t - 1);
      c.put(x, y, r, t);
    }
  }
}

/** The flare of the skirt, if there is one: a dress (long, and it doesn't open) is its own, and under a long coat a full one lies flat. */
function skirtOf(K: Kit): readonly number[] | null {
  const flare = BOTTOMS[K.bottomName];
  if (!flare || (K.cut.hem > 7 && !K.cut.front)) return null;
  return K.cut.hem > 5 ? flare.map((w) => Math.min(1, w)) : flare;
}

/** What the bottom half wears over the legs: the belt row, a trouser's creases, a skirt. Front and back. */
function bottomFront(c: Cell, K: Kit, p: Pose): void {
  const b = K.bottom;
  for (let o = 1; o <= K.g.belt; o++) {
    c.put(col(-1, o), p.B, b, o === K.g.belt ? 2 : 1);
    c.put(col(1, o), p.B, b, 1);
  }
  const skirt = skirtOf(K);
  if (skirt) fallFront(c, K, p, b, skirt.length, skirt);
  else if (K.bottomName === "shorts" || BOTTOMS[K.bottomName]) return;
  else if (p.facing === "up") {
    c.row(9, 10, p.B + 2, b, 1);
    c.row(13, 14, p.B + 2, b, 1);
  } else {
    c.put(12, p.B + 1, b, 1);
    c.put(10, p.B + 2, b, 1);
    c.put(13, p.B + 2, b, 1);
  }
}

/** The cloth over the trunk and below the belt, front or back, and then what is sewn on it. */
function topFront(c: Cell, K: Kit, p: Pose): void {
  const { g, cut, top, skin } = K;
  const { S, B } = p;
  const back = p.facing === "up";
  const bare = cut.neck === "straps" ? (back ? 3 : 2) : 0;
  for (let y = S; y < B; y++) {
    const i = trunkRow(y - S, B - S);
    const h = Math.max(half(g, p, y), cut.loose ? g.belt + 1 : 0);
    for (let x = 12 - h; x <= 11 + h; x++) {
      const d = x - (12 - h);
      const e = 11 + h - x;
      // A lit shoulder and chest, the arms' shadow down both sides, the right side turned away.
      let t = 2;
      if (i === 0 ? d < 5 : i < 5 && d > 0 && d <= (i < 3 ? 3 : 2)) t = 3;
      if (i > 0 && i < 5 && (d === 0 || e === 0)) t = 1;
      if (i >= 5 && d === 0) t = 3;
      if (i >= 2 && e <= 1) t = 1;
      c.put(x, y, y - S < bare ? skin : top, t);
    }
  }
  if (cut.sleeve === 0) {
    // No sleeve: the point of the shoulder is bare.
    c.put(12 - g.trunk[0], S, skin, 3);
    c.put(11 + g.trunk[0], S, skin, 1);
  }
  fallFront(c, K, p, top, cut.hem, cut.flare);
  if (has(cut, "waist")) c.row(12 - g.belt, 11 + g.belt, B, K.trim ?? top, K.trim ? 2 : 1);
  edgeHem(c, K, p);
  if (cut.hem < 4 && !back && !has(cut, "quilt")) {
    // One crease, where the waist gives.
    const h = half(g, p, B - 2);
    c.put(12 - h + 1, B - 2, top, 1);
    c.row(12 - h + 2, 12 - h + 3, B - 1, top, 1);
  }
  if (has(cut, "quilt")) {
    // Stitched across every second row, or (with a trim) two bands that shine in a headlight.
    for (let y = S + 2; y < B + cut.hem; y++) {
      if (K.trim ? y !== S + 3 && y !== B - 1 : (y - S) % 2) continue;
      const h = half(g, p, y);
      c.row(12 - h, 11 + h, y, K.trim ?? top, K.trim ? 3 : 1);
    }
  }
  if (has(cut, "yoke") && K.trim) {
    const h = half(g, p, S);
    c.row(12 - h, 11 + h, S, K.trim, 3);
    c.row(12 - h, 11 + h, S + 1, K.trim, 2);
  }
  if (back) backSeams(c, K, p);
  else fastening(c, K, p);
  neckline(c, K, p);
  const sewn = threads(K);
  if (has(cut, "shine")) c.stamp(6, S + 3, back ? ["..w.........", "...w........", "........w..."] : ["..w.........", "...w....l...", "...l....w..."], sewn);
  if (back) return;
  if (has(cut, "chest")) c.stamp(6, S + 3, ["..ll....ll..", "..dd....dd.."], sewn);
  if (has(cut, "pouch")) c.stamp(6, B - 2, ["...dddddd...", "..d......d.."], sewn);
  if (has(cut, "strings")) c.stamp(6, S + 1, ["....c..c....", "....c..c....", "....c......."], { c: [K.trim ?? CLOTHS.white, 2] });
}

/** The last row of a garment in another cloth: a knitted rib, or a hem in the trim. */
function edgeHem(c: Cell, K: Kit, p: Pose): void {
  const cloth = has(K.cut, "rib") ? K.rib : has(K.cut, "hem") ? K.trim : null;
  const y = p.B + K.cut.hem - 1;
  if (cloth) for (let x = 0; x < SPRITE_W; x++) if (c.at(x, y) === K.top) c.put(x, y, cloth, x < 11 ? 3 : 2);
}

/** How it closes: open over what is under it, buttoned, zipped, or crossed over. */
function fastening(c: Cell, K: Kit, p: Pose): void {
  const { cut, top, under } = K;
  const { S, B } = p;
  const end = Math.min(36, B + cut.hem - 1);
  const button = (x: number, y: number) => c.put(x, y, K.trim ?? top, K.trim ? 3 : 4);
  switch (cut.front) {
    case "open":
      for (let y = S + 1; y <= end; y++) {
        if (y < B + 2) for (let x = 10; x < 14; x++) c.put(x, y, under, x === 10 ? 1 : x === 13 ? 2 : 3);
        c.put(9, y, K.edge, 3);
        c.put(14, y, K.edge, 2);
      }
      if (has(cut, "dots")) for (let y = S + 3; y <= Math.min(B + 1, end); y += 2) c.put(14, y, top, 4);
      if (has(cut, "brass"))
        for (let y = S + 4; y < B + 2; y += 2) {
          button(8, y);
          button(15, y);
        }
      return;
    case "buttons": {
      const from = S + (cut.neck === "vest" ? 3 : cut.neck === "lapel" ? 4 : 1);
      c.col(12, from, end, top, 1);
      for (let y = from; y <= Math.min(end, B + 2); y += K.trim ? 2 : 3) button(11, y);
      return;
    }
    case "zip":
      c.col(11, S + 1, end, top, 1);
      c.col(12, S + 1, end, K.trim ?? CLOTHS.silver, 2);
      return;
    case "lapel":
      c.col(12, S + 4, end, top, 1);
      button(11, S + 5);
      c.put(15, S + 3, under, 4);
      return;
    case "double":
      c.col(13, S + 4, end, top, 1);
      for (let y = S + 4; y < B + 2; y += 2) {
        button(10, y);
        button(12, y);
      }
      return;
    default:
  }
}

/**
 * Tops knitted or cut of one back piece, which have no seam down the back: a tee, a tank, jumpers, cardigans, a hoodie.
 * Under their band a seam read as a printed T, and under a hood as a Y.
 */
const SEAMLESS = ["straps", "scoop", "crew", "roll", "vee", "hood"];

/** The back is what a player sees all day: one seam that says how it was made, and nothing that could be a face or a letter. */
function backSeams(c: Cell, K: Kit, p: Pose): void {
  const { cut, top } = K;
  const { S, B } = p;
  if (cut.vest) {
    if (!has(cut, "quilt")) {
      c.row(10, 13, S + 5, top, 1);
      c.put(11, S + 5, CLOTHS.silver, 2);
    }
  } else if (has(cut, "chest") || cut.neck === "collar") {
    // A shirt has a yoke that stays clear of the arms' shade (or the back would be a framed box), and low down the pinch of
    // a pleat: run up into the yoke, the two made a capital T.
    if (cut.neck !== "hood") c.row(9, 14, S + 2, top, 1);
    c.put(12, B - 2, top, 1);
  } else if (!SEAMLESS.includes(cut.neck)) c.col(12, S + 3, B - 2, top, 1);
  if (cut.hem > 4 && cut.front) c.col(12, B + 3, Math.min(36, B + cut.hem - 1), top, 1);
}

/** Leaves in three colours, eight by six. */
const LEAVES = ["NN....m.", "N..oo.mm", "...o....", ".m....NN", "mm.oo..N", "....o..."];
/** What is in the cloth itself, and so runs on over the sleeves: a print, or a band round the chest. It keeps the light there is. */
function woven(c: Cell, K: Kit, p: Pose): void {
  const printed = has(K.cut, "print");
  if (!printed && !has(K.cut, "band")) return;
  const inks: Record<string, Ramp> = { N: CLOTHS.navy, m: CLOTHS.mustard, o: CLOTHS.olive };
  for (let y = p.S; y < SPRITE_H; y++)
    for (let x = 0; x < SPRITE_W; x++) {
      const j = y - p.S;
      const thread = printed ? inks[LEAVES[j % 6][x % 8]] : j > 2 && j < 6 ? K.trim ?? K.under : undefined;
      if (thread && c.at(x, y) === K.top) c.put(x, y, thread, c.tone[y * SPRITE_W + x]);
    }
}

function bottomSide(c: Cell, K: Kit, p: Pose, legs: (readonly [number, number])[]): void {
  const [x0, x1] = K.g.seat;
  c.row(x0, x1, p.B, K.bottom, 1);
  c.put(x0, p.B, K.bottom, 2);
  const skirt = skirtOf(K);
  if (skirt) fallSide(c, K, p, K.bottom, skirt.length, skirt, legs);
}

/** Cloth falling from the waist, from the side: it follows the thighs, and the hem follows the stride. */
function fallSide(c: Cell, K: Kit, p: Pose, r: Ramp, rows: number, flare: readonly number[], legs: (readonly [number, number])[]): void {
  let [x0, x1] = K.g.seat;
  for (let j = 0; j < rows; j++) {
    const y = p.B + j;
    if (y > 37) break;
    if (j > 0) {
      // A hem can only give a pixel a row, so it lags behind the leg and swings.
      const [back, front] = legs[j - 1];
      const wide = flare[Math.min(flare.length - 1, j)];
      x0 = Math.max(x0 - 1, Math.min(K.g.seat[0] - wide, back));
      x1 = Math.min(x1 + 1, Math.max(K.g.seat[1] + wide, front));
    }
    for (let x = x0; x <= x1; x++) {
      const d = x - x0;
      const e = x1 - x;
      let t = d < 2 ? 3 : e === 0 ? 1 : 2;
      if (folded(K, r)) {
        if (j > 2 && d === 3) t = 1;
        if (j > 2 && d === 4) t = 3;
        if (j > 3 && e === 2) t = 1;
      } else if (j > 1 && (e === 1 || (j > rows - 5 && d === 4))) t = 1;
      if (j === rows - 1) t = Math.max(1, t - 1);
      c.put(x, y, r, t);
    }
  }
}

function topSide(c: Cell, K: Kit, p: Pose, legs: (readonly [number, number])[]): void {
  const { g, cut, top } = K;
  const { S, B } = p;
  for (let y = S; y < B; y++) {
    const i = trunkRow(y - S, B - S);
    const [x0, x1] = g.side[i];
    for (let x = x0; x <= x1; x++) {
      let t = x === x0 ? (i < 3 ? 3 : 2) : x === x1 && i > 2 ? 1 : 2;
      if (i === 0) t = x < x1 ? 3 : 2;
      c.put(x, y, top, t);
    }
    if (cut.front === "open" && i > 0) {
      c.put(x1, y, K.under, 2);
      c.put(x1 - 1, y, K.edge, 3);
    }
    if (cut.front === "zip" && i > 0 && i < 3) c.put(x1, y, K.trim ?? CLOTHS.silver, 2);
    if (cut.front === "buttons" && (i === 3 || i === 5)) c.put(x1, y, K.trim ?? top, 3);
    if (cut.front === "double" && i > 3 && i % 2 === 0) c.put(x1 - 1, y, K.trim ?? top, K.trim ? 3 : 4);
    if (has(cut, "quilt") && (K.trim ? i === 3 || i === 7 : i > 0 && i % 2 === 0)) c.row(x0, x1, y, K.trim ?? top, K.trim ? 3 : 1);
  }
  if (cut.hem > 4) fallSide(c, K, p, top, cut.hem, cut.flare ?? [0], legs);
  else
    for (let j = 0; j < cut.hem; j++) {
      const [back, front] = j === 0 ? g.side[7] : legs[j - 1];
      const x0 = Math.min(g.seat[0], back);
      const x1 = Math.max(g.seat[1], front);
      const hem = j === cut.hem - 1;
      for (let x = x0; x <= x1; x++) c.put(x, B + j, top, hem ? (x > x0 + 2 ? 1 : 2) : x === x0 ? 3 : x >= x1 - 1 ? 1 : 2);
    }
  edgeHem(c, K, p);
  if (has(cut, "waist")) c.row(g.seat[0], g.seat[1], B, K.trim ?? top, K.trim ? 2 : 1);
  if (has(cut, "yoke") && K.trim) c.row(g.side[0][0], g.side[0][1], S, K.trim, 3);
  neckline(c, K, p);
}

// ---------------------------------------------------------------------------------------------------------------
// Worn and carried. Each extra says what it adds behind the body, under the arms, over them, and over the head.
// ---------------------------------------------------------------------------------------------------------------

type Draw = (c: Cell, K: Kit, p: Pose, r: Ramp) => void;
type Extra = { colour: string; behind?: Draw; under?: Draw; over?: Draw; head?: Draw };

/** Something round the neck with one drawing for each facing, 12 wide like a neckline, so many rows from the shoulder. */
function worn(y: number, text: string): Draw {
  const drawn = views(y, text);
  return (c, _, p, r) => c.lay(6, p.S + drawn[p.facing].y, drawn[p.facing].rows, inked(r));
}

/** An apron: a bib or none, and a skirt that falls from the waist so many rows; its strings cross and tie at the back. */
function apron(bib: boolean, length: number): Draw {
  return (c, K, p, r) => {
    const { S, B } = p;
    const { g } = K;
    const end = Math.min(37, B + length);
    if (p.facing === "down") {
      if (bib) {
        const h = Math.max(3, g.trunk[2] - 2);
        c.col(9, S, S + 1, r, 3);
        c.col(14, S, S + 1, r, 2);
        for (let y = S + 2; y < B; y++) {
          c.row(12 - h, 11 + h, y, r, 2);
          c.put(12 - h, y, r, 3);
          c.put(11 + h, y, r, 1);
        }
        c.row(12 - h, 10 + h, S + 2, r, 4);
      }
      c.row(12 - g.belt, 11 + g.belt, B, r, 1);
      for (let y = B + 1; y <= end; y++) {
        const h = Math.max(3, half(g, p, y) - 1) + (y > B + 5 ? 1 : 0);
        for (let x = 12 - h; x <= 11 + h; x++) {
          const d = x - (12 - h);
          const e = 11 + h - x;
          c.put(x, y, r, y === end ? (e < 3 ? 1 : 2) : d === 0 ? 3 : e === 0 ? 1 : d === 2 && y > B + 3 ? 1 : d === 3 && y > B + 3 ? 3 : 2);
        }
      }
      if (bib || length > 7) c.stamp(8, B + 2, ["dddd", "llll"], inked(r));
      return;
    }
    if (p.facing === "up") {
      // The bib's straps, the bow, and the two sides of it that come round the hips.
      if (bib) c.stamp(8, S, [".l....h.", "..l..h..", "...lh...", "..h..d.."], inked(r));
      c.row(12 - g.belt, 11 + g.belt, B - 1, r, 2);
      c.stamp(9, B - 2, [".l..h.", ".llhh.", "..dd..", ".h..d.", ".h...d"], inked(r));
      for (let y = B + 1; y <= end; y++) {
        const h = half(g, p, y);
        c.put(12 - h, y, r, 2);
        c.put(11 + h, y, r, 1);
      }
      return;
    }
    const [seat0, seat1] = g.seat;
    if (bib) {
      c.put(12, S, r, 3);
      c.put(13, S + 1, r, 2);
      for (let y = S + 2; y < B; y++) {
        const x1 = g.side[trunkRow(y - S, B - S)][1];
        c.row(x1 - 1, x1, y, r, 2);
        c.put(x1, y, r, 1);
        if (y > S + 3) c.put(x1 - 2, y, r, 3);
      }
    }
    c.row(seat0, seat1, B - 1, r, 2);
    c.stamp(seat0 - 2, B - 1, [".l", "lh", "h.", "d."], inked(r));
    // It follows the knee of the leg in front, a pixel a row.
    let edge = seat1;
    for (let y = B; y <= end; y++) {
      let front = SPRITE_W - 1;
      while (front > seat1 && !c.at(front, y)) front--;
      edge = y > B + 7 ? edge : Math.min(edge + 1, front);
      for (let k = 0; k < 5; k++) c.put(edge - k, y, r, y === end || k === 0 || (k === 2 && y > B + 3) ? 1 : k === 4 ? 3 : 2);
    }
  };
}

/** A strap across the chest, from one shoulder to the other hip. */
function sash(c: Cell, p: Pose, r: Ramp): void {
  const n = p.B - p.S;
  for (let j = 0; j <= n; j++) {
    if (p.facing === "side") c.put(13 - (((j * 3) / n) | 0), p.S + j, r, 2);
    else {
      const x = ((j * 8) / n) | 0;
      c.put(p.facing === "down" ? 15 - x : 8 + x, p.S + j, r, 3);
      c.put(p.facing === "down" ? 14 - x : 9 + x, p.S + j, r, 1);
    }
  }
}

/** The belt row, from one side of the body to the other. */
function girdle(c: Cell, K: Kit, p: Pose, r: Ramp): readonly [number, number] {
  const [x0, x1] = p.facing === "side" ? K.g.seat : [12 - K.g.belt, 11 + K.g.belt];
  c.row(x0, x1, p.B, r, 2);
  c.put(x0, p.B, r, 3);
  return [x0, x1];
}

/** The column beside the hip where a bag hangs: on the viewer's left from the front, on the right from behind. */
const hip = (K: Kit, p: Pose): number => (p.facing === "down" ? 12 - K.g.leg[0][0] : 11 + K.g.leg[0][0]);

const WORN: Record<string, Extra> = {
  // ---- Round the neck ----
  scarf: {
    colour: "red",
    over: (c, _, p, r) => {
      const ends = ["lhd", "lhd", "lhd", "www", "lhd"];
      if (p.facing === "side") {
        // Its ends fly out behind in a stride.
        const fly = p.step === 0 ? 0 : 1;
        c.lay(9, p.S - 1, ["lllll.", "hhhhhh", ".dddd."], inked(r));
        c.lay(7 - fly, p.S + 1, fly ? [".lhh", "ww..", "hd.."] : [".lh", "lh.", "ww.", "hd."], inked(r));
        return;
      }
      c.lay(8, p.S - 1, [".lllllh.", "lwlhhhhd", ".dddddd."], inked(r));
      c.lay(p.facing === "down" ? 13 : 9, p.S + 2, ends, inked(r));
    },
  },
  neckerchief: {
    colour: "red",
    over: worn(-1, `
      ...lhhhhd... ...lhhhhh... ....lhhh....
      ...hlhdhd... ....hhhd.... ......hlh...
      .....ll..... .....dd..... ........lh..
      ....l..h.... -            .........d..
      ...hh..hd... -            -`),
  },
  necktie: {
    colour: "burgundy",
    under: (c, _, p, r) => {
      if (p.facing === "down") c.stamp(11, p.S, ["wh", "dd", "ld", "lh", "lh", "hd", "h."], inked(r));
      if (p.facing === "side") c.put(13, p.S, r, 3);
    },
  },
  necklace: {
    colour: "mustard",
    under: (c, _, p, r) => {
      if (p.facing === "down") c.stamp(10, p.S + 1, ["h..h", ".wl."], inked(r));
      if (p.facing === "side") c.put(13, p.S + 1, r, 3);
    },
  },
  neckphones: {
    colour: "charcoal",
    over: (c, _, p, r) => {
      if (p.facing === "down") c.stamp(8, p.S - 1, ["hl....hd", "hl....hd", ".h....d."], inked(r));
      else if (p.facing === "up") c.stamp(8, p.S, ["lllhhhhd"], inked(r));
      else c.stamp(9, p.S - 1, ["...hl", "hhhhd", "...d."], inked(r));
    },
  },

  // ---- On the clothes ----
  apron: { colour: "cream", under: apron(true, 7) },
  halfapron: { colour: "white", under: apron(false, 6) },
  longapron: { colour: "teal", under: apron(true, 10) },
  bistro: { colour: "black", under: apron(false, 10) },
  belt: {
    colour: "leather",
    under: (c, K, p, r) => {
      const [, x1] = girdle(c, K, p, r);
      if (p.facing === "down") c.stamp(11, p.B, ["wh"], inked(CLOTHS.silver));
      if (p.facing === "side") c.put(x1, p.B, CLOTHS.silver, 3);
    },
  },
  toolbelt: {
    colour: "leather",
    under: (c, K, p, r) => {
      const [x0, x1] = girdle(c, K, p, r);
      const tools = { ...inked(r), W: [CLOTHS.silver, 4], R: [CLOTHS.red, 2] } as const;
      if (p.facing === "side") c.stamp(10, p.B, ["W.R.", "hllh", "lhhd", "dhhd"], tools);
      else for (const x of [x0 - 1, x1 - 1]) c.stamp(x, p.B, ["WR.", "hlh", "lhh", "dhd"], tools);
      if (p.facing === "down") c.put(12, p.B, CLOTHS.silver, 3);
    },
  },
  changer: {
    // Four chrome barrels of coins on a belt, at the hip.
    colour: "black",
    under: (c, K, p, r) => {
      girdle(c, K, p, r);
      if (p.facing !== "up") c.lay(p.facing === "down" ? hip(K, p) : 12, p.B, ["whwhd", "whwhd", "ddddd"], inked(CLOTHS.silver));
    },
  },
  watchchain: {
    colour: "mustard",
    under: (c, _, p, r) => {
      if (p.facing === "down") c.stamp(12, p.S + 5, ["l..l", ".ll."], inked(r));
    },
  },
  smudges: {
    // Flour, clay, paint: down the front, on whatever cloth is there, and never on the skin.
    colour: "terracotta",
    over: (c, K, p, r) => {
      const at = { down: [[8, 3], [9, 3], [9, 4], [14, 6], [15, 6], [10, 7], [11, 7]], side: [[12, 3], [13, 4], [12, 4], [14, 7], [13, 7]], up: [] };
      for (const [x, y] of at[p.facing]) {
        const under = c.at(x, p.S + y);
        if (under && under !== K.skin) c.put(x, p.S + y, r, 2);
      }
    },
  },
  disc: {
    colour: "mustard",
    under: (c, _, p, r) => {
      if (p.facing === "up") c.stamp(10, p.S + 3, [".lh.", "lwlh", "hlhd", ".hd."], inked(r));
    },
  },
  rag: {
    colour: "red",
    over: (c, K, p, r) => {
      const fly = p.step === 1 ? 1 : 0;
      if (p.facing === "up") c.stamp(13 + fly, p.B + 1, ["lhd", "hhd", "lhd", ".hd"], inked(r));
      if (p.facing === "down") c.stamp(11 + K.g.leg[0][0], p.B + 1, ["l", "h", "d"], inked(r));
      if (p.facing === "side") c.stamp(K.g.seat[0] - 1 - fly, p.B + 1, ["lhd", "lhd", "hd.", "hd."], inked(r));
    },
  },
  chalkbag: {
    colour: "violet",
    under: (c, K, p, r) => {
      const chalk = { ...inked(r), W: [CLOTHS.white, 2] } as const;
      if (p.facing === "up") c.stamp(10, p.B, ["WWWW", "hllh", "hlhd", "hhhd", ".dd."], chalk);
      if (p.facing === "down") c.stamp(hip(K, { ...p, facing: "up" }) - 1, p.B, ["WWh", "lhd", "hhd", "hd."], chalk);
      if (p.facing === "side") c.stamp(K.g.seat[0] - 3, p.B, [".WWW.", "hllhd", "hlhhd", ".hhd."], chalk);
    },
  },
  tickets: {
    colour: "pink",
    over: (c, K, p, r) => {
      if (p.facing !== "up") c.stamp(p.facing === "down" ? hip(K, p) - 2 : 9, p.B + 5, ["ww.", "hh.", ".ww", ".hh"], inked(r));
    },
  },

  // ---- Over a shoulder ----
  camera: {
    colour: "black",
    under: (c, K, p, r) => {
      const body = { ...inked(r), S: [CLOTHS.silver, 3], s: [CLOTHS.silver, 1], G: [CLOTHS.sky, 4], g: [CLOTHS.sky, 1] } as const;
      if (p.facing === "up") {
        // A hood lies over the strap.
        if (K.cut.neck !== "hood") c.stamp(9, p.S - 1, [".hhhh.", "h....h"], inked(r));
        return;
      }
      if (p.facing === "side") {
        c.stamp(12, p.S, ["h...", ".h..", ".h..", "..h."], inked(r));
        c.stamp(13, p.S + 4, ["SSS.", "hhhG", "hhhg", "ddd."], body);
        return;
      }
      c.stamp(9, p.S, ["h....h", "h....h", ".h..h.", ".h..h."], inked(r));
      c.lay(8, p.S + 4, [".SSSSSs.", "hhhllhhd", "hdlGglhd", "hdlgglhd", ".dddddd."], body);
    },
  },
  satchel: {
    colour: "leather",
    under: (c, K, p, r) => {
      sash(c, p, r);
      const x = p.facing === "side" ? 8 : hip(K, p) - (p.facing === "down" ? 3 : 2);
      c.stamp(x, p.B + 1 + (p.step === 1 && p.facing !== "side" ? 1 : 0), ["hllllh", "hlhhhd", "hhYYhd", "dhhhhd", ".dddd."], { ...inked(r), Y: [CLOTHS.mustard, 3] });
    },
  },
  tote: {
    // Seedlings, leafy at the top.
    colour: "sand",
    under: (c, K, p, r) => {
      if (p.facing === "side") toteBag(c, K, p, r);
    },
    over: (c, K, p, r) => {
      if (p.facing !== "side") toteBag(c, K, p, r);
    },
  },
  backpack: {
    colour: "mustard",
    behind: (c, K, p, r) => {
      if (p.facing === "side") c.stamp(K.g.side[2][0] - 5, p.S, pack(`
        .hhhh.
        hllhhh
        hlhhhh
        hhhhhh
        lllhhh
        hhhhhd
        hlhhhd
        .dddd.`), inked(r));
    },
    under: (c, _, p, r) => {
      if (p.facing === "down") for (const x of [8, 14]) c.stamp(x, p.S, ["ld", "ld", "ld", "ld", "wd", "ld"], inked(r));
    },
    over: (c, _, p, r) => {
      if (p.facing === "up") c.lay(7, p.S, pack(`
        ...hhhh...
        .hhllhhhh.
        .hllhhhhd.
        hhlhhhhhdd
        hllllllhhd
        hhhYYhhhdd
        hhddddddhd
        hhlhhhhdhd
        hhhhhhhdhd
        .dddddddd.`), { ...inked(r), Y: [r === CLOTHS.mustard ? CLOTHS.leather : CLOTHS.mustard, 3] });
      if (p.facing === "side") c.stamp(11, p.S, ["l.", "lh", ".h", ".h"], inked(r));
    },
  },
  sack: {
    colour: "cream",
    behind: (c, _, p, r) => {
      if (p.facing === "down") c.stamp(14, p.S - 5, pack(`
        ..hhhhh..
        .hlllhhh.
        hllwlhhhd
        hllllhhhd
        hlllhhhhd
        hhhhhhhdd
        hhhhhhhdd
        .hhhhhdd.
        ..ddddd..`), inked(r));
      if (p.facing === "side") c.stamp(1, p.S - 4, pack(`
        .......hh...
        ...hhhhhhh..
        ..hlllhhhhd.
        .hllwllhhhhd
        hllwllhhhhhd
        hlllllhhhhhd
        hhlllhhhhhdd
        hhhhhhhhhhdd
        .hhhhhhhhdd.
        ..hhhhhhdd..
        ...ddddd....`), inked(r));
    },
    over: (c, K, p, r) => {
      if (p.facing === "up") c.lay(1, p.S - 2, pack(`
        ......hhd...
        ....hhdhdd..
        ..hhldhhdhd.
        .hlldllhdhhd
        hllwwllhhdhd
        hllwllhhhhhd
        hlllllhhhhdd
        hhlllhhhhhdd
        hhhhhhhhhhdd
        .hhhhhhhhdd.
        ..hhhhhhdd..
        ....dddd....`), inked(r));
      // A fist at the shoulder, holding the neck of it.
      const x = { down: 14, up: 8, side: 12 }[p.facing];
      c.stamp(x, p.S + (p.facing === "up" ? -1 : 0), ["33", "22"], forearm(K));
      if (p.facing === "down") c.put(16, p.S, r, 1);
      if (p.facing === "side") c.row(9, 11, p.S - 1, r, 1);
    },
  },
  towel: {
    // Seen from every side: it hangs down the front and the back of one shoulder.
    colour: "white",
    over: (c, _, p, r) => {
      const stripe = { ...inked(r), R: [r === CLOTHS.white ? CLOTHS.red : CLOTHS.white, 2] } as const;
      const rows = p.facing === "side" ? ["lll", "llh", "llh", "lld", "RRR", "lld"] : ["lll", "llh", "llh", "lld", "lld", "lld", "RRR", "lld"];
      c.lay({ down: 14, up: 7, side: 10 }[p.facing], p.S - 1, rows, stripe);
    },
  },

  // ---- On the head ----
  earrings: {
    colour: "mustard",
    head: (c, K, p, r) => {
      const y = p.S - 4;
      // They are lost under a scarf, and from behind in hair that covers the ears.
      if (K.hat?.rim === ALL || (p.facing === "up" && K.style.ears === false)) return;
      if (p.facing === "side") c.stamp(11, y, ["l", "h"], inked(r));
      else {
        c.stamp(7, y, ["l", "h"], inked(r));
        c.stamp(16, y, ["h", "d"], inked(r));
      }
    },
  },
  flower: {
    colour: "pink",
    head: (c, _, p, r) => c.lay({ down: 14, up: 6, side: 8 }[p.facing], p.S - 11, [".l.h.", "llYhh", ".hYd.", "h.dd."], { ...inked(r), Y: [CLOTHS.yellow, 3] }),
  },
  headband: {
    // Round the hair wherever there is any on that row, knotted at the back.
    colour: "red",
    head: (c, K, p, r) => {
      const y = p.S - 9 + (p.facing === "up" ? 1 : 0);
      for (let x = 4; x < 20; x++) {
        const row = p.facing === "side" && x < 10 ? y + 1 : y;
        const on = c.at(x, row);
        if (on === K.hair || on === K.hair2 || on === K.skin) c.put(x, row, r, x < 8 ? 2 : x < 12 ? 3 : x < 15 ? 2 : 1);
      }
      if (p.facing === "up") c.stamp(10, y + 1, [".hd.", "h..d"], inked(r));
    },
  },
  headphones: {
    colour: "charcoal",
    head: (c, K, p, r) => {
      const oy = p.S - 17;
      const top = Math.max(2, (K.style.crown ?? K.style.down.y) - 1 + oy);
      const cup = inked(r === CLOTHS.pink || r === CLOTHS.red ? CLOTHS.mustard : CLOTHS.pink);
      if (p.facing === "side") {
        c.col(11, top + 1, 9 + oy, r, 3);
        c.row(10, 12, top, r, 3);
        c.stamp(9, 9 + oy, [".hh.", "hllh", "hlhd", "hhhd", ".dd."], cup);
        return;
      }
      c.row(8, 15, top, r, 3);
      c.put(7, top + 1, r, 3);
      c.put(16, top + 1, r, 2);
      c.col(6, top + 2, 9 + oy, r, 3);
      c.col(17, top + 2, 9 + oy, r, 1);
      c.stamp(4, 9 + oy, [".hl", "hll", "hlh", "hhh", ".dd"], cup);
      c.stamp(17, 9 + oy, ["hh.", "hhd", "hhd", "hhd", "dd."], cup);
    },
  },
  pen: {
    // Behind an ear, pointing up and out.
    colour: "yellow",
    head: (c, _, p, r) => {
      const oy = p.S - 17;
      if (p.facing === "down") c.stamp(16, 8 + oy, [".w", ".l", "h."], inked(r));
      if (p.facing === "up") c.stamp(6, 9 + oy, ["l.", ".h"], inked(r));
      if (p.facing === "side") c.stamp(9, 9 + oy, ["l.", ".h"], inked(r));
    },
  },

  // ---- What other painters ask for: legs, shoes, a ribbon, a face ----
  tights: { colour: "charcoal" },
  boots: { colour: "brown" },
  stripe: { colour: "orange" },
  oddshoe: { colour: "mustard" },
  tie: { colour: "pink" },
  eyes: { colour: "sky" },
  blush: { colour: "pink" },
  freckles: { colour: "pink" },
  lashes: { colour: "black" },
  lipstick: { colour: "red" },
  grin: { colour: "white" },
  calm: { colour: "black" },
  stern: { colour: "black" },
};

function toteBag(c: Cell, K: Kit, p: Pose, r: Ramp): void {
  const A = K.g.arm[1][0];
  const x = p.facing === "side" ? 8 : p.facing === "down" ? Math.max(1, 9 - A) : Math.min(16, 8 + A);
  // The handle, up over the shoulder.
  const strap = p.facing === "side" ? 11 : p.facing === "down" ? 13 - K.g.arm[0][0] : 10 + K.g.arm[0][0];
  c.col(strap, p.S, p.B - 3, r, 1);
  c.lay(x, p.B - 5, pack(`
    .G..GL.
    .HG.GLG
    HGLHGLH
    hhhhhhh
    lllllhd
    lhhhhhd
    lhhhhhd
    hhhhhdd
    .ddddd.`), both(r, CLOTHS.green));
}

// ---------------------------------------------------------------------------------------------------------------
// In the hand
// ---------------------------------------------------------------------------------------------------------------

type Held = {
  /** Raised beside the shoulder, flat against the chest, under an arm, low in a hanging hand, across both arms, or played. */
  how: "raised" | "chest" | "under" | "low" | "across" | "strum";
  colour: string;
  second: string;
  front: readonly string[];
  side: readonly string[];
  back: readonly string[];
};
/** One drawing for every facing, or the front, the side and the back next to each other. */
function held(how: Held["how"], colour: string, second: string, text: string): Held {
  const [front, side, back] = sheet(0, text);
  return { how, colour, second, front: front.rows, side: (side ?? front).rows, back: (back ?? front).rows };
}

/** Letters as in hair: lower case the thing's colour, capitals its second one; e and E their darkest, Y gold, S silver, k black. */
const HELD: Record<string, Held> = {
  // ---- Raised, for everybody to see ----
  cards: held("raised", "white", "red", `
    ..hhh..
    hheHehh
    hHehehH
    hhdhdhh
    .hdhdh.
    ..hhh..`),
  paper: held("raised", "white", "slate", `
    hhhhhh
    hHHHhh
    hhhhhh
    hHHHHd
    hhhhhd
    hHHhhd`),
  drink: held("raised", "terracotta", "white", `
    ...H.
    ..H..
    LLLLL
    hllhd
    hlhhd
    .hhd.`),
  icecream: held("raised", "pink", "mustard", `
    .ll..
    lwlh.
    lhhhd
    HLHLD
    .HLD.
    .HD..`),
  torch: held("raised", "charcoal", "yellow", `
    .lhh. ....lL .hh.
    lHLHh hlllHW lhhd
    lLWLh dhhhHW hhdd
    hHLHd ....dL .dd.
    .hdd. -      -`),
  // Full of soup.
  ladle: held("raised", "silver", "orange", `
    .wllh. LLHHHh
    wLLHHh lhhhhd
    lLHHDh lhhhhd
    lhHDhd .hhhd.
    .hhhd. ..hh..
    ..hh.. ..h...`),
  // ---- Against the chest ----
  book: held("chest", "red", "white", `
    .hhhhhh .hhh
    hlhhhhd .hlH
    hlhYYhd .hlH
    hlhhhhd hlhH
    hlhhhhd hlHH
    hhhhhhd hhH.
    .HHHHHD -`),
  clipboard: held("chest", "leather", "white", `
    .hhSShhd ..Sh
    .hHSSHHd .HHh
    .hHHHHHd .Hkh
    .hHkkkHd HHHd
    .hHHHHHd Hkhd
    .hHkkHHd HHd.
    .hHHHHHd -
    .ddddddd -`),
  // ---- Under an arm, and low in the hand ----
  parcel: held("under", "tan", "cream", `
    .wwwwHwww
    wwwwwHwwl
    dddddDddd
    lllhhHhhd
    lLLhhHhhd
    lLLhhHhhd
    hhhhdDddd`),
  bag: held("low", "cream", "red", `
    ..DDDD..
    .D....D.
    .lllllh.
    wlhhhhhd
    HHHHHHHD
    HHHHHHHD
    lhhhhhhd
    dddddddd`),
  // ---- Across both arms ----
  fish: held("across", "silver", "denim", `
    H.....DHHH........ H.....DHH....
    LH...HLLLLHHD..... LH..DHLLHH...
    .LH.HLLlllllLLHH.. .HLHLllllLDEH
    ..HLlllwlllllDlEl. .Lh.lwwwwldll
    .Lh.lwwwwwwDlll... Lh....hwwh...
    Lh....lwwwwll..... -
    h......hh......... -`),
  guitar: held("strum", "mustard", "brown", `
    ..................HH .........HH HL......
    ...............LLLH. ........LH. HH......
    ........lll..LLDDD.. .......LD.. .HD.....
    ..lll..lhhhhLDD..... ....llLD... ..L.....
    .lhhhhlhhEEhD....... ...lhhD.... -
    lhhhhhhhhEEhhd...... .llhhEEd... -
    lhhhHhhhhhhhd....... lhhhhhEhd.. -
    lhhhHHhhhhhd........ lHhhhhhd... -
    hhhhhhhhdddd........ lhhHhhd.... -
    .hhhhhhd............ .hhhhd..... -
    ..ddddd............. -           -`),
};

export const EXTRAS: readonly string[] = [...Object.keys(HATS), ...Object.keys(WORN), "glasses", "shades", ...Object.keys(HELD)];

/** The same drawing the other way round; its rows must be equally long. */
const flip = (rows: readonly string[]): string[] => rows.map((row) => [...row].reverse().join(""));
const ink = (K: Kit, h: Held): Legend => {
  const r = K.wears[K.held];
  const s = CLOTHS[h.second];
  return { ...both(r, s), e: [r, 0], E: [s, 0], Y: [CLOTHS.mustard, 3], S: [CLOTHS.silver, 3], k: [CLOTHS.black, 1] };
};

/** What is in the hand and the forearm that holds it, from the front and from behind (where the right hand is on the right). */
function holdFront(c: Cell, K: Kit, p: Pose): void {
  const h = HELD[K.held];
  if (!h) return;
  const { S, B } = p;
  const back = p.facing === "up";
  const A = K.g.arm[1][0];
  const rows = back ? h.back : h.front;
  const things = ink(K, h);
  const arm = forearm(K);
  // Drawn for the viewer's left, and mirrored for the right: there the light comes over the other edge.
  const right: Legend = { ...arm, m: arm.o, o: arm.m, 3: arm[1], 1: arm[3] };
  const lay = (x: number, y: number, art: readonly string[]) => c.lay(back ? 24 - x - art[0].length : x, y, back ? flip(art) : art, things);
  const stamp = (x: number, y: number, art: readonly string[]) => c.stamp(back ? 24 - x - art[0].length : x, y, back ? flip(art) : art, back ? right : arm);
  const x = Math.max(1, 9 - A);
  switch (h.how) {
    case "raised":
      lay(Math.max(1, x - 1), S + 3 - rows.length, rows);
      stamp(x, S + 2, ["33..", "22..", "mn..", "mnn.", ".ooo"]);
      return;
    case "chest":
      if (back) return;
      c.stamp(12 - A, S + 6, ["m".repeat(A - 4), "n".repeat(A - 4), "." + "o".repeat(A - 5)], arm);
      lay(8, S + 10 - rows.length, rows);
      c.stamp(8, S + 7, ["332", "221"], arm);
      return;
    case "under":
      lay(x, S + 5, rows);
      stamp(12 - A, S + 5, ["mn..", "mn..", ".mn.", ".mn.", "..33", "..22"]);
      return;
    case "low": {
      const hand = 12 - K.g.arm[8][0];
      lay(Math.max(1, hand + 1 - (rows[0].length >> 1)), B + 1, rows);
      stamp(hand, B, ["32", "21"]);
      return;
    }
    case "across":
      // From behind it is out of sight, but for the elbows.
      if (back) return;
      c.lay(3, S + 4, rows, things);
      c.stamp(12 - A, S + 6, ["mn...", ".mn..", ".mn3.", "..n32", "...22"], arm);
      c.stamp(7 + A, S + 6, ["...no", "..no.", ".3no.", "32n..", "21..."], arm);
      return;
    default:
      if (back) {
        sash(c, p, CLOTHS.leather);
        c.lay(3, S - 3, rows, things);
        c.lay(10 + A, S + 6, ["hhd", "hhd", "hdd", "dd."], things);
        return;
      }
      c.lay(2, S + 2, rows, things);
      c.stamp(12 - A, S + 4, ["mn..", "mnn.", ".onn", "..33", "..22"], arm);
      c.stamp(10 + A, S + 3, ["32", "21"], arm);
  }
}

/** The same from the side, where the thing may be in front of the arm or behind it. */
function holdSide(c: Cell, K: Kit, p: Pose): void {
  const h = HELD[K.held];
  const lay = (x: number, y: number) => c.lay(x, y, h.side, ink(K, h));
  const stamp = (x: number, y: number, rows: readonly string[]) => c.stamp(x, y, rows, forearm(K));
  const { S, B } = p;
  switch (h.how) {
    case "raised":
      lay(Math.min(17, 23 - h.side[0].length), S + 5 - h.side.length);
      armSide(c, K, p, "bent", false);
      stamp(11, S + 3, [".....33", "...mm22", ".mmnno.", "nnnoo.."]);
      return;
    case "chest":
      armSide(c, K, p, "bent", false);
      stamp(11, S + 5, ["mmm...", "nnnn..", ".ooo.."]);
      lay(14, S + 3);
      stamp(13, S + 6, ["33", "11"]);
      return;
    case "under":
      lay(7, S + 5);
      armSide(c, K, p, "under", false);
      return;
    case "low":
      armSide(c, K, p, "easy", false);
      lay(8, B + 1);
      stamp(11, B, ["32", "21"]);
      return;
    case "across":
      lay(10, S + 3);
      armSide(c, K, p, "bent", false);
      stamp(11, S + 5, ["mmm...", ".nnn33", "..oo22"]);
      return;
    default:
      lay(12, S + 1);
      armSide(c, K, p, "bent", false);
      stamp(11, S + 5, ["mmm..", ".nnn3", "...22"]);
  }
}

// ---------------------------------------------------------------------------------------------------------------
// From a look to a sheet
// ---------------------------------------------------------------------------------------------------------------

/** A look with every name turned into what it paints with. */
type Kit = {
  g: Body;
  height: number;
  stance: string;
  skin: Ramp;
  cheek: Ramp;
  mouth: Ramp;
  stubble: Ramp;
  hair: Ramp;
  hair2: Ramp;
  style: Hair;
  tie: Ramp;
  beard: Ramp;
  brow: Ramp;
  face: keyof typeof BEARD | "";
  top: Ramp;
  under: Ramp;
  trim: Ramp | null;
  /** The capitals of a neckline, the edges of an open front, and a knitted hem. */
  collar: Ramp;
  edge: Ramp;
  rib: Ramp;
  sleeve: Ramp;
  /** What covers the forearm: the sleeve, or nothing. */
  fore: Ramp;
  cuff: Ramp;
  cut: Cut;
  bottom: Ramp;
  bottomName: string;
  shoes: Ramp;
  hat: (Hat & { cloth: Ramp; band: Ramp }) | null;
  held: string;
  grip: "" | Held["how"];
  wears: Record<string, Ramp>;
  /** The eyes are shut: the blink sheet. */
  shut: boolean;
};

/** The same cloth so many steps lighter or darker: a collar that catches the light, a knitted edge. */
const stepped = (r: Ramp, by: number): Ramp => r.map((v, i) => (i === 0 ? v : r[Math.max(1, Math.min(4, i + by))]));
/** One colour where a ramp is asked for. What lies on the skin keeps the skin's outline. */
const flat = (v: number, skin?: Ramp): Ramp => [skin ? skin[0] : v, v, v, v, v];
/** The one that was asked for, or the first there is. */
const pick = <T>(table: Record<string, T>, name: string | undefined): T => (name !== undefined && Object.hasOwn(table, name) ? table[name] : Object.values(table)[0]);
/** How light a colour is, 0 to 255 or so. */
const light = (v: number): number => ((v >> 16) * 3 + ((v >> 8) & 255) * 6 + (v & 255)) / 10;
/** How strong a colour is, 0 for a grey. */
const loud = (v: number): number => Math.max(v >> 16, (v >> 8) & 255, v & 255) - Math.min(v >> 16, (v >> 8) & 255, v & 255);
/** How far apart two colours are: near enough what an eye says. */
const apart = (a: number, b: number): number => {
  const [r, g, u] = [(a >> 16) - (b >> 16), ((a >> 8) & 255) - ((b >> 8) & 255), (a & 255) - (b & 255)];
  return Math.sqrt(r * r + 2 * g * g + u * u);
};

/** Hair that is nearly the colour of the skin under it would melt into the face: fair hair steps lighter, dark hair darker. */
function hairFor(hair: Ramp, skin: Ramp): Ramp {
  if (apart(hair[2], skin[2]) > 48) return hair;
  return light(hair[2]) < 110 ? [hair[0], hair[0], hair[1], hair[2], hair[3]] : [hair[0], hair[1], hair[3], hair[4], hair[4]];
}

/** A beard gets less light than the hair on top: a black one would look grey, and a brown one be lost on brown skin. */
const beardFor = (hair: Ramp, skin: Ramp): Ramp => (hair === HAIRS.black || (light(hair[2]) < 100 && apart(hair[3], skin[2]) < 60) ? stepped(hair, -1) : hair);

/**
 * The brow, as one flat ramp: the lightest tone of the hair that still stands off the skin. Never a loud one (the brows of
 * red and dyed hair would glow), and black hair has black brows. Old people with dark skin have pale ones.
 */
function browFor(hair: Ramp, skin: Ramp): Ramp {
  const fair = light(skin[2]) > 140;
  if (loud(hair[2]) < 30 && light(hair[2]) > light(skin[2]) + 25) return flat(light(hair[1]) > light(skin[2]) + 25 ? hair[1] : hair[2]);
  const tones = fair && hair !== HAIRS.black ? [3, 2, 1, 0] : [2, 1, 0];
  const tone = tones.map((t) => hair[t]).find((v) => loud(v) <= 120 && light(v) < light(skin[2]) - (fair ? 45 : 18)) ?? skin[0];
  return flat(tone);
}

/**
 * Bring the top of hair or a hat down to a row. The lines that go are taken from inside the drawing and not off the top, so
 * that the outline keeps its shape; and where the skull would come out from under it, it is covered again.
 */
function fit<T extends Views & { spare?: number }>(drawn: T, highest: number): T {
  const from = drawn.spare ?? 3;
  const low = (a: Art, skull: Art): Art => {
    const over = highest - a.y;
    if (over <= 0) return a;
    const rows = a.rows.filter((_, j) => j < from || j >= from + over);
    const bare = (x: number, j: number): boolean => (skull.rows[highest + j - skull.y]?.[x] ?? ".") !== "." && /[a-z]/i.test(a.rows[over + j]?.[x] ?? "");
    return { y: highest, rows: rows.map((row, j) => [...row].map((ch, x) => (ch === "." && bare(x, j) ? "d" : ch)).join("")) };
  };
  return { ...drawn, down: low(drawn.down, SKULL.down), up: low(drawn.up, SKULL.up), side: low(drawn.side, SKULL.side) };
}

function resolve(look: Look): Kit {
  const g = pick(BODIES, look.build);
  const height = Math.max(-3, Math.min(2, Math.round(look.height || 0)));
  const skin = pick(SKINS, look.skin);
  const hair = hairFor(pick(HAIRS, look.hair.colour), skin);
  // A head with its hair is at most 36% of the figure, so somebody small has flatter hair.
  const style = fit(pick(HAIR, look.hair.style), 4 + (height < 0 ? 1 : 0) + (height < -2 ? 1 : 0));
  const topRamp = pick(CLOTHS, look.top.colour);
  let cut = pick(CUTS, look.top.style);
  const trim = look.top.trim !== undefined ? pick(CLOTHS, look.top.trim) : null;
  const under = look.top.under !== undefined ? pick(CLOTHS, look.top.under) : cut.vest ? CLOTHS.cream : CLOTHS.white;
  const bottom = pick(CLOTHS, look.bottom.colour);
  const wears: Record<string, Ramp> = {};
  let hat: Kit["hat"] = null;
  let held = "";
  for (const e of look.extras ?? []) {
    if (!EXTRAS.includes(e.kind)) continue;
    const usual = (HATS[e.kind] ?? WORN[e.kind] ?? HELD[e.kind])?.colour ?? "black";
    const cloth = CLOTHS[e.colour !== undefined && CLOTH_COLOURS.includes(e.colour) ? e.colour : usual];
    wears[e.kind] = cloth;
    // Somebody tall wears the crown of a hat lower, or it would leave the paper.
    if (HATS[e.kind]) hat = { ...fit(HATS[e.kind], 2 + height), cloth, band: CLOTHS[HATS[e.kind].trim] };
    if (HELD[e.kind]) held = held || e.kind;
  }
  // Boots come in the colour of the shoes unless they have their own, and then that is what is on the feet.
  const bootsOwn = look.extras?.find((e) => e.kind === "boots")?.colour;
  // A belt only shows when the top is tucked into it, and an apron ties over one that is.
  if ((wears.belt || wears.halfapron || wears.bistro) && cut.hem < 3) cut = { ...cut, hem: 0 };
  const face = look.face && BEARDS.includes(look.face) ? (look.face as keyof typeof BEARD) : "";
  const bearded = face !== "" && face !== "stubble";
  const sleeve = cut.vest ? under : topRamp;
  // On a yoke the trim is the shoulders, and the edges stay the cloth's own.
  const edging = has(cut, "yoke") ? null : trim;
  return {
    g,
    height,
    stance: look.stance && STANCES.includes(look.stance) && look.stance !== "hold" ? look.stance : "easy",
    skin,
    cheek: flat(CHEEK[look.skin] ?? CHEEK.light, skin),
    mouth: flat(MOUTH[look.skin] ?? MOUTH.light, skin),
    stubble: flat(STUBBLE[look.skin] ?? skin[1], skin),
    hair,
    hair2: look.hair.second !== undefined ? hairFor(pick(HAIRS, look.hair.second), skin) : hair,
    style,
    // A ribbon in the colour of the clothes, or a pink one when that would be lost in the hair or glare out of it.
    tie: wears.tie ?? (apart(topRamp[2], hair[2]) > 110 && light(topRamp[2]) < 190 ? topRamp : CLOTHS.pink),
    beard: beardFor(look.faceColour !== undefined ? hairFor(pick(HAIRS, look.faceColour), skin) : hair, skin),
    brow: browFor(hair, skin),
    face,
    top: topRamp,
    under,
    trim,
    // A collar catches the light, but not under a beard.
    collar: cut.neck === "hood" ? (cut.front === "open" ? under : topRamp) : edging ?? stepped(topRamp, bearded ? 0 : NECKS[cut.neck].lighter),
    edge: edging ?? topRamp,
    rib: edging ?? stepped(topRamp, -2),
    sleeve,
    fore: cut.sleeve > 7 ? sleeve : skin,
    cuff: (cut.vest ? null : edging) ?? stepped(sleeve, cut.cuff === "turned" ? 1 : -1),
    cut,
    bottom,
    bottomName: BOTTOM_STYLES.includes(look.bottom.style) ? look.bottom.style : BOTTOM_STYLES[0],
    shoes: pick(CLOTHS, bootsOwn ?? look.shoes),
    hat,
    held,
    grip: held ? HELD[held].how : "",
    wears,
    shut: false,
  };
}

function wear(c: Cell, K: Kit, p: Pose, when: "behind" | "under" | "over" | "head"): void {
  for (const kind of Object.keys(K.wears)) WORN[kind]?.[when]?.(c, K, p, K.wears[kind]);
}

function drawCell(K: Kit, facing: SpriteFacing, frame: number): Cell {
  const c = new Cell();
  const p = poseOf(K, facing, frame);
  const oy = p.S - 17;
  const sway = p.step === 1 ? -1 : p.step === 3 ? (facing === "side" ? -1 : 1) : 0;
  wear(c, K, p, "behind");
  if (facing === "side") {
    const ahead = p.step === 1;
    if (p.step === 1 || p.step === 3) armSide(c, K, p, ahead ? "fore" : "aft", true);
    const legs = legsSide(c, K, p);
    bottomSide(c, K, p, legs);
    c.row(10, 13, p.S - 1, K.skin, 1);
    c.put(10, p.S - 1, K.skin, 2);
    topSide(c, K, p, legs);
    wear(c, K, p, "under");
    if (K.held) holdSide(c, K, p);
    else armSide(c, K, p, p.step === 1 ? "aft" : p.step === 3 ? "fore" : p.step === 0 && SWINGS[K.stance] ? K.stance : "easy", false);
    woven(c, K, p);
    wear(c, K, p, "over");
  } else {
    legsFront(c, K, p);
    bottomFront(c, K, p);
    c.row(10, 13, p.S - 1, K.skin, 1);
    topFront(c, K, p);
    wear(c, K, p, "under");
    armsFront(c, K, p);
    woven(c, K, p);
    wear(c, K, p, "over");
    if (facing === "up" && K.grip !== "raised") holdFront(c, K, p);
  }
  drawHead(c, K, oy, facing, sway);
  if (K.cut.neck === "up" && facing !== "up") neckline(c, K, p);
  wear(c, K, p, "head");
  // From the front it is held in front of long hair and beards; from behind only what is raised is beside the hair.
  if (facing === "down" || (facing === "up" && K.grip === "raised")) holdFront(c, K, p);
  return c;
}

/**
 * 3 rows (down, up, side) of 6 frames. A name it does not know falls back to the first of its list.
 *
 * With `blink`, the same 18 cells in the same order and at the same size with the eyes shut (the back view, which has no
 * eyes, is the same): a page shows a blink by putting one of these cells up for a moment in place of the open one.
 */
export function drawSheet(look: Look, { blink = false }: { blink?: boolean } = {}): { w: number; h: number; data: Uint8ClampedArray } {
  const K: Kit = { ...resolve(look), shut: blink === true };
  const w = SPRITE_W * SPRITE_FRAMES;
  const h = SPRITE_H * SPRITE_FACINGS.length;
  const data = new Uint8ClampedArray(w * h * 4);
  SPRITE_FACINGS.forEach((facing, row) => {
    for (let frame = 0; frame < SPRITE_FRAMES; frame++) {
      const c = drawCell(K, facing, frame);
      for (let y = 0; y < SPRITE_H; y++)
        for (let x = 0; x < SPRITE_W; x++) {
          const r = c.at(x, y);
          let v = -1;
          if (r) v = r[c.tone[y * SPRITE_W + x]];
          else {
            // Empty, next to something drawn: that thing's own dark, or the darker of two.
            let best = 999;
            for (const n of [c.at(x, y - 1), c.at(x, y + 1), c.at(x - 1, y), c.at(x + 1, y)])
              if (n && light(n[0]) < best) {
                best = light(n[0]);
                v = n[0];
              }
          }
          if (v < 0) continue;
          const i = ((row * SPRITE_H + y) * w + frame * SPRITE_W + x) * 4;
          data[i] = v >> 16;
          data[i + 1] = (v >> 8) & 255;
          data[i + 2] = v & 255;
          data[i + 3] = 255;
        }
    }
  });
  return { w, h, data };
}

// ---------------------------------------------------------------------------------------------------------------
// Looks for people who have none
// ---------------------------------------------------------------------------------------------------------------

/** Dice that always fall the same way for the same seed: each throw is 0 to just under 1. */
function dice(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Weighted lists: "crop:4 quiff:3 fade" gives crop four chances, quiff three, fade one. */
type Bag = readonly (readonly [name: string, chances: number])[];
const bag = (list: string): Bag => list.split(" ").map((w) => [w.split(":")[0], Number(w.split(":")[1] ?? 1)] as const);
function draw(from: Bag, roll: number, not: readonly string[] = []): string {
  const left = from.filter(([name]) => !not.includes(name));
  let n = roll * left.reduce((sum, [, chances]) => sum + chances, 0);
  for (const [name, chances] of left) if ((n -= chances) < 0) return name;
  return left[left.length - 1][0];
}

/** Clothes of about this hue, the likeliest first; every list ends where the next one begins. */
const HUES: readonly (readonly [until: number, cloths: Bag])[] = [
  [14, bag("red:3 coral:3 burgundy:2")], [36, bag("terracotta:5 orange:2")], [54, bag("mustard:5 yellow:2")], [78, bag("olive:2 moss:3 mustard:1")],
  [150, bag("green:4 moss:2 bottle:3")], [178, bag("teal:4 bottle:2 aqua:1")], [198, bag("aqua:3 teal:3")], [216, bag("sky:4 denim:2")], [246, bag("blue:4 navy:2 denim:2")],
  [270, bag("violet:4 lilac:3")], [296, bag("lilac:3 plum:3 violet:2")], [326, bag("magenta:3 mauve:3 plum:1")], [346, bag("pink:3 magenta:1 blush:2")], [361, bag("red:3 burgundy:2 coral:2")],
];

/** What suits three sorts of people: hair, builds and clothes that go together. Only lists; anybody can be dressed as anything by hand. */
const SORTS = [
  {
    build: bag("average:4 athletic:4 slim:4 broad:4 stout:2 heavy:2"),
    hair: bag("crop:4 sidepart:4 quiff:4 tousled:4 fade:4 slick:2 buzz:3 curls:2 shag:3 manbun:2 undercut:2 cropcurls:2 bald:2 long:1"),
    coiled: bag("fade:5 buzz:4 cropcurls:4 afro:3 locs:4 coils:2 braids:2 bald:2 crop:1 puff:1 mohawk:1"),
    top: bag("tee:4 shirt:4 rolled:4 jumper:3 hoodie:3 jacket:3 bomber:3 banded:2 blazer:2 cardigan:2 waistcoat:2 turtleneck:2 gilet:2 coat:1 greatcoat:1 peacoat:1 duster:1 stormcoat:1 hooded:1 ziptop:1 track:1 patterned:1 tank:1"),
    bottom: bag("trousers:6 jeans:6 shorts:2"),
    face: bag("stubble:5 beard:4 goatee:2 moustache:2 fullbeard:2 handlebar:1"), bearded: 0.55,
    worn: bag("satchel:2 backpack:2 belt:3 scarf:2 camera:1 necktie:1"), hat: bag("beanie:3 baseballcap:3 shades:3 flatcap:2 cap:2 headphones:2 cowboyhat"),
  },
  {
    build: bag("average:4 slim:4 curvy:6 athletic:2 stout:2 heavy:1"),
    hair: bag("bob:4 fringe:3 long:4 waves:5 ponytail:4 plait:3 bun:4 updo:1 pixie:3 curls:4 shag:2 sidepart:1"),
    coiled: bag("afro:4 coils:4 puff:5 braids:5 locs:3 cropcurls:3 bun:1 waves:1 bob:1"),
    top: bag("dress:4 sundress:4 jumper:3 cardigan:3 banded:2 tunic:2 tee:2 shirt:2 rolled:2 turtleneck:2 jacket:2 blazer:2 duster:2 longcardigan:2 coat:1 peacoat:1 tank:1 hoodie:1 patterned:1"),
    bottom: bag("jeans:5 trousers:4 skirt:4 midi:4 shorts:2"),
    face: bag("stubble"), bearded: 0,
    worn: bag("satchel:2 tote:3 earrings:5 necklace:4 scarf:2 backpack:1"), hat: bag("sunhat:3 headband:3 shades:3 flower:4 beanie:2 baseballcap headphones"),
  },
  {
    build: bag("slim:4 average:5 athletic:2 curvy:2 broad:1 heavy:1"),
    hair: bag("undercut:4 pixie:3 shag:4 mohawk:2 bob:2 tousled:3 curls:2 crop:1"),
    coiled: bag("mohawk:2 afro:3 locs:3 cropcurls:3 coils:2 undercut:1"),
    top: bag("hoodie:4 bomber:4 jacket:3 tee:3 hooded:2 ziptop:2 jumper:2 banded:2 patterned:2 track:2 turtleneck:2 gilet:2 cardigan:2 duster:1"),
    bottom: bag("jeans:5 trousers:4 shorts:3 skirt:1"),
    face: bag("stubble"), bearded: 0.1,
    worn: bag("backpack:3 earrings:3 satchel:2 necklace:2 scarf:2"), hat: bag("beanie:4 shades:3 headphones:3 baseballcap:2 cap"),
  },
];
const HAIR_FOR = {
  light: bag("brown:4 chestnut:4 sandy:3 blonde:4 auburn:3 copper:3 black:2 espresso:2 platinum:1"),
  olive: bag("black:5 espresso:5 brown:3 chestnut:2"),
  dark: bag("black:6 espresso:5 brown:1"),
};
const DYES = bag("pink:2 blue cyan:2 violet:2 platinum copper");
/** Hair that a hat would crush; it takes only what sits on or beside it. */
const TALL = ["afro", "puff", "bun", "updo", "mohawk", "manbun", "curls", "coils"];

/** Nothing is worn under these but tights. */
const DRESSES = ["dress", "sundress"];
/** What has a second colour sewn in: always, or about every other time. */
const TRIMMED = ["banded", "waistcoat", "peacoat"];
const TRIMMABLE = ["jumper", "cardigan", "bomber", "gilet", "track", "patterned", "ziptop", "tunic", "dress", "sundress"];

/** A stable, pleasant look for anyone who has none, from an id and (if any) their colour on the site (a hue, 0-360). */
export function lookFromSeed(seed: string, hue?: number | null): Look {
  const roll = dice(seed);
  // every throw is made every time, in the same order, so one choice never changes another
  const r = Array.from({ length: 34 }, () => roll());
  const s = SORTS[r[0] < 0.46 ? 0 : r[0] < 0.92 ? 1 : 2];
  const skin = draw(bag("light:4 pale:3 fair:4 olive:4 tan:4 brown:4 deep:3 ebony:2"), r[1]);
  const kin = ["brown", "deep", "ebony"].includes(skin) ? "dark" : ["olive", "tan"].includes(skin) ? "olive" : "light";
  const old = r[2] < 0.16;
  const build = draw(s.build, r[3]);

  let style = draw(kin === "dark" || (kin === "olive" && r[6] < 0.2) ? s.coiled : s.hair, r[7]);
  if (old && s === SORTS[0] && r[8] < 0.4) style = r[8] < 0.22 ? "horseshoe" : "wisps";
  const dyed = !old && r[9] < (s === SORTS[2] ? 0.5 : 0.07);
  const colour = old ? (r[10] < 0.5 ? "grey" : "silver") : dyed ? draw(DYES, r[10]) : draw(HAIR_FOR[kin], r[10]);
  const second = old || TALL.includes(style) ? undefined : r[11] < 0.08 ? "grey" : r[11] > 0.93 ? draw(DYES, r[12], [colour]) : undefined;

  const about = typeof hue === "number" && Number.isFinite(hue) ? ((hue % 360) + 360) % 360 : r[13] * 360;
  const own = draw(HUES.find(([until]) => about < until)![1], r[14]);
  const top = draw(s.top, r[15]);
  const cut = CUTS[top];
  const dress = DRESSES.includes(top);
  const shows = cut.vest || cut.front === "open" || ["lapel", "hood"].includes(cut.neck);
  // Their own colour is mostly the coat's. Now and then it is what they wear under a plain one.
  const inside = (cut.vest || cut.front === "open") && r[33] < 0.3;
  const main = inside ? draw(bag("denim:3 charcoal:3 navy:2 stone:2 khaki:2 brown:2 black"), r[17], [own]) : own;
  const under = inside ? own : shows ? draw(bag("white:4 cream:4 stone:2 charcoal:2 navy:2 grey black"), r[17], [main]) : undefined;
  const trim = TRIMMED.includes(top) || (TRIMMABLE.includes(top) && r[19] < 0.55) ? draw(bag("cream:5 mustard:4 white:3 navy:2 brown coral"), r[18], [main]) : undefined;

  // Shorts under a long coat look like nothing under a long coat, and on somebody slim like a schoolboy's.
  const below = dress ? "skirt" : draw(s.bottom, r[20], cut.hem > 4 || build === "slim" ? ["shorts"] : []);
  const skirt = ["skirt", "midi"].includes(below);
  const dark = light(CLOTHS[main][2]) < 95;
  const cloths = below === "jeans" ? bag("denim:6 navy:3 black:2 blue") : dark ? bag("khaki:4 stone:3 denim:3 grey:2 brown:2 tan") : bag("navy:4 charcoal:4 denim:3 brown:3 black:2 plum khaki");
  const bottom = { style: below, colour: dress ? main : draw(cloths, r[21], [main]) };
  const shoes = draw(bag("brown:4 white:4 black:3 leather:3 tan:2 navy red"), r[22], [bottom.colour]);

  const extras: { kind: string; colour?: string }[] = [];
  const plain = draw(bag("cream:3 mustard:3 navy:2 charcoal:2 red:2 brown:2 teal"), r[28], [main]);
  if (below === "skirt" && r[5] < 0.4 && top !== "sundress") extras.push({ kind: "tights", colour: draw(bag("black:2 charcoal:2 plum"), r[21], [main]) });
  if (r[23] < 0.14) extras.push({ kind: "grin" });
  if (r[24] < 0.18) extras.push({ kind: "blush" });
  else if (r[24] < 0.28 && kin === "light") extras.push({ kind: "freckles" });
  if (s === SORTS[1] && r[24] > 0.82) extras.push({ kind: "lipstick" });
  if (s === SORTS[1] && !old && skin !== "ebony" && r[32] < 0.45) extras.push({ kind: "lashes" });
  const glasses = r[25] < (old ? 0.45 : 0.18);
  if (glasses) extras.push({ kind: "glasses" });
  if (r[26] < 0.24 && style !== "bald") {
    const kind = draw(s.hat, r[27], glasses ? ["shades"] : []);
    if (!TALL.includes(style) || ["flower", "headphones", "shades"].includes(kind)) extras.push({ kind, colour: ["flower", "cowboyhat", "shades"].includes(kind) ? undefined : plain });
  }
  const holds = r[31] < 0.13;
  if (holds) extras.push({ kind: draw(bag("drink:3 icecream:2 book:2 paper:2 bag:2 cards parcel"), r[31] / 0.13) });
  if (r[29] < 0.34) {
    const unfit = [
      ...(cut.hem > 2 || cut.vest || has(cut, "rib") || (cut.front && cut.front !== "buttons") ? ["belt"] : []),
      ...(cut.neck === "vest" || cut.neck === "lapel" || (cut.neck === "collar" && cut.front === "buttons") ? [] : ["necktie"]),
      ...(cut.sleeve > 6 ? [] : ["scarf"]),
      ...(holds ? ["tote", "satchel", "camera"] : []),
    ];
    const kind = draw(s.worn, r[30], unfit);
    extras.push({ kind, colour: ["earrings", "necklace", "camera", "belt"].includes(kind) ? undefined : plain });
  }
  if (r[5] > 0.9 && !skirt && below !== "shorts") extras.push({ kind: "boots" });

  const stance = holds ? "hold" : draw(skirt ? bag("easy:4 hip:3 clasped:2 folded akimbo") : bag("easy:5 pockets:3 hip:2 folded:2 clasped akimbo"), r[16]);
  const face = r[12] < s.bearded ? draw(old ? bag("beard:3 walrus:2 fullbeard:3 goatee:2 moustache:1") : s.face, r[8]) : undefined;
  // Nobody is dealt a really small figure: in a dress or in shorts it could be taken for a child, and nobody here is one.
  const tall = Number(draw(bag("-1:3 0:4 1:3 2"), r[4])) + (build === "stout" ? -1 : build === "broad" && r[5] < 0.5 ? 1 : 0);
  const height = Math.max(-1, Math.min(2, tall));
  return {
    build, height, stance, skin, hair: { style, colour, ...(second ? { second } : {}) }, ...(face ? { face } : {}),
    top: { style: top, colour: main, ...(under ? { under } : {}), ...(trim ? { trim } : {}) }, bottom, shoes, ...(extras.length ? { extras } : {}),
  };
}

/**
 * Eighteen people a visitor can be, so that most find somebody like them. They are seen from behind all day, so every one
 * has hair or a coat worth following. The first four ids are kept on people's devices: they stay, and stay first.
 */
export const VISITOR_LOOKS: readonly { id: string; look: Look }[] = [
  { id: "coral", look: {
    build: "curvy", stance: "hip", skin: "light", hair: { style: "long", colour: "chestnut" },
    top: { style: "duster", colour: "coral", under: "cream" }, bottom: { style: "jeans", colour: "denim" }, shoes: "white",
    extras: [{ kind: "lashes" }],
  } },
  { id: "teal", look: {
    build: "athletic", height: 1, stance: "pockets", skin: "tan", hair: { style: "tousled", colour: "black" }, face: "stubble",
    top: { style: "bomber", colour: "teal", under: "white", trim: "cream" }, bottom: { style: "jeans", colour: "indigo" }, shoes: "white",
  } },
  { id: "violet", look: {
    build: "slim", height: 1, stance: "easy", skin: "deep", hair: { style: "braids", colour: "black" },
    top: { style: "blazer", colour: "violet", under: "white" }, bottom: { style: "trousers", colour: "cream" }, shoes: "white",
    extras: [{ kind: "earrings" }, { kind: "lashes" }],
  } },
  { id: "amber", look: {
    build: "broad", stance: "easy", skin: "fair", hair: { style: "tousled", colour: "copper" }, face: "beard",
    top: { style: "jumper", colour: "mustard", trim: "cream" }, bottom: { style: "trousers", colour: "brown" }, shoes: "leather",
    extras: [{ kind: "satchel" }],
  } },
  { id: "sky", look: {
    build: "curvy", stance: "hip", skin: "pale", hair: { style: "plait", colour: "blonde" },
    top: { style: "sundress", colour: "sky", trim: "white" }, bottom: { style: "skirt", colour: "sky" }, shoes: "tan",
    extras: [{ kind: "flower", colour: "pink" }, { kind: "lipstick" }, { kind: "lashes" }],
  } },
  { id: "cobalt", look: {
    build: "average", height: 1, stance: "pockets", skin: "light", hair: { style: "sidepart", colour: "black" },
    top: { style: "banded", colour: "blue", trim: "cream" }, bottom: { style: "trousers", colour: "khaki" }, shoes: "white",
  } },
  { id: "denim", look: {
    build: "curvy", stance: "hip", skin: "ebony", hair: { style: "afro", colour: "espresso" },
    top: { style: "jacket", colour: "denim", under: "white" }, bottom: { style: "trousers", colour: "mustard" }, shoes: "white",
    extras: [{ kind: "earrings" }],
  } },
  { id: "clay", look: {
    build: "broad", stance: "folded", skin: "deep", hair: { style: "bald", colour: "black" }, face: "beard",
    top: { style: "jumper", colour: "cream" }, bottom: { style: "jeans", colour: "indigo" }, shoes: "leather",
  } },
  { id: "jade", look: {
    build: "average", height: -1, stance: "clasped", skin: "olive", hair: { style: "bun", colour: "black" },
    top: { style: "coat", colour: "plum", under: "cream" }, bottom: { style: "trousers", colour: "charcoal" }, shoes: "brown",
    extras: [{ kind: "hijab", colour: "aqua" }, { kind: "lashes" }],
  } },
  { id: "fern", look: {
    build: "heavy", stance: "hip", skin: "pale", hair: { style: "tousled", colour: "brown" }, face: "stubble",
    top: { style: "hoodie", colour: "bottle" }, bottom: { style: "jeans", colour: "denim" }, shoes: "white",
    extras: [{ kind: "glasses", colour: "black" }],
  } },
  { id: "cherry", look: {
    build: "slim", stance: "hip", skin: "olive", hair: { style: "fringe", colour: "black" },
    top: { style: "dress", colour: "red", trim: "white" }, bottom: { style: "skirt", colour: "red" }, shoes: "black",
    extras: [{ kind: "lipstick" }, { kind: "lashes" }, { kind: "tights", colour: "black" }],
  } },
  { id: "moss", look: {
    build: "average", stance: "easy", skin: "brown", hair: { style: "locs", colour: "espresso", second: "copper" }, face: "goatee",
    top: { style: "stormcoat", colour: "moss", under: "cream" }, bottom: { style: "trousers", colour: "khaki" }, shoes: "leather",
    extras: [{ kind: "boots" }],
  } },
  { id: "pearl", look: {
    build: "curvy", height: -1, stance: "akimbo", skin: "tan", hair: { style: "bob", colour: "silver" },
    top: { style: "longcardigan", colour: "magenta", under: "cream" }, bottom: { style: "trousers", colour: "navy" }, shoes: "white",
    extras: [{ kind: "glasses", colour: "red" }, { kind: "lashes" }],
  } },
  { id: "navy", look: {
    build: "average", stance: "pockets", skin: "tan", hair: { style: "sidepart", colour: "silver" }, face: "moustache",
    top: { style: "blazer", colour: "navy", under: "white" }, bottom: { style: "trousers", colour: "stone" }, shoes: "brown",
    extras: [{ kind: "glasses", colour: "black" }],
  } },
  { id: "mint", look: {
    build: "athletic", height: 1, stance: "hip", skin: "brown", hair: { style: "puff", colour: "black" },
    top: { style: "tank", colour: "aqua" }, bottom: { style: "trousers", colour: "black" }, shoes: "white",
    extras: [{ kind: "tie", colour: "coral" }, { kind: "grin" }, { kind: "lashes" }],
  } },
  { id: "wheat", look: {
    build: "athletic", height: 1, stance: "easy", skin: "tan", hair: { style: "crop", colour: "espresso" }, face: "goatee",
    top: { style: "tee", colour: "white" }, bottom: { style: "shorts", colour: "khaki" }, shoes: "white",
    extras: [{ kind: "backpack", colour: "terracotta" }],
  } },
  { id: "lilac", look: {
    build: "stout", stance: "clasped", skin: "light", hair: { style: "cropcurls", colour: "silver" },
    top: { style: "cardigan", colour: "lilac", under: "white" }, bottom: { style: "midi", colour: "plum" }, shoes: "brown",
    extras: [{ kind: "earrings" }, { kind: "blush" }],
  } },
  { id: "ink", look: {
    build: "slim", stance: "folded", skin: "fair", hair: { style: "undercut", colour: "pink", second: "espresso" },
    top: { style: "jacket", colour: "black", under: "white" }, bottom: { style: "jeans", colour: "charcoal" }, shoes: "red",
    extras: [{ kind: "boots" }],
  } },
];
