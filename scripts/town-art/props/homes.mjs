/**
 * The four private houses on the Heights, each with somebody in it: the tall one belongs to a cat, the thatched one has
 * let its chimney to a stork, the round one keeps bees in its hat, and the thin one is looking at everybody else.
 */
import { LIGHT, P, shade, tint } from "../palette.mjs";
import { icos, isin } from "../pix.mjs";
import {
  M, Toy, add, blocks, both, chimney, curve, darker, dice, done, door, gable, gableLine, grained, ivy, lathe, later, lip, model, pane, pipe, planks, plinth, plot,
  put, steps, thatch, tiles, timbers, tonesOf, tufts, under, wall, windowBox,
} from "../buildings/kit.mjs";

const { abs, floor, max, min, round, sqrt } = Math;
const mod = (a, n) => ((a % n) + n) % n;
const WHITE = darker(M.cream, -1);
/** The front half of an ellipse: the row of a round edge at x. */
const front = (cx, y, r, flat = 0.3) => (x) => y + sqrt(max(0, 1 - ((x - cx) / r) * ((x - cx) / r))) * r * flat;

// ---------------------------------------------------------------------------------------------------------------------
// home.0: a painted lady of a house, violet slates and white lace, kept just so for the one who owns it: a cat
// ---------------------------------------------------------------------------------------------------------------------

/** The owner, at home, in its crown. 14 by 15. */
const CAT = [
  "....g.gg.g....",
  "..w.gggggg.w..",
  ".wpwggggggwpw.",
  ".wwwwwwwwwwww.",
  "wwwwwwwwwwwwww",
  "wkkkkwwwwkkkkw",
  "wwekwwwwwwekww",
  "wwwwwwppwwwwww",
  "wwwwkwwwwkwwws",
  ".swwwkkkkwwws.",
  "..bbbbggbbbb..",
  ".wwwwwggwwwww.",
  "wwwwwwwwwwwwws",
  "wwwwwwwwwwwwss",
  "wwwwwwwwwwwwss",
];
const FUR = { w: [P.white, "#572f5c"], s: [P.stone3, "#572f5c"], p: [P.pinkL, "#572f5c"], k: [P.plum1, "#572f5c"], e: [P.leaf2, LIGHT.green.hot], b: [P.berry, "#572f5c"], g: [P.yellow, LIGHT.amber.core] };
/** Its best room, and a cushion. */
function catRoom(s) {
  both(s, 0, 0, s.w, s.h, [P.plum2, LIGHT.window.core]);
  both(s, 0, 0, s.w, 8, [P.plum2, LIGHT.window.hot]);
  s.stamp(round(s.w / 2) - 7, s.h - 18, CAT, FUR);
  both(s, 0, s.h - 3, s.w, 3, [P.berry, "#b8435c"]);
  both(s, 0, s.h - 3, s.w, 1, [P.pink, "#e0607c"]);
}
/** And its portrait, in the next one, under a picture lamp. */
function catPortrait(s) {
  both(s, 0, 0, s.w, s.h, [P.sea1, "#4a3a86"]);
  const x = round(s.w / 2) - 6;
  both(s, x, 3, 12, 15, [P.yellow, LIGHT.amber.core]);
  both(s, x + 1, 4, 11, 14, [P.s3, "#b07a4a"]);
  both(s, x + 1, 4, 10, 13, [P.wine, "#8c3f5a"]);
  s.stamp(x + 1, 5, ["..w....w..", ".wwgggggw.", ".wwwwwwww.", ".wkwwwwkw.", ".wwwppwww.", "..wwwwww..", "cccccccccc", ".cbcbcbcb.", ".bbbggbbb.", "bbbbbbbbbb", "bbbbbbbbbb"].map((r) => r.padEnd(10, ".")), {
    w: [P.white, LIGHT.window.hot], g: [P.yellow, LIGHT.amber.hot], k: [P.ink, "#572f5c"], p: [P.pink, LIGHT.pink.core], c: [P.cream, LIGHT.window.hot], b: [P.violet, "#8466b8"],
  });
}

/** Its supper is served: the butler, and a fish on a silver dish held high. 20 by 20. */
const BUTLER = [
  "...........o....o...",
  "..........oooo.oo...",
  ".........oyoooooo...",
  "..hhhh...oooooo.oo..",
  ".hhhhhh...ooo....o..",
  ".hhffff.SSSSSSSSSSSS",
  ".hffkff..ssssssssss.",
  ".hfffffp....ww......",
  "..fkkf......ww......",
  "..wffw.....jjj......",
  ".jjwbww...jjj.......",
  "jjjjbwjjjjjj........",
  "jJjjwwjjjjj.........",
  "jJjjwwjjjj..........",
  "jJjjjwjj............",
  "jJjjjjjj............",
  "jJjjjjjj............",
  "jJjjjjjj............",
];
function supper(s) {
  both(s, 0, 0, s.w, s.h, [P.plum4, LIGHT.window.core]);
  both(s, 0, 0, s.w, 7, [P.plum3, LIGHT.window.hot]);
  const dark = "#572f5c";
  s.stamp(0, s.h - BUTLER.length, BUTLER, { o: [P.orange, "#b8435c"], y: [P.yellow, "#b8435c"], S: [P.white, dark], s: [P.slate3, dark], h: [P.slate1, dark], f: [P.s5, dark], p: [P.terra3, dark], k: [P.plum1, dark], w: [P.white, dark], b: [P.berry, dark], j: [P.slate1, dark], J: [P.slate2, dark] });
}

