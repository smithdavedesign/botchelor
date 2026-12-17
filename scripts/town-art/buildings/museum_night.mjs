/** The museum, after hours: the oldest thing in it has never fitted, and at night it looks out to see who has come. */
import { LIGHT, P } from "../palette.mjs";
import {
  M, Toy, add, banner, barrel, blocks, board, both, cast, clay, darker, done, door, facade, glazing, lightUp, pipe, plot, polygon, ring, showUp, spline, steps, uplight,
} from "./kit.mjs";

const { floor, max, sqrt } = Math;

/** Copper that has stood in sea air for a hundred years. */
const PATINA = { tones: [P.leaf0, P.leaf1, P.leaf2, P.sea3, P.sea4, P.white] };
/** Old bone: warmer than the stone. */
const BONE = { tones: [P.s3, P.s4, P.sand2, P.sand3, P.white, P.white] };
const BAR = P.leaf3;
const POT = [".yyyyh.", "y.yyh.h", "y.yyh.h", ".yyyyh.", "yyyyyhh", "yyyyyhh", ".yyyhh.", "..yhh..", ".yyhhh."];
const STAR = ["...y...", "...yh..", "yyyyyyh", ".yyyyh.", ".yyyyh.", ".yyhhh.", ".y...h."];

// ---------------------------------------------------------------------------------------------------------------------
// The skeleton
// ---------------------------------------------------------------------------------------------------------------------

