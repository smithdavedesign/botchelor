/**
 * Neon Mile's things: the pretzel van and its tables, the hoarding, the machines, and what is parked, dropped and bolted
 * down along a street that stays up late. They are made in the workshop at the top of old.mjs.
 */
import { LIGHT, P, shade, tint } from "../palette.mjs";
import { M, Thing, ball, bend, brink, clay, curve, dice, filled, grained, inside, model, mouth, pad, slant, standing, tube, turned, wanted, within } from "./old.mjs";

const { abs, ceil, floor, max, min, round, sqrt } = Math;

// =====================================================================================================================
// Parts several of them share
// =====================================================================================================================

/**
 * A body with soft shoulders: `left(y)` and `right(y)` are its sides from row `top` to row `foot`, and `roll` says how
 * many pixels each edge [left, right, top, foot] takes to turn from facing away to facing us. The pattern gets x and y.
 */
function hull(t, top, foot, left, right, roll, m, { steps } = {}) {
  const rows = [];
  for (let y = top; y < foot; y++) rows.push([left(y + 0.5), right(y + 0.5)]);
  const x0 = floor(min(...rows.map((r) => r[0])));
  const x1 = ceil(max(...rows.map((r) => r[1])));
  const crest = []; // how far down each column starts, and how far up it ends
  const base = [];
  for (let x = x0; x <= x1; x++) {
    const on = rows.map(([a, b], i) => (x + 0.5 >= a && x + 0.5 <= b ? i : -1)).filter((i) => i >= 0);
    crest.push(on.length ? on[0] : 0);
    base.push(on.length ? on[on.length - 1] + 1 : 0);
  }
  const turn = (d, r) => (d < r ? 1 - d / r : 0);
  return model(t, x0, top, x1 - x0, foot - top, (x, y) => {
    const r = rows[floor(y - top)];
    if (!r || x < r[0] || x > r[1]) return null;
    const i = floor(x - x0);
    let nx = turn(r[1] - x, roll[1]) - turn(x - r[0], roll[0]);
    let ny = turn(top + base[i] - y, roll[3]) - turn(y - top - crest[i], roll[2]);
    const n = sqrt(nx * nx + ny * ny);
    if (n > 0.97) [nx, ny] = [(nx / n) * 0.97, (ny / n) * 0.97];
    return [nx, ny, floor(x), floor(y)];
  }, m, { steps });
}

/** A bulb under its cap, hung at (x, y): three pixels wide, and a drop of glass. */
function bulb(t, x, y, light = "amber", { reach = 4, day = [P.white, P.yellow, P.honey] } = {}) {
  const { core, hot } = LIGHT[light];
  ["-k-", "wyy", "yyh", "-h-"].forEach((row, j) =>
    [...row].forEach((ch, i) => {
      if (ch === "-") return;
      t.set(x - 1 + i, y + j, ch === "k" ? P.plum1 : day["wyh".indexOf(ch)]);
      if (ch !== "k") t.lamp(x - 1 + i, y + j, ch === "h" ? core : hot, light, reach);
    }),
  );
  return t;
}
/** A wire from (x0, y0) to (x1, y1), hanging `sag` pixels, with a bulb at each place of `on` (0 to 1). */
function string(t, x0, y0, x1, y1, sag, on, light = "amber") {
  const at = (k) => [x0 + (x1 - x0) * k, y0 + (y1 - y0) * k + sag * 4 * k * (1 - k)];
  for (let i = 0, p = at(0); i < 24; i++) {
    const q = at((i + 1) / 24);
    t.line(p[0], p[1], q[0], q[1], P.plum2);
    p = q;
  }
  for (const k of on) bulb(t, ...at(k).map(round), light);
  return t;
}

/** A small heart, five by five. */
const HEART = ["pp.pp", "pqppP", "ppppP", ".ppP.", "..P.."];
const HEARTS = { p: P.pink, q: P.pinkP, P: P.berry };

/**
 * A striped awning: `w` pixels along the wall at row `y`, `h` rows of cloth, `out` wider at each end by its front edge,
 * which hangs in scallops, one a stripe.
 */
function awning(t, x, y, w, h, stripes, [a, b], { out = 3, hang = 4 } = {}) {
  for (let j = 0; j < h + hang; j++) {
    const k = min(1, j / h);
    const [l, wide] = [x - out * k, w + 2 * out * k];
    for (let i = floor(l); i <= l + wide; i++) {
      const s = (i + 0.5 - l) / wide;
      if (s < 0 || s >= 1) continue;
      const n = floor(s * stripes);
      const u = (s * stripes - n) * 2 - 1;
      const c = (n % 2 ? b : a).tones;
      if (j < h) t.set(i, y + j, j < 1 ? c[2] : u < -0.45 && j < h - 1 ? c[4] : j > h - 2 ? c[4] : c[3]);
      else if (u * u * u * u + ((j - h + 0.5) / hang) * ((j - h + 0.5) / hang) <= 1) t.set(i, y + j, j < h + 1 ? c[2] : u > 0.4 ? c[1] : c[2]);
    }
  }
  return t;
}

// =====================================================================================================================
// The pretzel van
// =====================================================================================================================

const CRUST = { tones: [P.s1, P.s2, P.s3, P.honey, P.yellow, P.sand3] };
const BAKED = [-0.3, 0.12, 0.575, 0.9];
const SALT = { big: ["wwc", "wcs"], fat: ["ww", "wc", "cs"], small: ["wc", "cs"] };
/**
 * The giant pretzel: one rope, thick in the belly, where it has split in the oven, and thin at its ends, crossed once and
 * pressed down. What is on it is salt by day; at night every grain is a bulb.
 */
function pretzel(t, cx, cy) {
  const at = (pts) => pts.map(([x, y]) => [cx + x, cy + y]);
  const belly = grained(CRUST, (u, v, tone) => (abs(v - 52) < 13 - abs(u) * 14 && abs(u) < 0.46 ? (u > 0.2 ? P.s4 : u < -0.2 ? P.s7 : P.s5) : tone));
  const rope = (s, pts, r, m) => tube(s, at(pts), r, m, { steps: BAKED });
  t.part((s) => rope(s, [[-8, -8], [-14, -13.2], [-21, -9.4], [-22, 0], [-14, 9.6], [0, 13], [14, 9.6], [22, 0], [21, -9.4], [14, -13.2], [8, -8]], (k) => 3.9 + 2.7 * (1 - abs(k - 0.5) * 2), belly), { shadow: null });
  t.part((s) => rope(s, [[9.6, -10], [4, -4.2], [-3, 1.6], [-9, 7], [-12.4, 10.6]], (k) => 3.9 - 0.8 * k, CRUST), { shadow: [1, 2] });
  t.part((s) => rope(s, [[-9.6, -10], [-4, -4.2], [3, 1.6], [9, 7], [12.4, 10.6]], (k) => 3.9 - 0.8 * k, CRUST), { shadow: [1, 2] });
  const grains = [[-22, -9, "fat"], [-25, -1, "small"], [-21, 5, "big"], [-16, -16, "big"], [-9, -14, "small"], [-12, 11, "small"], [16, 8, "fat"], [22, 2, "small"], [21, -7, "fat"], [15, -16, "big"], [8, -11, "small"], [-5, -7, "big"], [1, -1, "small"], [6, 4, "fat"], [-8, 4, "small"], [11, 9, "small"]];
  const crust = (x, y) => y < cy + 21 && [...CRUST.tones, P.s4, P.s5, P.s7].includes(t.get(x, y));
  const near = (x, y, d) => grains.some(([a, b]) => within(x, y, cx + a + 1, cy + b + 1, d));
  t.flood("amber", 0, (x, y) => crust(x, y) && near(x, y, 3.2)).flood("amber", 1, crust);
  for (const [x, y, size] of grains) {
    const rows = SALT[size];
    t.stamp(cx + x, cy + y, rows, { w: P.white, c: P.cream, s: P.stone2 });
    rows.forEach((row, j) => [...row].forEach((c, i) => t.lamp(cx + x + i, cy + y + j, c === "s" ? LIGHT.amber.core : LIGHT.amber.hot, "amber", 5)));
  }
  return t;
}
const KNOT = [
  ".cbb.cbb.",
  "cb..b..bb",
  "cb.bcb.bb",
  "cbb...bbb",
  ".cb...bb.",
  "..cbbbb..",
];
const KNOTTED = { c: P.s3, b: P.s2 };

