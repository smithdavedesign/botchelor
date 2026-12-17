/** Gardenside: a dance school with its own dome, which is a skirt. She has been leading since the day it opened. */
import { LIGHT, P } from "../palette.mjs";
import {
  M, Toy, add, board, both, clay, curve, done, door, litBy, model, pane, pipe, plot, put, tonesOf, tufts, turn, uplight, wall,
} from "./kit.mjs";

const { abs, floor, max, min, round, sqrt } = Math;

/** Lay `draw` on `t` with a line of its own round it, where it lies on something. */
function layer(t, draw, line, shadow = null) {
  const s = new Toy(t.w, t.h);
  draw(s);
  for (let j = 0; j < s.h; j++)
    for (let i = 0; i < s.w; i++)
      if (!s.solid(i, j) && t.solid(i, j) && [[0, -1], [1, 0], [0, 1], [-1, 0]].some(([a, b]) => s.solid(i + a, j + b))) t.set(i, j, line);
  return put(t, s, 0, 0, { shadow, line: false });
}

// ---------------------------------------------------------------------------------------------------------------------
// The roof
// ---------------------------------------------------------------------------------------------------------------------

/**
 * A skirt that is being turned in: `shape` is its outline from the waist down, [row, radius]. A pleat hangs every `gore`
 * degrees round it and lags behind by `lag` degrees a row. Its hem swings in scallops, `swing` deep, and is edged with lace.
 */
function skirt(t, cx, top, shape, { gore = 13, lag = 1.1, flat = 0.12, swing = 3, m = M.pink, lace = M.cream } = {}) {
  const wide = curve(shape);
  const last = shape[shape.length - 1][0];
  const on = new Map();
  for (let x = 0; x < t.w; x++) {
    const dx = x + 0.5 - cx;
    let was = null;
    for (let q = 0; q <= last; q += 0.25) {
      const r = wide(q);
      if (abs(dx) > r) continue;
      const s = dx / r;
      const y1 = top + q + sqrt(1 - s * s) * r * flat;
      for (let y = floor(was ?? top + q); y <= floor(y1); y++) on.set(y * 200 + x, [x, y, q, s, r]);
      was = y1;
    }
  }
  const [C, L] = [tonesOf(m), tonesOf(lace)];
  const at = (x, y) => on.get(y * 200 + x);
  for (const p of on.values()) {
    const a = turn(sqrt(max(0, 1 - p[3] * p[3])), p[3]);
    p[5] = a > 180 ? a - 360 : a;
    p[6] = (p[5] - p[2] * lag + 720) / gore; // which pleat, and how far across it
  }
  const fall = (p, a, b) => ((at(p[0] + a, p[1] + b)?.[6] ?? p[6]) - (at(p[0] - a, p[1] - b)?.[6] ?? p[6])) / 2;
  for (const p of on.values()) {
    const [x, y, q, s, , a, k] = p;
    const [gx, gy] = [fall(p, 1, 0), fall(p, 0, 1)];
    let d = 1 / max(0.02, sqrt(gx * gx + gy * gy)); // how wide a pleat looks from here
    let n = 1;
    while (d * n < 3.6 && n < 8) n *= 2; // near the waist they run together
    d *= n;
    const f = k / n - floor(k / n);
    const g = k - floor(k);
    const hem = last - swing * (2 * g - 1) * (2 * g - 1) * min(1, (1 - abs(s)) * 5);
    if (q > hem) continue;
    const light = (a < 8 ? 0.6 : a > 46 ? -0.6 : 0) + (q < last * 0.55 ? 0.35 : 0); // the sun is up on the left
    const fold = d < 6 ? (f < 0.5 ? 0.7 : f < 0.76 ? 0 : -1) : f < 0.12 ? 0.2 : f < 0.4 ? 1 : f < 0.66 ? 0 : f < 0.86 ? -0.7 : -1.5;
    p[7] = max(1, min(4, floor(2.5 + light + fold))) + (hem - q < 1.8 ? 10 : 0); // 10 and over is lace
  }
  for (let pass = 0; pass < 2; pass++)
    for (const p of on.values()) { // no crumbs: what is alone in its tone joins the cloth beside it
      const near = [[-1, 0], [1, 0], [0, -1], [0, 1]]
        .map(([i, j]) => at(p[0] + i, p[1] + j)?.[7])
        .filter((n) => n !== undefined && n > 9 === p[7] > 9);
      const many = (n) => near.filter((one) => one === n).length;
      if (near.length > 1 && !near.includes(p[7])) p[7] = near.sort((i, j) => many(j) - many(i))[0];
    }
  for (const [x, y, , , , , , tone] of on.values()) if (tone !== undefined) t.set(x, y, tone > 9 ? L[max(1, min(4, tone - 9))] : C[tone]);
  return t;
}

