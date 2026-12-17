/**
 * Neon Mile's yards: the gaps between its houses, each with a floor of its own (worn checks, terrazzo with a brass star,
 * lilac slabs, asphalt with an arrow), and the lot where the food van stands. Last night's confetti has drifted into the
 * corners, and weeds only get a hold along the kerb.
 */
import { DOWN, K, chance, cut, dice, pick, scatter } from "./paint.mjs";
import { M } from "./plan.mjs";
import { slabAt } from "./plaza.mjs";
import { drain, manhole, puddle } from "./street.mjs";

export function paintYards(c) {
  const { p } = c;
  const FLOORS = [checks, terrazzo, slabs, asphalt, slabs];
  let turn = 0;
  for (const y of p.yards) {
    const box = [y.x0 * 16, y.y0 * 16, (y.x1 + 1) * 16, (y.y1 + 1) * 16];
    const on = (X, Y) => X >= box[0] && Y >= box[1] && X < box[2] && Y < box[3] && c.hard[Y * c.w + X] === M.yard && c.tile(X, Y) === M.yard;
    const pits = p.standing.filter((t) => /^(tree|pine)/.test(t.name) && on(t.tx * 16 + 8, t.ty * 16 + 8)).map((t) => [t.tx * 16 + 8, Math.min(box[3] - 10, t.ty * 16 + 11)]);
    const free = (x, y, rx, ry) => pits.every(([a, b]) => Math.abs(a - x) > rx + 14 || Math.abs(b - y) > ry + 9);
    (y.lot ? lot : FLOORS[turn++ % FLOORS.length])(c, box, on, free);
    for (const [cx, cy] of pits) pit(c, cx, cy, [Math.min(14, cx - box[0]), Math.min(14, box[2] - cx)]);
    walls(c, y, on);
    confetti(c, box, on);
  }
}

const fill = ([x0, y0, x1, y1], on, c, fn) => {
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (on(x, y)) c.sheet.put(x, y, fn(x - x0, y - y0, y * c.w + x));
};

/** Pink and cream, as in the milk bar's day, trodden grey down the middle. */
function checks(c, box, on) {
  const wide = box[2] - box[0];
  fill(box, on, c, (x, y, i) => {
    const pink = ((x >> 3) + (y >> 3)) & 1;
    const worn = 1 - Math.abs(x - wide / 2) / (wide / 2) + c.rough[i] * 0.5 + chance(x >> 3, (box[1] + y) >> 3, 900) * 0.5 > 1.14;
    if (x === 0 || x === wide - 1) return K.stone1;
    if (x % 8 === 7 || y % 8 === 7) return worn ? K.stone2 : pink ? K.plum4 : K.stone2;
    return worn ? (pink ? K.stone2h : K.stone3) : pink ? K.pinkP : K.cream;
  });
  drainAcross(c, box, on);
}

/** Cream terrazzo, its chips in the colours of the signs, and a five-pointed star let into it in brass. */
const BRASS = ["......h......", ".....hyh.....", ".....hyh.....", "....hyyyh....", "hhhhhyyyhhhhh", ".hyyyyyyyyyh.", "..hhyyyyyhh..", "...hyyyyyh...", "...hyyhyyh...", "..hyyh.hyyh..", "..hhh...hhh.."];
function terrazzo(c, box, on, free) {
  const wide = box[2] - box[0];
  fill(box, on, c, (x, y) => (x < 3 || x >= wide - 3 ? (x === 2 || x === wide - 3 ? K.honey : K.lilac) : y % 24 === 23 ? K.stone2 : K.stone3));
  const inner = (x, y) => on(x - 3, y) && on(x + 5, y);
  const CHIPS = [K.pinkL, K.lilac, K.sea3, K.white, K.stone1h, K.pinkP, K.white];
  scatter(...box, 7, 6, 901, (x, y, roll) => {
    if (inner(x, y) && y % 24 < 21) c.sheet.stamp(x, y, [["kk", ".k"], ["kk", "kk"], ["kkk", "kk."], [".k", "kk", "k."]][Math.floor(roll() * 4)], { k: CHIPS[Math.floor(roll() * CHIPS.length)] }, false, inner);
  });
  if (free(box[0] + wide / 2, box[3] - 34, 7, 6)) c.sheet.stamp(box[0] + wide / 2 - 7, box[3] - 40, BRASS, { h: K.honey, y: K.yellow });
  drainAcross(c, box, on);
}

