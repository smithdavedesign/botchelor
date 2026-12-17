/**
 * Gardenside's smaller things: the bandstand, a picnic, a swan to pedal, and the ducks. They are modelled with the
 * square's tools (props/square.mjs), so the park and the Front are lit by the same sun.
 */
import { icos, isin, wave } from "../pix.mjs";
import { LIGHT, P, edge, selective, shade } from "../palette.mjs";
import { M, Piece, around, ball, behind, bulb, carve, clamp, curve, cut, inOval, lamplit, lit, mod, press, put, relight, standing, tube, turn } from "./square.mjs";

const { abs, ceil, floor, max, min, round, sqrt } = Math;

// =====================================================================================================================
// The bandstand
// =====================================================================================================================

/**
 * The square's lathe with eight flat sides in place of a round one: `profile` is [row, distance from the middle to a
 * side]. The skin's u is the side (0 faces right, 2 faces us, 4 left) plus how far along it we are, 0 to 1.
 */
function eight(p, cx, y, profile, skin, { flat = 0.45, soft = false, band = false } = {}) {
  const last = profile[profile.length - 1][0];
  const wide = soft ? curve(profile) : (q) => {
    const i = max(1, profile.findIndex(([row]) => row >= q));
    const [[a, r], [b, s]] = [profile[i - 1], profile[i]];
    return r + ((s - r) * (q - a)) / (b - a || 1);
  };
  const R = max(...profile.map(([, r]) => r)) * 1.09 + 1;
  const up = sqrt(1 - flat * flat);
  const [x0, y0] = [floor(cx - R), floor(y - R * flat) - 1];
  const [w, h] = [ceil(R * 2) + 2, ceil(last + R * flat * 2) + 3];
  const at = new Array(w * h).fill(null);
  for (let q = last; q > -0.01; q -= 0.5) {
    const r = max(0.5, wide(q));
    const [a, b] = [max(0, q - 0.75), min(last, q + 0.75)];
    const slope = b > a ? (wide(b) - wide(a)) / (b - a) : 0;
    const c = 1 / sqrt(1 + slope * slope);
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const [dx, dy] = [x0 + i + 0.5 - cx, (y0 + j + 0.5 - y - q) / flat];
        let [d, k] = [-1e9, 0];
        for (let s = 0; s < 8; s++) {
          const f = (dx * icos(s * 45) + dy * isin(s * 45)) / 1024;
          if (f > d) [d, k] = [f, s];
        }
        if (d > r) continue;
        const [nx, ny] = [icos(k * 45) / 1024, isin(k * 45) / 1024];
        const along = clamp(0.5 + (dy * nx - dx * ny) / (r * 0.8285), 0, 0.999);
        at[j * w + i] = q < 0.3 && band ? null : q < 0.3 && d < r - 0.8 ? [0, -up, k + along, -1] : [nx * c, ny * c * flat - slope * c * up, k + along, q];
      }
  }
  return carve(p, x0, y0, w - 1, h - 1, (px, py) => at[floor(py - y0) * w + floor(px - x0)], skin);
}
/** A corner of the same eight-sided thing, as [x, y]: corner n is between side n and the next one. */
const corner = (cx, y, r, n, flat = 0.45) => around(cx, y, r * 1.0824, r * 1.0824 * flat, n * 45 + 22.5);

/**
 * The double bass. He is the well's prince, on his evening off, and the only one who has turned up: crown, bow tie, and
 * one eye on the lawn for the rest of the band.
 */
