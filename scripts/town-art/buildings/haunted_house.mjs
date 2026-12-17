/** The haunted house: no two storeys agree on which way is up, and after dark the top one looks back at you. */
import { LIGHT, P } from "../palette.mjs";
import { M, Toy, board, boards, both, darker, done, door, gable, gableLine, lathe, litBy, pane, plot, put, scales, slates, tonesOf, tufts, under, wall } from "./kit.mjs";

const { abs, floor, round } = Math;

const BONE = M.stone;
const PAINT = darker(M.lilac); // what is left of it, on the window frames
const ROOF = { tones: [P.plum1, P.plum2, P.plum2, P.plum3, P.plum4, P.pinkP] };
const SLATE = slates(ROOF, { w: 7, h: 5 });
const PLUM = { tones: [P.plum2, P.plum2, P.plum3, P.plum4, P.plum4, P.lilacP] };
const OLD_GREEN = { tones: [P.ink, P.leaf0, P.g0, P.leaf1, P.leaf2, P.leaf3] }; // the last coat of paint, on the door
const DARK = "#2f2046"; // what stands between us and the light

// ---------------------------------------------------------------------------------------------------------------------
// Falling over
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Stands a toy on `t` as if it had begun to fall over: its top pushed `over` pixels to the right (or the left), its right
 * end let down by `sag`. Whole rows and columns move, never single pixels, so every line in it stays a clean line.
 */
function standing(t, toy, x, y, { over = 0, sag = 0, ...more } = {}) {
  const [pad, drop] = [abs(over) + 1, abs(sag) + 1];
  const out = new Toy(toy.w + pad * 2, toy.h + drop * 2);
  const to = (i, j) => [i + pad + round(over * (1 - (j + 0.5) / toy.h)), j + drop + round(sag * ((i + round(over * (1 - (j + 0.5) / toy.h))) / toy.w - 0.5))];
  for (let j = 0; j < toy.h; j++)
    for (let i = 0; i < toy.w; i++) {
      if (toy.day.opaque(i, j)) out.day.set(...to(i, j), toy.day.get(i, j));
      if (toy.lit.opaque(i, j)) out.lit.set(...to(i, j), toy.lit.get(i, j));
    }
  for (const [i, j, ...how] of toy.glows) out.glows.push([...to(i, j), ...how]);
  return put(t, out, x - pad, y - drop, more);
}

// ---------------------------------------------------------------------------------------------------------------------
// The face
// ---------------------------------------------------------------------------------------------------------------------

/**
 * One of the two top windows. By day it is a window. After dark there is a light on behind it, the top of it stays dark
 * along a slant, and something turns round (`side` 1: the right one).
 */
function eye(t, x, y, side) {
  const F = tonesOf(BONE);
  const [w, h] = [13, 12];
  const brow = (i) => floor((side > 0 ? w - 1 - i : i) * 0.34 + 1); // falls toward the nose
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const [a, b] = [x + i, y + j];
      const rim = i === 0 || j === 0 || i === w - 1 || j === h - 1;
      t.set(a, b, rim ? F[i === 0 || j === 0 ? 3 : 2] : i === 6 || j === 6 ? F[2] : j < 6 && (i + j) % 11 < 2 ? P.leaf2 : P.g0);
      if (rim) continue;
      if (j > brow(i) + 2) t.beam(a, b, j > h - 5 && j < h - 2 ? LIGHT.green.hot : LIGHT.green.core, "green", 4);
      else t.glow(a, b, DARK);
    }
  for (let i = side > 0 ? -3 : 0; i < w + (side > 0 ? 0 : 3); i++) for (let k = -1; k < 3; k++) t.glow(x + i, y + brow(i) + k, DARK);
  const px = x + 6 + (side > 0 ? -2 : 1);
  for (let j = 0; j < 5; j++) for (let i = 0; i < 4; i++) if ((i > 0 && i < 3) || (j > 0 && j < 4)) t.glow(px + i, y + 5 + j, P.ink);
  t.glow(px + 1, y + 6, P.white);
}

/** A balcony that has sagged into a grin, and lost some of its teeth. */
function grin(t, x, y, w) {
  const B = tonesOf(darker(BONE));
  const sag = (i) => round(3.4 * (1 - ((i + 0.5 - w / 2) / (w / 2)) * ((i + 0.5 - w / 2) / (w / 2))));
  for (let i = 0; i < w; i++) {
    const top = y + sag(i);
    for (let j = 2; j < 8; j++) t.set(x + i, top + j, j < 4 ? P.plum1 : P.plum2).beam(x + i, top + j, j < 5 ? LIGHT.green.core : LIGHT.green.hot, "green", 3);
    const n = floor((i - 1) / 4);
    const tall = [8, 8, 0, 8, 4, 8, 8, 8][n] ?? 8; // a whole one, a gap, a stump
    if ((i - 1) % 4 < 3 && i > 0 && i < w - 1) for (let j = 8 - tall; j < 8; j++) if (j > 1) t.set(x + i, top + j, B[(i - 1) % 4 === 0 ? 4 : (i - 1) % 4 === 1 ? 3 : 2]).glow(x + i, top + j, DARK);
    t.set(x + i, top, B[4]).set(x + i, top + 1, B[2]);
    t.set(x + i, top + 8, B[4]).set(x + i, top + 9, B[2]).set(x + i, top + 10, B[1]);
  }
  for (const i of [0, w - 2]) for (let j = -2; j < 9; j++) t.set(x + i, y + sag(i) + j, B[j < 0 ? 5 : 4]).set(x + i + 1, y + sag(i) + j, B[2]);
}

