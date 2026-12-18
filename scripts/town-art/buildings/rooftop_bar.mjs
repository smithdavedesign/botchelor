/** The bar on the roof, on the Front: a whitewashed house whose whole top is a terrace, and on it one drink with two straws. Somebody lives underneath. */
import { LIGHT, P } from "../palette.mjs";
import { M, add, ball, block, board, both, bottles, bush, candle, checks, curve, done, door, festoon, flat, flight, later, litBy, model, pane, pipe, plot, pot, showUp, tufts, turn, under, wall } from "./kit.mjs";

const { abs, floor, max, min, round, sqrt } = Math;

const PALE = { tones: [P.s4, P.s5, P.s7, P.cream, P.white, P.white] };
const PEACH = { tones: [P.s3, P.s4, P.s5, P.s7, P.cream, P.white] };
const PEACH2 = { tones: [P.s2, P.s3, P.s4, P.s5, P.s7, P.cream] };
const CORAL = { tones: [P.terra1, P.terra2, P.terra3, P.s7, P.cream, P.white] };
const LIME = { tones: [P.g1, P.g2, P.g3, P.g4, P.sand3, P.white] };
const ICE = { tones: [P.sea2, P.sea3, P.sea4, P.white, P.white, P.white] }; // thick clean glass

/** The house special, 66 by 52: the middle of its foot is (32, 47). */
function special(t) {
  const cx = 32;
  const top = 16;
  const half = curve([[15, 27], [19, 23.6], [24, 17.6], [29, 11], [34, 4.2], [37, 1.7]]);
  // foot and stem
  model(t, cx - 12, 43, 24, 8, (x, y) => {
    const [u, v] = [(x - cx) / 11.5, (y - 47) / 3.1];
    return u * u + v * v > 1 ? null : [v > 0.45 ? 0 : u * u + v * v < 0.12 ? 3 : u < -0.3 ? 2 : 1, 0, 0];
  }, ICE, { bounce: false });
  pipe(t, [[cx, 35], [cx, 46.5]], (k) => (k < 0.2 ? 2.8 - k * 6 : k > 0.86 ? 1.5 + (k - 0.86) * 9 : 1.6), ICE, { round: false });
  // the bowl: what is in it goes from orange to pink on the way down
  const LAYERS = [[21.5, M.yellow], [25.6, M.orange], [29.6, CORAL], [33.4, M.pink], [99, M.berry]];
  const wine = new Map(); // where there is drink, and how deep down
  model(t, cx - 28, top - 5, 56, 28, (x, y) => {
    const r = half(y);
    const d = (x - cx) / r;
    if (y < top - 1 || y > 37.5 || abs(d) > 1) return null;
    const ring = y - r * 0.16 * sqrt(1 - d * d); // which level of the drink is in front of us here
    wine.set(floor(y) * 100 + floor(x), ring);
    return [d * 0.92, 0.12, d, ring];
  }, (d, ring) => LAYERS.find(([to]) => ring < to)[1], { bounce: false });
  // clean glass where the drink stops: the rim, the far wall and the two edges
  const open = (x, y) => ((x + 0.5 - cx) / 27) * ((x + 0.5 - cx) / 27) + ((y + 0.5 - top) / 5) * ((y + 0.5 - top) / 5) <= 1;
  const rim = [];
  for (let y = 10; y < 22; y++)
    for (let x = cx - 28; x < cx + 28; x++) {
      if (!open(x, y)) continue;
      const [a, b] = [(x + 0.5 - cx) / 24.6, (y + 0.5 - top - 1.2) / 3.7];
      const wet = a * a + b * b;
      const edge_ = !open(x, y + 1) || !open(x - 1, y) || !open(x + 1, y) || !open(x, y - 1);
      if (edge_ || wet >= 1) wine.delete(y * 100 + x);
      if (edge_ && y > top) rim.push([x, y]);
      t.set(x, y, edge_ ? (y > top || x < cx - 14 ? P.white : P.sea4) : wet < 1 ? (wet > 0.72 && b < 0.2 ? P.honey : x < cx + 2 && b > 0.1 && wet < 0.8 ? P.sand3 : P.yellow) : x > cx + 10 ? P.sea3 : P.sea4);
    }
  // at night it is the lamp of the whole terrace
  for (const [at, ring] of wine) {
    const [x, y] = [at % 100, floor(at / 100)];
    const c = t.day.get(x, y);
    if (c) t.beam(x, y, litBy(c, ring > 30 ? "pink" : "amber", 0), ring > 30 ? "pink" : "amber", abs(x - cx) > half(y) - 2 || y > 32 ? 6 : 0, { soft: true });
  }
  for (const [x, y] of rim) t.beam(x, y, LIGHT.amber.hot, "amber", 2);
  for (let y = 20; y < 37; y++) {
    const r = half(y + 0.5);
    t.set(round(cx - r), y, P.white).set(round(cx + r) - 1, y, P.sea4);
    if (y < 33) for (let k = 4; k < (y < 28 ? 7 : 5); k++) t.set(round(cx - r) + k, y, P.white).glow(round(cx - r) + k, y, LIGHT.amber.hot);
  }
}

