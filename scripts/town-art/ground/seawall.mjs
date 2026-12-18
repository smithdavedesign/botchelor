/**
 * The sea wall: where paving or a road stops above the sand. A coping, a face, steps where people go down, and every few
 * tiles a bank of sand the wind has piled against it. Where the wall stops at the wood it runs out in boulders.
 */
import { K, cut, pick } from "./paint.mjs";
import { M } from "./plan.mjs";

/** How many rows of a tile of sand the wall above it takes up: none where nothing stops there. */
export function wallDepth(p, tx, ty) {
  if (!p.real(tx, ty - 1) || p.ground(tx, ty) !== M.sand) return 0;
  const over = p.ground(tx, ty - 1);
  return over === M.pave ? 7 : over === M.road ? 4 : 0;
}

export function paintWall(c) {
  const { p, w, h, sheet } = c;
  c.wall = new Uint8Array(w * h);
  for (let ty = 1; ty < p.rows; ty++)
    for (let tx = 0; tx < p.cols; tx++) {
      const deep = wallDepth(p, tx, ty);
      if (deep) stretch(c, tx, ty, deep);
    }
  edging(c);
  c.steps = flights(c);
  for (const s of c.steps) flight(c, s, sheet.c);
  banks(c);
}

/** One tile of wall. Above a road the kerb is its coping; above paving it has one of its own. */
function stretch(c, tx, ty, deep) {
  const { p, w, sheet } = c;
  const px = sheet.c;
  const at = (x, y) => y * w + x;
  const y0 = ty * 16;
  const high = deep > 4;
  for (let x = tx * 16; x < tx * 16 + 16; x++) {
    const joint = x === cut(x, 12, 4, 730, ty).from;
    const b = cut(x + 5, 10, 3, 731, ty);
    const tone = pick(b.i, ty, 10, 732);
    if (high) {
      px[at(x, y0 - 5)] = K.stone2;
      px[at(x, y0 - 4)] = joint ? K.stone3 : K.white;
      px[at(x, y0 - 3)] = joint ? K.stone2 : K.white;
      px[at(x, y0 - 2)] = joint ? K.stone2 : K.cream;
      px[at(x, y0 - 1)] = joint ? K.stone2 : K.stone3;
    }
    for (let v = 0; v < deep; v++) {
      let k = v === 0 ? K.stone1 : tone < 3 ? K.stone3 : K.stone2;
      if (x + 5 === b.from || (high && v === 3 && tone > 4)) k = K.stone1;
      if (v === deep - 1) k = K.stone0;
      px[at(x, y0 + v)] = k;
      c.wall[at(x, y0 + v)] = 1;
    }
    const i = at(x, y0 + deep);
    px[i] = K.s4;
    for (let v = 1; v <= 1 + (c.rough[i] > 0 ? 1 : 0) + (c.fine[i] > 0.2 ? 1 : 0); v++) px[i + v * w] = K.sand1;
  }
  // Where the wall stops it turns a corner: the end stone lit on the left, in shade on the right.
  const goes = (x) => p.real(x, ty) && wallDepth(p, x, ty) === deep;
  if (p.real(tx - 1, ty) && !goes(tx - 1)) for (let v = 0; v < deep; v++) [K.cream, K.stone3, K.stone2].forEach((k, u) => (px[at(tx * 16 + u, y0 + v)] = v === deep - 1 ? K.stone0 : k));
  if (p.real(tx + 1, ty) && !goes(tx + 1)) for (let v = 0; v < deep; v++) px[at(tx * 16 + 15, y0 + v)] = K.stone0;
}

