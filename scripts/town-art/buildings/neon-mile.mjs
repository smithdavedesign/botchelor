/** Neon Mile: one loud street that stays up late. Enamel, tubes, bulbs, hot pink, cyan and amber. */
import { LIGHT, P } from "../palette.mjs";
import {
  M, add, arc, awning, ball, barrel, board, both, bulbs, cabinet, checks, chrome, cushion, disc, done, door, gloss, glowBall, gull, icon, later, lathe,
  ledge, lip, mat, mouth, neon, pane, pendant, pipe, plot, ring, siding, someone, stool, tufts, under, uplight, wall,
} from "./kit.mjs";

// ---------------------------------------------------------------------------------------------------------------------
// The arcade
// ---------------------------------------------------------------------------------------------------------------------

/** HEARTBREAKER, the game on the big screen: a heart made of bricks with a crack down it, a bat and a ball. 66 by 15. */
function heartbreaker(s) {
  const L = LIGHT.pink;
  // the tube's own glow: lighter toward its middle
  for (let y = 0; y < s.h; y++)
    for (let x = 0; x < s.w; x++) {
      const dx = (x + 0.5 - s.w / 2) / (s.w / 2);
      const dy = (y + 0.5 - s.h / 2) / (s.h / 2);
      const d = dx * dx * dx * dx + dy * dy * dy * dy;
      s.set(x, y, d < 0.5 ? P.violet : P.plum2);
      s.glow(x, y, d < 0.16 ? "#6a63d6" : d < 0.66 ? P.violet : "#594a9c");
    }
  const HEART = [".##..##.", "###.####", "####.###", ".##.###.", "...##..."];
  const COL = [[P.white, P.white], [P.pinkP, P.white], [P.pinkP, L.hot], [P.pinkL, L.core], [P.pinkL, L.core]];
  const hx = (s.w >> 1) - 16;
  HEART.forEach((row, j) =>
    [...row].forEach((c, i) => {
      if (c === "#") both(s, hx + i * 4, 1 + j * 3, 3, 2, COL[j]);
    }),
  );
  // the score on one side, three lives on the other, a ball on its way up
  for (const [y, w] of [[4, 6], [7, 4], [10, 5]]) both(s, 5, y, w, 1, [P.sea4, LIGHT.cyan.core]);
  for (const y of [3, 7, 11]) both(s, s.w - 9, y, 3, 2, [P.pinkL, L.core]);
  both(s, s.w - 20, 11, 2, 2, [P.yellow, P.white]);
}

/** The strip of art over the screen, as every old machine has: a star, a planet, and somebody flying home. 64 by 6. */
function skyline(s) {
  both(s, 0, 0, s.w, s.h, [P.berry, "#832247"]);
  const art = (x, rows, ink) => s.stamp(x, 0, rows, ink);
  art(4, ["...y...", "..yyy..", "yyyyyyy", ".yyyyy.", ".yy.yy."], { y: [P.yellow, LIGHT.amber.hot] });
  art(26, ["....ww.....", "aa.wwwww...", "aaawwcwwww.", "aa.wwwwwwww", "..ppp.ppp.."], { w: [P.white, P.white], c: [P.sea2, LIGHT.cyan.core], a: [P.orange, LIGHT.amber.core], p: [P.pinkL, LIGHT.pink.core] });
  art(48, ["..vvv..", ".vvvvv.", "lllllll", ".vvvvv.", "..vvv.."], { v: [P.lilac, LIGHT.violet.core], l: [P.lilacP, LIGHT.violet.hot] });
  for (const [x, y] of [[16, 1], [20, 4], [41, 3], [59, 1]]) both(s, x, y, 2, 1, [P.pinkP, P.white]);
}

