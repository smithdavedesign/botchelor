/** The murder mystery dinner: a manor with three gables, and a magnifying glass the size of a pond that has found something on the roof. */
import { icos, isin } from "../pix.mjs";
import { LIGHT, P } from "../palette.mjs";
import { M, add, board, both, candle, door, done, gable, gableLine, hip, hoop, litBy, pane, pipe, plot, slates, timbers, tonesOf, tufts, under, wall } from "./kit.mjs";

const { abs, floor, max, round, sqrt } = Math;

// Dark green, but a green still on the side away from the sun: M.leaf one step down goes black there.
const ROOF = slates({ tones: [P.ink, P.leaf0, P.g0, P.leaf1, P.leaf2, P.leaf3] });
const OAK = { tones: [P.ink, P.plum1, P.plum2, P.plum2, P.plum3, P.plum4] };
const GABLES = [{ x: 1, w: 38, peak: 25, drop: 28 }, { x: 38, w: 37, peak: 38, drop: 15 }, { x: 75, w: 36, peak: 25, drop: 28 }];
const LENS = { x: 46.5, y: 21.5, R: 20 };

// ---------------------------------------------------------------------------------------------------------------------
// The glass, and what it has found
// ---------------------------------------------------------------------------------------------------------------------

/** A shoe's print measured on itself: `p` from toe to heel (0 to 1), `q` across, in half widths of the sole. */
const printed = (p, q) => {
  if (p < 0 || p > 1) return false;
  const bend = q + (p - 0.35) * 0.5; // a left foot
  if (p < 0.62) {
    const k = p < 0.27 ? (p - 0.27) / 0.27 : (p - 0.27) / 0.4;
    return k * k + bend * bend < 1;
  }
  if (p < 0.71) return false;
  const k = p < 0.84 ? 0 : (p - 0.84) / 0.16;
  return abs(q + 0.12) < 0.66 * sqrt(max(0, 1 - k * k));
};

function lens(t) {
  const { x: cx, y: cy, R } = LENS;
  const r = R - 2.5;
  const G = [P.leaf1, P.leaf2, P.leaf3, P.leaf4]; // the glass gathers light: a step up from the roof itself
  const [c, s] = [icos(20) / 1024, isin(20) / 1024];
  const is = (x, y) => {
    const [dx, dy] = [x + 0.5 - cx - 1, y + 0.5 - cy - 0.5];
    return printed((dy * c - dx * s) / 29 + 0.5, (dx * c + dy * s) / 6.4);
  };
  for (let y = floor(cy - r); y <= cy + r; y++)
    for (let x = floor(cx - r); x <= cx + r; x++) {
      const [dx, dy] = [x + 0.5 - cx, y + 0.5 - cy];
      const q = (dx * dx + dy * dy) / (r * r);
      if (q > 1) continue;
      // the same slates three times the size, and swollen in the middle as a lens does it
      const k = 0.8 + q * 0.35;
      const [u, v] = [dx * k + 40, dy * k + 44];
      const row = floor(v / 11);
      const a = (((u + (row % 2) * 8) % 16) + 16) % 16;
      const b = v - row * 11;
      let tone = b < 1.6 ? 3 : b > 9.4 ? 0 : a < 1.4 ? 0 : a < 3 ? 2 : b > 7.6 ? 1 : 1 + ((floor((u + (row % 2) * 8) / 16) + row) % 3 === 0 ? 1 : 0);
      if (q > 0.84 && dx + dy > 0) tone = max(0, tone - 1);
      if (is(x, y)) {
        const groove = floor(dy * c - dx * s + 100) % 4 === 0 && is(x - 1, y) && is(x + 1, y);
        t.set(x, y, groove ? P.s3 : P.sand3);
        t.beam(x, y, groove ? P.sea2 : is(x - 1, y) && is(x, y - 1) ? LIGHT.cyan.core : LIGHT.cyan.hot, "cyan", 4);
      } else t.set(x, y, G[tone]);
    }
  hoop(t, cx, cy, R - 1.6, 1.9, M.gold);
  // the sky on the glass
  for (let y = 0; y < t.h; y++)
    for (let x = 0; x < t.w; x++) {
      const [dx, dy] = [x + 0.5 - cx, y + 0.5 - cy];
      const d = sqrt(dx * dx + dy * dy);
      if (d < r - 1.8 && d > r - 4.4 && dx < -3 && dy < 3 && dy > -r * 0.8) t.set(x, y, P.sea4);
      if (d < r - 1.8 && d > r - 3.6 && dx > 6 && dy > 6) t.set(x, y, P.sea3);
    }
}

