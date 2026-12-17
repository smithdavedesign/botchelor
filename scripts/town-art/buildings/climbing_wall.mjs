/** The climbing wall: somebody built a mountain in a warehouse and did not measure it first. */
import { LIGHT, P } from "../palette.mjs";
import { M, add, ball, block, board, cast, clay, darker, done, hip, iron, lightOn, model, pipe, plot, polygon, tufts } from "./kit.mjs";

const { abs, max, sqrt } = Math;

const ROCK = { tones: [P.plum1, P.stone0, P.stone1, P.stone2, P.stone3, P.cream] };
const ROOF = darker(M.aqua);
const SNOW = { tones: [P.violet, P.lilac, P.lilacP, P.white, P.white, P.white] };

// ---------------------------------------------------------------------------------------------------------------------
// The mountain: points with a height, flat faces between them, the sun on each
// ---------------------------------------------------------------------------------------------------------------------

// Its edge, from the peak down the left-hand side and back up the right, [x, y].
const EDGE = [
  [38, 9], [33, 14], [30, 21], [24, 25], [20, 32], [14, 37], [11, 44], [5, 49], [3, 57], [1, 66], [5, 75], [2, 85], [6, 93], [2, 101], [1, 111],
  [79, 111], [78, 102], [74, 93], [78, 84], [75, 75], [79, 66], [77, 57], [74, 50], [67, 45], [65, 38], [58, 33], [55, 26], [49, 21], [46, 14], [41, 9],
];
// What stands out from it, [x, y, how far].
const CRAGS = [
  [40, 16, 8], [37, 25, 15], [44, 32, 20], [32, 36, 19], [40, 46, 27], [55, 42, 19], [22, 44, 18], [64, 54, 18], [12, 58, 14], [28, 56, 26], [50, 56, 29], [40, 66, 34],
  [13, 80, 18], [27, 76, 30], [53, 76, 30], [67, 80, 18], [10, 104, 14], [22, 96, 27], [58, 96, 26], [70, 104, 13], [25, 111, 26], [55, 111, 26],
];
/** Every three points with no fourth inside the circle through them: the faces of the mountain. */
function faces(points) {
  const out = [];
  const n = points.length;
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++)
      for (let k = j + 1; k < n; k++) {
        const [ax, ay] = points[i];
        const [bx, by] = [points[j][0] - ax, points[j][1] - ay];
        const [cx, cy] = [points[k][0] - ax, points[k][1] - ay];
        const d = 2 * (bx * cy - by * cx);
        if (abs(d) < 0.01) continue;
        const ux = (cy * (bx * bx + by * by) - by * (cx * cx + cy * cy)) / d;
        const uy = (bx * (cx * cx + cy * cy) - cx * (bx * bx + by * by)) / d;
        const r = ux * ux + uy * uy;
        if (points.some((p, q) => q !== i && q !== j && q !== k && (p[0] - ax - ux) * (p[0] - ax - ux) + (p[1] - ay - uy) * (p[1] - ay - uy) < r - 1e-6)) continue;
        const [bz, cz] = [points[j][2] - points[i][2], points[k][2] - points[i][2]];
        let [nx, ny, nz] = [by * cz - bz * cy, bz * cx - bx * cz, bx * cy - by * cx];
        if (nz < 0) [nx, ny, nz] = [-nx, -ny, -nz];
        const long = sqrt(nx * nx + ny * ny + nz * nz);
        out.push({ at: [points[i], points[j], points[k]], light: lightOn(nx / long, ny / long) });
      }
  return out;
}
const inside = ([a, b, c], x, y) => {
  const side = (p, q) => (q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0]);
  const [s, t, u] = [side(a, b), side(b, c), side(c, a)];
  return (s >= 0 && t >= 0 && u >= 0) || (s <= 0 && t <= 0 && u <= 0);
};
/** The light on whichever face is at (x, y): for rock, or for paper somebody has screwed up. `points`: [x, y, how far it stands out]. */
export function facets(points) {
  const F = faces(points);
  return (x, y) => F.find((f) => inside(f.at, x, y))?.light ?? 0.5;
}
const toneOf = (light) => (light < 0.36 ? 1 : light < 0.66 ? 2 : light < 0.9 ? 3 : 4);
// where the snow ends: long tongues, as it slides
const DRIP = [[24, 29], [28.5, 33], [33, 28], [37.5, 36], [42, 30], [46.5, 34], [51, 27], [55, 30]];
const snowTo = (x) => DRIP.reduce((low, [cx, end]) => (abs(x - cx) < 2.8 ? max(low, end - 4 + 4 * sqrt(max(0, 1 - ((x - cx) / 2.8) * ((x - cx) / 2.8)))) : low), 22);
const within = polygon(EDGE);
function mountain(t) {
  const light = facets([...EDGE.map(([x, y]) => [x, y, 0]), ...CRAGS]);
  model(t, 0, 0, 80, 111, (x, y) => (within(x, y) ? [toneOf(light(x, y)), x, y] : null), ROCK);
  cast(t, 20, 22, 40, 16, (x, y) => y > snowTo(x) && y < snowTo(x) + 2);
  model(t, 0, 0, 80, 40, (x, y) => (within(x, y) && y <= snowTo(x) ? [y > snowTo(x) - 1.6 ? 1 : toneOf(light(x, y)), x, y] : null), SNOW);
}
/** A sheet of the roof, bent back by what came up through it. */
function torn(b, points) {
  add(b, 0, 0, 80, 60, (t) => clay(t, 0, 0, polygon(points), iron(ROOF, { w: 4 }), { w: 80, h: 60, puff: 1.5 }), { shadow: [1, 2] });
}

