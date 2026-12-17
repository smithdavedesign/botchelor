/** Neon Mile's karaoke: a stage microphone bigger than the house lies across it, its head over the sign, and it is plugged in by the door. */
import { LIGHT, P } from "../palette.mjs";
import { M, add, board, both, clay, cushion, done, door, gable, grained, hip, litBy, model, pane, pipe, plot, star, tiles, tonesOf, tufts, turn, under, wall } from "./kit.mjs";

const { abs, max, min, round, sqrt } = Math;
const mod = (a, n) => ((a % n) + n) % n;

// The microphone: the middle of its head and how big that is, then the middle of its far end.
const HEAD = [20.5, 35.5, 18.5];
const TAIL = [67, 11];
const LONG = sqrt((TAIL[0] - HEAD[0]) * (TAIL[0] - HEAD[0]) + (TAIL[1] - HEAD[1]) * (TAIL[1] - HEAD[1]));
const AX = [(TAIL[0] - HEAD[0]) / LONG, (TAIL[1] - HEAD[1]) / LONG]; // the way its handle points
/** A place on it: `far` pixels from the middle of its head toward its tail, `side` to the right of that. */
const at = (far, side = 0) => [HEAD[0] + AX[0] * far - AX[1] * side, HEAD[1] + AX[1] * far + AX[0] * side];

/** How far round a ball something is, in degrees either way, from how far out it looks (-1 to 1). */
const degrees = (a) => {
  const d = turn(sqrt(max(0, 1 - a * a)), a);
  return d > 180 ? d - 360 : d;
};

/** Is this spot of its head (both -1 to 1) on a wire, or on the brass band round the middle? */
const wired = (u, v) => min(mod(degrees((u + v) * 0.7071) + 12, 24), mod(degrees((u - v) * 0.7071) + 12, 24)) < 4;
const banded = (u, v) => abs(u * AX[0] + v * AX[1] - 0.05) < 0.14;

/** Its head: a ball of woven steel, its wires crossing on the slant and closing up toward the rim. */
function mesh(t) {
  const [cx, cy, r] = HEAD;
  const net = grained(M.steel, (u, v, tone) => (wired(u, v) ? max(0, tone - 1) : tone));
  const band = grained(M.gold, (u, v, tone) => {
    const k = u * AX[0] + v * AX[1];
    return k < -0.02 ? min(5, tone + 1) : k > 0.14 ? max(0, tone - 1) : tone;
  });
  model(t, cx - r, cy - r, r * 2, r * 2, (x, y) => {
    const [u, v] = [(x - cx) / r, (y - cy) / r];
    return u * u + v * v > 1 ? null : [u, v, u, v];
  }, (u, v) => (banded(u, v) ? band : net));
}

function microphone(t) {
  pipe(t, [at(LONG), at(LONG + 8)], 3, M.pink, { soft: false, round: false }); // where its lead goes in
  pipe(t, [at(12), at(LONG + 2)], (k) => 11.2 - k * 4.4, M.sea, { soft: false, round: false });
  pipe(t, [at(LONG - 1), at(LONG + 3)], 7.4, M.gold, { soft: false, round: false });
  pipe(t, [at(14), at(18)], 12.8, M.gold, { soft: false, round: false });
  // its switch, pushed to ON
  const [sx, sy] = at(31, -1);
  t.rect(round(sx) - 3, round(sy) - 2, 7, 4, P.navy).rect(round(sx) - 2, round(sy) - 1, 3, 2, P.cream);
  t.rect(round(sx) + 2, round(sy) - 1, 2, 2, P.leaf3).beam(round(sx) + 2, round(sy) - 1, LIGHT.green.hot, "green", 3).beam(round(sx) + 3, round(sy), LIGHT.green.core, "green", 3);
  for (let k = 24; k < 48; k++) {
    const [x, y] = at(k, -6.6 + (k - 24) * 0.06);
    if (k < 38 || k > 40) t.set(x, y, k < 38 ? P.white : P.sea4); // the sky along it
  }
  mesh(t);
  // at night its head lights up from inside, as a party microphone's does: pink as far as the band, amber behind it
  for (let y = 0; y < 56; y++)
    for (let x = 0; x < 42; x++) {
      const [u, v] = [(x + 0.5 - HEAD[0]) / HEAD[2], (y + 0.5 - HEAD[1]) / HEAD[2]];
      const out = u * u + v * v;
      if (out > 1.02 || !t.get(x, y)) continue;
      const light = u * AX[0] + v * AX[1] < 0.05 ? "pink" : "amber";
      if (banded(u, v)) t.glow(x, y, litBy(t.get(x, y), light, out < 0.8 ? 0 : 1));
      else if (wired(u, v)) t.glow(x, y, litBy(P.plum2, light, out < 0.4 ? 0 : 1));
      else if (out < 0.66) t.glow(x, y, out < 0.3 ? LIGHT[light].hot : LIGHT[light].core);
      else t.beam(x, y, litBy(light === "pink" ? P.pink : P.honey, light, out < 0.86 ? 0 : 1), light, out < 0.86 ? 0 : 6, { soft: true });
    }
}

