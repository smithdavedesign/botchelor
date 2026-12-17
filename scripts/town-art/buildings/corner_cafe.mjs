/** The corner café: it sells cake, and it is one. Chocolate icing for a roof, cream running over the eaves, and nearly closing. */
import { LIGHT, P } from "../palette.mjs";
import {
  M, add, arc, awning, ball, board, both, clay, clock, darker, done, door, flutes, gull, lathe, model, pane, pipe, plot, ring, tufts, under, uplight, wall,
} from "./kit.mjs";

const { abs, floor, max, min, round, sqrt } = Math;

/** Dark chocolate, poured and set to a shine. */
const CHOC = { tones: [P.s0, P.s1, P.s2, P.s3, P.s4, P.s7] };
/** Chocolate sponge, for the walls. */
const SPONGE = { tones: [P.s0, P.s1, P.s3, P.s4, P.s5, P.s7] };
/** Anything out of the oven. */
const BAKED = { tones: [P.s2, P.s3, P.honey, P.sand1, P.sand2, P.sand3] };
/** Whipped: whiter than china. */
const WHIP = darker(M.cream, -1);

// ---------------------------------------------------------------------------------------------------------------------
// The roof
// ---------------------------------------------------------------------------------------------------------------------

/** Where the icing ends and the wall begins: it hangs lower in the middle. */
const EAVE = arc(1, 110, 2);
/** The icing's far edge: puffed up in the middle, falling away to both ends. */
const CREST = (px) => {
  const d = ((px - 56) / 55) * ((px - 56) / 55);
  return 29 + 9 * d * d * (0.4 + 0.6 * d);
};
/** A slab of chocolate icing, seen from above and in front: its top takes the light, its front edge rolls under. */
function icing(t) {
  model(t, 1, 23, 110, 28, (px, py) => {
    const [top, low] = [CREST(px), 48 + EAVE(px)];
    if (abs(px - 56) > 55 || py < top || py > low) return null;
    const [a, b] = [(px - 1) / 110, py - top];
    const k = (py - 23) / 25;
    let tone = b < 2.2 ? (a < 0.6 ? 4 : 3) : b < 4.5 && a < 0.55 ? 3 : k < 0.66 ? 2 : k < 0.88 ? 1 : 0;
    if (a > 0.93) tone = max(0, tone - 1);
    return [tone, px, py];
  }, CHOC);
  // the sun on its right shoulder
  for (let x = 84; x < 101; x++) for (let k = 0; k < (x > 86 && x < 98 ? 2 : 1); k++) t.set(x, floor(CREST(x + 0.5)) + 4 + k, x > 94 && x < 97 ? P.s2 : P.s4);
  return (px) => 48 + EAVE(px);
}

// Cream poured round the edge, and what ran over it: [middle, half its width, how far it got].
const RUNS = [[3.4, 2.8, 13], [17.6, 2.2, 3], [22, 2.4, 6], [42.4, 2.4, 5], [46.4, 2, 2], [66, 2.2, 2.4], [70, 2.4, 5.4], [90, 2.4, 5.6], [94, 2, 2], [108, 2.6, 9]];
function cream(t) {
  const low = (px) => {
    const edge = 50 + EAVE(px);
    let y = edge;
    for (const [cx, r, long] of RUNS) {
      const k = abs(px - cx) / r;
      if (k < 1) y = max(y, edge + long - r + r * sqrt(1 - k * k));
      else if (k < 1.8) y = max(y, edge + (1.8 - k) * (1.8 - k) * 3);
    }
    return y;
  };
  const high = (px) => 42 + EAVE(px);
  add(t, 0, 36, 112, 32, (s) => clay(s, 1, 0, (i, j) => j + 36 > high(i + 1) && j + 36 < low(i + 1) && min(i, 110 - i) > max(0, 2 - (j + 36 - 43)), WHIP, { w: 110, h: 32, puff: 2.6 }), { shadow: [1, 2] });
}
/** A strawberry, 15 by 16: by day a fruit, at night a pink lamp. */
function strawberry(t, x, y, flip = false) {
  add(t, x, y, 15, 16, (s) => {
    const L = LIGHT.pink;
    s.stamp(0, 0, [
      "......m...m....",
      "...lmmmlmmmm...",
      "..llmmmmlmmmm..",
      ".rrrlmmrlmmrrb.",
      "rpprrlmrrrmrrrb",
      "rppprrrrrrrrrbb",
      "rppryrrryrrrybb",
      "rprrrrrrrrrrrbb",
      "rrrrrryrrryrrbb",
      ".rryrrrrrrrrbb.",
      ".rrrrrrryrrrbb.",
      "..rrryrrrrrbb..",
      "...rrrrryrbbb..",
      "....rrrrrbbb...",
      ".....rrrbbb....",
      "......rbb......",
    ], { l: P.leaf3, m: P.leaf2, r: [P.pink, L.core], p: [P.pinkL, L.hot], b: [P.berry, P.pink], y: [P.yellow, L.hot] }, { flip });
    for (let j = 4; j < 16; j++) for (let i = 0; i < 15; i++) if (s.lit.opaque(i, j)) s.glows.push([i, j, "pink", 3, false, true]);
  }, { shadow: [1, 2] });
}

