/** The old picture palace: a front as grand as a stage set and exactly as deep, and a reel of film that has got away from them. */
import { LIGHT, P } from "../palette.mjs";
import {
  M, add, board, both, clay, darker, disc, done, door, icon, lathe, lip, mat, neon, pipe, plot, ring, someone, spline, tufts, uplight, wall,
} from "./kit.mjs";

const { abs, floor, min, sqrt } = Math;

const MID = 56;
/** Theatre red, with no black in its shade. */
const VELVET = { tones: [P.wine, P.terra1, P.berry, P.pink, P.pinkL, P.pinkP] };

// ---------------------------------------------------------------------------------------------------------------------
// The reel and its film
// ---------------------------------------------------------------------------------------------------------------------

/** Two metres of steel, five round windows in it, and the film wound up behind them. */
function reel(t, cx, cy, r) {
  add(t, cx - r - 2, cy - r - 1, r * 2 + 5, r * 2 + 4, (s) => {
    const [c, k] = [r + 2, r + 1];
    disc(s, c, k, [[r, M.steel], [r - 2.5, darker(M.steel, -1)], [5.4, M.steel]], { thick: 2 });
    for (const [x, y] of ring(c, k, r * 0.58, r * 0.58, -90, 198).filter((_, n, all) => n % ((all.length - 1) / 4) === 0)) {
      const R = r * 0.27;
      for (let j = floor(y - R - 1); j <= y + R + 1; j++)
        for (let i = floor(x - R - 1); i <= x + R + 1; i++) {
          const d = sqrt((i + 0.5 - x) * (i + 0.5 - x) + (j + 0.5 - y) * (j + 0.5 - y));
          const far = sqrt((i + 0.5 - c) * (i + 0.5 - c) + (j + 0.5 - k) * (j + 0.5 - k));
          if (d < R) s.set(i, j, j + 0.5 < y - R * 0.45 ? P.plum1 : floor(far) % 3 === 0 ? P.plum3 : P.plum2);
          else if (d < R + 1) s.set(i, j, i + j < x + y ? P.slate2 : P.white);
        }
    }
    disc(s, c, k, [[3.4, M.gold], [1.4, M.plum]], { thick: 1 });
    uplight(s, c, r * 2 + 2, r + 4, "amber", { tall: 1.5 });
  }, { shadow: [2, 2] });
}

