/**
 * The house on the Heights: where the show lives. A mansion, two wings either side of a tower that wears a heart for a
 * crown; and the right-hand wing is a picture of one, painted on a board and propped up from behind.
 */
import { LIGHT, P } from "../palette.mjs";
import {
  M, add, arc, bay, board, both, clay, darker, done, door, festoon, grained, heart, lip, model, pane, pipe, plot, pool, sandbags,
  searchlight, tonesOf, tufts, under, wall,
} from "./kit.mjs";

const { abs, floor, max, min, round, sqrt } = Math;
const mod = (a, n) => ((a % n) + n) % n;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const WALLS = darker(M.cream, -1);
/** What somebody in a window is at night. */
const DARK = "#572f5c";

// ---------------------------------------------------------------------------------------------------------------------
// Roofs
// ---------------------------------------------------------------------------------------------------------------------

/** Fat round tiles, ten wide and seven tall: is (u, v) in the line of shade a row throws on the next? */
const seam = (u, v) => {
  const f = (mod(u + (mod(floor(v / 7), 2) ? 5 : 0), 10) / 10) * 2 - 1;
  return mod(v, 7) + 2.4 * f * f >= 5.8;
};
const TILES = grained(M.pink, (u, v, tone) => (seam(u, v) ? tone - 1 : tone));

/** Inside an upside-down heart `w` by `h`, its tip at the top drawn out a little, its cleft cut `notch` deeper. */
const crownShape = (w, h, notch) => {
  const f = heart(w, h);
  return (i, j) => {
    const pull = j < h * 0.5 ? (0.22 * (h * 0.5 - j)) / (h * 0.5) : 0;
    const lift = notch * max(0, 1 - abs(i - w / 2) / (w * 0.2));
    return f(w / 2 + (i - w / 2) * (1 + pull), h - j - lift);
  };
};

/**
 * The tower's crown: a heart standing on its lobes and rising to a point, in the same tiles as the wings, with a gold
 * rim all round it. Down in the cleft between the lobes the roof falls into a deep valley. (x, y) is its top left.
 */
function crown(t, x, y, w, h) {
  const inside = crownShape(w, h, 7);
  const is = (i, j) => inside(i + 0.5, j + 0.5);
  const cx = w / 2;
  const halfAt = (j) => {
    for (let i = 0; i < cx; i++) if (is(i, j)) return max(2, cx - i);
    return 2;
  };
  // the valley in the cleft, first: it lies behind the lobes, in their shade
  for (let j = floor(h * 0.6); j < h; j++)
    for (let i = floor(cx - 9); i < cx + 9; i++) if (!is(i, j)) t.set(x + i, y + j, j > h - 3 ? P.wine : i < cx ? P.berry : P.wine);
  model(t, x, y, w, h, (px, py) => {
    const [i, j] = [floor(px - x), floor(py - y)];
    if (!is(i, j)) return null;
    const nx = clamp((i + 0.5 - cx) / halfAt(j), -1, 1) * 0.9;
    const ny = -0.72 + (j / h) * 0.98; // it looks up at the sky near its tip and down at the street under its lobes
    const s = sqrt(nx * nx + ny * ny);
    return [nx * min(1, 0.96 / s), ny * min(1, 0.96 / s), i, j];
  }, TILES);
  const G = tonesOf(M.gold);
  const near = (i, j, r) => {
    for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) if (a * a + b * b <= r * r && !is(i + a, j + b)) return true;
    return false;
  };
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      if (!is(i, j) || !near(i, j, 2)) continue;
      // the rim takes the sun on the left and up top, and goes brown round the right and under the lobes
      let tone = i + 0.5 < cx ? (j < h * 0.62 ? 4 : 3) : j < h * 0.3 ? 3 : 2;
      if (near(i, j, 1)) tone -= 1;
      if (j > h * 0.8) tone -= 1;
      t.set(x + i, y + j, G[clamp(tone, 1, 5)]);
    }
}

