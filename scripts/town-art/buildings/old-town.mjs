/** Old Town: cobbled lanes, old and cosy. Plaster, oak, brick and one lantern: the same toys, read by lamplight. */
import { LIGHT, P } from "../palette.mjs";
import {
  M, add, board, books, brick, cast, cat, curve, cushion, darker, done, door, ivy, lantern, lathe, lip, model, pane, pile, pipe, plot, pool, ribbon,
  timbers, tufts, under, wall, writing,
} from "./kit.mjs";

// ---------------------------------------------------------------------------------------------------------------------
// The bookshop
// ---------------------------------------------------------------------------------------------------------------------

// The book: its gutter, half its width, the row its paper would lie on if it lay flat, how many rows of page go back from
// the near edge, how many rows of leaves that edge shows.
const BOOK = { cx: 40, half: 36, foot: 51, deep: 26, leaves: 5 };
/** How high the paper swells, from the gutter (0) to its outer edge (1). */
const SWELL = curve([[0, 4], [0.06, 8], [0.18, 13], [0.36, 15.5], [0.56, 14.5], [0.76, 10.5], [0.9, 6.5], [1, 3]]);
/** The row of the paper's near edge at px: the true curve, and whole rows for drawing lines that follow it. */
const bend = (px) => BOOK.foot - SWELL(Math.min(1, Math.abs(px - BOOK.cx) / BOOK.half));
const near = (px) => Math.round(bend(Math.floor(px) + 0.5));

/** A book the size of a roof, lying open on the house: two pages that swell and dip into the gutter, a berry cover for an eave. */
function openBook(t) {
  const { cx, half, foot, deep, leaves } = BOOK;
  const slope = (px) => (bend(px + 1) - bend(px - 1)) / 2;
  // the cover follows the paper, two pixels bigger all round
  model(t, 1, 0, 78, foot + leaves, (px, py) => {
    const b = near(px) - py;
    return Math.abs(px - cx) > half + 2.6 || b < -leaves || b > deep + 2 ? null : [px < cx ? -0.2 : 0.3, -0.3, px, b];
  }, M.berry, { bounce: false });
  // the paper: lit where it turns to the sun, leaf upon leaf upon leaf at its near edge
  model(t, 3, 0, 74, foot + leaves, (px, py) => {
    const b = near(px) - py;
    if (Math.abs(px - cx) > half || b > deep || b < -leaves) return null;
    const s = slope(px);
    const n = Math.sqrt(1 + s * s);
    if (b < 0) return [px < cx ? 3 : 2, Math.abs(s), 400 - b];
    return [(s / n) * 0.86, (-1 / n) * 0.36, px, b];
  }, { tones: M.cream.tones, grain: (u, v, tone) => (v < 400 ? tone : v < 401 ? tone + 1 : (u > 0.8 ? v > 403 : Math.floor(v) % 2 === 0) ? tone - 1 : tone) }, { bounce: false });
  lip(t, 1, 78, (px) => near(px) + leaves, 4, M.berry, { r: 2 });
  // gold corners
  for (const [x, flip] of [[1, false], [72, true]]) t.stamp(x, foot + 1, ["yy.....", "hyy....", "hhyyy..", "shhhyy."], { y: P.yellow, h: P.honey, s: P.s3 }, { flip });
}
/** A place on the page (`b` rows back from its near edge) as a pixel. */
const on = (px, b) => [Math.floor(px), near(px) - b];
/** What the right-hand page says: a plate of a ship, a moon and a good deal of weather, and how it ended. */
function printed(t) {
  t.stamp(47, 20, [
    "ppppppppppppp",
    "pnnnnnnnnnnnp",
    "pnnwnnnnmmnnp",
    "pnnwwnnmmmynp",
    "pnnwwwnnmyynp",
    "pnnwwwwnnnnnp",
    "pnrrrrrrrnnnp",
    "pssrrrrrsssmp",
    "pfffsssfffssp",
    "pssssssssssfp",
    "ppppppppppppp",
  ], { p: P.plum2, n: P.navy, w: P.cream, m: P.sand3, y: P.yellow, r: P.pink, s: P.sea1, f: P.sea3 });
  writing(t, 0, 0, 13, 3, { salt: 7, indent: 0, at: (i, r) => on(62 + i, 14 - r * 4) });
  writing(t, 0, 0, 22, 1, { salt: 4, indent: 0, at: (i) => on(47 + i, 2) });
}
/** A page on its way over: it stands up out of the gutter, curls to the left and hangs there. `r` is how round it curls. */
function turningPage(t, r = 19) {
  const { cx, deep } = BOOK;
  const ax = cx - r;
  const ay = near(cx) + 1;
  const from = ax - r * 0.62;
  const edge = (px) => ay - Math.sqrt(Math.max(0, r * r - (px - ax) * (px - ax)));
  // the dark under it, darkest near the gutter
  cast(t, from, ay - r, cx - from, r + 8, (x, y) => y > edge(x) && y < near(x) + BOOK.leaves);
  cast(t, from + 12, ay - r, cx - from - 12, r + 4, (x, y) => y > edge(x) && y < near(x) - 2);
  add(t, 0, 0, 80, 64, (s) => {
    model(s, from, 0, cx - from, ay, (px, py) => {
      const b = edge(px) - py;
      if (px < from + Math.max(0, b - deep + 4) * 0.5 || px > cx || b < 0 || b > deep) return null;
      const k = (px - ax) / r;
      return [k * 0.86, -Math.sqrt(Math.max(0, 1 - k * k)) * 0.36, px - from, b];
    }, M.cream, { bounce: false });
    const at = (i, b) => [Math.floor(from + i), Math.round(edge(from + i) - b)];
    // the first letter of the chapter, and what comes after it
    const [x, y] = at(5, deep - 5);
    s.rect(x, y, 8, 8, P.berry).hline(x, y, 8, P.pink).vline(x, y, 8, P.pink).hline(x + 1, y + 7, 7, P.wine).vline(x + 7, y + 1, 7, P.wine);
    s.stamp(x + 2, y + 2, ["y..y", "yyyy", "yyyy", ".yy."], { y: P.yellow });
    writing(s, 0, 0, 12, 2, { salt: 3, indent: 0, ragged: false, at: (i, n) => at(15 + i, deep - 6 - n * 4) });
    writing(s, 0, 0, 22, 3, { salt: 5, indent: 0, at: (i, n) => at(5 + i, deep - 16 - n * 4) });
  }, { shadow: null });
}

