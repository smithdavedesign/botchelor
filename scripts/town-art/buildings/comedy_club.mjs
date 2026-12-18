/** Neon Mile's comedy club: the front is a face in joke-shop glasses, and you go in through its laugh. */
import { LIGHT, P } from "../palette.mjs";
import { M, add, ball, board, both, brick, bulb, clay, done, flat, gloss, grained, hoop, litBy, model, pane, pipe, plot, poster, tonesOf, tufts, under, wall } from "./kit.mjs";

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

// ---- The face: joke-shop glasses too big for it, the nose and moustache that come with them, and a laugh as tall as a door ----
const MID = 40; // the middle of the front, of the face and of the door
const EYE = 73.5; // the row through the middle of both lenses
const GLASS = 9.5; // a lens's glass, as far as its rim lets you see

/**
 * An eye: a pale room, and in it somebody from the front row for a pupil, seen from behind: a big head of hair with the
 * light on it, the ear on the side they are turned to, a neck, a good coat. `to` is where the nose is: 1 right, -1 left.
 * At night they are a shadow against the lit room.
 */
const eye = (to, hair, coat) => (s) => {
  // the room is brightest up to the left and falls away in a crescent at the lower right, so the eye is round
  for (let y = 0; y < s.h; y++)
    for (let x = 0; x < s.w; x++) {
      const [dx, dy] = [x + 0.5 - s.w * 0.4, y + 0.5 - s.h * 0.4];
      both(s, x, y, 1, 1, dx * dx + dy * dy < 64 ? [P.white, LIGHT.window.hot] : [P.cream, LIGHT.window.core]);
    }
  const [cx, cy] = [s.w / 2 + to * 3.7, 7.6]; // the head, pressed toward the nose
  const body = cx - to * 0.8; // the shoulders turn less than the head
  model(s, body - 8, cy + 4, 16, 12, (x, y) => {
    const [dx, dy] = [(x - body) / 7.2, (y - (cy + 10.4)) / 5];
    if (dx * dx + dy * dy > 1 || dy > 0.2) return null;
    const sun = -dx * 0.6 - dy * 0.8; // a good coat in three tones: the shoulder the light is on, the cloth, the far side
    return [sun > 0.62 ? 3 : sun > -0.1 ? 2 : 1, x, y];
  }, coat);
  s.rect(floor(cx) - 1, floor(cy + 4), 3, 2, P.s4).vline(floor(cx) + 1, floor(cy + 4), 2, P.s3);
  model(s, cx - 5, cy - 5, 10, 10, (x, y) => {
    const [dx, dy] = [(x - cx) / 4.8, (y - cy) / 4.6];
    return dx * dx + dy * dy > 1 ? null : [dx, dy, x, y];
  }, hair);
  gloss(s, cx, cy, 4.8, 4.6, tonesOf(hair)[5], { dot: false }); // the streak of light on the hair, and on a pupil
  // the ear and the line of the jaw, on the side of the head that is turned to the nose
  const ear = to > 0 ? round(cx + 4.8) - 2 : round(cx - 4.8);
  s.rect(ear, floor(cy), 2, 3, P.s5).vline(ear + 1, floor(cy) + 2, 1, P.s4).set(to > 0 ? ear : ear + 1, floor(cy) + 3, P.s4);
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) if (!s.lit.opaque(x, y)) s.glow(x, y, P.plum1);
};

/** The mouth's half-width at row `y`, `top` where it is widest, under the moustache: a grin, narrowing toward the floor. */
const half = (y, top) => top - 4 * ((y - 72) / 38) * ((y - 72) / 38);
/**
 * The row its upper edge is on, `dx` from the middle, `r` its half-width there: its corners turn up, for it is laughing,
 * and steeply, so the smile still shows between the lenses that hide its corners.
 */
const lid = (dx, r, top) => top - 5 * (dx / r) * (dx / r);
/**
 * The laugh you walk into: lips, one row of teeth, the microphone hanging where a throat keeps one, the dark, and a red
 * curtain for a tongue. It is open from row 77 to the floor, taller than anybody who walks in.
 */