const FROG = [
  "..ggg....ggg..",
  ".ggggg..ggggg.",
  ".gggggggggggg.",
  "gggggggggggggg",
  "gggggggggggggg",
  "gggggggggggggg",
  ".gggggggggggg.",
  "..gggggggggg..",
  "...glllllg....",
  "..gglllllgg...",
  "..glllllllg...",
  "..glllllllg...",
  "..gllllllgg...",
  "..ggllllggg...",
  "..gggllgggg...",
  "..ggg..gggg...",
  ".gggg...gggg..",
];
const BASS = [
  "....ss....",
  "...ssss...",
  "...ss.s...",
  ".ss.nn.ss.",
  "....nn....",
  ".ss.nn.ss.",
  "....nn....",
  "....nn....",
  "....nn....",
  "...onno...",
  "..oonnoo..",
  ".ooonnooo.",
  ".ooonnooo.",
  ".ooonnooo.",
  "..oonnoo..",
  "..oonnoo..",
  "..ofnnfo..",
  ".oofoofoo.",
  "ooofoofooo",
  "ooowwwwooo",
  "oooossoooo",
  "oooossoooo",
  "oooossoooo",
  ".ooossooo.",
  "..oooooo..",
  "....ss....",
];
const GREEN = [P.g0, P.g1, P.g2, P.g3, P.g4, P.sand3];
const VARNISH = [P.wine, P.terra1, P.terra2, P.orange, P.yellow, P.sand3];
function bassist() {
  const [w, h] = [30, 30];
  const q = new Piece(w, h);
  press(q, 2, 12, FROG, { g: GREEN, l: [P.sand1, P.sand2, P.sand3, P.sand3, P.white, P.white] }, { puff: 4 });
  q.stamp(2, 12, ["..WWW....WWW..", "..WWk....WWk..", "..WWk....WWk..", "..............", ".p..........p.", "..k........k..", "...kkkkkkkk..."], { W: P.white, k: P.ink, p: P.pinkL });
  q.stamp(5, 8, ["y.yy.y", "yyyyyh", "yYyyhh"], { y: P.yellow, Y: P.sand3, h: P.honey });
  q.stamp(4, 19, ["pp.pp", "pPPPp", "pp.pp"], { p: P.pink, P: P.berry });
  const part = (draw, line) => put(q, draw(new Piece(w, h)), 0, 0, { shadow: null, ...(line !== undefined && { line }) });
  part((o) => press(o, 15, 3, BASS, { o: VARNISH, s: P.s3, n: P.s0, w: P.sand3, f: P.s0 }, { puff: 3 }));
  // one hand on the neck of it, the other on the bow
  part((o) => tube(o, [[13, 20], [15.4, 14.6], [19, 11]], 1.3, GREEN));
  part((o) => o.line(9, 24, 28, 20, P.s1).line(9, 25, 28, 21, P.white), false);
  return part((o) => tube(o, [[4, 21], [5.6, 24.6], [10, 25]], 1.4, GREEN));
}

/** A music stand with the evening's one piece on it. */
const SHEET = ["wwwwwwww", "wkwwkkww", "wwwkwwkw", "wwwwwwws", "iiiiiiii", "...ii...", "...ii...", "...ii...", "...ii...", "..i..i..", ".i....i."];

const VIOLIN = [
  ".oyo..oyo......",
  "oyyoo.oyoo...s.",
  "oyobooobonnnnss",
  "oowwwwwwwwnnnss",
  "ooobooobonnnnss",
  "oOOOO.OOOO...s.",
  ".OOO..OOO......",
];
/** Second violin. She set off at four, and has only the lawn to go. */
function violinist() {
  const [w, h] = [22, 22];
  const q = new Piece(w, h);
  tube(q, [[20.4, 19.8], [14, 19.2], [8, 18.8], [4.6, 17], [3.8, 14]], (t) => 1 + t * 1.1, M.yellow);
  put(q, ball(new Piece(w, h), 13.4, 13.6, 5.4, 5.2, M.pink), 0, 0, { shadow: null });
  q.stamp(10, 11, [".bbb..", "b..bb.", "b.b..b", "b..bbb", ".b...."], { b: P.berry });
  const eyes = new Piece(w, h);
  eyes.vline(2, 12, 2, P.yellow).vline(5, 12, 3, P.honey).stamp(1, 9, ["kW", "kW", "WW"], { W: P.white, k: P.ink }).stamp(5, 9, ["kW", "kW", "WW"], { W: P.white, k: P.ink });
  put(q, eyes, 0, 0, { shadow: null });
  q.set(3, 16, P.pinkL).hline(1, 18, 2, P.s3);
  // and over her head, where it can't get wet, the violin
  const fiddle = cut(VIOLIN, { y: P.yellow, o: P.orange, O: P.terra2, b: P.s0, w: P.sand3, n: P.s4, s: P.s7 });
  return put(q, fiddle, 5, 0, { shadow: null });
}

/** A golden note for the very top. */
const NOTE = ["...GG.", "...GGg", "...G.g", "...G..", ".GGG..", "GGGg..", ".gg..."];

/** Light on the players from over their heads, where the bulbs are. */
const toplit = (p) => relight(p, [-0.16, -0.7, 0.7], () => 0, { steps: [-0.3, 0.14, 0.6, 0.94] });

