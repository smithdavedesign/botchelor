/**
 * The toy maker's kit: every building of Heartsease-on-Sea is one sculpted object, as if pressed from clay and painted.
 * START WITH KIT.md, beside this file: every part on one page, the order to put them together in, a worked example. Then
 * choose from a picture: `node scripts/town-art/kit-sheet.mjs <out dir>` draws every part with its name, by day and night.
 *
 * Three ideas hold it together:
 *   1. A TOY is a pair of pictures: `day`, and `lit` (what shines at night). Whatever is drawn later hides the light
 *      behind it, so a joystick in front of a lit screen stays in front of it. Toys stand on toys (`put`, `add`).
 *   2. A VOLUME (ball, lathe, pipe, clay, cushion, the bulging wall...) only knows its shape and which way each pixel
 *      faces. A MATERIAL (six tones, dark to light, and a grain) only knows its colours. Any volume wears any material:
 *      lathe(t, x, y, profile, M.plum), dome(t, x, y, r, glazing(M.aqua)), wall(t, { m: boards(M.sky) }).
 *   3. Light comes from the top left and is cut into a few clean shapes, never sprinkled. Night is part of every part:
 *      a window, a tube or a bulb draws its lamp as it draws itself, and done() lets it colour what is next to it.
 *
 * A BUILDING IS A LIST OF PARTS, the furthest from us first: the wall, the roof and the shade under its eave, the one big
 * thing that gives the place its outline, the board, the door, the windows with somebody in them, planting, small life.
 *
 * WHERE THINGS GO on a plot that rises 48, 112 rows of it (for a lower one take the same number off every row):
 *   0 to 55     the roof and the big thing, which breaks the roof's outline. Leave row 0 to its outline.
 *   52 to 56    the wall starts up here, under the eave, 5 pixels in from the roof on each side: that is the depth.
 *   59 to 69    the empty face of the board, over the door, where board() hangs it by itself. Never above 48 or below 69.
 *   73 to 110   the door with its frame: 35 tall, on `foot`, in the middle. Windows from 78 to about 102.
 *   106 to 110  the plinth, which wall() lays by itself, and what grows in front of it.
 *   A five-tile front is 80 wide, its wall from 5 to 75: an 18 wide door leaves room for a window of 18 to 20 on each side.
 *   A seven-tile one is 112, its wall from 5 to 107: doors of 22 to 28, windows of 30 to 34.
 *
 * All measures are whole pixels of the picture, (0, 0) at its top left; `base` is always the row a thing stands on, `cx` its
 * middle. Nothing here uses a forbidden maths function (see PROD.md), and nothing is random: `salt` deals a part another hand.
 *
 *   1 the toy     2 materials      3 volumes     4 grains        5 walls and roofs    6 night    7 the plot and finishing
 *   8 openings    9 small life    10 on the roof    11 at the front    12 shapes for clay    13 behind the glass
 */
import { Pix, icos, isin, rgba, textWidth } from "../pix.mjs";
import { LIGHT, P, edge, shade, tint } from "../palette.mjs";

const { abs, ceil, floor, max, min, round, sqrt } = Math;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const inEllipse = (x, y, cx, cy, rx, ry) => {
  const dx = (x - cx) / rx;
  const dy = (y - cy) / ry;
  return dx * dx + dy * dy <= 1;
};

// =====================================================================================================================
// 1. The toy: a day picture and its lights
// =====================================================================================================================

/** A pair of pictures the same size: `day`, and `lit`, what is laid on top at night. */
export class Toy {
  constructor(w, h) {
    this.w = w;
    this.h = h;
    this.day = new Pix(w, h);
    this.lit = new Pix(w, h);
    this.soft = []; // [fn, dx, dy]: things with no outline, drawn last of all: steam, smoke
    this.glows = []; // [x, y, light, reach, falls, soft]: what throws coloured light on the things beside it at night
    this.doors = []; // { x, y, w, h } of every doorway, for look.mjs
  }
  /** One day pixel. It hides any light behind it. */
  set(x, y, c) {
    if (c) {
      this.day.set(x, y, c);
      this.lit.clear(x, y);
    }
    return this;
  }
  /** One pixel that shines at night in colour `c` (over whatever the day picture has there), or in the town's nearest to it. */
  glow(x, y, c) {
    if (c) {
      this.lit.clear(x, y);
      this.lit.set(x, y, asNight(c));
    }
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
  /**
   * A light source: it shines in colour `c` and colours whatever is within `reach` pixels with the light called `light`.
   * `falls`: only what is below it. `soft`: a lit pane, not a lamp, so what is next to it is never at its brightest.
   */
  beam(x, y, c, light, reach = 3, { falls = false, soft = false } = {}) {
    this.glow(x, y, c);
    if (reach) this.glows.push([x, y, light, reach, falls, soft]);
    return this;
  }
  /** ASCII art: `legend` gives each letter a colour, or [day, night] for a letter that shines. */
  stamp(x, y, rows, legend, { flip = false } = {}) {
    rows.forEach((row, j) =>
      [...row].forEach((ch, i) => {
        const c = legend[ch];
        if (!c) return;
        const px = x + (flip ? row.length - 1 - i : i);
        if (Array.isArray(c)) {
          this.set(px, y + j, c[0]);
          this.glow(px, y + j, c[1]);
        } else this.set(px, y + j, c);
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

// =====================================================================================================================
// 2. Materials: six tones, dark to light, the last one its gloss. A grain moves a pixel up or down them.
// =====================================================================================================================

const six = (...names) => ({ tones: names.map((n) => P[n]) });
/** A list to pick from by name: asking for a name that isn't there says which ones are, instead of failing somewhere else. */
const named = (what, list) =>
  new Proxy(list, {
    get: (o, k) => {
      if (typeof k === "string" && !(k in o)) throw new Error(`kit: there is no ${what} called "${k}". There are ${Object.keys(o).join(", ")}.`);
      return o[k];
    },
  });
/** The same for a plain list of names. */
const oneOf = (what, list, name) => {
  if (!list.includes(name)) throw new Error(`kit: there is no ${what} called ${JSON.stringify(name)}. There are ${list.map((n) => n ?? "null (none)").join(", ")}.`);
  return name;
};
/** The plain paints and stuffs. Use them as they are, or dress them: brick(M.terra), boards(M.lilac), tiles(M.sea). */
export const M = named("material", {
  pink: six("wine", "berry", "pink", "pinkL", "pinkP", "white"), // enamel, the brand's own
  berry: six("plum1", "wine", "berry", "pink", "pinkL", "pinkP"),
  blush: six("berry", "pink", "pinkL", "pinkP", "white", "white"), // pale pink paint
  plum: six("ink", "plum1", "plum2", "plum3", "plum4", "pinkP"),
  mauve: six("plum1", "plum2", "plum3", "plum4", "pinkP", "white"),
  violet: six("plum1", "plum2", "violet", "lilac", "lilacP", "white"),
  lilac: six("plum1", "violet", "lilac", "lilacP", "white", "white"),
  terra: six("wine", "terra1", "terra2", "terra3", "s7", "cream"),
  orange: six("terra1", "terra2", "orange", "yellow", "sand3", "white"),
  gold: six("s1", "s3", "honey", "yellow", "sand3", "white"),
  yellow: six("s3", "honey", "yellow", "sand3", "white", "white"),
  sand: six("s3", "s4", "sand1", "sand2", "sand3", "white"),
  oak: six("ink", "s0", "s1", "s2", "s3", "s4"), // dark timber
  timber: six("s0", "s1", "s2", "s3", "s4", "s5"),
  pine: six("s1", "s2", "s3", "s4", "s5", "s7"), // sunlit plank
  leather: six("ink", "wine", "terra1", "terra2", "terra3", "s7"),
  stone: six("plum1", "stone0", "stone1", "stone2", "stone3", "cream"),
  plaster: six("stone0", "stone1", "stone2", "stone3", "cream", "white"),
  cream: six("stone1", "stone2", "stone3", "cream", "white", "white"), // whitewash, china, paper
  sea: six("ink", "navy", "sea1", "sea2", "sea3", "sea4"),
  aqua: six("navy", "sea1", "sea2", "sea3", "sea4", "white"),
  mint: six("sea1", "sea2", "sea3", "sea4", "white", "white"),
  blue: six("ink", "navy", "blue", "blueL", "lilacP", "white"),
  sky: six("navy", "blue", "blueL", "lilacP", "white", "white"),
  leaf: six("ink", "leaf0", "leaf1", "leaf2", "leaf3", "leaf4"),
  grass: six("ink", "g0", "g1", "g2", "g3", "g4"),
  green: six("leaf0", "leaf1", "leaf2", "leaf3", "leaf4", "sand3"),
  iron: six("ink", "coal", "slate1", "slate2", "slate3", "slate4"),
  steel: six("slate1", "slate2", "slate3", "slate4", "white", "white"),
  coal: six("ink", "ink", "coal", "slate1", "slate2", "slate4"),
});
/** The same stuff with a grain: `fn(u, v, tone)` gives a new tone (a number) or a colour outright. */
export const grained = (m, fn) => ({ tones: m.tones, grain: m.grain ? (u, v, t) => fn(u, v, m.grain(u, v, t)) : fn });
/** The same stuff, n tones darker (a minus number: lighter). */
export const darker = (m, n = 1) => ({ ...m, tones: m.tones.map((_, i) => m.tones[clamp(i - n, 0, 5)]) });
/** The same stuff with its grain counted from (u0, v0): a band of chrome or of checks let into a wall. */
export const shifted = (m, u0, v0) => (typeof m === "function" ? (u, v) => shifted(m(u - u0, v - v0), u0, v0) : m.grain ? { ...m, grain: (u, v, t) => m.grain(u - u0, v - v0, t) } : m);
const ENDS = 1000; // this far down the grain (or up it) means a part of the thing that takes none: a lid, the ends of a roof
/** The same stuff with no more grain than a course line here and there: for the narrow ends of a roof, where every joint would be a crumb. */
const calm = (m) => (typeof m === "function" ? (u, v) => calm(m(u, v)) : m.grain ? {
  ...m,
  grain: (u, v, t) => {
    const k = m.grain(u, v, t);
    return typeof k === "string" ? k : t > 0 && mod(floor(v), 6) === 5 && dice(floor(u / 11), floor(v / 6), 41) < 0.5 ? t - 1 : t;
  },
} : m);
const isStuff = (m) => {
  if (!m?.tones) throw new Error(`kit: ${JSON.stringify(m) ?? "nothing"} is not a material. Give one of M (M.pink), one of them dressed (brick(M.terra)) or two (stripes(M.pink, M.cream)).`);
  return m;
};
const paint = (m, tone, u, v) => {
  while (typeof m === "function") m = m(u, v); // a pattern picks its material: stripes, checks, bands
  const t = isStuff(m).grain ? m.grain(u, v, tone) : tone;
  return typeof t === "string" ? t : m.tones[clamp(t, 0, 5)];
};
/** A steady "random" number 0..1 for a pair of whole numbers: the same on every machine. */
export const dice = (x, y, salt = 0) => {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(salt | 0, 974711)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const mod = (a, n) => ((a % n) + n) % n;
/** The plain tones behind a material or a pattern (a pattern answers for its first stripe). */
export const tonesOf = (m) => {
  while (typeof m === "function") m = m(0, 0);
  return isStuff(m).tones;
};

// =====================================================================================================================
// 3. Volumes
// =====================================================================================================================

// Where the sun is: up, to the left, and on our side of things.
const SUN = [-0.5, -0.62, 0.604];
/** How much light a surface facing (nx, ny) gets, -1 to 1. Both run -1..1; what is left over faces us. */
export const lightOn = (nx, ny) => nx * SUN[0] + ny * SUN[1] + sqrt(max(0, 1 - nx * nx - ny * ny)) * SUN[2];
const STEPS = [-0.28, 0.14, 0.7, 0.93]; // where deep shade, shade, base, light and bright begin

/** Pixels that are alone in their tone join a neighbour: the smallest mark is two pixels. */
function tidy(T, w, h) {
  for (let pass = 0; pass < 2; pass++)
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const t = T[y * w + x];
        if (t < 0) continue;
        const near = [];
        if (x > 0) near.push(T[y * w + x - 1]);
        if (x < w - 1) near.push(T[y * w + x + 1]);
        if (y > 0) near.push(T[(y - 1) * w + x]);
        if (y < h - 1) near.push(T[(y + 1) * w + x]);
        const inside = near.filter((n) => n >= 0);
        if (inside.length && !inside.includes(t)) T[y * w + x] = inside[0];
      }
}

/**
 * The heart of the kit: shade any shape. `at(x, y)` is asked about every pixel's middle in the box and answers null
 * (not part of it) or [nx, ny, u, v]: which way the surface faces there, and where on the surface that is (for the
 * grain). Where you would rather paint the light yourself it may answer [tone, u, v], 0 (darkest) to 5. `m` is a
 * material, or a function (u, v) that picks one.
 */
export function model(t, x0, y0, w, h, at, m, { steps = STEPS, bounce = true } = {}) {
  x0 = floor(x0);
  y0 = floor(y0);
  w = ceil(w) + 1;
  h = ceil(h) + 1;
  const T = new Int8Array(w * h).fill(-1);
  const U = new Float64Array(w * h);
  const V = new Float64Array(w * h);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const s = at(x0 + i + 0.5, y0 + j + 0.5);
      if (!s) continue;
      const k = j * w + i;
      if (s.length === 3) {
        [T[k], U[k], V[k]] = s;
        continue;
      }
      const l = lightOn(s[0], s[1]);
      let tone = 0;
      while (tone < 4 && l > steps[tone]) tone++;
      // light thrown back up by the ground: the far rim of a round thing is never the darkest part of it
      if (bounce && tone === 0 && s[0] * 0.5 + s[1] * 0.62 > 0.74) tone = 1;
      T[k] = tone;
      U[k] = s[2] ?? 0;
      V[k] = s[3] ?? 0;
    }
  tidy(T, w, h);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = j * w + i;
      if (T[k] >= 0) t.set(x0 + i, y0 + j, paint(m, T[k], U[k], V[k]));
    }
  return t;
}

/** The highlight of anything round and shiny: a curved stroke near the top left, and a dot where it ends. */
export function gloss(t, cx, cy, rx, ry, c = P.white, { from = 0.56, to = 0.76, wide = 0.84, dot = true } = {}) {
  for (let y = floor(cy - ry); y <= cy; y++)
    for (let x = floor(cx - rx); x <= cx + rx * 0.3; x++) {
      const dx = (x + 0.5 - cx) / rx;
      const dy = (y + 0.5 - cy) / ry;
      const r = sqrt(dx * dx + dy * dy);
      if (!r || !t.solid(x, y)) continue;
      const along = (dx * -0.66 + dy * -0.75) / r; // 1 in the middle of the stroke, less toward its ends
      const thin = ((1 - along) / (1 - wide)) * (to - from) * 0.4;
      if (along > wide && r > from + thin && r < to) t.set(x, y, c);
      const ddx = x + 0.5 - (cx - rx * 0.16);
      const ddy = y + 0.5 - (cy - ry * 0.7);
      if (dot && rx > 7 && ddx * ddx + ddy * ddy < 1.6) t.set(x, y, c);
    }
  return t;
}

/** A ball (or an egg, with `ry`). */
export function ball(t, cx, cy, r, m, { ry = r, shine = true } = {}) {
  model(t, cx - r, cy - ry, r * 2, ry * 2, (x, y) => {
    const dx = (x - cx) / r;
    const dy = (y - cy) / ry;
    return dx * dx + dy * dy <= 1 ? [dx, dy, dx * r, dy * ry] : null;
  }, m);
  if (shine) gloss(t, cx, cy, r, ry, tonesOf(m)[5]);
  return t;
}

/**
 * A round flat thing standing up and facing us: a coin, a clock, a record, a target, a plate. `rings` are [radius,
 * material] from the outside in; `thick` is its edge, seen on the right and underneath.
 */
export function disc(t, cx, cy, rings, { thick = 2, rim = 1.6 } = {}) {
  const [R, body] = rings[0];
  const C = tonesOf(body);
  for (let k = thick; k > 0; k -= 0.5)
    for (let y = floor(cy - R); y <= cy + R + k; y++) for (let x = floor(cx - R); x <= cx + R + k; x++) if (inEllipse(x + 0.5, y + 0.5, cx + k * 0.8, cy + k * 0.6, R, R)) t.set(x, y, C[k > thick - 1 ? 0 : 1]);
  model(t, cx - R, cy - R, R * 2, R * 2, (x, y) => {
    const dx = x - cx;
    const dy = y - cy;
    const d = sqrt(dx * dx + dy * dy);
    if (d > R) return null;
    // only the rolled edges turn away from us: each ring's outer edge out, the face flat
    const k = d > R - rim ? 0.8 : 0;
    return [(dx / (d || 1)) * k, (dy / (d || 1)) * k, dx, dy];
  }, (u, v) => {
    let m = body;
    for (const [r, one] of rings) if (u * u + v * v <= r * r) m = one;
    return m;
  });
  return t;
}

/** The direction of (x, y) in degrees, 0 to 360, 0 along x, growing toward y: a fit by plain arithmetic, the same everywhere. */
export function turn(x, y) {
  if (!x && !y) return 0;
  const flat = abs(x) >= abs(y);
  const z = flat ? y / x : x / y;
  const a = z * 45 - z * (abs(z) - 1) * (14.02 + 3.79 * abs(z));
  return ((flat ? (x < 0 ? 180 + a : a) : (y < 0 ? 270 - a : 90 - a)) + 360) % 360;
}
/** A soft curve through points [a, b] (sorted by a): the b at any a. For the outline of a vase, the sag of a roof. */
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
    return (2 * s3 - 3 * s2 + 1) * b0 + (s3 - 2 * s2 + s) * d * before + (-2 * s3 + 3 * s2) * b1 + (s3 - s2) * d * after;
  };
}

// We look down at the town: a round thing's rim is an ellipse this much flatter than it is wide.
export const TILT = 0.34;
const TILT_COS = 0.94;

/**
 * Anything turned on a wheel: a bowl, a vase, a pin, a chimney pot, a shaker, a lamp shade. `profile` is its outline
 * from the top down, [row, radius] points (a soft curve runs through them); the first row is at `y`. Grain: u runs
 * round it, v down it. Its lid is plain; `cap: false` leaves the top open for you to fill. `lean` pushes the top sideways
 * by that much.
 */
export function lathe(t, cx, y, profile, m, { tilt = TILT, cap = true, lean = 0, straight = false, steps, bounce } = {}) {
  const last = profile[profile.length - 1][0];
  const soft = straight ? line(profile) : curve(profile);
  const R = max(...profile.map((p) => p[1])) + 1;
  const x0 = floor(cx - R - abs(lean));
  const w = ceil(R * 2 + abs(lean) * 2) + 2;
  const y0 = floor(y - R * tilt) - 1;
  const h = ceil(last + R * tilt * 2) + 3;
  const at = new Array(w * h).fill(null);
  for (let q = last; q >= -0.01; q -= 0.5) {
    const r = max(0.5, soft(q));
    const ry = r * tilt;
    const mid = cx + lean * (1 - q / last);
    const s = soft(min(last, q + 0.75)) - soft(max(0, q - 0.75));
    const run = min(last, q + 0.75) - max(0, q - 0.75);
    const slope = run ? s / run : 0;
    const c = 1 / sqrt(1 + slope * slope);
    const up = slope * c;
    for (let j = max(0, floor(y + q - ry - y0)); j < h && y0 + j <= y + q + ry; j++)
      for (let i = max(0, floor(mid - r - x0)); i < w && x0 + i <= mid + r; i++) {
        const dx = (x0 + i + 0.5 - mid) / r;
        const dy = (y0 + j + 0.5 - (y + q)) / ry;
        const d = dx * dx + dy * dy;
        if (d > 1) continue;
        if (q < 0.3 && cap && d < 0.92) {
          at[j * w + i] = [0, -0.8, dx * r, -ENDS];
          continue;
        }
        const n = sqrt(d) || 1;
        const side = dx / n;
        const front = dy / n;
        // how far round it is, for the grain: on the side that faces us the column alone says so, and the stripes run true
        const a = dy > 0 && d > 0.6 ? turn(sqrt(max(0, 1 - dx * dx)), dx) : turn(front, side);
        at[j * w + i] = [side * c, front * c * tilt - up * TILT_COS, ((a > 180 ? a - 360 : a) * r) / 57.3, q];
      }
  }
  const plain = (u, v) => { // the lid: the same stuff without its grain, in stripes if the sides are
    let one = m;
    while (typeof one === "function") one = one(u, 0);
    return v === -ENDS ? { tones: isStuff(one).tones } : m;
  };
  return model(t, x0, y0, w, h, (px, py) => (px < x0 + w && py < y0 + h ? at[floor(py - y0) * w + floor(px - x0)] : null), plain, { steps, bounce });
}
const line = (points) => (a) => {
  for (let i = 0; i + 1 < points.length; i++) if (a <= points[i + 1][0]) return points[i][1] + ((points[i + 1][1] - points[i][1]) * (a - points[i][0])) / (points[i + 1][0] - points[i][0]);
  return points[points.length - 1][1];
};

/** Points round an ellipse, `from` to `to` degrees (0 is right, 90 is nearest to us): for a tube or bulbs round a rim. */
export function ring(cx, cy, rx, ry = rx, from = 0, to = 360) {
  const n = max(4, round(abs(to - from) / 12));
  return Array.from({ length: n + 1 }, (_, i) => {
    const d = round(from + ((to - from) * i) / n);
    return [cx + (rx * icos(d)) / 1024, cy + (ry * isin(d)) / 1024];
  });
}

/**
 * The open top of a turned thing (a lathe with `cap: false`): its rim, the inside wall, lit on the right where the sun
 * gets in, and what fills it `deep` pixels down. With `light`, what fills it glows at night: soup, a fire, a drink
 * (`night`: its colours, in the middle and at the edge).
 */
export function mouth(t, cx, y, r, m, { rim = 2.5, deep = 3, fill = null, light = null, night = light && [LIGHT[light].hot, LIGHT[light].core], tilt = TILT, reach = 4 } = {}) {
  const C = tonesOf(m);
  const F = fill && tonesOf(fill);
  const ry = r * tilt;
  const [ix, iy] = [r - rim, ry - rim * 0.6];
  const [fx, fy] = [ix - deep * 0.5, iy - deep * 0.2];
  for (let j = floor(y - ry); j <= y + ry; j++)
    for (let i = floor(cx - r); i <= cx + r; i++) {
      const [px, py] = [i + 0.5, j + 0.5];
      if (!inEllipse(px, py, cx, y, r, ry)) continue;
      const dx = (px - cx) / r;
      const dy = (py - y) / ry;
      if (!inEllipse(px, py, cx, y, ix, iy)) t.set(i, j, C[dx * 0.5 + dy * 0.6 < -0.45 ? 5 : dx * 0.6 + dy * 0.5 > 0.62 ? 3 : 4]);
      else if (F && inEllipse(px, py, cx, y + deep, fx, fy)) {
        const dark = !inEllipse(px - 3, py - 2, cx, y + deep, fx, fy);
        const lit = inEllipse(px, py, cx, y + deep, fx, fy) && !inEllipse(px + 2, py + 1.6, cx, y + deep, fx, fy);
        t.set(i, j, F[dark ? 1 : lit ? 3 : 2]);
        if (light) t.beam(i, j, night[dx * dx + dy * dy < 0.34 ? 0 : 1], light, dx * dx + dy * dy > 0.5 ? reach : 0);
      } else t.set(i, j, C[dx < -0.35 ? 1 : dx < 0.3 ? 2 : 3]);
    }
  return t;
}

/**
 * Half a ball sitting on something: a dome, a parasol, a big top, a cloche. (cx, base) is the middle of its round foot.
 * `lobes` cuts it into that many gores for the grain: `m(gore, v)` can stripe it; `rise` squashes or stretches it.
 */
export function dome(t, cx, base, r, m, { rise = 1, lobes = 0, tilt = TILT, shine = true, hang = 0 } = {}) {
  const H = r * rise;
  const foot = (x) => {
    const dx = (x - cx) / r;
    const round_ = sqrt(max(0, 1 - dx * dx)) * r * tilt;
    if (!hang) return base + round_;
    // a canopy's edge hangs in scallops between its ribs
    const a = turn(dx, sqrt(max(0, 1 - dx * dx)));
    const k = mod((a * lobes) / 360, 1);
    return base + round_ + hang * 4 * k * (1 - k);
  };
  model(t, cx - r, base - H, r * 2, H + r * tilt + hang, (x, y) => {
    const dx = (x - cx) / r;
    const dy = (y - base) / (y < base ? H : r);
    if (abs(dx) > 1 || y > foot(x) || (y < base && dx * dx + dy * dy > 1)) return null;
    const dz = sqrt(max(0, 1 - dx * dx - min(1, dy * dy)));
    const front = dz * TILT_COS + dy * tilt;
    const high = -dy * TILT_COS + dz * tilt;
    const a = turn(dx, front);
    const gore = lobes ? (a * lobes) / 360 : (a * r) / 57.3;
    if (!lobes) return [dx, dy * 0.95, gore, (1 - high) * r];
    // each gore bellies out a little between its ribs
    const puff = (mod(gore, 1) - 0.5) * -0.5;
    return [clamp(dx + puff * front, -1, 1), dy * 0.95, gore, (1 - high) * r];
  }, m);
  if (shine) gloss(t, cx, base, r, H, tonesOf(m)[5]);
  return t;
}

/**
 * A round bar along a path: a pipe, a handle, a rope, a band of headphones, a saxophone. `path` is a list of [x, y];
 * `r` its radius, or a function of how far along (0 to 1). Grain: u across it, v along it.
 */
export function pipe(t, path, r, m, { soft = true, round: caps = true, steps } = {}) {
  const pts = soft && path.length > 2 ? spline(path) : path;
  const rad = typeof r === "function" ? r : () => r;
  const len = [0];
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i][0] - pts[i - 1][0];
    const dy = pts[i][1] - pts[i - 1][1];
    len.push(len[i - 1] + sqrt(dx * dx + dy * dy));
  }
  const all = len[len.length - 1] || 1;
  let R = 0;
  for (let i = 0; i <= 20; i++) R = max(R, rad(i / 20));
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const x0 = min(...xs) - R;
  const y0 = min(...ys) - R;
  return model(t, x0, y0, max(...xs) + R - x0, max(...ys) + R - y0, (x, y) => {
    let best = null;
    for (let i = 0; i + 1 < pts.length; i++) {
      const [ax, ay] = pts[i];
      const bx = pts[i + 1][0] - ax;
      const by = pts[i + 1][1] - ay;
      const l2 = bx * bx + by * by;
      if (!l2) continue;
      let k = ((x - ax) * bx + (y - ay) * by) / l2;
      if (!caps && ((i === 0 && k < 0) || (i === pts.length - 2 && k > 1))) continue;
      k = clamp(k, 0, 1);
      const dx = x - (ax + bx * k);
      const dy = y - (ay + by * k);
      const along = (len[i] + (len[i + 1] - len[i]) * k) / all;
      const rr = rad(along);
      const d = sqrt(dx * dx + dy * dy) / rr;
      if (d <= 1 && (!best || d < best[4])) best = [dx / rr, dy / rr, (dx * by - dy * bx) / sqrt(l2), along * all, d];
    }
    return best;
  }, m, { steps });
}
/** A path with its corners rounded off: eight points for every one given. */
export function spline(path) {
  const out = [];
  for (let i = 0; i + 1 < path.length; i++) {
    const p0 = path[max(0, i - 1)];
    const p1 = path[i];
    const p2 = path[i + 1];
    const p3 = path[min(path.length - 1, i + 2)];
    for (let k = 0; k < 8; k++) {
      const s = k / 8;
      const f = (a, b, c, d) => 0.5 * (2 * b + (c - a) * s + (2 * a - 5 * b + 4 * c - d) * s * s + (3 * b - a - 3 * c + d) * s * s * s);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(path[path.length - 1]);
  return out;
}

/**
 * Any flat shape pressed out of clay: its edges roll over, its middle swells. `shape` is ASCII art (anything but "."
 * and " " is clay) or a test (x, y) with a size; a legend gives a letter its own material. `puff` is how many pixels
 * the edge takes to roll over: the half-width of the thing for a sausage, 2 or 3 for a biscuit.
 */
export function clay(t, x, y, shape, m, { puff = 4, legend = null, w, h, steps } = {}) {
  const rows = Array.isArray(shape) ? shape : null;
  const W = rows ? max(...rows.map((r) => r.length)) : w;
  const H = rows ? rows.length : h;
  const is = rows ? (i, j) => (rows[j]?.[i] ?? ".") !== "." && rows[j][i] !== " " : (i, j) => i >= 0 && j >= 0 && i < W && j < H && shape(i + 0.5, j + 0.5);
  const R = ceil(puff);
  let Z = new Float64Array((W + 2) * (H + 2));
  const I = (i, j) => (j + 1) * (W + 2) + i + 1;
  const inside = new Uint8Array(Z.length);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) if (is(i, j)) inside[I(i, j)] = 1;
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      if (!inside[I(i, j)]) continue;
      let d2 = puff * puff;
      for (let b = -R; b <= R; b++)
        for (let a = -R; a <= R; a++) {
          if (a * a + b * b >= d2) continue;
          const ii = i + a;
          const jj = j + b;
          if (ii < -1 || jj < -1 || ii > W || jj > H || !inside[I(ii, jj)]) d2 = a * a + b * b;
        }
      const k = 1 - (sqrt(d2) - 0.5) / puff;
      Z[I(i, j)] = puff * sqrt(max(0, 1 - k * k));
    }
  // two rounds of smoothing, so the tones come out as shapes and not as noise
  for (let pass = 0; pass < 2; pass++) {
    const S = Z.slice();
    for (let j = 0; j < H; j++)
      for (let i = 0; i < W; i++) {
        if (!inside[I(i, j)]) continue;
        let sum = 0;
        for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) sum += Z[I(i + a, j + b)] * (a && b ? 1 : a || b ? 2 : 4);
        S[I(i, j)] = sum / 16;
      }
    Z = S;
  }
  const letters = legend ? (u, v) => legend[rows[clamp(floor(v), 0, H - 1)]?.[clamp(floor(u), 0, W - 1)]] ?? m : m;
  return model(t, x, y, W, H, (px, py) => {
    const i = floor(px - x);
    const j = floor(py - y);
    if (i < 0 || j < 0 || i >= W || j >= H || !inside[I(i, j)]) return null;
    const gx = (Z[I(i + 1, j)] - Z[I(i - 1, j)]) / 2;
    const gy = (Z[I(i, j + 1)] - Z[I(i, j - 1)]) / 2;
    const n = sqrt(1 + gx * gx + gy * gy);
    return [-gx / n, -gy / n, i + 0.5, j + 0.5];
  }, letters, { steps });
}

