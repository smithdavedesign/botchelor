/**
 * The beach, and what the wind and the visitors do to it. Sand drifts over whatever lies beside it (a road, the pier's
 * boards, a path) in a few full lobes with crumbs running out in front of them; the rest of it lies quiet, with ridges
 * the wind has combed up here and there, shells, footprints down from the steps, and what people draw with a toe.
 */
import { K, blur, dice, pick, scatter } from "./paint.mjs";
import { M } from "./plan.mjs";

const S = { 1: K.sand1, 2: K.sand2, 3: K.sand3, w: K.white, c: K.cream, p: K.pinkP, P: K.pinkL, t: K.terra3, T: K.terra2, n: K.stone2, N: K.stone1, l: K.lilacP };
/** What sand blows over. */
const FLOORS = [M.road, M.pave, M.board];

export function paintSand(c) {
  const { w, h, sheet } = c;
  const px = sheet.c;
  const sandy = c.mask((m) => m === M.sand);
  const beach = (c.beach = Uint8Array.from(sandy));
  const tongues = blown(c);
  const heap = heaped(c, sandy, tongues);
  for (let i = 0; i < beach.length; i++) {
    if (heap[i] > 0.53) beach[i] = 1;
    if (beach[i]) px[i] = K.sand2;
  }
  // Where a drift lies on something: the light on its upper left rim, its lower right one in shade, and that shade going
  // on over the floor.
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (beach[i]) {
        if (sandy[i]) continue;
        if (!beach[i + 1] || !beach[i + w]) px[i] = K.sand1;
        else if (!beach[i - 1] || !beach[i - w]) px[i] = K.sand3;
      } else if (heap[i] && (beach[i - w] || beach[i - 1] || beach[i - w - 1])) c.shade(x, y);
    }
  crumbs(c, tongues);
  const on = (x, y) => x >= 0 && y >= 0 && x < w && y < h && beach[y * w + x];
  ripples(c, on);
  windMarks(c, on);
  leavings(c, on);
}

/** Where sand has blown sideways over a kerb, a path or the boards: every few tiles down the join, two or three lobes. */
function blown(c) {
  const { p } = c;
  const out = [];
  for (const dx of [-1, 1])
    for (let tx = 0; tx < p.cols; tx++)
      for (let ty = 0; ty < p.rows; ty++) {
        const joins = (y) => p.real(tx + dx, y) && p.real(tx, y) && p.ground(tx, y) === M.sand && FLOORS.includes(p.ground(tx + dx, y));
        if (!joins(ty)) continue;
        let y1 = ty;
        while (joins(y1 + 1)) y1++;
        const roll = dice(tx, ty, 706 + dx);
        const x = dx > 0 ? (tx + 1) * 16 : tx * 16 - 1;
        for (let y = ty * 16 + 13 + Math.floor(roll() * 14); y < y1 * 16 + 4; y += 46 + Math.floor(roll() * 30)) {
          const main = { y, rx: 15 + roll() * 8, ry: 11 + roll() * 5 };
          const lobes = [main];
          for (const side of roll() < 0.5 ? [-1, 1] : [1, -1]) {
            const ry = 7 + roll() * 4;
            lobes.push({ y: y + side * (main.ry + ry) * (0.66 + roll() * 0.2), rx: main.rx * (0.5 + roll() * 0.25), ry });
            if (roll() < 0.45) break;
          }
          for (const l of lobes) l.y = Math.max(l.y, ty * 16 + 2 + l.ry); // whole ones: none cut off where the sand begins
          // Where something is set into the road just there (a crossing, a puddle) only a little has come over.
          const reach = x + dx * main.rx * 0.7;
          if (c.avoid.some((b) => Math.max(x, reach) > b[0] && Math.min(x, reach) < b[2] && y + main.ry > b[1] && y - main.ry < b[3])) for (const l of lobes) l.rx = 6;
          out.push({ x, y, dx, lobes });
        }
        ty = y1;
      }
  return out;
}

