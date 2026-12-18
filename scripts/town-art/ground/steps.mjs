/**
 * Doorsteps, and the ground that feet have worn: in front of every door on a lane (a road's doors have their pavement,
 * road.mjs), each neighbourhood with a step of its own; a round of setts about the well; and bare earth where people stand
 * about on the grass.
 */
import { K, dice, hash } from "./paint.mjs";
import { wheel } from "./inlays.mjs";
import { M } from "./plan.mjs";

export function paintSteps(c) {
  const { p } = c;
  for (const d of p.doors) {
    if (!d.open) continue;
    if (d.m !== M.road) for (let y = d.y; y < d.y + 14; y++) for (let x = d.x - 18; x < d.x + 18; x++) if (c.sheet.at(x, y)) c.grass[y * c.w + x] = 0;
    if (d.m === M.pave) slab(c, d, 15, 5, PAVED);
    else if (d.m === M.path) setts(c, d);
    else if (d.m === M.cobble) slab(c, d, 14, 6, SETT);
    else if (d.m === M.flag) slab(c, d, 17, 5, FLAG);
    else if (d.m === M.board) ramp(c, d);
    else if (d.m === M.sand) slats(c, d);
  }
  for (const t of p.standing) if (t.name === "well" && t.m === M.grass) apron(c, (t.tx + t.w / 2) * 16, (t.ty + t.h) * 16 - 10);
}

/** Two rings of setts about the foot of the well, where buckets have been set down for four hundred years. */
function apron(c, cx, cy) {
  const FLAT = 1.6;
  const far = 28;
  for (let y = -far; y <= far; y++)
    for (let x = -far - 3; x <= far + 3; x++) {
      const r = Math.sqrt((x + 0.5) * (x + 0.5) + (y + 0.5) * (y + 0.5) * FLAT * FLAT);
      const i = (cy + y) * c.w + cx + x;
      if (r < far + 4 && c.tile(cx + x, cy + y) === M.grass) c.hard[i] = M.cobble; // for the turf's edge
      if (r < far) c.grass[i] = 0;
    }
  wheel(c, cx, cy, [{ to: 15, n: 12, tones: [K.stone2] }, { to: 21.5, n: 22, tones: [K.stone2h, K.stone3, K.stone2h, K.plum4] }, { to: far, n: 30, tones: [K.stone2, K.stone2h, K.stone2] }], { flat: FLAT, can: (x, y) => c.grass[y * c.w + x] === 0 });
}

/**
 * A step is one tone off the ground it lies on, never a pale label on it: by day it reads by its shape (a lit lip, a
 * front edge in shade, the shadow it throws), and at night a door's pool lights it as it lights the ground.
 * `joint` the line round it, `lip` its lit top edge, `face` its top, `worn` the hollow feet have made, `edge` and `riser`
 * its front, `sett` the small stones its ends are broken into.
 */
const SETT = { joint: K.stone1h, lip: K.stone3, face: K.stone2, worn: K.stone2h, edge: K.stone1h, riser: K.stone1, sett: K.stone2 };
const FLAG = { joint: K.stone1, lip: K.stone3, face: K.stone2h, worn: K.stone2, edge: K.stone2, riser: K.stone1, sett: K.stone2 };
const PAVED = { joint: K.stone2, lip: K.cream, face: K.stone3, worn: K.stone2h, edge: K.stone2h, riser: K.stone2, sett: K.stone2h };
/** How far in from each end of a step its end stones reach. */
const END = 5;

