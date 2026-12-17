/** The dive bar: an old barrel as big as a house, lying where it stopped rolling. You go in through the end of it. */
import { LIGHT, P } from "../palette.mjs";
import {
  M, add, ball, board, both, bulbs, cast, curve, cushion, darker, disc, done, door, grained, lathe, lobes, model, pane, pipe, planks, plot, ring, showUp, tonesOf, tufts, turn,
} from "./kit.mjs";

const { floor, max, min, sqrt } = Math;

// The barrel. The middle of its front end, that end's radius, how far down from its middle the ground is, and how far back it goes.
const CX = 40;
const CY = 69;
const R = 36.6;
const DROP = 41.5;
const DEEP = 26;
const SLUMP = 0.78; // it has been lying here for sixty years: its lower half has gone square and sits on the ground
const THICK = 4.6; // of a stave
/** How thick it is `d` rows back, against its front end: it has a belly. */
const girth = curve([[0, 1], [DEEP * 0.5, 1.055], [DEEP, 0.97]]);
/** How far out from the middle a point is, squared: 1 on the outside. */
const out = (dx, dy, k = 1) => {
  const a = (dx / (R * k)) * (dx / (R * k));
  const b = dy < 0 ? (dy / (R * k)) * (dy / (R * k)) : (dy / (DROP * k)) * (dy / (DROP * k));
  return a + b - (dy > 0 ? SLUMP * a * b : 0);
};
const INNER = ((R - THICK) / R) * ((R - THICK) / R);
const WOOD = M.timber;
/** Its hoops: how far back each one starts, and how wide it is. The belly between them is bare. */
const HOOPS = [[1, 3.5], [6, 2.5], [21, 3]];
/** Old iron: where the light breaks on it, it breaks at a slant. */
const HOOP = (from, wide) => grained(M.iron, (u, v) => {
  const a = u + (v - from) * 2.4;
  const k = a < -60 ? 2 : a < -42 ? 3 : a < -36 ? 4 : a < -31 ? 3 : a < -14 ? 5 : a < -6 ? 4 : a < 16 ? 3 : a < 44 ? 2 : 1;
  return v >= from + wide - 1 ? k - 1 : k;
});

