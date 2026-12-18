/**
 * The town's trees and everything green that grows by itself: leafy trees, blossoms, pines, palms, hedge, bushes, and
 * what grows under a wood.
 *
 * How a crown is drawn. It is a handful of round clumps, each with the lightest tone it may reach. The tones go down one
 * after another, dark to light, each as ONE shape: every clump's disc, drawn in a little and moved toward the light. So
 * clumps in the light run together into one broad plane, clumps in the shade stay dark, and what is left between and
 * under them is their shadow: no lobe is ever outlined inside a crown. Every disc has a ring of small bunches for an
 * edge, so a tone always ends in leaves.
 *
 * Trees stand one tile apart and in woods many deep, where a tree shows little more than its top and its left side. So
 * the light sits there, the lower right of every crown is its darkest, and each kind has its own green, height and
 * outline. Nothing a tree paints on the ground reaches further than its own tile: the next one may be road.
 */
import { Pix, icos, isin, seeded } from "../pix.mjs";
import { P, selective } from "../palette.mjs";

const T = 16;
const tones = (...names) => names.map((n) => P[n]);

// ---- Foliage ----

/** A picture of numbers: 0 the darkest tone, 4 the lightest, -1 nothing. Coloured in at the end. */
export class Tones {
  constructor(w, h) {
    this.w = w;
    this.h = h;
    this.t = new Int8Array(w * h).fill(-1);
  }
  get(x, y) {
    return x < 0 || y < 0 || x >= this.w || y >= this.h ? -1 : this.t[y * this.w + x];
  }
  set(x, y, v) {
    if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.t[y * this.w + x] = v;
  }
  /** Another like it, to read from while this one is written to. */
  copy() {
    return Object.assign(new Tones(this.w, this.h), { t: this.t.slice() });
  }
  disc(cx, cy, r, v) {
    for (let y = Math.floor(cy - r); y <= cy + r; y++)
      for (let x = Math.floor(cx - r); x <= cx + r; x++) {
        const dx = x + 0.5 - cx;
        const dy = y + 0.5 - cy;
        if (dx * dx + dy * dy <= r * r) this.set(x, y, v);
      }
  }
  /** A round mass with a ring of little bunches for an edge, one about every `every` pixels. */
  clump(cx, cy, r, v, rnd, { every = 5, bump = 1.9 }) {
    if (r < 3.2) return r >= 1 ? this.disc(cx, cy, r, v) : undefined;
    this.disc(cx, cy, r - 0.9, v);
    const n = Math.max(5, Math.round((6.2832 * r) / every));
    const turn = Math.floor(rnd() * 360);
    for (let i = 0; i < n; i++) {
      const a = turn + (i * 360) / n + (rnd() - 0.5) * 18;
      const d = r - bump + 0.4;
      this.disc(cx + (icos(a) * d) / 1024, cy + (isin(a) * d) / 1024, bump + (rnd() - 0.5) * 0.7, v);
    }
  }
  stamp(x, y, rows, v) {
    rows.forEach((row, j) => [...row].forEach((c, i) => c === "#" && this.set(x + i, y + j, v)));
  }
  /** A hole of a pixel or two between leaves is more leaf, or the outline would draw a ring in it. */
  fillHoles(rounds = 3) {
    for (let r = 0; r < rounds; r++)
      for (let y = 1; y < this.h - 1; y++)
        for (let x = 1; x < this.w - 1; x++) {
          if (this.get(x, y) >= 0) continue;
          const near = [this.get(x - 1, y), this.get(x, y - 1), this.get(x + 1, y), this.get(x, y + 1)].filter((v) => v >= 0);
          if (near.length > 2) this.set(x, y, Math.min(...near));
        }
    return this;
  }
  /** Only where `under` is drawn. */
  within(under) {
    for (let i = 0; i < this.t.length; i++) if (under.t[i] < 0) this.t[i] = -1;
    return this;
  }
  over(other) {
    for (let i = 0; i < this.t.length; i++) if (other.t[i] >= 0) this.t[i] = other.t[i];
    return this;
  }
  /** A lone pixel takes the tone its neighbours have: the smallest mark stays a cluster. */
  tidy(rounds = 2) {
    for (let r = 0; r < rounds; r++) {
      const src = this.copy();
      for (let y = 0; y < this.h; y++)
        for (let x = 0; x < this.w; x++) {
          const near = [src.get(x - 1, y), src.get(x + 1, y), src.get(x, y - 1), src.get(x, y + 1)];
          if (near.includes(src.get(x, y))) continue;
          this.set(x, y, near.find((v, i) => near.indexOf(v) !== i) ?? near[1]);
        }
    }
    return this;
  }
  /** No side of a crown runs straight down for more than four pixels: there a leaf sticks out, or at the picture's edge one is missing. */
  ragged() {
    for (const out of [-1, 1]) {
      let run = 0;
      let last = -1;
      for (let y = 0; y < this.h; y++) {
        let x = out < 0 ? 0 : this.w - 1;
        while (x >= 0 && x < this.w && this.get(x, y) < 0) x -= out;
        run = x === last ? run + 1 : 1;
        last = x;
        if (run < 5 || x < 0 || x >= this.w) continue;
        const room = x + out > 0 && x + out < this.w - 1;
        for (const j of [1, 2]) this.set(room ? x + out : x, y - j, room ? this.get(x, y - j) : -1);
        run = 1;
      }
    }
    return this;
  }
  /** Coloured in with a ramp, dark to light, onto a picture. */
  paint(pix, ramp, dx = 0, dy = 0) {
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) if (this.get(x, y) >= 0) pix.set(x + dx, y + dy, ramp[this.get(x, y)]);
    return pix;
  }
}

/** Single leaves where a plane of one tone has room for them: in the shade they catch the light, in the light every other one is a gap. */
const LEAVES = [["##.", ".##"], [".##", "##."], ["##.##", ".#.#."], [".#.", "###"], ["###.", "..##"]];
function strew(t, rnd, many) {
  const src = t.copy();
  const spots = [];
  for (let tries = 0; tries < 900 && spots.length < many; tries++) {
    const x = Math.floor(rnd() * t.w);
    const y = Math.floor(rnd() * t.h);
    const rows = LEAVES[Math.floor(rnd() * LEAVES.length)];
    const k = src.get(x, y);
    if (k < 1 || k > 3 || spots.some(([a, b]) => (a - x) * (a - x) + (b - y) * (b - y) < 49)) continue;
    let room = true;
    for (let j = -1; j <= rows.length; j++) for (let i = -1; i <= rows[0].length; i++) if (src.get(x + i, y + j) !== k) room = false;
    if (!room) continue;
    spots.push([x, y]);
    const tone = k < 3 || spots.length % 2 ? k + 1 : k - 1;
    t.stamp(x, y, rows, tone);
  }
}

/**
 * The greens (and pinks, and plums), dark to light, each with the line round it: `line` where the light falls (`glow`
 * round the very lightest), `dark` round its shade. That dark rim, low on the right, cuts a tree clear of the one behind.
 */
export const GREENS = {
  leaf: { tones: tones("leaf0", "leaf1", "leaf2", "leaf3", "leaf4"), line: P.leaf0, dark: P.ink },
  warm: { tones: tones("g0", "g1", "g2", "g3", "g4"), line: P.g0, dark: P.ink },
  deep: { tones: tones("navy", "leaf0", "leaf1", "leaf2", "leaf3"), line: P.leaf0, dark: P.ink },
  petal: { tones: tones("plum3", "plum4", "pinkL", "pinkP", "white"), line: P.berry, glow: P.pink, dark: P.plum2 },
  plum: { tones: tones("plum1", "plum1", "plum2", "plum3", "plum4"), line: P.plum1, dark: P.ink },
  lilac: { tones: tones("plum2", "violet", "lilac", "lilacP", "white"), line: P.violet, dark: P.plum1 },
};