function bandstand() {
  const [w, h, cx] = [72, 106, 33];
  const p = new Piece(w, h);
  const [floorY, eaveY, flat, R] = [77, 28, 0.32, 29.5];
  // the platform: pale boards, on a white wall with a hollow panel in each side
  eight(p, cx, floorY, [[0, 26], [1.6, 26], [2, 24.8], [6, 24.8], [6.4, 26.4], [8, 26.4]], (t, u, v, x, y) => {
    if (v < 0) return mod(y, 4) === 0 ? P.s4 : inOval(x, y, cx - 12, floorY + 10, 26, 9) ? P.s7 : P.s5;
    if (v < 1.8 || v > 6.2) return M.white[clamp(t + 1, 1, 4)];
    const a = u - floor(u);
    return a > 0.12 && a < 0.88 && v > 2.6 ? M.violet[clamp(t, 1, 3)] : M.white[clamp(t, 1, 4)];
  }, { flat });
  // a plum curtain closes the three far sides, so that whoever plays is easy to see
  const cloth = new Piece(w, h);
  for (const n of [5, 6, 7]) {
    const [[a, b], [c, d]] = [corner(cx, floorY, 23, n - 1, flat), corner(cx, floorY, 23, n, flat)];
    for (let x = round(a); x < round(c); x++) {
      const foot = round(b + ((d - b) * (x + 0.5 - a)) / (c - a));
      const fold = mod(x - cx, 6);
      cloth.vline(x, eaveY, foot - eaveY, fold === 0 ? P.ink : fold === 2 ? P.plum2 : P.plum1);
    }
  }
  put(p, cloth, 0, 0, { shadow: [0, 2], line: () => P.s2 });
  const post = (n) => {
    const [a, b] = corner(cx, floorY, 23.4, n, flat);
    const top = corner(cx, eaveY, 23.4, n, flat)[1];
    const one = new Piece(w, h);
    const x = round(a) - 1;
    one.rect(x, floor(top), 3, ceil(b - top), P.cream).vline(x, floor(top), ceil(b - top), P.white).vline(x + 2, floor(top), ceil(b - top), P.stone2);
    one.rect(x - 1, round(b) - 2, 5, 2, P.honey).hline(x - 1, round(b) - 2, 3, P.yellow);
    put(p, one, 0, 0, { shadow: null });
  };
  for (const n of [4, 7]) post(n);
  lamplit(p, (x, y) => !cloth.opaque(x, y), (x, y) => (inOval(x, y, cx, floorY, 24, 9) ? 0 : 1), (x, y) => y > floorY || x < cx - 20 || x > cx + 20);
  // the band, as far as it has got
  for (const [x, y] of [[cx + 14, floorY - 15], [cx + 9, floorY - 10]]) {
    const stand = cut(SHEET, { w: P.white, k: P.slate2, i: P.coal, s: P.stone2 });
    lamplit(stand, () => true, () => 0, () => true);
    put(p, stand, x, y, { shadow: [1, 1] });
  }
  put(p, toplit(bassist()), cx - 21, floorY - 27, { shadow: [1, 1] });
  for (const n of [3, 0]) post(n);
  // four steps down to the lawn
  const stairs = new Piece(w, h);
  for (const i of [0, 1, 2, 3]) {
    const [x, y, n] = [cx - 11 - i, floorY + 9 + i * 5, 22 + i * 2];
    stairs.rect(x, y, n, 3, P.cream).hline(x, y, n, P.white).rect(x, y + 3, n, 2, P.stone2).vline(x + n - 1, y, 5, P.stone1);
  }
  lamplit(stairs, () => true, (x, y) => (y < floorY + 14 ? 0 : 1), () => true);
  put(p, stairs, 0, 0, { shadow: null });
  for (const n of [3, 0]) lamplit(p, (x, y, c) => abs(x - corner(cx, floorY, 23.4, n, flat)[0]) < 3 && y > eaveY + 8 && y < floorY + 4, () => 0, () => true);

  // the roof: eight sides in violet and cream that sweep out to the eaves, with a gold rib down every corner
  const roof = new Piece(w, h);
  eight(roof, cx, eaveY, [[0, R], [5, R]], (t, u, v) => (v < 1.2 || v > 3.8 ? M.gold : M.white)[clamp(t + 1, 1, 4)], { flat, band: true });
  const sweep = [[0, 4], [2.6, 6.4], [5.6, 11.4], [8.6, 17.8], [11, 23.6], [13, R]];
  eight(roof, cx, eaveY - 13, sweep, (t, u) => (abs(u - floor(u) - 0.5) < 0.19 ? M.white : M.violet)[clamp(t, 1, 4)], { flat, soft: true });
  const wide = curve(sweep);
  for (const n of [4, 7, 3, 0, 2, 1]) for (let q = 1; q <= 13; q += 0.2) {
    const [x, y] = corner(cx, eaveY - 13 + q, wide(q) - 0.4, n, flat);
    roof.set(round(x - 0.5), round(y - 0.5), n > 1 && n < 5 ? P.yellow : P.honey);
  }
  // a ring of bulbs, the same to the left as to the right
  for (const s of [-1, 1]) for (const [n, f] of [[1, 0.5], [0, 0], [0, 0.42], [0, 0.84], [-1, 0.5]]) {
    const [a, b] = [corner(cx, eaveY + 2.6, R - 0.6, n + 1, flat), corner(cx, eaveY + 2.6, R - 0.6, n, flat)];
    const x = n === 1 ? 4.6 : a[0] + (b[0] - a[0]) * f - cx;
    bulb(roof, cx + x * s, n === 1 ? a[1] : a[1] + (b[1] - a[1]) * f, "amber", 1);
  }
  // bunting along the three near sides: short in the middle, so as not to hang in anybody's eyes
  const flags = new Piece(w, h);
  const CLOTH = [P.yellow, P.sea3, P.cream, P.lilac];
  let hung = 0;
  for (const n of [3, 2, 1]) {
    const [a, b] = [corner(cx, eaveY + 5.4, R - 1, n, flat), corner(cx, eaveY + 5.4, R - 1, n - 1, flat)];
    const k = n === 2 ? 4 : 3;
    for (let i = 0; i < k; i++) {
      const at = (f) => [round(a[0] + (b[0] - a[0]) * f), round(a[1] + (b[1] - a[1]) * f)];
      const [[x0, y0], [x1, y1]] = [at(i / k), at((i + 1) / k)];
      const c = CLOTH[hung++ % 4];
      const long = n === 2 ? 5.4 : n === 3 ? 9 - i * 1.4 : 6.2 + i * 1.4;
      for (let x = x0; x < x1; x++) {
        const f = (x + 0.5 - x0) / (x1 - x0);
        const y = round(y0 + (y1 - y0) * f);
        for (let j = 0; j < long * (1 - abs(f - 0.5) * 2); j++) flags.set(x, y + j, x < x0 + (x1 - x0) / 2 ? c : shade(c));
      }
    }
  }
  lamplit(flags, () => true, () => 0);
  put(p, flags, 0, 0, { shadow: [1, 2] });
  put(p, roof, 0, 0, { shadow: [0, 2] });
  // a little lantern of a tower on it, and a note
  const tower = new Piece(w, h);
  eight(tower, cx, eaveY - 16, [[0, 4.4], [3, 4.4]], (t, u) => (abs(u - floor(u) - 0.5) < 0.3 ? M.gold : M.white)[clamp(t + 1, 1, 4)], { flat });
  eight(tower, cx, eaveY - 20, [[0, 1], [2, 3.4], [3.4, 6], [4, 6.4]], (t) => M.violet[clamp(t, 1, 4)], { flat });
  lamplit(tower, (x, y, c) => [P.sand3, P.yellow, P.honey].includes(c), () => 0);
  put(p, tower, 0, 0);
  const note = cut(NOTE, { G: P.yellow, g: P.honey });
  lamplit(note, () => true, () => 0);
  put(p, note, cx - 5, eaveY - 28, { shadow: null });
  // the one who is late, out on the grass
  const late = violinist();
  lamplit(late, () => true, (x) => (x < 16 ? 1 : 2));
  put(p, late, w - 23, h - 22, { shadow: null });
  p.outline((x, y, c) => (y < eaveY + 4 && x > cx && y > eaveY - 13 ? P.plum1 : edge(c)));
  behind(p, (x, y) => inOval(x, y, cx + 3, floorY + 9.4, 28, 9) || inOval(x, y, w - 10, h - 1.6, 10, 1.8) || (y > floorY + 14 && y < h - 0.5 && x > cx && x < cx + 12 + (y - floorY - 9) * 0.2 + 3), P.g2);
  return p;
}

