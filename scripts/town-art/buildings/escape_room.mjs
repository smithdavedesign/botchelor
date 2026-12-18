/** The escape room: a padlock the size of a house. You go in by the keyhole. Getting out is the date. */
import { LIGHT, P } from "../palette.mjs";
import { M, add, board, chain, clay, cushion, darker, disc, done, dome, flood, grained, pane, pipe, plinth, plot, ring, tufts, uplight } from "./kit.mjs";

const { abs, floor, max, min, round, sqrt } = Math;

/** Brass somebody polishes: two slanting bands of sky lie across it. */
const BRASS = grained(M.gold, (u, v, t) => {
  const k = (((floor(u + v * 0.7) + 9) % 58) + 58) % 58;
  return t === 2 && (k < 13 || (k > 15 && k < 19)) ? 3 : t;
});
const IRON = darker(M.steel);

// The doorway is the keyhole: a round head over a skirt, 24 across at the head, 16 at the neck, 26 on the ground.
const MID = 40;
const TOP = 76;
const keyhole = (x, y, grow = 0) => {
  const dx = abs(x - MID);
  const dy = y - (TOP + 12);
  const r = 12 + grow;
  if (dx * dx + dy * dy <= r * r) return true;
  return dy > 0 && dx < 8 + grow + max(0, (dy - 9) * 0.36);
};

// The halls behind it, each [how big, the row its floor starts on, its walls, the lamplight lying on its floor: by day and at night].
const HALLS = [
  [1, 111, [P.plum1, "#572f5c"], [P.plum2, "#9a4371"]],
  [0.75, 107, [P.plum2, "#813e74"], [P.plum3, "#d36595"]],
  [0.54, 103, [P.plum3, "#d63343"], [P.plum4, "#ed675f"]],
  [0.36, 100, [P.terra3, "#feba61"], [P.s7, LIGHT.amber.core]],
  [0.2, 98, [P.yellow, LIGHT.amber.hot], [P.yellow, LIGHT.amber.hot]],
];
/** Through the keyhole: a hall, at the end of it a keyhole, and through that one a hall. Somebody is still in there. */
function halls(t) {
  clay(t, MID - 18, TOP - 4, (i, j) => keyhole(i + MID - 18, j + TOP - 4, 3.4), IRON, { w: 36, h: 39, puff: 3 });
  const at = (x, y, k) => keyhole(MID + (x - MID) / k, TOP + 18 + (y - TOP - 18) / k);
  for (let y = TOP; y < 111; y++)
    for (let x = MID - 14; x < MID + 14; x++) {
      const [px, py] = [x + 0.5, y + 0.5];
      if (!keyhole(px, py)) continue;
      let here = HALLS[0];
      for (const one of HALLS) if (py < one[1] && at(px, py, one[0])) here = one;
      // what comes through the last door lies along every floor on its way out
      const path = py > TOP + 18 && here !== HALLS[4] && at(px, py, 0.2) && py > (HALLS[HALLS.indexOf(here) + 1]?.[1] ?? 0);
      const [day, night] = here[path ? 3 : 2];
      t.set(x, y, day);
      const inner = keyhole(px - 1, py) && keyhole(px + 1, py) && keyhole(px, py - 1) && y < 108;
      t.beam(x, y, night, "amber", inner ? 0 : 6, { soft: true });
    }
  t.doors.push({ x: MID - 8, y: TOP, w: 16, h: 111 - TOP });
}

/** The gull that has the key, 16 by 11, looking down at whoever is looking up. */
const GULL = [
  ".....wwww.......",
  "....wwwwww......",
  "....wkwwwww.....",
  ".yyywwwwwww.....",
  "yyyywwwwwwsss...",
  ".o...wwwwssssss.",
  ".....wwwwwsssssd",
  ".....cwwwwwsssdd",
  "......cccwwcc...",
  "........o..o....",
  ".......oo.oo....",
];

/** The key to the front door, 18 by 33: pink enamel, a heart for a handle, and a string to steal it by. */
function key(t) {
  clay(t, 1, 1, [
    "...oooo..oooo....",
    "..ooooooooooooo..",
    ".ooooooooooooooo.",
    ".oooooo...oooooo.",
    ".ooooo.....ooooo.",
    ".ooooo.....ooooo.",
    ".oooooo...oooooo.",
    "..ooooooooooooo..",
    "...ooooooooooo...",
    "....ooooooooo....",
    ".....ooooooo.....",
    "......ooooo......",
    "....ooooooooo....",
    "....ooooooooo....",
    "......ooooo......",
    ".......ooo.......",
    ".......oooo......",
    ".......oooo......",
    ".......oooo......",
    ".......oooo......",
    ".......oooo......",
    ".......oooooooo..",
    ".......ooooooooo.",
    ".......ooooooooo.",
    ".......oooo......",
    ".......ooooooo...",
    ".......oooooooo..",
    ".......oooooooo..",
    ".......oooo......",
    "........oo.......",
  ], M.pink, { puff: 2.4 });
  uplight(t, 9, 30, 30, "pink", { near: 1 });
}

