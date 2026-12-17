/** The hall at the end of the pier, the sea all round it: a dome, a wheel, a slide, and a bulb on every edge. */
import { icos, isin } from "../pix.mjs";
import { LIGHT, P } from "../palette.mjs";
import { M, ROOMS, add, awning, ball, block, board, both, bulb, bulbs, curve, done, door, flag, lathe, later, lip, litBy, model, pane, plot, ring, stripes, wall } from "./kit.mjs";

const { abs, floor, max, min, round, sqrt } = Math;
const around = (cx, cy, r, deg) => [cx + (r * icos(((deg % 360) + 360) % 360)) / 1024, cy + (r * isin(((deg % 360) + 360) % 360)) / 1024];

const ICING = { tones: [P.berry, P.pinkL, P.pinkP, P.white, P.white, P.white] };
const COPPER = { tones: [P.navy, P.sea1, P.sea2, P.sea3, P.sea4, P.white] };

/**
 * An onion dome with its foot on row `base`: `outline` gives its radius from the top down, [row, radius]. `ribs` are the
 * places across it (-1 to 1) where a cream rib runs from the crown to the foot.
 */
function onion(t, cx, base, outline, ribs, wide = 1) {
  const H = outline[outline.length - 1][0];
  const r = curve(outline);
  const R = max(...outline.map(([, a]) => a));
  return model(t, cx - R - 1, base - H - 1, R * 2 + 2, H + R * 0.4 + 2, (x, y) => {
    const v = y - (base - H);
    if (v < 0) return null;
    const q = min(v, H);
    const rr = max(0.6, r(q));
    const d = (x - cx) / rr;
    if (abs(d) > 1 || v > H + rr * 0.26 * sqrt(1 - d * d)) return null;
    const s = (r(min(H, q + 1)) - r(max(0, q - 1))) / 2;
    const c = 1 / sqrt(1 + s * s);
    return [d * c * 0.96, -s * c * 0.75, d, q];
  }, (d, q) => (ribs.some((k) => abs(d - k) * r(q) < wide && r(q) > 2.5) ? M.cream : COPPER));
}
const RIBS = [-0.97, -0.64, -0.23, 0.23, 0.64, 0.97];
const BIG = [[0, 0.7], [4, 1.6], [8, 4], [13, 11], [19, 20], [26, 27], [33, 30], [39, 29], [44, 25.5], [46, 24.5]];
const SMALL = [[0, 0.5], [3, 1.2], [6, 3.6], [10, 8], [14, 10], [18, 9.8], [21, 8.2]];

/** Two by two on the wheel, 11 by 8: some get on, some do not. */
const BUCKET = ["ccccccccccc", "ddddddddddd", ".ddCCCCCdd.", "..CCCCCCC.."];
const TALK = [".hhh...ggg.", ".hhs...tgg.", ".hss...ttg.", ".aaaa.bbbb."];
const KISS = ["..hhh.ggg..", "..hhsttgg..", "..hssttgg..", "..aaaabbbb."];
const SULK = [".hhh...ggg.", ".shh...ggt.", ".ssh...gtt.", ".aaa...bbb."];
/** Who is in it, what they sit in, and hair, skin and coat of each. */
const RIDES = [
  [TALK, M.yellow, P.s1, P.s5, P.blue, P.terra2, P.s7, P.pink],
  [TALK, M.aqua, P.honey, P.s7, P.berry, P.s0, P.s3, P.yellow],
  [KISS, M.pink, P.s0, P.s4, P.yellow, P.s1, P.s7, P.blue],
  [SULK, M.cream, P.terra2, P.s7, P.sea2, P.plum1, P.s5, P.berry],
  [TALK, M.orange, P.s1, P.s7, P.violet, P.honey, P.s5, P.cream],
  [KISS, M.mint, P.plum2, P.s5, P.berry, P.honey, P.s7, P.violet],
  [TALK, M.berry, P.s0, P.s3, P.sea3, P.s2, P.s7, P.yellow],
  [TALK, M.lilac, P.s1, P.s5, P.yellow, P.s0, P.s4, P.berry],
];

