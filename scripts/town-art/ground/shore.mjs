/**
 * The water's edge. The sea's own tiles stay empty (the game moves the water there), so the whole shore is painted on the
 * last tiles of land, and its shallows end in the very colour the moving water begins with.
 *
 * On the map the coast is a staircase of tiles. The line painted here knows nothing of them: it follows the coast as you
 * would draw it from across the bay, and on that lie the long round lobes a wave leaves as it runs up the sand.
 */
import { K, blur, lumps, nearest, scatter } from "./paint.mjs";
import { M } from "./plan.mjs";
import { openSea } from "./sea.mjs";
import { boulder, wallDepth } from "./seawall.mjs";

const REACH = 14;
const WIDE = REACH * 2 + 1;
/** A blurred step falls off as a square: this reads it back as the distance from the step, in pixels. */
const away = (s) => WIDE * (1 - Math.sqrt(2 * s));
/** Round lobes that meet in points, 0.2 to 1, out of a field that swings to either side of 0. */
const lobes = (n) => {
  const a = Math.sqrt(n * n + 0.008);
  return (1.5 * a) / (a + 0.5);
};

/**
 * Where the water ends, before anything is painted. `c.water` is 1 on every pixel of it; `c.shore` holds, for the
 * painters: `far` (how far in from the coast's mean line a pixel lies), `deep` (no nearer in than this the open sea can
 * begin, or a tile of it would stick out of the shallows), `swash` (the lobes) and `dry(x, y)` (the sand there is dry).
 */
export function findShore(c) {
  const { p, w, h } = c;
  const isSea = (tx, ty) => p.real(tx, ty) && p.letter(tx, ty) === "~";
  // A pier standing in the sea doesn't bend the coast.
  const under = (tx, ty) =>
    [-1, 1].every((dx) => {
      let x = tx;
      while (!isSea(x, ty) && p.real(x, ty) && p.ground(x, ty) === M.board) x += dx;
      return isSea(x, ty);
    });
  const open = (tx, ty) => isSea(tx, ty) || (p.ground(tx, ty) === M.board && under(tx, ty));
  const sea = c.mask((m, tx, ty) => open(tx, ty));
  // The sea runs on past the map's west edge: a beach that reaches it has its shore there too, round the corner.
  for (let ty = 0; ty < p.rows; ty++) if (p.ground(0, ty) === M.sand && p.letter(0, ty) !== "~") for (let y = ty * 16; y < ty * 16 + 16; y++) sea[y * w] = sea[y * w + 1] = 1;
  const pull = blur(sea, w, h, REACH, 2);
  const far = new Float32Array(w * h).fill(99);
  for (let i = 0; i < far.length; i++) if (pull[i] > 0.01) far[i] = away(pull[i]);

  // Every corner of open water that sticks into the land pushes that line in, in one wide soft bow.
  const deep = new Float32Array(w * h).fill(1);
  for (let ty = 0; ty < p.rows; ty++)
    for (let tx = 0; tx < p.cols; tx++) {
      if (!open(tx, ty)) continue;
      for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        if (!p.real(tx + dx, ty + dy) || open(tx + dx, ty) || open(tx, ty + dy) || open(tx + dx, ty + dy)) continue;
        const [x, y] = [tx * 16 + (dx > 0 ? 15 : 0), ty * 16 + (dy > 0 ? 15 : 0)];
        const least = far[y * w + x] + 1.5;
        for (let v = -44; v <= 44; v++)
          for (let u = -44; u <= 44; u++) {
            const [X, Y] = [x + u, y + v];
            if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
            const lift = least - (u * u + v * v) / 130;
            if (lift > deep[Y * w + X]) deep[Y * w + X] = lift;
          }
      }
    }

  // Nothing that stands on the beach has its feet in the water (rocks don't mind).
  const stand = new Uint8Array(w * h);
  for (const t of p.standing) if (t.m === M.sand && !t.name.startsWith("rocks")) for (let y = t.ty * 16 + 4; y < (t.ty + t.h) * 16; y++) stand.fill(1, y * w + t.tx * 16, y * w + (t.tx + t.w) * 16);
  const feet = blur(stand, w, h, 7, 2);
  const swash = lumps(w, h, 41, 760);
  const water = (c.water = new Uint8Array(w * h));
  for (let i = 0; i < water.length; i++) {
    if (far[i] > 40) continue;
    swash[i] = lobes(swash[i]);
    const x = i % w;
    const y = (i - x) / w;
    const m = c.tile(x, y);
    if (m === M.sea || (m === M.sand && (y & 15) >= wallDepth(p, x >> 4, y >> 4) && far[i] < deep[i] + 6 + swash[i] * 8.5 + c.rough[i] * 0.7 - feet[i] * 12)) water[i] = 1;
  }
  const land = nearest(water.map((v) => 1 - v), w, h, 20);
  c.shore = { far, deep, swash, land, dry: (x, y) => land.dx[y * w + x] === 127 || land.d2[y * w + x] > 110 };
}

