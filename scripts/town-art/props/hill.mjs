/**
 * The Heights: what the film crew has left standing about the garden, and two neighbours who are only looking.
 * Modelled with the same tools as the quay (props/docks.mjs).
 */
import { LIGHT, P, shade } from "../palette.mjs";
import { Pix } from "../pix.mjs";
import { MOONLIGHT, PAINT, Toy, add, awning, ball, clay, finish, ground, inOval, indoors, lampOn, pipe, shape, slab, standing, tub, turned, underfoot, wheel } from "./docks.mjs";
import { Tones, crown } from "./trees.mjs";

const { floor, max, round, sqrt } = Math;

// ---- The make-up trailer ----

/** Polished aluminium: the sky on its shoulders, a dark line where the hedge is, the lawn in its belly. */
const polished = (nx, ny, tone) => {
  const e = ny + nx * 0.3;
  if (e < -0.86) return P.slate3;
  if (e < -0.62) return P.slate4;
  if (e < -0.3) return P.white;
  if (e < -0.06) return P.sea4;
  if (e < 0.16) return tone > 2 ? P.white : P.slate4;
  if (e < 0.4) return P.slate3;
  if (e < 0.62) return P.slate2;
  if (e < 0.84) return P.slate3;
  return P.slate2;
};
const STAR = ["....y....", "...yY....", "...yYy...", "YYYYYYyyy", ".YYYYYyh.", "..YYYyh..", ".YYYyyhh.", ".YYh.hhh.", ".h.....h."];
const STARLET = [
  "..qPPqqPPqqPPq.",
  "..pPPppPPppPPp.",
  ".qqhhhhhhhhhhqq",
  ".PPhmmmmmmmmhPP",
  ".pphmCCmmCCmhpp",
  ".qqmCGGCCGGCmqq",
  "...mCGGCCGGCm..",
  "...mmCCnnCCmm..",
  "...mmmmmmmmmm..",
  "....mmmkkmmm...",
  ".....mmmmmm....",
  "..wwwwssssswww.",
  ".wwwwwwsswwwwww",
];

const SLIPPERS = [".ww...ww...", "wPPw.wPPw..", "pPPppPPPpp.", "ppppppppppp", ".qqqqq.qqqq"];

/**
 * The make-up trailer: a silver loaf with a star on its door. Whoever is in there will be ready in five minutes. `dark`
 * is the shadow's colour on whatever it is parked on (its wheels stand on the lane's flags).
 */
