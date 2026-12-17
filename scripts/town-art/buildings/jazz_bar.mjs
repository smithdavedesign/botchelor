/** The jazz bar: most of it is under the street. What sticks out is a saxophone that was too long to take down the steps. */
import { LIGHT, P } from "../palette.mjs";
import {
  M, add, ball, board, both, brick, candle, cast, disc, done, door, hip, later, model, pane, pipe, plot, skylight, slates, someone, tufts, under, wall,
} from "./kit.mjs";

const { floor, max, min, round, sqrt } = Math;

/** Blue paint that goes violet in the shade, not black. */
const NIGHT = { tones: [P.navy, P.violet, P.blue, P.blueL, P.lilacP, P.white] };

// ---------------------------------------------------------------------------------------------------------------------
// The saxophone
// ---------------------------------------------------------------------------------------------------------------------

// Down its neck, along its body, round the bow and back up to the bell.
const TUBE = [[12, 10.6], [16, 5.8], [22, 4.4], [28, 7], [38, 12], [50, 18], [60, 24], [67.4, 31], [67.4, 38.5], [60, 41.6], [51, 39], [44, 34]];
const BELL = [35, 30, 13];
/** How thick it is, from the neck (0) to where the bell opens (1). */
const bore = (k) => (k < 0.2 ? 2 + k * 4 : k < 0.72 ? 2.8 + (k - 0.2) * 7 : 6.44 + (k - 0.72) * 9);
function sax(t) {
  pipe(t, [[3.6, 17.4], [12, 10.6]], 2.4, M.coal);
  pipe(t, [[8.6, 13.4], [10.6, 11.8]], 2.8, M.steel, { round: false });
  pipe(t, TUBE, bore, M.gold);
  const [cx, cy, r] = BELL;
  pipe(t, [[48, 38], [43, 35], [cx + 1, cy + 1]], (k) => 8 + 5 * k * k, M.gold);
  // its mouth: a rolled rim, the dark going down to the lower right, and the light landing on the far wall
  model(t, cx - r, cy - r, r * 2, r * 2, (x, y) => {
    const [dx, dy] = [x - cx, y - cy];
    const d = sqrt(dx * dx + dy * dy) / r;
    if (d > 1) return null;
    if (d > 0.85) return [(dx / r) * 0.75, (dy / r) * 0.75, 0, 0];
    const [hx, hy] = [dx - 2.4, dy - 1.8];
    const hole = sqrt(hx * hx + hy * hy);
    const q = (dx * 0.6 + dy * 0.7) / r; // toward the lower right the wall faces the sun
    return [hole < 4.4 ? 0 : hole < 6.2 && q < 0.5 ? 1 : q > 0.38 ? 3 : q > -0.12 ? 2 : 1, 0, 0];
  }, M.gold, { bounce: false });
  for (let j = -2; j < 3; j++) for (let i = -2; i < 3; i++) if (i * i + j * j < 7) t.set(floor(cx + 3 + i), floor(cy + 2.4 + j), P.s0);
  // the pads down the front of it, and the rod they hang on
  pipe(t, [[29, 11.4], [60, 28.6]], 0.8, M.yellow, { soft: false });
  for (const [x, y, k] of [[34.4, 10.4, 2.6], [41.4, 14, 3], [49, 18.2, 3.4], [57.4, 23.4, 3.8]]) add(t, 0, 0, 80, 60, (s) => disc(s, x, y, [[k, M.gold], [k - 1, M.yellow]], { thick: 1, rim: 1 }), { shadow: [1, 1] });
}
/** The tube that runs all the way round it: every pixel just outside it, and the rim of the bell. */
function outline(t, x0, y0, draw) {
  add(t, x0, y0, 80, 60, (s) => {
    draw(s);
    const round_ = [];
    for (let y = 0; y < 60; y++) for (let x = 0; x < 80; x++) if (!s.solid(x, y) && (s.solid(x - 1, y) || s.solid(x + 1, y) || s.solid(x, y - 1) || s.solid(x, y + 1))) round_.push([x, y]);
    for (const [x, y] of round_) s.set(x, y, P.orange).beam(x, y, LIGHT.amber.hot, "amber", 4);
  }, { shadow: [2, 3] });
}

// ---------------------------------------------------------------------------------------------------------------------
// Below the street
// ---------------------------------------------------------------------------------------------------------------------

