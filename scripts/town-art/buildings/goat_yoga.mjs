/** Gardenside: a barn whose goats have gone further with the yoga than anybody who came for a lesson. */
import { LIGHT, P } from "../palette.mjs";
import {
  M, Toy, add, board, both, clay, dice, done, door, gable, grained, litBy, pane, pipe, planks, plot, put, showUp, thatch, tonesOf, tufts, under,
  wall,
} from "./kit.mjs";

const { abs, floor, min, round } = Math;

/** Lay `draw` on `t` with a soft line round it, where it lies on something. */
function layer(t, draw, line, shadow = null) {
  const s = new Toy(t.w, t.h);
  draw(s);
  for (let j = 0; j < s.h; j++)
    for (let i = 0; i < s.w; i++)
      if (!s.solid(i, j) && t.solid(i, j) && [[0, -1], [1, 0], [0, 1], [-1, 0]].some(([a, b]) => s.solid(i + a, j + b))) t.set(i, j, line);
  return put(t, s, 0, 0, { shadow, line: false });
}

/** Barn red, and the planks it is painted on. */
const BARN = { tones: [P.wine, P.terra1, P.terra2, P.terra3, P.terra3, P.s7] };
const upright = (m, w = 6) => grained(m, (u, v, t) => (floor(u) % w === 0 ? t - 1 : floor(u) % w === 1 && dice(floor(u / w), floor((v + floor(u / w) * 7) / 12), 4) < 0.3 ? t + 1 : t));
const lit = (s, x, y, rows, ink) => s.stamp(x, y, rows, Object.fromEntries(Object.entries(ink).map(([k, c]) => [k, [c, c]])));

/** On the ridge, on one leg, hooves together, eyes shut: the only one here who has got the hang of it. 32 by 37, her hoof on row 36. */
function yogi(t) {
  const COAT = { tones: [P.stone1, P.stone2, P.stone3, P.cream, P.white, P.white] };
  const part = (draw, line = P.stone0) => layer(t, draw, line);
  // the leg she stands on, in a pink leg warmer
  part((s) => pipe(s, [[15, 22], [15, 34]], (k) => 2.4 - k * 0.5, COAT));
  t.rect(13, 29, 4, 4, P.pink).rect(13, 29, 2, 3, P.pinkL).rect(12, 34, 5, 3, P.s2).rect(12, 34, 2, 2, P.s3);
  // the other one: knee out, hoof against the first
  part((s) => pipe(s, [[17, 22.6], [28, 26.4], [18.6, 32]], (k) => 2.2 - k * 0.5, COAT));
  t.stamp(17, 29, ["...pp", "..pPP", "kkPP.", "kk...", "k...."], { p: P.pinkL, P: P.pink, k: P.s2 });
  // her leotard
  part((s) => clay(s, 9, 14, [".oooooooooo.", "oooooooooooo", "oooooooooooo", ".oooooooooo.", ".oooooooooo.", "..oooooooo..", "..oooooooo..", ".ooooooooo..", ".ooooooooo..", "..ooooooo...", "...ooooo...."], M.violet, { puff: 5 }), P.plum1);
  // her front legs in their long sleeves, elbows out, and the hooves meeting in the middle
  part((s) => pipe(s, [[9.4, 16], [4.2, 19.6], [12.6, 19.2]], (k) => 2.1 - k * 0.3, M.violet), P.plum1);
  part((s) => pipe(s, [[20.6, 16], [25.8, 19.6], [17.4, 19.2]], (k) => 2.1 - k * 0.3, M.violet), P.plum1);
  part((s) => s.stamp(11, 14, [".kk.jj.", ".kk.jj.", "kkkkjjj", "kkkkjjj", "wwwwsss", "wwwwsss"], { k: P.s3, j: P.s2, w: P.white, s: P.stone2 }), P.plum1);
  // ears, horns, head
  const EAR = { tones: [P.s2, P.s3, P.s4, P.s5, P.s7, P.s7] };
  part((s) => { pipe(s, [[11, 7.4], [6, 7], [2.4, 9.4]], (k) => 2.2 - k * 0.8, EAR); pipe(s, [[19, 7.4], [24, 7], [27.6, 9.4]], (k) => 2.2 - k * 0.8, EAR); }, P.s2);
  t.stamp(4, 8, [".pp", "ppp"], { p: P.pinkL }).stamp(23, 8, ["pp.", "ppp"], { p: P.pinkL });
  part((s) => { pipe(s, [[12.4, 4.4], [10.4, 2], [7, 1.6]], (k) => 1.7 - k * 0.8, M.sand); pipe(s, [[17.6, 4.4], [19.6, 2], [23, 1.6]], (k) => 1.7 - k * 0.8, M.sand); }, P.s2);
  part((s) => clay(s, 9, 3, [
    "...oooooo...",
    "..oooooooo..",
    ".oooooooooo.",
    ".oooooooooo.",
    ".oooooooooo.",
    ".oooooooooo.",
    ".oooooooooo.",
    "..oooooooo..",
    "..oooooooo..",
    "..oooooooo..",
    "...oooooo...",
    "....oooo....",
  ], COAT, { puff: 5 }));
  t.stamp(10, 4, [".bBbbbbbb.", "bBBbbbbbdd"], { b: P.pink, B: P.pinkL, d: P.berry }); // a band, to keep her horns out of her eyes
  t.stamp(10, 8, ["k..k..k..k", ".kk....kk."], { k: P.ink });
  t.stamp(13, 11, ["nnnn", ".nn."], { n: P.terra3 }).stamp(13, 13, ["k..k", ".kk."], { k: P.plum2 });
}