/** Painted clapboard: one fine line to a board, and nothing else on it. */
const clap = (m, h = 5) => grained(m, (u, v, tone) => (mod(floor(v), h) === h - 1 ? tone - 1 : tone));
/** Fish-scale slates: each row of them a line of round shadows. */
const fish = (m, w = 6, h = 5) =>
  grained(m, (u, v, tone) => {
    const a = mod(u + (mod(floor(v / h), 2) * w) / 2, w) - w / 2;
    return mod(v, h) > h * sqrt(max(0, 1 - (a * a * 4) / (w * w))) - 0.2 ? tone - 1 : tone;
  });
/** A turned white post from row `top` down to row `base`, with a curl of lace either side of its head. */
function post(t, x, top, base) {
  add(t, x - 5, top, 13, base - top + 1, (s) => {
    s.stamp(0, 0, ["wwwww...wwwww", ".wwww...wwss.", "...ww...ws...", "....w...s...."], { w: P.white, s: P.stone3 });
    s.rect(5, 0, 3, s.h, P.white).vline(7, 0, s.h, P.stone2).rect(4, s.h - 3, 5, 3, P.cream).vline(8, s.h - 3, 3, P.stone2).rect(4, 6, 5, 2, P.white).vline(8, 6, 2, P.stone2);
  }, { shadow: [2, 0] });
}
/** A lace edge hanging from a line. */
function lace(t, x, w, yAt, m = WHITE) {
  const C = tonesOf(m);
  for (let i = 0; i < w; i++) {
    const [y, k] = [floor(yAt(x + i + 0.5)), mod(i, 5)];
    if (k < 4) t.set(x + i, y, C[2]);
    if (k === 1 || k === 2) t.set(x + i, y + 1, C[2]);
  }
}

function home0(pink = M.blush) {
  const b = plot(7, 4, { rise: 48 });
  const slates = fish(M.violet);
  const [walls, shady] = [clap(pink), clap(darker(pink))];
  const g = { x: 2, w: 68, peak: 18, drop: 32, shape: 0.25 };
  wall(b, { x: 6, w: 60, y: 16, m: walls, bow: 0, belly: 0, round: 4, top: gableLine(g) });
  const roof = gable(b, { ...g, deep: 10, m: slates, trim: WHITE, trimH: 5 });
  under(b, 6, 60, roof.edge, 4);
  b.stamp(34, 1, [".gg.", "gggh", ".hh.", ".gh.", ".gh.", ".gh."], { g: P.yellow, h: P.honey });
  pane(b, { x: 25, y: 30, w: 22, h: 25, shape: "arch", frame: WHITE, light: "window", dark: true, inside: catPortrait, reach: 0 });
  // under the porch
  wall(b, { x: 6, w: 60, y: 60, h: 44, m: shady, bow: 0, belly: 0, round: 3, plinth: null });
  const deckAt = (x) => (x < 66 ? 104 : front(84, 99, 26)(x));
  for (let x = 2; x < 110; x++) {
    const y = round(deckAt(x + 0.5));
    for (let k = y - min(6, round((111 - x) * 0.7)); k < y; k++) b.set(x, k, k < y - 4 ? P.s3 : P.s4);
  }
  add(b, 64, 60, 40, 48, (t) => lathe(t, 20, 0, [[0, 17], [38, 17]], shady, { straight: true, cap: false }), { shadow: [3, 1] });
  lip(b, 1, 110, deckAt, 6, M.cream, { r: 1 });
  pane(b, { x: 12, y: 72, w: 24, h: 24, frame: WHITE, inside: supper });
  pane(b, { x: 79, y: 76, w: 17, h: 23, frame: WHITE, dark: true, bars: [1, 1], back: [P.sea1, null] });
  door(b, { base: 102, w: 18, h: 35, m: M.berry, frame: WHITE, arch: true, glass: "arch", step: null });
  b.stamp(51, 92, [".gggggggg.", "gppppppppg", "gpkppppkpg", "gpkkppkkpg", "gpkkkkkkpg", "gpkkkkkkpg", "gppkkkkppg", "gppppppppg", "gggggggggg"], { g: P.yellow, k: P.plum1, p: P.pinkL }); // the owner's own door
  steps(b, { w: 24, n: 2, tall: 4 });
  // the porch roof, along the front and then round the tower
  const eave = (x) => (x < 62 ? 63 : front(84, 61, 26)(x));
  for (const x of [3, 38, 71, 102]) post(b, x, round(eave(x + 1)) + 3, round(deckAt(x + 1)) - 1);
  under(b, 2, 108, (x) => eave(x) + 5, 6, { deep: 2 });
  lace(b, 1, 102, (x) => eave(x) + 3);
  model(b, 1, 52, 64, 13, (x, y) => (y < eave(x) ? [-0.05, x < 30 ? -0.6 : -0.3, x, y] : null), slates);
  lathe(b, 84, 50, [[0, 16], [11, 26]], slates, { straight: true, cap: false });
  lip(b, 1, 63, eave, 4, WHITE, { r: 1 });
  lip(b, 58, 52, front(84, 61, 26), 4, WHITE, { r: 1 });
  // the tower comes up through it
  add(b, 60, 0, 48, 60, (t) => {
    const cx = 24;
    lathe(t, cx, 26, [[0, 17], [25, 17]], walls, { straight: true, cap: false });
    under(t, cx - 17, 35, front(cx, 30, 19), 5);
    lathe(t, cx, 6, [[0, 0.8], [5, 2.8], [12, 9], [18, 17], [21, 22]], slates);
    lip(t, cx - 22, 45, front(cx, 26, 22.5), 3, WHITE, { r: 1 });
    t.stamp(cx - 3, 1, ["g.gg.g", "gggggg", "gggggg", ".hhhh.", ".hhhh."], { g: P.yellow, h: P.honey });
    pane(t, { x: cx - 12, y: 35, w: 24, h: 23, shape: "arch", frame: WHITE, sill: null, inside: catRoom });
  }, { shadow: [2, 2] });
  ivy(b, 1, 110, 12, 64, { m: M.leaf, bloom: M.pink });
  ivy(b, 5, 66, 20, 13, { m: M.leaf, bloom: M.pink, salt: 5 });
  tufts(b, [30, 88, 105], { bloom: M.pink });
  return b;
}