/** The way in: a cave. At the end of it is base camp, 60 feet from the door. */
const MOUTH = polygon([[25, 112], [24, 101], [28, 93], [27, 86], [32, 80], [38, 78], [43, 75], [49, 79], [54, 84], [53, 92], [57, 100], [56, 112]]);
const BACK = polygon([[30, 106], [31, 96], [35, 88], [41, 84], [47, 87], [51, 95], [51, 106]]);
const SPIKES = polygon([[32, 78], [34, 90], [37, 78], [45, 76], [48, 87], [51, 77]]);
function cave(t) {
  const A = LIGHT.amber;
  for (let y = 74; y < 111; y++)
    for (let x = 22; x < 59; x++) {
      const [px, py] = [x + 0.5, y + 0.5];
      if (!MOUTH(px, py)) continue;
      const spike = SPIKES(px, py);
      const path = py > 103 && abs(px - 41) < 5 + (py - 103) * 0.9;
      const [day, night] = spike ? [P.stone0, "#813e74"] : path ? [P.sand1, "#eb9a57"] : py > 103 ? [P.plum3, "#b2534a"] : BACK(px, py) ? [P.plum3, "#b2534a"] : [P.plum2, "#813e74"];
      const edge_ = !MOUTH(px - 1.5, py) || !MOUTH(px, py - 1.5) || !MOUTH(px + 1, py);
      t.set(x, y, edge_ && py < 104 ? P.plum1 : day);
      t.beam(x, y, edge_ ? "#b2534a" : night, "amber", edge_ ? 6 : 0, { soft: true });
    }
  // the tent: two sides and a way in
  for (let y = 90; y < 105; y++)
    for (let x = 30; x < 53; x++) {
      const [dx, dy] = [x + 0.5 - 41, y + 0.5 - 90];
      if (abs(dx) > 1 + dy * 0.62) continue;
      const open = abs(dx) < (dy - 5) * 0.3;
      t.set(x, y, open ? P.plum1 : dx < -dy * 0.36 ? P.yellow : dx < 0 ? P.orange : P.terra2);
      t.beam(x, y, open ? A.hot : dx < 0 ? A.core : "#eb9a57", "amber", dy < 2 || abs(dx) > dy * 0.62 - 0.5 ? 9 : 0);
    }
  t.doors.push({ x: 29, y: 77, w: 24, h: 34 });
}

// ---------------------------------------------------------------------------------------------------------------------
// Who is on it
// ---------------------------------------------------------------------------------------------------------------------