function wheel(t, cx, cy, r) {
  ball(t, cx, cy, r, r, { tones: [P.ink, P.ink, P.coal, P.coal, P.slate1, P.slate2] });
  for (let y = floor(cy - r); y < cy + r; y++)
    for (let x = floor(cx - r); x < cx + r; x++) {
      if (within(x, y, cx, cy, r - 2.4)) t.set(x, y, within(x, y, cx - 0.6, cy - 0.8, r - 3) ? P.cream : P.stone2);
      if (within(x, y, cx, cy, r - 4)) t.set(x, y, P.slate1);
    }
  return ball(t, cx, cy, r - 4.6, r - 4.6, M.steel);
}

/** The baker. Nobody else in town can tie eight at a time. */
const OCTOPUS = [
  "....wwwww....",
  "...wwwwwcc...",
  "...wwwwwcc...",
  "...rpppppr...",
  "..LLllllllv..",
  ".LLlllllllvv.",
  ".Lllllllllvv.",
  ".llkwllkwlvv.",
  ".llkkllkklvv.",
  ".llkkllkklvv.",
  ".lppllllppvv.",
  ".llllkkllvvv.",
  "..lllllvvvv..",
  "..llvvvvvv...",
];
const SKIN = { tones: [P.plum1, P.violet, P.lilac, P.lilac, P.lilacP, P.white] };
/** What there is, for those who cannot read: a knot, a heart, and a fizzy drink. */
const MENU = [
  "ffffffffffff",
  "fk........kf",
  "f..ww.ww...f",
  "f.w..w..w..f",
  "f.w.w.w.w..f",
  "f..w...w...f",
  "f...www....f",
  "f..........f",
  "f.pp.pp..y.f",
  "f.ppppp..y.f",
  "f..ppp.....f",
  "f...p....y.f",
  "f..........f",
  "fk........kf",
  "ffffffffffff",
];

function foodvan() {
  const t = new Thing(104, 96);
  const left = curve([[34, 32], [36, 25], [39, 20], [44, 15.6], [52, 12.4], [60, 10.4], [66, 8], [71, 6.2], [80, 5.6], [86, 7], [90, 10]]);
  const right = curve([[34, 82], [36, 88], [40, 93], [46, 96.4], [56, 98], [78, 98], [86, 97], [90, 95]]);
  const belt = curve([[6, 82], [12, 78.5], [20, 75.5], [32, 74], [98, 74]]);
  hull(t, 34, 90, left, right, [12, 11, 17, 9], (x, y) => (y < belt(x) ? M.sky : y < belt(x) + 2 ? M.pink : M.cream));
  // seams: the gutter, the door
  for (let x = 24; x < 97; x++) t.set(x, x < 90 ? 46 : 46 + floor((x - 90) / 3), shade(t.get(x, 46)));
  for (let y = 46; y < 88; y++) t.set(35, y, shade(t.get(35, y))).set(36, y, tint(t.get(36, y)));
  // the windscreen, side on, and the window in the door
  const glass = (u, v) => ((u + v) % 15 < 4 ? P.sea4 : v < 4 ? P.sea1 : u + v > 26 ? P.sea3 : P.sea2);
  for (const pane of [inside([[16, 49], [19, 48], [15.6, 62], [12, 62]]), inside([[21.6, 49], [24, 48], [32, 48], [33, 49], [33, 61], [32, 62], [18.6, 62], [18.4, 61]])])
    t.part((s) => { for (let y = 46; y < 64; y++) for (let x = 10; x < 36; x++) if (pane(x + 0.5, y + 0.5)) s.set(x, y, glass(x - 14, y - 48)); }, { shadow: null });
  t.stamp(26, 48, ["k...", "k..k", "www.k", "wpw.k", "wwwwww", "...wpw", "...www"], { k: P.navy, w: P.white, p: P.pink });
  t.rect(29, 66, 5, 1, P.white).rect(29, 67, 5, 1, P.slate2);
  // wheels
  for (const cx of [26, 80]) {
    for (let y = 72; y < 90; y++) for (let x = 0; x < 104; x++) if (within(x, y, cx, 86, 11.5)) t.set(x, y, P.plum1);
    t.part((s) => wheel(s, cx, 86.5, 9), { shadow: null });
  }
  // the nose: a headlamp as round as an eye, and a bumper that smiles
  t.part((s) => { ball(s, 12.5, 71.5, 4.7, 4.7, M.steel); ball(s, 12.5, 71.5, 3.2, 3.2, { tones: [P.sand1, P.sand2, P.sand3, P.sand3, P.white, P.white] }); }, { shadow: [1, 1] });
  t.part((s) => tube(s, [[4.6, 83.6], [8, 87], [13.4, 87.4]], 1.7, M.steel), { shadow: null });
  // the hatch, and it is warm in there
  t.part((s) => {
    for (let y = 48; y < 70; y++) for (let x = 40; x < 80; x++) s.set(x, y, y < 56 ? P.sand1 : P.sand2).lamp(x, y, y < 57 ? LIGHT.window.core : LIGHT.window.hot, "window", 5);
  }, { shadow: null });
  for (const x of [42, 70]) t.stamp(x, 55, KNOT, KNOTTED);
  for (const path of [[[56, 67.4], [50, 68], [45.6, 66], [46.6, 60.6]], [[66, 67.4], [71, 68], [75.4, 66], [74.4, 60.6]]]) t.part((s) => tube(s, path, (k) => 2.1 - k * 0.9, SKIN), { shadow: null });
  t.part((s) => s.stamp(54, 55, OCTOPUS, { w: P.white, c: P.stone3, p: P.pinkL, r: P.pink, L: P.lilacP, l: P.lilac, v: P.violet, k: P.ink }), { shadow: [1, 0] });
  t.part((s) => { s.rect(37, 69, 46, 2, P.white).rect(37, 71, 46, 2, P.stone2); }, { shadow: [0, 2] });
  for (const path of [[[54, 69.4], [51.4, 71], [50.6, 75], [53.6, 77], [55.2, 75]], [[68, 69.4], [70.6, 71], [71.4, 75], [68.4, 77], [66.8, 75]]]) t.part((s) => tube(s, path, (k) => 2.2 - k * 1, SKIN), { shadow: [1, 1] });
  // he stands in his own light: bright on the side of the lamp, and in front of the counter only just
  const baker = (x, y) => x > 42 && x < 78 && y > 52 && (y < 69 || SKIN.tones.includes(t.get(x, y))) && y < 80;
  t.flood("window", 0, (x, y) => baker(x, y) && y < 69 && [P.lilacP, P.white, P.pinkL, P.lilac].includes(t.get(x, y))).flood("window", 1, (x, y) => baker(x, y) && y < 73);
  t.part((s) => awning(s, 39, 41, 42, 8, 8, [M.pink, M.cream]), { shadow: [1, 3] });
  t.part((s) => s.stamp(85, 52, MENU, { f: P.s3, ".": P.slate1, k: P.slate1, w: P.cream, p: P.pinkL, y: P.yellow }), { shadow: [1, 1] });
  // two poles, and the bulbs between them and the pretzel
  for (const [x0, y0, x1, y1] of [[22, 40, 16, 19], [92, 42, 98, 19]])
    t.part((s) => { tube(s, [[x0, y0], [x1, y1]], 1.5, (u, v) => ((v + u * 1.5) % 6 < 3 ? M.pink : M.cream)); ball(s, x1, y1 - 2, 2.5, 2.5, M.gold); }, { shadow: null });
  // painted on its side: what it is all about
  t.stamp(44, 78, [".pp.pp.", "pqppppp", "ppppppr", ".ppppr.", "..ppr..", "...r..."], { p: P.pink, q: P.pinkP, r: P.berry });
  t.stamp(53, 78, KNOT, { c: P.honey, b: P.s3 });
  t.rect(97, 76, 2, 5, P.pink).rect(97, 80, 2, 1, P.berry).set(97, 76, P.pinkL);
  // what stands on the counter
  t.part((s) => s.stamp(41, 62, [".r.", ".y.", "yYy", "yYh", "yYh", "yyh", "yyh"], { r: P.pink, y: P.yellow, Y: P.sand3, h: P.honey }), { shadow: null, line: "soft" });
  t.outline();
  string(t, 17, 20, 40, 10, 7, [0.16, 0.42, 0.68]);
  string(t, 80, 10, 98, 20, 7, [0.4, 0.78]);
  t.part((s) => pretzel(s, 60, 20).outline(), { shadow: [2, 3], line: false });
  t.behind((x, y) => within(x, y, 54, 91, 49, 6), (x, y) => (y < 92 && x > 18 && x < 92 ? P.g1 : P.g2));
  return standing("foodvan", t, 5, 2, { spill: "#d6b09e" });
}

// =====================================================================================================================
// The hoarding
// =====================================================================================================================