/** Paving that ends sideways on the sand has an edging of its own, where no drift lies over it. */
function edging(c) {
  const { p, w, sheet, beach } = c;
  const LEFT = [[0, K.stone2], [1, K.white], [2, K.cream], [3, K.stone2]];
  const RIGHT = [[15, K.stone1], [14, K.stone3], [13, K.cream], [12, K.stone2]];
  const WORN = { [K.white]: K.stone3, [K.cream]: K.stone2, [K.stone3]: K.stone2, [K.stone2]: K.stone1, [K.stone1]: K.stone0 };
  for (let ty = 0; ty < p.rows; ty++)
    for (let tx = 0; tx < p.cols; tx++) {
      if (p.mat[ty * p.cols + tx] !== M.pave) continue;
      for (const [dx, cols] of [[-1, LEFT], [1, RIGHT]]) {
        if (!p.real(tx + dx, ty) || p.ground(tx + dx, ty) !== M.sand) continue;
        for (let y = ty * 16; y < ty * 16 + 16; y++) {
          const joint = cut(y, 11, 4, 705, tx).from === y;
          for (const [x, k] of cols) if (!beach[y * w + tx * 16 + x]) sheet.c[y * w + tx * 16 + x] = joint ? WORN[k] : k;
        }
      }
    }
}

/** Where there are steps: two tiles wide or more where paving opens on the sand, and at the end of each way down to it. */
function flights(c) {
  const { p } = c;
  const out = [];
  for (let ty = 1; ty < p.rows; ty++)
    for (let tx = 0; tx < p.cols; tx++) {
      const open = (x) => {
        if (!p.real(x, ty) || p.ground(x, ty) !== M.sand || p.letter(x, ty) !== "s") return false;
        const over = p.ground(x, ty - 1);
        if (over === M.pave) return p.letter(x, ty - 1) === "p";
        if (over !== M.road) return false;
        const r = p.roads.find((q) => q.across && q.y1 === ty - 1 && x >= q.x0 && x <= q.x1);
        return !!r && r.y0 > 0 && p.ground(x, r.y0 - 1) === M.road;
      };
      if (!open(tx) || open(tx - 1)) continue;
      let x1 = tx;
      while (open(x1 + 1)) x1++;
      out.push({ x0: tx * 16, x1: (x1 + 1) * 16, y: ty * 16, high: p.ground(tx, ty - 1) === M.pave });
    }
  return out;
}

function flight(c, s, px) {
  const { w } = c;
  const at = (x, y) => y * w + x;
  const [x0, x1] = [s.x0 + 1, s.x1 - 1];
  const top = s.high ? s.y - 5 : s.y - 2;
  const treads = s.high ? 4 : 3;
  for (let t = 0; t < treads; t++)
    for (let x = x0; x < x1; x++) {
      const y = top + t * 3;
      if (x < x0 + 2) for (let v = 0; v < 3; v++) px[at(x, y + v)] = x === x0 ? K.cream : K.stone2;
      else if (x >= x1 - 2) for (let v = 0; v < 3; v++) px[at(x, y + v)] = x === x1 - 1 ? K.stone0 : K.stone3;
      else {
        px[at(x, y)] = t ? K.white : K.cream;
        px[at(x, y + 1)] = x % 8 === 3 && pick(x >> 3, t, 5, 740) === 0 ? K.stone2 : t === treads - 1 ? K.cream : K.stone3;
        px[at(x, y + 2)] = K.stone1;
      }
    }
  const y = top + treads * 3;
  for (let x = x0; x < x1 + 2; x++) {
    px[at(x, y)] = K.s4;
    px[at(x, y + 1)] = K.sand1;
  }
  // Sand trodden back up on to the treads.
  for (let x = x0 + 2; x < x1 - 2; x++) {
    const n = c.rough[at(x, y - 4)] + c.fine[at(x, y - 4)] * 0.5;
    if (n > 0.25) for (let v = 1; v <= (n > 0.6 ? 3 : 2); v++) px[at(x, y - v)] = v === 3 ? K.sand3 : K.sand2;
  }
}