/** Big lilac slabs with a lid in the middle of them. */
function slabs(c, box, on, free) {
  fill(box, on, c, (x, y) => lilac(box[0] + x, box[1] + y));
  const mid = (box[0] + box[2]) >> 1;
  if (box[2] - box[0] > 16 && free(mid, box[3] - 34, 9, 6)) manhole(c, mid, box[3] - 34, on);
}
const lilac = (x, y) => {
  const s = slabAt(x, y);
  const roll = pick(x - s.u, y - s.v, 12, 902);
  if (s.u === s.w - 1 || s.v === s.h - 1) return K.road1;
  return roll === 0 ? K.lilacP : roll < 4 ? K.road1h : K.road2;
};

/** Asphalt, for whoever delivers: an arrow that has seen better days and the wet under somebody's sign. */
const ARROW = ["....www....", "....www....", "....www....", "....www....", "....www....", "....www....", "....www....", "wwwwwwwwwww", ".wwwwwwwww.", "..wwwwwww..", "...wwwww...", "....www....", ".....w....."];
function asphalt(c, box, on, free) {
  const { w, sheet } = c;
  fill(box, on, c, (x, y, i) => (c.fine[i] > 0.66 ? K.road1 : c.fine[i] < -0.72 ? K.road0 : K.road0h));
  const mid = (box[0] + box[2]) >> 1;
  if (free(mid, box[3] - 18, 6, 7)) ARROW.forEach((row, j) => [...row].forEach((ch, u) => {
    const [x, y] = [mid - 5 + u, box[3] - 24 + j];
    if (ch === "w" && on(x, y) && c.fine[y * w + x] + c.rough[y * w + x] * 0.4 < 0.9) sheet.put(x, y, j > 6 && u > 5 ? K.stone3 : K.cream);
  }));
  if (free(mid - 3, box[3] - 44, 9, 5)) puddle(c, mid - 3, box[3] - 44, 9, 5, on, true);
  drain(c, box[0] + 3, box[3] - 7, on);
}

/** The food van's forecourt: lilac slabs, and chalk hearts to wait on as far as the trees let the line grow. */
function lot(c, box, on, free) {
  fill(box, on, c, (x, y) => lilac(box[0] + x, box[1] + y));
  const van = c.p.things.find((t) => t.name.startsWith("foodvan"));
  if (!van) return;
  const y = (van.ty + van.h) * 16 + 10;
  for (let k = 0; k < 3; k++) {
    const x = van.tx * 16 + van.w * 8 + 46 + k * 24;
    if (!free(x, y, 8, 5)) continue;
    for (let v = -6; v <= 6; v++)
      for (let u = -8; u <= 8; u++) {
        const d = (u * u) / 70 + (v * v) / 38;
        if (on(x + u, y + v) && d < 1 && c.fine[(y + v) * c.w + x + u] < 0.78) c.sheet.put(x + u, y + v, d > 0.68 ? K.white : K.road2);
      }
    c.sheet.stamp(x - 3, y - 2, [".pp.pp.", "ppppppp", "ppppppp", ".ppppp.", "..ppp..", "...p..."], { p: K.pinkL }, false, on);
  }
}

/** A channel across the mouth of a yard. */
function drainAcross(c, [x0, , x1, y1], on) {
  for (let x = x0; x < x1; x++)
    for (let v = 0; v < 4; v++) if (on(x, y1 - 11 + v)) c.sheet.put(x, y1 - 11 + v, v === 0 || v === 3 ? K.stone1 : x % 3 === 0 ? K.slate3 : K.slate1);
}

