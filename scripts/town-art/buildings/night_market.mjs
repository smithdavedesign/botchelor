/** The night market: four stalls in a heap, two poles to find the way in by, and one enormous lantern. The lanterns are the light. */
import { isin } from "../pix.mjs";
import { LIGHT, P } from "../palette.mjs";
import { M, add, awning, ball, board, cushion, darker, done, flood, grained, lathe, model, mouth, paperLantern, pipe, planks, plot, showUp, someone, tonesOf, tufts, under } from "./kit.mjs";

const { abs, floor, max, min, round, sqrt } = Math;
const L = LIGHT.amber;
const mod = (a, n) => ((a % n) + n) % n;

// ---------------------------------------------------------------------------------------------------------------------
// What a stall is made of
// ---------------------------------------------------------------------------------------------------------------------

/**
 * A canopy with a tip: `n` panels that take turns through `mats`, each hanging in a lobe. `full`: a parasol; left out, a
 * big top with its slopes pulled in. The lamp under it shines through its hem.
 */
function canopy(t, cx, y, half, h, mats, { n = 6, full = false, drop = 3, bow = 3, trim = null } = {}) {
  const cuts = Array.from({ length: n + 1 }, (_, i) => isin(round(-90 + (i * 180) / n)) / 1024);
  model(t, cx - half, y, half * 2, h + drop, (px, py) => {
    const hem = y + h - bow * ((px - cx) / half) * ((px - cx) / half);
    const k = min(1, (py - y) / (hem - y));
    const w = half * (full ? sqrt(max(0, 1 - (1 - k) * (1 - k))) : 0.08 + k * 0.62 + k * k * 0.3);
    const f = (px - cx) / w;
    if (abs(f) > 1) return null;
    let i = 0;
    while (i < n - 1 && f > cuts[i + 1]) i++;
    const g = ((f - cuts[i]) / (cuts[i + 1] - cuts[i])) * 2 - 1;
    if (py > hem + drop * sqrt(max(0, 1 - g * g))) return null;
    return [f * 0.8 + g * 0.12, hem - py < 0.5 ? 0.3 : full ? -0.85 + k * 0.75 : -0.5 + k * 0.2, i, hem - py];
  }, (u, v) => (trim && v < 1.5 ? trim : mats[u % mats.length]), { bounce: false });
  showUp(t, cx - half, y + h - 4, half * 2, 8, "amber", 1);
  flood(t, cx - half, y + h - 8, half * 2, 4, "amber", 3);
}
/** The dark under a canopy by day; the lamp under it at night, brightest at the top in the middle. Two posts. */
function under_(t, x, y, w, h) {
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const d = (i + 0.5 - w / 2) * (i + 0.5 - w / 2) * 0.5 + j * j;
      t.set(x + i, y + j, j < 5 ? P.plum1 : P.plum2);
      t.beam(x + i, y + j, d < 18 ? L.hot : d < 80 ? L.core : d < 170 ? "#eb9a57" : d < 300 ? "#b2534a" : "#813e74", "amber", j === 0 ? 5 : 0, { soft: true });
    }
  for (const px of [x - 1, x + w - 1]) t.vline(px, y, h, P.s4).vline(px + 1, y, h, P.s2);
}

// ---------------------------------------------------------------------------------------------------------------------
// The two at the back
// ---------------------------------------------------------------------------------------------------------------------

