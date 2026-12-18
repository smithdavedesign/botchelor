/** Gardenside: a barn where the yoga is done with goats, and the lesson has got as far as the roof. */
import { LIGHT, P } from "../palette.mjs";
import { M, add, ball, board, both, clay, dice, done, door, gable, grained, litBy, pane, pipe, plot, showUp, thatch, tonesOf, tufts, under, wall } from "./kit.mjs";

const { abs, floor, min, round } = Math;

/** Barn red, and the planks it is painted on. */
const BARN = { tones: [P.wine, P.terra1, P.terra2, P.terra3, P.terra3, P.s7] };
const upright = (m, w = 6) => grained(m, (u, v, t) => (floor(u) % w === 0 ? t - 1 : floor(u) % w === 1 && dice(floor(u / w), floor((v + floor(u / w) * 7) / 12), 4) < 0.3 ? t + 1 : t));
const lit = (s, x, y, rows, ink) => s.stamp(x, y, rows, Object.fromEntries(Object.entries(ink).map(([k, c]) => [k, [c, c]])));
const SKIN = { tones: [P.s1, P.s2, P.s3, P.s4, P.s5, P.s7] };

/** The goat on the teacher's back, all four hooves on the highest point there is. 15 by 12, facing left. */
const KID = [
  "....hH.........",
  "...hhH.........",
  ".WWWWh.........",
  "WWkWWEe........",
  "nWWWWW......tt.",
  ".bWWWWWWWWWWWt.",
  ".bWWWWWWWWWWWW.",
  "..wwwwwwwwwwww.",
  "...SSSSSSSSSS..",
  "...Ll.....Ll...",
  "...Ll.....Ll...",
  "...dd.....dd...",
];

/**
 * On the ridge, the picture everybody knows: the teacher in downward dog on a pink mat laid over the roof's peak, and a
 * small white goat standing on the small of her back. `line` is the roof's top edge, row by column; (x0, y0) the toy's
 * top left on the building, which the drawing is in.
 */
function downwardDog(t, line, x0, y0) {
  const on = (px) => line(px + x0) - y0; // the roof's line, in the toy
  // the mat, laid over the peak and following the roof down both sides
  for (let x = 3; x < 45; x++) {
    const top = round(on(x)) - 5;
    const ends = x < 5 || x > 42;
    for (let j = 0; j < 4; j++) t.set(x, top + j, j === 0 ? (ends ? P.pink : P.pinkL) : j === 3 ? P.berry : P.pink);
  }
  const hands = [8, round(on(8)) - 6];
  const feet = [41, round(on(41)) - 6];
  const hips = [29, 15];
  const shoulders = [19, 23];
  // legs in plum leggings, from the hips to the heels; then the feet, heels down
  add(t, 0, 0, t.w, t.h, (s) => pipe(s, [hips, [34, 23], [feet[0] - 2, feet[1] - 2]], (k) => 3 - k * 1.1, M.violet), { shadow: null });
  add(t, 0, 0, t.w, t.h, (s) => s.stamp(feet[0] - 4, feet[1] - 2, [".ff..", "ffff.", "fffff", "ggggg"], { f: P.s5, g: P.s3 }), { shadow: null });
  // her top, long-sleeved, one straight line from her hips down to her wrists; her hands flat on the mat
  add(t, 0, 0, t.w, t.h, (s) => {
    pipe(s, [[hips[0] - 0.5, hips[1] + 0.5], [24, 19], [shoulders[0] + 0.5, shoulders[1]]], (k) => 3 + k * 0.2, M.aqua);
    pipe(s, [[shoulders[0] + 0.5, shoulders[1]], [hands[0] + 2.5, hands[1] - 1]], 1.6, M.aqua);
    s.stamp(hands[0] - 1, hands[1] - 1, ["ff..", "ffff"], { f: P.s4 });
  }, { shadow: null });
  // her head hanging inside her arms, looking back at her feet, the bun nearly on the mat
  add(t, 0, 0, t.w, t.h, (s) => {
    ball(s, 19.5, 30.5, 3.2, SKIN, { shine: false });
    s.stamp(16, 27, ["hhhh...", "hhhhh..", "hhhh...", "hhh....", "hhh....", ".hh....", "..h...."], { h: P.s0 });
    s.set(21, 30, P.ink).set(22, 31, P.terra2);
  }, { shadow: null });
  // the goat, very pleased with itself
  add(t, hips[0] - 9, hips[1] - 15, 15, 12, (s) => s.stamp(0, 0, KID, { h: P.s3, H: P.s4, e: P.pinkL, E: P.stone2, W: P.white, w: P.cream, S: P.stone2, k: P.ink, n: P.pinkL, b: P.stone2, L: P.stone3, l: P.stone2, d: P.plum2, t: P.cream }), { shadow: null });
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

/** By the door, the mats in their basket, stood on end: something has had a bite out of the pink one. 22 by 30. */
function mats(t) {
  const roll = (x, y, h, m, bite) => {
    const C = tonesOf(m);
    add(t, x, y, 8, h + 4, (s) => {
      s.rect(0, 2, 8, h, C[2]).vline(0, 2, h, C[4]).vline(1, 2, h, C[3]).vline(6, 2, h, C[1]).vline(7, 2, h, C[1]);
      s.stamp(0, 0, [".oooooo.", "oocccooo", "occoocco", "oocccooo", ".oooooo."], { o: C[4], c: C[1] });
      if (bite) {
        // a goat-sized bite out of the top, round, with the rolled layers dark inside it and two tooth marks on its rim
        const gone = (i, j) => (i - 7) * (i - 7) + (j - 0.5) * (j - 0.5) < 17;
        for (let j = 0; j < 6; j++) for (let i = 2; i < 8; i++) if (gone(i, j)) s.day.clear(i, j);
        for (let j = 0; j < 7; j++) for (let i = 1; i < 8; i++) if (!gone(i, j) && s.solid(i, j) && (gone(i + 1, j) || gone(i, j - 1))) s.set(i, j, C[1]);
        s.set(3, 1, C[4]).set(4, 4, C[4]);
      }
    }, { shadow: null });
  };
  roll(3, 0, 17, M.pink, true);
  roll(10, 5, 13, M.violet, false);
  roll(15, 3, 15, M.aqua, false);
  // the basket they stand in
  add(t, 0, 16, 22, 14, (s) => {
    clay(s, 0, 0, (x, y) => x > 0.6 + y * 0.16 && x < 21.4 - y * 0.16, { tones: [P.s2, P.s3, P.sand1, P.sand2, P.sand2, P.sand3], grain: (u, v, k) => ((floor(u / 4) + floor(v / 3)) % 2 ? k - 1 : k) }, { w: 22, h: 14, puff: 5 });
    s.hline(0, 0, 22, P.sand3).hline(0, 1, 22, P.sand2).hline(0, 2, 22, P.s4);
  }, { shadow: [1, 1] });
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
    add(b, 16, 1, 48, 40, (t) => {
      downwardDog(t, roof.front, 16, 1);
      // at night a lamp on the ridge lights her from below, and the goat last of all
      for (let y = 0; y < t.h; y++) for (let x = 0; x < t.w; x++) if (t.solid(x, y)) t.glow(x, y, litBy(t.get(x, y), "pink", y > 31 ? 1 : y > 22 ? 2 : y > 13 ? 3 : 4));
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
    add(b, 54, 80, 22, 30, mats, { shadow: [1, 1] });
    tufts(b, [8, 23], { bloom: M.yellow });
    return done(b, { sign, spill: LIGHT.amber.core });
  },
};