/** The wheel: (cx, cy) its hub, R its rim. */
function wheel(t, cx, cy, R) {
  model(t, cx - R - 1, cy - R - 1, R * 2 + 2, R * 2 + 2, (x, y) => {
    const [dx, dy] = [x - cx, y - cy];
    const d = sqrt(dx * dx + dy * dy);
    const k = (d - R + 1.5) / 1.6;
    return abs(k) > 1 ? null : [(dx / d) * k, (dy / d) * k, 0, 0];
  }, M.pink);
  ball(t, cx, cy, 3.2, M.gold);
  later(t, (s, ox, oy) => {
    const line = (x0, y0, x1, y1, c) => {
      const n = max(abs(x1 - x0), abs(y1 - y0)) * 1.2;
      for (let k = 0; k <= n; k++) {
        const [x, y] = [floor(x0 + ((x1 - x0) * k) / n) + ox, floor(y0 + ((y1 - y0) * k) / n) + oy];
        if (!s.day.get(x, y)) s.day.set(x, y, c);
      }
    };
    for (let a = 0; a < 360; a += 30) line(cx, cy, ...around(cx, cy, R, a), P.cream);
    for (let a = 0; a < 360; a += 30) line(...around(cx, cy, R * 0.55, a), ...around(cx, cy, R * 0.55, a + 30), P.pinkP);
  });
  bulbs(t, ring(cx, cy, R - 1.5), { every: 7, lights: ["amber", "pink"], closed: true, reach: 3 });
  RIDES.forEach(([who, m, h, sk, a, g, t2, c], n) => {
    const [x, y] = around(cx, cy, R, n * 45 + 22);
    const C = m.tones;
    add(t, round(x) - 5, round(y) - 5, 11, 8, (s) => s.stamp(0, 0, [...who, ...BUCKET], { c: C[3], d: C[2], C: C[1], h, s: sk, a, g, t: t2, b: c }), { shadow: null });
  });
}

/** The helter-skelter: a striped tower from row `top` down to `base`, and a slide three times round it. */
function helter(t, cx, top, base) {
  const r = (y) => 8 + ((y - top) / (base - top)) * 7;
  const turns = 3;
  const pitch = (base - top - 8) / turns;
  const at = (deg) => {
    const y = top + 6 + (pitch * deg) / 360;
    const R = r(y) + 3.5;
    return [cx - (R * icos(deg % 360)) / 1024, y + (R * 0.3 * isin(deg % 360)) / 1024];
  };
  const chute = (s, from, to) => {
    for (let deg = from; deg <= to; deg += 2) {
      const [x, y] = at(deg);
      const left = deg % 180 < 90;
      for (const [k, c] of [[-3, P.sand3], [-2, left ? P.yellow : P.honey], [-1, left ? P.yellow : P.honey], [0, left ? P.honey : P.s3], [1, P.sand3], [2, P.honey]]) s.set(x, y + k, c);
    }
  };
  for (let n = 0; n < turns; n++) chute(t, n * 360 + 180, n * 360 + 360);
  model(t, cx - 16, top, 32, base - top + 5, (x, y) => {
    const rr = r(y);
    const d = (x - cx) / rr;
    return abs(d) > 1 || y < top || y > base + rr * 0.26 * sqrt(1 - d * d) ? null : [d * 0.95, 0, d, y];
  }, (d) => (abs(d) < 0.22 || (abs(d) > 0.62 && abs(d) < 0.9) ? M.pink : M.cream), { bounce: false });
  for (let n = 0; n < turns; n++) {
    for (let deg = n * 360; deg <= n * 360 + 180; deg += 2) {
      const [x, y] = at(deg);
      for (let k = 3; k < 6; k++) if (t.solid(x, y + k) && abs(x - cx) < r(y + k) - 0.5) t.day.set(x, y + k, abs((x - cx) / r(y)) < 0.22 ? P.berry : P.stone2);
    }
    chute(t, n * 360, n * 360 + 180);
    const rail = [];
    for (let deg = n * 360 + 12; deg <= n * 360 + 168; deg += 12) rail.push([at(deg)[0], at(deg)[1] + 2]);
    bulbs(t, rail, { every: 6, lights: ["pink"], reach: 3 });
  }
}

