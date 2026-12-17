/**
 * The two old warehouses on the Docks' last street, made with the buildings' kit: number 7, a long round-topped hut of
 * corrugated iron, and number 12, a saw-toothed one with a piano on its way up. Nobody goes in, so they have no boards.
 */
import { LIGHT, P } from "../palette.mjs";
import {
  M, Toy, add, block, brick, bush, cast, cat, crate, cushion, darker, dice, disc, done, drainpipe, flood, grained, litBy, model, pipe, planks, plot, showUp, stool, stripes, tufts, turn,
} from "../buildings/kit.mjs";

const { abs, floor, max, min, round, sqrt } = Math;
const mod = (a, n) => ((a % n) + n) % n;

// =====================================================================================================================
// Number 7
// =====================================================================================================================

// Its round end: the middle, half its width, how high it is, and how far back the hut goes.
const CX = 56;
const WIDE = 53;
const HIGH = 63;
const DEEP = 31;

/** The big white 7, its corners worn off. */
const SEVEN = [
  ".oooooooooooooooo",
  "ooooooooooooooooo",
  "ooooooooooooooooo",
  "ooooooooooooooooo",
  "oooooooooooooooo.",
  "ooo.......oooooo.",
  "oo.......oooooo..",
  ".........oooooo..",
  "........oooooo...",
  "........oooooo...",
  ".......oooooo....",
  ".......oooooo....",
  "......oooooo.....",
  "......oooooo.....",
  ".....oooooo......",
  ".....oooooo......",
  ".....oooooo......",
  "....oooooo.......",
  "....oooooo.......",
  "....oooooo.......",
  "....oooooo.......",
  "....oooooo.......",
  "....ooooo........",
];

/** What lives in number 7. It has come out for some air, with a flower. */
function giraffe(t, x, y) {
  const hide = (u, v) => M.yellow;
  add(t, x, y, 36, 46, (s) => {
    // the neck, out from behind the door
    pipe(s, [[4, 47], [8, 34], [12, 22], [17, 13]], (k) => 5.4 - k * 1.6, (u, v) => {
      const a = mod(floor(v), 9);
      const b = mod(floor(u) + (mod(floor(v / 9), 2) ? 0 : 4), 8);
      return a < 6 && b < 5 && !(a === 0 && (b === 0 || b === 4)) && !(a === 5 && (b === 0 || b === 4)) ? M.leather : hide(u, v);
    });
    // horns, and the ear on our side
    for (const a of [14, 19]) s.rect(a, 2, 2, 6, P.honey).rect(a - 0, 1, 2, 2, P.terra1).set(a, 1, P.terra2);
    pipe(s, [[13, 10], [8, 8]], (k) => 2.2 - k * 0.8, M.yellow, { soft: false });
    s.set(9, 8, P.pinkL).set(10, 8, P.pinkL);
    // the head
    pipe(s, [[16, 11], [21, 12], [27, 16]], (k) => 5 - k * 1.1, M.yellow);
    pipe(s, [[26, 15.5], [29, 17]], 3.5, M.sand, { soft: false });
    s.rect(19, 9, 2, 3, P.ink).set(19, 9, P.white).set(18, 9, P.ink);
    s.set(29, 15, P.terra1).set(30, 16, P.terra1);
    s.hline(26, 19, 5, P.s3);
    // its flower
    pipe(s, [[24, 19], [31, 21]], 0.8, M.leaf, { soft: false });
    s.stamp(30, 18, [".oo.oo", "oooooo", ".oyyo.", "oooooo", ".oo.oo"], { o: P.pink, y: P.yellow });
    showUp(s, 0, 0, 36, 46, "amber", 0.86);
  }, { shadow: [2, 2] });
}

