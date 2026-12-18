/**
 * Old Town's things: the clock tower people meet under, the well, and what stands about the lanes. The first half is the
 * workshop Neon Mile's things (neon.mjs) are made in too.
 *
 * Everything is modelled, not coloured in: a volume knows which way each of its pixels faces, a stuff knows its six
 * tones, and one sun, up on the left, picks between them in a few clean shapes. A thing is put together from parts, the
 * furthest from us first; each part throws its shade on what it stands on and wears a line in a dark of its own colour.
 */
import { LIGHT, P, edge, selective, shade } from "../palette.mjs";
import { Pix, hex, icos, isin, rgba } from "../pix.mjs";
import { Tones, crown, leafPoints } from "./trees.mjs";

const { abs, ceil, floor, max, min, round, sqrt } = Math;

// =====================================================================================================================
// The workshop: stuffs
// =====================================================================================================================

/** Six tones of one stuff, dark to light: deep shade, shade, the stuff itself, light, bright, and its highlight. */
const stuff = (names) => ({ tones: names.split(" ").map((n) => P[n]) });
export const M = {
  stone: stuff("plum1 stone0 stone1 stone2 stone3 cream"),
  sandstone: stuff("plum1 stone0 stone1 s5 s7 cream"),
  cream: stuff("stone1 stone2 stone3 cream white white"),
  copper: stuff("navy sea1 sea2 sea3 sea4 white"),
  mint: stuff("sea1 sea2 sea3 sea4 white white"),
  gold: stuff("s1 s3 honey yellow sand3 white"),
  yellow: stuff("s3 honey yellow sand3 white white"),
  pink: stuff("wine berry pink pinkL pinkP white"),
  berry: stuff("plum1 wine berry pink pinkL pinkP"),
  violet: stuff("ink plum1 violet lilac lilacP white"),
  lilac: stuff("plum1 violet lilac lilacP white white"),
  blue: stuff("ink navy blue blueL lilacP white"),
  sky: stuff("navy blue blueL lilacP white white"),
  terra: stuff("wine terra1 terra2 terra3 s7 cream"),
  orange: stuff("terra1 terra2 orange yellow sand3 white"),
  timber: stuff("s0 s1 s2 s3 s4 s5"),
  pine: stuff("s1 s2 s3 s4 s5 s7"),
  iron: stuff("ink coal slate1 slate2 slate3 slate4"),
  steel: stuff("slate1 slate2 slate3 slate4 white white"),
  leaf: stuff("ink leaf0 leaf1 leaf2 leaf3 leaf4"),
};
/** A stuff with a pattern: `fn(u, v, tone, r)` answers another tone (a number) or a colour outright. */
export const grained = (m, fn) => ({ tones: m.tones, grain: fn });
const inkOf = (m, tone, u, v, r) => {
  while (typeof m === "function") m = m(u, v, r);
  const k = m.grain ? m.grain(u, v, tone, r) : tone;
  return typeof k === "string" ? k : m.tones[max(0, min(5, k))];
};
/** A steady number from 0 to 1 for a pair of whole numbers: chance that deals the same hand on every machine. */
export const dice = (x, y, salt = 0) => {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(salt | 0, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
export const within = (x, y, cx, cy, rx, ry = rx) => {
  const u = (x + 0.5 - cx) / rx;
  const v = (y + 0.5 - cy) / ry;
  return u * u + v * v <= 1;
};

// =====================================================================================================================
// The workshop: a thing and its parts
// =====================================================================================================================

// What lamplight does to what it falls on, near the lamp, further off, and at the edge of its reach.
const FALL = {
  amber: ["#ffe9b4", "#efa276", "#9f74a0"],
  window: ["#ffedc0", "#f0aa82", "#a27aa6"],
  pink: ["#ffaad2", "#d975b8", "#8f68b4"],
  cyan: ["#a8fff6", "#68c0de", "#678cca"],
  green: ["#c8ffb0", "#7acc9c", "#6c92b6"],
  violet: ["#dccaff", "#ab94ea", "#837ac8"],
};
// Lit things stay on the palette too: the town's own colours and its lamps', so the night adds nothing to the count.
const LAMPLIT = [...Object.values(P), ...Object.values(LIGHT).flatMap((l) => [l.core, l.hot])].map((c) => [hex(rgba(c)), ...rgba(c)]);
// Wood by lamplight is still wood: left to itself it would drift off to brick.
const WOOD = new Set([P.s0, P.s1, P.s2, P.s3, P.s4, P.s5, P.s7, P.sand1, P.sand2]);
const WARM = new Set([...WOOD, P.honey, P.yellow, P.sand3]);
const known = new Map();
/** A day colour as it looks in the light called `light`: step 0 is close to the lamp, 2 the last of it. */
function litBy(c, light, step = 0) {
  const key = `${c}${light}${step}`;
  if (known.has(key)) return known.get(key);
  const a = rgba(c);
  const b = rgba(FALL[light][step]);
  const haze = [0.14, 0.08, 0.03][step];
  const [r, g, l] = [0, 1, 2].map((i) => ((a[i] / 255) * (1 - haze) + haze) * b[i]);
  let out = null;
  let least = Infinity;
  for (const [name, R, G, B] of LAMPLIT) {
    if ((light === "amber" || light === "window") && WOOD.has(c) && !WARM.has(name)) continue;
    const m = (r + R) / 2;
    const d = (2 + m / 256) * (r - R) * (r - R) + 4 * (g - G) * (g - G) + (2 + (255 - m) / 256) * (l - B) * (l - B);
    if (d < least) [least, out] = [d, name];
  }
  known.set(key, out);
  return out;
}

/** A thing in the making: its day picture and, the same size, what shines at night. A later part hides the light behind it. */
export class Thing {
  constructor(w, h) {
    this.w = w;
    this.h = h;
    this.day = new Pix(w, h);
    this.lit = new Pix(w, h);
    this.lamps = []; // [x, y, light, reach]: what colours the things beside it at night
    this.dark = new Uint8Array(w * h); // what stands against a light and stays a silhouette
  }
  get(x, y) {
    return this.day.get(floor(x), floor(y));
  }
  solid(x, y) {
    return this.day.opaque(floor(x), floor(y));
  }
  set(x, y, c) {
    if (c) {
      this.day.set(floor(x), floor(y), c);
      this.lit.clear(floor(x), floor(y));
      if (this.day.inside(floor(x), floor(y))) this.dark[floor(y) * this.w + floor(x)] = 0;
    }
    return this;
  }
  rect(x, y, w, h, c) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c);
    return this;
  }
  line(x0, y0, x1, y1, c) {
    Pix.prototype.line.call({ set: (x, y) => this.set(x, y, c) }, round(x0), round(y0), round(x1), round(y1), c);
    return this;
  }
  /** ASCII art: a letter is a colour, or [day, night] where it shines. */
  stamp(x, y, rows, legend, flip = false) {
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
  /** One pixel that shines at night, whatever the day has there. */
  glow(x, y, c) {
    if (c) {
      this.lit.clear(floor(x), floor(y));
      this.lit.set(floor(x), floor(y), c);
    }
    return this;
  }
  /** One pixel of a lamp: it shines in `c` and colours what is within `reach` pixels with the light called `light`. */
  lamp(x, y, c, light, reach = 3) {
    this.glow(x, y, c);
    if (reach) this.lamps.push([floor(x), floor(y), light, reach]);
    return this;
  }
  /**
   * Stand a part on this thing: its shade falls `shadow` [right, down] pixels on what is there, and a line parts it from
   * what is behind: in a dark of its own colour, or with `line: "soft"` only a step darker than itself. `dark`: it stands
   * against a light, and no lamp reaches this side of it.
   */
  put(part, x = 0, y = 0, { shadow = [1, 1], line = "edge", dark = false } = {}) {
    const { day, lit } = part;
    if (shadow) {
      const [sx, sy] = shadow;
      for (let j = 0; j < part.h; j++)
        for (let i = 0; i < part.w; i++) {
          if (!day.opaque(i, j) || day.opaque(i + sx, j + sy)) continue;
          const c = this.get(x + i + sx, y + j + sy);
          if (c) this.day.set(x + i + sx, y + j + sy, shade(c));
        }
    }
    if (line)
      for (let j = -1; j <= part.h; j++)
        for (let i = -1; i <= part.w; i++) {
          if (day.opaque(i, j) || !this.solid(x + i, y + j)) continue;
          const next = [[0, -1], [1, 0], [0, 1], [-1, 0]].find(([a, b]) => day.opaque(i + a, j + b));
          if (next) {
            const c = day.get(i + next[0], j + next[1]);
            this.set(x + i, y + j, line === "soft" ? shade(c) : edge(c));
          }
        }
    for (let j = 0; j < part.h; j++)
      for (let i = 0; i < part.w; i++) {
        if (day.opaque(i, j)) this.set(x + i, y + j, day.get(i, j));
        if (lit.opaque(i, j)) this.glow(x + i, y + j, lit.get(i, j));
        else if (day.opaque(i, j) && (dark || part.dark[j * part.w + i]) && this.day.inside(x + i, y + j)) this.dark[(y + j) * this.w + x + i] = 1;
      }
    for (const [a, b, ...how] of part.lamps) this.lamps.push([x + a, y + b, ...how]);
    return this;
  }
  /** Draw a part on a sheet of its own, the size of this one, and stand it where it was drawn. */
  part(draw, more) {
    const one = new Thing(this.w, this.h);
    draw(one);
    return this.put(one, 0, 0, more);
  }
  /** Paint only where nothing is drawn yet: what is behind everything, and the shadow on the ground. */
  behind(test, c) {
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) if (!this.solid(x, y) && test(x, y)) this.day.set(x, y, typeof c === "function" ? c(x, y) : c);
    return this;
  }
  /** Shade what is drawn, a step down its own ramp, where `test` says. */
  shade(test, steps = 1) {
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) if (this.solid(x, y) && test(x, y)) this.day.set(x, y, shade(this.get(x, y), steps));
    return this;
  }
  outline(c = selective) {
    const { w, h, day, dark } = this;
    const was = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) was[y * w + x] = day.opaque(x, y) ? 1 : 0;
    day.outline(c);
    // the line round something no lamp reaches is out of its reach too
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        if (was[y * w + x] || !day.opaque(x, y)) continue;
        const beside = [[0, -1], [1, 0], [0, 1], [-1, 0]].filter(([i, j]) => day.inside(x + i, y + j)).map(([i, j]) => (y + j) * w + x + i).filter((k) => was[k]);
        if (beside.length && beside.every((k) => dark[k])) dark[y * w + x] = 1;
      }
    return this;
  }
  /** Light what is drawn in the light called `light`, where `test` says, unless it shines already. */
  flood(light, step, test) {
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) if (this.solid(x, y) && !this.lit.opaque(x, y) && test(x, y)) this.glow(x, y, litBy(this.get(x, y), light, step));
    return this;
  }
  /** Every lamp colours what is near it, in three clean steps, and the air beside it in one. */
  spread() {
    const best = new Map();
    for (const [sx, sy, light, reach] of this.lamps) {
      if (!this.lit.opaque(sx, sy)) continue; // something was stood in front of it
      for (let dy = -reach; dy <= reach; dy++)
        for (let dx = -reach; dx <= reach; dx++) {
          const [x, y] = [sx + dx, sy + dy];
          if (!this.day.inside(x, y) || this.lit.opaque(x, y) || this.dark[y * this.w + x]) continue;
          const k = 1 - sqrt(dx * dx + dy * dy) / (reach + 0.6);
          const key = y * this.w + x;
          if (k > 0 && k > (best.get(key)?.[0] ?? 0)) best.set(key, [k, light, (1 - k) * (reach + 0.6)]);
        }
    }
    for (const [key, [k, light, far]] of best) {
      const [x, y] = [key % this.w, floor(key / this.w)];
      const c = this.day.get(x, y);
      if (c) this.lit.set(x, y, litBy(c, light, k > 0.66 ? 0 : k > 0.33 ? 1 : 2));
      else if (k > 0.6 && far < 3.2) this.lit.set(x, y, LIGHT[light].halo);
    }
    return this;
  }
}

