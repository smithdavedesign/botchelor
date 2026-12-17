/**
 * Ways people have made for themselves. Where a crossing lands on grass, or a path gives up in the middle of a lawn, the
 * shortest way on to the next lane is trodden into the turf and somebody has laid stones along it; on the Docks' shingle
 * they have nailed short boards side by side.
 */
import { K, dice, pick } from "./paint.mjs";
import { M, Z } from "./plan.mjs";

/**
 * Finds them all: on from a crossing, down to the well, on from a path that stops. Leaves c.trails (each a list of points,
 * about a pixel apart) and c.lowered (where the kerb is let down for one).
 */
export function findTrails(c) {
  const { p } = c;
  c.trails = [];
  c.lowered = [];
  const grass = (x, y) => p.real(x, y) && p.ground(x, y) === M.grass && "gf".includes(p.letter(x, y));
  for (const l of p.links) {
    const r = p.roads.find((q) => q.across && q.y0 === l.y + 1 && l.x0 >= q.x0 && l.x1 <= q.x1);
    if (!r || !grass(l.x0, r.y1 + 1) || !grass(l.x1, r.y1 + 1)) continue;
    const way = walk(c, [l.x0, r.y1 + 1], (x, y) => y > r.y1 + 1);
    if (!way) continue;
    c.lowered.push([l.x0 * 16 - 2, (r.y1 + 1) * 16, (l.x1 + 1) * 16 + 2, (r.y1 + 1) * 16 + 2]);
    c.trails.push(smooth([[l.x0 * 16 + 16, (r.y1 + 1) * 16 - 2], ...way]));
  }
  for (const t of p.standing) {
    const [x, y] = [(t.tx + t.w / 2) * 16, (t.ty + t.h) * 16];
    const lane = [1, 2].find((n) => p.isLane(p.ground(t.tx, t.ty + t.h - 1 + n)));
    if (t.name === "well" && t.m === M.grass && lane) c.trails.push(smooth([[x - 4, y], [x + 1, y + lane * 16 - 14]]));
  }
  for (const m of [M.flag, M.path, M.cobble])
    for (const s of p.strips(m, 5)) {
      if (s.across || s.x1 - s.x0 !== 1) continue;
      for (const [y, dir] of [[s.y0 - 1, -1], [s.y1 + 1, 1]]) {
        if (!grass(s.x0, y) || !grass(s.x1, y) || y < 4) continue;
        const way = walk(c, [s.x0, y], (x, ty) => (ty - y) * dir > 0, 7);
        if (way) c.trails.push(smooth([[s.x0 * 16 + 16, y * 16 + (dir < 0 ? 20 : -4)], ...way]));
      }
    }
}

/** The shortest way over the grass from a tile to a lane that `there` accepts, as the middles of its tiles. */
function walk(c, [sx, sy], there, far = 14) {
  const { p } = c;
  const key = (x, y) => y * p.cols + x;
  const from = new Map([[key(sx, sy), null]]);
  const line = [[sx, sy, 0]];
  for (const [x, y, n] of line) {
    if (n > far) return null;
    for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
      const [a, b] = [x + dx, y + dy];
      if (!p.real(a, b) || from.has(key(a, b))) continue;
      if (p.isLane(p.ground(a, b)) && "prcw".includes(p.letter(a, b)) && there(a, b)) {
        const way = [[a * 16 + 8, b * 16 + 8 - dy * 6]];
        for (let q = key(x, y); q !== null; q = from.get(q)) way.unshift([(q % p.cols) * 16 + 8, Math.floor(q / p.cols) * 16 + 8]);
        return way;
      }
      if (p.ground(a, b) !== M.grass || !"gf".includes(p.letter(a, b))) continue;
      from.set(key(a, b), key(x, y));
      line.push([a, b, n + 1]);
    }
  }
  return null;
}

/** Feet cut every corner: the corners are halved three times over, then the line is laid out pixel by pixel. */
function smooth(way) {
  let line = way;
  for (let k = 0; k < 3; k++) {
    const next = [line[0]];
    for (let i = 1; i < line.length; i++) {
      const [[ax, ay], [bx, by]] = [line[i - 1], line[i]];
      next.push([ax * 0.75 + bx * 0.25, ay * 0.75 + by * 0.25], [ax * 0.25 + bx * 0.75, ay * 0.25 + by * 0.75]);
    }
    next.push(line[line.length - 1]);
    line = next;
  }
  const out = [];
  for (let i = 1; i < line.length; i++) {
    const [[ax, ay], [bx, by]] = [line[i - 1], line[i]];
    const n = Math.ceil(Math.abs(bx - ax) + Math.abs(by - ay));
    for (let k = 0; k < n; k++) out.push([ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n]);
  }
  return out;
}

