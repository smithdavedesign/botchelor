/** Neon Mile's comedy club: the front is a face in joke-shop glasses, and you go in through its laugh. */
import { LIGHT, P } from "../palette.mjs";
import { M, add, ball, board, both, brick, bulb, clay, done, flat, grained, hoop, litBy, model, pane, pipe, plot, poster, tonesOf, tufts, under, wall } from "./kit.mjs";

const { abs, floor, max, round, sqrt } = Math;

// ---- HA: two letters as tall as a person, on the roof, falling about ----
// Each is a test in its own upright space, 26 wide and 33 tall; `thin` pixels are shaved off all round.
const LETTERS = {
  H: {
    is: (x, y, thin) => y > thin && y < 33 - thin && x > thin && x < 27 - thin && (x < 8.4 - thin || x > 18.6 + thin || abs(y - 16) < 4.2 - thin),
    bulbs: [[4.2, 4], [4.2, 10], [4.2, 16], [4.2, 22], [4.2, 28], [22.8, 4], [22.8, 10], [22.8, 16], [22.8, 22], [22.8, 28], [10.4, 16], [16.6, 16]],
  },
  A: {
    is: (x, y, thin) => {
      if (y < thin || y > 33 - thin) return false;
      const d = abs(x - 13.5) - y * 0.3;
      return d < 4.6 - thin && (d > -3.6 + thin || abs(y - 23) < 3.3 - thin || y < 7 - thin);
    },
    bulbs: [[13.5, 4], [10.2, 9.5], [16.8, 9.5], [8.4, 16], [18.6, 16], [6.6, 22.5], [20.4, 22.5], [4.8, 28.8], [22.2, 28.8], [13.5, 23]],
  },
};
/** One of them, turned about its middle by an angle whose cosine and sine are `c` and `s`. */
function letter(t, x, y, name, [c, s]) {
  const { is, bulbs } = LETTERS[name];
  const shape = (thin) => (i, j) => {
    const [a, b] = [i - 16, j - 19];
    return is(a * c + b * s + 13, -a * s + b * c + 16.5, thin);
  };
  for (let k = 3; k > 0; k--) for (let j = 0; j < 40; j++) for (let i = 0; i < 34; i++) if (shape(0)(i + 0.5, j + 0.5)) t.set(x + i + k, y + j + floor(k / 2), P.terra1);
  clay(t, x, y, shape(0), M.gold, { w: 33, h: 39, puff: 1.5 });
  clay(t, x, y, shape(1.7), M.berry, { w: 33, h: 39, puff: 1.5 });
  for (const [p, q] of bulbs) {
    const [a, b] = [p - 13, q - 16.5];
    bulb(t, x + a * c - b * s + 16, y + a * s + b * c + 19, "amber", { reach: 8 });
  }
}

// ---- The face ----
/** An eye: a pale room, and the head of somebody in the front row for a pupil. */
const eye = (look, hair, coat) => (s) => {
  const [H, C] = [tonesOf(hair), tonesOf(coat)];
  both(s, 0, 0, s.w, s.h, [P.cream, LIGHT.window.core]);
  both(s, 0, 0, s.w, 7, [P.white, LIGHT.window.hot]);
  s.stamp(look, s.h - 13, ["...hhhhh...", "..hhhhhhh..", ".hWWhhhhhh.", ".hWWhhhhhh.", ".hhhhhhhhh.", ".hhhhhhhhh.", "..hhhhhhh..", "...hhhhh...", "..ccccccc..", ".ccccccccc.", "ccccccccccc", "ccccccccccc", "ccccccccccc"], {
    h: [H[1], P.plum1], W: [P.white, P.white], c: [C[2], P.plum1],
  });
};

/** Somebody did not like the second half. */
const TOMATO = [
  "....g..g....",
  "...rgGggrr..",
  "..rRRgGrrrr.",
  ".rRwwRrgrrrd",
  ".rRwRrrrrrrd",
  ".rRRrrrrrrrd",
  ".rrrrrrrrrdd",
  "..drrrrrddd.",
  ".rrddddddrrr",
  "rrrrryrrrrrr",
  ".rrrrrrryrr.",
  "...rrr......",
  "...rr.......",
  "...rr.......",
];

