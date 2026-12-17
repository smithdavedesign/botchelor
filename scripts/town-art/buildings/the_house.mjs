/** The house on the Heights: where the show lives. The grandest thing in town, and one end of it is held up by planks. */
import { LIGHT, P } from "../palette.mjs";
import {
  M, add, arc, bay, board, both, cast, clay, curve, darker, done, door, festoon, grained, heart, lip, model, pane, pipe, plot, pool, sandbags,
  searchlight, tonesOf, tufts, under, wall,
} from "./kit.mjs";

const { abs, floor, max, min, round, sqrt } = Math;
const mod = (a, n) => ((a % n) + n) % n;
const WALLS = darker(M.cream, -1);
/** What somebody in a window is at night. */
const DARK = "#572f5c";

// ---------------------------------------------------------------------------------------------------------------------
// Roofs
// ---------------------------------------------------------------------------------------------------------------------

/** Fat round tiles, ten wide and seven tall: is (u, v) in the line of shade a row throws on the next? */
const seam = (u, v) => {
  const f = (mod(u + (mod(floor(v / 7), 2) ? 5 : 0), 10) / 10) * 2 - 1;
  return mod(v, 7) + 2.4 * f * f >= 5.8;
};
const TILES = grained(M.pink, (u, v, tone) => (seam(u, v) ? tone - 1 : tone));

/** The tower's roof: a soft pink hood, pulled down round the window so that its edge follows the top of the heart. */
function hood(t, { x, w, crown, edge }) {
  const cx = x + w / 2;
  model(t, x, crown(cx), w, 70, (px, py) => {
    const [a, z] = [crown(px), edge(px)];
    if (px < x || px > x + w || py < a || py > z) return null;
    const k = (py - a) / (z - a || 1);
    const d = (px - cx) / (w / 2);
    return [d * (0.4 + 0.5 * abs(d)), -0.7 + k * 0.66, px, py - 10 * sqrt(max(0, 1 - d * d)) + 99];
  }, TILES, { bounce: false });
  lip(t, x, w, edge, 5, M.gold, { r: 1 });
}

/** The left wing's roof: a fat pink loaf with its top sliced off for a terrace, which is checked pink and cream. */
function loaf(t, { x, y, w, h, deep }) {
  const lean = (py) => {
    const k = min(1, max(0, (y + deep + 4 - py) / (deep + 4)));
    return 7 * k * k; // its sides lean in toward the top
  };
  model(t, x, y, w, h, (px, py) => {
    const a = px - x - lean(py);
    const b = x + w - px;
    const c = py - y;
    if (a < 0 || b < 0 || c < 0 || c > h || (a < 6 && c < 6 && (6 - a) * (6 - a) + (6 - c) * (6 - c) > 36)) return null;
    const side = a < 15 ? -(1 - a / 15) : 0;
    return [side * abs(side) * 0.9, c < deep ? -0.8 : -0.75 + ((c - deep) / (h - deep)) * 0.8, px, c < deep ? 3 : c + 3 + (h - deep) * 0.1];
  }, TILES, { bounce: false });
  for (let j = 3; j < deep - 1; j++) {
    const left = x + 5 + floor(lean(y + j));
    for (let px = left; px < x + w; px++) {
      const tone = mod(floor(px / 5) + floor(j / 3), 2) ? P.pinkP : P.white;
      t.set(px, y + j, j < 5 || px < left + 2 ? (tone === P.white ? P.stone2 : P.pinkL) : tone);
    }
  }
  t.hline(x + 11, y + 2, w - 11, P.berry);
}