/** An alarm clock, 19 by 22: two bells, four marks, and hands that have bent themselves into a question. */
function clock(t) {
  for (const x of [4, 14.6]) dome(t, x, 5, 3.7, M.pink, { rise: 0.9 });
  t.rect(9, 1, 1, 4, P.slate2).hline(8, 1, 3, P.slate4);
  for (const x of [3, 14]) t.rect(x, 19, 2, 3, P.slate1).vline(x, 19, 3, P.slate3);
  disc(t, 9.3, 12.5, [[8, IRON], [6.4, M.cream]], { thick: 1 });
  for (let y = 5; y < 20; y++)
    for (let x = 2; x < 17; x++) {
      const [dx, dy] = [x + 0.5 - 9.3, y + 0.5 - 12.5];
      const d = dx * dx + dy * dy;
      if (d <= 40) t.beam(x, y, LIGHT.window.hot, "window", d > 30 ? 4 : 0);
    }
  t.stamp(6, 8, [".ooo..", "oo.oo.", "....o.", "...oo.", "..oo..", "..o...", "......", "..b...", ".bb..."], { o: P.ink, b: P.berry });
  for (const x of [4, 14]) t.rect(x, 12, 1, 2, P.plum3);
}

/** A cell with a view, 19 by 27. Somebody has got one arm out, and the note says it was under the mat all along. */
function cell(t) {
  const who = { h: [P.terra2, P.plum1], f: [P.s5, P.plum1], k: [P.ink, LIGHT.cyan.hot], c: [P.yellow, P.plum1], s: [P.s5, P.plum2] };
  pane(t, {
    x: 0, y: 6, w: 18, h: 20, frame: IRON, sill: IRON, glare: false, light: "cyan", back: [P.sea1, LIGHT.cyan.core],
    inside: (s) => {
      s.stamp(4, 4, [".hhhh.", "hhhhhh", "hfffff", "hfkfkf", ".fffff", "..fff.", "cccccc", "cccccc", "cccccc", "cccccc", "cccccc", "cccccc"], who);
      for (const x of [3, 10]) s.vline(x, 0, 16, P.slate4).vline(x + 1, 0, 16, P.slate1);
      s.stamp(2, 10, ["sss", "sss"], who); // a hand on the bars
    },
  });
  // the other arm, and the note
  t.stamp(11, 7, ["..sss", "..sss", "...cc", "...cc", "..ccc", "..ccc", ".ccc.", "cccc.", "ccc.."], who);
  add(t, 7, 0, 12, 9, (s) => {
    s.stamp(1, 1, ["wwwwwwwww.", "wiiiiwwwww", "wwwwwwiiww", "wiiwiiiwww", "wwwwwwwwwc", ".wwwwwwwcc"], { w: P.white, i: P.plum3, c: P.stone2 });
  }, { shadow: null });
}

export const BUILDINGS = {
  /** A brass padlock: the body is the house, the shackle goes over the roof, and a gull has the key. */
  escape_room() {
    const b = plot(5, 4, { rise: 48 });
    // the case: fat polished brass on a stone foot; its top plate, which we see from above, is a tone lighter
    cushion(b, 3, 43, 74, 65, BRASS, { r: 11, puff: 5 });
    const C = M.gold.tones;
    for (let y = 43; y < 54; y++)
      for (let x = 4; x < 76; x++) {
        const tone = C.indexOf(b.get(x, y));
        if (tone >= 0) b.set(x, y, C[min(5, y === 53 ? 4 : max(3, tone + 1))]);
      }
    // brass keeps the light that falls on it: from the keyhole, and from a lamp behind the board
    for (let y = 44; y < 108; y++)
      for (let x = 4; x < 76; x++) {
        const d = y < 64 ? (58 - y) / 15 + abs(x - 40) / 90 : (round(sqrt((x - 39.5) * (x - 39.5) + (y - 90) * (y - 90))) - 15) / 19;
        if (d < 1) flood(b, x, y, 1, 1, "amber", d < 0.45 ? 2 : d < 0.8 ? 3 : 4);
      }
    plinth(b, { x: 6, w: 68 });
    // the shackle
    add(b, 0, 0, 80, 60, (t) => {
      pipe(t, [[17, 52], [17, 40], ...ring(40, 38, 23, 23, 180, 360), [63, 40], [63, 52]], 5, IRON, { soft: false });
    }, { shadow: [3, 2] });
    for (const [x0, x1, x2] of [[19, 7, 4], [61, 73, 76]]) chain(b, [[x0, 42], [x1, 47], [x2, 60]], { r: 4, m: M.steel });
    halls(b);
    add(b, 5, 77, 20, 22, clock);
    add(b, 57, 73, 20, 28, cell);
    const sign = board(b, { face: P.plum1, frame: IRON, ink: P.sand3 });
    add(b, 31, 19, 19, 33, key);
    for (let k = 0; k < 18; k++) b.set(37 + round((k * 4) / 17), 6 + k, P.white);
    add(b, 36, 1, 17, 12, (t) => t.stamp(0, 0, GULL, { w: P.white, c: P.stone2, k: P.ink, y: P.yellow, o: P.orange, s: P.slate4, d: P.slate1 }), { shadow: null });
    tufts(b, [10, 21, 60, 71]);
    return done(b, { sign, spill: "#ffcf8a" });
  },
};