/** Whether a pixel is inside a plump heart: two round shoulders `r` in radius, level with `cy`, and a tip 2.3 of them below. */
const hearted = (x, y, cx, cy, r) => {
  const u = abs(x + 0.5 - cx);
  const v = y + 0.5 - cy;
  const off = r * 0.92;
  if ((u - off) * (u - off) + v * v <= r * r) return true;
  return v > 0 && (v < r * 0.7 ? u <= off + sqrt(r * r - v * v) : u + v <= off + r * 1.414);
};

const LETTERS = {
  T: ["######", "######", "..##..", "..##..", "..##..", "..##..", "..##..", "..##.."],
  O: [".####.", "######", "##..##", "##..##", "##..##", "##..##", "######", ".####."],
  N: ["##..##", "###.##", "######", "######", "##.###", "##..##", "##..##", "##..##"],
  I: ["##", "##", "##", "##", "##", "##", "##", "##"],
  G: [".####.", "######", "##....", "##.###", "##.###", "##..##", "######", ".####."],
  H: ["##..##", "##..##", "##..##", "######", "######", "##..##", "##..##", "##..##"],
};
/** One of them has leaned in with flowers. The other has put a hand out to shake. */
const KEEN = [
  "...kkkk......",
  "..kkkkkk.....",
  "..kkkkkk.....",
  "..kkkkkkk....",
  "..kkkkkk.....",
  "...kkkk...p..",
  "..kkkkkk.pPp.",
  ".kkkkkkkk.p..",
  ".kkkkkkkkkkk.",
  ".kkkkkkkkkk..",
  ".kkkkkk..g...",
  ".kkkkkk......",
  "..kkkkk......",
  "..kkkkk......",
  "..kkkkkk.....",
  "..kkkkkk.....",
  "..kkk.kkk....",
  "..kkk.kkk....",
  ".kkkk.kkkk...",
];
const CAREFUL = [
  ".....kkkk...",
  "....kkkkkk..",
  "...kkkkkkkk.",
  "...kkkkkkkk.",
  "..kkkkkkkkk.",
  "...kkkkkkk..",
  "....kkkkkk..",
  "....kkkk....",
  "...kkkkkk...",
  "kkkkkkkkkk..",
  "kkkkkkkkkk..",
  "....kkkkkk..",
  "....kkkkk...",
  "...kkkkkkk..",
  "...kkkkkkk..",
  "..kkkkkkkkk.",
  "....kk.kk...",
  "....kk.kk...",
  "...kkk.kkk..",
];
/** Two lovebirds who are managing perfectly well. */
const LOVEBIRDS = [
  "..ggg...bbb..",
  ".gkgGg.bBkbb.",
  ".gggGyybBbbb.",
  "ggggg...bbbbb",
  "gggggg.bbbbbb",
  ".GGGgg.bbBBB.",
  "..GG.....BB..",
];

/** The poster: a sunset that means it. Two lamps light it at night, and leave its corners to themselves. */
function poster(t, x0, y0, W, H, lamps) {
  const horizon = H - 8;
  const SKY = [[11, P.plum1], [14, P.plum2], [17, P.berry], [21, P.pink], [25, P.terra2], [horizon, P.terra3]];
  const cx = W / 2;
  const near = (x, y) => lamps.some((l) => within(x0 + x, y0 + y, l, y0 + 2, 23, 31));
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let c = y < horizon ? SKY.find(([to]) => y < to)[1] : y < horizon + 4 ? P.violet : y < horizon + 5 ? P.plum1 : P.ink;
      let light = near(x, y) ? c : shade(c);
      if (y < horizon && hearted(x, y, cx, 17, 6) && ![horizon - 2, horizon - 5].includes(y)) [c, light] = y < 14 ? [P.white, LIGHT.window.hot] : y < 20 ? [P.sand3, LIGHT.window.hot] : [P.yellow, LIGHT.window.core];
      // its light on the water
      if (y >= horizon && y < horizon + 4 && abs(x + 0.5 - cx) < 10 - abs(y - horizon - 1) * 2.5 && (x + y * 3) % 8 > 1) [c, light] = [P.yellow, LIGHT.window.core];
      t.set(x0 + x, y0 + y, c);
      if (c !== P.ink) t.glow(x0 + x, y0 + y, light);
    }
  let x = x0 + floor((W - 51) / 2);
  for (const ch of "TONIGHT") {
    const rows = LETTERS[ch];
    t.stamp(x + 1, y0 + 3, rows, { "#": [P.berry, P.berry] }).stamp(x, y0 + 2, rows, { "#": [P.white, LIGHT.window.hot] });
    x += rows[0].length + 2;
  }
  // the two of them, with the last of the sun on the side that faces it
  for (const [who, left, side] of [[KEEN, 9, 1], [CAREFUL, W - 21, -1]])
    who.forEach((row, j) => {
      const rim = side > 0 ? row.lastIndexOf("k") : row.indexOf("k");
      t.stamp(x0 + left, y0 + H - 23 + j, [row], { k: P.ink, p: [P.white, LIGHT.window.hot], P: [P.yellow, P.honey], g: [P.g3, P.g3] }).set(x0 + left + rim, y0 + H - 23 + j, P.honey).glow(x0 + left + rim, y0 + H - 23 + j, P.honey);
    });
  // one corner has come away, and shows how last month's went
  const [A, B, C] = [[W - 13, H], [W, H - 12], [W - 10.5, H - 9.5]];
  const [gone, curl] = [inside([A, B, [W, H]]), inside([A, B, C])];
  for (let y = H - 14; y < H; y++)
    for (let x = W - 16; x < W; x++) {
      const [px, py] = [x + 0.5, y + 0.5];
      const fold = (px - W) / 13 + (py - H) / 12 + 1; // 0 on the fold, less on the flap
      const old = hearted(x, y, W - 1, H - 6, 3) ? P.pinkL : fold < 0.1 ? P.sea1 : P.sea3;
      if (gone(px, py)) t.set(x0 + x, y0 + y, old).glow(x0 + x, y0 + y, shade(old));
      if (curl(px, py)) t.set(x0 + x, y0 + y, fold > -0.13 ? P.white : fold > -0.3 ? P.cream : P.stone2).glow(x0 + x, y0 + y, fold > -0.2 ? LIGHT.window.hot : P.s5);
    }
  return t;
}

/** A lamp on a long neck, bent over to see what it says. */
function gooseneck(t, x, y) {
  t.part((s) => tube(s, [[x + 8, y + 8], [x + 8, y + 2], [x + 5, y], [x + 1, y + 1.4]], 1, M.iron), { shadow: null });
  t.part((s) => s.stamp(x - 4, y + 1, ["..SS....", ".Stttk..", "Sttttttk", "wyyyyyyh"], { S: P.sea3, t: P.sea2, k: P.sea1, w: P.white, y: P.sand3, h: P.yellow }), { shadow: null });
  for (let i = 0; i < 8; i++) t.lamp(x - 4 + i, y + 4, LIGHT.window.hot, "window", 4);
}

/** A pot of paste, and the brush nobody washed. */
const PASTE = [
  ".......s..",
  "......sS..",
  ".....sS...",
  "..ttcS....",
  ".twwwwwt..",
  ".awwwwwb..",
  ".aawbbbb..",
  ".aaabbbb..",
  ".aaabbbb..",
  "..aabbb...",
];