/** A big enamel lamp hung on the wall over a door: 19 wide, its shade's lower edge 13 rows under y. */
function lamp(t, cx, y, m = M.cream, light = "amber") {
  add(t, cx - 11, y, 23, 17, (s) => {
    pipe(s, [[11, 2], [11, 8]], 1.5, M.iron, { soft: false });
    s.rect(8, 1, 6, 2, P.slate3).hline(8, 1, 6, P.slate4);
    // under the shade
    model(s, 3, 11, 17, 5, (px, py) => {
      const [a, b] = [(px - 11) / 7, (py - 12.5) / 3];
      return a * a + b * b <= 1 ? [2, 0, 0] : null;
    }, M.yellow);
    for (let i = 4; i < 18; i++) for (let j = 11; j < 16; j++) if (s.solid(i, j)) s.beam(i, j, LIGHT[light].hot, light, 5);
    model(s, 1, 5, 20, 8, (px, py) => {
      const k = (py - 5) / 8;
      const half = 2.6 + sqrt(max(0, 1 - (1 - k) * (1 - k))) * 6.9;
      const d = (px - 11) / half;
      return abs(d) <= 1 ? [k > 0.86 ? 4 : d < -0.35 ? 4 : d < 0.4 ? 3 : 2, 0, k] : null;
    }, (u, v) => (v > 0.86 ? M.cream : m));
  }, { shadow: [2, 2] });
}

