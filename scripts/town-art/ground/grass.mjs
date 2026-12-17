/**
 * Grass: one calm green with its tufts gathered in drifts, clumps that hang over whatever it meets, and what grows in
 * it. Each neighbourhood keeps its own: mown stripes on the hill, deep borders in the park, dune grass by the harbour,
 * and a dark floor of leaves in the woods round the map.
 */
import { DIM, K, blur, dice, hash, lumps, scatter } from "./paint.mjs";
import { M, Z } from "./plan.mjs";
import { plantBorders } from "./borders.mjs";
import { L, clump } from "./plants.mjs";
import { wearGrass } from "./steps.mjs";
import { hangOver, onFace } from "./terrace.mjs";
import { layTrails } from "./trails.mjs";

/** Tufts on the open grass. 2 is the shade at a tuft's foot, 4 the light on its tips. */
const TUFTS = [
  ["4..4.", ".4.24", ".2422", "..22."],
  ["..4..4.", "4..42.2", ".2422.2", "..2222."],
  [".4..", "4.24", "2222", ".22."],
  ["4..4", ".242", ".22."],
  [".4.4.", "2.422", ".222."],
];
/** By the harbour the wind has the grass: long pale blades, all leaning one way, in sandy hollows. */
const MARRAM = [
  ["...4..4", "..4..4.", ".42.42.", ".42422.", "..222.."],
  ["....4.", ".4.4..", ".424.4", "..242.", "..22.."],
  ["..4...4", ".4..44.", ".4.42..", "42422..", ".222..."],
];
const BLADES = [["4.4", ".2."], ["2.", ".2"], ["4", "2"], ["2.2", ".2."], ["44"], [".4", "2."]];
/** What flowers in the grass: an open one for the middle of a drift, a small one for its edge. A daisy needs its eye. */
const FLOWERS = {
  heartsease: [["vv.v", "vvvv", "LLyL", ".LL."], ["v.v", "LyL", ".L."]],
  pinkheart: [[".qP.", "qyyP", "PyhP", ".pp."], ["qP", "Pp"]],
  daisy: [[".ww.", "wyyw", "wyhc", ".cc."], ["ww", "wc"]],
  buttercup: [[".yy.", "yyhy", ".hh."], ["yy", "yh"]],
  bell: [["l..", "lL.", "lll", "v.v"], ["lL", ".v"]],
  thrift: [[".qP.", "qPPp", ".pp.", ".1.."], ["qP", ".p"]],
  poppy: [[".TT.", "TTnT", ".tt."], ["TT", "tT"]],
};
/** Which flowers each neighbourhood's grass grows, the commoner ones named twice. */
const GROWS = {
  [Z.front]: ["thrift", "daisy", "thrift", "buttercup"],
  [Z.old]: ["heartsease", "bell", "daisy", "heartsease"],
  [Z.neon]: ["pinkheart", "daisy", "buttercup"],
  [Z.docks]: ["buttercup", "poppy", "thrift"],
  [Z.garden]: ["heartsease", "pinkheart", "daisy", "bell", "buttercup"],
  [Z.heights]: ["bell", "daisy", "heartsease"],
  [Z.woods]: ["bell", "daisy"],
};

export function paintGrass(c) {
  const { w, h, sheet, grass } = c;
  const px = sheet.c;
  for (let i = 0; i < grass.length; i++) if (grass[i]) px[i] = K.g3;
  const on = (x, y) => x >= 0 && y >= 0 && x < w && y < h && grass[y * w + x] === 1;
  woods(c);
  mow(c);
  meadow(c, on);
  drifts(c, on);
  wearGrass(c);
  lip(c);
  layTrails(c);
  daisies(c, on);
  flowers(c, on);
  sprigs(c, on);
  hangOver(c);
  seams(c);
  plantBorders(c);
  petals(c);
}