/** The pool is a heart too, of course, seen from the street: 36 by 15. */
function heartPool(t) {
  const [rim, deep] = [heart(34, 14), heart(28, 10)];
  for (let y = 0; y < 14; y++) for (let x = 0; x < 34; x++) if (rim(x + 0.5, y + 0.5)) t.set(x + 1, y + 1, y > 10 ? P.stone2 : P.white);
  for (let y = 0; y < 10; y++)
    for (let x = 0; x < 28; x++) {
      if (!deep(x + 0.5, y + 0.5)) continue;
      const dim = !deep(x + 0.5, y - 1.5);
      const ripple = mod(x + y * 5, 13) < 5 && y % 3 === 1;
      t.set(x + 4, y + 3, dim ? P.sea1 : ripple ? P.white : P.sea2).beam(x + 4, y + 3, dim ? "#50b5c6" : ripple ? LIGHT.cyan.hot : LIGHT.cyan.core, "cyan", 3, { soft: true });
    }
}

// ---------------------------------------------------------------------------------------------------------------------
// Who lives here
// ---------------------------------------------------------------------------------------------------------------------

/** A room full of lamplight: brightest under the ceiling. */
const lamplit = (s) => both(both(s, 0, 0, s.w, s.h, [P.sea2, LIGHT.window.core]), 0, 0, s.w, 7, [P.sea1, LIGHT.window.hot]);

/** Through the right-hand window: a pair who were getting on so well. 27 by 28. */
function quarrel(s) {
  lamplit(s);
  s.stamp(0, 3, [
    "...hhhh.......",
    "..hhhhhh......",
    "..hhhhhh......",
    "..hhhfff......",
    "..hhhfkf......",
    "...hhffff.....",
    "....ffff......",
    "....fff.......",
    "...ccccc....ff",
    "..cccccccccff.",
    "..ccccccccc...",
    "..cccccc......",
    "..cccccc......",
    "..cccccc......",
    "..fccccc......",
    "..ffcccc......",
    "...ffccc......",
    "...jjjjj......",
    "...jjjjjj.....",
    "...jjjjjj.....",
    "..jjjjjjj.....",
    "..jjj.jjj.....",
    "..jjj.jjj.....",
    "..jjj..jjj....",
    "..jjj..jjj....",
  ], { h: [P.s1, DARK], f: [P.s5, DARK], k: [P.ink, DARK], c: [P.pink, DARK], j: [P.violet, DARK] });
  s.stamp(14, 2, [
    "....hhhh.....",
    "...hhhhhhh...",
    "...fffhhhh...",
    "...fkfhhhh...",
    "..ffffhhhh...",
    "...ffffhhhh..",
    "....fff.hhh..",
    "f....ff..hh.f",
    "ff..ccccc..ff",
    ".f.ccccccc.f.",
    ".ccccccccccc.",
    "..ccccccccc..",
    "....ccccc....",
    "....ccccc....",
    "....ccccc....",
    "....ccccc....",
    "...ccccccc...",
    "...ccccccc...",
    "...ccccccc...",
    "..ccccccccc..",
    "..ccccccccc..",
    "..ccccccccc..",
    "...ff...ff...",
    "...ff...ff...",
    "...ff...ff...",
    "...ff...ff...",
  ], { h: [P.honey, DARK], f: [P.s7, DARK], k: [P.ink, DARK], c: [P.yellow, DARK] });
}

/** Through the left-hand one: there is always one with a guitar. */
function serenade(s) {
  lamplit(s);
  s.stamp(4, 3, [
    "....hhhhh...........",
    "...hhhhhhhh.........",
    "..hhhhhhhhh.........",
    "..hhhffffh........g.",
    "..hhfffkf........gg.",
    "...hfffff.......gg..",
    "....ffff.......gg...",
    "....fff.......gg....",
    "...ccccc.....gg.....",
    "..ccccccc...ggf.....",
    ".ccccccccc.ggff.....",
    ".cccccccccggcc......",
    ".ccccgggggcc........",
    ".cccgggggggc........",
    ".cccggkkggg.........",
    ".ffggkkkgggg........",
    "..ffggkkgggg........",
    "...gggggggg.........",
    "...jgggggjjjj.......",
    "..jjjjjjjjjjjj......",
    "..jjjjjjjjjjjj......",
    "..jjjjj...jjjj......",
    "...ss......jjj......",
    "...ss......jjj......",
    "...ss......jjj......",
  ], { h: [P.s0, DARK], f: [P.s4, DARK], k: [P.ink, DARK], c: [P.sea4, DARK], g: [P.orange, DARK], j: [P.blue, DARK], s: [P.s2, DARK] });
}