/** How far each tone's discs are drawn in, and moved left and up toward the light. */
const DRAWN_IN = [0, 0.9, 1.6, 2.5, 3.6];
const TO_LEFT = [0, 1, 1.9, 2.7, 3.4];
const TO_TOP = [0, 1.2, 2.2, 3.2, 4];

/** The tones of some foliage: see `foliage`. */
function leafed(w, h, clumps, seed, { leaves = 5, small = 1, ...edge }) {
  const rnd = seeded(seed);
  const all = new Tones(w, h);
  for (const [x, y, r] of clumps) all.clump(x, y, r, 0, rnd, edge);
  const body = all.copy();
  for (let k = 1; k <= 4; k++) {
    const part = new Tones(w, h);
    for (const [x, y, r, tone] of clumps) if (tone >= k) part.clump(x - TO_LEFT[k] * small, y - TO_TOP[k] * small, r - DRAWN_IN[k] * small, k, rnd, edge);
    all.over(part.within(body));
  }
  strew(all.tidy().ragged(), rnd, leaves);
  return all;
}
/** The line round foliage whose middle is at [mx, my]: see GREENS. */
const leafLine = (green, [mx, my]) => (x, y, c) =>
  c === green.tones[4] && green.glow ? green.glow : (c === green.tones[0] || c === green.tones[1]) && x - mx + (y - my) * 0.8 > 0 ? green.dark : green.line;

/**
 * Foliage onto `pix`, outlined. `clumps` are [x, y, r, tone]: the tone (1 to 4) is the lightest that clump gets. `green`
 * is one of GREENS; `leaves`, how many single leaves to strew; `small`, how much of the usual room a clump's tones leave
 * round each other (less for a little bush); `lined: false` leaves the outline off.
 */
export function foliage(pix, clumps, seed, { green = GREENS.leaf, lined = true, ...how } = {}) {
  const leaf = leafed(pix.w, pix.h, clumps, seed, how).paint(new Pix(pix.w, pix.h), green.tones);
  const middle = [0, 1].map((k) => (Math.min(...clumps.map((c) => c[k] - c[2])) + Math.max(...clumps.map((c) => c[k] + c[2]))) / 2);
  if (lined) leaf.outline(leafLine(green, middle));
  return pix.blit(leaf);
}

// ---- Wood, and the foot of a tree ----

const BARK = { k: P.ink, o: P.s0, d: P.s1, m: P.s2, l: P.s3, h: P.s4 };
/** A trunk from its rows, outlined, onto the picture. */
function wood(p, x, y, rows, legend = BARK) {
  const q = new Pix(p.w, p.h);
  q.stamp(x, y, rows, legend);
  p.blit(q.outline(selective));
}

/** A curve from its start, its bend and its end, as points with their place along it and the way they run. */
function curve([x0, y0], [x1, y1], [x2, y2]) {
  const out = [];
  let run = 0;
  let px = x0;
  let py = y0;
  for (let i = 0; i <= 80; i++) {
    const t = i / 80;
    const s = 1 - t;
    const x = s * s * x0 + 2 * t * s * x1 + t * t * x2;
    const y = s * s * y0 + 2 * t * s * y1 + t * t * y2;
    run += Math.sqrt((x - px) * (x - px) + (y - py) * (y - py));
    px = x;
    py = y;
    const tx = s * (x1 - x0) + t * (x2 - x1);
    const ty = s * (y1 - y0) + t * (y2 - y1);
    const l = Math.sqrt(tx * tx + ty * ty) || 1;
    out.push({ x, y, run, t, tx: tx / l, ty: ty / l });
  }
  return out;
}
/** For every pixel near a curve: `paint(x, y, q, s)`, with q the nearest point of it and s how far to its side. */
function along(p, line, reach, paint) {
  for (let y = 0; y < p.h; y++)
    for (let x = 0; x < p.w; x++) {
      let q = line[0];
      let near = 1e9;
      for (const one of line) {
        const dx = x + 0.5 - one.x;
        const dy = y + 0.5 - one.y;
        const d = dx * dx + dy * dy;
        if (d < near) {
          near = d;
          q = one;
        }
      }
      if (near > reach * reach) continue;
      const dx = x + 0.5 - q.x;
      const dy = y + 0.5 - q.y;
      if ((q.t === 0 || q.t === 1) && Math.abs(dx * q.tx + dy * q.ty) > 0.7) continue;
      paint(x, y, q, dy * q.tx - dx * q.ty);
    }
}
/** Whether the side `s` of a curve at `q` is the one turned to the light. */
const litSide = (q, s) => (s > 0 ? 1 : -1) * (0.6 * q.ty - 0.8 * q.tx) > 0;

/** A bough or a leaning trunk along a curve, `thick` at its start and `thin` at its end, light on the side the light is. */
function bough(p, from, bend, to, thick, thin) {
  const q = new Pix(p.w, p.h);
  along(q, curve(from, bend, to), 9, (x, y, at, s) => {
    const half = (thick + (thin - thick) * at.t) / 2;
    if (Math.abs(s) > half) return;
    const u = (Math.abs(s) / half) * (litSide(at, s) ? -1 : 1);
    q.set(x, y, u < -0.5 ? P.s4 : u < 0 ? P.s3 : u < 0.5 ? P.s2 : P.s1);
  });
  return q;
}

/** The shadow at a tree's foot, in two steps of the lawn's own green. It keeps inside the tile. */
function footShadow(p, cx, base) {
  for (const [rx, ry, dx, c] of [[8, 3.6, 0.5, P.g2], [6, 2.2, 0.8, P.g1]])
    for (let y = base - 5; y < base + 4; y++)
      for (let x = cx - 8; x < cx + 8; x++) {
        const u = (x + 0.5 - cx - dx) / rx;
        const v = (y + 0.5 - base) / ry;
        if (u * u + v * v <= 1) p.set(x, y, c);
      }
}
/** Blades grown up over the roots: [x from the middle, how tall]. */
function blades(p, cx, y, list) {
  for (const [dx, tall] of list) {
    for (let j = 0; j < tall; j++) p.set(cx + dx, y - j, j === tall - 1 ? P.g3 : P.g2);
    p.set(cx + dx + 1, y, P.g1);
  }
}
/** A finished tree: its shadow, the tree (which outlines its own parts), the grass at its foot. `cx` is the middle of its tile. */
function standing(name, w, h, cx, draw, { grass = [], over = null, ...more } = {}) {
  const pix = new Pix(w, h);
  footShadow(pix, cx, h - 4);
  draw(pix);
  blades(pix, cx, h - 2, grass);
  over?.(pix);
  return { name, pix, anchor: [cx - T / 2, h - T], ...more };
}

// ---- Leafy trees ----

/** A trunk with roots, shaded where it goes up into the leaves. `tall` adds rows to its middle. */
const trunkRows = (tall) => [
  "....ddddddd.....",
  "....ddddddd.....",
  "....ddddddd.....",
  "....mmmmddd.....",
  "....lmmmmdd.....",
  ...Array.from({ length: tall }, (_, i) => (i % 3 === 2 ? "....hllmmdd....." : "....hlmmmdd.....")),
  "...hhlmmmddd....",
  "...hllmmmddd....",
  "..hhllmmmdddd...",
  ".hhll.lmmmdddd..",
  ".hl...lmmd..ddd.",
  "......lmd.......",
];

