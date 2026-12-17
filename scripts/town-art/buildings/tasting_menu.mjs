/** The tasting menu: a restaurant the size of a pantry under a silver lid the size of a bus. It serves one pea. */
import { icos, isin } from "../pix.mjs";
import { LIGHT, P } from "../palette.mjs";
import { M, add, ball, board, both, bush, darker, done, door, lathe, later, litBy, pane, plot, spline, tonesOf, under, wall } from "./kit.mjs";

const { abs, floor, max, min, sqrt } = Math;

// ---------------------------------------------------------------------------------------------------------------------
// The lid, the plate and what is on it
// ---------------------------------------------------------------------------------------------------------------------

// The lid measured on itself: `R` from its middle to its rim, `H` tall, its rim an ellipse `flat` high. It leans on the
// left end of its rim, (px, py) in the picture, and somebody has lifted the other end by `tilt` degrees.
const LID = { px: 8, py: 42.5, R: 31, H: 27, flat: 9, tilt: 11 };
const [COS, SIN] = [icos(LID.tilt) / 1024, isin(LID.tilt) / 1024];
/** A place in the picture as the lid sees it: along its rim from the left end, and up. */
const own = (x, y) => [(x - LID.px) * COS - (y - LID.py) * SIN, -(x - LID.px) * SIN - (y - LID.py) * COS];
/** And back. */
const out = (a, b) => [LID.px + a * COS - b * SIN, LID.py - a * SIN - b * COS];

/** What polished silver shows where it faces (nx, ny up, nz): not a colour of its own but the sky's and the street's. */
function mirrored(nx, ny, nz) {
  const [rx, ry, rz] = [2 * nz * nx, 2 * nz * ny, 2 * nz * nz - 1];
  const high = 0.94 * ry + 0.34 * rz; // how far above the horizon it looks
  const sun = rx * -0.5 + ry * 0.62 + rz * 0.604;
  if (high > 0.08) {
    const low = high < 0.5;
    if (sun > 0.95) return P.white;
    return sun > 0.5 ? (low ? P.white : P.lilacP) : sun > 0.05 ? (low ? P.lilacP : P.slate4) : low ? P.slate4 : P.slate3;
  }
  return high > -0.06 ? P.slate2 : high > -0.3 ? P.slate3 : P.slate4;
}
// The houses across the lane, as the silver has them: [left, wide, walls, its lit window].
const ACROSS = [[13, 6, 2, 2], [20, 7, 3, 4], [28, 6, 1, 2], [35, 5, 1, 2]];

/** The lid itself: straight sides, full shoulders, a gold line and a rolled lip. */
function lid(t) {
  const { R, H, flat } = LID;
  const fat = (k) => k * k * sqrt(sqrt(abs(k))); // a little squarer than a ball
  const ground = [];
  for (let y = 0; y < t.h; y++)
    for (let x = 0; x < t.w; x++) {
      const [a, b] = own(x + 0.5, y + 0.5);
      const u = (a - R) / R;
      const bulge = flat * sqrt(max(0, 1 - u * u));
      if (b >= 0 ? fat(u) + fat(b / H) > 1 : abs(u) > 1 || -b > bulge) continue;
      const v = b >= 0 ? b / H : b / R;
      let [nx, ny] = [u * sqrt(sqrt(abs(u))), b >= 0 ? v * sqrt(sqrt(v)) : v];
      const long = sqrt(nx * nx + ny * ny);
      if (long > 1) [nx, ny] = [nx / long, ny / long];
      const up = b + bulge; // rows above its front edge
      if (up > 7) {
        const c = mirrored(nx * COS - ny * SIN, nx * SIN + ny * COS, sqrt(max(0, 1 - nx * nx - ny * ny)));
        ground[x] = c === P.slate2 && y > 24 ? min(y, ground[x] ?? y) : ground[x] < y && y > 24 && t.get(x, ground[x]) === P.slate2 ? ground[x] : y + 1;
        t.set(x, y, c);
      } else t.set(x, y, up > 5.6 ? (u < 0.1 ? P.yellow : P.honey) : up > 4.4 ? P.s3 : up > 3 ? (u < 0.25 ? P.white : P.slate4) : up > 1.4 ? (u < 0.5 ? P.slate4 : P.slate3) : P.slate2);
      // the light from the plate catches the underside of the lip, more the wider the crack
      if (up <= 3 && u > -0.7) t.glow(x, y, litBy(up > 1.4 ? P.slate4 : P.slate3, "amber", up > 1.4 ? (u > 0.3 ? 2 : 3) : u > 0 ? 1 : 2));
    }
  for (const [x0, w, tall, lit] of ACROSS)
    for (let i = 0; i < w; i++) {
      const foot = ground[x0 + i];
      const h = tall + floor(w / 2 + 0.5 - abs(i + 0.5 - w / 2));
      for (let j = 1; j <= h; j++) t.set(x0 + i, foot - j, P.slate3);
      if (i === lit) t.set(x0 + i, foot - 1, P.slate2).glow(x0 + i, foot - 1, LIGHT.window.core);
    }
}