/** Where somebody has walked: up the first gable, through the glass, up the last one and over. By day it is mud. */
function trail(t, [first, , last]) {
  const step = (x, line, side) => t.stamp(round(x) - 1, round(line(x) - 10 + side), [".oo", "ooo", "ooo", "oo.", "...", "oo."], { o: [P.sand1, LIGHT.cyan.core] });
  for (const [from, line] of [[6, first], [80, last]]) for (let i = 0; i < 3; i++) step(from + i * 5.2, line, i % 2 ? -1.5 : 1.5);
}

// ---------------------------------------------------------------------------------------------------------------------
// The evening so far
// ---------------------------------------------------------------------------------------------------------------------

// Each figure's own colours by day; by candlelight the same ones, warmer.
const lit = (o) => Object.fromEntries(Object.entries(o).map(([k, c]) => [k, Array.isArray(c) ? c : [c, litBy(c, "amber", 0)]]));
/** The wall of a room with one candle in it, brightest at (cx, cy): [by day, by day in the stripes]. */
function room(s, [paper, stripe, skirting], cx, cy) {
  for (let y = 0; y < s.h; y++)
    for (let x = 0; x < s.w; x++) {
      const low = y >= s.h - 5;
      const d = sqrt((x - cx) * (x - cx) + (y - cy) * (y - cy));
      s.set(x, y, low ? skirting : x % 5 === 2 ? stripe : paper);
      s.glow(x, y, low ? "#b95283" : d < 6 ? LIGHT.amber.hot : d < 13 ? LIGHT.amber.core : "#feba61");
    }
  both(s, 0, s.h - 5, s.w, 1, [P.plum4, "#e9a874"]);
}

/** The butler has one glove on and one hand bare, and a knife where the lady can't see it. We can. */
function butler(s) {
  room(s, [P.berry, P.wine, P.plum2], 16, 9);
  s.stamp(17, 5, [
    "..yyyy..",
    ".yyyyyy.",
    "yyssssyy",
    "yskssksy",
    "y.ssss.y",
    "..srrs..",
    "...ss...",
    ".ppsspp.",
    "pppsspp.",
    ...Array(9).fill("pppppppp"),
  ], lit({ y: P.yellow, s: P.s7, k: P.s0, r: P.pink, p: P.sea2 }));
  s.stamp(1, 1, [
    "....ggggg....",
    "...gggggGG...",
    "...ggggGGG...",
    "..sgggGGGGs..",
    "..ssggGGGss..",
    "....sssss....",
    "....wwwww....",
    "..ccccccBcc..",
    ".CcccccBBbcc.",
    "CCcccccBBbccc",
    "CccccccBBbccc",
    "CccccccBBbccc",
    "CccccccBBbccc",
    "CccccccBBbccc",
    "CcccccyyyyycC",
    "CCccCsssrrrCC",
    ".CCCCsssrrrCc",
    "..Ccccshhrcc.",
    "..Cccccchccc.",
    "..Cccccccccc.",
    "..Cccccccccc.",
    "..Cccccccccc.",
    "..Cccccccccc.",
  ], lit({ g: [P.slate4, P.sand3], G: [P.slate3, P.s5], s: P.s7, w: P.white, c: [P.plum1, "#421223"], C: [P.plum2, "#572f5c"], B: [P.white, P.white], b: [P.slate4, "#ffcf6b"], y: P.honey, h: P.s2, r: P.pink }));
}

/** The detective, hard at work. The clue is right above him, and forty feet wide. */
function detective(s) {
  room(s, [P.sea1, P.navy, P.plum2], 22, 12);
  s.stamp(1, 1, [
    ".......hhhhhhh.......",
    ".....hhhHhhhHhhh.....",
    "....hhhhHhhhHhhhh....",
    "...hhhhhHhhhHhhhhh...",
    ".HHHHHHHHHHHHHHHHHHH.",
    "HHHHHHHHHHHHHHHHHHHHH",
    "...fsssssssssssssf...",
    "...fssssssOOOOOssf...",
    "...fsbbbsOwwwwwOsf...",
    "...fssssOwwwwwwwO....",
    "....skksOwwkkkwwO....",
    "....sssnOwwkkkwwO....",
    "....ssnnOwwkkkwwO....",
    "....ssnnnOwwwwwO.....",
    "....mmmmmmOOOOOG.....",
    "...mmmmmmmmmmm.GG....",
    "...mm.ssssss.mm.GG...",
    ".....sswwwss....sss..",
    "...ccccwrwcccc.ssss..",
    ".cccccccwrwcccccsscc.",
    "cccccccccwcccccccccc.",
    "cccccccccccccccccccc.",
  ], lit({ h: P.s4, H: P.s2, f: P.s3, s: P.s7, n: P.s5, b: P.s1, k: [P.ink, P.ink], O: [P.yellow, P.yellow], w: [P.white, P.white], m: P.s1, G: P.honey, c: P.olive1, r: P.berry }));
  candle(s, 22, s.h - 5, 5);
}

