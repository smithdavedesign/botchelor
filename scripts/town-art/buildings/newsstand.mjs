/** The kiosk that sells Pier Pressure, the town's tabloid. Every neighbourhood has one. */
import { icos, isin } from "../pix.mjs";
import { LIGHT, P } from "../palette.mjs";
import { M, add, board, done, ledge, model, pane, plinth, plot, polygon, wall } from "./kit.mjs";

/** Newspaper: what the boat is folded from. */
const PAPER = { tones: [P.stone1, P.stone2, P.stone3, P.cream, P.white, P.white] };
/** A boat folded out of today's front page, 32 by 22, heeling over as it climbs a wave. At night there is a lamp in it. */
function paperBoat(t) {
  // the boat's own measures: across from its middle, up from its keel; it is heeled over by a few degrees
  const [c, s] = [icos(7) / 1024, isin(7) / 1024];
  const [mx, my] = [16.5, 21.5];
  const own = (x, y) => [(x - mx) * c - (y - my) * s, -(x - mx) * s - (y - my) * c];
  const fold = (corners, tone) => {
    const is = polygon(corners);
    model(t, 0, 0, 32, 24, (x, y) => (is(...own(x, y)) ? [tone, 0, 0] : null), PAPER, { bounce: false });
  };
  // four folds: the two sides of the sail, then the two sides of the hull in front of it
  // (one tall peak over a long, nearly straight rim: with its ends up it is a crown)
  fold([[0, 21], [-8.6, 6], [0, 6]], 4);
  fold([[0, 21], [8.6, 6], [0, 6]], 1);
  fold([[-15, 10.4], [0, 8.8], [0, 0], [-8, 0]], 3);
  fold([[15, 10.4], [0, 8.8], [0, 0], [8, 0]], 2);
  const print = (test, ink) => {
    for (let y = 0; y < 24; y++) for (let x = 0; x < 32; x++) if (t.solid(x, y) && test(...own(x + 0.5, y + 0.5))) t.set(x, y, ink);
  };
  const rim = (a) => 8.8 + Math.abs(a) * 0.107; // the top of the hull
  print((a, b) => b >= rim(a) && b < rim(a) + 1 && Math.abs(a) < 8, P.stone1);
  print((a, b) => b > rim(a) - 1 && b < rim(a), P.white);
  // a headline, and lines nobody reads
  print((a, b) => a > -7 && a < -1.6 && b > 5 && b < 7, P.plum2);
  print((a, b) => a > 2 && a < 10 && b > 6 && b < 7, P.stone1);
  print((a, b) => a > 2 && a < 8 && b > 4 && b < 5, P.stone1);
  // the heart of the matter, on the sail
  t.stamp(13, 6, [".p.p.", "ppppp", "ppppp", ".ppp.", "..p.."], { p: P.pink }).set(14, 7, P.pinkP);
  // lit from inside: white paper round the lamp, warmer further off and on the folds that face away, mauve print
  const GLOW = [LIGHT.window.hot, "#ffecbe", "#efcc96", "#e9a874"];
  for (let y = 0; y < 24; y++)
    for (let x = 0; x < 32; x++) {
      const ink = t.get(x, y);
      if (!ink) continue;
      const k = PAPER.tones.indexOf(ink);
      const far = (x - 16) * (x - 16) / 150 + (y - 15) * (y - 15) / 64;
      t.beam(x, y, k > 0 ? GLOW[Math.min(3, (far < 0.5 ? 0 : far < 1.2 ? 1 : 2) + (k === 1 ? 1 : 0))] : k === 0 ? "#bbaa9a" : ink, "window", 3, { soft: true });
    }
}
/** The sea across the front: two long waves, down to row `foot`, a line of foam on each, light where it faces the sun. */
function swell(t, top, foot) {
  for (let x = 1; x < 31; x++) {
    const k = ((x + 9.5) % 15) / 15; // 0 and 1 are crests, the middle is the trough
    const y = top + Math.round(3.4 * 4 * k * (1 - k));
    for (let j = y; j <= foot; j++) t.set(x, j, j === y ? P.white : j < y + (k > 0.5 ? 3 : 2) ? P.sea3 : P.sea2);
  }
}
/** The seller, 14 by 10, reading her own paper: a cap, two eyes, and the front page held up in both hands. */
function seller(s, x, y) {
  s.stamp(x, y, [
    "....pppppp....",
    "...pppppppp...",
    "...PPPPPPPPP..",
    "...hfkffkfh...",
    "...hffffffh...",
    ".wwwwwwvwwwww.",
    ".wbbbbwvwiiiw.",
    "fwbbbbwvwwwwwf",
    "fwwwwwwvwiiiwf",
    ".wiiiwwvwwwww.",
  ], {
    p: [P.yellow, P.yellow], P: [P.honey, P.honey], h: [P.s1, P.s1], f: [P.s5, P.s5], k: [P.ink, P.ink],
    w: [P.cream, P.white], v: [P.stone2, P.sand2], b: [P.sea1, P.sea1], i: [P.stone1, P.stone1],
  });
}
// Three magazines, 8 by 7: somebody's hair, sailing, and the one everybody really buys, about cats.
const COVERS = [
  [["bbbbbbbb", "yyyhhhbb", "bbhhhhhb", "bbhhffhb", "bbhhffhb", "ybbhhbby", "bbddddbb"], { b: P.berry, y: P.yellow, h: P.s1, f: P.s5, d: P.pinkL }],
  [["llllllll", "wwwwlwll", "lllllwwl", "lllllwww", "lllrrrrr", "ssssrrrs", "ssssssss"], { l: P.blueL, w: P.white, r: P.pink, s: P.blue }],
  [["vvvvvvvv", "yyvovvov", "vvvoovoo", "vvvooooo", "vyvokook", "vvvooooo", "vvvvooov"], { v: P.lilac, y: P.white, o: P.orange, k: P.ink }],
];