/** tree.0: a ball of a tree. */
const round = () =>
  standing("tree.0", 40, 46, 20, (p) => {
    wood(p, 12, 29, trunkRows(4));
    foliage(p, [
      [20, 9, 7.8, 3], [10.5, 13, 7.2, 3], [29.3, 11.8, 7.2, 3], [7.8, 21.5, 6.2, 3], [32.2, 21, 6, 2], [20, 19, 9.8, 3],
      [13.5, 28.5, 6.6, 2], [26.8, 28.5, 6.6, 1], [17, 10, 7, 4], [12, 13, 6.8, 4],
    ], "c");
  }, { grass: [[-7, 2], [-5, 3], [6, 3]] });

/** tree.1: a tall one, the shape of an egg, in a warmer green. */
const tall = () =>
  standing("tree.1", 32, 54, 16, (p) => {
    wood(p, 8, 38, trunkRows(3));
    foliage(p, [
      [15.5, 8.5, 7, 3], [22, 14, 6.8, 3], [9, 17, 7, 3], [23.8, 23.5, 6.2, 2], [15, 22, 9, 3], [7.8, 28, 6, 3],
      [23.5, 32.5, 6, 1], [14.5, 34.5, 7.4, 2], [14, 10, 7.4, 4], [10.8, 16, 6.8, 4],
    ], "tall", { green: GREENS.warm });
  }, { grass: [[-7, 3], [-5, 2], [6, 3]] });

/** tree.2: a low, wide old one: its boughs fork out under a roof of leaves. */
const wide = () =>
  standing("tree.2", 40, 40, 20, (p) => {
    foliage(p, [[20, 17, 10, 1], [10, 17, 5, 1], [30, 17, 5, 1]], "under the roof", { green: GREENS.deep, leaves: 0, lined: false });
    wood(p, 9, 19, [
      ".dd.............dd...",
      "..ddd...........dd...",
      "...dddd.......dddd...",
      "....mmmddd..ddddd....",
      ".....hlmmmddmmdd.....",
      "......hhlmmmmdd......",
      "........hlmmmd.......",
      "........hlmmdd.......",
      "........hlmmdd.......",
      "........hlmmdd.......",
      "........hllmmd.......",
      ".......hhlmmmdd......",
      ".......hllmmmddd.....",
      "......hhllmmmdddd....",
      ".....hhl.lmmmd.ddd...",
      ".....hl..lmmd...dd...",
      ".........lmd.........",
    ]);
    foliage(p, [
      [20, 8.5, 7.8, 3], [11.5, 11, 6.6, 3], [29, 10.5, 6.8, 3], [6.8, 16.5, 5.2, 3], [33.6, 15.8, 4.9, 2],
      [20, 14.5, 7.6, 3], [12.5, 19, 5, 2], [27.5, 19, 5.2, 1], [18, 8.6, 7.2, 4], [12.4, 11, 7, 4],
    ], "wide", { green: GREENS.deep });
  }, { grass: [[-7, 2], [-5, 3], [5, 2], [6, 3]] });

/** tree.3: a young one, half grown: for a street, or the edge of a wood. */
const young = () =>
  standing("tree.3", 28, 36, 14, (p) => {
    wood(p, 6, 21, [
      ".....dddd.......",
      ".....dddd.......",
      ".....mmdd.......",
      ".....lmdd.......",
      ".....hmmd.......",
      ".....hlmd.......",
      ".....hmmd.......",
      "....hhlmdd......",
      "....hllmddd.....",
      "...hhl.lmddd....",
      "...hl..lmd.dd...",
      ".......ld.......",
    ]);
    foliage(p, [
      [14.4, 7.6, 6, 3], [8, 11, 5.6, 3], [20.4, 10.8, 5.6, 2], [14, 14, 7, 3], [6.6, 17, 4.6, 3], [21.4, 17.4, 4.6, 1],
      [10.4, 20, 5, 2], [17.4, 20.4, 5, 1], [12.6, 8.8, 6, 4], [8.8, 11.4, 5.4, 4],
    ], "young", { leaves: 3, every: 4.4, bump: 1.7, small: 0.9 });
  }, { grass: [[-6, 2], [4, 3]] });

// ---- Trees in flower and leaf of another colour ----

/** Fallen petals by name of shape, on the grass near the trunk: [x, y, shape]. */
const PETALS = { a: ["pp", ".p"], b: ["Pp"], c: ["p.", "pP"], d: [".p", "p."] };
const scatter = (legend, list) => (pix) => {
  for (const [x, y, shape] of list) pix.stamp(x, y, PETALS[shape], legend);
};

/** tree.blossom: a pink cloud over a dark fork, its petals on the grass. */
const blossom = () =>
  standing("tree.blossom", 40, 46, 20, (p) => {
    wood(p, 11, 27, [
      "..dd......dd....",
      "..ddd....ddd....",
      "...ddd..ddd.....",
      "....lmdddmd.....",
      ".....hmmmd......",
      ".....hmmd.......",
      ".....hlmd.......",
      ".....hlmd.......",
      ".....hmmdd......",
      ".....hlmmd......",
      "....hllmmdd.....",
      "...hhlmmmddd....",
      "..hhl.lmd.ddd...",
      "..hl..lmd...d...",
      "......md........",
    ]);
    foliage(p, [
      [19.5, 8.8, 7.6, 3], [10.8, 12.5, 7, 3], [28.8, 11.5, 7.2, 3], [7.6, 20.8, 6, 3], [32.4, 20, 5.8, 2],
      [19.5, 18.5, 9.6, 3], [13, 27, 6.2, 2], [26.6, 27, 6.4, 1], [17, 9.5, 7, 4], [11.5, 12.5, 6.8, 4],
    ], "bloom", { green: GREENS.petal });
  }, {
    grass: [[-7, 3], [6, 2]],
    over: scatter({ p: P.pinkP, P: P.pinkL }, [[13, 43, "b"], [16, 45, "d"], [24, 43, "a"], [27, 41, "b"], [12, 40, "d"], [21, 44, "b"]]),
  });

/** tree.plum: a copper plum, dark as the town's own iron. Its shape is a vase, wider above. */
const plum = () =>
  standing("tree.plum", 38, 46, 19, (p) => {
    wood(p, 11, 29, trunkRows(4));
    foliage(p, [
      [19, 8.5, 7.4, 3], [9.8, 11, 7.2, 3], [28, 10.8, 7.2, 3], [7.6, 20, 5.8, 3], [30.6, 19.6, 5.8, 2],
      [18.5, 18, 9.4, 3], [13, 27, 6, 2], [25, 27.4, 6.2, 1], [16.5, 9, 6.8, 4], [10.6, 11.4, 6.4, 4],
    ], "plum", { green: GREENS.plum });
  }, { grass: [[-7, 2], [-5, 3], [6, 3]] });

/** tree.lilac: a jacaranda: four clouds of violet, held apart on thin dark boughs. */
const lilac = () =>
  standing("tree.lilac", 40, 50, 20, (p) => {
    const boughs = new Pix(40, 50);
    boughs.blit(bough(p, [20, 47], [19, 36], [20, 28], 7, 5));
    for (const [from, bend, to, thick, thin] of [
      [[19.5, 33], [12, 30], [8, 21], 4.4, 2.6], [[20.5, 32], [29, 30], [32, 21], 4.2, 2.6],
      [[20, 29], [20, 20], [18, 10], 4, 2.6], [[20, 30], [26, 22], [27, 12], 3.2, 2],
    ]) boughs.blit(bough(p, from, bend, to, thick, thin));
    boughs.stamp(12, 43, ["....h......d....", "...hh......dd...", "..hhl.lmm..ddd..", ".hhl..lmd...ddd.", ".hl...lmd....dd.", "......lm........"], BARK);
    p.blit(boughs.outline(selective));
    const how = { green: GREENS.lilac, leaves: 2, every: 4.6 };
    foliage(p, [[33, 20, 5.2, 2], [27.5, 22, 4.6, 2], [31, 17.5, 5, 3]], "right", how);
    foliage(p, [[20, 8.5, 7.2, 3], [12.5, 10.5, 5.6, 4], [28, 10.5, 6.2, 3], [19, 12, 6, 3], [16.5, 8.5, 6, 4]], "top", how);
    foliage(p, [[7.6, 20, 5.8, 4], [13.5, 22.2, 5.2, 3], [10, 23, 5, 3]], "left", how);
  }, {
    grass: [[-6, 3], [6, 2]],
    over: scatter({ p: P.lilac, P: P.violet }, [[13, 46, "b"], [25, 46, "a"], [17, 48, "d"], [27, 43, "b"], [12, 43, "d"], [22, 48, "b"]]),
  });

