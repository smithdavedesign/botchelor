/** Gardenside, the boating lake: a boathouse that a very large swan has decided to hatch. */
import { icos, isin } from "../pix.mjs";
import { LIGHT, P } from "../palette.mjs";
import {
  M, Toy, add, awning, ball, board, both, clay, curve, dice, done, door, grained, hoop, lightOn, model, pane, pipe, plot, put, tufts, under,
  uplight, wall,
} from "./kit.mjs";

const { abs, floor, max, min, sqrt } = Math;
const mod = (a, n) => ((a % n) + n) % n;

/** Swan white: cool in the shade, warm in the sun. */
const PLUME = { tones: [P.lilac, P.stone2, P.stone3, P.cream, P.white, P.white] };
const DOWN = { tones: [P.slate2, P.slate3, P.slate4, P.stone3, P.cream, P.white] };
/** Painted clapboard, by the light on the top edge of each board; only here and there the dark under one. */
const clap = (m, h = 6) =>
  grained(m, (u, v, t) => {
    const row = floor(v / h);
    const k = mod(floor(v), h);
    if (k === 0) return dice(floor((u + row * 23) / 19), row, 5) < 0.72 ? t + 1 : t;
    if (k === h - 1) return dice(floor((u + row * 11) / 15), row, 6) < 0.4 ? t - 1 : t;
    return mod(floor(u + row * 31), 53) === 0 ? t - 1 : t;
  });

/** Draw on a toy of its own and lay it on `t` with a soft line round it: white on white wants no hard edge. */
function layer(t, draw, line = P.stone1, shadow = [0, 1]) {
  const s = new Toy(t.w, t.h);
  draw(s);
  for (let j = 0; j < s.h; j++)
    for (let i = 0; i < s.w; i++)
      if (!s.solid(i, j) && t.solid(i, j) && [[0, -1], [1, 0], [0, 1], [-1, 0]].some(([a, b]) => s.solid(i + a, j + b))) t.set(i, j, line);
  return put(t, s, 0, 0, { shadow, line: false });
}
/** Paint in a frame of its own, leaning by `lean` degrees: `paint(across, up)` gives the colour there, counted from (cx, cy). */
function leaning(t, cx, cy, r, lean, paint) {
  const [c, s] = [icos(lean) / 1024, isin(lean) / 1024];
  for (let y = floor(cy - r); y <= cy + r; y++)
    for (let x = floor(cx - r); x <= cx + r; x++) {
      const [dx, dy] = [x + 0.5 - cx, y + 0.5 - cy];
      const ink = paint(dx * c + dy * s, dx * s - dy * c);
      if (ink) t.set(x, y, ink);
    }
  return t;
}

/** One plump feather from its root to its round tip, `wide` across. */
function feather(t, [x0, y0], [x1, y1], wide) {
  const [dx, dy] = [x1 - x0, y1 - y0];
  const long = sqrt(dx * dx + dy * dy);
  const [c, s] = [dx / long, dy / long];
  const half = wide / 2;
  return model(t, min(x0, x1) - half, min(y0, y1) - half, abs(dx) + wide, abs(dy) + wide, (x, y) => {
    const a = (x - x0) * c + (y - y0) * s;
    const b = (y - y0) * c - (x - x0) * s;
    const end = long - half;
    if (a < 0 || a > long || abs(b) > (a > end ? sqrt(max(0, half * half - (a - end) * (a - end))) : half)) return null;
    const across = (b / half) * 0.5;
    const roll = a > end ? ((a - end) / half) * 0.62 : 0;
    const l = lightOn(max(-0.8, min(0.8, roll * c - across * s + (x - 62) / 160)), max(-0.7, min(0.7, roll * s + across * c + (y - 36) / 80)));
    return [l > 0.77 ? 4 : l > 0.46 ? 3 : l > 0.14 ? 2 : 1, x, y];
  }, PLUME, { bounce: false });
}

