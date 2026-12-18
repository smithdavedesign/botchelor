/**
 * What happens to a street: repairs, puddles with somebody's sign in them, drains, manholes with a heart on the lid, and
 * what children draw when nobody is looking. road.mjs lays the street itself.
 */
import { K, chance, cut, dice, pick } from "./paint.mjs";
import { Z, isLamp, isTree } from "./plan.mjs";

const overlap = (a, b, m = 0) => a[0] < b[2] + m && a[2] > b[0] - m && a[1] < b[3] + m && a[3] > b[1] - m;
/** Is this box clear of everything painted on the road so far (crossings, the table, other marks)? */
export const isFree = (c, box, m = 0) => !c.avoid.some((b) => overlap(box, b, m));

const CHALK = {
  hopscotch: [
    "....wwwwwww....",
    "....w.....w....",
    "....w.ww..w....",
    "....w..w..w....",
    "....w.....w....",
    "wwwwwwwwwwwwwww",
    "w......w......w",
    "w..w...w..ww..w",
    "w..w...w...w..w",
    "w......w......w",
    "wwwwwwwwwwwwwww",
    "....w.....w....",
    "....w.ww..w....",
    "....w.....w....",
    "....wwwwwww....",
    "....w.....w....",
    "....w..w..w....",
    "....w..w..w....",
    "....w.....w....",
    "....wwwwwww....",
  ],
  heart: [
    "..ppp...ppp..",
    ".p...p.p...p.",
    "p.....p.....p",
    "p...........p",
    "p...........p",
    ".p.........p.",
    "..p.......p..",
    "...p.....p...",
    "....p...p....",
    ".....p.p.....",
    "......p......",
  ],
  oxo: [
    "....w....w....",
    ".b..w....w.pp.",
    "b.b.w....wp..p",
    ".b..w....w.pp.",
    "wwwwwwwwwwwwww",
    "....w.b.bw....",
    "....w..b.w....",
    "....w.b.bw....",
    "wwwwwwwwwwwwww",
    ".pp.w....w.b.b",
    "p..pw....w..b.",
    ".pp.w....w.b.b",
  ],
  cat: ["..w.......w..", ".w.w.....w.w.", ".w..wwwww..w.", ".w.........w.", ".w..w...w..w.", "ww.........ww", ".w....p....w.", "ww..w.w.w..ww", "..w..w.w..w..", "...wwwwwww..."],
  smile: ["..wwwww..", ".w.....w.", "w..w.w..w", "w.......w", "w.w...w.w", "w..www..w", ".w.....w.", "..wwwww.."],
  sun: ["......y......", "..y...y...y..", "...y.....y...", ".....yyy.....", "....y...y....", "...y.....y...", "yy.y.w.w.y.yy", "...y.....y...", "....y.w.y....", ".....yyy.....", "...y.....y...", "..y...y...y..", "......y......"],
  fish: ["....mmmmm....m", "..mm.....m..mm", ".m..w.....mm.m", "m..........m.m", ".m........mm.m", "..mm.....m..mm", "....mmmmm....m"],
  boat: ["......w......", "......pp.....", "......w.p....", "......w..p...", "......w...p..", "......pppppp.", "......w......", "wwwwwwwwwwwww", ".w.........w.", "..w.......w..", "...wwwwwww..."],
  snail: ["w.w...bbbbb...", ".w...b.....b..", ".w..b..bbb..b.", ".w..b.b...b.b.", ".w..b.b.b.b.b.", ".w..b..bb.b.b.", ".ww..b....b.b.", "..wwwwwwwwwwww"],
  flower: ["...ppppp...", "..p.....p..", ".pp.www.pp.", "p..w...w..p", "p..w...w..p", ".pp.www.pp.", "..p.....p..", "...ppppp...", ".....m.....", "..m..m.....", "...m.m.m...", "....mmm....", ".....m....."],
};
const DRAIN = ["oooooooooooo", "odsdsdsdsdso", "odsdsdsdsdso", "odsdsdsdsdso", "oooooooooooo"];

/** A round of pixels about (cx, cy) whose edge wanders. */
function blob(c, cx, cy, rx, ry, ok, fn) {
  for (let y = -ry - 2; y <= ry + 2; y++)
    for (let x = -rx - 2; x <= rx + 2; x++) {
      const [X, Y] = [cx + x, cy + y];
      if (!ok(X, Y)) continue;
      const d = (x * x) / (rx * rx) + (y * y) / (ry * ry) + c.fine[Y * c.w + X] * 0.3 + c.rough[Y * c.w + X] * 0.2;
      if (d < 1) fn(X, Y);
    }
}

