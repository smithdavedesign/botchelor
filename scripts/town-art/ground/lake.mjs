/**
 * The boating lake: still green-blue water inside a planted bank with two bays and a headland. The far bank shows its
 * earth and the trees on it lie upside down in the water; the near one is a lip of grass with pale shallows in front of
 * it. Out in the middle the bottom drops away in two big quiet shapes. Lily pads gather in the corners, reeds at the bank.
 */
import { K, blur, lumps, nearest, pick, scatter } from "./paint.mjs";
import { M, isTree } from "./plan.mjs";

const L = { 1: K.leaf1, 2: K.leaf2, 3: K.leaf3, 4: K.leaf4, b: K.s2, B: K.s3, w: K.white, p: K.pink, P: K.pinkL, q: K.pinkP, y: K.yellow, n: K.stone0, N: K.stone1, m: K.stone2, M: K.stone3, l: K.sea3, g: K.g0, G: K.g1 };
const R = 27; // how far in from its edge the smoothed lake is still rising

export function paintLake(c) {
  const { p, w, h, sheet, grass } = c;
  const px = sheet.c;
  const tiles = c.mask((m) => m === M.lake);
  if (!tiles.some((v) => v)) return;
  const jetty = c.mask((m, tx, ty) => m === M.board && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([x, y]) => p.real(tx + x, ty + y) && p.ground(tx + x, ty + y) === M.lake));
  const all = tiles.map((v, i) => v | jetty[i]);
  const soft = blur(all, w, h, 13, 2);
  const box = bounds(tiles, w, h);
  const bend = lumps(w, h, 47, 806);
  const cape = headland(c);
  const lake = new Uint8Array(w * h);
  each(box, (x, y) => {
    const i = y * w + x;
    if (!tiles[i] || soft[i] < 0.5) return;
    // The bank comes forward into the lake in lobes and never goes back: nobody may be left standing in the water.
    let bank = Math.max(1, 5 + bend[i] * 9 + c.rough[i] * 1.6);
    if (cape) bank += 25 * Math.max(0, 1 - ((x - cape.x) * (x - cape.x)) / 1200 - ((y - cape.y) * (y - cape.y)) / 900);
    if (inward(soft[i], R) > bank) lake[i] = 1;
  });
  c.lake = lake;
  // Whatever of its tiles is not water is turf, and so is the corner between the bank and the jetty.
  const turf = c.mask((m) => m === M.grass);
  each([box[0] - 16, box[1] - 16, box[2] + 16, box[3] + 16], (x, y) => {
    const i = y * w + x;
    if (lake[i]) grass[i] = 0;
    else if (tiles[i] || (turf[i] && (c.hard[i] === M.board || c.hard[i] === M.lake))) grass[i] = 1;
  });

  // The jetty stands in the water: the shore takes no notice of it.
  const open = lake.map((v, i) => v | jetty[i]);
  const e = nearest(open, w, h, 26);
  const lie = blur(open, w, h, 11, 2); // which way the bank lies, without its every wrinkle
  const far = blur(open, w, h, 21, 2);
  const wide = lumps(w, h, 41, 807);
  const shelf = lumps(w, h, 26, 808);
  const face = new Float32Array(w * h); // how deep the bank's earth shows above the water
  each(box, (x, y) => {
    const i = y * w + x;
    if (!lake[i]) return;
    const d = Math.sqrt(e.d2[i]);
    let k = K.sea2;
    if (e.dx[i] === 127) {
      const deep = inward(far[i], 43) + wide[i] * 17;
      k = deep > 47 ? K.sea1 : deep > 34 ? K.sea1h : K.sea2;
    } else {
      const gx = lie[i + 3] - lie[i - 3];
      const gy = lie[i + 3 * w] - lie[i - 3 * w];
      const g = Math.sqrt(gx * gx + gy * gy) || 1;
      const [west, north] = [gx / g, gy / g]; // 1 under the far bank, -1 at the near one
      const steep = Math.min(1, (north + Math.max(0, west) * 0.42 - 0.04) * 1.6);
      if (steep > 0) face[i] = 1 + steep * (5.4 + c.slow[i] * 2.6 + c.fine[i] * 0.7);
      const f = face[i];
      if (f) {
        const wave = c.fine[i] * 0.16;
        if (d < f) k = d < 1.2 ? K.g0 : d < f * (0.46 + wave) ? K.s3 : d < f * (0.78 + wave) ? K.s2 : K.s1;
        else if (d < f + 2.4 + c.fine[i] + steep * 3) k = K.sea1h;
      } else {
        const pale = 4.6 + shelf[i] * 4.2;
        k = d < 1.5 ? K.sea4 : d < pale ? K.sea3 : d < pale * 1.8 + 1.5 + c.rough[i] ? K.sea2h : K.sea2;
      }
    }
    px[i] = k;
  });
  const on = (x, y) => x >= 0 && y >= 0 && x < w && y < h && lake[y * w + x] === 1;
  const wet = (x, y) => on(x, y) && (face[y * w + x] === 0 || Math.sqrt(e.d2[y * w + x]) > face[y * w + x] + 0.5);
  strokes(c, box, on, px);
  mirror(c, wet);
  light(c, box, on);
  earth(c, box, e, face);
  lilies(c, box, wet, e);
  c.reeds = () => reeds(c, box, on, e, face);
}

