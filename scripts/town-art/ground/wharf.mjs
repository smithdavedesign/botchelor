/**
 * What happens on a working quay: painted bays with their numbers, an anchor, a hatch with a ring in it, marks where
 * drums have stood, a puddle of diesel with all its colours, coils of rope; and along the edge bollards, old tyres for
 * the boats to lean on and a ladder down to the water. On the end of the pier somebody has painted a wind star.
 * boards.mjs lays the decks themselves.
 */
import { K, dice, pick } from "./paint.mjs";
import { M } from "./plan.mjs";

const DIGITS = {
  1: [".ww.", "www.", ".ww.", ".ww.", ".ww.", "wwww"],
  2: ["www.", "...w", "..ww", ".ww.", "ww..", "wwww"],
  3: ["www.", "...w", ".ww.", "...w", "...w", "www."],
  4: ["w..w", "w..w", "wwww", "...w", "...w", "...w"],
  5: ["wwww", "w...", "www.", "...w", "...w", "www."],
  6: [".ww.", "w...", "www.", "w..w", "w..w", ".ww."],
  7: ["wwww", "...w", "..ww", "..w.", ".ww.", ".w.."],
  8: [".ww.", "w..w", ".ww.", "w..w", "w..w", ".ww."],
};
const ANCHOR = ["...ww...", "..w..w..", "...ww...", "..wwww..", "...ww...", "...ww...", "w..ww..w", "ww.ww.ww", ".wwwwww.", "...ww..."];

