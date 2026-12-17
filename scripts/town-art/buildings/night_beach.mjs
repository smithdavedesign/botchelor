/** Three beach huts at night, shoulder to shoulder; the outer two lean in to hear what is going on in the middle one. */
import { LIGHT, P } from "../palette.mjs";
import { M, add, ball, board, both, deckchair, done, door, fire, flood, grained, later, litBy, model, pipe, plot } from "./kit.mjs";

const { abs, floor, max, min, round, sqrt } = Math;

/**
 * A hut seen from its gable end, `w` wide at the eaves: its top is on row `peak`, its eaves `drop` lower, its roof runs
 * back `deep` rows. `lean`: how far its top has moved over toward a neighbour. `a` and `b` are the paint on its boards.
 */
function hut(t, { x, w, peak, drop, deep = 6, base = 76, lean = 0, a, b, roof, trim = M.cream, n = 5, shadow = [2, 0] }) {
  return add(t, 0, 0, t.w, base + 1, (s) => {
    const stem = base - 37; // it stands straight as far as the board and leans above it
    const wide = (w - 4) / n;
    for (let y = max(1, peak - deep); y <= base; y++) {
      const off = x + round((lean * max(0, stem - y)) / (stem - peak));
      for (let i = off; i < off + w; i++) {
        const u = i + 0.5 - off;
        const half = abs(u - w / 2) / (w / 2);
        const d = y - peak - drop * (half * 0.8 + (2 * half - half * half) * 0.2); // rows under the line of the gable
        const left = u < w / 2;
        if (d < -deep) continue;
        if (d < -1) s.set(i, y, roof.tones[(left ? 3 : 2) - (floor(d + deep) % 4 === 3 ? 1 : 0) + (d < 1 - deep ? 1 : 0)]);
        else if (d < 4) s.set(i, y, trim.tones[d < 0 ? (left ? 4 : 3) : d < 2.6 ? (left ? 3 : 2) : 0]);
        else if (u > 2 && u < w - 2) {
          const k = floor((u - 2) / wide);
          const seam = u - 2 - k * wide;
          s.set(i, y, (k % 2 ? b : a).tones[max(0, (seam < 1 ? 3 : 2) - (d < 8 || u > w - 4 ? 1 : 0))]);
        }
      }
    }
    const top = floor(x + w / 2 + lean);
    for (let y = max(1, peak - deep); y < peak; y++) s.set(top - 1, y, roof.tones[4]).set(top, y, roof.tones[3]);
    ball(s, top, peak - 0.5, 2, trim, { shine: false });
  }, { shadow });
}
/** What is kept in a beach hut, 20 by 35: a lantern, two mugs, a kettle that never goes cold, a blanket. */
function inside(s) {
  for (let y = 0; y < s.h; y++)
    for (let x = 0; x < s.w; x++) {
      const [dx, dy] = [x - 9.5, y - 9];
      const d = sqrt(dx * dx + dy * dy * 0.7);
      both(s, x, y, 1, 1, [x % 4 === 2 ? P.s0 : y < 4 ? P.s0 : P.s1, litBy(x % 4 === 2 ? P.s3 : P.s5, "amber", d < 8 ? 0 : d < 14 ? 1 : 2)]);
    }
  // the lantern
  s.vline(9, 0, 4, P.s0).vline(10, 0, 4, P.s0);
  s.stamp(7, 4, [".kkkk.", "kgggGk", "kgwwGk", "kgwwGk", "kgggGk", ".kkkk."], { k: [P.slate1, P.s1], g: [P.yellow, LIGHT.amber.core], G: [P.honey, LIGHT.amber.core], w: [P.sand3, P.white] });
  // a shelf
  both(s, 3, 18, 14, 1, [P.s4, litBy(P.s7, "amber", 0)]);
  both(s, 3, 19, 14, 1, [P.s2, litBy(P.s3, "amber", 1)]);
  s.stamp(5, 15, ["ppp.", "pppp", "ppp."], { p: [P.pinkL, P.pinkL] }).stamp(11, 15, ["aaa.", "aaaa", "aaa."], { a: [P.sea3, P.sea3] });
  // the bench, the blanket on it, the kettle
  both(s, 0, 28, 20, 7, [P.s3, litBy(P.s4, "amber", 2)]);
  both(s, 0, 28, 20, 1, [P.s5, litBy(P.s7, "amber", 1)]);
  for (let y = 26; y < 34; y++)
    for (let x = 11; x < 18; x++) {
      const c = (x - 11) % 4 === 1 || (y - 26) % 4 === 1 ? P.cream : P.berry;
      both(s, x, y, 1, 1, [c, litBy(c, "amber", y < 29 ? 0 : 1)]);
    }
  s.stamp(4, 20, ["..kkk..", ".k...k.", "..mmm..", ".mMMmm.", "mMMmmmm", "mMmmmm.", "mmmmmm.", ".dddd.."], { k: [P.slate1, P.slate1], m: [P.sea2, P.sea2], M: [P.sea4, P.sea4], d: [P.sea1, P.sea1] });
}

