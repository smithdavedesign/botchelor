/**
 * The Docks: what is moored, stacked, hung up and forgotten along the quay, and the crane that minds it all.
 *
 * Every thing here is a small sculpture, and all of them are made the same way. A Toy is a day picture and what shines
 * at night. A shape (ball, turned, pipe, slab, tub, clay) knows which way each of its pixels faces; a paint is six
 * tones, dark to light; one sun, up and to the left, turns the two into a few clean steps. props/hill.mjs borrows the
 * same tools, so the last thing on the hill is made as well as the first one on the quay.
 */
import { M, plan } from "../ground/plan.mjs";
import { LIGHT, P, edge, shade } from "../palette.mjs";
import { Pix, rgba } from "../pix.mjs";

const { abs, ceil, floor, max, min, round, sqrt } = Math;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const inOval = (x, y, cx, cy, rx, ry) => ((x - cx) * (x - cx)) / (rx * rx) + ((y - cy) * (y - cy)) / (ry * ry) <= 1;

// ---- The toy and its paint ----

/** A thing being made: its day picture, and what shines at night. What is drawn later hides the light behind it. */
export class Toy {
  constructor(w, h) {
    this.w = w;
    this.h = h;
    this.day = new Pix(w, h);
    this.lit = new Pix(w, h);
    this.lamps = []; // [x, y, light, reach]: what colours the things beside it
  }
  set(x, y, c) {
    if (c) {
      this.day.set(floor(x), floor(y), c);
      this.lit.clear(floor(x), floor(y));
    }
    return this;
  }
  /** One pixel that shines at night in colour `c`. With `light` and `reach` it also colours what is near it. */
  glow(x, y, c, light = null, reach = 0) {
    this.lit.clear(floor(x), floor(y));
    this.lit.set(floor(x), floor(y), c);
    if (light) this.lamps.push([floor(x), floor(y), light, reach]);
    return this;
  }
  rect(x, y, w, h, c) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c);
    return this;
  }
  hline(x, y, w, c) {
    return this.rect(x, y, w, 1, c);
  }
  vline(x, y, h, c) {
    return this.rect(x, y, 1, h, c);
  }
  line(x0, y0, x1, y1, c) {
    Pix.prototype.line.call(this, round(x0), round(y0), round(x1), round(y1), c);
    return this;
  }
  /** ASCII art: `legend` gives a letter its colour, or [by day, at night] when it shines. */
  stamp(x, y, rows, legend, { flip = false } = {}) {
    rows.forEach((row, j) =>
      [...row].forEach((ch, i) => {
        const c = legend[ch];
        if (!c) return;
        const px = x + (flip ? row.length - 1 - i : i);
        if (Array.isArray(c)) this.set(px, y + j, c[0]).glow(px, y + j, c[1]);
        else this.set(px, y + j, c);
      }),
    );
    return this;
  }
  get(x, y) {
    return this.day.get(x, y);
  }
  solid(x, y) {
    return this.day.opaque(x, y);
  }
}

const six = (...names) => names.map((n) => P[n]);
/** Paints and stuffs: deep shade, shade, the colour itself, light, bright, gloss. */
export const PAINT = {
  pink: six("wine", "berry", "pink", "pinkL", "pinkP", "white"),
  berry: six("plum1", "wine", "berry", "pink", "pinkL", "pinkP"),
  plum: six("ink", "plum1", "plum2", "plum3", "plum4", "pinkP"),
  mauve: six("plum1", "plum2", "plum3", "plum4", "pinkP", "white"),
  lilac: six("plum1", "violet", "lilac", "lilacP", "white", "white"),
  yellow: six("s3", "honey", "yellow", "sand3", "white", "white"),
  gold: six("s1", "s3", "honey", "yellow", "sand3", "white"),
  terra: six("wine", "terra1", "terra2", "terra3", "s7", "cream"),
  cream: six("stone1", "stone2", "stone3", "cream", "white", "white"),
  white: six("stone0", "stone2", "cream", "white", "white", "white"),
  aqua: six("navy", "sea1", "sea2", "sea3", "sea4", "white"),
  blue: six("ink", "navy", "blue", "blueL", "lilacP", "white"),
  iron: six("ink", "coal", "slate1", "slate2", "slate3", "slate4"),
  steel: six("slate1", "slate2", "slate3", "slate4", "white", "white"),
  chrome: six("slate1", "slate3", "slate4", "white", "white", "white"),
  timber: six("s0", "s1", "s2", "s3", "s4", "s5"),
  pine: six("s1", "s2", "s3", "s4", "s5", "s7"),
  leaf: six("leaf0", "leaf1", "leaf2", "leaf3", "leaf4", "leaf4"),
  orange: six("wine", "terra2", "orange", "yellow", "sand3", "white"),
  rubber: six("ink", "ink", "coal", "slate1", "slate2", "slate3"),
};
/** The same paint, `n` tones darker. */
const darker = (paint, n = 1) => paint.map((_, i) => paint[clamp(i - n, 0, 5)]);

// ---- Shapes ----

/** How much sun a surface gets that faces (nx, ny), each -1 to 1; what is left over faces us. */
const sun = (nx, ny) => -0.5 * nx - 0.62 * ny + 0.604 * sqrt(max(0, 1 - nx * nx - ny * ny));
const STEPS = [-0.28, 0.14, 0.7, 0.93];

/**
 * Shade any shape: `at(x, y)` is asked about the middle of every pixel in the box and answers null or [nx, ny, u, v]:
 * which way the surface faces there, and where on it that is. `paint` is six tones, or a function (u, v, tone) that
 * gives six tones or a colour.
 */
export function shape(t, x0, y0, w, h, at, paint, { steps = STEPS, bounce = true } = {}) {
  x0 = floor(x0);
  y0 = floor(y0);
  w = ceil(w) + 1;
  h = ceil(h) + 1;
  const tone = new Int8Array(w * h).fill(-1);
  const where = new Array(w * h);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const s = at(x0 + i + 0.5, y0 + j + 0.5);
      if (!s) continue;
      const l = sun(s[0], s[1]);
      let k = 0;
      while (k < 4 && l > steps[k]) k++;
      // the ground throws some light back: the far rim of a round thing is never the darkest part of it
      if (bounce && k === 0 && s[0] * 0.5 + s[1] * 0.62 > 0.74) k = 1;
      tone[j * w + i] = k;
      where[j * w + i] = s;
    }
  // a pixel alone in its tone joins its neighbours: the smallest mark is two pixels
  for (let pass = 0; pass < 2; pass++)
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const k = j * w + i;
        if (tone[k] < 0) continue;
        const near = [i > 0 ? tone[k - 1] : -1, i < w - 1 ? tone[k + 1] : -1, j > 0 ? tone[k - w] : -1, j < h - 1 ? tone[k + w] : -1].filter((n) => n >= 0);
        if (near.length && !near.includes(tone[k])) tone[k] = near[0];
      }
  for (let k = 0; k < tone.length; k++) {
    if (tone[k] < 0) continue;
    const [, , u = 0, v = 0] = where[k];
    let c = paint;
    if (typeof c === "function") c = c(u, v, tone[k]);
    t.set(x0 + (k % w), y0 + floor(k / w), Array.isArray(c) ? c[tone[k]] : c);
  }
  return t;
}

/** A ball, or an egg with `ry`. `shine` puts a curved stroke of light near its top left. */
export function ball(t, cx, cy, r, paint, { ry = r, shine = true, steps } = {}) {
  shape(t, cx - r, cy - ry, r * 2, ry * 2, (x, y) => {
    const [u, v] = [(x - cx) / r, (y - cy) / ry];
    return u * u + v * v <= 1 ? [u, v, u * r, v * ry] : null;
  }, paint, { steps });
  if (shine) gloss(t, cx, cy, r, ry, typeof paint === "function" ? P.white : paint[5]);
  return t;
}
/** The highlight of something round and shiny: a short curved stroke, up and to the left. */
function gloss(t, cx, cy, rx, ry = rx, c = P.white, { from = 0.5, to = 0.78, wide = 0.86 } = {}) {
  for (let y = floor(cy - ry); y <= cy; y++)
    for (let x = floor(cx - rx); x <= cx + rx * 0.3; x++) {
      const [u, v] = [(x + 0.5 - cx) / rx, (y + 0.5 - cy) / ry];
      const r = sqrt(u * u + v * v) || 1;
      if (t.solid(x, y) && r > from && r < to && (u * -0.66 + v * -0.75) / r > wide) t.set(x, y, c);
    }
  return t;
}

/** A smooth line through [a, b] points sorted by a: the b at any a. For the side of a vase, the sheer of a hull. */
function curve(points) {
  const n = points.length - 1;
  return (a) => {
    if (a <= points[0][0]) return points[0][1];
    if (a >= points[n][0]) return points[n][1];
    let i = 0;
    while (points[i + 1][0] < a) i++;
    const [[a0, b0], [a1, b1]] = [points[i], points[i + 1]];
    const d = a1 - a0;
    const s = (a - a0) / d;
    const before = i ? (b1 - points[i - 1][1]) / (a1 - points[i - 1][0]) : (b1 - b0) / d;
    const after = i + 2 <= n ? (points[i + 2][1] - b0) / (points[i + 2][0] - a0) : (b1 - b0) / d;
    return (1 + 2 * s) * (1 - s) * (1 - s) * b0 + s * (1 - s) * (1 - s) * d * before + s * s * (3 - 2 * s) * b1 + s * s * (s - 1) * d * after;
  };
}

/** We look down at the town: a round thing's rim is an ellipse this much flatter than it is wide. */
const TILT = 0.36;
/**
 * Anything turned on a wheel: a post, a drum, a bell, a lampshade. `profile` is [row, radius] from the top down, its
 * first row at `y`; its top is closed with a lit lid unless `lid` is false.
 */
export function turned(t, cx, y, profile, paint, { tilt = TILT, lid = true, steps } = {}) {
  const last = profile[profile.length - 1][0];
  const side = curve(profile);
  const R = max(...profile.map((p) => p[1]));
  return shape(t, cx - R - 1, y - R * tilt - 1, R * 2 + 2, last + R * tilt * 2 + 2, (px, py) => {
    // it is a stack of rings: the highest one that covers this pixel is the one we see
    for (let q = 0; q <= last; q += 0.5) {
      const r = max(0.5, side(q));
      const [u, v] = [(px - cx) / r, (py - y - q) / (r * tilt)];
      if (u * u + v * v > 1) continue;
      if (q < 0.5) return lid ? [0, -0.8, u * r, -1] : [u * 0.9, 0.5, u * r, -1];
      const slope = (side(min(last, q + 0.75)) - side(max(0, q - 0.75))) / 1.5;
      const c = 1 / sqrt(1 + slope * slope);
      return [u * c, v * c * tilt - slope * c * 0.94, u * r, q];
    }
    return null;
  }, paint, { steps });
}

/** A path with its corners rounded off: eight points for every one given. */
function bend(path) {
  const out = [];
  for (let i = 0; i + 1 < path.length; i++) {
    const [a, b, c, d] = [path[max(0, i - 1)], path[i], path[i + 1], path[min(path.length - 1, i + 2)]];
    for (let k = 0; k < 8; k++) {
      const s = k / 8;
      const f = (p, q, r, o) => 0.5 * (2 * q + (r - p) * s + (2 * p - 5 * q + 4 * r - o) * s * s + (3 * q - p - 3 * r + o) * s * s * s);
      out.push([f(a[0], b[0], c[0], d[0]), f(a[1], b[1], c[1], d[1])]);
    }
  }
  return [...out, path[path.length - 1]];
}
/** A round bar along a path: an arm, a hook, a hose. `r` is its radius, or a function of how far along it is (0 to 1). */
export function pipe(t, path, r, paint, { soft = true, steps } = {}) {
  const pts = soft && path.length > 2 ? bend(path) : path;
  const radius = typeof r === "function" ? r : () => r;
  const len = [0];
  for (let i = 1; i < pts.length; i++) {
    const [dx, dy] = [pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]];
    len.push(len[i - 1] + sqrt(dx * dx + dy * dy));
  }
  const all = len[len.length - 1] || 1;
  const R = max(radius(0), radius(0.25), radius(0.5), radius(0.75), radius(1)) + 1;
  const [xs, ys] = [pts.map((p) => p[0]), pts.map((p) => p[1])];
  const [x0, y0] = [min(...xs) - R, min(...ys) - R];
  return shape(t, x0, y0, max(...xs) + R - x0, max(...ys) + R - y0, (x, y) => {
    let best = null;
    for (let i = 0; i + 1 < pts.length; i++) {
      const [ax, ay] = pts[i];
      const [bx, by] = [pts[i + 1][0] - ax, pts[i + 1][1] - ay];
      const l2 = bx * bx + by * by;
      if (!l2) continue;
      const k = clamp(((x - ax) * bx + (y - ay) * by) / l2, 0, 1);
      const [dx, dy] = [x - ax - bx * k, y - ay - by * k];
      const along = (len[i] + (len[i + 1] - len[i]) * k) / all;
      const rr = radius(along);
      const d = sqrt(dx * dx + dy * dy) / rr;
      if (d <= 1 && (!best || d < best[4])) best = [dx / rr, dy / rr, (dx * by - dy * bx) / sqrt(l2), along * all, d];
    }
    return best;
  }, paint, { steps });
}

/** How far inside a rounded box a point is, and which way its nearest edge lies. */
function inRound(x, y, w, h, r) {
  const qx = max(r - x, x - (w - r));
  const qy = max(r - y, y - (h - r));
  const sx = x < w / 2 ? -1 : 1;
  const sy = y < h / 2 ? -1 : 1;
  if (qx > 0 && qy > 0) {
    const l = sqrt(qx * qx + qy * qy) || 1;
    return [r - l, (sx * qx) / l, (sy * qy) / l];
  }
  return qx > qy ? [r - qx, sx, 0] : [r - qy, 0, sy];
}
/** A padded slab facing us: flat in the middle, its edges rolled over `puff` pixels, its corners `r` round. */
export function slab(t, x, y, w, h, paint, { r = 4, puff = 3, steps } = {}) {
  return shape(t, x, y, w, h, (px, py) => {
    const [d, nx, ny] = inRound(px - x, py - y, w, h, r);
    if (d < 0 || px < x || py < y || px > x + w || py > y + h) return null;
    const k = d >= puff ? 0 : 0.96 * (1 - d / puff);
    return [nx * k, ny * k, px - x, py - y];
  }, paint, { steps });
}
/**
 * A box with rounded corners seen from above and in front: a lid `d` deep over a front `h` tall. Its left corner turns
 * to the sun and its right one away, and where the lid turns down there is a line of light.
 */
