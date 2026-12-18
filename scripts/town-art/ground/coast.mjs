/**
 * The west coast. The map stops at column 0 and the sea runs on past it (a phone on its side looks out over it), so the
 * last column of land is cut as a shore, the south beach's edge turned on its side: the turf gives way to a lip of wet
 * sand and stones, the foam lies along that in round lobes that meet in points, and every few tiles rocks break the
 * line. Where the main road comes down to the water it ends in a slip for the ferry: its kerbs turn in, and setts run on
 * down into the sea.
 *
 * findCoast says where all that lies, before anything is painted; layCoast puts down the water and the sand before the
 * grass, so that the turf's own edge is drawn against them; dressCoast adds the rocks, the slip and what the tide leaves.
 */
import { DIM, K, dice, pick } from "./paint.mjs";
import { M } from "./plan.mjs";
import { openSea } from "./sea.mjs";
import { BOULDER, boulder } from "./seawall.mjs";

/** How much narrower than its road a slip is, on each side. */
const INSET = 6;
const ease = (t) => t * t * (3 - 2 * t);

export function findCoast(c) {
  const { p, w, h } = c;
  const ashore = (y) => p.letter(0, y >> 4) !== "~";
  // ---- the slips: a road that runs on off the west edge ----
  const slips = p.roads.filter((r) => r.across && r.x0 === 0).map((r) => ({ y0: r.y0 * 16, y1: (r.y1 + 1) * 16 }));
  /** How far in from the road's own edge its surface lies at x: the kerbs turn in over the last tile before the slip. */
  const inset = (x) => (x < 16 ? INSET : x < 32 ? Math.round(INSET * ease((32 - x) / 16)) : 0);
  const slipAt = (y) => slips.find((s) => y >= s.y0 && y < s.y1) ?? null;

  // ---- the line: where the turf ends, and where the water does ----
  // The swash: lobes 10 to 26 pixels long, each as deep as the wave that left it.
  const reach = new Float32Array(h);
  for (let y0 = 0, k = 0; y0 < h; k++) {
    const roll = dice(k, 1, 870);
    const long = 10 + Math.floor(roll() * 17);
    const deep = 0.7 + roll() * 1.7;
    for (let y = y0; y < Math.min(h, y0 + long); y++) {
      const t = ((y - y0 + 0.5) / long) * 2 - 1;
      reach[y] = deep * (1 - t * t);
    }
    y0 += long;
  }
  // Coves where the turf draws back: one every eight or so tiles, and wherever rocks have been set down on the edge.
  const cove = new Float32Array(h);
  const bay = (y0, y1, deep, soft) => {
    for (let y = Math.max(0, y0 - soft); y < Math.min(h, y1 + soft); y++) {
      const t = y < y0 ? (y - y0 + soft) / soft : y >= y1 ? (y1 + soft - y) / soft : 1;
      cove[y] = Math.max(cove[y], deep * ease(Math.max(0, Math.min(1, t))));
    }
  };
  for (let y = 40 + pick(1, 2, 60, 871); y < h; y += 110 + pick(y, 3, 50, 872)) if (!slipAt(y) && !slipAt(y + 20)) bay(y, y + 6 + pick(y, 4, 10, 873), 2.5 + pick(y, 5, 3, 874), 12);
  const rocks = p.standing.filter((t) => t.name.startsWith("rocks") && t.tx === 0);
  for (const t of rocks) bay(t.ty * 16 + 8, (t.ty + t.h) * 16 - 6, 8, 8);
  // Stretches where the lip is shingle instead of sand: every so often for a few tiles.
  const stony = new Uint8Array(h);
  for (let y0 = 0, k = 0; y0 < h; k++) {
    const roll = dice(k, 12, 886);
    const long = 30 + Math.floor(roll() * 70);
    if (k % 2 && roll() < 0.8) stony.fill(1, y0, Math.min(h, y0 + long));
    y0 += long;
  }

  const turf = new Float32Array(h);
  const sea = new Float32Array(h);
  for (let y = 0; y < h; y++) {
    const n = c.slow[y * w + 3] * 0.55 + c.broad[y * w + 3] * 0.6 + c.rough[y * w + 3] * 0.2;
    turf[y] = Math.max(6, Math.min(30, 9.5 + n * 2.2 + cove[y]));
    // The lip between the water and the turf is three to five pixels deep: deepest at the points between the lobes.
    sea[y] = Math.max(1, Math.round(turf[y] - 5 + Math.min(2, reach[y]) + Math.min(cove[y], 8) * 0.6));
    turf[y] = Math.round(turf[y]);
  }
  // ---- what each pixel of the strip is ----
  // (A beach that reaches the edge has its shore painted with the south beach's own, round the corner: shore.mjs.)
  const lip = new Uint8Array(w * h); // 1 water, 2 the lip of sand, 3 a pocket of turf beside a slip
  for (let y = 0; y < h; y++) {
    if (!ashore(y) || c.tile(0, y) === M.sand) continue;
    const s = slipAt(y);
    for (let x = 0; x < 32; x++) {
      const i = y * w + x;
      if (s) {
        const io = inset(x);
        const pocket = io && (y < s.y0 + io || y >= s.y1 - io);
        if (!pocket) continue; // the road's, down to the water: the slip is painted over it
        if (x >= turf[y]) {
          lip[i] = 3;
          continue;
        }
      } else if (x >= turf[y]) continue;
      lip[i] = x < sea[y] ? 1 : 2;
    }
  }
  // The turf keeps off the strip, and its edge knows what lies past it.
  for (let i = 0; i < lip.length; i++) {
    if (!lip[i]) continue;
    if (lip[i] === 3) {
      c.grass[i] = 1;
      continue;
    }
    c.grass[i] = 0;
    c.hard[i] = M.sand;
    for (let u = 1; u < 4; u++) if (c.grass[i + u]) c.hard[i + u] ||= M.sand;
  }
  c.coast = { slips, turf, sea, reach, lip, inset, rocks, stony };
}