// Three soft toys you could name from across the street.
const PLUSH = {
  bear: [["hh..hh", "hhhhhh", "hkhhkh", "hhwwhh", ".hwwh.", "hhhhhh"], { h: P.s4, k: P.ink, w: P.s7 }],
  duck: [[".yyy..", "ykyyo.", "yyyyoo", ".yyyy.", "yyyyyy", "yyyyyy"], { y: P.yellow, k: P.ink, o: P.orange }],
  bunny: [["w.w..", "w.w..", "wwww.", "kwkw.", "wwwww", "wwwww"], { w: P.white, k: P.ink }],
};
/** The claw machine: a glass box of soft toys on a fat base, 25 by 37. */
function clawMachine(t) {
  // base and chute, a paw print where the prizes come out
  cushion(t, 1, 21, 23, 16, M.yellow, { r: 3, puff: 2 });
  t.rect(4, 26, 9, 7, P.s3).rect(5, 27, 7, 6, P.s0).hline(4, 33, 9, P.sand3);
  icon(t, 15, 26, "paw", P.terra2);
  // the glass box
  cushion(t, 1, 4, 23, 19, M.pink, { r: 3, puff: 2 });
  for (let y = 7; y < 21; y++)
    for (let x = 3; x < 22; x++) {
      const d = x + y;
      t.set(x, y, y === 7 ? P.sea2 : d > 12 && d < 17 ? P.white : d === 19 || d === 18 ? P.sea4 : P.sea3);
      t.beam(x, y, y < 11 ? LIGHT.cyan.hot : LIGHT.cyan.core, "cyan", x === 3 || x === 21 || y === 7 || y === 20 ? 3 : 0);
    }
  const toy = (kind, x, y, flip) => {
    const [rows, ink] = PLUSH[kind];
    t.stamp(x, y, rows, Object.fromEntries(Object.entries(ink).map(([k, c]) => [k, [c, c]])), { flip });
  };
  toy("bunny", 4, 15);
  toy("bear", 9, 15);
  toy("duck", 16, 15);
  // the claw, holding nothing, as ever
  t.stamp(12, 7, ["..s..", "..s..", ".sss.", "s.s.s", "s...s"], { s: [P.slate2, P.slate1] });
  // the header with its bulbs, the little stick and its button
  cushion(t, 0, 0, 25, 8, M.aqua, { r: 3, puff: 2 });
  bulbs(t, [[5, 4], [20, 4]], { every: 7, lights: ["amber", "pink"], reach: 2 });
  ledge(t, 1, 21, 23, M.blush);
  t.rect(5, 21, 3, 1, P.sea2).rect(17, 21, 3, 1, P.berry);
}

/** A cat asleep on something warm, 24 by 19: its head on its paws, its tail hanging off the right-hand corner and curling. */
function sleeper(t) {
  t.stamp(0, 0, [
    "..o...o.................",
    "..oo.oo....yyyoo........",
    "..ooooooyyyohoohoo......",
    ".oooooooohoohoohoooo....",
    ".okkokkoohoohoohooooo...",
    ".oonoooohoohoohooooooo..",
    "..wwwwwoooooooooooooooo.",
    ".wwwwwwwwwwoowwwwoooohh.",
    "....................ooo.",
    "....................hhh.",
    "....................ooo.",
    "....................hhh.",
    "....................ooo.",
    "....................ooo.",
    "...................ooo..",
    "................oooooo..",
    "................oooo....",
  ], { o: P.orange, h: P.terra2, w: P.sand3, k: P.s0, n: P.berry, y: P.yellow });
  uplight(t, 12, 9, 16, "amber", { tall: 0.7, near: 1 });
}

/** Half a giant coin going into the slot on top of the machine, 30 by 13, struck with a star. */
function coin(t) {
  disc(t, 14, 14, [[13, M.gold], [10.8, M.yellow]], { thick: 2, rim: 2 });
  t.stamp(10, 4, ["...o...", "..ooo..", "ooooooo", ".ooooo.", ".oo.oo.", "oo...oo"], { o: P.s3 });
  t.stamp(21, 6, ["..w", ".ww", "ww."], { w: P.white });
  uplight(t, 14, 12, 17, "amber", { tall: 0.8, near: 1 });
}