/** A lime cut across, `r` big. */
function lime(t, cx, cy, r) {
  model(t, cx - r, cy - r, r * 2, r * 2, (x, y) => {
    const [dx, dy] = [x - cx, y - cy];
    return sqrt(dx * dx + dy * dy) > r ? null : [0, 0, dx, dy];
  }, { tones: [P.g2, P.g2, P.g3, P.g3, P.g3, P.g3], grain: (dx, dy) => {
    const d = sqrt(dx * dx + dy * dy);
    if (d > r - 1.2) return dx + dy > r * 0.5 ? P.g1 : P.g2;
    if (d > r - 2.4) return P.sand3;
    const a = turn(dx, dy) % 45;
    return d < 1 || min(a, 45 - a) * d < 24 ? P.sand3 : dx + dy < 0 ? P.g4 : P.g3;
  } }, { bounce: false });
}

/**
 * An umbrella, seen a little from below: (x, y) is the middle of its hem, `r` half as wide as it is, `tall` from hem to tip.
 * `along` is the direction of its hem (one long): the paper one in the drink leans, the one over the bar stands straight.
 */
function umbrella(t, x, y, r, tall, cloths, { along: [ux, uy] = [1, 0], stick = 13, n = 5 } = {}) {
  pipe(t, [[x - uy * stick, y + ux * stick], [x + uy * (tall + 1), y - ux * (tall + 1)]], 0.7, M.pine, { soft: false });
  return model(t, x - r - 4, y - r, r * 2 + 8, r * 2, (px, py) => {
    const [dx, dy] = [px - x, py - y];
    const a = (dx * ux + dy * uy) / r;
    const b = dx * uy - dy * ux; // toward its tip
    if (abs(a) > 1) return null;
    const s = a / max(0.12, 1 - max(0, b) / (tall * 1.05));
    const lobe = (s + 1) * (n / 2);
    const f = 2 * (lobe - floor(lobe)) - 1;
    const hem = -1 - sqrt(1 - a * a) - 1.3 * (1 - f * f);
    if (b < hem || b > tall * (1 - abs(a)) * (1 + abs(a) * 0.7)) return null;
    return [a * 0.8, b < hem + 1.4 ? 0.55 : -0.35, s, b];
  }, (s) => cloths[((floor((s + 1) * (n / 2)) % 2) + 2) % 2], { bounce: false });
}

