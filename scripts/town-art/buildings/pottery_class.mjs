/** The pottery class: a brick bottle kiln bulging up through the roof of a workshop, and beside it the first thing anybody ever made here. */
import { LIGHT, P } from "../palette.mjs";
import { M, add, board, both, curve, darker, dice, door, done, grained, hip, icon, later, lathe, litBy, model, mouth, pane, pipe, plinth, plot, tiles, tufts, uplight, wall } from "./kit.mjs";

const { abs, floor, max, min, sqrt } = Math;

const CLAY = darker(M.terra, -1);

// ---------------------------------------------------------------------------------------------------------------------
// The kiln
// ---------------------------------------------------------------------------------------------------------------------

/** Firebrick: most of the courses show, and half the joints. */
const firebrick = (tones) =>
  grained({ tones }, (u, v, tone) => {
    const row = floor(v / 4);
    const along = floor(u + 200 + (row % 2) * 4);
    const one = floor(along / 8);
    if (floor(v) % 4 === 3) return dice(floor(one / 2), row, 3) < 0.72 ? tone - 1 : tone;
    if (along % 8 === 7) return dice(one, row, 5) < 0.5 ? tone - 1 : tone;
    return dice(one, row, 9) < 0.07 ? tone + 1 : tone;
  });
const BRICK = firebrick([P.wine, P.wine, P.terra1, P.terra2, P.terra3, P.s7]);
const SOOT = firebrick([P.plum1, P.plum1, P.wine, P.terra1, P.terra2, P.terra3]);
const SOFT = [-0.6, -0.18, 0.5, 0.9]; // less of everything in the shade than the kit has it: so much dark brick goes black
const kilnSkin = (u, v) => (v < 10 ? SOOT : v > 28 && v < 30.6 ? M.iron : BRICK);

/** What comes out of the top: slow, round and pale. One [x, y, radius] to each lump of it. */
const smoke = (t, lumps) =>
  later(t, (s, dx, dy) => {
    for (let y = 0; y < 16; y++)
      for (let x = 0; x < s.w; x++) {
        let best = null;
        for (const [cx, cy, r] of lumps) {
          const [a, b] = [(x + 0.5 - cx) / r, (y + 0.5 - cy) / r];
          const d = a * a + b * b;
          if (d <= 1 && (!best || d < best[0])) best = [d, a + b * 1.3];
        }
        if (!best) continue;
        s.day.set(x + dx, y + dy, best[1] > 0.7 ? P.stone2 : best[1] > -0.3 ? P.stone3 : P.white);
        s.lit.clear(x + dx, y + dy);
      }
  });

// ---------------------------------------------------------------------------------------------------------------------
// The vase
// ---------------------------------------------------------------------------------------------------------------------

// Its middle and its radius, row by row from the lip. Whoever made it looked away twice.
const AXIS = curve([[0, 5], [7, 3.5], [16, -2], [27, -1], [36, 2.5], [44, 2.5], [49, 0]]);
const RADIUS = curve([[0, 10], [3, 9], [9, 6], [15, 9], [22, 15], [28, 16.8], [34, 15], [41, 10], [45, 8.6], [49, 10]]);
// The glaze ran: [across, half as wide, how far down].
const RUNS = [[-13, 2.8, 27], [-7, 2.4, 22], [-1, 2.4, 24], [4, 2.2, 21], [9, 2.8, 41], [14.5, 2.8, 32]];
const glazed = (dx, v) =>
  v < (dx > 7 ? 26 : 17) || RUNS.some(([at, half, end]) => {
    const k = v > end - half ? (v - end + half) / half : 0;
    return k < 1 && abs(dx - at) < half * sqrt(1 - k * k) * (v > 20 ? 1 : 1.25);
  });
