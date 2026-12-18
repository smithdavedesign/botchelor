/**
 * The ground painter's kit. The whole town is a million and three quarters of pixels, so the ground is painted on a
 * sheet of small numbers (one a pixel, a colour of the master palette) and only turned into a picture at the end.
 *
 * Nothing here is random and nothing depends on the machine: chance comes from `hash` (whole numbers), curves from
 * averages and seeded lattices (plus, minus, times, divide).
 */
import { Pix, icos, isin, rgba } from "../pix.mjs";
import { P, nameOf, shade } from "../palette.mjs";

/**
 * Half steps: [colour, the step under it]. The master ramps are made for things, where one step has to show; a floor
 * laid in whole steps reads as a wall standing up. These lie between two neighbours of a ramp and only the ground uses
 * them. (Once palette.mjs has a colour of the same name, that one counts.)
 */
export const HALF = {
  stone1h: ["#baa6aa", "stone1"],
  stone2h: ["#deccbe", "stone2"],
  g2h: ["#75be62", "g2"],
  sand1h: ["#eac98a", "sand1"],
  road0h: ["#847da2", "road0"],
  road1h: ["#a29bbc", "road1"],
  sea1h: ["#3092ae", "sea1"],
  sea2h: ["#57bfc1", "sea2"],
  s4h: ["#d1a076", "s4"],
  s5h: ["#e9c3a2", "s5"],
};
const HALVES = Object.keys(HALF).filter((n) => !P[n]);
const NAMES = [...Object.keys(P), ...HALVES];
/** Palette name -> the number it has on a sheet. 0 is "nothing here". */
export const K = { none: 0 };
NAMES.forEach((n, i) => (K[n] = i + 1));
const BYTES = [[0, 0, 0, 0], ...NAMES.map((n) => rgba(P[n] ?? HALF[n][0]))];
/** One step down the colour's own ramp: a cast shadow. */
export const DOWN = Uint8Array.from([0, ...NAMES.map((n) => K[P[n] ? nameOf(shade(P[n])) : HALF[n][1]])]);

/**
 * A thin shade on the ground (a blade of grass, the lip of a lawn): only half a step on a pale floor, where a whole one
 * would draw a line.
 */
const SOFT = { white: "stone3", cream: "stone2h", stone3: "stone2h", stone2h: "stone2", stone2: "stone1h", stone1h: "stone1", road2: "road1h", road1h: "road1", road1: "road0h", road0h: "road0", sand3: "sand1h", sand2: "sand1h", sand1h: "sand1", s7: "s5h", s5h: "s5", s5: "s4h", s4h: "s4", pinkP: "plum4", pinkL: "plum4", g3: "g2h", g2h: "g2" };
export const DIM = Uint8Array.from([0, ...NAMES.map((n, i) => (SOFT[n] ? K[SOFT[n]] : DOWN[i + 1]))]);

// ---- chance, the same on every machine ----
/** A whole number from a place and a purpose. */
export function hash(x, y, salt = 0) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(salt | 0, 2147483629)) | 0;
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  h = Math.imul(h ^ (h >>> 13), 3266489917);
  return (h ^ (h >>> 16)) >>> 0;
}
/** 0 to 1 (never 1). */
export const chance = (x, y, salt = 0) => hash(x, y, salt) / 4294967296;
/** 0 to n - 1. */
export const pick = (x, y, n, salt = 0) => hash(x, y, salt) % n;
/** A small generator for one place: call it for the next number. */
export function dice(x, y, salt = 0) {
  let i = 0;
  return () => chance(x + Math.imul(++i, 7919), y - Math.imul(i, 104729), salt + i);
}

