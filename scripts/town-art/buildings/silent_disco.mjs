/** Neon Mile's silent disco: the house wears headphones. So does everybody in it, and so does the cat on its head. */
import { LIGHT, P } from "../palette.mjs";
import { M, add, ball, board, both, disc, dome, done, door, litBy, neon, pane, pipe, plot, tufts, under, wall } from "./kit.mjs";

const { abs, floor, max, round, sqrt } = Math;

/** A band from ear to ear, `drop` pixels inside the outermost one: half an ellipse of points. */
const band = (drop, from = -1, to = 1) =>
  Array.from({ length: 41 }, (_, k) => {
    const x = from + ((to - from) * k) / 40;
    return [40 + x * (29 - drop), 40 - sqrt(max(0, 1 - x * x)) * (34 - drop)];
  });

/** One ear cup, turned a little toward us: a soft pad against the wall, a shell, a cap with a ring of light round it. `out` is which way it looks. */
function cup(t, cx, cy, out) {
  ball(t, cx - out * 6, cy, 8, M.plum, { ry: 15, shine: false });
  ball(t, cx, cy, 9.5, M.pink, { ry: 16.5, shine: false });
  const [x0, rx, ry] = [cx + out * 1.8, 5.9, 11.2];
  ball(t, x0, cy, rx, M.pink, { ry, shine: false });
  for (let y = floor(cy - ry); y <= cy + ry; y++)
    for (let x = floor(x0 - rx); x <= x0 + rx; x++) {
      const [u, v] = [(x + 0.5 - x0) / rx, (y + 0.5 - cy) / ry];
      const d = sqrt(u * u + v * v);
      if (d > 1 || d < 0.78) continue;
      t.set(x, y, d > 0.92 ? P.berry : v < 0.2 && u < 0.6 ? P.white : P.pinkP).beam(x, y, v < 0 ? LIGHT.pink.hot : LIGHT.pink.core, "pink", 5);
    }
  // the sky on its shoulder
  for (const [i, j, n] of [[-4, -13, 3], [-5, -12, 3]]) t.hline(cx + i, cy + j, n, P.white);
}

const CAT = [
  "..l.......o..",
  "..lo.ppp.oo..",
  "..lopppppoo..",
  ".plllooooood.",
  "pPlloooooodPp",
  "pPlkkoookkdPp",
  ".ploooooooddp",
  "..lowwnwwod..",
  "...lowwwod...",
  "..llowwwood..",
  "..looowwood.d",
  ".lloowwwoood.d",
  ".loooowwooodod",
  ".lowwooowwodd.",
];

/**
 * A dance floor in one colour of light. At night the room is dim and the floor and everybody's headphones shine: nobody
 * hears a thing from outside.
 */
const danceFloor = (light, [dim, wall_, tile], who, legend) => (s) => {
  const L = LIGHT[light];
  const glow = { pink: P.plum4, violet: P.lilac, amber: P.s4 }[light];
  both(s, 0, 0, s.w, s.h, [wall_, litBy(glow, light, 0)]);
  both(s, 0, 0, s.w, round(s.h * 0.3), [dim, litBy(glow, light, 1)]);
  for (let x = 0; x < s.w; x++) for (let y = s.h - 3; y < s.h; y++) both(s, x, y, 1, 1, (x >> 2) % 2 ? [tile, L.core] : [dim, litBy(glow, light, 1)]);
  const lit = { g: L.hot, G: P.white };
  s.stamp(round((s.w - who[0].length) / 2), s.h - who.length, who, Object.fromEntries(Object.entries(legend).map(([k, c]) => [k, [c, lit[k] ?? P.plum1]])));
};

const JUMP = [
  "ff............ff",
  ".ff..gggggg..ff.",
  ".ff.ghhhhhhg.ff.",
  "..ccghhhhhhgcc..",
  "..ccGhffffhGcc..",
  "...cGfeffefGc...",
  "...cGffffffGc...",
  "....cffwwffc....",
  ".....cccccc.....",
  ".....cCcccc.....",
  ".....cccccc.....",
  ".....cccccc.....",
  ".....jjjjjj.....",
  "....jjjjjjjj....",
  "...jjjj..jjjj...",
  "...jjj....jjj...",
  "..ww........ww..",
  "..w..........w..",
  "................",
  "....ssssssss....",
];
const ROBOT = [
  ".....gggg.......",
  "....ghhhhg......",
  "....hhhhhh......",
  "....Ghffhh......",
  ".ff.Gfefef......",
  ".ff.Gfffff......",
  ".ff..ffff.......",
  ".cc...ff........",
  ".cccccccccccc...",
  ".cccccccccccc...",
  "....cCccc..cc...",
  "....ccccc..cc...",
  "....ccccc..cc...",
  "....jjjjj..ff...",
  "....jj.jj..ff...",
  "....jj.jj.......",
  "....jj.jj.......",
  "....jj.jj.......",
  "....jj.jj.......",
  "...www.www......",
];
const POINT = [
  ".................ff.",
  "......gggg......ff..",
  ".....ghhhhg....ff...",
  "....ghhhhhhg..cc....",
  "....GhffffhG.cc.....",
  "....GfeffefGccc.....",
  "....GffffffGcc......",
  "......fwwf.cc.......",
  "...cccffccccc.......",
  "..cccccccccc........",
  "..cc.ccCcccc........",
];