/** Rain that has not dried: the sky lies in it in level strokes and, where there are signs (`pink`), one of them does too. */
export function puddle(c, cx, cy, rx, ry, ok, pink) {
  const { w, sheet } = c;
  const wet = new Set();
  const roll = dice(cx, cy, 471);
  blob(c, cx, cy, rx, ry, ok, (X, Y) => wet.add(Y * w + X));
  // Most have run together out of two.
  if (roll() < 0.7) {
    const side = roll() < 0.5 ? -1 : 1;
    blob(c, cx + side * Math.round(rx * 0.8), cy + (roll() < 0.5 ? 2 : -2), Math.round(rx * 0.55), ry - 1, ok, (X, Y) => wet.add(Y * w + X));
  }
  for (const i of wet) {
    const up = !wet.has(i - w) || !wet.has(i - 1);
    const low = !wet.has(i + w) || !wet.has(i + 1);
    sheet.c[i] = up ? K.road0 : low ? K.road2 : K.lilac;
  }
  const lay = (x0, y, n, k) => {
    for (let x = x0; x < x0 + n; x++) if (sheet.at(x, y) === K.lilac && wet.has(y * w + x)) sheet.put(x, y, k);
  };
  const left = cx - Math.round(rx * 0.66);
  lay(left + 3, cy - ry + 3, 3, K.white);
  lay(left + 2, cy - ry + 2, Math.round(rx * 0.8), K.lilacP);
  lay(left, cy - ry + 3, Math.round(rx * 0.95), K.lilacP);
  lay(left - 1, cy - ry + 4, Math.round(rx * 0.5), K.lilacP);
  if (!pink) return;
  const sign = cx + 2 + Math.floor(roll() * rx * 0.3);
  [[-1, 5, K.pinkL], [1, 8, K.pinkL], [3, 4, K.pinkP]].forEach(([y, n, k], j) => lay(sign - (n >> 1) + (j & 1), cy + y, n, k));
}

/** A mended place: newer and darker than the road round it, or older and paler, its edge crumbled, loose bits beside it. */
function patch(c, x0, y0, bw, bh, ok) {
  const { sheet } = c;
  const dark = pick(x0, y0, 3, 470) > 0;
  const inside = (x, y) => {
    // Nobody cut it straight: each side steps in and out a little.
    const [l, r] = [cut(y, 5, 2, 473, x0), cut(y, 6, 2, 474, x0)];
    const [t, b] = [cut(x, 8, 4, 475, y0), cut(x, 7, 4, 476, y0)];
    return x >= pick(l.i, x0, 3, 477) && x < bw - pick(r.i, x0, 4, 478) && y >= pick(t.i, y0, 2, 479) && y < bh - pick(b.i, y0, 3, 480);
  };
  for (let y = 0; y < bh; y++)
    for (let x = 0; x < bw; x++) {
      const [X, Y] = [x0 + x, y0 + y];
      if (!inside(x, y) || !ok(X, Y)) continue;
      const far = !inside(x, y - 1) || !inside(x - 1, y);
      sheet.put(X, Y, dark ? (far ? K.road0 : K.road0h) : far ? K.road1h : !inside(x, y + 1) ? K.road0h : K.road1h);
      if (c.fine[Y * c.w + X] > 0.62 && !far) sheet.put(X, Y, dark ? K.road1 : K.road2);
    }
  for (let k = 0; k < 5; k++) {
    const [X, Y] = [x0 + bw + pick(k, x0, 6, 481) - 2, y0 + bh - 5 + pick(k, y0, 8, 482)];
    if (ok(X, Y) && ok(X + 2, Y + 1)) sheet.stamp(X, Y, [["dd"], ["d.", "dd"]][k & 1], { d: dark ? K.road0h : K.road2 });
  }
}

function crack(c, x, y, roll, n, ok) {
  let dx = roll() < 0.5 ? 1 : -1;
  for (let i = 0; i < n; i++) {
    if (ok(x, y)) c.sheet.put(x, y, K.road0);
    if (i % 5 === 3 && roll() < 0.6 && ok(x + dx, y - 1)) c.sheet.put(x + dx, y - 1, K.road0);
    if (roll() < 0.62) x += dx;
    else if (roll() < 0.8) y++;
    else dx = -dx;
    if (roll() < 0.35) y++;
  }
}

/** The town's manhole: whoever ordered the lids was in a good mood. */
export function manhole(c, cx, cy, ok) {
  for (let y = -5; y <= 5; y++)
    for (let x = -7; x <= 7; x++) {
      const d = (x * x) / (7.4 * 7.4) + (y * y) / (5.4 * 5.4);
      if (d <= 1 && ok(cx + x, cy + y)) c.sheet.put(cx + x, cy + y, d > 0.72 ? (x + y < -3 ? K.road2 : K.road0) : K.road1);
    }
  c.sheet.stamp(cx - 3, cy - 2, [".dd.dd.", "ddddddd", "ddddddd", ".ddddd.", "..ddd..", "...d..."], { d: K.road0 }, false, ok);
}

export const drain = (c, x, y, ok) => c.sheet.stamp(x, y, DRAIN, { o: K.road0, d: K.slate1, s: K.slate3 }, false, ok);