// ---- The big ones ----

/** tree.old: the oldest tree in town, more than twice a person's height, with an owl at home in its trunk. */
const old = () =>
  standing("tree.old", 40, 78, 20, (p) => {
    wood(p, 8, 46, [
      "....ddd.....dddd....ddd.",
      "....dddd....dddd...ddd..",
      ".....dddd..ddddd.dddd...",
      "......dddddddddddddd....",
      "......mmmmdddddddddd....",
      "......lmmmmmmdddddd.....",
      ".......lmmmmmmddddd.....",
      ".......hlmmmmmmdddd.....",
      ".......hlmmookoomdd.....",
      ".......hlmokkkkkodd.....",
      ".......hlmoyekeyodd.....",
      ".......hlmoekykeodd.....",
      ".......hlmoeseseodd.....",
      ".......hlmmoeseomdd.....",
      ".......hllmmooommdd.....",
      ".......hlmmmmmmmddd.....",
      ".......hlmmdmmmmddd.....",
      ".......hllmdmmdmmdd.....",
      ".......hlmmmmmdmddd.....",
      ".......hlmmmmmmmddd.....",
      "......hhlmmmdmmmddd.....",
      "......hllmmmdmmmdddd....",
      ".....hhlmmmmmmmmdddd....",
      ".....hllmmmmmdmmmdddd...",
      "....hhlmmmmmmdmmmddddd..",
      "...hhllmdmmmmmmdmmddddd.",
      "..hhll.lmmddlmmmd.dddddd",
      ".hhl..llmm..lmmmd...dddd",
      ".hl...lmm...lmmd......dd",
      "......lm.....mm.........",
    ], { ...BARK, y: P.yellow, e: P.s4, s: P.s2 });
    foliage(p, [[7, 45.6, 4.8, 3], [10.4, 47, 4, 2]], "low bough", { leaves: 1, every: 4.4 });
    foliage(p, [
      [20.5, 8.6, 7.4, 3], [13, 13.5, 6.8, 3], [28.4, 13.6, 6.8, 3], [20, 18, 9, 3],
      [8, 22, 6.4, 3], [32.4, 22.6, 6, 2], [20, 27, 10, 3], [7.4, 31, 5.8, 3], [32.6, 32, 5.6, 1],
      [13.4, 37.4, 6, 2], [20.6, 39, 7.4, 2], [28.6, 40.4, 6, 1],
      [18, 9.6, 7.2, 4], [13, 14, 7, 4], [9.4, 21, 5.6, 4],
    ], "old", { leaves: 9 });
  }, { grass: [[-8, 2], [-7, 3], [-3, 2], [4, 2], [6, 3]] });

/** One lock of a willow: a blade that hangs along a curve and ends in a point, light on one edge and in shade on the other. */
function lock(p, from, bend, to, wide, [light, body, shade]) {
  along(p, curve(from, bend, to), 7, (x, y, q, s) => {
    const leaf = (((q.run + Math.abs(s)) % 5) + 5) % 5;
    const half = (wide / 2) * (q.t > 0.6 ? 1 - ((q.t - 0.6) / 0.4) * 0.85 : 1) + (leaf < 2 ? 0.5 : 0);
    if (Math.abs(s) > half) return;
    const u = (s / half) * (q.ty > 0 ? -1 : 1);
    p.set(x, y, u < -0.4 ? light : u < 0.5 ? body : shade);
  });
}
/** tree.willow: a dome that lets its hair down to the water. */
const willow = () =>
  standing("tree.willow", 40, 56, 20, (p) => {
    const G = GREENS.warm.tones;
    const hang = (onto, locks, shades) => {
      for (const [x, y, bx, by, tx, ty, w] of locks) lock(onto, [x, y], [bx, by], [tx, ty], w, shades);
    };
    const far = new Pix(40, 56);
    hang(far, [[10, 18, 10, 28, 11, 41, 6], [16, 18, 16, 28, 16, 38, 6], [24, 18, 24, 28, 23, 37, 6], [30, 18, 31, 28, 29, 42, 6]], [G[1], G[1], G[0]]);
    p.blit(far.outline(() => P.leaf0));
    wood(p, 12, 34, trunkRows(8));
    // the dome and the near locks are one mass, with one line round it: the locks start inside the dome and run out of it
    const dome = leafed(40, 56, [
      [20, 10, 8.6, 3], [11.5, 12.6, 7.4, 3], [28.5, 12.6, 7.4, 3], [7, 18, 5, 3], [33, 18, 5, 2],
      [20, 17, 8, 3], [17.4, 10.4, 7.8, 4], [11.6, 13.2, 7, 4],
    ], "willow", { leaves: 3 });
    for (let i = 0; i < dome.t.length; i++) if (dome.t[i] >= 0) dome.t[i] = Math.max(2, dome.t[i]);
    const near = dome.paint(new Pix(40, 56), G);
    hang(near, [[33, 13, 37, 26, 37, 43, 6], [27.5, 12, 32, 28, 31.6, 50, 6.6], [22, 14, 26, 27, 25, 40, 6]], [G[3], G[2], G[1]]);
    hang(near, [[6.5, 15, 2.6, 28, 3.6, 45, 6], [12, 14, 8, 28, 9.4, 51, 7], [17, 15, 15, 28, 16, 42, 6]], [G[4], G[3], G[1]]);
    p.blit(near.outline(leafLine(GREENS.warm, [20, 24])));
  }, { grass: [[-7, 3], [6, 2]] });

// ---- Trees for a street: low enough to see a face over, thin enough to walk behind ----

const ORANGE = [".hm", "hmm", ".md"];
function streetTree(name, seed, green, fruit) {
  return standing(name, 24, 34, 12, (p) => {
    wood(p, 8, 18, [
      "..dd....",
      "..dd....",
      "..md....",
      "..hd....",
      "..hd....",
      "..hm....",
      "..hd....",
      "..hm....",
      "..hd....",
      ".hhmd...",
      ".hlmdd..",
      "hh.md.d.",
      "...m....",
    ]);
    foliage(p, [
      [12.2, 11, 9, 3], [7.6, 9, 6, 3], [16.4, 9, 6, 3], [7.4, 14.5, 5, 2], [16.8, 15, 5, 1], [12, 16, 5.4, 2],
      [9.5, 8.5, 6, 4],
    ], seed, { green, leaves: 2, every: 4.4, bump: 1.7 });
    for (const [x, y] of fruit) {
      const one = new Pix(24, 34).stamp(x, y, ORANGE, { h: P.yellow, m: P.orange, d: P.terra2 });
      p.blit(one.outline(() => P.terra1));
    }
  }, { grass: [[-5, 2], [3, 2]] });
}
/** tree.street.0 is clipped to a ball; tree.street.1 is an orange tree, ripe all year, as things are here. */
const clipped = () => streetTree("tree.street.0", "clipped", GREENS.leaf, []);
const orange = () => streetTree("tree.street.1", "orange", GREENS.deep, [[4, 10], [10, 5], [16, 8], [8, 15], [14, 13]]);

// ---- Pines ----