/** Is (x, y) off the road for the road's painter: a pocket of turf where a kerb turns in, or the strip of shore? */
export const offRoad = (c, i) => c.coast.lip[i] > 0;

/** The water and the sand, before the turf is laid against them. */
export function layCoast(c) {
  const { w, h, sheet } = c;
  const { lip, sea, reach, stony } = c.coast;
  const px = sheet.c;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < 32; x++) {
      const i = y * w + x;
      if (c.water[i]) continue; // the south beach's own shallows
      if (lip[i] === 1) {
        px[i] = water(x, y, sea[y], reach[y]);
      } else if (lip[i] === 2) {
        const u = x - sea[y];
        const beach = c.tile(x, y) === M.sand;
        // On the beach the lip is the wet end of the sand that is there already.
        if (beach && u > 3) continue;
        px[i] = stony[y] && !beach ? shingle(x, y, u) : u === 0 ? K.s4 : u < 3 ? K.sand1 : u === 3 ? K.sand1h : K.sand2;
      }
    }
}

/** A pixel of the water `sea - x` pixels out from the land: foam, a band of pale water, then the open sea. */
function water(x, y, sea, reach) {
  const d = sea - x;
  // The foam is thickest where the wave has come furthest, and breaks at the points between the lobes.
  const foam = reach > 1.4 ? 2 : 1;
  if (d <= foam) return reach < 0.3 ? K.sea4 : K.white;
  if (d <= foam + 1) return K.sea4;
  // Then the shallows, as on the south beach, never on the map's last pixel, where the moving water takes over.
  if (x >= 1 && d <= foam + 2) return K.sea3;
  if (x >= 1 && d <= foam + 3 + (reach > 1 ? 1 : 0)) return K.sea2h;
  return openSea(x, y);
}