/** A crown with three points and a pink stone, a little too far back on her head. */
function crown(t, cx, cy, lean) {
  const tip = (a, at, high, w) => high - (abs(a - at) * (high - 3)) / w;
  leaning(t, cx, cy, 15, lean, (a, b) => {
    for (const at of [-6.2, 0, 6.2]) {
      const [p, q] = [a - at * 1.06, b - (at ? 8 : 9)];
      if (p * p + q * q < 1.9) return p + q * -1 < -0.6 ? P.sand3 : P.yellow;
    }
    if (abs(a) > 6.4 || b < -1.4 + (a * a) / 34) return null;
    const front = max(tip(a, -6.2, 8, 3.2), tip(a, 0, 9, 3), tip(a, 6.2, 8, 3.2), 3);
    if (b > front) return b < max(tip(a, -3.1, 7, 3), tip(a, 3.1, 7, 3)) ? P.s3 : null;
    if (b < 1.6 && b > -0.8 && abs(a) < 1.2) return P.pink;
    if (b < 2.6 && b > 1.6) return a < 3 ? P.sand3 : P.yellow;
    if (b <= 1.6) return a < -3.6 ? P.yellow : a < 3.6 ? P.honey : P.s3;
    return a < -4.6 || (a > -1.6 && a < 0.4) ? P.sand3 : a < 4.6 ? P.yellow : P.honey;
  });
  return t;
}

/** One of hers is out already, and has kept its hat on. 18 by 17. */
function cygnet(t) {
  ball(t, 9, 10.4, 6.6, DOWN, { ry: 6, shine: false });
  t.stamp(0, 10, ["..kk", "kkkk", "ksss"], { k: P.orange, s: P.terra2 }).stamp(5, 8, ["Wk", "kk", "kk"], { W: P.white, k: P.ink }).stamp(7, 12, ["ppp", ".p."], { p: P.pinkL });
  t.stamp(3, 1, [
    "....wwwee....",
    "..wwwweeeeg..",
    ".wwwweeeeegg.",
    "wwweeweeeeegg",
    "weeeeeeegeegg",
    "e.eee.eee.egg",
    "...e...e...g.",
  ], { w: P.white, e: P.sea4, g: P.sea3 });
}

const BOW = [
  ".oooo..........oooo.",
  "oooooo..kkkk..oooooo",
  "oooooookkkkkkooooooo",
  "oooooookkkkkkooooooo",
  "oooooookkkkkkooooooo",
  "oooooo..kkkk..oooooo",
  ".oooo..oo..oo..oooo.",
  "......ooo..ooo......",
  ".....oooo...ooo.....",
  ".....oo......oo.....",
];
/** The swan, the size of the plot: she sits on the boathouse, her wings folded over it, and looks down her bill at the queue. */
function swan(t) {
  // her tail, then her belly, dark under the far wing where somebody is keeping warm
  for (const [tip, wide] of [[[95, 8], 10], [[103, 12], 10], [[108.6, 20], 10]]) layer(t, (s) => feather(s, [84, 40], tip, wide));
  layer(t, (s) => model(s, 10, 22, 98, 36, (x, y) => {
    const [c, d] = [(x - 58) / 48, (y - 42) / 15];
    return c * c + d * d <= 1 && y < 57 ? [x > 84 ? 0 : 1, x, y] : null;
  }, { tones: [P.plum2, P.stone2, P.stone3, P.cream, P.white, P.white] }));
  // the near wing, every feather laid over the next one out: the long ones, two rows of short ones, the smooth shoulder
  const row = (list) => list.forEach(([x, y, way, wide = 15, long = 26]) => layer(t, (s) => feather(s, [x - (long * icos(way)) / 1024, y - (long * isin(way)) / 1024], [x, y], wide)));
  row([[109, 30, -2, 11], [107.4, 40, 8, 12], [103, 50, 22, 12]]);
  add(t, 87, 41, 18, 17, cygnet, { shadow: [1, 0] });
  row([[87, 53, 38], [75, 56.6, 52], [61, 57, 62], [47, 57, 68], [34, 57, 74]]);
  row([[96, 27, 4, 12], [95, 36, 14, 13], [86, 44, 30], [73, 49, 46], [59, 50.5, 58], [44, 50, 66]]);
  row([[81, 28, 12, 11, 20], [78, 35, 24, 15, 20], [66, 41.5, 42, 15, 20], [51, 42, 58, 15, 20]]);
  layer(t, (s) => ball(s, 54, 29, 13, PLUME, { ry: 8.5, shine: false }));
  // the neck, and a head bent to see who is there
  layer(t, (s) => {
    pipe(s, [[20, 45], [27, 41], [34, 33.5], [34.6, 24.5], [28.5, 17.6], [20.4, 18.8]], curve([[0, 16.4], [0.16, 14.6], [0.36, 8.4], [0.54, 5.4], [0.74, 4.7], [0.88, 6], [1, 6.4]]), PLUME);
    for (let y = 57; y < s.h; y++) for (let x = 0; x < s.w; x++) s.day.clear(x, y); // she is heavy, and sits
  }, P.stone1, [2, 1]);
  t.stamp(3, 20, [
    ".....ooo.",
    "...oooook",
    ".oooooohk",
    "ooohhhhhk",
    "ohhhhh...",
    ".hh......",
  ], { o: P.orange, h: P.terra2, k: P.ink }).stamp(11, 17, [".kk", "kkk", "kkk", "kk."], { k: P.ink });
  t.stamp(17, 17, ["k....k", "kk..kk", ".kkkk."], { k: P.ink }).stamp(20, 21, ["ppp", "ppp"], { p: P.pinkL });
  add(t, 18, 0, 24, 18, (s) => crown(s, 11, 11.4, 13), { shadow: [0, 1] });
  add(t, 20, 35, 22, 12, (s) => clay(s, 1, 1, BOW, M.pink, { puff: 4, legend: { k: M.berry } }), { shadow: [1, 2] });
  uplight(t, 50, 57, 62, "pink", { tall: 0.46, near: 3 });
}