// What is on the film, a frame at a time, 7 by 6. First the leader, then the two of them, and it goes the way these things go.
const INK = { w: P.sand3, d: P.sand1, k: P.s1, p: P.pink, b: P.sea1, f: P.s5, g: P.s4, r: P.pink, h: P.pinkL };
const LEADER = ["wwdddww", "wdwwwdw", "wdwrwdw", "wdwwwdw", "wwdddww", "wwwwwww"];
const FRAMES = [
  ["wwwwwww", "kwwwwwk", "fwwwwwf", "pwwwwwb", "pwwwwwb", "ggggggg"],
  ["wwwwwww", "wkwwwkw", "wfwwwfw", "wpwwwbw", "wpwwwbw", "ggggggg"],
  ["wwhwhww", "wwwhwww", "wwkkwww", "wwffwww", "wwpbwww", "ggpbggg"],
  ["wwwwwww", "wrrwrrw", "wrrrrrw", "wwrrrww", "wwwrwww", "wwwwwww"],
];
/** The film along a path, 11 wide: a picture every 8 pixels, holes down both sides. Frame 0 of the story starts on row `story`. At night every picture is lit. */
function film(t, path, story, where = () => true) {
  const pts = spline(path);
  const len = [0];
  for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + sqrt((pts[i][0] - pts[i - 1][0]) * (pts[i][0] - pts[i - 1][0]) + (pts[i][1] - pts[i - 1][1]) * (pts[i][1] - pts[i - 1][1])));
  const half = 5.5;
  const last = pts.length - 1;
  const lead = len[last] - (pts[last][1] - story);
  const lit = [];
  for (let y = 0; y < t.h; y++)
    for (let x = 0; x < t.w; x++) {
      if (!where(x, y)) continue;
      let best = null;
      for (let i = 0; i < last; i++) {
        const [ax, ay] = pts[i];
        const [bx, by] = [pts[i + 1][0] - ax, pts[i + 1][1] - ay];
        const l = sqrt(bx * bx + by * by);
        if (!l) continue;
        const k = ((x + 0.5 - ax) * bx + (y + 0.5 - ay) * by) / (l * l);
        if (k < 0 || k > 1) continue;
        const u = ((x + 0.5 - ax) * by - (y + 0.5 - ay) * bx) / l; // how far across it
        if (abs(u) < half && (!best || abs(u) < abs(best[0]))) best = [u, len[i] + l * k];
      }
      if (!best) continue;
      const [u, v] = best;
      const i = floor(half - u);
      const j = floor(v - lead);
      const row = ((j % 8) + 8) % 8;
      const n = floor(j / 8);
      if (i === 0 || i === 10) t.set(x, y, P.plum2);
      else if (i === 1 || i === 9) t.set(x, y, row % 4 === 1 || row % 4 === 2 ? P.stone3 : P.plum2);
      else if (row > 5) t.set(x, y, P.plum2);
      else {
        const c = INK[(n < 0 ? LEADER : FRAMES[min(FRAMES.length - 1, n)])[row][i - 2]];
        t.set(x, y, c);
        lit.push([x, y, c]);
      }
    }
  const night = new Map([[INK.w, LIGHT.window.hot], [INK.g, LIGHT.window.core], [INK.d, LIGHT.window.core], [INK.r, P.pink], [INK.h, P.pinkL]]);
  for (const [x, y, c] of lit) t.beam(x, y, night.get(c) ?? P.plum1, "window", 2, { soft: true });
}

// ---------------------------------------------------------------------------------------------------------------------
// Under the marquee
// ---------------------------------------------------------------------------------------------------------------------