/** The finished picture, standing on `cols` by `rows` tiles with `left` pixels over their left side. */
export function standing(name, t, cols, rows, { left = (t.w - cols * 16) >> 1, spill } = {}) {
  const shines = t.lamps.length > 0 || t.lit.bounds();
  if (shines) t.spread();
  return { name, pix: t.day, anchor: [left, t.h - rows * 16], ...(shines ? { lights: t.lit, spill } : {}) };
}

/** Whether a map has asked for this one: as `decor` (by kind), or among the `things` made from it (by name). */
export const wanted = (world, name) => [...(world?.decor ?? []).map((d) => d.kind), ...(world?.things ?? []).map((t) => t.name)].includes(name);

// =====================================================================================================================
// The workshop: volumes
// =====================================================================================================================

/** How much light a surface facing (nx, ny) catches, -1 to 1: the sun is up, on the left, and on our side of things. */
export const sun = (nx, ny) => -0.5 * nx - 0.62 * ny + 0.604 * sqrt(max(0, 1 - nx * nx - ny * ny));
const STEPS = [-0.28, 0.14, 0.7, 0.93];

/**
 * Shade any shape: `at(x, y)` is asked about the middle of every pixel in the box and answers null, or [nx, ny, u, v]:
 * which way the surface faces there, and where on the surface that is (for the pattern).
 */
export function model(t, x0, y0, w, h, at, m, { steps = STEPS, bounce = true } = {}) {
  [x0, y0, w, h] = [floor(x0), floor(y0), ceil(w) + 1, ceil(h) + 1];
  const spots = [];
  const tone = new Int8Array(w * h).fill(-1);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const s = at(x0 + i + 0.5, y0 + j + 0.5);
      if (!s) continue;
      const l = sun(s[0], s[1]);
      let k = 0;
      while (k < 4 && l > steps[k]) k++;
      // the ground throws a little light back up, so the far rim of a round thing is never its darkest part
      if (bounce && k === 0 && s[0] * 0.5 + s[1] * 0.62 > 0.74) k = 1;
      tone[j * w + i] = k;
      spots.push([i, j, s[2] ?? 0, s[3] ?? 0, s[4] ?? 0]);
    }
  // A pixel alone in its tone joins a neighbour: the smallest mark is two.
  for (let pass = 0; pass < 2; pass++)
    for (const [i, j] of spots) {
      const near = [i > 0 ? tone[j * w + i - 1] : -1, i < w - 1 ? tone[j * w + i + 1] : -1, j > 0 ? tone[(j - 1) * w + i] : -1, j < h - 1 ? tone[(j + 1) * w + i] : -1].filter((n) => n >= 0);
      if (near.length && !near.includes(tone[j * w + i])) tone[j * w + i] = near[0];
    }
  for (const [i, j, u, v, r] of spots) t.set(x0 + i, y0 + j, inkOf(m, tone[j * w + i], u, v, r));
  return t;
}

/** A curved stroke of light near the top left of anything round and shiny. */
function gloss(t, cx, cy, rx, ry, c = P.white, { from = 0.56, to = 0.78, wide = 0.84 } = {}) {
  for (let y = floor(cy - ry); y <= cy; y++)
    for (let x = floor(cx - rx); x <= cx + rx * 0.3; x++) {
      const dx = (x + 0.5 - cx) / rx;
      const dy = (y + 0.5 - cy) / ry;
      const r = sqrt(dx * dx + dy * dy);
      if (!r || !t.solid(x, y)) continue;
      const along = (dx * -0.66 + dy * -0.75) / r;
      if (along > wide && r > from + ((1 - along) / (1 - wide)) * (to - from) * 0.4 && r < to) t.set(x, y, c);
    }
  return t;
}
export function ball(t, cx, cy, rx, ry, m, shine = null) {
  model(t, cx - rx, cy - ry, rx * 2, ry * 2, (x, y) => {
    const u = (x - cx) / rx;
    const v = (y - cy) / ry;
    return u * u + v * v <= 1 ? [u, v, u * rx, v * ry] : null;
  }, m);
  return shine ? gloss(t, cx, cy, rx, ry, shine) : t;
}

/** Which way (x, y) lies, in degrees from straight down (towards us), -180 to 180, growing to the right: plain arithmetic. */
function bearing(x, y) {
  if (!x && !y) return 0;
  const flat = abs(x) >= abs(y);
  const z = flat ? y / x : x / y;
  const a = z * 45 - z * (abs(z) - 1) * (14.02 + 3.79 * abs(z));
  return flat ? (x < 0 ? -90 - a : 90 - a) : y < 0 ? (x < 0 ? a - 180 : a + 180) : a;
}
/** A soft curve through points [a, b], sorted by a. */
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
    const [s2, s3] = [s * s, s * s * s];
    return (2 * s3 - 3 * s2 + 1) * b0 + (s3 - 2 * s2 + s) * d * before + (-2 * s3 + 3 * s2) * b1 + (s3 - s2) * d * after;
  };
}

// We look down on the town: a round thing's rim is an ellipse this much flatter than it is wide.
const TILT = 0.36;

/**
 * Anything turned on a wheel, from its rim at row `y` down: `profile` is [rows down, radius] points. The pattern gets u,
 * degrees round it from the front, v, rows down it, and the radius there. `open` leaves the top for you to fill; `lean`
 * pushes it sideways.
 */
export function turned(t, cx, y, profile, m, { tilt = TILT, open = false, lean = 0, steps } = {}) {
  const foot = profile[profile.length - 1][0];
  const rad = curve(profile);
  const R = max(...profile.map((p) => p[1])) + 1;
  const [x0, y0] = [floor(cx - R - abs(lean)), floor(y - R * tilt) - 1];
  const [w, h] = [ceil(R * 2 + abs(lean) * 2) + 2, ceil(foot + R * tilt * 2) + 3];
  const at = new Array(w * h).fill(null);
  for (let q = foot; q > -0.01; q -= 0.5) {
    const r = max(0.5, rad(q));
    const ry = r * tilt;
    const mid = cx + lean * (1 - q / foot);
    const [a, b] = [max(0, q - 0.75), min(foot, q + 0.75)];
    const slope = (rad(b) - rad(a)) / (b - a || 1);
    const c = 1 / sqrt(1 + slope * slope);
    for (let j = max(0, floor(y + q - ry - y0)); j < h && y0 + j <= y + q + ry; j++)
      for (let i = max(0, floor(mid - r - x0)); i < w && x0 + i <= mid + r; i++) {
        const dx = (x0 + i + 0.5 - mid) / r;
        const dy = (y0 + j + 0.5 - (y + q)) / ry;
        const d = dx * dx + dy * dy;
        if (d > 1) continue;
        const n = sqrt(d) || 1;
        at[j * w + i] = q < 0.3 && !open && d < 0.92 ? [0, -0.8, 0, 0, r] : [(dx / n) * c, (dy / n) * c * tilt - slope * c * 0.94, bearing(dx, dy), q, r];
      }
  }
  return model(t, x0, y0, w, h, (px, py) => (px < x0 + w && py < y0 + h ? at[floor(py - y0) * w + floor(px - x0)] : null), m, { steps });
}

/** The open top of something turned: a lit rim, the wall inside (the sun gets in on the right), and what fills it `deep` rows down. */
export function mouth(t, cx, y, r, m, { rim = 2, deep = 3, fill = null, tilt = TILT } = {}) {
  const C = m.tones;
  const ry = r * tilt;
  for (let j = floor(y - ry); j <= y + ry; j++)
    for (let i = floor(cx - r); i <= cx + r; i++) {
      if (!within(i, j, cx, y, r, ry)) continue;
      const dx = (i + 0.5 - cx) / r;
      const dy = (j + 0.5 - y) / ry;
      if (!within(i, j, cx, y, r - rim, ry - rim * 0.6)) t.set(i, j, C[dx * 0.5 + dy * 0.6 < -0.45 ? 5 : dx * 0.6 + dy * 0.5 > 0.62 ? 3 : 4]);
      else if (fill && within(i, j, cx, y + deep, r - rim, ry - rim * 0.6)) t.set(i, j, typeof fill === "function" ? fill(dx, dy, i, j) : fill);
      else t.set(i, j, C[dx < -0.35 ? 0 : dx < 0.3 ? 1 : 2]);
    }
  return t;
}