/** How much sand lies on each pixel of floor beside the beach: over 0.53 it hides it. Lobes that touch run together. */
function heaped(c, sandy, tongues) {
  const { p, w, h } = c;
  const heap = new Float32Array(w * h);
  const soft = blur(sandy, w, h, 5, 2);
  const takes = (x, y) => {
    const [tx, ty] = [x >> 4, y >> 4];
    if (!FLOORS.includes(p.mat[ty * p.cols + tx])) return false;
    // It blows sideways: a wall to the north keeps it down, and wet sand doesn't blow at all.
    const beside = (p.real(tx - 1, ty) && p.ground(tx - 1, ty) === M.sand) || (p.real(tx + 1, ty) && p.ground(tx + 1, ty) === M.sand);
    return beside && c.shore.dry(x, y);
  };
  for (let i = 0; i < heap.length; i++) {
    if (sandy[i] || soft[i] < 0.02) continue;
    const x = i % w;
    if (takes(x, (i - x) / w)) heap[i] = soft[i] + Math.max(0, c.slow[i] - 0.3) * 0.3;
  }
  for (const { x, dx, lobes } of tongues)
    for (const { y, rx, ry } of lobes)
      for (let Y = Math.max(0, Math.ceil(y - ry)); Y < Math.min(h, y + ry); Y++)
        for (let k = 0; k < rx; k++) {
          const X = x + dx * k;
          if (X < 0 || X >= w || !takes(X, Y)) continue;
          const [u, v] = [k / rx, (Y - y) / ry];
          heap[Y * w + X] += Math.max(0, 1 - u * u - v * v) * 0.95;
        }
  return heap;
}

/** What has been carried on past the end of a drift: crumbs, smaller and fewer the further they went. */
function crumbs(c, tongues) {
  const { w, h, sheet, beach } = c;
  const BIG = [[".22", "221"], ["22.", "221"], ["22", "21"]];
  const SMALL = [["21"], ["22"]];
  const bare = (x, y) => x >= 0 && y >= 0 && x < w && y < h && !beach[y * w + x] && FLOORS.includes(c.tile(x, y)) && c.shore.dry(x, y);
  for (const { x, y, dx, lobes } of tongues) {
    const roll = dice(x, y, 707);
    const reach = lobes[0].rx * 0.7;
    for (let k = 0; k < 8; k++) {
      const far = roll();
      const X = Math.round(x + dx * (reach * 0.5 + 3 + far * far * 17));
      const Y = Math.round(y + (roll() - 0.5) * 40 * (1 - far * 0.4));
      const set = k < 4 ? BIG : SMALL;
      const art = set[Math.floor(roll() * set.length)];
      if (!bare(X - 1, Y - 1) || !bare(X + 3, Y + 2) || !bare(X - 1, Y + 2) || !bare(X + 3, Y - 1)) continue;
      sheet.stamp(X, Y, art, S);
    }
  }
}

/** Long low ridges the wind has combed up: a lit crest and a line of shade under it, two or three side by side. */
function ripples(c, on) {
  const { w, h, sheet } = c;
  scatter(0, 0, w, h, 76, 40, 712, (cx, cy, roll) => {
    if (!on(cx - 14, cy - 4) || !on(cx + 14, cy + 12) || roll() > 0.72) return;
    const rows = 2 + Math.floor(roll() * 2);
    const tilt = (roll() - 0.5) * 0.22;
    for (let j = 0; j < rows; j++) {
      const long = 16 + Math.floor(roll() * 22);
      const x0 = cx - (long >> 1) + Math.floor((roll() - 0.5) * 18);
      for (let i = 0; i < long; i++) {
        const X = x0 + i;
        const u = i / long - 0.5;
        const Y = cy + j * 5 + Math.round(u * u * 7 + (i - long / 2) * tilt + c.rough[Math.max(0, Math.min(h - 1, cy + j * 5)) * w + Math.max(0, Math.min(w - 1, X))] * 0.9);
        if (!on(X, Y) || !on(X, Y + 2)) continue;
        sheet.put(X, Y, K.sand3);
        if (i > 2 && i < long - 4 && c.fine[Y * w + X] > -0.35) sheet.put(X + 1, Y + 1, K.sand1);
      }
    }
  });
}

/** Small marks of the wind, gathered in patches. */
function windMarks(c, on) {
  const { w, h, sheet } = c;
  scatter(0, 0, w, h, 14, 9, 710, (x, y, roll) => {
    if (!on(x - 1, y) || !on(x + 8, y + 2) || !on(x, y - 1) || roll() > 0.3 + c.broad[y * w + x] * 0.55) return;
    const r = roll();
    const art = r < 0.34 ? [".333.", "3...3"] : r < 0.56 ? ["..1111", "11...."] : r < 0.72 ? ["333"] : ["1111..", "....11"];
    sheet.stamp(x, y, art, S, roll() < 0.5, on);
  });
}