/** Through the coin door, 28 by 35: a plum hall with machines down both sides, a runner, and a heart in tube on the far wall. */
function hall(s) {
  const far = 13;
  for (let y = 0; y < s.h; y++)
    for (let x = 0; x < s.w; x++) {
      const runner = Math.abs(x + 0.5 - 14) < 2.4 + (y - far) * 0.13;
      const c = y < far ? (y < 2 ? P.plum1 : P.plum2) : y === far ? P.plum1 : runner ? P.pinkL : P.plum3;
      s.set(x, y, c).glow(x, y, y < far ? (y < 2 ? P.plum1 : "#832247") : y === far ? P.plum1 : runner ? LIGHT.pink.core : "#9a4371");
    }
  // the machines stand sideways to us, so it is their light we see: the near pair tall, the far pair small
  for (const [x, y, w, h, body, light] of [[5, 5, 4, 12, M.aqua, "cyan"], [19, 5, 4, 12, M.yellow, "amber"], [0, 3, 6, 24, M.pink, "pink"], [22, 3, 6, 24, M.green, "green"]]) {
    const C = body.tones;
    const in_ = x < 14;
    s.rect(x, y, w, h, C[2]).hline(x, y, w, C[4]).vline(in_ ? x + w - 1 : x, y, h, C[3]).hline(x, y + h - 1, w, C[0]).hline(x, y + h, w, P.plum2);
    both(s, in_ ? x + w - 3 : x + 1, y + 3, 2, Math.round(h * 0.3), [C[4], LIGHT[light].hot]);
    for (let j = 0; j < Math.round(h * 0.3); j++) s.beam(in_ ? x + w - 2 : x + 1, y + 3 + j, LIGHT[light].hot, light, 4);
    s.hline(in_ ? x + w - 3 : x + 1, y + 4 + Math.round(h * 0.4), 2, C[0]);
  }
  neon(s, [[14, 10], [11, 7], [11, 5], [12, 4], [13, 4], [14, 5], [15, 4], [16, 4], [17, 5], [17, 7], [14, 10]], "pink", { reach: 2 });
}

// ---------------------------------------------------------------------------------------------------------------------
// The diner
// ---------------------------------------------------------------------------------------------------------------------

