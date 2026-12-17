/**
 * The square on the Front: its fountain, the carousel, two fairground stalls and the town's name in letters as tall as
 * a person's chest, set up on the sand for photographs.
 *
 * First the tools, which props/park.mjs borrows: a `Piece` is a picture that remembers what shines at night, and
 * anything round (a basin, a dome, a fish) is carved from its shape, so the light falls on all of it alike.
 */
import { Pix, icos, isin } from "../pix.mjs";
import { LIGHT, P, edge, selective, shade } from "../palette.mjs";

const { abs, ceil, floor, max, min, round, sqrt } = Math;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const mod = (a, n) => ((a % n) + n) % n;
/** Is (x, y) inside the ellipse round cx, cy? */
export const inOval = (x, y, cx, cy, rx, ry) => {
  const u = (x - cx) / rx;
  const v = (y - cy) / ry;
  return u * u + v * v <= 1;
};

// =====================================================================================================================
// A picture and its lights
// =====================================================================================================================

/** A picture that remembers what shines. Whatever is drawn later hides the light behind it. */
export class Piece extends Pix {
  constructor(w, h) {
    super(w, h);
    this.lights = new Pix(w, h);
    this.lamps = []; // [x, y, light, reach]: what throws its colour on the things beside it
    this.clay = new Array(this.w * this.h).fill(null); // what was carved: [nx, ny, tone => its colour], for `relight`
  }
  set(x, y, c) {
    super.set(x, y, c);
    if (c && this.inside(x | 0, y | 0)) {
      this.lights.clear(x, y);
      this.clay[(y | 0) * this.w + (x | 0)] = null;
    }
    return this;
  }
  /** One pixel that shines at night in colour `c`, whatever the day picture has there. */
  glow(x, y, c) {
    this.lights.clear(x, y);
    this.lights.set(x, y, c);
    return this;
  }
  /** A light source: it shines in `c`, and what is within `reach` pixels of it shows its colours again. */
  lamp(x, y, c, light = "amber", reach = 3) {
    this.glow(x, y, c);
    if (reach) this.lamps.push([floor(x), floor(y), light, reach]);
    return this;
  }
}

/**
 * The last word on the night: what stands next to a lamp gets its daylight colours back in three hard steps, the way
 * the game lights the ground under a street lamp, and the air beside it glows.
 */
export function shine(p) {
  const best = new Map();
  for (const [lx, ly, light, reach] of p.lamps) {
    if (!p.lights.opaque(lx, ly)) continue; // something was stood in front of it
    for (let dy = -reach; dy <= reach; dy++)
      for (let dx = -reach; dx <= reach; dx++) {
        const [x, y] = [lx + dx, ly + dy];
        const d2 = dx * dx + dy * dy;
        if (d2 > reach * reach + 0.5 || !p.inside(x, y) || p.lights.opaque(x, y)) continue;
        const k = 1 - sqrt(d2) / (reach + 0.9);
        const key = y * p.w + x;
        if (k > (best.get(key)?.[0] ?? 0)) best.set(key, [k, light]);
      }
  }
  for (const [key, [k, light]] of best) {
    const [x, y] = [key % p.w, floor(key / p.w)];
    const c = p.get(x, y);
    if (c) p.lights.set(x, y, shade(c, k > 0.6 ? 0 : k > 0.34 ? 1 : 2));
    if (k > 0.45) p.lights.set(x, y, LIGHT[light].halo);
  }
  return p.lights;
}

/**
 * Light whatever was carved a second time, for the night: from `from` (a direction, as SUN is one) in place of the sun.
 * What faces away from it is left to the dark. `dim(x, y)` is how many steps the light has lost by the time it gets
 * there, or null where it never does. What was stamped flat on a carved thing has no shape of its own: it keeps its
 * colour, less `dim`.
 */
export function relight(p, from, dim, { steps = [0.2, 0.45, 0.7, 0.92] } = {}) {
  for (let y = 0; y < p.h; y++)
    for (let x = 0; x < p.w; x++) {
      const c = p.get(x, y);
      const k = c ? dim(x + 0.5, y + 0.5) : null;
      if (k === null) continue;
      const s = p.clay[y * p.w + x];
      if (!s) p.glow(x, y, shade(c, k));
      else {
        const l = s[0] * from[0] + s[1] * from[1] + sqrt(max(0, 1 - s[0] * s[0] - s[1] * s[1])) * from[2];
        let t = 0;
        while (t < 4 && l > steps[t]) t++;
        if (t) p.glow(x, y, shade(s[2](t), k));
      }
    }
  return p;
}

/** Paint only where nothing is drawn yet: shadows go in last, behind everything. */
export function behind(p, test, c) {
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) if (!p.opaque(x, y) && test(x + 0.5, y + 0.5)) p.set(x, y, typeof c === "function" ? c(x, y) : c);
  return p;
}

/** A pixel with none of its own colour beside it is a speck: it takes the colour of the neighbours that agree. */
export function tidy(p, where = () => true) {
  const was = p.clone();
  for (let y = 0; y < p.h; y++)
    for (let x = 0; x < p.w; x++) {
      const c = was.get(x, y);
      if (!c || !where(x, y, c)) continue;
      const near = [was.get(x - 1, y), was.get(x, y - 1), was.get(x + 1, y), was.get(x, y + 1)].filter(Boolean);
      if (near.length < 3 || near.includes(c)) continue;
      const most = near.find((n, i) => near.indexOf(n) !== i);
      if (most) p.set(x, y, most);
    }
  return p;
}

/**
 * Stand one picture on another: its shadow falls on what is there, a line one step darker than itself parts the two,
 * and its lights come along. Past the edge of everything the line is left to the last outline.
 */
export function put(p, q, x = 0, y = 0, { shadow = [1, 2], line = true, flipX = false } = {}) {
  const src = flipX ? flipped(q) : q;
  if (shadow)
    for (let j = 0; j < src.h; j++)
      for (let i = 0; i < src.w; i++) {
        if (!src.opaque(i, j) || src.opaque(i + shadow[0], j + shadow[1])) continue;
        const [a, b] = [x + i + shadow[0], y + j + shadow[1]];
        const c = p.get(a, b);
        if (c) Pix.prototype.set.call(p, a, b, shade(c));
      }
  if (line)
    for (let j = -1; j <= src.h; j++)
      for (let i = -1; i <= src.w; i++) {
        if (src.opaque(i, j) || !p.opaque(x + i, y + j)) continue;
        for (const [a, b] of [[0, -1], [1, 0], [0, 1], [-1, 0]])
          if (src.opaque(i + a, j + b)) {
            p.set(x + i, y + j, typeof line === "function" ? line(src.get(i + a, j + b)) : edge(src.get(i + a, j + b)));
            break;
          }
      }
  p.blit(src, x, y);
  if (src.lights) {
    for (let j = 0; j < src.h; j++)
      for (let i = 0; i < src.w; i++) {
        if (src.clay[j * src.w + i] && p.inside(x + i, y + j)) p.clay[(y + j) * p.w + x + i] = src.clay[j * src.w + i];
        if (src.lights.opaque(i, j)) p.glow(x + i, y + j, src.lights.get(i, j));
      }
    for (const [a, b, ...how] of src.lamps) p.lamps.push([x + a, y + b, ...how]);
  }
  return p;
}
function flipped(q) {
  const out = new Piece(q.w, q.h);
  out.blit(q, 0, 0, { flipX: true });
  if (q.lights) {
    out.lights.blit(q.lights, 0, 0, { flipX: true });
    out.lamps = q.lamps.map(([x, y, ...how]) => [q.w - 1 - x, y, ...how]);
  }
  return out;
}
/** A small picture from rows of letters, with room for its line. */
export function cut(rows, legend, { flipX = false } = {}) {
  return new Piece(max(...rows.map((r) => r.length)) + 2, rows.length + 2).stamp(1, 1, rows, legend, { flipX });
}

// =====================================================================================================================
// Stuffs: six tones each, dark to light, the last one gloss
// =====================================================================================================================

const six = (names) => names.split(" ").map((k) => P[k]);
export const M = {
  chalk: six("stone0 stone1 stone2 stone3 cream white"), // dressed stone
  white: six("stone1 stone2 stone3 cream white white"), // white paint, china
  mauve: six("plum1 plum2 plum3 plum4 pinkP white"),
  plum: six("ink plum1 plum2 plum3 plum4 pinkP"),
  pink: six("wine berry pink pinkL pinkP white"),
  berry: six("plum1 wine berry pink pinkL pinkP"),
  violet: six("plum1 violet violet lilac lilacP white"),
  lilac: six("plum1 violet lilac lilacP white white"),
  gold: six("s1 s3 honey yellow sand3 white"),
  orange: six("wine terra1 terra2 orange yellow sand3"),
  coral: six("wine terra1 terra2 terra3 s7 white"),
  lobster: six("wine terra1 terra2 orange terra3 s7"),
  yellow: six("s3 honey yellow yellow sand3 white"),
  wood: six("s1 s2 s3 s4 s5 s7"),
  dark: six("ink s0 s1 s2 s3 s4"),
  sea: six("navy sea1 sea2 sea3 sea4 white"),
  blue: six("navy blue blue blueL lilacP white"),
  green: six("leaf0 leaf1 leaf2 leaf3 leaf4 sand3"),
  steel: six("slate1 slate2 slate3 slate4 white white"),
  iron: six("ink coal slate1 slate2 slate3 slate4"),
};
const toneOf = (skin, tone, u, v, x, y) => (Array.isArray(skin) ? skin[tone] : skin(tone, u, v, x, y));

// =====================================================================================================================
// Round things
// =====================================================================================================================

// Where the sun is: up, to the left, and on our side.
const SUN = [-0.5, -0.62, 0.604];
/** How much light a surface gets that faces nx to the right and ny down; what is left over faces us. */
const lightOn = (nx, ny) => nx * SUN[0] + ny * SUN[1] + sqrt(max(0, 1 - nx * nx - ny * ny)) * SUN[2];
/** The light each step up the tones needs: deep shade, shade, the stuff itself, light, bright. */
const STEPS = [-0.28, 0.14, 0.68, 0.92];

/**
 * Anything round. `at(x, y)` is asked about the middle of every pixel in the box and answers which way the surface
 * faces there and where on it that is, [nx, ny, u, v], or null past its edge. The light comes out in five clean tones,
 * and a pixel alone in its tone joins its neighbours. `skin` is six tones, or (tone, u, v, x, y) => a colour.
 */
export function carve(p, x0, y0, w, h, at, skin, { steps = STEPS } = {}) {
  x0 = floor(x0);
  y0 = floor(y0);
  w = ceil(w) + 1;
  h = ceil(h) + 1;
  const tones = new Int8Array(w * h).fill(-1);
  const where = new Array(w * h);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const s = at(x0 + i + 0.5, y0 + j + 0.5);
      if (!s) continue;
      const l = lightOn(s[0], s[1]);
      let t = 0;
      while (t < 4 && l > steps[t]) t++;
      // The far rim of a round thing catches light off the ground: it is never its darkest part.
      if (!t && s[0] * 0.5 + s[1] * 0.62 > 0.74) t = 1;
      tones[j * w + i] = t;
      where[j * w + i] = s;
    }
  const get = (i, j) => (i < 0 || j < 0 || i >= w || j >= h ? -1 : tones[j * w + i]);
  for (let pass = 0; pass < 2; pass++)
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const t = get(i, j);
        if (t < 0) continue;
        const near = [get(i - 1, j), get(i, j - 1), get(i + 1, j), get(i, j + 1)].filter((n) => n >= 0);
        if (near.length && !near.includes(t)) tones[j * w + i] = near[0];
      }
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const t = get(i, j);
      if (t < 0) continue;
      const [nx, ny, u = 0, v = 0] = where[j * w + i];
      p.set(x0 + i, y0 + j, toneOf(skin, t, u, v, x0 + i, y0 + j));
      if (p.clay && p.inside(x0 + i, y0 + j)) p.clay[(y0 + j) * p.w + x0 + i] = [nx, ny, (k) => toneOf(skin, k, u, v, x0 + i, y0 + j)];
    }
  return p;
}