/** How many pixels in from the edge a smoothed mask's value lies, up to `reach`. */
const inward = (v, reach) => (v <= 0.5 ? 0 : reach - reach * Math.sqrt(Math.max(0, 2 * (1 - v))));
const each = ([x0, y0, x1, y1], fn) => {
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) fn(x, y);
};
function bounds(mask, w, h) {
  let [x0, y0, x1, y1] = [w, h, 0, 0];
  for (let i = 0; i < mask.length; i++)
    if (mask[i]) {
      const x = i % w;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, (i / w) | 0);
      y1 = (i / w) | 0;
    }
  return [x0, y0, x1 + 1, y1 + 1];
}

/** Where the far bank runs out furthest into the water: as far as can be from whatever swims there. */
function headland(c) {
  const { p } = c;
  const isLake = (tx, ty) => p.real(tx, ty) && p.ground(tx, ty) === M.lake;
  const afloat = p.things.filter((t) => isLake(t.tx, t.ty) && p.letter(t.tx, t.ty) === "l");
  for (let ty = 0; ty < p.rows; ty++)
    for (let tx = 0; tx < p.cols; tx++) {
      if (!isLake(tx, ty)) continue;
      let x1 = tx;
      while (isLake(x1 + 1, ty)) x1++;
      let [best, room] = [tx, -1];
      for (let x = tx + 2; x < x1 - 1; x++) {
        const near = Math.min(99, ...afloat.map((t) => Math.abs(t.tx + t.w / 2 - x - 0.5) * 2 + Math.abs(t.ty - ty)));
        if (near > room) [best, room] = [x, near];
      }
      return { x: best * 16 + 8, y: ty * 16 };
    }
  return null;
}

/** Where the deep water ends it is drawn out sideways: three or four long strokes at either end. */
function strokes(c, [x0, y0, x1, y1], on, px) {
  const { w, sheet } = c;
  const deep = (x, y) => px[y * w + x] === K.sea1h || px[y * w + x] === K.sea1;
  const ends = [];
  for (let y = y0 + 40; y < y1 - 30; y += 11 + pick(y, 1, 5, 805)) {
    let [a, b] = [x0 + 34, x1 - 34];
    while (a < x1 && !deep(a, y)) a++;
    while (b > x0 && !deep(b, y)) b--;
    if (b - a > 40) ends.push([a, y, -1], [b, y, 1]);
  }
  for (const [x, y, dir] of ends) {
    const n = 9 + pick(x, y, 8, 806);
    const from = x + dir * (3 + pick(x, y, 5, 807));
    for (let k = 0; k < n; k++)
      for (let v = 0; v < 2; v++) {
        const X = from + dir * k;
        if (on(X, y + v) && (v || k) && px[(y + v) * w + X] === K.sea2) sheet.put(X, y + v, K.sea1h);
      }
  }
}