function billboard() {
  const t = new Thing(80, 76);
  const [X, Y, W, H] = [1, 8, 78, 41];
  const grain = grained(M.timber, (u, v, tone) => (floor(v) % 9 === 5 && u > -0.4 && u < 0.5 ? tone - 1 : tone));
  // legs, their braces, and a ladder up to the boards
  t.part((s) => { tube(s, [[16, 72], [62, 52]], 1.3, M.timber); tube(s, [[62, 72], [16, 52]], 1.3, M.timber); }, { shadow: null });
  for (const x of [14, 63]) t.part((s) => tube(s, [[x, 46], [x, 74]], 3.3, grain, { caps: false }), { shadow: [1, 1] });
  t.part((s) => {
    for (let k = 0; k < 4; k++) s.rect(49, 55 + k * 5, 6, 1, P.s4).rect(49, 56 + k * 5, 6, 1, P.s2);
    for (const x of [48, 55]) tube(s, [[x, 48], [x - 0.6, 75]], 1, M.pine);
  }, { shadow: [1, 1] });
  // the board
  t.part((s) => pad(s, X, Y, W, H + 2, { tones: [P.plum1, P.plum2, P.plum3, P.plum3, P.plum4, P.pinkP] }, { r: 2, puff: 2 }), { shadow: [0, 3] });
  t.part((s) => pad(s, X, Y, W, H, M.cream, { r: 2, puff: 2.5 }), { shadow: null, line: false });
  t.part((s) => poster(s, X + 3, Y + 3, W - 6, H - 6, [19, 63]), { shadow: null, line: "soft" });
  // the boards to stand on
  t.part((s) => { s.rect(1, 52, 78, 2, P.s5).rect(1, 54, 78, 2, P.s2); for (let x = 12; x < 78; x += 17) s.rect(x, 52, 1, 2, P.s3); }, { shadow: [0, 2] });
  t.part((s) => s.stamp(56, 43, PASTE, { s: P.s3, S: P.s4, t: P.slate4, w: P.white, a: P.slate4, b: P.slate2, c: P.cream }), { shadow: [1, 0] });
  t.part((s) => s.stamp(34, 1, LOVEBIRDS, { g: P.g3, G: P.g2, b: P.blueL, B: P.blue, k: P.ink, y: P.orange }), { shadow: null });
  gooseneck(t, 18, 2);
  gooseneck(t, 62, 2);
  t.outline();
  t.stamp(8, 72, ["..h..h....", "g.gh.g.h.h", "gggggggggg"], { h: P.g4, g: P.g3 }).stamp(57, 72, [".h..h...h.", ".g.hg.g.gh", "gggggggggg"], { h: P.g4, g: P.g3 });
  t.behind((x, y) => y > 72 && x < 67 && (within(x, y, 18, 75, 13, 3) || within(x, y, 64, 75, 13, 3)), P.g2);
  return standing("billboard", t, 4, 1, { left: 4, spill: "#a792a0" });
}

// =====================================================================================================================
// The machines
// =====================================================================================================================

/** A bottle with a letter in it, in glass of one colour: light, body, shade. */
const bottle = (t, x, y, [light, glass, dark]) =>
  t.stamp(x, y, [".s.", ".g.", "lgd", "lwd", "lwd", "ggd"], { s: [P.s5, P.s5], l: [light, light], g: [glass, glass], d: [dark, dark], w: [P.white, P.white] });
const GLASSES = [
  [P.sea4, P.sea3, P.sea2],
  [P.pinkP, P.pinkL, P.pink],
  [P.sand3, P.yellow, P.honey],
  [P.leaf4, P.leaf3, P.leaf2],
  [P.lilacP, P.lilac, P.violet],
];
/** Somebody has moved in behind the flap, and reads them first. */
const READER = [
  "..ww...ww..",
  "..wk...wk..",
  "...o...o...",
  ".c.ooooo.c.",
  "ccwwwwwwwcc",
  ".cwwpwpwwc.",
  "..wwpppww..",
  "..wwwpwww..",
];
const CRAB = { w: P.white, k: P.ink, o: P.orange, c: P.orange, p: P.pink };

/** The machine by the kerb: other towns sell lemonade, this one sells messages in bottles. */
function vending() {
  const t = new Thing(30, 54);
  const [L, R, top] = [4, 26, 8];
  const left = curve([[top, L + 8], [top + 1, L + 5], [top + 3, L + 2.6], [top + 6, L + 0.8], [top + 10, L], [51, L]]);
  const right = curve([[top, R - 8], [top + 1, R - 5], [top + 3, R - 2.6], [top + 6, R - 0.8], [top + 10, R], [51, R]]);
  t.rect(L + 2, 50, 4, 3, P.slate1).rect(R - 6, 50, 4, 3, P.slate1);
  t.part((s) => hull(s, top, 51, left, right, [5, 5, 8, 4], (x, y) => (y > 36 && y < 39 ? M.cream : y >= 39 ? M.terra : M.yellow)), { shadow: null });
  // the heart on top, which is how you find it in the dark
  t.part((s) => {
    for (let y = 0; y < 14; y++) for (let x = 8; x < 23; x++) if (hearted(x, y, 15, 4, 3)) s.set(x, y, x < 14 && y < 5 ? P.pinkL : x + y > 21 ? P.berry : P.pink).lamp(x, y, hearted(x, y, 15, 4.4, 1.8) ? LIGHT.pink.hot : LIGHT.pink.core, "pink", 4);
    s.set(12, 2, P.white).set(11, 3, P.white).set(12, 3, P.white);
  }, { shadow: [1, 1] });
  // its window is arched, like any shrine's
  const glass = (g) => (x, y) => x >= 6.5 - g && x < 18 + g && y < 35 + g && y > 12 - g && (y > 18 || within(floor(x), floor(y), 12.25, 18, 5.75 + g, 6 + g));
  const [frame, pane] = [glass(1.2), glass(0)];
  for (let y = 10; y < 37; y++) for (let x = 4; x < 21; x++) if (frame(x + 0.5, y + 0.5)) t.set(x, y, pane(x + 0.5, y + 0.5) ? P.navy : x + y < 28 ? P.s3 : P.s4);
  for (let y = 10; y < 37; y++) for (let x = 4; x < 21; x++) if (pane(x + 0.5, y + 0.5)) t.lamp(x, y, y < 15 ? LIGHT.cyan.hot : LIGHT.cyan.core, "cyan", 2);
  bottle(t, 11, 14, GLASSES[2]);
  for (let j = 0; j < 3; j++) t.rect(7, 20 + j * 7, 11, 1, P.slate4);
  for (const [i, j, g] of [[0, 0, 0], [1, 0, 1], [2, 0, 3], [0, 1, 4], [2, 1, 0]]) bottle(t, 7 + i * 4, 21 + j * 7, GLASSES[g]);
  // buttons, a slot, and the hatch it rolls out of
  for (const [y, light, c] of [[19, "pink", M.pink], [23, "green", M.leaf], [27, "violet", M.violet]]) t.rect(21, y, 3, 3, c.tones[2]).rect(21, y, 2, 1, c.tones[4]).lamp(21, y, LIGHT[light].hot, light, 2).lamp(22, y, LIGHT[light].core, light, 2).lamp(22, y + 1, LIGHT[light].core, light, 2).lamp(21, y + 1, LIGHT[light].core, light, 2);
  t.rect(22, 32, 1, 3, P.s1);
  t.part((s) => { s.rect(8, 40, 14, 9, P.plum1).rect(8, 40, 14, 1, P.ink); s.stamp(10, 41, READER, CRAB); }, { shadow: null, line: "soft" });
  t.outline();
  t.behind((x, y) => y > 48 && within(x, y, 17, 51.5, 13, 2.6), P.stone1);
  return standing("vending", t, 1, 1, { left: 10, spill: "#a9b9c0" });
}

/** What stands behind lit glass keeps its own colours at night. */
const bright = (legend) => Object.fromEntries(Object.entries(legend).map(([k, c]) => [k, c === P.ink ? [c, P.plum1] : [c, c]]));

/** A bear, as they are won: hanging by the head, and hanging on. */
const BEAR = [
  ".bb...bb.",
  ".bLbbbbd.",
  "bLLbbbbbd",
  "bLkbbbkbd",
  "bbbmkmbbd",
  ".bbmmmbd.",
  "bbLbbbbdd",
  "bLbmmmbdd",
  "..bmmmbd.",
  "..bbbbbd.",
  "..bb.bd..",
  "..bb.bd..",
];
const CLINGER = [
  ".bb...bd.",
  "bb.....bd",
  "bbbb.bbbd",
  "bbLbbbbbd",
  "bLLbbbbbd",
  "bLkbbbkbd",
  ".bbmkmbd.",
  "..bmmmb..",
  "..bLbbd..",
  "..bmmmd..",
  "..bmmmd..",
  "..bb.bd..",
];
const FUR = {
  honey: { b: P.honey, L: P.yellow, d: P.s3, m: P.sand3, k: P.ink },
  pink: { b: P.pinkL, L: P.pinkP, d: P.pink, m: P.white, k: P.ink },
  sea: { b: P.sea3, L: P.sea4, d: P.sea2, m: P.white, k: P.ink },
  brown: { b: P.s4, L: P.s5, d: P.s2, m: P.s7, k: P.ink },
  snow: { b: P.white, L: P.white, d: P.stone2, m: P.pinkP, k: P.ink },
};

/**
 * The claw machine, which is a bear itself, with a bellyful of them. It has got hold of one, and the one has got hold of
 * another: nobody here goes home alone.
 */