/** What seeds itself in a joint between two pavings: a cushion of leaves and its flowers (q light, P, p dark). */
const SEEDED = [
  ["...qP......", "..qPPp.qP..", "..PPp.qPPp.", "34.p43.PPp3", ".243.34.p42", "13243243421", ".2132132321", "..11.211.1."],
  ["....qP...", ".qP.PPp..", "qPPp.p.4.", ".Pp.4.qP.", "43.34qPPp", ".3243.Pp3", "13224.342", ".21322321", "..11.211."],
  ["..qP....", "4.Pp.4..", ".3.43.qP", "2323.3Pp", ".122321."],
  ["..4...", "4.3.4.", ".3432.", "132231", ".1221."],
];
const PETALS = { [Z.front]: [K.pinkP, K.pinkL, K.pink], [Z.docks]: [K.sand3, K.yellow, K.honey], [Z.neon]: [K.lilacP, K.lilac, K.violet] };
/** In the long joints between paving and whatever runs beside it, things have seeded themselves. */
function seams(c) {
  const { p, sheet } = c;
  const grow = (x, y, art, zone, flip) => {
    const [q, P, d] = PETALS[zone] ?? PETALS[Z.front];
    const wide = art[0].length;
    for (let j = 2; j < art.length; j++) {
      const i = y + j < c.h && x + wide < c.w ? (y + j) * c.w + x + wide - (j === art.length - 1 ? 2 : 0) : -1;
      if (i >= 0) sheet.c[i] = DIM[sheet.c[i]];
    }
    for (let u = 2; u < wide - 1; u++) sheet.put(x + u, y + art.length, DIM[sheet.at(x + u, y + art.length)]);
    sheet.stamp(x, y, art, { 1: K.g1, 2: K.g2, 3: K.g3, 4: K.g4, q, P, p: d }, flip);
  };
  for (let tx = 1; tx < p.cols; tx++)
    for (let ty = 0; ty < p.rows; ty++) {
      const joins = (y) => p.real(tx, y) && [p.ground(tx - 1, y), p.ground(tx, y)].includes(M.pave) && [p.ground(tx - 1, y), p.ground(tx, y)].some((m) => m === M.road || m === M.board);
      if (!joins(ty)) continue;
      let y1 = ty;
      while (joins(y1 + 1)) y1++;
      const roll = dice(tx, ty, 355);
      const side = p.ground(tx, ty) === M.pave ? 1 : -1;
      for (let y = ty * 16 + 10 + Math.floor(roll() * 14); y < y1 * 16 + 2; y += 34 + Math.floor(roll() * 26)) {
        const x = tx * 16 + (side > 0 ? -1 : -9);
        if (!c.clear(x - 2, y - 12, x + 13, y + 20)) continue;
        const zone = c.zone(x + 5 + side * 8, y);
        const first = roll() < 0.5 ? 0 : 1;
        if (roll() < 0.7) grow(x + Math.floor(roll() * 3), y - 5 - Math.floor(roll() * 3), SEEDED[3], zone, roll() < 0.5);
        grow(x, y, SEEDED[first], zone, roll() < 0.5);
        if (roll() < 0.7) grow(x + Math.floor(roll() * 3), y + 8, SEEDED[2], zone, roll() < 0.5);
      }
      ty = y1;
    }
}