/** A padded slab: flat in the middle, its edges rolled over `puff` pixels, its corners round. Boards, pads, lids, doors. */
export function cushion(t, x, y, w, h, m, { r = 4, puff = 3, bow = 0, steps } = {}) {
  const sag = arc(x, w, bow);
  return model(t, x, y, w, h + bow, (px, py0) => {
    const py = py0 - sag(px);
    if (px < x || px > x + w || py < y || py > y + h) return null;
    // how far inside the rounded rectangle, and which way its nearest edge lies
    const qx = max(x + r - px, px - (x + w - r));
    const qy = max(y + r - py, py - (y + h - r));
    const sx = px < x + w / 2 ? -1 : 1;
    const sy = py < y + h / 2 ? -1 : 1;
    let d;
    let nx = 0;
    let ny = 0;
    if (qx > 0 && qy > 0) {
      const l = sqrt(qx * qx + qy * qy);
      d = r - l;
      nx = (sx * qx) / (l || 1);
      ny = (sy * qy) / (l || 1);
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
/** The curve of a bulging front: for each column, how many pixels lower it is than the corners (0 there, `bow` in the middle). */
export const arc = (x, w, bow) => (px) => {
  const k = (px - x - w / 2) / (w / 2);
  return bow ? round(bow * (1 - min(1, k * k))) : 0;
};

/** A box seen from above and in front: a lit lid `d` deep over a face `h` tall. Crates, steps, chimneys, machines. */
export function block(t, x, y, w, d, h, m, { r = 1, lid = null } = {}) {
  const top = lid ?? m;
  model(t, x, y, w, d, (px, py) => (cut(px - x, py - y, w, d + 9, r) ? [0, -0.82, px - x, py - y] : null), top, { bounce: false });
  model(t, x, y + d, w, h, (px, py) => {
    if (!cut(px - x, py - y + 9, w, d + h + 9, r)) return null;
    const i = px - x;
    return [i < 1.5 ? -0.6 : i > w - 2.5 ? 0.8 : 0.12, 0.1, i, py - y - d];
  }, m, { bounce: false });
  // the front edge of the lid catches the light
  const hi = tonesOf(top)[4];
  for (let i = r; i < w - r; i++) t.set(x + i, y + d - 1, hi);
  return t;
}
const cut = (i, j, w, h, r) => {
  if (i < 0 || j < 0 || i > w || j > h) return false;
  if (r <= 2) return min(i, w - i) + min(j, h - j) >= r;
  const a = r - min(i, w - i);
  const b = r - min(j, h - j);
  return a <= 0 || b <= 0 || a * a + b * b <= r * r;
};

// =====================================================================================================================
// 4. Grains: what a surface is made of. Each takes a plain material and gives it back dressed.
// =====================================================================================================================

/** Brickwork, shown in patches the way a brush would: some of the joints, a few odd bricks. */
export const brick = (m, { w = 8, h = 4, salt = 1, much = 0.6 } = {}) =>
  grained(m, (u, v, t) => {
    const row = floor(v / h);
    const uu = u + (mod(row, 2) * w) / 2;
    const col = floor(uu / w);
    if (dice(floor((col + mod(row, 2)) / 2), floor(row / 2), salt) > much) return t;
    if (mod(floor(v), h) === h - 1 || mod(floor(uu), w) === w - 1) return t - 1;
    const odd = dice(col, row, salt + 7);
    return odd < 0.16 ? t + 1 : odd > 0.9 ? t - 1 : t;
  });
/** Clapboard: boards laid flat one over the next, with a lit top edge and a dark line under each. */
export const boards = (m, { h = 5, salt = 2 } = {}) =>
  grained(m, (u, v, t) => {
    const row = floor(v / h);
    const k = mod(floor(v), h);
    if (k === h - 1) return dice(floor((u + row * 11) / 13), row, salt) < 0.16 ? t : t - 1;
    if (k === 0 && dice(floor((u + row * 5) / 17), row, salt + 1) < 0.45) return t + 1;
    return k < h - 1 && mod(floor(u + row * 29), 61) === 0 ? t - 1 : t;
  });
/** Upright planks with a dark seam between them, one or two of them darker, a knot here and there. */
export const planks = (m, { w = 6, salt = 3 } = {}) =>
  grained(m, (u, v, t) => {
    const col = floor(u / w);
    const k = mod(floor(u), w);
    if (k === w - 1) return t - 1;
    const odd = mod(col * 3 + salt, 7); // one in seven darker, one in seven lighter, never two together
    const knot = floor(dice(col, 1, salt) * 60);
    if (k > 0 && k < 3 && mod(floor(v), 60) >= knot && mod(floor(v), 60) < knot + 2) return t - 1;
    return odd === 0 ? t - 1 : odd === 3 && k < 3 ? t + 1 : t;
  });
// The eye loses most of the joints of a roof where it is bright, and where it is in shade: there only one tile in three is drawn round.
const joint = (t, uu, row, w, salt) => t === 2 || dice(floor(uu / w / 2), row, salt + 31) < 0.34;
/** Clay tiles with round ends, each row half a tile along from the last. */
export const tiles = (m, { w = 7, h = 6, salt = 4 } = {}) =>
  grained(m, (u, v, t) => {
    const row = floor(v / h);
    const uu = floor(u + (mod(row, 2) * w) / 2);
    const a = mod(uu, w);
    const k = mod(floor(v), h);
    if (!joint(t, uu, row, w, salt)) return t;
    if (k === h - 1) return a === 0 ? t : t - 1;
    if (a === 0 && k >= h - 3) return t - 1;
    if (k === 0 && (a === 2 || a === 3) && dice(floor(uu / w), row, salt) < 0.25) return t + 1;
    return t;
  });
/** Slates: square ends, a joint between neighbours, the odd one that is newer than the rest. */
export const slates = (m, { w = 8, h = 6, salt = 5 } = {}) =>
  grained(m, (u, v, t) => {
    const row = floor(v / h);
    const uu = floor(u + mod(row, 2) * floor(w / 2));
    const a = mod(uu, w);
    const k = mod(floor(v), h);
    if (joint(t, uu, row, w, salt) && (k === h - 1 || (a === 0 && k > 0))) return t - 1;
    const odd = dice(floor(uu / w), row, salt);
    return odd < 0.07 && a > 0 && k < h - 1 ? t + 1 : t;
  });
/** Corrugated iron: a light, a flat and a dark for every fold, a lap where two sheets meet, rust if you ask for it. */
export const iron = (m, { w = 4, sheet = 22, rust = 0, salt = 6 } = {}) =>
  grained(m, (u, v, t) => {
    const k = mod(floor(u), w);
    const bite = floor(dice(floor(u / w), 0, salt) * 4);
    if (rust && v > rust - bite) return k === w - 1 ? P.terra1 : k === 0 ? P.terra3 : P.terra2;
    if (mod(floor(v), sheet) === sheet - 1) return t - 1;
    return k === 0 ? t + 1 : k === w - 1 ? t - 1 : t;
  });
/** Blocks of stone in courses, no two the same width, each with a lit corner. */
export const blocks = (m, { h = 8, salt = 8 } = {}) => {
  const WIDTHS = [13, 9, 11, 15, 8, 12];
  return grained(m, (u, v, t) => {
    const row = floor(v / h);
    let a = mod(floor(u) + row * 7, 68);
    let i = mod(row, 6);
    while (a >= WIDTHS[i]) {
      a -= WIDTHS[i];
      i = (i + 1) % 6;
    }
    const k = mod(floor(v), h);
    if (k === h - 1 || a === WIDTHS[i] - 1) return t - 1;
    if (k === 0 && a < 4) return t + 1;
    return dice(i, row, salt) < 0.14 ? t - 1 : t;
  });
};
/** Two materials in upright stripes `w` pixels wide: canvas, a helter-skelter, a beach hut. */
export const stripes = (a, b, w = 6) => (u) => (mod(floor(u / w), 2) ? b : a);
/** Two materials in squares: the foot of a diner, a dance floor, a flag. */
export const checks = (a, b, s = 3) => (u, v) => (mod(floor(u / s) + floor(v / s), 2) ? b : a);
/** Fish-scale tiles: round ends, each row half a scale along. For turrets, mermaids and anything a little grand. */
export const scales = (m, { w = 6, h = 4 } = {}) =>
  grained(m, (u, v, t) => {
    const row = floor(v / h);
    const a = mod(u + (mod(row, 2) * w) / 2, w) - w / 2;
    const k = mod(v, h);
    const low = h * sqrt(max(0, 1 - (a * a * 4) / (w * w)));
    return k > low - 0.2 ? t - 1 : k < 1.2 && a < 0 ? t + 1 : t;
  });
/** Panes in white bars: turns any roof into a glasshouse. `bar` is the colour of the ironwork; on a dome the uprights stop `crown` pixels short of the top. */
export const glazing = (m = M.mint, { w = 8, h = 9, bar = P.white, crown = 0 } = {}) =>
  grained(m, (u, v, t) => {
    if (v < crown) return v > crown - 1.3 ? bar : t;
    const a = mod(floor(u), w);
    const b = mod(floor(v), h);
    if (a === 0 || b === 0) return bar;
    return a + b > 3 && a + b < 7 && b < h - 2 ? min(4, t + 1) : min(4, t); // glass is never as white as its bars
  });
/** A roof mended with whatever was to hand: patches of `others` let into `m`, each with its stitches. */
export const patched = (m, others = [M.berry, M.sand], { size = 14, salt = 9, much = 0.3 } = {}) => (u, v) => {
  const tall = floor(size * 0.7);
  const i = floor(u / size);
  const j = floor(v / tall);
  if (dice(i, j, salt) > much) return m;
  const a = mod(floor(u), size);
  const b = mod(floor(v), tall);
  const w = size - 4;
  const h = tall - 3;
  if (a > w || b > h) return m;
  const one = others[floor(dice(i, j, salt + 1) * others.length)];
  const edge_ = a === 0 || b === 0 || a === w || b === h;
  return edge_ ? darker({ tones: tonesOf(one) }, mod(a + b, 2) ? 2 : 1) : { tones: tonesOf(one) };
};
/** Round spots of `b` on `a`, `r` pixels from middle to rim, for a bow, a cushion roof, a toadstool. */
export const spots = (a, b, { every = 12, r = 3 } = {}) => (u, v) => {
  const tall = round(every * 0.8);
  const row = floor(v / tall);
  const x = mod(u + (mod(row, 2) * every) / 2, every) - every / 2;
  const y = mod(v, tall) - tall / 2;
  return x * x + y * y < r * (r + 0.6) ? b : a;
};
/** Thatch: combed straw in courses, each with a ragged hem and the shadow under it, strands here and there. */
export const thatch = (m = M.sand, { h = 14, salt = 12 } = {}) =>
  grained(m, (u, v, t) => {
    const row = floor(v / h);
    const k = mod(floor(v), h);
    const x = floor(u);
    const ragged = 1 + floor(dice(floor(x / 2), row - 1, salt) * 3.4); // how far the course above hangs over this one
    if (row && k < ragged) return t;
    if (row && k < ragged + 2) return t - 2;
    const from = floor(dice(x, row, salt + 1) * (h - 4));
    const kind = dice(x, row, salt + 2);
    if (k < from || k > from + 5) return t;
    return kind < 0.2 ? t - 1 : kind > 0.86 ? t + 1 : t;
  });
// A patch of leaves that repeats, 18 by 12: L catches the light, d is the dark curl under a tuft.
const LEAVES = [
  "..LLL......LL.....",
  ".LLL......LLL....d",
  ".L......d.L.....dd",
  "......dd......ddd.",
  "d...ddd.....ddd...",
  "..........LL......",
  "...LLL...LLL....L.",
  "..LLL....L.....LLL",
  "..L.....d.....d...",
  ".......dd....dd...",
  "....dddd...ddd....",
  "..................",
];
/** Leaves, for anything that grows: round tufts, lit on their top left, a dark curl under each. */
export const foliage = (m = M.leaf) =>
  grained(m, (u, v, t) => {
    const k = LEAVES[mod(floor(v), 12)][mod(floor(u), 18)];
    return k === "L" && t > 1 ? t + 1 : k === "d" && t > 0 ? t - 1 : t;
  });
/** Glass: a slanting band of sky across it. */
export const glass = (m = M.aqua, { every = 26 } = {}) =>
  grained(m, (u, v, t) => {
    const k = mod(floor(u + v), every);
    return k < 5 || (k > 6 && k < 9) ? t + 1 : t;
  });
/** Long level folds, `h` rows each, a light edge on every one: the chrome siding of a diner, a tin shed, a caravan. */
export const siding = (m = M.steel, { h = 3 } = {}) =>
  grained(m, (u, v, t) => {
    const k = mod(floor(v), h);
    return k === 0 ? t + 1 : k === h - 1 ? t - 1 : t;
  });
/** Wooden shingles: narrow, their feet ragged, the odd one newer than the rest. A cabin, a beach hut, a roof that has seen weather. */
export const shingles = (m = M.timber, { w = 5, h = 5, salt = 13 } = {}) => {
  const at = (u, row) => floor(u + mod(row, 2) * 2);
  const long = (u, row) => dice(floor(at(u, row) / w), row, salt) < 0.34; // this one hangs a pixel lower than its neighbours
  return grained(m, (u, v, t) => {
    const row = floor(v / h);
    const uu = at(u, row);
    const k = mod(floor(v), h);
    if (k === h - 1 ? !long(u, row) : k === 0 && row > 0 && long(u, row - 1)) return t - 1;
    if (!joint(t, uu, row, w, salt)) return t;
    if (mod(uu, w) === 0 && k > 0) return t - 1;
    return dice(floor(uu / w), row, salt + 1) < 0.12 && k < h - 1 ? t + 1 : t;
  });
};
/** Sheet metal laid down the slope with standing seams `w` pixels apart, and a lap where one sheet ends: zinc, copper, a modern roof. */
export const seams = (m = M.steel, { w = 9, sheet = 26 } = {}) =>
  grained(m, (u, v, t) => {
    const k = mod(floor(u), w);
    if (k === 0) return t + 1;
    return k === w - 1 || mod(floor(v) + floor(u / w) * 10, sheet) === sheet - 1 ? t - 1 : t;
  });
/** Big flat sheets, `w` by `h`, each with a lit edge and a seam: a warehouse, enamel, plywood, a shipping container. `rivets` pins their corners. */
export const panels = (m = M.steel, { w = 18, h = 16, rivets = false } = {}) =>
  grained(m, (u, v, t) => {
    const a = mod(floor(u), w);
    const b = mod(floor(v), h);
    if (a === w - 1 || b === h - 1) return t - 1;
    if (a === 0 || b === 0) return t + 1;
    return rivets && (a === 2 || a === w - 4) && (b === 2 || b === h - 4) ? t - 2 : t;
  });
/** Upright folds, `w` pixels each: fluted metal, a pleated curtain, a shell. */
export const flutes = (m = M.steel, { w = 4 } = {}) =>
  grained(m, (u, v, t) => {
    const k = mod(floor(u), w);
    return k === 0 ? t + 1 : k === w - 1 ? t - 1 : t;
  });
/** Polished metal: not shaded by the sun but by what it mirrors, sky above, a dark horizon, warm ground below. Bands run across `h` rows. */
export const chrome = (h) => ({
  tones: M.steel.tones,
  grain: (u, v) => {
    const k = clamp(v / h, 0, 0.999);
    return k < 0.14 ? P.slate4 : k < 0.36 ? P.white : k < 0.5 ? P.slate4 : k < 0.6 ? P.slate2 : k < 0.74 ? P.slate3 : k < 0.9 ? P.slate4 : P.slate2;
  },
});

// =====================================================================================================================
// 5. Walls and roofs
// =====================================================================================================================

/** A cast shadow: everything drawn so far where `test(x, y)` holds goes `steps` down its own ramp. */
export function cast(t, x0, y0, w, h, test = () => true, steps = 1) {
  for (let y = floor(y0); y < y0 + h; y++)
    for (let x = floor(x0); x < x0 + w; x++) {
      const c = test(x, y) && t.day.get(x, y);
      if (c) t.day.set(x, y, shade(c, steps));
    }
  return t;
}
/** The shadow an eave, a deck or an awning drops on what is under it: `d` rows, the first `deep` of them darkest. `yAt` is its lower edge. */
export function under(t, x, w, yAt, d = 5, { deep = 2 } = {}) {
  const at = typeof yAt === "function" ? yAt : () => yAt;
  for (let i = 0; i < w; i++) {
    const y = at(x + i + 0.5);
    cast(t, x + i, y, 1, d);
    cast(t, x + i, y, 1, deep);
  }
  return t;
}

/**
 * A stretch of the front that stands nearer to us than the rest: lit down its left side, throwing its shade on what is to
 * the right of it, on a plinth of its own that comes `out` rows further down. Two of them make a porch of a plain front.
 * Draw the wall to `base: t.foot - out` first (wall's `h`), then the bays, then a door with that same `base`, then steps.
 */
export function bay(t, { x, y, w, base = t.foot, m, out = 3, bands = [], plinth: foot = M.stone }) {
  const h = base + 1 - y;
  add(t, x - 1, y, w + 2, h, (s) => {
    s.foot = h - 1;
    wall(s, { x: 1, y: 0, w, h, m, bow: 0, belly: 0, round: 5, bands, plinth: foot });
  }, { shadow: [out, 0] });
  return { x, y, w, h };
}
/**
 * A front wall: not a flat box but a loaf. Its courses bow `bow` pixels toward us in the middle, its sides swell by
 * `belly`. It stands 5 pixels in from the edge of the plot (the roof goes out to the edge and hangs over it) on a straight
 * plinth of stone (`plinth`: its material, or null). `bands` paints strips along it: [rows up from the ground, height,
 * material]. `top` may be a function of x (the slope of a gable). Left out, `h` reaches the ground. Gives back
 * { x, y, w, h, bow, foot }: foot is how many of its rows the plinth covers.
 */
export function wall(t, { x = 5, y, w = t.w - x * 2, h = (t.foot ?? t.h - 1) + 1 - y, m, bow = 3, belly = 1, round: rim = 8, bands = [], top = null, plinth: foot = M.stone }) {
  const sag = arc(x, w, bow);
  model(t, x, y, w, h, (px, py) => {
    if (py > y + h || (top && py < top(px))) return null;
    const k = ((py - y) / h) * 2 - 1;
    const inset = belly * k * k;
    const left = px - x - inset;
    const right = x + w - inset - px;
    if (left < 0 || right < 0) return null;
    const nx = left < rim ? -(1 - left / rim) : right < rim ? 1 - right / rim : 0;
    return [nx * 0.9, 0, px - x, py - y + bow - sag(px)];
  }, bands.length ? (u, v) => {
    const hit = bands.find(([up, tall]) => v >= h - up - tall && v < h - up);
    return hit ? shifted(hit[2], 0, h - hit[0] - hit[1]) : m;
  } : m);
  if (foot) plinth(t, { x: x - 1, w: w + 2, base: y + h - 1, m: foot });
  return { x, y, w, h, bow, foot: foot ? 5 : 0 };
}
/** The straight stone foot a building stands on: `h` rows ending on row `base`, jointed every `joint` pixels, lit along its top, the last rows in its own shadow. */
export function plinth(t, { x = 4, w = t.w - x * 2, base = t.foot, h = 5, m = M.stone, joint = 11 } = {}) {
  const C = tonesOf(m);
  under(t, x + 1, w - 1, base - h, 1, { deep: 0 });
  for (let i = 0; i < w; i++)
    for (let j = 0; j < h; j++) {
      const seam = mod(i + 4, joint) === 0 && j > 0;
      const tone = (j === 0 ? 4 : j < h - 2 || h < 4 ? 3 : j < h - 1 ? 2 : 1) - (seam ? 1 : 0) - (i > w - 4 ? 1 : 0);
      if ((i > 0 && i < w - 1) || j > 0) t.set(x + i, base - h + 1 + j, C[max(0, tone)]);
    }
  return t;
}
/**
 * A shaped front: the wall goes on up past its roof and hides it, with a coping laid along its top line. `shape` as in
 * gableLine: "stepped" for a picture house, "bell" a Dutch gable, "round" a music hall, "straight" a pediment. Its top is
 * at row `peak`, its shoulders `drop` lower (0: a plain straight parapet). What should show over the shoulders (a roof, the
 * big thing) is drawn before it. The rest is wall()'s, and so is what it gives back, with `line`: the coping's top at x.
 */
export function facade(t, { x = 5, w = t.w - x * 2, peak, drop = 24, shape = "stepped", trim = M.cream, trimH = 4, ...more }) {
  const front = gableLine({ x, w, peak, drop, shape });
  const at = (px) => front(clamp(px, x + 0.5, x + w - 0.5));
  const line = (px) => floor(min(at(px - 1), at(px), at(px + 1))); // each step of it hangs a pixel over the one below
  const body = wall(t, { x, w, y: peak, belly: 0, top: front, ...more });
  // the upright side of every step: lit on the left, in shade on the right
  for (let i = 1; i < w - 1; i++) {
    const [l, c, r] = [-1, 0, 1].map((k) => floor(at(x + i + 0.5 + k)));
    for (let y = c; y < max(l, r); y++)
      for (let k = 0; k < 2; k++) {
        const px = x + i + (l > c + 2 ? k : r > c + 2 ? -k : 0);
        const now = t.get(px, y);
        if (now && l > c + 2) t.set(px, y, tint(now));
        else if (now && r > c + 2) t.set(px, y, shade(now));
      }
  }
  under(t, x, w, (px) => line(px) + trimH, 3, { deep: 1 });
  lip(t, x - 2, w + 4, line, trimH, trim, { r: 1 });
  return { ...body, line };
}
/** Tufts of grass and small weeds that have found the gap between wall and pavement: `xs` are their places, on row `base`. `bloom` gives every other one a flower. */
export function tufts(t, xs, { base = t.foot, m = M.grass, bloom = null, salt = 1 } = {}) {
  const KINDS = [
    ["..l...l", ".ll..lm", ".lm.lm.", "dlmmlmd", ".dmmmd."],
    ["...l...", "l..lm..", "lm.lm.l", ".lmlmlm", ".dmmmmd"],
    [".l...", ".lm.l", "lmmlm", "dmmmd"],
    ["....l....", ".l..lm.l.", ".lm.lm.lm", "l.lmlmlm.", "lmlmmmmmd", ".dmmmmmd."],
  ];
  const C = tonesOf(m);
  xs.forEach((x, i) => {
    const rows = KINDS[floor(dice(x, i, salt) * KINDS.length)];
    const left = x - (rows[0].length >> 1);
    t.stamp(left, base - rows.length + 1, rows, { l: C[5], m: C[4], d: C[3] }, { flip: dice(x, i, salt + 1) < 0.5 });
    if (bloom && i % 2 === 0) t.stamp(x - 1, base - rows.length - 1, ["pq", "qq"], { p: tonesOf(bloom)[4], q: tonesOf(bloom)[2] }).set(x, base - rows.length + 1, C[3]);
  });
  return t;
}
/** An edge that hangs unevenly: for each column how many pixels lower than straight, 0 to `amp`, in soft lumps about `wide` across. For eaves, icing, snow, thatch. */
export const droop = (amp = 2, { wide = 17, salt = 1 } = {}) => {
  const at = (i) => (dice(i, 3, salt) * 0.7 + (mod(i, 2) ? 0.3 : 0)) * amp;
  return (px) => {
    const i = floor(px / wide);
    const k = px / wide - i;
    const s = k * k * (3 - 2 * k);
    return amp ? round(at(i) + (at(i + 1) - at(i)) * s) : 0;
  };
};

/** A thick rolled edge along a curve: the generous eave of a roof, a bargeboard, a ledge. `yAt` gives its top row. */
export function lip(t, x, w, yAt, h, m, { r = 2, gloss: shiny = false } = {}) {
  const at = typeof yAt === "function" ? yAt : () => yAt;
  for (let i = 0; i < w; i++) {
    const ends = max(0, r - min(i, w - 1 - i));
    const y = floor(at(x + i + 0.5));
    for (let k = ends; k < h - ends; k++) {
      const e = k / max(1, h - 1);
      let tone = k === 0 ? 4 : e < 0.42 ? 3 : e < 0.78 ? 2 : 1;
      if (k === h - 1 && h > 5) tone = 0;
      if (i > w - 1 - h) tone = max(0, tone - 1);
      if (shiny && k === 1 && ((i > 5 && i < w * 0.26) || (i > w * 0.28 && i < w * 0.31))) tone = 5;
      t.set(x + i, y + k, paint(m, tone, i, k));
    }
  }
  return t;
}

/**
 * How a big slope takes the sun, for a place on it from (0, 0), its top left, to (1, 1): a broad light plane at the top
 * left with a round edge, its own colour across the middle, a dark corner at the lower right. [right, down], as model() wants it.
 */
export const plane = (a, b) => {
  if (a * a * 1.5 + b * b * 1.1 < 0.42 + 0.12 * a) return [-0.2, -0.3];
  const [p, q] = [1 - a, 1 - b];
  return p * p * 2.1 + q * q * 1.3 < 0.16 ? [0.62, 0.3] : [0, -0.1];
};
/**
 * A hipped roof, its ridge running left to right: we see the front slope, both ends and a sliver of the back. `h` is
 * its whole height in the picture, the eave's `edge` included; `inset` how far the ridge stops short of each end
 * (0 makes it a plain pitched roof with the gables at the sides); it sags a little along the ridge, and its eave bows
 * out and hangs unevenly by up to `hang` pixels.
 */
export function hip(t, { x = 1, y, w = t.w - 2, h, m, inset = 14, back = 6, bow = 3, dip = 1, edge: rim = null, edgeH = 4, flare = 3, cap = null, hang = 2, salt = 1 }) {
  const H = h - bow - edgeH;
  const lumps = droop(hang, { salt });
  const curved = arc(x, w, bow);
  const bowAt = (px) => curved(px) + lumps(px);
  const dipAt = arc(x, w, dip);
  const bend = (px, b) => bowAt(px) * clamp(b / H, 0, 1) + dipAt(px) * (1 - clamp(b / H, 0, 1));
  const fit = inset > 0 ? inset : 0.01;
  model(t, x, y, w, h + 2, (px, py) => {
    const a = px - x;
    let b = py - y;
    b -= bend(px, b);
    if (b < 0 || b > H) return null;
    const k = clamp(b / H, 0, 1);
    const side = inset ? flare * (1 - k) * (1 - k) : 0; // the ends lean in toward the top
    if (a < side || a > w - side) return null;
    // where the hip line runs at this height: from the eave's corner up to the ridge's end, then back out to the far corner
    const hipAt = !inset ? 0 : b >= back ? fit * (1 - (b - back) / (H - back)) : fit * (b / back) + side * (1 - b / back);
    const fromRight = w - a;
    if (inset && a < hipAt) return [-0.6, -0.25, b, (hipAt - a) * 1.2 + 1 + ENDS];
    if (inset && fromRight < hipAt) return [0.66, 0.05, b, (hipAt - fromRight) * 1.2 + 1 + ENDS];
    if (b < back) return [0, -0.86, a, (back - b) * 1.5 + ENDS];
    return [...plane(a / w, (b - back) / (H - back)), a, b - back];
  }, (u, v) => (v >= ENDS ? shifted(calm(m), 0, ENDS) : m), { bounce: false });
  const tones = tonesOf(cap ?? m);
  // ridge tiles: a fat roll along the top and down the two front hips
  const put1 = (px, b, c) => t.set(floor(px), floor(y + b + bend(px, b)), c);
  if (inset) {
    for (let b = back; b < H; b += 0.5) {
      const hx = fit * (1 - (b - back) / (H - back));
      put1(x + hx, b, tones[4]);
      put1(x + hx + 1, b, tones[3]);
      put1(x + w - 1 - hx, b, tones[1]);
      put1(x + w - 2 - hx, b, tones[3]);
    }
  }
  for (let a = inset; a < w - inset; a++) {
    put1(x + a + 0.5, back - 1, tones[4]);
    put1(x + a + 0.5, back, mod(a - inset, 6) === 5 ? tones[2] : tones[3]);
    put1(x + a + 0.5, back + 1, tones[1]);
  }
  const eave = (px) => y + H + bowAt(px);
  lip(t, x, w, eave, edgeH, rim ?? darker(m, -1));
  return { x, y, w, h, eave: (px) => eave(px) + edgeH };
}

/** How a gable falls from its top (k = 0) to its eave (k = 1), as a share of the whole drop. For `gable` and `gableLine`. */
export const LINES = named("gable shape", {
  straight: (k) => k,
  tent: (k) => 2 * k - k * k, // steep at the top, flaring at the eaves: a tent, a witch's hat
  round: (k) => 1 - sqrt(max(0, 1 - k * k)), // the end of a barrel
  barn: (k) => (k < 0.55 ? k * 0.55 : 0.3025 + (k - 0.55) * 1.55), // a hay barn's two pitches
  bell: (k) => (k < 0.46 ? 0.62 - sqrt(1 - k * k * 2.2) * 0.62 : 1 - 0.834 * ((1 - k) / 0.54) * ((1 - k) / 0.54)), // round on top, then sweeping out: a Dutch gable
  stepped: (k) => floor(k * 5 + 0.001) / 5, // crow steps: a picture house, a guildhall
});
/**
 * The line of a gable, as a function of x: peak at its middle, `drop` lower at its ends. `shape` is one of LINES by name,
 * or a number: 0 straight, up to 1 swooping like a tent, down to -1 round. Give it to wall() as `top` for a shaped front.
 */
export const gableLine = ({ x = 1, w, peak, drop, shape = 0 }) => {
  const cx = x + w / 2;
  const named_ = typeof shape === "string" ? LINES[shape] : null;
  return (px) => {
    const k = min(1, abs(px - cx) / (w / 2));
    const f = named_ ? named_(k) : shape >= 0 ? k * (1 - shape) + (2 * k - k * k) * shape : k * (1 + shape) + (1 - sqrt(1 - k * k)) * -shape;
    return peak + f * drop;
  };
};
/**
 * A roof whose ridge runs away from us, so its gable faces the street: its top is at row `peak`, in the middle of `w`; the
 * slopes fall `drop` and run back `deep` rows. `shape`: see gableLine. `trim` is the bargeboard, `trimH` thick.
 */
export function gable(t, { x = 1, w = t.w - 2, peak, drop, deep, m, shape = 0, trim = M.pine, trimH = 5, cap = null }) {
  const cx = x + w / 2;
  const front = gableLine({ x, w, peak, drop, shape });
  model(t, x, peak - deep, w, deep + drop, (px, py) => {
    const f = front(px);
    if (px < x || px > x + w || py > f || py < f - deep) return null;
    const s = (front(min(x + w, px + 1.5)) - front(max(x, px - 1.5))) / 3;
    const n = sqrt(1 + s * s);
    return [(s / n) * 0.9, (-1 / n) * 0.35, f - py + 40, abs(px - cx) * n];
  }, m, { bounce: false });
  const tones = tonesOf(cap ?? m);
  for (let y = peak - deep - 1; y < peak; y++) t.set(cx - 1, y, tones[4]).set(cx, y, tones[3]).set(cx + 1, y, tones[1]);
  lip(t, x, w, (px) => front(px) - 1, trimH, trim, { r: 1 });
  return { x, w, cx, front, edge: (px) => front(px) - 1 + trimH };
}

/**
 * A flat roof you look down on: a deck inside a rounded parapet, its front edge standing `lipH` tall over the street.
 * `deck` is the floor (planks, gravel, tiles); things stood on it look best with `put`.
 */
export function flat(t, { x = 1, y, w = t.w - 2, h, rim, deck, lipH = 6, wide = 4, bow = 3, r = 7 }) {
  const H = h - bow - lipH;
  const sag = arc(x, w, bow);
  const off = (px, b) => sag(px) * clamp(b / H, 0, 1);
  cushion(t, x, y, w, H + 2, rim, { r, puff: 2 });
  model(t, x, y, w, H + bow, (px, py) => {
    const a = px - x;
    const b = py - y - off(px, py - y);
    return cut(a, b, w, H + 2, r * 0.6) ? [a < wide ? -0.4 : a > w - wide ? 0.5 : 0, -0.5, a, b] : null;
  }, rim, { bounce: false });
  model(t, x + wide, y + wide, w - wide * 2, H, (px, py) => {
    const a = px - x - wide;
    const b = py - y - wide - off(px, py - y);
    return cut(a, b, w - wide * 2, H - wide - 1, r * 0.5) ? [0, -0.05, a, b] : null;
  }, deck, { bounce: false });
  // the parapet's shadow on the deck, along the back and the left
  cast(t, x + wide, y + wide, w - wide * 2, H, (px, py) => {
    const a = px - x - wide;
    const b = py - y - wide - off(px, py - y);
    return (a < 2 || b < 3) && cut(a + 0.5, b + 0.5, w - wide * 2, H - wide - 1, r * 0.5) && b < H - wide - 1;
  });
  const eave = (px) => y + H + sag(px);
  lip(t, x, w, eave, lipH, rim, { r: 2 });
  return { x, y, w, h, eave: (px) => eave(px) + lipH, deck: { x: x + wide, y: y + wide, w: w - wide * 2, h: H - wide - 1 } };
}

/**
 * A roof like half a barrel lying on its side: a dark line along its back, a broad band of light across its shoulder that
 * runs out toward the right, dark under its belly, round ends. `ribs` pixels apart it has raised seams (0: none).
 */
export function barrel(t, { x = 1, y, w = t.w - 2, h, m, bow = 3, r = 14, ribs = 14 }) {
  const sag = arc(x, w, bow);
  const H = h - bow;
  model(t, x, y, w, h, (px, py) => {
    const a = px - x;
    const b = py - y - sag(px) * ((py - y) / h);
    if (b < 0 || b > H || a < 0 || a > w) return null;
    const e = min(a, w - a);
    const end = e < r ? 1 - e / r : 0;
    const turn_ = 1 - sqrt(1 - end * end);
    const top = turn_ * H * 0.5;
    if (b < top || b > H - turn_ * 5) return null;
    const k = (b - top) / (H - top); // 0 at its back, 1 under its belly
    const s = a / w;
    let tone = k < 0.07 ? 2 : k < 0.36 - s * 0.1 ? 3 : k < 0.72 - s * 0.08 ? 2 : k < 0.93 ? 1 : 0;
    if (k > 0.13 && k < 0.25 && s > 0.05 && s < 0.56 - k * 0.4) tone = 4; // the sun itself
    if (a > w - r * 0.62) tone = max(0, tone - 1);
    const seam = ribs ? mod(floor(a - (mod(w, ribs) >> 1)), ribs) : -1;
    if (seam === 0) tone = min(5, tone + 1);
    else if (seam === 1) tone = max(0, tone - 1);
    return [tone, a, b];
  }, m);
  return { x, y, w, h, eave: (px) => y + h - bow + sag(px) };
}
/**
 * A roof blown up out of round lobes, laid one over the next in the order you give them: a cloud, a pumpkin, popcorn,
 * meringue, petals. Each is [cx, cy, rx, ry] and keeps its own light and its own dark edge.
 */
export function lobes(t, list, m, { shine = true } = {}) {
  for (const [cx, cy, rx, ry = rx] of list) {
    const x = floor(cx - rx) - 1;
    const y = floor(cy - ry) - 1;
    add(t, x, y, ceil(rx * 2) + 3, ceil(ry * 2) + 3, (s) => ball(s, cx - x, cy - y, rx, m, { ry, shine }), { shadow: [1, 2] });
  }
  return t;
}

/** A roof like a fat pillow, for anything soft, silly or pastel: puffed all over, its front edge rolled under. */
export function pillow(t, { x = 1, y, w = t.w - 2, h, m, bow = 3, full = 0.8 }) {
  const cx = x + w / 2;
  const H = h - bow;
  const sag = arc(x, w, bow);
  model(t, x, y, w, h, (px, py) => {
    const dx = (px - cx) / (w / 2);
    const dy = (py - sag(px) * clamp((py - y) / H, 0, 1) - y - H / 2) / (H / 2);
    const e = dx * dx * dx * dx * (0.4 + 0.6 * dx * dx) + dy * dy * dy * dy;
    return e <= 1 ? [dx * abs(dx) * abs(dx) * full, dy * (0.35 + 0.65 * dy * dy) * full, px - x, py - y - sag(px)] : null;
  }, m);
  return { x, y, w, h, eave: (px) => y + H + sag(px) };
}

// =====================================================================================================================
// 6. Night: one call puts a light on both pictures, and the light colours what is next to it
// =====================================================================================================================

// Lamplight fades in five steps. Beside the lamp (0) and near it (1) a surface shows in its own colours, as that light
// makes them: here is what each makes of white. Further off (2, 3, 4) there is only a film of light, and the dark shows
// through it, so a light melts into any hour of the evening and never ends in a ring.
const FALL = {
  window: ["#ffecbe", "#efbd8c"],
  amber: ["#ffe4a6", "#eeae74"],
  pink: ["#ffa5cf", "#de7fbd"],
  cyan: ["#a4fff8", "#6fc8e2"],
  green: ["#c4ffac", "#86cf9c"],
  violet: ["#dcc9ff", "#b09bea"],
};
const FILM = { window: "#ffb85c", amber: "#ffab4a", pink: "#ff5f9e", cyan: "#45d8e0", green: "#6fdc7a", violet: "#9a78f0" };
const THIN = ["14", "26", "3c", "56", "78"]; // how much of it there is: five strengths, so the colours stay few
/** How pale a colour is, 0 to 1. */
const pale = (c) => {
  const [r, g, b] = rgba(c);
  return (r * 3 + g * 6 + b) / 2550;
};
const known = (light) => {
  if (!LIGHT[light]) throw new Error(`kit: there is no light called "${light}". There are ${Object.keys(LIGHT).join(", ")}.`);
  return light;
};
// The night has a palette too: the day's, the LIGHTs, and these, what the day's colours turn into by lamplight. Whatever
// solid goes on a lights layer becomes the nearest of them, so the whole town, night and day, fits one 256-colour picture.
const NIGHT = (
  "1f111f 421223 1a2436 2f2046 592425 3a327e 283f67 194388 572f5c 832247 3b4f38 753432 5b3a78 982830 165a9a 594946 " +
  "305678 3f5699 594a9c bc2364 813e74 496451 794d52 576638 714e8a 9a4c28 9a4371 a84748 d63343 825576 497567 c24531 " +
  "487a87 567f4d 946150 6a63d6 417cca a55398 b95283 588095 567bba 847368 8c67a2 627ca8 9d6687 7a8441 df5722 a6686a " +
  "728a64 dd5660 cd7137 e46444 a9769a 4aaa86 d36595 b86eb2 639bac cb7656 569bda 987fcc ed675f 75a27a a3907b ac944c " +
  "f26595 50b5c6 66aeb5 db77a3 c89182 91b557 68bace ee867b afb141 de9466 ef9053 dd8ac7 92b4b7 bcac77 bbaa9a 8fc490 " +
  "57dccc d1a5c6 e9a874 fe9ab3 9adf72 7ce899 c0d164 8ed5ef ffa7c9 feba61 9ddaca fbc092 cbdc9e efcc96 9defd6 a9feed"
).split(" ").map((c) => `#${c}`);
let LAMPLIT = null;
const litCache = new Map();
/** The town's nearest night colour to [r, g, b]. */
function nightly(rgb) {
  LAMPLIT ??= [...new Set([...Object.values(P), ...Object.values(LIGHT).flatMap((l) => [l.core, l.hot]), ...NIGHT])].map((c) => [c, ...rgba(c)]);
  const [r, g, b] = rgb;
  let out = null;
  let least = Infinity;
  for (const [c, R, G, B] of LAMPLIT) {
    const m = (r + R) / 2;
    const d = (2 + m / 256) * (r - R) * (r - R) + 4 * (g - G) * (g - G) + (2 + (255 - m) / 256) * (b - B) * (b - B); // close to how far apart they look
    if (d < least) [least, out] = [d, c];
  }
  return out;
}
/**
 * A day colour as it looks in the light called `light` (a key of LIGHT), `step` 0 (beside the lamp) to 4 (the edge of its
 * reach): 0 and 1 are solid, 2 to 4 a see-through film, thinner the darker the surface is. null: too little to see.
 */
export function litBy(c, light, step = 0) {
  if (step < 0) return null;
  const key = c + light + step;
  if (!litCache.has(key)) {
    known(light);
    if (step < 2) {
      const a = rgba(c);
      const b = rgba(FALL[light][step]);
      const haze = [0.13, 0.07][step]; // even a black wall shows the light in front of it
      litCache.set(key, nightly([0, 1, 2].map((i) => ((a[i] / 255) * (1 - haze) + haze) * b[i])));
    } else {
      const k = [0.52, 0.33, 0.18][min(step, 4) - 2] * (0.28 + 0.72 * pale(c)) * 255;
      const near = THIN.reduce((one, two) => (abs(parseInt(two, 16) - k) < abs(parseInt(one, 16) - k) ? two : one));
      litCache.set(key, k < 12 ? null : FILM[light] + near);
    }
  }
  return litCache.get(key);
}
/** The step (see litBy) for how strong a light is at a spot, 1 beside the lamp, 0 where it ends. -1: it does not reach. */
const stepOf = (k) => (k > 0.8 ? 0 : k > 0.6 ? 1 : k > 0.4 ? 2 : k > 0.2 ? 3 : k > 0 ? 4 : -1);
/** Any colour as the lights layer may have it: see NIGHT. */
function asNight(c) {
  let out = litCache.get(c);
  if (!out) litCache.set(c, (out = c.length > 7 ? c : nightly(rgba(c))));
  return out;
}
/** Neon by day: coloured glass with a highlight. */
const GLASS = { pink: [P.pinkL, P.white], cyan: [P.sea3, P.white], amber: [P.yellow, P.white], green: [P.leaf3, P.white], violet: [P.lilac, P.white], window: [P.sand3, P.white] };

/**
 * A neon tube along a path ([x, y] points): coloured glass by day, at night a hot line that colours everything near it.
 * `falls`: only what is below it. `wide: 2` is a fat one. `unlit` is a dead one. `day`: its glass and its glint.
 */
export function neon(t, path, light, { closed = false, reach = 4, soft = false, unlit = false, falls = false, wide = 1, day = GLASS[light] } = {}) {
  const pts = soft ? spline(path) : path;
  const all = closed ? [...pts, pts[0]] : pts;
  const seen = new Set();
  const px = [];
  for (let i = 0; i + 1 < all.length; i++) {
    const probe = { set: (x, y) => { const k = x * 1000 + y; if (!seen.has(k)) { seen.add(k); px.push([x, y]); } } };
    Pix.prototype.line.call(probe, round(all[i][0]), round(all[i][1]), round(all[i + 1][0]), round(all[i + 1][1]), 0);
  }
  if (wide > 1)
    for (const [x, y] of px)
      for (const [a, b] of [[1, 0], [0, 1], [1, 1]]) {
        t.set(x + a, y + b, day[0]);
        if (!unlit) t.beam(x + a, y + b, LIGHT[light].core, light, reach, { falls });
      }
  px.forEach(([x, y], i) => {
    t.set(x, y, wide > 1 || (mod(i, 23) > 1 && mod(i, 23) < 5) ? day[1] : day[0]);
    if (!unlit) t.beam(x, y, LIGHT[light].hot, light, reach, { falls });
  });
  return t;
}
/** One light bulb, two pixels square, screwed in with its middle at (x, y). `off`: it has blown. */
export function bulb(t, x, y, light = "amber", { reach = 3, off = false } = {}) {
  const L = LIGHT[known(light)];
  x = round(x) - 1;
  y = round(y) - 1;
  const day = off ? [P.stone2, P.stone1, P.stone0] : light === "amber" || light === "window" ? [P.sand3, P.yellow, P.honey] : [GLASS[light][1], GLASS[light][0], GLASS[light][0]];
  t.set(x, y, day[0]).set(x + 1, y, day[1]).set(x, y + 1, day[1]).set(x + 1, y + 1, day[2]);
  return off ? t : t.beam(x, y, L.hot, light, reach).beam(x + 1, y, L.hot, light, reach).beam(x, y + 1, L.hot, light, reach).beam(x + 1, y + 1, L.core, light, reach);
}
/** Bulbs along a path, about every `every` pixels, evenly spaced from its first point to its last. `lights` takes turns. */
export function bulbs(t, path, { every = 6, lights = ["amber"], reach = 4, soft = false, closed = false } = {}) {
  const pts = soft ? spline(path) : path;
  const all = closed ? [...pts, pts[0]] : pts;
  const len = [0];
  for (let i = 1; i < all.length; i++) {
    const dx = all[i][0] - all[i - 1][0];
    const dy = all[i][1] - all[i - 1][1];
    len.push(len[i - 1] + sqrt(dx * dx + dy * dy));
  }
  const total = len[len.length - 1];
  const n = max(1, round(total / every));
  for (let k = 0; k < (closed ? n : n + 1); k++) {
    const want = (total * k) / n;
    let i = 0;
    while (i + 2 < len.length && len[i + 1] < want) i++;
    const f = (want - len[i]) / (len[i + 1] - len[i] || 1);
    bulb(t, all[i][0] + (all[i + 1][0] - all[i][0]) * f, all[i][1] + (all[i + 1][1] - all[i][1]) * f, lights[k % lights.length], { reach });
  }
  return t;
}
/** Bulbs round the edge of a box, for a marquee. */
export const bulbRing = (t, x, y, w, h, more = {}) => bulbs(t, [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], { closed: true, ...more });
/** Wire hung between two points with bulbs on it, sagging by `sag`. */
export function festoon(t, x0, y0, x1, y1, { sag = 6, lights = ["amber", "pink", "cyan"], every = 7, wire = P.plum1, reach = 3 } = {}) {
  const at = (k) => [x0 + (x1 - x0) * k, y0 + (y1 - y0) * k + sag * 4 * k * (1 - k)];
  const pts = [];
  for (let i = 0; i <= 12; i++) pts.push(at(i / 12));
  for (let i = 0; i < 12; i++) {
    const probe = { set: (x, y) => t.set(x, y, wire) };
    Pix.prototype.line.call(probe, round(pts[i][0]), round(pts[i][1]), round(pts[i + 1][0]), round(pts[i + 1][1]), 0);
  }
  return bulbs(t, pts.map(([x, y]) => [x, y + 2]), { every, lights, reach });
}
/** A ball (or a dome, or a button) that is a lamp at night: hottest at the top left, its own colour at the rim. */
export function glowBall(t, cx, cy, r, light, { ry = r, rim = null, reach = 5, only = null } = {}) {
  const L = LIGHT[light];
  for (let y = floor(cy - ry); y <= cy + ry; y++)
    for (let x = floor(cx - r); x <= cx + r; x++) {
      const dx = (x + 0.5 - cx) / r;
      const dy = (y + 0.5 - cy) / ry;
      const d = dx * dx + dy * dy;
      if (d > 1 || !t.solid(x, y) || (only && !only(t.day.get(x, y)))) continue;
      const hx = dx + 0.28;
      const hy = dy + 0.32;
      const h = hx * hx + hy * hy;
      const c = h < 0.1 ? P.white : h < 0.34 ? L.hot : h < 1.1 ? L.core : (rim ?? L.core);
      t.beam(x, y, c, light, d > 0.8 ? reach : 0);
    }
  return t;
}
/** Light falling on a surface at night from something bigger than a tube: `test(x, y)` says where, `step` how far from the lamp it is (0 to 4). */
export function flood(t, x0, y0, w, h, light, step = 0, test = () => true) {
  for (let y = floor(y0); y < y0 + h; y++)
    for (let x = floor(x0); x < x0 + w; x++) {
      const c = test(x + 0.5, y + 0.5) && !t.lit.opaque(x, y) && t.day.get(x, y);
      if (c) t.glow(x, y, litBy(c, light, step));
    }
  return t;
}
/**
 * A lamp so near that things keep their own colours, `k` times as strong as by day: cloth it shines through, goods on a
 * counter right under it, a painted sign. (In flood's light every colour mixes with the lamp's.)
 */
export function showUp(t, x0, y0, w, h, light = "window", k = 1) {
  known(light);
  const lamp = rgba(LIGHT[light].hot).map((v) => (v + 255) / 2);
  for (let y = floor(y0); y < y0 + h; y++)
    for (let x = floor(x0); x < x0 + w; x++)
      if (t.day.get(x, y) && !t.lit.opaque(x, y)) t.glow(x, y, nightly(rgba(t.day.get(x, y)).slice(0, 3).map((v, i) => (v * lamp[i] * k) / 255)));
  return t;
}
/**
 * A glazed thing with a lamp inside it (a glasshouse, a lantern, a dome): each of its panes shines in one tone of its own,
 * brighter toward (cx, cy), and its bars, the pixels of colour `bar`, stand dark against them. Only what passes `test(x, y)`.
 */
export function lightUp(t, x0, y0, w, h, light = "window", { bar = P.white, test = () => true, cx = x0 + w / 2, cy = y0 + h / 2, salt = 1 } = {}) {
  const L = LIGHT[light];
  const is = (x, y) => x >= x0 && y >= y0 && x < x0 + w && y < y0 + h && t.solid(x, y) && test(x, y);
  const IRON = [bar, shade(bar), shade(bar, 2)]; // in the sun, and in the shade of an eave
  const seen = new Set();
  for (let y = floor(y0); y < y0 + h; y++)
    for (let x = floor(x0); x < x0 + w; x++) {
      if (!is(x, y) || seen.has(y * 1000 + x)) continue;
      if (IRON.includes(t.get(x, y))) {
        t.glow(x, y, litBy(P.stone1, light, 1));
        continue;
      }
      // everything inside the same four bars is one pane
      const pane_ = [[x, y]];
      seen.add(y * 1000 + x);
      let [sx, sy] = [0, 0];
      for (let n = 0; n < pane_.length; n++) {
        const [a, b] = pane_[n];
        sx += a;
        sy += b;
        for (const [i, j] of [[a + 1, b], [a - 1, b], [a, b + 1], [a, b - 1]])
          if (is(i, j) && !seen.has(j * 1000 + i) && !IRON.includes(t.get(i, j))) {
            seen.add(j * 1000 + i);
            pane_.push([i, j]);
          }
      }
      const dx = (sx / pane_.length - cx) / (w / 2);
      const dy = (sy / pane_.length - cy) / (h / 2);
      const d = sqrt(dx * dx + dy * dy) + (dice(floor(dx * 9), floor(dy * 9), salt) - 0.5) * 0.24;
      const c = d < 0.42 ? L.hot : d < 0.86 ? L.core : litBy(P.cream, light, 1);
      for (const [a, b] of pane_) t.beam(a, b, c, light, t.solid(a - 1, b) && t.solid(a + 1, b) && t.solid(a, b - 1) && t.solid(a, b + 1) ? 0 : 4, { soft: true });
    }
  return t;
}
/**
 * A lamp's round pool of light at night on whatever is at (cx, cy) and passes `test(x, y)`: one clear disc, then a soft
 * edge in three steps of film, `soft` of its radius wide. Keep it small: what makes it bright is the dark round it.
 */
export function pool(t, cx, cy, rx, ry, light = "window", { test = () => true, soft = 0.3 } = {}) {
  for (const [k, step] of [[1 - soft, 0], [1 - soft * 0.62, 2], [1 - soft * 0.3, 3], [1, 4]])
    flood(t, cx - rx * k, cy - ry * k, rx * 2 * k, ry * 2 * k, light, step, (x, y) => inEllipse(x, y, cx, cy, rx * k, ry * k) && test(floor(x), floor(y)));
  return t;
}

/**
 * A row of floodlights at the foot of something big: `r` pixels to each side of cx, gone `r * tall` up. Its light starts at
 * the thing's own lower edge and climbs it in three soft steps that keep that edge's shape, pale planes taking more of it
 * than dark ones and the far right hardly any: so it shows how round the thing is and never draws a ring on it. `near` is
 * litBy()'s step at the foot: 2 for a big thing, 1 for a small one standing among bulbs.
 * Call it on the big thing's own toy, inside add(), when the thing is drawn: it then lights that and nothing behind it.
 */
export function uplight(t, cx, base, r, light = "window", { tall = 1, near = 2 } = {}) {
  const middle = floor(clamp(cx, 0, t.w - 1));
  const edgeAt = (x) => {
    let y = min(t.h - 1, floor(base));
    while (y < t.h - 1 && t.solid(x, y + 1)) y++;
    while (y > 0 && !t.solid(x, y)) y--;
    return y;
  };
  for (const way of [1, -1])
    for (let x = way > 0 ? middle : middle - 1, foot = edgeAt(middle); x >= 0 && x < t.w && abs(x + 0.5 - cx) < r; x += way) {
      const low = edgeAt(x);
      if (low > foot - 10) foot = low; // a sudden jump is something hanging over: it is as far from the lamps as it is high
      const dx = (x + 0.5 - cx) / r;
      const reach = r * tall * (1 - dx * dx * (dx > 0 ? 1 : 0.75)); // less at both ends, and least on the side away from the sun
      for (let y = low; y > foot - reach && y >= 0; y--) {
        const c = !t.lit.opaque(x, y) && t.day.get(x, y);
        const k = (foot - y) / reach;
        if (c) t.glow(x, y, litBy(c, light, near + (k < 0.24 ? 0 : k < 0.56 ? 1 : 2)));
      }
    }
  return t;
}
/**
 * A beam of light in the air, at night only: it widens from a lamp at (x, y) to a round pool of radius `r` at (cx, cy),
 * `flat` as tall as it is wide. For a stage, a projector, one thing in a dark yard. It is brighter down its middle, lies on
 * the sky as on the wall, and leaves alone what is lit already.
 */
export function shaft(t, x, y, cx, cy, r, light = "window", { flat: low = 0.4 } = {}) {
  known(light);
  return later(t, (s, dx, dy) => {
    const [ax, ay, bx, by] = [x + dx, y + dy, cx + dx, cy + dy];
    // the beam is its own pool, shrinking back to the lamp
    const within = (px, py, k) => {
      for (let n = 1; n <= 40; n++) {
        const f = n / 40;
        if (inEllipse(px, py, ax + (bx - ax) * f, ay + (by - ay) * f, (1 + (r - 1) * f) * k, (1 + (r * low - 1) * f) * k)) return true;
      }
      return false;
    };
    for (let j = 0; j < s.h; j++)
      for (let i = 0; i < s.w; i++) {
        if (s.lit.opaque(i, j)) continue;
        const c = s.day.get(i, j);
        const [px, py] = [i + 0.5, j + 0.5];
        const pooled = c && inEllipse(px, py, bx, by, r, r * low);
        if (pooled && inEllipse(px, py, bx, by, r * 0.8, r * low * 0.8)) s.lit.set(i, j, litBy(tint(c, 2), light, 0));
        else if (pooled) s.lit.set(i, j, FILM[light] + THIN[4]);
        else if (within(px, py, 1)) s.lit.set(i, j, FILM[light] + THIN[within(px, py, 0.5) ? 2 : 0]);
      }
  });
}
/**
 * Sign art: a short word ("BAR", "24", "HA") in glass tube, or in bulbs if `size` is 2 or more. `dead` lists letters that
 * have gone out. (x, y) is its top left; it is 7 rows tall for each `size`.
 */
export function letters(t, x, y, word, light = "pink", { size = 1, dead = [], reach = 3, gap = 1 } = {}) {
  for (let n = 0, at = x; n < word.length; n++) {
    const w = textWidth(word[n]);
    const ink = new Pix(w, 8);
    ink.text(0, 0, word[n], P.ink);
    for (let j = 0; j < 8; j++)
      for (let i = 0; i < w; i++) {
        if (!ink.opaque(i, j)) continue;
        for (let b = 0; b < size; b++)
          for (let a = 0; a < size; a++) {
            const [px, py] = [at + i * size + a, y + j * size + b];
            t.set(px, py, GLASS[light][size > 1 && !a && !b ? 1 : 0]);
            if (!dead.includes(n)) t.beam(px, py, size > 1 && (a || b) ? LIGHT[light].core : LIGHT[light].hot, light, reach);
          }
      }
    at += (w + gap) * size;
  }
  return t;
}

/**
 * A short word in big bulbs ("HA", "BAR") on a dark board with a thin frame: five bulbs to a letter's width, seven to its
 * height, `step` pixels apart. (x, y) is its top left; `dead` lists letters that are out. Gives back { w, h }, its size.
 */
export function bulbWord(t, x, y, word, { light = "amber", step = 3, face = P.plum1, frame = M.gold, dead = [], reach = 4 } = {}) {
  const glyphs = [...word].map((ch) => {
    const g = new Pix(textWidth(ch), 8);
    g.text(0, 0, ch, P.ink);
    return g;
  });
  const w = glyphs.reduce((n, g) => n + (g.w + 1) * step, step) + 4;
  const h = 8 * step + 5;
  add(t, x, y, w, h, (s) => {
    cushion(s, 0, 0, w, h, frame, { r: 2, puff: 2 });
    s.rect(2, 2, w - 4, h - 4, face).hline(2, 2, w - 4, shade(face));
    let at = 2 + step;
    glyphs.forEach((g, n) => {
      for (let j = 0; j < 7; j++) for (let i = 0; i < g.w; i++) if (g.opaque(i, j)) bulb(s, at + i * step + 1, 3 + step + j * step, light, dead.includes(n) ? { off: true } : { reach });
      at += (g.w + 1) * step;
    });
  });
  return { w, h };
}
/** A four-pointed glint on something polished: a ring, a silver lid, a trophy. (x, y) is its middle, `r` how long its arms are. */
export function glint(t, x, y, r = 2, light = "window") {
  const L = LIGHT[known(light)];
  const [cx, cy] = [floor(x), floor(y)];
  for (let k = -r; k <= r; k++) for (const [i, j] of [[k, 0], [0, k]]) t.set(cx + i, cy + j, P.white).beam(cx + i, cy + j, abs(k) < max(1, r - 1) ? P.white : L.hot, light, 3);
  return t;
}
// What a mirror picks up by day, [in the shade, in the light], for each light it throws about at night.
const TINTS = { pink: [P.pink, P.pinkP], cyan: [P.sea2, P.sea4], violet: [P.violet, P.lilacP], amber: [P.honey, P.sand3], green: [P.leaf2, P.leaf4], window: [P.honey, P.sand3] };
/**
 * A mirror ball: rows of little mirrors, each with something of its own in it. At night they sparkle in `lights` and throw
 * `dots` spots of light over whatever is within `far` pixels of its middle.
 */
export function mirrorBall(t, cx, cy, r, { lights = ["pink", "cyan", "violet"], dots = 24, far = r * 2.4 } = {}) {
  lights.forEach(known);
  const C = [P.slate1, P.slate2, P.slate3, P.slate4, P.white];
  const n = max(4, round(r / 1.7)); // mirrors across its middle
  for (let y = floor(cy - r); y <= cy + r; y++)
    for (let x = floor(cx - r); x <= cx + r; x++) {
      const u = (x + 0.5 - cx) / r;
      const v = (y + 0.5 - cy) / r;
      if (u * u + v * v > 1) continue;
      const down = y - floor(cy - r);
      const row = floor(down / 3);
      const wide = sqrt(max(0.02, 1 - v * v));
      const which = (q) => {
        const a = clamp(q / wide, -1, 1);
        return floor((a * (0.72 + 0.28 * a * a) + 1) * (n / 2) + (row & 1 ? 0.5 : 0)); // they crowd together toward the rim
      };
      const col = which(u);
      const seam = down % 3 === 2 || which(u + 1 / r) !== col;
      const k = dice(col, row, 51);
      const l = lightOn(u, v) + (k - 0.5) * 0.9;
      const light = lights[floor(dice(col, row, 52) * lights.length)];
      const tone = l > 0.8 ? 4 : l > 0.42 ? 3 : l > 0.02 ? 2 : 1;
      const tinted = k > 0.62 && tone > 1;
      t.set(x, y, seam ? C[max(0, tone - 2)] : tinted ? TINTS[light][tone > 2 ? 1 : 0] : C[tone]);
      if (!seam && (tinted || tone === 4)) t.beam(x, y, tone === 4 ? P.white : tone === 3 ? LIGHT[light].hot : LIGHT[light].core, light, 5);
    }
  glint(t, cx - r * 0.4, cy - r * 0.46, r > 10 ? 3 : 2);
  return later(t, (s, dx, dy) => {
    for (let k = 0; k < dots; k++) {
      const a = floor(dice(k, 1, 53) * 360);
      const at = r * 1.15 + dice(k, 2, 53) * max(0, far - r * 1.15);
      const px = round(cx + dx + (icos(a) * at) / 1024);
      const py = round(cy + dy + (isin(a) * at) / 1024);
      for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const c = !s.lit.opaque(px + i, py + j) && s.day.get(px + i, py + j);
        if (c) s.lit.set(px + i, py + j, litBy(tint(c), lights[k % lights.length], 0));
      }
    }
  });
}
/** A paper lantern hanging with its top at (cx, y), `d` across: ribbed paper, a cap at each end, a tassel. The light in it is its colour. */
export function paperLantern(t, cx, y, { d = 9, light = "pink", reach = 6 } = {}) {
  const L = LIGHT[known(light)];
  const m = { pink: M.pink, amber: M.orange, cyan: M.aqua, green: M.green, violet: M.violet, window: M.yellow }[light];
  const h = round(d * 0.9);
  return add(t, floor(cx - d / 2) - 1, y, d + 2, h + 6, (s) => {
    const [mx, my] = [1 + d / 2, 1 + h / 2];
    model(s, 1, 1, d, h, (px, py) => {
      const [a, b] = [(px - mx) / (d / 2), (py - my) / (h / 2)];
      return a * a + b * b > 1 ? null : [a * 0.9, b * 0.9, px, py];
    }, grained(m, (u, v, k) => (mod(floor(v), 3) === 0 ? k - 1 : k)));
    for (let j = 0; j < h; j++)
      for (let i = 0; i < d; i++) {
        const [a, b] = [(i + 0.5 - d / 2) / (d / 2), (j + 0.5 - h / 2) / (h / 2)];
        const q = a * a + b * b;
        if (q > 1) continue;
        const k = (q < 0.22 ? 0 : q < 0.62 ? 1 : 2) + (mod(j + 1, 3) === 0 && q > 0.22 ? 1 : 0); // the ribs stay a little darker
        s.beam(1 + i, 1 + j, [P.white, L.hot, L.core, litBy(P.cream, light, 1)][k], light, q > 0.6 ? reach : 0);
      }
    const c = floor(mx);
    s.rect(c - 1, 0, 3, 1, P.plum1).rect(c - 1, h + 1, 3, 1, P.plum1).set(c, h + 2, P.yellow).set(c, h + 3, P.honey);
  }, { shadow: null });
}
/** A line of paper lanterns from one point to another, sagging by `sag`, one about every `every` pixels, taking turns through `lights`. */
export function lanterns(t, x0, y0, x1, y1, { sag = 4, every = 13, d = 9, lights = ["pink", "amber"], wire = P.plum1, reach = 6 } = {}) {
  const n = max(1, x1 - x0);
  const at = (i) => round(y0 + ((y1 - y0) * i) / n + (sag * 4 * i * (n - i)) / (n * n));
  for (let i = 0; i <= n; i++) t.set(x0 + i, at(i), wire);
  const many = max(1, floor(n / every));
  for (let k = 0; k < many; k++) {
    const i = round((n * (k + 0.5)) / many);
    paperLantern(t, x0 + i, at(i), { d, light: lights[k % lights.length], reach });
  }
  return t;
}
/**
 * A fire on row `base`, `w` wide and `h` tall, its middle at cx: flames one inside the other, two crossed logs. At night
 * it lights everything near it: on a beach it is all the light you need.
 */
export function fire(t, cx, base, { w = 16, h = 18, logs = true, reach = 14 } = {}) {
  return add(t, floor(cx - w / 2) - 5, base - h - 2, w + 10, h + 3, (s) => {
    const m = w / 2 + 5;
    const foot = h + 2;
    if (logs) {
      pipe(s, [[m - w * 0.52, foot - 1.6], [m + w * 0.36, foot - 4.4]], 1.9, M.timber);
      pipe(s, [[m + w * 0.52, foot - 1.6], [m - w * 0.36, foot - 4.4]], 1.9, M.oak);
    }
    // each tongue: how far from the middle, how wide, how tall, which way its tip curls
    const TONGUES = [[-0.27, 0.46, 0.6, -0.5], [0.27, 0.48, 0.74, 0.6], [0, 0.66, 1, 0.35]];
    const inside = (i, j, k) => TONGUES.some(([at, wide, tall, curl]) => {
      const v = (foot - 2 - j) / (h * tall * k);
      if (v < 0 || v > 1) return false;
      const mid = m + at * w * (0.4 + k * 0.6) + curl * v * v * w * 0.16;
      return abs(i + 0.5 - mid) <= wide * w * k * 0.84 * (1 - v) * sqrt(v + 0.3);
    });
    const DAY = [P.terra2, P.orange, P.yellow, P.sand3];
    const DARK = [P.orange, LIGHT.amber.core, LIGHT.amber.hot, P.white];
    for (let j = 0; j < foot; j++)
      for (let i = 0; i < s.w; i++) {
        const k = inside(i, j, 0.4) ? 3 : inside(i, j, 0.64) ? 2 : inside(i, j, 0.86) ? 1 : inside(i, j, 1) ? 0 : -1;
        if (k >= 0) s.set(i, j, DAY[k]).beam(i, j, DARK[k], "amber", k ? 0 : reach);
      }
  }, { shadow: [2, 1], from: h - 2 });
}
/**
 * A beam in the night air from (x0, y0) to (x1, y1), opening from `w0` to `w1` pixels and fading as it goes: a lighthouse,
 * a projector, the opening night of something. It lies on the sky as well as on things, and nothing of it shows by day.
 */
export function searchlight(t, x0, y0, x1, y1, { w0 = 3, w1 = 18, light = "window" } = {}) {
  known(light);
  return later(t, (s, sx, sy) => {
    const [ax, ay, dx, dy] = [x0 + sx, y0 + sy, x1 - x0, y1 - y0];
    const len = sqrt(dx * dx + dy * dy);
    for (let j = 0; j < s.h; j++)
      for (let i = 0; i < s.w; i++) {
        const k = ((i + 0.5 - ax) * dx + (j + 0.5 - ay) * dy) / (len * len);
        if (k < 0 || k > 1 || s.lit.opaque(i, j)) continue;
        const across = abs((i + 0.5 - ax) * dy - (j + 0.5 - ay) * dx) / len;
        const half = (w0 + (w1 - w0) * k) / 2;
        if (across <= half) s.lit.set(i, j, FILM[light] + THIN[(k < 0.34 ? 3 : k < 0.68 ? 2 : 1) + (across < half * 0.5 ? 1 : 0) - 1]);
      }
  });
}

/** The last word on the night: every light colours the things round it in five soft steps, and the air beside it in two. Never the sign's face. */
function spread(t, sign) {
  const best = new Map();
  for (const [sx, sy, light, reach, falls, soft] of t.glows) {
    if (!t.lit.opaque(sx, sy)) continue; // something was stood in front of it
    for (let dy = falls ? 0 : -reach; dy <= reach; dy++)
      for (let dx = -reach; dx <= reach; dx++) {
        const x = sx + dx;
        const y = sy + dy;
        if (!t.day.inside(x, y) || t.lit.opaque(x, y)) continue;
        if (sign && x >= sign.x && y >= sign.y && x < sign.x + sign.w && y < sign.y + sign.h) continue;
        const k = (1 - sqrt(dx * dx + dy * dy) / (reach + 0.6)) * (soft ? 0.66 : 1);
        if (k <= 0) continue;
        const key = y * t.w + x;
        const now = best.get(key);
        if (!now || k > now[0]) best.set(key, [k, light]);
      }
  }
  for (const [key, [k, light]] of best) {
    const x = key % t.w;
    const y = floor(key / t.w);
    const c = t.day.get(x, y);
    const film = c ? litBy(c, light, stepOf(k)) : k > 0.66 ? FILM[light] + THIN[3] : k > 0.36 ? FILM[light] + THIN[1] : null;
    if (film) t.lit.set(x, y, film);
  }
}

// =====================================================================================================================
// 7. The plot, standing one toy on another, and finishing
// =====================================================================================================================

/**
 * An empty plot: `cols` by `rows` tiles of ground and `rise` pixels of sky above it (48 at most, see BUILDINGS.md).
 * What you draw on it keeps one pixel clear at the left and right for the outline: x runs from 1 to w - 2. `foot` is
 * the last row of the picture, where the building meets the ground; `mid` the middle of its doorway.
 */
export function plot(cols, rows, { rise = 40 } = {}) {
  const t = new Toy(cols * 16, rows * 16 + rise);
  t.rise = rise;
  t.foot = t.h - 2;
  t.mid = t.w / 2;
  return t;
}

/**
 * Stand one toy on another: its shadow falls on what is already there (`shadow`: [right, down] in pixels, or null), a
 * line one step darker than itself parts it from what is behind, its lights come along. Past the edge of everything
 * the line is left to the final outline.
 */
export function put(t, toy, x, y, { shadow = [2, 2], line: rule = true, from = 0 } = {}) {
  const { day, lit } = toy;
  if (shadow) {
    const [sx, sy] = shadow;
    for (let j = from; j < toy.h; j++)
      for (let i = 0; i < toy.w; i++) {
        if (!day.opaque(i, j) || day.opaque(i + sx, j + sy)) continue;
        const c = t.day.get(x + i + sx, y + j + sy);
        if (c) t.day.set(x + i + sx, y + j + sy, shade(c));
      }
  }
  if (rule)
    for (let j = -1; j <= toy.h; j++)
      for (let i = -1; i <= toy.w; i++) {
        if (day.opaque(i, j) || !t.day.opaque(x + i, y + j)) continue;
        for (const [a, b] of [[0, -1], [1, 0], [0, 1], [-1, 0]])
          if (day.opaque(i + a, j + b)) {
            t.set(x + i, y + j, edge(day.get(i + a, j + b)));
            break;
          }
      }
  for (let j = 0; j < toy.h; j++)
    for (let i = 0; i < toy.w; i++) {
      if (day.opaque(i, j)) t.set(x + i, y + j, day.get(i, j));
      if (lit.opaque(i, j)) t.glow(x + i, y + j, lit.get(i, j));
    }
  for (const [a, b, ...how] of toy.glows) t.glows.push([x + a, y + b, ...how]);
  for (const [fn, a, b] of toy.soft) t.soft.push([fn, x + a, y + b]);
  for (const d of toy.doors) t.doors.push({ ...d, x: x + d.x, y: y + d.y });
  return t;
}
/** Make a small toy and stand it somewhere in one go: `draw(toy)` gets an empty one, w by h. */
export function add(t, x, y, w, h, draw, more) {
  const toy = new Toy(w, h);
  draw(toy);
  return put(t, toy, x, y, more);
}
const DOORWAYS = new WeakMap();
/** The doorways of a finished building, [{ x, y, w, h }]: look.mjs asks, by its day picture. */
export const doorways = (pix) => DOORWAYS.get(pix) ?? [];
/** Draw something after the outline, so it has none: steam, smoke, sparkles. `fn(toy, dx, dy)`. */
export const later = (t, fn) => (t.soft.push([fn, 0, 0]), t);

/**
 * The finished building: the outline in a dark of each thing's own colour, the shadow it stands in, its lights spread
 * on its own walls. `sign` is the board's empty face, `ink` what reads on it, `spill` the light it throws on the street.
 */
export function done(t, { sign = null, spill = LIGHT.window.core } = {}) {
  // the shadow it stands in: its last row two steps down, the one above it one, a third one on the side away from the sun
  for (let x = 1; x < t.w - 1; x++) {
    let y = t.h - 1;
    while (y > t.h - 9 && !t.day.opaque(x, y)) y--;
    if (!t.day.opaque(x, y)) continue;
    cast(t, x, y, 1, 1, undefined, 2);
    cast(t, x, y - 1, 1, 1);
    if (x > t.w * 0.6) cast(t, x, y - 2, 1, 1);
  }
  t.day.outline((x, y, c) => edge(c));
  for (const [fn, dx, dy] of t.soft) fn(t, dx, dy);
  spread(t, sign);
  DOORWAYS.set(t.day, t.doors);
  return { pix: t.day, anchor: [0, t.rise], lights: t.lit, ...(sign ? { sign } : {}), spill };
}

// =====================================================================================================================
// 8. Openings: windows with something inside them, doors, awnings, the sign board
// =====================================================================================================================

const SHAPES = ["rect", "round", "arch", "screen", "heart"];
const shapeOf = (shape, w, h, r) => {
  const inHeart = heart(w, h);
  return (i, j) => {
    if (i < 0 || j < 0 || i > w || j > h) return false;
    if (shape === "round") return inEllipse(i, j, w / 2, h / 2, w / 2, h / 2);
    if (shape === "heart") return inHeart(i, j);
    if (shape === "arch" && j < w / 2) return inEllipse(i, j, w / 2, w / 2, w / 2, w / 2);
    if (shape === "screen") {
      // an old television's glass: every side bulges
      const dx = abs(i - w / 2) / (w / 2);
      const dy = abs(j - h / 2) / (h / 2);
      return dx * dx * dx * dx * dx + dy * dy * dy * dy <= 1.02;
    }
    return cut(i, j, w, shape === "arch" ? h + 9 : h, r);
  };
};
/** Where the sky shows in a pane `w` by `h`: one broad slanting streak and a thin one beside it, and the pair again in a wide pane. */
const streak = (w, h) => {
  const span = min(w, h);
  const broad = max(2, round(span * 0.2));
  const gap = max(1, round(span * 0.1));
  const thin = max(1, round(span * 0.08));
  const on = (d) => d >= 0 && (d < broad || (d >= broad + gap && d < broad + gap + thin));
  return (i, j) => j < h * 0.86 && (on(i + j - round(span * 0.5)) || (w > h * 1.4 && on(i + j - round(span * 0.5) - round(w * 0.52))));
};
/**
 * A window: a fat frame, the room behind it, two slanting streaks of sky on the glass. `x, y, w, h` is the whole of it.
 * `inside(stage)` draws the room on a small toy the size of the glass (ROOMS has a dozen ready): what it draws is seen by
 * day, and at night in the light called `light` (or in its own glow). `back` is the bare wall of the room, [day, night].
 * `bars`: [upright, across]. shape: "rect", "arch", "round", "heart" or "screen" (an old television). `bulge` makes it a
 * bow window: it comes that many pixels toward us in the middle.
 */
export function pane(t, {
  x, y, w, h, light = "window", frame = M.cream, back = [P.sea1, LIGHT[light].core], inside = null, bars = [0, 0],
  shape = "rect", r = 1, thick = 2, sill = M.cream, glare = true, reach = 4, dark = false, bulge = 0,
}) {
  known(light);
  oneOf("window shape", SHAPES, shape);
  const gx = x + thick;
  const gy = y + thick;
  const gw = w - thick * 2;
  const gh = h - thick * 2;
  const sky = streak(gw, gh);
  const outer = shapeOf(shape, w, h, r + 1);
  const inner = shapeOf(shape, gw, gh, r);
  const bend = arc(x, w, bulge);
  const down = (i) => bend(gx + i + 0.5);
  model(t, x, y, w, h + bulge, (px, py) => {
    const i = px - x;
    const j = py - y - bend(px);
    if (!outer(i, j)) return null;
    const left = i < thick;
    const top = j < thick;
    return [left ? -0.5 : i > w - thick ? 0.55 : 0, top ? -0.6 : j > h - thick ? 0.35 : 0, i, j];
  }, frame, { bounce: false });
  const stage = new Toy(gw, gh);
  inside?.(stage);
  const edgeOf = (i, j) => !inner(i + 1.5, j + 0.5) || !inner(i - 0.5, j + 0.5) || !inner(i + 0.5, j + 1.5) || !inner(i + 0.5, j - 0.5);
  for (let j = 0; j < gh; j++)
    for (let i = 0; i < gw; i++) {
      if (!inner(i + 0.5, j + 0.5)) continue;
      const c = stage.day.get(i, j);
      let day = c ?? back[0];
      // the frame's shadow on the room, and the sky on the glass
      if (!inner(i + 0.5, j - 0.5) || !inner(i - 0.5, j + 0.5) || (bulge && i > gw - 4)) day = shade(day);
      else if (glare && sky(i, j) && pale(day) < 0.55) day = tint(day);
      const yy = gy + j + down(i);
      t.set(gx + i, yy, day);
      const own = stage.lit.get(i, j);
      if (dark && !own) continue;
      t.beam(gx + i, yy, own ?? (c ? litBy(c, light) : back[1]), light, edgeOf(i, j) ? reach : 0, { soft: true });
    }
  const tones = tonesOf(frame);
  const bar = (x1, y1, c) => t.set(x1, y1, c).glow(x1, y1, dark ? null : litBy(shade(c), light, 2));
  for (let n = 1; n <= bars[0]; n++) {
    const k = bulge ? 0.5 + isin(round((n / (bars[0] + 1) - 0.5) * 150)) / 2048 / 0.966 : n / (bars[0] + 1);
    const bx = round(gw * k - 0.5);
    for (let j = 0; j < gh; j++) if (inner(bx + 0.5, j + 0.5)) bar(gx + bx, gy + j + down(bx), tones[2]);
  }
  for (let n = 1; n <= bars[1]; n++) {
    const by = round((gh * n) / (bars[1] + 1) - 0.5);
    for (let i = 0; i < gw; i++) if (inner(i + 0.5, by + 0.5)) bar(gx + i, gy + by + down(i), tones[3]);
  }
  if (sill && bulge) lip(t, x - 1, w + 2, (px) => y + h - 1 + bend(px), 4, sill, { r: 1 });
  else if (sill) ledge(t, x - 1, y + h - 1, w + 2, sill);
  return { x: gx, y: gy, w: gw, h: gh };
}
/** A pair of slatted shutters folded back beside a window `w` by `h` at (x, y): each `wide` pixels more. `hang`: the right-hand one has dropped off its hinge by that much. */
export function shutters(t, x, y, w, h, { m = M.sea, wide = 6, hang = 0 } = {}) {
  const C = tonesOf(m);
  for (const [left, side] of [[x - wide, 0], [x + w, 1]])
    add(t, left, y, wide, h + hang, (s) => {
      for (let i = 0; i < wide; i++)
        for (let j = 0; j < h; j++) {
          const slat = i > 0 && i < wide - 1 && j > 1 && j < h - 2 && j !== h >> 1;
          const drop = side ? round((hang * i) / (wide - 1)) : 0;
          s.set(i, j + drop, C[slat ? [3, 2, 1][j % 3] : i === 0 || j === 0 ? 4 : i === wide - 1 || j === h - 1 ? 1 : 3]);
        }
    }, { shadow: [1, 1] });
  return t;
}
/** A sill or a shelf: three rows, lit on top, and the shadow it drops. */
export function ledge(t, x, y, w, m = M.cream, { h = 3 } = {}) {
  const c = tonesOf(m);
  t.hline(x, y, w, c[4]);
  for (let k = 1; k < h; k++) t.hline(x, y + k, w, k === h - 1 ? c[1] : c[2]);
  t.vline(x + w - 1, y, h, c[1]);
  return under(t, x + 1, w - 1, y + h, 2, { deep: 0 });
}

const KINDS = ["single", "double", "open", "shutter", "curtain"];
const GLAZED = ["arch", "round", "panes", "tall", null];
/**
 * A doorway with its door. `mid` is its middle, `w` by `h` the opening (a person is 35 tall), standing on row `base`.
 * kind: "single", "double", "open" (leaves folded back, the room showing), "shutter" (half rolled up), "curtain".
 * glass: "arch", "round", "panes", "tall" or null; a lamp hangs behind it, and with `who` ("front", "side", "back") there is
 * somebody under the lamp, or `peek(stage)` draws something else there. `inside(stage)` draws the whole room behind an
 * open door, a shutter or a curtain.
 */
export function door(t, {
  mid = t.mid, base = t.foot, w = 18, h = 35, m = M.pink, frame = M.cream, kind = "single", glass: pane_ = "panes", arch = false, who = null, peek = null,
  light = "window", back = [P.plum1, LIGHT[light].core], inside = null, knob = M.gold, rim = 3, reach = 5, step = M.stone, panel = true,
}) {
  known(light);
  oneOf("kind of door", KINDS, kind);
  oneOf("door glass", GLAZED, pane_);
  if (t.rise !== undefined && (w < 16 || h < 34)) throw new Error(`kit: a doorway ${w} by ${h} is too small: people are 35 tall, so 16 by 34 at least.`);
  const x = round(mid - w / 2);
  const y = base - h + 1;
  if (t.face && y - rim < t.face.y + t.face.h && x - rim < t.face.x + t.face.w && x + w + rim > t.face.x)
    throw new Error(`kit: the door's frame starts on row ${y - rim} and covers the board's face, which ends on row ${t.face.y + t.face.h - 1}. Hang the board higher: board(b, { y: ${y - rim - t.face.h - t.face.rim} }).`);
  t.doors.push({ x, y, w, h });
  const C = tonesOf(m);
  const top = arch ? "arch" : "rect";
  const outer = shapeOf(top, w + rim * 2, h + rim, 3);
  model(t, x - rim, y - rim, w + rim * 2, h + rim, (px, py) => {
    const i = px - x + rim;
    const j = py - y + rim;
    if (!outer(i, j)) return null;
    const e = shapeOf(top, w + rim * 2 - 2, h + rim, 2)(i - 1, j - 1);
    return [i < rim ? (e ? -0.35 : -0.7) : i > w + rim ? (e ? 0.4 : 0.8) : 0, j < rim ? -0.6 : 0, i, j];
  }, frame, { bounce: false });
  const hole = shapeOf(top, w, h + 9, 1);
  const is = (i, j) => hole(i + 0.5, j + 0.5);
  const stage = new Toy(w, h);
  inside?.(stage);
  const room = (i, j) => {
    if (!is(i, j)) return;
    const c = stage.day.get(i, j);
    let d = c ?? back[0];
    if (!is(i, j - 2)) d = shade(d);
    t.set(x + i, y + j, d);
    t.beam(x + i, y + j, stage.lit.get(i, j) ?? (c ? litBy(c, light) : back[1]), light, i < 4 || i > w - 5 || j > h - 4 || !is(i, j - 1) ? reach : 0, { soft: true }); // the last rows light the step
  };
  const leaf = (lx, lw, flip) => {
    for (let j = 0; j < h; j++)
      for (let i = 0; i < lw; i++) {
        if (!is(lx + i, j)) continue;
        const e = !is(lx + i, j - 1) ? 1 : i === 0 ? 3 : i === lw - 1 ? 1 : 2;
        t.set(x + lx + i, y + j, C[e]);
      }
    // the window in the leaf, then the panel under it
    const gw = lw - 6;
    const gh = pane_ === "tall" ? h - 14 : pane_ === "round" ? gw : floor(h * 0.4);
    const gx = lx + 3;
    const gy = pane_ === "round" ? 6 : arch ? 6 : 4;
    if (pane_) {
      const g = shapeOf(pane_ === "round" ? "round" : pane_ === "arch" ? "arch" : "rect", gw, gh, 1);
      const rim1 = shapeOf(pane_ === "round" ? "round" : pane_ === "arch" ? "arch" : "rect", gw + 2, gh + 2, 1);
      const R = pane_ === "round" ? tonesOf(frame) : C;
      for (let j = -1; j <= gh; j++) for (let i = -1; i <= gw; i++) if (rim1(i + 1.5, j + 1.5)) t.set(x + gx + i, y + gy + j, i < gw / 2 && j < gh / 2 ? R[1] : R[3]);
      // the hall behind it: dim by day under two streaks of sky, at night a lamp, and somebody if you like
      const hall = new Toy(gw, gh);
      both(hall, 0, 0, gw, gh, [P.sea1, LIGHT[light].core]);
      both(hall, 0, gh - ceil(gh * 0.2), gw, ceil(gh * 0.2), [P.navy, litBy(P.s7, light, 1)]);
      if (peek) peek(hall);
      else if (who) someone(hall, floor((gw - 8) / 2), gh - (pane_ === "tall" ? 13 : 10), { pose: who, hair: M.oak, coat: M.terra });
      else pendant(hall, gw >> 1, 0, { drop: max(1, floor(gh * 0.14)) });
      const sky = streak(gw, gh);
      for (let j = 0; j < gh; j++)
        for (let i = 0; i < gw; i++) {
          if (!g(i + 0.5, j + 0.5)) continue;
          const c = hall.get(i, j);
          t.set(x + gx + i, y + gy + j, !g(i + 0.5, j - 0.5) || !g(i - 0.5, j + 0.5) ? shade(c) : sky(i, j) ? tint(c, 2) : c);
          const within = g(i - 0.5, j + 0.5) && g(i + 1.5, j + 0.5) && g(i + 0.5, j - 0.5) && g(i + 0.5, j + 1.5);
          t.beam(x + gx + i, y + gy + j, hall.lit.get(i, j) ?? litBy(c, light), light, within ? 0 : 3, { soft: true });
        }
      if (pane_ === "panes") {
        const dim = litBy(C[1], light, 2);
        for (let j = 0; j < gh; j++) t.set(x + gx + (gw >> 1), y + gy + j, C[2]).glow(x + gx + (gw >> 1), y + gy + j, dim);
        for (let i = 0; i < gw; i++) t.set(x + gx + i, y + gy + (gh >> 1), C[2]).glow(x + gx + i, y + gy + (gh >> 1), dim);
      }
    }
    if (panel && pane_ !== "tall") {
      const py = gy + gh + 4;
      const ph = h - py - 4;
      if (ph > 3) {
        t.hline(x + gx, y + py, gw, C[1]).vline(x + gx, y + py, ph, C[1]);
        t.hline(x + gx, y + py + ph, gw, C[3]).vline(x + gx + gw - 1, y + py + 1, ph, C[3]);
      }
    }
    const K = tonesOf(knob);
    const kx = x + lx + (flip ? 1 : lw - 3);
    t.set(kx, y + floor(h * 0.56), K[4]).set(kx + 1, y + floor(h * 0.56), K[3]).set(kx, y + floor(h * 0.56) + 1, K[3]).set(kx + 1, y + floor(h * 0.56) + 1, K[2]);
  };
  if (kind === "single") leaf(0, w, false);
  else if (kind === "double") {
    const half = w >> 1;
    leaf(0, half, false);
    leaf(half, w - half, true);
    t.vline(x + half - 1, y + 2, h - 2, C[0]);
  } else {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) room(i, j);
    if (kind === "open")
      for (const [lx, side] of [[0, 1], [w - 3, -1]])
        for (let j = 0; j < h; j++)
          for (let i = 0; i < 3; i++) {
            const k = side > 0 ? i : 2 - i;
            if (is(lx + i, j) && j >= 3 - k) t.set(x + lx + i, y + j, C[k === 2 ? (side > 0 ? 4 : 3) : side > 0 ? 2 : 1]);
          }
    if (kind === "shutter")
      for (let j = 0; j < floor(h * 0.42); j++) for (let i = 0; i < w; i++) if (is(i, j)) t.set(x + i, y + j, C[j % 3 === 0 ? 3 : j % 3 === 2 ? 1 : 2]);
    if (kind === "curtain") {
      for (let j = 0; j < h; j++)
        for (let i = 0; i < w; i++) {
          if (!is(i, j)) continue;
          const e = min(i, w - 1 - i);
          const open = j < 6 ? -1 : (w / 2) * (0.16 + 0.62 * ((j - 6) / h) * ((j - 6) / h)); // swept back to the sides
          if (w / 2 - e < open) continue;
          const f = mod(i < w / 2 ? i : w - 1 - i, 4);
          t.set(x + i, y + j, C[j < 1 ? 1 : f === 0 ? 3 : f === 3 ? 1 : 2]);
        }
      for (let i = 0; i < w; i++) if (is(i, 5 + (i % 5 === 2 ? 1 : 0))) t.set(x + i, y + 5 + (i % 5 === 2 ? 1 : 0), P.yellow).set(x + i, y + 4, C[2]);
    }
  }
  if (step) {
    const S = tonesOf(step);
    for (let k = 0; k < 3; k++) t.hline(x - rim - 1 + (k === 0 ? 1 : 0), base - 1 + k, w + rim * 2 + 2 - (k === 0 ? 2 : 0), S[k === 0 ? 4 : k === 1 ? 3 : 1]);
  }
  return { x, y, w, h };
}

/** A canvas awning sewn from puffed lobes, striped `a` and `b`, with a scalloped hem and its shadow on the wall. `x, y` is the wall line. `light`: at night a lamp under it glows through the cloth, from the hem up. */
export function awning(t, { x, y, w, h = 11, a = M.pink, b = M.cream, lobe = 8, drop = 4, flare = 2, shadow = 5, bow = 0, light = null }) {
  const n = max(1, round(w / lobe));
  const sag = arc(x - flare, w + flare * 2, bow);
  model(t, x - flare, y, w + flare * 2, h + bow, (px, py0) => {
    const py = py0 - sag(px);
    const k = (py - y) / (h - drop);
    const out = flare * min(1, k);
    const uu = ((px - (x - out)) / (w + out * 2)) * n;
    if (uu < 0 || uu >= n || py < y) return null;
    const f = (uu - floor(uu)) * 2 - 1;
    if (py > y + h - drop + drop * sqrt(1 - f * f)) return null;
    const hem = py > y + h - drop - 0.5;
    return [f * 0.5, hem ? 0.25 : -0.62 + k * 0.5, floor(uu), py - y];
  }, (u) => {
    const m = mod(u, 2) ? b : a;
    return { tones: tonesOf(m), grain: (_, v, tone) => (v > h - drop - 1 && v < h - drop ? max(0, tone - 1) : tone) };
  }, { bounce: false });
  under(t, x - flare + 2, w + flare * 2 - 2, (px) => {
    const uu = ((px - (x - flare)) / (w + flare * 2)) * n;
    const f = (uu - floor(uu)) * 2 - 1;
    return y + sag(px) + h - drop + drop * sqrt(max(0, 1 - f * f)) + 0.5;
  }, shadow);
  // a lamp under it: the cloth shines through in its own colours at the hem and is dark again at the wall
  if (light) {
    for (const [from, to, k] of [[0.72, 1, 1], [0.5, 0.72, 0.8]]) showUp(t, x - flare, y + h * from, w + flare * 2, h * (to - from) + bow, known(light), k);
    for (const [from, to, step] of [[0.3, 0.5, 3], [0.1, 0.3, 4]]) flood(t, x - flare, y + h * from, w + flare * 2, h * (to - from) + bow, light, step);
  }
  return t;
}

const isDark = (c) => rgba(c).slice(0, 3).reduce((a, b) => a + b, 0) < 380;
const STYLES = ["wood", "marquee", "neon"];
/**
 * The board the game writes the place's name on. Left alone it hangs right over the door, in the middle, where every
 * name on the street hangs: 72 wide on a five-tile front, 92 on a wider one, 11 tall, its face on rows 59 to 69 of 112
 * (the arguments are the empty face, not the frame). It refuses less, and it refuses to hang where the game can't show it.
 * style: "wood" (a moulded frame; `lamp` puts a small brass lamp over it), "marquee" (a padded frame full of bulbs),
 * "neon" (a dark board in a ring of tube). Left out, `ink` is whatever reads on `face`. `night` is the face's colour at
 * night: left out, a board with a dark name on it, or with a lamp, is lit so it can be read, and the others stay dark.
 * Gives back what done() wants as `sign`.
 */
export function board(t, {
  w = t.w >= 112 ? 92 : t.w >= 80 ? 72 : t.w - 4, x = round((t.w - w) / 2), h = 11, y = (t.foot ?? t.h - 2) - 40 - h, face = P.cream, frame = M.pink, ink = isDark(face) ? P.sand3 : P.plum1, style = "wood",
  lamp = false, night = isDark(ink) || lamp ? litBy(face, "window", 0) : null, lights = ["amber"], light = "pink", every = 6, shadow = 4,
  rim = style === "marquee" ? 5 : style === "neon" ? 4 : 3,
} = {}) {
  oneOf("style of board", STYLES, style);
  if (t.rise !== undefined) {
    const least = t.w >= 112 ? 92 : t.w >= 80 ? 72 : 28;
    if (w < least || h < 11 || h > 13) throw new Error(`kit: a board ${w} by ${h} won't hold the name in every language: ${least} wide at least here, and 11 to 13 tall.`);
    const [high, low] = [t.foot - 62, t.foot - 41]; // rows 48 and 69 of a picture 112 rows tall
    if (t.w >= 80 && (y < high || y + h - 1 > low)) throw new Error(`kit: the board's face is on rows ${y} to ${y + h - 1}. Between ${high} and ${low} here: any higher is off the screen from the door, any lower is behind a speech bubble.`);
    if (x - rim < 0 || x + w + rim > t.w) throw new Error(`kit: the board with its frame runs from ${x - rim} to ${x + w + rim}, and the picture from 0 to ${t.w}: make \`rim\` smaller.`);
  }
  t.face = { x, y, w, h, rim };
  under(t, x - rim + 2, w + rim * 2 - 1, y + h + rim, shadow);
  cushion(t, x - rim, y - rim, w + rim * 2, h + rim * 2, frame, { r: style === "wood" ? 3 : 5, puff: 2 });
  const F = tonesOf(frame);
  if (rim > 1) t.rect(x - 1, y - 1, w + 2, h + 2, F[1]).hline(x - 1, y + h, w + 2, F[3]).vline(x + w, y - 1, h + 2, F[3]);
  else t.rect(x - 1, y - 1, w + 2, h + 2, F[2]).hline(x - 1, y - 1, w + 2, F[4]).vline(x - 1, y, h, F[3]).hline(x - 1, y + h, w + 2, F[1]);
  t.rect(x, y, w, h, face);
  if (night) for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) t.glow(x + i, y + j, night);
  if (style === "marquee") bulbRing(t, x - 2, y - 2, w + 4, h + 4, { every, lights });
  if (style === "neon") {
    const a = x - 2;
    const b = y - 2;
    const c = x + w + 1;
    const d = y + h + 1;
    neon(t, [[a + 2, b], [c - 2, b], [c, b + 2], [c, d - 2], [c - 2, d], [a + 2, d], [a, d - 2], [a, b + 2]], light, { closed: true });
  }
  if (lamp) {
    // a picture lamp: an arm over the top edge, a long brass shade, its light along the frame
    const mid = round(x + w / 2);
    const G = tonesOf(M.gold);
    t.rect(mid - 1, y - rim - 3, 2, 2, G[1]).rect(mid - 7, y - rim - 2, 14, 2, G[3]).hline(mid - 6, y - rim - 2, 5, G[5]).hline(mid - 7, y - rim, 14, G[1]);
    for (let i = -6; i < 6; i++) t.beam(mid + i, y - rim, LIGHT.window.hot, "window", 7, { falls: true });
  }
  return { x, y, w, h, ink };
}

// =====================================================================================================================
// 9. Small life: what makes somebody look twice
// =====================================================================================================================

const GULLS = named("gull pose", {
  stand: [
    "...wwww.......",
    "..wwwwww......",
    "..wkwwww......",
    "yyywwwwc......",
    ".owwwwwwsss...",
    "...wwwwssssss.",
    "...wwwwwsssssd",
    "...cwwwwwsssdd",
    "....cccwwcc...",
    "......o..o....",
    "......o..o....",
    ".....oo.oo....",
  ],
  glide: [
    "dds...............sdd.",
    ".sswws.........swwss..",
    "...swwwws...swwwws....",
    ".....swwwwwwwwws......",
    ".......wwwwwww........",
    "......wkwwwwwww.......",
    "....yywwwwccccwwss....",
    ".....owwcc....cssssd..",
  ],
  nap: [
    ".....wwww.....",
    "....wwwwwwss..",
    "...wkkwwsssss.",
    "..wwyyosssssss",
    "..wwwwwwsssssd",
    "..cwwwwwwsssdd",
    "...ccccccccc..",
  ],
});
/**
 * A gull, its top left at (x, y), facing left (`flip` turns it). pose: "stand" (14 by 12), waiting for somebody to look away
 * from their food; "nap" (14 by 7), bill tucked in; "glide" (22 by 8), on its way to somebody else's.
 */
export function gull(t, x, y, { pose = "stand", flip = false } = {}) {
  const rows = GULLS[pose];
  return add(t, x, y, rows[0].length, rows.length, (s) => s.stamp(0, 0, rows, { w: P.white, c: P.stone2, k: P.ink, y: P.yellow, o: P.orange, s: P.slate4, d: P.slate1 }, { flip }), { shadow: null });
}
/** A bat, 13 by 7, wings out, for a belfry or a haunted roof: plum by day, and at night two eyes. (x, y) is its top left. */
export function bat(t, x, y, { m = M.plum, eyes = "amber" } = {}) {
  const C = tonesOf(m);
  return add(t, x, y, 13, 7, (s) => s.stamp(0, 0, [
    "....b...b....",
    ".bb.bbbbb.bb.",
    "baabbybybbaab",
    "baaabbbbbaaab",
    "bab.aabaa.bab",
    "b...b.b.b...b",
    "......b......",
  ], { a: C[3], b: C[2], y: [P.yellow, LIGHT[eyes].hot] }), { shadow: null });
}
/** A bar stool, 11 by 16: a fat round seat on a chrome post. (cx, base) is the middle of its foot. */
export function stool(t, cx, base, m = M.pink, { h = 16 } = {}) {
  return add(t, cx - 6, base - h, 12, h + 1, (s) => {
    lathe(s, 6, h - 3, [[0, 3], [1, 4], [2, 4]], M.steel);
    s.rect(5, 5, 2, h - 7, P.slate3).vline(5, 5, h - 7, P.white);
    lathe(s, 6, 2, [[0, 4], [1, 5.4], [3, 5.4], [4, 4.4]], m);
    s.hline(3, 2, 3, tonesOf(m)[5]);
  }, { shadow: [2, 0] });
}
/** A wisp of steam or smoke rising `h` pixels from (x, y), swaying, thinner toward its top. It has no outline. */
export function wisp(t, x, y, h, { c = P.white, dim = P.stone3, wide = 2, sway = 2, phase = 0 } = {}) {
  return later(t, (s, dx, dy) => {
    for (let k = 0; k < h; k++) {
      const off = round((sway * isin((k * 24 + phase) % 360)) / 1024);
      const w = k > h - 4 ? 1 : wide;
      for (let i = 0; i < w; i++) s.day.set(x + dx + off + i, y + dy - k, i === w - 1 && w > 1 ? dim : c);
    }
  });
}
/** Puffs of smoke or steam going up from (x, y) and off to the right, each bigger than the last: `n` of them, 4 at most. They have no outline. */
export function puffs(t, x, y, { n = 3, m = M.cream, flip = false } = {}) {
  const C = tonesOf(m);
  return later(t, (s, dx, dy) => {
    for (const [a, b, r] of [[1, -2, 2], [4, -7, 3], [9, -13, 4], [16, -18, 3]].slice(0, n))
      for (let j = floor(-r); j <= r; j++)
        for (let i = floor(-r); i <= r; i++) {
          const [u, v] = [(i + 0.5) / r, (j + 0.5) / r];
          if (u * u + v * v <= 1.05) s.day.set(x + dx + (flip ? -a : a) + i, y + dy + b + j, C[u + v * 1.3 > 0.7 ? 2 : u + v * 1.3 > -0.5 ? 3 : 4]);
        }
  });
}
/** Soap bubbles on their way up from (x, y): a skin, a glint, nothing inside. `list` gives each one as [right, up, radius]; left out, there are five. */
export function bubbles(t, x, y, { list = [[0, 4, 3.5], [8, 11, 2.5], [1, 16, 2], [11, 22, 3], [5, 28, 1.5]] } = {}) {
  return later(t, (s, dx, dy) => {
    for (const [a, b, r] of list)
      for (let j = floor(-r); j <= r; j++)
        for (let i = floor(-r); i <= r; i++) {
          const [u, v] = [i + 0.5, j + 0.5];
          const q = sqrt(u * u + v * v);
          if (q > r || (q < r - 1.1 && r > 1.6 && !(r > 3 && i === -2 && j === -2))) continue;
          s.day.set(x + dx + a + i, y + dy - b + j, u + v < -r * 0.3 ? P.white : u + v > r * 0.7 ? P.lilac : P.sea4);
        }
  });
}
/** A lantern on an iron bracket, 9 by 15, its light falling on the wall beside it. (x, y) is where the bracket meets the wall; `flip` hangs it to the left. */
export function lantern(t, x, y, { light = "window", flip = false, m = M.coal, reach = 7 } = {}) {
  const C = tonesOf(m);
  const L = LIGHT[light];
  return add(t, flip ? x - 8 : x, y, 9, 15, (s) => {
    s.stamp(0, 0, [
      "kmmmmm...",
      "k..mm....",
      "k...h....",
      "...hmm...",
      "..hmmmm..",
      ".hmmmmmm.",
      ".kyywyyk.",
      ".kywwyyk.",
      ".kywwyyk.",
      ".kyyyyok.",
      ".kyyyook.",
      ".kmmmmmk.",
      "..kmmmk..",
      "....k....",
    ], { k: C[2], m: C[3], h: C[4], y: [P.yellow, L.core], w: [P.white, P.white], o: [P.honey, L.core] }, { flip });
    for (let j = 6; j < 11; j++) for (let i = 2; i < 7; i++) if (s.lit.opaque(i, j)) s.beam(i, j, s.lit.get(i, j), light, reach);
  }, { shadow: [1, 1] });
}
// What a book, a jar or a box on a shelf may be made of.
const SPINES = [M.berry, M.sea, M.gold, M.leaf, M.plum, M.terra, M.blue, M.pink, M.cream, M.leather, M.aqua, M.lilac];
/** A row of books standing on a shelf, filling `w` by `h`: every height and colour, one that leans, a gap where one is out. */
export function books(t, x, y, w, h, { salt = 1, gap = 0.1 } = {}) {
  for (let i = 0, n = 0; i < w - 1; n++) {
    const wide = min(w - i, dice(n, 1, salt) < 0.45 ? 2 : dice(n, 2, salt) < 0.8 ? 3 : 4);
    const tall = h - floor(dice(n, 3, salt) * min(4, h * 0.4));
    if (dice(n, 4, salt) >= gap || !i) {
      const C = tonesOf(SPINES[floor(dice(n, 5, salt) * SPINES.length)]);
      t.rect(x + i, y + h - tall, wide, tall, C[2]).vline(x + i, y + h - tall, tall, C[3]);
      if (wide > 2) t.hline(x + i, y + h - tall + 1 + floor(tall * 0.2), wide, C[4]);
    }
    i += wide;
  }
  return t;
}
/** A pile of `n` books lying flat, none of them quite straight. (cx, base) is the middle of its foot. */
export function pile(t, cx, base, n, { w = 11, salt = 1 } = {}) {
  return add(t, cx - w, base - n * 3 + 1, w * 2, n * 3, (s) => {
    for (let k = 0; k < n; k++) {
      const C = tonesOf(SPINES[floor(dice(k, 1, salt) * SPINES.length)]);
      const ww = w - floor(dice(k, 2, salt) * 4);
      const xx = w - (ww >> 1) + floor(dice(k, 3, salt) * 3) - 1;
      const yy = (n - 1 - k) * 3;
      s.rect(xx, yy, ww, 3, C[2]).hline(xx, yy, ww, C[3]).hline(xx + 1, yy + 2, ww - 1, C[1]);
      if (k % 2) s.rect(xx + ww - 2, yy + 1, 2, 1, P.cream);
      else s.vline(xx + 2, yy, 3, C[4]);
    }
  }, { shadow: [2, 0] });
}
const CATS = named("cat pose", {
  sit: [
    ".o....o....",
    ".oo..oo....",
    ".ohooho....",
    "ohoooohho..",
    "oyoooyoo...",
    "ooonooo....",
    ".owwwo.....",
    "..ooooo....",
    ".owwooho...",
    "oowwwoohoo.",
    "oowwwooooo.",
    "ohowwoohoo.",
    "oooooooooo.",
    ".oowwoowwoo",
    ".........oo",
  ],
  asleep: [
    "..o...o.................",
    "..oo.oo....lllloo.......",
    "..oooooolllohoohoo......",
    ".oooooooohoohoohoooo....",
    ".okkokkoohoohoohooooo...",
    ".oonoooohoohoohooooooo..",
    "..wwwwwoooooooooooooooo.",
    ".wwwwwwwwwwoowwwwoooohh.",
    "....................ooo.",
    "....................hhh.",
    "....................ooo.",
    "....................hhh.",
    "....................ooo.",
    "....................ooo.",
    "...................ooo..",
    "................oooooo..",
    "................oooo....",
  ],
});
/**
 * A cat, its top left at (x, y). pose "sit" (11 by 15) looks straight at you, at night too. "asleep" (24 by 17) has its
 * head on its paws and its tail hanging eight rows over the edge it lies on: give it the right-hand end of something, or
 * `flip` it and give it the left. `coat`: [fur, stripe, bib].
 */
export function cat(t, x, y, { pose = "sit", coat = [P.orange, P.terra2, P.sand3], eyes = "amber", flip = false } = {}) {
  const [o, h, w] = coat;
  const rows = CATS[pose];
  return add(t, x, y, rows[0].length, rows.length, (s) => s.stamp(0, 0, rows, { o, h, w, l: tint(o), k: shade(h, 2), y: [P.yellow, LIGHT[eyes].hot], n: P.berry }, { flip }), { shadow: pose === "asleep" ? [1, 1] : null });
}
/** A chain along a path of points, one link flat, the next edge on: round a locked door, down to an anchor. `r` is half a link's width (under 3 nobody sees through it). */
export function chain(t, path, { r = 3, m = M.steel, shadow = [1, 2] } = {}) {
  const C = tonesOf(m);
  const links = [];
  let left = r * 1.3; // how far to the next link
  for (let k = 0; k + 1 < path.length; k++) {
    const [ax, ay] = path[k];
    const dx = path[k + 1][0] - ax;
    const dy = path[k + 1][1] - ay;
    const len = sqrt(dx * dx + dy * dy) || 1;
    for (; left <= len; left += r * 2.3) links.push([ax + (dx / len) * left, ay + (dy / len) * left, dx / len, dy / len]);
    left -= len;
  }
  const draw = (s, open) => links.forEach(([lx, ly, ux, uy], k) => {
    if ((k % 2 === 0) !== open) return;
    const [long, wide] = open ? [r * 1.6, r] : [r * 1.25, 1.2];
    for (let j = floor(ly - long - 2); j <= ly + long + 2; j++)
      for (let i = floor(lx - long - 2); i <= lx + long + 2; i++) {
        const [px, py] = [i + 0.5 - lx, j + 0.5 - ly];
        const [along, across] = [px * ux + py * uy, px * uy - py * ux];
        const within = (a, b) => (along * along) / (a * a) + (across * across) / (b * b) <= 1;
        if (within(long, wide)) {
          if (!open || !within(long - 2, wide - 1.8)) s.set(i, j, C[px + py < -r * 0.4 ? 4 : px + py < r * 0.7 ? 3 : 2]);
        } else if (within(long + 1, wide + 1) && t.solid(i, j)) s.set(i, j, C[0]); // its own line, outside only: put's would fill the hole
      }
  });
  // the links we see edge on pass through the others, so they lie behind
  add(t, 0, 0, t.w, t.h, (s) => draw(s, false), { shadow, line: false });
  return add(t, 0, 0, t.w, t.h, (s) => draw(s, true), { shadow, line: false });
}
/** Paint that somebody has thrown: a blot about `r` from its middle to its tips, drops flung off it, a run trickling down. It sticks only to what is there. */
export function splat(t, cx, cy, r, m = M.pink, { salt = 1 } = {}) {
  const C = tonesOf(m);
  const blots = [[0, 0, r * 0.6]];
  for (let k = 0; k < 6; k++) {
    const a = k * 60 + floor(dice(k, salt, 61) * 34);
    const far = r * (0.52 + dice(k, salt, 62) * 0.16);
    blots.push([(icos(a) * far) / 1024, (isin(a) * far) / 1024, r * (0.24 + dice(k, salt, 63) * 0.14)]);
    if (dice(k, salt, 64) < 0.6) blots.push([(icos(a + 12) * r * 1.12) / 1024, (isin(a + 12) * r * 1.12) / 1024, max(1, r * 0.13)]);
  }
  const run = round(r * (0.9 + dice(9, salt, 65) * 0.5));
  for (let j = 0; j <= run; j++) blots.push([r * 0.2, r * 0.4 + j, max(1, r * (j > run - 2 ? 0.2 : 0.13))]);
  const is = (i, j) => blots.some(([u, v, d]) => (i + 0.5 - u) * (i + 0.5 - u) + (j + 0.5 - v) * (j + 0.5 - v) <= d * d);
  const R = ceil(r * 2);
  for (let j = -R; j <= R; j++)
    for (let i = -R; i <= R; i++) {
      if (!is(i, j) || !t.solid(floor(cx) + i, floor(cy) + j)) continue;
      const low = !is(i, j + 1) || !is(i + 1, j + 1);
      const wet = i + j < -r * 0.34 && i + j > -r * 0.74 && i - j < r * 0.4 && j - i < r * 0.4;
      t.set(floor(cx) + i, floor(cy) + j, C[low ? 1 : wet ? 4 : !is(i - 1, j) || !is(i, j - 1) ? 3 : 2]);
    }
  return t;
}
/** A globe of gumballs on an iron foot, 15 by 27. (cx, base) is the middle of its foot. */
export function gumballs(t, cx, base, { m = M.pink } = {}) {
  return add(t, cx - 7, base - 26, 15, 27, (s) => {
    lathe(s, 7.5, 17, [[0, 5], [2, 4], [6, 4.6], [7, 6]], m);
    s.rect(6, 19, 3, 3, P.slate1).set(6, 19, P.slate4);
    ball(s, 7.5, 9, 7, M.mint, { shine: false });
    const SWEETS = [M.pink, M.yellow, M.aqua, M.green, M.violet, M.orange];
    for (let j = 0, n = 0; j < 4; j++)
      for (let i = 0; i < 5; i++, n++) {
        const [x, y] = [1.5 + i * 2.7 + (j & 1), 13.4 - j * 2.5];
        if ((x + 1 - 7.5) * (x + 1 - 7.5) + (y + 1 - 9) * (y + 1 - 9) > 31) continue;
        const B = tonesOf(SWEETS[(n * 7 + j) % SWEETS.length]);
        s.rect(floor(x), floor(y), 2, 2, B[2]).set(floor(x), floor(y), B[4]);
      }
    gloss(s, 7.5, 9, 7, 7, P.white, { from: 0.66, to: 0.86, dot: false });
    lathe(s, 7.5, 1, [[0, 1.5], [1, 3.6], [2, 4]], m);
  }, { shadow: [2, 0] });
}
/**
 * Dark beams pinned to a plaster wall, following its bulge (`on` is what wall() gave back): `posts` are places across,
 * `rails` places down from its top, `braces` [x0, y0, x1, y1] curve from one to the other. Only what is wall is covered,
 * and they stand on its plinth.
 */
export function timbers(t, on, { posts = [], rails = [], braces = [], m = M.oak, thick = 4 }) {
  const C = tonesOf(m);
  const bend = arc(on.x, on.w, on.bow);
  const paintAt = (x, y, e) => t.solid(x, y) && t.set(x, y, C[e]);
  for (const [x0, y0, x1, y1] of braces) {
    const path = spline([[x0, y0], [(x0 * 2 + x1) / 3, y0 + (y1 - y0) * 0.52], [x1, y1]]);
    const beam = new Map();
    for (let i = 0; i + 1 < path.length; i++)
      for (let q = 0; q < 1; q += 0.2) {
        const px = path[i][0] + (path[i + 1][0] - path[i][0]) * q;
        const py = path[i][1] + (path[i + 1][1] - path[i][1]) * q;
        for (let b = 0; b < thick; b++) for (let a = 0; a < thick; a++) if ((a && a < thick - 1) || (b && b < thick - 1)) beam.set((round(py) + b) * 1000 + round(px) + a, 1);
      }
    for (const key of beam.keys()) {
      const x = key % 1000;
      const y = floor(key / 1000);
      paintAt(x, y, !beam.has(key - 1000) ? 4 : !beam.has(key + 1000) ? 1 : 2);
      if (!beam.has(key + 1000) && !beam.has(key + 1001)) {
        const c = t.get(x, y + 1);
        if (c) t.set(x, y + 1, shade(c));
      }
    }
  }
  for (const x of posts) {
    for (let y = on.y; y < on.y + on.h - (on.foot ?? 0); y++) {
      const c = t.get(x + thick, y);
      if (c) t.set(x + thick, y, shade(c));
      for (let k = 0; k < thick; k++) paintAt(x + k, y, k === 0 ? 4 : k === thick - 1 ? 1 : 2 + (mod(floor(y / 9) + x, 3) === 0 && k === 1 ? 1 : 0));
    }
  }
  for (const down of rails)
    for (let x = on.x; x < on.x + on.w; x++) {
      const y = on.y + down - on.bow + bend(x + 0.5);
      const c = t.get(x, y + thick);
      if (c) t.set(x, y + thick, shade(c));
      for (let k = 0; k < thick; k++) paintAt(x, y + k, k === 0 ? 4 : k === thick - 1 ? 1 : 2);
    }
  return t;
}
/** Ivy climbing a wall from (x, base): `h` tall, `w` wide at the foot, thinning as it climbs. `bloom` puts flowers in it. */
export function ivy(t, x, base, w, h, { m = M.leaf, bloom = null, salt = 1 } = {}) {
  return add(t, x, base - h, w + 2, h + 1, (s) => {
    const C = tonesOf(m);
    const n = round((w * h) / 9);
    const spots = Array.from({ length: n }, (_, i) => {
      const k = i / n; // from the top down, so each leaf lies over the one above it
      const wide = 2 + (w - 4) * (0.3 + 0.7 * k * k);
      return [floor(dice(i, 1, salt) * wide), floor(k * (h - 4))];
    });
    for (const [i, j] of spots) {
      const tone = 2 + floor(dice(i, j, salt) * 2.2);
      s.stamp(i, j, [".aa.", "aabb", "abbb", ".bc."], { a: C[min(5, tone + 1)], b: C[tone], c: C[tone - 1] });
    }
    if (bloom) spots.forEach(([i, j], k) => k % 5 === 2 && s.stamp(i + 1, j + 1, ["pq", "qq"], { p: tonesOf(bloom)[4], q: tonesOf(bloom)[2] }));
  }, { shadow: [1, 1] });
}
/** A flat ribbon along a path, `w` wide, its end cut in a swallowtail: a bookmark, a banner, a scarf, a finishing tape. */
export function ribbon(t, path, w = 4, m = M.pink, { tail = true } = {}) {
  const pts = spline(path);
  const C = tonesOf(m);
  const n = pts.length - 1;
  const seen = new Set();
  for (let i = 0; i < n; i++) {
    const [ax, ay] = pts[i];
    const [bx, by] = pts[i + 1];
    const steps = ceil(max(abs(bx - ax), abs(by - ay)) * 2) || 1;
    const steep = abs(by - ay) >= abs(bx - ax);
    for (let k = 0; k <= steps; k++) {
      const x = ax + ((bx - ax) * k) / steps;
      const y = ay + ((by - ay) * k) / steps;
      for (let q = 0; q < w; q++) {
        const px = floor(steep ? x - w / 2 + q + 0.5 : x);
        const py = floor(steep ? y : y - w / 2 + q + 0.5);
        const key = `${px},${py}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const left = n - i - k / steps; // how near the end
        if (tail && left < 2 && abs(q - (w - 1) / 2) < (1 - left / 2) * (w / 2 - 0.4)) continue;
        // it turns in the light as it bends
        const turnTone = bx - ax > abs(by - ay) * 0.5 ? 3 : bx - ax < -abs(by - ay) * 0.5 ? 1 : 2;
        t.set(px, py, C[q === 0 ? min(5, turnTone + 1) : q === w - 1 ? turnTone - 1 : turnTone]);
      }
    }
  }
  return t;
}
/**
 * Writing too small to read: `rows` lines, `lead` pixels apart, broken into words. `at(u, row)` turns a place along a
 * line into a pixel (for a page that curves: every word stays level); without it the lines are straight from (x, y).
 * `ink` null darkens the paper.
 */
export function writing(t, x, y, w, rows, { lead = 3, ink = null, deep = 2, salt = 1, at = null, indent = 3, ragged = true } = {}) {
  for (let r = 0; r < rows; r++) {
    const first = r === 0 || dice(r, 9, salt) < 0.2 ? indent : 0;
    const end = r === rows - 1 ? w * 0.55 : ragged ? w - floor(dice(r, 8, salt) * 4) : w;
    for (let i = first, word = 0; i < end; word++) {
      const len = 3 + floor(dice(word, r, salt) * 6);
      if (end - i < 3) break;
      const level = at?.(i + min(len, end - i) / 2, r)[1];
      for (let k = 0; k < len && i + k < end; k++) {
        const [px, py] = at ? [at(i + k, r)[0], level] : [x + i + k, y + r * lead];
        const c = t.get(px, py);
        if (c) t.set(px, py, ink ?? shade(c, deep));
      }
      i += len + 1;
    }
  }
  return t;
}

// =====================================================================================================================
// 10. On the roof
// =====================================================================================================================

/** A chimney stack that leans a little, a ledge round its head, `pots` on top, a thread of smoke. (x, base) is its near left foot. */
export function chimney(t, x, base, { w = 13, h = 22, m = brick(M.terra, { w: 6, h: 4 }), cap = M.stone, pots = 2, lean = 2, smoke = true } = {}) {
  const push = (py) => (lean * (base - py)) / h;
  model(t, x - abs(lean), base - h, w + abs(lean) * 2, h, (px, py) => {
    const i = px - x - push(py);
    return i < 0 || i > w || py > base ? null : [i < 2 ? -0.6 : i > w - 4 ? 0.75 : 0, 0.05, i, py - base + h];
  }, m, { bounce: false });
  const tx = x + lean;
  const ty = base - h;
  for (let n = 0; n < pots; n++) {
    const px = tx + (w * (n + 0.5)) / pots;
    if (smoke && n === pots - 1) wisp(t, round(px) - 1, ty - 10, 9, { c: P.stone3, dim: P.stone2 });
  }
  block(t, tx - 2, ty - 4, w + 4, 4, 4, cap, { r: 1 });
  for (let n = 0; n < pots; n++) lathe(t, tx + (w * (n + 0.5)) / pots, ty - 8, [[0, 2], [1, 2.6], [2, 2], [6, 2.4]], M.orange);
  return t;
}
/** A little round tower with a witch's hat: `r` its radius, `h` its wall, `point` the roof's height. (cx, base) is the middle of its foot. */
export function turret(t, cx, base, { r = 9, h = 22, point = 18, m = M.cream, roof = tiles(M.berry), light = "window", window: glazed = true, ball: knob = M.gold } = {}) {
  lathe(t, cx, base - h, [[0, r], [h, r]], m, { straight: true });
  if (glazed) pane(t, { x: round(cx - 4), y: round(base - h + r * TILT + 5), w: 8, h: 12, shape: "arch", thick: 1, frame: M.oak, light, sill: null, reach: 3 });
  under(t, floor(cx - r), r * 2 + 1, (px) => base - h + sqrt(max(0, 1 - ((px - cx) / r) * ((px - cx) / r))) * (r + 2) * TILT + 1, 3);
  lathe(t, cx, base - h - point, [[0, 0.6], [point * 0.3, r * 0.22], [point * 0.65, r * 0.6], [point, r + 2.5]], roof);
  ball(t, cx, base - h - point - 1, 1.8, knob, { shine: false });
  return t;
}
/** A dormer: a little gabled window standing out of a roof. (x, y) is the top left of its face, `w` by `h` the face. */
export function dormer(t, x, y, { w = 16, h = 14, m = M.cream, roof = tiles(M.terra), trim = M.cream, light = "window", inside = null, shape = -0.4 } = {}) {
  return add(t, x - 3, y - 14, w + 6, h + 15, (s) => {
    s.rect(3, 12, w, h + 3, tonesOf(m)[2]).vline(3, 12, h + 3, tonesOf(m)[3]).vline(w + 2, 12, h + 3, tonesOf(m)[1]);
    pane(s, { x: 5, y: 15, w: w - 4, h: h - 3, thick: 1, frame: trim, bars: [1, 0], light, inside, sill: trim, reach: 3 });
    const g = gable(s, { x: 0, w: w + 6, peak: 8, drop: 8, deep: 8, m: roof, shape, trim, trimH: 3 });
    under(s, 3, w, g.edge, 2);
  }, { shadow: [3, 2] });
}
/** A window let into a roof, its frame standing proud; a lit room under it at night. */
export const skylight = (t, x, y, w = 16, h = 12, { frame = M.cream, bars = [1, 0], light = "window", inside = null } = {}) =>
  add(t, x, y, w, h, (s) => pane(s, { x: 0, y: 0, w, h, frame, bars, light, inside, sill: null, r: 1, back: [P.sea2, LIGHT[light].core] }), { shadow: [2, 2] });
/** A tin mushroom that lets the kitchen breathe. (cx, base) is the middle of its foot. */
export function vent(t, cx, base, { r = 4, h = 8, m = M.steel } = {}) {
  return add(t, floor(cx - r - 3), base - h - 8, ceil(r * 2 + 6), h + 11, (s) => {
    const x = r + 3;
    lathe(s, x, 8, [[0, r * 0.65], [h - 1, r * 0.65], [h, r * 0.9]], m);
    lathe(s, x, 4, [[0, 1], [1, r * 0.75], [3, r + 1], [5, r + 1], [6, r * 0.8]], m);
  });
}
/** A boxed fan humming on a roof or a wall. (x, base) is its near left foot. */
export function aircon(t, x, base, { w = 19, h = 11, m = M.steel } = {}) {
  return add(t, x, base - h - 5, w, h + 6, (s) => {
    const C = tonesOf(m);
    s.rect(2, h + 5, 3, 1, P.coal).rect(w - 5, h + 5, 3, 1, P.coal);
    block(s, 0, 0, w, 5, h, m, { r: 1 });
    const cx = 2 + h / 2;
    const cy = 5 + h / 2;
    const r = h / 2 - 1;
    for (let j = 5; j < h + 5; j++)
      for (let i = 0; i < w; i++) {
        const dx = i + 0.5 - cx;
        const dy = j + 0.5 - cy;
        const d = dx * dx + dy * dy;
        if (d > r * r) continue;
        const a = turn(dx, dy);
        s.set(i, j, d < 2.2 ? C[3] : d > (r - 1) * (r - 1) ? C[0] : mod(a, 120) < 48 ? C[1] : P.coal);
      }
    for (let j = 8; j < h + 3; j += 2) s.hline(h + 4, j, w - h - 6, C[1]);
  }, { shadow: [2, 1] });
}
/** An old television aerial, doing its best: a mast, a boom, five rods, one of them bent. Thin as wire, so it has no outline. (x, base) is the mast's foot. */
export function aerial(t, x, base, { h = 20, c = P.coal, flip = false } = {}) {
  return later(t, (s, dx, dy) => {
    const at = (i) => dx + x + (flip ? -i : i);
    const y = dy + base - h + 6;
    s.vline(at(0), y - 3, h - 3, c).vline(at(1), y + 2, h - 8, c).hline(min(at(-7), at(8)), y, 16, c);
    for (const [i, up, down] of [[-7, 6, 6], [-4, 5, 5], [2, 4, 4], [5, 3, 3], [8, 3, 1]]) s.vline(at(i), y - up, up + down + 1, c);
    s.set(at(9), y + 2, c).set(at(9), y + 3, c);
  });
}
/** A satellite dish turned to the sky, pink in the middle where it listens. */
export function dish(t, cx, cy, { r = 7, m = M.cream, flip = false } = {}) {
  return add(t, floor(cx - r - 2), floor(cy - r - 2), r * 2 + 5, r * 2 + 8, (s) => {
    const x = r + 2;
    const y = r + 2;
    pipe(s, [[x, y + 2], [x, y + r + 4]], 1.2, M.iron);
    model(s, x - r, y - r, r * 2, r * 2, (px, py) => {
      const dx = (px - x) / r;
      const dy = (py - y) / (r * 0.9);
      const d = dx * dx + dy * dy;
      return d > 1 ? null : d > 0.78 ? [dx * 0.7, dy * 0.7, 0, 0] : [-dx * 0.9, -dy * 0.9, 0, 0];
    }, m);
    const k = flip ? -1 : 1;
    for (let i = 0; i < r * 0.8; i++) s.set(floor(x + k * i * 0.9), floor(y - i * 0.5), P.slate2);
    s.rect(floor(x + k * r * 0.72) - 1, floor(y - r * 0.4) - 1, 2, 2, P.pink);
  });
}
/** A weathervane: a pole, an arrow, and whatever you give it to ride on top (ASCII rows in one colour; a gull if you give it nothing). */
export function vane(t, cx, base, { h = 14, m = M.gold, rows = [".....oo.", "o...oooo", "ooooooo.", ".ooooo..", "..o.o..."] } = {}) {
  const C = tonesOf(m);
  const w = rows[0].length;
  t.vline(cx, base - h, h, C[2]);
  t.hline(cx - 6, base - h + 3, 13, C[3]).stamp(cx + 5, base - h + 1, ["o..", "oo.", "ooo", "oo.", "o.."], { o: C[2] }).stamp(cx - 8, base - h + 2, ["oo", "ooo", "oo"], { o: C[2] });
  t.stamp(cx - (w >> 1), base - h - rows.length, rows, { o: C[3] });
  return t;
}
/** A flag in the wind, `w` by `tall`, on a pole `h` high with a ball on it. `b` gives it a second stripe; `icon` a picture. */
export function flag(t, x, base, { h = 24, w = 14, tall = 9, m = M.pink, b = null, flip = false, icon: pic = null, ink = P.white, pole = M.cream } = {}) {
  const C = tonesOf(pole);
  t.rect(x, base - h, 2, h, C[3]).vline(x + 1, base - h, h, C[1]);
  ball(t, x + 1, base - h - 1, 1.8, M.gold, { shine: false });
  for (let i = 0; i < w; i++) {
    const wave = (n) => round((isin((n * 34) % 360) * 1.6 * n) / w / 1024);
    const turnTone = wave(i + 2) > wave(i) ? 3 : wave(i + 2) < wave(i) ? 1 : 2;
    for (let j = 0; j < tall; j++) {
      const F = tonesOf(b && j >= tall / 3 && j < (tall * 2) / 3 ? b : m);
      t.set(flip ? x - 1 - i : x + 2 + i, base - h + 1 + j + wave(i), F[turnTone]);
    }
  }
  if (pic) icon(t, flip ? x - 1 - (w >> 1) - 3 : x + 2 + (w >> 1) - 4, base - h + 2, pic, ink);
  return t;
}
/**
 * A long cloth hung flat against a wall from a pole: two soft folds, a swallowtail hem, a picture if you like. (x, y) is
 * the top left of the pole; `w` by `h` the cloth. For a museum, a theatre, a hotel, a town on its birthday.
 */
export function banner(t, x, y, w, h, m = M.berry, { icon: pic = null, ink = P.yellow, pole = M.gold, hem = null } = {}) {
  return add(t, x - 1, y - 1, w + 2, h + 3, (s) => {
    const C = tonesOf(m);
    const H = tonesOf(hem ?? m);
    for (let i = 0; i < w; i++) {
      const k = i / (w - 1);
      const tone = k < 0.12 ? 3 : k > 0.3 && k < 0.42 ? 1 : k > 0.42 && k < 0.62 ? 3 : k > 0.86 ? 1 : 2;
      const cut_ = round((1 - abs(k - 0.5) * 2) * min(5, w * 0.36)); // the notch in the hem
      for (let j = 0; j < h - cut_; j++) s.set(1 + i, 2 + j, j < 1 ? C[1] : (hem && j > h - cut_ - 4 && j < h - cut_ - 1 ? H : C)[tone]);
    }
    const G = tonesOf(pole);
    s.hline(0, 0, w + 2, G[4]).hline(0, 1, w + 2, G[2]);
    if (pic) icon(s, 1 + ((w - ICONS[pic][0].length + 1) >> 1), 5, pic, ink);
  }, { shadow: [2, 2] });
}
/** Bunting: little flags on a string between two points, taking turns through `mats`. */
export function bunting(t, x0, y0, x1, y1, { sag = 5, mats = [M.pink, M.cream, M.aqua, M.yellow], size = 5, gap = 2, string: thread = P.stone1 } = {}) {
  const at = (x) => {
    const k = (x - x0) / (x1 - x0);
    return round(y0 + (y1 - y0) * k + sag * 4 * k * (1 - k));
  };
  for (let x = x0; x <= x1; x++) t.set(x, at(x), thread);
  let n = 0;
  for (let x = x0 + gap; x + size <= x1; x += size + gap, n++) {
    const C = tonesOf(mats[n % mats.length]);
    for (let j = 0; j < size; j++) for (let i = j >> 1; i < size - (j >> 1); i++) t.set(x + i, at(x + (size >> 1)) + 1 + j, C[i < size / 2 ? 3 : 2]);
  }
  return t;
}
const WASH = named("thing to hang on a washing line", {
  shirt: ["bb.bbb.bb", "bbbbbbbbb", "bbbbbbbbd", "..bbbbd..", "..bbbbd..", "..bbbbd..", "..bbbbd.."],
  socks: ["bbb.bbb", "bbb.bbb", ".bb..bb", ".bb..bb", ".bbb.bbb"],
  towel: ["aaaaaaaa", "bbbbbbbd", "aaaaaaaa", "bbbbbbbd", "bbbbbbbd", "aaaaaaaa", "bbbbbbbd", "b.b.b.b."],
  trousers: ["bbbbbbb", "bbbbbbd", "bbb.bbd", "bbb.bbd", "bbb.bbd", "bbb.bbd", "bb...bb"],
  wetsuit: ["..bbb..", "bbbbbbb", "baaaaad", "b.aaa.d", "b.bbd.d", "..bbd..", "..b.d..", "..b.d..", "..b.d..", "..b.d.."],
  pants: ["bbbbbbbbb", "babababab", "bbbbbbbbb", "bbb...bbb", "bb.....bb"],
});
/** Somebody's washing on a line, in the order it came out of the machine. `things` names them, in turns: shirt, socks, towel, trousers, wetsuit, pants; `mats` are their cloths. */
export function washing(t, x0, y0, x1, y1, { sag = 4, things = ["socks", "towel", "trousers", "shirt"], mats = [M.pink, M.yellow, M.cream, M.sky, M.mint] } = {}) {
  const at = (x) => {
    const k = (x - x0) / (x1 - x0);
    return round(y0 + (y1 - y0) * k + sag * 4 * k * (1 - k));
  };
  for (let x = x0; x <= x1; x++) t.set(x, at(x), P.stone1);
  for (let x = x0 + 3, n = 0; ; n++) {
    const rows = WASH[things[n % things.length]];
    const w = rows[0].length;
    if (x + w > x1 - 1) break;
    const C = tonesOf(mats[n % mats.length]);
    const y = at(x + (w >> 1));
    t.stamp(x, y + 1, rows, { a: C[1], b: C[3], d: C[2] }).set(x + 1, y, P.pink).set(x + w - 2, y, P.pink);
    x += w + 2;
  }
  return t;
}
/** A water tank on legs under a tin hat. (cx, base) is the middle of its feet. */
export function tank(t, cx, base, { r = 9, h = 14, legs = 6, m = planks(M.timber, { w: 4 }), hat = M.steel } = {}) {
  return add(t, floor(cx - r - 3), base - h - legs - 14, r * 2 + 6, h + legs + 18, (s) => {
    const x = r + 3;
    const y = 12;
    for (const [i, j] of [[-r + 1, 0], [-2, 2], [r - 3, 0]]) s.rect(round(x + i), y + h + j, 2, legs + 1, P.s1).vline(round(x + i), y + h + j, legs + 1, P.s3);
    lathe(s, x, y, [[0, r - 0.5], [h / 2, r], [h, r - 0.5]], (u, v) => (mod(floor(v), 6) === 4 ? M.iron : m));
    lathe(s, x, y - 7, [[0, 0.8], [4, r * 0.6], [8, r + 1.5]], hat);
  });
}
/** A railing along a terrace or a balcony: a top rail, posts every `every` pixels, a foot. `yAt` is where its foot stands. */
export function rail(t, x, w, yAt, { h = 9, m = M.cream, every = 5 } = {}) {
  const at = typeof yAt === "function" ? yAt : () => yAt;
  const C = tonesOf(m);
  for (let i = 0; i < w; i++) {
    const y = floor(at(x + i + 0.5));
    if (i % every === 0 || i === w - 1) t.vline(x + i, y - h, h, C[3]).set(x + i, y - 1, C[1]);
    if (i % every === 1) t.vline(x + i, y - h + 2, h - 3, C[1]);
    t.set(x + i, y - h, C[4]).set(x + i, y - h + 1, C[2]).set(x + i, y - 2, C[2]);
  }
  return t;
}
/** A parasol seen from above, striped, with the shadow it drops on whoever is under it. (cx, base) is the foot of its pole. */
export function parasol(t, cx, base, { r = 12, h = 20, a = M.pink, b = M.cream, lobes = 10 } = {}) {
  cast(t, cx - r, base - 6, r * 2 + 8, 12, (x, y) => inEllipse(x + 0.5, y + 0.5, cx + 3, base - 1, r * 0.95, r * 0.34));
  t.rect(cx - 1, base - h, 2, h, P.stone3).vline(cx, base - h, h, P.stone1);
  return add(t, cx - r - 1, base - h - r, r * 2 + 2, r * 2, (s) => {
    dome(s, r + 1, r * 0.75 + 1, r, (gore) => (mod(floor(gore), 2) ? b : a), { rise: 0.7, lobes, hang: 1, shine: false });
    ball(s, r + 1, 2.2, 1.6, M.gold, { shine: false });
  }, { shadow: [2, 5] });
}

/**
 * Water in a rim, seen from above: a pool on a roof, a fountain's basin, a pond; in M.mint it is ice. `light` puts lamps
 * under the water, and at night it is the brightest thing on the roof.
 */
export function water(t, x, y, w, h, { rim = M.cream, r = 4, m = M.aqua, light = null, reach = 5 } = {}) {
  const C = tonesOf(m);
  const F = tonesOf(rim);
  const is = (i, j, d) => cut(i + 0.5 - d, j + 0.5 - d, w - d * 2, h - d * 2, max(2, r - d));
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      if (!is(i, j, 0)) continue;
      if (!is(i, j, 2)) {
        t.set(x + i, y + j, F[j > h - 2 || !is(i, j + 1, 0) ? 1 : j < 2 || i < 2 ? 4 : 3]);
        continue;
      }
      const ripple = mod(i + floor(j / 4) * 7, 15) < 6 && mod(j, 4) === 1 && i > 3 && i < w - 4;
      const deep = !is(i - 1, j - 2, 2); // the shade of the rim, along the back and the left
      const tone = deep ? 1 : ripple ? 4 : j > h * 0.62 ? 3 : 2;
      t.set(x + i, y + j, C[tone]);
      // at night the lamps are in its walls: bright round the edge, deep in the middle
      if (light) t.beam(x + i, y + j, deep ? litBy(P.stone2, light, 1) : ripple ? LIGHT[known(light)].hot : is(i, j, 5) ? litBy(C[3], light, 1) : LIGHT[light].core, light, is(i, j, 3) ? 0 : reach, { soft: true });
    }
  return { x: x + 2, y: y + 2, w: w - 4, h: h - 4 };
}
/** A sun lounger seen from above and in front, `w` by `h`: a striped pad, its head end raised, a pillow. (x, base) is its near left foot. */
export function lounger(t, x, base, { w = 11, h = 20, a = M.aqua, b = M.cream } = {}) {
  return add(t, x, base - h - 1, w, h + 2, (s) => {
    const crease = round(h * 0.42);
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const thin = j < crease ? 0 : 1; // the back stands nearer to us than the seat, so it looks wider
        if (i < thin || i >= w - thin || min(i - thin, w - thin - 1 - i) + min(j, h - 1 - j) < 1) continue;
        const C = tonesOf(floor((i * 5) / w) % 2 ? b : a);
        const tone = j === 0 ? 4 : j < crease - 1 ? 3 : j < crease + 1 ? 1 : j < crease + 3 ? 2 : j > h - 3 ? 1 : 3;
        s.set(i, j, C[max(0, tone - (i > w - 3 ? 1 : 0))]);
      }
    cushion(s, 2, 1, w - 4, 4, M.cream, { r: 2, puff: 2 });
    s.rect(1, h, 2, 2, P.stone1).rect(w - 3, h, 2, 2, P.stone0);
  }, { shadow: [3, 1] });
}
/** A deckchair seen from the front, 13 by 18: a sling of striped canvas in a wooden frame, dark in the crook of its seat. (x, base) is its near left foot. */
export function deckchair(t, x, base, { w = 13, h = 18, a = M.pink, b = M.cream, wood = M.pine } = {}) {
  return add(t, x, base - h + 1, w, h, (s) => {
    const W = tonesOf(wood);
    const low = h - 4; // where the seat ends and the legs begin
    for (let j = 0; j < low; j++) {
      const thin = j < low * 0.6 ? 2 : 1; // the back is further off than the seat
      for (let i = thin; i < w - thin; i++) {
        const C = tonesOf(floor(((i - thin) * 5) / (w - thin * 2)) % 2 ? b : a);
        s.set(i, j, C[j === 0 ? 4 : j < low * 0.42 ? 3 : j < low * 0.58 ? 2 : j < low * 0.72 ? 1 : j < low - 1 ? 3 : 1]);
      }
      s.set(thin - 1, j, W[3]).set(w - thin, j, W[1]);
    }
    s.hline(0, 0, 3, W[4]).hline(w - 3, 0, 3, W[3]);
    for (let j = 0; j < 4; j++) s.hline(j >> 1, low + j, 2, W[3 - (j >> 1)]).hline(w - 2 - (j >> 1), low + j, 2, W[1]);
  }, { shadow: [3, 1] });
}
/** A round table for two with a chair at each side, 33 by 17. (cx, base) is the middle of its foot; `lay(toy, x, y)` puts something on it, x and y being its middle. */
export function table(t, cx, base, { m = M.cream, chairs = M.pink, lay = null } = {}) {
  return add(t, cx - 16, base - 16, 33, 17, (s) => {
    const C = tonesOf(chairs);
    for (const [x, back] of [[2, 0], [24, 5]]) {
      s.rect(x + back, 2, 2, 8, C[2]).vline(x + back, 2, 8, C[3]).rect(x, 9, 7, 3, C[2]).hline(x, 9, 7, C[4]).hline(x, 11, 7, C[1]);
      s.vline(x, 12, 4, C[1]).vline(x + 6, 12, 4, C[0]);
    }
    s.rect(16, 8, 2, 7, P.slate2).vline(16, 8, 7, P.slate4).hline(13, 15, 7, P.slate1).hline(14, 14, 5, P.slate3);
    lathe(s, 16.5, 6, [[0, 8], [1.5, 8]], m, { tilt: 0.4 });
    lay?.(s, 16, 5);
  }, { shadow: [1, 1] });
}
/**
 * A palm tree: a ringed trunk that leans `lean` pixels, its crown `h` above its foot at (cx, base), drooping fronds `spread`
 * long. Through a villa's roof, against a glasshouse's panes, beside a beach hut.
 */
export function palm(t, cx, base, { h = 30, spread = 14, lean = 3, m = M.leaf, trunk = M.timber, nuts = true } = {}) {
  const W = spread * 2 + abs(lean) * 2 + 8;
  const up = h + spread + 4;
  return add(t, floor(cx - W / 2), base - up + 1, W, up, (s) => {
    const C = tonesOf(m);
    const T = tonesOf(trunk);
    const mid = W / 2;
    const top = up - 1 - h;
    for (let j = 0; j <= h; j++) {
      const k = j / h;
      const at = mid + lean * (1 - k) * (1 - k);
      const r = 1.5 + 0.8 * k + (k > 0.9 ? (k - 0.9) * 8 : 0);
      for (let i = round(at - r); i < round(at + r); i++) s.set(i, top + j, T[max(0, (i < at - r * 0.3 ? 4 : i < at + r * 0.4 ? 3 : 1) - (mod(j, 4) === 3 ? 1 : 0))]);
    }
    const X = mid + lean;
    // each frond: how far out, how high it lifts, how far it falls, its place in the light; the ones behind first
    for (const [out, lift, fall, tone] of [[0.5, 0.72, 0.5, 1], [-0.42, 0.78, 0.5, 2], [1, 0.4, 0.62, 1], [-1, 0.42, 0.6, 3], [0.74, 0.1, 0.95, 1], [-0.76, 0.12, 0.92, 2], [0.14, 0.5, 0.2, 3], [0.86, 0.62, 0.22, 2], [-0.84, 0.64, 0.2, 3]]) {
      const n = round(spread * 1.3);
      for (let k = 0; k <= n; k++) {
        const q = k / n;
        const px = round(X + out * spread * q);
        const py = round(top - lift * spread * 2 * q * (1 - q * 0.62) + fall * spread * q * q);
        const long = round((q < 0.2 ? 1 + q * 10 : 3.4 - q * 2.6) * (spread / 14)); // the leaflets hanging from its rib
        for (let d = 0; d <= long; d++) s.set(px, py + d, C[clamp(d === 0 ? tone + 1 : (k + d) % 3 === 2 && d > 1 ? tone - 1 : tone, 0, 5)]);
      }
    }
    if (nuts) for (const [dx, dy] of [[-2, 2], [2, 3]]) ball(s, X + dx, top + dy, 2, M.leather, { shine: false });
  }, { shadow: [3, 1] });
}
/** A stack of loudspeakers, `w` by `h`, `n` cones one above the other. (x, base) is its near left corner. At night a small green lamp says they are on. */
export function speakers(t, x, base, { w = 14, h = 28, n = 2, m = M.plum } = {}) {
  return add(t, x, base - h + 1, w, h, (s) => {
    block(s, 0, 0, w, 3, h - 3, m, { r: 1 });
    const deep = (h - 4) / n;
    for (let k = 0; k < n; k++) {
      const r = min((w - 3) / 2, deep / 2 - 0.6);
      const cy = 3.5 + deep * (k + 0.5);
      disc(s, w / 2, cy, [[r, M.iron], [r - 1.2, M.coal]], { thick: 0 });
      ball(s, w / 2, cy, r * 0.46, M.iron, { shine: false });
      if (k) s.hline(1, round(3 + deep * k), w - 2, tonesOf(m)[0]);
    }
    both(s, w - 3, 4, 1, 1, [P.leaf3, LIGHT.green.hot]);
  }, { shadow: [2, 0] });
}
/** `n` old tyres in a stack, each `r` in radius and six rows thick. (cx, base) is the middle of its foot. */
export function tyres(t, cx, base, { n = 3, r = 7, m = M.iron } = {}) {
  const C = tonesOf(m);
  const W = ceil(r * 2);
  return add(t, floor(cx - r) - 1, base - n * 6 - 5, W + 3, n * 6 + 6, (s) => {
    for (let k = 0; k < n; k++) {
      const left = k % 2 ? 2 : 1; // nobody stacks them straight
      const top = s.h - 4 - (k + 1) * 6;
      for (let i = 0; i < W; i++) {
        const a = (i + 0.5 - W / 2) / (W / 2);
        const e = round(sqrt(1 - a * a) * 2.6); // how much lower its near side is, in this column
        const tone = a < -0.62 ? 3 : a < 0.14 ? 2 : 1;
        const tread = mod(i, 3) === 0;
        // the side: a rolled edge, the tread, a rolled edge, and the line where the next one begins
        for (let j = 0; j < 6; j++) s.set(left + i, top + e + j, C[max(0, j === 5 ? 0 : j === 0 ? tone + 1 : j < 4 && tread ? tone - 1 : tone)]);
        // the top one shows its other half, and the hole
        if (k === n - 1) for (let j = -e; j < e; j++) s.set(left + i, top + j, inEllipse(i + 0.5, j + 0.5, W / 2, 0, W / 2 - 3.4, 1.5) ? P.ink : C[a + j * 0.12 < -0.1 ? 4 : 3]);
      }
    }
  }, { shadow: [2, 0] });
}
/** A wall of sandbags, `w` wide and `rows` high (5 pixels each). (x, base) is its near left corner. */
export function sandbags(t, x, base, { w = 32, rows = 3, long = 11, m = M.sand } = {}) {
  return add(t, x, base - rows * 5 - 1, w, rows * 5 + 2, (s) => {
    for (let k = 0; k < rows; k++)
      for (let at = k & 1 ? -(long >> 1) : 0; at < w; at += long) {
        const [a, z] = [max(0, at), min(w, at + long)];
        if (z - a < 4) continue;
        add(s, a, s.h - 1 - (k + 1) * 5, z - a, 7, (u) => cushion(u, 0, 0, z - a, 6, m, { r: 3, puff: 3 }), { shadow: [1, 1] });
      }
  }, { shadow: [2, 0] });
}

// =====================================================================================================================
// 11. At the front
// =====================================================================================================================

/** Small pictures in one colour, 7 by 7 or so: for posters, hanging signs, chalkboards, flags and buttons. */
export const ICONS = named("icon", {
  heart: [".oo.oo.", "ooooooo", "ooooooo", "ooooooo", ".ooooo.", "..ooo..", "...o..."],
  star: ["...o...", "...o...", "ooooooo", ".ooooo.", "..ooo..", ".oo.oo.", ".o...o."],
  note: ["...ooo.", "...oooo", "...o..o", "...o...", ".ooo...", "oooo...", ".oo...."],
  moon: ["..ooo..", ".oo....", "oo.....", "oo.....", "oo.....", ".oo..o.", "..ooo.."],
  fish: ["..ooo..o", ".ooooooo", "oo.oooo.", "ooooooo.", ".ooooooo", "..ooo..o"],
  key: [".ooo....", "oo.oo...", "o...oooo", "oo.oo.oo", ".ooo..o."],
  drop: ["...o...", "...o...", "..ooo..", ".ooooo.", ".ooooo.", ".ooooo.", "..ooo.."],
  flame: ["...o...", "..oo...", "..ooo..", ".ooooo.", ".oo.oo.", ".oo.oo.", "..ooo.."],
  shell: ["..ooo..", ".o.o.o.", "oo.o.oo", "oo.o.oo", "ooooooo", ".ooooo.", "..ooo.."],
  anchor: ["...o...", "..o.o..", "...o...", ".ooooo.", "...o...", "o..o..o", ".ooooo."],
  bolt: ["...ooo.", "..ooo..", ".ooo...", ".ooooo.", "...oo..", "..oo...", "..o...."],
  crown: ["o..o..o", "oo.o.oo", "ooooooo", "ooooooo", ".......", "ooooooo"],
  paw: [".oo.oo.", ".oo.oo.", "o.....o", "o.ooo.o", ".ooooo.", ".ooooo.", "..o.o.."],
  glass: ["ooooooo", "o.....o", ".ooooo.", "..ooo..", "...o...", "...o...", ".ooooo."],
  leaf: ["....ooo", "..ooooo", ".oooo.o", ".ooo.oo", ".oo.ooo", ".o.ooo.", "o......"],
  mask: ["o.....o", "ooooooo", "o.ooo.o", "ooooooo", "oo...oo", ".ooooo.", "..ooo.."],
  arrow: ["...o...", "...oo..", "oooooo.", "ooooooo", "oooooo.", "...oo..", "...o..."],
  snow: ["...o...", ".o.o.o.", "..ooo..", "ooo.ooo", "..ooo..", ".o.o.o.", "...o..."],
  hand: ["..o.o..", "o.o.o.o", "o.o.o.o", "ooooooo", "ooooooo", ".ooooo.", "..ooo.."],
  fork: ["o.o...o", "o.o..oo", "ooo..oo", ".o...oo", ".o....o", ".o....o", ".o....o"],
  lock: ["..ooo..", ".o...o.", ".o...o.", "ooooooo", "ooo.ooo", "ooo.ooo", "ooooooo"],
  wave: ["...ooo..", "..oooooo", ".ooo..oo", ".oo.....", "ooo.....", "oooooooo", "oooooooo"],
  cake: ["...o...", "..ooo..", ".ooooo.", "ooooooo", ".......", "ooooooo", "ooooooo"],
  ball: ["..ooo..", ".ooooo.", "ooo.o.o", "oooo.oo", "ooooooo", ".ooooo.", "..ooo.."],
});
/** One of the ICONS in colour `c` (or [day, night] to make it shine). */
export const icon = (t, x, y, name, c = P.pink) => t.stamp(x, y, ICONS[name], { o: c });
/** A poster: a picture, two lines nobody reads, one corner coming away. `torn` has lost a piece. */
export function poster(t, x, y, { w = 13, h = 18, m = M.pink, icon: pic = "heart", ink = P.white, torn = false } = {}) {
  return add(t, x, y, w, h, (s) => {
    const C = tonesOf(m);
    s.rect(0, 0, w, h, P.cream).rect(1, 1, w - 2, h - 6, C[2]).hline(1, 1, w - 2, C[3]).vline(1, 1, h - 6, C[3]);
    icon(s, (w - ICONS[pic][0].length + 1) >> 1, 3, pic, ink);
    s.hline(2, h - 4, w - 5, P.plum3).hline(2, h - 2, w - 7, P.stone1);
    for (let k = 0; k < 4; k++) for (let i = 0; i < 4 - k; i++) { s.day.clear(w - 1 - i, h - 1 - k); } // the corner that has let go
    for (let k = 0; k < 4; k++) s.set(w - 4 + k, h - 1 - k, P.stone2);
    s.set(w - 4, h - 2, P.white).set(w - 3, h - 3, P.white).set(w - 4, h - 3, P.white);
    if (torn) for (const [i, j] of [[w - 1, 0], [w - 2, 0], [w - 3, 0], [w - 1, 1], [w - 2, 1], [w - 1, 2], [w - 1, 3], [w - 2, 2]]) s.day.clear(i, j);
  }, { shadow: [1, 1], line: false });
}
/** A drainpipe with a hopper at its head, brackets, and a shoe that kicks out at the foot. */
export function drainpipe(t, x, y0, y1, { m = M.iron, hopper = true } = {}) {
  return add(t, x - 2, y0, 9, y1 - y0 + 1, (s) => {
    const C = tonesOf(m);
    const h = y1 - y0;
    s.vline(2, 0, h, C[4]).vline(3, 0, h, C[3]).vline(4, 0, h, C[1]);
    for (let y = 12; y < h - 4; y += 14) s.hline(1, y, 5, C[3]).hline(1, y + 1, 5, C[1]);
    if (hopper) s.rect(0, 0, 7, 4, C[2]).hline(0, 0, 7, C[4]).vline(0, 0, 4, C[4]).vline(6, 1, 3, C[1]).hline(1, 4, 5, C[1]);
    s.rect(2, h - 3, 5, 3, C[2]).hline(2, h - 3, 5, C[4]).vline(6, h - 3, 3, C[0]).hline(2, h, 5, C[0]);
  }, { shadow: [2, 0], line: false });
}
/**
 * A clump of leaves, lumpy all round: tufts laid one over the next from the top down, each lit from the top left.
 * (cx, cy) is its middle, rx and ry its half sizes. shape: "round", "cone" or "box" (a hedge). `bloom` puts flowers in it.
 */
export function bush(t, cx, cy, rx, ry = rx, { m = M.leaf, shape = "round", bloom = null, salt = 1 } = {}) {
  oneOf("shape of bush", ["round", "cone", "box"], shape);
  const C = tonesOf(m);
  const wide = (b) => (shape === "box" ? 1 : shape === "cone" ? 0.2 + 0.4 * (b + 1) : sqrt(max(0, 1 - b * b))); // its half width at height b, -1 to 1
  const is = (x, y, d) => abs(y + 0.5 - cy) < ry - d && abs(x + 0.5 - cx) < wide((y + 0.5 - cy) / ry) * rx - d;
  for (let y = floor(cy - ry); y < cy + ry; y++) for (let x = floor(cx - rx); x < cx + rx; x++) if (is(x, y, 2)) t.set(x, y, C[1]);
  // an even rim of tufts first, then a scatter inside it, all laid from the top down so each lies over the one behind it
  const heads = [];
  for (let y = 1.8 - ry; y <= ry - 1.6; y += 2.7) {
    const half = max(0, wide(y / ry) * rx - 2);
    heads.push([-half, y], [half, y]);
    if (y + 2.7 > ry - 1.6 || (shape === "box" && y < 2 - ry)) for (let x = 4 - half; x < half - 2; x += 4) heads.push([x, y + dice(floor(x), 5, salt) * 2 - 1]);
  }
  for (let i = 0, n = round((rx * ry * (shape === "cone" ? 2 : shape === "box" ? 4 : 3)) / 10); i < n; i++) {
    const b = -0.86 + (1.72 * (i + 0.5)) / n;
    heads.push([(mod(i * 0.618 + dice(i, 1, salt) * 0.16, 1) * 2 - 1) * 0.8 * max(0, wide(b) * rx - 2), b * ry]);
  }
  heads.sort((one, two) => one[1] - two[1] || one[0] - two[0]);
  heads.forEach(([x, y], i) => {
    const [a, b] = [x / rx, y / ry];
    const l = lightOn(a * (shape === "box" ? 0.5 : 0.92), shape === "box" ? b * 0.6 - 0.2 : b * (shape === "cone" ? 0.5 : 0.92)) + (dice(i, 2, salt) - 0.5) * 0.7;
    const k = l > 0.9 ? 4 : l > 0.42 ? 3 : l > -0.1 ? 2 : 1;
    const px = floor(cx + x) - 2;
    const py = floor(cy + y) - 2;
    t.stamp(px, py, [".aab.", "aabbb", "abbbc", ".bcc."], { a: C[min(5, k + 1)], b: C[k], c: C[k - 1] });
  });
  // flowers last, here and there, never two together
  const open = [];
  for (let i = 0; bloom && i < heads.length; i++) {
    const [x, y] = heads[mod(i * 7 + salt, heads.length)];
    if (open.some(([a, b]) => (a - x) * (a - x) + (b - y) * (b - y) < 26)) continue;
    open.push([x, y]);
    t.stamp(floor(cx + x) - 1, floor(cy + y) - 1, ["pq", "qq"], { p: tonesOf(bloom)[4], q: tonesOf(bloom)[2] });
  }
  return t;
}
/** A window box: timber, a hump of leaves, flowers in two colours, one stem trailing over the edge. (x, y) is the top left of the box. */
export function windowBox(t, x, y, w, { m = M.timber, blooms = [M.pink, M.yellow], leaf = M.leaf, h = 5, salt = 1 } = {}) {
  return add(t, x, y - 5, w, h + 8, (s) => {
    const L = tonesOf(leaf);
    const C = tonesOf(m);
    s.rect(0, 5, w, h, C[2]).hline(0, 5, w, C[4]).hline(0, 4 + h, w, C[1]).vline(w - 1, 5, h, C[1]).vline(0, 5, h, C[3]);
    for (let i = 0; i < w; i++) {
      const up = 2 + floor(dice(floor(i / 3), 1, salt) * 2.6);
      for (let j = 0; j < up + 1; j++) s.set(i, 5 - j, L[j >= up - 1 ? 4 : j > 1 ? 3 : 2]);
    }
    for (let i = 1, n = 0; i < w - 2; i += 4, n++) {
      const B = tonesOf(blooms[n % blooms.length]);
      const y0 = 1 + floor(dice(n, 2, salt) * 3);
      s.stamp(i, y0, ["pq", "qq"], { p: B[4], q: B[2] });
    }
    const z = 2 + floor(dice(3, 3, salt) * (w - 6));
    s.stamp(z, 6, ["ll", "lk", ".l", "lk"], { l: L[3], k: L[2] });
  }, { shadow: [1, 2] });
}
const PLANTS = ["ball", "cone", "bush", "palm", "cactus", "flowers"];
/** A plant in a pot: plant is "ball", "cone", "bush", "palm", "cactus" or "flowers". (cx, base) is the middle of the pot's foot. */
export function pot(t, cx, base, { plant = "ball", r = 5, h = 8, size = 8, m = M.terra, leaf = M.leaf, bloom = M.pink, salt = 1 } = {}) {
  oneOf("plant", PLANTS, plant);
  const W = max(r, size) * 2 + 10;
  const H = ceil(h + size * 3 + 8);
  return add(t, floor(cx - W / 2), base - H + 1, W, H, (s) => {
    const x = W / 2;
    const top = H - h - 2;
    lathe(s, x, top, [[0, r], [2, r], [2.5, r * 0.84], [h - 1, r * 0.64]], m, { cap: false });
    mouth(s, x, top, r, m, { rim: 1.4, deep: 1, fill: M.oak });
    if (plant === "ball") {
      s.rect(floor(x) - 1, top - 5, 2, 6, P.s2).vline(floor(x) - 1, top - 5, 6, P.s3);
      add(s, 0, 0, W, H, (u) => bush(u, x, top - size - 2, size, size, { m: leaf, salt }));
    } else if (plant === "cone") add(s, 0, 0, W, H, (u) => bush(u, x, top - size * 1.1, size * 0.85, size * 1.25, { m: leaf, shape: "cone", salt }));
    else if (plant === "palm") {
      pipe(s, [[x, top], [x + 1, top - size], [x - 0.5, top - size * 1.5]], 1.5, M.pine);
      const crown = top - size * 1.5;
      for (const [a, b] of [[-size, 3], [-size * 0.8, -size * 0.6], [-1, -size * 0.8], [size * 0.8, -size * 0.6], [size, 3]])
        pipe(s, [[x - 0.5, crown], [x + a * 0.55, crown + b - 3], [x + a, crown + b + 2]], (k) => 2.2 - k * 1.4, leaf);
    } else if (plant === "cactus") {
      pipe(s, [[x, top + 1], [x, top - size * 1.5]], size * 0.36, (u) => ({ tones: tonesOf(M.green), grain: (_, v, k) => (mod(floor(u + 20), 3) === 0 ? k - 1 : k) }));
      pipe(s, [[x + 2, top - size * 0.5], [x + size * 0.75, top - size * 0.6], [x + size * 0.75, top - size * 1.1]], size * 0.2, M.green);
      s.stamp(floor(x) - 1, floor(top - size * 1.5 - size * 0.36) - 1, ["pq.", "qqp"], { p: tonesOf(bloom)[4], q: tonesOf(bloom)[2] });
    } else add(s, 0, 0, W, H, (u) => bush(u, x, top - size * 0.55, size, size * 0.82, { m: leaf, bloom: plant === "flowers" ? bloom : null, salt }));
  }, { shadow: [2, 0] });
}
/** A chalkboard on the pavement, leaning a little, with a drawing and a few lines. (cx, base) is the middle of its feet. */
export function aBoard(t, cx, base, { w = 15, h = 20, m = M.timber, icon: pic = "heart", ink = P.pinkL, face = P.coal } = {}) {
  return add(t, cx - (w >> 1) - 1, base - h + 1, w + 3, h, (s) => {
    const C = tonesOf(m);
    s.rect(1, h - 3, 2, 3, C[2]).rect(w - 1, h - 3, 2, 3, C[1]).rect(w, h - 4, 2, 3, C[1]);
    s.rect(0, 1, w, h - 3, C[2]).hline(1, 0, w - 2, C[4]).hline(0, 1, w, C[3]).vline(0, 1, h - 3, C[3]).vline(w - 1, 1, h - 3, C[1]).hline(0, h - 3, w, C[1]);
    s.rect(2, 3, w - 4, h - 7, face);
    icon(s, (w - ICONS[pic][0].length + 1) >> 1, 4, pic, ink);
    s.hline(3, h - 7, w - 6, P.cream).hline(4, h - 5, w - 9, P.stone2);
  }, { shadow: [2, 0] });
}
/** A slatted crate seen from above, with or without something in it: `full` is a list of materials (oranges, fish, bottles...). (x, base) is its near left corner. */
export function crate(t, x, base, { w = 15, h = 9, d = 6, m = M.pine, full = null } = {}) {
  return add(t, x, base - h - d - 3, w, h + d + 4, (s) => {
    const C = tonesOf(m);
    block(s, 0, 3, w, d, h, grained(m, (u, v, k) => (v >= 0 && mod(floor(v), 4) === 3 ? k - 2 : k)), { r: 0 });
    s.rect(0, 3 + d, 2, h, C[3]).rect(w - 2, 3 + d, 2, h, C[1]).vline(2, 3 + d, h, C[1]);
    if (!full) {
      for (let j = 4; j < 2 + d; j++) for (let i = 1; i < w - 1; i++) s.set(i, j, j < 6 ? P.s0 : P.s1);
    } else
      for (let j = 0; j < 2; j++) for (let i = 2, n = j; i < w - 1; i += 4, n++) ball(s, i + 1 + j, 3 + j * 3 + 1, 2.4, full[n % full.length], { shine: false });
    s.hline(0, 2 + d, w, C[4]);
  }, { shadow: [2, 0] });
}
/** A cask with iron hoops, standing up. (cx, base) is the middle of its foot. */
export function cask(t, cx, base, { r = 7, h = 15, m = planks(M.timber, { w: 4 }), hoop = M.iron } = {}) {
  return add(t, floor(cx - r - 2), base - h - 5, r * 2 + 4, h + 8, (s) => {
    lathe(s, r + 2, 4, [[0, r * 0.82], [h * 0.45, r], [h, r * 0.8]], (u, v) => (v < 1 ? m : (v > 2 && v < 4) || (v > h - 4 && v < h - 2) ? hoop : m));
  }, { shadow: [2, 0] });
}
/** A clock: a rim, four marks, two hands at [hour, minute], its face lit at night. */
export function clock(t, cx, cy, { r = 7, rim = M.gold, at: [hour, minute] = [10, 10], light = "window", ink = P.ink } = {}) {
  disc(t, cx, cy, [[r, rim], [r - 1.6, M.cream]], { thick: 1 });
  const R = r - 1.6;
  for (let y = floor(cy - R); y < cy + R; y++)
    for (let x = floor(cx - R); x < cx + R; x++)
      if (inEllipse(x + 0.5, y + 0.5, cx, cy, R, R)) t.beam(x, y, LIGHT[light].hot, light, inEllipse(x + 0.5, y + 0.5, cx, cy, R - 1, R - 1) ? 0 : 3);
  const hand = (deg, long, c) => {
    for (let k = 0; k <= long * 2; k++) t.set(floor(cx + (isin(deg) * k) / 2048), floor(cy - (icos(deg) * k) / 2048), c);
  };
  for (const d of [0, 90, 180, 270]) t.set(floor(cx + (isin(d) * (R - 1)) / 1024), floor(cy - (icos(d) * (R - 1)) / 1024), ink);
  hand(round(((hour % 12) + minute / 60) * 30), R * 0.5, ink);
  hand(minute * 6, R * 0.78, P.berry);
  return t;
}
/** A sign that hangs out from the wall on an iron arm: (x, y) is where the arm meets the wall. shape: "rect", "round" or "shield". */
export function hangSign(t, x, y, { w = 15, h = 14, m = M.berry, icon: pic = "heart", ink = P.yellow, flip = false, shape = "rect" } = {}) {
  oneOf("shape of hanging sign", ["rect", "round", "shield"], shape);
  return add(t, flip ? x - w - 3 : x, y, w + 4, h + 6, (s) => {
    const X = (i) => (flip ? w + 3 - i : i);
    for (let i = 0; i < w + 3; i++) s.set(X(i), 1, P.slate2).set(X(i), 2, P.coal);
    for (const [i, j] of [[0, 0], [0, 1], [0, 2], [0, 3], [0, 4], [0, 5], [1, 4], [2, 3], [w + 2, 0], [w + 3, 1]]) s.set(X(i), j, P.slate1);
    for (const i of [5, w - 1]) s.set(X(i), 3, P.slate3).set(X(i), 4, P.slate2);
    const left = flip ? 1 : 3;
    const is = {
      rect: (a, b) => cut(a, b, w, h, 2),
      round: (a, b) => inEllipse(a, b, w / 2, h / 2, w / 2, h / 2),
      shield: (a, b) => cut(a, b, w, h + 9, 2) && abs(a - w / 2) < (w / 2) * (b < h * 0.5 ? 1 : 1.6 - (b / h) * 1.2),
    }[shape];
    clay(s, left, 5, is, m, { w, h, puff: 2 });
    const rimmed = (a, b) => is(a, b) && !(is(a - 1.3, b) && is(a + 1.3, b) && is(a, b - 1.3) && is(a, b + 1.3));
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (rimmed(i + 0.5, j + 0.5)) s.set(left + i, 5 + j, i + j < (w + h) / 2 ? P.yellow : P.honey);
    icon(s, left + ((w - ICONS[pic][0].length + 1) >> 1), 5 + ((h - ICONS[pic].length) >> 1), pic, ink);
  }, { shadow: [2, 3] });
}
/**
 * Rings inside rings: a target, a drum, a roundel. `mats` from the outside in. With `wedges` it is a dartboard (or a wheel
 * of fortune): `mats` are its rim, the two that take turns round the face, and the bull. 12 wedges for a board 24 across.
 */
export const target = (t, cx, cy, r, { wedges = 0, mats = wedges ? [M.coal, M.cream, M.berry, M.gold] : [M.cream, M.pink, M.cream, M.pink], thick = 2 } = {}) =>
  disc(t, cx, cy, wedges
    ? [[r, mats[0]], [r * 0.8, (u, v) => mats[1 + (floor(((turn(u, v) + 180 / wedges) * wedges) / 360) % 2)]], [r * 0.22, mats[3]]]
    : mats.map((m, i) => [r * (1 - i / mats.length), m]), { thick });
/** A barrow of second-hand books, spines up, 24 by 20, or of whatever `full(toy, x, y, w)` puts in it on row y. (x, base) is its near left corner. */
export function barrow(t, x, base, { w = 24, m = M.timber, wheel = M.berry, full = null, salt = 1 } = {}) {
  return add(t, x, base - 19, w, 20, (s) => {
    const C = tonesOf(m);
    for (const px of [2, w - 4]) s.rect(px, 13, 2, 6, C[1]).vline(px, 13, 6, C[2]);
    hoop(s, w * 0.36, 14.6, 4, 1.2, wheel);
    ball(s, w * 0.36, 14.6, 1.4, wheel, { shine: false });
    s.rect(1, 1, w - 2, 6, C[0]);
    if (full) full(s, 1, 6, w - 2);
    else books(s, 1, 0, w - 2, 7, { salt, gap: 0.04 });
    cushion(s, 0, 6, w, 6, m, { r: 1, puff: 2 });
    s.hline(1, 6, w - 2, C[5]).hline(1, 9, w - 2, C[1]);
  }, { shadow: [2, 0] });
}
/**
 * A market stall, `w` by `h`, its near left corner at (x, base): a striped canopy on two poles with a lamp under it, somebody
 * behind a counter, and what they sell. `goods`: materials, heaped in turns from left to right, or your own
 * `goods(s, x, y, w)`, standing on row y. Four of them round a gap are a market; one is a kiosk, a fair, the end of a pier.
 */
export function stall(t, x, base, { w = 36, h = 50, a = M.pink, b = M.cream, m = M.timber, goods = [M.orange, M.gold, M.leaf], who = "front", coat = M.sea, hair = M.oak, light = "amber", canopy = 19 } = {}) {
  const C = tonesOf(m);
  const L = LIGHT[known(light)];
  return add(t, x, base - h + 1, w, h, (s) => {
    const top = h - 18; // the far edge of the counter
    both(s, 3, canopy - 6, w - 6, top - canopy + 8, [P.plum2, L.core]);
    both(s, 3, canopy - 1, w - 6, 2, [P.plum1, L.hot]);
    for (let i = 3; i < w - 3; i++) s.beam(i, canopy - 5, L.core, light, 5, { soft: true });
    if (who) someone(s, (w - 9) >> 1, top - 9, { pose: who, coat, hair, lit: true });
    for (const px of [2, w - 4]) s.rect(px, canopy - 4, 2, h - canopy + 4, C[2]).vline(px, canopy - 4, h - canopy + 4, C[4]);
    block(s, 0, top, w, 8, 10, planks(m, { w: 5 }), { lid: m });
    if (typeof goods === "function") goods(s, 3, top + 6, w - 6);
    else
      for (let j = 0; j < 2; j++)
        for (let i = 4 + j * 2; i < w - 3; i += 4) ball(s, i, top + 2.5 + j * 3, 2.6, goods[min(goods.length - 1, floor((i / w) * goods.length))], { shine: false });
    showUp(s, 1, top - 1, w - 2, 9, light, 0.92);
    awning(s, { x: 2, y: 0, w: w - 4, h: canopy, a, b, light, shadow: 3 });
  });
}
/**
 * A cellar door below the street, all of it in one go: two flights of steps come down to it from both ends of the front,
 * `h` rows of them, each step lower and darker than the one before, a handrail going down the wall beside them, a globe on a
 * post where you would start, a kerb in front. `door`: what door() takes. Draw the wall first, right down to the ground as
 * ever. The door comes out 7 rows higher than others, so the board must too: board(b, { y: 52 }). There is no room for
 * windows beside it. Gives back { base, top }: the row the door stands on, and the one where the street meets the wall.
 */
export function stairwell(t, { mid = t.mid, base = t.foot, x = 2, h = 24, m = M.plaster, railing = M.iron, lamps = "amber", door: leaf = {} } = {}) {
  const C = tonesOf(m);
  const R = tonesOf(railing);
  const top = base - h + 1;
  const sill = base - 7;
  const half = (leaf.w ?? 18) / 2 + 5; // the door, its frame, and a little floor
  const ends = [round(mid - half), round(mid + half)];
  const [l, r] = ends;
  // down there: the wall goes on in the dark, then the floor, then the shade of the kerb
  cast(t, l, top, r - l, h);
  t.rect(l, sill + 1, r - l, 2, C[0]).rect(l, sill + 3, r - l, 5, C[1]);
  const d = door(t, { mid, base: sill, step: null, ...leaf });
  cast(t, d.x - 3, sill - 13, d.w + 6, 14);
  cast(t, d.x - 3, sill - 5, d.w + 6, 6);
  for (const [side, from] of [x, t.w - x].entries()) {
    const at = (i) => (side ? from - 1 - i : from + i);
    const run = abs(ends[side] - from);
    const n = max(2, round(run / 5));
    const stepAt = (i) => floor((i * n) / run);
    const low = (step) => top + round((step * (sill - top)) / n);
    const rail_ = (i) => round(top - 9 + (i * (sill - top)) / run);
    for (let i = 0; i < run; i++) {
      const k = stepAt(i);
      const tone = 4 - round((k * 3.4) / (n - 1));
      const face = i > 0 && stepAt(i - 1) !== k; // the upright side of the step above: it faces right on the left, away from the sun
      cast(t, at(i), top, 1, low(k) - top);
      for (let y = low(k); y <= base; y++) {
        const up = face ? (side ? -1 : -2) : y < low(k) + 2 ? 1 : y > base - 6 ? -1 : 0;
        t.set(at(i), y, C[clamp(tone + up, 0, 5)]);
      }
    }
    for (let i = 3; i < run; i++) {
      if (i % 5 === 3) for (let y = rail_(i); y < low(stepAt(i)); y++) t.set(at(i), y, R[2]);
      t.set(at(i), rail_(i), R[4]).set(at(i), rail_(i) + 1, R[2]);
    }
    if (!lamps) continue;
    add(t, at(3) - 5 - side, top - 13, 11, 20, (s) => {
      s.rect(4, 9, 3, 11, R[2]).vline(4, 9, 11, R[4]).vline(6, 9, 11, R[1]).hline(3, 10, 5, R[3]);
      ball(s, 5.5, 4.5, 4, M.yellow, { shine: false });
      glowBall(s, 5.5, 4.5, 4, lamps, { reach: 9 });
    }, { shadow: null });
  }
  for (let i = 1; i < t.w - 1; i++) t.set(i, base - 2, C[5]).set(i, base - 1, C[mod(i + 3, 11) === 0 ? 3 : 4]).set(i, base, C[2]);
  return { base: sill, top };
}
/**
 * A solid flight of stairs up the front of a wall: from its foot at (x, base) it runs `w` pixels to the right (`flip`: to the
 * left) and climbs `h`, with a handrail: up to a roof terrace, a fire door, a house over a shop.
 */
export function flight(t, x, base, w, h, { n = round(h / 4), m = M.cream, tread = M.stone, railing = M.iron, deep = 3, high = 10, flip = false } = {}) {
  return add(t, x, base - h - deep - high - 1, w, h + deep + high + 2, (s) => {
    const T = tonesOf(tread);
    const foot = s.h - 1;
    const up = (i) => round((floor((i * n) / w + 1) * h) / n);
    const at = (i) => (flip ? w - 1 - i : i);
    model(s, 0, 0, w, s.h, (px, py) => {
      const i = at(floor(px));
      return i < 0 || i >= w || py < foot + 1 - up(i) ? null : [i > w - 3 && !flip ? 0.7 : i > w - 3 ? -0.4 : 0.05, 0.05, px, foot + 1 - py];
    }, m, { bounce: false });
    for (let i = 0; i < w; i++) {
      const rise_ = up(i);
      const first = i === 0 || up(i - 1) !== rise_;
      const c = s.get(at(i), foot - rise_ + 1);
      if (c) s.set(at(i), foot - rise_ + 1, shade(c));
      for (let k = 0; k < deep; k++) s.set(at(i), foot - rise_ - k, first ? T[flip ? 1 : 4] : T[k === 0 ? 2 : k === deep - 1 ? 4 : 3]);
    }
    if (railing) {
      const R = tonesOf(railing);
      const step = max(4, round(w / n));
      for (let i = 1; i < w; i++) {
        const y = foot - round((i * h) / w) - deep - high + 1;
        if (i % step === 2) s.vline(at(i), y, foot - up(i) - deep + 1 - y, R[2]);
        s.set(at(i), y, R[4]).set(at(i), y + 1, R[2]);
      }
    }
  }, { shadow: [2, 0] });
}
/** A flight of steps up to a door, each one wider than the one above: `n` of them, `w` the width of the top one. They end on row `base`. */
export function steps(t, { mid = t.mid, base = t.foot, w = 26, n = 3, tall = 4, out = 2, m = M.stone } = {}) {
  const C = tonesOf(m);
  for (let k = 0; k < n; k++) {
    const ww = w + k * out * 2;
    const x = round(mid - ww / 2);
    const y = base - (n - k) * tall + 1;
    t.rect(x, y, ww, tall, C[2]).rect(x, y, ww, max(1, tall - 2), C[4]).hline(x, y + tall - 1, ww, C[1]).hline(x + 1, y, ww - 2, C[4]);
    t.vline(x + ww - 1, y, tall, C[1]).vline(x, y + 1, tall - 1, C[3]);
  }
  return t;
}
/** A mat, a rug or a red carpet lying on the last rows before the door. */
export function mat(t, { mid = t.mid, base = t.foot, w = 20, h = 3, m = M.berry, fringe = null } = {}) {
  const C = tonesOf(m);
  const x = round(mid - w / 2);
  t.rect(x, base - h + 1, w, h, C[2]).hline(x, base - h + 1, w, C[3]).hline(x, base, w, C[1]);
  if (fringe) t.vline(x, base - h + 1, h, tonesOf(fringe)[3]).vline(x + w - 1, base - h + 1, h, tonesOf(fringe)[2]);
  return t;
}
/** Brass posts with a velvet rope slung between them: `xs` are the posts' places, standing on row `base`. */
export function ropes(t, xs, base, { h = 14, m = M.berry, brass = M.gold } = {}) {
  for (let n = 0; n + 1 < xs.length; n++) pipe(t, [[xs[n], base - h + 4], [(xs[n] + xs[n + 1]) / 2, base - h + 10], [xs[n + 1], base - h + 4]], 1.3, m);
  for (const x of xs)
    add(t, x - 4, base - h - 2, 9, h + 4, (s) => {
      lathe(s, 4.5, h, [[0, 1.5], [1, 3], [2, 3.2]], brass);
      s.rect(4, 4, 2, h - 3, tonesOf(brass)[2]).vline(4, 4, h - 3, tonesOf(brass)[4]);
      ball(s, 4.8, 2.6, 2.2, brass, { shine: false });
    }, { shadow: [2, 0] });
  return t;
}
/** A round column with its capital and its foot, `h` tall: fluted if `flutes`. (cx, base) is the middle of its foot. */
export function column(t, cx, base, h, { r = 4, m = M.cream, flutes = true } = {}) {
  return add(t, floor(cx - r - 3), base - h - 3, r * 2 + 6, h + 6, (s) => {
    const x = r + 3;
    const stuff = flutes ? grained(m, (u, v, k) => (mod(floor(u + 60), 3) === 0 ? k - 1 : k)) : m;
    block(s, round(x - r - 2), h - 2, round(r * 2 + 4), 2, 3, m, { r: 0 });
    lathe(s, x, h - 3, [[0, r + 0.8], [1, r + 1]], m);
    lathe(s, x, 5, [[0, r * 0.86], [h * 0.5, r * 0.96], [h - 9, r]], stuff);
    block(s, round(x - r - 2), 0, round(r * 2 + 4), 2, 3, m, { r: 0 });
    lathe(s, x, 4, [[0, r + 1], [2, r * 0.9]], m);
  }, { shadow: [2, 0] });
}
/** A porch: a little roof of any material on two posts, in front of a door, and the shade it drops. kind: "barrel" or "pillow". */
export function porch(t, { mid = t.mid, base = t.foot, w = 38, top = 48, h = 13, m = M.pink, post = M.cream, kind = "barrel" } = {}) {
  oneOf("kind of porch", ["barrel", "pillow"], kind);
  const x = round(mid - w / 2);
  const y = base - top;
  for (const px of [x + 3, x + w - 6]) {
    const C = tonesOf(post);
    t.rect(px, y + h - 3, 3, top - h + 4, C[3]).vline(px + 2, y + h - 3, top - h + 4, C[1]).vline(px, y + h - 3, top - h + 4, C[4]).rect(px - 1, base - 2, 5, 3, C[2]).hline(px - 1, base - 2, 5, C[4]);
  }
  const roof = kind === "pillow" ? pillow(t, { x, y, w, h, m, bow: 2 }) : barrel(t, { x, y, w, h, m, bow: 2, r: 6 });
  under(t, x + 2, w - 3, roof.eave, 4, { deep: 2 });
  return roof;
}
/** A balcony: a slab that comes `d` pixels out of the wall, a rail round it, its shadow below. (x, y) is the slab's back left corner. */
export function balcony(t, x, y, w, { d = 5, m = M.cream, railing = M.coal, h = 9 } = {}) {
  block(t, x, y, w, d, 3, m, { r: 1, lid: darker(m) });
  under(t, x + 2, w - 1, y + d + 3, 5, { deep: 2 });
  return rail(t, x, w, y + d + 1, { h, m: railing, every: 4 });
}
/** A round thing with a hole in it, facing us: a lifebuoy, a tyre, a wreath, a doughnut. Grain: u runs round it in degrees. */
export function hoop(t, cx, cy, R, r, m) {
  return model(t, cx - R - r, cy - R - r, (R + r) * 2, (R + r) * 2, (x, y) => {
    const dx = x - cx;
    const dy = y - cy;
    const d = sqrt(dx * dx + dy * dy) || 1;
    const k = (d - R) / r;
    return abs(k) > 1 ? null : [(dx / d) * k, (dy / d) * k, turn(dx, dy), k * r];
  }, m);
}

// =====================================================================================================================
// 12. Shapes to press out of clay
// =====================================================================================================================

/** A heart, `w` by `h`, for clay(): clay(t, x, y, heart(20, 18), M.pink, { w: 20, h: 18, puff: 7 }). */
export const heart = (w, h) => (i, j) => {
  const x = ((i - w / 2) / (w / 2)) * 1.15;
  const y = 1.24 - (j / h) * 2.25;
  const a = x * x + y * y - 1;
  return a * a * a - x * x * y * y * y <= 0;
};
/** Inside a list of corners? Any flat shape with straight sides: an arrow, a bolt, a letter, a fin. */
export const polygon = (points) => (x, y) => {
  let on = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [ax, ay] = points[i];
    const [bx, by] = points[j];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) on = !on;
  }
  return on;
};
/**
 * The outline of a heart, `w` by `h`, its top left at (x, y), as a path: neon(b, heartLine(30, 8, 24, 20), "pink", { closed: true }),
 * or the same for bulbs().
 */
export const heartLine = (x, y, w, h) =>
  Array.from({ length: 36 }, (_, i) => {
    const s = isin(i * 10) / 1024;
    const c = (k) => icos(i * 10 * k) / 1024;
    return [x + (w / 2) * (1 + s * s * s), y + (h * (12 - 13 * c(1) + 5 * c(2) + 2 * c(3) + c(4))) / 29];
  });
/** A star with `n` points in a box `2 * r` wide; `fat` is how far its waist is from the middle. */
export const star = (r, { n = 5, fat = 0.5 } = {}) =>
  polygon(Array.from({ length: n * 2 }, (_, i) => {
    const d = round((i * 180) / n) % 360;
    const k = i % 2 ? r * fat : r;
    return [r + (k * isin(d)) / 1024, r - (k * icos(d)) / 1024];
  }));

// =====================================================================================================================
// 13. Behind the glass: draw these on the stage a window or a doorway hands you
// =====================================================================================================================

/** A filled box on a stage in two colours: [by day, at night]. */
export function both(s, x, y, w, h, [day, night]) {
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) s.set(x + i, y + j, day).glow(x + i, y + j, night);
  return s;
}
const FOLK = named("pose", {
  back: ["..hhhh...", ".hhhhhh..", ".hhhhhh..", ".hhhhhh..", "..hhhh...", "..ccccc..", ".ccccccc.", "ccccccccc", "cccccccc.", "cccccccc.", ".ccccccc.", ".ccccccc."],
  bun: ["...hh....", "..hhhh...", "...hh....", "..hhhh...", ".hhhhhh..", ".hhhhhh..", "..hhhh...", "...ff....", ".cccccc..", "cccccccc.", "cccccccc.", "cccccccc."],
  front: ["..hhhhh..", ".hhhhhhh.", ".hfffffh.", ".hfkfkfh.", "..fffff..", "...fff...", ".ccccccc.", "ccccccccc", "ccccccccc", "ccccccccc", "ccccccccc", "ccccccccc"],
  side: ["..hhhh...", ".hhhhhh..", ".hhhfff..", ".hhhfkf..", "..hhfff..", "...ff....", "..cccc...", ".cccccc..", ".cccccc..", ".cccccc..", ".cccccc..", ".cccccc.."],
  sing: ["..hhhh...", ".hhhhhh..", ".hhfff...", ".hhfkf.k.", "..hfff.k.", "...ff.ff.", ".cccccf..", "ccccccc..", "cccccc...", "cccccc...", "cccccc...", "cccccc..."],
  arms: ["f.......f", "f..hhh..f", "ff.hhh.ff", ".fhhhhhf.", ".c.hhh.c.", ".ccfffcc.", "..ccccc..", "..ccccc..", "..ccccc..", "..ccccc..", "..ccccc..", "..ccccc.."],
  hat: ["..ttttt..", "..ttttt..", "..ccccc..", "ttttttttt", ".hhhhhhh.", ".hhhhhhh.", "..hhhhh..", "..ccccc..", ".ccccccc.", "ccccccccc", "ccccccccc", "ccccccccc"],
  couple: ["...ggg..hhh..", "..ggggg.hhhh.", "..gggff.ffhhh", "..gggff.ffhh.", "...gff...ff..", "....f....cc..", "f.jjjjj.cccc.", "fjjjjjjjfcccc", ".jjjjjjffcccc", "..jjjjjcccccc", "..jjjjj.ccccc", "..jjjjj.ccccc"],
  stand: [
    "....hhhhh....", "...hhhhhhh...", "...hhhhhhh...", "...hfffffh...", "...hfkfkfh...", "...hfffffh...", "....fffff....", "....fffff....", ".....fff.....",
    "...ccccccc...", ".ccccccccccc.", "ccccccccccccc", "ccccccccccccc", "cc.ccccccc.cc", "cc.ccccccc.cc", "cc.ccccccc.cc", "cc..ccccc.cc.", ".f..ccccccf..", ".f..jjjjjj...",
    "....jjjjj....", "...jjjjjjj...", "...jjj.jjj...", "...jjj.jjj...", "...jjj.jjj...", "...jjj.jjj...", "...jjj.jjj...", "...jjj.jjj...", "...jjj.jjj...", "...jjj.jjj...", "...ttt.ttt...", "..tttt.tttt..",
  ],
  waltz: [
    "....ggg...hhh....", "...ggggg.hhhhh...", "...gggff.ffhhhh..", "...gggff.ffhhh...", "....gff...ff.....", ".....f....f......", "f..jjjjj.cccc....", "ffjjjjjjjfccccf..", ".jjjjjjjffcccff..",
    "..jjjjjjccccf....", "...jjjjj.cccc....", "...jjjjj.cccc....", "...jjjjj.ccccc...", "...jjjjjccccccc..", "...jj.jjcccccccc.", "...jj.jccccccccc.", "..jjj.cccccccccc.", "..jj..cccccccccc.", "..jj..cccccccccc.",
    "..jj...ccccccccc.", ".jjj....f...f....",
  ],
});
/**
 * Somebody seen through a window, 9 wide, 12 down to the chest. pose: "back", "bun", "hat" (from behind), "front", "side",
 * "sing" (at a microphone), "arms" (dancing) or "couple" (13 wide: two of them, `suit` and `coat`). From head to foot:
 * "stand" (13 by 31), for a doorway, and "waltz" (17 by 21), for a tall window. By day in their own colours; at night a
 * shadow with a bright edge, or (`lit: true`) themselves in the light of the room. (x, y) is the top left.
 */
export function someone(s, x, y, { pose = "back", hair = M.oak, coat = M.pink, suit = M.plum, skin = P.s5, flip = false, lit = false, shadow = P.plum1, edge: bright = "#ffb964" } = {}) {
  const H = tonesOf(hair);
  const C = tonesOf(coat);
  const J = tonesOf(suit);
  const rows = FOLK[pose];
  const night = (c) => (lit ? c : shadow);
  s.stamp(x, y, rows, {
    h: [H[2], night(H[2])], c: [C[2], night(C[2])], f: [skin, night(skin)], k: [P.ink, lit ? P.ink : shadow],
    t: [C[1], night(C[1])], g: [P.s1, night(P.s1)], j: [J[2], night(J[2])],
  }, { flip });
  // the light is up and to the left: a streak on the hair, a line down the shoulder
  for (let j = 0; j < rows.length; j++) {
    const row = flip ? [...rows[j]].reverse().join("") : rows[j];
    const i = row.search(/[hc]/);
    if (i < 0 || (j > 3 && j < 6) || j > 8) continue;
    const L = row[i] === "h" ? H : C;
    s.set(x + i, y + j, L[3]).glow(x + i, y + j, lit ? L[3] : bright);
  }
  return s;
}
// What is on an arcade machine's screen: something that comes at you, something that falls, a maze, a little ship.
const GAMES = [
  ["......", ".w..w.", "wwwwww", "w.ww.w", "......"],
  ["..ww..", "......", "w....w", "ww.www", "wwwwww"],
  ["wwwwww", "w....w", "w.ww.w", "w..w..", "wwww.w"],
  ["w...w.", "...w..", ".w....", "...w..", "..www."],
];
/** An old arcade machine, 9 by 21, for a window or a wall: a lit header, a screen with game number `game` on it, a stick and buttons. `dead`: it has gone, and shows a white line. */
export function cabinet(t, x, y, { m = M.aqua, light = "cyan", game = 0, dead = false } = {}) {
  const C = tonesOf(m);
  const L = LIGHT[known(light)];
  t.rect(x, y + 2, 9, 19, C[2]).vline(x, y + 3, 18, C[3]).vline(x + 8, y + 3, 18, C[1]).hline(x + 1, y, 7, C[4]).hline(x, y + 1, 9, C[3]);
  both(t, x + 1, y + 2, 7, 1, dead ? [C[1], C[1]] : [P.sand3, L.hot]);
  t.rect(x + 1, y + 4, 7, 7, P.plum1);
  for (let j = 0; j < 5; j++)
    for (let i = 0; i < 6; i++) {
      const on = GAMES[game % GAMES.length][j][i] === "w";
      t.set(x + 1 + i + (i > 2 ? 1 : 0), y + 5 + j, dead ? P.plum1 : on ? P.white : GLASS[light][0]);
      if (i === 2) t.set(x + 4, y + 5 + j, dead ? P.plum1 : GLASS[light][0]);
      if (!dead) for (const px of i === 2 ? [x + 3, x + 4] : [x + 1 + i + (i > 2 ? 1 : 0)]) t.beam(px, y + 5 + j, on && px !== x + 4 ? P.white : L.core, light, j === 4 ? 3 : 0);
    }
  if (dead) both(t, x + 2, y + 7, 5, 1, [P.slate4, P.slate4]);
  t.hline(x, y + 11, 9, P.slate4).hline(x, y + 12, 9, P.slate2);
  t.rect(x + 1, y + 10, 2, 2, P.pink).rect(x + 6, y + 11, 2, 1, P.yellow);
  t.rect(x + 3, y + 15, 3, 4, P.plum1);
  both(t, x + 4, y + 16, 1, 1, dead ? [P.plum2, P.plum2] : [P.orange, LIGHT.amber.core]);
  return t;
}
/** Curtains at both sides of a window, held back, with a swag along the top. */
export function curtains(s, m = M.berry, { open = 0.6, swag = true } = {}) {
  const C = tonesOf(m);
  for (let j = 0; j < s.h; j++) {
    const k = j / s.h;
    const w = (s.w / 2) * (1 - open * (k < 0.6 ? 0.55 + k * 0.75 : 1 - (k - 0.6) * 0.5));
    for (let i = 0; i < w; i++) {
      const c = C[i % 4 === 0 ? 3 : i % 4 === 3 ? 1 : 2];
      s.set(i, j, c).glow(i, j, litBy(c, "window", 1)).set(s.w - 1 - i, j, c).glow(s.w - 1 - i, j, litBy(c, "window", 1));
    }
  }
  if (swag)
    for (let i = 0; i < s.w; i++) {
      const f = (i % 8) / 8;
      const h = 2 + round(4 * f * (1 - f) * 2);
      for (let j = 0; j < h; j++) s.set(i, j, C[j === h - 1 ? 1 : j ? 2 : 3]).glow(i, j, litBy(C[j === h - 1 ? 1 : 2], "window", 1));
    }
  return s;
}
/** A lamp hanging in a room, and the bright patch it makes. (x, y) is the top of its cord. */
export function pendant(s, x, y = 0, { drop = 2, m = M.pink } = {}) {
  const C = tonesOf(m);
  for (let j = 0; j < 5; j++) for (let i = -2 - j; i <= 2 + j; i++) if (x + i >= 0 && x + i < s.w && s.solid(x + i, y + drop + 3 + j)) s.glow(x + i, y + drop + 3 + j, LIGHT.window.hot);
  both(s, x, y, 1, drop, [P.s1, P.s2]);
  return s.stamp(x - 2, y + drop, [".ppp.", "pqqqp", "yyyyy"], { p: [C[2], C[1]], q: [C[3], C[2]], y: [P.sand3, P.white] });
}
/** Bottles on a shelf, `w` wide, standing on row `base`: tall, round and squat, all colours. */
export function bottles(t, x, base, w, { salt = 1 } = {}) {
  const KINDS = [[".b.", ".b.", "abb", "abb", "awb", "abb", "abb"], [".b.", ".b.", ".b.", "abb", "awb", "abb"], [".b.", "abb", "awb", "abb"], ["ccc", "abb", "awb", "abb", "abb"]];
  const MATS = [M.green, M.orange, M.aqua, M.berry, M.gold, M.violet, M.mint];
  for (let i = 0, n = 0; i + 3 <= w; i += 4, n++) {
    const C = tonesOf(MATS[floor(dice(n, 1, salt) * MATS.length)]);
    const rows = KINDS[floor(dice(n, 2, salt) * KINDS.length)];
    t.stamp(x + i, base - rows.length + 1, rows, { a: C[3], b: C[2], w: P.cream, c: P.slate4 });
  }
  return t;
}
/** A candle and its flame; at night it lights its own corner. (x, base) is its foot. */
export const candle = (s, x, base, h = 5) =>
  s.vline(x, base - h + 1, h, P.cream).vline(x + 1, base - h + 1, h, P.stone2).set(x, base - h, P.orange).set(x, base - h - 1, P.yellow)
    .beam(x, base - h, LIGHT.amber.core, "amber", 5).beam(x, base - h - 1, P.white, "amber", 5);

/** The walls of a room: dim and cool by day, darker under the ceiling; at night brightest where the lamp hangs, warm by the floor. */
const walls = (s, light, [ceiling, wall_, floor_ = wall_]) => {
  const L = LIGHT[known(light)];
  const [a, b] = [max(2, round(s.h * 0.3)), max(1, round(s.h * 0.2))];
  both(s, 0, 0, s.w, a, [ceiling, L.hot]);
  both(s, 0, a, s.w, s.h - a - b, [wall_, L.core]);
  return both(s, 0, s.h - b, s.w, b, [floor_, litBy(P.s7, light, 1)]);
};
const JARS = [M.pink, M.aqua, M.cream, M.terra, M.violet, M.yellow];
/**
 * Rooms ready to hang behind a window: pane(b, { ..., inside: ROOMS.bar() }). Each takes its own few options, fills
 * whatever size it is given, and gets its night with it; where one has a `light`, give the pane the same.
 */
export const ROOMS = named("room", {
  /** Curtains and a lamp, and somebody in if you give them a pose. `sill`: "cat" or "plant" in the window. */
  home: ({ m = M.pink, who = null, coat = M.sea, sill = null, light = "window" } = {}) => (s) => {
    walls(s, light, [P.navy, P.sea1]);
    pendant(s, (s.w >> 1) + (who ? 3 : 0), 0, { drop: 1, m });
    if (who) someone(s, (s.w >> 1) - 6, s.h - 11, { pose: who, coat });
    curtains(s, m, { open: 0.7, swag: false });
    const c = s.w >> 1;
    if (sill === "cat") s.stamp(c - 3, s.h - 8, ["o.o....", "ooo....", "ooo....", ".ooo...", ".oooo.o", ".oooo.o", ".ooooo.", ".ooooo."], { o: [P.slate1, P.plum1] });
    if (sill === "plant") s.stamp(c - 3, s.h - 8, ["..ll..", "l.ll.l", "ll.lll", ".llll.", "..ll..", ".tttt.", ".pppp.", "..pp.."], { l: [P.leaf3, P.leaf1], t: [P.terra3, P.terra2], p: [P.terra2, P.terra1] });
  },
  /** Just light of some colour: behind a shutter, a curtain, a frosted pane. `who` stands in it: in a doorway, from head to foot, `at` a share of its width. */
  plain: ({ light = "window", who = null, at = 0.5, coat = M.sea, hair = M.oak } = {}) => (s) => {
    walls(s, light, [P.ink, P.plum1]);
    if (!who) return;
    const tall = s.h > 30; // a doorway: whoever is in it is as big as the people in the street
    someone(s, round(s.w * at) - (tall ? 6 : 4), s.h - (tall ? 33 : 12), { pose: tall ? "stand" : who, coat, hair, edge: LIGHT[light].core });
  },
  /** A counter with people on stools, their backs to us, and somebody behind it. `who` and `staff` are options of someone() with `at`, a share of the width. */
  bar: ({ light = "window", who = [{ at: 0.04 }, { at: 0.58, pose: "bun", coat: M.aqua, hair: M.gold }], staff = { at: 0.32, pose: "front", coat: M.cream }, m = M.terra, stools = M.pink } = {}) => (s) => {
    walls(s, light, [P.sea1, P.sea2]);
    const top = s.h - round(s.h * 0.4);
    for (let x = 5; x < s.w - 2; x += 11) pendant(s, x, 0, { drop: 1, m: stools });
    if (staff) someone(s, round(s.w * staff.at), top - 8, staff);
    const C = tonesOf(m);
    both(s, 0, top, s.w, 1, [P.white, P.white]);
    both(s, 0, top + 1, s.w, 1, [P.stone3, P.sand2]);
    both(s, 0, top + 2, s.w, s.h - top - 2, [C[1], C[1]]);
    both(s, 0, top + 4, s.w, 1, [C[2], C[2]]);
    for (const one of who) {
      const x = round(s.w * one.at);
      someone(s, x, top - 7, one);
      s.stamp(x + 1, top + 4, ["ppppppp", ".bbbbb.", "...k...", "...k..."], { p: [tonesOf(stools)[2], P.berry], b: [tonesOf(stools)[1], P.wine], k: [P.slate4, P.slate1] });
    }
  },
  /** A washing machine's drum, for a round pane: `turning` has somebody's whole wardrobe in it. */
  drum: ({ turning = true, mats = [M.pink, M.aqua, M.yellow] } = {}) => (s) => {
    const [cx, cy, r] = [s.w / 2, s.h / 2, min(s.w, s.h) / 2];
    for (let y = 0; y < s.h; y++)
      for (let x = 0; x < s.w; x++) {
        const [dx, dy] = [x + 0.5 - cx, y + 0.5 - cy];
        const d = sqrt(dx * dx + dy * dy) / r;
        let c = d > 0.86 ? [P.slate3, P.slate4] : [P.navy, P.sea3];
        if (turning && d < 0.8) {
          // three arms of cloth going round, and the window's own light in the suds between them
          const k = mod(turn(dx, dy) + d * 110, 360) / 120;
          const C = tonesOf(mats[floor(k) % mats.length]);
          const e = k - floor(k);
          if (e < 0.74) c = [C[e < 0.2 ? 3 : 2], C[e < 0.2 ? 4 : 3]];
          else c = [P.sea2, P.sea4];
        }
        both(s, x, y, 1, 1, c);
      }
  },
  /** Shelves of jars, or of whatever `draw(stage, x, y, n)` stands at x on row y: pots, boots, cakes, trophies. `every`: how far apart. */
  shelves: ({ rows = 2, every = 6, draw = null, light = "window" } = {}) => (s) => {
    walls(s, light, [P.s0, P.s1]);
    const deep = floor(s.h / rows);
    for (let r = 0; r < rows; r++) {
      const y = deep * (r + 1) + (s.h - deep * rows) - 1;
      for (let x = 1, n = r * 5; x + 4 < s.w; x += every, n++) {
        if (draw) {
          draw(s, x, y - 1, n);
          continue;
        }
        const C = tonesOf(JARS[n % JARS.length]);
        both(s, x, y - 4, 4, 4, [C[2], C[2]]);
        both(s, x, y - 4, 1, 4, [C[4], C[4]]);
        both(s, x + 1, y - 5, 2, 1, [P.cream, P.white]);
      }
      both(s, 0, y, s.w, 1, [P.s3, P.s2]);
    }
  },
  /** A crowd against the light in two ranks, the far one half lost in it; here and there somebody has their arms in the air. By day: shapes in the dark. */
  crowd: ({ light = "pink", salt = 1 } = {}) => (s) => {
    walls(s, light, [P.ink, P.plum1]);
    const L = LIGHT[light];
    const rank = (from, y, gap, kinds, coat, how) => {
      for (let x = from, n = 0; x < s.w; x += gap, n++) someone(s, x, y + floor(dice(n, salt, 31) * 3), { pose: kinds[floor(dice(n, salt, 32) * kinds.length)], hair: coat, coat, skin: tonesOf(coat)[2], flip: n % 2 === 1, ...how });
    };
    rank(-6, s.h - 13, 10, ["arms", "back", "arms", "hat"], M.mauve, { shadow: litBy(P.plum3, light, 1), edge: litBy(P.plum3, light, 1) });
    rank(-2, s.h - 8, 10, ["back", "bun", "back", "hat"], M.plum, { edge: L.core });
  },
  /** A ballroom: a chandelier, and couples turning under it. */
  dance: ({ light = "window" } = {}) => (s) => {
    walls(s, light, [P.plum2, P.plum3, P.s4]);
    const c = s.w >> 1;
    s.stamp(c - 4, 0, ["....k....", ".y..k..y.", ".yy.y.yy.", "yyyyyyyyy", ".wywywyw.", "...www..."], { k: [P.slate2, P.s3], y: [P.honey, LIGHT.window.hot], w: [P.white, P.white] });
    const tall = s.h > 25; // there is room for their feet
    const many = max(1, floor(s.w / (tall ? 18 : 15)));
    const COATS = [M.pink, M.yellow, M.aqua];
    for (let n = 0; n < many; n++) someone(s, round((s.w * (n + 0.5)) / many) - (tall ? 8 : 6), s.h - (tall ? 23 : 12) - (n % 2), { pose: tall ? "waltz" : "couple", coat: COATS[n % 3], hair: [M.gold, M.oak, M.terra][n % 3], flip: n % 2 === 1, edge: LIGHT[light].core });
  },
  /** A table for two by candlelight. In a narrow window only the first of them shows: somebody is late. */
  dinner: ({ who = [{ pose: "bun", coat: M.pink }, { pose: "side", coat: M.sea, flip: true }], cloth = M.cream } = {}) => (s) => {
    walls(s, "amber", [P.ink, P.plum1]);
    const C = tonesOf(cloth);
    const top = s.h - max(4, round(s.h * 0.28));
    const alone = s.w <= 18;
    const c = alone ? s.w - 4 : s.w >> 1;
    if (who[0]) someone(s, alone ? 0 : max(0, c - 13), top - 8, who[0]);
    if (who[1] && !alone) someone(s, min(s.w - 9, c + 5), top - 8, who[1]);
    both(s, c - 6, top, 13, s.h - top, [C[2], C[2]]);
    both(s, c - 6, top, 13, 1, [C[4], P.white]);
    candle(s, c, top - 1, 4);
  },
  /** Big leaves pressed against the panes. */
  plants: ({ m = M.leaf, salt = 1, light = "window" } = {}) => (s) => {
    const C = tonesOf(m);
    both(s, 0, 0, s.w, s.h, [C[1], LIGHT[known(light)].core]);
    both(s, 0, round(s.h * 0.5), s.w, s.h, [C[1], litBy(P.leaf4, light, 0)]);
    const n = max(3, round((s.w * s.h) / 46));
    for (let k = 0; k < n; k++) {
      const long = 9 + dice(k, salt, 34) * 6;
      const wide = 5 + dice(k, salt, 35) * 3;
      const tip = (dice(k, salt, 36) - 0.5) * 1.1; // which way it bends
      const foot = s.h + 2 - (1 - k / n) * s.h * 0.6;
      const x = mod(k * 0.618, 1) * s.w;
      const tone = k % 3 === 0 ? 4 : 3;
      for (let j = 0; j < long; j++) {
        const q = j / long;
        const half = wide * q * (1 - q) * 2;
        const mid = x + tip * j * q;
        for (let i = round(mid - half); i <= mid + half; i++) {
          const rib = round(mid) === i;
          both(s, i, round(foot - j), 1, 1, [C[rib ? tone + 1 : i < mid ? tone : tone - 1], C[rib ? 1 : i < mid ? tone - 1 : tone - 2]]);
        }
      }
    }
  },
  /** Shelves of books from floor to ceiling. */
  books: ({ rows = 2, salt = 1, light = "window" } = {}) => (s) => {
    both(s, 0, 0, s.w, s.h, [P.s0, LIGHT[known(light)].core]);
    const deep = floor(s.h / rows);
    for (let r = 0; r < rows; r++) {
      const y = deep * (r + 1) + (s.h - deep * rows) - 1;
      books(s, 0, y - deep + 2, s.w, deep - 2, { salt: salt + r * 3 });
      both(s, 0, y, s.w, 1, [P.s3, P.s2]);
    }
  },
  /** One coloured light and somebody singing their heart out. */
  booth: ({ light = "pink", pose = "sing", coat = M.plum } = {}) => (s) => {
    walls(s, light, [P.ink, P.plum1, P.plum2]);
    both(s, 1, 1, 3, 3, [P.plum3, P.white]);
    someone(s, (s.w >> 1) - 4, s.h - 12, { pose, coat, edge: LIGHT[light].core });
    for (const [x, y] of [[s.w - 5, 2], [s.w - 3, 7]]) s.stamp(x, y, [".nn", ".n.", "nn."], { n: [P.plum4, P.white] });
  },
  /** A kitchen: jars on a shelf, pans hung under it, a pot on the go and (unless `cook` is false) somebody in a tall white hat. */
  kitchen: ({ cook = true, m = M.pink } = {}) => (s) => {
    walls(s, "window", [P.sea1, P.sea2]);
    const shelf = max(4, round(s.h * 0.26));
    for (let x = 1, n = 0; x < s.w - 3; x += 5, n++) {
      const C = tonesOf(JARS[(n + 2) % JARS.length]);
      both(s, x, shelf - 3, 3, 3, [C[3], C[3]]);
      both(s, x + 2, shelf - 3, 1, 3, [C[2], C[2]]);
    }
    both(s, 0, shelf, s.w, 1, [P.s4, P.s2]);
    const top = s.h - max(3, round(s.h * 0.22));
    const l = max(7, min(13, round(s.w * 0.4)));
    const c = round(s.w * (cook ? 0.7 : 0.5));
    if (s.h > 16) for (let x = c - 4, n = 0; x < s.w - 2; x += 6, n++) s.stamp(x, shelf + 1, n % 2 ? [".k.", ".k.", "kkk", "kkk"] : [".k.", "kkk", "kkk"], { k: [P.slate1, P.s3] });
    if (cook) s.stamp(max(0, round(s.w * 0.24) - 4), top - 14, ["..wwwww..", ".wwwwwww.", ".wwwwwwc.", "..wwwww..", "..cccccc.", "..fffff..", "..fkfkf..", "..fffff..", "...fff...", ".wwpppww.", "wwwwpwwww", "wwwwwwwww", "wwwwwwwww", "wwwwwwwww"], { w: [P.white, P.white], c: [P.stone2, P.sand2], f: [P.s4, P.s4], k: [P.ink, P.ink], p: [P.pink, P.pink] });
    both(s, 0, top, s.w, s.h - top, [P.slate2, P.terra2]);
    both(s, 0, top, s.w, 1, [P.white, P.white]);
    const C = tonesOf(m);
    const x = c - (l >> 1);
    both(s, x, top - 6, l, 6, [C[2], C[2]]);
    both(s, x, top - 6, 2, 6, [C[4], C[4]]);
    both(s, x + l - 2, top - 6, 2, 6, [C[1], C[1]]);
    both(s, x - 1, top - 6, l + 2, 1, [C[4], P.white]);
    s.stamp(c - 2, top - 10, ["..w..", ".w..w", ".w.w.", "..w.w"], { w: [P.white, P.white] }); // it is nearly done
  },
});