// Somebody picked it up before it was dry: d the shadow in the dent, g the grooves, h the edge that catches the sun.
const THUMB = [
  "....ddddd....",
  "..ddrrrrrdr..",
  ".drrgggggrrr.",
  "drrgrrrrrgrrh",
  "drgrrgggrrgrh",
  "drgrgrrrgrgrh",
  "drgrgrgrgrgrh",
  "drgrgrgrgrgrh",
  "drgrgrgrgrgrh",
  "drgrgrgrgrgrh",
  "drgrgrgrgrgrh",
  ".dgrgrgrgrgh.",
  ".rrrgrgrgrrh.",
  "..rrgrgrgrh..",
  "...rrrgrrh...",
  "....hhhhh....",
];

function vase(t, cx, y) {
  const at = (px, py) => {
    let v = py - y;
    for (let i = 0; i < 5; i++) {
      const n = min(1, abs(px - cx - AXIS(max(0, min(49, v)))) / RADIUS(max(0, min(49, v))));
      v = py - y - 0.3 * RADIUS(max(0, min(49, v))) * sqrt(1 - n * n);
    }
    if (v < -1 || v > 49) return null;
    v = max(0, v);
    return abs(px - cx - AXIS(v)) > RADIUS(v) ? null : [px - cx - AXIS(v), v];
  };
  const thrown = grained(CLAY, (u, v, tone) => (floor(v + u * 0.05) % 4 === 0 ? tone - 1 : tone));
  model(t, cx - 20, y - 2, 42, 58, (px, py) => {
    const on = at(px, py);
    if (!on) return null;
    const [dx, v] = on;
    const slope = (RADIUS(min(49, v + 1)) - RADIUS(max(0, v - 1))) / 2;
    const c = 1 / sqrt(1 + slope * slope);
    return [(dx / RADIUS(v)) * c, -slope * c * 0.8 + 0.1, dx, v];
  }, (dx, v) => (glazed(dx, v) ? M.blue : thrown), { steps: SOFT });
  t.stamp(cx - 7, y + 27, THUMB, { d: P.terra1, r: P.s7, g: P.terra2, h: P.cream });
  mouth(t, cx + AXIS(0), y, RADIUS(0), M.blue, { rim: 2, deep: 4, tilt: 0.3 });
}

// ---------------------------------------------------------------------------------------------------------------------
// Down here
// ---------------------------------------------------------------------------------------------------------------------

/** The class, week one to week five: one to each place along the sills. */
const WEEKS = [
  ["..mm..", ".mmmm.", "mmmmmM"],
  ["m....m.", "mm..mmM", ".mmmmM.", "..mMM.."],
  ["..mmM.", "...mM.", "..mmM.", ".mmmmM", ".mmmmM", "..mMM."],
  [".mmmM.", "..mM..", ".mmmM.", "mmmmMM", "mmmmMM", ".mmMM.", "..mM.."],
  [".bbbB.", "..bB..", "g.bB.g", "gbbbBg", "bwbbBB", "bwbbBB", ".bbBB.", "..bB..", ".bbBB."],
];
const onSill = (t, n, x, base) => add(t, x, base - WEEKS[n].length + 1, 7, WEEKS[n].length, (s) => s.stamp(0, 0, WEEKS[n], { m: P.s7, M: P.terra3, b: P.blueL, B: P.blue, w: P.white, g: P.yellow }), { shadow: null });

/** In the kiln: last week's lot on their shelf, in a fire that is never out. */
function firing(s) {
  for (let y = 0; y < s.h; y++)
    for (let x = 0; x < s.w; x++) {
      const k = y / s.h + (abs(x - s.w / 2) < s.w * 0.3 ? 0.12 : 0);
      s.set(x, y, k < 0.3 ? P.wine : k < 0.5 ? P.terra2 : k < 0.72 ? P.orange : P.yellow);
      s.glow(x, y, k < 0.3 ? "#df5722" : k < 0.5 ? P.orange : k < 0.72 ? LIGHT.amber.core : LIGHT.amber.hot);
    }
}