// ---------------------------------------------------------------------------------------------------------------------
// The cake stand
// ---------------------------------------------------------------------------------------------------------------------

/** One tier: a china plate with a pink line round it. */
function plate(t, cx, y, r, tilt = 0.17) {
  lathe(t, cx, y, [[0, r], [1.4, r - 0.3], [4, r * 0.45]], M.cream, { tilt });
  for (let x = floor(cx - r); x <= cx + r; x++) {
    const k = (x + 0.5 - cx) / r;
    if (abs(k) < 1) t.set(x, floor(y + r * tilt * sqrt(1 - k * k) + 0.5), P.pink);
  }
}
/** A cake in a paper case, its icing piped high: 13 by 14. (cx, base) is the middle of its foot, as for all of these. */
function cupcake(t, cx, base, { paper = M.mint, icing: top = M.blush, fruit = M.berry } = {}) {
  add(t, cx - 7, base - 14, 14, 16, (s) => {
    lathe(s, 7, 9, [[0, 5.2], [4.4, 4]], flutes(paper, { w: 2 }), { tilt: 0.2 });
    for (const [y, r, ry] of [[8.2, 6.2, 2.7], [5.4, 4.6, 2.4], [3.1, 2.8, 1.8]]) add(s, 0, 0, 14, 16, (q) => ball(q, 7, y, r, top, { ry, shine: false }), { shadow: [0, 1] });
    ball(s, 7, 1.6, 1.6, fruit, { shine: false });
  }, { shadow: [1, 1] });
}
/** Two shells and what is between them: 12 by 9. */
function macaron(t, cx, base, m) {
  const C = m.tones;
  add(t, cx - 6, base - 9, 12, 10, (s) => s.stamp(0, 0, [
    "...llllll...",
    ".llhhlmmmmm.",
    "lhhlmmmmmmms",
    "lmmmmmmmmmss",
    ".dsddsddsdd.",
    ".ffffffffgg.",
    ".mlmmlmmsms.",
    "lmmmmmmmmmss",
    ".mmmmmmmsss.",
    "...dssssd...",
  ], { h: C[4], l: C[3], m: C[2], s: C[1], d: C[1], f: P.white, g: P.stone3 }), { shadow: [1, 1] });
}
/** A tart heaped with blueberries: 15 by 12. */
function tart(t, cx, base) {
  add(t, cx - 8, base - 11, 16, 13, (s) => {
    lathe(s, 8, 6.6, [[0, 7.2], [4, 5.4]], flutes(BAKED, { w: 3 }), { tilt: 0.22 });
    for (const [x, y] of [[5.6, 3], [10.2, 3], [3.2, 5.6], [8, 4.8], [12.6, 5.6], [5.6, 6.6], [10.4, 6.6]]) add(s, 0, 0, 16, 13, (q) => ball(q, x, y, 2.5, M.violet, { shine: false }).set(floor(x - 1), floor(y - 1), P.white), { shadow: null });
  }, { shadow: [1, 1] });
}
/** A wedge of something with four layers: 15 by 12. */
function slice(t, cx, base) {
  add(t, cx - 8, base - 11, 16, 12, (s) => s.stamp(0, 0, [
    ".........rr.....",
    ".......prrrb....",
    ".....wwwrbbww...",
    "...wwwwwwwwwwwc.",
    ".wwwwwwwwwwwwwcc",
    "pppppppppppppppb",
    "yyyyyyyyyyyyyyyh",
    "yhhyyyyhhyyyyhhh",
    "wwwwwwwwwwwwwwwc",
    "rrrrrrrrrrrrrrrb",
    "yyyyhhyyyyyhhyyh",
    "yyyyyyyyyyyyyyhh",
  ], { w: P.white, c: P.stone3, p: P.pinkL, r: P.pink, b: P.berry, y: P.sand2, h: P.sand1 }), { shadow: [1, 1] });
}
/** A round bun, its icing on its way down: 14 by 10. */
function bun(t, cx, base, top = M.pink) {
  add(t, cx - 7, base - 10, 14, 11, (s) => {
    ball(s, 7, 6.4, 6.6, BAKED, { ry: 4.4, shine: false });
    clay(s, 1, 1, ["....aaaa....", "..aaaaaaaa..", ".aaaaaaaaaa.", "aaaaaaaaaaaa", "aaaaaaaaaaaa", "aa.aaaa.aaa.", "...aa....a.."], top, { puff: 4 });
    s.stamp(3, 2, ["..hh", ".h..", "h..."], { h: top.tones[5] });
  }, { shadow: [1, 1] });
}
/** The biggest of them: a croissant that hangs over its tier at both ends. Somebody has been at it. */
function croissant(t, x, y) {
  add(t, x, y, 38, 17, (s) => {
    for (const [cx, cy, r, ry] of [[3.2, 12.6, 2.6, 2.6], [34.8, 12.6, 2.6, 2.6], [6.8, 10, 4.2, 4.2], [31.2, 10, 4.2, 4.2], [12, 7.8, 5.6, 5.6], [26, 7.8, 5.6, 5.6], [19, 7, 6.6, 6]])
      add(s, 0, 0, 38, 17, (q) => ball(q, cx, cy, r, BAKED, { ry, shine: false }), { shadow: null });
    // one good bite, three teeth wide, and what it is like inside
    const bite = [[22.6, 1.6, 3.4], [27.4, 3.4, 4.2], [31.6, 5.4, 3.2]];
    const gone = (i, j, more = 0) => bite.some(([cx, cy, r]) => (i + 0.5 - cx) * (i + 0.5 - cx) + (j + 0.5 - cy) * (j + 0.5 - cy) < (r + more) * (r + more));
    for (let j = 0; j < 17; j++)
      for (let i = 0; i < 38; i++) {
        if (!s.solid(i, j)) continue;
        if (gone(i, j)) s.day.clear(i, j);
        else if (gone(i, j, 1.2)) s.set(i, j, P.white);
        else if (gone(i, j, 2.4)) s.set(i, j, P.sand3);
      }
  }, { shadow: [1, 1] });
}

