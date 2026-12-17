/**
 * Where a lane looks down on the road there is a low wall between them, and steps wherever somebody wants to cross. Each
 * neighbourhood has built its own: cut blocks on the hill, pale ones with a white coping along the park, and in Old Town
 * field stones, mossy and here and there fallen out. Whatever grows above hangs over it.
 *
 * `findTerraces` comes first, so that the road knows; `paintTerraces` after the road; `hangOver` after the grass.
 */
import { DOWN, K, cut, dice, pick } from "./paint.mjs";
import { M, Z } from "./plan.mjs";

const TALL = 12; // the coping, its shade, the face and the line at its foot
const UP = 5; // how many of those rows lie above the road's first

export function findTerraces(c) {
  const { p } = c;
  c.terraces = []; // { x0, x1, y: the road's first row, zone, top: the wall's first row at each x }
  c.flights = []; // the steps between two of them
  for (const r of p.roads) {
    if (!r.across || r.y0 < 2) continue;
    const ty = r.y0 - 1;
    const lane = (tx) => p.isLane(p.ground(tx, ty - 1)) && p.ground(tx, ty - 1) !== M.road;
    const verge = (tx) => tx >= r.x0 && tx <= r.x1 && p.ground(tx, ty) === M.grass && lane(tx);
    let last = null;
    for (let tx = r.x0; tx <= r.x1; tx++) {
      if (!verge(tx)) continue;
      let end = tx;
      while (verge(end + 1)) end++;
      const t = { x0: tx * 16, x1: (end + 1) * 16, y: r.y0 * 16, zone: p.zoneAt((tx + end) >> 1, ty) };
      if (last) c.flights.push({ x0: last.x1, x1: t.x0, y: t.y, zone: last.zone });
      shape(c, t, ty);
      c.terraces.push(t);
      last = t;
      tx = end;
    }
  }
  c.terraceAt = (x, y) => c.terraces.find((t) => t.y === y && x >= t.x0 && x < t.x1) ?? null;
}

/** Is this pixel on the upright face of one of them? Nothing lies there. */
export const onFace = (c, x, y) => c.terraces.some((t) => x >= t.x0 && x < t.x1 && y > t.top[x - t.x0] + 2 && y < t.top[x - t.x0] + 12);

/** Its line is not a ruler's: it gives way a little in front of every tree, and Old Town's has gaps in it. */
function shape(c, t, ty) {
  const { p, w, h, grass } = c;
  const trees = p.standing.filter((s) => /^(tree|pine)/.test(s.name) && s.ty === ty && s.tx * 16 >= t.x0 && s.tx * 16 < t.x1).map((s) => s.tx * 16 + 8);
  t.trees = trees;
  t.gaps = [];
  if (t.zone === Z.old)
    for (let x = t.x0 + 40 + pick(t.x0, 1, 40, 880); x < t.x1 - 30; x += 110 + pick(x, 2, 60, 880)) if (trees.every((a) => Math.abs(a - x) > 18)) t.gaps.push(x);
  t.top = new Int16Array(t.x1 - t.x0);
  t.gone = new Uint8Array(t.x1 - t.x0); // how many rows are missing from the top
  for (let x = t.x0; x < t.x1; x++) {
    let push = c.slow[t.y * w + x] * 0.8 + 0.2;
    for (const a of trees) push += Math.max(0, 1 - ((x - a) * (x - a)) / 225) * 3;
    t.top[x - t.x0] = t.y - UP + Math.max(0, Math.min(3, Math.round(push)));
    for (const a of t.gaps) t.gone[x - t.x0] = Math.max(t.gone[x - t.x0], Math.round(9 * (1 - ((x - a) * (x - a)) / 169)));
    const from = t.top[x - t.x0] + t.gone[x - t.x0];
    for (let y = t.y - 15; y < t.y + TALL && y < h; y++) {
      const i = y * w + x;
      if (y >= from) grass[i] = 0;
      else if (y > t.y - 8) grass[i] = 1; // the turf comes right up to the stones, and slumps forward where they have gone
    }
  }
}

const VOICE = {
  [Z.heights]: { cope: [K.stone3, K.stone2h, K.stone2], face: [K.stone2, K.stone1h, K.stone2], joint: K.stone1, shade: K.stone1, long: [12, 5] },
  [Z.garden]: { cope: [K.white, K.cream, K.stone3], face: [K.stone3, K.stone3, K.stone2h], joint: K.stone2, shade: K.stone1h, long: [10, 3] },
};
export function paintTerraces(c) {
  for (const t of c.terraces) {
    if (t.zone === Z.old) fieldStones(c, t);
    else ashlar(c, t, VOICE[t.zone] ?? VOICE[Z.heights]);
    foot(c, t);
  }
  for (const f of c.flights) steps(c, f);
}