function claw() {
  const t = new Thing(36, 64);
  const [cx, top, foot] = [18, 5, 61];
  const half = curve([[top, 6], [top + 1, 9], [top + 3, 11.4], [top + 6, 13], [top + 10, 13.6], [56, 13.6], [61, 12.6]]);
  for (const [x, dx] of [[cx - 10.5, 0.6], [cx + 10.5, -0.6]]) t.part((s) => { ball(s, x, 6, 5.1, 5.1, M.lilac); ball(s, x + dx, 6.4, 3, 3, { tones: [P.berry, P.pink, P.pinkL, P.pinkL, P.pinkP, P.white] }); }, { shadow: null });
  t.part((s) => hull(s, top, foot, (y) => cx - half(y), (y) => cx + half(y), [6, 6, 8, 5], M.lilac), { shadow: null, line: "soft" });
  // its face
  for (const x of [cx - 9, cx + 6]) t.stamp(x, 11, ["wkk", "kkk", "kkk"], { k: P.ink, w: P.white });
  t.part((s) => ball(s, cx, 14.5, 4.6, 3.5, M.cream), { shadow: null, line: "soft" });
  t.stamp(cx - 2, 12, ["kkkk", ".kk.", "k..k", ".kk."], { k: P.ink }).stamp(cx - 12, 14, ["pp"], { p: P.pinkL }).stamp(cx + 10, 14, ["pp"], { p: P.pinkL });
  // its belly: a glass box with the light on
  t.part((s) => pad(s, cx - 12, 19, 24, 31, M.gold, { r: 4, puff: 2 }), { shadow: null });
  t.part((s) => {
    for (let y = 21; y < 48; y++) for (let x = cx - 10; x < cx + 10; x++) s.set(x, y, y < 23 ? P.lilac : P.lilacP).lamp(x, y, y < 26 ? LIGHT.pink.hot : LIGHT.pink.core, "pink", 3);
    for (const [x, n] of [[cx - 4, 7], [cx - 1, 4]]) for (let i = 0; i < n; i++) s.rect(x - i, 23 + i, 2, 1, P.white).lamp(x - i, 23 + i, LIGHT.pink.hot, "pink", 0).lamp(x - i + 1, 23 + i, LIGHT.pink.hot, "pink", 0);
  }, { shadow: null });
  const stuffed = (x, y, rows, fur) => t.part((s) => s.stamp(x, y, rows, bright(FUR[fur])), { shadow: null, line: "soft" });
  stuffed(cx - 5, 35, CLINGER, "sea");
  stuffed(cx - 5, 25, BEAR, "honey");
  t.stamp(cx - 6, 21, ["....sSk....", "...sSSsk...", "..sS...kk..", ".s.......k.", "s.........k", "s.........k", ".s.......k."], bright({ s: P.slate2, S: P.slate4, k: P.slate1 }));
  stuffed(cx - 11, 42, BEAR.slice(0, 6), "snow");
  stuffed(cx + 3, 43, BEAR.slice(0, 5), "brown");
  t.stamp(cx - 3, 43, HEART, bright(HEARTS));
  // the ledge, with the stick that never quite does what you meant
  t.part((s) => s.rect(cx - 13, 48, 26, 2, P.sand3).rect(cx - 13, 50, 26, 2, P.honey), { shadow: [0, 2] });
  t.part((s) => { s.rect(cx - 8, 45, 2, 4, P.slate3); ball(s, cx - 7, 44, 2.5, 2.5, M.pink); s.set(cx - 8, 43, P.white); }, { shadow: null });
  t.part((s) => s.rect(cx + 5, 47, 4, 2, P.sea3).rect(cx + 5, 47, 2, 1, P.sea4), { shadow: null });
  for (let i = 0; i < 4; i++) t.lamp(cx + 5 + i, 47, LIGHT.cyan.hot, "cyan", 2).lamp(cx + 5 + i, 48, LIGHT.cyan.core, "cyan", 2);
  // where they come out, if they ever do, and its feet
  t.part((s) => { pad(s, cx - 6, 54, 12, 8, M.violet, { r: 3, puff: 2 }); s.rect(cx - 4, 56, 8, 5, P.plum1); s.stamp(cx - 2, 57, ["p.p.", "ppp.", ".p.."], { p: P.pinkL }); }, { shadow: null });
  for (const x of [cx - 9.5, cx + 9.5]) t.part((s) => { ball(s, x, 59.5, 4.8, 3.8, M.lilac); ball(s, x, 60, 2.6, 2, { tones: [P.pink, P.pink, P.pinkL, P.pinkL, P.pinkP, P.white] }); }, { shadow: null });
  t.outline();
  t.behind((x, y) => y > 56 && within(x, y, cx + 2, 61.5, 16, 2.6), (x) => (x > cx + 5 ? P.g2 : P.stone1));
  return standing("claw", t, 1, 1, { left: 8, spill: "#b7a0b4" });
}

// =====================================================================================================================
// The arrow
// =====================================================================================================================

/** How far (x, y) is from a path, and how far along it. */
function beside(path) {
  const pts = bend(path);
  const len = [0];
  for (let i = 1; i < pts.length; i++) {
    const [dx, dy] = [pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]];
    len.push(len[i - 1] + sqrt(dx * dx + dy * dy));
  }
  return (x, y) => {
    let best = [99, 0];
    for (let i = 0; i + 1 < pts.length; i++) {
      const [ax, ay] = pts[i];
      const [bx, by] = [pts[i + 1][0] - ax, pts[i + 1][1] - ay];
      const k = max(0, min(1, ((x - ax) * bx + (y - ay) * by) / (bx * bx + by * by || 1)));
      const [dx, dy] = [x - ax - bx * k, y - ay - by * k];
      const d = sqrt(dx * dx + dy * dy);
      if (d < best[0]) best = [d, len[i] + (len[i + 1] - len[i]) * k];
    }
    return best;
  };
}

/** Places along a path, `step` pixels from one to the next. */
function along(path, step, from = 0) {
  const pts = bend(path);
  const out = [];
  let due = from;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [dx, dy] = [pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]];
    const l = sqrt(dx * dx + dy * dy);
    for (; due <= l; due += step) out.push([pts[i][0] + (dx * due) / l, pts[i][1] + (dy * due) / l]);
    due -= l;
  }
  return out;
}

const DANDELION = [
  "...yYy...",
  ".yYyYyYy.",
  ".YyYYYyh.",
  "yYYyYyYyh",
  ".yYyYyhy.",
  ".hyYyhyh.",
  "...hhh...",
  "....g....",
  "....g....",
  "gg..g..gg",
  ".gGggGgG.",
];
/** The grandest sign on the street, and what it has to show. */
function neonarrow() {
  const t = new Thing(30, 72);
  const path = [[24.4, 27], [24.4, 16], [20.6, 7.8], [13.8, 6], [9.2, 11.4], [9, 20], [10.2, 29], [11, 37]];
  const near = beside(path);
  const full = near(11, 37)[1];
  const tip = (g) => inside([[11 - 9 - g * 1.6, 35 - g], [11 + 9 + g * 1.6, 35 - g], [11, 47.5 + g * 1.9]]);
  // it starts as thin as a whisper and ends as an arrow
  const shape = (r, g) => (x, y) => {
    const [d, v] = near(x, y);
    return d < r + 2.6 * (v / full) || tip(g)(x, y);
  };
  // the post
  t.part((s) => { tube(s, [[25, 24], [25, 66]], 1.6, M.steel); turned(s, 25, 65, [[0, 2], [2, 3.6], [4, 4]], M.iron); }, { shadow: null });
  t.part((s) => {
    const [rim, face] = [shape(2.8, 0.6), shape(1.2, -1)];
    for (let y = 0; y < 60; y++) for (let x = 0; x < 30; x++) if (rim(x - 1.5, y - 1.5) || rim(x - 0.5, y - 0.5)) s.set(x, y, P.s1);
    clay(s, 0, 0, 30, 56, rim, M.yellow, { puff: 2 });
    clay(s, 0, 0, 30, 56, face, M.copper, { puff: 2 });
    for (let y = 0; y < 56; y++) for (let x = 0; x < 30; x++) if (rim(x + 0.5, y + 0.5)) face(x + 0.5, y + 0.5) ? s.glow(x, y, shade(s.get(x, y))) : s.lamp(x, y, LIGHT.amber.core, "amber", 3);
    // its bulbs grow with it
    [...along(path, 5.6, 4), [11, 41.6]].forEach(([x, y], i) =>
      s.stamp(floor(x) - (i < 4 ? 0 : 1), floor(y) - 1, i < 4 ? ["wy", "yh"] : [".ww.", "wwyy", "wyyh", ".hh."], { w: [P.white, LIGHT.amber.hot], y: [P.yellow, LIGHT.amber.hot], h: [P.honey, LIGHT.amber.core] }));
  }, { shadow: null });
  // a dandelion, come up through a crack
  t.stamp(5, 68, ["kk..k....kk", "..kk.kkkk.."], { k: P.stone0 });
  t.part((s) => s.stamp(7, 55, DANDELION, { y: P.yellow, Y: P.sand3, h: P.honey, g: P.leaf2, G: P.leaf3 }), { shadow: null });
  for (const [x, y] of [[11, 59], [10, 58], [12, 60]]) t.lamps.push([x, y, "amber", 5]);
  t.outline();
  // and the rope that keeps the crowds off
  t.part((s) => {
    for (const x of [3, 20]) { tube(s, [[x, 60], [x, 69]], 1, M.gold); ball(s, x, 59, 1.9, 1.9, M.gold); s.rect(x - 2, 69, 4, 2, P.honey).rect(x - 2, 70, 4, 1, P.s3); }
    s.outline();
  }, { shadow: null, line: false });
  t.part((s) => tube(s, [[4, 61], [7, 65.4], [11.5, 67], [16, 65.4], [19, 61]], 1.1, M.berry), { shadow: null });
  t.behind((x, y) => y > 64 && within(x, y, 15, 69.5, 14, 2.5), P.stone1);
  return standing("neonarrow", t, 1, 1, { left: 12, spill: "#b9a8a8" });
}