function laugh(b) {
  const Y = 67;
  add(b, MID - 18, Y, 36, 112 - Y, (t) => {
    model(t, 0, 0, 36, 111 - Y, (x, y) => {
      const dx = x - 18;
      const w = half(y + Y, 17);
      return abs(dx) > w || y + Y < lid(dx, 17, 74) ? null : [(dx / w) * 0.8, y + Y > 108 ? -0.5 : 0, x, y];
    }, M.berry);
    for (let y = 0; y < 111 - Y; y++)
      for (let x = 0; x < 36; x++) {
        const [dx, py] = [x + 0.5 - 18, y + Y + 0.5];
        const w = half(py, 14);
        const top = lid(dx, 14, 77);
        if (abs(dx) > w || py < top) {
          if (t.solid(x, y) && ((dx > 0 && abs(dx) < w + 1 && py >= top) || (py < top && py > top - 1.2 && abs(dx) < w))) t.set(x, y, P.wine); // the lip's own shadow
          continue;
        }
        const tongue = py > 95 + dx * dx * 0.07;
        const tooth = py < top + 3;
        if (tongue) {
          const f = ((x - 6) % 4 + 4) % 4;
          both(t, x, y, 1, 1, [abs(dx) < 1 ? P.berry : f === 0 ? P.pinkL : f === 3 ? P.berry : P.pink, litBy(f === 3 ? P.berry : P.pink, "amber", 1)]);
        } else if (tooth) {
          const gap = (x - 15) % 5 === 0; // between two teeth
          const round_ = py > top + 2 && ((x - 15) % 5 === 1 || (x - 15) % 5 === 4); // their lower corners
          both(t, x, y, 1, 1, gap || round_ ? [P.stone2, litBy(P.stone2, "amber", 1)] : [P.white, litBy(P.white, "amber", 0)]);
        } else {
          // the throat: dark under the teeth, warmer round the curtain at the back, where the stage is; at night the light
          // comes from there and dies away up the throat
          const deep = sqrt(dx * dx + (py - 99) * (py - 99) * 1.4) / 14;
          const day = py < top + 5 ? P.ink : deep < 0.98 ? P.terra1 : P.wine;
          both(t, x, y, 1, 1, [day, deep < 0.56 ? LIGHT.amber.hot : deep < 0.8 ? LIGHT.amber.core : deep < 1.1 ? litBy(P.terra3, "amber", 0) : litBy(P.wine, "amber", 1)]);
        }
      }
    // the microphone hangs from the middle of the teeth, where a throat keeps the thing that wobbles
    t.stamp(16, 80 - Y, ["..c.", "..c.", ".ww.", "wsss", "wssd", "bbbb", ".sd."], { c: [P.slate2, P.plum1], w: [P.white, P.plum3], s: [P.slate4, P.plum2], d: [P.slate2, P.plum1], b: [P.yellow, P.plum1] });
  });
  b.doors.push({ x: MID - 10, y: 77, w: 20, h: 34 });
}

/**
 * The glasses: two round lenses a little wider apart than the wall, as joke-shop glasses are on anybody, somebody from
 * the front row in each looking hard at the nose, and the bridge the nose hangs from.
 */
function glasses(b) {
  const Y = 58;
  add(b, 0, Y, 80, 32, (t) => {
    pipe(t, [[23.5, 64.5 - Y], [MID, 61 - Y], [56.5, 64.5 - Y]], 1.4, M.plum);
    for (const [cx, to, hair, coat] of [[14.5, 1, M.oak, M.blue], [65.5, -1, M.plum, M.gold]]) {
      const [x, y] = [cx - GLASS - 2, EYE - Y - GLASS - 2];
      pane(t, { x, y, w: GLASS * 2 + 4, h: GLASS * 2 + 4, shape: "round", thick: 2, frame: M.plum, sill: null, glare: false, inside: eye(to, hair, coat) });
      hoop(t, cx, EYE - Y, GLASS + 1.75, 1.75, M.plum);
      t.stamp(round(cx - 9), round(EYE - Y - 10), [".ww", "ww.", "w.."], { w: P.pinkP });
    }
  }, { shadow: [2, 2] });
}

/**
 * The moustache, tucked up under the nose: a bushy bar with a straight top, resting on the teeth, so it is thickest under
 * the nose and thins where the smile rises, and its ends flick up against the rims.
 */
function moustache(b) {
  const Y = 66;
  add(b, MID - 14, Y, 28, 12, (t) => {
    clay(t, 0, 0, (i, j) => {
      const d = abs(i - 14);
      const flick = d > 9 ? (d - 9) * (d - 9) * 0.3 : 0;
      return d < 12.6 && j + Y > 71.6 - flick && j + Y < 76.9 - 5 * (d / 14) * (d / 14) - flick * 0.5;
    }, grained(M.timber, (u, v, tone) => (floor(abs(u - 14) * 0.55 + v * 0.8) % 4 === 0 ? max(1, tone - 1) : tone)), { w: 28, h: 12, puff: 2 });
  }, { shadow: [1, 1] });
}

/** The nose that holds them all up. At night it is a lamp. */
function nose(b) {
  add(b, MID - 11, 58, 22, 20, (t) => {
    ball(t, 3.8, 11.4, 3.6, M.pink, { shine: false });
    ball(t, 18.2, 11.4, 3.6, M.pink, { shine: false });
    ball(t, 11, 8.8, 7, M.pink);
    for (let y = 0; y < 20; y++)
      for (let x = 0; x < 22; x++) {
        const tone = tonesOf(M.pink).indexOf(t.get(x, y));
        if (tone > 1) t.beam(x, y, tone > 2 ? LIGHT.pink.hot : LIGHT.pink.core, "pink", 5);
        else if (tone === 1) t.glow(x, y, litBy(P.pink, "pink", 0));
      }
  }, { shadow: [1, 2] });
}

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
    laugh(b);
    glasses(b);
    moustache(b);
    nose(b);
    poster(b, 60, 91, { w: 11, h: 15, m: M.violet, icon: "mask", ink: P.yellow, torn: true });
    tufts(b, [8, 72]);
    return done(b, { sign, spill: LIGHT.amber.core });
  },
};