// ---------------------------------------------------------------------------------------------------------------------
// Small life
// ---------------------------------------------------------------------------------------------------------------------

const SCALLOPS = ring(0, 0, 8.7, 8.7, 0, 330);
/** A biscuit with a clock iced on it, stood up in the roof: five to five, and they close at five. */
function biscuit(t, cx, cy) {
  add(t, cx - 11, cy - 11, 23, 23, (s) => {
    clay(s, 0, 0, (i, j) => {
      const [dx, dy] = [i - 11, j - 11];
      // the scalloped edge a cutter leaves
      let edge = 9;
      for (const [x, y] of SCALLOPS) if ((dx - x) * (dx - x) + (dy - y) * (dy - y) < 5) edge = 12;
      return dx * dx + dy * dy < edge * edge;
    }, BAKED, { w: 22, h: 22, puff: 2.4 });
    clock(s, 11, 11, { r: 7.6, rim: WHIP, at: [4, 55], ink: P.s0 });
  }, { shadow: [2, 1] });
}
/** The window full of buns. */
function buns(s) {
  both(s, 0, 0, s.w, s.h, [P.s1, LIGHT.window.core]);
  const one = (x, y) => add(s, x, y, 9, 7, (q) => q.stamp(0, 0, [
    "...hhl...",
    ".hhhllmm.",
    "hhllmmmmd",
    "hllmmmmdd",
    "lmmmmmddd",
    "mmmmddddd",
    ".dddddd..",
  ], { h: P.sand2, l: P.sand1, m: P.honey, d: P.s3 }), { shadow: null });
  for (const y of [8, 17]) {
    for (const x of [0, 9, 19]) one(x, y - 6);
    s.hline(0, y, s.w, P.s4);
  }
}
/** The other one: the chairs are going up on the tables, all but one, and that one is pulled back for somebody. */
function lastTable(s) {
  both(s, 0, 0, s.w, s.h, [P.sea1, LIGHT.window.core]);
  both(s, 0, 14, s.w, s.h - 14, [P.navy, P.s5]);
  s.stamp(1, 0, [
    "....p...p.................",
    "....p...p.................",
    "....p...p.................",
    "....ppppp..............q..",
    "....p...p..............qp.",
    "..qqqqqqqq.............qp.",
    "..pppppppp.............qp.",
    "..pwwwwwwwwwwww........qp.",
    "..p.wwwwwwwwww.........qp.",
    "..p.....kk.........qqqqqp.",
    "..ppp...kk.........pppppp.",
    "..p.p...kk.........p....p.",
    "........kk.........p....p.",
    "........kk.........pppppp.",
    "........kk.........p....p.",
    "......kkkkkk.......p....p.",
  ], { p: [P.pink, P.wine], q: [P.pinkL, P.berry], w: [P.cream, P.s3], k: [P.slate3, P.wine] });
}
/** The foot of a cake: cream piped along the bottom, one swirl after another, on a gold board. */
function piping(t) {
  t.rect(3, 108, 106, 3, P.honey).hline(3, 108, 106, P.yellow);
  for (let x = 4; x < 106; x += 8) {
    if (x > 38 && x < 68) continue; // not across the doorstep
    add(t, x, 101, 8, 8, (s) => s.stamp(0, 0, [
      "...ww...",
      "..wwwc..",
      "..wwccc.",
      ".ccwwwc.",
      ".wwwwcs.",
      "wwwcccss",
      "wccwwwcs",
      ".wwwccs.",
    ], { w: P.white, c: P.stone3, s: P.stone2 }), { shadow: [1, 1] });
  }
}

