/** The laundromat: one front-loader, five metres tall, with everybody's washing in it. The small machines are downstairs. */
import { LIGHT, P, shade } from "../palette.mjs";
import {
  M, add, ball, board, both, clay, cushion, disc, done, door, grained, hoop, later, model, pane, pipe, plinth, plot, showUp, tonesOf, tufts, under,
} from "./kit.mjs";

const { floor, sqrt } = Math;

const ENAMEL = { tones: [P.lilac, P.lilacP, P.white, P.white, P.white, P.white] };
const LID = { tones: [P.lilac, P.lilac, P.lilacP, P.white, P.white, P.white] };
// The big door: its middle, and the glass in it.
const CX = 40;
const CY = 39;
const GLASS = 17;

const SOCK = [
  "......pppppppp..",
  "......pppppppp..",
  "......pppppppp..",
  ".....wwwwwwwww..",
  ".....wwwwwwwww..",
  ".....pppppppp...",
  ".....pppppppp...",
  "....wwwwwwwww...",
  "....wwwwwwww....",
  "....pppppppp....",
  "...ppppppppp....",
  "...wwwwwwwww....",
  "..wwwwwwwwwww...",
  ".oowwwwwwwwwwww.",
  "ooowwwwwwwwwwooo",
  "oooowwwwwwwwoooo",
  "ooooowwwwwwwoooo",
  ".oooowwwwwwwooo.",
  "...wwwwwwwwwoo..",
];
/** A bundle of wet cloth: `how(u, v)` is its pattern. */
const bundle = (t, x, y, rx, ry, how) => add(t, 0, 0, t.w, t.h, (s) => ball(s, x, y, rx, how, { ry, shine: false }), { shadow: [1, 1] });
const spotted = (a, b) => (u, v) => ((floor(u + 30) % 5 < 2 && floor(v + 30 + (floor((u + 30) / 5) % 2) * 2.5) % 5 < 2) ? b : a);
const striped = (a, b) => (u, v) => (floor((u * 0.5 + v + 40) / 2.4) % 2 ? a : b);
/** A fold or two, for what is plain. */
const creased = (m, x, y, every) => grained(m, (u, v, k) => (floor(sqrt((u - x) * (u - x) + (v - y) * (v - y))) % every === 0 ? k - 1 : k));
/** The washing going round behind the glass, and somebody's sock flat against it. */
function drum(t) {
  const c = 19;
  add(t, CX - c, CY - c, c * 2, c * 2, (s) => {
    const off = (x, y) => sqrt((x + 0.5 - c) * (x + 0.5 - c) + (y + 0.5 - c) * (y + 0.5 - c));
    both(s, 0, 0, c * 2, c * 2, [P.navy, P.sea1]);
    bundle(s, 10, 8, 8, 7, creased(M.violet, -14, 14, 5));
    bundle(s, 32, 22, 7, 8, creased(M.aqua, 12, -10, 5));
    bundle(s, 6, 20, 8, 8, spotted(M.pink, M.cream));
    bundle(s, 13, 32, 10, 7, striped(M.aqua, M.cream));
    bundle(s, 29, 33, 10, 7, creased(M.yellow, -12, 14, 5));
    add(s, 11, 4, 18, 21, (p) => clay(p, 1, 1, SOCK, M.cream, { puff: 2.5, legend: { w: M.cream, p: M.berry, o: M.orange } }), { shadow: [2, 2] });
    for (const [x, y, r] of [[32, 29, 2.5], [27, 34, 3], [20, 35, 2.5]]) ball(s, x, y, r, M.cream, { shine: false });
    for (let y = 0; y < c * 2; y++)
      for (let x = 0; x < c * 2; x++) {
        const d = off(x, y);
        if (d >= GLASS) {
          s.day.clear(x, y);
          s.lit.clear(x, y);
          continue;
        }
        const along = ((x + 0.5 - c) * -0.66 + (y + 0.5 - c) * -0.75) / (d || 1);
        if (d > GLASS - 1.2) s.day.set(x, y, shade(s.day.get(x, y), 2)); // the rubber's shade
        else if (along > 0.9 && d > GLASS - 3.6 && d < GLASS - 2) s.day.set(x, y, P.white); // the sky on the glass
      }
    showUp(s, 0, 0, c * 2, c * 2, "cyan");
    // its light on the ring and the enamel round it, but not on the board below
    for (let y = 0; y < c + 9; y++) for (let x = 0; x < c * 2; x++) if (off(x, y) < GLASS && off(x, y) > GLASS - 2) s.glows.push([x, y, "cyan", 5, false, false]);
  }, { shadow: null, line: false });
}
/** The drawer, left open, and more soap in it than anybody needs. */
function drawer(t, x, y) {
  add(t, x, y, 16, 16, (s) => {
    s.rect(1, 2, 13, 6, P.slate1).rect(1, 2, 13, 2, P.coal);
    for (const [a, b, r] of [[4, 5.5, 2.5], [7.5, 4, 3.4], [11, 6, 2.5]]) ball(s, a, b, r, FOAM, { shine: false });
    cushion(s, 0, 7, 15, 8, M.sky, { r: 2, puff: 2 });
    for (const [a, b, r] of [[10.5, 8, 2.5], [12, 10.5, 1.6]]) ball(s, a, b, r, FOAM, { shine: false }); // over the edge
    s.rect(3, 10, 6, 2, P.orange).hline(3, 12, 6, P.terra2).hline(3, 10, 2, P.yellow);
  }, { shadow: [2, 2] });
}
const FOAM = { tones: [P.lilac, P.lilac, P.lilacP, P.white, P.white, P.white] };
/** A soap bubble: a skin, a glint, and against the white enamel a breath of colour. It has no outline, so it goes on last. */
const bubble = (t, cx, cy, r) =>
  later(t, (s) => {
    for (let y = floor(cy - r); y <= cy + r; y++)
      for (let x = floor(cx - r); x <= cx + r; x++) {
        const [u, v] = [x + 0.5 - cx, y + 0.5 - cy];
        const d = sqrt(u * u + v * v);
        if (d > r) continue;
        if (d > r - 1.1) s.set(x, y, u + v > r * 0.7 ? P.lilac : u + v < -r * 0.6 && s.get(x, y) !== P.white ? P.white : P.sea3);
        else if (r > 3 && d > r - 2.4 && u < 0 && v < 0 && u + v < -r * 0.75) s.set(x, y, P.white);
        else if (s.get(x, y) === P.white || !s.solid(x, y)) s.set(x, y, P.sea4);
      }
  });