// ---------------------------------------------------------------------------------------------------------------------
// The two on top of it
// ---------------------------------------------------------------------------------------------------------------------

/** 64 by 30; her waist is at (30, 22). He is clockwork: it is the only way to get a partner who keeps time. */
function pair(t) {
  const SKIN = { h: P.s1, H: P.s2, f: P.s7, F: P.s5, k: P.s0, r: P.berry, c: P.terra3, y: P.honey, Y: P.yellow };
  const COAT = M.violet;
  const GLOVE = { tones: [P.stone1, P.stone3, P.cream, P.white, P.white, P.white] };
  const part = (draw, line = P.plum1) => layer(t, draw, line);
  // the key in his back
  part((s) => {
    pipe(s, [[46, 18], [52, 18]], 1.8, M.gold);
    for (const y of [13.6, 22.4]) model(s, 50, y - 5, 11, 10, (x, j) => {
      const [dx, dy] = [(x - 55.5) / 4.8, (j - y) / 4.6];
      const d = sqrt(dx * dx + dy * dy);
      return d > 1 || d < 0.42 ? null : [dx * (d > 0.7 ? 0.9 : -0.7), dy * (d > 0.7 ? 0.9 : -0.7)];
    }, M.gold);
  }, P.s1);
  // his back, and the arm that holds her hand out
  part((s) => pipe(s, [[40, 15.6], [24, 16], [8, 11]], (k) => 2.2 - k * 0.5, COAT));
  part((s) => clay(s, 35, 12, ["...ooooooo..", "..oooooooooo", ".ooooooooooo", ".ooooooooooo", ".ooooooooooo", ".ooooooooooo", ".ooooooooooo", ".ooooooooooo", ".ooooooooooo", "..oooooooooo", "..oooooooooo", "..oooooooooo", "..oooooooooo", "..oooooooooo", "..oooooooooo"], COAT, { puff: 5 }));
  t.stamp(36, 12, ["bwwb", "bbbb", "bwwb", ".ww.", ".ww.", "..w."], { w: P.white, b: P.berry });
  // her
  part((s) => s.stamp(22, 12, [
    "....fff.....",
    "..fffffFF...",
    ".ffffffffF..",
    ".ddfffffDD..",
    ".ddddddDDDD.",
    ".dddddDDDDe.",
    "..ddddDDDe..",
    "...dddDDe...",
    "...dddDDe...",
    "...yYYyyy...",
    "...dddDDD...",
  ], { ...SKIN, d: P.pinkL, D: P.pink, e: P.berry }), P.wine);
  // her long glove, and the two hands
  part((s) => pipe(s, [[24.6, 14.8], [16, 13], [6.6, 7.6]], (k) => 2 - k * 0.2, GLOVE));
  part((s) => s.stamp(2, 4, [".ss..", "ssSg.", "sgggg", "Sgggg", ".Sgg."], { s: P.s5, S: P.s4, g: P.white }));
  // heads
  part((s) => s.stamp(20, 1, [
    "hhh...........",
    "hHhh.hhhh.....",
    "hhhhhYhYhYh...",
    ".hhhHyyyyyyh..",
    "...hHHhhhhhhh.",
    "...hHhhffffhh.",
    "...hhhffffffh.",
    "...hhffkfffkf.",
    "...hffkfkfkfk.",
    "....hffffffff.",
    "....ffcffrrf..",
    ".....FFffff...",
  ], SKIN));
  part((s) => s.stamp(35, 1, [
    "...tttttt....",
    "..ttttTTTt...",
    ".ttttttTTTtt.",
    ".tttssstttttt",
    ".ssssssssttt.",
    ".swwswwssstt.",
    ".skwskwssSss.",
    "sssssssssSs..",
    "ssssssoosss..",
    "mmssmmoosS...",
    ".mmmmsssS....",
    "..sssSS......",
  ], { t: P.plum1, T: P.plum3, s: P.s5, S: P.s4, w: P.white, k: P.ink, o: P.pinkL, m: P.s0 }));
  // his arm round her, a gold shoulder on it
  part((s) => pipe(s, [[42, 15], [41, 20], [31, 20]], 2.1, COAT));
  part((s) => s.stamp(38, 13, [".yYYy.", "yYYYYy", "yyyyyy", "y.y.y."], { y: P.honey, Y: P.yellow }), P.s1);
  part((s) => s.stamp(26, 18, [".ssw.", "sssww", "sssww", ".Ssw."], { s: P.s5, S: P.s4, w: P.white }));
}