// =====================================================================================================================
// Left by the kerb
// =====================================================================================================================

/** Two helmets, one seat, and a string of tins: they met an hour ago. */
function scooter() {
  const t = new Thing(40, 40);
  const tyre = { tones: [P.ink, P.ink, P.coal, P.coal, P.slate1, P.slate2] };
  const roll = (s, x, y) => {
    ball(s, x, y, 5.3, 5.3, tyre);
    for (let j = -4; j < 5; j++) for (let i = -4; i < 5; i++) if (within(x - 0.5 + i, y - 0.5 + j, x, y, 3.7)) s.set(x - 0.5 + i, y - 0.5 + j, i + j < 2 ? P.cream : P.stone2);
    ball(s, x, y, 2.6, 2.6, M.steel);
  };
  t.part((s) => roll(s, 7.5, 32.5), { shadow: null });
  t.part((s) => roll(s, 26.5, 32.5), { shadow: null });
  // the floor, the shield in front of it, and the mudguard
  t.part((s) => tube(s, [[10, 29.5], [21, 29.5]], 1.9, M.cream), { shadow: null });
  t.part((s) => tube(s, [[9.4, 28], [9.4, 22], [11, 16.6], [13.4, 11.6]], (k) => 3.4 - 1.1 * k, M.pink), { shadow: null });
  t.part((s) => clay(s, 1, 24, 14, 8, inside([[0.6, 7.6], [1, 4.4], [3.2, 1.6], [7, 0.4], [10.6, 1.8], [12.6, 5], [13, 7.6], [10.6, 7.4], [9.6, 5.2], [6.6, 4], [3.6, 5.2], [2.6, 7.6]]), M.pink, { puff: 2.6 }), { shadow: null });
  // handlebars, lamp and mirror
  t.part((s) => tube(s, [[14.6, 9], [16.2, 3.6]], 0.8, M.steel), { shadow: null });
  t.part((s) => ball(s, 16.5, 2.6, 2, 1.9, { tones: [P.sea1, P.sea2, P.sea3, P.sea4, P.white, P.white] }), { shadow: null });
  t.part((s) => tube(s, [[14, 10.6], [18.6, 9.4]], 1.3, { tones: [P.ink, P.ink, P.coal, P.slate1, P.slate2, P.slate3] }), { shadow: null });
  t.part((s) => ball(s, 13, 10.6, 3.6, 2.9, M.pink), { shadow: null });
  t.part((s) => ball(s, 9.6, 10.6, 2.3, 2.4, { tones: [P.slate3, P.honey, P.yellow, P.sand3, P.white, P.white] }), { shadow: null });
  // the tail, round as a bee, with a cream cheek
  t.part((s) => clay(s, 16, 18, 20, 14, inside([[2.4, 13], [1.6, 7], [2.6, 2.6], [6, 1], [14, 1], [17, 3], [18.8, 7], [19, 10], [16.6, 11.4], [15, 9.6], [10.5, 8.4], [6, 9.6], [5, 13]]), M.pink, { puff: 4.6 }), { shadow: null });
  t.part((s) => ball(s, 25.6, 23.4, 5.2, 2.6, M.cream), { shadow: null, line: "soft" });
  t.stamp(33, 23, ["wp", "pP", "pP"], { w: P.white, p: P.pinkL, P: P.berry });
  // the seat, and who goes where
  t.part((s) => pad(s, 18, 17, 16, 3.6, M.timber, { r: 1.8, puff: 2.2 }), { shadow: [0, 1] });
  t.part((s) => {
    s.stamp(17, 6, ["L......v", "lL....lv", "lpL..lpv", "llL..llv"], { l: P.lilac, L: P.lilacP, p: P.pinkL, v: P.violet });
    ball(s, 21, 13, 4.6, 4.5, M.lilac);
    s.stamp(16, 13, ["kkkk", "ksKk", ".kkk"], { k: P.plum1, s: P.sea3, K: P.plum2 });
  }, { shadow: null });
  t.part((s) => {
    ball(s, 30, 13, 4.6, 4.5, M.yellow);
    s.stamp(25, 13, ["kkkk", "ksKk", ".kkk"], { k: P.plum1, s: P.sea3, K: P.plum2 });
    s.stamp(30, 10, ["p.p", "ppp", ".p."], { p: P.pink });
  }, { shadow: null });
  t.outline();
  const all = new Thing(40, 40).put(t, -1, 0, { shadow: null, line: false });
  // the tins
  for (const [x, y, m] of [[36.5, 31.5, M.yellow], [30.5, 33.5, M.mint]])
    all.part((s) => turned(s, x, y, [[0, 2.5], [5, 2.5]], (u, v) => (v > 1 && v < 4 ? m : M.steel), { tilt: 0.4 }).stamp(x - 1.5, y - 1, ["kkk"], { k: P.slate1 }).outline(), { shadow: null, line: false });
  all.line(34, 27, 35, 28, P.cream).line(35, 28, 36, 31, P.cream).line(34, 27, 32, 30, P.cream).line(32, 30, 30, 33, P.cream);
  all.behind((x, y) => y > 33 && within(x, y, 20, 37.5, 20, 2.6), (x) => (x > 28 ? P.g2 : P.stone1));
  return standing("scooter", all, 1, 1, { left: 12 });
}

/** A pigeon with a system: cap on, eyes shut. */
const BATHER = [
  "...pPpp.....",
  "..pwppPpq...",
  ".pPpppppPq..",
  ".pppwPppwq..",
  "..qqqqqqq...",
  "..ggggGg....",
  ".ygkkggG....",
  "yYgggggG....",
  "..vvmvgG....",
  "..mvmssgG...",
  ".sSssssggG..",
  ".sSssssgggk.",
  ".ssssssggGkk",
  "..ssssggG.kk",
  "...ssggG....",
  "....o..o....",
  "...oo.oo....",
];
/** A fat little fellow with a leak, and somebody who has been waiting for one all week. */
function hydrant() {
  const t = new Thing(34, 38);
  const cx = 9;
  const steps = [-0.2, 0.2, 0.57, 0.84];
  const puddle = (g) => (x, y) => within(x, y, 24, 34.4, 9.6 - g, 2.9 - g * 0.6) || within(x, y, 15, 35, 8 - g, 2 - g * 0.5);
  for (let y = 26; y < 38; y++) for (let x = 0; x < 34; x++) if (puddle(0)(x, y)) t.set(x, y, puddle(1.2)(x, y) ? P.sea3 : P.sea2);
  t.rect(16, 35, 3, 1, P.sea4).rect(28, 33, 3, 1, P.white).rect(19, 36, 5, 1, P.sea4);
  // foot, barrel, collar and bonnet, all turned on one wheel
  t.part((s) => {
    turned(s, cx, 14, [[0, 6.4], [6, 6.6], [13.4, 6.4], [14.4, 7.8], [17, 8]], M.terra, { tilt: 0.3, steps });
  }, { shadow: null });
  for (const x of [3, 15.6]) t.part((s) => ball(s, x, 21, 2.2, 2.9, M.yellow), { shadow: null });
  t.part((s) => {
    turned(s, cx, 12.4, [[0, 7.6], [1.6, 7.6]], M.cream, { tilt: 0.3, steps });
    turned(s, cx, 5.6, [[0, 1.6], [1, 3.8], [3, 5.4], [5.4, 6.4], [7, 6.8]], M.sky, { tilt: 0.3, steps: [-0.2, 0.3, 0.8, 0.95] });
    turned(s, cx, 2.8, [[0, 1.8], [3, 1.8]], M.yellow, { tilt: 0.3 });
  }, { shadow: [0, 2] });
  // his nose is a brass cap, and he is trying not to look
  t.part((s) => ball(s, cx - 0.5, 24.5, 2.7, 2.7, M.yellow), { shadow: [1, 1] });
  t.rect(cx - 1, 24, 1, 1, P.s2);
  for (const x of [cx - 5, cx + 1]) t.stamp(x, 18, ["lll", "wkk", "wkk"], { k: P.ink, w: P.white, l: P.wine });
  // the bather, and the water
  t.part((s) => s.stamp(20, 18, BATHER, { ...{ g: P.slate3, s: P.slate4, S: P.white, G: P.slate2, k: P.slate1, y: P.yellow, Y: P.terra3, v: P.leaf2, m: P.violet, o: P.terra2 }, p: P.pinkL, P: P.pinkP, w: P.white, q: P.pink }), { shadow: null });
  t.outline();
  t.part((s) => {
    tube(s, [[18, 20], [19.4, 13], [23, 10], [26, 12], [26.6, 17]], 1.3, { tones: [P.sea2, P.sea3, P.sea4, P.sea4, P.white, P.white] });
    s.outline(() => P.sea2);
  }, { shadow: null, line: false });
  for (const [x, y] of [[21, 15], [31, 15], [33, 19], [19, 21], [29, 12]]) t.stamp(x, y, ["w", "a"], { w: P.white, a: P.sea3 });
  t.behind((x, y) => y > 29 && within(x, y, 11, 35, 11, 2.6), P.road0);
  return standing("hydrant", t, 1, 1, { left: 6 });
}