/** Tomato: what the diner serves, whatever you ordered. */
const TOMATO = { tones: [P.wine, P.terra2, P.orange, P.yellow, P.sand3, P.white] };
/** The soup of the day, 92 by 58: half an egg, noodles, spring onion, somebody's duck, and a spoon to row it with. */
function soup(t) {
  const cx = 37;
  const y = 23;
  // china with a pink band and a blue line, on a little foot
  lathe(t, cx, y, [[0, 31], [3, 31], [8, 29.5], [15, 26], [21, 21], [25, 16], [26, 14.5], [29, 15]], (u, v) => (v < 5 ? M.cream : v < 10 ? M.pink : v > 11.5 && v < 13 ? M.aqua : M.cream), { cap: false });
  mouth(t, cx, y, 31.5, M.cream, { rim: 2.5, deep: 2, fill: TOMATO, light: "amber", night: ["#ffb964", "#f79350"], reach: 6 });
  neon(t, ring(cx, y + 6.6, 30, 10.4, 8, 172), "pink", { reach: 4 });
  // noodles, in no hurry
  t.stamp(cx - 13, y + 3, [
    "...nnn.....nnn.........",
    "..nn.nn...nn.nn...nnn..",
    ".nn...nn.nn...nn.nn.nn.",
    "nnssnnnnnnssnnnnnns..nn",
    "..ssn.sssn.sssn.sssn..n",
    "....nnn...nnn...nnn....",
  ], { n: [P.sand3, LIGHT.amber.hot], s: [P.honey, "#f79350"] });
  // half an egg
  t.stamp(cx - 24, y - 4, [
    "...wwwwwww...",
    ".wwwwwwwwwww.",
    "wwwwyyyywwwww",
    "wwwyYyyyhwwwc",
    "wwwwhhhhwwwcc",
    ".wwwwwwwwccc.",
    "...ccccccc...",
  ], { w: [P.white, P.white], c: [P.stone3, "#ffecbe"], y: [P.yellow, P.yellow], Y: [P.sand3, P.white], h: [P.honey, P.honey] });
  // spring onion
  for (const [a, b] of [[-8, -5], [-5, 1], [19, 1]]) t.stamp(cx + a, y + b, [".gl.", "g..g", ".gg."], { g: [P.leaf2, P.leaf3], l: [P.leaf4, LIGHT.green.core] });
  gloss(t, cx, y + 8, 29, 20, P.white, { from: 0.8, to: 0.9, wide: 0.93, dot: false });
  // the duck has been there since Tuesday
  add(t, cx + 2, y - 12, 16, 13, (s) => s.stamp(1, 1, [
    "...yyyy.......",
    "..yYYyyy......",
    "..yYkyyy......",
    "oooyyyyy....y.",
    ".ooyyyyy..yyy.",
    "...yyyyyyyyyyy",
    "..yyyYYyyyyyyy",
    "..yyyyyyyhhyyh",
    "...yyyyhhhhhh.",
    "....hhhhhhh...",
  ], { y: [P.yellow, P.yellow], Y: [P.sand3, P.white], k: [P.ink, P.ink], o: [P.terra2, P.orange], h: [P.honey, P.honey] }), { shadow: [1, 1] });
  // the spoon
  add(t, 51, 2, 34, 28, (s) => pipe(s, [[5, 24], [13, 15], [21, 8], [28, 5]], (k) => (k < 0.5 ? 1.9 : 1.9 + (k - 0.5) * 4.4), M.steel), { shadow: [0, 2] });
}
/** The hours this place keeps, on a pole of its own, 30 by 48. */
function twentyFour(t) {
  lathe(t, 14, 41, [[0, 3], [2, 6], [3, 6.5]], M.steel);
  t.rect(13, 25, 3, 17, P.slate3).vline(13, 25, 17, P.white).vline(15, 25, 17, P.slate2);
  disc(t, 13.5, 14.5, [[12.5, M.steel], [11, M.berry]], { thick: 2 });
  neon(t, ring(13, 14, 10, 10), "amber", { reach: 3 });
  const two = [".bbbb.", "bbbbbb", "bb..bb", "...bbb", "..bbb.", ".bbb..", "bbb...", "bbbbbb", "bbbbbb"];
  const four = ["...bbb", "..bbbb", ".bbbbb", "bbb.bb", "bb..bb", "bbbbbb", "bbbbbb", "....bb", "....bb"];
  for (const [x, rows] of [[6, two], [14, four]])
    rows.forEach((row, j) => [...row].forEach((c, i) => c === "b" && t.set(x + i, 10 + j, j < 4 ? P.white : P.pinkP).beam(x + i, 10 + j, j < 4 ? P.white : LIGHT.pink.hot, "pink", 2)));
}
/** Salt, 14 by 26: ribbed glass, a chrome cap with holes in it, most of the salt still there. */
function salt(t) {
  lathe(t, 7, 8, [[0, 4.6], [3, 4.8], [13, 6.4], [15, 5.8]], (u, v) => (v < 4 ? M.mint : M.cream));
  for (let k = 0; k < 11; k++) t.set(4 - (k >> 3), 10 + k, P.white).set(10 + (k >> 2 > 0 ? 1 : 0), 10 + k, P.stone2);
  lathe(t, 7, 4, [[0, 1.5], [1, 3.4], [3, 4.8], [5, 5.2]], M.steel);
  t.set(6, 4, P.slate1).set(8, 4, P.slate1).set(7, 5, P.slate1);
}
/** Hot sauce, 12 by 28: a squeezy bottle with a flame on it and a drip it is not sorry about. */
function sauce(t) {
  lathe(t, 6, 9, [[0, 2.4], [1, 4], [3, 5], [14, 5], [16, 4.4]], M.berry);
  lathe(t, 6, 2, [[0, 0.7], [5, 1.8], [7, 2.6]], M.yellow);
  t.stamp(4, 13, [".w..", ".ww.", "wwww", ".ww."], { w: P.yellow }).vline(2, 12, 2, P.pinkL);
  t.set(6, 1, P.pink).set(7, 1, P.pink);
}
/** Through the big window, 32 by 21: the counter at ten to four. Two people getting on, and one who is asleep. */
function counter(s) {
  both(s, 0, 0, 32, 21, [P.s5, LIGHT.window.core]);
  both(s, 0, 9, 32, 1, [P.terra3, "#ffb964"]);
  both(s, 0, 10, 32, 4, [P.terra2, "#f08a4a"]);
  for (const x of [7, 24]) pendant(s, x, 0, { drop: 1 });
  // the counter, wiped down an hour ago
  both(s, 0, 13, 32, 1, [P.white, P.white]);
  both(s, 0, 14, 32, 1, [P.stone3, P.sand3]);
  both(s, 0, 15, 32, 6, [P.sea1, P.s3]);
  both(s, 0, 18, 32, 1, [P.sea2, P.s4]);
  for (const [x, hair, coat, flip] of [[0, M.leather, M.blue, false], [8, M.timber, M.pink, true]]) {
    stoolTop(s, x + 4, 17);
    someone(s, x, 5, { hair, coat, flip });
  }
  // asleep beside an empty bowl
  both(s, 15, 11, 4, 1, [P.cream, P.white]);
  both(s, 16, 12, 2, 1, [P.stone2, P.sand2]);
  stoolTop(s, 26, 17);
  s.stamp(19, 10, [
    "..hhhh.......",
    ".hhhhhh......",
    ".hhhhhccccc..",
    "..hhhcccccccc",
    "...cccccccccc",
    "....ccccccccc",
    "....ccccccccc",
  ], { h: [P.honey, P.plum1], c: [P.plum3, P.plum1] });
  s.stamp(21, 10, ["yy"], { y: [P.yellow, "#ffb964"] }).stamp(26, 12, ["lll"], { l: [P.plum4, "#ffb964"] });
}
/** The top of a stool seen over a counter's edge: its seat is `y`. */
const stoolTop = (s, x, y) => s.stamp(x - 3, y, ["ppppppp", ".bbbbb.", "...k...", "...k..."], { p: [P.pink, P.berry], b: [P.berry, P.wine], k: [P.slate4, P.slate1] });
/** Through the hatch, 30 by 17: the cook, who has seen it all, the pot, and the window that never closes. */
function hatch(s) {
  both(s, 0, 0, 30, 17, [P.sea2, LIGHT.window.core]);
  for (let y = 3; y < 17; y += 4) both(s, 0, y, 30, 1, [P.sea1, "#f0c070"]);
  s.stamp(3, 0, [
    "..wwwwwww..",
    ".wwwwwwwww.",
    ".wwwwwwwcc.",
    "..bbbbbbb..",
    "..fffffff..",
    "..fkfffkf..",
    "..ffnnnff..",
    "..mmmmmmm..",
    "..fmfffmf..",
    "...fffff...",
    "..pppppp...",
    ".wwwppwwww.",
    "wwwwwwwwwww",
    "wwcwwwwwcww",
    "wwcwwwwwcww",
    "wwcwwwwwcww",
    "wwcwwwwwcww",
  ], { w: [P.white, P.white], c: [P.stone3, P.sand3], b: [P.pink, P.pink], f: [P.s5, P.s5], k: [P.ink, P.ink], n: [P.s4, P.s4], m: [P.s1, P.s1], p: [P.pink, P.pink] });
  // the pot and its ladle
  s.stamp(16, 5, [
    ".......ll....",
    "......ll.....",
    "..ooooloooo..",
    ".dddddddddds.",
    ".ssswsssssds.",
    "sssswsssssdss",
    ".ssswsssssds.",
    ".ssswsssssds.",
    ".ssswsssssds.",
    ".ssswsssssds.",
    ".sssssssssds.",
    ".sssssssssds.",
  ], { l: [P.slate4, P.slate4], o: [P.orange, P.yellow], d: [P.slate2, P.slate2], s: [P.slate3, P.slate4], w: [P.white, P.white] });
}
/** A bowl to go, 9 by 5. */
const small = (t) => t.stamp(0, 0, [".ooooooo.", "wwoooooww", "wwwwwwwwc", ".wwwwwwc.", "..wwwcc.."], { o: [P.orange, "#ffb964"], w: P.white, c: P.stone2 });

