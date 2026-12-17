/** Neon Mile's nightclub: a mirror ball the size of a car has sunk into its roof, between two towers of speakers. */
import { LIGHT, P } from "../palette.mjs";
import { icos, isin } from "../pix.mjs";
import { M, add, ball, block, board, both, dice, done, door, grained, lightOn, lip, litBy, mat, model, neon, plot, pool, ropes, tufts, turn, under, wall } from "./kit.mjs";

const { abs, floor, max, min, round, sqrt } = Math;
const mod = (a, n) => ((a % n) + n) % n;

// The ball: its middle, how big it is, the row where it goes into the roof, and how wide it is there.
const [CX, CY, R, SUNK, FOOT] = [56, 32.5, 29.5, 41.5, 28.1];
const LEAN = 20; // its top leans this many degrees toward us: we look down on it a little
const STEP = 12; // a mirror is this many degrees each way
const GLASS = {
  lilac: [P.plum2, P.violet, P.lilac, P.lilacP, P.white],
  aqua: [P.sea1, P.sea2, P.sea3, P.sea4, P.white],
  pink: [P.plum3, P.plum4, P.pinkL, P.pinkP, P.white],
};
const of1 = (k) => k / 1024;
const front = (x) => SUNK + (abs(x - CX) < FOOT ? FOOT * 0.3 * sqrt(1 - ((x - CX) / FOOT) * ((x - CX) / FOOT)) : 0); // where it meets the roof

/** Which mirror of the ball is at this pixel, or null: rows of them round it, thirty to a row and fewer near the top. */
function mirrorAt(px, py) {
  const [x, y] = [px + 0.5, py + 0.5];
  const [u, v] = [(x - CX) / R, (y - CY) / R];
  const q = u * u + v * v;
  if (q > 0.999 || y > front(x)) return null;
  const w = sqrt(1 - q);
  const up = max(-1, min(1, -v * of1(icos(LEAN)) + w * of1(isin(LEAN))));
  const lat = turn(sqrt(1 - up * up), up);
  const row = floor((lat > 180 ? lat - 360 : lat) / STEP);
  const mid = round((row + 0.5) * STEP);
  const n = abs(mid) < 45 ? 30 : abs(mid) < 70 ? 20 : 10;
  const col = floor((turn(v * of1(isin(LEAN)) + w * of1(icos(LEAN)), u) / 360) * n + 0.5) % n;
  return { row, col, w, mid, lon: round((col * 360) / n) };
}

function mirrorBall(t) {
  const same = (a, b) => a && b && a.row === b.row && a.col === b.col;
  for (let y = floor(CY - R); y <= CY + R; y++)
    for (let x = floor(CX - R); x <= CX + R; x++) {
      const f = mirrorAt(x, y);
      if (!f) continue;
      // a mirror is flat: one tone, from the way it faces, give or take
      const nx = of1(icos(f.mid)) * of1(isin(f.lon));
      const ny = -of1(isin(f.mid)) * of1(icos(LEAN)) + of1(icos(f.mid)) * of1(icos(f.lon)) * of1(isin(LEAN));
      const l = lightOn(nx, ny);
      const [a, c] = [dice(f.row + 20, f.col, 3), dice(f.row + 20, f.col, 8)];
      const rim = f.w < 0.36;
      let tone = l < -0.3 ? 0 : l < 0.26 ? 1 : l < 0.74 ? 2 : l < 0.95 ? 3 : 4;
      if (!rim) tone = max(0, min(4, tone + (a < 0.16 ? -1 : a > 0.8 ? 1 : 0)));
      // the top of it shows the sky, the foot of it its own pink tube
      const hue = rim ? "lilac" : c < 0.12 + max(0, ny) * 0.5 ? "pink" : c > 0.82 + min(0, ny) * 0.16 ? "aqua" : "lilac";
      const [left, above] = [mirrorAt(x - 1, y), mirrorAt(x, y - 1)];
      const seam = !rim && ((left && !same(f, left)) || (above && !same(f, above)));
      t.set(x, y, seam ? (tone > 2 ? P.lilac : tone === 2 ? P.violet : P.plum2) : GLASS[hue][tone]);
      // at night a mirror in four has caught a lamp, and the rest hardly show
      const k = dice(f.row + 20, f.col, 13);
      const light = ["pink", "cyan", "violet", "amber"][floor(dice(f.row + 20, f.col, 14) * 4)];
      if (k < 0.3 && !rim) t.glow(x, y, seam ? litBy(P.lilac, light, 1) : k < 0.1 ? LIGHT[light].hot : LIGHT[light].core);
      else t.glow(x, y, litBy(GLASS.lilac[min(3, tone)], "violet", k < 0.6 ? 2 : 3));
    }
  for (const [x, y, r] of [[69, 20, 3], [40, 30, 2]]) {
    for (let k = -r; k <= r; k++) both(t, x + k, y, 1, 1, [P.white, P.white]), both(t, x, y + k, 1, 1, [P.white, P.white]);
    if (r > 2) both(t, x - 1, y - 1, 3, 3, [P.white, P.white]);
  }
}