function seven() {
  const b = plot(7, 4, { rise: 48 });
  const foot = b.foot + 1;
  const inside = (dx, y, a, h) => y <= foot && (dx / a) * (dx / a) + ((foot - y) / h) * ((foot - y) / h) <= 1;

  // the roof: the same arch again and again, further and further back, in folds of six
  const bulge = (d) => [0.7, 1, 1, 0.7, 0.35, 0.35][mod(floor(d), 6)];
  const sheet = (u, v) => {
    const fold = mod(floor(v), 6);
    const hem = 15 + floor(dice(floor(v / 6), u < 0 ? 1 : 2, 3) * 15);
    if (abs(u) > 90 - hem) return M.terra;
    // where the arch is steep a line has to be two rows thick to hold together, and one is enough
    if (abs(u) > 44) return grained(M.sea, (a, c, k) => (fold > 3 && abs(u) < 64 ? k - 1 : k));
    return grained(M.sea, (a, c, k) => (fold === 0 ? k + 1 : fold === 5 ? k - 1 : k));
  };
  model(b, 0, foot - HIGH - DEEP - 1, 112, HIGH + DEEP + 1, (px, py) => {
    const dx = px - CX;
    for (let d = 0; d <= DEEP; d += 0.5) {
      const r = bulge(d);
      if (!inside(dx, py + d, WIDE + r, HIGH + r)) continue;
      const [x, y] = [dx / WIDE, (py + d - foot) / HIGH];
      const n = sqrt(x * x + y * y) || 1;
      const u = turn(x, y) - 270;
      return [(x / n) * 0.98, (y / n) * 0.94, u, d];
    }
    return null;
  }, sheet, { steps: [-0.5, -0.12, 0.7, 0.93] });

  // a stovepipe at the back, and the cat that came for its warmth
  add(b, 22, 2, 16, 34, (t) => {
    pipe(t, [[7, 34], [7, 8]], 3, M.iron, { soft: false, round: false });
    t.hline(4, 18, 6, P.slate3).hline(4, 19, 6, P.slate1);
    pipe(t, [[3.5, 32], [10.5, 29.8]], 1.5, M.iron, { soft: false });
    model(t, 1, 3, 13, 5, (px, py) => {
      const half = 1.5 + (py - 3) * 1.25;
      return abs(px - 7) <= half ? [((px - 7) / half) * 0.9, -0.4, 0, 0] : null;
    }, M.iron);
  }, { shadow: [2, 1] });

  // its round end, set back a little inside the last fold
  add(b, 0, 0, 112, 112, (t) => {
    model(t, 0, foot - HIGH, 112, HIGH, (px, py) => {
      const dx = px - CX;
      if (!inside(dx, py, WIDE, HIGH)) return null;
      if (!inside(dx, py, WIDE - 4, HIGH - 4)) {
        const [x, y] = [dx / WIDE, (py - foot) / HIGH];
        return [x * 0.7, y * 0.8, 0, -1];
      }
      return [0, 0, px, foot - py];
    }, (u, v) => {
      if (v < 0) return M.aqua;
      const hem = 4 + floor(dice(floor(u / 3), 1, 5) * 4) + (mod(floor(u / 6), 3) ? 0 : 3);
      const fold = mod(floor(u), 6);
      if (v < hem) return grained(M.terra, (a, c, k) => (fold === 5 ? k - 1 : v > hem - 1 || fold === 0 ? k + 1 : k));
      return grained(darker(M.aqua), (a, c, k) => (fold === 5 ? k - 1 : fold === 0 ? k + 1 : k));
    });
    // the rim's shade on the wall
    cast(t, 0, foot - HIGH, 112, HIGH, (x, y) => {
      const dx = x + 0.5 - CX;
      return inside(dx, y + 0.5, WIDE - 4, HIGH - 4) && !(inside(dx - 2.5, y + 0.5 - 3.5, WIDE - 4, HIGH - 4));
    });
  }, { shadow: null });

  // the doorway, and who is in it
  const [x0, y0] = [22, 74];
  b.rect(x0 + 44, y0, 18, foot - y0, P.plum1);
  for (let y = y0; y < foot; y++) for (let x = x0 + 44; x < x0 + 62; x++) b.beam(x, y, y > foot - 8 ? LIGHT.amber.core : litBy(P.cream, "amber", 1), "amber", x === x0 + 61 ? 4 : 0, { soft: true });
  b.vline(x0 + 62, y0, foot - y0, P.sea1).vline(x0 + 63, y0, foot - y0, P.navy);
  giraffe(b, x0 + 42, y0 - 4);
  // the door, slid to one side on its rail
  add(b, x0 - 1, y0, 48, foot - y0, (t) => {
    cushion(t, 1, 1, 44, foot - y0 - 1, planks(M.blue, { w: 11 }), { r: 1, puff: 1 });
    t.stamp(13, 6, SEVEN, { o: P.white });
    t.rect(37, 14, 3, 10, P.navy).rect(37, 13, 2, 10, P.slate4).vline(37, 13, 10, P.white);
  }, { shadow: [2, 1] });
  add(b, x0 - 1, y0 - 5, 70, 8, (t) => {
    t.rect(1, 1, 68, 1, P.slate3).rect(1, 2, 68, 2, P.slate1);
    for (const x of [8, 36]) t.rect(x, 1, 5, 5, P.slate2).rect(x, 1, 4, 1, P.slate4).rect(x + 1, 2, 2, 2, P.coal);
  }, { shadow: [1, 2] });

  lamp(b, 44, 53);
  // its light on the door: a cone, its edge fading in three steps
  for (const [k, step] of [[0, 0], [3, 3], [7, 4]])
    for (let y = y0 + 1; y < foot; y++)
      for (let x = x0; x < x0 + 45; x++) {
        const half = 9 + (y - y0) * 0.34 + k;
        const low = (x + 0.5 - 44) / half;
        if (abs(low) > 1 || y > foot - 9 + k + 3 * sqrt(1 - low * low) || b.lit.opaque(x, y)) continue;
        if (k) b.glow(x, y, litBy(b.get(x, y), "amber", step));
        else showUp(b, x, y, 1, 1, "amber", 0.95);
      }
  cat(b, 76, 13, { pose: "sit" });
  // its breakfast
  crate(b, 4, foot - 1, { w: 17, h: 9, d: 5 });
  bush(b, 12.5, foot - 13, 8, 5, { m: M.green });
  tufts(b, [4, 26, 108], {});
  return done(b, { spill: LIGHT.amber.core });
}

// =====================================================================================================================
// Number 12
// =====================================================================================================================