/** The house rule, on the door: a note in a ring with a line through it. At night it is a lamp. (x, y) is its top left, 14 by 14. */
function hush(t, x, y) {
  disc(t, x + 7, y + 7, [[7, M.pink], [5.4, M.cream]], { thick: 0, rim: 1 });
  for (let j = 0; j < 14; j++)
    for (let i = 0; i < 14; i++) {
      const d = sqrt((i - 6.5) * (i - 6.5) + (j - 6.5) * (j - 6.5));
      if (d < 7) t.beam(x + i, y + j, d > 5.4 ? LIGHT.pink.core : LIGHT.window.hot, "pink", d > 5.4 ? 4 : 0);
    }
  t.stamp(x + 3, y + 2, [".....n..", ".....nn.", ".....nnn", ".....n.n", ".....n..", ".....n..", "..nnnn..", ".nnnnn..", ".nnnn...", "..nn...."], { n: P.plum1 });
  for (let k = 2; k < 11; k++) both(t, x + k, y + k + 1, 2, 1, [P.pink, LIGHT.pink.core]);
}

export const BUILDINGS = {
  silent_disco() {
    const b = plot(5, 4, { rise: 48 });
    // the head
    const mint = { tones: [P.sea2, P.sea3, P.sea4, P.sea4, P.white, P.white] };
    wall(b, { x: 17, w: 46, y: 30, h: 30, m: mint, plinth: null, belly: 0, bow: 0, round: 5 });
    dome(b, 40, 34, 26, M.cream, { rise: 0.5, tilt: 0.14, shine: false });
    under(b, 18, 44, (x) => 34.6 + 3.6 * sqrt(max(0, 1 - ((x - 40) / 26) * ((x - 40) / 26))), 2);
    pane(b, { x: 27, y: 40, w: 26, h: 15, light: "pink", frame: M.cream, sill: null, r: 2, inside: danceFloor("pink", [P.wine, P.berry, P.pink], POINT, { f: P.s5, h: P.s1, e: P.ink, g: P.sea3, G: P.sea4, c: P.yellow }) });
    // its headphones
    add(b, 0, 0, 80, 60, (t) => {
      pipe(t, band(3.6, -0.8, 0.8), 3, M.plum, { soft: false });
      pipe(t, band(0), (k) => 2.8 + 2 * (1 - abs(k - 0.5) * 2), M.pink, { soft: false });
      neon(t, band(-2.5, -0.9, 0.9), "pink"); // a line of light along it, so the whole of it shows at night
      cup(t, 10.5, 38, -1);
      cup(t, 69.5, 38, 1);
      for (const x of [14, 64]) t.rect(x, 54, 2, 1, P.plum1); // no daylight under them
    });
    add(b, 33, 8, 16, 16, (t) => {
      t.stamp(1, 1, CAT, { o: P.slate3, l: P.slate4, d: P.slate2, w: P.white, p: P.sea2, P: [P.sea4, LIGHT.cyan.hot], k: P.ink, n: P.pink });
      for (const x of [1, 2, 12, 13]) for (const y of [5, 6]) t.beam(x, y, LIGHT.cyan.hot, "cyan", 4);
    }, { shadow: [1, 1] });
    // the body
    wall(b, { y: 56, m: mint });
    const sign = board(b, { face: P.cream, frame: M.pink, ink: P.berry });
    door(b, { w: 16, rim: 2, m: M.violet, frame: M.cream, glass: null });
    hush(b, 33, 79);
    pane(b, { x: 8, y: 77, w: 20, h: 24, light: "violet", inside: danceFloor("violet", [P.plum1, P.plum2, P.violet], JUMP, { f: P.s3, h: P.plum1, e: P.ink, g: P.pink, G: P.pinkL, c: P.sea3, C: P.white, j: P.cream, w: P.pink, s: P.plum1 }) });
    pane(b, { x: 52, y: 77, w: 20, h: 24, light: "amber", inside: danceFloor("amber", [P.terra1, P.terra2, P.orange], ROBOT, { f: P.s7, h: P.berry, e: P.ink, g: P.sea3, G: P.sea4, c: P.violet, C: P.lilac, j: P.plum1, w: P.white }) });
    tufts(b, [8, 72]);
    return done(b, { sign, spill: LIGHT.violet.core });
  },
};
