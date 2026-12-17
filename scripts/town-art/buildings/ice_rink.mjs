/** Gardenside, the boating lake: an ice rink under the largest skate anybody ever lost. */
import { LIGHT, P } from "../palette.mjs";
import {
  M, add, ball, board, both, clay, darker, dice, done, door, grained, hip, later, litBy, model, pane, pipe, plot, polygon, spline, tonesOf, under,
  uplight, wall,
} from "./kit.mjs";

const { floor, max, min, round, sqrt } = Math;
const mod = (a, n) => ((a % n) + n) % n;

const SNOW = { tones: [P.violet, P.lilac, P.lilacP, P.white, P.white, P.white] };
const LEATHER = { tones: [P.violet, P.lilac, P.lilacP, P.white, P.white, P.white] };
const ICE = { tones: [P.sea1, P.sea2, P.sea3, P.sea4, P.white, P.white] };
const BLADE = { tones: [P.slate1, P.slate2, P.slate3, P.slate4, P.white, P.white] };
/** Painted planks standing on end, a soft groove between them. */
const upright = (m, w = 7) => grained(m, (u, v, t) => (mod(floor(u), w) === 0 ? t - 1 : mod(floor(u), w) === 1 && dice(floor(u / w), floor(v / 13), 4) < 0.7 ? t + 1 : t));

/** Fresh snow lying along something from x to x + w: fat lumps, `h` deep at most, whose lower edge is at `yAt` and hangs over it here and there. */
function snow(t, x, w, y, h, { wide = 11, salt = 1, last = t.h } = {}) {
  for (let i = 0; i < w; i++) {
    const k = (i + dice(floor(i / wide), 7, salt)) / wide;
    const a = (k - floor(k)) * 2 - 1;
    const lump = sqrt(max(0, 1 - a * a));
    const deep = h * (0.55 + 0.45 * dice(floor(k), 1, salt));
    const end = min(1, min(i + 1, w - i) / 3);
    const top = y - round(deep * 0.5 * end * (0.6 + 0.4 * lump));
    const low = min(last, y + round(deep * 0.5 * lump * end * (0.4 + dice(floor(k), 2, salt))));
    for (let j = top; j <= low; j++) t.set(x + i, j, j === low && low > y ? P.lilac : j >= low - 1 && low > y ? P.lilacP : P.white);
  }
  return t;
}
/** Pennants on a string from one point to another, however steep: they hang straight down. The string is too thin for an outline. */
function pennants(t, x0, y0, x1, y1, { sag = 4, mats = [M.berry, M.cream, M.lilac], n = 3 } = {}) {
  const at = (k) => [x0 + (x1 - x0) * k, y0 + (y1 - y0) * k + sag * 4 * k * (1 - k)].map(floor);
  for (let i = 0; i < n; i++) {
    const [x, y] = at((i + 0.6) / n);
    const C = tonesOf(mats[i % mats.length]);
    t.stamp(x - 3, y, ["aabbbcc", "abbbbcc", ".abbbc.", ".abbbc.", "..abc..", "..abc..", "...b..."], { a: C[4], b: C[3], c: C[2] });
  }
  return later(t, (s, dx, dy) => {
    for (let i = 0; i <= 90; i++) {
      const [x, y] = at(i / 90);
      s.set(x + dx, y + dy, P.stone3);
    }
  });
}
/** Icicles: [x, how long] hanging from row `y`. */
const icicles = (t, y, list) => {
  for (const [x, n] of list)
    for (let j = 0; j < n; j++) {
      t.set(x, y + j, j > n - 3 ? P.sea4 : P.white);
      if (j < n * 0.55) t.set(x + 1, y + j, P.sea3);
    }
  return t;
};