export const BUILDINGS = {
  corner_cafe() {
    const b = plot(7, 4, { rise: 48 });
    wall(b, { y: 44, m: SPONGE, bow: 0, belly: 0, round: 8, plinth: null });
    const eave = icing(b);
    under(b, 4, 104, eave, 7, { deep: 6 });
    biscuit(b, 14, 28);
    add(b, 16, 0, 80, 48, (t) => {
      const cx = 40;
      plate(t, cx, 37, 35, 0.11);
      pipe(t, [[cx, 38], [cx, 12]], 1.6, M.gold);
      cupcake(t, cx - 26, 39);
      slice(t, cx - 10, 39);
      tart(t, cx + 11, 40);
      gull(t, cx + 20, 32, { pose: "nap" });
      plate(t, cx, 25, 23, 0.15);
      pipe(t, [[cx, 26], [cx, 12]], 1.6, M.gold);
      bun(t, cx - 11, 28);
      macaron(t, cx + 11, 28, M.mint);
      plate(t, cx, 14, 14, 0.15);
      croissant(t, cx - 19, 0);
      uplight(t, cx, 44, 42, "pink");
    });
    const sign = board(b, { face: P.cream, frame: BAKED, ink: P.s0 });
    cream(b);
    for (const [i, x] of [1, 25, 49, 72, 95].entries()) strawberry(b, x, 39 + EAVE(x + 7) - (i % 2), i % 2 === 1);
    awning(b, { x: 5, y: 72, w: 102, h: 12, a: M.pink, b: M.cream, lobe: 11.4 });
    pane(b, { x: 9, y: 82, w: 32, h: 22, inside: lastTable });
    pane(b, { x: 71, y: 82, w: 32, h: 22, inside: buns, glare: false });
    piping(b);
    add(b, 40, 70, 32, 42, (t) => door(t, { mid: 16, base: 40, w: 20, arch: true, m: M.berry, frame: BAKED }), { shadow: [2, 1] });
    tufts(b, [6, 40, 106]);
    return done(b, { sign });
  },
};