/** Oranges, under a big top. Nobody dares buy one from the bottom row. */
function oranges(t) {
  under_(t, 4, 26, 30, 24);
  add(t, 0, 24, 40, 28, (s) => {
    for (let row = 0; row < 4; row++) for (let i = 0; i < 4 - row; i++) ball(s, 19 + (i - (3 - row) / 2) * 6.4, 23 - row * 5.2, 3.5, M.orange, { shine: false });
    showUp(s, 0, 0, 40, 28, "amber", 0.95);
  });
  add(t, 0, 8, 40, 26, (s) => canopy(s, 19.5, 1, 18.5, 19, [M.aqua, M.cream]));
}
/** The pan, under a parasol: supper is in the air. */
function pan(t) {
  under_(t, 78, 26, 29, 24);
  someone(t, 97, 32, { pose: "front", hair: M.coal, coat: M.cream, flip: true, lit: true });
  t.rect(98, 34, 7, 1, P.berry).glow(98, 34, P.berry);
  add(t, 76, 35, 30, 17, (s) => {
    pipe(s, [[18, 8], [26, 6]], 1.3, M.timber);
    lathe(s, 11, 6, [[0, 9], [3, 8.4], [6, 6], [8, 3]], M.steel, { cap: false });
    mouth(s, 11, 6, 9, M.steel, { rim: 1.2, deep: 1, fill: M.orange, light: "amber", reach: 5 });
  });
  for (const [x, y, m] of [[79, 36, M.green], [82, 32, M.orange], [87, 31, M.berry], [92, 33, M.gold], [95, 37, M.green]]) ball(t, x + 1, y, 1.6, m, { shine: false }).glow(x, y - 1, m.tones[3]).glow(x + 1, y - 1, m.tones[3]).glow(x, y, m.tones[2]).glow(x + 1, y, m.tones[2]);
  add(t, 72, 8, 40, 26, (s) => canopy(s, 20, 1, 18.5, 18, [M.lilac, darker(M.lilac)], { full: true, trim: M.cream }));
}

// ---------------------------------------------------------------------------------------------------------------------
// The gate
// ---------------------------------------------------------------------------------------------------------------------