/** At the wheel: week one, about a second after it was going so well. */
function wheel(s) {
  both(s, 0, 0, s.w, s.h, [P.sea1, LIGHT.window.core]);
  both(s, 0, 0, s.w, 3, [P.navy, LIGHT.window.hot]);
  const lit = (c) => [c, litBy(c, "window", 0)];
  s.stamp(1, 1, [
    "......RRr......",
    "......Rrr......",
    "....RRRrrr.....",
    "...RRrrrrrr....",
    "...RrssssSr....",
    "...rskkskkr....",
    "...rsssscCr....",
    "....ssmsCS.....",
    ".....sssS......",
    "...aawwwwAA....",
    "..aaawwwwAAA...",
    "..aa..ccc.AA...",
    "..aa.ccccCsA...",
    "..sscccCCCss...",
    "....ccccCC.....",
    ".ggggggggggggg.",
    "..GGGGGGGGGGG..",
    ...Array(6).fill("......GGG......"),
  ], Object.fromEntries(Object.entries({ R: P.plum3, r: P.plum2, s: P.s7, S: P.s5, k: P.s0, m: P.s1, a: P.leaf3, A: P.leaf2, w: P.cream, c: P.terra3, C: P.terra2, g: P.slate4, G: P.slate2 }).map(([k, c]) => [k, lit(c)])));
}
/** Clay on the glass, and a drop on the frame. */
const FLUNG = [
  [8, 75, [".mm.", "lmmm", "mmmM", ".mM.", "..m.", "..M."]],
  [20, 76, ["..m..", ".lmm.", "lmmmm", "mmmmM", ".mmM.", "..m..", "..m..", "..M.."]],
  [17, 72, ["mm", "MM"]],
];

export const BUILDINGS = {
  pottery_class() {
    const b = plot(5, 4, { rise: 48 });
    wall(b, { y: 52, m: CLAY });
    hip(b, { x: 1, y: 31, w: 59, h: 26, m: tiles(M.sand), inset: 8 });
    add(b, 0, 0, 80, 60, (t) => {
      lathe(t, 61, 15, [[0, 7.5], [2, 8], [4, 6.4], [10, 6.8], [16, 9.6], [24, 15.2], [31, 17.2], [44, 17.4]], kilnSkin, { cap: false, steps: SOFT });
      mouth(t, 61, 15, 7.5, darker(M.terra), { rim: 1.6, deep: 1.5, fill: M.orange, light: "amber", reach: 6 });
    }, { shadow: [3, 1] });
    add(b, 0, 0, 80, 60, (t) => {
      pipe(t, [[12, 18], [5, 19], [2.5, 26], [6, 33]], 1.8, CLAY);
      pipe(t, [[31, 12], [40, 11], [42, 17], [33, 24]], 1.5, CLAY);
      vase(t, 23, 4);
      uplight(t, 22, 56, 30, "window", { near: 2 });
    });
    smoke(b, [[61.5, 10.5, 2.6], [65.5, 7.5, 3], [69.5, 5, 3.8], [73, 7, 2.6]]);
    add(b, 46, 60, 34, 51, (t) => {
      t.foot = 50;
      lathe(t, 16.5, 4, [[0, 12.5], [46, 12.5]], BRICK, { straight: true, cap: false, tilt: 0.16, steps: SOFT });
      plinth(t, { x: 3, w: 27 });
    });
    const sign = board(b, { y: 58, face: P.cream, frame: M.timber, ink: P.navy, rim: 2 });
    door(b, { base: 106, h: 34, w: 16, rim: 2, m: M.blue, frame: M.sand, glass: null });
    for (const [x, y] of [[34, 77], [40, 84], [33, 91]]) icon(b, x, y, "hand", P.s7);
    pane(b, { x: 6, y: 73, w: 21, h: 29, light: "window", inside: wheel });
    for (const [x, y, rows] of FLUNG) b.stamp(x, y, rows, { m: P.terra3, M: P.terra2, l: P.s7 });
    pane(b, { x: 55, y: 77, w: 15, h: 24, shape: "arch", frame: M.iron, sill: M.iron, light: "amber", inside: firing, glare: false });
    [[0, 6, 100], [1, 13, 100], [2, 20, 100], [3, 55, 99], [4, 63, 99]].forEach((p) => onSill(b, ...p));
    tufts(b, [7]);
    return done(b, { sign });
  },
};
