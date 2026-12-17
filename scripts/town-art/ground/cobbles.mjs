/**
 * Old Town's lanes: rounded cobbles that nest in shallow fans, so that no joint runs level for long. The tones stay close
 * together, because a floor with bright edges and dark joints reads as a wall standing up. What leads the eye is laid on
 * purpose: a paler way worn down the middle of every lane and to the doors, shade along the house fronts, and a few set
 * pieces in pink.
 */
import { K, blur, chance, cut, dice, paving, pick } from "./paint.mjs";
import { heart, star, wheel } from "./inlays.mjs";
import { fade } from "./flags.mjs";
import { cushion } from "./plants.mjs";
import { M } from "./plan.mjs";

const FAN = 46; // how wide a fan is
const SAG = 9; // and how far its middle stands above its feet
const [WIDE, DEEP] = [9.6, 7.4]; // one cobble, give or take

export function layCobbles(c) {
  const { w, h, sheet, hard, grass, p } = c;
  const px = sheet.c;
  const stone = new Uint8Array(w * h);
  for (let i = 0; i < stone.length; i++) if (hard[i] === M.cobble && !grass[i]) stone[i] = 1;
  const near = blur(stone, w, h, 13, 2); // 1 in the middle of a lane, a half at its edge, 0 far from it
  const mask = Uint8Array.from(stone);
  const gravel = fade(c, mask);

  const bend = new Float32Array(w);
  for (let x = 0; x < w; x++) {
    const u = (((x + 17) % FAN) / FAN) * 2 - 1;
    bend[x] = u * u * SAG;
  }
  const floor = paving(mask, w, h, {
    cw: WIDE,
    ch: DEEP,
    bend,
    sett: true,
    round: 2.4,
    site(i, j) {
      const r = dice(i, j, 550);
      const x = (i + 0.5 + (j & 1 ? 0.5 : 0)) * WIDE + (r() - 0.5) * 2.6;
      const y = (j + 0.5) * DEEP + bend[Math.max(0, Math.min(w - 1, Math.round(x)))] + (r() - 0.5) * 1.6;
      const size = r();
      return [x, y, size < 0.26 ? -520 : size > 0.74 ? 560 : 0];
    },
  });

  // ---- each stone's tone ----
  const doors = p.doors.filter((d) => d.m === M.cobble);
  const tones = new Uint8Array(floor.count); // 1: not laid, 2 in the shade, 3 plain, 4 worn pale
  const toneOf = (s) => {
    if (tones[s]) return tones[s];
    const x = Math.max(0, Math.min(w - 1, Math.round(floor.x[s])));
    const y = Math.max(0, Math.min(h - 1, Math.round(floor.y[s])));
    const i = y * w + x;
    const luck = chance(s, 1, 551);
    if (gravel[i] > 0.26 + luck * 0.6) return (tones[s] = 1);
    let worn = near[i] + c.rough[i] * 0.14 + c.slow[i] * 0.16;
    for (const d of doors) {
      const [dx, dy] = [(x - d.x) / 15, (y - d.y - 12) / 15];
      worn += Math.max(0, 1 - dx * dx - dy * dy) * 0.5;
    }
    return (tones[s] = worn + luck * 0.1 > 0.93 ? 4 : worn + luck * 0.12 < 0.56 ? 2 : 3);
  };
  //            joint      face       corner
  const SHADE = [K.stone1, K.stone1h, K.stone1];
  const PLAIN = [K.stone1h, K.stone2, K.stone1];
  const WORN = [K.stone2, K.stone2h, K.stone1h];
  const LOOK = [null, null, SHADE, PLAIN, WORN];
  for (let i = 0; i < mask.length; i++) {
    const s = floor.of[i];
    if (s < 0) continue;
    if (c.still[i]) continue;
    px[i] = toneOf(s) === 1 ? px[i] || K.stone2h : LOOK[tones[s]][floor.part[i]];
    c.laid[i] = tones[s] > 1 ? 1 : 0;
  }
  // The light catches the corner of a stone here and there.
  for (let s = 0; s < floor.count; s++) {
    if (tones[s] < 2 || floor.n[s] < 26 || pick(s, 2, 3, 552)) continue;
    const i = floor.lit[s];
    const up = [0, 0, K.stone2, K.stone2h, K.stone3][tones[s]];
    for (const j of [i, i + 1, i + w]) if (floor.of[j] === s && floor.part[j] === 1) px[j] = up;
  }
  fronts(c, stone);
  layPieces(c, floor);
  growMoss(c, floor, stone);
}