/** Holds, as fat as fruit: [x, y, colour]. At night they are what you climb by. */
const HOLDS = [
  [35, 41, "cyan"], [42, 31, "pink"], [57, 30, "amber"], [35, 51, "pink"], [44, 47, "green"], [62, 46, "cyan"], [69, 53, "amber"],
  [12, 78, "green"], [20, 85, "pink"], [11, 92, "amber"], [17, 101, "cyan"], [66, 79, "amber"], [60, 88, "cyan"], [70, 92, "pink"], [64, 102, "green"],
];
const PAINT = { pink: M.pink, amber: M.orange, cyan: M.aqua, green: M.green };
function hold(b, x, y, light, k) {
  const [rx, ry] = k % 3 === 0 ? [3.4, 2.6] : k % 3 === 1 ? [2.7, 2.9] : [3.6, 2.2];
  add(b, x - 5, y - 4, 10, 9, (t) => {
    ball(t, 5, 4, rx, PAINT[light], { ry, shine: false });
    t.set(4, 3, P.white);
    for (let j = 0; j < 9; j++) for (let i = 0; i < 10; i++) if (t.solid(i, j)) t.beam(i, j, (i - 4) * (i - 4) + (j - 3.4) * (j - 3.4) < 3 ? LIGHT[light].hot : LIGHT[light].core, light, 3);
  }, { shadow: [1, 2] });
}
/** Halfway up, and that is as far as it goes: 17 by 17. The lamp on the helmet is still on. */
const STUCK = [
  "s.............s..",
  "ss...hlhhh...ss..",
  ".c..hllhhhh..c...",
  ".cc.hhhhhhh.cc...",
  "..c.swksskw.c....",
  "..ccsssmsss.cc...",
  "...ccssssscdc....",
  "....ccccccd......",
  "....ccccccd......",
  "....ccccccd......",
  "....rrrrrrr......",
  "....jjjjjjj......",
  "...jjj..jjjj.....",
  "..jjj.....jjjj...",
  ".jjj........jj...",
  ".bb........bbb...",
  "bbb..............",
];
/** Lunch, at fifty feet: 17 by 18. */
const LUNCH = [
  "...hhhh..........",
  "..hhhhhh.........",
  "..hhssss.........",
  "..hhsksk.........",
  "...sssss.........",
  "....sss...ooooo..",
  "...ccccc.sgggggo.",
  "..cccccccsttttto.",
  "..ccccccc.ooooo..",
  "..dccccc.........",
  "..dccccc.........",
  "..jjjjjjjjj......",
  "..jjjjjjjjjj.....",
  ".........jjj.....",
  ".........jjj.....",
  ".........jjj.....",
  ".........bbb.....",
  ".........bbbb....",
];

export const BUILDINGS = {
  /** A warehouse with a mountain for a front. */
  climbing_wall() {
    const b = plot(5, 4, { rise: 48 });
    hip(b, { y: 37, h: 20, m: iron(ROOF, { w: 5 }) });
    torn(b, [[17, 46], [4, 36], [8, 31], [21, 36]]);
    torn(b, [[62, 46], [74, 37], [72, 30], [61, 36]]);
    add(b, 0, 0, 80, 112, mountain, { shadow: null });
    b.vline(39, 1, 10, P.cream);
    add(b, 39, 0, 11, 9, (t) => t.stamp(1, 1, ["pp.......", "ppppppp..", "pPPppppp.", "pPPpPPppp", ".pppPPpp.", "...ppppp."], { p: P.pink, P: P.pinkL }), { shadow: null });
    // a shelf of rock, and what is spread on it
    cast(b, 9, 49, 21, 4, (x, y) => within(x, y));
    block(b, 7, 44, 21, 2, 3, ROCK, { lid: M.cream });
    HOLDS.forEach(([x, y, light], k) => hold(b, x, y, light, k));
    // the rope, from the top to the one who is stuck, and what is left of it
    pipe(b, [[41, 14], [47, 24], [50, 34]], 0.9, M.yellow);
    pipe(b, [[50, 40], [51, 50], [49, 60]], 0.9, M.yellow);
    // and another, over the edge of the shelf: lunch has plenty to spare
    pipe(b, [[17, 44], [14, 50], [16, 60]], 0.9, M.aqua);
    const sign = board(b, { w: 74, rim: 2, face: P.cream, frame: M.timber });
    cave(b);
    add(b, 42, 29, 19, 19, (t) => {
      t.stamp(1, 1, STUCK, { h: P.yellow, l: [P.white, P.white], s: P.s5, w: P.white, k: P.ink, m: P.berry, c: P.pink, d: P.berry, r: P.orange, j: P.blue, b: P.white });
      t.beam(7, 3, P.white, "window", 6);
    });
    add(b, 10, 27, 19, 20, (t) => t.stamp(1, 1, LUNCH, { h: P.s1, s: P.s5, k: P.ink, c: P.orange, d: P.terra2, o: P.sand2, g: P.leaf3, t: P.terra2, j: P.plum3, b: P.plum1 }));
    tufts(b, [8, 21, 60, 72]);
    return done(b, { sign, spill: "#ffcf8a" });
  },
};