/** A backbone along a path: a cord, and across it one knuckle after another, each with its spine on the outside of the bend (`out`: 1 or -1). [half its width, how far apart] from one end to the other. */
function backbone(t, path, [r0, gap0], [r1, gap1], out) {
  const pts = spline(path);
  const far = (i) => sqrt((pts[i + 1][0] - pts[i][0]) * (pts[i + 1][0] - pts[i][0]) + (pts[i + 1][1] - pts[i][1]) * (pts[i + 1][1] - pts[i][1]));
  let all = 0;
  for (let i = 0; i + 1 < pts.length; i++) all += far(i);
  pipe(t, path, (k) => (r0 + (r1 - r0) * k) * 0.42, darker(BONE));
  let next = 0;
  let gone = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const l = far(i);
    while (l && next <= gone + l) {
      const k = next / all;
      const f = (next - gone) / l;
      const [ux, uy] = [(pts[i + 1][0] - pts[i][0]) / l, (pts[i + 1][1] - pts[i][1]) / l];
      const [x, y] = [pts[i][0] + ux * l * f, pts[i][1] + uy * l * f];
      const [ox, oy] = [uy * out, -ux * out];
      const r = r0 + (r1 - r0) * k;
      add(t, 0, 0, t.w, t.h, (s) => {
        if (r > 1.6) pipe(s, [[x, y], [x + ox * (r + 2.4), y + oy * (r + 2.4)]], (q) => r * (0.5 - q * 0.22), BONE, { soft: false });
        pipe(s, [[x - ox * r * 0.6, y - oy * r * 0.6], [x + ox * r * 0.4, y + oy * r * 0.4]], r * 0.56, BONE, { soft: false });
      }, { shadow: null });
      next += gap0 + (gap1 - gap0) * k;
    }
    gone += l;
  }
}
const CRANIUM = [
  "...................bbbbbbb......",
  "...............bbbbbbbbbbbbb....",
  "............bbbbbbbbbbbbbbbbb...",
  ".........bbbbbbbbbbbbbbbbbbbbb..",
  "......bbbbbbbbbbbbbbbbbbbbbbbbb.",
  "....bbbbbbbbbbbbbbbbbbbbbbbbbbb.",
  "..bbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
  ".bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
  "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
  "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb.",
  "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbb..",
  ".bbbbbbbbbbbbbbbbbbbbbbbbbbbb...",
  ".b.bb.bb.bb.bb.bbbb.....bbbb....",
  ".b..b..b..b..b.........bbbb.....",
];
const JAW = [
  ".........................bbb....",
  ".b..b..b..b..b..........bbbb....",
  ".bbbbbbbbbbbbbbbbbbbbbbbbbbb....",
  ".bbbbbbbbbbbbbbbbbbbbbbbbbb.....",
  "..bbbbbbbbbbbbbbbbbbbbbb........",
  "....bbbbbbbbbbbbb...............",
];
/** Its head, in profile, snout to the left and down: it is looking at whoever is at the door. */
function skull(t) {
  const down = (i, k) => floor((31 - i) * k);
  const bit = (rows, k, y) => clay(t, 0, 0, (a, b) => rows[floor(b) - y - down(floor(a), k)]?.[floor(a)] === "b", BONE, { w: 32, h: 34, puff: 3.4 });
  bit(JAW, 0.36, 13);
  uplight(t, 13, 33, 22, "cyan", { tall: 0.6 }); // the glass shines up under its chin
  bit(CRANIUM, 0.26, 0);
  const hole = (cx, cy, rx, ry, c = P.plum1) => {
    for (let j = floor(cy - ry); j <= cy + ry; j++) for (let i = floor(cx - rx); i <= cx + rx; i++) if (((i + 0.5 - cx) / rx) * ((i + 0.5 - cx) / rx) + ((j + 0.5 - cy) / ry) * ((j + 0.5 - cy) / ry) < 1) t.set(i, j, c);
  };
  hole(18, 9.5, 5.2, 4.8);
  hole(6, 13, 2, 1.6);
  hole(26, 9.6, 1.8, 3);
  // whatever it is that looks out
  for (let j = 9; j < 13; j++) for (let i = 14; i < 18; i++) if ((i - 15.5) * (i - 15.5) + (j - 10.5) * (j - 10.5) < 4) t.set(i, j, P.plum3).beam(i, j, (i - 15) * (i - 15) + (j - 10) * (j - 10) < 2 ? LIGHT.amber.hot : LIGHT.amber.core, "amber", 7);
}
/** Where it came out: a star of nothing in the glass, pale where it broke. */
function hole(t, cx, cy, r) {
  const jag = [1, 0.6, 1.1, 0.56, 0.96, 0.6, 1.06, 0.5, 1, 0.62];
  const within = polygon(jag.map((k, n) => ring(cx, cy, r * k, r * k, n * 36, n * 36 + 1)[0]));
  for (let y = floor(cy - r - 2); y < cy + r + 2; y++)
    for (let x = floor(cx - r - 2); x < cx + r + 2; x++) {
      if (!t.solid(x, y)) continue;
      const on = (a, b) => within(x + 0.5 + a, y + 0.5 + b);
      if (on(0, 0)) t.set(x, y, P.navy).glow(x, y, P.navy);
      else if (on(1, 0) || on(0, 1)) t.set(x, y, P.white).glow(x, y, P.white);
    }
}
/** A column, 10 wide, `h` tall: it stands well out from the wall. The light from the door climbs it `lit` pixels. */
function pillar(t, cx, base, h, lit) {
  add(t, cx - 5, base - h + 1, 10, h, (s) => {
    const C = M.cream.tones;
    for (let j = 4; j < h - 4; j++) for (let i = 2; i < 8; i++) s.set(i, j, C[[4, 3, 4, 2, 3, 1][i - 2]]);
    for (const [y, x, w, c] of [[0, 0, 10, 4], [1, 0, 10, 3], [2, 1, 8, 2], [3, 1, 8, 1], [h - 4, 1, 8, 4], [h - 3, 1, 8, 2], [h - 2, 0, 10, 4], [h - 1, 0, 10, 2]]) s.hline(x, y, w, C[c]).set(x + w - 1, y, C[max(0, c - 2)]);
    if (lit) uplight(s, 5, h - 1, 40, "window", { tall: lit / 40, near: 3 });
  }, { shadow: [3, 0] });
}