// ---------------------------------------------------------------------------------------------------------------------
// The lesson
// ---------------------------------------------------------------------------------------------------------------------

const INK = {
  f: P.s7, F: P.s5, k: P.ink, w: P.white, W: P.stone3, o: P.slate4, h: P.s1, t: P.s0, y: P.yellow, r: P.terra2, n: P.navy, b: P.berry, a: P.sea3, A: P.sea2,
  c: P.yellow, C: P.honey, d: P.blue, e: P.navy, g: P.leaf3, G: P.leaf2, j: P.violet, v: P.plum2, p: P.pinkL, P: P.pink,
};
/** Under the chandelier everybody keeps their own colours, by day and at night. */
const drawn = (s, x, y, rows) => s.stamp(x, y, rows, Object.fromEntries(Object.entries(INK).map(([k, c]) => [k, [c, c]])));
const CHANDELIER = [".....CC.....", "..w.wyyw.w..", "..y.yyyy.y..", "..CyyyyyyC..", "....CyyC...."];
/** One window of it, 12 wide: the hall, its floor, and whoever is going past, `up` rows from the sill. */
const hall = (who, light = CHANDELIER, up = 1) => (s) => {
  both(s, 0, 0, s.w, s.h, [P.plum3, LIGHT.window.core]);
  both(s, 0, 0, s.w, 7, [P.plum2, LIGHT.window.hot]);
  both(s, 0, s.h - 5, s.w, 5, [P.s4, P.s5]);
  drawn(s, 0, 0, light);
  drawn(s, 0, s.h - who.length - up, who);
};
const OLD_HANDS = [ // fifty years of this, and they have never once looked at their feet
  "...ww..FF...", "..wwwwFFFF..", ".wwwffFFFFo.", ".wwfffFFFoo.", ".wfkkfFkko..", "..ffffwwwF..", "...fffFFF...", "..aaaanbnn..", "faaaaannnnn.", "faaaaafnnnnn", ".aaaaaannnnn",
  "..aaaannnnn.", "..aaaannnnn.", "..aaaa.nnnn.", ".aaaaaannnn.", ".aaAaaannnn.", "aaaAaaa.nnn.", "aaaAaaaannn.", "aaaAaaaann.n", "AaaAaaaAnn.n",
];
const COUNTING = [ // and these have never once looked at each other
  "..ccc..hhh..", ".ccccchhhhh.", ".ccccchhhhh.", ".cccccffhhh.", "..ffffffff..", "..fkff.ffkf.", "...ff...ff..", ".PPPP..ddd..", ".PPPPffdddd.", ".PffffdfffF.", ".PPPP..dddd.", "..PPP..ddd..", "..PPP..ddd..",
  ".PPPPP.eee..", ".PPPPP.e.e..", "PPPPPP.e.ee.", ".f..f..e..e.", ".k..kkkk..k.",
];
const ONE_TWO_THREE = [".wwwwwwwwww.", "wwkwkkwwkkww", "wkkwwwkwwwkw", "wwkwwkwwwkww", "wwkwkwwwwwkw", "wwkwkkkwkkww", ".wwwwwwwwww.", ".....ww.....", "......w....."];
const SWEPT_OFF = [ // he is being led
  "..rrrr......", ".rrrrrr.....", ".rrffff.....", ".rrkfkff....", ".rrffff.....", "..rfPPf.hhh.", "...ff..hhhhh", ".ggggg.ffhhh", "ggggggkfkfhh", "gggggffffff.", "ggggfffjjff.", ".gggggffjjj.",
  ".ggggg.jjjj.", ".ggggg.jjjj.", "ggggggg.jj..", "gggGggg.j.j.", "gggGgggk..k.", "gggGggg.....", "gggGggg.....", "gggGggg.....", "GGGGGGG.....",
];
const FROM_NEXT_DOOR = [ // it came in through the garden, and nobody likes to say anything
  ".c...c......", ".cc.cc.tttt.", "..wwww.ttttt", "WWwwwwWWtttt", "..wkwk.ffftt", "..wwwppfkft.", "...wwwpffff.", "....ww..ff..", "...bbb.jjjj.", "..wwwwwwjjjj", "..wwwwwkjjjj", "..wwwjjjjjjj",
  "..wwwwjjjjj.", "..wwww.jjjj.", ".wwwww.jjjj.", ".wwWww.jj.j.", ".ww.ww.jj.jj", ".ww..w.jj.jj", ".w...w.jj.jj", ".k...k.kk.kk",
];
const TEACHER = [
  "....oo......", "...oooo.....", "...oooo.....", "..offffo....", "..fkffkf....", "..ffffff....", "...fbbf.....", "....ff......", "..vvvvvv..k.", ".vvvvvvvv.k.", ".vvvwwvvvvff", ".vv.vvvv.vff", ".vv.vvvv..k.", ".ff.vvvv..k.", "...vvvvvv.k.", "...vvvvvv.k.",
];