const HEADS = [
  [
    "...oo...",
    "..tttt..",
    ".tttTtt.",
    "uuuuuuuu",
    ".ffffff.",
    ".fkffkf.",
    ".ffffff.",
    "..fmmf..",
    ".bbbbbb.",
    "bbbbbbbb",
  ],
  [
    "...hhhhh..",
    ".hhhhhhhh.",
    "hhHHhhhhhh",
    "hhffffhhhh",
    "hfffffffhh",
    "hfkffkffhh",
    "hffffffhh.",
    ".ffmff.hh.",
    "..fff..h..",
  ],
];
/** Four feet, seen from the soles: two large in stripes, two small. */
const FEET = [
  ".ppp..ppp....qq...qq.",
  "ppppp.pppp..qqqq.qqqq",
  "cccccccccc..qqqq.qqqq",
  "ppppp.pppp..qqqq.qqqq",
  "cccccccccc..QqqQ.Qqq.",
  ".PPP..PPP....QQ...QQ.",
];
/** One tartan blanket over two pairs of knees, 28 by 13. */
function blanket(t) {
  const KNEES = [[6, 5], [11, 5], [18, 6], [23, 6]];
  const hem = [11, 12, 12, 12, 11, 11, 12, 12, 11, 10, 11, 12, 12, 12, 11, 11, 12, 12, 11, 11, 12, 12, 12, 11, 12, 12, 11, 10];
  model(t, 0, 0, 28, 13, (x, y) => {
    const top = x < 14 ? ((x - 7) * (x - 7)) / 16 : 1 + ((x - 20) * (x - 20)) / 18;
    if (y < top || y > hem[floor(x)] || x < 0.5 || x > 27.5) return null;
    let near = KNEES[0];
    for (const k of KNEES) if (abs(x - k[0]) + abs(y - k[1]) * 0.4 < abs(x - near[0]) + abs(y - near[1]) * 0.4) near = k;
    return [max(-0.9, min(0.9, (x - near[0]) / 4.2)), max(-0.5, min(0.7, (y - near[1]) / 9)), x, y - top * 0.5];
  }, grained(M.berry, (u, v, tone) => (floor(u) % 6 === 2 || floor(v) % 5 === 3 ? tone + 2 : floor(u) % 6 === 4 || floor(v) % 5 === 0 ? tone - 1 : tone)));
}

export const BUILDINGS = {
  /** Two of everything, and only one blanket. */
  night_beach() {
    const b = plot(5, 3, { rise: 32 });
    hut(b, { x: 1, w: 29, peak: 13, drop: 12, lean: 3, a: M.berry, b: M.cream, roof: M.plum });
    hut(b, { x: 50, w: 29, peak: 17, drop: 11, lean: -3, a: M.gold, b: M.cream, roof: M.leather });
    pipe(b, [[50, 18], [50, 8]], 1.6, M.iron, { round: false });
    hut(b, { x: 23, w: 34, peak: 8, drop: 15, base: 77, a: M.cream, b: M.aqua, roof: M.sea });
    for (const [y, row] of [".oo.oo.", "ooooooo", "ooooooo", ".ooooo.", "..ooo..", "...o..."].entries())
      for (const [x, c] of [...row].entries()) if (c === "o") b.set(36 + x, 16 + y, P.navy).beam(36 + x, 16 + y, y < 3 ? LIGHT.amber.hot : LIGHT.amber.core, "amber", 3);
    later(b, (s, dx, dy) => [".....ccc", "....cccc", "....cccd", ".cc..dd.", "cccd....", ".dd....."].forEach((row, j) => [...row].forEach((c, i) => c !== "." && s.day.set(50 + dx + i, 1 + dy + j, c === "c" ? P.cream : P.stone3))));
    const sign = board(b, { face: P.cream, frame: M.pine, ink: P.plum1, rim: 2 });
    door(b, { w: 20, h: 35, kind: "open", m: M.aqua, inside, light: "amber" });
    // the two of them, as far as the firelight reaches
    add(b, 0, 53, 31, 26, (s) => {
      for (const x of [1, 15]) deckchair(s, x, 24, { w: 14, h: 23, a: M.gold });
      add(s, 4, 2, 8, 10, (t) => t.stamp(0, 0, HEADS[0], { o: P.cream, t: P.sea2, T: P.sea3, u: P.sea4, f: P.s5, k: P.s1, m: P.terra1, b: P.sea1 }), { shadow: null });
      add(s, 12, 4, 10, 9, (t) => t.stamp(0, 0, HEADS[1], { h: P.s1, H: P.s2, f: P.s7, k: P.s1, m: P.terra2 }), { shadow: null });
      add(s, 1, 12, 28, 13, blanket, { shadow: [0, 1] });
      add(s, 4, 20, 21, 6, (t) => t.stamp(0, 0, FEET, { p: P.violet, P: P.plum2, c: P.cream, q: P.s7, Q: P.s5 }), { shadow: [0, 1] });
      for (const [x, step] of [[21, 2], [12, 3], [2, 4]]) flood(s, x, 0, 31, 26, "amber", step);
    }, { shadow: [1, 0] });
    for (const [x, y, r] of [[53, 75, 2.4], [56, 76.4, 2], [67, 76.4, 2], [70.5, 75, 2.6]]) ball(b, x, y, r, M.plaster, { shine: false });
    fire(b, 61, 77, { w: 14, h: 17 });
    return done(b, { sign, spill: "#ffb877" });
  },
};