export const BUILDINGS = {
  /** A fat old arcade machine you can walk into: a deck with its stick and buttons, a screen, a coin going in on top. */
  retro_arcade() {
    const b = plot(7, 4, { rise: 48 });
    const bow = arc(1, 110, 3);
    // the front: smooth enamel and two racing stripes
    wall(b, { y: 66, m: M.lilac, bow: 3, belly: 1, bands: [[12, 2, M.yellow], [15, 4, M.pink]], plinth: M.mauve });
    // the head: we look down on its padded lid, where a coin is going in
    cushion(b, 33, 4, 78, 48, M.pink, { r: 10, puff: 4 });
    cushion(b, 35, 14, 74, 40, M.violet, { r: 3, puff: 3 });
    cushion(b, 36, 4, 72, 14, M.lilac, { r: 8, puff: 4 });
    add(b, 47, 0, 30, 12, coin, { shadow: null });
    b.hline(45, 11, 33, P.plum1).hline(46, 12, 31, P.plum1);
    // the screen
    cushion(b, 37, 24, 70, 22, M.plum, { r: 6, puff: 3 });
    pane(b, { x: 38, y: 25, w: 68, h: 17, frame: M.plum, thick: 1, shape: "screen", sill: null, light: "violet", reach: 4, glare: false, inside: heartbreaker });
    // the marquee, all bulbs and no words
    under(b, 36, 72, 25, 3, { deep: 1 });
    cushion(b, 35, 13, 74, 12, M.gold, { r: 4, puff: 2 });
    pane(b, { x: 39, y: 15, w: 66, h: 8, frame: M.gold, thick: 1, sill: null, light: "amber", reach: 0, glare: false, inside: skyline });
    bulbs(b, [[38, 14], [106, 14]], { every: 6, reach: 6 });
    add(b, 87, 5, 24, 19, sleeper, { shadow: [1, 1] });
    // the deck: the roof over the street, and what you play with
    cushion(b, 1, 41, 110, 18, M.mauve, { r: 8, puff: 4, bow: 2 });
    for (let y = 45; y < 55; y++) for (let x = 30; x < 44 - (y - 45); x++) b.set(x, y, P.plum4);
    const eave = (x) => 53 + bow(x);
    under(b, 2, 108, (x) => eave(x) + 8);
    lip(b, 1, 110, eave, 8, M.pink, { r: 2, gloss: true });
    for (const [cx, cy, m, light] of [[51, 47, M.yellow, "amber"], [70, 45, M.aqua, "cyan"], [89, 47, M.green, "green"]])
      add(b, cx - 10, cy - 10, 20, 18, (t) => {
        lathe(t, 10, 10, [[0, 9], [2, 9]], M.iron);
        lathe(t, 10, 5, [[0, 3], [1, 5.5], [3, 6.8], [6, 7]], m);
        t.rect(6, 6, 2, 2, P.white).rect(7, 5, 3, 1, P.white);
        glowBall(t, 10, 8, 8, light, { ry: 7, reach: 4, only: (c) => !M.iron.tones.includes(c) || c === P.white });
      });
    // the stick
    add(b, 1, 37, 30, 18, (t) => lathe(t, 15, 3, [[0, 4], [3, 6], [5, 10], [7, 12.5], [8, 13]], M.iron));
    add(b, 0, 0, 34, 50, (t) => {
      pipe(t, [[17, 44], [15.5, 26]], 3, M.steel);
      ball(t, 15.5, 16, 14, M.pink);
      glowBall(t, 15.5, 16, 14, "pink", { rim: P.pink, reach: 5, only: (c) => M.pink.tones.includes(c) });
    });
    const sign = board(b, { face: P.sand3, frame: M.pink, ink: P.wine, style: "marquee", night: LIGHT.window.hot });
    door(b, { w: 28, h: 35, kind: "open", m: M.berry, frame: M.yellow, light: "pink", reach: 3, inside: hall });
    mat(b, { w: 8, h: 3, m: M.pink });
    // a window full of machines, one of them dead, and somebody who should have been home an hour ago
    pane(b, {
      x: 76, y: 78, w: 30, h: 25, frame: M.pink, back: [P.plum2, "#572f5c"], light: "pink", r: 2, sill: M.blush,
      inside: (s) => {
        cabinet(s, 0, 2, { m: M.aqua, light: "cyan" });
        cabinet(s, 9, 2, { m: M.berry, light: "pink", game: 1 });
        cabinet(s, 18, 2, { m: M.yellow, dead: true });
        someone(s, 9, 11, { hair: M.timber, coat: M.mauve, edge: LIGHT.pink.core });
      },
    });
    add(b, 8, 74, 25, 37, clawMachine);
    tufts(b, [5, 36, 76, 106], { bloom: M.pink });
    return done(b, { sign, spill: "#ffb3d6" });
  },

  /** A gleaming railway car of a diner: its roof is the counter, and the soup of the day is standing on it. */
  late_night_diner() {
    const b = plot(7, 4, { rise: 48 });
    // the front: cream enamel over chrome siding and a row of checks, round at both ends
    wall(b, { y: 62, m: M.cream, bow: 0, belly: 0, round: 13, bands: [[5, 6, siding(M.steel)], [11, 3, checks(M.berry, M.cream, 3)], [25, 2, M.pink]] });
    // the roof: ribbed enamel with a chrome edge
    const roof = barrel(b, { y: 31, h: 33, m: M.aqua, r: 15, ribs: 14, bow: 3 });
    under(b, 3, 106, (x) => roof.eave(x) + 4);
    lip(b, 1, 110, (x) => roof.eave(x) - 2, 6, chrome(6), { r: 3 });
    add(b, 0, 2, 30, 48, twentyFour, { shadow: [3, 2] });
    add(b, 27, 0, 85, 58, soup, { shadow: [4, 3] });
    add(b, 95, 31, 14, 28, salt);
    add(b, 82, 34, 12, 28, sauce);
    gull(b, 96, 21);
    const sign = board(b, { face: P.berry, frame: chrome(19), ink: P.cream, style: "neon", light: "cyan" });
    door(b, { w: 18, h: 35, kind: "single", glass: "round", who: "front", m: M.aqua, frame: M.steel });
    pane(b, { x: 7, y: 74, w: 36, h: 25, frame: M.steel, r: 4, sill: M.steel, glare: false, inside: counter });
    pane(b, { x: 72, y: 77, w: 34, h: 21, frame: M.steel, r: 1, sill: null, glare: false, inside: hatch });
    ledge(b, 70, 95, 38, M.aqua, { h: 4 });
    awning(b, { x: 72, y: 73, w: 34, h: 9, lobe: 7, light: "window" });
    add(b, 75, 91, 9, 5, small, { shadow: null });
    stool(b, 97, 110, M.pink, { h: 14 });
    // steam: thin air by day, bent tube at night
    later(b, (s) => {
      for (const [x, top] of [[48, 3], [59, 1]]) neon(s, [[x + 1, 18], [x - 1, 14], [x + 1, 10], [x + 2, 7], [x, top]], "pink", { soft: true, wide: 2, reach: 3, day: [P.pinkP, P.white] });
    });
    tufts(b, [6, 41, 106], { salt: 3 });
    return done(b, { sign, spill: "#ffd9a8" });
  },
};
