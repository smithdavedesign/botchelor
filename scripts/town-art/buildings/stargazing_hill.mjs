/** The observatory on the Heights: a white dome, a fat brass telescope, and what it is really pointed at. */
import { LIGHT, P } from "../palette.mjs";
import { icos, isin } from "../pix.mjs";
import { M, add, board, both, door, done, grained, lathe, model, mouth, pane, planks, plot, tonesOf, tufts, wall } from "./kit.mjs";

const { abs, floor, max, min, round, sqrt } = Math;
const mod = (a, n) => ((a % n) + n) % n;
/** Painted sky for the drum: the last of the evening along its foot, then a brass ring. */
const SKY = grained({ tones: [P.ink, P.navy, P.navy, P.blue, P.blueL, P.lilacP] }, (u, v, tone) => (v > 11.4 ? (tone < 2 ? P.s3 : tone < 3 ? P.honey : P.yellow) : v > 8 ? (tone < 2 ? P.navy : tone < 3 ? P.blue : P.blueL) : min(tone, 3)));

/** Where on a dome a place is: how far round from the middle of its slit (`across`), at which end of it (`ahead`), how high. (cx, base) is the middle of its foot, r its radius. */
function shell(cx, base, r, rise) {
  const [sin, cos] = [0.5, 0.866]; // the slit faces us and a little to the right
  return (x, y) => {
    const dx = (x - cx) / r;
    const dy = (y - base) / (y < base ? r * rise : r);
    const foot = sqrt(max(0, 1 - dx * dx)) * r * 0.34;
    if (abs(dx) > 1 || y > base + foot || (y < base && dx * dx + dy * dy > 1)) return null;
    const dz = sqrt(max(0, 1 - dx * dx - min(1, dy * dy)));
    const front = dz * 0.94 + dy * 0.34;
    return { dx, dy, high: -dy * 0.94 + dz * 0.34, across: dx * cos - front * sin, ahead: dx * sin + front * cos };
  };
}
/** A white dome, its slit open from its foot to over its top, `half` its radius wide, with brass rails and the shutters slid back. `seams` are the joints of its plates: [degrees round from the front, from how high, to how high]. */
function greatDome(t, cx, base, r, { rise = 0.88, half = 0.25, seams = [] } = {}) {
  const place = shell(cx, base, r, rise);
  model(t, cx - r, base - r * rise, r * 2, r * rise + r * 0.34, (x, y) => {
    const p = place(x, y);
    return p && [p.dx, p.dy * 0.95];
  }, M.cream);
  const joint = (turned, up) => {
    const out = (r - 0.6) * (icos(up) / 1024);
    const [x, y] = [floor(cx + (out * isin(turned)) / 1024), floor(base + (out * 0.34 * icos(turned)) / 1024 - (r * rise * 0.94 * isin(up)) / 1024)];
    if (t.solid(x, y)) t.set(x, y, { [P.white]: P.stone3, [P.cream]: P.stone3, [P.stone3]: P.stone2, [P.stone2]: P.stone1 }[t.get(x, y)]);
  };
  for (const [a, b, up, to] of seams) for (let k = 0; k <= 160; k++) joint(round(a + ((b - a) * k) / 160), round(up + ((to - up) * k) / 160));
  for (let y = floor(base - r * rise); y < base + r * 0.4; y++)
    for (let x = floor(cx - r); x < cx + r; x++) {
      const p = place(x + 0.5, y + 0.5);
      if (!p || p.ahead < -0.45) continue;
      const k = abs(p.across);
      const left = p.across < -half * 0.5;
      if (k < half) t.set(x, y, left ? P.ink : P.navy).beam(x, y, left ? LIGHT.amber.core : p.high > 0.84 ? LIGHT.window.core : LIGHT.window.hot, "amber", 5, { soft: true });
      else if (k < half + 1.9 / r) t.set(x, y, p.across < 0 ? P.yellow : P.honey);
      else if (k < half * 1.95 && p.across < 0) t.set(x, y, t.get(x, y) === P.stone3 ? P.cream : t.get(x, y) === P.stone2 ? P.stone3 : P.white); // the shutter, slid back
      else if (k < half * 1.95 + 1.3 / r) t.set(x, y, P.stone2);
    }
  return place;
}