/**
 * One skirt of needles of a pine. Its hem is a curve that comes toward us in the middle and hangs in points; it is lit
 * down its left flank, dark under the skirt above, and throws a band of shade on the skirt below. `crest`: the top one,
 * with nothing above it, is light to its tip.
 */
function skirt(t, cx, { foot, half, high, bend, lean = 0, phase = 0, tooth = 6, deep = 3.2, crest = false }) {
  const apex = foot - high;
  /** Where a pixel lies on the skirt: u across (-1 to 1), v down; null when off it. */
  const on = (x, y) => {
    const dx = x + 0.5 - cx;
    const k = dx / half;
    const v = (y - apex) / (high - bend);
    if (v < 0 || k < -1 || k > 1) return null;
    const hem = foot - bend * k * k + lean * k;
    const at = dx + phase + (hem - y) * (dx < 0 ? -0.35 : 0.35);
    const notch = Math.abs((((at % tooth) + tooth) % tooth) - tooth / 2) / (tooth / 2);
    const side = half * (0.1 + 0.9 * Math.min(1, v) * (0.55 + 0.45 * Math.min(1, v)));
    return hem - notch * deep < y || Math.abs(dx) > side ? null : { u: dx / Math.max(1, side), v };
  };
  for (let y = 0; y < t.h; y++)
    for (let x = 0; x < t.w; x++) {
      if (t.get(x, y) < 0) continue;
      if (on(x, y - 1) || on(x - 1, y - 2)) t.set(x, y, 0);
      else if (on(x - 1, y - 3)) t.set(x, y, Math.max(0, t.get(x, y) - 1));
    }
  for (let y = 0; y < t.h; y++)
    for (let x = 0; x < t.w; x++) {
      const s = on(x, y);
      if (!s) continue;
      // needles streak down and out, two pixels wide
      const streak = Math.floor((x + 0.5 - cx + (x < cx ? 0.6 : -0.6) * (y + 1) + 60) / 2) % 3;
      const light = -0.6 * s.u + 0.85 * (Math.max(crest ? 0.7 : 0, Math.min(1, s.v)) - 0.62) + (streak === 0 ? 0.12 : streak === 1 ? -0.06 : 0);
      t.set(x, y, light > 0.74 ? 4 : light > 0.36 ? 3 : light > 0 ? 2 : light > -0.38 ? 1 : 0);
    }
}
function pineTree(name, w, h, cx, skirts, green, trunk, more) {
  return standing(name, w, h, cx, (p) => {
    wood(p, cx - 5, h - trunk.length - 1, trunk);
    const t = new Tones(w, h);
    for (const one of skirts) skirt(t, cx, one);
    const q = t.tidy().paint(new Pix(w, h), green.tones);
    p.blit(q.outline(leafLine(green, [cx - 4, h / 2])));
  }, more);
}
/** pine.0: four wide skirts. */
const pine = () =>
  pineTree("pine.0", 38, 52, 19, [
    { foot: 43, half: 16.5, high: 18, bend: 5, lean: -0.5, phase: 4 },
    { foot: 33, half: 14, high: 17, bend: 5, lean: 0.6, phase: 1.4 },
    { foot: 23.5, half: 11, high: 15, bend: 4.5, lean: -0.3, phase: 5 },
    { foot: 14.5, half: 7.5, high: 14, bend: 4, lean: 0.4, phase: 2.6, crest: true },
  ], GREENS.leaf, ["..ddmd....", "..dddd....", "..ddmd....", "..hmmd....", "..hmdd....", ".hlmmdd...", "hlm.md.dd.", "....d....."], { grass: [[-6, 2], [5, 3]] });
/** pine.1: half as tall again and a good deal thinner, and darker. */
const tallPine = () =>
  pineTree("pine.1", 30, 70, 15, [
    { foot: 60, half: 13.4, high: 17, bend: 4.4, lean: 0.6, phase: 1 },
    { foot: 51, half: 12.2, high: 16, bend: 4.2, lean: -0.6, phase: 4.2 },
    { foot: 42, half: 10.6, high: 15.5, bend: 4, lean: 0.4, phase: 2.4 },
    { foot: 33, half: 9, high: 15, bend: 3.6, lean: -0.4, phase: 5.2 },
    { foot: 24, half: 7.2, high: 14, bend: 3.2, lean: 0.3, phase: 1.6 },
    { foot: 15, half: 5, high: 14, bend: 3, lean: 0, phase: 3.4, crest: true },
  ], GREENS.deep, ["..dddd....", "..dddd....", "..hmmd....", "..hmmd....", "..hmmd....", "..hlmd....", ".hlmmdd...", "hlm.md.dd.", "....d....."], { grass: [[-6, 3], [4, 2]] });
/** pine.wind: what forty years of weather off the sea does to a pine: it leans inland, its needles in flat shelves. */
const windPine = () =>
  standing("pine.wind", 40, 44, 20, (p) => {
    const limbs = new Pix(40, 44);
    limbs.blit(bough(p, [18, 42], [10, 27], [27, 13], 5.8, 3));
    limbs.blit(bough(p, [14.5, 30], [10, 28], [8, 22], 3, 2));
    limbs.blit(bough(p, [19, 20], [26, 23], [33, 21], 3, 2));
    limbs.stamp(12, 40, [".hhl.lmdd..", "hhl..lm.ddd", ".....ll...d"], BARK);
    p.blit(limbs.outline(selective));
    const how = { green: GREENS.deep, leaves: 1, every: 4, bump: 1.7, small: 0.8 };
    foliage(p, [[5, 20.5, 3.6, 3], [10, 19.5, 4.2, 4], [14.5, 21, 3.4, 2]], "low", how);
    foliage(p, [[25.5, 20, 3.8, 2], [30.5, 19, 4.4, 3], [35, 20.5, 3.6, 2]], "right", how);
    foliage(p, [[14, 10.5, 4.4, 4], [19, 8.5, 5.4, 4], [25.5, 7.8, 5.8, 3], [31.5, 9.5, 4.8, 2], [35.5, 11.5, 3, 2]], "top", { ...how, leaves: 3 });
  }, { grass: [[-8, 2], [4, 3], [6, 2]] });
/** cypress: one dark flame, for a hill road and an old wall. */
const cypress = () =>
  standing("cypress", 18, 58, 9, (p) => {
    wood(p, 4, 49, ["..ddmd....", "..hmmd....", "..hmmd....", "..hlmd....", ".hlmmdd...", ".hm.md.d..", "....d....."]);
    foliage(p, [
      [9.4, 4.4, 1.9, 3], [9.2, 7.6, 2.6, 3], [9, 12, 3.6, 3], [9.4, 17.5, 4.6, 3], [8.8, 24, 5.6, 3], [9.2, 31, 6.4, 3],
      [9, 38.5, 6.8, 2], [9.2, 45, 5.8, 1], [7.8, 19, 4, 4], [7.2, 26, 4.2, 4], [6.6, 34, 4, 3],
    ], "cypress", { green: GREENS.deep, leaves: 4, every: 4.2, bump: 1.6, small: 0.85 });
  }, { grass: [[-5, 2], [4, 3]] });

// ---- Palms ----

/**
 * One palm leaf on a bent rib: the half turned to the light is light, the other in shade, and the edge is cut into
 * leaflets that lean toward the tip. `broad` is half its width, `far` makes it a tone darker, `glow` is how far along
 * it the light gleams.
 */