/** The hayloft, 36 wide, open under the roof whose lower edge is `edge`: the second goat got as far as lying down. */
function loft(b, edge) {
  for (let x = 22; x < 58; x++)
    for (let y = floor(edge(x + 0.5)); y < 57; y++) {
      const hay = 49 + floor(dice(floor(x / 3), 1, 3) * 3) - (abs(x - 40) > 12 ? 3 : 0);
      const deep = y - edge(x + 0.5) < 2.5;
      const straw = dice(floor(x / 2), floor((y + x) / 3), 9);
      const c = y < hay ? (deep ? P.ink : P.plum1) : y === hay ? P.sand3 : straw < 0.2 ? P.s4 : straw > 0.74 ? P.sand3 : P.sand2;
      b.set(x, y, c).glow(x, y, y < hay ? litBy(P.s3, "amber", deep ? 1 : 0) : litBy(c, "amber", 0));
    }
  for (const [x, c] of [[20, P.white], [21, P.cream], [22, P.stone2], [57, P.white], [58, P.cream], [59, P.stone1]]) for (let y = floor(edge(x + 0.5)); y < 57; y++) b.set(x, y, c).glow(x, y, litBy(c, "amber", x === 22 || x === 57 ? 1 : 3));
  add(b, 27, 41, 26, 16, (s) => showUp(s.stamp(0, 0, [
    "........hh......hh........",
    ".......hhH......Hhh.......",
    "........hbbbbbbbbh........",
    "..eeee.bbBwwwwbbbbb.eeee..",
    ".eeeeebbBBwwwwbbbbbbeeeee.",
    "eeppeebbBbwwwwbbbbbbeeppee",
    "eepp..bkbbkwwwwkbbkb..ppee",
    ".ee...bbkkbwwwwbkkbb...ee.",
    "......bbbbwwwwwwbbbb......",
    "..bb...bbbwwnnwwbbb...bb..",
    ".bBbb...bwwwwwwwwb...bBbb.",
    ".bBbb...wwwkkkkwww...bBbb.",
    ".bBbb....wwwppwww....bBbb.",
    ".kkkk.......pP.......kkkk.",
    "..kk........PP........kk..",
  ], { h: P.sand2, H: P.s4, b: P.s4, B: P.s7, e: P.s3, p: P.pinkL, P: P.pink, w: P.cream, n: P.terra2, k: P.s0 }), 0, 0, 26, 16, "amber", 0.95), { shadow: [1, 1] });
}

/** The third is in with the mats, and has started on the green one. 25 by 35. */
function muncher(t) {
  const roll = (x, y, h, m) => {
    const C = tonesOf(m);
    add(t, x, y, 6, h + 3, (s) => {
      s.rect(0, 2, 6, h, C[2]).vline(0, 2, h, C[4]).vline(1, 2, h, C[3]).vline(5, 2, h, C[1]);
      s.stamp(0, 0, [".oooo.", "oocooo", "ococco", "oocccc", ".oooo."], { o: C[4], c: C[1] });
    }, { shadow: null });
  };
  roll(0, 11, 11, M.pink);
  roll(19, 8, 14, M.violet);
  // the basket it stands in
  add(t, 0, 21, 25, 14, (s) => {
    clay(s, 0, 0, (x, y) => x > 0.6 + y * 0.16 && x < 24.4 - y * 0.16, { tones: [P.s2, P.s3, P.sand1, P.sand2, P.sand2, P.sand3], grain: (u, v, k) => ((floor(u / 4) + floor(v / 3)) % 2 ? k - 1 : k) }, { w: 25, h: 14, puff: 5 });
    s.hline(0, 0, 25, P.sand3).hline(0, 1, 25, P.sand2).hline(0, 2, 25, P.s4);
  }, { shadow: [1, 1] });
  add(t, 2, 0, 21, 32, (s) => s.stamp(0, 0, [
    "...hh...........hh...",
    "..hhh...........hhh..",
    "...hhh.........hhh...",
    "....hhHgggggggHhh....",
    "......gGggggggg......",
    ".eee.gGGgwwwggggs.eee",
    "eeeeegGgwwwwwgggseeee",
    "epppegggwwwwwgggsppee",
    ".eppgWWWgwwwgWWWsppe.",
    "..eegkkWgwwwgkkWsee..",
    "....gkkWgwwwgkkWs....",
    ".....ggwwwwwwwgs.....",
    ".....gwwwwwwwwwv.....",
    "....Wwwwnwwwnwwwv....",
    "....Wwwwwwwwwwwwv....",
    "....wwkkkkkkkkkwv....",
    "....vwkaaaaaaakvv....",
    ".....vvaAaaaacvv.....",
    ".......aAaaaac.......",
    ".......aAaaaac.......",
    ".......aAaaa.........",
    ".......aAaa..........",
    ".......aAaa..........",
    ".......aAaaa.........",
    ".......aAaaaac.......",
    ".......aAaaaac.......",
    ".......aAaaaac.......",
    ".......AAAAAAc.......",
    ".......Aaaaaac.......",
    ".......acccccc.......",
    "........ccccc........",
  ], { h: P.sand2, H: P.s4, e: P.slate2, p: P.pinkL, g: P.slate3, G: P.slate4, s: P.slate2, w: P.stone3, W: P.white, v: P.stone2, n: P.plum2, k: P.ink, a: P.sea3, A: P.sea4, c: P.sea2 }), { shadow: [1, 1] });
}