/** A path with its corners rounded off. */
export function bend(path) {
  const out = [];
  for (let i = 0; i + 1 < path.length; i++) {
    const [p0, p1, p2, p3] = [path[max(0, i - 1)], path[i], path[i + 1], path[min(path.length - 1, i + 2)]];
    for (let k = 0; k < 8; k++) {
      const s = k / 8;
      out.push([0, 1].map((n) => 0.5 * (2 * p1[n] + (p2[n] - p0[n]) * s + (2 * p0[n] - 5 * p1[n] + 4 * p2[n] - p3[n]) * s * s + (3 * p1[n] - p0[n] - 3 * p2[n] + p3[n]) * s * s * s)));
    }
  }
  out.push(path[path.length - 1]);
  return out;
}
/**
 * A round bar along a path: a pipe, a rope, a horn, a pretzel. `r` is its radius, or a function of how far along (0 to 1);
 * where it narrows its light turns with it. The pattern gets u across it (-1 to 1), v, pixels along it, and the radius there.
 */
export function tube(t, path, r, m, { soft = true, steps, caps = true } = {}) {
  const pts = soft && path.length > 2 ? bend(path) : path;
  const rad = typeof r === "function" ? r : () => r;
  const len = [0];
  for (let i = 1; i < pts.length; i++) {
    const [dx, dy] = [pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]];
    len.push(len[i - 1] + sqrt(dx * dx + dy * dy));
  }
  const all = len[len.length - 1] || 1;
  let R = 0;
  for (let i = 0; i <= 20; i++) R = max(R, rad(i / 20));
  const [xs, ys] = [pts.map((p) => p[0]), pts.map((p) => p[1])];
  const [x0, y0] = [min(...xs) - R, min(...ys) - R];
  return model(t, x0, y0, max(...xs) + R - x0, max(...ys) + R - y0, (x, y) => {
    let best = null;
    let least = 1.0001;
    for (let i = 0; i + 1 < pts.length; i++) {
      const [ax, ay] = pts[i];
      const [bx, by] = [pts[i + 1][0] - ax, pts[i + 1][1] - ay];
      const l = sqrt(bx * bx + by * by);
      if (!l) continue;
      let k = ((x - ax) * bx + (y - ay) * by) / (l * l);
      if (!caps && ((i === 0 && k < 0) || (i === pts.length - 2 && k > 1))) continue;
      k = max(0, min(1, k));
      const [dx, dy] = [x - ax - bx * k, y - ay - by * k];
      const along = (len[i] + (len[i + 1] - len[i]) * k) / all;
      const rr = rad(along);
      const d = sqrt(dx * dx + dy * dy) / rr;
      if (d > least) continue;
      least = d;
      const slope = ((rad(max(0, along - 0.02)) - rad(min(1, along + 0.02))) / 0.04) / all;
      const c = 1 / sqrt(1 + slope * slope);
      best = [(dx / rr) * c + (bx / l) * slope * c, (dy / rr) * c + (by / l) * slope * c, (dx * by - dy * bx) / (l * rr), along * all, rr];
    }
    return best;
  }, m, { steps });
}

/** A padded slab with round corners: flat in the middle, its edges rolled over `puff` pixels. */
export function pad(t, x, y, w, h, m, { r = 4, puff = 3, steps } = {}) {
  return model(t, x, y, w, h, (px, py) => {
    if (px < x || px > x + w || py < y || py > y + h) return null;
    const qx = max(x + r - px, px - (x + w - r));
    const qy = max(y + r - py, py - (y + h - r));
    const [sx, sy] = [px < x + w / 2 ? -1 : 1, py < y + h / 2 ? -1 : 1];
    let d;
    let [nx, ny] = [0, 0];
    if (qx > 0 && qy > 0) {
      const l = sqrt(qx * qx + qy * qy);
      d = r - l;
      [nx, ny] = [(sx * qx) / (l || 1), (sy * qy) / (l || 1)];
    } else if (qx > qy) {
      d = r - qx;
      nx = sx;
    } else {
      d = r - qy;
      ny = sy;
    }
    if (d < 0) return null;
    const k = d >= puff ? 0 : 1 - d / puff;
    return [nx * k * 0.96, ny * k * 0.96, px - x, py - y];
  }, m, { steps });
}

/**
 * Any flat shape pressed out of clay: its edges roll over, its middle swells. `shape(x, y)` says what is clay inside the
 * box, `puff` how many pixels the edge takes to roll over. The pattern gets the place in the box.
 */
export function clay(t, x, y, w, h, shape, m, { puff = 4, steps } = {}) {
  const [W, H] = [w + 2, h + 2];
  const is = new Uint8Array(W * H);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (shape(i + 0.5, j + 0.5)) is[(j + 1) * W + i + 1] = 1;
  const R = ceil(puff);
  let Z = new Float64Array(W * H);
  for (let j = 1; j <= h; j++)
    for (let i = 1; i <= w; i++) {
      if (!is[j * W + i]) continue;
      let near = puff * puff;
      for (let b = -R; b <= R; b++)
        for (let a = -R; a <= R; a++) {
          const d = a * a + b * b;
          if (d >= near) continue;
          const [ii, jj] = [i + a, j + b];
          if (ii < 0 || jj < 0 || ii >= W || jj >= H || !is[jj * W + ii]) near = d;
        }
      const k = 1 - (sqrt(near) - 0.5) / puff;
      Z[j * W + i] = puff * sqrt(max(0, 1 - k * k));
    }
  // twice smoothed, so its light comes out as shapes
  for (let pass = 0; pass < 2; pass++) {
    const S = Z.slice();
    for (let j = 1; j <= h; j++)
      for (let i = 1; i <= w; i++) {
        if (!is[j * W + i]) continue;
        let sum = 0;
        for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) sum += Z[(j + b) * W + i + a] * (a && b ? 1 : a || b ? 2 : 4);
        S[j * W + i] = sum / 16;
      }
    Z = S;
  }
  return model(t, x, y, w, h, (px, py) => {
    const [i, j] = [floor(px - x) + 1, floor(py - y) + 1];
    if (i < 1 || j < 1 || i > w || j > h || !is[j * W + i]) return null;
    const gx = (Z[j * W + i + 1] - Z[j * W + i - 1]) / 2;
    const gy = (Z[(j + 1) * W + i] - Z[(j - 1) * W + i]) / 2;
    const n = sqrt(1 + gx * gx + gy * gy);
    return [-gx / n, -gy / n, i - 0.5, j - 0.5];
  }, m, { steps });
}
/** A part drawn level, stood at a slant: each column slips `k` pixels down for every pixel right of `cx`. */
export function slant(t, draw, cx, k, more) {
  const one = new Thing(t.w, t.h);
  draw(one);
  return t.part((s) => {
    for (let x = 0; x < t.w; x++) for (let y = 0; y < t.h; y++) if (one.solid(x, y)) s.set(x, y + round((x + 0.5 - cx) * k), one.get(x, y));
  }, more);
}

/** Things in a tub: draw it, fill it, then bring its front wall back over what is in it. `front(x)` is the row its wall starts. */
export function filled(t, tub, fill, front, more = { shadow: null }) {
  const one = new Thing(t.w, t.h);
  tub(one);
  t.put(one, 0, 0, more);
  fill(t);
  for (let x = 0; x < t.w; x++) for (let y = max(0, ceil(front(x + 0.5))); y < t.h; y++) if (one.solid(x, y)) t.set(x, y, one.get(x, y));
  return t;
}
/** The near half of a rim: a circle of radius r seen from above, its middle at (cx, cy). */
export const brink = (cx, cy, r, tilt) => (x) => {
  const k = (x - cx) / r;
  return k * k < 1 ? cy + r * tilt * sqrt(1 - k * k) - 1 : 999;
};

/** Whether a point lies inside a polygon of [x, y] corners. */
export const inside = (points) => (x, y) => {
  let odd = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [[ax, ay], [bx, by]] = [points[i], points[j]];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) odd = !odd;
  }
  return odd;
};

/** A bunch of leaves in the trees' own hand, from a few round masses [x, y, rx, ry]. */
function leaves(t, lobes, seed, { ramp = [P.leaf0, P.leaf1, P.leaf2, P.leaf3, P.leaf4], cuts = [-0.45, -0.05, 0.4, 0.95], points = true, ...more } = {}) {
  const tones = new Tones(t.w, t.h);
  crown(tones, lobes, seed, { cuts, across: 3, down: 2.6, inset: 1.2, gap: 0.8, ...more });
  if (points) leafPoints(tones, seed);
  for (let y = 0; y < t.h; y++) for (let x = 0; x < t.w; x++) if (tones.get(x, y) >= 0) t.set(x, y, ramp[tones.get(x, y)]);
  return t;
}

// =====================================================================================================================
// The clock tower
// =====================================================================================================================

/** A pigeon, looking left. */
const PIGEON = [
  "..gg.....",
  ".gkgg....",
  "ygggg....",
  "..vvg....",
  "..mmsg...",
  "..ssssgg.",
  "..sssgGggk",
  "...sggggkk",
  "....ggg...",
  "....p.p...",
];
const PLUMAGE = { g: P.slate3, s: P.slate4, G: P.slate2, k: P.slate1, y: P.terra3, v: P.leaf2, m: P.violet, p: P.terra2, K: P.ink };

/** Dressed stone in courses: long blocks, a few of them lighter or darker, some of their joints left to the imagination. */
const courses = (u, v, tone, salt) => {
  const row = floor(v / 6);
  const at = u + 200 + (row % 2) * 5 + floor(dice(row, 1, salt) * 4);
  const n = floor(at / 10);
  const luck = dice(n, row, salt);
  const k = tone + (luck > 0.86 ? 1 : luck < 0.1 ? -1 : 0);
  const across = v - row * 6 >= 5;
  const down = at - n * 10 < 1;
  if ((across && dice(n, row, salt + 1) > 0.16) || (down && dice(n, row, salt + 2) > 0.16)) return tone - 1;
  return v - row * 6 < 1 && at - n * 10 > 1 && at - n * 10 < 6 && luck > 0.45 && luck < 0.7 ? tone + 1 : k;
};