/** The plate, and the light that comes out from under the lid. */
function plate(t) {
  const [cx, cy, rx, ry] = [40, 43, 37.5, 11];
  lathe(t, cx, cy, [[0, rx - 0.5], [2, rx], [5, rx - 2], [7, rx - 6]], (u, v) => (v < 2.5 ? M.gold : M.cream), { tilt: ry / rx });
  for (let y = 24; y < 58; y++)
    for (let x = 1; x < 79; x++) {
      const dx = (x + 0.5 - cx) / (rx - 2.5);
      const dy = (y + 0.5 - cy) / (ry - 1.6);
      if (dx * dx + dy * dy > 1) continue;
      const ex = (x + 0.5 - LID.px - LID.R) / LID.R;
      const ey = (y + 0.5 - LID.py - 1) / LID.flat;
      const q = ex * ex + ey * ey; // 1 where the lid would close
      const k = min(3, (q < 0.8 ? 0 : q < 1.02 ? 1 : q < 1.3 ? 2 : 3) + (x < 26 ? 1 : 0));
      t.set(x, y, [P.white, P.sand3, P.yellow, P.cream][k]);
      const [a, b] = own(x + 0.5, y + 0.5);
      const hidden = b > -LID.flat * sqrt(max(0, 1 - ((a - LID.R) / LID.R) * ((a - LID.R) / LID.R))) && a < LID.R * 2;
      if (k < 3 && !hidden) t.beam(x, y, [P.white, LIGHT.amber.hot, LIGHT.amber.core][k], "amber", k === 2 || dx * dx + dy * dy > 0.8 ? 5 : 0);
    }
  // the whole first course
  t.stamp(56, 42, [".gg..", "gLgg.", "gggg.", ".ggd."], { g: [P.leaf3, P.leaf3], L: [P.leaf4, P.white], d: [P.leaf2, P.leaf2] });
}