/** The blossom trees shed on whatever is under them, and the wind sweeps it into drifts. */
function petals(c) {
  const { p, w, h, sheet } = c;
  const lies = (x, y) => x > 0 && y > 0 && x < w - 2 && y < h - 1 && c.tile(x, y) !== M.lake && c.tile(x, y) !== 0 && !c.still[y * w + x] && !onFace(c, x, y);
  for (const t of p.standing) {
    if (t.name !== "tree.blossom") continue;
    const roll = dice(t.tx, t.ty, 350);
    for (let drift = 0; drift < 3; drift++) {
      const cx = t.tx * 16 + 8 + Math.round((roll() - 0.35) * 40);
      const cy = t.ty * 16 + 13 + Math.round(roll() * 15);
      const long = 9 + roll() * 7;
      const fell = [];
      for (let k = 0; k < 9 + long; k++) {
        const u = roll() + roll() - 1;
        const x = cx + Math.round(u * long);
        const y = cy + Math.round((roll() + roll() - 1) * 5 - u * 2);
        if (!lies(x, y) || !lies(x + 1, y + 1) || fell.some(([a, b]) => Math.abs(a - x) < 3 && Math.abs(b - y) < 2)) continue;
        fell.push([x, y]);
        sheet.stamp(x, y, [["qP"], ["qq"], ["q"], ["q.", ".P"], ["Pq"]][Math.floor(roll() * 5)], L, roll() < 0.5);
      }
    }
    const wall = c.terraces.find((a) => t.ty * 16 + 16 === a.y && t.tx * 16 >= a.x0 && t.tx * 16 < a.x1);
    if (wall) gutter(c, wall, t.tx * 16 + 14 + Math.floor(roll() * 10), 15 + Math.floor(roll() * 9));
  }
}
/** What falls over a wall is blown along the foot of it, and lies there in a long low bank. */
function gutter(c, wall, cx, half) {
  for (let u = -half; u <= half; u++) {
    const x = cx + u;
    if (x < wall.x0 || x >= wall.x1) continue;
    const y0 = wall.top[x - wall.x0] + 12;
    const deep = (1 - (u * u) / (half * half)) * 3.6 + c.fine[y0 * c.w + x] * 1.3;
    for (let v = 0; v < deep; v++) c.sheet.put(x, y0 + v, v + 1 >= deep ? K.pinkL : hash(x >> 1, y0 + v, 351) % 5 === 0 ? K.pinkL : hash(x, y0 + v, 352) % 4 === 0 ? K.white : K.pinkP);
    if (deep > 1) c.shade(x + 1, y0 + Math.ceil(deep));
  }
}

/** Every tree throws a dapple of shade, and where many stand together the dapples join into the floor of a wood. */
function woods(c) {
  const { w, h, sheet, grass, p } = c;
  const px = sheet.c;
  const dim = new Float32Array(w * h);
  for (const t of p.standing) {
    if (!/^(tree|pine|palm)/.test(t.name) || t.m !== M.grass) continue;
    const cx = t.tx * 16 + 10;
    const cy = t.ty * 16 + 12;
    const [rx, ry] = t.name.startsWith("pine") ? [13, 7] : t.name.startsWith("palm") ? [12, 6] : [19, 10];
    for (let y = -ry; y <= ry; y++)
      for (let x = -rx; x <= rx; x++) {
        const X = cx + x;
        const Y = cy + y;
        if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
        const d = 1 - (x * x) / (rx * rx) - (y * y) / (ry * ry);
        if (d > 0) dim[Y * w + X] += d * 1.2;
      }
  }
  // Under the woods round the map it never gets quite light.
  const wood = blur(c.mask((m, tx, ty) => p.zoneAt(tx, ty) === Z.woods), w, h, 13, 2);
  const bays = lumps(w, h, 29, 331); // where the light reaches in and where the shade comes out
  for (let i = 0; i < dim.length; i++) if (wood[i] > 0.04) dim[i] += Math.max(0, Math.min(0.95, (wood[i] + bays[i] * 0.8 * Math.min(1, wood[i] * 3, (1 - wood[i]) * 3) - 0.46) * 4 + 0.5));
  c.dim = dim;
  for (let i = 0; i < dim.length; i++) {
    if (dim[i] < 0.12 || !grass[i]) continue;
    // Its outline wanders, but less and less towards the rim, so no patch ever ends in a straight side.
    const v = dim[i] + (c.fine[i] * 0.22 + c.rough[i] * 0.36) * Math.min(1, dim[i] * 2);
    if (v > 0.52) px[i] = K.g2;
  }
  // The wood's floor: ferns, last year's leaves, a glint of light that gets through.
  scatter(0, 0, w, h, 9, 8, 330, (x, y, roll) => {
    const i = y * w + x;
    if (!grass[i] || px[i] !== K.g2 || dim[i] < 0.9) return;
    const r = roll();
    const ok = (X, Y) => X < w && Y < h && px[Y * w + X] === K.g2;
    if (r < 0.32) sheet.stamp(x, y, [["1.1", ".1."], ["11"], ["1..", ".11"]][Math.floor(roll() * 3)], L, roll() < 0.5, ok);
    else if (r < 0.42) sheet.stamp(x, y, ["33.", ".33"], L, roll() < 0.5, ok);
  });
}

