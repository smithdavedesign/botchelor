/** The surf school on the Front: a shack of driftwood with the sea for a roof. */
import { P } from "../palette.mjs";
import { M, add, board, curve, darker, done, door, flood, grained, later, litBy, model, planks, plot, spline, tufts, under, wall } from "./kit.mjs";

const { abs, floor, max, min, round, sqrt } = Math;

// ---------------------------------------------------------------------------------------------------------------------
// The wave
// ---------------------------------------------------------------------------------------------------------------------

/** Foam: white, and where it turns from the sun the green of the water it came from. */
const FOAM = { tones: [P.sea1, P.sea3, P.sea4, P.white, P.white, P.white] };
/** Deep water, and the same water where the light comes through it. */
const DEEP = { tones: [P.navy, P.navy, P.sea1, P.sea2, P.sea3, P.sea4] };

// The wave lies between two lines that both run from the eave up, over and down to the tip of the curl: its back, and the
// side of it that hangs over the hollow.
const BACK = spline([[1, 60], [4, 49], [12, 39], [18, 28], [23, 18], [32, 9], [44, 4], [57, 5], [68, 10], [75, 18], [77, 27], [74, 35]]);
const FACE = spline([[48, 62], [38, 52], [32, 44], [30, 35], [33, 26], [40, 20], [49, 17], [58, 18], [65, 21], [69, 26], [71, 31], [73, 36]]);
const N = BACK.length - 1;
const on = (line, k) => {
  const i = min(N - 1, floor(k * N));
  const f = k * N - i;
  return [line[i][0] + (line[i + 1][0] - line[i][0]) * f, line[i][1] + (line[i + 1][1] - line[i][1]) * f];
};
const key = (x, y) => floor(y) * 100 + floor(x);
/** Every pixel of the wave: [which way it faces, right and down; pixels across from its back; how far along from the eave (0) to the tip (1)]. */
const WAVE = new Map();
const WIDE = [];
for (let n = 0; n <= 900; n++) {
  const k = n / 900;
  const [a, b] = [on(BACK, k), on(FACE, k)];
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const wide = sqrt(dx * dx + dy * dy) || 1;
  WIDE.push(wide);
  for (let s = 0; s <= wide * 2; s++) {
    const u = s / (wide * 2);
    const [x, y] = [a[0] + dx * u, a[1] + dy * u];
    const off = abs(x - floor(x) - 0.5) + abs(y - floor(y) - 0.5); // of all that fall in a pixel, the one nearest its middle speaks for it
    const old = WAVE.get(key(x, y));
    const c = (u * 2 - 1) * 0.96;
    if (!old || off < old[4]) WAVE.set(key(x, y), [(dx / wide) * c, (dy / wide) * c, u, k, off]);
  }
}
/** The threads of water drawn up into a breaker: [how far across, where along it one starts and stops, how much lighter]. */
const THREADS = [[0.17, 0.2, 0.52, 2], [0.3, 0.02, 0.3, 1], [0.42, 0.26, 0.7, 1], [0.54, 0.04, 0.42, 1], [0.78, 0.1, 0.56, 1], [0.8, 0.62, 0.86, 1]];
const flowing = (m) =>
  grained(m, (u, k, tone) => {
    const wide = WIDE[round(k * 900)];
    for (const [at, from, to, up] of THREADS) if (k > from && k < to && abs(u - at) * wide < 0.6) return min(5, tone + up);
    return tone;
  });
const BODY = [flowing(DEEP), flowing(M.aqua)];

/** White water: round lumps, [x, y, r], each lying over the ones before it, with its shade at the lower right. */
function froth(t, list) {
  const within = (x, y, [a, b, r]) => (x - a) * (x - a) + (y - b) * (y - b) < r * r;
  const is = (x, y) => list.some((one) => within(x, y, one));
  const x0 = min(...list.map(([x, , r]) => x - r));
  const y0 = min(...list.map(([, y, r]) => y - r));
  const x1 = max(...list.map(([x, , r]) => x + r));
  const y1 = max(...list.map(([, y, r]) => y + r));
  return model(t, x0, y0, x1 - x0, y1 - y0, (x, y) => {
    if (!is(x, y)) return null;
    if (!is(x + 0.9, y + 1.2)) return [1, 0, 0];
    if (!is(x + 2.2, y + 3)) return [2, 0, 0];
    let top = null;
    for (const one of list) if (within(x, y, one)) top = one;
    return [((x - top[0]) * 0.62 + (y - top[1]) * 0.78) / top[2] > 0.7 ? 2 : 4, 0, 0];
  }, FOAM, { bounce: false });
}

// The tube: how far a spot is from the light at its end, and where you look into it.
const tube = (x, y) => {
  const [u, v] = [(x - 58) / 27, (y - 44) / 26];
  return sqrt(u * u + v * v);
};
const inTube = (x, y) => {
  const [a, b] = [x - 84, y - 42];
  return a * a + b * b > 22 * 22 && x > 30 && y > 16 && x < 70 && y < 56 && !WAVE.has(key(x, y));
};