// ---------------------------------------------------------------------------------------------------------------------
// home.1: half-timbered, sagging, thatch down to its eyebrows; the stork on its chimney has brought something and can wait
// ---------------------------------------------------------------------------------------------------------------------

/** The lodger, with a delivery. 36 by 28. */
const STORK = [
  "...............wwww.................",
  "..............wwwwww................",
  ".............wwwewwww...............",
  "........oooooowwwwwww...............",
  "....oooooooooowwwwwww...............",
  "....oOOOO.....Wwwwww................",
  "...bb..........Wwwww................",
  "..bbbb..........wwww................",
  "..b..bb.........wwwww...............",
  "..bb.bb........wwwwwww..............",
  "..bbbbb.......wwwwwwwwwwww..........",
  ".bbbbbbb......wwwwwwwwwwwwwwww......",
  ".bhhbhhbb.....wwwwwwkkkkkkkkwwww....",
  "bbhhhhhbb.....wwwwkkkKKKKKkkkkkwww..",
  "bbbhhhbbB.....WwwwkkkkkkkkkkkKKkkkk.",
  "bbbbhbbbB......wwwwkkkkkkkkkkkkkkkkk",
  ".bbbbbbB.......WWwwwwwkkkkkkkkkkkk..",
  "..BBBBB..........WWwwwwwwwkkkkk.....",
  "...................WWWWWWWW.........",
  ".....................oo.............",
  ".....................oOo............",
  ".....................o.oo...........",
  ".....................ooo............",
  ".....................o..............",
  ".....................o..............",
  ".....................o..............",
  ".....................o..............",
];
/** Who lives here: she has seen what is on the chimney, and is knitting as fast as she can. 22 by 18. */
const KNITTER = [
  ".hhh......lllllllllll.",
  "hhhhh......pp.bb.pp...",
  "hhhhh......pp.bb.pp...",
  ".hhhhhhh...ppp.bbppp..",
  "..hhhfffff............",
  ".hhhffggggf...........",
  ".hhffgwkgf............",
  ".hhffgwkgff...........",
  "..fffggggf............",
  "....fffff.....n.......",
  "..cccccccc...n........",
  ".cccccccccc.n.........",
  ".ccccccccccffppp......",
  ".cccccccccnffnppp.....",
  ".ccccccccc...nnpp.....",
  ".cccccccc.....pppp....",
  ".cccccccc......pppp...",
  ".cccccccc......pppp...",
];
function knitting(s) {
  const dark = "#572f5c";
  both(s, 0, 0, s.w, s.h, [P.s3, LIGHT.amber.core]);
  both(s, 0, 0, s.w, 8, [P.s2, LIGHT.window.hot]);
  s.stamp(0, s.h - KNITTER.length, KNITTER, { h: [P.slate4, dark], f: [P.s7, dark], g: [P.yellow, dark], k: [P.ink, dark], w: [P.white, dark], c: [P.violet, dark], n: [P.white, dark], l: [P.s1, "#8a4f5e"], p: [P.pinkL, "#c2476f"], b: [P.sea3, "#8466b8"] });
}