function frond(p, from, bend, to, { broad = 5, tooth = 5, cut = 0.35, far = false, glow = 0 } = {}) {
  const LEAF = GREENS.leaf.tones;
  const f = new Pix(p.w, p.h);
  along(f, curve(from, bend, to), 9, (x, y, q, s) => {
    const fat = 0.42;
    const u = q.t < fat ? (fat - q.t) / fat : (q.t - fat) / (1 - fat);
    const full = q.t < fat ? 1 - 0.7 * u * u : 0.55 * Math.sqrt(Math.max(0, 1 - u * u)) + 0.45 * (1 - u);
    const a = Math.abs(s);
    const leaflet = ((((q.run - a * 0.9) % tooth) + tooth) % tooth) / tooth;
    if (a > broad * full * (1 - cut * (1 - leaflet) * Math.min(1, q.t * 1.8)) + 0.3) return;
    const v = a / (broad * full + 0.01);
    const lit = litSide(q, s);
    let k = lit ? 3 : v < 0.6 && q.t > 0.2 ? 2 : 1;
    if (lit && v > 0.28 && v < 0.85 && q.t > 0.22 && q.t < glow) k = 4;
    if (a < 0.6 && q.t < 0.88) k = lit ? 2 : 1;
    if (q.t < 0.14) k = Math.min(k, 2);
    f.set(x, y, LEAF[Math.max(1, far ? k - 1 : k)]);
  });
  p.blit(f.outline(() => P.leaf0));
}
/** A palm's trunk from its crown (y0) to the ground (y1): rings that sag toward us, in shade under the leaves. */
function ringed(p, y0, y1, at, half) {
  const WOOD = [P.s1, P.s2, P.s3, P.s4, P.s5];
  const q = new Pix(p.w, p.h);
  for (let y = y0; y <= y1; y++) {
    const r = half + (y > y1 - 4 ? (y - y1 + 4) * 0.4 : 0);
    const l = Math.round(at(y) - r);
    const e = Math.round(at(y) + r);
    for (let x = l; x < e; x++) {
      const u = (x + 0.5 - (l + e) / 2) / ((e - l) / 2);
      const ring = (((y1 - y + (u * u < 0.35 ? 1 : 0)) % 5) + 5) % 5;
      let k = u < -0.55 ? 4 : u < 0 ? 3 : u < 0.55 ? 2 : 1;
      if (ring === 0) k -= 1;
      else if (ring === 4 && u < 0.4) k += 1;
      if (y < y0 + 5) k -= 2;
      else if (y < y0 + 7) k -= 1;
      q.set(x, y, WOOD[Math.max(0, Math.min(4, k))]);
    }
  }
  p.blit(q.outline(selective));
}
function coconut(p, x, y) {
  const n = new Pix(p.w, p.h).stamp(x, y, [".hm.", "hmmd", "mmmd", ".dd."], { h: P.s4, m: P.s2, d: P.s1 });
  p.blit(n.outline(() => P.s0));
}
/** palm.0: one tall palm that leans out of the wind, seven broad leaves and its coconuts under them. */
const palm = () =>
  standing("palm.0", 40, 70, 20, (p) => {
    const c = [21, 20];
    for (const [bend, to, broad] of [[[16, 11], [7, 4], 4.6], [[23, 8], [22, 0.8], 4.2], [[29, 9], [37, 5], 4.6]]) frond(p, c, bend, to, { broad, far: true });
    ringed(p, 24, 67, (y) => 21.5 - (4.5 * (y - 24) * (y - 24)) / (43 * 43), 3);
    for (const [bend, to, broad, glow] of [
      [[34, 12], [38.4, 28], 5, 0], [[8, 11], [1.8, 27], 5.2, 0.7], [[28, 21], [32, 40], 5.2, 0],
      [[14, 20], [10, 40], 5.4, 0.65],
    ]) frond(p, c, bend, to, { broad, glow });
    coconut(p, 22, 26);
    coconut(p, 17, 27);
  }, { grass: [[-8, 2], [-7, 3], [-5, 2], [1, 3], [3, 2]] });
/**
 * A palm's trunk along a curve, for one that does not stand straight: ringed, in the shade of its own leaves at the top,
 * cut off level at the row `ground`, with two roots there. Begin the curve a little below that row.
 */
function bentTrunk(p, from, bend, to, thick, thin, ground) {
  const trunk = bough(p, from, bend, to, thick, thin);
  along(trunk, curve(from, bend, to), 6, (x, y, q) => {
    const tone = trunk.get(x, y);
    if (!tone) return;
    if (q.t > 0.84) trunk.set(x, y, tone === P.s4 || tone === P.s3 ? P.s2 : P.s1);
    else if (q.run % 5 < 1) trunk.set(x, y, tone === P.s4 ? P.s3 : tone === P.s3 ? P.s2 : P.s1);
    else if (tone === P.s4 && q.run % 5 < 2.2) trunk.set(x, y, P.s5);
  });
  for (let y = ground + 1; y < p.h; y++) for (let x = 0; x < p.w; x++) trunk.clear(x, y);
  const foot = [];
  for (let x = 0; x < p.w; x++) if (trunk.opaque(x, ground)) foot.push(x);
  trunk.stamp(foot[0] - 2, ground - 2, ["..h", ".hl", "hl."], BARK).stamp(foot.at(-1), ground - 2, ["d..", "dd.", ".dd"], BARK);
  return trunk.outline(selective);
}
/** palm.1: an older one, bowed by the wind off the sea, which has combed all its leaves to one side. */
const bowed = () =>
  standing("palm.1", 40, 58, 20, (p) => {
    const c = [14, 19];
    for (const [bend, to, broad] of [[[9, 11], [3, 9], 4], [[15, 8], [22, 2], 4.4], [[25, 8], [36, 8], 4.6]]) frond(p, c, bend, to, { broad, far: true });
    p.blit(bentTrunk(p, [22, 58], [8, 39], [14.5, 21], 7, 5, 54));
    for (const [bend, to, broad, glow] of [
      [[7, 15], [2.4, 28], 4.4, 0.7], [[20, 25], [24, 42], 5, 0], [[27, 20], [34, 35], 5.2, 0.6],
      [[26, 13], [38.4, 22], 5, 0.7],
    ]) frond(p, c, bend, to, { broad, glow });
  }, { grass: [[-7, 2], [-6, 3], [-1, 2], [5, 2]] });
/** palm.2: two from one root, the younger leaning out from under the older. */
const twins = () =>
  standing("palm.2", 40, 76, 20, (p) => {
    const young = [28, 42];
    const older = [14, 18];
    for (const [bend, to, broad] of [[[9, 10], [3, 7], 4], [[14, 9], [15, 1], 4.2], [[21, 9], [28, 6], 4.2]]) frond(p, older, bend, to, { broad, far: true });
    for (const [bend, to, broad] of [[[25, 35], [22, 31], 3.6], [[31, 33], [35, 29.6], 3.8]]) frond(p, young, bend, to, { broad, far: true });
    p.blit(bentTrunk(p, [22, 75], [29, 62], [28, 44], 5.6, 4.4, 71));
    p.blit(bentTrunk(p, [17.5, 76], [19, 47], [14, 21], 6.6, 5, 72));
    for (const [bend, to, broad, glow] of [
      [[21.5, 42], [18, 53], 4, 0.7], [[34, 38], [38.4, 49], 4.2, 0], [[31, 46], [33, 59], 4.2, 0],
    ]) frond(p, young, bend, to, { broad, glow });
    for (const [bend, to, broad, glow] of [
      [[6, 12], [1.8, 26], 4.6, 0.7], [[23, 12], [28.4, 25], 4.6, 0], [[9, 20], [7, 36], 4.8, 0.65],
      [[18, 22], [20, 35], 4.2, 0],
    ]) frond(p, older, bend, to, { broad, glow });
  }, { grass: [[-8, 2], [-7, 3], [1, 2], [6, 3]] });

// ---- Hedge, bushes, and what grows under a wood ----

/**
 * A clipped hedge: a light top, a front in the shade, and between the two a line of leaves. Where each tone begins,
 * column by column across one tile; the last column meets the first.
 */
