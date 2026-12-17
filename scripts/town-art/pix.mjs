/**
 * pix: a tiny pixel-art drawing kit for code-drawn sprites. Plain ESM, no dependencies beyond node:zlib/node:fs for
 * writing PNGs (the drawing core itself is pure and runs anywhere).
 *
 * Everything is hard-edged: a pixel is either set or not (alpha 255 or 0), except where a shadow or glass asks for a
 * see-through colour ("#rrggbbaa"), which is blended over what is there. Colours are CSS hex strings.
 *
 *   const p = new Pix(16, 16);
 *   p.rect(0, 0, 16, 16, "#58a653").stamp(4, 4, ["..#..", ".###.", "..#.."], { "#": "#fff", ".": null });
 *   p.outline("#2b1d3a"); p.scale(8).save("out.png");
 */
import { deflateSync, inflateSync } from "node:zlib";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

const cache = new Map();
/** "#rgb", "#rrggbb" or "#rrggbbaa" to [r, g, b, a]. null/undefined/"" is "no colour" (skip). */
export function rgba(c) {
  if (c == null || c === "") return null;
  if (Array.isArray(c)) return c.length === 4 ? c : [c[0], c[1], c[2], 255];
  let v = cache.get(c);
  if (v) return v;
  let h = String(c).replace("#", "");
  if (h.length === 3) h = h.split("").map((x) => x + x).join("");
  if (!/^(?:[0-9a-f]{6}|[0-9a-f]{8})$/i.test(h)) throw new Error(`pix: bad colour ${c}`);
  v = [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), h.length === 8 ? parseInt(h.slice(6, 8), 16) : 255];
  cache.set(c, v);
  return v;
}
export const hex = ([r, g, b, a = 255]) => "#" + [r, g, b].map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, "0")).join("") + (a < 255 ? Math.round(a).toString(16).padStart(2, "0") : "");

