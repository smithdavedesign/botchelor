/** The cooking class: it wears the hat. Something in the oven is nearly ready, or was. */
import { LIGHT, P } from "../palette.mjs";
import { M, add, ball, board, both, darker, disc, dome, done, door, grained, later, model, pane, pipe, plot, tufts, uplight, wall } from "./kit.mjs";

const { abs, ceil, floor, max, round } = Math;
const mod = (a, n) => ((a % n) + n) % n;

const LINEN = darker(M.cream, -1);
const COPPER = { tones: [P.wine, P.terra1, P.terra2, P.terra3, P.s7, P.white] };
/** White tiles, and mint up to the elbow. */
const tiled = (m) => grained(m, (u, v, t) => (mod(floor(u), 7) === 6 || mod(floor(v), 7) === 6 ? max(0, t - 1) : t));
const TILES = [tiled(LINEN), tiled(darker(M.mint, -1))];

/** The hat, 80 by 60: puffed up out of its band, and slipping to the left a little. */
function hat(t) {
  const lobe = (cx, cy, rx, ry) => add(t, 0, 0, 80, 60, (s) => ball(s, cx, cy, rx, LINEN, { ry, shine: false }), { shadow: null });
  lobe(36, 14.5, 18, 12.5);
  lobe(13.5, 32.5, 12.5, 9.5);
  lobe(64, 34, 13, 9.5);
  lobe(50, 24, 14, 13);
  lobe(28, 25, 16, 13.5);
  lobe(40, 32, 26, 12);
  // the folds, running up out of the band
  for (const [x, lean, h] of [[18, -5, 12], [26, -4, 15], [34, -1, 12], [43, 1, 14], [51, 3, 12], [59, 5, 11]])
    for (let k = 0; k < h; k++) {
      const px = round(x + (lean * k * k) / (h * h));
      t.set(px, 43 - k, k > h - 4 ? P.stone3 : P.stone2);
      if (k < h - 3) t.set(px + 1, 43 - k, P.stone3);
    }
  // the band
  add(t, 0, 0, 80, 60, (s) => model(s, 9, 39, 62, 20, (x, y) => {
    const a = (x - 40) / 30;
    const sag = 2.5 * (1 - a * a);
    return abs(a) > 1 || y < 40 + sag || y > 57 + sag ? null : [a * 0.92, y < 41.5 + sag ? -0.5 : 0.05, a, y - sag];
  }, (u, v) => (v > 49 && v < 53 ? M.mint : LINEN)), { shadow: [0, 2] });
  uplight(t, 40, 56, 40, "window", { tall: 0.6, near: 2 });
}
/** The whisk, 22 by 44. */
function whisk(t) {
  pipe(t, [[11, 23], [11, 43]], 2.6, M.berry);
  for (const rx of [8.6, 3.8]) for (const way of [1, -1]) pipe(t, [[11 + way * 0.8, 23], [11 + way * rx * 0.62, 17], [11 + way * rx, 9.5], [11 + way * rx * 0.62, 3.4], [11, 1.8]], 0.9, M.steel);
  t.rect(8, 21, 7, 3, P.slate3).hline(8, 21, 6, P.slate4);
}