export const BUILDINGS = {
  /** A little kiosk with the sea on its roof and the front page sailing on it. */
  newsstand() {
    const b = plot(2, 2, { rise: 28 });
    wall(b, { x: 2, w: 28, y: 30, m: M.cream, bow: 0, belly: 0, round: 5, plinth: null });
    plinth(b, { x: 1, w: 30, h: 3, joint: 99 });
    pane(b, {
      x: 2, y: 34, w: 28, h: 13, frame: M.aqua, thick: 1, r: 1, sill: null, glare: false, back: [P.sea1, LIGHT.window.core], reach: 4,
      inside: (s) => {
        // a headline clipped up on one side of her, a string of postcards on the other
        s.rect(0, 2, 5, 8, P.white).rect(1, 3, 3, 2, P.ink).hline(1, 6, 3, P.stone1).hline(1, 8, 2, P.stone1);
        s.vline(23, 0, 10, P.cream);
        for (const [y, sky, sea] of [[2, P.pinkL, P.pink], [7, P.yellow, P.sea1]]) s.rect(21, y, 5, 4, P.white).hline(22, y + 1, 3, sky).hline(22, y + 2, 3, sea);
        seller(s, 6, 1);
      },
    });
    ledge(b, 1, 46, 30, M.pine, { h: 3 });
    COVERS.forEach(([rows, ink], i) => b.stamp(3 + i * 9, 49, rows, ink));
    add(b, 0, 0, 32, 24, paperBoat, { shadow: null });
    add(b, 0, 0, 32, 24, (t) => swell(t, 16, 23), { shadow: null });
    const sign = board(b, { x: 2, w: 28, y: 23, rim: 1, frame: M.aqua, face: P.cream, ink: P.wine, night: LIGHT.window.hot, shadow: 2 });
    return done(b, { sign, spill: "#ffd9a0" });
  },
};