/** Behind the big heart: drapes, the good chandelier, and two who have forgotten the cameras. 48 by 40. */
function lastDance(s) {
  for (let y = 0; y < s.h; y++)
    for (let x = 0; x < s.w; x++) {
      const dx = abs(x + 0.5 - s.w / 2);
      const cloth = dx > 16 - y * 0.12 + (y > 18 ? (y - 18) * 0.06 : 0);
      const pleat = mod(x < s.w / 2 ? x : s.w - 1 - x, 4);
      const d = dx * dx + (y - 12) * (y - 12) * 1.2;
      s.set(x, y, cloth ? (pleat === 0 ? P.pink : pleat === 3 ? P.wine : P.berry) : d < 90 ? P.pinkL : P.pink);
      s.glow(x, y, cloth ? (pleat === 3 ? "#bc2364" : "#f26595") : d < 44 ? P.white : d < 150 ? LIGHT.pink.hot : d < 330 ? "#ffa7c9" : LIGHT.pink.core);
    }
  s.stamp(16, 5, [
    ".......gg.......",
    ".......gg.......",
    ".w....gggg....w.",
    ".y.w..gyyg..w.y.",
    ".g.y.ggyygg.y.g.",
    ".gggggggggggggg.",
    "..g..gggggg..g..",
    "......gwwg......",
    ".......ww.......",
  ], { g: [P.honey, "#ffcf6b"], y: [P.yellow, P.white], w: [P.white, P.white] });
  s.stamp(11, 16, [
    "....ggggg......hhhhh......",
    "...ggggggg....hhhhhhh.....",
    "..ggggggfff..fffhhhhhh....",
    "..gggggffkf..fkffhhhhh....",
    "..ggggffffff.fffffhhhhh...",
    "..ggggfffff..ffffhhhhhh...",
    "...ggffffff..ffffhhhhhh...",
    "....fffff.....ffffhhhhh...",
    ".....fff.......ff.hhhhh...",
    "....jjjj......cccc.hhhh...",
    "..jjjjjjjjfffcccccc.hh....",
    "..jjjjjjjjjffccccccc.h....",
    ".jjjjjjjjjccccccccc.......",
    ".jjjjjjjjcccccccccc.......",
    "..jjjjjjjccccccccc........",
    "...jjjjjjcccccccc.........",
    "....jjjjjccccccc..........",
    ".....jjjjccccc............",
    "......jjjcccc.............",
    ".......jjccc..............",
  ], { g: [P.s0, DARK], h: [P.s3, DARK], f: [P.s5, DARK], k: [P.ink, DARK], j: [P.plum1, DARK], c: [P.white, DARK] });
}

/** On the balcony: told to look wistful until somebody says cut, and not having to try. 16 by 17, elbows on the rail. */
const WISTFUL = [
  "....oooooo......",
  "..ooohhooooo....",
  ".oohhoooooooo...",
  ".ohooofffffoo...",
  ".ooooffffffffo..",
  ".ooooffkffkffo..",
  ".ooooffkffkff...",
  ".oooofpfffffp...",
  ".ooooffffmff....",
  ".ooooo.ffff.ff..",
  ".oooooo.ff.fff..",
  ".ooooccccccff...",
  ".ooocCCcccccff..",
  ".ooCCcccccccff..",
  "..oCccccccccfff.",
  "ffcccccccccccfff",
  "ffffccccccffffff",
];

// ---------------------------------------------------------------------------------------------------------------------
// And who films them
// ---------------------------------------------------------------------------------------------------------------------