/** A gold heart set on the crown's point, a heart of pink glass in it that is a lamp at night: over the trees, the house's star. 26 by 22. */
function finial(t) {
  clay(t, 1, 0, heart(24, 21), M.gold, { w: 24, h: 21, puff: 5 });
  const core = heart(14, 11);
  for (let j = 0; j < 11; j++)
    for (let i = 0; i < 14; i++) {
      if (!core(i + 0.5, j + 0.5)) continue;
      const [dx, dy] = [(i + 0.5 - 5) / 7, (j + 0.5 - 3.5) / 5.5];
      const d = dx * dx + dy * dy;
      const edge = !core(i - 0.5, j + 0.5) || !core(i + 1.5, j + 0.5) || !core(i + 0.5, j + 1.5);
      t.set(6 + i, 4 + j, edge ? P.berry : d < 0.25 ? P.pinkP : d < 1.1 ? P.pinkL : P.pink);
      t.beam(6 + i, 4 + j, d < 0.3 ? P.white : d < 1.2 ? LIGHT.pink.hot : LIGHT.pink.core, "pink", edge ? 5 : 0);
    }
  t.rect(9, 6, 2, 2, P.white);
}

/**
 * A wing's roof: a fat pink loaf with its top sliced off for a terrace, checked pink and cream. `side` is the end that
 * stands free (-1 the left, 1 the right): its side leans in toward the top, the other end runs on under the tower.
 */
function loaf(t, { x, y, w, h, deep, side }) {
  const lean = (py) => {
    const k = min(1, max(0, (y + deep + 4 - py) / (deep + 4)));
    return 7 * k * k;
  };
  model(t, x, y, w, h, (px, py) => {
    const free = side < 0 ? px - x : x + w - px;
    const a = free - lean(py);
    const c = py - y;
    if (a < 0 || px < x || px > x + w || c < 0 || c > h || (a < 6 && c < 6 && (6 - a) * (6 - a) + (6 - c) * (6 - c) > 36)) return null;
    const turn = a < 15 ? (1 - a / 15) * side : 0;
    return [turn * abs(turn) * 0.9, c < deep ? -0.8 : -0.75 + ((c - deep) / (h - deep)) * 0.8, px, c < deep ? 3 : c + 3 + (h - deep) * 0.1];
  }, TILES, { bounce: false });
  for (let j = 3; j < deep - 1; j++) {
    const inset = 5 + floor(lean(y + j));
    const [from, to] = side < 0 ? [x + inset, x + w] : [x, x + w - inset];
    for (let px = from; px < to; px++) {
      const tone = mod(floor(px / 5) + floor(j / 3), 2) ? P.pinkP : P.white;
      const back = j < 5 || (side < 0 ? px < from + 2 : px >= to - 2);
      t.set(px, y + j, back ? (tone === P.white ? P.stone2 : P.pinkL) : tone);
    }
  }
  t.hline(side < 0 ? x + 11 : x, y + 2, w - 11, P.berry);
}

/** The pool is a heart too, of course, seen from the street: 36 by 15. `lit`: a real one, that shines at night. */
function heartPool(t, lit) {
  const [rim, deep] = [heart(34, 14), heart(28, 10)];
  for (let y = 0; y < 14; y++) for (let x = 0; x < 34; x++) if (rim(x + 0.5, y + 0.5)) t.set(x + 1, y + 1, y > 10 ? P.stone2 : P.white);
  for (let y = 0; y < 10; y++)
    for (let x = 0; x < 28; x++) {
      if (!deep(x + 0.5, y + 0.5)) continue;
      const dim = !deep(x + 0.5, y - 1.5);
      const ripple = mod(x + y * 5, 13) < 5 && y % 3 === 1;
      t.set(x + 4, y + 3, dim ? P.sea1 : ripple ? P.white : P.sea2);
      if (lit) t.beam(x + 4, y + 3, dim ? "#50b5c6" : ripple ? LIGHT.cyan.hot : LIGHT.cyan.core, "cyan", 3, { soft: true });
    }
}