/** What the tide and the visitors leave: shells, a starfish, pebbles. */
function leavings(c, on) {
  const { w, h, sheet } = c;
  const THINGS = [
    [".p.", "pPp", "ppp"],
    ["ww", "cw"],
    ["..t..", "ttTtt", ".ttt.", ".t.t."],
    ["nN"],
    ["cc.", "ncn"],
    ["l", "w"],
    [".pp", "ppP"],
  ];
  scatter(0, 0, w, h, 52, 30, 720, (x, y, roll) => {
    if (!on(x, y) || !on(x + 5, y + 4) || roll() > 0.62) return;
    sheet.stamp(x, y, THINGS[Math.floor(roll() * THINGS.length)], S, roll() < 0.5, on);
  });
}

/** Drawn with a toe: a heart with an arrow through it, then noughts and crosses. */
const DRAWN = [
  ["....ddd...ddd.....", "...dlllddd.lld....", "..dl.....dl...d..d", "..dl......l...dldd", "..dl.........ldddd", "...dl.......dd.ddd", "....dl....ddd.....", "...dddldddl.d.....", "dddl..dl...d......", "dl.....dl.d.......", "........dd........"],
  [".....d.....d.....", ".d.d.d.....d..dd.", "..d..dl....d.d..d", ".d.d.d.....d.d..d", ".....d....d...dd.", "dddddddddddddddd.", "..ll.d.llld.lll.d", ".....d.d.d.d.....", ".....d..d..dl....", "....d..d.d.d.....", "....d......d.....", ".dddddddddddddddd", "d.dd..lll..d.ll..", ".d..d......d.d.d.", ".d..d......d..d..", "..dddl....d..d.d.", "....d.....d......"],
];
const TOE = { d: K.sand1, l: K.sand3 };

/** Where people go down to the sea: footprints from the foot of the steps, and what they drew when they got there. */
export function paintPrints(c) {
  const { p, w, h, sheet } = c;
  const on = (x, y) => x >= 0 && y >= 0 && x < w && y < h && c.beach[y * w + x] && !c.water[y * w + x];
  const taken = (x, y) => p.standing.some((t) => x > t.tx * 16 - 6 && x < (t.tx + t.w) * 16 + 6 && y > t.ty * 16 - 10 && y < (t.ty + t.h) * 16 + 4);
  const print = (x, y, left) => {
    if (on(x, y) && on(x + 2, y + 4) && !taken(x, y)) sheet.stamp(x, y, ["dd", "dd", ".d", "ll"], TOE, left, on);
  };
  for (const s of c.steps) {
    const roll = dice(s.x0, s.y, 780);
    let x = (s.x0 + s.x1) / 2 + Math.floor(roll() * 10) - 5;
    let y = s.y + 12;
    let dx = (roll() - 0.5) * 3;
    for (let n = 0; n < 16; n++) {
      print(Math.round(x) + (n & 1 ? 2 : -3), Math.round(y), n & 1);
      x += dx;
      y += 5;
      dx += (roll() - 0.5) * 2;
      if (dx > 3.4 || dx < -3.4) dx *= 0.4;
      if (!on(Math.round(x), Math.round(y) + 8)) break;
    }
  }
  const spots = [];
  scatter(0, 0, w, h, 60, 22, 790, (x, y, roll) => {
    if (spots.length >= DRAWN.length * 2 || roll() > 0.8) return;
    const art = DRAWN[spots.length % DRAWN.length];
    for (const [X, Y] of [[x - 2, y - 2], [x + art[0].length + 2, y - 2], [x - 2, y + art.length + 2], [x + art[0].length + 2, y + art.length + 3]]) if (!on(X, Y) || taken(X, Y)) return;
    if (taken(x + 9, y + 6) || c.steps.some((s) => x > s.x0 - 30 && x < s.x1 + 12 && y > s.y && y < s.y + 60) || spots.some(([a, b]) => Math.abs(a - x) < 190 && Math.abs(b - y) < 90)) return;
    if (p.doors.some((d) => Math.abs(d.x - x - 8) < 40 && Math.abs(d.y - y) < 34)) return;
    spots.push([x, y]);
    sheet.stamp(x, y, art, TOE, false, on);
  });
}