/** What hangs on the line over the lid. The last of it is a sock: the other one is downstairs, going round. */
const LINE = [
  [7, ["..aaa.aaa..", ".aaaa.aaab.", "aaaaaaaaaab", "aaaaaaaaabb", ".a.aaaaab.b", "...aaaaab..", "...aaaaab..", "...aaaabb..", "...aaaabb.."], M.pink],
  [20, ["aaaaaaaa", "aaaaaaab", "cccccccd", "aaaaaaab", "aaaaaaab", "cccccccd", "aaaaaaab", "a.a.a.a."], M.yellow],
  [30, ["aaaaaaaaa", "aaaaaaaab", "aaaaaaaab", "aaaab.aab", "aaab..aab", "aaab..aab", "aaab..aab", "aaab..aab", "ccc...ccd"], M.blue],
  [41, ["rrrr..", "wwww..", "rrrr..", "wwww..", "rrrr..", "wwwww.", "owwwwo", "oowwoo"], M.cream],
];
function line(t, y, x0, x1) {
  later(t, (s) => {
    for (let x = x0; x < x1; x++) if (!s.solid(x, y)) s.set(x, y, P.stone0);
  });
  for (const [x, rows, m] of LINE) {
    const C = tonesOf(m);
    add(t, x, y, 12, 12, (s) => s.stamp(0, 0, rows, { a: C[3], b: C[2], c: m === M.blue ? C[4] : C[2], d: C[1], r: P.berry, w: P.cream, o: P.orange }), { shadow: [1, 2] });
  }
}
/** A box of soap powder. */
const SOAP = [
  "..oooooooooo..",
  ".yyyyyyyyyyyo.",
  ".yooooooooood.",
  ".yoooowwwoood.",
  ".yoowwwwwwood.",
  ".yowwbbwwwwod.",
  ".yowbsbbwwwod.",
  ".yowbbbbwbwod.",
  ".yoowbbwbsbod.",
  ".yooowwwwbood.",
  ".yooooowwoood.",
  ".bbbbbbbbbbbn.",
  ".bbbbbbbbbbbn.",
  ".yooooooooood.",
  ".dddddddddddd.",
];

/** One of the small machines, for a window: 7 by 11. */
const small = (s, x, y, [a, b]) =>
  s.stamp(x, y, ["wwwwwwl", "wowwggl", "lllllll", "wwsssww", "wsaaasw", "saaabbs", "saabbbs", "wsbbbsw", "wwsssww", "wwwwwwl", "kkkkkkk"], {
    w: [P.white, P.white], l: [P.lilacP, P.lilacP], o: [P.orange, P.orange], g: [P.leaf3, LIGHT.green.core], s: [P.slate2, P.slate2], a: [a, a], b: [b, b], k: [P.slate1, P.slate1],
  });