/** Combed straw from `top(x)` down to `eave(x)`, round at both ends and sagging where it is old, with a fringe that wants cutting. */
function oldThatch(t, x0, x1, top, eave, m = M.sand) {
  const C = tonesOf(m);
  const cx = (x0 + x1) / 2;
  model(t, x0, 0, x1 - x0, t.h, (x, y) => {
    const [a, b] = [top(x), eave(x)];
    if (x < x0 || x > x1 || y < a || y > b) return null;
    const k = (y - a) / (b - a);
    const d = (x - cx) / ((x1 - x0) / 2);
    return [d * d * d * 0.85, -0.8 + 1.1 * k * k + 0.1 * k, x, 130 + y - b];
  }, thatch(m, { h: 13 }));
  for (let x = x0 + 2, n = 0; x < x1 - 3; n++) {
    const w = 4 + floor(dice(n, 1, 5) * 4);
    const long = 2 + floor(dice(n, 2, 5) * 4);
    for (let i = 0; i < w && x + i < x1; i++) {
      const k = i / (w - 1);
      const drop = round(long * (k < 0.6 ? k / 0.6 : (1 - k) / 0.4));
      const y = floor(eave(x + i + 0.5));
      for (let j = -1; j <= drop; j++) t.set(x + i, y + j, C[i === 0 ? 3 : i === w - 1 ? 1 : 2]);
    }
    x += w;
  }
}
/** A window looking out from under the thatch, the straw swelled up over it like an eyebrow. (cx, y) is the top middle of its glass. */
function eyebrow(t, cx, y, { w = 18, h = 12, ...more } = {}) {
  const C = tonesOf(M.sand);
  const wide = w * 0.5 + 8;
  const over = (x) => y + 4 - sqrt(max(0, 1 - ((x - cx) / wide) * ((x - cx) / wide))) * 6.5; // the brow's lower edge
  // the cheek of plaster either side of it, set back in the straw
  for (let x = floor(cx - w * 0.5 - 2); x < cx + w * 0.5 + 2; x++) {
    const out = abs(x + 0.5 - cx) - w * 0.5;
    const low = y + h - (out > 1 ? 1 : 0);
    for (let k = floor(over(x + 0.5)) - 1; k <= low; k++) t.set(x, k, x < cx - w * 0.5 ? P.s3 : P.stone3);
    if (out > 0) t.set(x, low + 1, C[4]);
  }
  pane(t, { x: round(cx - w / 2), y: y - 1, w, h: h + 1, frame: M.timber, thick: 2, sill: M.timber, reach: 3, ...more });
  under(t, round(cx - w * 0.5 - 2), w + 4, over, 3, { deep: 1 });
  for (let x = floor(cx - wide); x < cx + wide; x++) {
    const e = floor(over(x + 0.5));
    const hang = floor(dice(floor(x / 2), 3, 9) * 2.4);
    for (let k = -6; k < hang; k++) t.set(x, e + k, C[k < -4 ? 4 : k < -2 ? (mod(x, 5) === 2 ? 2 : 3) : k < 0 ? (mod(x, 4) === 1 ? 1 : 2) : 2]);
  }
}
/** The other half of the house, in his nightcap, who had been told it was only a gull. 14 by 9. */
function awake(s) {
  const dark = "#572f5c";
  both(s, 0, 0, s.w, s.h, [P.s2, LIGHT.window.core]);
  s.stamp(2, 0, ["...bbb....", "..bbbbbb..", ".bbbbbbbww", ".wwwwwww.w", ".fkwffkw..", ".fwwffww..", ".ssffffss.", "sssssssss."], { b: [P.blueL, dark], w: [P.white, dark], f: [P.s7, dark], k: [P.ink, LIGHT.window.hot], s: [P.slate4, dark] });
}
/** A hollyhock against a wall: a tall stem, big flowers at the bottom and buds at the top. */
function hollyhock(t, x, base, h, m) {
  add(t, x - 4, base - h, 10, h + 1, (s) => {
    const C = tonesOf(m);
    s.vline(4, 1, h - 1, P.leaf1);
    s.stamp(0, h - 6, [".ll.ll..", "llllllll", "lmllmlll", ".mmlmmm.", "..mmmm.."], { l: P.leaf3, m: P.leaf2 });
    s.stamp(3, 0, [".l.", "lal", ".l."], { l: P.leaf3, a: C[3] });
    for (let y = 4, i = 0; y < h - 8; i++) {
      const big = y > h * 0.45;
      const left = i % 2 ? 4 : 1;
      s.stamp(left, y, big ? [".bb.", "bbab", "baab", ".bb."] : [".b.", "bab", ".b."], { a: C[4], b: C[i % 3 === 2 ? 3 : 2] });
      y += big ? 4 : 3;
    }
  }, { shadow: [1, 1] });
}