/** The lantern, 30 wide: red paper on hoops, and a moon painted on it, because it opens when that one does. */
const PAPER = grained({ tones: [P.wine, P.berry, P.terra2, P.terra3, P.orange, P.yellow] }, (u, v, k) => (mod(floor(v), 5) === 0 ? k - 1 : k));
function great(t) {
  const [cx, cy, rx, ry] = [17, 19, 15, 13.5];
  const at = (x, y) => {
    const [u, v] = [(x - cx) / rx, (y - cy) / ry];
    const q = u * u + v * v;
    return q > 1 ? null : [u * 0.92, v * 0.92, x, y - 3 * sqrt(1 - u * u), q]; // the hoops sag toward us
  };
  t.rect(16, 0, 2, 5, P.s1);
  model(t, cx - rx, cy - ry, rx * 2, ry * 2, (x, y) => at(x, y)?.slice(0, 4), PAPER);
  for (let y = 4; y < 34; y++)
    for (let x = 1; x < 33; x++) {
      const it = at(x + 0.5, y + 0.5);
      if (!it) continue;
      const k = it[4] < 0.2 ? 0 : it[4] < 0.55 ? 1 : 2;
      t.beam(x, y, [[P.white, L.hot], [L.hot, "#ffd08a"], [L.core, "#ed675f"]][k][mod(floor(it[3]), 5) ? 0 : 1], "amber", it[4] > 0.8 ? 14 : 0);
      const [a, b] = [x + 0.5 - cx + 0.5, y + 0.5 - cy];
      if (a * a + b * b < 52 && (a - 3.6) * (a - 3.6) + (b + 2) * (b + 2) > 36) t.set(x, y, P.sand3).glow(x, y, "#b23a4f");
    }
  for (const y of [3, 32]) cushion(t, cx - 5, y, 10, 3, M.gold, { r: 1, puff: 1 });
  t.rect(16, 35, 2, 3, P.honey);
}
/** Somebody's cat, 19 by 10, with somebody's supper. */
const CAT = [
  "..............dd...",
  "...d..d........dd..",
  "...dddd.........d..",
  "...bddb........dd..",
  "...dddcc......dd...",
  "s..dddccccccccc....",
  "ssssssccccccccc....",
  "s.sssscccccccccc...",
  "......cc.cc.cc.cc..",
  "......d...d..d...d.",
];
function gate(b) {
  for (const x of [36, 72]) {
    cushion(b, x, 5, 4, 106, M.timber, { r: 1, puff: 1.5 });
    ball(b, x + 2, 4.5, 2.5, M.gold, { shine: false });
  }
  add(b, 31, 11, 50, 5, (t) => cushion(t, 1, 0, 48, 4, M.timber, { r: 1, puff: 1.5 }));
  add(b, 39, 13, 34, 39, great, { shadow: null });
  add(b, 46, 0, 21, 12, (t) => t.stamp(1, 1, CAT, { c: P.sand3, d: P.s1, b: [P.sea3, LIGHT.cyan.hot], s: P.blueL }), { shadow: null });
  for (const [x, y, light] of [[7, 13, "pink"], [31, 9, "amber"], [104, 13, "green"]]) paperLantern(b, x, y, { d: 11, light });
}
/** Between the poles the market goes on, 32 by 49: two rows of stalls, boards underfoot, and two who are going home together. */
function lane(t) {
  const [x0, y0, w, h] = [40, 62, 32, 49];
  const eye = 23; // the row everything runs to
  const STALLS = [[M.sea, M.pink], [M.violet, M.gold]]; // left and right, near and far
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const left = i < w / 2;
      const d = abs(i + 0.5 - w / 2) / 16; // 1 at the poles, 0 at the far end
      const y = (j + 0.5 - eye) / d; // how far above or below the eye, at the poles' distance
      const C = tonesOf(STALLS[left ? 0 : 1][d > 0.7 ? 0 : 1]);
      let c;
      if (y > 27) c = d * 16 < (j - eye) * 0.2 ? [P.sand1, "#eb9a57"] : [P.s3, "#813e74"]; // the boards, and the light down the middle
      else if (d * d * 5 + (j < eye - 2 ? (j - eye + 2) * (j - eye + 2) / 52 : 0) < 1) c = d * d * 7.4 + (j < eye - 2 ? (j - eye + 2) * (j - eye + 2) / 28 : 0) < 1 ? [P.sand3, L.hot] : [P.yellow, L.core]; // the far end, and how light it is there
      else if (y < -16) c = [P.plum2, "#572f5c"];
      else if (y < -7) c = [C[y < -14 ? 4 : 3], C[y < -14 ? 3 : 2]];
      else if (y < 7) c = [P.terra3, d > 0.7 ? "#eb9a57" : L.core];
      else if (y < 10) c = [C[3], C[3]];
      else c = [C[1], C[1]];
      t.set(x0 + i, y0 + j, c[0]).beam(x0 + i, y0 + j, c[1], "amber", i === 0 || i === w - 1 ? 4 : 0, { soft: true });
    }
  for (const [i, j, r, light, m] of [[5, 7, 3.4, "pink", M.pink], [27, 7, 3.4, "pink", M.pink], [10, 10.5, 2, "amber", M.orange], [22, 10.5, 2, "amber", M.orange]]) {
    ball(t, x0 + i, y0 + j, r, m, { shine: false });
    for (let y = -4; y < 4; y++) for (let x = -4; x < 4; x++) {
      const [px, py] = [floor(x0 + i + x), y0 + j + y];
      const q = ((px + 0.5 - x0 - i) * (px + 0.5 - x0 - i) + (y + 0.5) * (y + 0.5)) / (r * r);
      if (q <= 1) t.beam(px, py, q < 0.2 ? LIGHT[light].hot : q < 0.75 || light === "amber" ? LIGHT[light].core : P.pink, light, 3);
    }
  }
  t.stamp(x0 + 10, y0 + 17, [
    "..hh...gg...", ".hhhh.gggg..", ".hhhh.gggg..", "..hh...gg...", ".ccc...jjj..", "cccc...jjjj.", "cccccsjjjjj.", "cccc.s.jjjj.", ".ccc...jjjj.", ".ccc...jjj..", "ccccc..jjj..", "ccccc..jjj..", ".l.l...l.l..", ".l.l...l.l..", ".l.l...l.l..",
  ], { h: [P.s1, P.plum1], g: [P.plum1, P.plum1], c: [P.berry, P.wine], j: [P.sea1, P.plum2], s: [P.s5, P.s4], l: [P.plum1, P.plum1] });
  t.doors.push({ x: x0, y: y0 + 4, w, h: h - 4 });
}

// ---------------------------------------------------------------------------------------------------------------------
// The two in front
// ---------------------------------------------------------------------------------------------------------------------