export function trade(c, d) {
  const { p, sheet, w, h } = c;
  const px = sheet.c;
  const on = (x, y) => x >= 0 && y >= 0 && x < w && y < h && c.tile(x, y) === M.board;
  /** Paint that has been walked on: gone along the seams, and in patches. */
  const seams = new Set([K.s4, K.s4h, K.s3, K.stone1h, K.stone1]);
  const coat = (x, y, k, worn = 0.86) => {
    if (!on(x, y)) return;
    const i = y * w + x;
    if (c.fine[i] + c.rough[i] * 0.7 > worn) return;
    // A seam is one pixel wide: a dark plank's own colour is that of the next plank's joint.
    const seam = seams.has(px[i]) && ((px[i - 1] !== px[i] && px[i + 1] !== px[i]) || (px[i - w] !== px[i] && px[i + w] !== px[i]));
    px[i] = !seam ? k : k === K.yellow ? K.honey : K.stone2;
  };
  const line = (x0, y0, x1, y1, k) => {
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) coat(x, y, k);
  };
  const twice = (art, x, y, worn) => art.forEach((row, j) => [...row].forEach((ch, i) => ch === "w" && [0, 1].forEach((a) => [0, 1].forEach((b) => coat(x + i * 2 + a, y + j * 2 + b, K.cream, worn)))));

  // ---- the lanes where goods come and go ----
  const lanes = [];
  for (let ty = 0; ty < p.rows; ty++)
    for (let tx = 0; tx < p.cols; tx++) {
      const lane = (x, y) => p.real(x, y) && p.letter(x, y) === "w" && d.old(x, y);
      if (!lane(tx, ty) || lane(tx - 1, ty) || lane(tx, ty - 1)) continue;
      let x1 = tx;
      while (lane(x1 + 1, ty)) x1++;
      if (x1 - tx > 8) lanes.push({ tx, ty, x1, quay: d.sea(tx + 1, ty + 3) });
    }
  let number = 1;
  const THINGS = {
    /** A corner bracket each end and a number in the middle. */
    bay: {
      size: (quay) => [46, quay ? 18 : 28],
      draw(x, y, [bw, bh]) {
        for (const [cx, cy, dx, dy] of [[x, y, 1, 1], [x + bw, y, -1, 1], [x, y + bh, 1, -1], [x + bw, y + bh, -1, -1]]) {
          line(Math.min(cx, cx + dx * 9), dy > 0 ? cy : cy - 2, Math.max(cx, cx + dx * 9), dy > 0 ? cy + 2 : cy, K.cream);
          line(dx > 0 ? cx : cx - 2, Math.min(cy, cy + dy * 7), dx > 0 ? cx + 2 : cx, Math.max(cy, cy + dy * 7), K.cream);
        }
        twice(DIGITS[number], x + bw / 2 - 4, y + bh / 2 - 6, 1.15);
        number = (number % 8) + 1;
      },
    },
    anchor: { size: () => [16, 20], draw: (x, y) => twice(ANCHOR, x, y, 1.2) },
    hatch: { size: () => [27, 18], draw: (x, y) => hatch(c, x, y) },
    drums: { size: () => [28, 18], draw: (x, y) => drums(c, x, y, on) },
    spill: { size: () => [24, 12], draw: (x, y) => spill(c, x + 12, y + 6, on) },
    coil: { size: () => [30, 17], draw: (x, y) => coil(c, x + 12, y + 8, on, true) },
  };
  const ORDER = [["bay", "drums", "hatch", "bay", "coil", "spill"], ["coil", "bay", "spill", "bay", "anchor", "drums"], ["bay", "hatch", "coil", "bay", "spill", "drums", "bay"]];
  lanes.forEach(({ tx, ty, x1, quay }, n) => {
    const roll = dice(tx, ty, 640);
    const kinds = ORDER[n % ORDER.length];
    let turn = 0;
    for (let x = tx * 16 + 16 + Math.floor(roll() * 16); x < x1 * 16 - 20; ) {
      const thing = THINGS[kinds[turn % kinds.length]];
      const [tw, th] = thing.size(quay);
      const y = ty * 16 + 9 + Math.floor(roll() * Math.max(0, (quay ? 20 : 34) - th));
      let free = x + tw < (x1 + 1) * 16 - 6 && !p.doors.some((o) => o.y === ty * 16 && o.x + 17 > x && o.x - 17 < x + tw);
      for (let X = x >> 4; X <= (x + tw) >> 4; X++) for (let Y = y >> 4; Y <= (y + th) >> 4; Y++) if (p.letter(X, Y) !== "w") free = false;
      if (!free) {
        x += 8;
        continue;
      }
      thing.draw(x, y, [tw, th]);
      turn++;
      x += tw + 20 + Math.floor(roll() * 24);
    }
    if (quay) edge(c, d, { tx, ty: ty + 2, x1 }, line);
  });
  // Every jetty has a rope lying ready at its end.
  for (const s of p.strips(M.board, 6)) if (!s.across && s.x1 - s.x0 === 1 && d.sea(s.x0, s.y1 + 1)) coil(c, s.x0 * 16 + 15, s.y1 * 16 - 8, on);
  windStar(c, d);
}

/** The edge of the quay: a yellow line nobody minds, bollards, tyres and a ladder. */
function edge(c, d, { tx, ty, x1 }, line) {
  const { p } = c;
  const y0 = ty * 16;
  const over = (x0, x2) => {
    for (let x = x0 >> 4; x <= x2 >> 4; x++) if (!d.is(x, ty) || !d.sea(x, ty + 1) || p.letter(x, ty) !== "w") return false;
    return true;
  };
  const KINDS = [bollard, tyre, bollard, ladder, bollard, tyre, bollard, tyre];
  const stands = [];
  for (let x = tx * 16 + 22; x < x1 * 16; x += 40 + pick(x, ty, 12, 641)) if (over(x - 4, x + 18)) stands.push([x, KINDS[stands.length % KINDS.length]]);
  for (let x = tx * 16 + 8; x < x1 * 16 + 8; x += 22)
    if (pick(x, ty, 6, 640) && over(x, x + 13) && !stands.some(([a, kind]) => kind !== tyre && a < x + 15 && a + 11 > x)) line(x, y0 - 4, x + 13, y0 - 2, K.yellow);
  for (const [x, kind] of stands) kind(c, x, y0);
}