const CX = 36;
/** The tower stands a little out of true, as anybody would after four hundred years. */
const middle = (y) => CX - (136 - y) * 0.012;

/**
 * A stretch of the tower: square, with its corners cut off, so it shows three faces: one in the sun, one towards us,
 * one in the shade. `half(y)` is half its width; the rows climb `drop` pixels round each corner, as we look down on it.
 */
function shaft(t, { top, foot, half, cut = 8, drop = 3, m = M.sandstone, salt = 1 }) {
  for (let y = top - drop; y < foot; y++)
    for (let x = 0; x < t.w; x++) {
      const u = x + 0.5 - middle(y);
      const h = typeof half === "function" ? half(y) : half;
      if (abs(u) > h) continue;
      const r = max(0, (abs(u) - (h - cut)) / cut);
      const v = y + drop * r;
      if (v < top || v >= foot) continue;
      const tone = r > 0 ? (u < 0 ? 4 : 2) : 3;
      t.set(x, y, m.tones[max(1, min(5, courses(u + (r > 0 ? (u < 0 ? -3 : 3) : 0), v, tone, salt)))]);
    }
  return t;
}
/** A course that stands proud of the wall: its tread seen from above, its face, and the shade it throws on the wall below. */
function ledge(t, y, half, h, { cut = 9, drop = 3, deep = 3, m = M.stone, joints = [] } = {}) {
  const round_ = (u) => max(0, (abs(u) - (half - cut)) / cut);
  t.shade((x, j) => {
    const u = x + 0.5 - middle(j);
    const v = j + drop * round_(u);
    return abs(u) < half && v >= y + h && v < y + h + 2;
  });
  for (let j = y - drop - deep; j < y + h; j++)
    for (let x = 0; x < t.w; x++) {
      const u = x + 0.5 - middle(j);
      if (abs(u) > half) continue;
      const r = round_(u);
      const v = j + drop * r;
      if (v < y - deep || v >= y + h) continue;
      const side = r > 0 ? (u < 0 ? 1 : -2) : 0;
      const tone = v < y - 1 ? (u > half * 0.45 ? 3 : 4) : v < y ? (side < 0 ? 3 : 5) : v >= y + h - 1 ? max(1, 2 + side) : max(1, 3 + side);
      t.set(x, j, m.tones[v >= y - 1 && joints.includes(floor(u)) ? max(1, tone - 1) : tone]);
    }
  return t;
}

/**
 * The buttress that props up the tower's shady side: one long slope of the same stone, from under the dial down to the
 * ground, flaring at its foot. Its face to us is in the light; its back is one band of shade, carried on down from the
 * tower's own shady corner. `inner(y)` is where the tower's front face ends on the right.
 */
function buttress(t, inner, { top = 87, foot = 133, from = 55.6, to = 67.6, band = 4 } = {}) {
  const S = M.sandstone.tones;
  const out = (y) => {
    const s = (y - top) / (foot - top);
    return from + (to - from) * (0.45 * s + 0.55 * s * s);
  };
  for (let y = top; y < foot; y++) {
    const xo = out(y + 0.5);
    const row = floor(y / 6);
    for (let x = floor(inner(y)); x < t.w; x++) {
      // nothing of the ledges and steps behind it pokes out past its slope
      if (x + 0.5 >= xo) {
        t.day.clear(x, y);
        continue;
      }
      // its face keeps the tower's courses, laid plain: a joint every six rows, and one between the stones of each
      const joint = y % 6 === 5 || (x + (row % 2) * 6) % 12 === 0;
      t.set(x, y, xo - (x + 0.5) < band ? S[2] : S[joint ? 2 : 3]);
    }
  }
  return t;
}

/** A place on a dial: `far` pixels from its middle at `deg` degrees (0 is up, going round with the clock). */
const onDial = (cx, cy, deg, far) => [cx + (isin(deg) * far) / 1024, cy - (icos(deg) * far) / 1024];
// The whole dial has slipped round since it was last looked at: the heart marks twelve.
const SLIPPED = 13;

/** The dial: a brass rim that stands off the wall and a cream face sunk into it, with a lamp behind it at night. */
function dial(t, cx, cy, R) {
  for (let k = 3; k > 0; k -= 0.5) for (let y = 0; y < t.h; y++) for (let x = 0; x < t.w; x++) if (within(x, y, cx + k * 0.6, cy + k, R)) t.set(x, y, k > 1.5 ? P.s1 : P.s2);
  model(t, cx - R, cy - R, R * 2, R * 2, (x, y) => {
    const [dx, dy] = [x - cx, y - cy];
    const d = sqrt(dx * dx + dy * dy);
    if (d > R) return null;
    const k = ((d - (R - 1.8)) / 1.8) * 0.86; // the rim is half a pipe
    return [(dx / d) * k, (dy / d) * k, dx, dy];
  }, M.gold);
  const r = R - 4;
  for (let y = floor(cy - r - 1); y <= cy + r + 1; y++)
    for (let x = floor(cx - r - 1); x <= cx + r + 1; x++) {
      if (within(x, y, cx, cy, r + 1)) t.set(x, y, P.s1);
      if (!within(x, y, cx, cy, r)) continue;
      t.set(x, y, !within(x, y, cx + 1.3, cy + 1.9, r) ? P.stone2 : within(x, y, cx + 2.5, cy + 3.5, r * 0.84) ? P.white : P.cream);
      t.glow(x, y, within(x, y, cx, cy, r * 0.64) ? LIGHT.window.hot : within(x, y, cx, cy, r * 0.92) ? LIGHT.window.core : P.honey);
      if (!within(x, y, cx, cy, r - 1.5)) t.lamps.push([x, y, "window", 6]);
    }
  // the hours: a long mark at each quarter, a short one between, and the heart
  for (let h = 1; h < 12; h++) {
    const [x1, y1] = onDial(cx, cy, h * 30 + SLIPPED, r - 1.4);
    const [x0, y0] = onDial(cx, cy, h * 30 + SLIPPED, r - (h % 3 ? 3 : 4.6));
    for (const [a, b] of [[0, 0], h % 3 ? [0, 0] : abs(x1 - x0) > abs(y1 - y0) ? [0, 1] : [1, 0]]) t.line(floor(x0) + a, floor(y0) + b, floor(x1) + a, floor(y1) + b, h % 3 ? P.plum3 : P.plum1);
  }
  const [hx, hy] = onDial(cx, cy, SLIPPED, r - 3.6);
  t.stamp(floor(hx) - 2, floor(hy) - 2, ["pp.pp", "pqppp", "ppppP", ".ppP.", "..P.."], { p: P.pink, q: P.pinkP, P: P.berry });
}
/** A hand of the clock, a fat tapering bar from its tail to its tip. */
function hand(t, path, r) {
  tube(t, path, r, stuff("ink ink plum1 plum1 plum2 plum3"), { soft: path.length > 2 });
}

/** The bell. Nobody is allowed to pull the rope, so there is a knot in it at just the right height. */
function bell(t, cx, y) {
  turned(t, cx, y, [[0, 2], [1, 3], [4, 3.6], [7, 4.6], [9, 6], [10, 6.2]], M.gold, { tilt: 0.3 });
  t.rect(cx - 1, y - 2, 2, 2, P.s2).rect(cx - 1, y + 12, 2, 2, P.s2).set(cx - 1, y + 12, P.honey);
}

/**
 * The cap: copper gone green, made of four long sheets that meet in four seams, from the brim up round the bend to the
 * bobble, and bent over at the top like the nightcap it has always looked like. One sheet has been mended, and is still
 * the colour the whole of it was once.
 */
function cap(t, cx, y) {
  // where each seam lies across the cap, as a share of its radius: the same four on the brim and on the bent top
  const SEAMS = [-58, -18, 22, 60].map((deg) => isin(deg) / 1024);
  // a seam is wherever it falls within half a pixel on the picture, so it runs as one unbroken line
  const seam = (across, r) => r > 3 && SEAMS.some((s) => abs(r * (across - s)) < 0.55);
  turned(t, cx, y - 11, [[0, 13.2], [3, 14], [6, 16.4], [9, 20.4], [11, 23.4], [12, 23.6], [13.5, 22.6]], grained(M.mint, (deg, v, tone, r) => (seam(isin(deg) / 1024, r) ? max(0, tone - 1) : tone)), { open: true, tilt: 0.28, steps: [-0.28, 0.16, 0.74, 0.985] });
  const path = [[cx, y - 8], [cx - 0.8, y - 14], [cx, y - 20.5], [cx + 4, y - 26], [cx + 10, y - 27.6], [cx + 15, y - 24]];
  const cone = new Thing(t.w, t.h);
  tube(cone, path, (k) => 13.4 - 17.6 * k + 6.6 * k * k, grained(M.mint, (u, v, tone, r) => {
    const line = seam(-u, r);
    // the mended sheet: the middle one, between rows 4 and 13 of the bend, edged where it was riveted on
    if (-u > SEAMS[1] && -u < SEAMS[2] && v > 4 && v < 13) return line || v < 5 || v > 12 ? P.terra1 : [P.terra1, P.terra2, P.terra2, P.terra3, P.terra3, P.s7][tone];
    return line ? max(0, tone - 1) : tone;
  }), { steps: [-0.36, 0.1, 0.68, 0.965], caps: false });
  // the bent top sits in the brim along the near half of the brim's top ring, so each seam runs on down the flare
  const ring = (x) => y - 11 + 13.2 * 0.28 * sqrt(max(0, 1 - ((x - cx) / 13.2) * ((x - cx) / 13.2)));
  for (let j = 0; j < t.h; j++) for (let i = 0; i < t.w; i++) if (cone.solid(i, j) && j + 0.5 < ring(i + 0.5)) t.set(i, j, cone.get(i, j));
}

/** Somebody's heart, in brass, through the hasp: a padlock left by two people who then lost the key. */
const LOVE_LOCK = [
  "..kkk..",
  ".k...k.",
  ".k...k.",
  "yYy.yyh",
  "yYyyyyh",
  "yyyKyyh",
  ".yyKyh.",
  "..yhh..",
  "...h...",
];
/**
 * The way in: a hatch for the clockmaker's ladder, knee high, so it is plain that nobody walks in; and locked, with a
 * heart.
 */