/** The skate: a white boot laced in red, and the old-fashioned kind of blade, with a curl at the toe, long enough to be the ridge. */
function skate(t) {
  // the blade first: everything stands on it
  pipe(t, [[107, 45.6], [60, 45.6], [22, 45.6], [9, 44.6], [3.8, 38.5], [5, 31], [11.5, 28.6], [15.4, 33], [12, 37]], (k) => 2.4 - k * 0.5, BLADE, { steps: [-0.3, 0, 0.42, 0.8] });
  ball(t, 12.4, 36.2, 2.7, M.gold, { shine: false });
  for (const [x, w, lean] of [[35, 19, 0.5], [70, 14, 0.2]])
    add(t, x - 2, 37, w + 4, 8, (s) => model(s, 0, 0, w + 4, 8, (i, y) => {
      const [l, r] = [2 + y * lean, w + 2 - y * lean * 1.4];
      return i > l && i < r ? [i < l + 3 ? 4 : i < (l + r) / 2 + 1 ? 3 : i < r - 2 ? 2 : 1, i, y] : null;
    }, BLADE), { shadow: null });
  // the sole and its heel
  add(t, 26, 33, 64, 10, (s) => clay(s, 0, 0, polygon([[2, 1], [62, 1], [62, 8], [45, 8], [43, 5], [5, 5]]), M.berry, { w: 64, h: 10, puff: 2 }), { shadow: null });
  // the boot
  const is = polygon(spline([[55, 5], [68, 4], [82, 4], [82.6, 12], [80.4, 20], [85, 27], [85.8, 35], [60, 35.6], [34, 35.6], [26.6, 33], [25.4, 26], [31, 19.4], [41, 17.6], [50, 14.4], [54, 9.6], [55, 5]]));
  add(t, 20, 0, 72, 40, (s) => {
    clay(s, 0, 0, (x, y) => is(x + 20, y), LEATHER, { w: 72, h: 40, puff: 11, steps: [-0.3, 0.02, 0.42, 0.93] });
    // its seams: round the toe, and behind the heel
    for (const [x, y] of [...spline([[24, 17.5], [27, 23], [26.5, 29], [23, 35]]), ...spline([[65, 18], [56, 23], [53, 29], [53, 35]])]) if (s.solid(floor(x), floor(y))) s.set(floor(x), floor(y), P.lilac);
    // the opening: a red lining, and the tongue standing up in front
    model(s, 34, 0, 30, 10, (x, y) => {
      const [a, b] = [(x - 48.6) / 13.6, (y - 4.8) / 2.6];
      const d = a * a + b * b;
      return d <= 1 ? [d > 0.62 ? (b < 0 ? 3 : 4) : b < 0.1 ? 1 : 2, x, y] : null;
    }, M.pink);
  }, { shadow: [0, 1] });
  add(t, 49, 0, 14, 16, (s) => clay(s, 0, 0, polygon(spline([[3, 2], [8, 1], [11, 4], [9, 10], [4, 14], [1, 13], [2, 8], [3, 2]])), M.blush, { w: 14, h: 16, puff: 4 }), { shadow: [1, 1] });
  // laces, from the toe to the ankle, and the bow she was told to tie twice
  const eyes = [[37, 18.4], [43, 17], [49, 14.8], [53.4, 11]];
  eyes.forEach(([x, y], i) => {
    const [dx, dy] = [[4, 8], [5, 7], [7, 6], [9, 3]][i];
    pipe(t, [[x, y], [x + dx, y + dy]], 1.25, M.pink, { soft: false });
    t.stamp(round(x + dx) - 1, round(y + dy) - 1, ["gy", "yo"], { g: P.sand3, y: P.yellow, o: P.honey });
  });
  add(t, 61, 8, 16, 14, (s) => s.stamp(1, 1, [
    ".ppp....ppp.",
    "pP.pq..pP.pq",
    "pp..pqqp..pq",
    ".ppppqqppqq.",
    "...pq..pq...",
    "..pq....pq..",
    "..pq....pq..",
    ".pq......pq.",
  ], { p: P.pink, P: P.pinkL, q: P.berry }), { shadow: [1, 1], line: false });
  uplight(t, 60, 46, 56, "cyan", { tall: 0.4, near: 3 });
}

/** A pan of ice with snow round it, `w` by `h`, for the front of the building: `marks(set)` scratches it. */
function rink(t, x, y, w, h, marks) {
  for (let i = 1; i < w - 1; i++) t.set(x + i, y - 1, P.lilac); // it lies on the ground: no hard line behind it
  return add(t, x, y, w, h, (s) => {
    const inner = (i, j) => i > 2 && i < w - 3 && j > 1 && j < h - 2 && !((i === 3 || i === w - 4) && (j === 2 || j === h - 3));
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        if ((i === 0 || i === w - 1) && (j < 2 || j > h - 2)) continue;
        if (!inner(i, j)) {
          s.set(i, j, j === h - 1 ? P.lilac : j === h - 2 || i === w - 1 ? P.lilacP : P.white);
          continue;
        }
        const d = mod(i + j * 2 + 4, 23);
        const c = j === 2 || i === 3 ? P.sea3 : d < 4 || d === 6 ? P.white : P.sea4;
        s.set(i, j, c);
        s.beam(i, j, c === P.sea3 ? litBy(P.sea4, "cyan", 1) : c === P.white ? LIGHT.cyan.hot : litBy(P.white, "cyan", 0), "cyan", j > h - 5 || i < 5 || i > w - 6 ? 3 : 0, { soft: true });
      }
    marks((i, j, c) => inner(i, j) && s.set(i, j, c).glow(i, j, c === P.white ? P.white : litBy(c, "cyan", 1)));
  }, { shadow: null, line: false });
}