/** The trees on the far bank, upside down: dark green ones as shade on the water, blossom in broken strokes of pink. */
function mirror(c, wet) {
  const { p, sheet } = c;
  for (const t of p.standing) {
    if (!isTree(t.name) || t.name.startsWith("palm")) continue;
    const x = t.tx * 16 + 9;
    const foot = t.ty * 16 + 14;
    let y0 = foot;
    while (y0 < foot + 46 && !wet(x, y0)) y0++;
    if (y0 === foot + 46) continue;
    const pink = t.name === "tree.blossom";
    const [rx, ry] = /^(pine|cypress)/.test(t.name) ? [9, 17] : [16, 14];
    const cy = y0 + ry - 5;
    for (let y = -ry; y <= ry; y++) {
      const row = (cy + y) >> 1;
      const slip = pick(row, t.tx, 5, 810) - 2; // the water has combed it
      const low = (y + ry) / (2 * ry); // and the further down, the more of it is gone
      for (let u = -rx - 2; u <= rx + 2; u++) {
        const d = ((u - slip) * (u - slip)) / (rx * rx) + (y * y) / (ry * ry);
        const X = x + u;
        if (d >= 1 || !wet(X, cy + y)) continue;
        if (low > 0.8 || ((cy + y) % 3 === 0 && d > 0.5 - low * 0.5) || (low > 0.55 && pick((X - slip) >> 3, row, 5, 811) < 2)) continue;
        if (pink) sheet.put(X, cy + y, d < 0.36 && pick((X - slip) >> 2, row, 3, 812) ? K.plum4 : K.lilac);
        else sheet.put(X, cy + y, d < 0.34 ? K.sea1 : K.sea1h);
      }
    }
  }
}

/** Quiet water: long level strokes of light, two or three together, and bare water between. */
function light(c, box, on) {
  const { sheet } = c;
  scatter(...box, 58, 34, 815, (x, y, roll) => {
    if (!on(x - 16, y) || !on(x + 26, y) || !on(x, y - 14) || !on(x, y + 12) || roll() > 0.8) return;
    for (let k = 0, n = 2 + Math.floor(roll() * 2); k < n; k++) {
      const long = 9 + Math.floor(roll() * 11) - k * 3;
      const X = x + Math.floor((roll() - 0.5) * 12) + k * 4;
      for (let u = 0; u < long; u++) if (on(X + u, y + k * 3)) sheet.put(X + u, y + k * 3, k === 0 && u > 2 && u < 6 ? K.sea4 : K.sea3);
    }
  });
}

/** The turf hangs over the far bank in tongues, and stones show in its earth. */
const OVER = [["GGGGGG", "gGGGg.", ".gGg..", "..g..."], ["GGGG", "gGg.", ".g.."], ["GGGGGGG", "gGGgGGg", ".gg.gG.", "......g"]];
function earth(c, box, e, face) {
  const { w, sheet, grass } = c;
  const inBank = (X, Y) => face[Y * w + X] > 3 && Math.sqrt(e.d2[Y * w + X]) < face[Y * w + X] + 1;
  scatter(...box, 23, 9, 818, (x, y, roll) => {
    const i = y * w + x;
    if (face[i] < 5 || Math.sqrt(e.d2[i]) > face[i] - 2 || e.d2[i] < 5) return;
    sheet.stamp(x - 2, y - 1, [["mmN", "NNn"], [".mN.", "mNNn", "nnnn"], ["B", "B"]][Math.floor(roll() * 3)], L, roll() < 0.5, inBank);
  });
  for (let x = box[0] + 4; x < box[2] - 8; x += 9 + pick(x, 3, 17, 819))
    for (let y = box[1]; y < box[3]; y++) {
      const i = y * w + x;
      if (!grass[i] || grass[i + w] || face[i + 3 * w] < 3.6) continue;
      sheet.stamp(x - 2, y + 1, OVER[pick(x, y, 3, 819)], L, pick(x, y, 2, 820) === 1, inBank);
      break;
    }
}

const PADS = [
  ["..333..", ".43332.", "4333.22", "333.222", ".22222."],
  [".433.", "43322", "33.22", ".222."],
  [".43.", "4322", ".22."],
];
const BLOOM = ["..q..", "q.q.q", "qPwPq", ".PyP.", "..p.."];
/**
 * A drift of lily pads, the biggest in the middle and one of them in flower. None where a boat or the ducks are: a bloom
 * right behind a duck's head reads as a flower on it.
 */
