/** The bowling alley: its roof is a lane, and league night never stops on it. */
import { LIGHT, P } from "../palette.mjs";
import { icos, isin } from "../pix.mjs";
import {
  M, add, ball, board, both, bunting, clay, curve, done, door, flat, gloss, grained, model, neon, pane, plot, star, tonesOf, tufts, under, wall,
} from "./kit.mjs";

const { abs, floor, max, min, sqrt } = Math;

/** A pin from its foot up: how thick it is at each height, for one that is 44 tall. */
const PIN = curve([[0, 4.6], [1.5, 5.4], [6, 7.2], [13, 8.6], [19, 7.6], [25, 4.8], [30, 3.6], [33, 3.8], [38, 5.1], [41.5, 4.5], [43.2, 2.8], [44, 0.6]]);
const TALL = 44;
/**
 * A bowling pin standing on (fx, fy), or on its way down: `deg` is how far it leans, to the right if it is more than 0.
 * We look down at it a little, so its two red bands sag; at night they are neon.
 */
function pin(t, fx, fy, { deg = 0, size = 0.9 } = {}) {
  const [ux, uy] = [isin(deg) / 1024, -icos(deg) / 1024]; // from its foot to its head
  const reach = floor(TALL * size) + 8;
  const tubes = [];
  add(t, fx - reach, fy - reach, reach * 2, reach + 12, (s) => {
    model(s, 0, 0, reach * 2 - 1, reach + 11, (px, py) => {
      const [dx, dy] = [px - reach, py - reach];
      let a = (dx * ux + dy * uy) / size;
      const c = (dx * -uy + dy * ux) / size; // across it, to its own right
      const foot = 1 - (c / PIN(0)) * (c / PIN(0));
      if (a > TALL || (a < 0 && (foot < 0 || a < -PIN(0) * 0.3 * sqrt(foot)))) return null;
      a = max(0, a);
      const r = PIN(a);
      if (c * c > r * r) return null;
      const slope = (PIN(min(TALL, a + 0.8)) - PIN(max(0, a - 0.8))) / (min(TALL, a + 0.8) - max(0, a - 0.8));
      const n = 1 / sqrt(1 + slope * slope);
      const [side, up] = [(c / r) * n, -slope * n];
      const v = a + r * 0.3 * sqrt(max(0, 1 - (c / r) * (c / r)));
      const band = (v > 29.3 && v < 32) || (v > 34 && v < 36.7);
      if (band) tubes.push([floor(px), floor(py), c / r]);
      return [side * -uy + up * ux, side * ux + up * uy, band ? 1 : 0, v];
    }, (band) => (band ? M.pink : M.cream));
    for (const [x, y, c] of tubes) s.beam(x, y, c > -0.6 && c < 0.2 ? LIGHT.pink.hot : LIGHT.pink.core, "pink", 4);
  }, { shadow: [2, 1] });
}
/** The ball: marbled, three holes, and as glossy as they come. */
function strike(t, cx, cy, r) {
  add(t, cx - r - 1, cy - r - 1, r * 2 + 3, r * 2 + 3, (s) => {
    const c = r + 1;
    ball(s, c, c, r, (u, v) => {
      const d = sqrt((u + 22) * (u + 22) + (v - 14) * (v - 14));
      return d > 17 && d < 22 + u * 0.12 ? M.pink : M.violet;
    }, { shine: false });
    for (const [x, y] of [[c + 3, c - 5], [c + 8, c - 3], [c + 4, c + 2]]) s.rect(x, y, 3, 3, P.plum1).hline(x, y + 3, 3, P.lilac).vline(x + 3, y + 1, 2, P.lilac);
    gloss(s, c, c, r, r, P.white);
  }, { shadow: [2, 1] });
}
/** Where they met, in yellow tin with a tube round it. */
function bang(t, cx, cy, r) {
  const points = Array.from({ length: 20 }, (_, i) => {
    const k = i % 2 ? r * 0.6 : r - (i % 4 ? 2 : 0);
    return [cx + (k * isin(i * 18)) / 1024, cy - (k * icos(i * 18)) / 1024];
  });
  add(t, cx - r - 2, cy - r - 2, r * 2 + 5, r * 2 + 5, (s) => {
    const own = points.map(([x, y]) => [x - cx + r + 2, y - cy + r + 2]);
    clay(s, 0, 0, (x, y) => {
      let hit = false;
      for (let i = 0, j = own.length - 1; i < own.length; j = i++) {
        const [[ax, ay], [bx, by]] = [own[i], own[j]];
        if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) hit = !hit;
      }
      return hit;
    }, M.yellow, { puff: 2, w: r * 2 + 5, h: r * 2 + 5 });
    neon(s, own.map(([x, y]) => [r + 2 + (x - r - 2) * 0.82, r + 2 + (y - r - 2) * 0.82]), "amber", { closed: true, reach: 5, day: [P.pink, P.pinkL] });
  }, { shadow: null });
}
/** The lanes: they run along the foot of the front from both ends, and up to the door. `u, v` from the middle of it. */
const LANE = [M.cream, M.berry, M.berry, M.cream, M.berry, M.berry, M.cream];
const lanes = (m, mid, low, at, turn) => (u, v) => {
  const s = abs(u - mid);
  const [cx, cy] = [at + turn, low - turn];
  const d = v < cy ? at - s : s > cx ? v - low : sqrt((s - cx) * (s - cx) + (v - cy) * (v - cy)) - turn;
  return LANE[floor(d + 3.5)] ?? m;
};
/** A rack of balls, two rows of three. */
const RACK = (s) => {
  both(s, 0, 0, s.w, s.h, [P.navy, LIGHT.window.core]);
  [[M.pink, M.gold, M.aqua], [M.green, M.violet, M.orange]].forEach((row, j) => row.forEach((m, i) => {
    const C = tonesOf(m);
    s.stamp(i * 7, j * 9, [".bbbb.", "bwwbba", "bwbbba", "bbbbaa", "bbbaaa", ".aaaa."], { w: [C[5], C[5]], b: [C[2], C[3]], a: [C[1], C[2]] });
    both(s, 0, j * 9 + 6, s.w, 1, [P.slate3, P.s2]);
  }));
};
/** Shoes for hire, the league's pennants, and the cup they are all here for. */
const SHOES = (s) => {
  both(s, 0, 0, s.w, s.h, [P.navy, LIGHT.window.core]);
  bunting(s, 0, 0, s.w - 1, 0, { sag: 1, size: 4, gap: 1, mats: [M.pink, M.yellow, M.aqua] });
  const shoe = (x, y, m) => {
    const C = tonesOf(m);
    s.stamp(x, y, [".....rr..", "...ccrrr.", "rrccccrrr", "rrrccccrr", "wwwwwwwww"], { r: [C[2], C[2]], c: [P.cream, P.white], w: [P.s4, P.s2] });
  };
  shoe(0, 5, M.pink);
  shoe(11, 5, M.sky);
  shoe(0, 12, M.gold);
  s.stamp(12, 11, ["yyyyyyy", "y.hyo.y", ".yhyoy.", "..hyo..", "...y...", "..ooo.."], { y: [P.yellow, P.yellow], h: [P.white, P.white], o: [P.honey, P.honey] });
  both(s, 0, 10, s.w, 1, [P.s4, P.s2]);
};