/** A studio lamp on a tall stand, tipped down at the balcony: that is the moonlight. 26 by 48. */
function moon(t) {
  const K = tonesOf(M.steel);
  t.rect(8, 14, 2, 30, K[1]).vline(8, 14, 30, K[2]);
  t.stamp(2, 40, ["......ss......", ".....s..s.....", "....ss..ss....", "...ss....ss..."], { s: K[1] });
  for (let y = 0; y < 26; y++)
    for (let x = 0; x < 26; x++) {
      const [dx, dy] = [x + 0.5 - 10, y + 0.5 - 10];
      const a = dx * 0.78 + dy * 0.62; // along the lamp, and across it
      const c = dy * 0.78 - dx * 0.62;
      const r = abs(c);
      const back = a < -3 ? (-3 - a) / 5 : 0;
      const flap = r - (a - 6) * 0.42;
      if (a > -8 && a <= 4 && r < 6 * sqrt(max(0, 1 - back * back))) t.set(x, y, c < -3.4 ? P.plum4 : c < 1 ? P.plum3 : c < 4 ? P.plum2 : P.plum1);
      else if (a > 4 && a <= 6 && r < 6.6) t.set(x, y, c < 0 ? P.yellow : P.honey);
      else if (a > 6 && a <= 8 && r < 5.4) t.set(x, y, P.white).beam(x, y, P.white, "window", 3);
      else if (a > 5 && a < 12 && flap > 5.6 && flap < 7.6) t.set(x, y, P.slate1);
    }
}

/** Up on the crane: the camera, and the one who has been sitting behind it since six. 27 by 20. */
const CREW = [
  "..................tttt.....",
  ".......rr..rr....tttTtt....",
  "......rssrrssr..ttttttt....",
  "......rssrrssr....ffhhh....",
  ".......rrrrrr.....fkhhh....",
  "...kgppppppppppp..fffhh....",
  ".wwkgpPPPPPppppp...ff......",
  ".WwkgppppppppppqkkCvvv.....",
  ".WwkgpppppppppqqffffCvvv...",
  "...kgqqqqqqqqqqq...vvvvvv..",
  "........sS.........vvvvvv..",
  "........sS........vvvvvvv..",
  "........sS...jjjjjjvvvvvb..",
  "........sS..jjjjjjjjjvvvb..",
  "........sS..jj....bbbbbbb..",
  "........sS..jj.......b.....",
  "........sS..jj.......b.....",
  "........sS.kkk.......b.....",
  "....SSSSSSSSSSSSSSSSSSSSSSS",
  "....DDDDDDDDDDDDDDDDDDDDDDD",
];
/** The crane itself, 55 by 54: a mast, a long arm with its weights at the near end, and the crew at the far one. */
function crane(t) {
  const K = tonesOf(M.steel);
  t.rect(31, 28, 4, 26, K[2]).vline(31, 28, 26, K[3]).vline(34, 28, 26, K[0]);
  pipe(t, [[21, 23], [48, 34]], 2.6, M.steel, { soft: false });
  for (const k of [26, 38, 43]) t.set(k, 23 + round((k - 21) * 0.41), K[0]).set(k + 1, 23 + round((k - 20) * 0.41), K[0]);
  t.rect(30, 23, 7, 8, K[1]).hline(30, 23, 7, K[3]).vline(30, 24, 7, K[2]).rect(32, 26, 2, 2, K[4]);
  for (const x of [44, 48]) t.rect(x, 28, 4, 13, P.plum2).vline(x, 29, 12, P.plum3).hline(x, 28, 4, P.plum4).vline(x + 3, 28, 13, P.plum1);
  t.stamp(0, 2, CREW, { t: P.pink, T: P.pinkL, r: P.slate2, s: P.slate4, S: P.slate3, D: P.slate1, f: P.s3, k: P.slate1, h: P.s0, p: P.plum3, P: P.plum4, q: P.plum2, g: P.honey, w: P.sea4, W: P.sea2, v: P.yellow, C: P.sand3, j: P.blue, b: P.plum2 });
  t.set(13, 8, P.pink).beam(13, 8, LIGHT.pink.core, "pink", 4); // rolling
}