/** Through the open doors: the big picture, and two people in the front row who have stopped watching it. */
function feature(s) {
  both(s, 0, 0, s.w, s.h, [P.berry, P.wine]);
  for (let i = 0; i < s.w; i++) if (i % 4 === 0) both(s, i, 0, 1, s.h, [P.pink, P.berry]);
  // the screen
  both(s, 4, 5, 20, 14, [P.plum1, P.plum1]);
  both(s, 5, 6, 18, 12, [P.sea4, LIGHT.cyan.core]);
  s.stamp(5, 7, [
    "....aaaa...bbbb...",
    "...aaaaaa.bbbbbb..",
    "...aaaaaa.bbbbbb..",
    "...aaaaaaabbbbbb..",
    "...aaaaaaabbbbbb..",
    "...aaaaaa.bbbbb...",
    "....aaaa...bbbb...",
    "....aaaa...bbb....",
    "..aaaaaaa.bbbbbb..",
    ".aaaaaaaaabbbbbbbb",
    "aaaaaaaaaabbbbbbbb",
  ], { a: [P.sea2, P.sea1], b: [P.sea1, P.blue] });
  // the front row
  both(s, 0, 26, s.w, s.h - 26, [P.terra1, P.wine]);
  s.stamp(6, 18, [
    "...hhhh.......",
    "..hhhhhhkkk...",
    "..hhhhhhkkkk..",
    "..hhhhhkkkkk..",
    "...hhhhkkkk...",
    "....hh..kkk...",
    "...cccc.dddd..",
    ".rrrrrrrrrrrr.",
    "rrrrrrrrrrrrrr",
    "rRRRRRrRRRRRRr",
    "rRRRRRrRRRRRRr",
    "rrrrrrrrrrrrrr",
  ], { h: [P.s2, P.ink], k: [P.s0, P.ink], c: [P.aqua, P.ink], d: [P.yellow, P.ink], r: [P.pink, P.berry], R: [P.berry, P.wine] });
  // the aisle
  for (let j = 30; j < s.h; j++) both(s, 9 - floor((j - 30) / 2), j, 10 + (floor((j - 30) / 2)) * 2, 1, [P.pinkL, P.pink]);
}
/** The ticket booth: round, cream and gold, somebody in it who has seen the film eleven times. 25 by 35. */
function booth(t, cx, base) {
  add(t, cx - 13, base - 35, 27, 37, (s) => {
    const c = 13.5;
    lathe(s, c, 8, [[0, 11], [25, 11]], (u, v) => (v > 14.5 && v < 16 ? M.gold : M.cream), { tilt: 0.16 });
    // its window and who is in it
    for (let j = 8; j < 21; j++)
      for (let i = 5; i < 22; i++) {
        const [a, b] = [abs(i + 0.5 - c), 13 - j];
        if (a > 8.4 || (b > 0 && a * a + b * b * 2.4 > 70)) continue;
        s.set(i, j, j < 10 ? P.sea1 : P.sea2).beam(i, j, LIGHT.window.core, "window", i === 5 || i === 21 || j === 20 ? 4 : 0, { soft: true });
      }
    someone(s, 9, 10, { pose: "front", hair: M.terra, coat: VELVET, lit: true });
    s.stamp(9, 8, ["..rrrrr..", "..rrrrr..", "..yyyyy.."], { r: [P.berry, P.berry], y: [P.yellow, P.yellow] });
    lathe(s, c, 21, [[0, 12], [2, 12]], M.gold, { tilt: 0.16 });
    // the roof: a little gold crown on a striped canopy
    lathe(s, c, 1, [[0, 3], [3, 8], [6, 12.6], [7, 12.6]], (u) => (((floor(u / 3.2) % 2) + 2) % 2 ? VELVET : M.cream), { tilt: 0.2 });
    lathe(s, c, 0, [[0, 1.6], [2, 3.4]], M.gold, { tilt: 0.2 });
    icon(s, 10, 26, "star", P.honey);
  }, { shadow: [2, 1] });
}
/** Now showing: The Heart from under the Pier. 20 by 28, framed in gold. */
function nowShowing(t, x, y) {
  add(t, x, y, 20, 27, (s) => {
    s.rect(0, 0, 20, 27, P.honey).hline(0, 0, 20, P.sand3).vline(0, 0, 27, P.yellow).vline(19, 1, 26, P.s3).hline(1, 26, 19, P.s3);
    both(s, 2, 2, 16, 23, [P.navy, P.sea1]);
    s.stamp(2, 2, [
      "................",
      "..rrr....rrr....",
      ".rRRrr..rrrrr...",
      "rRRrrrrrrrrrrb..",
      "rRrrrrrrrrrrrb..",
      "rrwwwrrrwwwrrb..",
      "rrwkwrrrwkwrrb..",
      "rrrrrrrrrrrrbb..",
      ".rrkkkkkkkrrb...",
      ".rrkwkwkwkrbb...",
      "..rrkkkkkrbb....",
      "a..rrrrrrrb..a..",
      "aa..rrrrrb..aa..",
      ".aaa.rrrb.aaa...",
      "......rb........",
      "...y........y...",
      "yyyyyyyyyyyyyyyy",
      ".y..y..y..y..y..",
      "ssysssyssyssysss",
      "ssssSSsssssSSsss",
      "sSSssssSSsssssss",
      "ssssssssssSSssss",
      "ssssssssssssssss",
    ], { r: [P.pink, LIGHT.pink.core], R: [P.pinkL, LIGHT.pink.hot], b: [P.berry, P.pink], w: [P.white, P.white], k: [P.ink, P.ink], a: [P.berry, P.berry], y: [P.honey, LIGHT.amber.core], s: [P.sea1, P.blue], S: [P.sea3, P.sea3] });
  }, { shadow: [2, 2] });
}