// ---- fields: one number a pixel over the whole map ----
/** Smooth lumps about `cell` pixels across, from -1 to 1. */
export function lumps(w, h, cell, salt) {
  const out = new Float32Array(w * h);
  const gw = Math.floor((w - 1) / cell) + 3;
  const top = new Float32Array(gw);
  const bot = new Float32Array(gw);
  const ease = new Float32Array(cell);
  for (let i = 0; i < cell; i++) {
    const t = (i + 0.5) / cell;
    ease[i] = t * t * (3 - 2 * t);
  }
  for (let y = 0; y < h; y++) {
    const gy = Math.floor(y / cell);
    const fy = y - gy * cell;
    if (fy === 0)
      for (let gx = 0; gx < gw; gx++) {
        top[gx] = chance(gx, gy, salt) * 2 - 1;
        bot[gx] = chance(gx, gy + 1, salt) * 2 - 1;
      }
    const ey = ease[fy];
    let i = y * w;
    for (let x = 0, gx = 0; x < w; gx++) {
      const a = top[gx] + (bot[gx] - top[gx]) * ey;
      const b = top[gx + 1] + (bot[gx + 1] - top[gx + 1]) * ey;
      for (let fx = 0; fx < cell && x < w; fx++, x++) out[i++] = a + (b - a) * ease[fx];
    }
  }
  return out;
}
/** The average of `src` over a square of 2r + 1, `times` over: what rounds every corner. Past the map the edge goes on. */
export function blur(src, w, h, r, times = 2) {
  const a = Float32Array.from(src);
  const b = new Float32Array(w * h);
  const n = 2 * r + 1;
  // Only the part of the map it can reach: the box round all that is not 0, and as far again as it spreads.
  let [x0, y0, x1, y1] = [w, h, -1, -1];
  for (let y = 0; y < h; y++) {
    const o = y * w;
    let lo = 0;
    while (lo < w && !a[o + lo]) lo++;
    if (lo === w) continue;
    let hi = w - 1;
    while (!a[o + hi]) hi--;
    if (y0 > y) y0 = y;
    y1 = y;
    x0 = Math.min(x0, lo);
    x1 = Math.max(x1, hi);
  }
  x0 = Math.max(0, x0 - r * times);
  y0 = Math.max(0, y0 - r * times);
  x1 = Math.min(w, x1 + 1 + r * times);
  y1 = Math.min(h, y1 + 1 + r * times);
  for (let t = 0; t < times; t++) {
    for (let y = y0; y < y1; y++) {
      const o = y * w;
      let sum = x0 ? 0 : a[o] * r;
      for (let x = x0; x <= x0 + r; x++) sum += a[o + Math.min(w - 1, x)];
      for (let x = x0; x < x1; x++) {
        b[o + x] = sum / n;
        sum += a[o + Math.min(w - 1, x + r + 1)] - a[o + Math.max(0, x - r)];
      }
    }
    const col = new Float32Array(w);
    if (!y0) for (let x = x0; x < x1; x++) col[x] = b[x] * r;
    for (let y = y0; y <= y0 + r; y++) {
      const o = Math.min(h - 1, y) * w;
      for (let x = x0; x < x1; x++) col[x] += b[o + x];
    }
    for (let y = y0; y < y1; y++) {
      const o = y * w;
      const add = Math.min(h - 1, y + r + 1) * w;
      const sub = Math.max(0, y - r) * w;
      for (let x = x0; x < x1; x++) {
        a[o + x] = col[x] / n;
        col[x] += b[add + x] - b[sub + x];
      }
    }
  }
  return a;
}
/**
 * For every pixel where `inside` is 1: the step (dx, dy) to the nearest pixel where it is 0, up to `far` pixels away
 * (dx = 127 further in). Past the map counts as inside, so nothing grows an edge along the picture's own border.
 */
export function nearest(inside, w, h, far = 24) {
  const dx = new Int8Array(w * h).fill(127);
  const dy = new Int8Array(w * h).fill(127);
  const d2 = new Int32Array(w * h).fill(1 << 20);
  let ring = [];
  for (let i = 0; i < inside.length; i++)
    if (!inside[i]) {
      dx[i] = 0;
      dy[i] = 0;
      d2[i] = 0;
      const x = i % w;
      if ((x > 0 && inside[i - 1]) || (x < w - 1 && inside[i + 1]) || (i >= w && inside[i - w]) || (i < inside.length - w && inside[i + w])) ring.push(i);
    }
  const lim = far * far;
  for (let k = 0; k < far * 2 && ring.length; k++) {
    const next = [];
    for (const i of ring) {
      const x = i % w;
      const y = (i - x) / w;
      for (let oy = -1; oy <= 1; oy++)
        for (let ox = -1; ox <= 1; ox++) {
          if (!ox && !oy) continue;
          const nx = x + ox;
          const ny = y + oy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const j = ny * w + nx;
          if (!inside[j]) continue;
          const vx = dx[i] - ox;
          const vy = dy[i] - oy;
          const d = vx * vx + vy * vy;
          if (d >= d2[j] || d > lim) continue;
          d2[j] = d;
          dx[j] = vx;
          dy[j] = vy;
          next.push(j);
        }
    }
    ring = next;
  }
  return { dx, dy, d2 };
}