function trailer(dark) {
  const t = new Toy(88, 64);
  // the hitch and its little wheel, the wheel on the far side
  add(t, 0, 43, 18, 21, (l) => {
    pipe(l, [[16, 3], [4, 6]], 1.6, PAINT.iron);
    ball(l, 3.4, 5.4, 2.6, PAINT.chrome);
    l.rect(8, 6, 2, 9, P.slate2);
    wheel(l, 9, 16.5, 3, PAINT.steel);
  }, { cast: null });
  t.rect(22, 50, 52, 7, P.coal);
  // the body: polished, seamed, and a pink line round its waist
  const [W, H, R] = [77, 46, 20];
  add(t, 8, 8, 79, 48, (l) => {
    shape(l, 0, 0, W, H, (x, y) => {
      const qx = max(R - x, x - (W - R));
      const qy = max(R - y, y - (H - R));
      const sx = x < W / 2 ? -1 : 1;
      const sy = y < H / 2 ? -1 : 1;
      const d = qx > 0 && qy > 0 ? sqrt(qx * qx + qy * qy) : max(qx, qy, 0);
      if (d > R) return null;
      const k = (d / R) * (d / R) * 0.98;
      const [nx, ny] = qx > 0 && qy > 0 ? [(sx * qx) / d, (sy * qy) / d] : qx > qy ? [sx, 0] : [0, sy];
      return [nx * k, ny * k, nx * k, ny * k + (y - H * 0.55) * 0.006];
    }, polished);
    for (let x = 0; x < W; x++)
      for (let y = 34; y < 38; y++) if (l.solid(x, y)) l.set(x, y, y === 34 ? P.pinkL : y === 37 ? P.berry : x < 6 ? P.pinkL : x > 66 ? P.berry : P.pink);
    for (const x of [24, 57]) for (let y = 2; y < H - 1; y++) if (l.solid(x, y) && (y < 34 || y > 37)) l.set(x, y, y < 8 || y > 38 ? P.slate2 : P.slate3);
  });
  // up top: a vent, and an aerial that gets one channel
  add(t, 60, 3, 13, 9, (l) => tub(l, 0, 1, 12, 4, 3, PAINT.steel, { r: 2 }), { cast: [1, 1] });
  // the window, its ring of mirror bulbs, and somebody behind it
  add(t, 34, 13, 32, 27, (l) => slab(l, 0, 0, 31, 25, PAINT.pink, { r: 7, puff: 2.5 }), { cast: [1, 2] });
  const pane = [38, 17, 23, 17];
  for (let y = 0; y < pane[3]; y++)
    for (let x = 0; x < pane[2]; x++) {
      const [a, b] = [max(3 - x - 0.5, x + 0.5 - (pane[2] - 3), 0), max(3 - y - 0.5, y + 0.5 - (pane[3] - 3), 0)];
      if (a * a + b * b > 9) continue;
      t.set(pane[0] + x, pane[1] + y, x + y < 11 ? P.sea4 : x + y < 24 ? P.sea3 : P.sea2).glow(pane[0] + x, pane[1] + y, x + y < 20 ? LIGHT.window.hot : LIGHT.window.core, "window", 2);
    }
  add(t, 42, 21, 15, 13, (l) => l.stamp(0, 0, STARLET, { q: P.berry, P: P.pinkL, p: P.pink, h: P.s2, m: P.sea4, C: P.g2, G: P.g4, n: P.sea3, k: P.berry, s: P.s5, w: P.white }), { cast: null });
  indoors(t, 41, 20, 17, 14);
  for (const [x, y] of [[37, 14], [43, 13], [49, 13], [55, 13], [61, 14], [34, 19], [34, 25], [34, 31], [63, 19], [63, 25], [63, 31]]) {
    t.rect(x, y, 3, 3, P.yellow).set(x, y, P.white).set(x + 1, y, P.sand3).set(x, y + 1, P.sand3).set(x + 2, y + 2, P.honey);
    for (const [a, b] of [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1], [0, 2], [1, 2], [2, 2]]) t.glow(x + a, y + b, a === 1 && b === 1 ? LIGHT.window.hot : a + b < 3 ? LIGHT.window.hot : LIGHT.window.core, "window", 3);
  }
  // the door, its star, its awning and the folding step
  add(t, 15, 20, 16, 33, (l) => {
    slab(l, 0, 0, 15, 31, PAINT.pink, { r: 5, puff: 2 });
    l.rect(12, 18, 2, 3, P.yellow);
  }, { cast: null });
  add(t, 18, 25, 9, 9, (l) => l.stamp(0, 0, STAR, { y: [P.yellow, LIGHT.amber.core], Y: [P.sand3, LIGHT.amber.hot], h: [P.honey, LIGHT.amber.core] }), { cast: [1, 1] });
  t.lamps.push([22, 29, "amber", 7]);
  add(t, 13, 13, 21, 11, (l) => awning(l, 0, 1, 19, 4, 4, PAINT.pink, 5), { cast: [1, 2] });
  add(t, 13, 52, 20, 12, (l) => {
    l.rect(2, 3, 1, 8, P.slate2).rect(16, 3, 1, 8, P.slate2);
    tub(l, 2, 0, 15, 3, 2, PAINT.steel, { r: 1 });
    tub(l, 0, 5, 19, 3, 3, PAINT.steel, { r: 1 });
  }, { cast: null });
  add(t, 45, 45, 20, 19, (l) => {
    shape(l, 0, 0, 18, 9, (x, y) => (((x - 9) * (x - 9)) / 81 + ((y - 9) * (y - 9)) / 81 <= 1 ? [0, -0.3, 0, 0] : null), PAINT.iron);
    wheel(l, 9, 11, 7, PAINT.chrome);
  }, { cast: null });
  add(t, 35, 57, 11, 6, (l) => l.stamp(0, 0, SLIPPERS, { p: P.pinkL, P: P.pinkP, q: P.pink, w: P.white }), { cast: null });
  finish(t);
  // its shadow on the ground it stands on, a step deeper under its belly: no pad of grass on the lane's paving
  ground(t.day, (x, y) => inOval(x, y, 46, 58, 37, 5.5), (x) => shade(dark(x)));
  ground(t.day, (x, y) => inOval(x, y, 48, 59, 42, 7), dark);
  return t;
}