function hatch(t, x, y) {
  const W = 15;
  const H = 13;
  const arch = (i, j, g) => i >= -g && i < W + g && j >= -g && j < H && (j >= 5 || within(i, j, W / 2, 5, W / 2 + g, 5 + g));
  for (let j = -3; j < H; j++)
    for (let i = -3; i < W + 3; i++) {
      if (arch(i, j, 3)) {
        // the arch is built of wedges, a pale one at the top
        const deg = bearing(i + 0.5 - W / 2, 5 - j - 0.5);
        const wedge = j < 5 ? floor((deg + 270) / 30) : floor(j / 4) + (i < 0 ? 1 : 4);
        const key = j < 0 && abs(i + 0.5 - W / 2) < 2.6;
        t.set(x + i, y + j, key ? P.white : wedge % 2 ? P.stone3 : i > W / 2 ? P.stone2 : P.cream);
      }
      if (arch(i, j, 1)) t.set(x + i, y + j, P.plum1);
      if (arch(i, j, 0)) t.set(x + i, y + j, j < 2 || i < 1 ? P.wine : i % 4 === 3 ? P.wine : i < 4 ? P.pink : P.berry);
    }
  // two iron straps, and the hasp the lock hangs from
  for (const j of [3, 9]) t.rect(x, y + j, W, 1, P.plum1).rect(x, y + j + 1, W, 1, P.berry);
  t.rect(x + 6, y + 4, 3, 3, P.slate2).set(x + 6, y + 4, P.slate4);
  t.stamp(x + 4, y + 5, LOVE_LOCK, { k: P.slate3, y: P.yellow, Y: P.sand3, h: P.honey, K: P.s1 });
}

/** A lantern on an iron arm. */
function lantern(t, x, y) {
  t.stamp(x, y, [
    "kkkkk..",
    "...k...",
    "..kkk..",
    ".kkkkk.",
    ".kYyyk.",
    ".kYyyk.",
    ".kYyhk.",
    ".kyyhk.",
    ".kkkkk.",
    "...k...",
  ], { k: P.slate1, Y: P.sand3, y: P.yellow, h: P.honey });
  for (let j = 4; j < 8; j++) for (let i = 2; i < 5; i++) t.lamp(x + i, y + j, j < 6 && i < 4 ? LIGHT.amber.hot : LIGHT.window.core, "window", 7);
}

const PETALS = { p: P.pinkP, q: P.pinkL, r: P.pink, R: P.berry, v: P.lilac, V: P.violet, w: P.white, y: P.yellow };
/** A bunch of flowers in paper. Whoever brought it has gone round the other side to look. */
const BOUQUET = [
  "..qr.vv....",
  ".qrrvvVww..",
  ".rrRqqVwyw.",
  "..lqrrrww..",
  "..PlrrRl...",
  "..PPllCC...",
  "...PPCC....",
  "...PPC.....",
  "....rr.....",
  "....PC.....",
];

function clocktower() {
  const t = new Thing(72, 136);
  const cx = 35;
  // two steps to sit on
  ledge(t, 129, 31, 4, { cut: 9, drop: 4, deep: 5, joints: [-12, 3, 16] });
  ledge(t, 123, 27, 3, { cut: 9, drop: 4, deep: 4, joints: [-17, -4, 9] });
  // the foot of the tower spreads, as a tree's does
  const body = curve([[60, 19.5], [96, 19.5], [110, 20.5], [119, 23], [121, 23.6]]);
  shaft(t, { top: 100, foot: 120, half: body, salt: 3 });
  shaft(t, { top: 62, foot: 100, half: 20, salt: 5 });
  ledge(t, 99, 23, 3);
  buttress(t, (y) => middle(y) + (y < 100 ? 12 : body(y) - 8));
  shaft(t, { top: 38, foot: 60, half: 17, cut: 7, salt: 8 });
  // where the rain runs off the copper
  for (const [x, y, n] of [[19, 39, 9], [20, 39, 5], [24, 42, 4], [47, 42, 8], [51, 39, 6]]) t.rect(x, y, 1, n, P.sea3).set(x, y + n - 1, P.sea2);
  ledge(t, 60, 22, 3);
  // the bell in its opening
  t.part((s) => {
    for (let y = 39; y < 57; y++) for (let x = 27; x < 43; x++) if (y > 47 || within(x, y, cx, 48, 8)) s.set(x, y, y < 45 ? P.ink : P.plum1);
  }, { shadow: null });
  t.part((s) => bell(s, cx, 43), { shadow: null });
  t.rect(26, 57, 18, 1, P.cream);
  t.part((s) => cap(s, cx, 32), { shadow: [0, 3] });
  t.part((s) => ball(s, cx + 15.5, 11.5, 2.5, 2.5, M.gold, P.white), { shadow: null });
  t.part((s) => hatch(s, 28, 110), { shadow: null, line: "soft" });
  t.part((s) => lantern(s, 45, 103), { shadow: [1, 1] });
  // ivy, on its way up to see what time it is
  t.part((s) => {
    leaves(s, [[16, 117, 4.4, 3.6], [19, 111, 4, 4], [15.6, 105, 3.6, 4], [18, 99, 4, 3.6], [15.4, 93, 3.2, 3.6], [17.4, 87.5, 2.8, 3], [22.5, 118, 4.6, 3]], "tower ivy", { cuts: [-0.5, -0.08, 0.34, 0.86] });
    for (const [x, y, c] of [[17, 113, "p"], [14, 106, "v"], [19, 100, "p"], [22, 117, "v"], [15, 93, "p"]]) s.stamp(x, y, c === "p" ? ["pq", "qr"] : ["wv", "vV"], PETALS);
  }, { shadow: [1, 1] });
  t.part((s) => dial(s, 36, 80, 19), { shadow: [1, 3] });
  // ten past ten, or it would be if nobody sat on it
  t.part((s) => hand(s, [onDial(36, 80, 130, 3), onDial(36, 80, 318, 8.5)], 1.3), { shadow: [1, 1], line: false, dark: true });
  t.part((s) => hand(s, [onDial(36, 80, 260, 4), [42, 79.4], [48, 80.4], [53, 82.6]], 1.05), { shadow: [1, 1], line: false, dark: true });
  t.part((s) => ball(s, 36, 80, 2.1, 2.1, M.gold), { shadow: null });
  t.part((s) => s.stamp(45, 71, PIGEON, PLUMAGE), { shadow: null, dark: true });
  t.part((s) => s.stamp(13, 47, PIGEON, PLUMAGE), { shadow: null });
  // somebody's flowers, waiting
  t.part((s) => s.stamp(46, 116, BOUQUET, { ...PETALS, l: P.leaf2, P: P.cream, C: P.stone2 }), { shadow: [1, 1] });
  // moss where the sun never gets to, and a worn corner
  for (const [x, y, rows] of [[49, 127, ["..mM.", "mMMMm"]], [60, 121, ["mM.", "MMm"]], [12, 121, [".mMm", "mMM."]]]) t.stamp(x, y, rows, { m: P.g2, M: P.g1 });
  t.outline();
  // at night the clock's glow catches what hangs over it: the lower lip of the cap, and the mouth of the bell
  // (lamplight on verdigris would come out green, so the cap's lip takes a plain warm edge)
  const [COPPER, BRASS] = [M.mint.tones, M.gold.tones];
  const brim = (x, y) => COPPER.includes(t.get(x, y)) && (COPPER.includes(t.get(x - 1, y)) || COPPER.includes(t.get(x + 1, y))); // not the one-pixel drips
  for (let y = 31; y < 42; y++) for (let x = 0; x < t.w; x++) if (brim(x, y) && !COPPER.includes(t.get(x, y + 1)) && !t.lit.opaque(x, y)) t.glow(x, y, abs(x + 0.5 - cx) < 12 ? P.honey : P.s3);
  t.flood("amber", 1, (x, y) => y > 50 && y < 57 && BRASS.includes(t.get(x, y)) && !BRASS.includes(t.get(x, y + 1)));
  t.part((s) => s.stamp(5, 129, ["..h..h", "g.gh.g", "gggggg"], { h: P.g4, g: P.g3 }).stamp(57, 130, ["h..h.", "gh.gg", "ggggg"], { h: P.g4, g: P.g3 }), { shadow: null, line: false });
  // its shadow falls to the right: across the grass beside it, and the cobbles in front
  t.behind((x, y) => within(x, y, 41, 125.5, 31, 10) && y < 136, (x, y) => (x > 61 && y < 127 ? P.g2 : P.stone1));
  return standing("clocktower", t, 3, 4, { spill: "#ffe0a8" });
}

// =====================================================================================================================
// The well
// =====================================================================================================================

/** He has been told to wait here, and that somebody would come. */
const PRINCE = [
  "...y.y.y...",
  "...yYyyh...",
  ".www...www.",
  ".wkw...wkw.",
  "gGGGGGGGGgd",
  "gGGGGGGGggd",
  ".kkkkkkkkd.",
  ".glllllggd.",
  "gggllllgdgd",
  "gg.gg.gd.gd",
];
/** Fishtail shingles on a slope facing us: each with a round end, its lit lip, and the shade of the row above. */
function shingles(t, x0, y0, rows, cols, m, at, seed) {
  const C = m.tones;
  for (let r = rows - 1; r >= 0; r--)
    for (let c = -1; c <= cols; c++) {
      const luck = dice(c, r, seed);
      const base = 2 + (luck > 0.88 ? 1 : luck < 0.1 ? -1 : 0);
      for (let j = 0; j < 7; j++)
        for (let i = 0; i < 6; i++) {
          const [x, y] = [x0 + c * 6 + (r % 2) * 3 + i, y0 + r * 5 + j];
          if (!at(x + 0.5, y + 0.5) || (j > 3 && !within(i, j, 3, 4, 3, 3.2))) continue;
          const lip = j > 3 && !within(i, j, 3.3, 3, 2.7, 3);
          t.set(x, y, C[max(1, (j < 1 && r > 0 ? base - 1 : lip ? base + 1 : base) - (c > cols - 2 ? 1 : 0))]);
        }
    }
  return t;
}