/** Two courses of cut blocks under a coping. */
function ashlar(c, t, v) {
  const { sheet } = c;
  for (let x = t.x0; x < t.x1; x++) {
    const top = t.top[x - t.x0];
    const cope = cut(x, v.long[0] + 3, 4, 881, t.x0);
    const gap = x === cope.from;
    v.cope.forEach((k, j) => sheet.put(x, top + j, gap && j ? DOWN[k] : k));
    sheet.put(x, top + 3, v.shade);
    for (let j = 0; j < 7; j++) {
      const row = j < 3 ? 0 : 1;
      const block = cut(x + row * 6, v.long[0], v.long[1], 882 + row, t.x0);
      const tone = v.face[pick(block.i, row + t.x0, 3, 884)];
      let k = j === 3 || x + row * 6 === block.from ? v.joint : tone;
      if (j === 6) k = DOWN[k];
      sheet.put(x, top + 4 + j, k);
    }
  }
}

/** Field stones, the big ones below: each rounded, its top lit, moss on the ones that have lain longest. */
function fieldStones(c, t) {
  const { sheet } = c;
  const GAP = K.stone0;
  for (let x = t.x0; x < t.x1; x++) {
    const i = x - t.x0;
    const top = t.top[i];
    const from = top + t.gone[i];
    for (let y = from; y < top + 11; y++) sheet.put(x, y, GAP);
    for (const row of [0, 1]) {
      const s = cut(x + row * 5, row ? 11 : 8, 4, 886 + row, t.x0);
      const u = x + row * 5 - s.from;
      const roll = pick(s.i, row + t.x0, 60, 888);
      const high = row ? 5 : 5 + (roll % 3); // the top course is uneven
      const y1 = top + (row ? 10 : 5);
      const side = Math.min(u, s.len - 2 - u);
      if (side < 0) continue;
      const round = side === 0 ? 2 : side === 1 ? 1 : 0;
      const [a, b] = [y1 - high + round, y1 - (side === 0 ? 1 : 0)];
      const face = [K.stone2, K.stone1h, K.stone2h][roll % 3];
      const moss = !row && roll > 34;
      for (let y = Math.max(from, a); y < b; y++) {
        const lit = y === a && !row;
        sheet.put(x, y, moss && y < a + 2 + (u & 1) ? (y === a ? K.g3 : K.g2) : lit ? K.stone3 : y === b - 1 ? DOWN[face] : face);
      }
    }
  }
  // What fell out lies at the foot of it.
  for (const x of t.gaps)
    for (const [dx, dy, art] of [[-7, 9, 0], [1, 12, 1], [8, 8, 2]]) {
      const STONE = [[".ab.", "abbd", "bddd"], ["ab.", "bdd"], [".aab.", "aabbd", "bbddd", ".ddd."]][art];
      const y = t.top[x - t.x0] + dy;
      for (let u = 1; u <= STONE[0].length; u++) c.shade(x + dx + u, y + STONE.length);
      sheet.stamp(x + dx, y, STONE, { a: K.stone3, b: K.stone2, d: K.stone1 });
    }
}

/** The line where the wall meets the road, and its shade on the gutter. */
function foot(c, t) {
  for (let x = t.x0; x < t.x1; x++) {
    const y = t.top[x - t.x0] + 11;
    c.sheet.put(x, y, K.road0);
    c.shade(x, y + 1);
    c.shade(x, y + 2);
  }
  // A root or two has come through and lies over the coping.
  const ROOT = ["bB.........", ".bBB.......", "...sbBB....", ".....sbbB..", ".......sbB.", "........ss."];
  t.trees.forEach((x, k) => {
    if (k % 3 !== 1) return;
    const y = t.top[Math.max(0, Math.min(t.x1 - t.x0 - 1, x - t.x0))];
    c.sheet.stamp(x + 3, y - 3, ROOT, { b: K.s2, B: K.s3, s: K.s1 });
    c.sheet.stamp(x - 13, y - 2, ROOT.slice(0, 5), { b: K.s2, B: K.s3, s: K.s1 }, true);
  });
}

/** Three treads between two piers. */
function steps(c, f) {
  const { sheet } = c;
  const y0 = f.y - UP;
  const pale = f.zone === Z.garden;
  for (let x = f.x0 + 4; x < f.x1 - 4; x++)
    for (let n = 0; n < 3; n++) {
      const joint = x === cut(x, 17, 6, 890 + n, f.x0).from;
      [pale ? K.white : K.cream, pale ? K.cream : K.stone3, K.stone2h, K.stone1].forEach((k, j) => sheet.put(x, y0 + n * 4 + j, joint && j < 3 ? DOWN[k] : k));
      // Hollowed in the middle, where everybody goes.
      const mid = Math.abs(x - (f.x0 + f.x1) / 2);
      if (mid < 7 + (n & 1) && !joint) sheet.put(x, y0 + n * 4, K.stone3);
    }
  for (let x = f.x0 + 4; x < f.x1 - 4; x++) {
    sheet.put(x, y0 + 12, K.road0);
    c.shade(x, y0 + 13);
  }
  const PIER = ["wwwwwwb", "wcccccb", "ccccccb", "bbbbbbd", "csssssd", "csssssd", "cssssbd", "bbbbbbd", "csssssd", "csssssd", "csssbbd", "cssssbd", "bbbbbdd", "ooooooo"];
  for (const x of [f.x0 - 2, f.x1 - 5]) {
    sheet.stamp(x, y0 - 3, PIER, { w: K.white, c: pale ? K.cream : K.stone3, s: pale ? K.stone3 : K.stone2, b: pale ? K.stone2 : K.stone1h, d: K.stone1, o: K.road0 });
    for (let y = y0; y < y0 + 11; y++) c.shade(x + 7, y);
  }
}