/** A booth: a wall in one colour of light, a spot on it, and whoever's turn it is. `who` is drawn from the floor up. */
const booth = (light, [dim, wall_, spot], who, legend, at_ = 0) => (s) => {
  const L = LIGHT[light];
  both(s, 0, 0, s.w, s.h, [dim, L.core]);
  for (let y = 0; y < s.h; y++) {
    const half = 2 + y * 0.45;
    const mid = s.w / 2 + at_;
    for (let x = 0; x < s.w; x++) if (abs(x + 0.5 - mid) < half) both(s, x, y, 1, 1, [y < 3 ? spot : wall_, L.hot]);
  }
  const dark = { f: litBy(P.plum2, light, 1), e: P.plum1, w: L.hot, m: L.hot, M: P.white };
  const rows = Object.fromEntries(Object.entries(legend).map(([k, c]) => [k, [c, dark[k] ?? P.plum1]]));
  s.stamp(round((s.w - who[0].length) / 2), s.h - who.length, who, rows);
};

const DIVA = [
  "............ff..",
  "............ff..",
  "...hhhhh....ff..",
  "..hhhhhhh..fff..",
  ".hhhHHhhhh.ff...",
  ".hhHHhhhhhhff...",
  "hhhhffffhhhff...",
  "hhhffffffhhff...",
  "hhhefffefhfff...",
  "hhhffffffhff....",
  ".hhhfwwfhccc....",
  ".mm.fwwfcccc....",
  "mMmm.ffccccc....",
  "mmmfcccccCc.....",
  ".mffcccccc......",
  "..ffccccc.......",
  "...dccccd.......",
  "..dccCcccd......",
  ".dcccccccccd....",
  "dcccccccccccd...",
];
const ROCKER = [
  "ff...........",
  "ff...hhhh....",
  "ff..hhhhhh...",
  "fff.hhhhfff..",
  ".ff.hhhfffe..",
  ".ff.hhffffff.",
  ".ccc.hfffwwmm",
  ".cccc.fffwwmM",
  "..ccccffff.mm",
  "..cccccc..ff.",
  "...cCcccccff.",
  "...cCccccck..",
  "...ccccc.k...",
  "...ccccc.k...",
  "...jjjjjk....",
  "..jjjjjjk....",
  "..jjj.jjj....",
  "..jjj.kjj....",
  ".jjj..kjjj...",
  ".jjj.kk.jj...",
];
const GRAN = [
  "..f...............",
  "fff....hHh........",
  ".ff...hHhhh.......",
  ".ff....hhh........",
  ".fff.hHHhhhh......",
  "..ff.hHffffhh.....",
  "..ff.hffffffh.....",
  "..cc.hfeffefh.mm..",
  "..cCc.pffffp.mMMm.",
  "..ccCc.fwwf..mmMm.",
  "...ccCc.wwf.f.mm..",
  "....cccccccffk....",
  ".....ccccccff.k...",
];

const QUAVERS = [
  "...........oooo",
  ".......oooowwwo",
  "...oooowwwwoooo",
  "...owwwoooo..oo",
  "...oooo......wo",
  "...wo........wo",
  "...wo........wo",
  "...wo........wo",
  "...wo.....ooowo",
  "...wo....owwooo",
  ".oooo....oooooo",
  "owwoo....ooooo.",
  "ooooo.....ooo..",
  "oooo...........",
  ".oo............",
];
const CROTCHET = [
  "...oo...",
  "...woo..",
  "...wooo.",
  "...wo.oo",
  "...wo.oo",
  "...wo..o",
  "...wo...",
  "...wo...",
  ".oooo...",
  "owwoo...",
  "ooooo...",
  ".ooo....",
];
/** Notes in fat tube, on posts. */
const tube = (t, x, y, rows, light) => {
  const [glass, shine] = { pink: [P.pinkL, P.white], amber: [P.yellow, P.white] }[light];
  rows.forEach((row, j) => [...row].forEach((ch, i) => {
    if (ch !== ".") t.set(x + i, y + j, ch === "w" ? shine : glass).beam(x + i, y + j, ch === "w" ? LIGHT[light].hot : LIGHT[light].core, light, 5);
  }));
};