/** Two people, one table, 26 by 18; they drink at (10, 4) and (15, 4). */
const PAIR = [
  "...hhhh..........gggg.....",
  "..hhhhhh........gggggg....",
  "..hhhhff........ffgggg....",
  "..hhhfkf........fkfggg....",
  "..hhhffff......ffffggg....",
  ".hh..ff..........ff.gg....",
  ".h..cccc........jjjj.g....",
  "...cccccc......jjjjjj.....",
  "...ccccccc....jjjjjjj.....",
  "...cccccfff..fffjjjjj.....",
  "...ccccttttttttttjjjj.....",
  "...cccc.TTTTTTTT.jjjj.....",
  "..bcccccc..TT..jjjjjjb....",
  "..bccccccc.TT.jjjjjjjb....",
  "..bbbbb.ff.TT.jj.bbbbb....",
  "..b...b.ff.TT.jj.b...b....",
  "..b...b.ff.TT.jj.b...b....",
  "..b...b.kkTTTTkk.b...b....",
];

/** Behind the bar, 13 by 14: it is not the arms that get tired, it is the face. */
const SHAKER = [
  ".......ss....",
  "......sSSs...",
  "......sSSs...",
  ".hhhhffssff..",
  "hhhhhhf.ff...",
  "hffffhcccc...",
  "hfkfkfccc....",
  ".fffffccc....",
  "..fmfccc.....",
  ".cccccc......",
  "ccccvcc......",
  "ccccvcc......",
  "cc.cccc......",
  "ff.cccc......",
];

/** The bar itself, 40 by 46, under an umbrella of its own. */
function bar(t) {
  block(t, 4, 24, 30, 3, 8, PEACH2);
  bottles(t, 5, 24, 9, { salt: 7 });
  bottles(t, 25, 24, 9, { salt: 12 });
  add(t, 12, 16, 13, 14, (s) => s.stamp(0, 0, SHAKER, { s: P.slate3, S: P.white, h: P.s2, f: P.s5, k: P.ink, m: P.wine, c: P.white, v: P.berry }), { shadow: null });
  showUp(t, 4, 14, 32, 16, "window", 0.95);
  block(t, 2, 30, 35, 4, 11, (u, v) => (v < 0 ? M.pine : checks(LIME, M.cream, 3)(u, v)), { lid: M.pine });
  add(t, 0, 0, 40, 19, (s) => umbrella(s, 19.5, 13, 18, 11, [CORAL, M.cream], { stick: 2, n: 7 }), { shadow: [0, 2] });
}

/** The man downstairs, 14 by 20, in his nightcap: he has asked them twice. */
const NEIGHBOUR = [
  "..............",
  ".....bbbbbbb..",
  ".....bBbBbBb..",
  "......ddddd...",
  "........dD....",
  "...NNnn.dD....",
  "wNNnnnnndD....",
  "wwNnnnnndD....",
  ".wwwwwwwdD....",
  ".fggfggfdD....",
  ".ffkfkffdD....",
  ".ffgggffdD....",
  ".fgmmmgFFFF...",
  "..fmmmf.FFF...",
  "..wwwww.www...",
  ".wwwwwwwwww...",
  ".wNwNwNwNw....",
  ".wNwNwNwNw....",
  ".wNwNwNwN.....",
  ".wNwNwNwN.....",
];
function downstairs(s) {
  both(s, 0, 0, s.w, s.h, [P.plum3, LIGHT.window.core]);
  both(s, 0, 0, s.w, 3, [P.plum2, litBy(P.s7, "window", 0)]);
  const own = (c) => [c, litBy(c, "window", 0)];
  s.stamp(0, 0, NEIGHBOUR, { b: own(P.yellow), B: own(P.honey), d: own(P.s3), D: own(P.s2), n: [P.blue, P.blue], N: [P.blueL, P.blueL], w: own(P.white), f: own(P.s7), F: own(P.s5), g: own(P.slate3), k: own(P.ink), m: own(P.wine) });
}

/** Paper flowers: one side of the house is all theirs, from the pot to the terrace. Each: [x, y, rx, ry, cloth]. */
const FLOWERS = [
  [9, 50, 8, 5, M.leaf], [18, 52, 6, 4, M.leaf], [5, 62, 4, 9, M.leaf], [8, 79, 7, 8, M.leaf], [14, 86, 7, 6, M.leaf], [6, 92, 5, 6, M.leaf],
  [6, 48, 5, 4, M.pink], [14, 50, 6, 4, M.pink], [4, 57, 3, 5, M.pink], [5, 68, 4, 5, M.pink], [8, 77, 7, 5, M.pink], [15, 83, 6, 5, M.pink], [6, 88, 5, 5, M.pink],
];