// ---------------------------------------------------------------------------------------------------------------------
// Who lives here
// ---------------------------------------------------------------------------------------------------------------------

/** A room full of lamplight: brightest under the ceiling. */
const lamplit = (s) => both(both(s, 0, 0, s.w, s.h, [P.sea2, LIGHT.window.core]), 0, 0, s.w, 7, [P.sea1, LIGHT.window.hot]);

/** Through the right-hand window: a pair who were getting on so well. 27 by 28. */
function quarrel(s) {
  lamplit(s);
  s.stamp(0, 3, [
    "...hhhh.......",
    "..hhhhhh......",
    "..hhhhhh......",
    "..hhhfff......",
    "..hhhfkf......",
    "...hhffff.....",
    "....ffff......",
    "....fff.......",
    "...ccccc....ff",
    "..cccccccccff.",
    "..ccccccccc...",
    "..cccccc......",
    "..cccccc......",
    "..cccccc......",
    "..fccccc......",
    "..ffcccc......",
    "...ffccc......",
    "...jjjjj......",
    "...jjjjjj.....",
    "...jjjjjj.....",
    "..jjjjjjj.....",
    "..jjj.jjj.....",
    "..jjj.jjj.....",
    "..jjj..jjj....",
    "..jjj..jjj....",
  ], { h: [P.s1, DARK], f: [P.s5, DARK], k: [P.ink, DARK], c: [P.pink, DARK], j: [P.violet, DARK] });
  s.stamp(14, 2, [
    "....hhhh.....",
    "...hhhhhhh...",
    "...fffhhhh...",
    "...fkfhhhh...",
    "..ffffhhhh...",
    "...ffffhhhh..",
    "....fff.hhh..",
    "f....ff..hh.f",
    "ff..ccccc..ff",
    ".f.ccccccc.f.",
    ".ccccccccccc.",
    "..ccccccccc..",
    "....ccccc....",
    "....ccccc....",
    "....ccccc....",
    "....ccccc....",
    "...ccccccc...",
    "...ccccccc...",
    "...ccccccc...",
    "..ccccccccc..",
    "..ccccccccc..",
    "..ccccccccc..",
    "...ff...ff...",
    "...ff...ff...",
    "...ff...ff...",
    "...ff...ff...",
  ], { h: [P.honey, DARK], f: [P.s7, DARK], k: [P.ink, DARK], c: [P.yellow, DARK] });
}

/** Through the left-hand one: there is always one with a guitar. */
function serenade(s) {
  lamplit(s);
  s.stamp(4, 3, [
    "....hhhhh...........",
    "...hhhhhhhh.........",
    "..hhhhhhhhh.........",
    "..hhhffffh........g.",
    "..hhfffkf........gg.",
    "...hfffff.......gg..",
    "....ffff.......gg...",
    "....fff.......gg....",
    "...ccccc.....gg.....",
    "..ccccccc...ggf.....",
    ".ccccccccc.ggff.....",
    ".cccccccccggcc......",
    ".ccccgggggcc........",
    ".cccgggggggc........",
    ".cccggkkggg.........",
    ".ffggkkkgggg........",
    "..ffggkkgggg........",
    "...gggggggg.........",
    "...jgggggjjjj.......",
    "..jjjjjjjjjjjj......",
    "..jjjjjjjjjjjj......",
    "..jjjjj...jjjj......",
    "...ss......jjj......",
    "...ss......jjj......",
    "...ss......jjj......",
  ], { h: [P.s0, DARK], f: [P.s4, DARK], k: [P.ink, DARK], c: [P.sea4, DARK], g: [P.orange, DARK], j: [P.blue, DARK], s: [P.s2, DARK] });
}

