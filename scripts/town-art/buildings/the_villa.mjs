/** The villa on the Front, for as long as a visiting show runs: white, blue, symmetrical, and somebody is always filming. */
import { LIGHT, P } from "../palette.mjs";
import { M, ROOMS, Toy, add, ball, block, board, clay, cushion, done, door, flat, foliage, grained, heart, litBy, model, palm, pane, pipe, plot, shutters, under, wall } from "./kit.mjs";

const { abs, floor, sqrt } = Math;

const WHITE = { tones: [P.road1, P.lilacP, P.cream, P.white, P.white, P.white] }; // new paint, and the sky in its shadows
const FLUFF = { tones: [P.slate1, P.slate2, P.slate3, P.slate4, P.white, P.white] };
/** Pale slabs, none of them cracked. */
const SLABS = grained(M.cream, (u, v, t) => (floor(u) % 12 === 11 || floor(v) % 9 === 8 ? t - 1 : t));

/** A swimming pool in the shape of a heart, `w` by `h` with its stone edge, and a pink tube all the way round. */
function pool(t, x, y, w, h) {
  const inset = (d) => {
    const is = heart(w - d * 2, h - d * 2);
    return (i, j) => is(i - d, j - d);
  };
  const [edge, tube, core, cool, stone, hole, middle] = [0, 1.6, 2.5, 3.4, 4.2, 5.4, 10].map(inset);
  for (let j = 0; j < h + 2; j++)
    for (let i = 0; i < w; i++) {
      const [a, b] = [i + 0.5, j + 0.5];
      if (!edge(a, b)) {
        if (edge(a, b - 2)) t.set(x + i, y + j, P.stone1);
      } else if (!hole(a, b)) {
        const lit = tube(a, b) && !stone(a, b);
        t.set(x + i, y + j, lit ? (core(a, b) || j > h * 0.4 ? P.pinkL : P.pinkP) : P.white);
        if (lit) t.beam(x + i, y + j, core(a, b) && !cool(a, b) ? LIGHT.pink.hot : LIGHT.pink.core, "pink", 4);
      } else {
        const wall_ = !hole(a, b - 4); // the far side of it, tiled
        const dim = !hole(a - 2, b - 6); // and the shade that side throws
        const ripple = !wall_ && (i + floor(j / 3) * 8) % 17 < 6 && j % 3 === 1;
        t.set(x + i, y + j, wall_ ? (i % 4 === 0 || !hole(a, b - 1) ? P.sea1 : P.sea2) : ripple ? (dim ? P.sea3 : P.sea4) : dim ? P.sea2 : P.sea3);
        t.beam(x + i, y + j, ripple ? LIGHT.cyan.hot : wall_ ? LIGHT.cyan.core : litBy(P.sea3, "cyan", middle(a, b) ? 1 : 0), "cyan", 0);
      }
    }
}

/** Somebody who has been told to look natural, 19 by 13. */
const RIDER = [
  "...........hhhhh...",
  "..........hhhhhhh..",
  "..........hssshhh..",
  ".........gggggshh..",
  "..........ssssshh..",
  "..........ssss.hss.",
  ".ww........ss.sssS.",
  ".wws....yyyssssSS..",
  "..ssSSsyyyyYssSS...",
  "......syyyyYsS.....",
  "ss.ssssssyYYSS.....",
  "sssssssssSS........",
  ".SSS...............",
];
/** An inflatable flamingo with a passenger, 32 by 27. */
function float(t) {
  for (const [x, y, r] of [[28, 15, 2.6], [29.5, 12.5, 2]]) ball(t, x, y, r, M.blush, { shine: false });
  model(t, 2, 11, 29, 16, (x, y) => {
    const [dx, dy] = [x - 16.5, (y - 18.6) * 1.75];
    const d = sqrt(dx * dx + dy * dy) || 1;
    const k = (d - 8.6) / 4.6;
    return abs(k) > 1 ? null : [(dx / d) * k * 0.95, (dy / d) * k * 0.95, 0, 0];
  }, M.blush);
  add(t, 8, 4, 19, 13, (s) => s.stamp(0, 0, RIDER, { h: P.honey, s: P.s7, S: P.s5, g: P.ink, y: P.blue, Y: P.navy, w: P.white }), { shadow: [0, 1] });
  pipe(t, [[6, 20], [3.6, 15], [5.4, 10.6], [8, 7.4], [6.6, 4], [4, 4.4]], (k) => 2.3 - k * 0.5, M.blush);
  t.set(4, 4, P.ink).set(1, 5, P.cream).set(2, 5, P.cream).set(1, 6, P.ink).set(2, 6, P.cream).set(1, 7, P.ink);
}

/** A sun lounger from the side, 22 by 11. */
const CHAISE = [
  "..................bbb.",
  ".................bwwB.",
  "................bwwB..",
  "...............bbbB...",
  "..............bwwB....",
  ".............bwwB.....",
  ".bbbwwwbbbwwwbbbB.....",
  "bbbbwwwbbbwwwbbB......",
  "cccccccccccccccC......",
  ".k.k.........k.k......",
  ".k............k.......",
];
/** Whoever is holding the microphone, 32 by 10: flat on the roof, all in black, not here at all. */
const CREW = [
  ".......................hhhhh....",
  "......................hhhhhhh...",
  ".....................hhwwhfff...",
  ".......cccccccc......hwPPwfkff..",
  "....cccccccccccccccc.hwPPwffff..",
  "bbbbccccccccccccccccccfwwffff...",
  "bbbbbcccdddccccccccccccccff....ff",
  "bbbbbccdcccccccccccccccccccccfff",
  "kkbbbbddddddcccccc....ccccccccf.",
  "kkk.............................",
].map((row) => row.slice(0, 32));