const room = (s) => {
  both(s, 0, 0, s.w, s.h, [P.sea1, LIGHT.cyan.core]);
  both(s, 0, 0, s.w, 4, [P.navy, LIGHT.cyan.hot]);
  both(s, 2, 2, s.w - 4, 1, [P.slate3, P.white]); // a strip light
};
/** The way in: somebody's basket, left in it. */
const HALL = (s) => {
  room(s);
  both(s, 0, s.h - 3, s.w, 3, [P.navy, P.sea2]);
  s.stamp(1, s.h - 10, ["..pp..yy..", ".pppqyyyz.", "kkkkkkkkkk", ".kllklllk.", ".kklkklkk.", "..kkkkkk..", "..k....k..", "..o....o.."], {
    p: [P.pink, P.pink], q: [P.berry, P.berry], y: [P.yellow, P.yellow], z: [P.honey, P.honey], k: [P.slate3, P.slate2], l: [P.slate4, P.white], o: [P.coal, P.coal],
  });
};
const PAIR = (s) => {
  room(s);
  small(s, 0, s.h - 11, [P.yellow, P.honey]);
  small(s, 7, s.h - 11, [P.pink, P.berry]);
};
/** Everything he owns is in the machine, so he waits in a towel. */
const WAITING = (s) => {
  room(s);
  small(s, 8, s.h - 11, [P.leaf3, P.leaf1]);
  const own = (c) => [c, c];
  s.stamp(0, s.h - 15, [".hhhhh.", "hhhhhhh", "hfkfkfh", ".fffff.", "..eee..", ".fffff.", "fffffff", "feffffe", "ffeeeff", ".fffff.", "wwwwwww", "wwwwwwv", "wwwwwwv", "wwwwwwv", "wwwwwwv"], {
    h: own(P.s1), f: own(P.s5), e: own(P.s4), k: own(P.ink), w: own(P.pinkL), v: own(P.pink),
  });
};

export const BUILDINGS = {
  laundromat() {
    const b = plot(5, 4, { rise: 48 });
    // the machine: its front, then its lid over it
    model(b, 3, 14, 74, 94, (px) => (px < 3 || px > 77 ? null : [px > 74 ? 0 : px > 69 ? 1 : 2, 0, 0]), ENAMEL);
    cushion(b, 1, 9, 78, 10, LID, { r: 5, puff: 3 });
    under(b, 4, 74, 19, 3);
    cushion(b, 7, 70, 66, 37, M.sky, { r: 4, puff: 2 });
    plinth(b, { x: 4, w: 72, m: M.steel });
    // the hose: up over the back, and down the side into the drain
    add(b, 68, 5, 12, 104, (t) => pipe(t, [[1, 9], [4, 4], [7.5, 6], [8, 14], [8, 40], [7.5, 101]], 2, grained(M.steel, (u, v, k) => (floor(v) % 3 === 2 ? k - 1 : k))), { shadow: [-1, 1] });
    hoop(b, CX, CY, 20.9, 2, M.steel);
    hoop(b, CX, CY, 17.9, 2, M.orange);
    drum(b);
    // at night the orange ring stays orange: the cyan of the drum would turn it green
    for (let y = CY - 20; y < CY + 20; y++)
      for (let x = CX - 20; x < CX + 20; x++) {
        const d = sqrt((x + 0.5 - CX) * (x + 0.5 - CX) + (y + 0.5 - CY) * (y + 0.5 - CY));
        if (d >= GLASS && d < 20) showUp(b, x, y, 1, 1, "window", 0.9);
      }
    drawer(b, 3, 20);
    // its dial
    disc(b, 66, 27, [[4.8, M.steel], [3.4, M.orange]], { thick: 1 });
    b.rect(65, 24, 2, 3, P.white);
    for (const [x, y] of [[61, 21], [66, 19], [71, 21]]) b.rect(x, y, 1, 2, P.slate3);
    // the line across the lid, and the soap
    b.rect(4, 1, 2, 13, P.slate3).vline(4, 1, 13, P.slate4);
    line(b, 3, 6, 56);
    add(b, 56, 1, 14, 15, (t) => t.stamp(0, 0, SOAP, { o: P.orange, y: P.yellow, d: P.terra2, w: P.white, b: P.sea2, s: P.white, n: P.sea1 }), { shadow: [2, 1] });
    for (const [x, y, r] of [[10.5, 48.5, 4.6], [67, 50, 4], [51.5, 5.5, 4.6]]) bubble(b, x, y, r);
    const sign = board(b, { face: P.white, frame: M.orange, ink: P.navy });
    door(b, { w: 18, h: 35, m: M.sky, frame: M.cream, glass: "tall", light: "cyan", peek: HALL });
    pane(b, { x: 9, y: 78, w: 18, h: 21, light: "cyan", inside: PAIR });
    pane(b, { x: 53, y: 78, w: 18, h: 21, light: "cyan", inside: WAITING });
    tufts(b, [6, 74]);
    return done(b, { sign, spill: LIGHT.cyan.core });
  },
};
