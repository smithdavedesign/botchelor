/** The corner café: it sells cake, and it is one. Chocolate icing for a roof, cream running over the eaves, and nearly closing. */
import { LIGHT, P } from "../palette.mjs";
import {
  M, add, arc, awning, ball, board, both, clay, clock, darker, done, door, gull, lathe, model, pane, pipe, plot, ring, tufts, under, wall,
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
// Pink icing poured over its top and run down its sides: [where round it, half as wide, how far down].
const DRIPS = [[-12, 1.7, 2.4], [-5.5, 1.9, 4.6], [1, 1.7, 2], [7, 1.9, 4.2], [13, 1.7, 2.6]];
/**
 * The cake on the lower tier, whole: two sponges with cream between and under them, pink icing running down from its top,
 * and one candle, lit for somebody. `r` is its radius, `tall` its sides; (cx, base) the middle of its foot.
 */
function layerCake(t, cx, base, { r = 13, tall = 12 } = {}) {
  const icing = (u) => {
    let low = 2.2;
    for (const [c, w, long] of DRIPS) {
      const k = (u - c) / w;
      if (k * k < 1) low = max(low, 2.2 + long * sqrt(1 - k * k));
    }
    return low;
  };
  const layer = (v) => (v < 5.4 ? BAKED : v < 7.2 ? WHIP : v < 10.6 ? BAKED : WHIP);
  lathe(t, cx, base - tall, [[0, r], [tall, r]], (u, v) => (v < icing(u) ? M.blush : layer(v)), { tilt: 0.2, straight: true });
  // the candle, a little to the left of the middle, and its flame: all the light the stand has at night
  const [x, y] = [round(cx - 5), round(base - tall + 1)];
  t.vline(x, y - 4, 5, P.white).vline(x + 1, y - 4, 5, P.pinkL).set(x, y - 2, P.pinkL).set(x + 1, y - 2, P.pink);
  t.set(x, y - 5, P.orange).set(x + 1, y - 5, P.yellow).set(x, y - 6, P.yellow);
  t.beam(x, y - 5, LIGHT.amber.core, "amber", 6).beam(x + 1, y - 5, LIGHT.amber.hot, "amber", 6).beam(x, y - 6, P.white, "amber", 6);
}
/** The one thing on the top tier: a croissant that hangs over it at both ends. Somebody has been at it. */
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
/** The foot of a cake: cream piped along the bottom, a swirl and a gap and a swirl, on a gold board. */
function piping(t) {
  t.rect(3, 108, 106, 3, P.honey).hline(3, 108, 106, P.yellow);
  for (let x = 4; x < 106; x += 16) {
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
    // the cake stand, one thing on each of its two tiers: a whole cake below, the croissant on top, a gull napping by the cake
    add(b, 16, 0, 80, 48, (t) => {
      const cx = 40;
      plate(t, cx, 38, 29, 0.12);
      pipe(t, [[cx, 38], [cx, 13]], 1.6, M.gold); // its rod, behind the cake
      layerCake(t, cx - 1, 38);
      gull(t, cx + 14, 32, { pose: "nap" });
      plate(t, cx, 14, 14, 0.15);
      croissant(t, cx - 19, 0);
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
