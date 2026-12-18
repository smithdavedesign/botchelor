/** Paintball: a bunker, until somebody put a tin down on the roof with the lid off. */
import { LIGHT, P } from "../palette.mjs";
import { M, add, board, clay, darker, disc, done, dome, model, pipe, plot, showUp, tonesOf, tufts, tyres } from "./kit.mjs";

const { abs, floor, max, sqrt } = Math;
const within = (x, y, cx, cy, rx, ry) => ((x - cx) * (x - cx)) / (rx * rx) + ((y - cy) * (y - cy)) / (ry * ry) <= 1;

const OLIVE = { tones: [P.coal, P.olive1, P.olive2, P.sand1, P.sand2, P.sand3] };
const CANVAS = { tones: [P.s2, P.s4, P.sand1, P.sand2, P.sand3, P.white] };
const SACKS = [CANVAS, { tones: [P.s1, P.s3, P.s4, P.sand1, P.sand2, P.sand3] }];

/** A sandbag, `w` by 12: squashed by the ones on top of it, and sewn up at one end. */
function bag(t, x, y, w, k = 0, flip = false) {
  add(t, x - 1, y, w + 2, 14, (s) => {
    const m = SACKS[k % 2];
    const C = tonesOf(m);
    const [cx, cy, rx, ry] = [w / 2 + 1, 6.4, w / 2, 5.8];
    model(s, 1, 0, w, 13, (px, py) => {
      const [a, b] = [(px - cx) / rx, (py - cy) / ry];
      const [aa, bb] = [a * a, b * b];
      return aa * (0.35 + aa * 0.65) + bb * (0.6 + bb * 0.4) > 1 ? null : [a * 0.85, b * 0.95, px, py];
    }, m);
    // its end, sewn up with big stitches
    if (w < 15) return;
    for (const j of [3, 6, 9]) s.rect(flip ? 5 : w - 4, j, 1, 2, C[1]);
  }, { shadow: [0, 1] });
}

/** The tin, 66 by 50, lying with its mouth down to the left. */
const TIN = { x: 47, y: 25, ax: -0.927, ay: 0.375, r: 16, half: 19, flat: 0.36 };
function tin(t) {
  const { x: cx, y: cy, ax, ay, r, half, flat } = TIN; // (ax, ay) points out of its mouth
  const [nx, ny] = [ay, -ax]; // across it, downward
  const drop = (u, v) => (u + 3.5) * (u + 3.5) + v * v < 30 || (u > -3 && u < 8 && abs(v) < (8 - u) * 0.46);
  pipe(t, [[31, 22], [28, 10], [36, 3], [50, 7]], 1.1, M.steel);
  model(t, 8, 0, 70, 50, (x, y) => {
    const along = (x - cx) * ax + (y - cy) * ay;
    const across = ((x - cx) * nx + (y - cy) * ny) / r;
    if (abs(across) > 1) return null;
    if (along > half || along < -half - flat * r * sqrt(1 - across * across)) return null;
    return [nx * across * 0.95, ny * across * 0.95, along, across * r];
  }, (u, v) => {
    if (u > half - 2.5 || u < -20) return M.steel; // the rims
    if (u > 10.5 || u < -13.5) return darker(M.steel);
    return drop(u, v) ? M.pink : M.cream; // a label, and what it says
  });
  // its mouth, and the paint still in it
  for (let y = 0; y < 50; y++)
    for (let x = 8; x < 44; x++) {
      const along = (x + 0.5 - cx) * ax + (y + 0.5 - cy) * ay - half;
      const across = (x + 0.5 - cx) * nx + (y + 0.5 - cy) * ny;
      const d = sqrt((along * along) / (flat * r * flat * r) + (across * across) / (r * r));
      if (d <= 1) t.set(x, y, d > 0.82 ? (across < 0 ? P.slate4 : P.white) : along > 0.6 && across < 2 ? P.berry : P.wine);
    }
}