/** Through the window: the lesson. The smallest goat has found the highest place in the room. 15 by 18. */
function lesson(s) {
  both(s, 0, 0, s.w, s.h, [P.plum2, LIGHT.window.core]);
  both(s, 0, 0, s.w, 4, [P.plum1, LIGHT.window.hot]);
  both(s, 0, s.h - 3, s.w, 3, [P.s3, P.s4]);
  lit(s, 0, s.h - 16, [
    "...w.w.........",
    "...wwwww.......",
    "...wkwkw....w..",
    "...wwnwwwwwww..",
    "....wwwwwwww...",
    "....wvwvvwv....",
    ".....w.ppjjw...",
    ".....pppjjjj...",
    "....pppp.jjjj..",
    "...pppp...jjj..",
    "..ffhh....jjj..",
    "..f.hhh....jjj.",
    ".ff.hhh....jjj.",
    ".ff..h.....fff.",
    "ooooooooooooooo",
  ], { w: P.white, v: P.lilacP, k: P.ink, n: P.pinkL, p: P.pink, j: P.navy, f: P.s5, h: P.s1, o: P.sea2 });
}

export const BUILDINGS = {
  goat_yoga() {
    const b = plot(5, 4, { rise: 48 });
    const slope = (px) => { // two pitches, the lower one bowed out with age
      const k = min(1, abs(px - 40) / 39);
      return k < 0.5 ? 36 + k * 13 : 42.5 + (k - 0.5) * 2 * (k - 0.5) * 2 * 5 + (k - 0.5) * 17;
    };
    wall(b, { x: 6, w: 68, y: 37, m: upright(BARN), top: slope });
    const roof = gable(b, { x: 1, w: 78, peak: 36, drop: 20, deep: 7, m: thatch(M.sand), shape: "barn", trim: M.cream, trimH: 5 });
    under(b, 6, 68, roof.edge, 3, { deep: 1 });
    add(b, 25, 0, 32, 38, (t) => {
      yogi(t);
      for (let y = 14; y < 38; y++) for (let x = 0; x < 32; x++) if (t.solid(x, y)) t.glow(x, y, litBy(t.get(x, y), "pink", y > 29 ? 3 : 4));
    }, { shadow: [2, 1] });
    const sign = board(b, { face: P.cream, frame: M.pine, ink: P.wine });
    loft(b, roof.edge);
    // the big doors: cream braces, and a heart cut in each
    const way = door(b, { w: 22, kind: "double", glass: null, panel: false, m: BARN, frame: M.cream });
    for (const x of [way.x, way.x + 11]) {
      for (const y of [way.y + 14, way.y + 33]) b.hline(x + 1, y, 9, P.cream).hline(x + 1, y + 1, 9, P.stone2);
      b.hline(x + 1, way.y + 1, 9, P.cream);
      for (let k = 0; k < 17; k++) {
        const i = round((k * 7) / 16);
        b.rect(x + 1 + i, way.y + 16 + k, 2, 1, P.cream);
        b.rect(x + 8 - i, way.y + 16 + k, 2, 1, P.stone3);
      }
      ["oo.oo", "ooooo", "ooooo", ".ooo.", "..o.."].forEach((row, j) => [...row].forEach((c, i) => c === "o" && b.set(x + 3 + i, way.y + 5 + j, P.wine).beam(x + 3 + i, way.y + 5 + j, LIGHT.window.hot, "window", 4)));
    }
    pane(b, { x: 7, y: 76, w: 18, h: 22, frame: M.cream, inside: lesson, glare: false });
    add(b, 53, 75, 25, 35, muncher, { shadow: [1, 1] });
    tufts(b, [8, 23], { bloom: M.yellow });
    return done(b, { sign, spill: LIGHT.amber.core });
  },
};