// =====================================================================================================================
// The picnic
// =====================================================================================================================

// The cloth, lying on the grass: 24 pixels wide at its far side and 32 at its near one.
const CLOTH = { cx: 17, top: 23, deep: 27, far: 12, near: 16 };
/** Blue and white checks that grow towards us, with two soft folds across them and a corner turned over. */
function blanket(p) {
  const { cx, top, deep, far, near } = CLOTH;
  const rows = [4, 9, 14, 20, 27];
  const creased = { [P.white]: P.lilacP, [P.blueL]: P.lilac, [P.blue]: P.violet };
  for (let j = 0; j < deep; j++) {
    const half = far + ((near - far) * j) / (deep - 1);
    for (let x = ceil(cx - half); x < cx + half; x++) {
      const col = floor(((x + 0.5 - cx) / half + 1) * 3);
      const row = rows.findIndex((r) => j < r);
      const c = col % 2 && !(row % 2) ? P.blue : col % 2 || !(row % 2) ? P.blueL : P.white;
      const fold = (j < 17 && abs(x - 25.6 + j * 0.2) < 0.6) || (j > 13 && abs(x - 5 - j * 0.3) < 0.6);
      p.set(x, top + j, fold ? creased[c] : c);
    }
  }
  // the near left corner has been turned up by somebody's heel: its plain side shows, and the grass under it
  const [x0, y0, n] = [cx - near, top + deep - 1, 8];
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n - j; i++) {
      p.clear(x0 + i, y0 - j);
      if (i + j < n - 1) p.set(x0 + n - 1 - i, y0 - n + 1 + j, i + j > n - 4 ? P.lilac : P.lilacP);
    }
  return p;
}