// ---- stones, laid by hand ----
/**
 * A floor of stones that nest: a loose lattice of seeded middles (`cw` by `ch` apart), every pixel going to the nearest.
 * `site(i, j)` gives a middle as [x, y, room]: how much more (or less) ground than its neighbours it takes. `bend[x]`
 * pushes a column of the lattice down, so that courses can run in arcs. `sett`: cut stones with four sides instead of
 * broken slabs with five or six. `round`: how round their corners are.
 *
 * Gives for every pixel of `mask` the stone it is in (`of`, a number; -1 off the floor) and what of it shows there (`part`:
 * 1 its face, 0 the joint round it, 2 the gap at a rounded corner); and for each stone its middle (`x`, `y`), how many
 * pixels of its face show (`n`), the one at its top left corner (`lit`, where the light catches it) and the last gap at a
 * corner of it (`gap`, where things grow; -1 if it has none).
 */
export function paving(mask, w, h, { cw, ch, site, bend = null, round = 2, sett = false }) {
  const gw = Math.ceil(w / cw) + 6;
  const gh = Math.ceil(h / ch) + 8;
  const count = gw * gh;
  const x = new Float32Array(count);
  const y = new Float32Array(count);
  const room = new Float32Array(count);
  const known = new Uint8Array(count);
  const of = new Int32Array(w * h).fill(-1);
  const part = new Uint8Array(w * h);
  const find = (i, j) => {
    const k = (j + 4) * gw + i + 3;
    if (!known[k]) {
      known[k] = 1;
      [x[k], y[k], room[k] = 0] = site(i, j);
    }
    return k;
  };
  const near = new Int32Array(15);
  const far = new Float32Array(15);
  const gx = new Float32Array(15); // how fast `far` grows this way and that
  const gy = new Float32Array(15);
  const rr = round * round;
  for (let py = 0; py < h; py++)
    for (let px = 0; px < w; px++) {
      const at = py * w + px;
      if (!mask[at]) continue;
      const i0 = Math.floor(px / cw);
      const j0 = Math.floor((py - (bend ? bend[px] : 0)) / ch);
      let best = 0;
      let n = 0;
      for (let j = j0 - 2; j <= j0 + 2; j++)
        for (let i = i0 - 1; i <= i0 + 1; i++) {
          const k = find(i, j);
          const dx = px + 0.5 - x[k];
          const dy = py + 0.5 - y[k];
          near[n] = k;
          if (sett) {
            // The fourth power instead of the square: what lies nearest this way is nearly a box.
            gx[n] = 4 * dx * dx * dx;
            gy[n] = 4 * dy * dy * dy;
            far[n] = dx * dx * dx * dx + dy * dy * dy * dy - room[k];
          } else {
            gx[n] = 2 * dx;
            gy[n] = 2 * dy;
            far[n] = dx * dx + dy * dy - room[k];
          }
          if (far[n] < far[best]) best = n;
          n++;
        }
      of[at] = near[best];
      // How far the two nearest joints are: where both are close the corner between them is rounded off.
      let a = 99;
      let b = 99;
      for (let q = 0; q < n; q++) {
        if (q === best) continue;
        const dx = gx[q] - gx[best];
        const dy = gy[q] - gy[best];
        const d = (far[q] - far[best]) / (Math.sqrt(dx * dx + dy * dy) + 0.001);
        if (d < a) {
          b = a;
          a = d;
        } else if (d < b) b = d;
      }
      const u = round - a;
      const v = round - b;
      part[at] = u > 0 && v > 0 && u * u + v * v > rr ? 2 : 1;
    }
  const size = new Int32Array(count);
  const lit = new Int32Array(count).fill(-1);
  const gap = new Int32Array(count).fill(-1);
  const first = new Int32Array(count).fill(1 << 30);
  for (let py = 0; py < h; py++)
    for (let px = 0; px < w; px++) {
      const at = py * w + px;
      const me = of[at];
      if (me < 0) continue;
      // One line of joint between two stones, on the upper or the left one's side.
      if (part[at] === 1 && ((px + 1 < w && of[at + 1] >= 0 && of[at + 1] !== me) || (py + 1 < h && of[at + w] >= 0 && of[at + w] !== me))) part[at] = 0;
      if (part[at] === 2) gap[me] = at;
      if (part[at] !== 1) continue;
      size[me]++;
      const corner = py * 3 + px * 2;
      if (corner < first[me]) {
        first[me] = corner;
        lit[me] = at;
      }
    }
  return { of, part, x, y, n: size, lit, gap, count };
}