export function tub(t, x, y, w, d, h, paint, { r = 3, lid = paint, rim = true } = {}) {
  const round_ = (i) => {
    const k = max(0, r - i, i - (w - r));
    return k > 0 ? r - sqrt(max(0, r * r - k * k)) : 0;
  };
  const front = (i) => d - round_(i) * 0.8;
  shape(t, x, y, w, d + h, (px, py) => {
    const [i, j] = [px - x, py - y];
    if (i < 0 || i > w || j < round_(i) * min(1, d / r) || j > d + h - round_(i) * 0.5) return null;
    return j <= front(i) ? [0, -0.82, i, j] : null;
  }, lid, { bounce: false });
  shape(t, x, y, w, d + h, (px, py) => {
    const [i, j] = [px - x, py - y];
    if (i < 0 || i > w || j <= front(i) || j > d + h - round_(i) * 0.5) return null;
    const nx = i < r ? -(1 - i / r) : i > w - r ? 1 - (w - i) / r : 0;
    return [nx * 0.92, j > d + h - 1.5 ? 0.7 : 0.08, i, j - d];
  }, paint, { bounce: false });
  if (rim && Array.isArray(lid)) for (let i = 0; i < w; i++) if (i + 0.5 > 1 && i + 0.5 < w - 1) t.set(x + i, y + ceil(front(i + 0.5)) - 1, lid[4]);
  return t;
}

/** A flat shape pressed out of clay: its edges roll over `puff` pixels and its middle swells. `rows` is ASCII art. */
export function clay(t, x, y, rows, paint, { puff = 4, legend = null, steps } = {}) {
  const [W, H] = [max(...rows.map((r) => r.length)), rows.length];
  const is = (i, j) => (rows[j]?.[i] ?? ".") !== ".";
  const R = ceil(puff);
  const at = (i, j) => (j + 1) * (W + 2) + i + 1;
  let z = new Float64Array((W + 2) * (H + 2));
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      if (!is(i, j)) continue;
      let d = puff * puff;
      for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) if (a * a + b * b < d && !is(i + a, j + b)) d = a * a + b * b;
      const k = 1 - (sqrt(d) - 0.5) / puff;
      z[at(i, j)] = puff * sqrt(max(0, 1 - k * k));
    }
  for (let pass = 0; pass < 2; pass++) {
    const s = z.slice();
    for (let j = 0; j < H; j++)
      for (let i = 0; i < W; i++) {
        if (!is(i, j)) continue;
        let sum = 0;
        for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) sum += z[at(i + a, j + b)] * (a && b ? 1 : a || b ? 2 : 4);
        s[at(i, j)] = sum / 16;
      }
    z = s;
  }
  return shape(t, x, y, W, H, (px, py) => {
    const [i, j] = [floor(px - x), floor(py - y)];
    if (i < 0 || j < 0 || i >= W || j >= H || !is(i, j)) return null;
    const gx = (z[at(i + 1, j)] - z[at(i - 1, j)]) / 2;
    const gy = (z[at(i, j + 1)] - z[at(i, j - 1)]) / 2;
    const n = sqrt(1 + gx * gx + gy * gy);
    return [-gx / n, -gy / n, i, j];
  }, legend ? (u, v) => legend[rows[v][u]] ?? paint : paint, { steps });
}

// ---- Putting one thing on another, and finishing ----

const NEAR = [[0, -1], [1, 0], [0, 1], [-1, 0], [1, -1], [1, 1], [-1, 1], [-1, -1]];
const LINES = new Set(Object.values(P).map(edge));
/** A line that changes colour for a single pixel is speckle: that pixel takes after the line beside it. */
function mend(pix) {
  const line = (x, y) => LINES.has(pix.get(x, y));
  for (let y = 0; y < pix.h; y++)
    for (let x = 0; x < pix.w; x++) {
      const c = line(x, y) && pix.get(x, y);
      if (!c || NEAR.some(([a, b]) => pix.get(x + a, y + b) === c)) continue;
      const by = NEAR.find(([a, b]) => line(x + a, y + b));
      if (by) pix.set(x, y, pix.get(x + by[0], y + by[1]));
    }
  return pix;
}

/**
 * Make a small toy and stand it at x, y: `draw(toy)` gets an empty one, w by h. Its shadow falls on what is there
 * (`cast`: right and down, or null), and a line in a dark of its own colour parts it from what is behind.
 */
export function add(t, x, y, w, h, draw, { cast = [2, 2], line = true } = {}) {
  const one = new Toy(w, h);
  draw(one);
  if (cast)
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        if (!one.solid(i, j) || one.solid(i + cast[0], j + cast[1])) continue;
        const c = t.get(x + i + cast[0], y + j + cast[1]);
        if (c) t.day.set(x + i + cast[0], y + j + cast[1], shade(c));
      }
  if (line) {
    const rim = new Pix(w + 2, h + 2);
    for (let j = -1; j <= h; j++)
      for (let i = -1; i <= w; i++) {
        if (one.solid(i, j)) continue;
        const by = NEAR.slice(0, 4).find(([a, b]) => one.solid(i + a, j + b));
        if (by) rim.set(i + 1, j + 1, edge(one.get(i + by[0], j + by[1])));
      }
    mend(rim);
    for (let j = -1; j <= h; j++) for (let i = -1; i <= w; i++) if (t.solid(x + i, y + j)) t.set(x + i, y + j, rim.get(i + 1, j + 1));
  }
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      t.set(x + i, y + j, one.get(i, j));
      const l = one.lit.get(i, j);
      if (l) t.glow(x + i, y + j, l);
    }
  for (const [a, b, ...how] of one.lamps) t.lamps.push([x + a, y + b, ...how]);
  return t;
}

/** A lamp's glass, switched on: hot in the middle, its own colour at the rim. `test` says which pixels are glass. */
export function lampOn(t, cx, cy, r, light, { reach = 4, ry = r, test = () => true } = {}) {
  const { core, hot } = LIGHT[light];
  for (let y = floor(cy - ry); y <= cy + ry; y++)
    for (let x = floor(cx - r); x <= cx + r; x++) {
      const [u, v] = [(x + 0.5 - cx) / r, (y + 0.5 - cy) / ry];
      const d = u * u + v * v;
      if (d <= 1 && t.solid(x, y) && test(x, y)) t.glow(x, y, d < 0.45 ? hot : core, light, reach);
    }
  return t;
}

// What each light makes of white: close by, further out, at the edge of its reach.
const FALL = {
  window: ["#ffecbe", "#f0a982", "#a67aa6"],
  amber: ["#ffe4a6", "#ee9b74", "#a5729c"],
  pink: ["#ffa5cf", "#d973b8", "#9368b4"],
  cyan: ["#a4fff8", "#66bfe0", "#658acb"],
};
const NIGHT = [...Object.values(P), ...Object.values(LIGHT).flatMap((l) => [l.core, l.hot])].map((c) => [c, ...rgba(c)]);
const seen = new Map();
/** A day colour in the light of a lamp, as the nearest colour the town already has: `step` 0 is close to it, 2 far. */
function litBy(c, light, step = 0) {
  const key = c + light + step;
  if (!seen.has(key)) {
    const [a, b] = [rgba(c), rgba(FALL[light][step])];
    const haze = [0.13, 0.07, 0.03][step]; // even a black wall shows the light in front of it
    const [r, g, l] = [0, 1, 2].map((i) => ((a[i] / 255) * (1 - haze) + haze) * b[i]);
    let best = null;
    let least = Infinity;
    for (const [name, R, G, B] of NIGHT) {
      const m = (r + R) / 2;
      const d = (2 + m / 256) * (r - R) * (r - R) + 4 * (g - G) * (g - G) + (2 + (255 - m) / 256) * (l - B) * (l - B);
      if (d < least) [least, best] = [d, name];
    }
    seen.set(key, best);
  }
  return seen.get(key);
}

/** Whoever is in a lit room is lit by it: everything in the box that does not shine itself, `step` 0 bright to 2 dim. */
export function indoors(t, x, y, w, h, light = "window", step = 0) {
  for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (t.solid(i, j) && !t.lit.opaque(i, j)) t.glow(i, j, litBy(t.get(i, j), light, step));
  return t;
}

/**
 * Candlelight: whatever is drawn so far and stands in the box takes the light of cx, cy, less of it the further away.
 * `on` says which colours it falls on.
 */
function candlelight(t, cx, cy, reach, [x0, y0, x1, y1], light = "window", on = () => true) {
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      const d = sqrt((x - cx) * (x - cx) + (y - cy) * (y - cy)) / reach;
      if (d < 1 && t.solid(x, y) && !t.lit.opaque(x, y) && on(t.get(x, y))) t.glow(x, y, litBy(t.get(x, y), light, d < 0.4 ? 0 : d < 0.72 ? 1 : 2));
    }
}

/** The shadow a thing throws on the ground it stands on: in last, behind everything. `c` is a colour, or picks one. */
export function ground(pix, test, c) {
  for (let y = 0; y < pix.h; y++) for (let x = 0; x < pix.w; x++) if (!pix.opaque(x, y) && test(x + 0.5, y + 0.5)) pix.set(x, y, typeof c === "function" ? c(x, y) : c);
  return pix;
}

/** A shadow's colour on each ground: the next one down from what lies there. */
const SHADOW = { [M.grass]: P.g2, [M.road]: P.road0, [M.cobble]: P.road0, [M.pave]: P.stone2, [M.flag]: P.stone1, [M.path]: P.sand1, [M.board]: P.s4, [M.sand]: P.sand1, [M.yard]: P.road0, [M.shingle]: P.stone1 };
/**
 * The colour of a thing's shadow, wherever the map puts it: `underfoot(world)(name, left)` answers for every column of
 * its picture, whose own ground begins `left` pixels in.
 */
export function underfoot(world) {
  const lie = world?.grid ? plan(world) : null;
  return (name, left = 12) => {
    const at = lie && world.things.find((t) => t.name === name);
    return (x) => (at && SHADOW[lie.ground(at.tx + clamp(floor((x - left) / 16), 0, at.w - 1), at.ty + at.h - 1)]) || P.s4;
  };
}

/** The finished thing: every part outlined in a dark of its own colour, and its lamps shining on what is beside them. */
export function finish(t) {
  mend(t.day.outline((x, y, c) => edge(c)));
  const best = new Map();
  for (const [lx, ly, light, reach] of t.lamps) {
    if (!t.lit.opaque(lx, ly)) continue; // something stands in front of it
    for (let dy = -reach; dy <= reach; dy++)
      for (let dx = -reach; dx <= reach; dx++) {
        const [x, y] = [lx + dx, ly + dy];
        if (!t.day.inside(x, y) || t.lit.opaque(x, y)) continue;
        const k = 1 - sqrt(dx * dx + dy * dy) / (reach + 0.6);
        if (k > 0 && k > (best.get(y * t.w + x)?.[0] ?? 0)) best.set(y * t.w + x, [k, light]);
      }
  }
  for (const [at, [k, light]] of best) {
    const [x, y] = [at % t.w, floor(at / t.w)];
    const c = t.day.get(x, y);
    if (c) t.lit.set(x, y, litBy(c, light, k > 0.66 ? 0 : k > 0.33 ? 1 : 2));
    else if (k > 0.75) t.lit.set(x, y, LIGHT[light].halo);
  }
  return t;
}
/** A finished thing as a sprite on `w` by `h` tiles: its bottom edge is the footprint's; `left` is how far it hangs over. */
export const standing = (name, t, w, h, { left = (t.w - w * 16) >> 1, lights = false, ...more } = {}) => ({ name, pix: t.day, anchor: [left, t.h - h * 16], ...(lights ? { lights: t.lit } : {}), ...more });

// ---- The crane ----

/** Yellow and plum on a slant: mind your head. */
const hazard = (u, v) => ((((floor(u) + floor(v)) % 8) + 8) % 8 < 4 ? PAINT.yellow : PAINT.plum);

const WALRUS = [
  "....hhhhh....",
  "...hHHhhhp...",
  "..hHhhhhhhp..",
  "..pppppppppp.",
  ".bbBBBBBBbbd.",
  ".bBBkBBBkBbd.",
  ".bBBkBBBkBbd.",
  ".bBBBnnnBBbd.",
  ".bwwwwnwwwwd.",
  ".wwwwwwwwwws.",
  ".swwsssswwss.",
  "bbsWbbbbWsbdd",
  "bBbWbbbbWbbbd",
  "BBbWbbbbWbbbb",
  "BBbbbbbbbbbbb",
];

/** A crane, the other kind: one leg up, and eyes only for the big yellow one. */
const BIRD = [
  "....rrr.......",
  "...wrrww......",
  "yyywkwww......",
  ".hhkkwww......",
  ".....kww......",
  ".....kk.......",
  ".....kk.......",
  "....kkk.......",
  "....kkw.......",
  "....kwwwww....",
  "....wwwwwwww..",
  "....wwwwwwwwkK",
  ".....wwwwwwkkK",
  ".....swwwwskkk",
  "......sssss.kk",
  ".......l.l....",
  ".......l.ll...",
  ".......l..l...",
  ".......lll....",
  ".......l......",
  ".......l......",
  ".......l......",
  "......ll......",
];
const LUNCH = [
  "...tttt.....t",
  ".tTTTTTTt..tT",
  "TwkTTsTsTTtT.",
  "TwwTsTsTsTTT.",
  ".pTTTTTTToTT.",
  "...oooo...oTT",
];
/** The machine's beak, a little open: the rope comes out of it. */
const BEAK = [
  ".........yyyyy",
  ".....yyyyYYooo",
  "..yyyYYoooooo.",
  ".yYoooooooooo.",
  "yooooottttttt.",
  "ootttkkkkkkkk.",
  ".tkkkkyooooo..",
  ".....yotttt...",
  "......tt......",
];
const PULLEY = [
  "..PPPPP..",
  ".PwwcccP.",
  "PwwcccccP",
  "PwcKKKcsP",
  "PccKkKcsP",
  "PccKKKssP",
  "PcccccssP",
  ".PccsssP.",
  "..PPPPP..",
];
const HINGE = [
  "..LLLL..",
  ".LLpppp.",
  "LLpYyppd",
  "LpYyyhpd",
  "LpyyhhpD",
  "pppyhpdD",
  ".ppddDD.",
  "..dDDD..",
];
const GERANIUM = [
  "..pP..pp..qp..",
  ".pPpqpPpqpPpq.",
  ".ppqgppqgppqG.",
  "gGqgGgqGgGqgGg",
  ".gGggGGggGGgG.",
];

/** The baker from the pretzel van: it is his day off, and nobody has told the hat. */
const BAKER = ["..kw...kw..", "..kk...kk..", "..kk...kk..", ".pp.kkk.pp.", "....krk....", ".....k....."];
const HIS_HAT = [".wwwww.", "wwwwwcc", "wwwwwcc", "ppppppq"];
const CORNET = [".Ppp.", "PPppq", "Ppppq", "yhhhs", ".yhs.", ".yhs.", "..h.."];