/** A basket, and what stands up out of it: a bottle by its neck, and a loaf that was never going to fit. */
function basket() {
  const [w, h] = [22, 27];
  const q = new Piece(w, h);
  const part = (draw, opts = {}) => put(q, draw(new Piece(w, h)), 0, 0, { shadow: null, ...opts });
  part((o) => tube(o, [[10, 18], [16.4, 3.4]], 2.1, (t, u, v) => (mod(v, 4.4) < 1.4 && v > 1 && v < 14 ? P.sand3 : M.gold[clamp(t, 1, 3)]), { soft: false }));
  part((o) => o.stamp(3, 3, [".yYh.", ".yYh.", ".yYh.", ".yYh.", ".hhh.", ".gGd.", ".gGd.", ".gGd.", ".gGd.", ".gGd.", "gGGGd", "gGGGd", "gGGGd"], { y: P.yellow, Y: P.sand3, h: P.honey, g: P.leaf3, G: P.leaf2, d: P.leaf1 }));
  return part((o) => carve(o, 1, 15, 14, 11, (x, y) => {
    const u = (x - 7.5) / (6.5 - max(0, y - 18) * 0.16);
    return u * u <= 1 && y >= 15 && y < 25.6 - u * u * 1.2 ? [u * 0.8, (y - 19) * 0.05, x, y] : null;
  }, (t, x, y) => M.wood[y < 17 ? clamp(t + 2, 3, 5) : clamp(t + mod(floor(x / 3) + floor(y / 2), 2), 2, 4)]));
}

// A cake with a slice gone, r the cherry, s sponge, j jam.
const CAKE = [
  "......rr......",
  "...PPprrppp...",
  ".PPPpppppppp..",
  ".Pppppppppppp.",
  ".ppppppsssssj.",
  ".dppppssssssj.",
  ".cdpdpsjjjjjj.",
  ".ccdccsssssss.",
  "WcccccWWWWWWWW",
  "WWWWWWWWWWWWWl",
  "..WWWWWWWWWl..",
];
/** Poured with a generous hand. */
const GLASS = ["W...W", "WwwwW", "WvwwW", "WvwwW", ".WwW.", "..W..", "..W..", ".WWW."];
/** A candle in a jam jar, for when it gets dark. */
const JAR = ["..f.", "..F.", "a..a", "accs", "accs", "accs", "aaas"];
const SLICE = ["......rr...", "...pPPrrp..", ".pPPppppppp", "ssssssssssp", "jjjjjjjjjjp", "ssssssssssp"];
/** His and hers, toe to toe already. */
const BOOT = ["bBb...", "bBb...", "bbbb..", "bbbbBb", "bbbbbb", "k.kkkk"];
const PUMP = ["....r", "R..rr", "RRRrr", "rrrrr", ".rr.r"];

/** For two. They have gone to look at the ducks, barefoot. */
function picnic() {
  const [w, h] = [34, 58];
  const p = new Piece(w, h);
  blanket(p);
  put(p, basket(), 0, 0, { shadow: [2, 1] });
  put(p, cut(CAKE, { r: P.berry, P: P.pinkP, p: P.pinkL, d: P.pink, s: P.sand2, j: P.pink, c: P.sand3, W: P.white, l: P.lilacP }), 18, 15, { shadow: [1, 2] });
  const set = (what, x, y) => put(p, what, x, y, { shadow: [1, 1], line: () => P.blue });
  for (const x of [6, 17]) set(cut(GLASS, { W: P.white, w: P.berry, v: P.pink }), x, 28);
  // when it gets dark, a candle between them
  lamplit(p, (x, y) => inOval(x, y, 14.5, 34, 13, 10.5), (x, y) => (inOval(x, y, 14.5, 34, 8.6, 6.6) ? 0 : 1), () => true);
  const jar = cut(JAR, { f: P.sand3, F: P.yellow, a: P.white, c: P.cream, s: P.sea4 });
  lamplit(jar, () => true, () => 0, () => true);
  set(jar.lamp(3, 1, LIGHT.amber.hot, "amber", 2).lamp(3, 2, LIGHT.amber.core, "amber", 1), 12, 30);
  // an ant on its way home, and what it has come away with
  const ant = new Piece(w, h);
  const jet = [P.ink, P.wine, P.terra1, P.terra2, P.terra3, P.s7];
  for (const [x, y, rx, ry] of [[18, 51.4, 3.5, 3], [22.6, 52.4, 2.4, 2], [28, 49.8, 3.9, 3.6]]) put(ant, ball(new Piece(w, h), x, y, rx, ry, jet), 0, 0, { shadow: null });
  put(ant, cut(SLICE, { r: P.berry, P: P.pinkP, p: P.pinkL, s: P.sand2, j: P.pink }), 13, 40, { shadow: null });
  ant.stamp(27, 48, ["WW", "Wk"], { W: P.white, k: P.ink }).hline(27, 52, 3, P.wine);
  put(p, ant, 0, 0, { shadow: [1, 1] });
  put(p, cut(BOOT, { k: P.s0, b: P.s3, B: P.s5 }), 0, 49, { shadow: null });
  put(p, cut(PUMP, { r: P.pink, R: P.pinkL }), 7, 50, { shadow: null });
  p.outline(selective);
  for (const [x, d] of [[17, -2], [19, -1], [22, 1], [25, 2]]) p.rect(x, 54, 1, 2, P.ink).rect(x + d, 56, 1, 1, P.ink).set(x + (d > 0 ? d - 1 : d + 1), 56, P.ink);
  p.line(29, 46, 28, 44, P.ink).line(31, 46, 32, 44, P.ink).set(27, 44, P.ink);
  const all = p.clone();
  return behind(p, (x, y) => y > CLOTH.top + 3 && (all.opaque(x - 1, y - 1) || (y > 48 && all.opaque(x - 2, y - 1))), P.g2);
}