/** Every few tiles the wind has put a bank of sand right up the wall. */
function banks(c) {
  const { p, w, sheet } = c;
  const px = sheet.c;
  for (let ty = 1; ty < p.rows; ty++)
    for (let tx = 1; tx < p.cols - 2; tx++) {
      if (p.ground(tx, ty) !== M.sand || p.ground(tx + 1, ty) !== M.sand || pick(tx, ty, 5, 750) !== 0) continue;
      const over = p.ground(tx, ty - 1);
      if ((over !== M.pave && over !== M.road) || p.ground(tx + 1, ty - 1) !== over) continue;
      const cx = tx * 16 + 8 + pick(tx, ty, 14, 751);
      const rx = 15 + pick(tx, ty, 12, 752);
      if (c.steps.some((s) => cx > s.x0 - 24 && cx < s.x1 + 24 && s.y === ty * 16)) continue;
      const walled = (x) => p.real(x >> 4, ty) && p.ground(x >> 4, ty) === M.sand && p.ground(x >> 4, ty - 1) === over;
      if (!walled(cx - rx) || !walled(cx + rx)) continue;
      const up = over === M.pave ? 8 : 6;
      const foot = ty * 16 + 9;
      const lean = pick(tx, ty, 2, 753) ? 0.3 : -0.25; // which side the wind has made the steeper one
      for (let x = -rx; x <= rx; x++) {
        const X = cx + x;
        // A long low back, not a heap: it climbs the wall in the middle and runs out flat at both ends.
        const u = x / rx;
        const t = 1 - u * u;
        const high = t * t * (1 + u * lean) * (up + 2) + c.rough[foot * w + X] * 0.8;
        if (high < 1) continue;
        const top = foot - Math.round(high);
        for (let y = top; y <= foot + 1; y++) px[y * w + X] = y === top || (y === top + 1 && u < 0.1 && high > 4) ? K.sand3 : K.sand2;
        // The wall's shadow falls across the back of it.
        if (u > 0.35 && high > 2.5) px[(top + 1) * w + X] = K.sand1;
      }
    }
}

/** Boulders: the light on their upper left, the foot of each in its own shade. */
export const BOULDER = [
  ["....LLLL.....", "..LLLLLLmm...", ".LLLLLLmmmm..", ".LLLLLmmmmdd.", "LLLLmmmmmmdd.", "mmmmmmmmdddd.", "mmmmmmmdddddD", ".mmmmddddddDD", ".DddddddDDDD.", "..DDDDDDDD..."],
  ["..LLLL...", ".LLLLmm..", "LLLmmmmd.", "mmmmmddd.", "mmmdddddD", ".DdddDDD.", "..DDDDD.."],
  [".LLm..", "LLmmd.", "mmdddD", ".DDDD."],
];
/** One boulder with its top left corner at (x, y): 0 the big one, 2 the small one. */
export function boulder(c, x, y, size, flip = false) {
  const art = BOULDER[size];
  const wide = art[0].length;
  for (let u = 2; u < wide + 2; u++) c.shade(x + u, y + art.length);
  for (let v = art.length >> 1; v < art.length; v++) c.shade(x + wide, y + v);
  c.sheet.stamp(x, y, art, { L: K.stone3, m: K.stone2, d: K.stone1, D: K.stone0 }, flip);
}

/** Once the grass is down: the boulders at either end of a wall that stops at the wood. */
export function endWalls(c) {
  const { p } = c;
  const road = (tx, ty) => p.real(tx, ty) && (p.ground(tx, ty) === M.road || p.ground(tx, ty) === M.pave);
  for (let ty = 1; ty < p.rows; ty++)
    for (let tx = 0; tx < p.cols; tx++) {
      if (p.ground(tx, ty) !== M.sand || p.ground(tx, ty - 1) !== M.grass) continue;
      const y = ty * 16;
      if (road(tx + 1, ty - 1)) for (const [x, v, n] of [[6, -6, 0], [-1, -1, 1], [17, 1, 1], [9, 5, 2]]) boulder(c, tx * 16 + x, y + v, n);
      if (road(tx - 1, ty - 1)) for (const [x, v, n] of [[-2, -6, 0], [9, -1, 1], [-9, 1, 1], [3, 5, 2]]) boulder(c, tx * 16 + x, y + v, n, true);
    }
}