// ---- The set ----

/** A film reel: bright tin with holes in it, and a hub. */
function reel(t, cx, cy, r) {
  ball(t, cx, cy, r, (u, v, tone) => {
    for (const [a, b] of [[0, -0.55], [0.5, 0.28], [-0.5, 0.28]]) if ((u / r - a) * (u / r - a) + (v / r - b) * (v / r - b) < 0.075) return P.plum1;
    return u * u + v * v < 1.6 ? P.yellow : PAINT.steel[max(1, tone)];
  }, { shine: false });
  return t;
}
/** The squirrel from the picnic table. On weekdays she works. */
const SQUIRREL = [
  "...q...q...",
  "..oO..oO...",
  "..oOKKoOK..",
  ".KKOOOOOoK.",
  ".KOOOOOOOo.",
  ".PPPOOkwOo.",
  ".PpPOOkkOOo",
  ".PpPoOOOccn",
  ".PPPoOcccc.",
  "..ooOOccc..",
  "...qoOcc...",
  "..qoOOccc..",
  ".qooOcccoo.",
  ".qoOcccoOOO",
  ".qoOccccoo.",
  ".qoOcccc...",
  ".qooccccc..",
  ".qqoocccoo.",
  ".qqooooooo.",
  "..qqoooqoo.",
  "..ooOO.oOO.",
];
/** The glass at the front, in its hood. */
const LENS = [
  "....HHH.",
  "..HHgGGH",
  ".HHgGWGH",
  "HHHgGWGH",
  "HHhgGGGH",
  "HHhggGGH",
  "HHhsgGGH",
  "HHhsggGH",
  "hhhssgGH",
  ".hhhssgH",
  "..hhhHH.",
];

