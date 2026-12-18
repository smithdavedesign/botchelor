/** The flat-pack maze: the shop came in a box. The arrows go round twice before they let you in. */
import { LIGHT, P } from "../palette.mjs";
import { facets } from "./climbing_wall.mjs";
import { M, add, board, both, cushion, darker, dice, done, door, litBy, model, pane, pipe, plot, polygon, showUp, someone, tufts, wall } from "./kit.mjs";

const { abs, max, min, sqrt } = Math;
const mod = (a, n) => ((a % n) + n) % n;

/** Cardboard, and the lighter side of it. */
const CARD = { tones: [P.s1, P.s2, P.s3, P.s4, P.s5, P.s7] };
const BOX = darker(CARD, -1);
/** The chair's own orange: no yellow in it. */
const CHAIR = { tones: [P.terra1, P.terra2, P.orange, P.terra3, P.s7, P.s7] };

/** One flat face of card, all in one tone. */
function flap(t, points, tone) {
  const is = polygon(points);
  return model(t, 0, 0, 112, 70, (x, y) => (is(x, y) ? [tone, x, y] : null), CARD);
}
/** The cut edge of a sheet, 3 thick: two skins and the wave between them. */
function cutEdge(t, x, y, w) {
  for (let i = 0; i < w; i++) t.set(x + i, y, P.s7).set(x + i, y + 1, i % 4 < 2 ? P.s2 : P.s4).set(x + i, y + 2, P.s3);
}

/** What is left of the tape: half its width along the edge where the knife went, torn off at one end and hanging loose at the other. */
function tape(b) {
  for (let y = 53; y < 57; y++)
    for (let x = 46 + [3, 0, 4, 1][y - 53]; x < 109; x++) {
      const glint = mod(x + y, 26);
      if (b.solid(x, y)) b.set(x, y, glint < 3 ? P.sand3 : glint === 4 ? P.sand3 : x > 94 ? P.sand1 : P.sand2);
    }
  add(b, 103, 55, 8, 14, (t) => {
    for (let y = 0; y < 12; y++)
      for (let x = 0; x < 4; x++) {
        if (y === 11 && x % 2) continue;
        const lean = y < 3 ? 1 : y < 8 ? 2 : 1;
        t.set(x + lean, y + 1, y === 4 || y === 5 ? P.sand3 : x === 3 ? P.sand1 : P.sand2);
      }
  }, { shadow: [-1, 1] });
}
/** Packing paper, screwed up and stuffed in along the rim: `edge` is its outline, [x, y] from its near left foot over the top to its right one. */
function paper(t, edge, salt) {
  const within = polygon(edge);
  const [x0, x1, y1] = [edge[0][0], edge[edge.length - 1][0], edge[0][1]];
  const inner = [];
  for (let x = x0 + 4; x < x1; x += 6) for (let y = y1 - 8; y < y1 + 4; y += 5) inner.push([x + dice(x, y, salt) * 5, y + dice(x, y, salt + 1) * 4, 2 + dice(x, y, salt + 2) * 6]);
  const light = facets([...edge.map(([x, y]) => [x, y, 0]), ...inner]);
  model(t, 0, 0, t.w, t.h, (x, y) => {
    if (!within(x, y)) return null;
    const l = light(x, y);
    return [l < 0.3 ? 1 : l < 0.62 ? 2 : l < 0.88 ? 3 : 4, x, y];
  }, M.cream);
}
const FAR = [[13, 50], [16, 39], [20, 37], [23, 39], [27, 33], [32, 34], [35, 38], [40, 36], [52, 35], [62, 37], [72, 36], [77, 33], [82, 34], [86, 37], [91, 35], [95, 39], [98, 50]];
const NEAR = [[8, 52], [10, 45], [14, 42], [18, 43], [21, 46], [25, 42], [30, 41], [34, 45], [44, 47], [48, 43], [53, 44], [57, 41], [63, 42], [66, 46], [72, 44], [76, 46], [81, 42], [88, 41], [91, 45], [96, 43], [100, 45], [103, 52]];

