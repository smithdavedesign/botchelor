/**
 * Set pieces: the few places where whoever laid the ground took their time. A wheel of setts where two lanes cross, a
 * heart, a star outside the cinema, half a daisy on a doorstep. Everything here is laid over a floor that is already
 * there, stone by stone, with the floor's own soft joints.
 */
import { K, angle, pick } from "./paint.mjs";

/**
 * A wheel of setts about (cx, cy). `rings` from the inside out: { to: outer radius, n: stones all the way round, tones:
 * [face, ...] taken in turn }, as if the circle were whole. `flat`: how much lower than wide it looks. `from` and `span`: which part of the circle, in
 * degrees. `can(x, y)`: where it may be laid.
 */
export function wheel(c, cx, cy, rings, { flat = 1.2, from = 0, span = 360, joint = K.stone1h, rim = K.stone1, can = () => true } = {}) {
  const far = rings[rings.length - 1].to;
  const mid = span < 360 ? 0.01 : 0.5; // half a wheel starts on a line, a whole one turns about the middle of four pixels
  const out = (x, y) => Math.sqrt((x + (span < 360 ? 0 : 0.5)) * (x + (span < 360 ? 0 : 0.5)) + (y + mid) * (y + mid) * flat * flat);
  for (let y = -Math.ceil(far / flat); y <= Math.ceil(far / flat); y++)
    for (let x = -Math.ceil(far); x <= Math.ceil(far); x++) {
      const r = out(x, y);
      if (r >= far || !can(cx + x, cy + y)) continue;
      const a = (angle(x + (span < 360 ? 0 : 0.5), (y + mid) * flat) - from + 720) % 360;
      if (a > span) continue;
      const k = rings.findIndex((ring) => r < ring.to);
      const { to, n, tones } = rings[k];
      const inner = k ? rings[k - 1].to : 0;
      const t = (a * n) / 360 + (k & 1 ? 0.5 : 0);
      const stone = Math.floor(t) % n;
      const along = ((t - Math.floor(t)) * 3.1416 * (inner + to)) / n; // how far into this stone, in pixels
      const edge = out(x < 0 ? x - 1 : x + 1, y) >= to || out(x, y < 0 ? y - 1 : y + 1) >= to;
      let face = tones[stone % tones.length];
      if (edge) face = k === rings.length - 1 ? rim : joint;
      else if (n > 1 && along < 1) face = joint;
      c.sheet.put(cx + x, cy + y, face);
      c.still[(cy + y) * c.w + cx + x] = 1;
    }
}

/** A heart about (cx, cy), 2 `r` wide: its outline is cut clean, and inside it the floor's own stones go on in pink. */
export function heart(c, floor, cx, cy, r) {
  const inside = (x, y) => {
    const a = Math.abs(x + 0.5);
    if (y < 0) return (a - r * 0.48) * (a - r * 0.48) + y * y < r * r * 0.27;
    const t = y / (r * 1.12);
    return t < 1 && a < r * Math.sqrt(1 - t * t) * (1 - 0.36 * t);
  };
  const TONES = [[K.pinkL, K.plum4], [K.pinkP, K.plum4], [K.pinkP, K.plum4], [K.plum4, K.plum3]]; // face, joint
  for (let y = -Math.ceil(r * 0.6); y <= Math.ceil(r * 1.2); y++)
    for (let x = -r - 1; x <= r; x++) {
      if (!inside(x, y)) continue;
      const i = (cy + y) * c.w + cx + x;
      const rim = !inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1);
      const [face, joint] = TONES[pick(floor.of[i], 1, 4, 590)];
      c.sheet.c[i] = rim ? K.plum3 : floor.part[i] === 1 ? face : joint;
      c.still[i] = 1;
    }
}

/** A star cut from five pale points, every point lit on its left: somebody famous is supposed to have stood here. */
const STAR = [
  "...........1...........",
  "..........112..........",
  "..........112..........",
  ".........11122.........",
  ".........11122.........",
  "........1111222........",
  "11111111111122222222222",
  ".222111111112222222111.",
  "...2221111112222111....",
  "....22221111222111.....",
  ".....222221122111......",
  "......2222212111.......",
  "......1112212222.......",
  ".....11122112222.......",
  ".....11221.112222......",
  ".....1221...11222......",
  "....1221.....1122......",
  "....121.......112......",
  "....1...........2......",
];
export function star(c, cx, cy) {
  const x0 = cx - 11;
  const y0 = cy - 10;
  STAR.forEach((row, j) => [...row].forEach((ch, i) => {
    if (ch === ".") return;
    c.sheet.put(x0 + i, y0 + j, ch === "1" ? K.pinkP : K.plum4);
    c.still[(y0 + j) * c.w + x0 + i] = 1;
  }));
}