/** A fat steel hook, and who took hold of it on Tuesday and has not stopped smiling. 29 by 45. */
function hooked(t) {
  const skin = six("plum1", "violet", "lilac", "lilac", "lilacP", "white");
  const arm = (path, r = 2.2) => add(t, 0, 0, t.w, t.h, (l) => pipe(l, path, (k) => r - k * (r - 1), skin), { cast: null });
  t.rect(13, 0, 2, 4, P.plum3).vline(14, 0, 4, P.plum1);
  add(t, 0, 0, t.w, t.h, (l) => {
    pipe(l, [[14, 8], [15.4, 10.4], [20.6, 12.6], [21.6, 17.6], [17, 22], [10.6, 21.4], [6.6, 17.4], [6.4, 13]], (k) => (k < 0.7 ? 2.6 : 2.6 - (k - 0.7) * 6), PAINT.steel);
    ball(l, 14, 6.4, 3.6, PAINT.plum, { ry: 2.9, shine: false }).hline(11, 6, 7, P.yellow);
  }, { cast: null });
  // the arms that dangle, the one that waves to the quay, the one with his lunch, the head, and the arm that holds on
  arm([[10, 37], [8, 40], [4.6, 40.6], [4, 38.2]]);
  arm([[17, 37], [19, 40], [22.6, 40.4], [23, 38]]);
  arm([[14, 37], [13.4, 39.6], [15.4, 41.4]], 2);
  arm([[8, 35], [2.4, 35.4], [1.8, 30.4], [4.4, 28.4]]);
  add(t, 23, 22, 5, 7, (l) => l.stamp(0, 0, CORNET, { P: P.pinkP, p: P.pinkL, q: P.pink, y: P.yellow, h: P.honey, s: P.s3 }), { cast: null });
  arm([[19, 35.4], [23.6, 36], [26, 33.4], [25.4, 29.6]]);
  add(t, 5, 27, 18, 15, (l) => ball(l, 8.5, 6.4, 7.7, skin, { ry: 6.2, shine: false }), { cast: null });
  arm([[17.4, 30], [17.8, 25], [16, 20], [12.6, 17], [10.4, 18.8]], 2.1);
  t.stamp(8, 31, BAKER, { w: P.white, p: P.pinkL, k: P.ink, r: P.pink });
  add(t, 7, 24, 7, 4, (l) => l.stamp(0, 0, HIS_HAT, { w: P.white, c: P.stone3, p: P.pinkL, q: P.pink }), { cast: null });
}

/**
 * The crane's arm: two chords and a stair of braces between them, at 45 degrees from its tip at x0, y0: `n` steps of
 * `step` pixels, striped like seaside rock, one stripe to a step.
 */
function lattice(t, x0, y0, n, step) {
  const stripe = (k) => (k % 2 ? PAINT.pink : PAINT.cream);
  for (let k = 0; k < n; k++) {
    const [x, y, c] = [x0 + k * step, y0 + k * step, stripe(k)];
    t.rect(x - 5, y, step + 1, 2, c[2]).hline(x - 5, y, step + 1, c[3]);
    t.rect(x + step - 6, y, 2, step, c[1]);
  }
  for (let d = 0; d < n * step; d++) {
    const c = stripe(floor(d / step));
    const [x, y] = [x0 + d, y0 + d];
    t.set(x + 5, y, c[2]).set(x + 6, y, c[3]).set(x + 7, y, c[4]).set(x + 8, y, c[4]);
    t.set(x - 9, y, c[3]).set(x - 8, y, c[2]).set(x - 7, y, c[2]).set(x - 6, y, c[1]);
  }
  return t;
}

/** The harbour crane. Its driver is a walrus, its catch is an octopus, and a real crane on its mast is in love with it. */
function crane(dark) {
  const t = new Toy(72, 120);
  // the far pair of legs, in the shade of the table they carry
  for (const x of [19, 41]) add(t, x, 90, 8, 12, (l) => tub(l, 0, 0, 8, 2, 10, darker(PAINT.plum), { r: 2 }), { cast: null });
  // the near pair, each in a fat boot
  for (const x of [12, 45])
    add(t, x, 92, 12, 21, (l) => {
      slab(l, 2, 0, 8, 17, PAINT.mauve, { r: 2, puff: 2.5 });
      tub(l, 0, 13, 12, 3, 5, PAINT.plum, { r: 2 });
      l.hline(2, 10, 8, P.honey).hline(2, 9, 8, P.yellow);
    });
  // the table: plum iron with a hazard-striped edge, the driver's lunch on one end, the turntable on the other
  add(t, 10, 74, 49, 23, (l) => tub(l, 0, 0, 49, 13, 9, hazard, { r: 4, lid: PAINT.mauve }));
  add(t, 23, 75, 38, 14, (l) => turned(l, 19, 6, [[0, 15], [4, 15.5]], PAINT.iron));
  add(t, 10, 73, 14, 14, (l) => {
    slab(l, 1, 5, 10, 8, PAINT.steel, { r: 2, puff: 2 });
    l.hline(1, 5, 11, P.white).hline(1, 6, 11, P.slate1).hline(3, 10, 7, P.slate2);
    add(l, 0, 0, 13, 6, (f) => f.stamp(0, 0, LUNCH, { t: P.sea4, T: P.sea3, s: P.sea2, o: P.sea2, w: P.white, k: P.ink, p: P.pinkL }), { cast: [0, 1] });
  });
  // the mast
  add(t, 61, 24, 9, 25, (l) => {
    slab(l, 2, 0, 5, 25, PAINT.plum, { r: 1, puff: 2 });
    l.hline(1, 0, 7, P.yellow).hline(1, 1, 7, P.honey).hline(1, 2, 7, P.s3);
  }, { cast: null });
  // the machine house: one big yellow toaster
  add(t, 30, 42, 41, 39, (l) => {
    tub(l, 0, 0, 40, 11, 27, PAINT.yellow, { r: 7 });
    for (const y of [19, 23, 27]) l.rect(24, y, 10, 2, P.s2).hline(24, y + 2, 10, P.sand3);
  });
  // the arm, on its hinge
  add(t, 0, 0, 72, 58, (l) => lattice(l, 25, 12, 4, 9), { cast: [1, 3] });
  add(t, 52, 43, 9, 9, (l) => l.stamp(0, 0, HINGE, { L: P.plum4, p: P.plum2, d: P.plum1, D: P.plum1, Y: P.sand3, y: P.yellow, h: P.honey }), { cast: [1, 1] });
  add(t, 0, 12, 29, 45, hooked, { cast: null });
  // its head: a red crown that is a lamp, a pulley for an eye, and a beak for the rope
  add(t, 18, 0, 12, 9, (l) => {
    ball(l, 5.5, 5, 4.4, PAINT.pink, { shine: false });
    l.stamp(2, 2, [".w", "w."], { w: P.pinkP }).rect(0, 6, 11, 2, P.plum2).hline(0, 6, 11, P.plum3);
  }, { cast: null });
  lampOn(t, 23.5, 4, 4, "pink", { reach: 7, test: (x, y) => y < 6 && y > 0 });
  add(t, 5, 8, 14, 9, (l) => l.stamp(0, 0, BEAK, { Y: P.sand3, y: P.yellow, o: P.orange, t: P.terra2, k: P.plum1 }), { cast: null });
  add(t, 15, 7, 17, 13, (l) => {
    slab(l, 0, 0, 16, 12, PAINT.yellow, { r: 5, puff: 2.5 });
    l.stamp(2, 1, PULLEY, { P: P.plum2, c: P.cream, w: P.white, s: P.stone3, K: P.plum1, k: P.plum3 });
  });
  // the cab, and somebody's geraniums
  add(t, 26, 52, 26, 28, (l) => {
    slab(l, 0, 2, 24, 25, PAINT.pink, { r: 6, puff: 3 });
    for (let y = 5; y < 22; y++)
      for (let x = 3; x < 21; x++) {
        const [d] = inRound(x - 3 + 0.5, y - 5 + 0.5, 18, 17, 4);
        if (d < 0) continue;
        l.set(x, y, x + y < 14 ? P.sea4 : x + y < 21 ? P.sea3 : P.sea2).glow(x, y, x + y < 18 ? LIGHT.window.hot : LIGHT.window.core, "window", 3);
      }
    l.rect(3, 20, 18, 2, P.plum2).hline(3, 20, 18, P.plum3);
    l.stamp(5, 6, WALRUS, { h: P.white, H: P.white, p: P.blue, b: P.plum3, B: P.plum4, d: P.plum2, k: P.ink, n: P.plum1, w: P.cream, s: P.stone3, W: P.white });
    for (const [x, c, d] of [[4, P.yellow, P.honey], [18, P.pinkL, P.pink]]) l.rect(x, 16, 2, 2, c).set(x + 1, 17, d).vline(x, 18, 3, P.slate4);
    indoors(l, 3, 5, 18, 17);
    tub(l, 0, 0, 24, 3, 2, PAINT.berry, { r: 2 });
  });
  add(t, 28, 44, 16, 9, (l) => {
    l.rect(1, 5, 12, 3, P.terra2).hline(1, 5, 12, P.terra3).vline(12, 5, 3, P.terra1);
    l.stamp(0, 0, GERANIUM, { p: P.pink, P: P.pinkL, q: P.berry, g: P.leaf2, G: P.leaf3 });
  });
  add(t, 53, 2, 18, 23, (l) => l.stamp(0, 1, [".P.", "PyPg", ".P..g"], { P: P.pinkL, y: P.yellow, g: P.leaf2 }).stamp(4, 0, BIRD, { w: P.white, s: P.stone3, k: P.plum1, K: P.ink, r: P.pink, y: P.yellow, h: P.honey, l: P.slate2 }), { cast: null });
  finish(t);
  // the stay from the mast to the head, thin enough to need no line of its own; then the shade on the boards
  const stay = new Pix(72, 120).line(63, 25, 30, 9, P.plum1);
  ground(t.day, (x, y) => stay.opaque(x, y), P.plum1);
  for (const x of [18, 51]) ground(t.day, (px, py) => inOval(px, py, x + 3, 112.4, 8, 2.6), (px) => shade(dark(px)));
  ground(t.day, (x, y) => inOval(x, y, 39, 106, 27, 8), dark);
  return t;
}

// ---- The containers ----

/**
 * A shipping container, 80 wide: its roof 20 deep, its front 34 tall, its left top corner at x, y. The ribs are broad
 * folds in the steel: the sun finds one side of each near the top left, a thin line marks the other side lower down,
 * and where neither does the wall is left alone.
 */
function container(t, x, y, paint) {
  const [W, D, H, FOLD] = [80, 20, 34, 14];
  const [deep, dark, base, light, bright] = paint;
  tub(t, x, y, W, D, H, paint, { r: 2, rim: false });
  // the roof: a frame, and the same folds seen from above
  for (let i = 4; i < W - 4; i++) {
    const p = (i + 3) % FOLD;
    for (let j = 3; j < D - 2; j++) {
      const sunny = i + j * 2;
      if (p === 0) t.set(x + i, y + j, base);
      else if (p <= (sunny < 34 ? 4 : 3) && sunny < 70) t.set(x + i, y + j, bright);
    }
  }
  t.hline(x + 3, y + 2, W - 6, base).vline(x + 3, y + 3, D - 5, base).vline(x + W - 4, y + 3, D - 5, base);
  t.hline(x + 1, y + D - 2, W - 2, light).hline(x + 1, y + D - 1, W - 2, bright);
  // the front: folds between two posts and two rails
  const top = y + D;
  for (let j = 4; j < H - 4; j++)
    for (let i = 4; i < W - 4; i++) {
      const p = (i + 3) % FOLD;
      const sunny = i * 0.7 + j * 1.6;
      let c = base;
      if (p >= 1 && p <= (sunny < 30 ? 5 : sunny < 48 ? 4 : 3) && sunny < 66) c = light;
      if (p === 0 && (j > 7 || sunny > 40) && j < H - 5) c = dark;
      if (p === 13 && sunny > 70 && j < H - 6) c = dark;
      t.set(x + i, top + j, c);
    }
  t.rect(x + 1, top, W - 2, 3, base).hline(x + 1, top, W - 2, light).hline(x + 4, top + 3, W - 8, dark).hline(x + 4, top + 4, W - 8, dark);
  t.rect(x + 1, top + H - 4, W - 2, 4, base).hline(x + 4, top + H - 4, 46, light).hline(x + 50, top + H - 1, W - 51, dark);
  t.rect(x, top + 2, 4, H - 4, light).vline(x + 3, top + 2, H - 4, base).vline(x, top + 3, H - 8, bright);
  t.rect(x + W - 4, top + 2, 4, H - 4, dark).vline(x + W - 4, top + 3, H - 8, base);
  // the four corner castings a crane takes hold of
  for (const [cx, cy, l] of [[x - 1, top - 1, 1], [x + W - 6, top - 1, 0], [x - 1, top + H - 6, 1], [x + W - 6, top + H - 6, 0]])
    add(t, cx, cy, 7, 6, (c) => c.rect(0, 0, 7, 6, l ? light : base).hline(0, 0, 7, l ? bright : light).hline(0, 5, 7, l ? base : dark).rect(2, 2, 3, 2, deep), { cast: null });
  return t;
}

/** The strip of shade on the ground along a container's right side, for `ground`. */
const beside = (t) => (x, y) => x > 82 && y > t.h - 21 + (x - 82) * 1.5;

const GULL = [
  ".....wwww....",
  "....wwwwww...",
  "....wwkwwwy..",
  "....wwwwyyYy.",
  "....wwwwwo...",
  "...wwwwww....",
  ".ggggwwwww...",
  "Kgggggwwww...",
  "KKggggwwww...",
  "..Kgggwwws...",
  "....swwss....",
  ".....p.p.....",
  ".....p.p.....",
  "....PPqPP....",
];
const PLASTER = [
  "..sS......Tt..",
  ".sSSS....TTTt.",
  "sSSsSS..TTtTTt",
  ".sSSSSsTTTTTt.",
  "..sSSWWWWTTt..",
  "...sWwwWWTt...",
  "...tWwwWWSs...",
  "..tTWWWWWSSs..",
  ".tTTTTtSSSSSs.",
  "tTTtTT..SSsSSs",
  ".tTTT....SSSs.",
  "..tT......Ss..",
];
const HEART = [
  "..PPPP....pppp..",
  ".PPPPPP..pppppp.",
  "PPPPPPPppppppppq",
  "PPPPPPppppppppqq",
  "PPPPPpppppppppqq",
  "PPPppppppppppqqq",
  ".pppppppppppqqq.",
  ".ppppppppppqqqq.",
  "..ppppppppqqqq..",
  "..ppppppppqqq...",
  "..p.pppppqqq....",
  "..p..pppqqq.....",
  "......ppqq......",
  ".......pq.......",
  ".......p........",
  ".......p........",
];
const POT = [
  "..........bB.",
  ".........bB..",
  "........bB...",
  ".......BB....",
  ".aaappPPaaa..",
  "awpppppppwga.",
  "mgaapaaaagdm.",
  "mwcppcccsgdm.",
  ".wcpcccsgdg..",
  ".wccccscgdg..",
  ".wcccsccgdg..",
  "..ccscccgg...",
];

/**
 * Blue, shut, and run into once: the dent has a plaster on it, and the heart was still wet when a gull walked by. At
 * night a line of light leaks out round the plaster. Somebody is in.
 */