/** Somebody's reading lamp, clipped to the corner of the book: brass, a green shade, 36 by 46. */
function lamp(t) {
  pipe(t, [[31, 40], [33, 24], [31.5, 10], [25, 3.5], [18, 4]], 1.6, M.gold);
  cushion(t, 27, 37, 8, 8, M.gold, { r: 2, puff: 2 });
  lathe(t, 15, 5, [[0, 2.2], [1, 3.6], [4, 6.6], [7, 9], [8, 9.4]], M.leaf, { lean: 2 });
  t.stamp(9, 8, ["..ww", ".ww.", "ww.."], { w: P.white });
  // the brass lip of the shade, and the bulb showing under it
  for (let x = 6; x < 25; x++) {
    const k = (x + 0.5 - 15.3) / 9.6;
    const y = Math.floor(12.6 + 3.4 * Math.sqrt(Math.max(0, 1 - k * k)));
    t.set(x, y, P.yellow).beam(x, y, P.white, "window", 4);
  }
}
/** Somebody in the little window who said "one more chapter" an hour ago, 13 by 13. */
function reader(s, x, y) {
  s.rect(x + 8, 0, 6, 5, P.s3).rect(x + 9, 0, 2, 4, P.berry).rect(x + 11, 1, 2, 3, P.leaf2);
  s.stamp(x, y + 2, [
    "..hhhh.......",
    ".hhhhhh......",
    ".hhhfff......",
    ".hhffff......",
    "..hfff.......",
    "..cccc..bb...",
    ".cccccccbpb..",
    "ccccccccbppb.",
    "cccccc.fbppb.",
    "ccccccfffbb..",
    "cccccccc.....",
  ], { h: [P.terra2, P.plum1], f: [P.s5, P.plum1], c: [P.leaf3, P.plum1], b: [P.pink, P.plum1], p: [P.cream, P.white] });
}

export const BUILDINGS = {
  /** A shop with an open book for a roof, and somebody's lamp left on over it. */
  late_bookshop() {
    const b = plot(5, 4, { rise: 48 });
    const plaster = darker(M.sand, -1);
    const face = wall(b, { y: 40, m: plaster, bow: 0, belly: 1, round: 7, bands: [[5, 8, brick(M.terra, { w: 7, h: 4 })]] });
    timbers(b, face, { posts: [5, 71], rails: [], m: M.timber });
    under(b, 5, 70, (px) => near(px) + BOOK.leaves + 4, 5);
    openBook(b);
    printed(b);
    turningPage(b);
    ribbon(b, [[41, 22], [41, 30], [40, 38], [40, 46], [38, 54]], 3, M.pink);
    // the lamp's light at night lies on the right-hand page only
    pool(b, 57, 25, 15, 11, "window", { test: (x, y) => x > 43 && y < near(x) });
    cast(b, 50, 14, 26, 8, (x, y) => (x - 62) * (x - 62) / 90 + (y - 17) * (y - 17) / 10 < 1);
    add(b, 43, 0, 37, 47, lamp, { shadow: null });
    const sign = board(b, { w: 72, rim: 2, face: P.leaf0, frame: M.gold, ink: P.sand3, lamp: true, night: P.leaf1 });
    door(b, { w: 18, h: 35, rim: 2, arch: true, m: M.sea, frame: M.timber, glass: "arch", who: "side" });
    pane(b, {
      x: 53, y: 76, w: 22, h: 25, frame: M.sea, bars: [2, 1], bulge: 3, sill: M.sea, glare: false, back: [P.s0, LIGHT.window.core],
      inside: (s) => {
        books(s, 0, 1, 18, 9, { salt: 5 });
        s.hline(0, 10, 18, P.s3);
        books(s, 0, 12, 18, 9, { salt: 3 });
      },
    });
    cat(b, 63, 89, { coat: [P.slate2, P.slate1, P.white] });
    pane(b, { x: 8, y: 77, w: 16, h: 17, thick: 1, frame: M.sea, sill: M.sea, glare: false, back: [P.s1, LIGHT.window.core], inside: (s) => reader(s, 1, 2) });
    lantern(b, 22, 76);
    ivy(b, 2, 110, 7, 35, { bloom: M.pink });
    pile(b, 22, 110, 4);
    tufts(b, [8, 55, 74], { salt: 2 });
    return done(b, { sign, spill: "#ffd39a" });
  },
};