/** Somebody flapping a tea towel at the alarm, 18 by 21. The alarm has a point. */
function panic(s) {
  both(s, 0, 0, s.w, s.h, [P.sea3, LIGHT.window.core]);
  for (const [x, y, r] of [[1, 1, 4], [6, 0, 3.4], [12, 0, 3], [17, 2, 4]]) for (let j = 0; j < 6; j++) for (let i = 0; i < s.w; i++) if ((i + 0.5 - x) * (i + 0.5 - x) + (j + 0.5 - y) * (j + 0.5 - y) < r * r) both(s, i, j, 1, 1, [j < r - 1.5 ? P.slate1 : P.slate2, j < r - 1.5 ? "#6a4a52" : "#8a5a4a"]);
  s.stamp(0, 4, [
    ".....wwwwwww......",
    "...wwwwwwwwwww....",
    "..rwwwwwwwwwwwr...",
    "..rwwc....ccwwr...",
    "..ss...hhh...ss...",
    "..oo..hhhhh..oo...",
    "..oo..hfffh..oo...",
    "..ooo.fkfkf.ooo...",
    "...ooo.fmf.ooo....",
    "....ooooooooo.....",
    ".....ooooooo......",
    ".....oaaaaao......",
    ".....oaaaaao......",
    ".....oaaaaao......",
    ".....oaaaaao......",
    ".....oaaaaao......",
    ".....oaaaaao......",
  ], { r: [P.berry, P.berry], w: [P.white, P.white], c: [P.stone3, P.stone3], s: [P.s5, P.s5], f: [P.s5, P.s5], k: [P.ink, P.ink], m: [P.wine, P.wine], h: [P.s1, P.s1], o: [P.orange, P.orange], a: [P.white, P.stone3] });
  // the alarm, up in the corner
  both(s, s.w - 5, 0, 5, 3, [P.white, P.white]);
  for (const [x, y] of [[-3, 1], [-2, 1], [-3, 2], [-2, 2]]) s.set(s.w + x, y, P.pink).beam(s.w + x, y, LIGHT.pink.hot, "pink", 6);
}
/** Smoke, black: rolling out over the top of the window, up behind the board, round the back of the hat, paler and in bits by the end. Puffs of [x, y, how big, how pale], the last in front. */
const OUT = [[6.6, 73.6, 2.4, 1], [20.4, 77, 2.4, 1], [10, 76, 3.2, 1], [15.4, 75.6, 3.4, 1]];
const PAST = [[4, 55, 3, 1], [6.6, 51.4, 3.4, 1], [3.8, 47, 3, 1], [7, 43, 3.2, 1]];
const AWAY = [[4.6, 22, 3.2, 1], [9.6, 20, 4, 1], [5.4, 15.8, 4, 1], [11.6, 12.5, 4.4, 2], [5.8, 8.6, 3.6, 2], [11.6, 5.6, 3, 3], [6.4, 3, 1.7, 3], [15.8, 2.6, 1.2, 3]];
const SOOT = [P.coal, P.slate1, P.slate2, P.slate3, P.slate4];
/** `free(x, y, toy)` is where it may go. It is drawn last and has no outline: with one it turns into stones. */
const smoke = (b, puffs, free) =>
  later(b, (t) => {
    const mine = new Set();
    for (const [x, y, r, pale] of puffs)
      for (let j = floor(y - r); j <= y + r; j++)
        for (let i = floor(x - r); i <= x + r; i++) {
          const [u, v] = [(i + 0.5 - x) / r, (j + 0.5 - y) / r];
          if (i < 1 || j < 1 || u * u + v * v > 1.03 || !(mine.has(j * t.w + i) || free(i, j, t))) continue;
          mine.add(j * t.w + i);
          const l = -0.55 * u - 0.83 * v;
          t.day.set(i, j, SOOT[pale + (l > 0.5 ? 1 : l < -0.45 ? -1 : 0)]);
        }
  });

/** The alarm's big brother, on the corner of the roof, 11 by 11: for when nobody is listening to the small one. */
function beacon(t) {
  t.rect(1, 8, 9, 2, P.slate1).hline(1, 8, 8, P.slate3);
  dome(t, 5.5, 8, 3.8, M.berry, { rise: 1.35 });
  for (let y = 1; y < 8; y++) for (let x = 1; x < 10; x++) if (t.solid(x, y)) t.beam(x, y, (x - 5) * (x - 5) + (y - 5) * (y - 5) < 4 ? LIGHT.pink.hot : y < 3 || x < 3 || x > 7 ? P.pink : LIGHT.pink.core, "pink", 9, { soft: true });
}

export const BUILDINGS = {
  /** White and mint tiles, a red door, and the hat. */
  cooking_class() {
    const b = plot(5, 4, { rise: 48 });
    wall(b, { y: 50, m: (u, v) => TILES[v > 45 ? 1 : 0], belly: 0 });
    add(b, 57, 0, 22, 44, whisk);
    add(b, 0, 0, 80, 62, hat);
    b.hline(10, 56, 60, P.stone2).hline(13, 55, 57, P.stone3); // the hat sits down on the board
    add(b, 67, 45, 11, 11, beacon);
    const sign = board(b, { w: 76, rim: 1, face: P.berry, frame: M.cream, ink: P.white });
    door(b, { m: M.berry, glass: "round", who: "front", frame: LINEN });
    pane(b, { x: 6, y: 76, w: 22, h: 25, frame: LINEN, inside: panic, glare: false });
    smoke(b, OUT, (x, y) => y > 71);
    smoke(b, PAST, (x, y) => x < 9 && y > 37 && y < 56);
    smoke(b, AWAY, (x, y, t) => !t.day.opaque(x, y));
    // the pans, in order of size
    b.hline(52, 75, 24, P.slate3).hline(52, 76, 24, P.slate1);
    for (const [x, r, h] of [[57, 5.2, 7], [66.8, 3.8, 5], [73.6, 2.6, 3]])
      add(b, floor(x - r) - 1, 74, ceil(r * 2) + 4, 22, (t) => {
        const c = r + 1;
        t.rect(floor(c) - 1, 1, 2, h + 2, P.slate1).vline(floor(c) - 1, 1, h + 2, P.slate4);
        disc(t, c, h + r + 1, [[r, COPPER], [r - 1.6, darker(COPPER)]], { thick: 1, rim: 1.2 });
      }, { shadow: [1, 2] });
    tufts(b, [8, 72]);
    return done(b, { sign });
  },
};