/** Damp sand, foam, shallows. */
export function paintShore(c) {
  const { p, w, h, sheet, water, beach } = c;
  const { far, deep, swash, land } = c.shore;
  const px = sheet.c;
  const foam = nearest(water.map((v, i) => (v || !(beach[i] || c.wall[i]) ? 1 : 0)), w, h, 20); // it breaks on sand, not on a pier's legs
  const shelf = lumps(w, h, 29, 761); // where the first shallows end, and the second
  const drop = lumps(w, h, 23, 762);
  const wash = lumps(w, h, 37, 763); // how far the wave before this one came
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (water[i]) {
        if (p.letter(x >> 4, y >> 4) === "~") continue;
        const d = Math.sqrt(foam.d2[i]);
        const out = far[i];
        // The foam is thickest where the wave has come furthest, and along a wall it runs out before the open water does.
        const line = (2.2 + swash[i] * 1.5) * Math.min(1, Math.max(0, (out - deep[i]) / 5));
        const edge = deep[i] + (shelf[i] + 1) * 2; // everything further out than this is open water
        const first = edge + 1.6 + (drop[i] + 1) * 1.7;
        if (d < line) px[i] = K.white;
        else if (out < deep[i]) px[i] = openSea(x, y);
        else if (d < line + 1.4) px[i] = K.sea4;
        else if (out > first) px[i] = K.sea3;
        else if (out > edge) px[i] = K.sea2h;
        else px[i] = openSea(x, y);
        // A second wave on its way in: a broken line where the first shallows end.
        if (d > line + 3.2 && out <= first && out > first - 1 && c.slow[i] + c.rough[i] * 0.5 > 0.05) px[i] = K.sea4;
      } else if (beach[i] && !c.wall[i] && land.dx[i] !== 127) {
        const d = Math.sqrt(land.d2[i]);
        const wet = 3 + lobes(wash[i]) * 7;
        if (d < 1.5) px[i] = K.s4;
        else if (d < wet) px[i] = K.sand1;
        else if (d < wet + 2) px[i] = K.sand1h;
        else if (d > wet + 5 && d < wet + 6.2 && c.rough[i] > -0.2) px[i] = K.sand3;
      }
    }
  tideLine(c, wash);
}

/** What the last tide left along its furthest line: weed, pebbles, shells. */
function tideLine(c, wash) {
  const { w, h, sheet, beach, water } = c;
  const { land } = c.shore;
  const INK = { g: K.g1, G: K.leaf1, o: K.olive1, n: K.stone2, N: K.stone1, w: K.white, c: K.cream, p: K.pinkP, P: K.pinkL };
  const LEFT = [["gG.", ".gg"], ["G.g", ".G."], ["nN"], ["wc"], ["p", "P"], ["oG"]];
  scatter(0, 0, w, h, 17, 11, 770, (x, y, roll) => {
    const i = y * w + x;
    if (!beach[i] || land.dx[i] === 127 || water[i] || c.wall[i]) return;
    if (Math.abs(Math.sqrt(land.d2[i]) - 7 - lobes(wash[i]) * 7) > 4 || roll() > 0.75) return;
    sheet.stamp(x, y, LEFT[Math.floor(roll() * LEFT.length)], INK, roll() < 0.5, (X, Y) => X < w && Y < h && beach[Y * w + X] && !water[Y * w + X]);
  });
}

/** Where turf runs right out to the sea: a low bank of earth, boulders along its foot and foam round them. After the grass. */
export function paintBank(c) {
  const { p, w, sheet } = c;
  for (let ty = 0; ty < p.rows - 1; ty++)
    for (let tx = 0; tx < p.cols; tx++) {
      if (p.mat[ty * p.cols + tx] !== M.grass || p.letter(tx, ty + 1) !== "~") continue;
      const foot = ty * 16 + 16;
      for (let x = tx * 16; x < tx * 16 + 16; x++) {
        const i = (foot - 1) * w + x;
        const top = foot - 10 - Math.round(c.rough[i] * 1.6 + c.fine[i] * 0.8);
        [K.g1, K.s3, K.s3, K.s2, K.s2, K.s1].forEach((k, v) => sheet.put(x, top + v, k));
        for (let y = top + 6; y < foot; y++) sheet.put(x, y, K.sea2);
      }
      for (const [x, y, n] of [[-1, -11, 1], [9, -10, 1], [5, -6, 2]]) {
        boulder(c, tx * 16 + x, foot + y, n);
        const deep = y + [0, 7, 4][n];
        for (let u = 0; u < [0, 9, 6][n]; u++) sheet.put(tx * 16 + x + u, foot + deep, u % 5 === 3 ? K.sea4 : K.white);
      }
    }
}