/** A ball or an egg. */
export const ball = (p, cx, cy, rx, ry, skin, opts) =>
  carve(p, cx - rx, cy - ry, rx * 2, ry * 2, (x, y) => {
    const u = (x - cx) / rx;
    const v = (y - cy) / ry;
    return u * u + v * v <= 1 ? [u, v, u, v] : null;
  }, skin, opts);

/** A soft curve through points [a, b], sorted by a: the b at any a. */
export function curve(points) {
  const n = points.length;
  return (a) => {
    if (a <= points[0][0]) return points[0][1];
    if (a >= points[n - 1][0]) return points[n - 1][1];
    let i = 0;
    while (points[i + 1][0] < a) i++;
    const [a0, b0] = points[i];
    const [a1, b1] = points[i + 1];
    const d = a1 - a0;
    const s = (a - a0) / d;
    const before = i ? (b1 - points[i - 1][1]) / (a1 - points[i - 1][0]) : (b1 - b0) / d;
    const after = i + 2 < n ? (points[i + 2][1] - b0) / (points[i + 2][0] - a0) : (b1 - b0) / d;
    const s2 = s * s;
    const s3 = s2 * s;
    return (2 * s3 - 3 * s2 + 1) * b0 + (s3 - 2 * s2 + s) * d * before + (3 * s2 - 2 * s3) * b1 + (s3 - s2) * d * after;
  };
}
/** The same points joined by straight lines: for a rim, a step, anything with a corner. */
export const bent = (points) => (a) => {
  for (let i = 0; i + 1 < points.length; i++) if (a <= points[i + 1][0]) return points[i][1] + ((points[i + 1][1] - points[i][1]) * max(0, a - points[i][0])) / (points[i + 1][0] - points[i][0] || 1);
  return points[points.length - 1][1];
};

/** Which way (x, y) lies, in degrees 0 to 360: 0 to the right, 90 down. By plain arithmetic, the same everywhere. */
export function turn(x, y) {
  if (!x && !y) return 0;
  const flat = abs(x) >= abs(y);
  const z = flat ? y / x : x / y;
  const a = z * 45 - z * (abs(z) - 1) * (14.02 + 3.79 * abs(z));
  return ((flat ? (x < 0 ? 180 + a : a) : y < 0 ? 270 - a : 90 - a) + 360) % 360;
}

/**
 * Anything turned on a wheel and stood upright: a basin, a stem, a dome, a bottle. `profile` is its outline from the top
 * down, [row, radius]; its first row is at `y`. `flat` is how round its rim looks from where we stand (its height over
 * its width). The skin's u is the place round it in degrees (90 faces us, 180 is the left), v the row. `open`: its top
 * is the same stuff as its side; `band`: only the near side is drawn, for what goes round the edge of something else.
 */
export function lathe(p, cx, y, profile, skin, { flat = 0.4, soft = true, open = false, band = false, steps } = {}) {
  const last = profile[profile.length - 1][0];
  const wide = (soft ? curve : bent)(profile);
  const R = max(...profile.map(([, r]) => r)) + 1;
  const up = sqrt(1 - flat * flat);
  const [x0, y0] = [floor(cx - R), floor(y - R * flat) - 1];
  const [w, h] = [ceil(R * 2) + 2, ceil(last + R * flat * 2) + 3];
  const at = new Array(w * h).fill(null);
  for (let q = last; q > -0.01; q -= 0.5) {
    const r = max(0.5, wide(q));
    const ry = r * flat;
    const [a, b] = [max(0, q - 0.75), min(last, q + 0.75)];
    const slope = b > a ? (wide(b) - wide(a)) / (b - a) : 0;
    const c = 1 / sqrt(1 + slope * slope);
    for (let j = max(0, floor(y + q - ry - y0)); j < h && y0 + j <= y + q + ry; j++)
      for (let i = max(0, floor(cx - r - x0)); i < w && x0 + i <= cx + r; i++) {
        const dx = (x0 + i + 0.5 - cx) / r;
        const dy = (y0 + j + 0.5 - (y + q)) / ry;
        const d = dx * dx + dy * dy;
        if (d > 1) continue;
        const n = sqrt(d) || 1;
        at[j * w + i] = q < 0.3 && band ? null : q < 0.3 && !open && d < 0.94 ? [0, -up, turn(dx, dy), -1 + n] : [(dx / n) * c, (dy / n) * c * flat - slope * c * up, turn(dx, dy), q];
      }
  }
  return carve(p, x0, y0, w - 1, h - 1, (px, py) => at[floor(py - y0) * w + floor(px - x0)], skin, { steps });
}

/** A path with its corners rounded off. */
export function spline(path, n = 8) {
  const out = [];
  for (let i = 0; i + 1 < path.length; i++) {
    const [a, b, c, d] = [path[max(0, i - 1)], path[i], path[i + 1], path[min(path.length - 1, i + 2)]];
    for (let k = 0; k < n; k++) {
      const s = k / n;
      const f = (j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * s + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * s * s + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * s * s * s);
      out.push([f(0), f(1)]);
    }
  }
  return [...out, path[path.length - 1]];
}

/** A round bar along a path, `r` thick (or r(t), t from 0 to 1 along it): u runs across it, v along it, in pixels. */
export function tube(p, path, r, skin, { soft = true, steps } = {}) {
  const pts = soft && path.length > 2 ? spline(path) : path;
  const rad = typeof r === "function" ? r : () => r;
  const len = [0];
  for (let i = 1; i < pts.length; i++) {
    const [dx, dy] = [pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]];
    len.push(len[i - 1] + sqrt(dx * dx + dy * dy));
  }
  const all = len[len.length - 1] || 1;
  let R = 0;
  for (let i = 0; i <= 20; i++) R = max(R, rad(i / 20));
  const xs = pts.map((q) => q[0]);
  const ys = pts.map((q) => q[1]);
  const [x0, y0] = [min(...xs) - R, min(...ys) - R];
  return carve(p, x0, y0, max(...xs) + R - x0, max(...ys) + R - y0, (x, y) => {
    let best = null;
    for (let i = 0; i + 1 < pts.length; i++) {
      const [ax, ay] = pts[i];
      const [bx, by] = [pts[i + 1][0] - ax, pts[i + 1][1] - ay];
      const l2 = bx * bx + by * by;
      if (!l2) continue;
      const k = clamp(((x - ax) * bx + (y - ay) * by) / l2, 0, 1);
      const [dx, dy] = [x - (ax + bx * k), y - (ay + by * k)];
      const along = len[i] + (len[i + 1] - len[i]) * k;
      const rr = rad(along / all);
      const d = sqrt(dx * dx + dy * dy) / rr;
      if (d <= 1 && (!best || d < best[4])) best = [dx / rr, dy / rr, (dx * by - dy * bx) / sqrt(l2), along, d];
    }
    return best;
  }, skin, { steps });
}

// =====================================================================================================================
// The fountain
// =====================================================================================================================

// Everything hangs from these: the pool let into the square, the bowl that stands in it, where its water lands.
const FOUNT = { w: 88, h: 120, cx: 44 };
const POOL = { y: 78, rx: 39.5, flat: 0.58, sea: 81, in: [35, 19.8] };
const BOWL = { y: 60, rx: 21.5, flat: 0.45 };
const LANDS = { rx: 23, ry: 11.2 };

/** A steady number 0 to 1 for a whole number: the same strand falls the same way every time. */
export const dice = (n, salt = 0) => {
  let k = (Math.imul(n | 0, 374761393) + Math.imul(salt | 0, 668265263)) | 0;
  k = Math.imul(k ^ (k >>> 13), 1274126177);
  return ((k ^ (k >>> 16)) >>> 0) / 4294967296;
};
export const around = (cx, cy, rx, ry, deg) => [cx + (rx * icos(round(deg))) / 1024, cy + (ry * isin(round(deg))) / 1024];

const SEA = new Set([P.sea1, P.sea2, P.sea3]);
/** Part of a ring on the water, `deep` pixels broad at its near side: from[i] to to[i] degrees. */
function ripple(p, cx, cy, rx, ry, c, spans, deep = 1) {
  for (let y = floor(cy - ry) - 1; y <= cy + ry + 1; y++)
    for (let x = floor(cx - rx) - 1; x <= cx + rx + 1; x++) {
      const [a, b] = [x + 0.5, y + 0.5];
      if (!inOval(a, b, cx, cy, rx, ry) || inOval(a, b, cx, cy, rx - deep * 1.5, ry - deep)) continue;
      const d = turn((a - cx) / rx, (b - cy) / ry);
      if (SEA.has(p.get(x, y)) && spans.some(([from, to]) => d >= from && d <= to)) p.set(x, y, c);
    }
}

/** The pool: dark under its own edge where the sun can't reach, rings running out from where the water lands. */
function poolWater(p, frame) {
  const { cx } = FOUNT;
  const [rx, ry] = POOL.in;
  for (let y = 0; y < p.h; y++)
    for (let x = 0; x < p.w; x++) {
      const [a, b] = [x + 0.5, y + 0.5];
      if (!inOval(a, b, cx, POOL.y, rx + 1, ry + 0.8)) continue;
      // the inside of the wall, darkest on the side the sun comes over
      if (!inOval(a, b, cx, POOL.sea, rx, ry)) p.set(x, y, a < cx - 16 ? P.stone0 : a < cx + 14 ? P.stone1 : P.stone2);
      else p.set(x, y, inOval(a - 3.6, b - 3, cx, POOL.sea, rx, ry) ? P.sea2 : P.sea1);
    }
  // the bowl's shade lies on it
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) if (p.get(x, y) === P.sea2 && inOval(x + 0.5, y + 0.5, cx + 1.5, POOL.sea + 0.5, LANDS.rx - 2, LANDS.ry - 1)) p.set(x, y, P.sea1);
  const k = frame ? 2.4 : 0;
  ripple(p, cx, POOL.sea, LANDS.rx + 5 + k, LANDS.ry + 3.4 + k * 0.6, P.sea3, [[14, 52], [72, 118], [190, 214], [330, 352]]);
  ripple(p, cx, POOL.sea, LANDS.rx + 8.6 + k * 0.5, LANDS.ry + 6 + k * 0.3, P.sea3, [[30, 60], [98, 126], [346, 360]]);
}

/** Where each of the six broad sheets begins on the lip, from its left end (-1) to its right (1), and where the dark shows. */
const SHEETS = [-1, -0.7, -0.36, 0, 0.36, 0.7, 1];
const GAPS = [2, 4];
/**
 * The water that falls from under the bowl's lip, flung out a little on its way: each sheet is pale where it turns to
 * the sun and teal where it turns away. White runs slide down it, blunt at the foot and drawn out to a tail, and the
 * two dark gaps come down with them.
 */