/**
 * The hill mows its lawns in broad stripes: leaning one way in the grounds of the House, the other way in the gardens
 * round it. Nobody mows under the trees.
 */
function mow(c) {
  const { w, h, grass, dim, p, sheet } = c;
  const px = sheet.c;
  const house = p.things.find((t) => t.name === "b.the_house");
  let foot = house ? house.ty + house.h : 0;
  while (house && p.real(house.tx, foot) && !(p.isLane(p.ground(house.tx - 2, foot)) && p.isLane(p.ground(house.tx - 1, foot)))) foot++;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!grass[i] || px[i] !== K.g3 || dim[i] >= 0.12 || p.zoneAt(x >> 4, y >> 4) !== Z.heights) continue;
      const grounds = house && y < foot * 16 && x >= (house.tx - 1.5) * 16 && x < (house.tx + house.w + 1.5) * 16; // as far as its fences
      // A step over every second row, and no two blades end on the same line.
      const along = grounds ? x + (y >> 1) : x - (y >> 1);
      if (((along + (hash(y >> 1, along >> 4, 335) % 3)) >> 4) & 1) px[i] = K.g2h;
    }
}

/**
 * A lawn with room in it is a meadow in the making: wide patches of clover, half a step darker and lobed like a cloud.
 * On the big lawn by the square the grass stands longer along the road and round the palms.
 */
function meadow(c, on) {
  const { p, w, h, sheet, grass } = c;
  const px = sheet.c;
  const free = c.mask((m, tx, ty) => m === M.grass && "gf".includes(p.letter(tx, ty)) && !p.thing(tx, ty));
  const room = (c.room = blur(free, w, h, 15, 2)); // 1 in the middle of a wide lawn, about half of that in a gap between two houses
  const patch = lumps(w, h, 43, 305);
  const CLOVER = [["22.", ".22"], ["2.2", ".2."], [".2", "22"]];
  const mown = (i) => p.zoneAt((i % w) >> 4, Math.floor(i / w) >> 4) === Z.heights;
  for (let i = 0; i < room.length; i++) if (room[i] > 0.6 && px[i] === K.g3 && patch[i] + c.rough[i] * 0.28 + Math.min(0, room[i] - 0.86) * 4 > 0.2 && !mown(i)) px[i] = K.g2h;
  scatter(0, 0, w, h, 9, 7, 306, (x, y, roll) => {
    const i = y * w + x;
    if (px[i] !== K.g2h || room[i] < 0.6 || px[i + 3 + 2 * w] !== K.g2h || mown(i)) return;
    const r = roll();
    if (r < 0.5) sheet.stamp(x, y, CLOVER[Math.floor(roll() * 3)], L, roll() < 0.5);
    else if (r < 0.6) sheet.stamp(x, y, [".q", "qP"], L);
  });
  // Nobody mows right up to a kerb.
  for (const r of c.runs) {
    if (r.m !== M.road || r.dy >= 0 || c.zone(r.from, r.line + 20) !== Z.front) continue;
    const roll = dice(r.a, r.from, 308);
    for (let x = r.from + 12; x < r.to - 16; x += 9 + Math.floor(roll() * roll() * 46)) {
      const art = LONG[Math.floor(roll() * LONG.length)];
      const y = r.line + 2 + Math.floor(roll() * 3);
      if (on(x - 1, y) && on(x + art[0].length, y + art.length) && grass[(y - 2) * w + x]) sheet.stamp(x, y, art, L, roll() < 0.5);
    }
  }
  for (const t of p.standing) {
    if (!t.name.startsWith("palm") || t.m !== M.grass) continue;
    const roll = dice(t.tx, t.ty, 309);
    for (const dx of [-9, 10, 17].slice(0, 2 + Math.floor(roll() * 2))) {
      const [x, y] = [t.tx * 16 + 5 + dx + Math.floor(roll() * 4), t.ty * 16 + 10 + Math.floor(roll() * 5)];
      const art = LONG[Math.floor(roll() * LONG.length)];
      if (on(x - 1, y) && on(x + art[0].length, y + art.length)) sheet.stamp(x, y, art, L, dx > 0);
    }
  }
}
/** Grass left to grow: blades that bend at the tip. */
const LONG = [
  ["4...4.4.", ".4.43.4.", ".33.332.", "..23322.", "...222.."],
  ["..4.4..", "4..33.4", ".3.332.", "..2322.", "..222.."],
  [".4..4", "..434", ".332.", "..22."],
];