/** Behind the big heart: drapes, the good chandelier, and two who have forgotten the cameras. 42 by 32. */
function lastDance(s) {
  for (let y = 0; y < s.h; y++)
    for (let x = 0; x < s.w; x++) {
      const dx = abs(x + 0.5 - s.w / 2);
      const cloth = dx > 13.5 - y * 0.16 + (y > 14 ? (y - 14) * 0.08 : 0);
      const pleat = mod(x < s.w / 2 ? x : s.w - 1 - x, 4);
      const d = dx * dx + (y - 11) * (y - 11) * 1.2;
      s.set(x, y, cloth ? (pleat === 0 ? P.pink : pleat === 3 ? P.wine : P.berry) : d < 70 ? P.pinkL : P.pink);
      s.glow(x, y, cloth ? (pleat === 3 ? "#bc2364" : "#f26595") : d < 34 ? P.white : d < 120 ? LIGHT.pink.hot : d < 260 ? "#ffa7c9" : LIGHT.pink.core);
    }
  s.stamp(13, 3, [
    ".......gg.......",
    ".w....gggg....w.",
    ".y.w..gyyg..w.y.",
    ".g.y.ggyygg.y.g.",
    ".gggggggggggggg.",
    "..g..gggggg..g..",
    "......gwwg......",
  ], { g: [P.honey, "#ffcf6b"], y: [P.yellow, P.white], w: [P.white, P.white] });
  s.stamp(7, 10, [
    "....ggggg......hhhhh......",
    "...ggggggg....hhhhhhh.....",
    "..ggggggfff..fffhhhhhh....",
    "..gggggffkf..fkffhhhhh....",
    "..ggggffffff.fffffhhhhh...",
    "..ggggfffff..ffffhhhhhh...",
    "...ggffffff..ffffhhhhhh...",
    "....fffff.....ffffhhhhh...",
    ".....fff.......ff.hhhhh...",
    "....jjjj......cccc.hhhh...",
    "..jjjjjjjjfffcccccc.hh....",
    "..jjjjjjjjjffccccccc.h....",
    ".jjjjjjjjjccccccccc.......",
    ".jjjjjjjjcccccccccc.......",
    "..jjjjjjjccccccccc........",
    "...jjjjjjcccccccc.........",
    "....jjjjjccccccc..........",
    ".....jjjjccccc............",
    "......jjjcccc.............",
    ".......jjccc..............",
  ], { g: [P.s0, DARK], h: [P.s3, DARK], f: [P.s5, DARK], k: [P.ink, DARK], j: [P.plum1, DARK], c: [P.white, DARK] });
}

/** On the balcony: told to look wistful until somebody says cut, and not having to try. 16 by 17, elbows on the rail. */
const WISTFUL = [
  "....oooooo......",
  "..ooohhooooo....",
  ".oohhoooooooo...",
  ".ohooofffffoo...",
  ".ooooffffffffo..",
  ".ooooffkffkffo..",
  ".ooooffkffkff...",
  ".oooofpfffffp...",
  ".ooooffffmff....",
  ".ooooo.ffff.ff..",
  ".oooooo.ff.fff..",
  ".ooooccccccff...",
  ".ooocCCcccccff..",
  ".ooCCcccccccff..",
  "..oCccccccccfff.",
  "ffcccccccccccfff",
  "ffffccccccffffff",
];

// ---------------------------------------------------------------------------------------------------------------------
// And who films them
// ---------------------------------------------------------------------------------------------------------------------