/** A fish, 16 by 8, as surprised as any. */
function fish(t, x, y, m) {
  const C = tonesOf(m);
  t.stamp(x, y, ["......ddd.......", "...lllllll....d.", ".llwlllbbbbb.dd.", "llwkwlbbbbbbddd.", "bbbwbbbbbbbbbdd.", ".bbbbbbbbbb..dd.", "...sssssss....d.", ".....dd........."], { l: C[4], b: C[3], s: C[2], d: C[2], w: P.white, k: P.ink });
}
/** Two of them on ice, under pink stripes. */
function fishmonger(t) {
  under_(t, 4, 74, 30, 24);
  someone(t, 15, 79, { pose: "front", hair: M.gold, coat: M.sea, lit: true });
  add(t, 0, 86, 40, 25, (s) => {
    cushion(s, 1, 10, 36, 14, planks(M.sea, { w: 6 }), { r: 1, puff: 1.5 });
    for (let i = 0; i < 6; i++) ball(s, 6 + i * 5.2, 8 + (i % 2), 4, M.mint, { shine: false });
    s.rect(2, 10, 34, 2, P.white);
    fish(s, 3, 1, M.blue);
    fish(s, 19, 2, M.blush);
    showUp(s, 0, 0, 40, 12, "amber", 0.95);
  });
  awning(t, { x: 3, y: 66, w: 32, h: 14, a: M.pink, b: M.cream, lobe: 6.4, light: "amber" });
}
/** Three skewers leaning in the fire (meat, pepper, onion, meat), under a cloth that has been mended more than once. */
function grill(b) {
  under_(b, 77, 74, 30, 24);
  add(b, 72, 74, 40, 37, (s) => {
    for (const x of [5, 13.6, 22.2]) {
      pipe(s, [[x, 22], [x + 14, 4.5]], 0.8, M.pine);
      [M.terra, M.green, M.cream, M.terra].forEach((m, i) => ball(s, x + 2.4 + i * 2.9, 18.6 - i * 3.7, 2.7, m, { shine: false }));
    }
    cushion(s, 2, 22, 36, 14, planks(M.pine, { w: 6 }), { r: 1, puff: 1.5 });
    cushion(s, 4, 18, 32, 7, M.iron, { r: 1, puff: 1 });
    for (let i = 5; i < 35; i += 2) s.rect(i, 19, 2, 2, i % 4 === 1 ? P.terra2 : P.orange).beam(i, 19, i % 4 === 1 ? L.core : L.hot, "amber", 4);
    showUp(s, 0, 0, 40, 19, "amber", 0.95);
  });
  // the cloth, tied at three posts and sagging between them
  const sag = (x) => { const k = mod(x, 18) / 18; return 4 * k * (1 - k); };
  add(b, 73, 63, 39, 22, (t) => {
    model(t, 1, 1, 36, 20, (x, y) => {
      const hem = 11 + 5 * sag(x - 1);
      return y > hem ? null : [(mod(x - 1, 18) / 18 - 0.5) * 1.1, y > hem - 1.5 ? 0.4 : -0.62 + (y / 16) * 0.6, x, y];
    }, M.gold, { bounce: false });
    patch(t, 5, 5, 11, 8, M.aqua);
    patch(t, 23, 4, 9, 9, M.pink);
    showUp(t, 1, 10, 36, 10, "amber", 1);
    flood(t, 1, 6, 36, 4, "amber", 3);
  });
  under(b, 76, 33, (x) => 74 + 5 * sag(x - 74), 3);
}
/** A patch, sewn on with big stitches. */
function patch(t, x, y, w, h, m) {
  const C = tonesOf(m);
  t.rect(x, y, w, h, C[3]).hline(x, y + h, w + 1, P.s3).vline(x + w, y, h, P.s3);
  for (let i = 1; i < w - 1; i += 3) for (const j of [1, h - 2]) t.rect(x + i, y + j, 2, 1, C[5]);
  for (const i of [1, w - 2]) t.rect(x + i, y + (h >> 1) - 1, 1, 2, C[5]);
}

export const BUILDINGS = {
  /** Four stalls at two depths, a gate between them. */
  night_market() {
    const b = plot(7, 4, { rise: 48 });
    lane(b);
    // the strings go behind the cloth, from the poles to the two corners
    for (const way of [-1, 1]) for (let k = 0; k <= 34; k++) b.set(way < 0 ? 35 - k : 76 + k, round(7 + k * 0.17 + (k * (34 - k)) / 110), P.plum1);
    oranges(b);
    pan(b);
    gate(b);
    const sign = board(b, { y: 51, face: P.berry, frame: M.gold, ink: P.sand3, light: "amber" });
    fishmonger(b);
    grill(b);
    tufts(b, [4, 106]);
    return done(b, { sign, spill: "#ffcf8a" });
  },
};