/** Mix two colours (t = 0 gives a, 1 gives b). */
export function mix(a, b, t) {
  const A = rgba(a);
  const B = rgba(b);
  return hex([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t]);
}
/** HSL (h 0-360, s and l 0-100) to hex. */
export function hsl(h, s, l) {
  s /= 100;
  l /= 100;
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return hex([f(0) * 255, f(8) * 255, f(4) * 255]);
}
export function toHsl(c) {
  const [r, g, b] = rgba(c).map((x) => x / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  let h = 0;
  let s = 0;
  if (d) {
    s = d / (1 - Math.abs(2 * l - 1));
    h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h = (h * 60 + 360) % 360;
  }
  return [h, s * 100, l * 100];
}
/**
 * A ramp of `n` shades around a base colour, dark to light, with the hue shifted the way pixel artists do it: shadows
 * lean toward `cool` (default: blue-violet, 260), highlights toward `warm` (default: yellow, 50). A starting point:
 * hand-pick the final colours where it matters.
 */
export function ramp(base, n = 4, { cool = 260, warm = 50, shift = 12, spread = 11, sat = 5, at = Math.floor((n - 1) / 2) } = {}) {
  const [h, s, l] = toHsl(base);
  const out = [];
  // The base colour itself sits at index `at` (for four shades: the second darkest).
  const mid = at;
  const toward = (from, to, amt) => {
    const d = ((to - from + 540) % 360) - 180;
    return (from + Math.sign(d) * Math.min(Math.abs(d), amt) + 360) % 360;
  };
  for (let i = 0; i < n; i++) {
    const t = i - mid;
    const hh = t < 0 ? toward(h, cool, -t * shift) : toward(h, warm, t * shift);
    out.push(hsl(hh, Math.max(0, Math.min(100, s + (t < 0 ? -t * sat : -t * sat * 0.5))), Math.max(2, Math.min(97, l + t * spread))));
  }
  return out;
}

// ---- Whole-number curves ----
// Art must come out the same on every machine, and Math.sin, Math.cos, Math.pow, ** and friends can differ in their
// last digit between processors, which is enough to flip one pixel. So curves are built from this fixed table.
const QUARTER = [0, 18, 36, 54, 71, 89, 107, 125, 143, 160, 178, 195, 213, 230, 248, 265, 282, 299, 316, 333, 350, 367, 384, 400, 416, 433, 449, 465, 481, 496, 512, 527, 543, 558, 573, 587, 602, 616, 630, 644, 658, 672, 685, 698, 711, 724, 737, 749, 761, 773, 784, 796, 807, 818, 828, 839, 849, 859, 868, 878, 887, 896, 904, 912, 920, 928, 935, 943, 949, 956, 962, 968, 974, 979, 984, 989, 994, 998, 1002, 1005, 1008, 1011, 1014, 1016, 1018, 1020, 1022, 1023, 1023, 1024, 1024];
/** The sine of a whole number of degrees (any size, negative too) as a whole number: 1024 times the sine. */
export function isin(deg) {
  let d = ((Math.round(deg) % 360) + 360) % 360;
  const sign = d >= 180 ? -1 : 1;
  d %= 180;
  return sign * QUARTER[d > 90 ? 180 - d : d];
}
/** The cosine of a whole number of degrees, 1024 times, as a whole number. */
export const icos = (deg) => isin(deg + 90);
/**
 * A wave as whole pixels: the offset (-amp..amp) at step `i` of a wave that repeats every `period` steps, starting at
 * `phase` degrees. For ripples, bunting, wavy edges, a bob.
 */
export function wave(i, period, amp, phase = 0) {
  const v = isin(Math.round((i * 360) / period) + phase) * amp;
  return v >= 0 ? Math.floor((v + 512) / 1024) : -Math.floor((-v + 512) / 1024);
}

/** A small seeded random number source (mulberry32): the same seed gives the same art every time. */
export function seeded(seed) {
  let a = 0;
  for (const ch of String(seed)) a = (Math.imul(a ^ ch.charCodeAt(0), 2654435761) + 0x9e3779b9) | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Pix {
  constructor(w, h, fill = null) {
    this.w = w | 0;
    this.h = h | 0;
    this.data = new Uint8ClampedArray(this.w * this.h * 4);
    if (fill) this.rect(0, 0, this.w, this.h, fill);
  }
  clone() {
    const p = new Pix(this.w, this.h);
    p.data.set(this.data);
    return p;
  }
  inside(x, y) {
    return x >= 0 && y >= 0 && x < this.w && y < this.h;
  }
  /** Set one pixel. A see-through colour is blended over what is there; null skips. */
  set(x, y, c) {
    x |= 0;
    y |= 0;
    const v = rgba(c);
    if (!v || !this.inside(x, y)) return this;
    const i = (y * this.w + x) * 4;
    const d = this.data;
    if (v[3] >= 255 || d[i + 3] === 0) {
      d[i] = v[0];
      d[i + 1] = v[1];
      d[i + 2] = v[2];
      d[i + 3] = v[3];
    } else {
      const a = v[3] / 255;
      d[i] = v[0] * a + d[i] * (1 - a);
      d[i + 1] = v[1] * a + d[i + 1] * (1 - a);
      d[i + 2] = v[2] * a + d[i + 2] * (1 - a);
      d[i + 3] = Math.max(d[i + 3], v[3]);
    }
    return this;
  }
  /** Erase one pixel. */
  clear(x, y) {
    if (this.inside(x | 0, y | 0)) this.data.fill(0, ((y | 0) * this.w + (x | 0)) * 4, ((y | 0) * this.w + (x | 0)) * 4 + 4);
    return this;
  }
  /** The colour at a pixel as "#rrggbb" (or "#rrggbbaa"), or null where nothing is drawn. */
  get(x, y) {
    if (!this.inside(x | 0, y | 0)) return null;
    const i = ((y | 0) * this.w + (x | 0)) * 4;
    return this.data[i + 3] === 0 ? null : hex([this.data[i], this.data[i + 1], this.data[i + 2], this.data[i + 3]]);
  }
  opaque(x, y) {
    return this.inside(x | 0, y | 0) && this.data[((y | 0) * this.w + (x | 0)) * 4 + 3] > 0;
  }
  rect(x, y, w, h, c) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c);
    return this;
  }
  /** A one-pixel border of a rectangle. */
  box(x, y, w, h, c) {
    this.rect(x, y, w, 1, c).rect(x, y + h - 1, w, 1, c);
    return this.rect(x, y, 1, h, c).rect(x + w - 1, y, 1, h, c);
  }
  hline(x, y, w, c) {
    return this.rect(x, y, w, 1, c);
  }
  vline(x, y, h, c) {
    return this.rect(x, y, 1, h, c);
  }
  line(x0, y0, x1, y1, c) {
    x0 |= 0;
    y0 |= 0;
    x1 |= 0;
    y1 |= 0;
    const dx = Math.abs(x1 - x0);
    const dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let e = dx + dy;
    for (;;) {
      this.set(x0, y0, c);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * e;
      if (e2 >= dy) {
        e += dy;
        x0 += sx;
      }
      if (e2 <= dx) {
        e += dx;
        y0 += sy;
      }
    }
    return this;
  }
  /** A filled ellipse inside the box x, y, w, h (so even sizes are symmetric). */
  ellipse(x, y, w, h, c) {
    const rx = w / 2;
    const ry = h / 2;
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const dx = (i + 0.5 - rx) / rx;
        const dy = (j + 0.5 - ry) / ry;
        if (dx * dx + dy * dy <= 1) this.set(x + i, y + j, c);
      }
    return this;
  }
  /** A rectangle with its corners cut by `r` pixels (r = 1 or 2 reads as rounded at this size). */
  round(x, y, w, h, r, c) {
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const cx = Math.min(i, w - 1 - i);
        const cy = Math.min(j, h - 1 - j);
        if (cx + cy >= r) this.set(x + i, y + j, c);
      }
    return this;
  }
  /** A filled polygon from [x, y] points (even-odd scanline). */
  poly(points, c) {
    const ys = points.map((p) => p[1]);
    for (let y = Math.floor(Math.min(...ys)); y <= Math.ceil(Math.max(...ys)); y++) {
      const xs = [];
      for (let i = 0; i < points.length; i++) {
        const [x0, y0] = points[i];
        const [x1, y1] = points[(i + 1) % points.length];
        if (y0 === y1) continue;
        const yy = y + 0.5;
        if (yy >= Math.min(y0, y1) && yy < Math.max(y0, y1)) xs.push(x0 + ((yy - y0) * (x1 - x0)) / (y1 - y0));
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.round(xs[k]); x < Math.round(xs[k + 1]); x++) this.set(x, y, c);
    }
    return this;
  }
  /**
   * Draw ASCII art: each character of each row is looked up in the legend (a colour, or null/missing for "leave").
   *   p.stamp(2, 3, ["..XX..", ".XooX."], { X: "#2b1d3a", o: "#f2c9a0" })
   */
  stamp(x, y, rows, legend, { flipX = false } = {}) {
    for (let j = 0; j < rows.length; j++) {
      const row = rows[j];
      for (let i = 0; i < row.length; i++) {
        const c = legend[row[flipX ? row.length - 1 - i : i]];
        if (c) this.set(x + i, y + j, c);
      }
    }
    return this;
  }
  /** Draw another picture onto this one (its empty pixels leave ours alone). */
  blit(src, dx = 0, dy = 0, { flipX = false, sx = 0, sy = 0, sw = src.w - sx, sh = src.h - sy } = {}) {
    for (let j = 0; j < sh; j++)
      for (let i = 0; i < sw; i++) {
        const px = flipX ? sx + sw - 1 - i : sx + i;
        // Past the source's own edge there is nothing to copy (without this the next row's pixels would come in).
        if (!src.inside(px, sy + j)) continue;
        const k = ((sy + j) * src.w + px) * 4;
        const a = src.data[k + 3];
        if (a) this.set(dx + i, dy + j, [src.data[k], src.data[k + 1], src.data[k + 2], a]);
      }
    return this;
  }
  /** Every drawn pixel through a function (x, y, "#rrggbb") that returns a new colour, null to erase, or undefined to keep. */
  map(fn) {
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++) {
        const c = this.get(x, y);
        if (c == null) continue;
        const n = fn(x, y, c);
        if (n === null) this.clear(x, y);
        else if (n !== undefined) {
          this.clear(x, y);
          this.set(x, y, n);
        }
      }
    return this;
  }
  /** Swap colours: { "#from": "#to", ... }. */
  recolour(table) {
    const t = new Map(Object.entries(table).map(([k, v]) => [hex(rgba(k)), v]));
    return this.map((x, y, c) => (t.has(c) ? t.get(c) : undefined));
  }
  /**
   * A one-pixel outline round everything drawn. `c` is a colour, or a function (x, y, neighbourColour) for a
   * "selective" outline that takes a darker shade of whatever it borders. `corners` also outlines diagonal gaps
   * (a heavier, rounder line).
   */
  outline(c, { corners = false } = {}) {
    const src = this.clone();
    const near = corners ? [[0, -1], [1, 0], [0, 1], [-1, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]] : [[0, -1], [1, 0], [0, 1], [-1, 0]];
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++) {
        if (src.opaque(x, y)) continue;
        for (const [dx, dy] of near) {
          if (src.opaque(x + dx, y + dy)) {
            this.set(x, y, typeof c === "function" ? c(x, y, src.get(x + dx, y + dy)) : c);
            break;
          }
        }
      }
    return this;
  }
  /** A flat drop shadow of everything drawn, offset by dx, dy, behind it. */
  shadow(dx, dy, c = "#00000040") {
    const src = this.clone();
    const out = new Pix(this.w, this.h);
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) if (src.opaque(x, y)) out.set(x + dx, y + dy, c);
    out.blit(src);
    this.data.set(out.data);
    return this;
  }
  /** Scatter single pixels of colour `c` over the box where `only` (a colour or a test) allows: texture, grain, sparkle. */
  speckle(x, y, w, h, c, density, rnd, only = null) {
    const ok = typeof only === "function" ? only : only ? (col) => col === hex(rgba(only)) : () => true;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (rnd() < density && ok(this.get(x + i, y + j))) this.set(x + i, y + j, c);
    return this;
  }
  /** A checker dither of colour `c` over the box (every other pixel), for a soft step between two flat tones. */
  dither(x, y, w, h, c, phase = 0) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if ((x + i + y + j + phase) % 2 === 0) this.set(x + i, y + j, c);
    return this;
  }
  flipX() {
    const out = new Pix(this.w, this.h);
    out.blit(this, 0, 0, { flipX: true });
    return out;
  }
  /** A copy of the box x, y, w, h. */
  crop(x, y, w, h) {
    const out = new Pix(w, h);
    out.blit(this, 0, 0, { sx: x, sy: y, sw: w, sh: h });
    return out;
  }
  /** The smallest box that holds everything drawn: { x, y, w, h }, or null when empty. */
  bounds() {
    let x0 = this.w;
    let y0 = this.h;
    let x1 = -1;
    let y1 = -1;
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++)
        if (this.opaque(x, y)) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
    return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  }
  /** Enlarged by a whole number, every pixel a crisp square. */
  scale(n) {
    const out = new Pix(this.w * n, this.h * n);
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++) {
        const k = (y * this.w + x) * 4;
        if (!this.data[k + 3]) continue;
        for (let j = 0; j < n; j++) {
          const row = ((y * n + j) * out.w + x * n) * 4;
          for (let i = 0; i < n; i++) out.data.set(this.data.subarray(k, k + 4), row + i * 4);
        }
      }
    return out;
  }
  /** The colours used and how many pixels of each, most used first. */
  colours() {
    const m = new Map();
    for (let i = 0; i < this.data.length; i += 4) {
      if (!this.data[i + 3]) continue;
      const c = hex([this.data[i], this.data[i + 1], this.data[i + 2], this.data[i + 3]]);
      m.set(c, (m.get(c) ?? 0) + 1);
    }
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }
  /** Write small text in the built-in 5x7 capitals (previews only; the real names are the page's own text). */
  text(x, y, str, c, { outline = null } = {}) {
    let cx = x;
    const put = (col, ox, oy) => {
      let px = x;
      for (const ch of String(str).toUpperCase()) {
        const g = FONT[ch] ?? FONT["?"];
        for (let j = 0; j < 7; j++) for (let i = 0; i < g.w; i++) if (g.rows[j][i] === "#") this.set(px + i + ox, y + j + oy, col);
        px += g.w + 1;
      }
      cx = px;
    };
    if (outline) for (const [ox, oy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, 1], [-1, 1], [1, -1]]) put(outline, ox, oy);
    put(c, 0, 0);
    return cx - x - 1;
  }
  toPNG() {
    return encodePNG(this.w, this.h, this.data);
  }
  save(path) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, this.toPNG());
    return this;
  }
  static load(path) {
    const { w, h, data } = decodePNG(readFileSync(path));
    const p = new Pix(w, h);
    p.data.set(data);
    return p;
  }
}