/** A studio lamp on a tall stand, tipped down at the balcony: that is the moonlight. 26 by 48. */
function moon(t) {
  const K = tonesOf(M.steel);
  t.rect(8, 14, 2, 30, K[1]).vline(8, 14, 30, K[2]);
  t.stamp(2, 40, ["......ss......", ".....s..s.....", "....ss..ss....", "...ss....ss..."], { s: K[1] });
  for (let y = 0; y < 26; y++)
    for (let x = 0; x < 26; x++) {
      const [dx, dy] = [x + 0.5 - 10, y + 0.5 - 10];
      const a = dx * 0.78 + dy * 0.62; // along the lamp, and across it
      const c = dy * 0.78 - dx * 0.62;
      const r = abs(c);
      const back = a < -3 ? (-3 - a) / 5 : 0;
      const flap = r - (a - 6) * 0.42;
      if (a > -8 && a <= 4 && r < 6 * sqrt(max(0, 1 - back * back))) t.set(x, y, c < -3.4 ? P.plum4 : c < 1 ? P.plum3 : c < 4 ? P.plum2 : P.plum1);
      else if (a > 4 && a <= 6 && r < 6.6) t.set(x, y, c < 0 ? P.yellow : P.honey);
      else if (a > 6 && a <= 8 && r < 5.4) t.set(x, y, P.white).beam(x, y, P.white, "window", 3);
      else if (a > 5 && a < 12 && flap > 5.6 && flap < 7.6) t.set(x, y, P.slate1);
    }
}

/** Up on the crane: the camera, and the one who has been sitting behind it since six. 27 by 20. */
const CREW = [
  "..................tttt.....",
  ".......rr..rr....tttTtt....",
  "......rssrrssr..ttttttt....",
  "......rssrrssr....ffhhh....",
  ".......rrrrrr.....fkhhh....",
  "...kgppppppppppp..fffhh....",
  ".wwkgpPPPPPppppp...ff......",
  ".WwkgppppppppppqkkCvvv.....",
  ".WwkgpppppppppqqffffCvvv...",
  "...kgqqqqqqqqqqq...vvvvvv..",
  "........sS.........vvvvvv..",
  "........sS........vvvvvvv..",
  "........sS...jjjjjjvvvvvb..",
  "........sS..jjjjjjjjjvvvb..",
  "........sS..jj....bbbbbbb..",
  "........sS..jj.......b.....",
  "........sS..jj.......b.....",
  "........sS.kkk.......b.....",
  "....SSSSSSSSSSSSSSSSSSSSSSS",
  "....DDDDDDDDDDDDDDDDDDDDDDD",
];
/** The crane itself, 55 by 51: a mast going down behind the painted wing, a long arm with its weights at the near end, and the crew at the far one. */
function crane(t) {
  const K = tonesOf(M.steel);
  t.rect(31, 28, 4, 23, K[2]).vline(31, 28, 23, K[3]).vline(34, 28, 23, K[0]);
  pipe(t, [[21, 23], [48, 34]], 2.6, M.steel, { soft: false });
  for (const k of [26, 38, 43]) t.set(k, 23 + round((k - 21) * 0.41), K[0]).set(k + 1, 23 + round((k - 20) * 0.41), K[0]);
  t.rect(30, 23, 7, 8, K[1]).hline(30, 23, 7, K[3]).vline(30, 24, 7, K[2]).rect(32, 26, 2, 2, K[4]);
  for (const x of [44, 48]) t.rect(x, 28, 4, 13, P.plum2).vline(x, 29, 12, P.plum3).hline(x, 28, 4, P.plum4).vline(x + 3, 28, 13, P.plum1);
  t.stamp(0, 2, CREW, { t: P.pink, T: P.pinkL, r: P.slate2, s: P.slate4, S: P.slate3, D: P.slate1, f: P.s3, k: P.slate1, h: P.s0, p: P.plum3, P: P.plum4, q: P.plum2, g: P.honey, w: P.sea4, W: P.sea2, v: P.yellow, C: P.sand3, j: P.blue, b: P.plum2 });
  t.set(13, 8, P.pink).beam(13, 8, LIGHT.pink.core, "pink", 4); // rolling
}

// ---------------------------------------------------------------------------------------------------------------------
// The wings: one real, one painted
// ---------------------------------------------------------------------------------------------------------------------