// The paint below the board: [where it runs, half its width, the row it has got to].
const RUNS = [[4.5, 2.6, 80], [11, 2.4, 77.5], [18.5, 2.4, 77], [27.5, 3.8, 98], [34.5, 2.6, 81], [40, 2.2, 78], [45, 2.6, 83], [53, 3.6, 93], [60, 2.4, 78]];
const runs = (x, y) => y < 75.5 + (x > 62 ? (62 - x) * 2 : 0) || RUNS.some(([cx, r, end]) => (y <= end - r && abs(x - cx) <= r - (y > 78 ? 0.6 : 0)) || within(x, y, cx, end - r, r + 0.3, r + 0.6));
/** And above it: out of the mouth of the tin, over the roof to the eave. */
const pool = (x, y) => within(x, y, 25, 37, 7, 12) || within(x, y, 20, 47, 15, 9) || within(x, y, 11.5, 55, 10, 8) || within(x, y, 33, 54, 18, 7.5) || within(x, y, 50, 57, 14, 6) || within(x, y, 64, 59, 10, 4);
function paint(b) {
  add(b, 0, 0, 80, 112, (t) => {
    clay(t, 0, 0, (x, y) => (y < 57 ? pool(x, y) : (y > 71 && x > 2 && x < 66 && runs(x, y)) || within(x, y, 37, 107.5, 6.5, 2.2)), M.pink, { w: 80, h: 111, puff: 4.5 });
    // wet: one long shine on the pour, a short one on every fat run
    pipe(t, [[21, 35], [15, 41], [9, 47]], 0.9, M.cream);
    for (const [x, r, end] of RUNS) if (r > 2.5) t.vline(floor(x - r * 0.4), 78, max(2, floor((end - 80) * 0.4)), P.white);
    // at night it glows: they sold it as the kind that does
    showUp(t, 0, 0, 80, 112, "pink", 1);
    for (let y = 28; y < 110; y++) for (let x = 2; x < 74; x++) if (t.solid(x, y) && (!t.solid(x - 1, y) || !t.solid(x + 1, y) || !t.solid(x, y + 1))) t.glows.push([x, y, "pink", 5, false, true]);
  });
}

/** A helmet with eyes, in a gap between the bags: 22 by 13. */
function lookout(t) {
  t.rect(0, 3, 22, 10, P.plum1);
  dome(t, 11, 8, 8, OLIVE, { rise: 0.9, shine: false });
  t.rect(7, 2, 4, 2, P.sand2);
  t.rect(2, 7, 18, 2, P.olive1).hline(3, 7, 10, P.sand1);
  for (const x of [5, 12]) {
    t.rect(x, 9, 5, 3, P.white).rect(x + 3, 9, 2, 2, P.ink);
    for (let j = 0; j < 3; j++) for (let i = 0; i < 5; i++) if (i < 3 || j > 1) t.glow(x + i, 9 + j, P.white);
  }
}
/** One shot, in one colour: a blot, what flew off it, and a drip. */
function shot(b, x, y, r, m) {
  const C = tonesOf(m);
  const blots = [[0, 0, r], [-r * 1.25, -r * 0.5, r * 0.42], [r * 0.5, -r * 1.3, r * 0.38], [r * 1.35, r * 0.3, r * 0.36], [-r * 0.5, r * 1.2, r * 0.4], [r * 0.45, r * 1.3, r * 0.34], [r * 0.45, r * 1.8, r * 0.3]];
  const is = (i, j) => blots.some(([a, c, d]) => (i + 0.5 - a) * (i + 0.5 - a) + (j + 0.5 - c) * (j + 0.5 - c) <= d * d + 0.2);
  const R = Math.ceil(r * 2.4);
  for (let j = -R; j <= R; j++)
    for (let i = -R; i <= R; i++) if (is(i, j) && b.solid(x + i, y + j)) b.set(x + i, y + j, C[!is(i, j + 1) || !is(i + 1, j) ? 1 : i + j < -r * 0.5 && i * i + j * j < r * r * 0.7 ? 4 : 3]);
}
/** The way in, 18 by 36: a flap of canvas hooked back, and a wall that has been shot at for years. */
function way(b) {
  const [x0, y0, w, h] = [31, 75, 18, 36];
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const low = j > 27;
      b.set(x0 + i, y0 + j, low ? P.s3 : j < 8 ? P.plum1 : P.plum2);
      b.beam(x0 + i, y0 + j, low ? "#c98a4a" : j < 10 ? LIGHT.amber.hot : LIGHT.amber.core, "amber", i === 0 || i === w - 1 || j === h - 1 ? 4 : 0, { soft: true });
    }
  for (const [x, y, r, c] of [[4, 14, 2.6, P.sea3], [9, 21, 2.2, P.pink], [3, 23, 1.8, P.leaf3]]) for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) if (i * i + j * j <= r * r) b.set(x0 + x + i, y0 + y + j, c).glow(x0 + x + i, y0 + y + j, c);
  const C = tonesOf(OLIVE);
  for (let j = 0; j < h - 1; j++) {
    const wide = j < 22 ? 11 - j * 0.3 : 4.4 + (j - 22) * 0.2;
    for (let i = 0; i < wide; i++) b.set(x0 + w - 1 - i, y0 + j, C[i > wide - 1.5 ? 3 : i % 4 === 0 ? 1 : 2]);
  }
  b.rect(x0 + w - 6, y0 + 21, 6, 2, P.s2);
  b.doors.push({ x: x0, y: y0, w, h });
}