/** The chair, 56 by 56, on its way out: a ladder back, a seat, and the one front leg it has, over the side. */
function chair(t) {
  const at = (u, v) => [9 + u * 0.988 - v * 0.156, 41 + u * 0.156 + v * 0.988]; // it leans nine degrees, to where the other leg should be
  const bar = (a, b, r) => pipe(t, [at(...a), at(...b)], r, CHAIR, { soft: false });
  for (const u of [5, 39]) bar([u, -8], [u, -37], 2.8);
  for (const v of [-33, -21]) pipe(t, [at(6, v), at(22, v + 3), at(38, v)], 3, CHAIR);
  const seat = polygon([at(4, -11), at(40, -11), at(45, 0), at(-1, 0)]);
  model(t, 0, 20, 62, 36, (x, y) => (seat(x, y) ? [3, x, y] : null), CHAIR);
  bar([0, 1.5], [44, 1.5], 2.3);
}
/** One of its legs, 10 by `h`, with a rubber foot on it: over the side (or, `up`, still in the paper). */
function leg(t, h, up) {
  pipe(t, up ? [[2.5, h - 2], [h * 0.42, 4]] : [[7, 3], [5, h - 4]], 2.9, CHAIR);
  if (up) pipe(t, [[h * 0.42, 4], [h * 0.44, 2.6]], 2.6, M.plum);
  else cushion(t, 2, h - 4, 7, 3, M.plum, { r: 1, puff: 1 });
}

/** The way through, painted on the front: start in the middle and go round twice. */
const WAY = [[92, 84], [92, 89], [80, 89], [80, 78], [99, 78], [99, 95], [74, 95], [74, 85], [72, 85]];
const HEADS = { left: ["..o..", ".oo..", "ooo..", "ooo..", ".oo..", "..o.."], right: ["o....", "oo...", "ooo..", "ooo..", "oo...", "o...."], down: ["oooooo", ".oooo.", "..oo.."] };
function trail(b) {
  const ink = { o: [P.sea2, LIGHT.cyan.core] };
  const dab = (x, y) => b.set(x, y, P.sea2).beam(x, y, LIGHT.cyan.core, "cyan", 3);
  for (let k = 0; k + 1 < WAY.length; k++) {
    const [[x0, y0], [x1, y1]] = [WAY[k], WAY[k + 1]];
    for (let x = min(x0, x1); x <= max(x0, x1) + 1; x++) for (let y = min(y0, y1); y <= max(y0, y1) + 1; y++) dab(x, y);
  }
  for (const [x, y, way] of [[90, 76, "right"], [97, 87, "down"], [85, 93, "left"], [69, 83, "left"]]) b.stamp(x, y, HEADS[way], ink);
}
/** The screw that was left over, 14 by 34, standing on its head. */
function screw(t) {
  model(t, 2, 1, 10, 28, (x, y) => {
    const ridge = mod(y + x * 0.35, 4) < 2;
    const half = (y < 8 ? ((y - 1) / 7) * 2.6 : 2.6) + (ridge && y > 5 ? 1.6 : 0);
    const k = (x - 7) / (half + 0.3);
    return abs(k) > 1 ? null : [k * 0.9, ridge ? -0.35 : 0.45, x, y];
  }, M.steel);
  cushion(t, 1, 27, 12, 7, M.steel, { r: 2, puff: 2 });
  t.rect(5, 30, 4, 4, P.slate1);
}
/** Somebody behind the instructions, 25 by 20. */
function muddle(s) {
  both(s, 0, 0, s.w, s.h, [P.plum3, LIGHT.window.core]);
  both(s, 0, 0, s.w, 5, [P.plum2, LIGHT.window.hot]);
  both(s, 0, s.h - 3, s.w, 3, [P.s2, "#c98a4a"]);
  someone(s, 8, 3, { pose: "front", hair: M.terra, coat: M.leaf, lit: true });
  s.stamp(2, 8, ["wwwwwwwwwwwwwwwwwwwww", "wwttwwwwwwwwwwwwtwwwc", "wtwwtwwttttwwwwtttwwc", "wwwwtwwtwwtwwwttttwwc", "wwwtwwwttttwwwwwtwwwc", "wwwwwwwtwwtwwwwwtwwwc", "wwwtwwwtwwtwwwwwwwwwc", "wwwwwwwwwwwwwwwwwwwwc", ".ccccccccccccccccccc."], { w: [P.white, P.white], t: [P.sea2, P.sea1], c: [P.stone2, P.sand3] });
}
/** Through the door: a wall with the way on it, both ways. 22 by 35. */
function maze(s) {
  both(s, 0, 0, s.w, s.h, [P.stone3, LIGHT.window.core]);
  both(s, 0, 0, s.w, 4, [P.stone1, LIGHT.window.hot]);
  both(s, 0, 27, s.w, s.h - 27, [P.s3, "#c98a4a"]);
  both(s, 0, 26, s.w, 1, [P.stone0, "#8a5a4a"]);
  for (const [y, flip] of [[7, false], [17, true]])
    s.stamp((s.w >> 1) - 7, y, ["....o.........", "...oo.........", "..oooooooooooo", ".ooooooooooooo", "..oooooooooooo", "...oo.........", "....o........."], { o: flip ? [P.terra2, P.terra2] : [P.sea2, P.sea1] }, { flip });
}