export const BUILDINGS = {
  bowling_alley() {
    const b = plot(7, 4, { rise: 48 });
    wall(b, { x: 5, y: 50, m: lanes(M.blue, 51, 52.5, 18.5, 9) });
    const roof = flat(b, { x: 1, y: 26, h: 29, rim: M.cream, deck: grained(M.sand, (u, v, k) => (floor(v) % 6 === 5 ? k - 1 : k)), lipH: 7, r: 6 });
    under(b, 4, 104, roof.eave);
    bang(b, 73, 20, 15);
    pin(b, 17, 42);
    pin(b, 39, 43, { deg: -10 });
    pin(b, 74, 41, { deg: -42 });
    strike(b, 91, 29, 16);
    neon(b, Array.from({ length: 36 }, (_, i) => [3 + i * 3, roof.eave(3 + i * 3 + 0.5) - 4]), "pink", { reach: 4 });
    const sign = board(b, { face: P.navy, frame: M.berry, ink: P.sand3, style: "neon", light: "amber" });
    door(b, { kind: "double", w: 22, h: 35, m: M.berry, frame: M.cream, glass: "tall" });
    pane(b, { x: 8, y: 77, w: 24, h: 21, inside: RACK });
    pane(b, { x: 80, y: 77, w: 24, h: 21, inside: SHOES });
    tufts(b, [7, 36, 77, 106], { bloom: M.pink });
    return done(b, { sign, spill: LIGHT.amber.core });
  },
};