// =====================================================================================================================
// The swan boat
// =====================================================================================================================

/** What lies on the water round something afloat: its shade, and broken pale lines where the water meets it. */
function afloat(p, cx, cy, rx, ry, spans) {
  const was = p.clone();
  for (let y = 0; y < p.h; y++)
    for (let x = 0; x < p.w; x++) {
      const [a, b] = [x + 0.5, y + 0.5];
      if (was.opaque(x, y)) continue;
      const d = turn((a - cx) / rx, (b - cy) / ry);
      if (inOval(a, b, cx, cy, rx, ry) && !inOval(a, b, cx, cy, rx - 1.5, ry - 1) && spans.some(([from, to]) => d > from && d < to)) p.set(x, y, P.sea4);
      else if (inOval(a, b, cx + 1, cy - 0.5, rx - 2, ry - 1)) p.set(x, y, P.sea1);
    }
  return p;
}

const FLUFF = { g: [P.slate2, P.slate3, P.slate4, P.stone3, P.cream, P.white] };
/** Two real cygnets who have found their mother. She hasn't said a word yet, but there's a likeness. */
const CYGNETS = [
  (q) => {
    press(q, 1, 1, ["..........", "...ggggg..", "..ggggggg.", "..ggggggg.", "..ggggggg.", "..ggggggg.", "...ggggg..", "..ggggggg.", ".ggggggggg", ".ggggggggg", ".ggggggggg", ".ggggggggg", ".ggggggggg"], FLUFF, { puff: 4 });
    return q.stamp(0, 3, ["k..", "ksk", ".kk"], { k: P.coal, s: P.slate1 }).stamp(4, 4, ["Wk", "kk"], { W: P.white, k: P.ink }).stamp(5, 6, ["pp"], { p: P.pinkL });
  },
  (q) => {
    press(q, 1, 1, ["..........", "...ggggg..", "..ggggggg.", "..ggggggg.", "..ggggggg.", "..ggggggg.", "...ggggg..", "..ggggggg.", ".ggggggggg", ".ggggggggg", ".ggggggggg", ".ggggggggg"], FLUFF, { puff: 4 });
    return q.stamp(1, 5, [".s", "kk"], { k: P.coal, s: P.slate1 }).stamp(4, 4, ["k..k", ".kk."], { k: P.ink }).stamp(5, 7, ["pp"], { p: P.pinkL });
  },
];
const CAT = [
  "..o.....o..",
  ".oo.....oo.",
  ".ooo...ooo.",
  ".ooooooooo.",
  "ooooooooooo",
  "ooooooooooo",
  "ooooooooooo",
  "ooooooooooo",
  ".ooooooooo.",
  "..ooooooo..",
  ...Array(5).fill(".ooooooooo."),
];
/** A marmalade cat who came for the fish, and had not been told about the water. */
function cat() {
  const q = new Piece(15, 18);
  press(q, 1, 1, CAT, { o: [P.terra1, P.terra2, P.orange, P.orange, P.honey, P.yellow] }, { puff: 5 });
  q.stamp(3, 2, ["p.....p", "p.....p"], { p: P.pinkL }).stamp(5, 4, ["t.t.t"], { t: P.terra2 }).stamp(5, 5, ["..t.."], { t: P.terra2 });
  q.stamp(2, 6, ["WWW...WWW", "WkW...WkW", "WWW.p.WWW"], { W: P.white, k: P.ink, p: P.pink }).stamp(4, 9, [".WkkkW.", ".kWWWk."], { W: P.white, k: P.wine });
  return q;
}
const BENCH = ["....sPPPsssPPPsssPP.", "..ssPPPsssPPPsssPPPs", ".sssPPPsssPPPsssPPPs", ...Array(16).fill("PsssPPPsssPPPsssPPPs")];