/** Through the window: one of them is nearly standing, the other has her skates where her hat should be. 24 by 22. */
function lesson(s) {
  both(s, 0, 0, s.w, 13, [P.violet, LIGHT.window.core]);
  both(s, 0, 0, s.w, 7, [P.plum2, LIGHT.window.hot]);
  both(s, 0, 13, s.w, 2, [P.white, P.white]);
  both(s, 0, 14, s.w, 1, [P.pink, P.berry]);
  both(s, 0, 15, s.w, s.h - 15, [P.sea4, P.sea4]);
  both(s, 0, 15, s.w, 1, [P.sea3, P.sea3]);
  const lit = (x, y, rows, ink) => s.stamp(x, y, rows, Object.fromEntries(Object.entries(ink).map(([k, c]) => [k, [c, c]])));
  lit(1, 7, [
    "....ppp....",
    "...ppppp...",
    "...wwwww...",
    "...fkfkf...",
    "m...ffo...m",
    "cc.yyyyy.cc",
    ".cccccyccc.",
    "...cccyc...",
    "...ccccc...",
    "...jjjjj...",
    "..jjj.jjj..",
    "..jj...jj..",
    ".ww.....ww.",
    ".www...www.",
    "ssss..ssss.",
  ], { p: P.pink, w: P.white, f: P.s5, k: P.ink, o: P.wine, m: P.pinkL, c: P.sea1, y: P.yellow, j: P.navy, s: P.slate2 });
  lit(13, 9, [
    "sssss.sssss",
    ".www...www.",
    ".wwww..wwww",
    ".ww....ww..",
    ".pp....pp..",
    ".pp...pp...",
    ".ppp.ppp...",
    "..ppppp....",
    ".vvvvvv....",
    "vvvvvvvvhh.",
    "vvvvvvvfffh",
    "cccvvvvfkfh",
  ], { s: P.slate2, w: P.white, p: P.berry, v: P.orange, c: P.pinkL, f: P.s5, h: P.s0, k: P.ink });
}
/** The hatch: everybody's size but yours. */
function boots(s) {
  both(s, 0, 0, s.w, s.h, [P.plum2, LIGHT.window.core]);
  const PAIRS = [M.cream, M.pink, M.aqua, M.yellow, M.lilac, M.berry];
  for (let r = 0; r < 2; r++) {
    for (let i = 0; i < 3; i++) {
      const C = tonesOf(PAIRS[(r * 3 + i) % 6]);
      const x = 1 + i * 8;
      const y = 4 + r * 9;
      const ink = (c, n) => [c, n];
      s.stamp(x, y, ["aab....", "abb....", "abb....", "abbbb..", "abbbbb.", ".k..k..", "ssssss."], { a: ink(C[4], C[4]), b: ink(C[3], C[3]), k: ink(P.slate3, P.slate2), s: ink(P.slate4, P.slate1) });
    }
    both(s, 0, r * 9 + 11, s.w, 1, [P.s4, P.s2]);
  }
}

export const BUILDINGS = {
  ice_rink() {
    const b = plot(7, 4, { rise: 48 });
    wall(b, { x: 6, w: 100, y: 50, m: upright(darker(M.lilac, -1)), bow: 2 });
    const roof = hip(b, { y: 43, h: 15, m: ICE, inset: 8, back: 3, bow: 2, dip: 0, edge: SNOW, edgeH: 4, hang: 1 });
    under(b, 6, 100, roof.eave, 5);
    // a candy-striped pole at the far end of the blade, to hang the pennants from
    for (let y = 9; y < 45; y++) for (let x = 0; x < 3; x++) b.set(106 + x, y, tonesOf(mod(floor((y + x) / 3), 2) ? M.berry : M.cream)[3 - x]);
    ball(b, 107.5, 8, 2.6, M.gold, { shine: false });
    pennants(b, 84, 6, 106, 10, { sag: 4 });
    add(b, 0, 0, 112, 60, skate, { shadow: [0, 2] });
    const sign = board(b, { face: P.berry, frame: M.cream, ink: P.white });
    snow(b, 1, 110, 54, 9, { wide: 16, salt: 4, last: 58 });
    pane(b, { x: 9, y: 72, w: 28, h: 26, frame: M.cream, inside: lesson, glare: false });
    pane(b, { x: 75, y: 72, w: 28, h: 26, frame: M.cream, inside: boots, glare: false });
    icicles(b, 73, [[12, 6], [15, 3], [20, 4], [29, 3], [32, 7], [78, 3], [82, 6], [91, 4], [97, 7], [100, 3]]);
    icicles(b, 56, [[2, 9], [4, 5], [107, 7], [109, 4]]);
    snow(b, 8, 30, 97, 5, { salt: 3 });
    snow(b, 74, 30, 97, 5, { salt: 5 });
    door(b, { w: 26, kind: "double", glass: "round", m: M.berry, frame: M.cream });
    rink(b, 2, 100, 37, 11, (set) => {
      ["...kkkk......kkkk...", ".kk....kk..kk....kk.", "k........kk........k", "k........kk........k", "k.......k..k.......k", ".kk...kk....kk...kk.", "...kkk........kkk..."]
        .forEach((row, j) => [...row].forEach((c, i) => c === "k" && set(8 + i, 2 + j, P.sea2)));
    });
    rink(b, 73, 100, 37, 11, (set) => {
      ["..oo...oo..", ".oooo.oooo.", ".oooo.oooo.", "..ooo.ooo..", "...oo.oo..."].forEach((row, j) => [...row].forEach((c, i) => c === "o" && set(18 + i, 3 + j, P.sea2)));
      for (let i = 5; i < 17; i++) set(i, 4, P.sea3), set(i, 7, P.sea3);
    });
    snow(b, 6, 100, 55, 6, { wide: 13, salt: 8 });
    return done(b, { sign });
  },
};