/** Halfway down, 15 by 12. */
const WHEE = [
  "ss.........ss..",
  "ss.........ss..",
  ".ss.hhhhh.ss...",
  ".cc.hhhhhhcc...",
  "..cchssshcc....",
  "...chkskhc.....",
  "...cssssscc....",
  "...ccsmmcc.....",
  "....cccccc.....",
  "....ccccccbbb..",
  "..mmcccccbbbbkk",
  "..mmmmmmmmmmmkk",
];

/** Spun sugar: a cloud of round lumps, [x, y, r], white where the sun is and pink where it is not; `fold` is the lump that shows inside it. */
function floss(t, list, fold) {
  const within = (x, y, [a, b, r]) => (x - a) * (x - a) + (y - b) * (y - b) < r * r;
  const is = (x, y) => list.some((one) => within(x, y, one));
  for (let y = 0; y < t.h; y++)
    for (let x = 0; x < t.w; x++) {
      const [px, py] = [x + 0.5, y + 0.5];
      if (!is(px, py)) continue;
      const crease = within(px, py, fold) && !within(px + 0.8, py + 0.8, fold) && px + py > fold[0] + fold[1] + 1;
      const sunny = !is(px - 2.2, py - 2.2) && is(px - 0.9, py - 1) && px + py < 19;
      const c = !is(px + 0.8, py + 1.4) ? P.pink : !is(px + 2, py + 3) || crease ? P.pinkL : sunny ? P.white : P.pinkP;
      t.set(x, y, c).glow(x, y, c); // right under the lamp it stays pink
    }
}
/** Paper cap, striped apron, a long arm. */
const SELLER = [
  ".wwwww..........",
  "wwwwwww.........",
  "pppppppp........",
  "hffffff.........",
  "hfkffkf.........",
  ".ffffff.........",
  "..fmmf..........",
  ".aawaaa.........",
  "aaawaaaaa.......",
  "aaawaa.aaaa.....",
  "aaawaa...aaaff..",
  "aaawaa.....afff.",
  "aaawaa......ff..",
];
const CONE = ["wwwwwww", "wppwwps", ".wppws.", ".wwpps.", "..wwp..", "..wws..", "..pws..", "...s...", "...s..."];
/** The hatch, 30 by 35: the portions are generous. */
function hatch(t) {
  pane(t, {
    x: 1, y: 7, w: 28, h: 19, frame: M.cream, glare: false, sill: null,
    inside: (s) => {
      both(s, 0, 0, s.w, s.h, [P.plum1, LIGHT.window.core]);
      both(s, 0, s.h - 5, s.w, 5, [P.plum2, litBy(P.s4, "window", 1)]);
      const own = (c) => [c, litBy(c, "window", 0)];
      s.stamp(0, 2, SELLER, { w: own(P.white), p: own(P.pink), h: own(P.s1), f: own(P.s5), k: own(P.ink), m: own(P.wine), a: [P.sea2, P.sea2] });
    },
  });
  block(t, 0, 25, 30, 3, 8, (u, v) => (v < 0 || floor(u / 5) % 2 ? M.cream : M.pink), { lid: M.cream });
  awning(t, { x: 2, y: 0, w: 26, h: 9, a: M.aqua, b: M.cream, lobe: 6.5, drop: 3, flare: 1, light: "window" });
  const paper = (c) => [c, litBy(c, "window", 1)];
  add(t, 15, 17, 9, 10, (s) => s.stamp(1, 0, CONE, { w: paper(P.white), p: paper(P.pink), s: paper(P.stone2) }), { shadow: null });
  const puffs = [[10.4, 4.8, 4], [5, 6.8, 3.4], [15.6, 7.6, 3.4], [4.4, 11.6, 3.6], [15.2, 12.6, 3.4], [9.8, 13, 3.8], [10, 9, 4.4]];
  add(t, 10, 3, 20, 18, (s) => floss(s, puffs, puffs[0]), { shadow: [0, 1] });
}

