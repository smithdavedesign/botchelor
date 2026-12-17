/** Gardenside: a glasshouse that was the right size for its plants when it was built. */
import { icos, isin } from "../pix.mjs";
import { LIGHT, P, shade, tint } from "../palette.mjs";
import { M, Toy, add, ball, board, both, bush, curve, done, door, lip, litBy, model, pane, pipe, plot, ring, tonesOf, turn, wall } from "./kit.mjs";

const { abs, floor, max, min, round, sqrt } = Math;
const cos = (d) => icos(d) / 1024;
const sin = (d) => isin(d) / 1024;

// ---------------------------------------------------------------------------------------------------------------------
// What grows in it
// ---------------------------------------------------------------------------------------------------------------------

// A leaf's own tones: its dark half, its light half, its ribs. The near ones are the brightest: they are touching the glass.
const NEAR = [P.leaf2, P.leaf3, P.leaf4];
const MIDDLE = [P.leaf1, P.leaf2, P.leaf3];
const FAR = [P.leaf0, P.leaf1, P.leaf2];
/** A leaf with a split edge: its stalk joins at (x, y), its tip is `long` away toward `way` degrees, and it is `wide` across. */
function monstera(t, x, y, way, long, wide, [dark, pale, rib] = NEAR) {
  const [c, s] = [cos(way), sin(way)];
  const R = long + 4;
  for (let py = floor(y - R); py <= y + R; py++)
    for (let px = floor(x - R); px <= x + R; px++) {
      const [dx, dy] = [px + 0.5 - x, py + 0.5 - y];
      const a = (dx * c + dy * s) / long; // 0 where the stalk joins, 1 at the tip
      const b = (dy * c - dx * s) / (wide / 2); // which side of its rib
      const e = a < 0.3 ? (a - 0.3) / 0.48 : (a - 0.3) / 0.7;
      const w = sqrt(max(0, 1 - e * e)) * (a > 0.3 ? 1 - 0.22 * e : 1);
      if (abs(e) >= 1 || abs(b) > w || (a < 0.02 && abs(b) < 0.3)) continue;
      const k = a * max(3, long / 6.4) - abs(b) * 1.3 + 4; // it is split between its veins, from the edge inward
      const cut = k - floor(k);
      if (abs(b) > w * 0.48 && cut < 0.3 && a > 0.08 && a < 0.93) continue;
      const side = (b < 0) === (c > -0.2);
      t.set(px, py, abs(b) * wide < 1.7 ? rib : abs(b) < w * 0.7 && cut > 0.56 && cut < 0.74 && long > 13 ? (side ? rib : pale) : side ? pale : dark);
    }
  return t;
}
/** A long leaf with a pale rib, bending over at its tip: banana, or something that would like to be. */
function blade(t, x, y, way, long, wide, [dark, pale, rib] = MIDDLE, bend = 0) {
  for (let k = 0; k <= long * 2; k++) {
    const q = k / (long * 2);
    const d = way + bend * q * q;
    const [c, s] = [cos(d), sin(d)];
    x += c / 2;
    y += s / 2;
    const half = (wide / 2) * sqrt(max(0, 1 - (2 * q - 0.9) * (2 * q - 0.9) / 1.22));
    for (let e = -half; e <= half; e += 0.5) {
      const c_ = abs(e) < 0.6 ? rib : (e < 0) === (c > -0.2) ? pale : dark;
      t.set(floor(x - s * e), floor(y + c * e), c_);
    }
  }
  return t;
}
const BLOOM = ["..p..", ".pPp.", "pPyPp", ".pPp.", "..p.."];
const bloom = (t, x, y, m) => t.stamp(x - 2, y - 2, BLOOM, { p: tonesOf(m)[2], P: tonesOf(m)[3], y: P.yellow });

/** Everything behind the dome and the wings, on a toy the size of the plot: it is all pushing to get out. */
function jungle() {
  const t = new Toy(112, 62);
  // the back of it: dark, and ragged on top
  for (let x = 0; x < 112; x++) {
    const top = 36 - round(6 * sin(x * 11 + 20) + 3 * sin(x * 27 + 40));
    for (let y = top; y < 62; y++) t.set(x, y, P.leaf1);
  }
  // a palm in the middle of the house, the first to reach the roof
  pipe(t, [[57, 62], [56.6, 46], [56, 29]], (k) => 2.6 - k * 0.6, { tones: M.pine.tones, grain: (u, v, k) => (floor(v) % 4 === 0 ? k - 1 : k) });
  for (const [way, long, bend, tone] of [[-20, 22, 95, FAR], [-160, 22, -95, FAR], [-54, 19, 110, MIDDLE], [-126, 19, -110, MIDDLE], [8, 19, 70, MIDDLE], [172, 19, -70, MIDDLE], [-90, 11, 20, MIDDLE]]) blade(t, 56, 29, way, long, 6, tone, bend);
  // and what is up against the glass
  monstera(t, 32, 61, -80, 30, 28, NEAR);
  monstera(t, 80, 62, -102, 32, 28, NEAR);
  blade(t, 49, 65, -104, 21, 10, NEAR, -24);
  blade(t, 64, 65, -78, 22, 10, NEAR, 28);
  // the wings have their own
  monstera(t, 12, 61, -84, 25, 22, NEAR);
  blade(t, 22, 64, -64, 24, 10, MIDDLE, 30);
  monstera(t, 101, 61, -98, 26, 22, NEAR);
  blade(t, 90, 64, -116, 24, 10, MIDDLE, -30);
  for (const [x, y, m] of [[46, 43, M.orange], [66, 45, M.pink], [92, 46, M.pink]]) bloom(t, x, y, m);
  return t;
}