/** Daisies on the lawn by the square: none along the road, then in drifts that thicken towards the people. */
function daisies(c, on) {
  const { p, w, h, sheet, room } = c;
  const plain = (x, y) => on(x, y) && [K.g3, K.g2h].includes(sheet.at(x, y));
  const square = (tx, ty) => {
    let d = 0;
    while (d < 7 && p.real(tx, ty + d) && p.ground(tx, ty + d) === M.grass) d++;
    return p.ground(tx, ty + d) === M.pave && p.zoneAt(tx, ty + d) === Z.front ? d : 9;
  };
  scatter(0, 0, w, h, 10, 8, 307, (x, y, roll) => {
    if (room[y * w + x] < 0.4 || p.thing(x >> 4, y >> 4) || ![[-1, -1], [5, -1], [-1, 5], [5, 5], [2, 2]].every(([u, v]) => plain(x + u, y + v))) return;
    const near = 1 - (square(x >> 4, y >> 4) - (y & 15) / 16) / 5.5;
    if (near <= 0 || roll() > near * (near * 0.5 + c.slow[y * w + x] * 1.5)) return;
    const art = roll() < 0.4 ? FLOWERS.daisy[0] : [".w.", "wyw", ".c."];
    sheet.stamp(x, y + art.length - 1, art[0].length > 3 ? ["2..22", ".222."] : ["2.22", ".22."], L);
    sheet.stamp(x, y, art, L);
  });
}

/** Tufts come in drifts: half a dozen together, then a few tiles of plain grass. */
function drifts(c, on) {
  const { w, h, sheet, broad } = c;
  const open = (x, y, art) => on(x - 1, y - 1) && on(x + art[0].length, y - 1) && on(x - 1, y + art.length + 1) && on(x + art[0].length, y + art.length + 1);
  scatter(0, 0, w, h, 56, 40, 301, (cx, cy, roll) => {
    const thick = on(cx, cy) ? broad[cy * w + cx] : 0;
    if (roll() < 0.3 - thick * 0.3) return;
    const n = 4 + Math.floor(roll() * 4 + thick * 2);
    const at = [];
    for (let k = 0; k < n; k++) {
      const x = cx + Math.floor((roll() + roll() - 1) * 24);
      const y = cy + Math.floor((roll() + roll() - 1) * 14);
      const kinds = thick && c.p.zoneAt(cx >> 4, cy >> 4) === Z.docks ? MARRAM : TUFTS;
      const art = kinds[Math.floor(roll() * kinds.length)];
      if (!open(x, y, art) || at.some(([a, b]) => Math.abs(a - x) < 8 && Math.abs(b - y) < 5)) continue;
      at.push([x, y, art, roll() < 0.5]);
    }
    at.sort((a, b) => a[1] - b[1]);
    for (const [x, y, art, flip] of at) sheet.stamp(x, y, art, L, flip && art.length < 5);
    for (let k = 0; k < n; k++) {
      const x = cx + Math.floor((roll() - 0.5) * 40);
      const y = cy + Math.floor((roll() - 0.5) * 26);
      const art = BLADES[Math.floor(roll() * BLADES.length)];
      if (open(x, y, art) && !at.some(([a, b]) => Math.abs(a - x) < 8 && Math.abs(b - y) < 5)) sheet.stamp(x, y, art, L, roll() < 0.5);
    }
  });
}