function sheet(p, frame) {
  const { cx } = FOUNT;
  const y0 = BOWL.y + 4.4;
  const [r0, ry] = [BOWL.rx - 0.6, (BOWL.rx - 0.6) * BOWL.flat];
  for (let x = floor(cx - LANDS.rx); x <= cx + LANDS.rx; x++)
    for (let y = floor(y0); y <= POOL.sea + LANDS.ry; y++) {
      // how far round, and how far down it has fallen: each depends a little on the other
      let [u, s, t, half] = [0, 1, 0.5, r0];
      for (let i = 0; i < 4; i++) {
        half = r0 + (LANDS.rx - r0) * sqrt(t);
        u = (x + 0.5 - cx) / half;
        if (u * u >= 1) break;
        s = sqrt(1 - u * u);
        t = clamp((y + 0.5 - y0 - ry * s) / (POOL.sea - y0 + (LANDS.ry - ry) * s), 0, 1);
      }
      if (u * u >= 1 || t <= 0 || t >= 1) continue;
      const i = min(5, SHEETS.findIndex((e) => u < e) - 1);
      const [left, right] = [(u - SHEETS[i]) * half, (SHEETS[i + 1] - u) * half];
      const v = (POOL.sea - y0 + (LANDS.ry - ry) * s) * t;
      const m = mod(v - frame * 7 + i * 5, 14); // where in the run that slides down it we are, 14 from one to the next
      const thick = m < 3 ? 0.5 : m < 6 ? 1 : m < 10 ? 1.6 : 0;
      let c = left < 1.3 ? P.sea4 : right < (i > 3 ? 2.4 : 1.6) ? P.sea2 : P.sea3;
      if (abs(left - 2.4) < thick) c = P.white;
      const gap = GAPS.indexOf(i);
      if (gap >= 0 && left < 2 && v > 3 + gap * 2 + frame * 5 && v < 11 + gap * 2 + frame * 5) c = P.sea1;
      if (v < 1.2) c = u < 0.5 ? P.white : P.sea4;
      p.set(x, y, c);
    }
}

/** Foam where the water lands: fat white lobes side by side all the way round, every other one swollen, then the rest. */
function foam(p, frame, from, to) {
  const { cx } = FOUNT;
  const lobes = [];
  for (let k = 0; k < 18; k++) {
    const d = k * 20 + 10;
    if (d < from || d > to) continue;
    const near = (1 + isin(d) / 1024) / 2; // 0 at the far side, 1 at ours
    const big = (k + frame) % 2;
    const [x, y] = around(cx, POOL.sea, LANDS.rx + 0.6, LANDS.ry + 0.6, d);
    lobes.push([x, y, 2.9 + near * 0.9 + big * 0.5, 1.2 + near * 0.7 + big * 0.5]);
  }
  // its skirt on the water, its shaded side, and the white of it
  for (const [grow, dx, dy, c] of [[1.2, 0.3, 1.3, P.sea3], [0.3, 0.2, 0.4, P.sea4], [-0.5, -0.5, -0.5, P.white]])
    for (const [x, y, rx, ry] of lobes)
      for (let j = floor(y - ry) - 3; j <= y + ry + 4; j++)
        for (let i = floor(x - rx) - 3; i <= x + rx + 3; i++) if (inOval(i + 0.5, j + 0.5, x + dx, y + dy, rx + grow, ry + grow * 0.5)) p.set(i, j, c);
}

/** Where they kiss, it sprays: fat drops on the way up, small ones where they turn, all further on in the other frame. */
const SPRAY = [
  { fat: [[43, 13], [37, 10], [49, 10]], small: [[41, 3], [47, 4]] },
  { fat: [[40, 8], [46, 7]], small: [[43, 17], [34, 5], [53, 6]] },
];
function spray(w, h, frame) {
  const q = new Piece(w, h);
  for (const [x, y] of SPRAY[frame].fat) q.stamp(x, y, ["W4", "43", "33"], { W: P.white, 4: P.sea4, 3: P.sea3 });
  for (const [x, y] of SPRAY[frame].small) q.stamp(x, y, ["W4", "33"], { W: P.white, 4: P.sea4, 3: P.sea3 });
  return q.outline(() => P.sea2);
}

/**
 * The spine of the left one of the pair, from the tip of its tail to its lips. Each bows its head to the other's, so
 * that their fins run down between them to the kiss, the way the top of a heart does.
 */
const SPINE = [[49, 61], [43.4, 57], [36, 50.6], [30.4, 43.4], [27.6, 35.4], [27.6, 28], [31, 22.2], [36.4, 23.4], [41, 27]];
const GIRTH = curve([[0, 1.5], [0.14, 2.2], [0.34, 4.4], [0.54, 6.5], [0.7, 7.4], [0.82, 7.2], [0.9, 5], [0.96, 3.2], [1, 2.4]]);
/** How far its fin stands off its back, along the same way. */
const CREST = curve([[0, 0], [0.1, 1], [0.2, 4], [0.36, 5.6], [0.6, 5.8], [0.78, 5.2], [0.86, 4], [0.93, 2], [0.97, 0], [1, 0]]);
/** `side`: 1 for the left one, -1 for the right. Both are lit by the same sun: only the outline is mirrored. */
const facing = (side, path) => path.map(([x, y]) => [FOUNT.cx + (x - FOUNT.cx) * side, y]);

/** The fin: a membrane round the back of it, rayed, pale along its edge. */
function crest(p, side) {
  const pts = spline(facing(side, SPINE));
  const len = [0];
  for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + sqrt((pts[i][0] - pts[i - 1][0]) * (pts[i][0] - pts[i - 1][0]) + (pts[i][1] - pts[i - 1][1]) * (pts[i][1] - pts[i - 1][1])));
  const all = len[len.length - 1];
  return carve(p, 0, 0, p.w - 1, p.h - 1, (x, y) => {
    let best = null;
    for (let i = 0; i + 1 < pts.length; i++) {
      const [ax, ay] = pts[i];
      const [bx, by] = [pts[i + 1][0] - ax, pts[i + 1][1] - ay];
      const l2 = bx * bx + by * by;
      if (!l2) continue;
      const k = clamp(((x - ax) * bx + (y - ay) * by) / l2, 0, 1);
      const [dx, dy] = [x - ax - bx * k, y - ay - by * k];
      const d = sqrt(dx * dx + dy * dy);
      if (!best || d < best[0]) best = [d, (dx * by - dy * bx) * side, len[i] + (len[i + 1] - len[i]) * k, dx, dy];
    }
    const [d, out, v, dx, dy] = best;
    const h = GIRTH(v / all) + CREST(v / all);
    return out > 0 && d < h ? [(dx / d) * 0.62, (dy / d) * 0.62, h - d, v] : null;
  }, (t, edge, v) => {
    const [rim, web, ray] = t > 1 ? [P.pinkP, P.pinkL, P.pink] : [P.pinkL, P.pink, P.berry];
    return edge < 1.3 ? rim : mod(v, 6) < 1.5 ? ray : web;
  });
}

/** Cream, for a belly. */
const BELLY = [P.s5, P.s7, P.cream, P.white, P.white, P.white];
const FACE = { k: P.ink, W: P.white, p: P.pinkL, P: P.pink, q: P.berry, 2: P.sea1, 3: P.sea3 };
/** Its tail: two lobes and a notch, rayed from the root. */
function tailFin(side) {
  const { w, h, cx } = FOUNT;
  const at = (x) => (side > 0 ? x : cx * 2 - 1 - x);
  const fan = new Pix(w, h).poly(facing(side, [[46, 58.4], [50, 54.6], [55.4, 52], [59.4, 52.4], [60.4, 55.6], [57.6, 59.6], [60.6, 62.6], [60, 66], [56, 67], [51, 65.4], [47, 62]]), P.pinkL);
  const rays = new Pix(w, h);
  for (const [x, y] of [[59, 55], [57, 60], [58, 65]]) rays.line(at(48), 60, at(x), y, P.pink);
  fan.map((x, y, c) => (!fan.opaque(x, y - 1) ? P.pinkP : rays.opaque(x, y) || y > 64 ? P.pink : c));
  return new Piece(w, h).blit(fan);
}

/** All the rest of it: teal down its back, cream from its lips to its belly. `peeking`: it has kept an eye open. */
function kisser(side, peeking) {
  const { w, h, cx } = FOUNT;
  const body = new Piece(w, h);
  const belly = curve([[0, 9], [18, 5], [30, 4], [44, 3.6], [50, 1.4], [54, -0.2], [60, -0.2]]);
  tube(body, facing(side, SPINE), GIRTH, (t, u, v) => (u * side > -belly(v) ? M.sea[clamp(t, 1, 5)] : BELLY[t]));
  const bit = (rows, x, y) => body.stamp(side > 0 ? x : cx * 2 - 1 - x - rows[0].length, y, rows, FACE, { flipX: side < 0 });
  // scales, the gill, a little fin to hold on with
  for (const [x, y] of [[23, 36], [27, 39], [24, 42], [29, 45], [33, 50]]) bit(["2.2", ".2."], x, y);
  bit([".....2", "....2.", "...2..", "..2...", ".2....", ".2....", ".2...."], 26, 27);
  // an eye, a hot cheek, and the lips
  if (peeking) bit(["..222..", ".2WWW2.", "2WWWWW2", "2WWWkk2", "2WWWkk2", ".2WWW2.", "..222.."], 28, 17);
  else bit(["k.....k", "kk...kk", ".kkkkk."], 28, 20);
  bit(side > 0 ? ["..WW", ".WW.", "WW.."] : ["WW..", ".WW."], side > 0 ? 22 : 35, side > 0 ? 18 : 16);
  bit(["pp.", "ppp"], 34, 27);
  bit([".pP", "pPP", "PPq", "pPP", ".PP"], 40, 25);
  return body;
}

/** A real fish lives in the pool. It has looked up at the two of them, and forgotten where it was going. */
const GOLDFISH = [
  "...yoo....",
  "..yoooo...",
  ".yoooWkoo.",
  ".yooWWooOO",
  "yoooooOO..",
  "yooooO....",
  "yooooO....",
  "yoooO.....",
  ".oooO.....",
  "..ooO.yyy.",
  "..oooyyyo.",
  "...ooooo..",
  "...yooO...",
  "...yyO....",
  "...yyO....",
  "....O.....",
];
function goldfish(p, frame) {
  const q = new Piece(p.w, p.h).stamp(frame ? 13 : 12, frame ? 71 : 73, GOLDFISH, { y: P.yellow, o: P.orange, O: P.terra2, W: P.white, k: P.ink });
  put(p, q, 0, 0, { shadow: null, line: () => P.sea1 });
  return q;
}
/** And somebody never came: their flower is still on the edge. */
const FLOWER = [".......PPp...", "......PpppPq.", ".LL...pPPpqq.", "LLlL..pPpqqb.", "..lLlLqpqqbb.", "...l.lLqbbb..", "....lLl......", "...lLl......."];

const HEARTS = {
  7: [".XX.XX.", "XXXXXXX", "XXXXXXX", ".XXXXX.", "..XXX..", "...X..."],
  6: [".X..X.", "XXXXXX", "XXXXXX", "XXXXXX", ".XXXX.", "..XX.."],
};

/** The water's colours from bright to dark. At night three lamps stand in the pool, and each step away costs it one. */
const WET = [P.white, P.sea4, P.sea3, P.sea2, P.sea1, P.navy];
const DROWNED = [[-22, 4], [0, 12], [22, 4]];