/** It turns whichever way it likes. */
const BAT = ["O...........O", "oO..O...O..Oo", "ooOOoOOOoOOoo", "ooooeoooeoooo", ".oo.ooooo.oo.", ".o...ooo...o."];

/** A shutter by its last hinge. (x, y) is the hinge. */
function loose(t, x, y) {
  const C = tonesOf(M.leaf);
  for (let j = 0; j < 17; j++)
    for (let i = 0; i < 7; i++) {
      const rim = i === 0 || j === 0 || j === 8 ? 3 : i === 6 || j === 16 ? 1 : 0;
      t.set(x + i + floor((j + 1) / 4), y + j, C[rim || (j % 2 ? 2 : 1)]);
    }
}

/** In the turret, after dark: somebody who is glad you came. By day it is an empty room. */
function guest(s) {
  both(s, 0, 0, s.w, s.h, [P.g0, "#496451"]);
  ["......", ".ww..w", "wwww.w", "wkwkww", "wwwwww", "wkkww.", "wwwww.", "wwwww.", "wwwww.", "w.w.w."].forEach((row, j) =>
    [...row].forEach((ch, i) => ch !== "." && s.glow(i, j, ch === "k" ? P.ink : LIGHT.green.hot)));
}

/** What was the coal hole. She sells the tickets. By day all there is to see of her is two eyes and a ticket. */
function hatch(t, x, y) {
  const I = tonesOf(M.steel);
  t.rect(x, y + 4, 12, 13, I[1]).vline(x, y + 4, 13, I[2]);
  for (let j = 0; j < 9; j++) for (let i = 0; i < 8; i++) t.set(x + 2 + i, y + 6 + j, P.plum1).beam(x + 2 + i, y + 6 + j, j < 4 ? LIGHT.green.core : LIGHT.green.hot, "green", 4);
  // the flap, propped up over it
  for (let j = 0; j < 4; j++) t.hline(x - 1 - (j >> 1), y + j, 14 + (j >> 1) * 2, I[j === 3 ? 1 : j === 0 ? 4 : 3]);
  const W = tonesOf(M.timber);
  t.hline(x - 1, y + 15, 14, W[4]).hline(x - 1, y + 16, 14, W[2]);
  t.stamp(x + 2, y + 6, [
    "k....k..",
    "kk..kk..",
    "kkkkkk..",
    "kekkek..",
    "kekkek.k",
    "kkkkkk.k",
    ".pppppkk",
    ".prrrpk.",
    ".pppppk.",
  ], { k: [P.ink, P.ink], e: [P.yellow, LIGHT.green.hot], p: [P.pinkL, P.pinkL], r: [P.berry, P.berry] });
}

/** Railings, each with its own opinion. */
function railings(t, xs, base) {
  for (const [x, lean, h] of xs) {
    for (let j = 0; j < h; j++) t.set(x + round((lean * j) / h), base - j, P.slate2).set(x + 1 + round((lean * j) / h), base - j, P.slate1);
    t.set(x + lean, base - h, P.slate4).set(x + lean, base - h - 1, P.slate4);
  }
  const [a, z] = [xs[0][0], xs[xs.length - 1][0]];
  t.hline(a - 1, base - 8, z - a + 4, P.slate3).hline(a - 1, base - 2, z - a + 4, P.slate2);
}

/** Somebody who asked for his money back. He leans too. */
function headstone(t, x, base) {
  const S = tonesOf(BONE);
  for (let j = 0; j < 14; j++)
    for (let i = 0; i < 9; i++) {
      if (j < 3 && abs(i - 4) > [2, 3, 3][j]) continue;
      t.set(x + i + round((13 - j) * 0.16), base - 13 + j, S[i === 0 || j === 0 ? 4 : i > 6 ? 2 : 3]);
    }
  t.stamp(x + 2, base - 9, [".o.o.", "ooooo", ".ooo.", "..o.."], { o: P.stone0 });
}