/** The house on the left keeps the sun off; along both walls things have stayed damp. */
function walls(c, yard, on) {
  const { p } = c;
  for (let ty = yard.y0; ty <= yard.y1; ty++)
    for (const [tx, dir] of [[yard.x0, 1], [yard.x1, -1]]) {
      if (p.letter(tx - dir, ty) !== "B") continue;
      for (let y = ty * 16; y < ty * 16 + 16; y++) {
        const deep = dir > 0 ? 4 + Math.round(c.slow[y * c.w + tx * 16] * 1.2) : 1;
        for (let u = 0; u < deep; u++) {
          const x = dir > 0 ? tx * 16 + u : tx * 16 + 15 - u;
          if (on(x, y)) c.sheet.put(x, y, DOWN[c.sheet.at(x, y)]);
        }
      }
    }
}

/** A tree in a yard has a round of earth of its own, with a stone edge: drawn in on the side where a wall or the kerb is near. */
function pit(c, cx, cy, [left, right]) {
  for (let y = -9; y < 9; y++)
    for (let x = -left; x < right; x++) {
      const u = (x + 0.5) / (x < 0 ? left : right);
      const d = u * u + ((y + 0.5) * (y + 0.5)) / 81;
      if (d >= 1) continue;
      const stone = cut(x * 2 + (y > 0 ? 60 : 0), 9, 3, 903, cx);
      let k;
      if (d > 0.74) k = x * 2 === stone.from || x * 2 === stone.from + 1 ? K.stone1 : x + y * 2 < 0 ? K.cream : y > 5 ? K.stone2 : K.stone3;
      else if (d > 0.6 && y < 0) k = K.s1;
      else {
        const grown = ((x - 1) * (x - 1)) / 96 + ((y - 2) * (y - 2)) / 26 + c.fine[(cy + y) * c.w + cx + x] * 0.3;
        k = grown < 0.8 ? K.g3 : grown < 1.15 ? K.g2 : K.s2;
      }
      c.sheet.put(cx + x, cy + y, k);
    }
  for (let x = 3 - left; x < right - 2; x++) c.shade(cx + x, cy + 9 - (x < 6 - left || x > right - 6 ? 1 : 0));
  for (const [x, y] of [[-Math.round(left / 2), 2], [Math.round(right / 2) - 2, 1]]) c.sheet.stamp(cx + x, cy + y, ["4..4", "n44n", ".nn."], { n: K.g2, 4: K.g4 });
}

/** What was thrown last night, swept into a drift along one wall and forgotten. */
function confetti(c, [x0, y0, x1, y1], on) {
  const roll = dice(x0, y0, 904);
  const BITS = [["kk"], ["kk"], ["k", "k"], ["k.", ".k"]];
  const PAPER = [K.pink, K.yellow, K.sea3, K.lilacP, K.white, K.pinkL, K.orange];
  for (let n = 0, many = 2 + Math.floor((x1 - x0) / 48); n < many; n++) {
    const cx = roll() < 0.5 ? x0 + 8 + roll() * 6 : x1 - 8 - roll() * 6;
    const cy = y1 - 14 - roll() * Math.min(60, y1 - y0 - 24);
    const fell = [];
    for (let k = 0; k < 15; k++) {
      const x = Math.round(cx + (roll() + roll() - 1) * 13);
      const y = Math.round(cy + (roll() + roll() - 1) * 11);
      if (!on(x, y) || !on(x + 1, y + 1) || fell.some(([a, b]) => Math.abs(a - x) < 3 && Math.abs(b - y) < 3)) continue;
      fell.push([x, y]);
      c.sheet.stamp(x, y, BITS[Math.floor(roll() * 4)], { k: PAPER[Math.floor(roll() * PAPER.length)] });
    }
  }
}