const BUCKET = [
  "..kkkkkk..",
  ".k......k.",
  "k........k",
  "LoooooooDD",
  "kkkkkkkkkk",
  "LooSoooSDD",
  "LooSoooSDD",
  "LooSoooSDD",
  ".kkkkkkkk.",
  ".LoSooSDD.",
  "..oooooD..",
];
/** The well takes cards now. */
const READER = [
  "wwwwwg",
  "wssssg",
  "wsppsg",
  "wssssg",
  "waeawg",
  "weaewg",
  ".gggg.",
];

function well() {
  const t = new Thing(54, 68);
  const cx = 27;
  const rim = 46;
  const steps = [-0.2, 0.14, 0.56, 0.86];
  const blocks = grained(M.stone, (deg, v, tone, r) => {
    const row = v < 4 ? 0 : 1 + floor((v - 4) / 5);
    const wide = row ? 24 : 18;
    const at = deg + 360 + row * 13 + dice(row, 3, 4) * 9;
    const n = floor(at / wide);
    const luck = dice(n, row, 6);
    if ((at - n * wide) * r < 70 || (row && (v - 4) % 5 >= 4)) return tone > 1 ? tone - 1 : P.plum2;
    return min(5, max(1, tone + (luck > 0.78 ? 1 : luck < 0.2 && tone > 2 ? -1 : 0)));
  });
  t.part((s) => {
    turned(s, cx, rim, [[0, 18], [3.4, 18.2], [4, 16.6], [14, 17.2]], blocks, { open: true, steps });
    mouth(s, cx, rim, 18, M.stone, { rim: 4, deep: 3, fill: (dx, dy) => (dy > 0.1 ? P.sea2 : P.sea1) });
    // what people have wished with: three coins under the water, each with its glint
    s.rect(cx - 3, 48, 6, 1, P.sea3).rect(cx + 2, 49, 5, 1, P.sea4);
    for (const [x, y] of [[cx - 7, 48], [cx - 1, 50], [cx + 4, 47]]) s.stamp(x, y, ["Wy", "yh"], { W: P.white, y: P.yellow, h: P.honey });
  }, { shadow: null });
  // posts, the drum between them with its rope, and the crank
  for (const x of [cx - 15.5, cx + 15.5]) t.part((s) => tube(s, [[x, 18], [x, rim + 1]], 2, M.timber, { caps: false }), { shadow: [1, 0] });
  t.part((s) => tube(s, [[cx + 17, 30], [cx + 20, 30], [cx + 20, 36], [cx + 23.5, 36]], 0.9, M.iron, { soft: false }), { shadow: null });
  t.part((s) => tube(s, [[cx - 13, 30], [cx + 13, 30]], 2.6, (u, v) => (v > 6 && v < 15 ? grained(M.pine, (a, b, tone) => (floor(b - a) % 3 === 0 ? tone - 2 : tone)) : M.timber)), { shadow: null });
  t.rect(cx - 3, 32, 1, 3, P.s5);
  t.part((s) => s.stamp(cx - 8, 35, BUCKET, { k: P.slate1, L: P.s5, o: P.s4, S: P.s3, D: P.s2 }), { shadow: null });
  // the roof, a little weary in the middle
  t.part((s) => {
    const sag = (u) => (1 - (u / 18) * (u / 18)) * 1.6;
    const on = (x, y) => abs(x - cx) < 18 + (y - 4) * 0.3 && y > 4 + sag(x - cx) && y < 22.4 + sag(x - cx) * 0.6;
    shingles(s, cx - 24, 3, 4, 8, M.terra, on, 11);
    s.part((k) => tube(k, [[cx - 18, 4.6], [cx, 6.2], [cx + 18, 4.6]], 1.8, grained(M.terra, (u, v, tone) => (floor(v) % 6 === 5 ? tone - 1 : min(4, tone + 1)))), { shadow: [0, 1] });
    for (const [x, y, rows] of [[cx - 17, 7, [".mM.", "mMMm", ".nm."]], [cx - 13, 18, [".mM..", "mMMmm", ".nmn."]], [cx + 9, 6, ["mMm", ".nm"]]]) s.stamp(x, y, rows, { m: P.leaf2, M: P.leaf3, n: P.leaf1 });
  }, { shadow: [0, 3], dark: true });
  // a lantern under the eave: its light falls on the stone below it and fades round in a curve
  t.part((s) => {
    s.rect(5, 23, 1, 3, P.slate1).stamp(3, 26, [".kkk.", "kYyyk", "kYyhk", "kyyhk", ".kkk."], { k: P.slate1, Y: P.sand3, y: P.yellow, h: P.honey });
    for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) s.lamp(4 + i, 27 + j, i + j < 3 ? LIGHT.window.hot : LIGHT.window.core, "window", i === 1 && j === 1 ? 12 : 0);
  }, { shadow: null });
  // the card reader, low on the stone where a hand finds it, clear of the post and the crank
  t.part((s) => s.stamp(cx + 12, 38, READER, { w: P.white, g: P.stone2, s: P.navy, p: P.pinkL, a: P.slate3, e: P.slate4 }), { shadow: [1, 1] });
  t.lamp(cx + 14, 40, LIGHT.pink.core, "pink", 2).lamp(cx + 15, 40, LIGHT.pink.core, "pink", 2);
  // the frog on the near rim, with the dark of the well behind him and not the lawn
  t.part((s) => s.stamp(cx + 1, 42, PRINCE, { y: P.yellow, Y: P.sand3, h: P.honey, w: P.white, k: P.ink, g: P.g3, G: P.g4, l: P.cream, d: P.g2 }), { shadow: [1, 1] });
  // and the fourth coin, balanced on its edge on the rim
  t.part((s) => s.stamp(cx - 12, 48, ["Wy", "yh", "hh"], { W: P.white, y: P.yellow, h: P.honey }), { shadow: [1, 0] });
  t.outline();
  // the lantern warms the stone under it, in a round patch that fades off towards the frog
  const STONE = M.stone.tones;
  t.flood("window", 0, (x, y) => y > 40 && STONE.includes(t.get(x, y)) && within(x, y, 7, 44, 6, 5));
  t.flood("window", 1, (x, y) => y > 40 && STONE.includes(t.get(x, y)) && within(x, y, 8, 46, 11, 8));
  for (const [x, y] of [[9, 62], [20, 65], [36, 64], [43, 59]]) t.stamp(x, y, ["..h..", "h.gh.", ".gg.g"], { h: P.g4, g: P.g3 });
  t.behind((x, y) => y > 46 && within(x, y, cx + 5, 60, 21, 7), P.g2);
  return standing("well", t, 2, 2, { spill: "#9a8ea0" });
}

// =====================================================================================================================
// The café table
// =====================================================================================================================

/** A wire chair whose back somebody bent into a heart. */
const CHAIR = [
  ".LLf.Lff.",
  "Lf.fLf.fd",
  "L...f...d",
  "f.......d",
  "ff.....fd",
  ".ff...fd.",
  "..ff.fd..",
  "...ffd...",
  ".SSSSSSp.",
  "SSSSSSppp",
  "pSSppppPP",
  ".pppppPP.",
  ".L.PPP.d.",
  ".L.....d.",
  ".L.....d.",
  ".f.....d.",
  "f.......d",
];
const WIRE = { L: P.sea3, f: P.sea2, d: P.sea1, S: P.pinkL, p: P.pink, P: P.berry };
/** A cup on its saucer, six wide: rim, what is in it, the cup, the handle on the right. */
const CUP = [
  ".wwww..",
  "wccccw.",
  "bbbbba.",
  "abbbaa.",
  ".aaa...",
  "ssssss.",
];
/** Left over the back of a chair, so there will have to be a second date: four wide, striped, fringed. */
const SCARF = [
  ".yYyy.",
  "yYyooo",
  "oooyYo",
  "...ooo",
  "...yYy",
  "...ooo",
  "...yYy",
  "...ooo",
  "...y.o",
];
/** A candle in a jam jar, lit. */
const JAR = [
  "..f..",
  "..F..",
  ".gcg.",
  ".gcG.",
  ".GGG.",
];

/**
 * The table and its two chairs: `chairs` are [x, y] places, `laid` draws what is on it once the rest is outlined. The
 * chairs stand on the grass with the table, each with its own shadow.
 */
function cafe(name, chairs, laid) {
  const t = new Thing(40, 32);
  const cx = 20;
  for (const [x, y] of chairs) t.part((s) => s.stamp(x, y, CHAIR, WIRE), { shadow: null });
  t.part((s) => {
    turned(s, cx, 25.6, [[0, 1.4], [1, 4], [2.4, 4.8]], M.iron);
    tube(s, [[cx, 15], [cx, 27]], 1.3, M.iron);
  }, { shadow: null });
  t.part((s) => turned(s, cx, 13, [[0, 10.6], [1, 10.8], [2, 10]], (deg, v) => (v > 0.3 ? M.gold : { tones: [P.stone1, P.stone2, P.stone3, P.stone3, P.cream, P.white] }), { tilt: 0.48 }), { shadow: [0, 3] });
  laid(t, cx);
  for (const [x, y] of chairs) t.behind((i, j) => j > y + 14 && within(i, j, x + 5.5, y + 16.8, 5.6, 1.8), P.g2);
  t.behind((x, y) => y > 24 && within(x, y, cx + 2, 28.5, 12, 3), P.g2);
  return standing(name, t, 1, 1);
}
/**
 * Two cups and one person left at the table, or none: one chair has been pushed back. One cup is empty and has
 * lipstick on it; the other was never touched and is still steaming. Somebody has drawn on the napkin, and lit the
 * candle. (The café's wall stands where a third chair would go, so the table keeps to its own tile and the one to its
 * right.)
 */