function fountain(frame) {
  const { w, h, cx } = FOUNT;
  const p = new Piece(w, h);
  const rim = POOL.rx;
  // the pool: a fat cream rim on a mauve wall with hearts let into it, on one step
  const down = (x, at, slant, y, from) => x > at + (y - from) * slant; // where the light gives out, on a slant
  lathe(p, cx, POOL.y, [[0, rim - 1.6], [1, rim], [3.5, rim], [4.5, rim - 2], [5, rim - 3], [13.5, rim - 3], [14, rim - 0.4], [17, rim - 0.4]], (t, u, v, x, y) => {
    if (v < 4.6) return M.chalk[clamp(t + (x > cx + 16 + (POOL.y + 24 - y) * 0.5 ? 0 : 1), 1, 5)];
    if (v > 13.6) return down(x, 51, 1.6, y, 112) ? P.stone2 : v < 14.8 || x < 20 ? P.cream : P.stone3;
    return M.mauve[clamp(t + (v < 6.4 ? 0 : 1), 1, 4)];
  }, { flat: POOL.flat, soft: false, open: true });
  for (const [d, size, c] of [[90, 7, P.white], [66, 7, P.cream], [114, 7, P.white], [42, 6, P.pinkP], [138, 6, P.white]]) {
    const [x, y] = around(cx, POOL.y + 9, rim - 3, (rim - 3) * POOL.flat, d);
    p.stamp(round(x - size / 2), round(y - 3), HEARTS[size], { X: c });
  }
  poolWater(p, frame);
  foam(p, frame, 181, 359);
  // the stem and the bowl
  const stem = new Piece(w, h);
  lathe(stem, cx, 66, [[0, 8], [5, 4.6], [10, 5.2], [14, 7.4], [17, 8]], (t) => M.chalk[clamp(t, 1, 4)], { flat: 0.5 });
  put(p, stem, 0, 0, { shadow: null, line: () => P.navy });
  const bowl = new Piece(w, h);
  lathe(bowl, cx, BOWL.y, [[0, BOWL.rx - 1.6], [1, BOWL.rx], [3, BOWL.rx], [4, BOWL.rx - 2], [7, 17], [10, 11], [12, 6.5]], (t, u, v) => M.chalk[v < 3.4 ? clamp(t + 1, 2, 5) : clamp(t, 1, 3)], { flat: BOWL.flat, soft: false, open: true });
  const [bx, by] = [BOWL.rx - 3, BOWL.rx * BOWL.flat - 2];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [a, b] = [x + 0.5, y + 0.5];
      if (inOval(a, b, cx, BOWL.y, bx, by)) bowl.set(x, y, !inOval(a, b, cx, BOWL.y + 1.4, bx, by) ? P.stone1 : inOval(a - 2.4, b - 2, cx, BOWL.y + 1.4, bx, by) ? P.sea3 : P.sea2);
    }
  put(p, bowl, 0, 0, { shadow: [1, 4], line: () => P.stone0 });
  sheet(p, frame);
  foam(p, frame, 0, 180);
  const pet = goldfish(p, frame);
  // the pair, on a shell
  const pair = new Piece(w, h);
  for (const side of [1, -1]) put(pair, crest(new Piece(w, h), side), 0, 0, { shadow: null, line: false });
  for (const side of [1, -1]) put(pair, tailFin(side), 0, 0, { shadow: null, line: () => P.berry });
  for (const side of [1, -1]) put(pair, kisser(side, side < 0), 0, 0, { shadow: null, line: () => P.navy });
  pair.vline(cx - 1, 25, 5, P.wine);
  put(p, pair, 0, 0, { shadow: [1, 2] });
  put(p, cut(FLOWER, { p: P.pinkL, P: P.pinkP, q: P.pink, b: P.berry, L: P.leaf3, l: P.leaf2 }), 57, 91, { shadow: [0, 1] });
  const teal = (x, y) => y < 70 && [[0, -1], [1, 0], [0, 1], [-1, 0]].some(([a, b]) => BELLY.includes(pair.get(x + a, y + b)));
  p.outline((x, y, c) => (teal(x, y) ? P.navy : y > 100 && y > 118 - abs(x - cx) * 0.6 ? (down(x, 59, 1.6, y, 114) ? P.plum2 : P.stone0) : edge(c)));
  p.blit(spray(w, h, frame));
  // At night lamps under the water light what falls, and climb the pair from below: bellies, chins, cheeks, an open eye.
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const c = p.get(x, y);
      if (!c) continue;
      const [a, b] = [x + 0.5, y + 0.5];
      const wet = WET.indexOf(c);
      if (y > 60 && wet >= 0 && inOval(a, b, cx, POOL.sea, ...POOL.in) && inOval(a, b, cx, POOL.y, POOL.in[0] + 1, POOL.in[1] + 0.8)) {
        const far = min(...DROWNED.map(([i, j]) => ((a - cx - i) / 12) * ((a - cx - i) / 12) + ((b - POOL.sea - j) / 11) * ((b - POOL.sea - j) / 11)));
        const k = min(5, wet + (far < 0.14 ? 0 : far < 1.1 ? 1 : 2));
        p.glow(x, y, k ? WET[k] : LIGHT.cyan.hot);
      } else if (pet.get(x, y) === c) p.glow(x, y, c);
    }
  relight(p, [0, 0.82, 0.57], (x, y) => (pair.opaque(floor(x), floor(y)) && (y > 22 || x > cx) ? (y > 50 || y < 22 ? 0 : 1) : null), { steps: [0.16, 0.4, 0.68, 0.9] });
  behind(p, (x, y) => inOval(x, y, cx + 3.2, POOL.y + 18.6, rim + 0.4, 23.6), P.stone2);
  return p;
}

// =====================================================================================================================
// The carousel
// =====================================================================================================================

// Everything hangs from these: the rim of its roof, the deck, and the ring the riders go round on.
const RIDE = { w: 96, h: 128, cx: 48, flat: 0.42, rim: 37, r: 46, deck: 98, deckR: 41, ring: 30 };

/** One bulb, two pixels square, its middle at (x, y): `glass` by day (its three tones), a spark at night. */
export function bulb(p, x, y, light = "amber", reach = 3, glass = [P.sand3, P.yellow, P.honey]) {
  const [i, j] = [round(x) - 1, round(y) - 1];
  p.set(i, j, glass[0]).set(i + 1, j, glass[1]).set(i, j + 1, glass[1]).set(i + 1, j + 1, glass[2]);
  const { hot, core } = LIGHT[light];
  for (const [a, b, c] of [[0, 0, hot], [1, 0, hot], [0, 1, hot], [1, 1, core]]) p.lamp(i + a, j + b, c, light, reach);
  return p;
}

/**
 * A flat shape pressed out of clay: its edges roll over, its middle swells. `rows` is its outline in letters, and
 * `legend` gives each letter its stuff (six tones) or one plain colour.
 */
export function press(p, x, y, rows, legend, { puff = 4, steps, flipX = false } = {}) {
  if (flipX) rows = rows.map((r) => [...r.padEnd(max(...rows.map((q) => q.length)), ".")].reverse().join(""));
  const [W, H] = [max(...rows.map((r) => r.length)), rows.length];
  const is = (i, j) => legend[rows[j]?.[i]] != null;
  const at = (i, j) => (j + 1) * (W + 2) + i + 1;
  let z = new Float64Array((W + 2) * (H + 2));
  const R = ceil(puff);
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      if (!is(i, j)) continue;
      let d2 = puff * puff;
      for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) if (a * a + b * b < d2 && !is(i + a, j + b)) d2 = a * a + b * b;
      const k = 1 - (sqrt(d2) - 0.5) / puff;
      z[at(i, j)] = puff * sqrt(max(0, 1 - k * k));
    }
  // smoothed twice, so the tones come out as shapes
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
  return carve(p, x, y, W - 1, H - 1, (px, py) => {
    const [i, j] = [floor(px - x), floor(py - y)];
    if (!is(i, j)) return null;
    const gx = (z[at(i + 1, j)] - z[at(i - 1, j)]) / 2;
    const gy = (z[at(i, j + 1)] - z[at(i, j - 1)]) / 2;
    const n = sqrt(1 + gx * gx + gy * gy);
    return [-gx / n, -gy / n, i, j];
  }, (t, i, j) => {
    const s = legend[rows[j][i]];
    return Array.isArray(s) ? s[t] : s;
  }, { steps });
}

// A galloper, facing left: far legs, then the body, then mane, tail and tack.
const FAR_LEGS = [
  "............................",
  "............................",
  "............................",
  "............................",
  "............................",
  "............................",
  "............................",
  "............................",
  "............................",
  "............................",
  "............................",
  "............................",
  ".........bbb......bbbb......",
  ".....bbbbbb........bbbb.....",
  "....bbbbb...........bbbb....",
  "....bb...............bbb....",
  "....bb..............bbb.....",
  "....hh.............bbb......",
  "...................hh.......",
];
const HORSE = [
  "......b.....................",
  ".....bbb....................",
  ".....bbbbb..................",
  "....bbbbbbb.................",
  "...bbbbbbbbb................",
  "..bbbbbbbbbbb...............",
  ".bbbbbbbbbbbbb..............",
  ".bbbb..bbbbbbbbbbbbbbb......",
  ".bb.....bbbbbbbbbbbbbbbb....",
  "........bbbbbbbbbbbbbbbbb...",
  "........bbbbbbbbbbbbbbbbb...",
  "........bbbbbbbbbbbbbbbbbb..",
  ".......bbbbbbbbbbbbbbbbbbb..",
  "......bbbbbb.bbbbbbbbbbbbb..",
  "....bbbbbb......bb..bbbbbb..",
  "...bbbbb.............bbbbbb.",
  "...bbb................bbbbb.",
  "....bbb.................bbb.",
  ".....hh.................bbb.",
  ".....h..................hhh.",
];
const MANE = [
  ".......mm...................",
  "......mmmmm.................",
  "........mmmm................",
  "..........mmm...............",
  "..........mmmm..............",
  "...........mmm..............",
  "...........mmmm.............",
  "............mmm.............",
  "............mmm.............",
  ".............m..............",
];
const TAIL = [
  "......................mmm...",
  "......................mmmmm.",
  ".......................mmmmm",
  "........................mmmm",
  "........................mmmm",
  "........................mmm.",
  "........................mmmm",
  ".........................mmm",
  ".........................mm.",
  "..........................m.",
];
const TACK = [
  "......g.....................",
  "......g.....................",
  "....ggg.....................",
  "....g.......................",
  "............................",
  "............................",
  "...............ss..ss.......",
  "...............sssssss......",
  "...............sssssss......",
  "..............csssssssc.....",
  ".........ggg..csssssssc.....",
  "............ggcccccccc......",
  "................gg..........",
  "................gg..........",
  "................gg..........",
];
const SADDLE = [...Array(6).fill("."), ...["ss...s.", "sssssss", "sssssSS", "sssssSS", ".SSSSS."].map((r) => "..............." + r + "......")].map((r) => r.padEnd(28, "."));
/**
 * One horse: `coat`, `hair` and `saddle` are stuffs, and one without hair stands far off and plain. `right`: it faces
 * the other way, in the same light, and somebody stands before its tail. There is room over its head and before its
 * nose for what it meets.
 */
function horse(coat, hair, saddle, right = false) {
  const [w, h] = [38, 31];
  const q = new Piece(w, h);
  const part = (y, rows, legend, puff) => press(new Piece(w, h), 5, y, rows.map((r) => r.padEnd(28, ".")), legend, { puff, flipX: right });
  put(q, part(10, FAR_LEGS, { b: coat.map((c) => shade(c)), h: P.s2 }, 2.5), 0, 0, { shadow: null });
  put(q, part(10, HORSE, { b: coat, h: P.honey }, 4.5), 0, 0, { shadow: null });
  if (hair) {
    put(q, part(10, MANE, { m: hair }, 2.5), 0, 0, { shadow: null });
    if (!right) put(q, part(13, TAIL, { m: hair }, 2.5), 0, 0, { shadow: null });
  }
  q.stamp(5, 10, hair ? TACK : SADDLE, { g: P.honey, s: saddle[3], S: saddle[2], c: P.honey }, { flipX: right });
  const eye = right ? 27 : 10;
  return q.vline(eye, 15, 2, P.ink);
}
/** Somebody's ice cream went over the rail, point first, and now this one thinks it is a unicorn. */
const CONE = [
  "a........",
  "ab.......",
  ".abc.....",
  ".abbc....",
  "..acbc...",
  "..abcbmm.",
  "...abmWWm",
  "....mmWmm",
  "....mmmmn",
  ".....mmn.",
];