function blueContainer(dark) {
  const t = new Toy(87, 66);
  const [X, Y] = [2, 11];
  const metal = PAINT.blue;
  container(t, X, Y, metal);
  // the dent: the steel tore when it gave, and the hollow is dark where the wall around it is light
  const [cx, cy] = [X + 32, Y + 37];
  for (const path of [[[-10, -3], [-14, -4], [-15, -8], [-20, -10]], [[-8, 6], [-11, 8], [-11, 12]], [[7, -7], [9, -10], [13, -12]], [[10, 2], [15, 3], [16, 8], [21, 9]]])
    for (const [off, c] of [[1, P.blueL], [0, P.navy]]) pipe(t, path.map(([x, y]) => [cx + x + off, cy + y + off]), (k) => 1.5 - k * 0.9, () => c, { soft: false });
  shape(t, cx - 12, cy - 10, 24, 20, (x, y) => {
    const [u, v] = [(x - cx) / 12, (y - cy) / 10];
    const d = u * u + v * v + (floor(x * 0.7) + floor(y * 0.6)) % 2 * 0.07;
    return d <= 1 ? [-u * 0.95, -v * 0.95, u, v] : null;
  }, [P.navy, P.navy, P.blue, P.blueL, P.lilacP, P.lilacP], { bounce: false, steps: [-0.1, 0.22, 0.86, 1.1] });
  add(t, cx - 7, cy - 6, 14, 12, (l) => l.stamp(0, 0, PLASTER, { s: P.s5, S: P.s7, t: P.s4, T: P.s5, W: P.cream, w: P.white }), { cast: [1, 2] });
  // the light of whoever lives there gets out along one edge of it
  const stuck = (x, y) => (PLASTER[y]?.[x] ?? ".") !== ".";
  for (let y = 2; y <= 12; y++) for (let x = 8; x <= 14; x++) if (!stuck(x, y) && (stuck(x - 1, y) || stuck(x, y - 1))) t.glow(cx - 7 + x, cy - 6 + y, y < 5 || y > 10 ? LIGHT.amber.core : LIGHT.amber.hot, "amber", 1);
  // the heart is painted on the steel: it follows the folds
  const coats = [P.wine, P.berry, P.pink, P.pinkL, P.pinkP];
  HEART.forEach((row, j) =>
    [...row].forEach((ch, i) => {
      const [x, y] = [X + 54 + i, Y + 28 + j];
      if (ch !== ".") t.set(x, y, coats[clamp(metal.indexOf(t.get(x, y)) + { p: 0, P: 1, q: -1 }[ch], 0, 4)]);
    }),
  );
  // pink feet, all the way to the gull they belong to
  for (const [x, y] of [[12, 12], [19, 8], [26, 11], [33, 7], [40, 10], [47, 6]]) t.stamp(X + x, Y + y, ["p.p", "ppp", ".p."], { p: P.pink });
  add(t, X + 55, Y - 9, 14, 15, (l) => l.stamp(0, 0, GULL, { w: P.white, g: P.slate4, K: P.coal, k: P.ink, y: P.yellow, Y: P.orange, o: P.honey, s: P.stone3, p: P.pink, P: P.pink, q: P.pink }), { cast: [2, 1] });
  add(t, X + 64, Y + 42, 13, 12, (l) => l.stamp(0, 0, POT, { w: P.white, a: P.slate4, c: P.slate4, s: P.slate3, g: P.slate3, d: P.slate2, m: P.slate2, p: P.pink, P: P.pinkL, b: P.s5, B: P.s4 }), { cast: [2, 0] });
  finish(t);
  ground(t.day, beside(t), dark);
  return t;
}

const HERMIT = [
  "......ww..ww........",
  ".....wwk.wwk........",
  ".....wkk.wkk..OO..O.",
  "......oo..oo.OOO.oOo",
  "mmm....o..o..OOOOOoo",
  "mmmm...o..o..oOOOooo",
  "mmm.O.OOOOOo..ooott.",
  "OOOOo.OOOOOOOo.ott..",
  "OooooOOOOOOOOoott...",
  ".oo.oOpkOOkpoott....",
  "....oOOOkkOOoot.....",
  "...o.oOOOOooot.t....",
  "...t..oootttt..t....",
];
const SHELL = [
  "......Gp.pG.....",
  "..GGg.gpPpg.....",
  ".GLLGgGGpGLLG...",
  "..gGGGgGGLGGg...",
  "...CCCCCCgG.g...",
  "..CCppppCCc.....",
  ".CCpCCCCpCcc....",
  ".CpCCppCCpccc...",
  "CCpCpqqpCpccccc.",
  "CCpCpqCpCpccqqcc",
  "CCpCCppCpccqqqqc",
  ".CCpCCCpcccqqqqc",
  ".cCCpppccccqqqcc",
  "..cccccccccccqc.",
  "...ppppppppppp..",
];

/** Where a wire hangs that sags `sag` pixels between its ends: the pixel at `k`, 0 to 1 along it. */
const hanging = (x0, y0, x1, y1, sag) => (k) => [x0 + (x1 - x0) * k, y0 + (y1 - y0) * k + sag * 4 * k * (1 - k)].map(round);
/** A wire from post to post with bulbs on it, sagging `sag` pixels; they take the colours of `lights` in turn. */
function festoon(t, x0, y0, x1, y1, n, sag, wire = P.plum1, lights = ["amber", "pink", "window", "cyan"]) {
  const glass = { amber: [P.honey, P.yellow], pink: [P.pink, P.pinkL], window: [P.sand2, P.white], cyan: [P.sea2, P.sea4] };
  const at = hanging(x0, y0, x1, y1, sag);
  const steps = abs(x1 - x0);
  if (wire) for (let k = 0; k <= steps; k++) t.set(...at(k / steps), wire);
  for (let i = 0; i < n; i++) {
    const [x, y] = at((i + 0.5) / n);
    const light = lights[i % lights.length];
    const [c, top] = glass[light];
    t.rect(x, y + 1, 2, 3, c).set(x, y + 1, top).set(x, y + 2, top);
    for (const [a, b] of [[0, 1], [1, 1], [0, 2], [1, 2], [0, 3], [1, 3]]) t.glow(x + a, y + b, b === 2 ? LIGHT[light].hot : LIGHT[light].core, light, 2);
  }
  return t;
}

/**
 * Teal, its doors thrown open, and somebody home. A hermit crab moves into something bigger every time he grows; this
 * is as far as he means to go. His last shell stands by the door with a plant in it.
 */
function tealContainer() {
  const t = new Toy(84, 58);
  const [X, Y] = [2, 3];
  const metal = PAINT.aqua;
  container(t, X, Y, metal);
  const top = Y + 20;
  // the room behind the doors
  const [ox, oy, W, H] = [X + 19, top + 4, 47, 27];
  const room = new Toy(W, H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const wall = y < 3 ? P.s2 : y < 5 || x < 2 ? P.s3 : floor((x + 2) / 5) % 2 ? P.s5 : P.s7;
      room.set(x, y, y < 18 ? wall : y === 18 ? P.s1 : (x + (y > 22 ? 4 : 0)) % 9 === 0 ? P.s2 : P.s3);
    }
  for (let y = 20; y < 27; y++)
    for (let x = 2; x < 40; x++)
      if (inOval(x + 0.5, y + 0.5, 20, 23, 17.5, 3.4)) room.set(x, y, inOval(x + 0.5, y + 0.5, 20, 23, 14.5, 2) ? P.cream : P.pink);
  // the sofa, and him on it
  add(room, 4, 5, 33, 18, (l) => {
    slab(l, 2, 0, 28, 13, PAINT.lilac, { r: 4, puff: 2.5 });
    l.vline(11, 2, 9, P.violet).vline(21, 2, 9, P.violet);
    slab(l, 3, 11, 26, 5, PAINT.lilac, { r: 2, puff: 1.5 });
    for (const x of [0, 26]) slab(l, x, 5, 6, 12, PAINT.lilac, { r: 2.6, puff: 2 });
  }, { cast: [2, 1] });
  add(room, 10, 5, 21, 14, (l) => l.stamp(0, 0, HERMIT, { O: P.terra3, o: P.orange, t: P.terra2, w: P.white, k: P.ink, p: P.pinkL, m: P.white }), { cast: [1, 1] });
  // his lamp
  add(room, 36, 3, 11, 22, (l) => {
    l.rect(4, 6, 2, 13, P.honey).vline(5, 6, 13, P.s2);
    turned(l, 5, 19, [[0, 3], [1, 4]], PAINT.gold);
    turned(l, 5, 1, [[0, 2.6], [6, 4.8]], PAINT.yellow, { lid: false });
  }, { cast: [1, 1] });
  t.rect(ox - 1, oy - 1, W + 2, H + 2, P.navy);
  // at night the whole room is lit by it, and the light runs out of the door
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const c = room.get(x, y);
      const [dx, dy] = [(x - 41) / 1.5, y - 8];
      const far = sqrt(dx * dx + dy * dy);
      const shade_ = inOval(x + 0.5, y + 0.5, 41, 7.4, 5.4, 4.6) && [P.white, P.sand3, P.yellow, P.honey].includes(c);
      t.set(ox + x, oy + y, c).glow(ox + x, oy + y, shade_ ? (inOval(x + 0.5, y + 0.5, 41, 8, 3.4, 3.4) ? LIGHT.window.hot : LIGHT.window.core) : litBy(c, "window", far < 14 ? 0 : far < 25 ? 1 : 2));
    }
  t.rect(ox - 1, oy + H, W + 2, 2, P.s4).hline(ox - 1, oy + H, W + 2, P.s7);
  for (let x = 4; x < W - 2; x++) t.glow(ox + x, oy + H, litBy(P.s7, "window", x > 26 ? 0 : 1));
  // the doors, folded back flat against the wall, with the long bars that lock them
  for (const [x, l] of [[X + 2, 1], [X + 67, 0]])
    add(t, x, top + 2, 16, 31, (d) => {
      slab(d, 0, 0, 15, 30, l ? [P.navy, P.sea1, P.sea3, P.sea4, P.sea4, P.white] : [P.navy, P.sea1, P.sea2, P.sea3, P.sea4, P.white], { r: 1, puff: 2 });
      for (const b of [4, 10]) {
        d.rect(b, 1, 2, 28, P.slate4).vline(b + 1, 1, 28, P.slate2);
        d.rect(b - 1, 4, 4, 2, P.slate2).rect(b - 1, 24, 4, 2, P.slate2).rect(b - 2, 13, 5, 2, P.honey).hline(b - 2, 13, 5, P.yellow);
      }
    }, { cast: null });
  add(t, X + 3, top + 18, 16, 15, (l) => l.stamp(0, 0, SHELL, { c: P.s7, C: P.cream, p: P.terra3, q: P.terra2, g: P.leaf2, G: P.leaf3, L: P.leaf4, P: P.yellow }), { cast: [1, 0] });
  // a stove that draws well, and bulbs on a wire
  add(t, X + 7, Y + 1, 11, 16, (l) => {
    turned(l, 5, 5, [[0, 2.2], [8, 2.2]], PAINT.steel);
    turned(l, 5, 2, [[0, 1], [2, 4]], PAINT.steel);
  }, { cast: [3, 2] });
  festoon(t, X + 3, top + 1, X + 77, top + 1, 8, 1, P.ink);
  return finish(t);
}

/** One frond of a palm: an arched leaf, its underside cut into teeth. */
function frond(t, path, paint, r = 2.8) {
  add(t, 0, 0, t.w, t.h, (l) => {
    pipe(l, path, (k) => max(0.8, r * (1 - k * k * 0.8)), paint);
    const spine = bend(path);
    for (let k = 3; k < spine.length; k += 4) {
      const [x, y] = spine[k];
      for (let d = r - 0.5; d < r + 1.8; d += 1) l.set(x, y + d, paint[2]);
      l.set(x, y, paint[1]);
    }
  }, { cast: null });
}
/** The harbour master's cap: navy, with a gold badge on it and a stiff peak. */
const CAP = [
  "...nnnnnnnnn...",
  "..nNNnnnnnnnn..",
  ".nNNnnYYYnnnnn.",
  ".nNnnYYhYYnnnn.",
  ".nnnnnYYYnnnnn.",
  ".bbbbbbbbbbbbb.",
  "kkkkkkkkkkkkkkk",
  ".kkkkkkkkkkkkk.",
];
/** His bill from in front, smiling in his sleep: wide and short, and the lower half of it is another colour. */
const BILL = [
  "...OOOO....",
  "..OOOOooo..",
  ".OOOooooot.",
  "mOoooooootm",
  ".mmmmmmmmm.",
  "..YYYYyyh..",
  "...yyyhh...",
];
const SOLE = [".O..O..o.", "OO.OOO.oo", "OOOOOOOoo", "OOdOOOdoo", ".OOdOdoo.", "..OOdoo..", "...ooo..."];
const NAP = ["bbbbbbbbbb", "bnnnnnnnnB", "bnnnYYnnnB", "bnnYYnnnwB", "bnnYYnnnnB", "bnnnYYYnnB", "bnnnnnnnnB", "BBBBBBBBBB"];

/** A gull on his back at cx, cy: wings behind his head, cap still on, one eye shut and one on the harbour. */
function harbourMaster(t, cx, cy) {
  const on = (draw, cast = null) => add(t, 0, 0, t.w, t.h, draw, { cast });
  const wing = six("slate1", "slate2", "slate3", "slate4", "white", "white");
  for (const s of [-1, 1])
    on((l) => pipe(l, [[cx + s * 7, cy + 12], [cx + s * 16.5, cy + 2], [cx + s * 6, cy - 5]], 3, (u, v, k) => (s * u < -0.6 && v > 8 && v < 19 ? (k > 2 ? P.slate1 : P.coal) : wing[k])));
  on((l) => ball(l, cx, cy + 12, 9.5, PAINT.white, { ry: 8, shine: false }));
  on((l) => ball(l, cx, cy, 8.8, PAINT.white, { ry: 7.6, shine: false }), [1, 1]);
  t.rect(cx - 6, cy - 1, 2, 2, P.ink).rect(cx + 4, cy, 3, 1, P.ink);
  add(t, cx - 5, cy + 1, 11, 7, (l) => l.stamp(0, 0, BILL, { O: P.yellow, o: P.orange, t: P.terra2, m: P.wine, Y: P.sand3, y: P.yellow, h: P.honey }), { cast: [1, 1] });
  add(t, cx - 8, cy - 11, 15, 8, (l) => l.stamp(0, 0, CAP, { n: P.navy, N: P.blue, k: P.ink, b: P.blue, Y: P.yellow, h: P.honey }), { cast: [0, 1] });
}