const PALE = [P.plum4, P.plum4, P.pinkP, P.pinkP, P.white, P.white];
/** The boats for hire. What each wears, and who is in it: [picture, x, y] from the far seat to the near one. */
const FLEET = {
  white: {
    coat: M.white, seam: P.stone1, bill: [P.orange, P.terra2], lash: P.ink, cheek: P.pinkL, trim: P.berry, line: P.slate2,
    cloth: { s: [P.berry, P.berry, P.pink, P.pinkL, P.pinkL, P.pinkP], P: PALE }, paint: [P.pinkL, P.pink],
    crew: () => [[CYGNETS[1](new Piece(12, 15)), 38, 18], [CYGNETS[0](new Piece(12, 15)), 27, 17]],
  },
  black: {
    coat: [P.coal, P.coal, P.coal, P.slate1, P.slate2, P.slate3], seam: P.ink, bill: [P.pink, P.berry], lash: P.pinkP, cheek: P.berry, trim: P.plum1, line: P.terra1,
    cloth: { s: [P.violet, P.violet, P.violet, P.lilac, P.lilac, P.lilacP], P: [P.lilac, P.lilac, P.lilacP, P.lilacP, P.white, P.white] }, paint: [P.yellow, P.honey],
    crew: () => [[cat(), 31, 14]],
  },
};

/** A swan with a seat for two. */
function swanboat({ coat, seam, bill, lash, cheek, trim, line, cloth, paint, crew }) {
  const [w, h] = [56, 52];
  const p = new Piece(w, h);
  const layer = (draw) => draw(new Piece(w, h));
  const on = (what, draw, c) => put(what, layer(draw), 0, 0, { shadow: null, line: c ? () => c : true });
  // the tail: three broad feathers out of the stern
  for (const [x, y, r] of [[50.4, 10.4, 3], [52.2, 18, 3], [52.6, 25.4, 2.6]]) on(p, (o) => tube(o, [[40, 33], [46, (y + 33) / 2 + 2], [x, y]], curve([[0, 3], [0.6, r + 0.6], [0.9, r], [1, r - 0.8]]), coat), seam);
  on(p, (o) => press(o, 28, 13, BENCH, cloth, { puff: 4 }), trim);
  // the hull, with its painted waterline, and a folded wing: three long feathers, and the shoulder over their roots
  const side = layer((o) => tube(o, [[16, 35], [24, 37], [34, 37], [43, 33]], curve([[0, 6.6], [0.3, 7.6], [0.7, 7.2], [1, 5]]), (t, u, v, x, y) => (y > 41 ? paint[x < 28 ? 0 : 1] : coat[t])));
  for (const [a, b, c, r] of [[[31, 40], [38, 40.4], [45, 37.6], 2.4], [[31, 38], [40, 37.6], [49, 33.4], 3], [[31, 36], [40, 34.6], [50.5, 28], 3]]) on(side, (o) => tube(o, [a, b, c], curve([[0, 3], [0.6, r], [1, 1.2]]), coat), seam);
  on(side, (o) => ball(o, 32, 36.6, 6.2, 4.6, coat), seam);
  put(p, side, 0, 0, { shadow: null, line: () => seam });
  // the neck, and a head bent to see who is there
  on(p, (o) => tube(o, [[16, 35], [19.5, 27], [19.8, 19], [17, 11.5], [12, 8.4], [9.4, 10]], curve([[0, 6.4], [0.25, 4.4], [0.45, 3.2], [0.7, 3], [0.88, 4], [1, 3.8]]), coat));
  p.stamp(1, 11, ["...oo", ".oooo", "oooOO", "OOO.."], { o: bill[0], O: bill[1] }).stamp(5, 9, [".k", "kk", "kk"], { k: P.ink });
  p.stamp(9, 9, ["k..k", ".kk."], { k: lash }).set(10, 12, cheek).set(11, 12, cheek);
  // the passengers, behind the wing
  const before = p.clone();
  for (const [q, x, y] of crew()) put(p, q, x, y, { shadow: null, line: () => line });
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (side.opaque(x, y)) p.set(x, y, before.get(x, y));
  // dressed for the season
  on(p, (o) => o.stamp(15, 20, ["pp...pp", "pPp.pPp", "pPPpPPp", "pPp.pPp", "pp...pp"], { P: paint[0], p: paint[1] }));
  p.outline(selective);
  return afloat(p, 30, 41.5, 23, 8, [[22, 44], [62, 84], [96, 128], [146, 166]]);
}

// =====================================================================================================================
// The ducks
// =====================================================================================================================