/**
 * The right wing is a picture of one, sawn out of plywood: painted as far as the camera sees, then bare board, then the
 * planks that hold it up. (x, top) is its top left, `w` its width.
 */
function scenery(t, { x, top, w, eave }) {
  const W = tonesOf(M.pine);
  const { foot } = t;
  const back = x + w;
  pipe(t, [[back - 2, top + 22], [back + 15, foot - 4]], 1.7, M.pine, { soft: false });
  pipe(t, [[back - 2, top + 62], [back + 7, foot - 4]], 1.7, M.pine, { soft: false });
  t.rect(back - 2, foot - 14, 16, 3, W[2]).hline(back - 2, foot - 14, 16, W[3]).hline(back - 2, foot - 12, 16, W[0]);
  const shoulder = (i) => { const k = max(0, (i - (w - 12)) / 12); return round(12 * (1 - sqrt(max(0, 1 - k * k)))); };
  const STROKES = [0, 1, 1, 3, 4, 2, 0, -1, 1, 2, 4, 3, 1, 0, -2, -1, 1, 2];
  add(t, x, top, w, foot - top + 1, (s) => {
    for (let i = 0; i < w; i++)
      for (let j = shoulder(i); j < s.h; j++) {
        const py = top + j;
        let c = mod(j * 5 + (j >> 2) * 3, 13) < 2 && i > w - 9 && i < w - 3 ? W[3] : W[4];
        if (i < w - 12 + STROKES[mod(floor(py / 2), 18)])
          c = py < eave ? (seam(x + i, j + 3) ? P.pink : P.pinkL) : py < eave + 4 ? [P.yellow, P.honey, P.honey, P.s3][py - eave] : py < eave + 6 ? P.stone2 : py > foot - 5 ? P.stone2 : P.cream;
        s.set(i, j, c);
      }
    // how thick it is: that is all there is to this wing
    for (let i = 0; i < w; i++) s.set(i, shoulder(i), W[5]);
    s.vline(w - 2, 13, s.h - 13, W[2]).vline(w - 1, 13, s.h - 13, W[1]);
    for (const j of [26, 56, 82]) s.rect(w - 6, j, 2, 1, W[0]);
  }, { shadow: null });
}

/** The curved steps up to the door and the carpet that runs down the middle of them. `top` is the first row under the door. */
function grandSteps(t, mid, top) {
  const C = tonesOf(M.cream);
  const R = tonesOf(M.berry);
  for (const [rx, down] of [[39, 2], [31, -1], [23, -4]])
    for (let x = -rx; x < rx; x++) {
      const k = (x + 0.5) / rx;
      const front = top + down + round(4 * sqrt(max(0, 1 - k * k)));
      const rug = abs(x + 0.5) < 8;
      for (let y = max(top, top + down); y <= front + 2 && y <= t.foot; y++) {
        const tone = y > front ? (k > 0.62 ? 0 : 1) : y === front ? 4 : 3;
        t.set(mid + x, y, rug ? R[y === front ? 3 : 2] : C[tone]);
      }
    }
}