/** Terracotta, with a garden on its roof: lawn, sunflowers, a palm. The harbour master is thinking something over. */
function gardenContainer() {
  const t = new Toy(86, 96);
  const [X, Y] = [2, 41];
  container(t, X, Y, PAINT.terra);
  // the lawn, hanging over the edge it was cut to
  for (let y = 2; y < 24; y++)
    for (let x = 3; x < 77; x++) {
      const lip = 20 + [1, 2, 3, 2, 1, 1, 2, 2, 1, 3, 2][x % 11];
      if (y >= lip) continue;
      const c = y >= lip - 1 ? P.g1 : y >= lip - 2 ? P.g2 : y < 4 ? P.g2 : inOval(x, y, 22, 9, 17, 4) || inOval(x, y, 58, 12, 9, 2.6) ? P.g4 : P.g3;
      t.set(X + x, Y + y, c);
    }
  // sunflowers along the back
  for (const [x, y] of [[67, -15], [73, -8]]) {
    add(t, X + x, Y + y, 10, 8 - y, (l) => {
      l.rect(4, 8, 2, -y, P.leaf1).vline(4, 8, -y, P.leaf2);
      l.stamp(0, 11, [".GG...", "GGGg..", ".ggg.."], { G: P.leaf3, g: P.leaf2 }).stamp(5, 14, ["..GG.", "gGGG.", ".gg.."], { G: P.leaf3, g: P.leaf2 });
      l.stamp(0, 0, ["..yy.yy..", ".yYYYYYy.", "yYYbbbYYy", "yYbbBbbYh", ".YbBBbbh.", "yYbbbbbYh", "hYYbbbYhh", ".hhYYYhh.", "..hh.hh.."], { y: P.yellow, Y: P.yellow, h: P.honey, b: P.s2, B: P.s3 });
    }, { cast: [1, 1] });
  }
  // the post, his office hours, and four bulbs for when he is out late
  add(t, X + 60, Y - 34, 7, 49, (l) => turned(l, 3, 3, [[0, 1], [1.5, 2.3], [3.5, 2.3], [5, 1.4], [7, 2.1], [42, 2.5]], PAINT.pine), { cast: [2, 1] });
  const wire = [30, 9, X + 61, Y - 28];
  festoon(t, ...wire, 4, 3, null, ["amber"]);
  add(t, X + 57, Y - 7, 11, 9, (l) => l.stamp(0, 0, NAP, { b: P.s5, B: P.s3, n: P.navy, Y: [P.yellow, LIGHT.amber.hot], w: P.white }), { cast: [1, 1] });
  // the palm, its far fronds in the shade of the near ones
  const far = [P.leaf0, P.leaf0, P.leaf1, P.leaf2, P.leaf3, P.leaf3];
  for (const path of [[[16, 13], [12, 18], [8.6, 24], [8, 32]], [[16, 13], [20, 7], [25, 7], [29, 12]]]) frond(t, path, far);
  add(t, 0, 0, 40, 60, (l) => {
    pipe(l, [[14, 54], [12, 42], [12.6, 28], [16, 15]], (k) => 3 - k * 0.8, PAINT.pine);
    for (let y = 18; y < 54; y += 4) for (let x = 8; x < 20; x++) if (l.solid(x, y) && l.get(x, y) !== P.s1) l.set(x, y, shade(l.get(x, y)));
  }, { cast: [3, 1] });
  for (const path of [[[16, 13], [8, 10], [3, 14], [1.8, 22]], [[16, 13], [10, 4.4], [5, 3.6], [1.8, 8]], [[16, 13], [20, 4.4], [27, 3], [33, 8]]]) frond(t, path, PAINT.leaf);
  for (const [x, y] of [[12, 17.4], [21, 16], [16.6, 20.6]]) add(t, floor(x - 3), floor(y - 3), 7, 7, (l) => ball(l, 3.2, 3.2, 2.7, PAINT.timber));
  // the hammock between them, and the harbour master in it
  t.line(15, 35, 21, 39, P.s1).line(15, 36, 21, 40, P.s3);
  t.line(X + 60, 35, X + 57, 39, P.s1).line(X + 60, 36, X + 57, 40, P.s3);
  harbourMaster(t, 39, 29);
  add(t, 20, 36, 40, 22, (l) => {
    for (let x = 0; x < 38; x++) {
      const u = (x + 0.5 - 19) / 19;
      const a = round(3 + 5 * (1 - u * u));
      const b = round(3.6 + 12.4 * (1 - u * u));
      for (let y = a; y < b; y++) {
        const k = (y - a) / (b - a);
        const pale = floor(k * 5) % 2 === 1;
        const c = pale ? [P.white, P.cream, P.stone3][k < 0.4 ? 0 : k < 0.75 ? 1 : 2] : [P.pinkL, P.pink, P.berry][k < 0.3 ? 0 : k < 0.75 ? 1 : 2];
        l.set(x, y, x < 2 || x > 35 ? P.s3 : c);
      }
    }
  }, { cast: [2, 5] });
  for (const [x, y] of [[26, 40], [43, 41]]) add(t, x, y, 9, 7, (l) => indoors(l.stamp(0, 0, SOLE, { O: P.orange, o: P.terra3, d: P.terra2 }), 0, 0, 9, 7, "amber"), { cast: [1, 1] });
  candlelight(t, 41, 20, 48, [16, 14, 64, 54], "amber", (c) => ![P.g2, P.g3, P.g4].includes(c));
  candlelight(t, 41, 20, 40, [16, 40, 64, 60], "amber");
  // a creeper that has started down the front
  for (const [x, n] of [[10, 7], [15, 4], [33, 5], [47, 7], [52, 4], [66, 6], [71, 3]])
    for (let j = 0; j < n; j += 2) t.stamp(X + x + (j % 4 ? 1 : 0), Y + 21 + j, [".g.", "gGg", ".d."], { g: P.leaf1, G: j > n - 4 ? P.leaf3 : P.leaf2, d: P.leaf1 });
  for (const [x, y] of [[11, 27], [34, 25], [48, 26], [67, 26]]) t.stamp(X + x - 1, Y + y, [".p.", "pyp", ".p."], { p: P.pinkL, y: P.yellow });
  // flowers where the lawn meets the edge, and something to water them with
  for (const [x, y, c, d, e] of [[8, 17, P.pinkL, P.pink, P.yellow], [15, 19, P.white, P.stone3, P.honey], [22, 18, P.yellow, P.honey, P.terra2], [43, 19, P.pinkL, P.pink, P.yellow], [52, 17, P.lilacP, P.lilac, P.yellow], [63, 19, P.white, P.stone3, P.honey], [71, 17, P.pinkL, P.pink, P.yellow]])
    t.stamp(X + x - 3, Y + y - 2, ["..a.g.", ".aea..", "g.b.gg", ".gGg.."], { a: c, b: d, e, g: P.g2, G: P.g1 });
  add(t, X + 25, Y + 12, 13, 10, (l) => l.stamp(0, 0, ["...ss.....w.", "..s..s...wt.", ".cCccc..ct..", ".CCccct.ct..", "sCccccttct..", "s.ccctttt...", ".sccctt.....", "..tttt......"], { s: P.sea1, c: P.sea2, C: P.sea4, t: P.sea1, w: P.sea3 }), { cast: [1, 1] });
  finish(t);
  // a wire is thinner than any outline
  for (let x = wire[0]; x < wire[2]; x++) {
    const at = hanging(...wire, 3)((x - wire[0]) / (wire[2] - wire[0]));
    if (!t.solid(...at)) t.set(...at, P.plum1);
  }
  return t;
}

// ---- Small things on the quay ----

/** A wheel from the side: a fat tyre and a bright hub. */
export function wheel(t, cx, cy, r, hub = PAINT.yellow, tyre = PAINT.rubber) {
  return shape(t, cx - r, cy - r, r * 2, r * 2, (x, y) => {
    const [u, v] = [(x - cx) / r, (y - cy) / r];
    const d = sqrt(u * u + v * v);
    if (d > 1) return null;
    const k = d > 0.56 ? (d - 0.76) * 3.4 : d < 0.2 ? 0 : d > 0.44 ? -0.9 : 0.35;
    return [(u / (d || 1)) * k, (v / (d || 1)) * k, d, 0];
  }, (d, _, tone) => (d > 0.56 ? tyre : d < 0.2 ? hub[1] : hub[tone]));
}

const LIZARD = six("leaf0", "g1", "g3", "g4", "g4", "g4");
/** Under the hard hat: an eye that has checked its mirrors twice, and a mouth that will not be hurried. 12 by 12. */
const TORTOISE = [
  "...YYYYY....",
  "..YWYYYYh...",
  ".YWYYYYYYh..",
  ".YYYYYYYYhh.",
  "YYYYYYYYYYYh",
  "..GGGGGGGg..",
  ".GGGllllGGg.",
  ".GGGwkkGGGGg",
  ".GGGwkkGGGGg",
  ".GPPGGGGkkkg",
  "..GGGGGGGGg.",
  "..gGGGGGgg..",
];
const LETTER = [
  "lWWWWWWWWWWWWWl",
  "WlWWWWWWWWWWWls",
  "WWllWWWWWWWllww",
  "WWWWlWWWWWlwwww",
  "WWWWWPPWpplwwww",
  "WWWWPPppppqwwww",
  "WWWWPpppppqwwww",
  "WWWWWpppqqwwwww",
  "WWWWWWpqqwwwwww",
  "WWWWWWWqwwwwwww",
  "WWwwwwwwwwwwwww",
  "sssssssssssssss",
];

/** The forklift: a tortoise in a hard hat, and one love letter strapped down like heavy freight. */
function forklift(dark) {
  const t = new Toy(56, 60);
  const layer = (draw, cast = null) => add(t, 0, 0, 56, 60, draw, { cast });
  // the wheels on the far side, then the body: a counterweight behind, a step in front
  for (const [x, r] of [[14, 5.5], [33, 6]]) wheel(t, x + 2, 51, r, PAINT.gold, darker(PAINT.rubber));
  add(t, 2, 28, 36, 26, (l) => {
    slab(l, 14, 12, 21, 11, PAINT.orange, { r: 2, puff: 2.5 });
    tub(l, 0, 2, 20, 6, 16, PAINT.orange, { r: 6 });
    for (const y of [12, 16]) l.rect(3, y, 6, 2, P.wine).hline(3, y + 2, 6, P.yellow);
    l.rect(17, 19, 17, 3, P.plum1).hline(17, 19, 17, P.plum2);
  });
  // the far posts of the guard, the seat, and the driver, who brought his own back rest
  t.line(12, 30, 12, 12, P.plum1).line(29, 41, 27, 12, P.plum1);
  add(t, 8, 32, 16, 7, (l) => slab(l, 0, 0, 15, 5, PAINT.plum, { r: 2, puff: 2 }));
  layer((l) => ball(l, 14.4, 26.6, 8, (u, v, tone) => {
    const [a, b] = [floor(u + v + 30), floor(u - v + 30)];
    return (a % 7 === 0 || b % 7 === 0 ? PAINT.timber : PAINT.pine)[min(tone, 4)];
  }, { ry: 9, shine: false }));
  layer((l) => slab(l, 15.4, 23, 7, 12, [P.s3, P.sand1, P.sand2, P.sand2, P.sand3, P.sand3], { r: 3, puff: 2 }));
  layer((l) => pipe(l, [[19.4, 26], [20, 21]], 2.3, LIZARD));
  t.line(26, 42, 25, 31, P.slate1);
  add(t, 22, 26, 6, 7, (l) => l.stamp(0, 0, ["..kk", ".k.k", "k..k", "k.k.", "kk.."], { k: P.coal }), { cast: null, line: false });
  layer((l) => pipe(l, [[18, 28.6], [21, 30.6], [24.6, 29.4]], 1.6, LIZARD), [1, 1]);
  add(t, 14, 12, 12, 12, (l) => l.stamp(0, 0, TORTOISE, { Y: P.yellow, W: P.white, h: P.honey, G: P.g4, g: P.g3, l: P.g2, w: P.white, k: P.ink, P: P.pinkL }), { cast: [0, 2] });
  // the guard over his head, and the light on it that says he is coming, sooner or later
  for (const [x0, y0, x1, y1] of [[4, 11, 4, 31], [29, 11, 32, 43]]) layer((l) => l.line(x0, y0, x1, y1, P.plum4).line(x0 + 1, y0, x1 + 1, y1, P.plum3));
  layer((l) => pipe(l, [[4, 10.4], [17, 8.8], [30.6, 10.4]], 2.6, six("plum1", "plum2", "plum3", "plum4", "plum4", "plum4")), [0, 2]);
  add(t, 12, 0, 9, 8, (l) => {
    ball(l, 4, 4, 3, [P.terra2, P.orange, P.yellow, P.yellow, P.sand3, P.white], { ry: 3.8, shine: false });
    l.rect(0, 5, 8, 2, P.slate2).hline(0, 5, 8, P.slate4);
  }, { cast: null });
  lampOn(t, 16, 4, 3.2, "amber", { reach: 8, ry: 3.8, test: (x, y) => y < 5 });
  // the mast, its chain, the forks, and the freight
  add(t, 36, 12, 8, 42, (l) => {
    slab(l, 0, 0, 3, 41, PAINT.iron, { r: 1, puff: 1.5 });
    slab(l, 4, 0, 3, 41, PAINT.iron, { r: 1, puff: 1.5 });
    for (let y = 1; y < 40; y += 3) l.set(3, y, P.honey).set(3, y + 1, P.s2).set(3, y + 2, P.s2);
    for (const y of [0, 38]) l.rect(0, y, 7, 2, P.slate2).hline(0, y, 7, P.slate3);
  }, { cast: [1, 1] });
  add(t, 37, 33, 18, 8, (l) => l.rect(0, 0, 4, 7, P.slate2).hline(0, 0, 4, P.slate3).rect(0, 5, 18, 2, P.slate2).hline(0, 5, 18, P.slate4), { cast: null });
  add(t, 39, 34, 16, 4, (l) => {
    l.rect(0, 0, 16, 1, P.s5).rect(0, 1, 16, 1, P.s4);
    for (const x of [0, 7, 14]) l.rect(x, 2, 2, 2, P.s3);
  }, { cast: null });
  add(t, 40, 22, 15, 12, (l) => {
    l.stamp(0, 0, LETTER, { W: P.white, w: P.cream, s: P.stone2, l: P.stone1, P: P.pinkL, p: P.pink, q: P.berry });
    for (const x of [1, 12]) l.rect(x, 0, 2, 12, P.plum3).vline(x + 1, 0, 12, P.plum2).rect(x, 7, 2, 2, P.yellow);
  }, { cast: null });
  // the wheels on this side
  add(t, 5, 46, 14, 14, (l) => wheel(l, 6, 6.4, 6));
  add(t, 25, 44, 16, 16, (l) => wheel(l, 7, 7.4, 7));
  finish(t);
  ground(t.day, (x, y) => inOval(x, y, 31, 56, 21, 3.6), dark);
  return t;
}