/** The camera: older than the film it shoots, on a pedestal with wheels. Its operator has her own cans to stand on. */
function filmcamera(dark) {
  const t = new Toy(40, 58);
  // a tail that has been in more shots than the cast; film cans, stacked
  add(t, 0, 12, 18, 28, (l) => pipe(l, [[13, 23], [7, 23.6], [4.4, 18], [3.8, 12], [3.4, 8], [2, 5.4]], (k) => 1.5 + 7 * k * (1 - k) * (1.3 - k), [P.wine, P.terra1, P.terra1, P.terra2, P.terra2, P.terra3]), { cast: null });
  for (const [y, p] of [[47, PAINT.steel], [43, PAINT.terra], [39, PAINT.steel], [35, PAINT.aqua]]) add(t, 7, y, 15, 11, (l) => turned(l, 7, 3.2, [[0, 6.2], [3.4, 6.2]], p), { cast: null });
  // the pedestal: a base on wheels, a column, a collar
  for (const x of [24, 35]) add(t, x - 4, 49, 9, 9, (l) => wheel(l, 4, 4.4, 3.4, PAINT.steel), { cast: null });
  add(t, 20, 43, 20, 12, (l) => tub(l, 0, 0, 19, 5, 5, PAINT.plum, { r: 4 }));
  add(t, 24, 24, 11, 26, (l) => turned(l, 5, 2, [[0, 2.6], [14, 2.6], [15, 3.6], [21, 3.8]], (u, v, tone) => (v > 13.5 && v < 16 ? PAINT.gold : PAINT.steel)[tone]));
  // the camera itself, tilted back to get the whole house in: two reels, a trunk with brass corners, a lens in a hood
  add(t, 17, 2, 14, 14, (l) => reel(l, 6, 6.4, 5.8), { cast: null });
  add(t, 27, 0, 12, 13, (l) => reel(l, 5.2, 5.4, 5), { cast: null });
  add(t, 19, 10, 21, 24, (l) => {
    const flat = new Toy(21, 20);
    add(flat, 13, 3, 8, 11, (f) => f.stamp(0, 0, LENS, { H: P.plum1, h: P.ink, g: P.sea2, G: P.sea3, W: P.sea4, s: P.sea1 }), { cast: null });
    add(flat, 0, 0, 16, 17, (f) => {
      tub(f, 0, 0, 16, 3, 13, PAINT.plum, { r: 2 });
      for (const [x, y, c, d] of [[1, 4, P.yellow, P.honey], [1, 12, P.yellow, P.honey], [12, 4, P.honey, P.s3], [12, 12, P.honey, P.s3]]) f.rect(x, y, 3, 3, d).rect(x, y, 2, 2, c);
      f.rect(5, 6, 6, 8, P.plum1).rect(5, 6, 5, 7, P.plum3).rect(5, 6, 5, 1, P.plum4).rect(8, 9, 2, 2, P.honey);
    }, { cast: null });
    for (let x = 0; x < 21; x++) for (let y = 0; y < 20; y++) l.set(x, y + 4 - round(x / 5), flat.get(x, y));
  }, { cast: [0, 2] });
  // what she looks into, and the light that says quiet please
  add(t, 19, 21, 5, 5, (l) => l.rect(0, 0, 4, 4, P.coal).rect(0, 0, 4, 1, P.slate2), { cast: null });
  add(t, 33, 10, 5, 5, (l) => ball(l, 2, 2, 2, PAINT.pink, { shine: false }), { cast: null });
  lampOn(t, 35, 12, 1.8, "pink", { reach: 4 });
  // her
  add(t, 9, 16, 12, 21, (l) => l.stamp(0, 0, SQUIRREL, { o: P.terra2, O: P.terra3, q: P.terra1, c: P.s7, w: P.white, k: P.ink, n: P.ink, K: P.plum1, P: P.sea2, p: P.sea4 }), { cast: null });
  finish(t);
  ground(t.day, (x, y) => inOval(x, y, 14, 55, 10, 2.8) || inOval(x, y, 30, 55, 10, 2.8), dark);
  return t;
}

/** Wings up and out, face to the sun, and nowhere to be until morning. */
const MOTH = [
  ".LL..a.....a..LL.",
  "LLLL..a...a..LLLl",
  "LLLLL..fff..LLLLl",
  "LPPLLLfffffLLPPLl",
  "LPPLLKKKKKKKLPPLl",
  ".LLLLKgKKKgKLLLl.",
  ".LLLL.KKfKK.LLLl.",
  "..LLLl.fff.LLLl..",
  "...lLLLbbbLLLl...",
  "..LLLl..b..LLLl..",
  ".LLpLl..b..LLpLl.",
  ".LLLl...b...LLll.",
  "..ll....b....ll..",
];

/** Sacking does not shine. */
const SACKING = [P.wine, P.terra1, P.terra2, P.terra2, P.terra3, P.terra3];