const DOWN = { y: M.yellow, b: [P.s2, P.s3, P.s3, P.s4, P.s5, P.s5] };
/** A duckling, facing left: yellow with a brown cap and back. */
function duckling() {
  const q = new Piece(13, 12);
  put(q, press(new Piece(13, 12), 3, 5, [".yyyyb..b", "yyyybbbbb", "yyyyybbb.", "yyyyyyyy.", ".yyyyyy.."], DOWN, { puff: 3 }), 0, 0, { shadow: null });
  put(q, press(new Piece(13, 12), 3, 1, ["..bbb.", ".bbbbb", "yyyybb", "yyyyyy", ".yyyy."], DOWN, { puff: 3 }), 0, 0, { shadow: null });
  return q.stamp(1, 3, [".oo", "OOo"], { o: P.orange, O: P.terra2 }).vline(5, 3, 2, P.ink);
}
/** The last one has seen how deep it is, and brought a swim ring. */
const CAREFUL = [
  "....bBB......",
  "...bBBBB.....",
  "...yWkBBB....",
  ".ooykkyYY....",
  "OOoyyyYYY....",
  "....yyYY.....",
  "...yyyyYY....",
  ".wpyyyyyYYwW.",
  "wwpyyyyyYYwWP",
  "wwppyyyyYwwWP",
  "wwpppwwwpPPWP",
  ".wpppwwwpPPW.",
  "...ppwwwpP...",
];
const careful = () => new Piece(15, 15).stamp(1, 1, CAREFUL, { b: P.s5, B: P.s3, y: P.yellow, Y: P.honey, W: P.stone2, w: P.white, k: P.ink, o: P.orange, O: P.terra2, p: P.pinkL, P: P.pink }).set(5, 3, P.white);

/** A mallard on her way somewhere, not looking round. */
function hen() {
  const [w, h] = [25, 21];
  const q = new Piece(w, h);
  const part = (draw, line = () => P.s2) => put(q, draw(new Piece(w, h)), 0, 0, { shadow: null, line });
  const brown = [P.s1, P.s2, P.s4, P.s5, P.s7, P.sand3];
  part((o) => press(o, 18, 6, ["...bb", "..bbb", ".bbbb", "bbbb.", "bbb.."], { b: brown }, { puff: 3 }));
  part((o) => ball(o, 13, 14.4, 9.6, 5, [P.s1, P.s2, P.s3, P.s4, P.s5, P.s7]));
  part((o) => ball(o, 7, 14, 4.8, 4.6, brown));
  // her wing, its feathers in two rows, and the blue window in it
  part((o) => press(o, 11, 9, ["..bbbbbbb..", ".bbbbbbbbbb", "bbbbbbbbbbb", "bbbbbbbbbbb", ".bbbbbbbbb.", "...bbbbb..."], { b: [P.s2, P.s3, P.s3, P.s4, P.s5, P.s7] }, { puff: 4 }), () => P.s1);
  q.stamp(15, 11, ["wwww.", ".VVVV", "..BBBw"], { w: P.sand3, V: P.violet, B: P.blueL });
  part((o) => ball(o, 7.4, 6.6, 4.7, 4.6, brown));
  q.stamp(4, 1, ["..ddddd", ".ddddddd", "ddddddddd", "....ddddd"], { d: P.s2 });
  q.stamp(5, 5, ["Wk....", "kkdddd"], { W: P.white, k: P.ink, d: P.s2 });
  return q.stamp(0, 6, ["..oo", "oooo", "OOO."], { o: P.orange, O: P.terra2 });
}

/** How something small sits on the water: its shade under it, and a ripple run out past its breast. */
function paddling(p, x0, x1, y) {
  const was = p.clone();
  const lay = (a, b, row, c) => {
    for (let x = a; x < b; x++) if (!was.opaque(x, row)) p.set(x, row, c);
  };
  lay(x0 + 1, x1 + 2, y - 1, P.sea1);
  lay(x0 + 1, x1 + 1, y, P.sea1);
  lay(x0 + 3, x1 - 1, y + 1, P.sea1);
  const n = round((x1 - x0) * 0.4);
  lay(x0 - 2, x0 + n, y + 2, P.sea4);
  lay(x0 + n + 2, x0 + n * 2 + 1, y + 2, P.sea4);
}

/** Four in a line, the last one taking no chances. */
function ducks() {
  const p = new Piece(40, 53);
  put(p, hen(), 1, 1, { shadow: null });
  const brood = [[duckling(), 24, 14], [duckling(), 27, 26], [careful(), 16, 36]];
  for (const [q, x, y] of brood) put(p, q, x, y, { shadow: null });
  p.outline(selective);
  for (const at of [[5, 21, 20], [27, 34, 25], [30, 37, 37], [19, 28, 50]]) paddling(p, ...at);
  return p;
}

// =====================================================================================================================
// The sprites
// =====================================================================================================================

export function sprites(world) {
  // The lake has two boats on it. A map that calls the second one `swanboat.1` gets the other swan, and who is in her.
  const second = [...(world?.things ?? []).map((t) => t.name), ...(world?.decor ?? []).map((d) => d.kind)].includes("swanboat.1");
  return [
    lit(standing("bandstand", bandstand(), 3, 3), "#f0c890"),
    lit(standing("picnic", picnic(), 2, 2), "#8c7c98"),
    standing("swanboat", swanboat(FLEET.white), 2, 1),
    ...(second ? [standing("swanboat.1", swanboat(FLEET.black), 2, 1)] : []),
    standing("ducks", ducks(), 1, 1),
  ];
}