// ---------------------------------------------------------------------------------------------------------------------
// The house
// ---------------------------------------------------------------------------------------------------------------------

/**
 * A dome of curved panes round (cx, top): `shape` is its outline from the top down, [row, radius]. White ribs run down it
 * every `gore` degrees and hoops round it at the rows in `hoops`; between them you see `inside`, or the sky on the glass.
 * `lamp` is how far from its middle the light at night reaches, 0 to 1.
 */
function glassDome(t, cx, top, shape, { gore = 20, hoops, inside, lamp, flat = 0.3, shone = false }) {
  const wide = curve(shape);
  const last = shape[shape.length - 1][0];
  const R = max(...shape.map(([, r]) => r));
  const at = (q, d) => [cx + wide(q) * sin(d), top + q + wide(q) * cos(d) * flat];
  const was = new Map();
  for (let x = floor(cx - R); x <= cx + R; x++) {
    const dx = x + 0.5 - cx;
    let from = null;
    for (let q = 0; q <= last; q += 0.25) {
      const r = wide(q);
      if (abs(dx) > r) continue;
      const s = dx / r;
      const front = sqrt(1 - s * s);
      const y1 = top + q + front * r * flat;
      const y0 = from ?? top + q;
      from = y1;
      for (let y = floor(y0); y <= floor(y1); y++) {
        // which way the glass faces: round the house, and up it
        const slope = (wide(min(last, q + 1)) - wide(max(0, q - 1))) / 2;
        const n = sqrt(1 + slope * slope);
        was.set(y * 200 + x, [x, y, s / n, (front * flat) / n - (slope / n) * 0.94, q, s]);
      }
    }
  }
  for (const [x, y, nx, ny, q, s] of was.values()) {
    const l = nx * -0.5 + ny * -0.62 + sqrt(max(0, 1 - nx * nx - ny * ny)) * 0.6;
    const sky = l > 0.62 ? P.sea4 : l > 0.2 ? P.sea3 : P.sea2;
    const leaf = inside.get(x, y);
    // one long shine down the pane that faces the sun
    const way = turn(sqrt(max(0, 1 - s * s)), s);
    const side = way > 180 ? way - 360 : way;
    const shine = shone && q > last * 0.16 && q < last * 0.72 && ((side > -46 && side < -37) || (side > -35 && side < -33));
    t.set(x, y, shine ? (leaf ? tint(leaf) : P.white) : leaf ? (l < 0.1 ? shade(leaf) : leaf) : sky);
    // at night a green lamp somewhere in the middle of it, and everything that grows black against it
    const far = sqrt(((x - cx) / R) * ((x - cx) / R) + ((q - last * 0.55) / last) * ((q - last * 0.55) / last) * 1.4) / lamp;
    if (far > 1) continue;
    if (!leaf) t.glow(x, y, far < 0.2 ? LIGHT.green.hot : far < 0.72 ? LIGHT.green.core : litBy(P.leaf4, "green", 1));
    else t.glow(x, y, leaf === P.leaf4 || leaf === P.leaf3 ? "#4aaa86" : leaf === P.leaf2 ? "#497567" : leaf === P.leaf1 || leaf === P.leaf0 ? P.leaf0 : litBy(leaf, "green", 1));
  }
  // the ironwork: hoops first, then the ribs over them, each with its shade on the side away from the sun
  const iron = (x, y, c) => {
    const p = was.get(floor(y) * 200 + floor(x));
    if (p) t.set(floor(x), floor(y), c).glow(floor(x), floor(y), litBy(P.stone1, "green", 2));
  };
  for (const q of hoops) for (let d = -90; d <= 90; d++) iron(...at(q, d), d > 40 ? P.stone2 : d > -10 ? P.stone3 : P.white);
  for (let d = gore / 2, n = 0; d < 80; d += gore, n++)
    for (const a of [-d, d])
      for (let q = n % 2 ? hoops[0] : 0; q <= last; q += 0.25) {
        const [x, y] = at(q, a);
        iron(x + 1, y, a > 0 ? P.stone1 : P.stone2);
        iron(x, y, a > 50 ? P.stone3 : P.white);
      }
  for (let q = 0; q <= last; q += 0.25) {
    const [l, r, y] = [cx - wide(q), cx + wide(q) - 1, top + q];
    iron(l, y, P.white);
    iron(l + 1, y, P.stone3);
    iron(r, y, P.stone2);
    iron(r - 1, y, P.stone3);
  }
  return { at };
}