function lilies(c, box, wet, e) {
  const { w, sheet, p } = c;
  const afloat = p.things.filter((t) => p.letter(t.tx, t.ty) === "l").map((t) => [t.tx * 16 - 16, t.ty * 16 - 42, (t.tx + t.w) * 16 + 16, (t.ty + t.h) * 16 + 4]);
  const open = (X, Y) => !afloat.some(([x0, y0, x1, y1]) => X + 8 > x0 && X < x1 && Y + 6 > y0 && Y - 3 < y1);
  scatter(...box, 41, 30, 820, (x, y, roll) => {
    const i = y * w + x;
    if (!wet(x, y) || e.d2[i] < 110 || e.d2[i] > 640 || roll() > 0.8) return;
    const pads = [];
    for (let k = 0, n = 4 + Math.floor(roll() * 4); k < n; k++) {
      const art = PADS[k < 2 ? 0 : Math.floor(roll() * 3)];
      const X = x + Math.round((roll() + roll() - 1) * 19) - 3;
      const Y = y + Math.round((roll() + roll() - 1) * 10) - 2;
      if (wet(X - 2, Y - 2) && wet(X + 9, Y + 7) && open(X, Y) && !pads.some(([a, b]) => Math.abs(a - X) < 7 && Math.abs(b - Y) < 5)) pads.push([X, Y, art, roll() < 0.5]);
    }
    pads.sort((a, b) => a[1] - b[1]);
    for (const [X, Y, art] of pads) for (let u = 1; u < art[0].length + 1; u++) sheet.put(X + u, Y + art.length, K.sea1h);
    pads.forEach(([X, Y, art, flip], k) => {
      sheet.stamp(X, Y, art, L, flip);
      if (art === PADS[0] && k % 2 === 0) sheet.stamp(X + 1, Y - 2, BLOOM, L);
    });
  });
}

const REEDS = [
  ["....b.......", "....B....b..", "4...B....B..", "3..4B.4..B.4", "3..3b.3.4B.3", ".3.32.3.3b3.", ".32.2.323.3.", "..2.232.232.", "..21232123..", "...1121221..", "...l1111ll.."],
  [".....b...", "..b..B...", "..B..B.4.", "4.B..b.3.", "3.b4.2.3.", ".323.23..", ".2232123.", "..212122.", "..l1111l."],
  ["...4....", ".4.3..4.", ".3.3.43.", ".323232.", "..22122.", "..1111l."],
];
const STONES = [[".MmN..", "MmmNn.", "mmNNnn", ".nnnn."], ["..Mm..", ".MmmN.", "MmmNNn", "mNNNnn"], [".MN.", "MmNn", ".nn."]];
/** Reeds and stones round the edge; painted after the grass, because they stand in front of it. */
function reeds(c, box, on, e, face) {
  const { w, sheet, grass } = c;
  const taken = [];
  scatter(...box, 13, 9, 830, (x, y, roll) => {
    const i = y * w + x;
    if (!on(x, y) || e.d2[i] > 190 || Math.sqrt(e.d2[i]) < face[i] + 2 || taken.some(([a, b]) => Math.abs(a - x) < 9 && Math.abs(b - y) < 6)) return;
    // They grow in stretches, close together, and where the bank is low they stay near it.
    if (c.slow[i] + c.broad[i] * 0.7 < (face[i] ? 0.24 : 0.16) || (face[i] === 0 && e.d2[i] > 70)) return;
    taken.push([x, y]);
    const stone = roll() < 0.2;
    const art = stone ? STONES[Math.floor(roll() * 3)] : REEDS[Math.floor(roll() * 3)];
    if (stone) for (let u = 0; u < art[0].length + 1; u++) sheet.put(x - 2 + u, y - 1 + art.length, u === 0 || u > art[0].length - 2 ? K.sea4 : K.sea1h);
    sheet.stamp(x - (art[0].length >> 1), stone ? y - 1 : y - art.length + 2, art, L, roll() < 0.5, (X, Y) => on(X, Y) || grass[Y * w + X] === 1);
  });
}