/** A wing, its front from `x` for `w`, its roof from `rx` for `rw`; `side` is its free end. The pool shines only if it is real. */
function wing(t, { x, w, rx, rw, side, real }) {
  wall(t, { x, y: 100, w, h: 51, m: WALLS, bow: 0, belly: 0 });
  pane(t, { x: x + (side < 0 ? 2 : w - 17), y: 112, w: 12, h: 28, shape: "arch", frame: M.pink, sill: M.blush, dark: true });
  loaf(t, { x: rx, y: 62, w: rw, h: 38, deep: 19, side });
  lip(t, rx, rw, 97, 4, M.gold, { r: 1 });
  under(t, x, w, 101, 4);
  add(t, rx + (side < 0 ? 9 : rw - 47), 63, 36, 15, (s) => heartPool(s, real), { shadow: null });
}

/**
 * What gives the right wing away, once you look: the board it is painted on. Its top edge and its end are bare wood
 * where the paint stops, its back is plain planks in the shade, and a jack stands behind it with sandbags on its foot.
 */
function propped(t, { from, paint, cut, base }) {
  const W = tonesOf(M.pine);
  const topOf = (x) => {
    let y = 0; // only the wings are drawn yet: the first solid row is the board's
    while (y < base && !t.solid(x, y)) y++;
    return y;
  };
  const tops = [];
  for (let x = from; x <= cut; x++) tops.push(topOf(x));
  // the jack first, so that the board hides its upright: a tall triangle of battens, its foot on the grass, sandbags on that
  const [jx, jy] = [cut - 3, base - 44];
  add(t, jx, jy, t.w - 1 - jx, base - jy + 1, (s) => {
    const [w, h] = [s.w, s.h];
    s.rect(0, 0, 4, h, W[3]);
    s.rect(0, h - 3, w, 3, W[4]).hline(0, h - 3, w, W[5]).hline(0, h - 1, w, W[2]);
    pipe(s, [[3, 1.5], [w - 1.5, h - 2]], 1.3, darker(M.pine, -1), { soft: false });
    const mid = floor(h * 0.52);
    s.rect(3, mid, floor(w * 0.5) - 1, 2, W[5]).hline(3, mid + 1, floor(w * 0.5) - 1, W[3]);
  }, { shadow: [1, 0] });
  sandbags(t, cut + 4, base, { w: t.w - cut - 5, rows: 2, long: 6 });
  // where the board is cut square: from the roof's own curve straight down to the grass
  for (let x = paint; x <= cut; x++) {
    const top = tops[x - from];
    for (let y = top; y <= base; y++) {
      // the front's edge, two pixels of bare board where the paint stops; then the back, one step cooler, a seam every 4
      const edgeOf = x < paint + 2;
      const seam = !edgeOf && mod(x - paint - 2, 4) === 3;
      let c = edgeOf ? W[x === paint ? 4 : 5] : seam ? W[0] : W[2];
      if (!edgeOf && x === cut) c = W[1];
      if (!edgeOf && (y === top || y === top + 1)) c = W[3];
      t.set(x, y, c);
    }
  }
  // the top of the board seen from above: two rows of bare wood all along it, over the painted roof
  for (let x = from; x < paint; x++) {
    const y = tops[x - from];
    if (y < base) t.set(x, y, W[5]).set(x, y + 1, W[4]);
  }
}

/**
 * The steps up to the door: four of them, each wider than the one above, the tread lit and the riser in shade; and the
 * red carpet down the middle of them, gold at its edges, run out to the street.
 */
function grandSteps(t, mid, top) {
  const S = tonesOf(M.stone);
  const G = tonesOf(M.gold);
  for (let k = 0; k < 4; k++) {
    const half = 21 + k * 7;
    const y0 = top + k * 3;
    for (let x = -half; x < half; x++) {
      const end = half - abs(x + 0.5); // how far from the step's end: its corners are round
      const off = abs(x + 0.5);
      for (let j = 0; j < 3 && y0 + j <= t.foot; j++) {
        if (end < 1.5 && j === 0) continue;
        // the back of a tread is in the shade of the riser above it, its nose catches the sun, the riser is dark
        let c = j === 2 ? S[2] : j === 0 ? S[4] : S[5];
        if (end < 2.5) c = j === 2 ? S[1] : S[3];
        if (off < 10) c = j === 2 ? P.wine : j === 0 ? P.berry : P.pink;
        if (off >= 9 && off < 10) c = j === 2 ? G[1] : G[j === 0 ? 2 : 3];
        t.set(mid + x, y0 + j, c);
      }
    }
  }
}