// ---- what hangs over ----
const G = { 1: K.leaf1, 2: K.leaf2, 3: K.leaf3, 4: K.leaf4, d: K.g1, m: K.g2, n: K.g3, N: K.g4, l: K.lilac, L: K.lilacP, v: K.violet, B: K.plum3, P: K.plum4, q: K.pinkP };
const IVY = [
  ["..343..33.43....", ".33233332332333.", "343123312331234.", ".2313321312332.3", "..132.132.1321..", "..34...12..33...", "..231..32..12...", "...3...31...3...", "..32....3......."],
  [".33.433.", "33233233", "23133132", ".321.321", "..33..12", "..12..3.", "..3....."],
  ["...43..34..33.......", "..3323332343234.43..", ".332133213321332332.", "3231321321332132133.", ".1.32.1321.21.1321.3", "...12..34...3..33...", "....3..123.....12...", ".......32......3....", "........3..........."],
];
const FERN = [
  ["....N........", ".N..n..N.N...", "Nn.Nn.Nn.nN..", ".nNnnNnn.Nnn.", "..mnnnmnmN.nN", ".Nnmmnmmnnn..", "Nn.mmnm.m.nN.", "n..dm.mdm..n.", "....d.dd....."],
  ["..N...N..", "N.nN.Nn.N", "nNnmNnmNn", ".nmnnmnn.", "Nnmnmnmnn", "n.dmmmd.n", "...ddd..."],
];
const LAVENDER = [
  ["...l....l.....", ".l.L..l.L..l..", ".L.v..L.v.lL..", ".v.l.lv.l.Lv.l", "lL.v.Lv.v.vl.L", "Lv.v.vv.v.v.vv", "v3.3.3v.3.3.3v", ".323.3233.323.", ".2323232323232", "..123123123121", "...11111111..."],
  ["..l...l...", "l.L.l.L.l.", "L.v.L.v.L.", "v.lLv.lLv.", "v.vv3.v.vl", "3.3.3v3.3v", "2323233232", ".12312321.", "..11111..."],
];
const FOXGLOVE = [
  ["....q.........", "....Pq........", "...qP....q....", "...PBq...Pq...", "...PPB..qP....", ".q..Pq..PBq...", ".Pq.PBq.PPB...", "qP.qPB...Pq.q.", "PBqPPPB.PPBqP.", "PP..3PB.PB.PBq", ".P3.3B3.3..PB.", ".n33n3N3n3n3..", "nN3mn33n3mN3n.", "mnnm3mnmmnnmnn", ".dmmdmmdmmdmd."],
  ["...q......", "..qP......", "..PBq...q.", "...PB..qP.", "..qPPq.PBq", "..PBP...PB", ".q.PB..qP.", "qPB3P..PB3", ".P33B3n33.", "n3Nmn3mnN.", "mnm3mnm3mn", ".dmmdmmdm."],
];
/** One big thing every three tiles or so, and bare stone between. */
export function hangOver(c) {
  const { sheet } = c;
  for (const t of c.terraces) {
    const roll = dice(t.x0, t.y, 892);
    const sets = t.zone === Z.heights ? [LAVENDER, IVY] : t.zone === Z.old ? [FOXGLOVE, FERN, IVY] : [IVY];
    let turn = Math.floor(roll() * sets.length);
    for (let x = t.x0 + 10 + Math.floor(roll() * 20); x < t.x1 - 16; x += 34 + Math.floor(roll() * 30)) {
      const set = sets[turn++ % sets.length];
      const art = set[Math.floor(roll() * set.length)];
      const X = x - (art[0].length >> 1);
      const y = t.top[Math.max(0, Math.min(t.x1 - t.x0 - 1, x - t.x0))];
      const Y = set === IVY ? y - 3 : y - art.length + 3;
      if (!c.clear(X, y, X + art[0].length, y + 4)) continue;
      const flip = roll() < 0.5;
      const wide = art[0].length;
      art.forEach((row, j) => [...row].forEach((ch, i) => ch !== "." && art[j + 1]?.[i] !== undefined && c.grass[(Y + j + 1) * c.w + X + (flip ? wide - 1 - i : i) + 1] === 0 && c.shade(X + (flip ? wide - 1 - i : i) + 1, Y + j + 1)));
      sheet.stamp(X, Y, art, G, flip);
      if (set === IVY && t.zone === Z.garden) for (let k = 0; k < 3; k++) sheet.stamp(X + 2 + Math.floor(roll() * (wide - 5)), Y + 1 + Math.floor(roll() * 3), ["qP", "PP"], { q: K.pinkP, P: K.pinkL });
    }
  }
}