/** The instructor, 20 by 14: ears back, shades on, has done this before. */
const DOG = [
  ".............hhhh...",
  "...........hhhHHhh..",
  "...........hkkkkkkk.",
  "..........ehkkhhkkn.",
  ".t......eeeoHHHHHwn.",
  "tt.....eeeeohhhwww..",
  "t......eee.oHhhpp...",
  "tt......e..ohhhp....",
  ".tthhhhhhhhhhh......",
  "..hHHHHHhhhwww......",
  "..hhhhhhhhhwww......",
  "..ohh....hhoww......",
  "..oh.....ho.hh......",
  ".wwo....wwo.www.....",
];
/** The pupil, 17 by 21, on the way back to the beach by air. */
const PUPIL = [
  "............ff...",
  "...........fff...",
  "...........ww....",
  "..ff......wWw....",
  ".fff.....wWw.....",
  "..wWw...wWw......",
  "...wWw.wWw.......",
  "....wWwWw........",
  "....wWWwb........",
  "....wWWwb........",
  "....yyyyy........",
  "f...wWWwb.......f",
  "ff..wWWwb.ww...ff",
  ".fwwwWWwbbwwwwwf.",
  "..wwwWWwb..www...",
  ".....fff.........",
  "....ffmmf........",
  "....fkffkf.......",
  "....hffffh.......",
  "....hhhhhh.......",
  ".....hh.hh.......",
];

/** What the pupil was standing on. */
const LOOSE = [
  "........www",
  ".......wooo",
  "......wooo.",
  ".....bbooo.",
  "....bbboo..",
  "...wobbo...",
  "..wooobb...",
  ".wooooo....",
  ".woooo.....",
  ".oooo......",
  ".ooo.......",
];
/** Two suits hung up to dry: one with two legs, one with four. */
const SUITS = {
  long: [
    "..aa...aa..",
    ".bbbaaabbb.",
    "bbbbbabbbbd",
    "bbbbbabbbbd",
    "bbccbabccbd",
    "bb.cbabc.bd",
    "bb.bbabd.bd",
    "bd.bbabd.bd",
    "aa.bbabd.aa",
    "...bbbbd...",
    "...bbbbd...",
    "..bbbbbbd..",
    "..bbb.bbd..",
    "..bbb.bbd..",
    "..bb...bd..",
    "..bb...bd..",
    "..bb...bd..",
    "..bb...bd..",
    "..aa...aa..",
  ],
  short: [
    ".bbbbbbbbb..",
    "abbbbbbbbbba",
    "abbaaaaaabba",
    "abbbbbbbbbbd",
    ".bbbbbbbbbd.",
    ".bbdd..bbdd.",
    ".bbdd..bbdd.",
    ".bbdd..bbdd.",
    ".bbdd..bbdd.",
    ".aacc..aacc.",
  ],
};