/** The width in pixels a string takes in the built-in capitals. */
export function textWidth(str) {
  let w = 0;
  for (const ch of String(str).toUpperCase()) w += (FONT[ch] ?? FONT["?"]).w + 1;
  return Math.max(0, w - 1);
}

/** Several pictures side by side on one sheet, with a gap and an optional backdrop: for looking at work in progress. */
export function sheet(pics, { gap = 2, bg = null, perRow = pics.length } = {}) {
  const rows = [];
  for (let i = 0; i < pics.length; i += perRow) rows.push(pics.slice(i, i + perRow));
  const w = Math.max(...rows.map((r) => r.reduce((s, p) => s + p.w + gap, gap)));
  const h = rows.reduce((s, r) => s + Math.max(...r.map((p) => p.h)) + gap, gap);
  const out = new Pix(w, h, bg);
  let y = gap;
  for (const r of rows) {
    let x = gap;
    const rh = Math.max(...r.map((p) => p.h));
    for (const p of r) {
      out.blit(p, x, y + rh - p.h);
      x += p.w + gap;
    }
    y += rh + gap;
  }
  return out;
}

// ---- PNG (8-bit RGBA) ----
const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, body) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(body.length, 0);
  head.write(type, 4, "latin1");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])), 0);
  return Buffer.concat([head, body, crc]);
}
export function encodePNG(w, h, data) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) Buffer.from(data.buffer, data.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}
/** Reads back 8-bit PNGs, any row filter: RGBA (what this file writes), RGB, and a palette (what the game's bake writes). */
export function decodePNG(buf) {
  let o = 8;
  let w = 0;
  let h = 0;
  let type = 6;
  let palette = null;
  let alphas = [];
  const idat = [];
  while (o < buf.length) {
    const len = buf.readUInt32BE(o);
    const name = buf.toString("latin1", o + 4, o + 8);
    const body = buf.subarray(o + 8, o + 8 + len);
    if (name === "IHDR") {
      w = body.readUInt32BE(0);
      h = body.readUInt32BE(4);
      type = body[9];
      if (body[8] !== 8 || ![2, 3, 6].includes(type)) throw new Error("pix: only 8-bit RGB, RGBA and palette PNGs");
    } else if (name === "PLTE") palette = body;
    else if (name === "tRNS") alphas = body;
    else if (name === "IDAT") idat.push(body);
    o += 12 + len;
  }
  const bpp = { 2: 3, 3: 1, 6: 4 }[type];
  const raw = inflateSync(Buffer.concat(idat));
  const stride = w * bpp;
  const px = Buffer.alloc(stride * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    for (let i = 0; i < stride; i++) {
      const x = raw[y * (stride + 1) + 1 + i];
      const a = i >= bpp ? px[y * stride + i - bpp] : 0;
      const b = y ? px[(y - 1) * stride + i] : 0;
      const c = i >= bpp && y ? px[(y - 1) * stride + i - bpp] : 0;
      let v = x;
      if (f === 1) v = x + a;
      else if (f === 2) v = x + b;
      else if (f === 3) v = x + ((a + b) >> 1);
      else if (f === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        v = x + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c);
      }
      px[y * stride + i] = v & 0xff;
    }
  }
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    // With a palette, a pixel is one byte: its colour's place in the list. A colour past the end of the alphas is solid.
    const [from, at] = type === 3 ? [palette, px[i] * 3] : [px, i * bpp];
    data[i * 4] = from[at];
    data[i * 4 + 1] = from[at + 1];
    data[i * 4 + 2] = from[at + 2];
    data[i * 4 + 3] = type === 3 ? (alphas[px[i]] ?? 255) : type === 6 ? px[at + 3] : 255;
  }
  return { w, h, data };
}