/**
 * A brass telescope looking up and to the right from (x0, y0): `parts` are [how far along it ends, radius], from the eye
 * to the glass, every other one a ring. `test(x, y)` says where it can be seen: the rest of it is still inside the dome.
 */
function telescope(t, x0, y0, parts, { test = () => true, glass = [] } = {}) {
  const C = tonesOf(M.gold);
  const open = 0.52; // how round its glass looks from here
  const [far, R] = parts[parts.length - 1];
  for (let y = 0; y < t.h; y++)
    for (let x = 0; x < t.w; x++) {
      if (!test(x, y)) continue;
      const [dx, dy] = [x + 0.5 - x0, y + 0.5 - y0];
      const s = (dx - dy) * 0.7071;
      const c = (dx + dy) * 0.7071;
      let tone = -1;
      let from = 0;
      parts.forEach(([to, r], i) => {
        const k = c / r;
        const arc = abs(k) < 1 ? open * r * sqrt(1 - k * k) : -1;
        if (arc >= 0 && s + arc >= from && s <= to + arc) {
          tone = k < -0.82 ? 2 : k < -0.6 ? 4 : k < -0.34 ? 5 : k < 0.02 ? 3 : k < 0.46 ? 2 : k < 0.8 ? 1 : 0;
          if (i % 2 && s + arc < from + 1.2) tone = max(0, tone - 2);
          if (parts[i + 1] && i % 2 === 0 && s + arc > to - 2) tone = max(0, tone - 1); // in the shade of the next ring
        }
        from = to;
      });
      const [a, b] = [(s - far) / (R * open), c / R];
      const d = a * a + b * b;
      if (d < 1 && d > 0.68) t.set(x, y, b < 0.2 ? P.sand3 : P.yellow);
      else if (d < 1) t.set(x, y, b < -0.35 ? P.blueL : P.blue).glow(x, y, b < -0.35 ? "#8c67a2" : "#594a9c");
      else if (tone >= 0) t.set(x, y, C[tone]);
    }
  if (glass.length) t.stamp(round(x0 + far * 0.7071 - glass[0].length / 2), round(y0 - far * 0.7071 - glass.length / 2), glass, { p: [P.pink, LIGHT.pink.core], w: [P.pinkP, LIGHT.pink.hot] });
}
/** What it is looking at. */
const HEART = [".pp.pp.", "pwppppp", "ppppppp", ".ppppp.", "..ppp..", "...p..."];
/** A flask of something hot. */
const FLASK = [".sss.", ".sss.", ".ddd.", "rrrrw", "rPrrw", "rPrrw", "yyyyw", "rPrr.", "rrrr.", "rrrr."];

/** A star for the drum, seven across, lit from behind at night. */
const STAR = ["...y...", "...y...", "yyyyyyy", ".yyyyy.", "..yyy..", ".yy.yy.", ".y...y."];