/** Staves running away from us, and the iron round them. */
function staves(t) {
  const wood = planks(WOOD, { w: 8, salt: 2 });
  model(t, 1, 0, 78, 110, (px, py) => {
    const dx = px - CX;
    for (let d = 0; d <= DEEP; d += 0.25) {
      const dy = py - CY + d;
      const k = girth(d);
      if (out(dx, dy, k) > 1) continue;
      const r = R * k;
      const slope = ((girth(min(DEEP, d + 1)) - girth(max(0, d - 1))) * R) / (min(DEEP, d + 1) - max(0, d - 1));
      const c = 1 / sqrt(1 + slope * slope);
      const n = sqrt(dx * dx + dy * dy) || 1;
      return [(dx / n) * c, (dy / n) * c * 0.94 + slope * c * 0.34, ((turn(dx, dy) - 270) * r) / 57.3 + 4, d];
    }
    return null;
  }, (u, v) => {
    for (const [from, wide] of HOOPS) {
      if (v >= from && v < from + wide) return HOOP(from, wide);
      if (v >= from - 1.5 && v < from) return darker(wood); // the shade under a hoop
    }
    return wood;
  });
}
/** The end that faces us: a ring of stave ends, and the head let into it, in the ring's own shade. */
function head(t) {
  const boards = planks(WOOD, { w: 9, salt: 4 });
  const ends = grained(M.pine, (u, _, k) => (floor(u) % 12 === 0 ? k - 1 : k));
  model(t, 1, 30, 78, 80, (px, py) => {
    const [dx, dy] = [px - CX, py - CY];
    const o = out(dx, dy);
    if (o > 1) return null;
    const n = sqrt(dx * dx + dy * dy) || 1;
    if (o > INNER) return [(dx / n) * 0.3, (dy / n) * 0.3, turn(dx, dy), -1];
    if (o > INNER * 0.9) return [(dx * 0.5 + dy * 0.62) / n > 0.3 ? 3 : 1, 0, -2]; // the inside of the ring
    return [0.1, 0.12, px + (py - CY) * 0.13 + 4, py]; // its planks lean: it rolled a little before it settled
  }, (u, v) => (v === -1 ? ends : v === -2 ? WOOD : boards));
  cast(t, 1, 30, 78, 80, (x, y) => {
    const [dx, dy] = [x + 0.5 - CX, y + 0.5 - CY];
    return out(dx, dy) < INNER * 0.9 && out(dx - 2.5, dy - 4) > INNER * 0.9;
  });
}
/** BAR, in glass tube down a tin blade. The B went out years ago, so at night it says AR. */
const LETTERS = [
  ["######..", "#######.", "##...##.", "##...##.", "######..", "#######.", "##...###", "##....##", "########", "#######."],
  ["..####..", ".######.", "###..###", "##....##", "##....##", "########", "########", "##....##", "##....##", "##....##"],
  ["######..", "#######.", "##...###", "##....##", "##...###", "#######.", "######..", "##.###..", "##..###.", "##...###"],
];
function blade(t, x, y) {
  for (const j of [14, 35]) pipe(t, [[x + 12, y + j], [x + 21, y + j - 1]], 1.4, M.iron, { soft: false });
  add(t, x, y, 17, 47, (s) => {
    ball(s, 7.5, 3, 2.4, M.gold, { shine: false });
    cushion(s, 1, 5, 13, 40, M.gold, { r: 4, puff: 1.5 });
    cushion(s, 2, 6, 11, 38, M.plum, { r: 3, puff: 1 });
    LETTERS.forEach((rows, n) => rows.forEach((row, j) => [...row].forEach((ch, i) => {
      if (ch !== "#") return;
      const on = (a, b) => rows[j + b]?.[i + a] === "#";
      const [px, py] = [4 + i, 9 + n * 11 + j];
      s.set(px, py, !n ? P.plum4 : on(-1, 0) && on(0, -1) ? P.pinkL : P.pinkP);
      if (n) s.beam(px, py, on(-1, 0) && on(1, 0) ? LIGHT.pink.hot : LIGHT.pink.core, "pink", 5);
    })));
  }, { shadow: [2, 3] });
}
/** The tap: brass, its nose turned down, and it doesn't close. */
function tap(t) {
  add(t, 27, 25, 28, 22, (s) => {
    pipe(s, [[20, 14], [12, 14], [7.6, 15], [6.6, 18.5]], (k) => 2.9 - k * 0.5, M.gold);
    cushion(s, 18, 8, 5, 12, M.gold, { r: 2.5, puff: 2 }); // where it goes into the wood
    cushion(s, 10, 9, 6, 9, M.gold, { r: 2, puff: 2 }); // its valve
    s.rect(3, 18, 8, 2, P.yellow).hline(3, 18, 4, P.sand3).hline(4, 20, 6, P.s1).vline(10, 18, 2, P.s3);
    pipe(s, [[13, 9], [13, 4]], 1.5, M.gold, { soft: false });
    pipe(s, [[5.5, 3.5], [21, 3.1]], 1.6, M.berry, { soft: false });
    ball(s, 5, 3.6, 2.4, M.berry, { shine: false });
    ball(s, 21, 3.1, 2.4, M.berry, { shine: false });
    showUp(s, 0, 0, 28, 22, "amber", 0.74); // in the light of the bulbs
  }, { shadow: [2, 3] });
}
/** What it drips into, on the top edge of the board, where nobody has to look at it. */
function bucket(t, x, y) {
  add(t, x, y, 13, 9, (s) => {
    s.stamp(0, 0, [
      "..wwwwwwww..",
      ".wbaaaaaaaw.",
      "wbayyyyyyaaw",
      ".wwwwwwwwwk.",
      ".lmmmmmddkk.",
      ".lmkkkkkkdk.",
      "..lmmmmddk..",
      "..lmmmmddk..",
    ], { w: P.slate4, b: P.slate1, a: [P.honey, LIGHT.amber.core], y: [P.yellow, LIGHT.amber.hot], l: P.slate4, m: P.slate3, d: P.slate2, k: P.slate1 });
  }, { shadow: [2, 1] });
}