/** One long stone with a small one at each end, so that it sits among the stones round it. Never wider than its wall. */
function slab(c, d, half, deep, tone) {
  const { sheet } = c;
  const x0 = Math.max(d.x - half, d.bx + 2);
  const x1 = Math.min(d.x + half, d.bx + d.w - 2);
  for (let y = 0; y < deep + 3; y++)
    for (let X = x0; X < x1; X++) {
      const Y = d.y + y;
      const u = Math.min(X - x0, x1 - 1 - X); // how far in from the nearer end
      const left = X - x0 < x1 - 1 - X;
      let k;
      if (u < END) {
        // An end stone: a row lower and a row shorter than the step, lit on its upper left, its outer corners round.
        if (y < 1 || y > deep) continue;
        const round = u === 0 && (y === 1 || y === deep);
        if (round) continue;
        if (y === 1 || u === 0 || u === END - 1) k = tone.joint;
        else if (y === deep) k = tone.riser;
        else if (y === 2 && (left ? u === 1 : u === END - 2)) k = tone.lip;
        else k = tone.sett;
        // Its shadow, down and to the right.
        if (y === deep && !left) sheet.darken(X + 1, Y);
      } else if (y === 0) k = tone.joint;
      else if (y === 1) k = tone.lip;
      else if (y < deep) k = Math.abs(X - d.x) < 6 + (hash(y, d.x, 900) & 1) && y > 2 ? tone.worn : tone.face;
      else if (y === deep) k = tone.edge;
      else if (y === deep + 1) k = tone.riser;
      else {
        // The shadow it throws. A plum-coloured stone in the shade would be the loudest thing in the street.
        if (sheet.at(X, Y) === K.plum4) sheet.put(X, Y, K.stone1);
        else sheet.darken(X, Y);
        continue;
      }
      sheet.put(X, Y, k);
    }
}

/**
 * Gardenside: half a wheel of small setts, and no two neighbours have the same one. Like the steps, in stone a tone off
 * the gravel and not in white, so a door's light at night falls on it as on the walk; only its middle has a colour.
 */
const HALVES = [
  [{ to: 5, n: 1, tones: [K.yellow] }, { to: 10.5, n: 12, tones: [K.stone3, K.stone2h] }, { to: 16, n: 20, tones: [K.stone2, K.stone2h, K.stone2h] }],
  [{ to: 4.5, n: 1, tones: [K.pinkL] }, { to: 9.5, n: 10, tones: [K.pinkP, K.plum4] }, { to: 13, n: 18, tones: [K.stone2h, K.stone3] }, { to: 17, n: 24, tones: [K.stone2, K.stone2h] }],
  [{ to: 7, n: 8, tones: [K.lilacP, K.lilac] }, { to: 12, n: 16, tones: [K.stone2h, K.stone3] }, { to: 16, n: 22, tones: [K.lilacP, K.stone2h] }],
];
function setts(c, d) {
  wheel(c, d.x, d.y, HALVES[(d.x >> 4) % HALVES.length], { flat: 1.32, span: 180, joint: K.stone1h });
}

/**
 * The Docks: a ramp of two boards a shade newer than the deck, with a cleat across it, for barrows. Like a step it is one
 * tone off the boards it lies on: the lit edge of each board, its seam and its front in shade say what it is.
 */
function ramp(c, d) {
  const { sheet } = c;
  for (let y = 0; y < 8; y++)
    for (let x = -14; x < 14; x++) {
      const X = d.x + x;
      const Y = d.y + y;
      if (y === 7) {
        if (x > -13) sheet.darken(X, Y);
        continue;
      }
      let k = y === 0 ? K.s4 : y === 3 ? K.s4h : y === 6 ? K.s3 : y === 1 || y === 4 ? K.s7 : K.s5h;
      if (x === -14) k = y === 6 ? K.s3 : K.s5h;
      if (x === 13) k = K.s3;
      if ((x === -11 || x === 10) && (y === 2 || y === 5)) k = K.s3;
      // The cleat: a batten nailed across both boards.
      if (x >= -2 && x <= 1) k = y === 0 || y === 6 ? K.s3 : x === -2 ? K.s7 : x === 1 ? K.s4 : K.s5;
      sheet.put(X, Y, k);
    }
}

/** On the beach: a few slats laid over the sand, the last one half buried. */
function slats(c, d) {
  const { sheet } = c;
  for (let n = 0; n < 4; n++)
    for (let y = 0; y < 4; y++)
      for (let x = -11 + (n === 3 ? 3 : n & 1); x < 11 - (n === 2 ? 1 : 0); x++) {
        const X = d.x + x;
        const Y = d.y + n * 4 + y;
        const nail = (x === -9 || x === 8) && y === 1;
        if (n === 3 && c.fine[Y * c.w + X] > 0.1) continue;
        sheet.put(X, Y, y === 3 ? K.sand1 : nail ? K.s3 : y === 0 ? K.s7 : y === 2 ? K.s4 : K.s5);
      }
}