export const BUILDINGS = {
  the_house() {
    const b = plot(11, 6, { rise: 60 });
    // the wings: the left one real, with a pool in its terrace; the right one its picture, on a board
    wing(b, { x: 20, w: 20, rx: 14, rw: 47, side: -1, real: true });
    wing(b, { x: 136, w: 20, rx: 115, rw: 47, side: 1, real: false });
    propped(b, { from: 115, paint: 150, cut: 161, base: 150 });
    add(b, 1, 25, 26, 48, moon);
    add(b, 121, 11, 55, 51, crane, { shadow: null });
    // the tower, under a heart for a crown
    wall(b, { x: 60, y: 56, w: 56, h: 44, m: WALLS, bow: 0, plinth: null });
    lip(b, 57, 62, 54, 5, M.gold, { r: 1 });
    under(b, 60, 56, 59, 4);
    crown(b, 58, 18, 60, 38);
    add(b, 75, 1, 26, 22, finial, { shadow: null });
    pane(b, { x: 64, y: 58, w: 48, h: 38, shape: "heart", frame: M.gold, thick: 3, sill: null, light: "pink", back: [P.pink, LIGHT.pink.core], reach: 5, inside: lastDance });
    // the middle comes forward to carry the balcony
    bay(b, { x: 36, y: 92, w: 104, m: WALLS, out: 4 });
    under(b, 37, 102, 94, 5);
    const rim = arc(33, 110, 2);
    pool(b, 63, 74, 16, 15, "window", { test: (x) => x > 52 });
    add(b, 55, 66, 16, 17, (t) => t.stamp(0, 0, WISTFUL, {
      o: [P.plum1, "#572f5c"], h: [P.plum2, "#99588a"], f: [P.s5, "#edbf94"], k: [P.ink, P.ink], p: [P.terra3, "#fe9ab3"], m: [P.berry, P.pink], c: [P.sea3, P.sea4], C: [P.sea4, P.white],
    }), { shadow: null });
    lip(b, 33, 110, (px) => 88 + rim(px), 6, M.cream, { r: 1 });
    for (let x = 34; x < 142; x++) {
      const y = 82 + rim(x);
      b.set(x, y, P.yellow).set(x, y + 1, P.honey);
      if (x % 5 === 0) b.vline(x, y + 2, 4, P.honey).vline(x + 1, y + 2, 4, P.s3);
    }
    for (let k = 0; k < 5; k++) festoon(b, 35 + k * 21.2, 84 + rim(35 + k * 21.2), 35 + (k + 1) * 21.2, 84 + rim(35 + (k + 1) * 21.2), { sag: 2, every: 7, lights: ["amber", "pink", "cyan"], wire: P.plum2 });
    const sign = board(b, { y: 94, face: P.berry, frame: M.gold, ink: P.cream });
    pane(b, { x: 106, y: 111, w: 31, h: 32, frame: M.pink, sill: M.blush, inside: quarrel });
    pane(b, { x: 39, y: 111, w: 31, h: 32, frame: M.pink, sill: M.blush, inside: serenade });
    door(b, {
      base: 143, w: 26, h: 35, kind: "double", glass: "arch", m: M.pink, frame: M.blush, step: null,
      peek: (s) => both(s, 0, 0, s.w, 4, [P.sea1, LIGHT.window.hot]),
    });
    grandSteps(b, 88, 144);
    searchlight(b, 17, 41, 63, 72, { w0: 8, w1: 24 });
    tufts(b, [22, 33, 143], { bloom: M.pink });
    return done(b, { sign, spill: LIGHT.pink.core });
  },
};