/** A heap of netting: a round mound of shade with twine knotted over it, pulled out of true where it goes round the corner. */
function netting(t, cx, cy, r, ry, size = 7) {
  const twine = [P.sea1, P.sea2, P.sea3, P.sea4, P.sea4, P.sea4];
  const gap = [P.navy, P.navy, P.sea1, P.sea1, P.sea2, P.sea2];
  return ball(t, cx, cy, r, (u, v, tone) => {
    const [a, b] = [floor(u), floor(v)];
    const pull = floor(((u * u) / (r * r) + (v * v) / (ry * ry)) * 2.4);
    const on = (n) => ((n % size) + size) % size === 0;
    return (on(a + b + (u > 0 ? pull : -pull)) || on(a - b + (u > 0 ? pull : -pull)) ? twine : gap)[tone];
  }, { ry, shine: false });
}
/** A float off a net or a pot: painted cork, longer than it is high. */
const float = (t, x, y, r, paint) => add(t, floor(x - r - 1), floor(y - r - 1), ceil(r * 2) + 3, ceil(r * 2) + 3, (l) => ball(l, r + 1, r + 1, r, paint, { ry: r * 0.86 }), { cast: [1, 1] });
const FUR = six("s0", "s1", "s2", "s3", "s4", "s5");
const FACE = six("s3", "s4", "s5", "s7", "cream", "white");
/**
 * An otter asleep on its back, its head at cx, cy and its feet away at fx, fy; `lean` is which way it turns its face:
 * to the other one.
 */
function otter(t, cx, cy, fx, fy, lean) {
  const layer = (draw, cast = null) => add(t, 0, 0, t.w, t.h, draw, { cast });
  const [dx, dy] = [fx - cx, fy - cy];
  const at = (k, side = 0) => [cx + dx * k - dy * side, cy + dy * k + dx * side];
  layer((l) => pipe(l, [at(0.96), at(1.32)], (k) => 2.2 - k * 1, FUR));
  for (const side of [-0.17, 0.17]) layer((l) => ball(l, ...at(1.07, side), 2.2, FUR, { shine: false }));
  layer((l) => pipe(l, [at(0.22), at(0.9)], (k) => 4.4 + 4.4 * k * (1 - k), (u, v, tone) => (u * u * 0.1 + (v - 5.4) * (v - 5.4) * 0.014 < 1 ? FACE : FUR)[tone]), [1, 2]);
  for (const x of [-6.2, 6.2]) layer((l) => ball(l, cx + x, cy - 2.6, 1.8, FUR, { shine: false }));
  layer((l) => {
    ball(l, cx, cy, 6.8, (u, v, tone) => (v < -2.8 + (u - lean) * (u - lean) * 0.03 ? FUR : FACE)[tone], { ry: 5.6, shine: false });
    const [x, y] = [round(cx + lean), round(cy)];
    l.stamp(x - 6, y - 2, ["k..k....k..k", ".kk......kk.", "....nwnn....", "..MMnnnnMM..", "...MMnnMM...", "....MMMM...."], { k: P.s0, n: P.ink, w: P.slate3, M: P.cream });
  }, [0, 2]);
}
const FISH = [
  "......ll.......",
  "....llllll..ll.",
  "..LLLLLLLll.lll",
  ".LWWWLLLLLllll.",
  "LLWKKLLLLLLll..",
  "LLWKKLLLLLllll.",
  ".LLWLLLLLll.lll",
  "..kkLLLlll..ll.",
  "....llll.......",
];

/** Nets in a heap, and two otters asleep on them, holding paws so that neither of them floats away. */
function nets(dark) {
  const t = new Toy(56, 50);
  const layer = (draw, cast = null) => add(t, 0, 0, t.w, t.h, draw, { cast });
  layer((l) => netting(l, 13, 28, 12.4, 13));
  layer((l) => netting(l, 34, 34, 10.6, 10.6));
  layer((l) => netting(l, 22, 36.6, 19, 9.4));
  otter(t, 15, 8, 8, 25, 1);
  otter(t, 30, 13, 37, 29, -1);
  // a paw from each of them
  for (const [path, paw] of [[[[15.6, 16], [18, 19.6], [20.6, 20.4]], [21.4, 20.6]], [[[31, 21], [29.4, 23.4], [26.4, 23]], [25.4, 22]]]) {
    layer((l) => pipe(l, path, 1.9, FUR), [1, 1]);
    layer((l) => ball(l, ...paw, 2.4, FACE.slice(0, 4).concat(P.s7, P.s7), { shine: false }));
  }
  // somebody else in the net would like them to stay asleep, and cannot help it that he shines in the dark
  add(t, 14, 31, 15, 9, (l) => l.stamp(0, 0, FISH, { l: [P.lilac, LIGHT.cyan.core], L: [P.lilacP, LIGHT.cyan.hot], W: [P.white, LIGHT.cyan.hot], K: P.ink, k: P.violet }), { cast: null });
  for (const [x, y] of [[17, 33], [21, 35], [24, 36], [28, 35]]) t.glow(x, y, LIGHT.cyan.hot, "cyan", 8);
  // the rope round the edge of it, with its corks, and one corner dragged out over the boards
  layer((l) => rope(l, [[2.6, 36], [8, 42.6], [20, 45.4], [36, 45], [53.6, 45], [51, 39], [42, 31]], 1.1));
  for (const [x, y, c] of [[9, 42.6, PAINT.orange], [28, 44.4, PAINT.pink], [50.6, 39.4, PAINT.yellow]]) float(t, x, y, 2.6, c);
  finish(t);
  for (let y = 32; y < 45; y++) for (let x = 36; x < 53; x++) if (!t.solid(x, y) && y > 31 + (x - 42) * 0.85 && ((x + y) % 7 === 0 || (x - y + 70) % 7 === 0)) t.day.set(x, y, P.sea1);
  ground(t.day, (x, y) => inOval(x, y, 31, 45.4, 25, 4.4), dark);
  return t;
}

/** Twisted rope along a path, `r` its radius: light on its upper side, and a dark turn between each strand and the next. */
function rope(t, path, r = 1.5, { turn = 4, soft = true, tones = [P.s4, P.s5, P.s7] } = {}) {
  return pipe(t, path, r, (u, along, tone) => ((((floor(along + u * 0.5) % turn) + turn) % turn === 0 || tone < 1 ? tones[0] : tone > 2 ? tones[2] : tones[1])), { soft });
}
const BOW_TIE = [
  ".PP.......pp.",
  "PPPPp...ppppq",
  "PPPPPpPqppppq",
  "PPPPpPPpqpppq",
  "PPPppPpqqppqq",
  "PPppp...ppqqq",
  ".pp.......qq.",
];
const TULIP = [
  ".....YY......",
  ".y..YYYy...h.",
  ".yy.YYYyy.hh.",
  "yyyhYYYyyshhh",
  "yyyhYYYyyshhh",
  "yyyhYYyyyshhh",
  "yyyhYYyyyshhh",
  "yyyyhYyyshhhh",
  "yyyyhyyyshhhh",
  ".yyyyhyshhhh.",
  "..yyyyhhhhh..",
  "...yyhhhhh...",
];
/** The end of an anchor's arm: a flat iron arrowhead, its point up. */
const FLUKE = [
  ".....X.....",
  "....XX.....",
  "....XXX....",
  "...XXXX....",
  "...XXXXX...",
  "..XXXXXX...",
  "..XXXXXXX..",
  ".XXXXXXXXX.",
  ".XXXXXXXXX.",
  "XXXXXXXXXXX",
  "XXX.XXX..XX",
];
const OLD_IRON = six("coal", "slate1", "slate2", "slate3", "slate4", "white");
const RUST = six("wine", "terra1", "terra2", "terra3", "s7", "s7");
/** Old iron gone to terracotta, tone for tone, inside these ovals. */
function rusted(t, spots) {
  for (const [cx, cy, rx, ry] of spots)
    for (let y = floor(cy - ry); y <= cy + ry; y++)
      for (let x = floor(cx - rx); x <= cx + rx; x++) {
        const k = OLD_IRON.indexOf(t.get(x, y));
        if (k >= 0 && inOval(x + 0.5, y + 0.5, cx, cy, rx, ry)) t.set(x, y, RUST[k]);
      }
  return t;
}

/**
 * The harbour's old anchor, dressed for the evening: a bow tie, and a tulip nearly as tall as itself tucked behind one
 * arm. Its rope is still through its ring: it could leave at any time.
 */
function anchor(dark) {
  const t = new Toy(40, 43);
  const cx = 19;
  const layer = (draw, how = { cast: null }) => add(t, 0, 0, 40, 43, draw, how);
  // the rope goes through the ring, over the bar and down behind one arm to the boards
  layer((l) => rope(l, [[cx + 2, 8], [14, 5], [8, 7.6], [4.6, 14], [3, 23], [2.6, 33], [2.8, 38], [6.4, 40.6], [12, 40.8], [17, 39]]));
  // the tulip, its stem bowed under the bloom
  layer((l) => {
    pipe(l, [[27, 37], [32, 31], [33.8, 22], [32.8, 12]], 1.3, PAINT.leaf);
    pipe(l, [[33.6, 29], [37, 24], [37.6, 16.6]], (k) => 2.6 - k * 2, PAINT.leaf);
  });
  add(t, 26, 1, 13, 12, (l) => l.stamp(0, 0, TULIP, { Y: P.sand3, y: P.yellow, h: P.honey, s: P.s3 }), { cast: null });
  // the iron: the two arms with a point on each, and the shank
  layer((l) => {
    for (const [x, flip] of [[1, false], [27, true]]) clay(l, x, 16, flip ? FLUKE.map((r) => [...r].reverse().join("")) : FLUKE, OLD_IRON, { puff: 3 });
    pipe(l, [[6, 26], [7, 31], [11.5, 35.6], [cx, 37.2], [26.5, 35.6], [31, 31], [32, 26]], (k) => 2 + 1.6 * (1 - abs(k * 2 - 1)), OLD_IRON);
    slab(l, cx - 3, 11, 6, 26, OLD_IRON, { r: 2, puff: 2.6 });
    rusted(l, [[cx + 3, 37, 5.4, 2.8], [cx - 2, 39, 3.4, 1.6], [cx + 2, 33, 1.8, 4], [34, 24.6, 3.4, 2.2], [32, 27, 1.8, 2], [5, 29, 1.6, 2.6]]);
  });
  add(t, cx - 7, 0, 14, 14, (l) => shape(l, 0, 0, 13, 13, (x, y) => {
    const [u, v] = [x - 7, y - 6.6];
    const d = sqrt(u * u + v * v);
    return d <= 5.8 && d >= 2.9 ? [(u / d) * (d - 4.35) * 0.65, (v / d) * (d - 4.35) * 0.65, 0, 0] : null;
  }, OLD_IRON), { cast: null });
  // the near half of the rope's turn round the ring
  layer((l) => rope(l, [[14.6, 4.8], [11, 5.4], [7, 9]]));
  // the wooden bar, with iron on its ends
  add(t, cx - 9, 12, 19, 7, (l) => {
    slab(l, 0, 0, 18, 5, PAINT.pine, { r: 2, puff: 2.4 });
    for (const x of [2, 14]) l.rect(x, 0, 2, 5, P.slate2).hline(x, 0, 2, P.slate4).hline(x, 4, 2, P.slate1);
  }, { cast: [1, 1] });
  add(t, cx - 6, 19, 13, 7, (l) => l.stamp(0, 0, BOW_TIE, { P: P.pinkL, p: P.pink, q: P.berry }), { cast: [1, 1] });
  finish(t);
  ground(t.day, (x, y) => inOval(x, y, 23, 39.6, 15, 3), dark);
  return t;
}

/** A lobsterman's buoy: a painted bullet on a stick. `bands` are [row it ends at, paint], from the top down. */
function buoy(t, x, y, bands, r = 3.4) {
  return add(t, floor(x - r - 1), floor(y), ceil(r * 2) + 3, 20, (l) => {
    l.rect(r, 14, 2, 4, P.s4).vline(r + 1, 14, 4, P.s2);
    turned(l, r + 1, 1, [[0, 1], [2, r - 0.6], [6, r], [12, r * 0.9], [14, r * 0.6]], (u, v, tone) => bands.find(([end]) => v < end)[1][tone], { tilt: 0.3 });
  }, { cast: [1, 1] });
}
/** Tail down, belly in, not breathing: from the front he could be one of them. */
/** A pufferfish holding his breath: round, two colours and a stick of his own, like the rest of them. Only his eyes move. */
const PUFFER = [
  "........Y........",
  "....Y..YYY..y....",
  "....YYYYYYYYy....",
  ".Y.YYlllYYYYyy.h.",
  ".YYYllYYYYYYYyyh.",
  "..WWWYYYYYYWWWyh.",
  "..WWKYYYYYYWWKyh.",
  "..WWKYLLLLYWWKyh.",
  "..WWWLLkkLLWWWyh.",
  "FFYYYYLLLLYYyyyFF",
  "FFFYYYYYYYYYyyfff",
  ".F.YYYYYYYYyyy.f.",
  "...CCCCCCCCCcs...",
  "....CCCCCCCcs....",
  "....C.CCCcc.s....",
  ".......tT........",
  ".......tT........",
];

/** Painted buoys hung up to dry on their rack. The second one is a fish, and thinks nobody has noticed. */
function buoys(dark) {
  const t = new Toy(40, 50);
  const { pink, cream, aqua, lilac, white } = PAINT;
  add(t, 16, 5, 8, 44, (l) => turned(l, 3.5, 2, [[0, 2.3], [37, 2.6], [40, 3.4]], PAINT.mauve), { cast: null });
  add(t, 16, 1, 8, 7, (l) => ball(l, 3.5, 3.2, 3, PAINT.pink), { cast: null });
  add(t, 1, 9, 38, 5, (l) => {
    slab(l, 0, 0, 38, 4, PAINT.pine, { r: 1.8, puff: 2 });
    for (const x of [17, 19]) l.rect(x, 1, 2, 2, x === 17 ? P.slate4 : P.slate2);
  }, { cast: [1, 1] });
  const hung = [[5, 2], [16, 3], [28, 6], [35, 3]];
  const bands = [[[6, pink], [11, cream], [99, pink]], null, [[6, lilac], [11, white], [99, lilac]], [[6, aqua], [11, cream], [99, aqua]]];
  hung.forEach(([x, long], i) => bands[i] && buoy(t, x, 13 + long, bands[i], 3.5));
  add(t, 8, 15, 17, 18, (l) => l.stamp(0, 0, PUFFER, { Y: P.yellow, l: P.sand3, y: P.honey, h: P.s3, W: P.white, K: P.ink, L: P.terra3, k: P.wine, C: P.white, c: P.cream, s: P.stone2, t: P.s4, T: P.s2, F: P.orange, f: P.terra2 }), { cast: [1, 1] });
  lampOn(t, 19.5, 4.2, 3, "pink", { reach: 9 });
  finish(t);
  for (const [x, long] of hung) t.vline(x, 14, long, P.plum1);
  ground(t.day, (x, y) => inOval(x, y, 23, 47.4, 9, 2.4), dark);
  return t;
}

// ---- The boats ----

/**
 * A round-bellied hull from above and a little to the side. `far` and `near` are its two rails, `keel` the line where
 * it meets the water, each a curve from stern to bow. The near side is painted in `bands`: [how far down it goes, paint].
 */