function home1() {
  const b = plot(7, 4, { rise: 48 });
  const body = wall(b, { x: 5, w: 84, y: 58, m: M.cream, bow: 0, belly: 1, round: 5 });
  timbers(b, body, { posts: [5, 39, 70, 84], rails: [10], m: M.timber, thick: 4 });
  timbers(b, body, { braces: [[10, 74, 38, 103]], m: M.timber, thick: 3 });
  pane(b, { x: 10, y: 72, w: 27, h: 23, frame: M.timber, sill: M.timber, light: "amber", inside: knitting });
  door(b, { w: 18, h: 35, arch: true, glass: "round", m: M.sea, frame: M.timber });
  const top = (x) => {
    const k = (x - 1) / 92;
    const end = k < 0.2 ? (0.2 - k) / 0.2 : k > 0.82 ? (k - 0.82) / 0.18 : 0;
    const dip = max(0, 1 - ((k - 0.5) / 0.34) * ((k - 0.5) / 0.34));
    return 24 + 5 * dip + (1 - sqrt(max(0, 1 - end * end))) * 34;
  };
  const eave = (x) => 63 + 3 * (1 - ((x - 47) / 46) * ((x - 47) / 46));
  under(b, 6, 82, (x) => eave(x) + 2, 7, { deep: 2 });
  add(b, 0, 0, 96, 74, (t) => {
    oldThatch(t, 1, 93, top, eave);
    eyebrow(t, 25, 46, { dark: true, bars: [1, 0] });
    eyebrow(t, 66, 46, { inside: awake });
  }, { shadow: [2, 2] });
  // the chimney: big enough for an ox downstairs and a stork on top
  add(b, 78, 26, 33, 85, (t) => {
    const at = (y) => (y < 34 ? 0 : y > 46 ? 5 : ((y - 34) / 12) * 5);
    model(t, 0, 5, 33, 80, (x, y) => {
      const [l, r] = [7 - at(y), 26 + at(y)];
      return x < l || x > r || y > 84 ? null : [x < l + 3 ? -0.6 : x > r - 5 ? 0.75 : 0, y > 33 && y < 47 ? -0.4 : 0.05, x - l, y];
    }, blocks(M.plaster, { h: 7 }), { bounce: false });
    plinth(t, { x: 1, w: 31, base: 84 });
    lip(t, 4, 25, 4, 5, M.plaster, { r: 1 });
    // the iron that holds it together
    t.stamp(11, 22, [".kk...kk.", "khhk.khhk", "kh..k..hk", "kh.....hk", ".kh...hk.", "..kh.hk..", "...khk...", "....k...."], { k: P.slate1, h: P.slate3 });
  }, { shadow: [0, 0] });
  // the nest, and its tenant
  add(b, 75, 18, 36, 16, (t) => {
    const C = tonesOf(M.pine);
    for (let y = 0; y < 14; y++) for (let x = 0; x < 36; x++) {
      const [dx, dy] = [(x + 0.5 - 18) / 16, (y + 0.5 - 4) / 10];
      if (y > 3 && dx * dx + dy * dy < 1) t.set(x, y, C[1]);
    }
    for (let n = 0; n < 46; n++) {
      const y = 3 + floor(dice(n, 1, 4) * 10);
      const half = 16 * sqrt(max(0, 1 - ((y - 4) / 10) * ((y - 4) / 10)));
      const x = 18 - half + dice(n, 2, 4) * (half * 2 - 5);
      const long = 5 + floor(dice(n, 3, 4) * 5);
      const tilt = (dice(n, 4, 4) - 0.5) * 0.7;
      for (let i = 0; i < long; i++) t.set(round(x - 1 + i), round(y + i * tilt), C[2 + floor(dice(n, 5, 4) * 3) - (y > 9 ? 1 : 0)]);
    }
  }, { shadow: [2, 2] });
  add(b, 68, 0, 38, 29, (t) => t.stamp(1, 1, STORK, { w: P.white, W: P.stone2, e: P.ink, k: P.plum1, K: P.plum2, o: P.orange, O: P.terra2, b: P.sea3, B: P.sea2, h: P.pink }), { shadow: [1, 1] });
  hollyhock(b, 41, 110, 32, M.pink);
  hollyhock(b, 73, 110, 42, M.berry);
  hollyhock(b, 79, 110, 33, M.yellow);
  tufts(b, [8, 31, 106]);
  return b;
}

// ---------------------------------------------------------------------------------------------------------------------
// home.small.0: round and whitewashed under a moss hat, with a beehive for a bobble, just out of a certain person's reach
// ---------------------------------------------------------------------------------------------------------------------