/** What holds the palace up: a batten and a bag of sand. Nobody was meant to look round this side. */
function brace(t) {
  add(t, 0, 70, 14, 42, (s) => {
    pipe(s, [[12, 4], [3, 39]], 1.4, M.pine, { soft: false });
    pipe(s, [[13, 27], [5, 31]], 1.1, M.pine, { soft: false });
    clay(s, 1, 32, ["...ll....", "...ll....", "..bbbbb..", ".bbbbbbb.", "bbbbbbbbb", "bbbbbbbbb", ".bbbbbbb."], M.sand, { puff: 3 });
  }, { shadow: null });
}
/** A carton that went over in the rush, and what was in it. */
function popcorn(t, x, base) {
  const corn = (i, j) => add(t, i, j, 4, 3, (s) => s.stamp(0, 0, [".ww.", "wwyy", ".yh."], { w: P.white, y: P.sand3, h: P.honey }), { shadow: [1, 1] });
  for (const [i, j] of [[-12, -3], [-18, -5], [-6, -5], [-26, -3]]) corn(x + i, base + j);
  add(t, x - 4, base - 9, 14, 10, (s) => s.stamp(0, 0, [
    ".....wrrwwr..",
    "...wwrrwwrrw.",
    ".wrrwwrrwwrrw",
    "wwrrwwrrwwrrw",
    "ywrrwwrrwwrrw",
    "yywrrwwrrwwrr",
    "wyyrrwwrrwwrr",
    "ywyywwrrwwrr.",
    ".yywyy.......",
  ], { w: P.white, r: P.pink, y: P.sand3 }), { shadow: [1, 1] });
}

export const BUILDINGS = {
  old_cinema() {
    const b = plot(7, 4, { rise: 48 });
    const run = [[54, 7], [64, 6.6], [75, 8], [86, 12.5], [96, 22], [102, 35], [103.5, 50], [103.5, 66], [103.5, 82], [103.5, 98], [103.5, 109]];
    add(b, 0, 0, 112, 112, (t) => film(t, run, 77, (x, y) => y < 32), { shadow: null });
    reel(b, MID - 6, 22, 19.4);
    brace(b);
    // the front, one flat before the next, the way they stand on a stage
    for (const [half, top] of [[46, 50], [37, 44], [26, 38], [15, 32]])
      add(b, MID - half - 1, top, half * 2 + 2, 111 - top, (t) => {
        t.foot = 110 - top;
        wall(t, { x: 1, w: half * 2, y: 1, m: VELVET, bow: 0, belly: 0, round: 3 });
        lip(t, 0, half * 2 + 2, 0, 4, M.gold, { r: 1 });
        neon(t, [[1, 4], [half * 2, 4]], "amber", { reach: 4 });
      }, { shadow: [2, 2] });
    // gold fins on the tower
    for (const [x, y] of [[-10, 46], [-5, 42], [0, 39], [5, 42], [10, 46]]) add(b, MID - 1 + x, y, 3, 55 - y, (t) => t.rect(0, 0, 3, 55 - y, P.honey).vline(0, 0, 55 - y, P.yellow).vline(2, 1, 55 - y, P.s3).hline(0, 0, 2, P.sand3), { shadow: [2, 1] });
    add(b, 0, 0, 112, 112, (t) => film(t, run, 77, (x, y) => y >= 32), { shadow: [2, 2] });
    const sign = board(b, { style: "marquee", face: P.cream, frame: M.gold, ink: P.wine, lights: ["pink", "amber"] });
    booth(b, 23, 110);
    nowShowing(b, 75, 79);
    door(b, { w: 28, kind: "open", m: M.gold, frame: M.gold, inside: feature, light: "cyan", step: null });
    mat(b, { w: 34, h: 4, m: M.pink });
    popcorn(b, 76, 110);
    tufts(b, [12, 97]);
    return done(b, { sign });
  },
};