/**
 * The map's own flower tiles. Those that lie near each other make one drift, all of one kind: open blooms crowd round its
 * middle, small ones straggle at its edge, and between two drifts there is nothing but grass.
 */
function flowers(c, on) {
  const { p, sheet } = c;
  const left = [];
  for (let ty = 0; ty < p.rows; ty++) for (let tx = 0; tx < p.cols; tx++) if (p.letter(tx, ty) === "f" && p.ground(tx, ty) === M.grass) left.push([tx, ty]);
  while (left.length) {
    const [tx, ty] = left[0];
    const mine = left.filter(([a, b]) => Math.abs(a - tx) < 3 && b - ty < 3 && p.zoneAt(a, b) === p.zoneAt(tx, ty)).slice(0, 4);
    for (const t of mine) left.splice(left.indexOf(t), 1);
    const roll = dice(tx, ty, 310);
    const kinds = GROWS[p.zoneAt(tx, ty)];
    const kind = FLOWERS[kinds[Math.floor(roll() * kinds.length)]];
    const cx = (mine.reduce((n, t) => n + t[0], 0) / mine.length) * 16 + 8;
    const cy = (mine.reduce((n, t) => n + t[1], 0) / mine.length) * 16 + 8;
    const spots = [];
    for (const [a, b] of mine)
      for (let k = 0, tries = 0; k < 4 && tries < 24; tries++) {
        // Every tile's own flowers, drawn towards the middle of the drift.
        const x = Math.round((a * 16 + 8) * 0.6 + cx * 0.4 + (roll() + roll() - 1) * 11) - 2;
        const y = Math.round((b * 16 + 8) * 0.6 + cy * 0.4 + (roll() + roll() - 1) * 8) - 2;
        if (!on(x - 1, y) || !on(x + 4, y + 4) || spots.some(([u, v]) => Math.abs(u - x) < 5 && Math.abs(v - y) < 4)) continue;
        spots.push([x, y, (x - cx) * (x - cx) + (y - cy) * (y - cy) * 2]);
        k++;
      }
    const open = spots.map((s) => s[2]).sort((a, b) => a - b)[Math.ceil(spots.length * 0.55) - 1];
    spots.sort((a, b) => a[1] - b[1]);
    for (const [x, y, d] of spots) {
      const art = kind[d <= open ? 0 : 1];
      sheet.stamp(x - 1, y + art.length - 2, art[0].length > 3 ? ["2...2", ".2222"] : ["2.2", ".22"], L, (x & 1) === 1, on);
      sheet.stamp(x, y, art, L, ((x ^ y) & 1) === 1);
    }
  }
}

// ---- the grass's own edge ----
/**
 * One clean line all the way round: dark where the turf ends towards us and throws a hair of shade on what lies below,
 * lighter at the back and the sides. All that hangs over it is the sprigs.
 */