// The lobster. He has paid like everybody else, and nobody told him which way round you sit.
const CLAW = [
  "..XX......",
  ".XXX...XX.",
  "XXXX..XXXX",
  "XXXX..XXXX",
  "XXXXX.XXXX",
  "XXXXXXXXX.",
  ".XXXXXXXX.",
  "..XXXXXX..",
  "...XXXX...",
];
const FAN = ["XXX.XXX.XXX", "XXXXXXXXXXX", "XXXXXXXXXXX", ".XX.XXX.XX."];
const SHELL = ["....XXX....", "..XXXXXXX..", ".XXXXXXXXX.", "XXXXXXXXXXX", "XXXXXXXXXXX", "XXXXXXXXXXX", "XXXXXXXXXXX", ".XXXXXXXXX.", ".XXXXXXXXX.", "..XXXXXXX.."];
function lobster() {
  const red = [P.wine, P.terra1, P.terra2, P.orange, P.terra3, P.s7];
  const [w, h] = [31, 32];
  const q = new Piece(w, h);
  const part = (draw, line) => {
    const one = new Piece(w, h);
    draw(one);
    put(q, one, 0, 0, { shadow: null, ...(line && { line }) });
  };
  const soft = (c) => shade(c);
  for (const s of [-1, 1]) for (const k of [0, 1, 2]) tube(q, [[15.5 + s * 5, 16 + k * 2.4], [15.5 + s * 9, 17.6 + k * 2.6], [15.5 + s * 9.6, 20 + k * 2.6]], 0.8, () => P.terra1, { soft: false });
  part((o) => press(o, 10, 27, FAN, { X: red }, { puff: 2 }));
  for (const [y, rx] of [[27, 3.4], [25, 4], [23, 4.6]]) part((o) => ball(o, 15.5, y, rx, 2.4, red), soft);
  part((o) => tube(o, [[11, 17], [6, 16], [5.6, 11]], 1.4, red));
  part((o) => tube(o, [[20, 17], [25, 14.5], [25, 9]], 1.4, red));
  part((o) => press(o, 10, 12, SHELL, { X: red }, { puff: 5 }));
  part((o) => press(o, 1, 4, CLAW, { X: red }, { puff: 3 }));
  part((o) => press(o, 20, 1, CLAW, { X: red }, { puff: 3, flipX: true }));
  for (const x of [10, 18]) part((o) => o.stamp(x, 9, [".WW", "WWW", "WWW", ".X."], { W: P.white, X: P.terra1 }));
  q.stamp(11, 10, ["kk", "kk"], { k: P.ink }).stamp(19, 10, ["kk", "kk"], { k: P.ink });
  q.stamp(12, 17, ["k.....k", ".kkkkk."], { k: P.wine });
  return q;
}

/** A barley-sugar pole of brass at x, from y0 down to y1. */
function pole(p, x, y0, y1) {
  for (let y = y0; y <= y1; y++) for (let i = 0; i < 2; i++) p.set(x + i, y, [P.sand3, P.yellow, P.honey, P.s3][(y + i + 1) & 3]);
  return p;
}

// Its finial: for a ride by the sea, a horse of the other sort.
const SEAHORSE = [
  ".....a.b....",
  "....abbbc...",
  "...abbbbbc..",
  "aabbbkbbbc..",
  "bbbbbbbbbc..",
  ".....abbbbd.",
  "....aabbbcd.",
  "...aabbbbccd",
  "...aabbbbccd",
  "....abbbccd.",
  ".....bbbcc..",
  "......bbbc..",
  "..b....cbc..",
  "..bc..cbc...",
  "...cccbc....",
];

/** Points at even steps along the near edge of an ellipse, from the left round to the right. */
function rimPoints(cx, cy, rx, ry, n) {
  const pts = [];
  for (let d = 180; d >= 0; d--) pts.push(around(cx, cy, rx, ry, d));
  const len = [0];
  for (let i = 1; i < pts.length; i++) {
    const [dx, dy] = [pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]];
    len.push(len[i - 1] + sqrt(dx * dx + dy * dy));
  }
  const all = len[len.length - 1];
  return Array.from({ length: n }, (_, k) => pts[len.findIndex((v) => v >= (all * k) / (n - 1) - 0.001)]);
}

const BIG_HEART = [
  "..ggg...ggg..",
  ".gXXXg.gXXXg.",
  "gXWWXXgXXXXXg",
  "gXWXXXXXXXXXg",
  "gXXXXXXXXXXxg",
  "gXXXXXXXXXXxg",
  ".gXXXXXXXXxg.",
  "..gXXXXXXxg..",
  "...gXXXXxg...",
  "....gXXxg....",
  ".....gxg.....",
  "......g......",
];

/** What the painted board between its two rows of bulbs shows at night: mirrors brighter than by day, white paint gone warm. */
const GLINT = {
  [P.sea2]: P.sea3, [P.sea3]: P.sea4, [P.sea4]: LIGHT.cyan.hot, [P.white]: P.sand2, [P.cream]: P.sand2, [P.pinkP]: P.s5, [P.stone2]: P.s4, [P.plum4]: P.s3,
  [P.pinkL]: P.pinkL, [P.pink]: P.pink, [P.berry]: P.berry, [P.sand3]: P.yellow, [P.yellow]: P.honey, [P.honey]: P.s3,
};
/** Cream cloth. It goes pink in the shade, not grey: grey is the paving, and it would look like a hole. */
const CREAM = [P.plum4, P.stone2, P.pinkP, P.cream, P.white, P.white];
function carousel() {
  const { w, h, cx, flat, rim, r, deck, deckR, ring } = RIDE;
  const p = new Piece(w, h);
  // the deck: boards that run out from the middle, in the shade of the roof but for its near left edge, on a kerb
  lathe(p, cx, deck, [[0, deckR], [1, deckR], [2, deckR - 1], [6, deckR - 1], [7, deckR]], (t, u, v, x, y) => {
    if (v < 0) {
      const sun = !inOval(x + 0.5, y + 0.5, cx + 5, deck - 3.5, deckR, deckR * flat);
      const seam = mod(u, 12) < 1.6 + (1 + v < 0.6 ? 1 : 0);
      return sun ? (seam ? P.s4 : P.s5) : seam ? P.s2 : P.s3;
    }
    return v < 1.6 ? M.white[clamp(t + 1, 1, 5)] : v > 5.6 ? M.gold[t] : M.pink[clamp(t, 1, 4)];
  }, { flat, soft: false });

  // whoever is riding, the far ones first, each with its shade on the boards
  const boards = new Set([P.s5, P.s4, P.s3]);
  const ride = (q, deg, up, { hole = 0.5, broad = 11 } = {}) => {
    const [x, y] = around(cx, deck, ring, ring * flat, deg);
    const [px, foot] = [round(x), round(y)];
    for (let b = 0; b < h; b++) for (let a = 0; a < w; a++) if (boards.has(p.get(a, b)) && inOval(a + 0.5, b + 0.5, px + 2, foot + 0.5, broad, broad * 0.3)) p.set(a, b, shade(p.get(a, b)));
    const roof = floor(rim + r * flat * sqrt(max(0, 1 - ((px - cx) * (px - cx)) / (r * r))) + 8);
    put(p, pole(new Piece(w, h), px, roof, foot), 0, 0, { shadow: null, line: () => P.s1 });
    put(p, q, round(px + 1 - q.w * hole), foot - up - q.h, { shadow: null });
  };
  ride(horse(M.lilac, null, M.pink), 204, 3, { hole: 0.55 });
  ride(horse(M.sea, M.white, M.gold, true), 336, 4, { hole: 0.4 });
  // the drum in the middle, all mirrors
  const drum = new Piece(w, h);
  const low = deck - rim - 12;
  lathe(drum, cx, rim + 12, [[0, 13], [low - 3, 13], [low - 2, 14.5], [low, 14.5]], (t, u, v, x, y) => {
    if (v > low - 3) return M.pink[clamp(t, 1, 4)];
    if (mod(u + 18, 36) < 6) return M.gold[clamp(t + 1, 1, 4)];
    return mod(x + y, 17) < 3 ? P.white : M.sea[clamp(t + 1, 2, 4)];
  }, { flat, soft: false });
  put(p, drum, 0, 0, { shadow: null });
  const uni = horse(M.white, M.pink, M.sea);
  put(uni, cut(CONE, { a: P.yellow, b: P.honey, c: P.s3, m: P.pinkL, W: P.pinkP, n: P.pink }), 1, 0, { shadow: null });
  ride(uni, 120, 3, { hole: 0.6 });
  ride(lobster(), 62, 3, { hole: 0.52, broad: 9 });
  // at night it is all lit from over their heads, and the mirrors send it out again
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const c = p.get(x, y);
      if (!c) continue;
      const near = (rx, ry) => inOval(x + 0.5, y + 0.5, cx, deck - 8, rx, ry);
      p.glow(x, y, shade(c, near(40, 25) ? 0 : near(46, 31) ? 1 : 2));
    }

  // the top: sixteen gores of cloth bellied out between their seams, a painted board round its edge, and a frill
  const top = new Piece(w, h);
  lathe(top, cx, rim + 9, [[0, r - 0.5], [6, r - 0.5]], (t, u, v) => {
    const a = mod(u + 5.6, 11.25) / 11.25 - 0.5;
    const deep = 5.8 * (1 - 3 * a * a);
    if (v > deep) return null;
    return v > deep - 1 ? M.gold[clamp(t + 1, 1, 4)] : (mod(floor((u + 5.6) / 11.25), 2) ? CREAM : M.pink)[clamp(t, 1, 4)];
  }, { flat, soft: false, band: true });
  lathe(top, cx, rim - 22, [[0, 2], [1, 5], [3, 13], [6, 23], [10, 32.6], [14, 39], [18, 43.6], [21, 45.7], [22, r]], (t, u, v) => {
    const a = mod(u + 11.25, 22.5) / 22.5; // across a gore: 0 at its right seam, 1 at its left
    let k = clamp(t, 1, 4);
    if (a < 0.17 && v > 2) k--; // where it turns down into the seam
    if ((u < 88 || u > 300) && v > 18.6 && k === clamp(t, 1, 4)) k--; // and where it turns under at the edge, away from the sun
    const cream = mod(floor((u + 11.25) / 22.5), 2);
    if (cream && t < 3) k = max(k, t - 1, 1);
    // one long shine across the cloth that faces the sun
    const off = (u - 158) * (u - 158);
    if (off < 1500 && v > 6.2 + off * 0.0006 && v < 9 - off * 0.0012) k = cream ? 5 : 4;
    return (cream ? CREAM : M.pink)[clamp(k, 0, 5)];
  }, { flat });
  const board = new Piece(w, h);
  lathe(board, cx, rim, [[0, r], [10, r]], (t, u, v) => {
    if (v < 2 || v > 8) return M.gold[clamp(t + 1, 1, 4)];
    const a = (mod(u + 11.25, 22.5) - 11.25) / 11.25;
    if (!mod(floor((u + 11.25) / 22.5), 2)) return CREAM[clamp(t + 1, 2, 4)];
    const d = a * a * 1.7 + ((v - 5) / 2.7) * ((v - 5) / 2.7);
    return d < 1 ? (a > 0.1 && v < 5 ? P.white : M.sea[clamp(t + 2, 2, 4)]) : M.pink[clamp(t, 1, 3)];
  }, { flat, soft: false, band: true });
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (GLINT[board.get(x, y)]) board.glow(x, y, GLINT[board.get(x, y)]);
  put(top, board, 0, 0, { shadow: null, line: false });
  // a bulb at every other panel's end, up and down in turn, with the dark between them
  const pearl = [P.white, P.cream, P.s4];
  for (let d = 11; d < 180; d += 22.5) bulb(top, ...around(cx, rim + 1, r - 0.4, r * flat, d), "amber", 1, pearl);
  for (const d of [22, 45, 67, 113, 135, 158]) bulb(top, ...around(cx, rim + 9, r - 0.4, r * flat, d), "amber", 1, pearl);
  const heart = cut(BIG_HEART, { g: P.yellow, X: P.pink, x: P.berry, W: P.pinkP });
  for (let y = 0; y < heart.h; y++)
    for (let x = 0; x < heart.w; x++) {
      const c = heart.get(x, y);
      if (c) heart.glow(x, y, c === P.pink ? LIGHT.pink.core : c === P.pinkP ? LIGHT.pink.hot : c === P.berry ? P.pink : c);
    }
  put(top, heart, cx - 7, round(rim + r * flat) - 2, { shadow: [1, 1] });
  tidy(top, (x, y) => y < rim);
  put(p, top, 0, 0, { shadow: null });
  const fin = new Piece(w, h);
  lathe(fin, cx, rim - 23, [[0, 2.5], [2, 4], [4, 4]], M.gold, { flat });
  put(fin, cut(SEAHORSE, { a: P.sand3, b: P.yellow, c: P.honey, d: P.s3, k: P.s1 }), cx - 8, rim - 36, { shadow: null });
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (fin.opaque(x, y)) fin.glow(x, y, shade(fin.get(x, y), y > rim - 27 ? 0 : 1));
  put(p, fin, 0, 0);
  // and a string of little lights from the top down every other seam, which by day nobody sees
  for (const d of [11, 56, 124, 169])
    for (const k of [0.3, 0.48, 0.66, 0.84]) {
      const [x, y] = around(cx, rim - 22 + 22 * k * k * k, r * k, r * k * flat, d + 0.5);
      p.lamp(round(x), round(y), LIGHT.amber.hot, "amber", 1);
    }
  for (const [x, y] of rimPoints(cx, deck + 4.2, deckR - 1, (deckR - 1) * flat, 12).slice(1, -1)) bulb(p, x, y);
  p.outline((x, y, c) => (y < rim + 2 ? P.plum2 : edge(c)));
  behind(p, (x, y) => inOval(x, y, cx + 3.4, deck + 10, deckR + 0.6, deckR * flat + 1.4), P.stone2);
  return p;
}