/** The softbox. At night it is the brightest thing in the garden, and a moth has come prepared. */
function softbox(dark) {
  const t = new Toy(40, 80);
  const pole = 25;
  // three legs, splayed, and the pole
  const leg = (x, y) => add(t, 0, 0, 40, 80, (l) => pipe(l, [[pole + 0.5, 57], [x, y]], 1.1, PAINT.iron).rect(round(x) - 2, round(y), 4, 2, P.coal), { cast: null });
  leg(pole - 13, 74);
  leg(pole + 12, 74);
  leg(pole + 0.5, 76);
  add(t, pole - 1, 24, 4, 36, (l) => l.rect(0, 0, 3, 35, P.slate2).vline(0, 0, 35, P.slate4).vline(2, 0, 35, P.slate1), { cast: null });
  for (const y of [42, 55]) add(t, pole - 2, y, 6, 5, (l) => slab(l, 0, 0, 5, 4, PAINT.gold, { r: 1, puff: 1.6 }), { cast: null });
  // a bag of sand slung over one of them, so that it stays where it is told
  add(t, pole + 1, 61, 12, 12, (l) => {
    l.rect(4, 0, 4, 2, P.cream).rect(3, 1, 2, 4, P.cream).rect(7, 1, 2, 4, P.stone2);
    clay(l, 0, 3, ["..#######..", ".#########.", "###########", "###########", "###########", "###########", ".#########."], SACKING, { puff: 3 });
    l.rect(3, 4, 2, 5, P.cream).rect(7, 4, 2, 5, P.stone2);
  }, { cast: null });
  // the lamp, and the black cloth that goes from it out to the frame
  add(t, 1, 8, 9, 11, (l) => {
    slab(l, 0, 0, 9, 10, PAINT.steel, { r: 2, puff: 2.5 });
    for (const y of [3, 6]) l.hline(2, y, 4, P.slate1);
  }, { cast: null });
  add(t, 8, 0, 13, 28, (l) => {
    for (let x = 0; x < 12; x++) {
      const [a, b] = [round(10 - x * 0.85), round(17 + x * 0.85)];
      for (let y = a; y < b; y++) l.set(x, y, y < a + (b - a) * 0.36 ? (y < a + 2 ? P.plum4 : P.plum3) : y < a + (b - a) * 0.72 ? P.plum2 : P.plum1);
    }
  }, { cast: null });
  // the frame, and a white cloth with the light behind it
  add(t, 17, 0, 22, 28, (l) => slab(l, 0, 0, 22, 27, PAINT.plum, { r: 5, puff: 2 }), { cast: null });
  for (let y = 0; y < 23; y++)
    for (let x = 0; x < 18; x++) {
      const [a, b] = [max(3 - x - 0.5, x + 0.5 - 15, 0), max(3 - y - 0.5, y + 0.5 - 20, 0)];
      if (a * a + b * b > 9) continue;
      const far = (x - 8.5) * (x - 8.5) * 1.5 + (y - 10) * (y - 10);
      t.set(19 + x, 2 + y, far < 70 ? P.white : P.cream).glow(19 + x, 2 + y, far < 60 ? P.white : far < 130 ? LIGHT.window.hot : LIGHT.window.core, "window", 4);
    }
  add(t, 19, 7, 17, 13, (l) => l.stamp(0, 0, MOTH, { l: P.violet, L: P.lilac, P: P.pinkL, p: P.pinkP, b: P.plum2, a: P.plum2, f: P.s7, K: P.ink, g: P.sea3 }), { cast: null });
  finish(t);
  ground(t.day, (x, y) => inOval(x, y, pole + 1.6, 76.6, 13, 2.8), dark);
  return t;
}

/** How low a cloth hangs, `x` along one `w` wide and hung up at both ends: `by` pixels in the middle. */
const sag = (x, w, by) => by * (1 - ((x * 2) / w - 1) * ((x * 2) / w - 1));
/** A folding stool: two legs that cross with the floor showing between them, and a cloth for a seat. */
function folding(l, x, y, w, h, paint) {
  for (const way of [1, 0]) pipe(l, way ? [[x + w - 1.5, y + 2], [x + 1.5, y + h - 1]] : [[x + 1.5, y + 2], [x + w - 1.5, y + h - 1]], 1.2, way ? PAINT.timber : PAINT.pine);
  for (const at of [x, x + w - 3]) l.rect(at, y + h - 2, 3, 2, P.s3).hline(at, y + h - 2, 3, P.s5);
  shape(l, x, y - 1, w, 7, (px, py) => {
    const top = y + sag(px - x, w, 2);
    return px < x || px > x + w || py < top || py > top + 3.4 ? null : py < top + 1.6 ? [0, -0.75] : [(px - x - w / 2) / w, 0.5];
  }, paint, { bounce: false });
}
/** A director's chair with a canvas back, and on it what its owner is famous for. 15 by 28. */
function setchair(t, x, y, paint, icon, legend, light) {
  add(t, x, y, 16, 29, (l) => {
    folding(l, 0, 12, 15, 16, paint);
    for (const [at, c, d] of [[1, P.s5, P.s3], [12, P.s4, P.s2]]) l.vline(at, 0, 14, c).vline(at + 1, 0, 14, d);
    shape(l, 0, 0, 15, 10, (px, py) => {
      const low = 1 + sag(px, 15, 1.2);
      return px > 15 || py < low || py > low + 7 ? null : [((px - 7.5) / 7.5) * 0.7, py < low + 1 ? -0.7 : py > low + 6 ? 0.6 : -0.1];
    }, paint, { bounce: false });
    for (const at of [0, 11]) l.rect(at, 10, 4, 2, P.s3).hline(at, 10, 4, P.s7);
    l.stamp(4, 3, icon, legend);
    icon.forEach((row, j) => [...row].forEach((ch, i) => ch !== "." && l.glow(4 + i, 3 + j, LIGHT[light][i + j < 6 ? "hot" : "core"], light, 2)));
  }, { cast: null });
}
/** The bandstand's snail, on a day off from the stairs, standing on tiptoe. */
const SNAIL = [
  "..ww...ww.........",
  ".kkww.kkww........",
  ".kkww.kkww........",
  "..ww...ww.........",
  "..yh...yh.........",
  "..yh..yyh.........",
  "..yyyyyh..........",
  ".yyyyyyyh.........",
  ".yyyyyyyh.........",
  "kkyyyyyhh.........",
  "kkyyyyyhh.........",
  ".yppyyhh..........",
  "..yyyyh...........",
  "..yyyyh...........",
  "..yyyyh...........",
  "..yyyyh...........",
  "..yyyyh...........",
  "..yyyyh...........",
  "..yyyyhh..........",
  "..yyyyyh..........",
  "..yyyyyyhhhhhhh...",
  "..yyyyyyyyyyyyhh..",
  "...yyyyyyyyyyyyhh.",
];
const CUP = ["WWWs", "WWWs", "PPpq", "WWWs", ".Ws."];