export const BUILDINGS = {
  comedy_club() {
    const b = plot(5, 4, { rise: 48 });
    wall(b, { y: 42, m: brick(M.terra, { much: 0.35 }) });
    const roof = flat(b, { y: 27, h: 20, w: 78, rim: M.cream, deck: M.mauve, lipH: 5 });
    under(b, 4, 72, roof.eave);
    add(b, 3, 1, 40, 42, (t) => letter(t, 0, 0, "H", [0.993, -0.12]));
    add(b, 39, 1, 40, 42, (t) => letter(t, 0, 0, "A", [0.99, 0.14]));
    b.rect(57, 41, 3, 2, P.terra2).rect(61, 44, 2, 2, P.terra2);
    add(b, 64, 29, 14, 16, (t) => t.stamp(1, 1, TOMATO, { r: P.terra2, R: P.orange, d: P.terra1, w: P.sand3, g: P.leaf2, G: P.leaf3, y: P.yellow }), { shadow: null });
    const sign = board(b, { y: 48, face: P.wine, frame: M.gold, ink: P.sand3, night: litBy(P.berry, "window", 1) });

    // the laugh you walk into: a lip, the dark, a row of teeth, and a red curtain for a tongue
    const half = (y, r) => r - (y > 98 ? ((y - 98) * (y - 98) * 3.6) / 144 : 0);
    add(b, 22, 74, 36, 38, (t) => {
      model(t, 2, 0, 32, 38, (x, y) => {
        const w = half(y + 74, 14.5);
        const dx = x - 18;
        return abs(dx) > w ? null : [(dx / w) * 0.8, y > 34 ? -0.5 : 0, x, y];
      }, M.berry);
      for (let y = 2; y < 37; y++)
        for (let x = 4; x < 32; x++) {
          const w = half(y + 74, 11.5);
          const dx = x + 0.5 - 18;
          if (abs(dx) > w) {
            if (dx > 0 && dx < w + 1) t.set(x, y, P.wine); // the lip's own shadow
            continue;
          }
          const tongue = y > 24 + dx * dx * 0.07;
          const tooth = y < 17;
          if (tongue) {
            const f = ((x - 6) % 4 + 4) % 4;
            both(t, x, y, 1, 1, [abs(dx) < 1 ? P.berry : f === 0 ? P.pinkL : f === 3 ? P.berry : P.pink, litBy(f === 3 ? P.berry : P.pink, "amber", 1)]);
          } else if (tooth) both(t, x, y, 1, 1, (x - 6) % 5 === 4 || y === 16 ? [P.stone2, litBy(P.stone2, "amber", 1)] : [P.white, litBy(P.white, "amber", 0)]);
          else {
            const deep = sqrt(dx * dx + (y - 25) * (y - 25) * 1.4) / 13; // the light comes from far down its throat
            both(t, x, y, 1, 1, [y < 20 ? P.ink : P.wine, deep < 0.56 ? LIGHT.amber.hot : deep < 0.8 ? LIGHT.amber.core : litBy(P.terra3, "amber", 0)]);
          }
        }
      // the microphone hangs where you would expect one in a throat
      t.stamp(16, 17, ["..c.", "..c.", ".ww.", "wsss", "wssd", "bbbb", ".sd."], { c: [P.slate2, P.plum1], w: [P.white, P.plum3], s: [P.slate4, P.plum2], d: [P.slate2, P.plum1], b: [P.yellow, P.plum1] });
    });
    b.doors.push({ x: 30, y: 76, w: 20, h: 35 });

    add(b, 0, 58, 80, 34, (t) => {
      pipe(t, [[28, 13], [40, 10], [52, 13]], 2, M.plum);
      for (const [x, look, hair, coat] of [[4, 8, M.oak, M.sea], [51, 0, M.plum, M.gold]]) {
        pane(t, { x, y: 3, w: 25, h: 25, shape: "round", thick: 3, frame: M.plum, sill: null, glare: false, inside: eye(look, hair, coat) });
        hoop(t, x + 12.5, 15.5, 10.7, 2.2, M.plum);
        t.stamp(x + 4, 4, [".www", "ww..", "w..."], { w: P.pinkP });
      }
    }, { shadow: [2, 2] });

    // the moustache, and the nose that holds it up
    add(b, 14, 74, 52, 20, (t) => {
      const top = (d) => (d < 4 ? 6 - d * 0.9 : 2.4 + (d - 4) * (d - 4) * 0.03);
      const low = (d) => (d < 8 ? 10 + d * 0.75 : d < 15 ? 16 : 16 - (d - 15) * (d - 15) * 0.06);
      clay(t, 0, 0, (i, j) => {
        const d = abs(i - 26);
        return d < 24 && j > top(d) && j < low(d);
      }, grained(M.mauve, (u, v, tone) => (floor(abs(u - 26) * 0.55 + v * 0.8) % 4 === 0 ? max(1, tone - 1) : tone)), { w: 52, h: 19, puff: 5 });
    }, { shadow: [1, 3] });
    add(b, 28, 60, 24, 22, (t) => {
      ball(t, 5.5, 13, 4, M.pink, { shine: false });
      ball(t, 18.5, 13, 4, M.pink, { shine: false });
      ball(t, 12, 10, 8.4, M.pink);
      // at night it is a lamp
      for (let y = 0; y < 22; y++)
        for (let x = 0; x < 24; x++) {
          const tone = tonesOf(M.pink).indexOf(t.get(x, y));
          if (tone > 1) t.beam(x, y, tone > 2 ? LIGHT.pink.hot : LIGHT.pink.core, "pink", 5);
          else if (tone === 1) t.glow(x, y, litBy(P.pink, "pink", 0));
        }
    }, { shadow: [1, 2] });

    poster(b, 60, 91, { w: 11, h: 15, m: M.violet, icon: "mask", ink: P.yellow, torn: true });
    tufts(b, [8, 72]);
    return done(b, { sign, spill: LIGHT.amber.core });
  },
};