/**
 * Dune grass: where the wind drops its sand (at the foot of a wall, along a kerb, out on the point) something always
 * takes hold. Long pale blades leaning inland, sea pinks in some of them.
 */
export function paintDunes(c) {
  const { p, w, h } = c;
  const dry = (x, y) => x >= 0 && y >= 0 && x < w && y < h && c.beach[y * w + x] && !c.water[y * w + x] && !c.wall[y * w + x];
  const taken = (x, y) => p.standing.some((t) => t.m === M.sand && x > t.tx * 16 - 9 && x < (t.tx + t.w) * 16 + 9 && y > t.ty * 16 - 2 && y < (t.ty + t.h) * 16 + 9) || p.doors.some((d) => Math.abs(d.x - x) < 30 && y > d.y - 6 && y < d.y + 26) || c.steps.some((s) => x > s.x0 - 9 && x < s.x1 + 9 && y > s.y - 8 && y < s.y + 34);
  const spots = [];
  const add = (x, y, n, salt) => {
    if (dry(x, y) && dry(x + n * 2, y + 1) && dry(x, y + 6) && !taken(x + n, y)) spots.push([x, y, n, salt]);
  };
  for (let ty = 1; ty < p.rows; ty++)
    for (let tx = 0; tx < p.cols; tx++) {
      if (p.ground(tx, ty) !== M.sand) continue;
      const over = p.ground(tx, ty - 1);
      const r = pick(tx, ty, 60, 795);
      // Against the wall, in twos and threes.
      if ((over === M.pave || over === M.road) && r < 17) {
        const foot = ty * 16 + (over === M.pave ? 10 : 7);
        add(tx * 16 + (r % 7), foot + (r % 3), 4 + (r % 4), r);
        if (r % 3) add(tx * 16 + 11 + (r % 5), foot + 2 + (r % 4), 2 + (r % 3), r + 60);
      }
      for (const dx of [-1, 1]) {
        if (!p.real(tx + dx, ty) || ![M.road, M.pave].includes(p.ground(tx + dx, ty))) continue;
        const q = pick(tx + dx, ty, 60, 796);
        if (q > 24) continue;
        const x = dx > 0 ? tx * 16 + 4 + (q % 4) : tx * 16 + 1 + (q % 3);
        add(x, ty * 16 + 3 + (q % 9), 3 + (q % 3), q + 120);
        if (q % 2) add(x - dx * (5 + (q % 4)), ty * 16 + 9 + (q % 8), 2 + (q % 3), q + 180);
      }
    }
  spots.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  for (const [x, y, n, salt] of spots) marram(c, x, y, n, salt);
}

/** Drawn by hand: blades that fan out from one root and arch over, the light on their tips. */
const MARRAM = [
  ["..4..4.", "4.3.43.", ".3433..", ".32323.", "..2122.", "...11.."],
  [".....4..4", "..4.43.3.", "4.3.3.43.", ".3.33233.", ".3232323.", "..22122..", "...111..."],
  ["....4......", ".4..3...4..", "..3.34.43..", "4.32.3.3..4", ".3.323233.3", "..32323223.", "...2212122.", "....11111.."],
  ["...4.....4...", ".4.3..4..3.4.", "..3.3.34.3.3.", "4.32.334.332.", ".3.323232323.", "..322321222..", "...22121122..", "....1111.1..."],
];
/** One tuft standing on (x, y), its shade on the sand to the right of it. */
export function marram(c, x, y, n, salt) {
  const { sheet } = c;
  const roll = dice(x, y, 797 + salt);
  const art = MARRAM[Math.max(0, Math.min(MARRAM.length - 1, n - 3 + (roll() < 0.3 ? 1 : 0)))];
  const wide = art[0].length;
  for (let u = 2; u < wide + 1; u++) sheet.put(x + u, y + 1, K.sand1);
  for (let u = 4; u < wide; u++) sheet.put(x + u, y + 2, K.sand1);
  sheet.stamp(x, y + 1 - art.length, art, { 1: K.g1, 2: K.g2, 3: K.g3, 4: K.g4 }, roll() < 0.5);
  if (salt % 3 === 0) for (let k = 0; k < wide >> 2; k++) sheet.stamp(x + 1 + k * 4 + Math.floor(roll() * 2), y - art.length + 1 + Math.floor(roll() * 3), ["PP", "pP"], S);
}