/** One glove, where it was found, with a chalk line round it. The butler has the other one. */
function glove(t, x, y) {
  const art = [
    "....rr......",
    ".rrrrrr..c..",
    "....rrrrrcc.",
    "rrrrrrrrrccc",
    "....rrrrrcc.",
    ".rrrrrr..c..",
  ];
  const on = (i, j) => (art[j]?.[i] ?? ".") !== ".";
  for (let j = -1; j <= 6; j++) for (let i = -1; i <= 12; i++) if (!on(i, j) && (on(i + 1, j) || on(i - 1, j) || on(i, j + 1) || on(i, j - 1))) t.set(x + i, y + j, P.white);
  t.stamp(x, y, art, { r: P.berry, c: P.pink });
}

export const BUILDINGS = {
  murder_mystery() {
    const b = plot(7, 4, { rise: 48 });
    hip(b, { x: 16, y: 23, w: 80, h: 32, m: ROOF, inset: 4 });
    const lines = GABLES.map(gableLine);
    const top = (px) => lines[px < 38.5 ? 0 : px < 75 ? 1 : 2](px);
    add(b, 0, 0, b.w, b.h, (t) => {
      const front = wall(t, { x: 5, y: 25, h: b.foot + 1 - 25, m: M.cream, top });
      for (const { x, w, peak, drop } of GABLES) {
        const cx = x + w / 2;
        const low = peak + drop;
        if (drop > 20) timbers(t, front, { braces: [[cx - 2, low - 11, cx - 12, low], [cx - 2, low - 11, cx + 9, low]], m: OAK, thick: 3 });
        for (let y = peak; y < low + 2; y++) for (let k = -2; k < 2; k++) t.set(floor(cx) + k, y, tonesOf(OAK)[k === -2 ? 4 : k === 1 ? 1 : 2]);
      }
      for (const x of [5, 40, 68, 103])
        for (let y = 51; y < b.foot - 4; y++) for (let k = 0; k < 4; k++) t.set(x + k, y, tonesOf(OAK)[k === 0 ? 4 : k === 3 ? 1 : 2]);
    }, { shadow: null, line: false });
    for (const g of [GABLES[0], GABLES[2], GABLES[1]]) {
      under(b, g.x, g.w, (px) => gableLine(g)(px) + 3, 3, { deep: 1 });
      gable(b, { ...g, deep: g.peak === 25 ? 13 : 9, m: ROOF, trim: OAK, trimH: 4 });
    }
    trail(b, lines);
    add(b, 0, 0, 112, 60, (t) => {
      const at = (d) => [LENS.x + d * 0.7071, LENS.y + d * 0.7071];
      pipe(t, [at(LENS.R - 1), at(LENS.R + 5)], 2.4, M.gold);
      pipe(t, [at(LENS.R + 4), at(LENS.R + 22)], (k) => 2.6 + 4.4 * k * (1 - k) + k, M.terra);
      pipe(t, [at(LENS.R + 21.5), at(LENS.R + 23.5)], 3.6, M.gold);
      for (let d = 8; d < 17; d++) for (const k of [0, 1]) t.set(...at(LENS.R + d).map((v, i) => floor(v + (i ? -1 : 1) * 1.2) + (i ? 0 : k)), P.terra3);
      lens(t);
    }, { shadow: [3, 3] });
    const sign = board(b, { y: 54, face: P.berry, frame: M.gold, ink: P.sand3, rim: 2, night: "#832247" });
    b.rect(26, 102, 60, 6, P.stone1).hline(27, 101, 58, P.stone2).hline(26, 107, 60, P.stone2).rect(26, 108, 60, 3, P.stone1);
    door(b, { base: 102, h: 34, w: 24, rim: 2, kind: "double", arch: true, m: M.timber, frame: M.stone, step: null, peek: () => {}, light: "amber" });
    pane(b, { x: 9, y: 71, w: 29, h: 27, light: "amber", inside: butler, frame: M.cream });
    pane(b, { x: 74, y: 71, w: 29, h: 27, light: "amber", inside: detective });
    glove(b, 30, 102);
    tufts(b, [6, 106]);
    return done(b, { sign });
  },
};