const STONES = [
  ["..aaaa..", ".aabbbb.", "aabbbbbd", "abbbbbbd", ".bbbbdd.", "..dddd.."],
  [".aaaa..", "aabbbbd", "abbbbbd", "bbbbbdd", ".bdddd."],
  ["..aaaaa..", "aaabbbbbd", "abbbbbbbd", "bbbbbbbdd", ".bbbbddd.", "..dddd..."],
];
/** Lays them, after the grass. */
export function layTrails(c) {
  const { w, sheet, grass } = c;
  for (const way of c.trails) {
    const [x0, y0] = way[0].map(Math.round);
    const roll = dice(x0, y0, 895);
    if (c.zone(x0, y0 + 16) === Z.docks) {
      duckboards(c, way);
      continue;
    }
    for (const [x, y] of way) tread(c, Math.round(x), Math.round(y));
    let side = 1;
    for (let k = 7; k < way.length - 5; k += 11 + Math.floor(roll() * 4)) {
      const [x, y] = way[k].map(Math.round);
      const [ax, ay] = way[Math.max(0, k - 6)];
      const upright = Math.abs(way[Math.min(way.length - 1, k + 6)][1] - ay) >= Math.abs(way[Math.min(way.length - 1, k + 6)][0] - ax);
      side = -side;
      const art = STONES[Math.floor(roll() * 3)];
      const [X, Y] = [x - (art[0].length >> 1) + (upright ? side * 2 : 0), y - (art.length >> 1) + (upright ? 0 : side * 2)];
      const ok = (u, v) => grass[v * w + u] === 1;
      if (![[0, 0], [art[0].length - 1, 0], [0, art.length - 1], [art[0].length - 1, art.length - 1]].every(([u, v]) => ok(X + u, Y + v))) continue;
      for (let u = 1; u < art[0].length; u++) c.shade(X + u, Y + art.length);
      sheet.stamp(X, Y, art, { a: K.cream, b: K.stone3, d: K.stone2 }, roll() < 0.5);
    }
  }
}

/** The turf along it is thin and flat. */
function tread(c, x, y) {
  const { w, sheet, grass } = c;
  for (let v = -5; v <= 5; v++)
    for (let u = -8; u <= 8; u++) {
      const i = (y + v) * w + x + u;
      if (grass[i] && sheet.c[i] === K.g3 && (u * u) / 62 + (v * v) / 26 + c.fine[i] * 0.5 < 0.86) sheet.c[i] = K.g2h;
    }
}

/** Short boards close together, each across the way as it runs just there: some new, some silver, none quite the same length. */
function duckboards(c, way) {
  const on = (x, y) => c.tile(x, y) === M.grass;
  const TONES = [[K.s7, K.s5, K.s4], [K.s7, K.s5, K.s4], [K.s5h, K.s4h, K.s4], [K.stone2h, K.stone2, K.stone1]];
  const boards = [];
  for (let k = 2; k < way.length - 2; k += 6) {
    const [x, y] = way[k].map(Math.round);
    const [a, b] = [way[Math.max(0, k - 5)], way[Math.min(way.length - 1, k + 5)]];
    boards.push([x, y, Math.abs(b[1] - a[1]) >= Math.abs(b[0] - a[0]), 8 + pick(x, y, 2, 896), TONES[pick(y, x, 4, 897)]]);
  }
  // First all their shade, so that none falls on a board.
  for (const [x, y, upright, half] of boards)
    for (let a = -half; a <= half; a++) {
      if (upright) for (let v = 2; v < 5; v++) on(x + a + 1, y + v) && c.shade(x + a + 1, y + v);
      else for (const v of [0, 1]) for (let u = -2; u < 4; u++) on(x + u, y + half + v) && c.shade(x + u, y + half + v);
    }
  for (const [x, y, upright, half, [lit, face, low]] of boards)
    for (let a = -half; a < half; a++)
      for (let b = 0; b < 6; b++) {
        const [X, Y] = upright ? [x + a, y + b - 3] : [x + b - 3, y + a];
        if (!on(X, Y)) continue;
        const nail = b === 2 && (a === 3 - half || a === half - 4);
        c.sheet.put(X, Y, b === 5 ? K.s2 : nail ? K.s3 : b === 0 ? lit : b === 4 || (!upright && a === half - 1) ? low : face);
      }
}