/** The gull that noticed. It has since moved in. */
const LODGER = [
  "....wwwwww....",
  "...wwwwwwwg...",
  "..wwwwwwwwwg..",
  "..wwkkwwwwwg..",
  "ooowkkwwwwwg..",
  "oooowwwwwwwg..",
  ".OOOOwwwwwwg..",
  "...wwwwwwwgg..",
  "...wwwwwwwg...",
  "...wwwwwwwgg..",
  "..wwwwwwwwgg..",
  "..wwwwwwwwwgg.",
];
const LETTER = [
  "....eee...",
  "..eewwe...",
  "eewwwwwe..",
  "ewwpwpwe..",
  ".ewpppwwe.",
  ".ewwpwwwe.",
  "..ewwwwwwe",
  "..ewwwee..",
  "...eee....",
];
/** The bin: lunch, a bouquet, a letter, and how the evening went. */
function bin() {
  const t = new Thing(38, 48);
  const [cx, rim, r] = [17, 28, 9.6];
  const can = { tones: [P.slate1, P.slate2, P.slate3, P.slate4, P.white, P.white] };
  const steps = [-0.2, 0.16, 0.56, 0.86];
  filled(t, (s) => {
    turned(s, cx, rim, [[0, r], [1.4, r], [2, 8.6], [15, 7.8], [16, 8]], grained(can, (deg, v, tone, rad) => (v > 2 && ((deg + 360 + 15) % 30) * rad < 72 ? max(0, tone - 1) : v > 14 ? min(2, tone) : tone)), { open: true, steps });
    mouth(s, cx, rim, r, can, { rim: 1.4, deep: 2, fill: P.coal });
  }, () => {
    t.part((s) => {
      for (const [x, y, dx] of [[24, 18, -1], [26.4, 15, 0], [28.8, 16, 1.4], [31, 19, 2.6], [27.6, 19, 0.6]]) tube(s, [[x, 27], [x + dx, y]], 1.1, M.yellow);
      clay(s, 20, 20, 13, 15, inside([[1.4, 3], [12, 4.4], [5.6, 15], [2.4, 15]]), (u, v) => (floor(u + v * 0.34) % 4 < 2 ? M.sky : M.cream), { puff: 3 });
    }, { shadow: null });
    t.part((s) => s.stamp(8, 16, LODGER, { w: P.white, g: P.stone2, k: P.ink, o: P.orange, O: P.terra2 }), { shadow: [1, 1] });
  }, brink(cx, rim, r, 0.36));
  // the lid, which it wears
  slant(t, (s) => {
    turned(s, 16, 9.4, [[0, 3], [1, 6.6], [2.4, 9], [3.4, 9.8], [4.6, 9.6]], can, { tilt: 0.3, steps });
    tube(s, [[13.6, 8.6], [14, 6], [18, 6], [18.4, 8.6]], 0.9, M.iron);
  }, 16, 0.26, { shadow: [0, 1] });
  t.part((s) => s.stamp(20, 27, LETTER, { e: P.stone2, w: P.white, p: P.pink }), { shadow: [1, 1] });
  // one ball of paper that missed
  t.part((s) => { ball(s, 32, 44, 2.6, 2.4, M.cream); s.set(31, 43, P.stone2).set(32, 44, P.stone2); }, { shadow: null });
  t.outline();
  // a peel, and flowers, over the side with their heads down
  t.part((s) => {
    for (const path of [[[14, 30.6], [12, 33], [11.6, 36.6]], [[14.6, 30.6], [15.4, 34], [14.8, 38]], [[15, 30.6], [18, 32.6], [18.8, 35.6]]]) tube(s, path, (k) => 1.5 - k * 0.8, M.yellow);
    s.outline();
  }, { shadow: [1, 1], line: false });
  for (const [x0, y0, x1, y1, x2, y2] of [[9, 29, 6, 27, 4, 31], [10, 30, 8, 29, 7, 36]]) t.line(x0, y0, x1, y1, P.leaf1).line(x1, y1, x2, y2, P.leaf1);
  t.part((s) => {
    for (const [x, y, q, r, R] of [[1, 31, P.pinkL, P.pink, P.berry], [5, 36, P.lilacP, P.lilac, P.violet]]) s.stamp(x, y, ["..g..", ".qrr.", "qqrrR", "qrqRR", "q.r.R"], { g: P.leaf2, q, r, R });
    s.outline();
  }, { shadow: [1, 1], line: false });
  t.behind((x, y) => y > 40 && within(x, y, cx + 3, 45, 12, 2.8), P.g2);
  return standing("bin", t, 1, 1, { left: 10 });
}

/** Outside the comedy club: half of the oldest joke there is. */
const HALF_A_JOKE = [
  "....ppp.....",
  "...pp.pp....",
  "......pp....",
  ".....pp.....",
  "............",
  ".....pp.....",
  "............",
  "..rr.....w..",
  ".www....ww..",
  "ywkww..wwww.",
  "..wwwwwwww..",
  "...wwwwww...",
  "....wwww....",
  "....y..y....",
  "...yy.yy....",
  "............",
  ".cc.cc.cc.cc",
  ".cc.cc.cc.cc",
  "cc.cc.cc.cc.",
  "cc.cc.cc.cc.",
];
/** A rubber chicken, hung up until the second show. */
const RUBBER = [
  "....ww....",
  "...w..w...",
  "..rw..w...",
  ".rryywy...",
  ".oykyyw...",
  "oooyyy....",
  ".Orryy....",
  "...yyh....",
  "...yyh....",
  "...yyh....",
  "..yyyyh...",
  ".yyYyyyh..",
  "yYyyYyyhh.",
  "yyyyyyyhh.",
  "y.yyyyhh..",
  "...yyhhh..",
  "...yh.yh..",
  "...yh.yh..",
  "...yh..yh.",
  "..oo...oo.",
  "..o.o..o.o",
];
function aboard() {
  const t = new Thing(34, 38);
  // the far leg, then the board
  t.part((s) => tube(s, [[21, 8], [27, 34]], 1.6, M.timber), { shadow: null });
  const board = (g) => (x, y) => {
    const k = (y - 3) / 32;
    const [l, r] = [6.4 - 3.4 * k + g, 21.6 + 3.4 * k - g];
    return x >= l && x <= r && y <= 33.6 - g && (y > 9 ? true : within(floor(x), floor(y), 14, 10, 7.6 - g, 7.4 - g));
  };
  t.part((s) => clay(s, 0, 0, 30, 36, board(0), M.leaf, { puff: 2.4 }), { shadow: null });
  t.part((s) => {
    for (let y = 0; y < 36; y++) for (let x = 0; x < 30; x++) if (board(3)(x + 0.5, y + 0.5)) s.set(x, y, y < 8 ? P.coal : P.slate1);
  }, { shadow: null });
  t.stamp(8, 8, HALF_A_JOKE, { p: P.pinkL, w: P.cream, k: P.coal, r: P.pinkL, y: P.yellow, c: P.slate4 });
  t.part((s) => s.stamp(20, 5, RUBBER, { r: P.pink, y: P.yellow, Y: P.honey, h: P.honey, k: P.ink, o: P.orange, O: P.terra2, w: P.cream }), { shadow: [1, 1] });
  t.outline();
  t.behind((x, y) => y > 30 && within(x, y, 17, 35, 14, 2.8), P.road0);
  return standing("aboard", t, 1, 1, { left: 7 });
}