function hull(t, { from, to, far, near, keel, bands, rail, inner, deck, wall = 5 }) {
  for (let x = from; x < to; x++) {
    const [a, b] = [round(far(x + 0.5)), round(near(x + 0.5))];
    for (let y = a; y < b; y++) t.set(x, y, y < a + wall ? inner[y < a + wall - 2 ? 2 : 1] : (y - a) % 4 === 0 ? deck[2] : y < a + wall + 2 ? deck[2] : deck[3]);
    t.rect(x, a - 1, 1, 2, rail[3]).set(x, a, rail[2]);
  }
  const [mid, half] = [(from + to) / 2, (to - from) / 2];
  shape(t, from, 0, to - from, t.h - 1, (x, y) => {
    if (x < from || x > to) return null;
    const [a, b] = [near(x), keel(x)];
    if (y < a || y > b) return null;
    const [u, s] = [(x - mid) / half, (y - a) / (b - a)];
    return [u * 0.62 + u * u * u * 0.3, -0.12 + s * s * 0.95, x, s];
  }, (x, s, tone) => bands.find(([end]) => s <= end)[1][tone], { bounce: false });
  for (let x = from; x < to; x++) {
    const b = round(near(x + 0.5));
    t.rect(x, b - 1, 1, 2, rail[3]).set(x, b - 1, rail[4]).set(x, b + 1, rail[1]);
  }
  return t;
}
/** What a hull does to the water round it: dark under its belly, foam along its side, and a ripple running out. */
function afloat(pix, keel, from, to, seed = 0) {
  const wob = (x, n) => [0, 1, 1, 0, 0, 1, 0][(((x + seed * 3) >> 1) + n) % 7];
  const line = (y0, long, gap, c) => ground(pix, (x, y) => x > from + 1 && x < to - 1 && floor(y - keel(x)) === y0 + wob(floor(x), y0) && (floor(x) + seed + y0 * 5) % (long + gap) < long, c);
  line(0, 99, 0, P.white);
  line(1, 7, 3, P.sea4);
  const [mid, half] = [(from + to) / 2 - 3, (to - from) / 2 - 6];
  line(6, 11, 8, P.sea3);
  ground(pix, (x, y) => y > keel(x) && y < keel(x) + 7 * (1 - ((x - mid) * (x - mid)) / (half * half)), P.sea1);
  return pix;
}
/** What a lamp leaves on the water at night: a few broken strokes of its own colour. */
const onWater = (t, light, strokes) => strokes.forEach(([x, y, n, c = "halo"]) => t.lit.hline(x, y, n, LIGHT[light][c]));

const SKIPPER = [
  "r..........r..",
  ".r........r...",
  "..r.YYYYY.r...",
  "...YWWYYYh....",
  "..YYWYYYYhh...",
  "..YYYYYYYYh...",
  "yYYYYYYYYYhhhh",
  "..OwkOOwkOo...",
  "..OkkOOkkOo...",
  "..OOOOOOOOo...",
  "OO.OOkkkOo.OO.",
  "OOo.OOOOo.OOoo",
  ".oo.OOOOo..oo.",
];
const CLAW = ["..OO..OO..", ".OOo...Oo.", "OOo....ooo", "OOoo..oooo", "OOooooooot", ".Ooooooot.", "..oooott..", "...ott....", "....oo...."];

/** A lobster pot: half a barrel of laths and net, with a way in and no way out. */
function pot(t, x, y) {
  return add(t, x, y, 15, 12, (l) => {
    shape(l, 0, 0, 14, 11, (px, py) => {
      const [u, v] = [(px - 7) / 7, (py - 8) / 8];
      return py < 8 ? (u * u + v * v <= 1 ? [u * 0.7, v, px, py] : null) : py < 11 && abs(u) <= 1 ? [u * 0.4, 0.2, px, py] : null;
    }, (px, py, tone) => (floor(px) % 4 === 1 || py > 9 ? PAINT.pine[min(5, tone + 1)] : py > 7.9 && py < 9 ? PAINT.pine[tone] : [P.s0, P.s0, P.s1, P.s1, P.s2, P.s2][tone]));
    ball(l, 7, 6.4, 2.4, [P.ink, P.ink, P.s0, P.s0, P.s0, P.s0], { shine: false });
  }, { cast: [1, 1] });
}

/**
 * The trawler: fat, red and older than the quay. The lobster at the helm does not discuss what the pots are for, and
 * one of the tyres along her side is a doughnut.
 */
function trawler() {
  const t = new Toy(88, 84);
  const far = curve([[2, 49], [12, 46], [38, 45], [62, 41], [85, 33]]);
  const near = curve([[2, 50], [10, 55], [24, 59], [44, 60], [64, 55], [77, 45], [85, 34]]);
  const keel = curve([[2, 54], [7, 65], [16, 73], [30, 76.5], [52, 76.5], [66, 72], [76, 62], [85, 37]]);
  hull(t, { from: 3, to: 85, far, near, keel, rail: PAINT.cream, inner: PAINT.terra, deck: PAINT.pine, bands: [[0.17, PAINT.terra], [0.34, PAINT.cream], [0.82, PAINT.terra], [1, PAINT.plum]] });
  // the pots, forward
  pot(t, 49, 38);
  pot(t, 62, 35);
  pot(t, 55, 28);
  float(t, 52, 51, 3.4, PAINT.yellow);
  float(t, 60, 50, 3, PAINT.pink);
  // the mast and its lamp, the funnel, the wheelhouse
  add(t, 24, 3, 6, 18, (l) => l.rect(2, 0, 2, 17, P.s4).vline(3, 0, 17, P.s2), { cast: null });
  add(t, 34, 7, 10, 16, (l) => turned(l, 4.5, 2, [[0, 3.6], [12, 3.8]], (u, v, tone) => (v > 2 && v < 6 ? PAINT.cream : PAINT.terra)[tone]));
  add(t, 15, 22, 34, 32, (l) => {
    tub(l, 0, 0, 31, 4, 27, PAINT.white, { r: 4 });
    l.hline(2, 25, 27, P.stone2).hline(1, 26, 29, P.terra2).hline(1, 27, 29, P.terra2).hline(1, 28, 29, P.terra1);
  });
  // his window, and him in it
  for (let y = 29; y < 43; y++)
    for (let x = 18; x < 36; x++) {
      const [d] = inRound(x - 18 + 0.5, y - 29 + 0.5, 18, 14, 3);
      if (d < 0) continue;
      t.set(x, y, d < 1 ? P.plum2 : x + y < 54 ? P.sea4 : x + y < 62 ? P.sea3 : P.sea2);
      if (d >= 1) t.glow(x, y, x + y < 58 ? LIGHT.window.hot : LIGHT.window.core, "window", 3);
    }
  add(t, 18, 29, 17, 13, (l) => l.stamp(1, 1, SKIPPER.slice(0, 12), { r: P.terra2, Y: P.yellow, W: P.sand3, h: P.honey, y: P.honey, O: P.orange, o: P.terra2, w: P.white, k: P.ink }), { cast: null });
  indoors(t, 18, 29, 18, 14);
  add(t, 37, 30, 8, 20, (l) => {
    slab(l, 0, 0, 7, 20, PAINT.aqua, { r: 2, puff: 2 });
    ball(l, 3.5, 5.5, 2, [P.navy, P.navy, P.sea4, P.sea4, P.white, P.white], { shine: false }).rect(5, 11, 1, 2, P.yellow);
  }, { cast: null });
  add(t, 12, 38, 10, 9, (l) => l.stamp(0, 0, CLAW, { O: P.terra3, o: P.orange, t: P.terra2 }), { cast: [1, 1] });
  add(t, 12, 16, 38, 13, (l) => tub(l, 0, 0, 36, 8, 4, PAINT.yellow, { r: 5 }), { cast: [0, 2] });
  add(t, 22, 0, 11, 9, (l) => {
    turned(l, 5, 2, [[0, 1.6], [1, 3.4], [2, 2.2], [6, 2.4], [6.5, 3.4]], (u, v, tone) => (v > 1.6 && v < 6 ? PAINT.yellow : PAINT.plum)[tone]);
  }, { cast: null });
  lampOn(t, 27, 6, 2.6, "amber", { reach: 6, ry: 2.4, test: (x, y) => y > 3 && y < 8 });
  // tyres over the side
  for (const [x, y, nice] of [[19, 64, 0], [36, 67, 1], [54, 65, 0]]) {
    t.line(x, y - 5, x, round(near(x)), P.s5);
    add(t, x - 6, y - 6, 13, 13, (l) => {
      shape(l, 0, 0, 12, 12, (px, py) => {
        const [u, v] = [(px - 6) / 5.6, (py - 6) / 5.6];
        const d = sqrt(u * u + v * v);
        return d <= 1 && d > 0.36 ? [(u / d) * (d - 0.68) * 2.9, (v / d) * (d - 0.68) * 2.9, px, py] : d <= 0.36 ? [0, 0, -1, 0] : null;
      }, (px, py, tone) => (px < 0 ? P.terra1 : (nice ? PAINT.pink : PAINT.rubber)[tone]));
      if (nice) l.stamp(2, 1, ["..y..w..", "w.....b.", "........", "b......y", "........", ".......w", "y.....b.", "...w...."], { y: P.yellow, w: P.white, b: P.sea3 });
    }, { cast: [1, 1] });
  }
  // she has an eye painted on her bow, to see where she is going
  add(t, 70, 47, 8, 7, (l) => l.stamp(0, 0, ["..www.", ".wwwww", "wwkkww", "wwkkw.", ".www.."], { w: P.white, k: P.ink }), { cast: null });
  finish(t);
  const stay = new Pix(88, 84).line(29, 6, 84, 32, P.plum1);
  ground(t.day, (x, y) => stay.opaque(floor(x), floor(y)), P.plum1);
  afloat(t.day, keel, 3, 85);
  onWater(t, "amber", [[22, 79, 12], [26, 81, 14], [25, 83, 7]]);
  return t;
}

/** A striped awning on its posts, seen from above: its roof `d` deep, its scalloped hem `h` long. */
export function awning(t, x, y, w, d, h, paint, stripe = 6) {
  for (let i = 0; i < w; i++) {
    const tones = floor(i / stripe) % 2 ? PAINT.white : paint;
    const side = i < 2 ? 1 : i > w - 4 ? -1 : 0;
    const hem = [0, 1, 2, 2, 1, 0][floor(((i % stripe) * 6) / stripe)];
    for (let j = i === 0 || i === w - 1 ? 2 : i === 1 || i === w - 2 ? 1 : 0; j < d; j++) t.set(x + i, y + j, tones[clamp((j < 2 && i < w * 0.6 ? 4 : 3) + min(side, 0), 0, 5)]);
    for (let j = 0; j < h + hem; j++) t.set(x + i, y + d + j, tones[clamp((j === 0 ? 4 : j > h - 2 ? 1 : 2) + side, 0, 5)]);
  }
  return t;
}
const SHORTS = ["wwwwwwww", "wpwwwpws", "wwwpwwws", "wpwwwpws", "wwws.wws", "wwws.wws"];
const SOCK = ["ppp..", "www..", "ppp..", "www..", "pppp.", "pwwws", ".ppps"];
const FLAG = ["ccccd", "ccccd", ".ccd.", ".ccd.", "..d.."];
/** Bunting on a sagging line. An item is a paint, or something off the washing line. */
function bunting(t, x0, y0, x1, y1, sag, items) {
  const at = (k) => [x0 + (x1 - x0) * k, y0 + (y1 - y0) * k + sag * 4 * k * (1 - k)];
  for (let k = 0; k <= 60; k++) t.set(...at(k / 60).map(round), P.plum1);
  items.forEach((item, i) => {
    const [x, y] = at((i + 0.5) / items.length).map(round);
    const [rows, legend] =
      item === "shorts" ? [SHORTS, { w: P.white, s: P.stone2, p: P.pink }] : item === "sock" ? [SOCK, { p: P.sea2, w: P.white, s: P.stone2 }] : [FLAG, { c: item[2], d: item[1] }];
    add(t, x - (rows[0].length >> 1), y + 1, rows[0].length, rows.length, (l) => l.stamp(0, 0, rows, legend), { cast: null });
  });
  return t;
}

/** In his good tie, with a flower. He has been early since Tuesday. */
const PENGUIN = [
  "....kkkkkkk.....",
  "..kkKKkkkkkkk...",
  ".kkKKkkkkkkkkk..",
  ".kkKkwwwkkwwwk..",
  ".kkkwwwwwwwwwwk.",
  ".kkkwwnnwwwnnwk.",
  ".kkkwwnnwwwnnwk.",
  ".kkkwwwwOOOwwwk.",
  "..kkwwwOOOooww..",
  "..kkkwwwooowwk..",
  "...kkPPwpwPpk...",
  "..kkkPPPpPPpkk..",
  ".kkkkPPwpwPpwkk.",
  ".kkkwwwwwwwwwkkk",
  "kkkwwwwwwwwwwwkk",
  "kkkwwwwwwwwwws.k",
  "kkkwwwwwwwwwws..",
  ".kkwwwwwwwwwss..",
  ".kkkwwwwwwwss...",
  "..kkkwwwwwss....",
];
/** Who comes to dinner, if the moon is right: she lives at the other end of the world. */
function bear(t) {
  const white = PAINT.white;
  ball(t, 9, 22, 8, white, { ry: 8, shine: false });
  for (const x of [3.4, 14.2]) add(t, floor(x - 3), 0, 7, 7, (l) => ball(l, 3, 3.4, 2.5, white, { shine: false }).rect(2, 3, 2, 2, P.pinkL), { cast: null });
  add(t, 0, 1, 18, 16, (l) => ball(l, 8.8, 7.6, 8, white, { ry: 7, shine: false }).stamp(2, 5, [".kk....kk..", ".kk....kk..", "...........", "pp..kkk..pp", ".....k.....", "....kkk...."], { k: P.ink, p: P.pinkL }), { cast: [0, 2] });
  add(t, 9, 0, 9, 5, (l) => l.stamp(0, 0, [".PP...pp.", "PPPpqpppp", "PPPpqpppq", ".pp...qq."], { P: P.pinkL, p: P.pink, q: P.berry }), { cast: [0, 1] });
  return t;
}
const STRAW = six("s2", "s3", "honey", "yellow", "sand3", "white");
const BLOOM = [".PP.pp.", "PPPpppp", "PPYYppp", ".pYYpp.", "..ppp..", "...g...", ".g.g...", "..gg...", "...g..."];

/** A canopy that has had weather in it: its ridge is round and it hangs a little in the middle. `d` deep, hem `h` long. */
function canopy(t, x, y, w, d, h, paint, stripe = 6) {
  for (let i = 0; i < w; i++) {
    const tones = floor(i / stripe) % 2 ? PAINT.white : paint;
    const u = (i + 0.5) / w;
    const dip = round(2.4 * 4 * u * (1 - u));
    const end = min(i, w - 1 - i);
    const top = dip + (end < 1 ? 5 : end < 2 ? 3 : end < 3 ? 2 : end < 5 ? 1 : 0);
    const hem = d + dip + h + [0, 1, 2, 2, 1, 0][floor(((i % stripe) * 6) / stripe)];
    const dim = (u > 0.66 ? 1 : 0) + (end < 1 ? 1 : 0);
    for (let j = top; j < hem; j++) t.set(x + i, y + j, tones[clamp((j < top + 2 ? 4 : j < d + dip ? 3 : j < d + dip + 1 ? 4 : j < d + dip + h - 1 ? 2 : 1) - dim, 0, 5)]);
  }
  return t;
}