/** On the terrace in a folding chair, under a picnic blanket, snoring: the one who is supposed to be watching. 31 by 25. */
const WATCH = [
  "....wwww.......................",
  "....wwww.......................",
  "...tttttt......................",
  "..tTTttttt.....................",
  ".tTTtttttts....................",
  ".tTttttttts....................",
  ".WWWWWWWWWW....................",
  ".WWWWWWWWWW....................",
  ".hhffffffn.....................",
  ".hffffffffn....................",
  ".hffkkffkkf....................",
  ".hfffffffpf....................",
  "o.ffffmmff.....................",
  "oO.ffffffn.....................",
  "oOBBBBBBBBBB...................",
  ".oOBBBBBBBBBBBBB...............",
  ".oOBBBBBBBBBBBBBBBB............",
  "..oOBBBBBBBBBBBBBBBBBB.........",
  "..oOBBBBBBBBBBBBBBBBBBBBcc.....",
  "...oOOBBBBBBBBBBBBBBBBBBBcc....",
  "....oooOOOBBBBBBBBBBBBBBBcc....",
  "...oo..o..ooOOOOOOOOBBBBB......",
  "..oo....oo...ooooooooOO........",
  ".oo......oo.oo.....oo.oo.......",
  ".o........ooo.......ooo........",
];
function watcher(t) {
  t.stamp(0, 0, WATCH, { t: P.berry, T: P.pink, s: P.wine, W: P.yellow, w: P.white, h: P.s1, f: P.s5, n: P.s4, k: P.s0, p: P.terra3, m: P.s1, o: P.s1, O: P.s3, B: P.pink, c: P.sea3 });
  WATCH.forEach((row, y) => [...row].forEach((ch, x) => {
    if (ch !== "B") return;
    const below = WATCH[y + 1]?.[x] !== "B";
    const check = mod(floor((x - y * 0.3) / 3) + floor((y - x * 0.18) / 3), 2);
    t.set(x, y, check ? (below ? P.berry : P.pink) : below ? P.pinkL : P.white);
  }));
  // the bubble goes in and out with the snoring
  t.stamp(11, 8, [".bb.", "bwbb", "bbbb", ".bb."], { b: P.sea3, w: P.white });
}

/** The planets on their arms, going round at about the right speed. 20 across. */
function orrery(s) {
  both(s, 0, 0, s.w, s.h, [P.violet, "#594a9c"]);
  both(s, 0, 0, s.w, 6, [P.blue, "#3a327e"]);
  const [cx, cy] = [s.w / 2, s.h / 2 + 1];
  for (let y = 0; y < s.h; y++)
    for (let x = 0; x < s.w; x++) {
      const [dx, dy] = [x + 0.5 - cx, (y + 0.5 - cy) * 2.2];
      if (abs(sqrt(dx * dx + dy * dy) - 8.6) < 0.5) both(s, x, y, 1, 1, [P.lilac, "#987fcc"]);
    }
  s.stamp(cx - 3, cy - 3, [".yyyy.", "ywwyyy", "ywyyyy", "yyyyyh", "yyyyhh", ".yyhh."], { y: [P.yellow, LIGHT.amber.core], w: [P.sand3, P.white], h: [P.honey, "#feba61"] });
  s.stamp(1, cy - 1, [".pp", "ppp", ".pp"], { p: [P.pinkL, LIGHT.pink.core] });
  s.stamp(s.w - 5, cy + 1, ["aab", "abb"], { a: [P.sea4, LIGHT.cyan.core], b: [P.sea2, "#50b5c6"] });
  s.stamp(cx + 2, 2, ["gg", "gg"], { g: [P.leaf3, LIGHT.green.core] });
}
/** The little planetarium: somebody has joined up the stars into what everybody in this town sees in everything. 20 across. */
function stars(s) {
  both(s, 0, 0, s.w, s.h, [P.violet, "#594a9c"]);
  both(s, 0, 0, s.w, 6, [P.blue, "#3a327e"]);
  const dots = [[10, 7], [6, 4], [3, 7], [5, 12], [10, 16], [15, 12], [17, 7], [14, 4]];
  dots.forEach((a, i) => {
    const b = dots[(i + 1) % dots.length];
    for (let k = 0; k <= 8; k++) both(s, round(a[0] + ((b[0] - a[0]) * k) / 8), round(a[1] + ((b[1] - a[1]) * k) / 8), 1, 1, [P.lilac, "#b86eb2"]);
  });
  for (const [x, y] of dots) both(s, x, y, 1, 1, [P.white, P.white]);
  for (const [x, y] of [[8, 1], [17, 14], [2, 13], [9, 11]]) both(s, x, y, 1, 1, [P.lilacP, "#dd8ac7"]);
}