/** Chairs for the two stars, with somebody's coffee under one of them, and the director, who is asking for it faster. */
function setchairs(dark) {
  const t = new Toy(56, 52);
  setchair(t, 1, 23, PAINT.pink, ["...y...", "..yYy..", "yyyyyyy", ".yyyyh.", ".yy.hh."], { y: P.yellow, Y: P.sand3, h: P.honey }, "amber");
  setchair(t, 20, 23, PAINT.aqua, ["cc...cc", "ccccccc", "ccccccs", ".cccss.", "...s..."], { c: P.white, s: P.stone3 }, "pink");
  add(t, 7, 46, 4, 5, (l) => l.stamp(0, 0, CUP, { W: P.white, s: P.stone3, P: P.pinkL, p: P.pink, q: P.berry }), { cast: null });
  // the director's stool, the director, and a word with everybody
  add(t, 39, 37, 16, 15, (l) => folding(l, 1, 1, 14, 13, PAINT.mauve), { cast: null });
  add(t, 37, 15, 19, 24, (l) => {
    l.stamp(0, 0, SNAIL, { w: P.white, k: P.ink, y: P.yellow, h: P.honey, p: P.pinkL });
    add(l, 7, 8, 12, 13, (f) => ball(f, 5.2, 5.8, 5.2, PAINT.pink).stamp(3, 3, [".qqq..", "q..qq.", "q.q..q", "q..qqq", ".q...."], { q: P.berry }), { cast: null });
  }, { cast: [0, 1] });
  // a tin cone at forty-five degrees: `along` from the mouthpiece to the rim, `off` across it
  add(t, 22, 8, 17, 18, (l) => shape(l, 0, 0, 16, 17, (x, y) => {
    const [along, off] = [(15 - x + (16.4 - y)) * 0.707, (x - 15 - (y - 16.4)) * 0.707];
    const r = 1.2 + along * 0.36;
    return along < 0 || along > 13 || off * off > r * r ? null : [0, 0, along, off / r];
  }, (along, u) => (along > 11.2 ? PAINT.white : along < 2 ? PAINT.plum : PAINT.pink)[u > 0.5 ? 4 : u > 0 ? 3 : u > -0.6 ? 2 : 1]), { cast: null });
  finish(t);
  ground(t.day, (x, y) => inOval(x, y, 11, 50, 10, 2) || inOval(x, y, 30, 50, 10, 2) || inOval(x, y, 48.4, 50, 8, 2), dark);
  return t;
}

// ---- The neighbours ----