/** The way down: the ground opens along the front, six steps go down into it from the right, and a brass rail goes with them. `street` is the row where the pavement meets the wall, `sill` the one the door stands on. */
function areaway(t, { street = 88, sill = 104, base = 110, from = 78, to = 50 } = {}) {
  const C = M.plaster.tones;
  // the floor down there, in the shade of the kerb
  t.rect(5, sill + 1, to - 4, 4, C[0]).rect(5, sill + 1, to - 4, 1, P.plum2);
  // the steps, each one lower and darker than the last
  const n = 6;
  const run = from - to;
  const low = (k) => street + round((k * (sill - street)) / n);
  for (let i = 0; i < run; i++) {
    const k = floor((i * n) / run);
    const x = from - 1 - i;
    const tone = 4 - round((k * 3) / (n - 1));
    const face = i > 0 && floor(((i - 1) * n) / run) !== k;
    for (let y = low(k); y <= base; y++) t.set(x, y, C[max(0, min(5, tone + (face ? -1 : y < low(k) + 2 ? 1 : 0)))]);
    cast(t, x, street - 2, 1, low(k) - street + 2);
  }
  // the near side of the hole, and its far end
  t.rect(1, street, 4, base - street, C[3]).vline(1, street, base - street, C[4]).vline(4, street + 1, base - street, C[1]).hline(1, street, 4, C[5]);
  for (let x = 1; x < from + 1; x++) t.set(x, base - 2, C[5]).set(x, base - 1, C[(x + 3) % 11 === 0 ? 3 : 4]).set(x, base, C[2]);
  // the rail
  add(t, 0, 0, 80, 112, (s) => {
    const rail = (x) => street - 9 + ((from - 3 - x) * (sill - street)) / (run - 3);
    for (const x of [to + 2, to + 9, to + 16, from - 4]) s.rect(x, floor(rail(x)), 1, 10, P.honey).rect(x + 1, floor(rail(x)), 1, 10, P.s3);
    pipe(s, [[to + 1, rail(to + 1)], [from - 3, rail(from - 3)]], 1.1, M.gold, { soft: false });
    ball(s, to + 1.5, rail(to + 1), 2, M.gold, { shine: false });
  }, { shadow: [1, 2] });
}
/** One round table, a candle on it, somebody at it, and the other chair free. */
function table(s) {
  both(s, 0, 0, s.w, s.h, [P.plum2, LIGHT.window.core]);
  both(s, 0, 16, s.w, s.h - 16, [P.plum1, P.s5]);
  someone(s, 0, 3, { pose: "side", coat: M.pink, hair: M.oak });
  s.stamp(2, 5, [
    "...............q.",
    "...............qp",
    "...............qp",
    "...............qp",
    "......ccccc....qp",
    "....ccccccccc..qp",
    "......ttttt.qqqqp",
    ".......tt...ppppp",
    ".......tt...p...p",
    ".......tt...p...p",
    "......tttt..p...p",
  ], { q: [P.yellow, P.berry], p: [P.honey, P.wine], c: [P.cream, P.white], t: [P.stone2, P.plum2] });
  candle(s, 10, 8, 3);
}
/** The doorman, in the round glass of the door. He keeps his dark glasses on at night. */
function doorman(s) {
  both(s, 0, 0, s.w, s.h, [P.sea1, LIGHT.window.core]);
  const all = (c) => [c, P.plum1];
  s.stamp(0, 0, [
    "............",
    "...hhhhhh...",
    "...hhhhhh...",
    "...bbbbbb...",
    ".hhhhhhhhhh.",
    "...ffffff...",
    "..kgkkkgkk..",
    "...kkffkk...",
    "...ffffff...",
    "....fwwf....",
    "..cccffccc..",
    ".ccccttcccc.",
  ], { h: all(P.sand3), b: [P.berry, P.berry], f: all(P.s4), k: [P.ink, P.ink], g: [P.sea4, LIGHT.cyan.core], w: all(P.white), c: all(P.plum3), t: all(P.pink) });
}
/** Up there, in the moonlight, somebody is keeping time. */
function drummer(s) {
  both(s, 0, 0, s.w, s.h, [P.sea3, LIGHT.cyan.core]);
  s.stamp(0, 0, [
    "..........s...",
    "..hhhh...s....",
    ".hhhhhh.s.....",
    "..hhhh.hh...kk",
    "..hhhhh.hh.kk.",
    "...hh..hh.kk..",
    "..hhhhhh...k..",
    ".hhhhhh....k..",
    ".hhhhhhhhss...",
    ".hhhh...kkkkk.",
    ".hhhhhh.wwwwwk",
    "..hhhhhkwwwwwk",
    ".kkk.hhkwwwwwk",
    "..k...h.wwwww.",
  ], { s: [P.ink, P.ink], h: [P.ink, P.ink], k: [P.sea1, P.sea1], w: [P.sea4, LIGHT.cyan.hot] });
}
/** What comes out of it: one note, on its way up. */
const note = (t, x, y) => later(t, (s, dx, dy) => {
  for (const [j, row] of ["...nnnnn", "...nnnnn", "...n...n", "...n...n", "...n...n", ".nnn.nnn", "nnnnnnnn", "nnn.nnn."].entries())
    [...row].forEach((ch, i) => ch === "n" && s.set(x + dx + i, y + dy + j, j < 1 || (j > 4 && i % 4 < 1) ? P.pinkL : P.pink).beam(x + dx + i, y + dy + j, j < 2 ? LIGHT.pink.hot : LIGHT.pink.core, "pink", 3));
});

export const BUILDINGS = {
  jazz_bar() {
    const b = plot(5, 4, { rise: 48 });
    wall(b, { y: 50, m: brick(NIGHT, { much: 0.5 }), bow: 0, round: 6, plinth: null });
    const roof = hip(b, { y: 27, h: 27, m: slates({ tones: [P.navy, P.navy, P.violet, P.blue, P.blueL, P.lilacP] }), edge: M.gold, edgeH: 4, dip: 2 });
    under(b, 4, 72, roof.eave);
    skylight(b, 3, 28, 18, 18, { frame: M.gold, light: "cyan", inside: drummer, bars: [0, 0] });
    outline(b, 1, 1, sax);
    const sign = board(b, { y: 53, style: "neon", rim: 3, face: P.navy, frame: M.gold, ink: P.sand3, light: "amber" });
    areaway(b);
    door(b, { base: 104, w: 18, rim: 2, m: M.sky, frame: M.gold, glass: "round", peek: doorman, step: null });
    pane(b, { x: 6, y: 74, w: 22, h: 24, frame: M.gold, inside: table, sill: M.gold });
    note(b, 15, 15);
    tufts(b, [3]);
    return done(b, { sign, spill: LIGHT.amber.core });
  },
};