export const BUILDINGS = {
  stargazing_hill() {
    const b = plot(7, 4, { rise: 48 });
    const body = { tones: [P.navy, P.blue, P.blue, P.blueL, P.lilacP, P.white] }; // enamel, and only its far edge dark
    const band = M.cream;
    wall(b, { x: 24, w: 64, y: 48, bow: 0, belly: 0, round: 3, m: body, bands: [[5, 9, band], [14, 1, M.gold]] });
    // the drum, with the sky painted round it
    add(b, 18, 14, 76, 46, (t) => {
      lathe(t, 38, 17, [[0, 35], [13, 36]], SKY, { straight: true });
      const at = (x) => 17 + sqrt(max(0, 1 - ((x - 38) / 36) * ((x - 38) / 36))) * 12;
      for (const x of [9, 23, 38, 53, 67]) t.stamp(x - 3, round(at(x)) + 1, STAR, { y: [P.yellow, LIGHT.amber.core] });
      for (const [x, d] of [[30, 7], [45, 3], [60, 6]]) t.stamp(x, round(at(x)) + d, ["yy"], { y: [P.sand3, P.white] });
    }, { shadow: [4, 2] });
    add(b, 20, 1, 72, 48, (t) => greatDome(t, 36, 31, 34, { seams: [[-90, -9, 27, 27], [-62, -62, 0, 27], [-25, -25, 0, 27]] }), { shadow: null });
    const place = shell(56, 32, 34, 0.88);
    add(b, 54, 0, 57, 50, (t) => telescope(t, 14, 42, [[15, 6], [18, 8.4], [29, 7.4], [32, 10], [38, 9.2], [44, 11]], {
      glass: HEART,
      test: (x, y) => {
        const p = place(x + 54.5, y + 0.5);
        return p ? p.across > -0.25 : y < 32 || x > 36;
      },
    }), { shadow: [2, 4] });
    // a low round wing at each end
    const wing = (u, v) => (v > 49 ? M.stone : v > 39 ? band : v > 38 ? M.gold : v < 5 ? M.cream : body);
    const tower = (t) => lathe(t, 18, 8, [[0, 17.5], [4.6, 17.5], [5, 16.2], [49, 16.2], [49.5, 17.2], [54, 17.2]], wing, { straight: true, cap: false, steps: [-0.4, -0.02, 0.62, 0.93] });
    add(b, 1, 42, 36, 69, (t) => {
      tower(t);
      mouth(t, 18, 8, 17.5, M.cream, { rim: 2.5, deep: 3, fill: planks(M.pine) });
    }, { shadow: [3, 0] });
    add(b, 75, 42, 36, 69, (t) => {
      tower(t);
      mouth(t, 18, 8, 17.5, M.cream, { rim: 2.5, deep: 2, fill: M.stone });
    }, { shadow: [3, 0] });
    add(b, 78, 32, 30, 26, (t) => greatDome(t, 15, 16, 13, { rise: 0.94, half: 0.2 }), { shadow: null });
    add(b, 2, 28, 31, 26, watcher, { shadow: [2, 1] });
    add(b, 29, 39, 8, 12, (t) => t.stamp(1, 1, FLASK, { s: P.slate4, d: P.slate2, r: P.terra2, P: P.terra3, y: P.yellow, w: P.slate3 }), { shadow: [2, 1] });
    const sign = board(b, { face: P.navy, frame: M.gold, ink: P.yellow });
    door(b, { w: 20, h: 35, arch: true, glass: "arch", m: M.berry, frame: M.gold, who: "hat" });
    pane(b, { x: 9, y: 76, w: 22, h: 22, shape: "round", frame: M.gold, sill: null, light: "violet", inside: orrery });
    pane(b, { x: 82, y: 76, w: 22, h: 22, shape: "round", frame: M.gold, sill: null, light: "violet", inside: stars });
    tufts(b, [5, 40, 73, 107], { bloom: M.violet });
    return done(b, { sign, spill: LIGHT.violet.core });
  },
};
