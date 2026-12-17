/**
 * The survey: the map's tiles turned into fields a painter can work along, one number a pixel. Where the grass really
 * ends (one wandering line with rounded corners), what hard ground lies beyond it, what has to be kept clear of plants,
 * and the long edges as runs, for whoever wants to hang something over them.
 */
import { DIM, K, Sheet, blur, lumps } from "./paint.mjs";
import { M, Z } from "./plan.mjs";

/**
 * How an edge of grass behaves against each ground: how many pixels it swings to either side, how far it leans out, and
 * whether it only ever creeps outward (over a kerb it can't draw back: there is stone under it).
 */
const WANDER = {
  [M.road]: { swing: 0.6, lean: 0.4, out: true },
  [M.pave]: { swing: 1, lean: 0.4, out: true },
  [M.board]: { swing: 1.2, lean: 0.2, out: true },
  [M.cobble]: { swing: 2.8, lean: 0, out: false },
  [M.flag]: { swing: 2.8, lean: 0, out: false },
  [M.path]: { swing: 3, lean: 0, out: false },
  [M.sand]: { swing: 3, lean: 0, out: false },
  [M.lake]: { swing: 0, lean: 0, out: false },
  [M.yard]: { swing: 0.8, lean: 0.4, out: true },
};

export function survey(p) {
  const { w, h, cols, rows } = p;
  const c = { p, w, h, sheet: new Sheet(w, h) };
  c.tile = (x, y) => p.ground(x >> 4, y >> 4);
  c.zone = (x, y) => p.zoneAt(x >> 4, y >> 4);
  /**
   * A thin shade on a pixel of the ground. Where two things throw theirs on the same spot it gets no darker, and what is
   * already the dark of something (a gutter, the foot of a wall) stays as it is.
   */
  const shaded = new Uint8Array(w * h);
  const dark = new Set([K.road0, K.stone0, K.s2, K.s1, K.s0, K.plum1, K.plum2, K.g1, K.leaf1]);
  c.shade = (x, y) => {
    if (x < 0 || y < 0 || x >= w || y >= h || shaded[y * w + x] || dark.has(c.sheet.c[y * w + x])) return;
    shaded[y * w + x] = 1;
    c.sheet.c[y * w + x] = DIM[c.sheet.c[y * w + x]];
  };
  /** 1 on every pixel of the tiles `test(ground, tx, ty)` says yes to. */
  c.mask = (test) => {
    const out = new Uint8Array(w * h);
    for (let ty = 0; ty < rows; ty++)
      for (let tx = 0; tx < cols; tx++)
        if (test(p.mat[ty * cols + tx], tx, ty)) for (let y = ty * 16; y < ty * 16 + 16; y++) out.fill(1, y * w + tx * 16, y * w + tx * 16 + 16);
    return out;
  };
  c.fine = lumps(w, h, 5, 102); // the size of a pebble
  c.rough = lumps(w, h, 13, 101); // of a paving stone
  c.slow = lumps(w, h, 31, 104); // of a stride or two: how a long edge wanders
  c.broad = lumps(w, h, 74, 103); // of a garden: where things crowd and where they leave room

  // ---- what hard ground lies at, or nearest to, a pixel of grass ----
  const hard = new Uint8Array(w * h);
  const near8 = [[0, 1], [0, -1], [-1, 0], [1, 0], [-1, 1], [1, 1], [-1, -1], [1, -1]];
  for (let ty = 0; ty < rows; ty++)
    for (let tx = 0; tx < cols; tx++) {
      const m = p.mat[ty * cols + tx];
      if (!m) continue;
      if (m !== M.grass) {
        for (let y = ty * 16; y < ty * 16 + 16; y++) hard.fill(m, y * w + tx * 16, y * w + tx * 16 + 16);
        continue;
      }
      const round = near8.map(([dx, dy]) => [dx, dy, p.real(tx + dx, ty + dy) ? p.mat[(ty + dy) * cols + tx + dx] : 0]).filter(([, , n]) => n && n !== M.grass);
      if (!round.length) continue;
      for (let y = 0; y < 16; y++)
        for (let x = 0; x < 16; x++) {
          let best = 1e9;
          let to = 0;
          for (const [dx, dy, n] of round) {
            const ox = dx < 0 ? x + 1 : dx > 0 ? 16 - x : 0;
            const oy = dy < 0 ? y + 1 : dy > 0 ? 16 - y : 0;
            let d = ox * ox + oy * oy;
            // Behind a rounded corner two grounds meet: a kerb is only so wide, and a lane runs on to the end of its row.
            if (dx && n === M.road) d += ox > 4 ? 400 : 0;
            else if (dx && !dy && n !== M.lake && n !== M.sand) d += 150;
            if (d < best) {
              best = d;
              to = n;
            }
          }
          hard[(ty * 16 + y) * w + tx * 16 + x] = to;
        }
    }
  c.hard = hard;

  // ---- where the grass ends ----
  const turf = c.mask((m) => m === M.grass);
  // A lane runs right up to the walls on it: its paving goes a little way in under each front, so no grass hangs out there.
  const FRONTS = [M.pave, M.path, M.cobble, M.flag, M.board];
  for (const t of p.standing) {
    if (!/^(b\.|home|shed|clocktower)/.test(t.name) || t.m !== M.grass || (t.name.startsWith("b.") && p.letter(t.tx, t.ty) !== "B")) continue;
    const y1 = (t.ty + t.h) * 16;
    for (let tx = t.tx; tx < t.tx + t.w; tx++) {
      if (!p.real(tx, t.ty + t.h) || !FRONTS.includes(p.ground(tx, t.ty + t.h))) continue;
      for (let y = y1 - 11; y < y1; y++) turf.fill(0, y * w + tx * 16 + (tx === t.tx ? 1 : 0), y * w + tx * 16 + 16 - (tx === t.tx + t.w - 1 ? 1 : 0));
    }
  }
  c.lawn = blur(turf, w, h, 5, 2);
  // The park's corners are rounder than a street's: people cut across them.
  const round = blur(turf, w, h, 9, 2);
  // The narrow beds down the middle of the avenues swell a little over the paving on both sides.
  const paved = (tx, ty) => p.real(tx, ty) && [M.path, M.cobble].includes(p.mat[ty * cols + tx]);
  c.slim = (tx, ty) => p.real(tx, ty) && p.mat[ty * cols + tx] === M.grass && paved(tx - 1, ty) && paved(tx + 1, ty);
  const swell = (c.swell = c.mask((m, tx, ty) => c.slim(tx, ty) || c.slim(tx - 1, ty) || c.slim(tx + 1, ty)));
  const grass = new Uint8Array(w * h);
  for (let i = 0; i < grass.length; i++) {
    const s = c.lawn[i];
    const park = hard[i] === M.path && !swell[i];
    if (s <= 0.2 && !(park && round[i] > 0.2)) continue;
    if (!hard[i] || (s >= 0.98 && round[i] > 0.9)) {
      grass[i] = 1;
      continue;
    }
    // Both averages fall off evenly across an edge, so a swing given in pixels is a share of that fall.
    const k = WANDER[hard[i]];
    const n = c.slow[i] * 0.8 + c.rough[i] * 0.2;
    const px = k.lean + (k.out ? Math.abs(n) : n) * k.swing + swell[i] * 2.2;
    if (park ? round[i] + px / 19 > 0.5 : s + px / 11 > 0.5) grass[i] = 1;
  }
  // Where one kind of edge takes over from another a sliver can be left between them: the line closes over it.
  const even = blur(grass, w, h, 2, 1);
  for (let i = 0; i < grass.length; i++) grass[i] = even[i] > 0.5 ? 1 : 0;
  c.grass = grass;
  islands(c);
  c.laid = new Uint8Array(w * h); // where a stone lies
  c.still = new Uint8Array(w * h); // where there is a picture in the floor: nothing is laid over it

  /** Boxes the grass keeps out of: pads, aprons, doorsteps, crossings. [x0, y0, x1, y1] */
  c.keep = [];
  for (const d of p.doors) c.keep.push([d.x - 18, d.y - 4, d.x + 18, d.y + 14]);
  for (const l of p.links) c.keep.push([l.x0 * 16 - 4, l.y * 16 - 16, l.x1 * 16 + 20, l.y * 16 + 32]);
  /** Where a street ends against paving across the avenue there is a crossing; here it lands. */
  c.landings = [];
  for (const r of p.roads) {
    const x = r.x1 + 1;
    if (r.across && r.x1 - r.x0 > 6 && p.real(x, r.y0) && p.ground(x, r.y0) === M.pave) c.landings.push([x * 16, r.y0 * 16 + 8, x * 16 + 12, (r.y1 + 1) * 16 - 7]);
  }
  c.keep.push(...c.landings);
  c.clear = (x0, y0, x1, y1) => !c.keep.some((k) => x0 < k[2] && x1 > k[0] && y0 < k[3] && y1 > k[1]);

  // ---- the edges, as straight runs of tiles: which way the hard ground lies, what it is, from where to where ----
  c.runs = [];
  [[0, 1], [0, -1], [1, 0], [-1, 0]].forEach(([dx, dy], side) => {
    const flat = dy !== 0;
    for (let a = 0; a < (flat ? rows : cols); a++)
      for (let b = 0; b < (flat ? cols : rows); b++) {
        const to = (k) => {
          const [tx, ty] = flat ? [k, a] : [a, k];
          if (!p.real(tx, ty) || !p.real(tx + dx, ty + dy) || p.mat[ty * cols + tx] !== M.grass || p.letter(tx, ty) === "B") return 0;
          const m = p.mat[(ty + dy) * cols + tx + dx];
          return m === M.grass ? 0 : m;
        };
        const m = to(b);
        if (!m) continue;
        let b1 = b;
        while (to(b1 + 1) === m) b1++;
        // `line`: the first pixel past the grass as the map has it.
        c.runs.push({ side, dx, dy, flat, m, a, from: b * 16, to: b1 * 16 + 16, line: dx + dy > 0 ? a * 16 + 16 : a * 16 - 1, slim: flat ? c.slim(b, a) : c.slim(a, b) });
        b = b1;
      }
  });
  return c;
}