export const BUILDINGS = {
  ballroom_lesson() {
    const b = plot(7, 4, { rise: 48 });
    wall(b, { x: 6, w: 100, y: 46, m: M.cream, bow: 2, belly: 0 });
    const sign = board(b, { face: P.plum1, frame: M.gold, ink: P.sand3 });
    add(b, 0, 0, 112, 58, (t) => {
      add(t, 25, 0, 64, 30, pair, { shadow: null });
      const shape = [[0, 4], [1.5, 8], [5, 19], [10, 31], [16, 41], [23, 48], [28, 53]];
      skirt(t, 56, 22, shape);
      // at night her hem is lit from below, and the two of them catch what is left of it
      uplight(t, 56, 57, 54, "pink", { tall: 0.62, near: 2 });
      for (let y = 0; y < 32; y++)
        for (let x = 20; x < 92; x++) if (t.solid(x, y) && !t.lit.opaque(x, y)) t.glow(x, y, litBy(t.get(x, y), "pink", y > 12 ? 3 : 4));
    }, { shadow: [0, 2] });
    // an arcade of five, the door in the middle of it
    for (const [x, who, light] of [[8, OLD_HANDS], [27, COUNTING, ONE_TWO_THREE], [69, SWEPT_OFF], [88, FROM_NEXT_DOOR]])
      pane(b, { x, y: 74, w: 16, h: 32, shape: "arch", frame: M.gold, glare: false, sill: null, inside: hall(who, light) });
    for (const x of [24, 85]) {
      b.vline(x, 78, 28, P.white).vline(x + 1, 78, 28, P.cream).vline(x + 2, 78, 28, P.stone2);
      for (const y of [82, 103]) b.hline(x - 1, y, 5, P.white).hline(x - 1, y + 1, 5, P.cream).hline(x - 1, y + 2, 5, P.stone1);
    }
    const way = door(b, { w: 18, arch: true, m: M.pink, frame: M.gold, glass: null, panel: false, knob: M.gold });
    pane(b, { x: way.x + 1, y: way.y + 1, w: 16, h: 25, shape: "arch", frame: M.pink, glare: false, sill: null, inside: hall(TEACHER, [], 0) });
    b.hline(way.x + 3, 103, 12, P.berry).vline(way.x + 3, 103, 5, P.berry).hline(way.x + 4, 107, 11, P.pinkL).vline(way.x + 14, 104, 4, P.pinkL);
    b.rect(way.x + 14, 98, 2, 2, P.yellow).set(way.x + 15, 99, P.honey);
    tufts(b, [9, 104], { bloom: M.pink });
    return done(b, { sign, spill: LIGHT.amber.core });
  },
};