/** Along every house front lies a course of bigger setts, always in the wall's shade. */
function fronts(c, stone) {
  const { p, w, sheet } = c;
  for (const t of p.standing) {
    if (!/^(b\.|clocktower)/.test(t.name) || p.ground(t.tx, t.ty + t.h) !== M.cobble) continue;
    const y0 = (t.ty + t.h) * 16;
    const line = t.tx * 16 + 1;
    for (let x = line; x < (t.tx + t.w) * 16 - 1; x++) {
      const s = cut(x, 13, 4, 560, t.ty);
      const u = x - Math.max(line, s.from);
      const long = Math.min((t.tx + t.w) * 16 - 1, s.from + s.len) - Math.max(line, s.from);
      const deep = 8 + pick(s.i, t.ty, 2, 561); // no two reach equally far into the lane
      const pale = pick(s.i, t.ty, 3, 562) === 0;
      for (let y = 0; y < deep; y++) {
        const i = (y0 + y) * w + x;
        if (!stone[i]) continue;
        const corner = (u === 0 || u >= long - 2) && (y === 0 || y >= deep - 2);
        sheet.c[i] = corner ? K.stone1 : u === long - 1 || y === deep - 1 ? K.stone1 : y < 2 || !pale ? K.stone1h : K.stone2;
      }
    }
  }
}

/** The lanes that run east and west, and where an alley comes out on them. */
function crossings(c) {
  const { p } = c;
  const here = (x, y) => p.real(x, y) && p.ground(x, y) === M.cobble;
  const out = [];
  for (let ty = 1; ty < p.rows; ty++)
    for (let tx = 1; tx < p.cols; tx++) {
      // The top row of a lane three deep, at the first of two tiles that go on above it or below it.
      if (!here(tx, ty) || !here(tx - 4, ty) || !here(tx + 5, ty) || here(tx - 1, ty - 1) || here(tx - 1, ty + 3) || !here(tx, ty + 2)) continue;
      const up = here(tx, ty - 1) && here(tx + 1, ty - 1) && !here(tx + 2, ty - 1);
      const down = here(tx, ty + 3) && here(tx + 1, ty + 3) && !here(tx + 2, ty + 3);
      if (up || down) out.push({ x: tx * 16 + 16, y: ty * 16 + 24, both: up && down });
    }
  return out;
}

/** What is worth finding in Old Town's floor. All its pink stones are in these. */
function layPieces(c, floor) {
  const { p } = c;
  const can = (x, y) => c.laid[y * c.w + x] === 1;
  const middle = crossings(c).find((x) => x.both);
  if (middle) {
    const tones = [K.pinkP, K.plum4, K.pinkP];
    wheel(c, middle.x, middle.y, [{ to: 4, n: 1, tones: [K.pinkL] }, { to: 10, n: 8, tones: [K.stone3, K.stone2h] }, { to: 16, n: 15, tones }, { to: 23, n: 20, tones: [K.stone3, K.stone2h] }], { can, rim: K.stone1h });
  }
  for (const d of p.doors) if (d.key === "old_cinema") star(c, d.x, d.y + 26);
  const tower = p.standing.find((t) => t.name.startsWith("clocktower"));
  if (tower) heart(c, floor, tower.tx * 16 + tower.w * 8, (tower.ty + tower.h) * 16 + 21, 20);
}

/** A stone has gone: a hole of dark earth with blades of every height, and something in flower to one side. */
const HOLE = [
  ["......w...", ".....wyw..", "..4...w.4.", ".43.4.2.3.", ".3243324..", "o323233232", "oo2322322o", ".oo2o22oo.", "..oooooo.."],
  ["...4......", "4..3..4...", "34.3.43.v.", ".3432.3vyv", "o232332.2.", "oo2322322o", ".ooo22o2o.", "...oooo..."],
];
function growMoss(c, floor, stone) {
  const { w, h, sheet, broad, grass } = c;
  const taken = [];
  const clear = (x, y, far) => c.clear(x - 12, y - 10, x + 12, y + 10) && taken.every(([a, b, r]) => Math.abs(a - x) > r + far || Math.abs(b - y) > r + far);
  const open = (x, y) => [[-6, -6], [6, -6], [-6, 6], [6, 6], [0, 0]].every(([u, v]) => stone[(y + v) * w + x + u] && !grass[(y + v) * w + x + u] && !c.still[(y + v) * w + x + u]);
  for (let s = 0; s < floor.count; s++) {
    if (floor.n[s] < 30 || floor.gap[s] < 0) continue;
    const roll = dice(s, 3, 580);
    const r = roll();
    const x = floor.gap[s] % w;
    const y = (floor.gap[s] - x) / w;
    if (x < 10 || y < 10 || x > w - 10 || y > h - 10 || !open(x, y)) continue;
    if (r < 0.005 && clear(x, y, 60)) {
      taken.push([x, y, 60]);
      sheet.stamp(x - 5, y - 5, HOLE[Math.floor(roll() * 2)], { o: K.s1, 2: K.g1, 3: K.g2, 4: K.g4, w: K.white, y: K.yellow, v: K.lilac }, roll() < 0.5);
    } else if (r < 0.05 + broad[y * w + x] * 0.06 && clear(x, y, 9)) {
      taken.push([x, y, 9]);
      cushion(c, x, y, roll);
    }
  }
}