const WIDE_OPEN = [
  "..wwwww..",
  ".wwgggww.",
  "wwgGGGgww",
  "wgGKKKGgw",
  "wgGKKKGgs",
  "wgGKKKGgs",
  "wwgGGGgss",
  ".wwgggss.",
  "..wwsss..",
];
const SHUT = [
  "..LLLLL..",
  ".LLLLaaa.",
  "LLLaaaaaa",
  "LLaaaaaaa",
  "kaaaaaaak",
  "kkaaaaakk",
  "AkkkkkkkA",
  ".kAkAkAk.",
  "..AAAAA..",
];
/** A slot for a coin, and the coin, which has gone in as far as it will go. */
const SLOT = [
  "SSSSSSSS..",
  "SssskksYy.",
  "SssskkYYyh",
  "SssskkYyyh",
  "SssskkYyyh",
  "Ssssskkyh.",
  "Ssssssss..",
];

/** A coin telescope for two eyes. One has been following you since the gate; the other is being discreet about it. */
function telescope(dark) {
  const t = new Toy(40, 41);
  const layer = (draw, how = { cast: null }) => add(t, 0, 0, 40, 41, draw, how);
  // the foot, and the post with its box for coins
  add(t, 7, 18, 24, 23, (l) => turned(l, 11, 1, [[0, 3], [11, 3.2], [14, 4.4], [16.6, 7.4], [18.6, 8.2]], PAINT.plum), { cast: null });
  add(t, 13, 24, 11, 9, (l) => l.stamp(0, 0, SLOT, { S: P.slate4, s: P.slate3, k: P.ink, y: P.yellow, Y: P.sand3, h: P.honey }), { cast: [1, 1] });
  // the two barrels, side by side, pointing down at the town and a little to the left; behind each, what you look into
  for (const [x, y, eye, legend] of [[8, 13, WIDE_OPEN, { w: P.white, s: P.stone3, g: P.terra1, G: P.orange, K: P.ink }], [20.5, 15, SHUT, { L: P.sea4, a: P.sea3, A: P.sea2, k: P.navy }]]) {
    layer((l) => {
      pipe(l, [[x + 8, y - 4], [x + 15.4, y - 8]], 2.6, PAINT.iron);
      pipe(l, [[x + 14.4, y - 7.4], [x + 16, y - 8.3]], 2.6, PAINT.gold);
    });
    layer((l) => pipe(l, [[x, y], [x + 9.6, y - 4.8]], 6.3, PAINT.aqua), { cast: [1, 2] });
    layer((l) => ball(l, x, y, 6.8, PAINT.gold, { shine: false }).stamp(floor(x - 4), floor(y - 4), eye, legend));
  }
  t.rect(6, 11, 2, 2, P.white);
  finish(t);
  for (const [x, y] of [[6, 11], [7, 11], [6, 12], [7, 12]]) t.glow(x, y, P.white);
  ground(t.day, (x, y) => inOval(x, y, 22, 38, 11, 2.8), dark);
  return t;
}

const BEARD = [
  ".wwww.....wwww.",
  "wwwwwww.wwwwwww",
  "wwwwwwwwwwwwwww",
  "wwwwwwwwwwwwwww",
  ".wwwwwwwwwwwww.",
  ".wwwwwwwwwwwww.",
  "..wwwwwwwwwww..",
];
/** Under the hat: two brows as white as the beard, lifted in surprise, and eyes that look anywhere but at the wall. */
const WHO_ME = [
  "fffffffffffffff",
  "ffWWWfffffWWWfF",
  "WWWfffffffffWWW",
  "wkkwfffffffwkkw",
  "wkkwfffffffwkkw",
  "wwwwfffffffwwww",
  "PPPpfffffffpPPP",
  "PPPpfffffffpPPP",
];