const IRON = { M: K.plum4, m: K.plum3, p: K.plum2, P: K.plum1, r: K.s7, R: K.s4 };
/** Iron: a flat wide head, somebody's mooring line three times round the neck, and a plate bolted to the beam. */
const BOLLARD = ["..MMMMm..", ".MmmmmmP.", "MmmmmmpPP", ".PPPPPPP.", ".prrrrRP.", ".pRRrRRP.", ".prrrrRP.", "..mppPP..", ".mppppPP.", "PPPPPPPPP"];
function bollard(c, x, y) {
  const { sheet } = c;
  for (let v = 4; v < 10; v++) c.shade(x + 8, y - 4 + v);
  for (let u = 3; u < 9; u++) c.shade(x + u, y + 6);
  sheet.stamp(x, y - 4, BOLLARD, IRON);
  if (pick(x, y, 3, 642) === 0) return;
  // The line: round the iron, over the beam and down to whatever lies there.
  const path = [[7, 1], [8, 2], [9, 3], [10, 4], [11, 5], [12, 6], [12, 7], [13, 8], [13, 9], [13, 10], [14, 11], [14, 12], [14, 13], [14, 14], [14, 15]];
  for (const [u, v] of path) {
    sheet.put(x + u + 1, y + v, v > 10 ? K.s3 : K.s4);
    sheet.put(x + u, y + v, v > 10 ? K.s4 : K.s7);
  }
}
const TYRE = ["..hhhh..", ".hhssss.", "hhs..sss", "hs....sk", "hs....sk", "hss..skk", ".ssskkk.", "..kkkk.."];
function tyre(c, x, y) {
  for (const u of [2, 5]) for (let v = 3; v < 7; v++) c.sheet.put(x + u, y + v, v === 3 ? K.s7 : K.s3);
  c.sheet.rect(x + 2, y + 9, 4, 4, K.s0);
  c.sheet.stamp(x, y + 7, TYRE, { h: K.slate3, s: K.slate1, k: K.coal });
}
function ladder(c, x, y) {
  for (let v = 2; v < 16; v++)
    for (let u = 0; u < 9; u++) {
      const rail = u < 2 || u > 6;
      if (rail) c.sheet.put(x + u, y + v, u === 0 || u === 7 ? (v < 4 ? K.s7 : K.s5) : K.s2);
      else if (v > 5 && v % 3 < 2) c.sheet.put(x + u, y + v, v % 3 ? K.s2 : K.s4);
    }
}

/** A trapdoor in the deck, its ring polished by hands. */
function hatch(c, x, y) {
  const { sheet } = c;
  const [W, H] = [26, 17];
  for (let v = 0; v < H; v++)
    for (let u = 0; u < W; u++) {
      const rim = u === 0 || v === 0 || u === W - 1 || v === H - 1;
      const strap = (u > 3 && u < 7) || (u > W - 8 && u < W - 4);
      let k = v % 5 === 0 ? K.s4 : K.s4h;
      if (strap) k = u === 4 || u === W - 7 ? K.slate4 : u === 6 || u === W - 5 ? K.slate2 : v % 5 === 3 ? K.slate1 : K.slate3;
      if (rim) k = v === H - 1 || u === W - 1 ? K.s7 : K.s3;
      else if (v === 1 || u === 1) k = K.s4;
      sheet.put(x + u, y + v, k);
    }
  sheet.stamp(x + 10, y + 5, [".hhh.", "hk.sk", "h...s", "hk.sk", ".sss."], { h: K.slate4, s: K.slate2, k: K.slate1 });
}

/** Where drums have stood the boards have kept their rings, one over the other. */
function drums(c, x, y, on) {
  const ring = (cx, cy) => {
    for (let v = -6; v <= 6; v++)
      for (let u = -8; u <= 8; u++) {
        const r = (u * u) / 60 + (v * v) / 36;
        if (r <= 1.02 && r > 0.66 && on(cx + u, cy + v) && c.fine[(cy + v) * c.w + cx + u] < 0.66) c.sheet.darken(cx + u, cy + v);
      }
  };
  ring(x + 8, y + 7);
  ring(x + 19, y + 11);
}