/** Something soft that a wheel could have turned if the wheel had wandered: `rings` are [row, middle, radius] from its top down, seen a little from above. Grain: u across, v down. */
function wandering(t, rings, m, { tilt = 0.2 } = {}) {
  const [middle, radius] = [curve(rings.map(([q, c]) => [q, c])), curve(rings.map(([q, , r]) => [q, r]))];
  const at = (q) => [middle(q), max(0.5, radius(q))];
  const skin = new Map();
  const [first, last] = [rings[0][0], rings[rings.length - 1][0]];
  for (let q = last; q >= first; q -= 0.5) {
    const [cx, r] = at(q);
    const slope = (at(min(last, q + 1))[1] - at(max(first, q - 1))[1]) / 2;
    const c = 1 / sqrt(1 + slope * slope);
    for (let y = floor(q - r * tilt); y <= q + r * tilt; y++)
      for (let x = floor(cx - r); x <= cx + r; x++) {
        const [dx, dy] = [(x + 0.5 - cx) / r, (y + 0.5 - q) / (r * tilt)];
        const d = sqrt(dx * dx + dy * dy);
        if (d <= 1) skin.set(y * 1000 + x, [(dx / (d || 1)) * c, (dy / (d || 1)) * c * tilt - slope * c * 0.94, x - cx, q]);
      }
  }
  return model(t, 0, 0, t.w, t.h, (x, y) => skin.get(floor(y) * 1000 + floor(x)) ?? null, m);
}
/** A little cushion of moss: lighter on top, darker under, whatever the green is there. */
const CUSHION = ["..aaaa..", ".aaaaaa.", "a.....dd", ".dddddd."];
function cushionOf(t, x, y) {
  CUSHION.forEach((row, j) => [...row].forEach((ch, i) => {
    const now = t.get(x + i, y + j);
    if (now && ch !== ".") t.set(x + i, y + j, ch === "a" ? tint(now) : shade(now));
  }));
}
const DAISY = [".ww.", "wyyw", "wyyw", ".ww."];
const PATCH = [".s.s.s.s..", "sxxxxxxx..", ".xxxxxxxxs", "sxxxxxxxx.", ".xxxxxxxxs", "sxxxxxxxx.", ".xxxxxxxxs", "..xxxxxxx.", "..s.s.s.s."];
const TOADSTOOL = ["..rrr..", ".rwrrr.", "rrrrwrr", "rwrrrrr", "..ccs..", "..ccs.."];
/** Him. He can see it from here. 12 by 11. */
const BEAR = [
  "..bb....bb..",
  ".bppbbbbppb.",
  ".bpBBBBbbpb.",
  "..BBBBbbbb..",
  ".bbwkbbwkbb.",
  ".bbbbssbbbb.",
  ".bbssnnssbb.",
  ".bbssnnssbb.",
  "..bssrrssb..",
  "..bbbrrbbb..",
  ".bbbbbbbbbb.",
];
function bear(s) {
  const dark = "#572f5c";
  both(s, 0, 0, s.w, s.h, [P.sand2, LIGHT.window.core]);
  both(s, 0, 0, s.w, 5, [P.sand1, LIGHT.window.hot]);
  s.stamp(round(s.w / 2) - 6, s.h - 11, BEAR, { b: [P.s2, dark], B: [P.s3, dark], p: [P.s4, dark], w: [P.white, LIGHT.window.hot], k: [P.ink, dark], s: [P.s5, dark], n: [P.ink, dark], r: [P.pink, "#b8435c"] });
}
/** A bee, and which way it is going. */
const BEE = [".ww..", "wwkyk", ".kykyk", "..yky"].map((r) => r.padEnd(6, "."));