/** A loudspeaker: a ring of light, a fat rubber lip, a paper cone going in, a shiny cap. */
function cone(t, cx, cy, r, light) {
  const ringed = { pink: M.pink, cyan: M.aqua }[light];
  const from = (x, y) => sqrt((x - cx) * (x - cx) + (y - cy) * (y - cy));
  model(t, cx - r, cy - r, r * 2, r * 2, (x, y) => {
    const d = from(x, y);
    if (d > r) return null;
    const [nx, ny] = [(x - cx) / (d || 1), (y - cy) / (d || 1)];
    if (d > r - 1.3) return [nx * 0.3, ny * 0.3, d, 0];
    const k = (r - 1.3 - d) / 2.4; // across the lip, 0 at its outside
    if (k < 1) return [nx * (1 - k * 2) * 0.9, ny * (1 - k * 2) * 0.9, d, 0];
    return [-nx * 0.92, -ny * 0.92, d, 0];
  }, (d) => (d > r - 1.3 ? ringed : M.plum), { bounce: false });
  ball(t, cx, cy, 3.1, M.pink, { shine: false });
  t.rect(cx - 2, cy - 2, 2, 1, P.pinkP);
  for (let y = floor(cy - r); y <= cy + r; y++)
    for (let x = floor(cx - r); x <= cx + r; x++) {
      const d = from(x + 0.5, y + 0.5);
      if (d <= r && d > r - 1.3) t.beam(x, y, y < cy - r * 0.2 ? LIGHT[light].hot : LIGHT[light].core, light, 4);
    }
}
/** The horn over it: four planes going in to a slot. */
function horn(t, x, y, w, h) {
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const [l, r, u, d] = [i * 0.62, (w - 1 - i) * 0.62, j, h - 1 - j];
      const k = min(l, r, u, d);
      t.set(x + i, y + j, k >= h / 2 - 1.4 ? P.ink : k === u ? P.plum1 : k === l ? P.plum2 : k === d ? P.plum4 : P.plum3);
    }
  t.hline(x, y - 1, w, P.violet).hline(x, y + h, w, P.lilacP);
}
/** One cabinet: painted wood round a dark front, and metal on its corners. */
function cabinet(t, x, y, w, d, h) {
  block(t, x, y, w, d, h, M.violet, { r: 1 });
  const [i, j, a, b] = [x + 2, y + d + 2, w - 4, h - 4];
  t.rect(i, j, a, b, P.plum2).hline(i, j, a, P.plum1).vline(i, j, b, P.plum1).hline(i, j + b - 1, a, P.plum3).vline(i + a - 1, j, b, P.plum3);
  for (const [p, q] of [[x, y + d], [x + w - 3, y + d], [x, y + d + h - 3], [x + w - 3, y + d + h - 3]]) t.rect(p, q, 3, 3, P.lilac).rect(p + 1, q, 2, 2, P.lilacP);
}
/** A tower of them, stacked by hand, from the pavement past the roof. `lean`: which way the top one was pushed. */
function tower(t, lean) {
  cabinet(t, 1, 62, 22, 4, 37);
  cone(t, 12, 80, 8.5, "cyan");
  horn(t, 5, 94, 14, 4);
  cabinet(t, 1, 21, 22, 4, 40);
  cone(t, 12, 36, 8.5, "cyan");
  under(t, 2 + lean, 20, () => 21, 3, { deep: 1 });
  cabinet(t, 2 + lean, 2, 20, 6, 13);
  horn(t, 5 + lean, 11, 14, 6);
}