const CLIPPED = [
  [2, 1, 1, 1, 1, 2, 2, 1, 1, 1, 2, 2, 1, 1, 1, 2], // the top, lit
  [7, 7, 8, 8, 8, 7, 7, 6, 6, 7, 7, 8, 8, 7, 7, 6], // the front
  [14, 14, 13, 13, 14, 14, 15, 15, 15, 14, 14, 13, 14, 15, 15, 15], // its lower half
  [18, 18, 18, 17, 17, 18, 18, 19, 19, 18, 18, 17, 17, 18, 18, 19], // the foot
];
/** Leaves that catch the light on top, and a few on the front: [x, y, tone, rows]. */
const TWIGS = [[1, 3, 4, ["####.", ".####"]], [10, 3, 4, ["###", ".##"]], [4, 11, 3, ["##.", ".##"]], [12, 11, 1, [".##", "##."]], [8, 17, 2, ["###", ".#."]]];
/** hedge.m joins itself on both sides; hedge.l and hedge.r are its rounded ends. */
function hedge(end) {
  const w = T + (end ? 1 : 0);
  const h = 22;
  const t = new Tones(T, h);
  CLIPPED.forEach((from, i) => from.forEach((y0, x) => { for (let y = y0; y < h - 1; y++) t.set(x, y, 3 - i); }));
  for (const [x, y, tone, rows] of TWIGS) t.stamp(x, y, rows, tone);
  const round = (x, y) => {
    const i = end === "l" ? x : end === "r" ? T - 1 - x : 9;
    return i >= (y < 4 ? 3 : y < 6 ? 2 : y < 8 || y > h - 4 ? 1 : 0);
  };
  for (let y = 0; y < h; y++) for (let x = 0; x < T; x++) if (!round(x, y)) t.set(x, y, -1);
  // drawn between its own neighbours, so the line round it runs on from tile to tile
  const dx = end === "l" ? 1 : 0;
  const row = new Pix(T * 3, h);
  for (const i of [0, 1, 2]) if (i === 1 || (i === 0 ? end !== "l" : end !== "r")) t.paint(row, GREENS.leaf.tones, i * T, 0);
  row.outline((x, y, c) => (y > 8 && (c === P.leaf0 || c === P.leaf1) ? P.ink : P.leaf0));
  const pix = new Pix(w, h).blit(row, 0, 0, { sx: T - dx, sw: w });
  return { name: `hedge.${end ?? "m"}`, pix, anchor: [dx, h - T] };
}

/** A round bush, and one in flower. */
const bush = () =>
  standing("bush.0", 22, 20, 11, (p) => {
    foliage(p, [
      [11, 7.8, 6, 3], [6.8, 9.6, 5.2, 3], [15.4, 10, 5.2, 2], [11, 12, 6.4, 2], [6.4, 13.6, 4.2, 2], [15.6, 14, 4.2, 1],
      [9, 8.4, 5.2, 4],
    ], "bush", { leaves: 3, small: 0.85, every: 4.2, bump: 1.6 });
  }, { grass: [[-8, 2], [7, 2]] });
/** Bushes in flower, each part of town with its own colour: [petals, light to dark] and the line round a head. */
const MOPHEAD = ["..aab..", ".abacb.", "aacabac", "abacbcb", ".bbcbc.", "..ccd.."];
const BLOOMS = {
  "bush.1": { pale: ["white", "pinkP", "pinkL", "plum4"], full: ["pinkP", "pinkL", "pink", "berry"], line: P.berry },
  "bush.2": { pale: ["white", "lilacP", "lilac", "violet"], full: ["lilacP", "lilac", "violet", "plum1"], line: P.plum1 },
  "bush.3": { pale: ["white", "sand3", "yellow", "honey"], full: ["sand3", "yellow", "orange", "terra2"], line: P.s2 },
};
const bloom = (name, heads) =>
  standing(name, 24, 20, 12, (p) => {
    foliage(p, [
      [12, 8, 6, 2], [6.8, 9.8, 5.4, 3], [17.4, 10, 5.4, 2], [12, 12.4, 6.6, 2], [6.6, 13.8, 4.2, 1], [17.4, 14, 4.2, 1],
    ], name, { leaves: 2, small: 0.85, every: 4.2, bump: 1.6 });
    const all = new Pix(24, 20);
    for (const [x, y, kind] of heads) {
      const [a, b, c, d] = BLOOMS[name][kind].map((n) => P[n]);
      all.blit(new Pix(24, 20).stamp(x, y, MOPHEAD, { a, b, c, d }).outline((i, j) => (p.opaque(i, j) ? P.leaf0 : BLOOMS[name].line)));
    }
    p.blit(all);
  }, { grass: [[-9, 2], [8, 2]] });

/** fern: five notched leaves from one spot. */
const fern = () =>
  standing("fern", 26, 19, 13, (p) => {
    const how = { broad: 3, tooth: 3, cut: 0.8 };
    for (const [bend, to, more] of [
      [[13, 8], [13, 1.6], { far: true, tooth: 5 }], [[18, 5], [23, 4], {}], [[8, 5], [3, 4], { glow: 0.8 }],
      [[20, 9], [24.6, 15.6], {}], [[6, 9], [1.4, 15.6], { glow: 0.8 }],
    ]) frond(p, [13, 17.4], bend, to, { ...how, ...more });
  });

/** stump: sawn off clean, with mushrooms moved in on the sunny side. */
const stump = () =>
  standing("stump", 22, 18, 11, (p) => {
    wood(p, 3, 2, [
      "...5555555555...",
      ".55554444445555.",
      "5555445555445555",
      "5554455335544555",
      ".55554444445554.",
      "hl555555555555dd",
      "hlm4455555544mdd",
      ".hllmmmmmmmmmdd.",
      ".hlmmdmmmmdmmdd.",
      ".hlmmdmmmmdmmdd.",
      ".hllmmmdmmmmddd.",
      "hhllmmmdmmmdmddd",
      "hl.lmm..mmm..ddd",
      "....m....m......",
    ], { ...BARK, 5: P.s7, 4: P.s5, 3: P.s4 });
    const caps = new Pix(22, 18);
    caps.stamp(1, 9, [".ppp..", "pwppq.", "ppppwq", ".wccs.", "..cs..", "..cs.."], { p: P.pinkL, w: P.white, q: P.pink, c: P.cream, s: P.stone2 });
    caps.stamp(6, 12, [".pq.", "pwqq", ".cs.", ".cs."], { p: P.pinkL, w: P.white, q: P.pink, c: P.cream, s: P.stone2 });
    p.blit(caps.outline(selective));
  }, { grass: [[6, 3], [8, 2]] });

/** grass.tall: a tuft left to grow, in seed. Every blade has a foot of its own, so the tuft has no straight hem. */
const SEED = ["..h", ".hm", ".hm", "hmd", "md."];
const tallGrass = () => {
  const p = new Pix(22, 22);
  const blade = ([x, foot, tipX, tipY], body, light) =>
    along(p, curve([x, foot], [x + (tipX - x) * 0.2, tipY + 6], [tipX, tipY]), 3, (i, j, q, s) => {
      if (Math.abs(s) <= 1.5 * (1 - q.t) + 0.45) p.set(i, j, litSide(q, s) || q.t > 0.8 ? light : body);
    });
  for (const one of [[6, 19, 3, 8], [9, 18, 8, 4], [12, 18, 13, 3], [15, 19, 18, 7], [4, 19, 0.5, 12], [17, 19, 21, 12]]) blade(one, P.g0, P.g1);
  for (const [x, y] of [[7, 0], [12, 0], [2, 4], [17, 3]]) p.stamp(x, y, SEED, { h: P.sand3, m: P.sand2, d: P.sand1 });
  for (const one of [[5, 20, 1, 15], [7, 20, 5, 8], [11, 19, 10, 7], [14, 20, 16, 9], [16, 20, 20, 16]]) blade(one, P.g1, P.g2);
  for (const one of [[6, 20.4, 4, 13], [9, 21.8, 8, 11], [12, 20.6, 13, 11], [14.6, 21.2, 17, 14]]) blade(one, P.g2, P.g4);
  return { name: "grass.tall", pix: p, anchor: [3, 22 - T] };
};