// ---- the sheet ----
export class Sheet {
  constructor(w, h) {
    this.w = w;
    this.h = h;
    this.c = new Uint8Array(w * h);
  }
  put(x, y, k) {
    if (k && x >= 0 && y >= 0 && x < this.w && y < this.h) this.c[y * this.w + x] = k;
  }
  at(x, y) {
    return x >= 0 && y >= 0 && x < this.w && y < this.h ? this.c[y * this.w + x] : 0;
  }
  rect(x, y, w, h, k) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.put(x + i, y + j, k);
  }
  /** Step a pixel down its ramp. */
  darken(x, y) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = y * this.w + x;
    this.c[i] = DOWN[this.c[i]];
  }
  /** Draw rows of letters, each a colour in `legend`; "." and unknown letters leave what is there. `ok(x, y)`: where it may go. */
  stamp(x, y, rows, legend, flip = false, ok = null) {
    for (let j = 0; j < rows.length; j++) {
      const row = rows[j];
      for (let i = 0; i < row.length; i++) {
        const ch = row[flip ? row.length - 1 - i : i];
        if (ch === "." || (ok && !ok(x + i, y + j))) continue;
        this.put(x + i, y + j, legend[ch]);
      }
    }
  }
  toPix() {
    const p = new Pix(this.w, this.h);
    const d = p.data;
    for (let i = 0, o = 0; i < this.c.length; i++, o += 4) {
      const k = this.c[i];
      if (!k) continue;
      const v = BYTES[k];
      d[o] = v[0];
      d[o + 1] = v[1];
      d[o + 2] = v[2];
      d[o + 3] = 255;
    }
    return p;
  }
}

/** Visit a box once a cell, at a seeded place in each cell: marks that never line up and never crowd. fn(x, y, roll). */
export function scatter(x0, y0, x1, y1, cw, ch, salt, fn) {
  for (let cy = Math.floor(y0 / ch); cy * ch < y1; cy++)
    for (let cx = Math.floor(x0 / cw); cx * cw < x1; cx++) {
      const roll = dice(cx, cy, salt);
      const x = cx * cw + Math.floor(roll() * cw);
      const y = cy * ch + Math.floor(roll() * ch);
      if (x >= x0 && y >= y0 && x < x1 && y < y1) fn(x, y, roll);
    }
}
/**
 * Cut a line into uneven lengths: the piece a coordinate is in, where that piece starts and how long it is. A painter
 * asks for the same piece at every pixel along it, so the last answer for each purpose is kept.
 */
const LAST = [];
export function cut(v, size, jitter, salt, line = 0) {
  const last = LAST[salt];
  if (last && last.line === line && last.size === size && v >= last.from && v < last.from + last.len) return last;
  let i = Math.floor(v / size);
  const start = (n) => n * size + (jitter ? pick(n, line, jitter + 1, salt) : 0);
  if (v < start(i)) i--;
  const from = start(i);
  return (LAST[salt] = { i, from, len: start(i + 1) - from, line, size });
}

// A pixel's direction from a centre, in degrees (0 to the right, 90 down), without an arctangent: a number that grows
// with the angle, looked up in a table made from the kit's whole-number sines.
const turn = (x, y) => {
  const s = Math.abs(x) + Math.abs(y);
  if (!s) return 0;
  const t = y / s;
  return x >= 0 ? (y >= 0 ? t : 4 + t) : 2 - t;
};
const TURNS = Array.from({ length: 361 }, (_, d) => (d === 360 ? 4 : turn(icos(d), isin(d))));
export function angle(x, y) {
  const t = turn(x, y);
  let lo = 0;
  let hi = 360;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (TURNS[mid] <= t) lo = mid;
    else hi = mid;
  }
  return lo + (TURNS[hi] > TURNS[lo] ? (t - TURNS[lo]) / (TURNS[hi] - TURNS[lo]) : 0);
}