/** A garden gnome behind a small bush, his ear trumpet flat against the neighbours' wall. It is for the birdsong. */
function gnome(dark) {
  const t = new Toy(28, 34);
  // his coat and his face
  add(t, 3, 21, 18, 8, (l) => slab(l, 0, 0, 17, 8, PAINT.aqua, { r: 4, puff: 4 }), { cast: null });
  add(t, 2, 11, 15, 11, (l) => l.rect(0, 0, 15, 11, P.s7).stamp(0, 0, WHO_ME, { W: P.white, w: P.white, k: P.ink, F: P.s5, f: P.s7, P: P.pinkL, p: P.pinkP, s: P.stone3 }), { cast: null });
  add(t, 2, 18, 15, 7, (l) => clay(l, 0, 0, BEARD, PAINT.white, { puff: 2.6 }), { cast: null });
  add(t, 7, 14, 6, 6, (l) => ball(l, 2.5, 2.8, 2.5, [P.terra1, P.terra2, P.terra3, P.pinkP, P.pinkP, P.white], { ry: 2.8, shine: false }).rect(1, 1, 1, 2, P.white), { cast: [0, 1] });
  // the hat: no brim, straight down to his eyebrows
  add(t, 1, 1, 17, 12, (l) => shape(l, 0, 0, 17, 12, (x, y) => {
    const v = y / 10;
    const wide = 1.2 + 7 * v * (1.3 - 0.3 * v);
    const u = (x - 8.5 + (1 - v) * (1 - v) * 3) / wide;
    return u * u <= 1 && y <= 9 + 1.4 * sqrt(1 - u * u) ? [u * 0.96, -0.2, x, y] : null;
  }, PAINT.pink), { cast: [0, 1] });
  // the trumpet, from his ear to the wall, and the hand that keeps it there
  add(t, 16, 9, 11, 13, (l) => shape(l, 0, 0, 10, 12, (x, y) => {
    const u = (y - (x > 8 ? 6 : 8.6 - x * 0.32)) / (x > 8 ? 5.6 : 1.3 + x * x * 0.06);
    return u * u <= 1 && x < 11 ? [x > 8 && x < 9 ? -0.6 : 0, u * 0.96] : null;
  }, PAINT.gold), { cast: null });
  add(t, 17, 18, 6, 6, (l) => {
    l.rect(1, 3, 4, 3, P.sea2);
    ball(l, 2.6, 2.2, 2.3, [P.terra1, P.s5, P.s7, P.s7, P.s7, P.s7], { shine: false });
  }, { cast: null });
  // the bush he believes he is behind
  const green = crown(new Tones(26, 14), [[5, 7.4, 4.8, 4.2], [20, 7.4, 4.8, 4.2], [12.6, 6, 6, 4.4], [12.6, 9.4, 9.8, 3.6]], "gnome", { cuts: [-0.5, -0.02, 0.5, 1] }).paint(new Pix(26, 14), [P.leaf0, P.leaf1, P.leaf2, P.leaf3, P.leaf4]);
  add(t, 0, 22, 26, 12, (l) => {
    for (let y = 0; y < 11; y++) for (let x = 0; x < 26; x++) l.set(x, y, green.get(x, y + 2 + (y > 5)));
    for (const [x, y, c] of [[4, 4, P.pinkP], [12, 3, P.white], [19, 5, P.pinkP], [9, 7, P.white], [22, 7, P.white]]) l.stamp(x - 1, y - 1, [".c.", "cyc", ".c."], { c, y: P.yellow });
  }, { cast: [0, -1] });
  finish(t);
  for (const x of [2, 13]) for (const [a, b] of [[0, 0], [3, 0], [0, 1], [3, 1], [1, 2], [2, 2]]) t.glow(x + a, 14 + b, P.white);
  ground(t.day, (x, y) => inOval(x, y, 15.5, 31, 12, 2.6), dark);
  return t;
}

export function sprites(world) {
  const dark = underfoot(world);
  return [
    standing("trailer", trailer(dark("trailer")), 4, 2, { lights: true, spill: "#e6b4a8" }),
    standing("filmcamera", filmcamera(dark("filmcamera")), 1, 1, { left: 12, lights: true }),
    standing("softbox", softbox(dark("softbox")), 1, 1, { left: 12, lights: true }),
    standing("setchairs", setchairs(dark("setchairs")), 2, 1, { left: 12, lights: true, spill: MOONLIGHT }),
    standing("telescope", telescope(dark("telescope")), 1, 1, { left: 12, lights: true, spill: MOONLIGHT }),
    standing("gnome", gnome(dark("gnome")), 1, 1, { left: 12, lights: true, spill: MOONLIGHT }),
  ];
}