/** Every three tiles or so, something; never the same thing twice in a row, and nobody draws the same picture twice. */
export function happenings(c, inRoad) {
  const { p, sheet } = c;
  const ok = (x, y) => inRoad(x, y, 5);
  const free = (box, m = 2) => isFree(c, box, m) && !p.doors.some((d) => overlap(box, [d.x - 14, d.y, d.x + 14, d.y + 22]));
  const claim = (box) => c.avoid.push(box);
  // A drawing half behind the crown of a tree or the head of a lamp reads as dirt on it.
  const crowns = p.things.filter((t) => isTree(t.name) || isLamp(t.name)).map((t) => [t.tx * 16 - (isLamp(t.name) ? 6 : 14), t.ty * 16 - 42, t.tx * 16 + (isLamp(t.name) ? 26 : 30), t.ty * 16 + 4]);
  const drawn = [];
  let turn = 0;
  for (const r of p.roads) {
    const [X0, X1, Y0, Y1] = [r.x0 * 16, (r.x1 + 1) * 16, r.y0 * 16, (r.y1 + 1) * 16];
    if (!r.across || X1 - X0 < 96) continue;
    const neon = p.zoneAt(r.x0 + 2, r.y0) === Z.neon;
    const mid = Y0 + Math.floor((Y1 - Y0) / 2);
    const kinds = r.back ? ["chalk", "patch", "puddle", "crack", "drain", "chalk", "manhole"] : neon ? ["puddle", "drain", "patch", "chalk", "puddle", "crack", "manhole"] : ["patch", "drain", "manhole", "puddle", "crack"];
    for (let x = X0 + 14; x < X1 - 30; x += 46) {
      const roll = dice(x, Y0, 490);
      const at = x + Math.floor(roll() * 18);
      const top = roll() < 0.5;
      const yy = top ? Y0 + 16 : mid + 5;
      const kind = kinds[turn++ % kinds.length];
      const room = (bw, bh, y = yy) => {
        const box = [at, y, at + bw, y + bh];
        if (!free(box)) return false;
        claim(box);
        return true;
      };
      if (kind === "puddle") {
        const rx = 9 + Math.floor(roll() * 7);
        const ry = 4 + Math.floor(roll() * 2);
        if (room(rx * 2 + 8, ry * 2 + 2)) puddle(c, at + rx + 4, yy + ry + 1, rx, ry, ok, neon);
      } else if (kind === "patch") {
        // Most of them were dug right across the middle of the road, and the line was never painted in again.
        const [bw, bh] = [24 + Math.floor(roll() * 18), 13 + Math.floor(roll() * 6)];
        const y = roll() < 0.6 ? mid - 5 - Math.floor(roll() * 5) : yy;
        if (room(bw, bh, y)) patch(c, at, y, bw, bh, ok);
      } else if (kind === "crack") {
        if (free([at - 14, yy - 2, at + 14, yy + 12], 0)) crack(c, at, yy, roll, 10 + Math.floor(roll() * 12), ok);
      } else if (kind === "manhole") {
        if (room(16, 12)) manhole(c, at + 8, yy + 6, ok);
      } else if (kind === "drain") {
        const y = top && !c.terraceAt(at, Y0) ? Y0 + 5 : Y1 - 9;
        if (free([at, y, at + 12, y + 5]) && inRoad(at, y + 2, 2) && inRoad(at + 11, y + 2, 2)) {
          drain(c, at, y, (X, Y) => inRoad(X, Y, 3));
          claim([at, y, at + 12, y + 5]);
        }
      } else {
        const names = (r.back ? ["hopscotch", "oxo", "boat", "snail", "flower"] : ["cat", "sun", "fish", "heart", "smile"]).filter((n) => !drawn.includes(n));
        if (!names.length) continue;
        const name = names[Math.floor(roll() * names.length)];
        const art = CHALK[name];
        // On the near side of the line, or on the far side if it is small enough to keep off the dashes.
        const rows = name === "hopscotch" ? [Y0 + 17] : art.length < 11 ? (top ? [mid - 2 - art.length, mid + 5] : [mid + 5, mid - 2 - art.length]) : [mid + 5];
        const spots = [0, 12, -12, 24, -24, 36, -36, 48, -48, 60, -60].flatMap((step) => rows.map((y) => [at + step, y, at + step + art[0].length, y + art.length]));
        const box = spots.find((b) => b[0] > X0 + 8 && b[2] < X1 - 8 && free(b) && !crowns.some((k) => overlap(b, k)));
        if (!box) continue;
        const faint = art.length < 14 ? 0.03 : 0.12;
        sheet.stamp(box[0], box[1], art, { w: K.white, p: K.pinkP, b: K.lilacP, y: K.sand2, m: K.sea4 }, false, (X, Y) => ok(X, Y) && chance(X, Y, 480) > faint);
        claim(box);
        drawn.push(name);
      }
    }
  }
}