// =====================================================================================================================
// The two stalls
// =====================================================================================================================

const STALL = { w: 60, cx: 30 };

/**
 * A stall's roof: a striped sheet that sweeps down from its ridge and ends in lobes, a cord along the edge and a bulb
 * in every notch. `top` and `eave` are half its width at the two ends.
 */
function tent(p, { cx, y, h, top, eave, n, a, b, drop = 5 }) {
  const half = (t) => top + (eave - top) * (0.45 * t + 0.55 * t * t);
  carve(p, cx - eave, y, eave * 2, h + drop, (px, py) => {
    const t = (py - y) / h;
    const r = half(min(1, t));
    const uu = ((px - cx + r) / (r * 2)) * n;
    if (t < 0 || uu < 0 || uu >= n) return null;
    const f = (uu - floor(uu)) * 2 - 1;
    if (t <= 1) return [f * 0.42, -0.66 + t * 0.42, floor(uu), t];
    return py < y + h + drop * sqrt(1 - f * f) ? [f * 0.5, 0.2, floor(uu), t] : null;
  }, (t, k, v) => {
    const skin = mod(k, 2) ? b : a;
    return skin[v > 1 ? clamp(t, 1, 3) : clamp(t, 1, 4)];
  });
  for (let x = ceil(cx - eave); x < cx + eave; x++) if (p.opaque(x, y + h)) p.set(x, y + h, x < cx - eave * 0.3 ? P.sand3 : x < cx + eave * 0.5 ? P.yellow : P.honey);
  for (let k = 0; k <= n; k++) bulb(p, clamp(cx - eave + (k * eave * 2) / n, cx - eave + 1, cx + eave - 1), y + h + 1.5, "amber", 1);
  return p;
}

/** A hoop seen from in front and above. Draw its far side, then what it hangs on, then its near side. */
function hoop(p, cx, cy, rx, ry, c, near, thick = [1.6, 1.1], tilt = 0) {
  for (let y = floor(cy - ry - abs(tilt) * rx) - 1; y <= cy + ry + abs(tilt) * rx + 1; y++)
    for (let x = floor(cx - rx) - 1; x <= cx + rx + 1; x++) {
      const [a, b] = [x + 0.5, y + 0.5 + (x + 0.5 - cx) * tilt];
      if (near !== undefined && b > cy !== near) continue;
      if (inOval(a, b, cx, cy, rx, ry) && !inOval(a, b, cx, cy, rx - thick[0], ry - thick[1])) p.set(x, y, c[a < cx - rx * 0.4 ? 4 : b > cy && a > cx + rx * 0.3 ? 2 : 3]);
    }
  return p;
}

const TEDDY = {
  fur: ["bb.....bb", "bbbbbbbbb", ".bbbbbbb.", ".bbbbbbb.", ".bbbbbbb.", "..bbbbb..", ".bbbbbbb.", "bbbbbbbbb", "bbbbbbbbb", ".bbbbbbb.", ".bbb.bbb.", ".bb...bb."],
  face: [".........", ".........", ".........", "..k...k..", "...www...", "...wkw...", "..t...t..", "...ttt...", "...tTt..."],
};
function teddy(fur, bow = [P.pink, P.berry]) {
  const q = new Piece(11, 15);
  q.vline(5, 0, 2, P.sand3);
  press(q, 1, 2, TEDDY.fur, { b: fur }, { puff: 3 });
  return q.stamp(1, 2, TEDDY.face, { k: P.ink, w: P.white, t: bow[0], T: bow[1] });
}
/** A goldfish in a bag of water, somebody's by the end of the evening. */
const BAG = ["....y....", "....y....", "...p.p...", "....p....", "...bbb...", "..bWbbb..", ".bWbbbbs.", ".bWooobt.", ".bokoott.", ".bboooOt.", ".bbbbbss.", "..bbsss..", "...sss..."];
/** A starfish with a face, stuffed. */
const STAR = ["....y....", "....X....", "...XXX...", "...XXX...", "XXXXXXXXX", ".XkXXXkX.", "..XXkXX..", "..XXXXX..", ".XXX.XXX.", ".XX...XX."];

// The ducks to be hooked go round with the stream: two drawings of one duck, since the sun stays where it is.
const TO_RIGHT = [
  "...syyy..",
  "..syyyyy.",
  "..syyyyyo",
  "..yyyyyoO",
  "s..yyyh..",
  "ssyyyyyh.",
  "syyyyyyyh",
  "yyyhhhyyh",
  ".yyyyyyh.",
];
const TO_LEFT = [
  "..syyy...",
  ".syyyyy..",
  "oyyyyyh..",
  "oOyyyyh..",
  "..yyyh..s",
  ".syyyyyyh",
  "syyyyyyyh",
  "syyhhhyyh",
  ".yyyyyyh.",
];
/** What a duck makes of it all. One of them has seen what is in the middle. */
const LOOK = {
  right: ["Wk", "Wk"],
  left: ["kW", "kW"],
  happy: ["k.k", ".k."],
  stare: ["WWW", "WkW", "WWW"],
};
function duckling(left, look) {
  const q = new Piece(11, 12).stamp(1, 2, left ? TO_LEFT : TO_RIGHT, { s: P.sand3, y: P.yellow, h: P.honey, o: P.orange, O: P.terra2 });
  if (look === "stare") return q.stamp(5, 2, LOOK.stare, { W: P.white, k: P.ink }).stamp(8, 3, [".oo", ".ww", ".OO"], { o: P.orange, w: P.wine, O: P.terra2 }).stamp(3, 0, ["y.y", ".y."], { y: P.yellow });
  if (look === "happy") return q.stamp(left ? 3 : 5, 4, LOOK.happy, { k: P.ink });
  return q.stamp(left ? 3 : 6, 3, LOOK[left ? "left" : "right"], { W: P.white, k: P.ink });
}
const FIN = ["......gg.", "....gggG.", "...gggGG.", "..ggggG..", "..ggggG..", ".gggggG..", ".gggggGG.", "gggggggGG"];

/** The giant duck on the roof. The hook that could lift it has not been made. */
function bigDuck() {
  const [w, h] = [40, 26];
  const q = new Piece(w, h);
  const part = (draw, opts = {}) => {
    const one = new Piece(w, h);
    draw(one);
    put(q, one, 0, 0, { shadow: null, ...opts });
  };
  // its tail turned up to a point, the way a bath duck's is
  part((o) => tube(o, [[2, 4], [6.6, 8.6], [12, 13.4], [18, 17], [24, 17.5], [29, 16]], curve([[0, 0.9], [0.1, 1.9], [0.26, 4], [0.46, 6.4], [0.6, 6.9], [0.8, 6.8], [1, 5.6]]), M.yellow));
  part((o) => ball(o, 25.5, 8.5, 6.9, 6.6, M.yellow));
  // head and body are one piece of rubber: no line between them
  for (let y = 12; y < 18; y++) for (let x = 20; x < 32; x++) if (q.get(x, y) === edge(P.yellow) || q.get(x, y) === edge(P.honey) || q.get(x, y) === edge(P.s3)) q.set(x, y, x < 27 ? P.yellow : P.honey);
  part((o) => ball(o, 17, 16.8, 5.8, 3.6, M.yellow), { line: (c) => (c === P.s3 ? P.s2 : P.s3) });
  q.stamp(29, 7, ["..ooo...", ".oYYYoo.", "oYooooOO", "wwwwwww.", ".OOOOOO.", "..OOOO.."], { o: P.orange, Y: P.yellow, O: P.terra2, w: P.wine });
  q.stamp(26, 5, [".kk.", "kWkk", "kkkk", "kkkk", ".kk."], { k: P.ink, W: P.white });
  q.stamp(20, 4, [".WW", "WW.", "W.."], { W: P.white });
  return q;
}

// White paint by lamplight takes the colour of the lamp.
const WARM = { [P.white]: P.s7, [P.cream]: P.s7, [P.stone3]: P.s5, [P.stone2]: P.s4 };
/** A stall at night: whatever is under its roof has its colours back, brightest where the bulbs are nearest. */
export function lamplit(p, test, zone, warm = () => false) {
  for (let y = 0; y < p.h; y++)
    for (let x = 0; x < p.w; x++) {
      const c = p.get(x, y);
      if (c && test(x, y, c)) p.glow(x, y, shade((warm(x, y) && WARM[c]) || c, zone(x + 0.5, y + 0.5)));
    }
}
/**
 * What stands on a stall's roof at night: the string of bulbs lights it from under its chin, brightest below `low`. Its
 * top is left dark, and the glints the sun put on it go out.
 */
function footlit(p, low, top = 0) {
  relight(p, [-0.1, 0.84, 0.53], (x, y) => (y > low ? 0 : y > top ? 1 : null), { steps: [0.3, 0.5, 0.72, 0.92] });
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) if (p.get(x, y) === P.white && !p.clay[y * p.w + x]) p.lights.clear(x, y);
  return p;
}