/** Steam: a fat ribbon along a path, thick in its middle, with no outline. Its foot is lit by what it comes out of. */
function steam(t, path, wide) {
  const line = spline(path);
  return later(t, (s, dx, dy) => {
    const xs = line.map(([x]) => x);
    const ys = line.map(([, y]) => y);
    for (let y = floor(min(...ys) - wide); y <= max(...ys) + wide; y++)
      for (let x = floor(min(...xs) - wide); x <= max(...xs) + wide; x++) {
        let best = null;
        line.forEach(([px, py], i) => {
          const k = i / (line.length - 1);
          const r = wide * (k < 0.35 ? 0.45 + (k / 0.35) * 0.55 : 1 - ((k - 0.35) / 0.65) * 0.75);
          const [ex, ey] = [x + 0.5 - px, y + 0.5 - py];
          const d = sqrt(ex * ex + ey * ey) / r;
          if (d <= 1 && (!best || d < best[0])) best = [d, (ex + ey * 0.6) / r, k];
        });
        if (!best) continue;
        const c = best[1] > 0.42 ? P.lilacP : P.white;
        s.day.set(x + dx, y + dy, c);
        s.lit.clear(x + dx, y + dy);
        if (best[2] < 0.5) s.glow(x + dx, y + dy, litBy(c, "amber", best[2] < 0.16 ? 0 : best[2] < 0.3 ? 1 : best[2] < 0.42 ? 2 : 3));
      }
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// The front
// ---------------------------------------------------------------------------------------------------------------------

/** Behind each tall window: a marble stand, a plate, a lamp of its own, and the pea. */
function course(s) {
  both(s, 0, 0, s.w, s.h, [P.plum2, "#754332"]);
  const c = s.w >> 1;
  for (let y = 0; y < 13; y++) for (let x = 0; x < s.w; x++) if (abs(x + 0.5 - c) <= 1.5 + y * 0.25) both(s, x, y, 1, 1, [P.plum3, LIGHT.amber.core]);
  both(s, c - 2, 0, 4, 1, [P.honey, P.honey]);
  both(s, 0, 12, s.w, 1, [P.white, P.white]);
  both(s, 1, 13, s.w - 2, 1, [P.slate3, P.sand2]);
  both(s, c - 2, 14, 4, s.h - 14, [P.stone3, P.sand3]);
  both(s, c + 1, 14, 1, s.h - 14, [P.stone1, P.sand1]);
  both(s, c - 3, 14, 6, 1, [P.cream, P.white]);
  both(s, c - 3, s.h - 2, 6, 2, [P.stone2, P.sand2]);
  s.stamp(c - 2, 8, [".gg.", "gLgg", "gggd", ".gd."], { g: [P.leaf3, P.leaf3], L: [P.leaf4, P.white], d: [P.leaf2, P.leaf2] });
}

/** A bay tree clipped into two balls, in a white pot with a gold lip. */
function bayTree(t, cx, base) {
  const wood = tonesOf(M.timber);
  t.vline(cx - 1, base - 18, 13, wood[3]).vline(cx, base - 18, 13, wood[1]);
  lathe(t, cx, base - 7, [[0, 3.6], [2, 3.4], [2.2, 3], [6, 2.4]], (u, v) => (v < 2 ? M.gold : M.cream));
  bush(t, cx, base - 14, 4.4, 4.2, { m: M.leaf });
  bush(t, cx, base - 23, 3.2, 3.2, { m: M.leaf, salt: 3 });
}

/** The menu, on its brass stand. All of it. */
const menu = (t, x, y, base) =>
  add(t, x, y, 10, base - y + 1, (s) => {
    const g = tonesOf(M.gold);
    s.vline(4, 12, s.h - 14, g[4]).vline(5, 12, s.h - 14, g[2]);
    s.hline(2, s.h - 2, 6, g[4]).hline(1, s.h - 1, 8, g[3]);
    s.rect(0, 0, 10, 12, g[3]).hline(0, 0, 10, g[4]).vline(9, 1, 11, g[2]).hline(0, 11, 10, g[1]);
    s.rect(1, 1, 8, 10, P.white).hline(2, 4, 5, P.plum1);
  });

/** The head waiter, through the glass of the door, looking at what you have on. */
const waiter = (s) =>
  s.stamp(1, 2, [
    "...hhh....",
    "..hhhhss.n",
    "..hhhsksn.",
    "..hhssssn.",
    "...ssshh..",
    "...sss....",
    "..wwwbb...",
    ".jjjwwjj..",
    "jjjjwwjjj.",
    "jjjjwwjjj.",
    "jjjjjjjjj.",
  ], Object.fromEntries(Object.entries({ h: P.plum1, s: P.s7, n: P.s7, k: P.s3, w: P.white, b: P.pink, j: P.plum2 }).map(([k, c]) => [k, [c, "#421223"]])));

/** The doormat, rolled out as far as the money went. */
function carpet(t, cx, y, base) {
  for (let j = y; j < base - 3; j++) t.hline(cx - 8, j, 16, P.berry).set(cx - 8, j, P.yellow).set(cx + 7, j, P.honey);
  add(t, cx - 12, base - 3, 24, 4, (s) => {
    for (let j = 0; j < 4; j++) s.hline(0, j, 24, [P.pinkL, P.pink, P.pink, P.pink][j]);
    for (const x of [2, 20]) s.vline(x, 0, 4, P.yellow).vline(x + 1, 0, 4, P.yellow);
    for (const x of [0, 23]) s.vline(x, 1, 2, P.wine);
  }, { shadow: null });
}

export const BUILDINGS = {
  tasting_menu() {
    const b = plot(5, 4, { rise: 48 });
    wall(b, { x: 9, y: 52, m: darker(M.cream, -1), bands: [[5, 2, M.gold]] });
    under(b, 9, 62, 56);
    add(b, 0, 0, 80, 60, plate, { shadow: null });
    add(b, 0, 0, 80, 60, (t) => {
      lid(t);
      const [hx, hy] = out(LID.R, LID.H);
      lathe(t, hx + 1, hy - 1.5, [[0, 2], [2, 3], [4, 6]], M.gold);
      ball(t, hx, hy - 4.5, 3.6, M.gold);
      for (const [x, y, w] of [[25, 21, 5], [23, 22, 8], [23, 23, 7]]) for (let i = 0; i < w; i++) t.glow(x + i, y, P.lilacP); // the moon, where the sun was
      for (const [x, y] of [[26, 22], [27, 22], [25, 22]]) t.glow(x, y, P.white);
    }, { shadow: null });
    steam(b, [[70, 36], [73.5, 30], [69, 23], [71, 16], [75.5, 11], [73, 5], [69, 7]], 3.4);
    const sign = board(b, { y: 58, face: P.cream, frame: M.gold, ink: P.plum1, rim: 2 });
    door(b, { base: 106, h: 34, w: 18, rim: 2, arch: true, m: M.berry, frame: M.gold, glass: "arch", peek: waiter });
    for (const x of [13, 56]) pane(b, { x, y: 75, w: 11, h: 28, shape: "arch", thick: 1, frame: M.gold, sill: M.gold, light: "amber", inside: course });
    menu(b, 51, 89, 109);
    carpet(b, 40, 105, 110);
    bayTree(b, 5, 110);
    bayTree(b, 75, 110);
    return done(b, { sign });
  },
};