// ---- Tufted leaves ----
// The older hand: lobes covered in little tufts. The trees have outgrown it, but the creepers of Old Town and the beds of
// the Heights (props/old.mjs, props/hill.mjs) are made with it.

const flipX = (rows) => rows.map((r) => [...r].reverse().join(""));
const DOWN = [["####", "####", ".###", ".##."], [".###.", "#####", "####.", ".##.."], [".##.", "####", "####", "..##"]];
const ASLANT = [["###.", "####", ".###", "..##"], ["###..", "####.", "#####", "..###"], ["##..", "###.", "####", ".###"]];
const ACROSS = [["###..", "#####", "#####", ".###."], [".###", "####", "####", "##.."], ["##..", "####", "####", ".###"]];
const UP = [[".###.", "#####", "#####", "####."], ["..##.", ".####", "#####", "#####"], [".##.", "####", "####", "####"]];
const UPWARD = [["..##.", ".####", "#####", "####."], [".##..", "####.", "#####", ".####"], ["..###", ".####", "#####", ".###."]];
/** Tufts for each of eight directions, clockwise from the right: round bunches against the sky, points where the crown hangs. */
const TUFTS = [ACROSS, ASLANT, DOWN, ASLANT.map(flipX), ACROSS.map(flipX), UPWARD, UP, UPWARD.map(flipX)];
function pointing(dx, dy) {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (ax > 2.2 * ay) return dx > 0 ? 0 : 4;
  if (ay > 2.2 * ax) return dy > 0 ? 2 : 6;
  return dx > 0 ? (dy > 0 ? 1 : 7) : dy > 0 ? 3 : 5;
}

/** How much light falls on a ball at a point on it: from the top left, and a little from where we stand. */
function onBall(x, y, [cx, cy, rx, ry]) {
  const u = (x - cx) / rx;
  const v = (y - cy) / ry;
  return -0.55 * u - 0.8 * v + 0.3 * Math.sqrt(Math.max(0, 1 - u * u - v * v));
}

/** What each tone becomes just behind the edge of a nearer lobe. */
const BEHIND = [0, 0, 1, 1, 2];

/**
 * A crown onto `tones`. `lobes` are [x, y, rx, ry, lift], back to front; lift brightens or darkens one lobe.
 * `cuts` are where one tone gives way to the next, `whole` how much of the light belongs to the crown rather than to
 * the lobe, `gap` how far a lobe darkens what is behind it.
 */
export function crown(tones, lobes, seed, { cuts = [-0.4, 0.02, 0.42, 0.8], whole = 0.42, gap = 1.2, behind = BEHIND, across = 4, down = 3, inset = 2, jitter = 0.1 } = {}) {
  const rnd = seeded(seed);
  const x0 = Math.min(...lobes.map(([x, , rx]) => x - rx));
  const x1 = Math.max(...lobes.map(([x, , rx]) => x + rx));
  const y0 = Math.min(...lobes.map(([, y, , ry]) => y - ry));
  const y1 = Math.max(...lobes.map(([, y, , ry]) => y + ry));
  const all = [(x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2];
  const toneOf = (light) => {
    let t = 0;
    while (t < cuts.length && light > cuts[t]) t++;
    return t;
  };
  for (const lobe of lobes) {
    const [lx, ly, rx, ry, lift = 0] = lobe;
    const light = (x, y) => onBall(x, y, lobe) * (1 - whole) + onBall(x, y, all) * whole + lift;
    const inLobe = (x, y, by) => {
      const u = (x + 0.5 - lx) / (rx + by);
      const v = (y + 0.5 - ly) / (ry + by);
      return u * u + v * v <= 1;
    };
    for (let y = Math.floor(ly - ry - gap); y <= ly + ry + gap; y++)
      for (let x = Math.floor(lx - rx - gap); x <= lx + rx + gap; x++) {
        const t = tones.get(x, y);
        if (t > 0 && inLobe(x, y, gap)) tones.set(x, y, behind[t]);
        if (inLobe(x, y, -inset)) tones.set(x, y, toneOf(light(x + 0.5, y + 0.5)));
      }
    const tufts = [];
    const courses = Math.max(1, Math.round((2 * (ry - inset)) / down) + 1);
    for (let j = 0; j < courses; j++) {
      const y = courses === 1 ? ly : ly - ry + inset + (2 * (ry - inset) * j) / (courses - 1);
      const v = (y - ly) / (ry - inset * 0.6);
      const half = (rx - inset) * Math.sqrt(Math.max(0, 1 - v * v));
      const n = Math.max(1, Math.round((2 * half) / across) + 1);
      for (let i = 0; i < n; i++) {
        const tx = (n === 1 ? lx : lx - half + (2 * half * i) / (n - 1)) + (rnd() - 0.5) * 1.4;
        const ty = y + (rnd() - 0.5) * 1.4;
        const tone = toneOf(light(tx, ty) + (rnd() - 0.5) * jitter);
        const set = TUFTS[pointing((tx - lx) / rx + 0.3, (ty - ly) / ry + 0.4)];
        tufts.push({ x: tx, y: ty, tone, rows: set[Math.floor(rnd() * set.length)], k: tufts.length });
      }
    }
    tufts.sort((a, b) => a.tone - b.tone || a.k - b.k);
    for (const { x, y, tone, rows } of tufts) tones.stamp(Math.round(x - rows[0].length / 2), Math.round(y - rows.length / 2), rows, tone);
  }
  return tones.fillHoles().tidy();
}

/**
 * Leaf points: wherever light leaves end over darker ones, every fourth place hangs a point, two wide and then one.
 * It is what makes an edge between two greens read as leaves and not as a fold in a cloth.
 */
export function leafPoints(tones, seed, { every = 4, long = 0.5 } = {}) {
  const rnd = seeded(`${seed} points`);
  const src = tones.t.slice();
  const at = (x, y) => (x < 0 || y < 0 || x >= tones.w || y >= tones.h ? -1 : src[y * tones.w + x]);
  const shift = Array.from({ length: tones.h }, (_, y) => Math.floor(y / 5) * 2 + Math.floor(rnd() * 2));
  for (let y = 0; y < tones.h - 2; y++)
    for (let x = 1; x < tones.w - 1; x++) {
      const t = at(x, y);
      const shade = (j) => at(x, y + j) >= 0 && at(x, y + j) < t;
      if (t < 1 || !shade(1) || !shade(2) || !shade(3)) continue;
      const k = (x + shift[y]) % every;
      if (k > 1) continue;
      tones.set(x, y + 1, t);
      if (k === 1 && rnd() < long) tones.set(x, y + 2, t);
    }
  return tones.tidy(1);
}

export function sprites() {
  return [
    round(), tall(), wide(), young(), blossom(), plum(), lilac(), old(), willow(), clipped(), orange(),
    pine(), tallPine(), windPine(), cypress(), palm(), bowed(), twins(),
    hedge("l"), hedge(), hedge("r"), bush(),
    bloom("bush.1", [[9, 1, "pale"], [15, 5, "full"], [2, 5, "full"], [8, 8, "pale"]]),
    bloom("bush.2", [[5, 2, "full"], [13, 3, "pale"], [1, 8, "pale"], [9, 8, "full"], [16, 9, "full"]]),
    bloom("bush.3", [[3, 3, "pale"], [11, 2, "full"], [7, 8, "full"], [15, 8, "pale"]]),
    fern(), stump(), tallGrass(),
  ];
}