/** Shingle: pebbles three wide and two deep, each lit on its upper left, darker and wet where the sea reaches. */
const PEBBLE = [
  [K.stone2h, K.stone2, K.stone1h],
  [K.stone3, K.stone2h, K.stone2],
  [K.stone3, K.stone2, K.stone2],
  [K.cream, K.stone3, K.stone2h],
];
function shingle(x, y, u) {
  const shift = (y >> 1) & 1 ? 2 : 0;
  const cell = Math.floor((x + shift) / 3);
  const [lx, ly] = [(x + shift) % 3, y & 1];
  const [lit, face, under] = PEBBLE[pick(cell, y >> 1, 4, 887)];
  const k = lx === 0 && ly === 0 ? lit : ly === 1 ? under : face;
  return u < 2 ? DIM[k] : k;
}

/** After the grass: the shade of the wood, rocks along the edge, what the tide leaves, the turf's tufts, the slips. */
export function dressCoast(c) {
  const { w, h, sheet } = c;
  const { lip, sea, turf, slips } = c.coast;
  const px = sheet.c;
  // Under the wood the sand is in shade too.
  for (let i = 0; i < lip.length; i++) if (lip[i] === 2 && c.dim?.[i] > 0.6) px[i] = DIM[px[i]];

  // Rocks, every three to six tiles: one big one with smaller ones about it, the sea breaking round their feet.
  const rock = new Uint8Array(w * h);
  const stone = (x, y, size, flip) => {
    boulder(c, x, y, size, flip);
    BOULDER[size].forEach((row, j) => [...row].forEach((ch, u) => ch !== "." && x + u >= 0 && (rock[(y + j) * w + x + u] = 1)));
  };
  const clear = (y) => !slips.some((s) => y > s.y0 - 30 && y < s.y1 + 14) && lip[Math.min(h - 1, y + 6) * w] && !c.water[Math.min(h - 1, y + 14) * w + 4];
  for (let y = 26 + pick(2, 2, 30, 875); y < h - 16; y += 50 + pick(y, 6, 44, 876)) {
    if (!clear(y) || c.coast.rocks.some((t) => y > t.ty * 16 - 20 && y < (t.ty + t.h) * 16 + 8)) continue;
    const roll = dice(y, 7, 877);
    const big = roll() < 0.45;
    const x = sea[y + 4] - (big ? 6 : 4);
    if (big) {
      stone(x, y, 0, roll() < 0.3);
      if (roll() < 0.7) stone(x + 8 + Math.floor(roll() * 3), y + 7, 2, roll() < 0.5);
    } else {
      stone(x, y, 1, roll() < 0.5);
      if (roll() < 0.6) stone(x - 2 + Math.floor(roll() * 3), y - 4 - Math.floor(roll() * 2), 2, roll() < 0.5);
    }
  }
  // Foam round every stone that stands in the water, and a pale ring outside it.
  for (let y = 1; y < h - 1; y++)
    for (let x = 0; x < 30; x++) {
      const i = y * w + x;
      if (lip[i] !== 1 || rock[i] || c.water[i]) continue;
      let near = 9;
      for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) if (x + u >= 0 && rock[(y + v) * w + x + u]) near = Math.min(near, Math.max(Math.abs(u), Math.abs(v)));
      if (near === 1) px[i] = K.white;
      else if (near === 2 && px[i] !== K.white) px[i] = K.sea4;
    }

  // What the tide leaves on the lip: pebbles in twos and threes, a shell, a strand of weed.
  const LEFT = [["nN"], ["Nn.", ".nN"], ["wc"], ["oG"], ["nNn"], ["p", "P"]];
  const INK = { n: K.stone2, N: K.stone1, w: K.white, c: K.cream, o: K.olive1, G: K.leaf1, p: K.pinkP, P: K.pinkL };
  const sandy = (x, y) => x >= 0 && y >= 0 && x < 32 && y < h && lip[y * w + x] === 2 && !rock[y * w + x] && x > sea[y];
  for (let y = 4; y < h - 4; y += 7 + pick(y, 8, 9, 878)) {
    const roll = dice(y, 9, 879);
    const art = LEFT[Math.floor(roll() * LEFT.length)];
    const x = sea[y] + 1 + Math.floor(roll() * 2);
    if (art.every((row, j) => [...row].every((ch, u) => ch === "." || sandy(x + u, y + j)))) sheet.stamp(x, y, art, INK);
  }

  // The turf's edge is never clean: blades lean out over the sand, and sea pinks have taken hold here and there.
  const TUFTS = [["4...", ".4.4", "..43", "..32"], ["4..4.", ".4.34", "..322"], [".4..", "4.4.", ".343", "..22"]];
  const THRIFT = [[".qP.", "qPPp", ".pp3", "..32"], ["qP..", "Ppq.", ".p43", "..22"]];
  const L = { 1: K.g1, 2: K.g2, 3: K.g3, 4: K.g4, q: K.pinkP, P: K.pinkL, p: K.pink };
  for (let y = 6; y < h - 6; y += 12 + pick(y, 10, 20, 880)) {
    const t = turf[y];
    if (lip[y * w + t - 1] !== 2 || !c.grass[y * w + t] || !c.grass[(y + 3) * w + t]) continue;
    const roll = dice(y, 11, 881);
    const art = roll() < 0.22 ? THRIFT[Math.floor(roll() * THRIFT.length)] : TUFTS[Math.floor(roll() * TUFTS.length)];
    const x = t - art[0].length + 2;
    if (rock[y * w + x] || rock[(y + 3) * w + x]) continue;
    sheet.stamp(x, y - art.length + 3, art, L);
  }
  for (const s of slips) slip(c, s);
}