const lamplit = (s, x, y, rows, ink) => s.stamp(x, y, rows, Object.fromEntries(Object.entries(ink).map(([k, c]) => [k, [c, c]])));
/** Through the boathouse door: one of the small ones, about to come out, with her mother's smile. 28 by 35. */
function boathouse(s) {
  both(s, 0, 0, 28, 10, [P.navy, LIGHT.window.core]);
  both(s, 0, 10, 28, 15, [P.navy, "#efcc96"]);
  for (const y of [5, 11, 17]) both(s, 0, y, 28, 1, [P.sea1, "#e9a874"]);
  both(s, 0, 25, 28, 10, [P.sea1, P.sea2]);
  const boat = new Toy(28, 35);
  layer(boat, (o) => model(o, 10, 16, 30, 16, (x, y) => {
    const [a, c] = [(x - 24) / 17, (y - 22) / 9];
    return a * a + c * c <= 1 ? [a * 0.5, c * 0.8, x, y] : null;
  }, (u, v) => (v > 27 ? M.pink : PLUME)));
  layer(boat, (o) => feather(o, [16, 15], [38, 22], 10));
  layer(boat, (o) => pipe(o, [[14, 25], [18.6, 18.5], [19.4, 12], [16, 6.4], [11, 7]], curve([[0, 6.6], [0.22, 5], [0.45, 3.3], [0.7, 3.1], [0.86, 4.2], [1, 4.3]]), (_u, _v) => PLUME), P.stone1, null);
  for (let y = 29; y < 35; y++) for (let x = 0; x < 28; x++) boat.day.clear(x, y);
  boat.stamp(2, 7, ["..ook", "oookk", "Oook.", ".O..."], { o: P.orange, O: P.terra2, k: P.ink });
  boat.stamp(9, 5, ["k..k", ".kk."], { k: P.ink }).stamp(11, 8, ["pp"], { p: P.pinkL });
  boat.stamp(13, 15, ["pp...pp", "pPp.pPp", "pPPdPPp", "pPp.pPp", "pp...pp"], { P: P.pinkL, p: P.pink, d: P.berry });
  for (let y = 0; y < 35; y++) for (let x = 0; x < 28; x++) if (boat.solid(x, y)) both(s, x + 2, y, 1, 1, [boat.get(x, y), boat.get(x, y)]);
  for (const [x, y, w] of [[4, 29, 9], [16, 29, 8], [2, 32, 6], [19, 33, 7]]) both(s, x, y, w, 1, [P.sea3, P.sea4]);
}
/** Tickets: a drake in the cap that came with the job, and a roll of tickets. 26 by 18. */
function kiosk(s) {
  both(s, 0, 0, s.w, s.h, [P.sea1, LIGHT.window.core]);
  both(s, 0, 0, s.w, 6, [P.navy, LIGHT.window.hot]);
  lamplit(s, 9, 4, [
    "....wwwwwww..",
    "...wwwwwwwcc.",
    "...nnynnnnnn.",
    ".nnnnnnnnnn..",
    "...ggggggGG..",
    ".yyggkgggGG..",
    "yyyygggggGG..",
    ".hhggggggGG..",
    "...wwwwwww...",
    "..bbbbbbbbB..",
    ".bbbbbbbbbBB.",
    ".bbbbbbbbbBB.",
    ".bbbbbbbbbBB.",
    ".bbbbbbbbbBB.",
  ], { w: P.white, c: P.stone3, n: P.navy, y: P.yellow, h: P.honey, g: P.leaf2, G: P.leaf1, k: P.ink, b: P.s4, B: P.s3 });
  lamplit(s, 2, 11, [".ppp.", "pPPPp", "pPwPp", "pPPPp", ".ppp.", "..ppp", "..pPp"], { p: P.pink, P: P.pinkL, w: P.white });
}
/** The pedal that came off in somebody's hand, on a nail, with a note. 33 by 21. */
function pedal(t) {
  pipe(t, [[16.5, 4], [16.5, 14]], 1.9, M.steel, { soft: false });
  ball(t, 16.5, 4, 3.2, M.steel, { shine: false });
  t.stamp(15, 3, ["yh", "hh"], { y: P.yellow, h: P.s2 });
  add(t, 17, 10, 15, 10, (s) => s.stamp(0, 0, [
    ".lllllllllll..",
    "oSsSsSsSsSsSO.",
    "oSsSsSsSsSsSO.",
    "kkkkkkkkkkkkkk",
    "oddddddddddddO",
    "kkkkkkkkkkkkkk",
    "oSsSsSsSsSsSO.",
    "oSsSsSsSsSsSO.",
    ".kkkkkkkkkkk..",
  ], { o: P.yellow, O: P.orange, k: P.slate1, s: P.slate1, S: P.slate3, l: P.slate4, d: P.coal }), { shadow: [1, 1] });
  // the note, on a pink thread
  for (const [x, y] of [[14, 3], [13, 4], [12, 4], [11, 5], [10, 5], [9, 6]]) t.set(x, y, P.pinkL);
  add(t, 0, 5, 14, 13, (s) => s.stamp(0, 0, [
    "......wwww..",
    "..wwwwwrww..",
    "wwwwwwwwwwc.",
    "wwrwwwwrwwc.",
    "wwrwwwwrwwc.",
    ".wwwwwwwwwwc",
    ".wwwrrrrwwwc",
    ".wwrwwwwrwwc",
    ".wwwwwwwwccc",
    ".ccccccccc..",
  ], { w: P.white, c: P.stone2, r: P.berry }), { shadow: [1, 1] });
}

export const BUILDINGS = {
  swan_pedalo() {
    const b = plot(7, 4, { rise: 48 });
    wall(b, { x: 6, w: 100, y: 55, m: clap(M.sea), bow: 2 });
    under(b, 6, 100, 56, 5);
    const sign = board(b, { face: P.cream, frame: M.pink, ink: P.wine });
    add(b, 0, 0, 112, 60, swan, { shadow: null });
    door(b, { w: 28, kind: "open", m: M.sea, frame: M.cream, inside: boathouse });
    pane(b, { x: 73, y: 79, w: 30, h: 22, frame: M.cream, inside: kiosk, glare: false });
    awning(b, { x: 74, y: 73, w: 28, h: 8, a: M.pink, b: M.cream, lobe: 7, drop: 3, shadow: 3 });
    add(b, 7, 90, 21, 21, (t) => hoop(t, 10, 10, 6.4, 2.7, (u) => (mod(floor((u + 22) / 45), 2) ? M.berry : M.cream)));
    add(b, 6, 73, 33, 21, pedal);
    tufts(b, [8, 37, 72, 105], { bloom: M.pink });
    return done(b, { sign });
  },
};