/** Hook a duck: six of them going round in a tub, and a fin. */
function hookADuck() {
  const { w, cx } = STALL;
  const h = 92;
  const p = new Piece(w, h);
  const EAVE = 38;
  // the back of the stall, dark under its roof, between two painted posts
  p.rect(7, EAVE, 46, 28, P.plum1);
  for (let x = 12; x < 50; x += 9) p.vline(x, EAVE, 28, P.ink);
  for (const x of [5, 51]) p.rect(x, EAVE - 2, 4, 30, P.stone3).vline(x, EAVE - 2, 30, P.white).vline(x + 3, EAVE - 2, 30, P.stone1);
  // what you can win
  put(p, teddy(M.lilac), 11, EAVE + 4, { shadow: null });
  const star = new Piece(11, 12);
  press(star, 1, 1, STAR.map((r) => r.replace(/k/g, "X")), { X: M.pink, y: P.sand3 }, { puff: 3 }).stamp(1, 1, STAR, { X: null, y: null, k: P.wine });
  put(p, star, 25, EAVE + 3, { shadow: null });
  put(p, cut(BAG, { p: P.pink, b: P.sea4, W: P.white, s: P.sea3, o: P.orange, O: P.terra2, t: P.terra3, k: P.ink, y: P.sand3 }), 38, EAVE + 1, { shadow: null });
  // the tub, with one brass hoop round it
  const tub = new Piece(w, h);
  const [ty, R, flat] = [65, 28, 0.46];
  lathe(tub, cx, ty, [[0, R - 1], [0.8, R], [2.6, R], [3.4, R - 1.4], [13, R - 2.6]], (t, u, v) => {
    if (v < 3) return M.white[clamp(t + 1, 1, 5)];
    if (v > 6 && v < 8.6) return M.gold[clamp(t, 1, 4)];
    const seam = mod(u + 5, 15) < 1.6 || (v > 8.6 && v < 9.6);
    return M.wood[clamp(t, 2, 3) + (seam ? -1 : 0)];
  }, { flat, soft: false, open: true });
  const [rx, ry] = [R - 2.6, R * flat - 1.6];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [a, b] = [x + 0.5, y + 0.5];
      if (!inOval(a, b, cx, ty, rx, ry)) continue;
      tub.set(x, y, !inOval(a, b, cx, ty + 2, rx, ry) ? P.s2 : inOval(a - 2.6, b - 2, cx, ty + 2, rx, ry) ? P.sea2 : P.sea1);
    }
  ripple(tub, cx + 1, ty + 3, 11, 5, P.sea3, [[20, 110], [140, 220], [300, 350]]);
  ripple(tub, cx, ty + 2, 21, 9, P.sea3, [[78, 104], [148, 168], [12, 30]]);
  put(p, tub, 0, 0, { shadow: null });
  // five go round and round and think of nothing; the sixth has stopped, and turned
  const shark = new Piece(11, 10).stamp(1, 1, FIN, { g: P.slate3, G: P.slate2 });
  const swim = [[196, 0, "open"], [247, 0, "happy"], [298, 0, "open"], [344, 1, "open"], [124, 0, "stare"], [56, 1, "happy"]].map(([d, ...how]) => [...around(cx, ty + 2, rx - 5.6, ry - 2.4, d), ...how]).sort((a, b) => a[1] - b[1]);
  swim.forEach(([x, y, left, look], i) => {
    if (i === 4) {
      put(p, shark, cx - 5, ty - 6, { shadow: null });
      p.hline(cx - 5, ty + 3, 13, P.white).hline(cx - 2, ty + 4, 12, P.sea4);
    }
    put(p, duckling(left, look), round(x) - 5, round(y) - 10, { shadow: null });
    p.hline(round(x) - 5, round(y) + 1, 11, P.sea4).hline(round(x) - 4, round(y) + 1, 5, P.white);
  });
  // at night the lamps under the roof shine down on all of it
  lamplit(p, () => true, (x, y) => (inOval(x, y, cx, ty - 4, 25, 18) ? 0 : y < ty + 14 ? 1 : 2), (x, y) => y > ty + 8 || !inOval(x, y, cx, ty, 24, 24));
  // the roof, and the duck on it
  const roof = new Piece(w, h);
  tent(roof, { cx, y: 20, h: EAVE - 21, top: 19, eave: 29, n: 7, a: M.sea, b: M.white });
  put(p, roof, 0, 0, { shadow: [2, 4] });
  put(p, footlit(bigDuck(), 16), 8, 1, { shadow: [2, 2] });
  p.outline(selective);
  behind(p, (x, y) => inOval(x, y, cx + 2.4, ty + 13, R, R * flat + 1.4), P.stone2);
  return p;
}

const BOTTLE = ["..nnn..", "..nnn..", "..ggg..", "..ggg..", "..ggg..", ".ggggg.", "ggggggg", "ggggggg", "ggggggg", "ggggggg", "ggggggg", "ggggggg", ".ggggg."];
function bottle(skin, hat) {
  const q = new Piece(9, 15);
  press(q, 1, 1, BOTTLE, { n: hat, g: skin }, { puff: 3 });
  return q.vline(2, 8, 3, P.white);
}

/** The one nobody is supposed to hoop. It has been there since they opened, and has stopped saying anything. */
function goose() {
  const [w, h] = [26, 28];
  const q = new Piece(w, h);
  const part = (draw, opts = {}) => {
    const one = new Piece(w, h);
    draw(one);
    put(q, one, 0, 0, { shadow: null, ...opts });
  };
  part((o) => tube(o, [[23.6, 16], [20, 20.5], [14, 21.8], [9.5, 21]], curve([[0, 1], [0.25, 4], [0.6, 5.4], [1, 4.6]]), M.white));
  const hoops = [[10.6, M.pink], [14, M.sea], [17.4, M.yellow]];
  for (const [y, c] of hoops) hoop(q, 9, y, 5.6, 2, c, false);
  part((o) => tube(o, [[10, 21], [9, 16], [8.8, 10], [9, 6]], 2.4, M.white));
  part((o) => ball(o, 9, 5, 4.2, 3.9, M.white));
  q.stamp(1, 4, ["..ooo", "oooooo", "OOOO"], { o: P.orange, O: P.terra2 });
  q.stamp(7, 2, ["llll.", "pppp.", "WkkW."], { l: P.stone2, p: P.plum2, k: P.ink, W: P.white }); // three hoops round her neck, and not a word
  for (const [y, c] of hoops) {
    const near = new Piece(w, h);
    put(q, hoop(near, 9, y, 5.6, 2, c, true), 0, 0, { shadow: null, line: false });
  }
  part((o) => ball(o, 17, 20.6, 4.8, 2.8, M.white));
  return q;
}

/** The bottle on the roof, and the hoop that somebody got over it after all. */
function bigBottle() {
  const [w, h] = [34, 38];
  const q = new Piece(w, h);
  const cx = 17;
  const ring = (near) => hoop(new Piece(w, h), cx, 12.4, 15.4, 5.4, M.pink, near, [3.2, 2.2], 0.26);
  put(q, ring(false), 0, 0, { shadow: null });
  const glass = new Piece(w, h);
  lathe(glass, cx, 2.4, [[0, 2.4], [0.8, 3.4], [3, 3.4], [3.4, 2.4], [10.6, 2.8], [13.4, 4.4], [16.6, 8], [19.4, 10], [21, 10.4], [29, 10.4], [30, 9.6]], (t, u, v) => {
    if (v < 3.2) return M.gold[clamp(t, 1, 4)];
    const label = v > 20.6 && v < 28.4 && u > 42 && u < 138;
    return (label ? M.white : M.green)[clamp(label ? t + 1 : t, 1, 4)];
  }, { flat: 0.34 });
  // orangeade, or it was
  glass.stamp(cx - 3, 25, ["..ll..", ".oool.", "oyoooO", "oooooO", ".oooO."], { o: P.orange, y: P.yellow, O: P.terra2, l: P.leaf2 });
  glass.stamp(cx - 8, 19, ["..W", ".WW", "WW."], { W: P.white }).vline(cx - 2, 7, 4, P.leaf4);
  put(q, glass, 0, 0, { shadow: null });
  return put(q, ring(true), 0, 0, { shadow: [0, 1] });
}

/** What people have paid so far. */
const TIN = ["...yY....", ".yYyyYyy.", "yYyyyyyhh", "wwwwwwwss", "wssssssdd", "wssssssdd", "wssssssdd", "wssssssdd", ".sssssdd."];

/** Hoopla: three hoops a go. */
function hoopla() {
  const { w, cx } = STALL;
  const h = 96;
  const p = new Piece(w, h);
  const [EAVE, TOP] = [39, 72];
  p.rect(7, EAVE, 46, 35, P.plum1);
  for (let x = 12; x < 50; x += 9) p.vline(x, EAVE, 28, P.ink);
  for (const x of [5, 51]) p.rect(x, EAVE - 2, 4, 40, P.stone3).vline(x, EAVE - 2, 40, P.white).vline(x + 3, EAVE - 2, 40, P.stone1);
  // one step with a cloth over it, and what stands there
  p.rect(9, 64, 42, 4, P.pinkL).rect(9, 68, 42, 6, P.berry).hline(9, 68, 42, P.pink);
  for (const [x, glass, hat, won] of [[9, M.green, M.gold], [18, M.sea, M.white, M.yellow]]) {
    if (won) hoop(p, x + 4.5, 56.5, 5.4, 2.2, won, false);
    put(p, bottle(glass, hat), x, 52, { shadow: [1, 0] });
    if (won) put(p, hoop(new Piece(w, h), x + 4.5, 56.5, 5.4, 2.2, won, true), 0, 0, { shadow: null, line: shade });
  }
  put(p, goose(), 24, 43, { shadow: [1, 0] });
  // the counter bows towards whoever is throwing. Its corners are worn round, and the end away from the sun is in shade
  const bar = new Piece(w, h);
  const bow = (x) => round(2.4 - ((x - 29.5) * (x - 29.5) * 2.6) / 841);
  for (let x = 1; x < 59; x++) {
    const end = min(x - 1, 58 - x);
    const [edgeY, foot] = [TOP + 5 + bow(x), 92 + bow(x) - ([4, 2, 1, 1][end] ?? 0)];
    for (let y = TOP + (end ? 0 : 1); y < foot; y++) {
      const dim = x > 30 + (y - TOP) * 0.8;
      bar.set(x, y, y < edgeY ? (dim ? P.stone3 : P.white) : y < edgeY + 2 ? (x > 39 ? P.stone1 : P.stone2) : x < 4 ? P.lilac : x > 41.5 - (y - 78) * 0.25 ? P.plum2 : P.violet);
    }
  }
  for (const [x, c] of [[13, M.pink], [30, M.yellow], [47, M.sea]]) {
    const one = new Piece(w, h);
    hoop(one, x, 84.6 + bow(x), 5.6, 5, x > 40 ? c.map((v) => shade(v)) : c, undefined, [2, 2]);
    put(bar, one, 0, 0, { shadow: [1, 1], line: () => P.plum1 });
  }
  put(p, bar, 0, 0, { shadow: null });
  for (const [x, y, c] of [[14, 76.5, M.pink], [14, 74.5, M.yellow], [14, 72.5, M.sea], [35.5, 75.4, M.orange]]) {
    const one = new Piece(w, h);
    if (x < 20) for (let j = 64; j < 84; j++) for (let i = 4; i < 24; i++) if (inOval(i + 0.5, j + 0.5, 14, y, 6, 2.2)) one.set(i, j, P.stone2);
    hoop(one, x, y, x < 20 ? 7 : 8, x < 20 ? 3 : 3.8, c, undefined, [2, 1.4]);
    put(p, one, 0, 0, { shadow: [1, 1], line: () => c[1] });
  }
  put(p, cut(TIN, { y: P.yellow, Y: P.sand3, h: P.honey, w: P.white, s: P.slate4, d: P.slate3 }), 45, 66, { shadow: [1, 1] });
  lamplit(p, () => true, (x, y) => (y < 70 || inOval(x, y, cx, 70, 25, 10) ? 0 : 1), (x, y) => y > 70 || x < 10 || x > 49);
  const roof = new Piece(w, h);
  tent(roof, { cx, y: 21, h: EAVE - 22, top: 19, eave: 29, n: 7, a: M.orange, b: M.white });
  put(p, roof, 0, 0, { shadow: [2, 4] });
  // a bear hangs at the corner, where people can see what they won't be taking home
  const bear = teddy(M.pink, [P.sea3, P.sea1]);
  lamplit(bear, () => true, () => 0);
  put(p, bear, 49, EAVE + 5, { shadow: [1, 1] });
  put(p, footlit(bigBottle(), 24, 12), 11, 0, { shadow: [2, 2] });
  p.outline(selective);
  behind(p, (x, y) => y > 80 - x * 0.06 && bar.opaque(floor(x - 3), floor(y - 2)), P.stone2);
  return p;
}