function cafetable() {
  return cafe("cafetable", [[30, 11]], (t, cx) => {
    const [gold, blue] = [{ a: P.honey, b: P.yellow, w: P.sand3, s: P.stone2 }, { a: P.blue, b: P.blueL, w: P.lilacP, s: P.stone2 }];
    t.part((s) => s.stamp(cx - 8, 9, CUP, { ...gold, c: P.s4 }), { shadow: null, line: "soft" });
    t.part((s) => s.stamp(cx + 3, 10, CUP, { ...blue, c: P.s1 }), { shadow: null, line: "soft" });
    t.set(cx - 8, 10, P.pink).set(cx - 7, 9, P.pink);
    t.part((s) => s.stamp(cx, 14, ["wwwww", "wpwpw", "wpppw", "wwpww"], { w: P.white, p: P.pink }), { shadow: null, line: "soft" });
    t.part((s) => s.stamp(cx - 3, 6, JAR, { f: P.yellow, F: P.orange, c: P.cream, g: P.sea3, G: P.sea2 }), { shadow: [1, 1], line: "soft" });
    t.part((s) => s.stamp(33, 10, SCARF, { y: P.yellow, Y: P.sand3, o: P.orange }), { shadow: [1, 0] });
    // the chair pushed back, nearer us than the table
    t.part((s) => s.stamp(11, 15, CHAIR, WIRE), { shadow: null });
    t.outline();
    t.behind((x, y) => y > 29 && within(x, y, 16.5, 31.4, 5.6, 1.6), P.g2);
    // the flame, and what it shines on
    t.lamp(cx - 1, 6, LIGHT.window.core, "window", 0).lamp(cx - 1, 7, LIGHT.window.hot, "window", 11).lamp(cx - 1, 8, LIGHT.window.hot, "window", 0).lamp(cx - 1, 9, LIGHT.window.core, "window", 0);
    t.stamp(cx + 5, 3, [".w", "w.", "w.", ".w", ".w"], { w: P.white });
  });
}

const SHAKE = [
  ".....rr....",
  "....rqrR...",
  "....rrRR...",
  "..wwwRRww..",
  ".wwwwwwwwg.",
  "wwwwswwwwgg",
  "gsswwwssgg.",
  ".glpppPPg..",
  ".glpppPPg..",
  "..glppPg...",
  "..glppPg...",
  "...glPg....",
  "....gg.....",
  "...wggg....",
  "..wwgggg...",
];
/** The other table: the chairs have been moved round to the same side, and it is one milkshake. */
function milkshake() {
  return cafe("cafetable.1", [[19, 6], [30, 9]], (t, cx) => {
    t.part((s) => s.stamp(cx - 9, 3, SHAKE, { r: P.berry, q: P.pinkL, R: P.wine, w: P.white, s: P.stone3, g: P.slate4, l: P.pinkP, p: P.pinkL, P: P.pink }), { shadow: [2, 1] });
    t.outline();
    for (const [x, dx, c] of [[cx - 7, -1, P.sea2], [cx - 2, 1, P.yellow]]) t.line(x, 6, x + dx * 2, 1, c).set(x + dx * 3, 1, c).set(x + dx * 4, 1, c);
  });
}

// =====================================================================================================================
// The book barrow
// =====================================================================================================================

/** The bookworm. It is on its third barrow. */
const WORM = [
  "...ggggg...",
  "..gGGGgggd.",
  ".kkkkGkkkkd",
  ".kwwkkkwwkd",
  ".kwKkgkwKkd",
  ".kkkkgkkkkd",
  "..ggkkkggd.",
  "...gggggd..",
  "....dddd...",
  "....Gggd...",
  "....Gggd...",
  "....dddd...",
  "...Ggggd...",
  "...Ggggd...",
];
/** A book standing up: the tops of its pages, then its spine, with a band or two of gold. */
function standingBook(t, x, y, w, h, m, bands = []) {
  const C = m.tones;
  t.rect(x, y, w, 2, P.cream).rect(x, y, 1, h, C[3]).rect(x + w - 1, y, 1, h, C[1]);
  t.rect(x + 1, y + 2, w - 2, h - 2, C[2]);
  if (w > 3) t.rect(x + 1, y + 2, 1, h - 2, C[3]);
  for (const b of bands) t.rect(x, y + b, w, 1, P.yellow).set(x + w - 1, y + b, P.honey);
  return t;
}
/** A book lying down, its spine to us. */
function lyingBook(t, x, y, w, h, m, band = 2) {
  const C = m.tones;
  t.rect(x, y, w, h, C[2]).rect(x, y, w, 1, C[3]).rect(x, y + h - 1, w, 1, C[1]);
  return t.rect(x + band, y, 1, h, P.yellow).rect(x + w - 1 - band, y, 1, h, P.honey);
}
/** A wheel with `spokes` spokes, dark between them, so they read as spokes and not as a flicker. */
function spoked(t, cx, cy, r, m, spokes) {
  const C = m.tones;
  for (let y = floor(cy - r); y <= cy + r; y++)
    for (let x = floor(cx - r); x <= cx + r; x++) {
      const [dx, dy] = [x + 0.5 - cx, y + 0.5 - cy];
      const d = sqrt(dx * dx + dy * dy);
      if (d <= r && d > r - 2) t.set(x, y, C[-dx * 0.6 - dy * 0.7 > r * 0.4 ? 4 : -dx * 0.6 - dy * 0.7 > -r * 0.4 ? 3 : 2]);
      else if (d <= r - 2) t.set(x, y, P.s1);
    }
  for (let i = 0; i < spokes; i++) {
    const a = (i * 360) / spokes + 22;
    t.line(floor(cx), floor(cy), floor(cx + (isin(a) * (r - 2)) / 1024), floor(cy - (icos(a) * (r - 2)) / 1024), C[i % 2 ? 2 : 3]);
  }
  return ball(t, cx, cy, 2.4, 2.4, m);
}

/** A book that has fallen open over the edge of the barrow: two pages, and its covers hanging down. */
const OPEN = [
  "ccwwwwcc",
  "bcwwwwcb",
  "b.wsww.b",
  "b..ws..b",
  "B......B",
];

function bookcart() {
  const t = new Thing(46, 50);
  const y0 = 4;
  const floor_ = 23 + y0; // where the books stand: the floor of the barrow, which we see from above
  // the handles and the leg it rests on
  t.part((s) => { tube(s, [[30, 30 + y0], [42, 27 + y0]], 1.3, M.timber); tube(s, [[35, 29 + y0], [36.4, 42 + y0]], 1.4, M.timber); }, { shadow: null });
  // the inside of the barrow, from above: its far rim and its floor, and the shade the books throw on it
  t.part((s) => {
    for (let y = floor_ - 5; y <= floor_; y++) for (let x = 3 + (floor_ - y) * 0.3; x < 41 - (floor_ - y) * 0.3; x++) s.set(x, y, y === floor_ - 5 ? P.leaf3 : y === floor_ - 4 ? P.leaf2 : y === floor_ - 2 && x < 28 ? P.leaf0 : P.leaf1);
  }, { shadow: null });
  // the row along the back, with a gap where one has gone: two lean on each other, and the last leans over to look
  t.part((s) => {
    let x = 6;
    for (const [w, h, m, bands, lean] of [[4, 14, M.berry, [4, 10], 0], [3, 11, M.sky, [3], 2], [5, 16, M.violet, [4, 5], 0], [4, 12, M.yellow, [], 0], [3, 14, M.pink, [3, 9], -2]]) {
      const [bx, by] = [x, floor_ - 2 - h];
      s.part((k) => {
        standingBook(k, bx, by, w, h, m, bands);
        if (lean) for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
          const c = k.get(bx + i, by + j);
          if (c) k.day.clear(bx + i, by + j);
          if (c) k.lit.clear(bx + i, by + j);
        }
        if (lean) for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) standingBook(k, bx + round(((h - j) * lean) / h), by + j, w, 1, m, []);
      }, { shadow: null, line: "soft" });
      x += w;
    }
    s.part((k) => {
      for (let j = 0; j < 14; j++) {
        const at = x + 4 - floor(j / 3.4);
        k.rect(at, floor_ - 16 + j, 4, 1, j < 2 ? P.cream : j === 4 || j === 10 ? P.yellow : P.terra2);
        if (j > 1) k.set(at, floor_ - 16 + j, P.terra3).set(at + 3, floor_ - 16 + j, P.terra1);
      }
    }, { shadow: null, line: "soft" });
  }, { shadow: null });
  // the worm, halfway through the pile: its tail comes out of one book in rings and ends in a point
  t.part((s) => s.stamp(24, 9 + y0 - 3, ["..g.", ".Gd.", ".dd.", "Ggd.", "ddd.", "Ggd.", "Gg.."], { g: P.pinkL, G: P.pinkP, d: P.pink }), { shadow: null });
  t.part((s) => s.stamp(28, 1, WORM, { g: P.pinkL, G: P.pinkP, d: P.pink, k: P.plum1, w: P.white, K: P.ink }), { shadow: null });
  t.part((s) => {
    for (const [x, y, w, h, m] of [[29, 21, 12, 4, M.blue], [30, 18, 11, 3, M.orange], [29, 14, 12, 4, M.cream], [30, 11, 10, 3, M.leaf]]) s.part((k) => lyingBook(k, x, y + y0 - 1, w, h, m), { shadow: null, line: "soft" });
  }, { shadow: null });
  // the barrow: its near rim and its side
  t.part((s) => clay(s, 2, floor_ + 1, 40, 11, inside([[0.6, 0.4], [39.4, 0.4], [36.6, 8.6], [34.6, 10.4], [5.4, 10.4], [3.4, 8.6]]), grained(M.leaf, (u, v, tone) => (v < 2 ? (u < 20 ? P.sand3 : P.yellow) : v < 3 ? 1 : tone)), { puff: 3 }), { shadow: null });
  // a book fallen open over the near rim, its pages up
  t.part((s) => s.stamp(25, floor_ - 1, OPEN, { c: P.cream, w: P.white, s: P.stone2, b: P.sea2, B: P.sea1 }), { shadow: [1, 1] });
  // the price, or what the worm has left of it
  t.part((s) => s.stamp(30, floor_ + 4, ["..s.....", "wwwww...", "wpppww..", "wwwwwwww", "wpppppww", "wwwwwwww"], { s: P.s1, w: P.cream, p: P.plum3 }), { shadow: [1, 1] });
  t.part((s) => spoked(s, 15.5, 35 + y0, 9.6, M.gold, 8), { shadow: [1, 1] });
  t.outline();
  t.behind((x, y) => y > 39 + y0 && within(x, y, 23, 43.6 + y0, 20, 2.8), P.stone1);
  return standing("bookcart", t, 2, 1, { left: 9 });
}

// =====================================================================================================================
// The pots
// =====================================================================================================================