// =====================================================================================================================
// The tables on the grass
// =====================================================================================================================

/** A squirrel with somebody's supper. */
const THIEF = [
  "...LLLLL..........",
  "..LLttttL.........",
  ".LLtttttt..o...o..",
  ".Ltttttttt.oo.oo..",
  ".LttTTTttT.oooooo.",
  "LtttT..TT.oowkoooo",
  "LtttT.....ookkoook",
  "LttttT....ooooooc.",
  ".LtttT....oooocc..",
  ".LttttT..oooooo...",
  "..LttttTooooooo...",
  "..LttttTooOooo....",
  "...LtttTooOOoooo..",
  "....LttoooOooooo..",
  ".....TtoooooOoo...",
  ".....Toooooooo....",
  "......ooooooooo...",
];
const REDHEAD = { L: P.s7, T: P.terra1, t: P.terra3, o: P.terra2, O: P.terra1, c: P.s7, k: P.ink, w: P.white };
const PLANK = { tones: [P.s0, P.s1, P.s2, P.s4, P.sand1, P.sand2] };
/** Planks side by side, seen from above, and the front edge of the last: rows of [depth, tone]. */
function planks(t, x, y, w, rows, seed, m = PLANK) {
  const C = m.tones;
  let top = y;
  rows.forEach(([h, tone], n) => {
    const edge = n === rows.length - 1;
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        // a long thin grain, and a pale near edge to every board
        const at = i + floor(dice(j, n, seed) * 12);
        const line = !edge && j < h - 1 && dice(floor(at / 12), n * 5 + j, seed + 1) > 0.7 && at % 12 > 1;
        t.set(x + i, top + j, C[edge ? (j === 0 ? tone + 1 : tone) : j === h - 1 && n < rows.length - 2 ? tone - 2 : line ? tone - 1 : j === 0 && i < w * 0.45 ? min(5, tone + 1) : tone]);
      }
    top += h;
  });
  return t;
}
/** Gingham: white, pale where one thread crosses, and full where two do. */
const gingham = (i, j, [full, half]) => [P.white, half, full][((i >> 1) & 1) + ((j >> 1) & 1)];

/** A tall glass of something pink, or not. Its straw is put in later. */
const GLASS = [
  "wwwwwww",
  "wgddDgg",
  "wlddDDg",
  "wlddDDg",
  "wlddDDg",
  "wlddDDg",
  ".wdDDg.",
];
const CHIPS = [
  "..y..y.y...",
  ".yYy.yYyy..",
  "yYyyyYyyYy.",
  "yyYyYyyYyy.",
  "rwwrrwwrrwR",
  "rwwrrwwrrwR",
  ".wwrrwwrrR.",
];

/** A trestle table and its two benches, `laid` with a cloth and what is left on it; `last` draws what is too thin for an outline. */
function picnic(name, laid, last, more) {
  const t = new Thing(48, 50);
  // the far bench, the trestles, the top, and the near bench
  t.part((s) => planks(s, 6, 11, 36, [[3, 3], [2, 2]], 3), { shadow: null });
  for (const x of [11, 37]) t.part((s) => { tube(s, [[x, 26], [x, 47]], 1.6, M.timber); tube(s, [[x - 5, 46], [x, 28]], 1.3, M.timber); }, { shadow: null });
  t.part((s) => planks(s, 4, 15, 40, [[4, 4], [4, 4], [4, 4], [3, 2]], 5), { shadow: [0, 4] });
  t.part((s) => planks(s, 3, 37, 42, [[4, 4], [3, 2]], 9), { shadow: [0, 3] });
  laid(t);
  t.outline();
  last(t);
  t.behind((x, y) => (y > 28 && y < 37 && x > 5 && x < 45) || (y > 42 && within(x, y, 25, 46.5, 22, 3)), (x, y) => (y < 33 && x > 8 && x < 42 ? P.g1 : P.g2));
  return standing(name, t, 2, 1, more);
}
/** A cloth over the table and its near edge, with a wavy hem. */
function cloth(t, x, w, threads) {
  return t.part((s) => {
    for (let i = 0; i < w; i++) for (let j = 0; j < 18 + (i % 4 === 1 || i % 4 === 2 ? 1 : 0); j++) s.set(x + i, 15 + j, j < 12 ? gingham(i, j, threads) : shade(gingham(i, j, threads)));
  }, { shadow: [1, 1], line: "soft" });
}

function picnictable() {
  return picnic("picnictable", (t) => {
    // a heart somebody cut in the bench
    t.stamp(9, 38, ["h.h", "hhh", ".h."], { h: P.s2 });
    cloth(t, 19, 22, [P.pinkL, P.pinkP]);
    t.part((s) => s.stamp(23, 10, GLASS, { w: P.white, d: P.pinkL, l: P.pinkP, D: P.pink, g: P.slate4 }), { shadow: [2, 1] });
    t.part((s) => s.stamp(33, 11, GLASS, { w: P.white, d: P.yellow, l: P.sand3, D: P.honey, g: P.slate4 }), { shadow: [2, 1] });
    t.part((s) => s.stamp(25, 21, CHIPS, { y: P.yellow, Y: P.sand3, r: P.sea2, w: P.white, R: P.sea1 }), { shadow: [1, 1] });
    t.part((s) => s.stamp(1, 4, THIEF, REDHEAD), { shadow: [1, 1] });
    t.part((s) => s.stamp(12, 12, KNOT, { c: P.yellow, b: P.honey }), { shadow: null });
  }, (t) => {
    for (const [x, y, dx, c] of [[26, 11, 1, P.sea2], [37, 12, -1, P.berry]]) t.line(x, y, x + dx * 2, y - 5, c).set(x + dx * 3, y - 5, c).set(x + dx * 4, y - 5, c);
  });
}

/** A candle in a bottle, and it has been there some time. */
const CANDLE = [
  "...wc....",
  "..wwc....",
  "..wwcw...",
  "..wwccw..",
  "..wggcw..",
  "..wGgd...",
  "...Ggd...",
  "..GGggd..",
  ".GGggggd.",
  ".SsSsSss.",
  "SsSsSsSsd",
  "sSsSsSssd",
  "SsSsSssSd",
  ".sssssdd.",
];
const SPAGHETTI = [
  "......rrR......",
  "....rrrrrRR....",
  "...yrrRrrrRh...",
  "..yYyyrrYyyhh..",
  ".yYyyYYyyYYyhh.",
  "wyyYYyyyYyyyYhg",
  "wwhyyyhhyyyhhgg",
  ".wwwwwwwwwwwgg.",
  "...ggggggggg...",
];
/** The other table. Somebody has gone to a great deal of trouble: a candle, one plate, two forks. */
function candlelit() {
  return picnic("picnictable.1", (t) => {
    cloth(t, 11, 28, [P.blueL, P.lilacP]);
    t.part((s) => s.stamp(22, 15, SPAGHETTI, { y: P.yellow, Y: P.sand3, h: P.honey, r: P.terra2, R: P.terra1, w: P.white, g: P.stone2 }), { shadow: [1, 1] });
    t.part((s) => s.stamp(11, 8, CANDLE, { w: P.white, c: P.stone3, g: P.leaf2, G: P.leaf3, d: P.leaf1, s: P.s4, S: P.s7 }), { shadow: [2, 1] });
  }, (t) => {
    t.stamp(13, 3, ["..y..", ".yyo.", ".yYo.", "..Y.."], { y: P.yellow, Y: P.sand3, o: P.orange });
    for (const [x, y] of [[15, 3], [14, 4], [15, 4], [14, 5], [15, 5], [15, 6]]) t.lamp(x, y, y > 3 ? LIGHT.window.hot : LIGHT.window.core, "window", 18);
    for (const flip of [false, true]) t.stamp(flip ? 32 : 22, 5, ["ww...", "wws..", "wws..", ".ws..", ".ws..", ".ws..", "..ws.", "..ws.", "..ws.", "...s."], { w: P.white, s: P.slate3 }, flip);
  }, { spill: "#a3929f" });
}

export function sprites(world) {
  // The second table on the grass is laid differently, for a map that names it.
  const spare = wanted(world, "picnictable.1") ? [candlelit()] : [];
  return [foodvan(), billboard(), vending(), claw(), neonarrow(), scooter(), hydrant(), bin(), aboard(), picnictable(), ...spare];
}