/**
 * An opening in the turf, its shape a few ovals run together: the far side's torn edge hangs over it and throws a line
 * of shade, and blades stand up along the near one.
 */
function openTurf(c, lobes, ok, shade, floor) {
  const { w, h, sheet } = c;
  const inside = (x, y) => ok(x, y) && lobes.some(([a, b, rx, ry]) => ((x - a) * (x - a)) / (rx * rx) + ((y - b) * (y - b)) / (ry * ry) + c.fine[y * w + x] * 0.45 < 1);
  let [x0, y0, x1, y1] = [w, h, 0, 0];
  for (const [a, b, rx, ry] of lobes) {
    x0 = Math.min(x0, Math.floor(a - rx * 1.3));
    x1 = Math.max(x1, Math.floor(a + rx * 1.3) + 1);
    y0 = Math.min(y0, Math.floor(b - ry * 1.3));
    y1 = Math.max(y1, Math.floor(b + ry * 1.3) + 1);
  }
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      if (!inside(x, y)) continue;
      const blade = [0, 2, 1, 0, 0, 3, 1, 0][hash(x >> 1, y0, 341) & 7];
      let k = !inside(x, y - 1) ? K.g1 : !inside(x, y - 2) || !inside(x - 1, y - 1) ? shade : floor;
      for (let b = 1; b <= blade; b++) if (!inside(x, y + b)) k = K.g3;
      sheet.put(x, y, k);
    }
  return inside;
}

/** Where people stand about the turf has gone thin: round a picnic table, in front of a van's hatch. */
export function wearGrass(c) {
  const { p, sheet, grass, w, h } = c;
  // How far to each side of its middle and how deep the ground is worn, and how far in front of its foot.
  const SPOTS = { picnictable: [20, 6, 3], foodvan: [26, 5, 3], trailer: [17, 5, 3] };
  const on = (x, y) => x > 0 && y > 0 && x < w - 1 && y < h - 1 && grass[y * w + x] === 1 && grass[(y + 1) * w + x] === 1;
  for (const t of p.standing) {
    const s = SPOTS[t.name.replace(/\.\w+$/, "")];
    if (!s || t.m !== M.grass) continue;
    const roll = dice(t.tx, t.ty, 920);
    const cx = t.tx * 16 + t.w * 8 + Math.floor(roll() * 5) - 2;
    const cy = (t.ty + t.h) * 16 - s[1] + s[2];
    const lobes = [-0.44, 0.06, 0.48].map((u, k) => [cx + u * s[0] + (roll() - 0.5) * 3, cy + (roll() - 0.5) * 2, s[0] * ((k === 1 ? 0.6 : 0.42) + roll() * 0.1), s[1] * ((k === 1 ? 0.95 : 0.7) + roll() * 0.2)]);
    const inside = openTurf(c, lobes, on, K.s4, K.sand1);
    for (let k = 0; k < 12; k++) {
      const x = Math.round(cx + (roll() - 0.5) * s[0] * 2.9);
      const y = Math.round(cy + (roll() - 0.5) * s[1] * 3.2);
      const art = [["ss"], ["s.", "ss"], ["44"], ["4.4", ".2."], ["2.2", ".2."]][Math.floor(roll() * 5)];
      const trodden = inside(x, y) && inside(x + 2, y + 1);
      if (trodden) sheet.stamp(x, y, k % 2 ? ["aa"] : ["aaa"], { a: K.sand2 }, false, (X, Y) => sheet.at(X, Y) === K.sand1);
      else sheet.stamp(x, y, art, { s: K.sand1, 2: K.g2, 4: K.g4 }, roll() < 0.5, (X, Y) => on(X, Y) && !inside(X, Y));
    }
  }
}