/** A dartboard, and how the quiz is going, in chalk straight on the wood. */
function darts(t, cx, cy) {
  const wedge = (a, b) => (u, v) => (floor(((turn(u, v) + 15) * 12) / 360) % 2 ? a : b);
  add(t, cx - 10, cy - 10, 22, 22, (s) => {
    disc(s, 10, 10, [[8, M.iron], [6.8, wedge(M.berry, M.leaf)], [5.6, wedge(M.cream, M.iron)], [1.6, M.berry]], { thick: 2, rim: 1 });
  }, { shadow: [2, 2] });
}
/** The bottles in the window: the light of the bar comes through them. */
const BACKBAR = (s) => {
  both(s, 0, 0, s.w, s.h, [P.s0, LIGHT.amber.core]);
  both(s, 0, 0, s.w, 3, [P.ink, LIGHT.amber.hot]);
  const bottle = (x, rows, m) => {
    const C = tonesOf(m);
    s.stamp(x, s.h - 3 - rows.length, rows, { n: [C[1], C[1]], b: [C[2], C[3]], l: [C[4], C[5]], w: [P.cream, P.white] });
  };
  bottle(1, [".n.", ".n.", "lbb", "lbb", "lww", "lbb", "lbb"], M.green);
  bottle(5, ["nn", "nn", "nn", "lb", "lb", "lb", "lb", "lb", "lb"], M.berry);
  bottle(8, [".nn.", "lbbb", "lbbb", "lwwb", "lbbb"], M.orange);
  both(s, 0, s.h - 3, s.w, 1, [P.s4, P.s2]);
  both(s, 0, s.h - 2, s.w, 2, [P.s1, P.s1]);
};
/** Somebody went through the side of it once. They put a plaster on. */
function plaster(t, x, y) {
  add(t, x, y, 17, 13, (s) => {
    s.stamp(0, 0, [
      "....kkkk.........",
      ".bbb.kkkkk.......",
      "bBoBbbbkkkk......",
      "bBBBWWWbbkkk.....",
      "cBoWWoWWWbbkk....",
      ".ccBWWWoWWBBbb...",
      "..kccWWWWWBBoBb..",
      "...kkccWWBBBBBb..",
      "....kkkccBBoBBc..",
      "......kkkccBBc...",
      "..........ccc....",
    ], { b: P.s7, B: P.s5, c: P.s3, o: P.s3, W: P.cream, k: [P.plum1, LIGHT.amber.core] });
  }, { shadow: null });
}

export const BUILDINGS = {
  dive_bar() {
    const b = plot(5, 4, { rise: 48 });
    staves(b);
    head(b);
    plaster(b, 52, 17);
    // the bung, on top, where it lies now
    add(b, 34, 11, 13, 9, (t) => lathe(t, 6, 2.5, [[0, 4.4], [2, 4.4]], (u, v) => (v < 0 ? M.sand : M.pine), { tilt: 0.5 }), { shadow: [2, 1] });
    for (const [from, to] of [[190, 206], [238, 254], [302, 350]]) bulbs(b, ring(CX, CY, R - 2.2, R - 2.2, from, to), { every: 10, reach: 5 }); // none behind the blade or the tap
    const sign = board(b, { face: P.s7, frame: M.leaf, ink: P.wine });
    blade(b, 1, 3);
    tap(b);
    bucket(b, 28, 49);
    b.stamp(33, 45, ["y.", "ya", "ya"], { y: [P.yellow, LIGHT.amber.hot], a: [P.honey, LIGHT.amber.core] });
    door(b, { w: 16, h: 35, rim: 2, m: M.leaf, frame: M.pine, glass: "arch", light: "amber", who: "side" });
    pane(b, { x: 53, y: 77, w: 17, h: 17, shape: "round", frame: M.gold, light: "amber", sill: null, inside: BACKBAR });
    darts(b, 18.5, 85);
    b.stamp(16, 96, [".w..w..w..w.", ".w..w..w.www", ".w..w.www..w", ".w.www..w..w", "www..w..w..w", ".w..w..w..w."], { w: P.stone3 });
    b.stamp(2, 76, [".....k", "....k.", "pp.k..", "ppk...", "qpp..."], { k: P.slate3, p: P.pinkL, q: P.berry });
    for (const x of [9, 71]) lobes(b, [[x, 111, 8, 6.5], [x < 40 ? x + 9 : x - 9, 112, 7, 5]], M.grass, { shine: false });
    tufts(b, [6, 15, 24, 58, 66, 75], { bloom: M.pink });
    return done(b, { sign, spill: LIGHT.amber.core });
  },
};