/**
 * The slip: two courses of kerb that run on down the sides, setts between them laid across the slope, wet and weedy
 * where the water comes and goes, foam at its foot. The north wall stands higher the further down it goes, and shades
 * the setts under it.
 */
function slip(c, s) {
  const { w, sheet } = c;
  const px = sheet.c;
  // Between the kerbs the road's painter has run on down the sides (five rows on the north, four on the south).
  const top = s.y0 + INSET + 5;
  const low = s.y1 - INSET - 5;
  for (let y = top; y <= low; y++) {
    // Where the water stands on the slope, and its foam: a pixel or two, never quite straight.
    const sea = 3 + (pick(y >> 1, s.y0, 4, 885) & 1);
    const foam = sea - 1 - (pick(y, s.y0, 3, 882) === 0 ? 1 : 0);
    for (let x = 0; x < 16; x++) {
      const i = y * w + x;
      // The north wall stands higher the further down it goes, and shades the setts under it.
      const face = Math.floor((17 - x) / 5);
      if (y < top + face) {
        px[i] = y === top + face - 1 ? K.stone0 : K.stone1;
        continue;
      }
      // Setts in courses across the slope, five wide and nine long, each course half a sett on from the last.
      const course = Math.floor((x + 1) / 5);
      const lx = (x + 1) % 5;
      const along = y - s.y0 + (course & 1 ? 4 : 0) + pick(course, s.y0, 3, 883);
      const ly = along % 9;
      const joint = ly === 0 || lx === 4;
      const lit = ly === 1 && lx < 2;
      const wet = course === 0 || (course === 1 && pick(Math.floor(along / 9), course, 2, 884) === 0);
      let k = joint ? (wet ? K.slate2 : K.road0) : lit ? (wet ? K.sea4 : K.road1) : wet ? K.road0 : K.road0h;
      // Weed on the setts the tide covers.
      if (course === 0 && !joint && pick(Math.floor(along / 9), 5, 3, 884) === 0) k = lit ? K.g2 : K.g1;
      if (y - top - face < 2 && !joint) k = DIM[k];
      // Where the asphalt ends.
      if (x === 15) k = K.road0;
      // The last of each wave: a wash over the setts, the foam, then the sea.
      if (x < foam) k = openSea(x, y);
      else if (x < sea) k = K.white;
      else if (x < sea + 2 && !joint) k = K.sea3;
      px[i] = k;
    }
  }
}