/** First to the top. */
const CLIMBER = [
  "........sfffff",
  "........sffF..",
  "........sfffff",
  ".gg...ggs.....",
  "gPPg.gPPs.....",
  "gPPgggPPs.....",
  ".gGGGGGgs.....",
  ".GkGGGkGs.....",
  ".GGGpGGpps....",
  "..wGGGgpps....",
  "..GGGGggs.....",
];
/** Glaze that ran: `top` over `under`, down to a wavy line about `deep` rows below the rim. */
const dipped = (top, under, deep, seed) => (deg, v) => (v < deep + (dice(floor((deg + 360) / 22), 1, seed) - 0.4) * 5 ? top : under);

/** The beginners' shelf ran out, so here they are: nobody has dared to move one since. */
function pots() {
  const t = new Thing(34, 70);
  const steps = [-0.2, 0.16, 0.56, 0.84];
  const pot = (cx, y, k, profile, m, rim, after, fill = P.plum1) =>
    slant(t, (s) => {
      after?.(s);
      s.part((one) => {
        turned(one, cx, y, profile, m, { open: true, steps });
        mouth(one, cx, y, profile[0][1], rim, { rim: 1.4, deep: 2, fill });
      }, { shadow: null });
    }, cx, k, { shadow: [1, 2] });
  const loop = (s, x, y, dx, m) => tube(s, [[x, y], [x + dx * 4.4, y + 0.6], [x + dx * 4.6, y + 4.6], [x + dx * 0.6, y + 5.6]], 1.1, m);
  // the jug's right side turns from the sun in one clean plane
  const away = (m, low) => grained(m, (deg, v, tone) => (deg > 48 ? low : tone));
  const stripes = (deg, v) => (floor(v) === 5 || floor(v) === 6 || floor(v) === 9 ? away(M.blue, 1) : away(M.cream, 0));
  // the bottom pot holds the jug in its mouth: what shows round the jug's foot is the pot's own shade, not a hole
  pot(15, 53.6, 0, [[0, 9.4], [2.4, 9.6], [3, 8.4], [11.6, 6.8]], M.terra, M.terra, null, P.terra1);
  // they did try to teach it to smile
  t.stamp(10, 59, ["ww...ww", "wk...wk", ".......", "k.....k", ".kk.kk.", "...k..."], { w: P.cream, k: P.wine });
  pot(13.4, 42.8, 0.08, [[0, 6.6], [1.6, 6.8], [2.6, 5.6], [6.4, 7.2], [9, 6.6], [10.2, 5.8], [11.4, 6.6]], stripes, M.cream, (s) => { loop(s, 7.2, 46, -1, M.blue); loop(s, 19.6, 46, 1, M.blue); });
  // this one broke, and somebody cared. Its spout has been low ever since
  pot(16, 30.4, -0.08, [[0, 3.8], [1, 4.6], [3.4, 6.8], [6, 7.6], [9, 6.8], [11.8, 4.8]], M.violet, M.violet, (s) => {
    loop(s, 22, 33.4, 1, M.violet);
    tube(s, [[11.5, 39], [6.8, 37.6], [5.8, 32.6], [2.6, 33.8]], (k) => 2.3 - k * 1.1, M.violet);
  });
  t.part((s) => s.stamp(11, 35, [".....sss", "..swwss.", ".sswws..", "sss....."], { s: P.s7, w: P.white }), { shadow: null, line: "soft" });
  pot(12.6, 20.4, 0.12, [[0, 5.8], [4.6, 5.8], [7.4, 4.8], [9, 3.4]], M.yellow, M.yellow, (s) => loop(s, 7.4, 21.4, -1, M.yellow));
  const mouse = { s: P.s3, f: P.pink, F: P.berry, g: P.slate3, G: P.slate4, p: P.pinkL, P: P.pinkL, w: P.white, k: P.ink };
  pot(15.4, 13.4, -0.06, [[0, 4.8], [1.4, 5], [2.2, 4.2], [4.6, 4.8], [7.4, 3]], dipped(M.mint, M.cream, 5, 8), M.mint);
  t.part((s) => s.stamp(10, 2, CLIMBER, mouse), { shadow: null });
  t.outline();
  t.behind((x, y) => y > 58 && within(x, y, 18, 66.4, 14, 3), P.stone1);
  return standing("pots", t, 1, 1, { left: 11 });
}

// =====================================================================================================================
// The bicycle
// =====================================================================================================================

const SADDLE = [
  ".......LLl.",
  "LLLLlllllls",
  ".llllllllsS",
  "...ssSssSS.",
  ".....gg.g..",
];
/** What somebody brings who has read that flowers are a bit much: flowers, and bread. */
const POSY = [
  ".......ppq.....",
  "..vv..pqqpr....",
  ".vwVv.prqrr.yy.",
  ".vVVv.rrrRRyYYy",
  "..vVlwwgRRgyoYy",
  ".gllwwowwlgg.yg",
  "gLlg.www.lLlggL",
  ".gl...w.glg.gl.",
];
const BREAD = [
  ".hhh....",
  "hhyhs...",
  "hhcys...",
  "hccss...",
  "hcsyhs..",
  ".hhcys..",
  ".hccss..",
  ".hcsyhs.",
  "..hhcys.",
  "..hccss.",
];

/** A bicycle in the lane. It has been a while, so the little wheels are back on. */
function bike() {
  const t = new Thing(45, 39);
  const r = 7.6;
  const [F, R, B] = [[10.5, 29.5], [33.5, 29.5], [22, 31]];
  const frame = (path, w) => t.part((s) => tube(s, path, w, M.sky), { shadow: null, line: "soft" });
  const guard = ([x, y], from, to) => Array.from({ length: 9 }, (_, i) => onDial(x, y, from + ((to - from) * i) / 8, r + 0.7));
  frame(guard(R, -52, 78), 1);
  frame(guard(F, -40, 48), 1);
  frame([[26.4, 17], B], 1);
  t.part((s) => tube(s, [B, [27.4, 30.6], R], (k) => 2 - k, M.cream), { shadow: null, line: "soft" });
  frame([[15.2, 16], [15.8, 23], [18.2, 28.4], B], 1.3);
  t.part((s) => { tube(s, [B, [19.8, 35]], 0.8, M.iron); ball(s, ...B, 2.1, 2.1, M.gold); s.rect(17, 34, 5, 2, P.slate1).rect(17, 34, 5, 1, P.slate3); }, { shadow: null });
  frame([[15.6, 12], [14, 21], [12.6, 25], F], 1);
  t.part((s) => s.stamp(21, 13, SADDLE, { L: P.terra3, l: P.terra2, s: P.terra1, S: P.wine, g: P.slate3 }), { shadow: null });
  t.part((s) => tube(s, [[14.4, 13], [16.2, 10.4], [20.2, 11]], 1, (u, v) => (v > 3 ? M.terra : M.steel)), { shadow: null });
  t.part((s) => s.stamp(15, 7, [".yy.", "ywyh"], { w: P.white, y: P.yellow, h: P.honey }), { shadow: null });
  t.part((s) => {
    const weave = grained(M.pine, (deg, v, tone) => (v < 1.6 ? min(5, tone + 2) : v < 2.4 ? 1 : (floor((deg + 360) / 24) + floor(v / 2)) % 2 ? min(5, tone + 1) : max(1, tone - 1)));
    filled(s, (one) => {
      turned(one, 7, 16, [[0, 6.4], [2, 6.2], [7.6, 4.8]], weave, { open: true, steps: [-0.2, 0.16, 0.56, 0.84] });
      mouth(one, 7, 16, 6.4, M.pine, { rim: 1.2, fill: P.s1 });
    }, () => {
      s.part((k) => k.stamp(1, 1, BREAD, { h: P.honey, y: P.sand3, c: P.cream, s: P.s2 }), { shadow: null });
      s.part((k) => k.stamp(0, 11, POSY, { p: P.pinkL, q: P.pinkP, r: P.pink, R: P.berry, y: P.yellow, Y: P.sand3, o: P.orange, w: P.white, v: P.lilac, V: P.violet, g: P.leaf1, l: P.leaf2, L: P.leaf3 }), { shadow: null });
    }, brink(7, 16, 6.4, TILT));
  }, { shadow: null });
  // the stand it leans on, kicked down behind the pedals
  t.part((s) => tube(s, [[24.6, 31.4], [27, 37.2]], 0.8, M.steel), { shadow: null });
  // a red lamp on the back mudguard, for the ride home
  t.part((s) => s.stamp(40, 24, ["kk", "rR", "RR"], { k: P.slate2, r: P.pinkL, R: P.pink }), { shadow: null });
  t.outline();
  for (const [x, y] of [[40, 25], [41, 25], [40, 26], [41, 26]]) t.lamp(x, y, y < 26 ? LIGHT.pink.hot : LIGHT.pink.core, "pink", 3);
  // the wheels stand behind all that: a dark tyre, a cream rim inside it, and six straight spokes
  const spoke = (dx, dy, deg) => abs((dx * icos(deg) - dy * isin(deg)) / 1024) < 0.55;
  for (const [cx, cy] of [F, R])
    t.behind((x, y) => within(x, y, cx, cy, r + 0.9), (x, y) => {
      const [dx, dy] = [x + 0.5 - cx, y + 0.5 - cy];
      const d = sqrt(dx * dx + dy * dy);
      const lit = -dx * 0.6 - dy * 0.75;
      if (d > r) return P.ink;
      if (d > r - 2) return lit > 3 ? P.plum2 : P.plum1;
      if (d > r - 2.8) return lit > 0 ? P.cream : P.stone2;
      if (d < 1.6) return P.slate2;
      return spoke(dx, dy, 0) || spoke(dx, dy, 60) || spoke(dx, dy, 120) ? P.slate3 : null;
    });
  t.behind((x, y) => y > 33 && within(x, y, 24, 37, 19, 2.6), P.stone1);
  return standing("bike", t, 2, 1, { left: 12, spill: "#9a8ea8" });
}

export function sprites(world) {
  // The café's second table is laid differently, for a map that names it.
  const spare = wanted(world, "cafetable.1") ? [milkshake()] : [];
  return [clocktower(), well(), cafetable(), ...spare, bookcart(), pots(), bike()];
}