function home2() {
  const b = plot(5, 4, { rise: 48 });
  const moss = { tones: [P.leaf0, P.g0, P.g1, P.g2, P.g3, P.g4] };
  lathe(b, 40, 54, [[0, 28], [22, 31], [45, 30.4], [46, 31.4], [50, 31.4]], (u, v) => (v > 45 ? M.plaster : WHITE), { tilt: 0.2, cap: false });
  under(b, 11, 58, (x) => 62 + sqrt(max(0, 1 - ((x - 40) / 37) * ((x - 40) / 37))) * 7, 4, { deep: 1 });
  pane(b, { x: 10, y: 74, w: 11, h: 11, shape: "round", frame: M.timber, thick: 2, light: "amber", sill: null, bars: [1, 1] });
  // the round door, planked in honey
  add(b, 19, 71, 42, 41, (t) => {
    model(t, 0, 0, 42, 40, (x, y) => {
      const [dx, dy] = [x - 21, y - 20];
      const d = sqrt(dx * dx + dy * dy);
      if (d > 19.5 || y > 39) return null;
      return d > 16 ? [(dx / d) * (d - 17.5) * 0.5, (dy / d) * (d - 17.5) * 0.5, 0, 0] : [dx < -12 ? 0.3 : 0, dy < -12 ? 0.6 : 0, x, 1];
    }, (u, v) => (v ? planks(M.gold, { w: 7 }) : M.timber), { bounce: false });
    for (const y of [12, 29]) t.rect(6, y, 11, 3, P.s1).hline(6, y, 10, P.s3).set(8, y + 1, P.s4).set(13, y + 1, P.s4);
    // a pane cut like a cell of the comb
    for (let y = 0; y < 13; y++) for (let x = 0; x < 13; x++) {
      const out = abs(x - 6) * 0.5 + abs(y - 6);
      if (abs(x - 6) > 6 || out > 6.6) continue;
      if (abs(x - 6) > 4 || out > 4.6) t.set(x + 17, y + 10, x + y < 12 ? P.s3 : P.s1);
      else t.set(x + 17, y + 10, x + y < 9 ? P.sea3 : P.sea1).beam(x + 17, y + 10, LIGHT.amber.core, "amber", 3, { soft: true });
    }
    t.stamp(32, 21, ["yh", "hs"], { y: P.sand3, h: P.yellow, s: P.s2 });
  }, { shadow: [2, 1] });
  b.doors.push({ x: 24, y: 75, w: 32, h: 35 });
  b.rect(27, 108, 26, 3, P.stone2).hline(27, 108, 26, P.cream).hline(27, 110, 26, P.stone1);
  // the hat
  add(b, 0, 0, 80, 74, (t) => {
    wandering(t, [[10, 50, 7], [14, 47, 11], [22, 43, 17.5], [32, 41, 23], [42, 40, 26.5], [47, 40, 29], [51, 40, 35], [55, 40, 38], [58, 40, 38.3], [61, 40, 36.5]], moss);
    pipe(t, [[46, 14], [54, 7.5], [62, 8], [69, 17]], (k) => 8 - 5.2 * k, moss);
    for (const [x, y] of [[47, 20], [52, 35], [33, 14], [21, 31], [4, 55], [23, 59], [45, 60], [62, 54]]) cushionOf(t, x, y);
    // it has been mended with the tablecloth
    PATCH.forEach((row, j) => [...row].forEach((ch, i) => ch !== "." && t.set(48 + i, 29 + j, ch === "s" ? P.white : mod(floor((i + 1) / 2) + floor((j + 1) / 2), 2) ? P.pink : P.pinkP)));
    // a daisy chain for a hatband
    for (let x = 13; x < 67; x++) {
      const k = (x - 39.5) / 28;
      const y = round(43 + 8 * sqrt(max(0, 1 - k * k)));
      if (t.solid(x, y)) t.set(x, y, P.g4);
    }
    for (let i = 0; i <= 8; i++) {
      const d = 12 + i * 19.5;
      const [x, y] = [40 - (28 * icos(round(d))) / 1024, 43 + (8 * isin(round(d))) / 1024];
      t.stamp(round(x) - 2, round(y) - 2, DAISY, { w: i > 6 ? P.stone2 : P.white, y: i > 6 ? P.honey : P.yellow });
    }
    t.stamp(9, 49, TOADSTOOL, { r: P.pink, w: P.white, c: P.cream, s: P.stone2 });
    t.stamp(15, 52, [".rr.", "rwrr", ".cs."], { r: P.pink, w: P.white, c: P.cream, s: P.stone2 });
  }, { shadow: [0, 0] });
  add(b, 24, 18, 22, 22, (t) => pane(t, { x: 1, y: 1, w: 20, h: 20, shape: "round", frame: M.cream, sill: null, inside: bear }), { shadow: [1, 2] });
  // the bobble
  b.vline(69, 18, 5, P.s2);
  add(b, 59, 20, 20, 23, (t) => {
    lathe(t, 10, 4, [[0, 2], [2, 4.5], [5, 7], [10, 8.3], [14, 8], [15, 7]], grained(M.gold, (u, v, tone) => (mod(floor(v), 3) === 2 ? tone - 1 : tone)), { tilt: 0.2, straight: false });
    t.stamp(7, 15, [".kkkk.", "kkkkkk", "kkkkkk"], { k: P.s1 });
  }, { shadow: null });
  later(b, (t, dx, dy) => {
    for (const [x, y, flip] of [[9, 24, false], [50, 20, true], [73, 8, true]]) t.stamp(dx + x, dy + y, BEE, { w: P.lilacP, k: P.ink, y: P.yellow }, { flip });
  });
  tufts(b, [9, 66, 74], { bloom: M.pink });
  return b;
}

// ---------------------------------------------------------------------------------------------------------------------
// home.small.1: tall, thin, sky blue, and leaning: it has been craning its neck to see into the big house for years
// ---------------------------------------------------------------------------------------------------------------------