/** Diesel: a dark wet patch, and the colours that swim on it. */
function spill(c, cx, cy, on) {
  const { w, sheet } = c;
  const wet = new Set();
  for (let v = -6; v <= 6; v++)
    for (let u = -13; u <= 13; u++) {
      const [X, Y] = [cx + u, cy + v];
      if (!on(X, Y)) continue;
      const d = (u * u) / 110 + (v * v) / 22 + c.rough[Y * w + X] * 0.4 + c.fine[Y * w + X] * 0.2;
      if (d < 0.9) wet.add(Y * w + X);
    }
  for (const i of wet) sheet.c[i] = !wet.has(i - w) || !wet.has(i - 1) ? K.s3 : !wet.has(i + w) ? K.s5 : K.s4;
  for (const [u, v, n, k] of [[-6, -1, 6, K.lilac], [-5, 0, 7, K.pinkP], [1, 1, 6, K.sea3], [-3, 2, 5, K.lilac]]) for (let q = 0; q < n; q++) if (wet.has((cy + v) * w + cx + u + q) && wet.has((cy + v + 1) * w + cx + u + q)) sheet.put(cx + u + q, cy + v, k);
}

/** A coil of rope flat on the boards, three times round, and its end. */
function coil(c, cx, cy, on, tail = false) {
  const { sheet } = c;
  for (let v = -8; v <= 8; v++)
    for (let u = -11; u <= 11; u++) {
      const r = Math.sqrt((u * u) / 110 + (v * v) / 58);
      if (r > 1 || !on(cx + u, cy + v)) continue;
      const turn = r * 3 + 0.12;
      const t = turn - Math.floor(turn);
      const lit = u + v * 1.4 < 1;
      const twist = (((u + v + 40) >> 1) & 1) === 0;
      sheet.put(cx + u, cy + v, turn < 1 ? (t > 0.7 ? K.s2 : K.s3) : t < 0.34 ? K.s3 : lit ? (twist ? K.sand3 : K.s7) : twist ? K.s5 : K.s4h);
    }
  for (let u = -7; u < 9; u++) if (on(cx + u, cy + 8)) c.shade(cx + u, cy + 8);
  if (!tail) return;
  const TAIL = [[10, 3], [11, 4], [12, 5], [13, 5], [14, 5], [15, 4], [16, 4], [17, 4], [18, 5]];
  for (const [u, v] of TAIL)
    if (on(cx + u, cy + v + 1)) {
      sheet.put(cx + u, cy + v, u & 2 ? K.sand3 : K.s7);
      sheet.put(cx + u, cy + v + 1, K.s4);
    }
}

/** Eight points painted on the end of the pier: the long ones pink, with one side in the light. */
function windStar(c, d) {
  const { p } = c;
  const pier = p.strips(M.board, 10).find((s) => s.across && !d.old(s.x0, s.y0) && d.sea(s.x1 + 1, s.y1) && d.sea(s.x0, s.y1 + 1) && s.y1 - s.y0 > 2);
  if (!pier) return;
  const [cx, cy] = [pier.x1 * 16 - 26, pier.y1 * 16 - 16];
  const point = (along, off, long, wide) => along > 0 && along < long && Math.abs(off) < (long - along) * wide;
  for (let v = -23; v <= 23; v++)
    for (let u = -25; u <= 25; u++) {
      const [x, y] = [u + 0.5, (v + 0.5) * 1.12];
      const ring = Math.sqrt(x * x + y * y);
      let k = ring > 14.2 && ring < 15.4 ? K.cream : 0;
      const [a, b] = [(x + y) * 0.707, (x - y) * 0.707];
      for (const [along, off, lit] of [[a, b, b > 0], [-a, b, b > 0], [b, a, a < 0], [-b, a, a < 0]]) if (point(along, off, 13, 0.3)) k = lit ? K.cream : K.stone2;
      for (const [along, off, lit] of [[x, y, y < 0], [-x, y, y < 0], [y, x, x < 0], [-y, x, x < 0]]) if (point(along, off, 24, 0.24)) k = lit ? K.pinkL : K.pink;
      if (k) c.sheet.put(cx + u, cy + v, k);
    }
}