/**
 * The launch: a canopy, the washing among the flags, and a table for two. In one of them the other seat has been empty
 * all week; in the second boat somebody is sitting in it.
 */
function launch({ body, sail, guest = null }) {
  const t = new Toy(84, 80);
  const far = curve([[13, 43], [26, 50], [47, 53], [66, 53], [80, 55]]);
  const near = curve([[13, 44], [22, 53], [38, 61], [55, 63], [70, 61], [80, 56]]);
  const keel = curve([[13, 47], [19, 62], [31, 71], [47, 74.6], [62, 74], [73, 69], [80, 59]]);
  hull(t, { from: 13, to: 80, far, near, keel, rail: PAINT.white, inner: body, deck: PAINT.pine, bands: [[0.2, body], [0.4, PAINT.white], [0.84, body], [1, PAINT.plum]] });
  // the far posts, the two chairs, who is in them, and the table between
  for (const x of [35, 68]) t.vline(x, 20, 36, P.s2).vline(x + 1, 20, 36, P.s1);
  for (const x of [34, 60])
    add(t, x, 41, 13, 18, (l) => {
      slab(l, 0, 0, 11, 13, PAINT.berry, { r: 4, puff: 2.5 });
      slab(l, 0, 11, 11, 5, PAINT.berry, { r: 2, puff: 2 });
    }, { cast: [1, 1] });
  if (guest) add(t, 54, 31, 18, 30, guest, { cast: [1, 1] });
  add(t, 31, 33, 16, 20, (l) => l.stamp(0, 0, PENGUIN, { k: P.coal, K: P.slate2, w: P.white, s: P.stone3, n: P.ink, O: P.yellow, o: P.orange, P: P.pink, p: P.berry }), { cast: [1, 1] });
  add(t, 50, 56, 8, 7, (l) => l.rect(2, 0, 3, 5, P.s3).vline(4, 0, 5, P.s1).rect(0, 4, 7, 2, P.s3).hline(0, 5, 7, P.s1), { cast: [1, 1] });
  add(t, 43, 46, 21, 14, (l) => {
    shape(l, 0, 0, 20, 13, (x, y) => {
      const u = (x - 10) / 9.8;
      const lip = sqrt(max(0, 1 - u * u));
      const fold = [0, 1, 1, 0][floor(x) % 4];
      if (abs(u) > 1 || y < 4.4 - 4 * lip || y > 8.4 + fold + 3 * lip) return null;
      return y < 4.4 + 4 * lip ? [0, -0.8, 1, 0] : [u * 0.8, 0.1, 0, fold];
    }, (top, fold, tone) => (top ? P.pinkL : (fold ? PAINT.pink : PAINT.berry)[min(tone + 1, 4)]), { bounce: false });
    for (const x of [2, 13]) l.stamp(x, 3, [".www.", "wwwww", "swwws", ".sss."], { w: P.white, s: P.stone2 });
  }, { cast: [1, 1] });
  // the flower, and the candle in its bottle
  add(t, 44, 40, 7, 9, (l) => l.stamp(0, 0, BLOOM, { P: P.pinkP, p: P.pinkL, Y: P.yellow, g: P.leaf2 }), { cast: null });
  add(t, 51, 36, 5, 17, (l) => {
    l.rect(1, 5, 2, 5, P.cream).vline(2, 5, 5, P.stone3).stamp(0, 0, [".y..", ".Yy.", "yYy.", "yOy.", ".s.."], { y: P.yellow, Y: P.sand3, O: P.orange, s: P.s1 });
    slab(l, 0, 9, 4, 7, PAINT.leaf, { r: 1.4, puff: 1.4 }).rect(1, 8, 2, 2, P.leaf2);
  }, { cast: null });
  for (const [x, y] of [[52, 36], [52, 37], [53, 37], [51, 38], [52, 38], [53, 38], [51, 39], [52, 39], [53, 39]]) t.glow(x, y, x === 52 ? LIGHT.window.hot : LIGHT.window.core);
  candlelight(t, 53, 40, 24, [31, 27, 73, 63]);
  // the near posts and the canopy
  for (const x of [30, 71]) add(t, x, 18, 4, 44, (l) => l.rect(0, 0, 2, 43, P.s4).vline(1, 0, 43, P.s2), { cast: null });
  add(t, 25, 2, 53, 26, (l) => canopy(l, 0, 1, 53, 11, 5, sail), { cast: [0, 2] });
  bunting(t, 32, 22, 72, 22, 2, [PAINT.pink, PAINT.aqua, PAINT.lilac, PAINT.yellow, PAINT.pink, PAINT.aqua]);
  candlelight(t, 53, 40, 24, [32, 22, 71, 32]);
  // a staff at each end: the washing on one, a paper lantern on the other
  add(t, 13, 22, 4, 25, (l) => l.rect(0, 0, 2, 25, P.s4).vline(1, 0, 25, P.s2), { cast: null });
  add(t, 77, 26, 4, 32, (l) => l.rect(0, 0, 2, 31, P.s4).vline(1, 0, 31, P.s2), { cast: null });
  add(t, 74, 27, 9, 12, (l) => ball(l, 4, 5.4, 3.9, PAINT.yellow, { ry: 4.4 }).rect(2, 0, 4, 1, P.plum2).rect(2, 10, 4, 1, P.plum2).hline(0, 5, 8, P.honey), { cast: null });
  lampOn(t, 78, 32.4, 3.9, "amber", { reach: 4, ry: 4.4, test: (x, y) => y > 27 && y < 37 });
  bunting(t, 14, 24, 31, 24, 2, ["shorts", "sock"]);
  // moored: a pile in the water, a turn of rope round it, and the rest hanging
  add(t, 0, 45, 9, 26, (l) => turned(l, 4, 1.6, [[0, 2.8], [24, 3]], PAINT.timber), { cast: null });
  add(t, 0, 0, 24, 60, (l) => rope(l, [[14.6, 39], [12.4, 47], [9.4, 51], [7, 50], [1.4, 49.4]], 1, { tones: [P.s3, P.s5, P.s7] }), { cast: null });
  finish(t);
  for (let y = 67; y < 80; y++) for (let x = 0; x < 11; x++) t.day.clear(x, y);
  ground(t.day, (x, y) => y > 66.4 && y < 68 && x > 0 && x < 9, P.white);
  ground(t.day, (x, y) => y > 68 && y < 73 && x > 1 + (floor(y) % 2) && x < 7 + (floor(y) % 2), P.sea1);
  afloat(t.day, keel, 13, 80, 3);
  onWater(t, "window", [[47, 76, 12], [51, 78, 9]]);
  onWater(t, "amber", [[68, 73, 7], [70, 75, 6]]);
  return t;
}

// ---- The slipway at the west end of the main road ----

/** Amber glass: what a bollard's cap is made of. */
const LENS = six("s3", "honey", "yellow", "sand3", "white", "white");
/**
 * A short iron bollard, its middle at `cx` and its foot on row `foot`: an amber reflector in its cap, a white band to
 * be seen by, and rust where the spray gets at it. It has no lamp: the slip's own lamp lights it, and a lamp this low
 * would throw a streak of light down the grass.
 */
function bollard(t, cx, foot) {
  add(t, floor(cx) - 6, foot - 15, 13, 17, (l) => {
    turned(l, 6, 2, [[0, 1.6], [0.8, 2.4], [1.4, 2.6], [3.2, 2.8], [3.6, 4.1], [4.8, 4.1], [5.4, 3.4], [9.6, 3.6], [10.8, 4.4], [12, 4.7]], (u, v, tone) =>
      (v < 1.5 ? OLD_IRON : v < 3.5 ? LENS : v > 6.2 && v < 8 ? PAINT.white : OLD_IRON)[tone]);
    // where the spray gets at it: one streak of rust down from the paint, on the side away from the sun
    for (let j = 10; j < 13; j++) l.set(8, j, j < 12 ? P.terra1 : P.wine);
    l.set(9, 10, P.terra1);
  }, { cast: [2, 1] });
  return t;
}
/** One link of a chain seen face on (a ring) or edge on (a bar), dropped at (x, y). */
const LINK = { face: [".a.", "a.b", "a.b", ".b."], edge: [".a", ".a", ".b", ".b"] };
/** What hangs from the middle of it, and needs no words: a red disc with a white bar across. */
const NO_WAY = ["..kk..", ".rRRr.", "rRRRRr", "wwwwww", "rrrrrd", ".rrrd.", "..dd.."];

/**
 * The head of the slip: a chain across it between two bollards, hanging slack, so nobody walks down into the sea by
 * mistake. It hangs behind both posts and bows towards the water, with a red disc at its lowest point; one link has
 * gone to rust.
 */
function slipchain(dark) {
  const t = new Toy(28, 60);
  const cx = 14;
  const [top, foot] = [12, 46];
  const at = (y) => {
    const k = (y - top) / (foot - top);
    return round(cx - 0.5 - 4.4 * 4 * k * (1 - k));
  };
  add(t, 0, 0, 28, 60, (l) => {
    for (let i = 0, y = top; y < foot; i++, y += 3) l.stamp(at(y) - 1, y, i % 2 ? LINK.edge : LINK.face, { a: P.slate4, b: i === 9 ? P.terra1 : P.slate2 });
  }, { cast: [1, 1] });
  bollard(t, cx, 19);
  const mid = (top + foot) >> 1;
  add(t, at(mid) - 3, mid + 1, 6, 7, (l) => l.stamp(0, 0, NO_WAY, { k: P.slate2, r: P.pink, R: P.pinkL, d: P.berry, w: P.white }), { cast: [1, 1] });
  bollard(t, cx, 56);
  finish(t);
  ground(t.day, (x, y) => inOval(x, y, 17, 56.6, 7, 2.2) || inOval(x, y, 17, 19.6, 7, 2.2), dark);
  return t;
}

/** The ferry's sign, the boat over two waves, wordless in every language. */
const FERRY = [
  "......ww...",
  "..wwwwwww..",
  "..w.w.w.w..",
  "wwwwwwwwwww",
  ".wwwwwwwww.",
  "..wwwwwww..",
  "...........",
  ".ww..ww..w.",
  "w..ww..ww.w",
  "...........",
  ".ww..ww..w.",
  "w..ww..ww.w",
];
/** Enamel: the plate's white rim, cream where it turns from the sun and never grey. */
const ENAMEL = six("stone3", "stone3", "cream", "white", "white", "white");
/**
 * The ferry stop, on the verge by the slip's lamp: a round blue plate on a white post, and under it a little clock with
 * movable hands, as on any shop door that says when it will be back. The ferry has never once left; the clock still
 * says four. It stands two pixels right of its tile's middle (`left: 2` below), so that at the sea's edge, the map's
 * first column, the whole plate is on the map.
 */
function ferrypost(dark) {
  const t = new Toy(24, 40);
  const cx = 12;
  // the post, turned: a brass knob over the plate, a white stem, a cream foot
  add(t, cx - 4, 0, 9, 39, (l) => {
    turned(l, 4.5, 1.4, [[0, 1.2], [0.8, 1.7], [1.8, 1.3], [2.4, 1.5], [32.2, 1.5], [32.8, 2.3], [35.2, 2.4]], (u, v, tone) => (v < 2.2 ? PAINT.gold : v > 32.4 ? PAINT.cream : PAINT.white)[tone]);
  }, { cast: null });
  // the plate: blue, rimmed in white, a little domed, so its top left catches the sun
  add(t, cx - 9, 2, 19, 19, (l) => {
    shape(l, 0, 0, 18, 18, (x, y) => {
      const [u, v] = [(x - 9) / 8.6, (y - 9) / 8.6];
      const d = sqrt(u * u + v * v);
      if (d > 1) return null;
      const k = d > 0.76 ? (d - 0.76) * 4 : 0.1;
      return [u * k, v * k, d, 0];
    }, (d, _v, tone) => (d > 0.84 ? ENAMEL : PAINT.blue)[tone]);
    l.stamp(4, 3, FERRY, { w: P.white });
  }, { cast: [1, 2] });
  // the clock that says when: a brass rim, a cream face, the long hand up at twelve and the short one down at four
  add(t, cx - 4, 21, 9, 9, (l) => {
    ball(l, 4, 4, 3.9, PAINT.gold, { shine: false });
    for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) if (inOval(x + 0.5, y + 0.5, 4.4, 4.4, 2.4, 2.4)) l.set(x, y, x + y < 7 ? P.white : P.cream);
    l.stamp(4, 2, ["k.", "k.", "h.", ".k"], { k: P.plum1, h: P.honey });
  }, { cast: [1, 1] });
  finish(t);
  ground(t.day, (x, y) => inOval(x, y, 14.5, 37.4, 5, 1.8), dark);
  return t;
}

/** Warm light would turn the sea green: what shines on water is the colour of the moon. */
const ON_WATER = "#b89ce8";
/** What a glint, or a lamp too high to reach the ground, throws on it: next to nothing. */
export const MOONLIGHT = "#9691cd";

export function sprites(world) {
  const dark = underfoot(world);
  // the other boat for hire, with somebody in the second chair, is there when the map asks for her
  const taken = world?.things?.some((t) => t.name === "boat.2");
  return [
    standing("crane", crane(dark("crane")), 3, 2, { lights: true, spill: ON_WATER }),
    standing("container.0", gardenContainer(), 5, 2, { lights: true }),
    standing("container.1", tealContainer(), 5, 2, { lights: true, spill: P.yellow }),
    standing("container.2", blueContainer(dark("container.2", 2)), 5, 2, { left: 2, lights: true, spill: MOONLIGHT }),
    standing("boat.0", trawler(), 4, 2, { lights: true, spill: ON_WATER }),
    standing("boat.1", launch({ body: PAINT.lilac, sail: STRAW }), 4, 2, { left: 12, lights: true, spill: ON_WATER }),
    ...(taken ? [standing("boat.2", launch({ body: PAINT.pink, sail: PAINT.aqua, guest: bear }), 4, 2, { left: 12, lights: true, spill: ON_WATER })] : []),
    standing("forklift", forklift(dark("forklift")), 2, 2, { left: 12, lights: true, spill: MOONLIGHT }),
    standing("nets", nets(dark("nets")), 2, 1, { left: 12, lights: true, spill: MOONLIGHT }),
    standing("anchor", anchor(dark("anchor")), 1, 1, { left: 12 }),
    standing("buoys", buoys(dark("buoys")), 1, 1, { left: 12, lights: true, spill: MOONLIGHT }),
    // the slipway at the main road's west end, for a map that has one
    ...(world?.things?.some((t) => t.name === "slipchain") ? [standing("slipchain", slipchain(dark("slipchain", 6)), 1, 3, { left: 6 })] : []),
    ...(world?.things?.some((t) => t.name === "ferrypost") ? [standing("ferrypost", ferrypost(dark("ferrypost", 2)), 1, 1, { left: 2 })] : []),
  ];
}