// The teeth of its roof: each goes up steeply in glass and comes down slowly in iron.
const TOOTH = 36;
const STEEP = 11;
const VALLEY = 66;
const PEAK = 41;
const BACK = 28;
/** The front edge of the roof over x: a saw. */
const saw = (x) => {
  const a = mod(x - 2, TOOTH);
  return a < STEEP ? VALLEY - ((VALLEY - PEAK) * a) / STEEP : PEAK + ((VALLEY - PEAK) * (a - STEEP)) / (TOOTH - STEEP);
};
/** How far (x, y) is from that edge. */
const fromSaw = (x, y) => {
  let best = 99;
  for (let i = 0; i < 6; i++) {
    const tooth = 2 + floor(i / 2) * TOOTH;
    const [ax, ay, bx, by] = i % 2 ? [tooth + STEEP, PEAK, tooth + TOOTH, VALLEY] : [tooth, VALLEY, tooth + STEEP, PEAK];
    const [dx, dy] = [bx - ax, by - ay];
    const k = min(1, max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    const [ex, ey] = [x - ax - dx * k, y - ay - dy * k];
    best = min(best, sqrt(ex * ex + ey * ey));
  }
  return best;
};

/** A big painted 12. */
const TWELVE = [
  ".....ooooo.....oooooooooo..",
  "....oooooo....oooooooooooo.",
  "...ooooooo...oooooooooooooo",
  "..oooooooo...oooooooooooooo",
  ".ooooooooo...ooooo....ooooo",
  ".ooooooooo...oooo......oooo",
  ".ooo.ooooo...oooo......oooo",
  ".....ooooo.............oooo",
  ".....ooooo............ooooo",
  ".....ooooo...........ooooo.",
  ".....ooooo..........oooooo.",
  ".....ooooo.........oooooo..",
  ".....ooooo........oooooo...",
  ".....ooooo.......oooooo....",
  ".....ooooo......oooooo.....",
  ".....ooooo.....oooooo......",
  ".....ooooo....oooooo.......",
  ".....ooooo...oooooo........",
  ".....ooooo...ooooo.........",
  ".....ooooo...oooooooooooooo",
  ".....ooooo...oooooooooooooo",
  ".....ooooo...oooooooooooooo",
  ".....ooooo...oooooooooooooo",
];

/** An upright piano, 37 by 25, that nobody has cleared: the music is still on it. */
function piano(t) {
  block(t, 1, 1, 35, 3, 8, M.plum);
  for (const x of [4, 25]) cushion(t, x, 5, 8, 6, M.plum, { r: 1, puff: 1 });
  t.rect(14, 3, 9, 8, P.cream).hline(14, 3, 9, P.white);
  for (const y of [5, 7, 9]) t.hline(15, y, 7, P.stone2);
  // the lower half
  t.rect(3, 17, 31, 6, P.plum2);
  cushion(t, 6, 17, 25, 5, M.plum, { r: 1, puff: 1 });
  for (const x of [1, 32]) t.rect(x, 16, 4, 9, P.plum3).vline(x, 16, 9, P.plum4).vline(x + 3, 16, 9, P.plum1);
  t.rect(16, 21, 2, 2, P.yellow).rect(20, 21, 2, 2, P.yellow);
  // the keys
  t.hline(0, 11, 37, P.plum4).rect(0, 12, 37, 1, P.plum3);
  t.rect(1, 12, 35, 4, P.white);
  for (let x = 3; x < 35; x += 3) if (mod(x, 21) !== 12) t.rect(x, 12, 1, 2, P.ink);
  t.hline(1, 15, 35, P.stone3).hline(0, 16, 37, P.plum1);
}

function twelve() {
  const b = plot(7, 4, { rise: 48 });
  const foot = b.foot + 1;
  // the roof, seen from above: the front edge again and again, up the picture
  const panes = [];
  model(b, 1, PEAK - BACK - 1, 110, VALLEY - PEAK + BACK + 2, (px, py) => {
    if (px < 2 || px > 110) return null;
    const d = saw(px) - py;
    if (d < -1 || d > BACK) return null;
    const a = mod(px - 2, TOOTH);
    if (a >= STEEP) return [0.5, -0.74, a, d];
    const bar = a < 1 || a > STEEP - 1.5 || (d > 13 && d < 13 + (VALLEY - PEAK) / STEEP); // one clean pixel to a row
    if (!bar) panes.push([floor(px), floor(py), floor((px - 2) / TOOTH)]);
    return bar ? [a < STEEP - 1.5 ? 3 : 4, a, -1] : [d > 14 ? 3 : 2, a, -2];
  }, (u, v) => {
    if (v === -1) return M.cream;
    if (v === -2) return M.aqua;
    if (u > TOOTH - 2) return darker(M.leather);
    return grained(M.leather, (a, c, k) => (mod(floor(c), 9) === 8 ? k - 1 : mod(floor(c), 9) === 0 ? k + 1 : k));
  });
  for (const [x, y, n] of panes) if (n !== 1) b.beam(x, y, n ? LIGHT.amber.core : LIGHT.amber.hot, "amber", 2, { soft: true });

  // the front: old brick up to the saw, with a white edge
  add(b, 0, 0, 112, 112, (t) => {
    model(t, 1, PEAK, 110, foot - PEAK, (px, py) => {
      if (px < 3 || px > 109 || py < saw(px) || py > foot) return null;
      const d = fromSaw(px, py);
      return d < 3.6 ? [mod(px - 2, TOOTH) < STEEP ? 4 : 3, px, -1] : [d < 5.4 ? 1 : 2, px, foot - py];
    }, (u, v) => (v < 0 ? M.cream : v < 6 ? M.stone : brick(M.terra, { w: 8, h: 4, much: 0.4 })));
  }, { shadow: null });
  drainpipe(b, 37, 64, foot - 1, { m: M.iron });

  // its number, on the bricks and into the joints
  TWELVE.forEach((row, j) => [...row].forEach((ch, i) => {
    const [x, y] = [7 + i, 73 + j];
    if (ch === "o") b.set(x, y, b.get(x, y) === P.terra1 ? P.stone3 : P.cream);
  }));

  // the loading door
  add(b, 57, 69, 50, 42, (t) => {
    cushion(t, 1, 1, 47, 40, planks(M.gold, { w: 12 }), { r: 1, puff: 1 });
  }, { shadow: [1, 0] });
  // the mattress, in case
  add(b, 60, foot - 9, 44, 9, (t) => cushion(t, 1, 1, 41, 7, stripes(M.cream, M.sky, 4), { r: 3, puff: 3 }), { shadow: null });

  // the beam, and what hangs from it
  add(b, 76, 42, 18, 23, (t) => {
    block(t, 3, 1, 10, 7, 6, M.pine);
    t.rect(3, 10, 11, 2, P.slate1).hline(3, 10, 11, P.slate3);
    disc(t, 8.5, 17, [[4.5, M.iron], [1.6, M.gold]], { thick: 1 });
  });
  for (const [x, y] of [[68, 72], [101, 76]]) pipe(b, [[84.5, 63], [x, y]], 1, M.sand, { soft: false });
  // it hangs askew: every eight columns a pixel lower
  const straight = new Toy(38, 26);
  piano(straight);
  add(b, 66, 70, 40, 31, (t) => {
    for (let x = 0; x < 38; x++) for (let y = 0; y < 26; y++) t.set(x, y + floor((x + 2) / 8), straight.get(x, y));
  }, { shadow: [3, 5] });

  lamp(b, 52, 49, M.leaf);
  stool(b, 49, foot - 1, M.plum, { h: 14 });
  // its light: all of the door and what is in front of it, and a soft patch of the wall
  for (let y = 70; y < foot; y++) for (let x = 58; x < 105; x++) if (!b.lit.opaque(x, y)) showUp(b, x, y, 1, 1, "amber", 0.92);
  for (const [r, step] of [[20, 2], [25, 3], [30, 4]])
    flood(b, 22, 63, 60, foot - 63, "amber", step, (x, y) => (x - 54) * (x - 54) + (y - 84) * (y - 84) * 0.75 < r * r);
  tufts(b, [4, 108], {});
  return done(b, { spill: LIGHT.amber.core });
}

/** Both of them, the way the town's props are asked for. */
export function sprites() {
  return [{ name: "shed.0", ...seven() }, { name: "shed.1", ...twelve() }];
}