/** In the round glass of the door. She has been here longest. */
const spider = (s) => {
  both(s, 0, 0, s.w, s.h, [P.sea1, LIGHT.green.core]);
  both(s, 7, 0, 1, 6, [P.slate4, DARK]);
  s.stamp(4, 5, ["o..o..o", ".ooooo.", "o.ooo.o", ".ooooo.", "o..o..o"], { o: [P.ink, P.ink] });
};

/** Where a board has come off, and what moved in. */
function gap(t, x, y) {
  t.rect(x, y, 10, 4, P.plum1).hline(x, y, 10, P.ink);
  for (const i of [2, 6]) t.glow(x + i, y + 1, LIGHT.green.core).glow(x + i + 1, y + 1, LIGHT.green.core).glow(x + i, y + 2, LIGHT.green.core).glow(x + i + 1, y + 2, P.ink);
  const W = tonesOf(PLUM);
  for (let i = 0; i < 11; i++) for (let k = 0; k < 4; k++) t.set(x + 1 + i, y + 5 + k + round(i * 0.5), W[k === 0 ? 4 : k === 3 ? 1 : 2]);
}

/** The longest name in the street on the thinnest house: at both ends the board gives it the inside edge of its frame. */
function wide(t, { x, y, w, h, ink }, face, night) {
  for (const a of [x - 1, x + w]) for (let j = 0; j < h; j++) t.set(a, y + j, face).glow(a, y + j, night);
  return { x: x - 1, y, w: w + 2, h, ink };
}

export const BUILDINGS = {
  haunted_house() {
    const b = plot(5, 4, { rise: 48 });
    // the ground floor leans left
    const ground = new Toy(52, 46);
    wall(ground, { x: 2, y: 0, w: 48, h: 46, m: boards(PLUM), bow: 0, plinth: M.stone });
    standing(b, ground, 14, 65, { over: -5, line: false, shadow: null });
    // the next one is only there to hold up the top
    const neck = new Toy(32, 14);
    wall(neck, { x: 1, y: 0, w: 30, h: 14, m: boards(darker(PLUM)), bow: 0, plinth: null });
    standing(b, neck, 26, 48, { line: false, shadow: null });
    // the turret leans further left, over nothing
    const tower = new Toy(28, 56);
    lathe(tower, 22, 41, [[0, 7], [4, 6], [8, 3.4], [12, 1]], BONE, { lean: -9 }); // its foot is in the wall of the house
    lathe(tower, 13, 23, [[0, 7], [18, 7]], boards(PLUM), { straight: true });
    pane(tower, { x: 9, y: 28, w: 8, h: 12, shape: "arch", thick: 1, frame: PAINT, sill: null, light: "green", reach: 3, inside: guest, glare: false });
    lathe(tower, 13, 3, [[0, 0.6], [7, 2], [15, 5.5], [18, 7], [20, 10.5], [21, 10.5]], (u, v) => (v > 14 && v < 17.4 ? M.leaf : scales(ROOF)));
    standing(b, tower, 5, 1, { over: -5 });
    // the top storey leans right
    const head = new Toy(52, 46);
    const line = { x: 1, w: 50, peak: 7, drop: 17, shape: 0.3 };
    wall(head, { x: 5, y: 6, w: 42, h: 39, m: boards(M.violet), bow: 0, belly: 0, plinth: null, top: gableLine(line) });
    under(head, 5, 42, (x) => gableLine(line)(x) + 4, 3, { deep: 0 });
    eye(head, 9, 19, -1);
    eye(head, 30, 19, 1);
    gable(head, { ...line, deep: 6, m: SLATE, trim: BONE, trimH: 4 });
    loose(head, 44, 20);
    for (let j = 0; j < 4; j++) for (let i = -((j + 1) >> 1); i <= (j + 1) >> 1; i++) head.glow(26 + i, 29 + j, DARK); // by day there is no nose
    grin(head, 11, 33, 30);
    standing(b, head, 22, 8, { over: 6, sag: 3 });
    for (let y = 6; y < 11; y++) b.set(54, y, P.slate2).set(55, y, P.slate1);
    b.stamp(48, 1, BAT, { o: P.slate1, O: P.slate2, e: [P.slate4, LIGHT.green.hot] });
    const sign = wide(b, board(b, { y: 58, w: 74, face: P.stone3, frame: M.timber, ink: P.plum1, rim: 2, night: litBy(P.cream, "green", 1) }), P.stone3, litBy(P.cream, "green", 1));
    railings(b, [[2, 1, 12], [6, -1, 14], [10, 2, 11]], 110);
    headstone(b, 66, 110);
    door(b, { base: 107, h: 35, w: 18, rim: 2, arch: true, m: OLD_GREEN, frame: BONE, glass: "round", light: "green", peek: spider });
    gap(b, 52, 79);
    hatch(b, 17, 90);
    tufts(b, [13, 64, 76]);
    return done(b, { sign, spill: LIGHT.green.core });
  },
};