/** The wave, 80 by 60, and everybody on it. */
function wave(t) {
  model(t, 28, 12, 50, 48, (x, y) => {
    if (!inTube(x, y)) return null;
    const r = tube(x, y);
    const line = [0.55, 0.84].some((at) => abs(r - at) < 0.024 && x < 58); // the water goes round with the curl
    return [(r > 1 ? 1 : r > 0.7 ? 2 : r > 0.4 ? 3 : 4) + (line ? 1 : 0), 0, 0];
  }, M.aqua, { bounce: false });
  model(t, 0, 0, 80, 60, (x, y) => WAVE.get(key(x, y))?.slice(0, 4) ?? null, (u, k) => BODY[u > 0.68 && k > 0.1 ? 1 : 0]);
  // the lip: fat and white, and heaviest where it is about to land
  froth(t, [
    [70, 39, 3.4], [66, 34, 3], [73, 33, 5.2], [67, 28.5, 3.8], [73, 25, 6], [64, 22, 3.6], [70, 17, 7.2], [57, 17, 3], [62, 11.5, 7.2], [50, 14, 2.6], [50, 8.2, 5], [54, 8, 5.8], [46, 7.4, 5], [43, 12, 2], [39, 7.6, 4], [33.5, 10, 3.2], [29.5, 13.5, 2],
  ]);
  // on some nights the surf glows by itself
  [0.46, 0.72, 0.96, 1.2, 1.42].forEach((r, step) => flood(t, 26, 8, 54, 50, "cyan", step, (x, y) => tube(x, y) < r && (step > 2 || inTube(x, y))));
  // the instructor, in the tube
  add(t, 33, 27, 34, 22, (s) => {
    model(s, 0, 14, 30, 6, (x, y) => {
      const at = [[2, 15], [5, 16.2], [12, 17], [20, 16.4], [26, 15], [29, 13.6]];
      const i = max(0, min(4, at.findIndex(([a]) => a > x) - 1));
      const k = (x - at[i][0]) / (at[i + 1][0] - at[i][0]);
      const mid = at[i][1] + (at[i + 1][1] - at[i][1]) * k;
      const half = x < 4 ? 1.1 : x > 26 ? 1 : 1.9;
      return abs(y - mid) > half || x < 1 || x > 29 ? null : [y < mid - half + 1.1 ? 4 : y < mid + half - 1.2 ? 3 : 2, x, 0];
    }, (u) => (u > 18 && u < 22 ? M.berry : M.yellow), { bounce: false });
    s.stamp(5, 1, DOG, { h: P.s3, H: P.s4, o: P.s2, e: P.s1, w: P.cream, k: P.plum1, n: P.ink, p: P.pinkL, t: P.s3 });
    DOG.forEach((row, j) => [...row].forEach((c, i) => c !== "." && (row[i + 1] ?? ".") === "." && s.glow(5 + i, 1 + j, litBy(P.s5, "cyan", 1))));
  }, { shadow: [0, 2] });
  // the sea all this came out of, full to the eave
  const top = curve([[0, 50], [12, 51], [28, 50], [44, 47.6], [60, 48], [72, 46.4], [80, 47]]);
  model(t, 1, 44, 77, 16, (x, y) => {
    const end = max(0, x - 74) + max(0, 4 - x);
    const d = y - top(x) - end * end * 0.35;
    if (d < 0) return null;
    const crest = [[8, 20], [34, 52], [60, 71]].some(([a, b]) => d > 3 && d < 4 && x > a && x < b) || [[22, 33], [50, 58]].some(([a, b]) => d > 6 && d < 7 && x > a && x < b);
    return [d < 1 ? 5 : d < 2.4 ? 4 : crest ? 4 : d < 5.4 ? 3 : 2, x, y];
  }, { tones: [P.sea1, P.sea1, P.sea2, P.sea3, P.sea4, P.white] }, { bounce: false });
  // and the wind takes the top off it
  later(t, (s, dx, dy) => {
    for (const [x, y, r] of [[25, 9, 2], [21, 14, 2], [29, 4, 2], [35, 2, 1], [18, 20, 1]]) s.rect(x + dx, y + dy, r, r, P.white).rect(x + dx, y + dy + r, r, 1, P.sea4);
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// The shack
// ---------------------------------------------------------------------------------------------------------------------

/** Driftwood: no two planks off the same boat. */
const DRIFT = [M.timber, M.pine, darker(M.sand), M.pine, M.timber, darker(M.aqua), M.pine, M.timber, darker(M.sand), M.pine].map((m) => planks(m, { w: 7 }));
const driftwood = (u) => DRIFT[((floor(u / 7) % 10) + 10) % 10];

/** A surfboard leaning on the wall, nose up: `paint(x, y)` picks the material, counted from its middle and its nose. */
function longboard(t, x, base, h, lean, paint) {
  add(t, x, base - h, 14, h + 1, (s) => {
    model(s, 0, 0, 14, h, (px, py) => {
      const k = (py - 0.5) / h;
      const mid = 7 + lean * (0.5 - k);
      const half = 3.9 * sqrt(max(0, 1 - (k * 2 - 1) * (k * 2 - 1) * (k < 0.5 ? 0.98 : 0.8)));
      const d = (px - mid) / (half || 1);
      return abs(d) > 1 || k < 0 || k > 1 ? null : [d * 0.8, 0, px - mid, py];
    }, paint);
  }, { shadow: [2, 0] });
}

export const BUILDINGS = {
  /** A shack with a breaker for a roof, an instructor who makes it look easy and a pupil who does not. */
  surf_lesson() {
    const b = plot(5, 4, { rise: 48 });
    wall(b, { y: 50, m: driftwood, bow: 2 });
    under(b, 5, 70, 72, 4);
    add(b, 0, 0, 80, 60, wave, { shadow: null });
    add(b, 1, 3, 17, 21, (s) => s.stamp(0, 0, PUPIL, { w: P.berry, W: P.pink, b: P.wine, y: P.yellow, f: P.s5, m: P.wine, k: P.ink, h: P.honey }), { shadow: null });
    add(b, 1, 28, 11, 11, (s) => s.stamp(0, 0, LOOSE, { o: P.orange, w: P.yellow, b: P.cream }), { shadow: null });
    const sign = board(b, { face: P.cream, frame: M.orange, ink: P.navy });
    door(b, { w: 18, h: 35, kind: "single", glass: "round", m: M.yellow, who: "front" });
    longboard(b, 2, 109, 35, 2, (u) => (abs(u) < 1 ? M.cream : M.pink));
    longboard(b, 10, 110, 34, -1, (u, v) => ((v > 9 && v < 13) || (v > 15 && v < 17) ? M.berry : M.mint));
    longboard(b, 17, 109, 33, -3, (u, v) => (v > 20 ? M.orange : M.yellow));
    for (let x = 51; x < 75; x++) b.set(x, x > 55 && x < 71 ? 78 : 77, P.stone2);
    for (const [x, y, w, h, rows] of [[52, 78, 11, 19, SUITS.long], [63, 79, 12, 10, SUITS.short]])
      add(b, x, y, w, h, (s) => s.stamp(0, 0, rows, { a: P.pinkL, b: P.berry, c: P.pink, d: P.wine }), { shadow: [1, 1] });
    tufts(b, [7, 72]);
    return done(b, { sign });
  },
};