/**
 * By the harbour the ground is shingle, and grass holds on in islands: round the trees, along the wood, and away from the
 * walls, where people walk. `c.shingle` is 1 wherever that has left the stones bare.
 */
function islands(c) {
  const { p, w, h, grass, hard } = c;
  const shingle = (c.shingle = new Uint8Array(w * h));
  const mine = (tx, ty) => p.ground(tx, ty) === M.grass && p.zoneAt(tx, ty) === Z.docks;
  const walls = blur(c.mask((m, tx, ty) => p.letter(tx, ty) === "B" && p.zoneAt(tx, ty) === Z.docks), w, h, 9, 2);
  const wood = blur(c.mask((m, tx, ty) => p.zoneAt(tx, ty) === Z.woods), w, h, 13, 2);
  const hold = lumps(w, h, 39, 860);
  const trees = p.standing.filter((t) => /^(tree|pine|palm)/.test(t.name) && mine(t.tx, t.ty));
  for (let ty = 0; ty < p.rows; ty++)
    for (let tx = 0; tx < p.cols; tx++) {
      if (!mine(tx, ty)) continue;
      const near = trees.filter((t) => Math.abs(t.tx - tx) < 4 && Math.abs(t.ty - ty) < 3);
      for (let y = ty * 16; y < ty * 16 + 16; y++)
        for (let x = tx * 16; x < tx * 16 + 16; x++) {
          const i = y * w + x;
          if (!grass[i]) continue;
          let root = hold[i] + c.rough[i] * 0.2 + c.slow[i] * 0.3 - walls[i] * 1.1 + wood[i] * 4;
          for (const t of near) {
            const [dx, dy] = [(x - t.tx * 16 - 8) / 34, (y - t.ty * 16 - 12) / 20];
            root += Math.max(0, 1 - dx * dx - dy * dy) * 1.1;
          }
          if (root > 0.06) hard[i] ||= M.shingle;
          else {
            grass[i] = 0;
            shingle[i] = 1;
          }
        }
    }
}