const DOME = [[0, 4], [2, 9.4], [5, 15.6], [9, 21], [14, 26], [20, 30], [27, 32.8], [33, 33.8], [37, 34]];
const WING = [[0, 3], [2, 7.6], [5, 12.4], [9, 16.6], [14, 19.8], [20, 21.6], [25, 22]];
/** The lantern on top of it all, 18 by 12: a ring of little panes, a cap, a gold ball. */
function lantern(t) {
  for (let x = 3; x < 15; x++) for (let y = 6; y < 11; y++) t.set(x, y, (x - 3) % 3 === 0 || x === 14 ? (x > 9 ? P.stone2 : P.white) : x < 8 ? P.sea4 : P.sea3);
  model(t, 1, 2, 16, 5, (x, y) => (abs(x - 9) < 2 + (y - 2) * 1.7 ? [x < 7 ? 4 : x < 11 ? 3 : 1, x, y] : null), M.cream);
  t.hline(2, 10, 14, P.white).hline(2, 11, 14, P.stone2);
  return ball(t, 9, 2, 1.8, M.gold, { shine: false });
}

/** One of the panes has been pushed open, and a leaf has got out to see the park. 40 by 34, its stalk at (4, 22). */
function escape(t) {
  // the pane, up on its stay
  t.stamp(0, 8, [
    "....wwwwwwwwww",
    "...waaaabbbbws",
    "..waaaabbbbws.",
    ".wwwwwwwwwwws.",
    ".s.........s..",
  ], { w: P.white, a: P.sea4, b: P.sea3, s: P.stone1 });
  pipe(t, [[2, 24], [7, 20], [12, 15.6]], 1.1, M.green);
  monstera(t, 12, 15, 14, 24, 22, [P.g3, P.g4, P.sand3]);
}

/** Somebody who lives here and has never been let out: a round face flat against the pane, in a mane of its own leaves. 17 by 13. */
const FACE = [
  ".....hhhhggg.....",
  "...hhhhgggggGG...",
  "..hwwwwgggwwwwG..",
  ".hwwwwwwgwwwwwwG.",
  ".hwwwkkwgwkkwwwG.",
  ".hwwwkkwgwkkwwwG.",
  ".hgwwwwghhwwwwgG.",
  ".hgmggghhhhgggmG.",
  "..ggmmmmmmmmmgG..",
  "..ggggmtttmgggG..",
  "...ggggmppmggG...",
  "....ggggppPgG....",
  "......GGPPG......",
];
const PALM = ["..l.l..", "l.l.l.l", "lwl.lwl", "llwlwll", ".lwwwl.", "..lwl..", "..ll..."]; // a hand, of a sort, white where it is pressed
/** What is behind a window, lit: a picture, its plants black against the lamp at night. */
function show(s, t) {
  const late = { [P.leaf4]: "#4aaa86", [P.leaf3]: "#497567", [P.leaf2]: "#30565e" };
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) if (t.solid(x, y)) both(s, x, y, 1, 1, [t.get(x, y), late[t.get(x, y)] ?? P.leaf0]);
}
function pressed(s) {
  both(s, 0, 0, s.w, s.h, [P.leaf0, "#4aaa86"]);
  const t = new Toy(s.w, s.h);
  const [cx, cy] = [13, 9.5];
  blade(t, 11, s.h + 4, -78, 14, 6, MIDDLE);
  for (const [first, long, tone] of [[15, 15, FAR], [0, 13, MIDDLE]]) for (let d = first; d < 360; d += 30) blade(t, cx, cy, d, long, 6.4, tone);
  show(s, t);
  const f = new Toy(s.w, s.h);
  const own = { h: P.g4, g: P.g3, G: P.g2, w: P.white, k: P.ink, m: P.wine, t: P.white, p: P.pinkL, P: P.pink, l: P.leaf4 };
  f.stamp(5, 3, FACE, own).stamp(0, 15, PALM, own).stamp(20, 15, PALM, own);
  const late = { [P.g4]: "#8fc490", [P.g3]: "#75a27a", [P.g2]: "#567f4d", [P.leaf4]: "#8fc490" };
  for (let y = 0; y < s.h; y++)
    for (let x = 0; x < s.w; x++) {
      const c = f.get(x, y);
      if (c) both(s, x, y, 1, 1, [c, late[c] ?? c]);
      else if (f.solid(x - 1, y) || f.solid(x + 1, y) || f.solid(x, y - 1) || f.solid(x, y + 1)) both(s, x, y, 1, 1, [P.leaf0, P.leaf0]);
    }
}
/** The other window has only plants in it, as far as anybody has been able to count. */
function orchids(s) {
  both(s, 0, 0, s.w, s.h, [P.leaf0, "#4aaa86"]);
  const t = new Toy(s.w, s.h);
  blade(t, 24, s.h + 2, -92, 27, 10, FAR, 30);
  blade(t, 15, s.h + 4, -80, 26, 9, FAR, 40);
  monstera(t, 9, s.h + 1, -86, 23, 20, MIDDLE);
  show(s, t);
  for (const [x, y] of [[18, 5], [23, 9], [19, 13]]) s.stamp(x - 2, y - 2, BLOOM, { p: [P.pink, P.pink], P: [P.pinkL, P.pinkL], y: [P.yellow, P.white] });
}
/** A flower bed behind a kerb, from x to x + w: a hump of leaves, and whatever is out this month. */
function bed(t, x, w, flowers, salt) {
  bush(t, x + w / 2, 104, w / 2 - 1, 5.6, { shape: "box", salt });
  for (const [dx, up, m, big] of flowers) {
    if (big) t.stamp(x + dx - 2, 104 - up, [".pPq.", "pPPqq", "PPyqq", "pqqqd", ".qqd."], { p: tonesOf(m)[4], P: tonesOf(m)[3], q: tonesOf(m)[2], d: tonesOf(m)[1], y: P.yellow });
    else t.stamp(x + dx - 1, 104 - up, ["pq", "qd"], { p: tonesOf(m)[4], q: tonesOf(m)[3], d: tonesOf(m)[2] });
  }
  for (let i = 0; i < w; i++) t.set(x + i, 107, i % 9 === 8 ? P.stone2 : P.white).set(x + i, 108, i % 9 === 8 ? P.stone1 : P.stone3).set(x + i, 109, i % 9 === 8 ? P.stone0 : P.stone2).set(x + i, 110, P.stone1);
}