// =====================================================================================================================
// The letters
// =====================================================================================================================

const rowsOf = (s) => s.split("|").flatMap((r) => Array(parseInt(r)).fill(r.split(" ")[1]));
/** Each letter's front, 11 wide and 25 tall, its rows told by how many there are of each; then where its bulbs sit. */
const ABC = {
  H: [rowsOf("10 XXXX...XXXX|4 XXXXXXXXXXX|11 XXXX...XXXX"), [[1, 1], [8, 1], [1, 8], [8, 8], [5, 11], [1, 15], [8, 15], [1, 21], [8, 21]]],
  E: [rowsOf("4 XXXXXXXXXXX|6 XXXX.......|4 XXXXXXXXX..|7 XXXX.......|4 XXXXXXXXXXX"), [[1, 1], [7, 1], [1, 6], [1, 11], [6, 11], [1, 16], [1, 22], [7, 22]]],
  A: [rowsOf("1 ..XXXXXXX..|1 .XXXXXXXXX.|2 XXXXXXXXXXX|8 XXXX...XXXX|4 XXXXXXXXXXX|9 XXXX...XXXX"), [[2, 2], [7, 2], [1, 8], [8, 8], [5, 13], [1, 15], [8, 15], [1, 21], [8, 21]]],
  R: [rowsOf("1 XXXXXXXXX..|1 XXXXXXXXXX.|2 XXXXXXXXXXX|6 XXXX...XXXX|2 XXXXXXXXXXX|1 XXXXXXXXXX.|2 XXXXXXXXX..|1 XXXXXXXXXX.|9 XXXX...XXXX"), [[1, 1], [7, 1], [8, 6], [1, 8], [5, 11], [1, 15], [8, 16], [1, 21], [8, 21]]],
  T: [rowsOf("4 XXXXXXXXXX.|21 ...XXXX...."), [[1, 1], [4, 1], [7, 1], [4, 8], [4, 15], [4, 21]]],
  S: [rowsOf("1 ..XXXXXXX..|1 .XXXXXXXXX.|2 XXXXXXXXXXX|2 XXXX...XXXX|3 XXXX.......|1 XXXXXXXX...|1 XXXXXXXXXX.|1 .XXXXXXXXXX|1 ...XXXXXXXX|4 .......XXXX|3 XXXX...XXXX|2 XXXXXXXXXXX|1 .XXXXXXXXX.|1 ..XXXXXXX.."), [[7, 1], [2, 2], [1, 8], [5, 11], [8, 15], [7, 21], [2, 21]]],
};
/**
 * What each is painted in: its front, the lip round it, its top, its side, and its side where the sun can't get in.
 * The painter hasn't got to the last of them.
 */
const PAINT = {
  pink: [P.pink, P.pinkL, P.pinkP, P.berry, P.wine],
  violet: [P.violet, P.lilac, P.lilacP, P.plum1, P.plum1],
  primer: [P.stone3, P.cream, P.white, P.stone1, P.stone1],
};
/**
 * One letter, its front's top left corner at (x, y): three deep, so there is something to lean on. At night its front
 * is all alight and its top half so; its sides stay dark, and the word stands out of them.
 */
function letter(p, x, y, [rows, bulbs], paint) {
  const cell = (i, j) => rows[j]?.[i] === "X";
  const on = (i, j) => cell(i, j) && !(cell(i - 1, j) !== cell(i + 1, j) && cell(i, j - 1) !== cell(i, j + 1)); // corners off
  const one = new Piece(p.w, p.h);
  for (const [a, b] of [[3, -2], [2, -1], [1, -1], [0, 0]])
    for (let j = 0; j < rows.length; j++)
      for (let i = 0; i < 11; i++) {
        if (!on(i, j)) continue;
        const [front, lip, top, side, well] = PAINT[paint(i, j)];
        const above = !on(i, j - 1);
        const c = a ? (above || on(i + 1, j) ? top : rows[j].indexOf("X", i + 1) > 0 ? well : side) : above || !on(i - 1, j) ? lip : front;
        one.set(x + i + a, y + j + b, c);
        if (c !== side && c !== well) one.glow(x + i + a, y + j + b, shade(c, a ? 1 : 0));
      }
  for (let i = 0, a = x + rows[0].indexOf("X") + 4; i < 3; i++) one.set(a + i, y - 2, P.white).glow(a + i, y - 2, shade(PAINT[paint(i, 0)][2]));
  put(p, one, 0, 0, { shadow: null });
  for (const [i, j] of bulbs) bulb(p, x + i + 1, y + j + 1, "amber", 1, [P.cream, P.cream, P.honey]);
}
/** Its shadow on the sand: the letter itself laid down, a quarter as long as it is tall. */
const thrown = (x, foot, [rows]) => (a, b) => {
  const z = (b - foot) * 4.4;
  const i = a - x - z * 0.25;
  return b > foot && z < 25 && [0, 1.5, 3].some((k) => rows[24 - floor(z)]?.[floor(i - k)] === "X");
};

/** The painter's ladder, 16 wide: near enough to an A that nobody has minded. */
function ladder(p, x, y) {
  const one = new Piece(p.w, p.h);
  const rail = (a, b, c) => {
    for (let j = 0; j < 27; j++) {
      const i = round(a + ((b - a) * j) / 26);
      one.set(x + i, y + j, c[4]).set(x + i + 1, y + j, c[3]).set(x + i + 2, y + j, c[2]).set(x + i + 3, y + j, c[1]);
    }
  };
  for (const j of [6, 12, 18]) {
    const out = round((4 * j) / 26);
    one.rect(x + 6 - out, y + j, 4 + out * 2, 2, P.s7).rect(x + 6 - out, y + j + 2, 4 + out * 2, 1, P.s3);
  }
  rail(3.4, -0.6, M.wood);
  rail(8.6, 12.6, M.wood);
  one.rect(x + 2, y - 2, 12, 2, P.s7).rect(x + 2, y, 12, 1, P.s3);
  put(p, one, 0, 0, { shadow: null });
  for (const j of [4, 11, 18, 24]) for (const s of [0, 1]) bulb(p, x + (s ? 11 + (4 * j) / 26 : 5 - (4 * j) / 26) + 0.4, y + j, "amber", 2);
  // his brush, stood in his pot, and the paint that went over the side
  const brush = new Piece(p.w, p.h);
  tube(brush, [[x + 9.5, y - 6], [x + 13.4, y - 12.6]], 1.1, M.wood, { soft: false });
  put(p, brush, 0, 0, { shadow: null });
  const pot = new Piece(p.w, p.h);
  pot.stamp(x + 3, y - 9, [".vvvvvvvv.", "vVVVVVVVVv", "wvvvvvvvvs", "wwvwwvvwss", "wwvwwvvwss", "wwwwwwvwss", "wwwwwwvwss", ".wwwwwwss."], { v: P.violet, V: P.lilac, w: P.white, s: P.stone2 });
  put(p, pot, 0, 0, { shadow: null });
  p.vline(x + 9, y - 1, 5, P.violet).set(x + 9, y + 3, P.lilac);
}

/** HEARTSEASE, for photographs. The second A is away being mended, and the painter has gone for his tea. */
function letters() {
  const [w, h] = [172, 48];
  const p = new Piece(w, h);
  const feet = 42;
  const sunk = [0, 1, 0, 1, 0, 1, 0, 0, 1, 0];
  const at = (i) => 1 + i * 17;
  const half = (i, j) => (j < 11 + [4, 4, 1, 1, 6, 6, 2, 1, 1, 4, 4][i] ? "violet" : "primer");
  const word = [..."HEARTSE.SE"].map((k) => ABC[k]);
  word.forEach((k, i) => (k ? letter(p, at(i), feet - 25 + sunk[i], k, i < 6 ? () => "pink" : i === 9 ? half : () => "violet") : ladder(p, at(i) - 1, feet - 26)));
  p.outline((x, y, c) => (c === P.white && y < feet - 20 ? (x < at(6) - 2 ? P.berry : P.violet) : c === P.berry ? P.wine : edge(c)));
  // the wind has been: each stands a little way into the sand, some with a drift against them
  word.forEach((k, i) => {
    const [x, foot] = [at(i), feet + sunk[i]];
    for (let a = -3; a < 17; a++) for (let b = 0; b < 4; b++) if ((a > -2 && a < 15) || !k) p.clear(x + a, foot + b);
  });
  word.forEach((k, i) => k && behind(p, thrown(at(i), feet + sunk[i], k), P.sand1));
  for (const [i, dx, rx, ry] of [[0, 0, 6, 3], [1, 12, 5, 2.5], [3, 1, 7, 3.5], [5, 10, 6, 3], [6, 0, 5, 2.5], [7, 13, 6, 3], [9, 11, 6, 3.5]]) {
    const [cx, cy] = [at(i) + dx, feet + sunk[i] + 1];
    for (let y = floor(cy - ry); y < cy + 1.5; y++)
      for (let x = floor(cx - rx); x <= cx + rx; x++) if (inOval(x + 0.5, y + 0.5, cx, cy, rx, y < cy ? ry : 1.5)) p.set(x, y, inOval(x + 1.5, y + 1.7, cx, cy, rx, y < cy ? ry : 1.5) ? P.sand2 : P.sand3);
  }
  return p;
}

// =====================================================================================================================
// The sprites
// =====================================================================================================================

/** Standing on `w` by `h` tiles: the picture's bottom edge is the footprint's, and it may spread past both sides. */
export function standing(name, pix, w, h, more = {}) {
  return { name, pix, anchor: [(pix.w - w * 16) >> 1, pix.h - h * 16], ...more };
}

/** The same, with what shines on it at night and the colour it throws on the ground in front of it. */
export const lit = (s, spill) => ({ ...s, lights: shine(s.pix), spill });

export function sprites() {
  return [
    ...[0, 1].map((f) => lit(standing(`fountain.${f}`, fountain(f), 5, 4), "#86b4e0")),
    lit(standing("carousel", carousel(), 5, 4), "#ffd0a0"),
    lit(standing("stall.0", hookADuck(), 3, 2), "#e8c08a"),
    lit(standing("stall.1", hoopla(), 3, 2), "#e8c08a"),
    lit({ ...standing("letters", letters(), 10, 1), anchor: [0, 32] }, "#e8c08a"),
  ];
}