const SHOE = [
  "........oo.",
  ".......oWoo",
  "......oWooo",
  ".....oWo.oo",
  "...oWoo...o",
  ".oWWoo....o",
  "ooooooo...o",
  "ddddddd...d",
];

const quilt = grained(M.plum, (u, v, tone) => {
  const [p, q] = [mod(floor(u) + floor(v) + 4, 12), mod(floor(u) - floor(v) + 4, 12)];
  return p === 0 && q === 0 ? 4 : p === 0 || q === 0 ? max(1, tone - 1) : p < 5 && q > 7 ? tone + 1 : tone; // each pad catches the light at its top
});

// Through the portholes: one has both arms up, the other is pointing at the ceiling.
const DANCERS = [
  ["........", ".f....f.", ".f.hh.f.", ".c.hf.c.", "..cccc..", "..cccc..", "..cccc..", "..cccc.."],
  ["........", "..hh..f.", "..hh.ff.", "..ff.c..", ".ccccc..", ".cccc...", ".cccc...", "..cccc.."],
];
const dancer = (t, x, y, n) => t.stamp(x, y, DANCERS[n], { f: [P.s5, P.plum1], h: [[P.yellow, P.orange][n], P.plum1], c: [[P.pinkL, P.sea3][n], P.plum1] });
const floorLit = (s) => both(both(s, 0, 0, s.w, s.h, [P.plum2, LIGHT.pink.core]), 0, 0, s.w, 5, [P.plum1, LIGHT.pink.hot]);

export const BUILDINGS = {
  nightclub() {
    const b = plot(7, 4, { rise: 48 });
    wall(b, { x: 16, w: 80, y: 52, m: quilt, plinth: M.mauve });
    b.rect(18, 36, 76, 18, P.plum3).hline(18, 36, 76, P.plum4);
    add(b, 0, 0, 112, 60, mirrorBall, { shadow: [3, 2] });
    const ring = [];
    for (let x = CX - FOOT - 1; x <= CX + FOOT + 1; x += 2) ring.push([x, front(x) + 0.5]);
    neon(b, ring, "pink", { wide: 2, reach: 6 });
    lip(b, 18, 76, 52, 6, M.mauve);
    add(b, 0, 8, 24, 103, (t) => tower(t, -1));
    add(b, 88, 8, 24, 103, (t) => tower(t, 1));
    add(b, 6, 3, 12, 9, (t) => t.stamp(0, 0, SHOE, { o: P.pink, W: P.pinkP, d: P.berry }), { shadow: [1, 1] });
    const sign = board(b, { face: P.plum1, frame: M.mauve, ink: P.pinkP, style: "neon", light: "pink" });
    door(b, { w: 28, kind: "double", glass: "round", m: M.berry, frame: M.violet, light: "pink", peek: floorLit });
    for (const n of [0, 1]) dancer(b, 45 + n * 14, 82, n); // in front of the sky in the glass, which would cross out anybody this small
    mat(b, { w: 34, m: M.berry });
    ropes(b, [22, 36], 110, { h: 16 });
    ropes(b, [76, 90], 110, { h: 16 });
    // what the ball does to its own house at night
    for (const [x, y, r, light] of [[17, 20, 5, "pink"], [4, 34, 4, "violet"], [5, 78, 4, "amber"], [19, 103, 5, "pink"], [30, 88, 5, "violet"], [80, 80, 5, "cyan"], [93, 99, 5, "amber"], [108, 84, 4, "pink"], [106, 30, 4, "amber"], [94, 19, 5, "violet"]])
      pool(b, x, y, r, r * 0.84, light);
    tufts(b, [5, 106]);
    return done(b, { sign, spill: LIGHT.pink.core });
  },
};