export const BUILDINGS = {
  botanic_park() {
    const b = plot(7, 4, { rise: 48 });
    const inside = jungle();
    wall(b, { x: 5, w: 102, y: 54, m: M.cream, bow: 2 });
    add(b, 0, 0, 112, 62, (t) => glassDome(t, 24, 27, WING, { gore: 24, hoops: [8, 17, 25], inside, lamp: 0.5 }), { shadow: null });
    add(b, 0, 0, 112, 62, (t) => glassDome(t, 88, 27, WING, { gore: 24, hoops: [8, 17, 25], inside, lamp: 0.5 }), { shadow: null });
    add(b, 0, 0, 112, 62, (t) => glassDome(t, 56, 10, DOME, { gore: 20, hoops: [7, 16, 26, 37], inside, lamp: 0.95, shone: true }), { shadow: [3, 0] });
    add(b, 70, 3, 40, 40, escape, { shadow: [2, 3] });
    add(b, 47, 0, 18, 13, lantern, { shadow: [0, 1] });
    lip(b, 2, 108, 53, 5, M.cream);
    const sign = board(b, { face: P.leaf1, frame: M.cream, ink: P.white });
    for (const [x, inside_] of [[8, pressed], [73, orchids]]) pane(b, { x, y: 74, w: 31, h: 27, r: 2, light: "green", frame: M.cream, inside: inside_, glare: false });
    door(b, { w: 26, kind: "double", glass: "tall", m: M.leaf, arch: true, light: "green", peek: (s) => {
      both(s, 0, 0, s.w, s.h, [P.sea3, LIGHT.green.core]);
      both(s, 0, 11, s.w, s.h, [P.leaf1, P.leaf0]);
      s.stamp(0, 4, ["...l..l", "l.ll.ll", "ll.lll.", ".llLl..", "..lLll.", ".llLLl.", "lLlLll.", "L.lLl..", "..lL...", "...L..."], { l: [P.leaf3, "#4aaa86"], L: [P.leaf2, P.leaf0] });
    } });
    bed(b, 1, 38, [[5, 5, M.pink, 1], [12, 3, M.yellow], [17, 2, M.blush, 1], [24, 4, M.yellow], [30, 4, M.lilac, 1], [35, 7, M.yellow]], 3);
    bed(b, 73, 38, [[4, 6, M.yellow], [10, 4, M.lilac, 1], [18, 7, M.yellow, 1], [26, 3, M.pink], [32, 6, M.pink, 1]], 5);
    return done(b, { sign, spill: LIGHT.green.core });
  },
};