export const BUILDINGS = {
  /** A bulb on every edge. */
  pier_at_night() {
    const b = plot(9, 5, { rise: 72 });
    add(b, 0, 0, 144, 110, (s) => wheel(s, 30, 43, 24), { shadow: null });
    add(b, 0, 0, 144, 110, (s) => {
      helter(s, 116, 25, 92);
      lathe(s, 116, 10, [[0, 0.8], [5, 4], [12, 11], [15, 11.5]], (u) => (floor(u / 5) % 2 ? M.cream : M.pink));
      bulbs(s, ring(116, 24.5, 11, 3, 10, 170), { every: 6, lights: ["amber"], reach: 3 });
      flag(s, 115, 11, { h: 7, w: 9, tall: 5, m: M.aqua });
      add(s, 109, 45, 15, 13, (q) => q.stamp(0, 0, WHEE, { s: P.s7, h: P.s1, k: P.ink, m: P.berry, c: P.sea2, b: P.blue }), { shadow: null });
    }, { shadow: null });
    // the dome on its drum
    add(b, 36, 0, 72, 92, (s) => {
      lathe(s, 36, 60, [[0, 25], [20, 25]], M.cream, { cap: false });
      for (const [dx, w] of [[-20.5, 3], [-11, 5], [0, 5], [11, 5], [20.5, 3]]) {
        const y = 62 + round(6 * sqrt(1 - (dx * dx) / 676));
        for (let j = 0; j < 9; j++)
          for (let i = 0; i < w; i++) {
            if (j === 0 && (i === 0 || i === w - 1)) continue;
            const x = round(36 + dx - w / 2) + i;
            s.set(x, y + j, i === 0 || j < 2 ? P.sea1 : P.sea2).beam(x, y + j, j < 4 ? LIGHT.window.hot : LIGHT.window.core, "window", 2);
          }
      }
      onion(s, 36, 59, BIG, RIBS);
      const hem = (x) => 58 + 7 * sqrt(max(0, 1 - ((x - 36) / 27) * ((x - 36) / 27)));
      lip(s, 9, 54, hem, 4, M.pink);
      ball(s, 36, 13, 2.4, M.gold);
      flag(s, 35, 12, { h: 8, w: 12, tall: 7, m: M.pink });
      const r = curve(BIG);
      for (const k of [-0.95, 0.95]) bulbs(s, [8, 10, 12, 14, 16, 18, 23, 28, 33, 38, 43].map((q) => [36 + k * r(q), 13 + q]), { every: 7, reach: 3 });
      bulbs(s, Array.from({ length: 10 }, (_, i) => [11 + i * 5.6, hem(11 + i * 5.6) + 2]), { every: 6, reach: 3 });
    }, { shadow: null });
    wall(b, { x: 10, y: 88, w: 124, m: stripes(M.cream, ICING, 8), round: 8, plinth: M.timber });
    awning(b, { x: 26, y: 74, w: 92, h: 18, lobe: 11, drop: 5, flare: 16, a: M.pink, b: M.cream, shadow: 4 });
    for (let k = 0; k <= 8; k++) bulb(b, 10.5 + k * 15.5, 88, "amber", { reach: 3 });
    for (const x of [13, 131]) {
      lathe(b, x, 88, [[0, 9], [62, 9.5]], (u, v) => (floor((v + u * 0.5) / 8) % 2 ? ICING : M.cream), { cap: false });
      onion(b, x, 87, SMALL, [-0.8, -0.28, 0.28, 0.8], 0.6);
      lip(b, x - 9, 18, (px) => 87 + 2.6 * sqrt(max(0, 1 - ((px - x) / 9) * ((px - x) / 9))), 3, M.pink);
      ball(b, x, 66, 1.8, M.gold, { shine: false });
      bulbs(b, [[x - 7, 90], [x, 91], [x + 7, 90]], { every: 7, reach: 3 });
    }
    const sign = board(b, { face: P.cream, frame: M.aqua, ink: P.berry, style: "marquee", lights: ["cyan", "pink"] });
    door(b, { w: 28, h: 35, kind: "double", glass: "arch", arch: true, m: M.aqua, peek: (s) => s.stamp(2, 3, [".pp.", "pwpp", "pppp", ".pp.", "..k.", ".k..", ".k..", "..k.", "..k."], { p: [P.pink, P.berry], w: [P.white, P.pink], k: [P.cream, P.s3] }) });
    pane(b, { x: 25, y: 117, w: 27, h: 29, shape: "arch", frame: M.pink, inside: ROOMS.dance() });
    add(b, 91, 115, 30, 35, hatch, { shadow: [1, 1] });
    return done(b, { sign, spill: "#ffcf9a" });
  },
};