export const BUILDINGS = {
  karaoke_booth() {
    const b = plot(5, 4, { rise: 48 });
    wall(b, { y: 52, m: M.gold });
    const roof = hip(b, { y: 25, h: 31, m: tiles(M.orange), dip: 2 });
    under(b, 4, 72, roof.eave);
    // the third booth looks out from under the microphone
    add(b, 44, 20, 31, 35, (t) => {
      t.rect(3, 11, 25, 24, P.honey).vline(3, 11, 24, P.yellow).vline(27, 11, 24, P.s3);
      pane(t, { x: 4, y: 15, w: 22, h: 17, light: "green", r: 2, inside: booth("green", [P.leaf0, P.leaf1, P.leaf2], GRAN, { f: P.s7, h: P.lilacP, H: P.white, e: P.plum2, p: P.pinkL, w: P.berry, c: P.pink, C: P.pinkL, m: P.slate4, M: P.white, k: P.slate2 }) });
      const g = gable(t, { x: 0, w: 31, peak: 8, drop: 7, deep: 8, m: tiles(M.orange), shape: -0.4, trim: M.gold, trimH: 3 });
      under(t, 3, 25, g.edge, 2);
    }, { shadow: [3, 2] });
    add(b, 0, 0, 80, 60, (t) => {
      t.vline(4, 14, 16, P.slate2).vline(13, 14, 8, P.slate2).vline(26, 10, 10, P.slate2);
      microphone(t);
    }, { shadow: [4, 4] });
    add(b, 1, 1, 18, 17, (t) => tube(t, 1, 1, QUAVERS, "pink"), { shadow: null });
    add(b, 22, 0, 10, 14, (t) => tube(t, 1, 1, CROTCHET, "amber"), { shadow: null });
    // the lead: out of its tail, down the roof, behind the sign and into an ordinary socket by the door
    pipe(b, [[73, 7], [77, 12], [76, 24], [73, 38], [74, 50], [70, 58]], 1.5, M.pink);
    const sign = board(b, { face: P.sea1, frame: M.orange, ink: P.sand3, night: litBy(P.sea1, "cyan", 0) });
    door(b, { w: 16, rim: 2, m: M.berry, frame: M.orange, glass: null });
    clay(b, 34, 79, star(6), M.gold, { w: 12, h: 12, puff: 3 });
    for (let y = 79; y < 92; y++) for (let x = 34; x < 47; x++) {
      const tone = tonesOf(M.gold).indexOf(b.get(x, y));
      if (tone >= 0) b.beam(x, y, tone > 2 ? LIGHT.amber.hot : LIGHT.amber.core, "amber", 5);
    }
    pane(b, { x: 8, y: 77, w: 20, h: 24, light: "pink", inside: booth("pink", [P.wine, P.berry, P.pink], DIVA, { f: P.s3, h: P.plum1, H: P.plum2, e: P.ink, w: P.white, c: P.yellow, C: P.white, d: P.honey, m: P.slate4, M: P.white }) });
    pane(b, { x: 56, y: 77, w: 17, h: 24, light: "cyan", inside: booth("cyan", [P.navy, P.sea1, P.sea2], ROCKER, { f: P.s5, h: P.orange, e: P.ink, w: P.white, c: P.pink, C: P.pinkL, j: P.cream, k: P.slate3, m: P.slate4, M: P.white }) });
    add(b, 49, 72, 7, 24, (t) => {
      cushion(t, 1, 13, 6, 9, M.cream, { r: 1, puff: 1 });
      pipe(t, [[4.5, 0], [4.5, 6], [4, 13]], 1.5, M.pink);
      cushion(t, 2, 14, 4, 6, M.pink, { r: 1, puff: 2 });
    }, { shadow: [1, 1] });
    tufts(b, [8, 72]);
    return done(b, { sign, spill: LIGHT.amber.core });
  },
};
