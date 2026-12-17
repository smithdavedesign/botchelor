/**
 * Flower borders: deep beds along Gardenside's paths behind a row of round stones, a few tiles long and then a gap of
 * lawn, and the long narrow beds down the middle of the avenues, planted from side to side.
 */
import { K, cut, dice, hash, nearest, pick } from "./paint.mjs";
import { M, Z } from "./plan.mjs";
import { tend } from "./plants.mjs";

const S = { d: K.stone3, S: K.stone2, s: K.stone1, o: K.stone0 };
/** The stones along a bed: lit from the top left, dark underneath. */
const STONES = [
  [".ddS..", "dddSSs", "dSSSss", ".ssso."],
  [".dSS.", "ddSSs", "dSSss", ".sso."],
  ["..ddS..", ".dddSSs", "ddSSSSs", "dSSSsss", ".sssso."],
];
const DEEP = 18;
const EDGED = 1; // with stones along it; on the cobbles it spills over them instead
const SPILLS = 2;
const ROUND = 13; // how soon a bed's end has come round

export function plantBorders(c) {
  const { w, h, sheet, grass, hard, p } = c;
  const px = sheet.c;
  const { cols, rows } = p;
  const paved = (m) => m === M.path || m === M.cobble;
  const isGrass = (tx, ty) => p.real(tx, ty) && p.mat[ty * cols + tx] === M.grass;
  const land = new Uint8Array(w * h);
  for (let i = 0; i < land.length; i++) land[i] = grass[i] || !paved(hard[i]) ? 1 : 0;
  const e = nearest(land, w, h, DEEP + 2);
  const bed = new Uint8Array(w * h);
  const beds = []; // { box, zone }

  // ---- the avenues' narrow beds ----
  for (let tx = 1; tx < cols - 1; tx++)
    for (let ty = 0; ty < rows; ty++) {
      if (!c.slim(tx, ty)) continue;
      let t1 = ty;
      while (c.slim(tx, t1 + 1)) t1++;
      const box = [tx * 16 - 6, Math.max(0, ty * 16 - 5), tx * 16 + 22, Math.min(h, t1 * 16 + 21)];
      const spills = p.ground(tx - 1, ty) === M.cobble;
      for (let y = box[1]; y < box[3]; y++)
        for (let x = box[0]; x < box[2]; x++) {
          const i = y * w + x;
          if (!spills) {
            if (grass[i] && e.dx[i] !== 127) bed[i] = EDGED;
            continue;
          }
          const near = Math.min(y - box[1], box[3] - 1 - y);
          let half = 9.4 + c.rough[i] * 1.9 + c.fine[i] * 1.1;
          if (near < 10) half *= Math.sqrt(1 - ((10 - near) / 10) * ((10 - near) / 10));
          if (Math.abs(x - tx * 16 - 7.5) < half) bed[i] = SPILLS;
        }
      beds.push({ box, flat: 0, zone: p.zoneAt(tx, ty) === Z.old || p.zoneAt(tx + 4, ty) === Z.old ? Z.old : Z.garden });
      ty = t1;
    }

  // ---- along the park's paths ----
  const SIDES = [[0, -1], [0, 1], [-1, 0], [1, 0]]; // which way the path lies
  SIDES.forEach(([dx, dy], side) => {
    const flat = dy !== 0;
    for (let a = 0; a < (flat ? rows : cols); a++)
      for (let b = 0; b < (flat ? cols : rows); b++) {
        const edge = (k) => {
          const [tx, ty] = flat ? [k, a] : [a, k];
          return isGrass(tx, ty) && p.letter(tx, ty) !== "B" && p.zoneAt(tx, ty) === Z.garden && p.real(tx + dx, ty + dy) && p.mat[(ty + dy) * cols + tx + dx] === M.path && !c.slim(tx, ty);
        };
        if (!edge(b)) continue;
        let b1 = b;
        while (edge(b1 + 1)) b1++;
        lay(flat, side, a, b * 16 + 5, b1 * 16 + 11, dx, dy);
        b = b1;
      }
  });
  function lay(flat, side, a, from, to, dx, dy) {
    const roll = dice(a, from, 360 + side);
    // The line the path's edge follows, give or take.
    const line = a * 16 + (flat ? (dy > 0 ? 16 : 0) : dx > 0 ? 16 : 0);
    const blocked = (v) => !(flat ? c.clear(v - 2, line - 6, v + 3, line + 6) : c.clear(line - 6, v - 2, line + 6, v + 3));
    let at = from + Math.floor(roll() * 18);
    while (at < to - 22) {
      let long = 40 + Math.floor(roll() * 50);
      if (blocked(at)) {
        at += 4;
        continue;
      }
      let end = at;
      while (end < to && end < at + long && !blocked(end)) end++;
      if (end - at >= 24) {
        const box = [1e9, 1e9, 0, 0];
        for (let u = at; u < end; u++) {
          // A verge along a road is planted to just short of the kerb; between two paths a bed has its own half.
          const spot = (v) => (flat ? line + (dy > 0 ? -1 - v : v) : u) * w + (flat ? u : line + (dx > 0 ? -1 - v : v));
          let room = DEEP + 4;
          let v0 = 2;
          while (v0 < 9 && !grass[spot(v0)]) v0++; // the path's own edge bites in here
          for (let v = v0; v < DEEP + 8; v++) {
            const j = spot(v);
            if (grass[j]) continue;
            room = (hard[j] === M.path ? v / 2 - 1 : v - 5) + c.rough[j] * 1.8 + c.fine[j] * 0.8;
            break;
          }
          for (let v = -4; v < Math.min(room, DEEP + 4); v++) {
            const x = flat ? u : line + (dx > 0 ? -1 - v : v);
            const y = flat ? line + (dy > 0 ? -1 - v : v) : u;
            if (x < 0 || y < 0 || x >= w || y >= h) continue;
            const i = y * w + x;
            if (!grass[i] || e.dx[i] === 127) continue;
            const near = Math.min(u - at, end - 1 - u);
            let deep = DEEP - 2 + c.rough[i] * 4 + c.fine[i];
            if (near < ROUND) deep *= Math.sqrt(1 - ((ROUND - near) / ROUND) * ((ROUND - near) / ROUND) * 0.92);
            if (Math.sqrt(e.d2[i]) > deep || v > deep + 1) continue;
            bed[i] = EDGED;
            box[0] = Math.min(box[0], x);
            box[1] = Math.min(box[1], y);
            box[2] = Math.max(box[2], x + 1);
            box[3] = Math.max(box[3], y + 1);
          }
        }
        if (box[2] > box[0]) beds.push({ box, flat: flat ? 1 : 0, zone: Z.garden });
      }
      at = end + 16 + Math.floor(roll() * 26);
    }
  }

  // ---- stones first, two or three together, then what grows behind them and hangs over the gaps ----
  const set = [];
  for (const { box, flat } of beds)
    for (let y = box[1]; y < box[3]; y++)
      for (let x = box[0]; x < box[2]; x++) {
        const i = y * w + x;
        if (bed[i] !== EDGED || e.d2[i] < 1 || e.d2[i] > 3) continue;
        // Never a whole row of them: a couple, then leaves hanging over the gap.
        const group = cut(flat ? x : y, 27, 11, 373, flat ? box[1] : box[0] + (x * 2 > box[0] + box[2] ? 1 : 0));
        if ((flat ? x : y) - group.from > group.len * 0.5) continue;
        if (set.some(([a, b]) => Math.abs(a - x) < 7 && Math.abs(b - y) < 5 && (a - x) * (a - x) + (b - y) * (b - y) * 1.8 < 42)) continue;
        set.push([x, y]);
      }
  for (const [x, y] of set) {
    const art = STONES[hash(x, y, 370) % STONES.length];
    const [X, Y] = [x - (art[0].length >> 1), y - 2];
    for (let u = 1; u < art[0].length; u++) if (!grass[(Y + art.length) * w + X + u]) c.shade(X + u, Y + art.length);
    sheet.stamp(X, Y, art, S, (hash(x, y, 371) & 3) === 0);
  }
  const inside = (x, y) => (x >= 0 && y >= 0 && x < w && y < h && (bed[y * w + x] === SPILLS || (bed[y * w + x] && e.d2[y * w + x] > 9)) ? 1 : 0);
  const over = (x, y) => {
    if (!grass[y * w + x]) c.shade(x, y);
  };
  beds.sort((a, b) => a.box[1] - b.box[1] || a.box[0] - b.box[0]);
  for (const { box, flat, zone } of beds) tend(c, box, inside, { zone, flat, over, salt: 7 + pick(box[0], box[1], 90, 372) });
  c.bed = bed;
}