export const BUILDINGS = {
  /** A roof with a house under it. */
  rooftop_bar() {
    const b = plot(7, 4, { rise: 48 });
    wall(b, { y: 52, m: M.cream, round: 10 });
    flight(b, 73, 110, 34, 37, { n: 7, m: CORAL, tread: M.cream, railing: null });
    const roof = flat(b, { y: 26, h: 32, rim: M.cream, deck: checks(PALE, PEACH, 7), lipH: 6, r: 12 });
    under(b, 4, 104, roof.eave);
    add(b, 2, 4, 40, 46, bar);
    // two straws, one drink
    pipe(b, [[70, 18], [68, 8], [61, 2.6], [51, 2.8], [43.5, 9], [40.5, 20], [39, 33]], 1.2, (u, v) => (floor(v / 3) % 2 ? M.cream : M.pink));
    pipe(b, [[66, 18], [64.5, 10], [59, 6.4], [52, 7.4], [47.6, 13], [45.6, 22], [44, 33]], 1.2, (u, v) => (floor(v / 3) % 2 ? M.cream : M.orange));
    add(b, 46, 0, 66, 52, (s) => {
      special(s);
      umbrella(s, 48, 11, 12, 8, [M.pink, M.cream], { along: [0.9, 0.43] });
      ball(s, 31, 12.5, 4, M.berry);
      later(s, (q, dx, dy) => [[31, 9], [31, 8], [32, 7], [32, 6], [33, 5], [34, 4], [35, 4], [36, 3]].forEach(([x, y]) => q.day.set(x + dx, y + dy, P.leaf1).set(x + dx + 1, y + dy, P.leaf2)));
    }, { shadow: [4, 2] });
    add(b, 45, 9, 16, 16, (s) => lime(s, 8, 8, 7));
    add(b, 29, 30, 26, 18, (s) => s.stamp(0, 0, PAIR, { h: P.s1, g: P.honey, f: P.s5, k: P.ink, c: P.yellow, j: P.sea2, t: P.white, T: P.stone2, b: P.s2 }) && candle(s, 12, 9, 2), { shadow: [2, 1] });
    const sign = board(b, { face: P.cream, frame: M.pink, ink: P.berry });
    door(b, { w: 24, h: 35, kind: "double", glass: "arch", arch: true, m: M.orange, peek: (s) => s.stamp(0, 4, ["gwwgg", "goopg", ".gpg.", "..g..", "..g..", ".ggg."], { g: [P.sea4, P.s3], w: [P.white, P.s3], o: [P.orange, P.pink], p: [P.pink, P.berry] }) });
    pane(b, { x: 22, y: 78, w: 18, h: 24, shape: "arch", frame: LIME, glare: false, inside: downstairs });
    festoon(b, 22, 50, 64, 51, { sag: 3, every: 8, lights: ["amber", "pink"] });
    festoon(b, 64, 51, 105, 49, { sag: 3, every: 8, lights: ["amber", "pink"] });
    pipe(b, [[9, 104], [11, 97], [8, 88]], 1.2, M.timber);
    for (const [x, y, rx, ry, m] of FLOWERS) bush(b, x, y, rx, ry, { m, salt: x + y });
    pot(b, 10, 111, { plant: "ball", r: 6, h: 9, size: 1, m: M.terra });
    for (const [x, y, f] of [[80, 89, P.pink], [94, 74, P.yellow]]) add(b, x, y, 7, 8, (s) => s.stamp(0, 0, ["..f.l..", ".lfflf.", "flllffl", ".lkllk.", ".tttTT.", ".sttTs.", "..tTT..", "..tTT.."], { f, l: P.leaf3, k: P.leaf1, t: P.terra3, T: P.terra2, s: P.terra2 }), { shadow: null });
    tufts(b, [30]);
    return done(b, { sign });
  },
};