/** Stand `toy` on `t` at (x, y) with every row of it pushed `push(row)` pixels to the side, lights and all. */
function leaning(t, toy, x, y, push) {
  for (let j = 0; j < toy.h; j++) {
    const row = new Toy(toy.w, toy.h);
    for (let i = 0; i < toy.w; i++) {
      if (toy.day.opaque(i, j)) row.set(i, j, toy.day.get(i, j));
      if (toy.lit.opaque(i, j)) row.glow(i, j, toy.lit.get(i, j));
    }
    row.glows = toy.glows.filter((g) => g[1] === j);
    put(t, row, x + round(push(j)), y, { shadow: null, line: false });
  }
  for (const [fn, a, b] of toy.soft) t.soft.push([fn, x + a + round(push(0)), y + b]);
  for (const d of toy.doors) t.doors.push({ ...d, x: x + d.x + round(push(d.y)), y: y + d.y });
  return t;
}
/** Her, in her curlers, not looking at anybody in particular. 12 by 16. */
const NOSY = [
  "...pp.yy....",
  "..ppPyyYpp..",
  "..PppYyyppP.",
  "..hhhhhhpPp.",
  ".ffffhhhhh..",
  ".fffffhhhh..",
  ".fffffffgh..",
  "fffffffff...",
  "fffffffff...",
  ".ffffffff...",
  ".rrfffffs...",
  "..ffffss....",
  "....fff.....",
  "..bbbbbbb...",
  ".bbbbbbbbb..",
  ".bbbbbbbbb..",
];
const GLASSES = ["..kkk.kkk..", "cgkKKgKKKkk", "cgkKKgKKKkk", "cgkkkgkkkkk", "..kkk.kkk.."];
function nosy(s) {
  const dark = "#572f5c";
  both(s, 0, 0, s.w, s.h, [P.plum2, LIGHT.window.core]);
  s.stamp(0, s.h - NOSY.length, NOSY, { p: [P.pink, dark], P: [P.pinkL, dark], y: [P.yellow, dark], Y: [P.sand3, dark], h: [P.s2, dark], f: [P.s7, dark], s: [P.s5, dark], g: [P.sea3, dark], r: [P.berry, dark], b: [P.sea2, dark] });
  // the curtain is drawn, of course, all but the corner she is holding
  for (let y = 0; y < s.h; y++) {
    const k = (y - s.h + 9) / 9;
    const from = 11 + round(k < 0 ? k * k * 3 : k * k * 4);
    for (let x = from; x < s.w; x++) both(s, x, y, 1, 1, x === from ? [P.white, LIGHT.window.hot] : mod(x, 4) === 2 ? [P.pinkL, "#efb27c"] : [P.pinkP, "#ffd9a0"]);
  }
  s.stamp(10, s.h - 11, ["fff", "ssf", "fff", "ssf"], { f: [P.s7, dark], s: [P.s4, dark] });
}
const BLOOMERS = ["wwwwwwwwwwwww", "wpwwwpwwwpwww", "wwwwwwwwwwwws", "wwwpwwwpwwwps", "wwwwww.wwwwws", "wpwwww.wwpwws", "wwwwws.wwwwws", "pppppp.pppppp"];
const SOCK = ["aaa.", "bbb.", "aaa.", "aaa.", "aaaa", ".aaa"];

function home3() {
  const b = plot(5, 4, { rise: 48 });
  const t = new Toy(64, 112);
  t.foot = 110;
  t.mid = 33;
  const paint = clap(M.sky);
  const g = { x: 3, w: 60, peak: 13, drop: 30, shape: 0.15 };
  chimney(t, 47, 38, { w: 9, h: 25, cap: M.stone, pots: 1, lean: 0 });
  wall(t, { x: 12, w: 42, y: 66, m: paint, bow: 0, belly: 0, round: 4 });
  add(t, 0, 0, 64, 75, (s) => {
    wall(s, { x: 9, w: 48, y: 14, h: 58, m: paint, bow: 0, belly: 0, round: 4, top: gableLine(g), plinth: null });
    lip(s, 8, 50, 46, 3, WHITE, { r: 1 });
    lip(s, 8, 50, 71, 4, WHITE, { r: 1 });
  }, { shadow: [1, 4] });
  const roof = gable(t, { ...g, deep: 10, m: tiles(M.terra), trim: WHITE, trimH: 5 });
  under(t, 9, 48, roof.edge, 3, { deep: 1 });
  pane(t, { x: 21, y: 22, w: 24, h: 23, shape: "arch", frame: WHITE, inside: nosy });
  t.stamp(15, 33, GLASSES, { g: [P.yellow, "#8a5a5e"], k: [P.plum1, "#45294a"], K: [P.plum3, "#572f5c"], c: [P.sea4, LIGHT.cyan.hot] });
  // washing, from one window to the other
  for (const x of [11, 45]) {
    pane(t, { x, y: 52, w: 10, h: 16, frame: WHITE, dark: true, bars: [0, 1], sill: null });
    windowBox(t, x - 1, 66, 12, { m: M.terra, blooms: [M.pink, M.yellow], h: 4 });
  }
  for (let x = 20; x < 46; x++) t.set(x, 53 + round(3 * (1 - ((x - 33) / 13) * ((x - 33) / 13))), P.stone0);
  add(t, 26, 56, 14, 9, (s) => s.stamp(0, 0, BLOOMERS, { w: P.white, s: P.stone3, p: P.pink }), { shadow: [1, 1] });
  add(t, 21, 55, 5, 7, (s) => s.stamp(0, 0, SOCK, { a: P.yellow, b: P.orange }), { shadow: [1, 1] });
  add(t, 40, 55, 5, 7, (s) => s.stamp(0, 0, SOCK, { a: P.berry, b: P.pinkL }), { shadow: [1, 1] });
  door(t, { w: 18, h: 34, m: M.terra, frame: WHITE, glass: "round" });
  pane(t, { x: 14, y: 80, w: 8, h: 14, frame: WHITE, thick: 1, dark: true });
  pane(t, { x: 45, y: 80, w: 8, h: 14, frame: WHITE, thick: 1, dark: true });
  tufts(t, [13, 54]);
  leaning(b, t, 7, 0, (j) => {
    const k = max(0, (74 - j) / 74);
    return -11 * k * sqrt(k);
  });
  return b;
}

export function sprites() {
  return [
    { name: "home.0", ...done(home0()) },
    { name: "home.1", ...done(home1()) },
    { name: "home.small.0", ...done(home2()) },
    { name: "home.small.1", ...done(home3()) },
  ];
}