export const BUILDINGS = {
  /** Sandbags and canvas, and a tin of pink over the lot. */
  paintball() {
    const b = plot(5, 4, { rise: 48 });
    // the roof: canvas on two poles, and two tyres, which is what they stood it on
    for (const x of [6, 70]) b.rect(x, 40, 3, 20, P.s3).vline(x, 40, 20, P.s4).vline(x + 2, 40, 20, P.s1);
    add(b, 0, 36, 80, 34, (t) => model(t, 1, 0, 78, 34, (x, y) => {
      const ridge = x < 8 ? 44 + (8 - x) * 1.6 : x > 72 ? 44 + (x - 72) * 1.6 : 44 + (x - 8) * (72 - x) / 256;
      const k = (y + 36 - ridge) / (66 - ridge);
      return x > 78 || k < 0 || k > 1 ? null : [(x - 40) / 60, -0.7 + k * 0.7, x, y];
    }, (u, v) => (within(u, v, 67, 16, 10, 5) || within(u, v, 55, 24, 9, 4) ? OLIVE : CANVAS)));
    tyres(b, 65, 47, { n: 2, r: 9 });
    // the walls: four courses a side, over the dark inside
    b.rect(5, 66, 70, 45, P.plum2);
    const COURSES = [[[2, 14], [15, 16], [49, 20], [68, 10]], [[50, 11], [59, 20]], [[1, 20], [20, 12], [49, 20], [68, 11]], [[2, 12], [12, 20], [50, 11], [59, 20]]];
    for (let row = 3; row >= 0; row--) COURSES[row].forEach(([x, w], k) => bag(b, x, 70 + row * 9 + (row > 2 ? 1 : 0), w, (row + k) % 2, row % 2 === 1));
    add(b, 4, 78, 24, 14, (t) => add(t, 1, 0, 22, 13, lookout, { shadow: null }), { shadow: null });
    add(b, 0, 0, 80, 52, tin);
    const sign = board(b, { face: P.olive1, frame: CANVAS, ink: P.white });
    way(b);
    // a target, with every shot beside it
    for (const [x, y, r, m] of [[73, 79, 3.2, M.aqua], [58, 97, 3, M.yellow], [75, 98, 2.6, M.aqua]]) shot(b, x, y, r, m);
    b.rect(65, 94, 3, 16, P.s3).vline(65, 94, 16, P.s4);
    add(b, 55, 78, 23, 22, (t) => disc(t, 11, 10, [[8.6, M.cream], [6.6, M.berry], [4.4, M.cream], [2.2, M.berry]], { thick: 2 }));
    paint(b);
    tufts(b, [6, 73]);
    return done(b, { sign, spill: LIGHT.pink.core });
  },
};