/** What stands in the hall, one to a door: something that was whole once, and somebody who was somebody. */
const PLINTH = ["wwwwww", ".wwwc.", ".wwwc.", ".wwwc.", ".wwwc.", ".wwwc.", ".wwwc.", "wwwwwc", "wwwwwc"];
const EXHIBITS = [
  [".yyyy.", "..yy..", ".yyyy.", "yyyyyh", "yyyyyh", ".yyyh.", "..yh.."],
  ["..bbb.", ".bbbbb", "bbbbbb", ".bbbb.", "..bb..", ".bbbb.", "bbbbbb"],
];
const exhibit = (n) => (s) => {
  both(s, 0, 0, s.w, s.h, [P.sea1, LIGHT.window.core]);
  s.stamp(0, s.h - 16, [...EXHIBITS[n], ...PLINTH], { y: [P.terra3, P.terra1], h: [P.terra2, P.terra1], b: [P.white, P.plum3], w: [P.cream, P.stone0], c: [P.stone2, P.stone0] });
};

export const BUILDINGS = {
  museum_night() {
    const b = plot(7, 4, { rise: 48 });
    barrel(b, { x: 8, y: 23, w: 96, h: 30, m: glazing(M.sea, { w: 9, h: 8, bar: BAR }), bow: 0, r: 12, ribs: 0 });
    lightUp(b, 8, 23, 97, 30, "cyan", { bar: BAR });
    // the rest of it, behind the glass
    const inside = new Toy(112, 56);
    pipe(inside, [[12, 38], [20, 31], [32, 28], [50, 26], [70, 27], [84, 31], [92, 37]], 2, BONE);
    for (const x of [24, 30, 36, 42, 48, 54]) pipe(inside, [[x, 28], [x - 3, 33], [x - 2, 41], [x + 2, 47]], 1.1, BONE);
    for (let y = 0; y < 56; y++) for (let x = 0; x < 112; x++) if (inside.solid(x, y) && b.solid(x, y) && b.get(x, y) !== BAR) b.set(x, y, inside.get(x, y)).glow(x, y, P.navy);
    hole(b, 92, 37, 11);
    hole(b, 14, 38, 8);
    facade(b, { x: 5, peak: 35, drop: 13, shape: "straight", m: blocks(M.plaster, { h: 9 }), trim: PATINA, trimH: 4, bow: 0 });
    // its tail out of one end, its neck out of the other
    add(b, 0, 0, 112, 60, (t) => backbone(t, [[15, 39], [8.6, 31], [6.5, 21], [9, 11], [16, 5.4]], [3.2, 5.4], [0.9, 3.2], 1), { shadow: [1, 2] });
    add(b, 0, 0, 112, 60, (t) => backbone(t, [[92, 39], [100, 30], [101, 18], [94, 9], [83, 9.6]], [4.4, 6], [3.4, 5], 1), { shadow: [2, 2] });
    add(b, 50, 3, 33, 36, skull, { shadow: [2, 3] });
    cast(b, 8, 68, 96, 37, undefined, 2);
    const sign = board(b, { y: 53, face: P.cream, frame: PATINA, ink: P.plum1 });
    const hall = [exhibit(0), exhibit(1)];
    door(b, { base: 104, w: 24, h: 34, kind: "double", glass: "tall", m: PATINA, frame: M.cream, peek: (s) => hall.shift()(s) });
    steps(b, { w: 94, n: 3, tall: 2, out: 3, m: M.plaster });
    for (const [x, lit] of [[10, 0], [29, 14], [39, 25], [73, 25], [83, 14], [102, 0]]) pillar(b, x, 104, 36, lit);
    for (const [x, m, rows] of [[14, M.berry, POT], [87, M.blue, STAR]]) {
      banner(b, x, 70, 11, 29, m, { hem: M.gold });
      b.stamp(x + 2, 76, rows, { y: P.yellow, h: P.honey });
      for (const [y, h, k] of [[70, 12, 0.94], [82, 5, 0.78], [87, 4, 0.6]]) showUp(b, x, y, 11, h, "window", k); // its own picture lamp
    }
    return done(b, { sign });
  },
};