/** The same room with nobody in. */
const unlit = (room) => (s) => {
  const dark = new Toy(s.w, s.h);
  room(dark);
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) if (dark.day.get(x, y)) s.day.set(x, y, dark.day.get(x, y));
};
/** A bay tree cut into a heart, in a white pot. (x, base) is its left side and its foot. */
const topiary = (t, x, base) =>
  add(t, x, base - 31, 13, 32, (s) => {
    s.rect(6, 10, 1, 14, P.s3).rect(7, 10, 1, 14, P.s1);
    clay(s, 0, 1, heart(13, 12), foliage(M.leaf), { w: 13, h: 12, puff: 5 });
    cushion(s, 2, 23, 9, 8, WHITE, { r: 2, puff: 3 });
    s.hline(3, 23, 7, P.leaf1);
  });

export const BUILDINGS = {
  /** Two flat roofs, a heart-shaped pool, and a microphone coming into the picture. */
  the_villa() {
    const b = plot(9, 4, { rise: 48 });
    wall(b, { y: 52, m: WHITE, round: 14 });
    const roof = flat(b, { y: 17, h: 41, rim: WHITE, deck: SLABS, lipH: 7, r: 14 });
    under(b, 4, 136, roof.eave);
    // a palm that was here first, so the roof goes round it
    cushion(b, 121, 26, 15, 7, WHITE, { r: 3, puff: 1 });
    palm(b, 128, 31, { h: 21, spread: 13, lean: -2 });
    for (const [x, base] of [[119, 38], [116, 49]]) add(b, x, base - 11, 22, 11, (s) => s.stamp(0, 0, CHAISE, { b: P.blueL, B: P.blue, w: P.white, c: P.white, C: P.stone2, k: P.stone0 }), { shadow: [1, 1] });
    pool(b, 53, 19, 66, 31);
    // the upper floor, in the place of the parapet at that end
    for (let y = 14; y < 47; y++) for (let x = 0; x < 4; x++) b.day.clear(x, y);
    add(b, 0, 2, 56, 47, (s) => {
      wall(s, { x: 3, y: 14, w: 48, h: 32, m: WHITE, round: 9, bow: 2, plinth: null });
      const up = flat(s, { x: 1, y: 3, w: 52, h: 17, rim: WHITE, deck: SLABS, lipH: 5, wide: 3, bow: 2, r: 9 });
      under(s, 3, 48, up.eave);
      pane(s, { x: 13, y: 22, w: 28, h: 23, bars: [1, 0], frame: WHITE, sill: null, inside: ROOMS.home({ m: M.pink, who: "couple" }) });
      shutters(s, 13, 22, 28, 23, { m: M.blue, wide: 6 });
    }, { shadow: [4, 1] });
    add(b, 73, 12, 32, 27, float, { shadow: [0, 2] });
    // somebody on the roof, and what they are pointing at whom
    add(b, 22, 3, 32, 10, (s) => s.stamp(0, 0, CREW, { h: P.s1, w: P.slate4, P: P.slate2, f: P.s5, k: P.ink, c: P.slate2, d: P.slate1, b: P.slate1 }), { shadow: [0, 2] });
    pipe(b, [[46, 11.5], [89, 5.5]], 0.6, M.iron, { soft: false });
    add(b, 84, 1, 17, 9, (s) => clay(s, 0, 0, ["....o.oo.o.o.....", "..oooooooooooo...", ".ooooooooooooooo.", "oooooooooooooooo.", ".oooooooooooooooo", ".ooooooooooooooo.", "..oooooooooooo...", "...o.ooo.oo.o...."], foliage(FLUFF), { puff: 4 }), { shadow: null });
    const sign = board(b, { face: P.white, frame: M.blue, ink: P.berry });
    door(b, { w: 28, h: 35, kind: "double", glass: "tall", m: M.blue, frame: WHITE, peek: (s) => s.stamp(2, 9, [".pp.", "pPpp", ".pp.", ".ll.", ".ww.", "wwww", "wwww", ".ww."], { p: [P.pink, P.berry], P: [P.pinkL, P.pink], l: [P.leaf3, P.leaf1], w: [P.white, P.stone1] }) });
    for (const [x, dark] of [[15, false], [103, true]]) {
      pane(b, { x, y: 78, w: 26, h: 23, bars: [1, 0], frame: WHITE, dark, inside: dark ? unlit(ROOMS.home({ m: M.sky })) : ROOMS.home({ m: M.sky }) });
      shutters(b, x, 78, 26, 23, { m: M.blue, wide: 6 });
      block(b, x - 6, 101, 38, 3, 7, foliage(M.leaf), { r: 1 });
    }
    for (const x of [42, 89]) topiary(b, x, 110);
    return done(b, { sign });
  },
};