function lip(c) {
  const { w, h, sheet, grass, hard } = c;
  const px = sheet.c;
  const bare = (i) => !grass[i] && px[i];
  const shaded = [];
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (!hard[i]) continue;
      if (!grass[i]) {
        if (px[i] && (grass[i - w] || grass[i - 1]) && hard[i] !== M.lake) shaded.push(i);
        continue;
      }
      if (bare(i + w)) {
        px[i] = K.g1;
        if (grass[i - w]) px[i - w] = K.g2;
      } else if (hard[i] !== M.lake && (bare(i + 1) || bare(i - w) || bare(i - 1))) px[i] = K.g2; // the lake's near bank is the water's own
    }
  for (const i of shaded) c.shade(i % w, (i / w) | 0);
}

/** A curled clump of leaves lying over whatever the grass meets: hanging down, standing up, or leaning out to the right. */
const HANG = [
  ["...3333333...", ".44332233443.", "4333213312334", "43321.432.1233", "321...432...12", "21....432....1", "1.....332.....", "......21......"],
  ["..33333...", ".3432443..", "3321.43343", "321...3224", "21.....212", "1........1"],
  [".33333.", "3432443", "321.332", "21...21", "1....1."],
  [".3333333.", "344324433", "443214432", "43321.4332", "3321..3321", ".21...221.", "......1..."],
];
const STAND = [
  [".....4.....", "4...43...44", "34..433.433", ".334332332.", ".2334323321", "..22333221.", "...12221..."],
  ["4......4", "34..4.43", ".334343.", ".2343321", "..23321."],
  ["..4....", "4.43.44", "3343433", ".233332", "..2221."],
];
const LEAN = [
  ["..444..", ".433344", "4332233", "332..23", "34444.2", "4333344", "3322233", "332..23", ".32...2"],
  [".444..", "433344", "332233", "33...2", ".3444.", "433334", "32..23", "2....2"],
];
function sprigs(c, on) {
  const { sheet, h, w } = c;
  const ok = (x, y) => x >= 0 && y >= 0 && x < w && y < h && sheet.at(x, y) > 0;
  const over = (x, y) => {
    if (ok(x, y) && !on(x, y)) c.shade(x, y);
  };
  for (const r of c.runs) {
    if (r.m === M.lake || r.m === M.sand || r.slim || (r.m === M.road && r.dy > 0 && c.terraceAt(r.from, r.line))) continue;
    const roll = dice(r.a, r.from, 340 + r.side);
    for (let at = r.from + 5 + Math.floor(roll() * 26); at < r.to - 5; at += 38 + Math.floor(roll() * 34)) {
      // Where the grass really ends here.
      let v = r.line - (r.dx + r.dy) * 9;
      const spot = (k) => (r.flat ? [at, k] : [k, at]);
      if (!on(...spot(v))) continue;
      while (on(...spot(v + r.dx + r.dy))) v += r.dx + r.dy;
      const [x, y] = spot(v);
      const wild = roll() < 0.3;
      if (!c.clear(x - 9, y - 9, x + 9, y + 9)) continue;
      if (wild) {
        clump(c, x - r.dx * 2, y - r.dy * 2, r.flat ? 1 : 0, 2 + Math.floor(roll() * 2), { zone: c.zone(x, y), salt: Math.floor(roll() * 60), over });
        continue;
      }
      const set = r.dy > 0 ? HANG : r.dy < 0 ? STAND : LEAN;
      const art = set[Math.floor(roll() * set.length)];
      const wide = art[0].length;
      const X = r.flat ? x - (wide >> 1) : r.dx > 0 ? x - 1 : x - wide + 2;
      const Y = r.dy > 0 ? y - 1 : r.dy < 0 ? y - art.length + 2 : y - (art.length >> 1);
      const flip = r.flat ? roll() < 0.5 : r.dx < 0;
      // Its shade first, a pixel down and to the right.
      art.forEach((row, j) => [...row].forEach((ch, i) => ch !== "." && art[j + 1]?.[i] !== undefined && over(X + (flip ? row.length - 1 - i : i) + 1, Y + j + 1)));
      sheet.stamp(X, Y, art, L, flip, ok);
    }
  }
}