export const BUILDINGS = {
  /** A box somebody has just cut open, and what was in it. */
  flat_pack() {
    const b = plot(7, 4, { rise: 48 });
    // three of its four flaps: the far one, and one to each side
    flap(b, [[12, 50], [102, 50], [98, 40], [99, 27], [60, 24], [13, 27], [15, 40]], 2);
    add(b, 0, 0, 112, 60, (t) => flap(t, [[9, 48], [17, 38], [10, 21], [1, 33]], 4));
    add(b, 0, 0, 112, 60, (t) => flap(t, [[103, 48], [95, 38], [102, 21], [111, 33]], 1));
    add(b, 0, 0, 112, 60, (t) => paper(t, FAR, 3));
    // there it is
    add(b, 83, 19, 20, 30, (t) => leg(t, 30, true));
    add(b, 26, 0, 64, 60, chair);
    wall(b, { x: 8, w: 96, y: 47, m: BOX, bow: 0, belly: 1, plinth: null });
    add(b, 0, 0, 112, 60, (t) => paper(t, NEAR, 8));
    // at night there is a light on in the box
    for (let y = 2; y < 48; y++)
      for (let x = 1; x < 111; x++) {
        const d = sqrt(((x - 56) * (x - 56)) / 2900 + ((y - 50) * (y - 50)) / 1700);
        if (d < 0.8) showUp(b, x, y, 1, 1, "window", d < 0.36 ? 1 : d < 0.5 ? 0.84 : d < 0.65 ? 0.68 : 0.54);
        else if (d < 1.1 && b.solid(x, y)) b.glow(x, y, litBy(b.get(x, y), "window", d < 0.95 ? 3 : 4));
      }
    // the fourth flap, folded down over the front
    const front = polygon([[8, 48], [104, 48], [109, 57], [3, 57]]);
    model(b, 2, 47, 108, 11, (x, y) => (front(x, y) ? [x > 94 ? 4 : 5, x, y] : null), CARD);
    cutEdge(b, 3, 57, 106);
    tape(b);
    // the chair's foot is over the side already
    add(b, 26, 40, 12, 18, (t) => leg(t, 17));
    showUp(b, 28, 40, 10, 8, "window", 0.84);
    b.stamp(88, 48, ["ooooooooooo", "...........", "..oo...oo..", "..oo...oo..", "oooooo.oooooo".slice(0, 11), ".oooo.oooo.", "..oo...oo.."], { o: P.s3 });
    const sign = board(b, { face: P.cream, frame: M.terra, ink: P.plum1, rim: 2, night: P.s7 });
    door(b, { w: 22, kind: "open", m: BOX, frame: BOX, inside: maze });
    pane(b, { x: 14, y: 78, w: 27, h: 23, frame: BOX, sill: BOX, inside: muddle });
    trail(b);
    add(b, 1, 76, 14, 35, screw);
    tufts(b, [19, 100]);
    return done(b, { sign });
  },
};