export const BUILDINGS = {
  the_house() {
    const b = plot(11, 6, { rise: 60 });
    // the left wing, with a terrace in its roof and the pool in the terrace
    wall(b, { x: 6, y: 92, w: 40, h: 60, m: WALLS, bow: 0, belly: 0 });
    pane(b, { x: 12, y: 108, w: 18, h: 32, shape: "arch", frame: M.pink, sill: M.blush, dark: true });
    loaf(b, { x: 1, y: 60, w: 62, h: 38, deep: 19 });
    lip(b, 1, 62, 97, 4, M.gold, { r: 1 });
    under(b, 6, 40, 101, 4);
    add(b, 17, 63, 36, 15, heartPool, { shadow: null });
    // the tower, which is mostly a heart
    wall(b, { x: 54, y: 30, w: 68, h: 70, m: WALLS, bow: 0, plinth: null });
    const half = [[0, 37], [13, 29], [23, 31], [32, 39], [40, 50], [46, 54], [53, 56]];
    const rise = [[0, 10], [14, 11], [27, 16], [36, 26], [42, 39], [47, 49], [53, 54]];
    const mirrored = (list) => curve([...list.slice(1).reverse().map(([d, y]) => [88 - d, y]), ...list.map(([d, y]) => [88 + d, y])]);
    const edge = mirrored(half);
    under(b, 54, 68, (px) => edge(px) + 4, 5);
    hood(b, { x: 35, w: 106, crown: mirrored(rise), edge });
    // the right one is only a picture of a wing
    add(b, 119, 13, 55, 54, crane);
    scenery(b, { x: 122, top: 62, w: 36, eave: 97 });
    cast(b, 122, 62, 5, 40);
    add(b, 80, 0, 17, 14, (t) => clay(t, 1, 1, heart(15, 12), M.gold, { w: 15, h: 12, puff: 4 }), { shadow: null });
    pane(b, { x: 61, y: 37, w: 54, h: 46, shape: "heart", frame: M.gold, thick: 3, sill: null, light: "pink", back: [P.pink, LIGHT.pink.core], reach: 5, inside: lastDance });
    // the middle comes forward to carry the balcony
    bay(b, { x: 36, y: 92, w: 104, m: WALLS, out: 4 });
    under(b, 37, 102, 93, 5);
    const rim = arc(33, 110, 2);
    pool(b, 65, 69, 17, 17, "window", { test: (x) => x > 53 });
    add(b, 57, 61, 16, 17, (t) => t.stamp(0, 0, WISTFUL, {
      o: [P.plum1, "#572f5c"], h: [P.plum2, "#99588a"], f: [P.s5, "#edbf94"], k: [P.ink, P.ink], p: [P.terra3, "#fe9ab3"], m: [P.berry, P.pink], c: [P.sea3, P.sea4], C: [P.sea4, P.white],
    }), { shadow: null });
    lip(b, 33, 110, (px) => 86 + rim(px), 7, M.cream, { r: 1 });
    for (let x = 34; x < 142; x++) {
      const y = 78 + rim(x);
      b.set(x, y, P.yellow).set(x, y + 1, P.honey);
      if (x % 5 === 0) b.vline(x, y + 2, 7, P.honey).vline(x + 1, y + 2, 7, P.s3);
    }
    for (let k = 0; k < 5; k++) festoon(b, 35 + k * 21.2, 80 + rim(35 + k * 21.2), 35 + (k + 1) * 21.2, 80 + rim(35 + (k + 1) * 21.2), { sag: 3, every: 7, lights: ["amber", "pink", "cyan"], wire: P.plum2 });
    const sign = board(b, { y: 94, face: P.berry, frame: M.gold, ink: P.cream });
    pane(b, { x: 106, y: 112, w: 31, h: 32, frame: M.pink, sill: M.blush, inside: quarrel });
    pane(b, { x: 39, y: 112, w: 31, h: 32, frame: M.pink, sill: M.blush, inside: serenade });
    door(b, {
      base: 145, w: 26, h: 35, kind: "double", glass: "arch", m: M.pink, frame: M.blush, step: null,
      peek: (s) => both(s, 0, 0, s.w, 4, [P.sea1, LIGHT.window.hot]),
    });
    grandSteps(b, 88, 146);
    sandbags(b, 157, 154, { w: 17, rows: 2, long: 9 });
    add(b, 1, 25, 26, 48, moon);
    searchlight(b, 17, 41, 64, 68, { w0: 8, w1: 24 });
    tufts(b, [8, 33, 143], { bloom: M.pink });
    return done(b, { sign, spill: LIGHT.pink.core });
  },
};