// ---- A 5x7 set of capitals, digits and a few marks, for labels in previews ----
const G = (rows) => ({ w: rows[0].length, rows });
const FONT = {
  A: G([".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"]),
  B: G(["####.", "#...#", "#...#", "####.", "#...#", "#...#", "####."]),
  C: G([".###.", "#...#", "#....", "#....", "#....", "#...#", ".###."]),
  D: G(["####.", "#...#", "#...#", "#...#", "#...#", "#...#", "####."]),
  E: G(["#####", "#....", "#....", "####.", "#....", "#....", "#####"]),
  F: G(["#####", "#....", "#....", "####.", "#....", "#....", "#...."]),
  G: G([".###.", "#...#", "#....", "#.###", "#...#", "#...#", ".###."]),
  H: G(["#...#", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"]),
  I: G(["###", ".#.", ".#.", ".#.", ".#.", ".#.", "###"]),
  J: G(["..###", "...#.", "...#.", "...#.", "...#.", "#..#.", ".##.."]),
  K: G(["#...#", "#..#.", "#.#..", "##...", "#.#..", "#..#.", "#...#"]),
  L: G(["#....", "#....", "#....", "#....", "#....", "#....", "#####"]),
  M: G(["#...#", "##.##", "#.#.#", "#.#.#", "#...#", "#...#", "#...#"]),
  N: G(["#...#", "##..#", "#.#.#", "#..##", "#...#", "#...#", "#...#"]),
  O: G([".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."]),
  P: G(["####.", "#...#", "#...#", "####.", "#....", "#....", "#...."]),
  Q: G([".###.", "#...#", "#...#", "#...#", "#.#.#", "#..#.", ".##.#"]),
  R: G(["####.", "#...#", "#...#", "####.", "#.#..", "#..#.", "#...#"]),
  S: G([".####", "#....", "#....", ".###.", "....#", "....#", "####."]),
  T: G(["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "..#.."]),
  U: G(["#...#", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."]),
  V: G(["#...#", "#...#", "#...#", "#...#", "#...#", ".#.#.", "..#.."]),
  W: G(["#...#", "#...#", "#...#", "#.#.#", "#.#.#", "##.##", "#...#"]),
  X: G(["#...#", "#...#", ".#.#.", "..#..", ".#.#.", "#...#", "#...#"]),
  Y: G(["#...#", "#...#", ".#.#.", "..#..", "..#..", "..#..", "..#.."]),
  Z: G(["#####", "....#", "...#.", "..#..", ".#...", "#....", "#####"]),
  0: G([".###.", "#...#", "#..##", "#.#.#", "##..#", "#...#", ".###."]),
  1: G([".#.", "##.", ".#.", ".#.", ".#.", ".#.", "###"]),
  2: G([".###.", "#...#", "....#", "...#.", "..#..", ".#...", "#####"]),
  3: G(["####.", "....#", "....#", ".###.", "....#", "....#", "####."]),
  4: G(["...#.", "..##.", ".#.#.", "#..#.", "#####", "...#.", "...#."]),
  5: G(["#####", "#....", "####.", "....#", "....#", "#...#", ".###."]),
  6: G([".###.", "#....", "#....", "####.", "#...#", "#...#", ".###."]),
  7: G(["#####", "....#", "...#.", "..#..", "..#..", "..#..", "..#.."]),
  8: G([".###.", "#...#", "#...#", ".###.", "#...#", "#...#", ".###."]),
  9: G([".###.", "#...#", "#...#", ".####", "....#", "....#", ".###."]),
  " ": G(["...", "...", "...", "...", "...", "...", "..."]),
  ".": G([".", ".", ".", ".", ".", ".", "#"]),
  ",": G(["..", "..", "..", "..", "..", ".#", "#."]),
  "!": G(["#", "#", "#", "#", "#", ".", "#"]),
  "?": G([".###.", "#...#", "....#", "...#.", "..#..", ".....", "..#.."]),
  "'": G(["#", "#", ".", ".", ".", ".", "."]),
  "-": G(["...", "...", "...", "###", "...", "...", "..."]),
  ":": G([".", ".", "#", ".", ".", "#", "."]),
  "&": G([".##..", "#..#.", "#..#.", ".##..", "#.#.#", "#..#.", ".##.#"]),
};
