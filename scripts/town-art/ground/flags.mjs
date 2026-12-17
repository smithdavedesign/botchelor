/**
 * The Heights' old flagstones: crazy paving, five- and six-sided slabs of three sizes fitted together by hand, so that no
 * joint runs on past two of them. Two tones that lie close together, joints in the stone's own shade, and thyme in some
 * of the corners, in flower.
 */
import { DIM, K, blur, chance, dice, paving } from "./paint.mjs";
import { cushion } from "./plants.mjs";
import { M } from "./plan.mjs";

const [WIDE, DEEP] = [18, 13];

export function layFlags(c) {
  const { w, h, sheet, hard, grass } = c;
  const px = sheet.c;
  const mask = new Uint8Array(w * h);
  for (let i = 0; i < mask.length; i++) if (hard[i] === M.flag && !grass[i]) mask[i] = 1;
  const gravel = fade(c, mask);
  const floor = paving(mask, w, h, {
    cw: WIDE,
    ch: DEEP,
    round: 1.6,
    site(i, j) {
      const r = dice(i, j, 570);
      const size = r();
      return [(i + 0.5 + (j & 1 ? 0.5 : 0)) * WIDE + (r() - 0.5) * 10, (j + 0.5) * DEEP + (r() - 0.5) * 8, size < 0.3 ? -55 : size > 0.7 ? 60 : 0];
    },
  });
  const tones = new Uint8Array(floor.count); // 1: not laid, 2 and 3: the two tones
  const toneOf = (s) => {
    if (tones[s]) return tones[s];
    const x = Math.max(0, Math.min(w - 1, Math.round(floor.x[s])));
    const y = Math.max(0, Math.min(h - 1, Math.round(floor.y[s])));
    const luck = chance(s, 1, 571);
    const out = gravel[y * w + x];
    if (out > 0.26 + luck * 0.6) return (tones[s] = 1);
    // Out on the gravel only the darker of the two shows.
    return (tones[s] = out < 0.1 && chance(s, 2, 571) + c.slow[y * w + x] * 0.35 > 0.46 ? 3 : 2);
  };
  for (let i = 0; i < mask.length; i++) {
    const s = floor.of[i];
    if (s < 0) continue;
    if (c.still[i]) continue;
    if (toneOf(s) === 1) px[i] ||= K.stone2h;
    else px[i] = floor.part[i] === 1 ? (tones[s] === 3 ? K.stone2h : K.stone2) : floor.part[i] ? K.stone1 : K.stone1h;
    c.laid[i] = tones[s] > 1 ? 1 : 0;
  }
  // A worn corner catches the light, and here and there a slab has cracked across.
  for (let s = 0; s < floor.count; s++) {
    if (tones[s] < 2 || floor.n[s] < 60) continue;
    const roll = dice(s, 4, 572);
    const what = roll();
    const i = floor.lit[s];
    const on = (j) => floor.of[j] === s && floor.part[j] === 1;
    if (what < 0.4) for (const j of [i, i + 1, i + 2, i + w, i + w + 1, i + w * 2]) if (on(j)) px[j] = tones[s] === 3 ? K.stone3 : K.stone2h;
    if (what > 0.93) {
      let [x, y] = [Math.round(floor.x[s]) - 7, Math.round(floor.y[s]) - 2];
      for (let k = 0; k < 14; k++) {
        if (on(y * w + x)) px[y * w + x] = DIM[px[y * w + x]];
        if (roll() < 0.8) x++;
        if (roll() < 0.4) y++;
      }
    }
  }
  grow(c, floor, mask);
}

/**
 * Where a lane of stone runs out on the park's gravel (or the gravel on the stone) the last stones lie further and further
 * apart. Adds the gravel they may reach to `mask` and says how far into it each pixel is: 0 on the lane, 1 well past it.
 */
export function fade(c, mask) {
  const { w, h, hard, grass } = c;
  const path = new Uint8Array(w * h);
  for (let i = 0; i < path.length; i++) if (hard[i] === M.path) path[i] = 1;
  const into = blur(path, w, h, 17, 2);
  const lane = blur(mask, w, h, 17, 2);
  for (let i = 0; i < path.length; i++)
    if (!path[i]) {
      if (lane[i] <= 0.04 || !mask[i]) into[i] = 0;
    } else if (lane[i] > 0.04 && !grass[i]) mask[i] = 1;
  return into;
}

/** Thyme in one corner in six, flowering in the sun. */
function grow(c, floor, mask) {
  const { w, h, grass } = c;
  const taken = [];
  for (let s = 0; s < floor.count; s++) {
    if (floor.gap[s] < 0 || floor.n[s] < 40) continue;
    const roll = dice(s, 5, 573);
    const x = floor.gap[s] % w;
    const y = (floor.gap[s] - x) / w;
    if (x < 8 || y < 8 || x > w - 8 || y > h - 8 || roll() > 0.2 + c.broad[y * w + x] * 0.2) continue;
    if ([[-6, -5], [6, -5], [-6, 5], [6, 5]].some(([u, v]) => !mask[(y + v) * w + x + u] || grass[(y + v) * w + x + u]) || !c.clear(x - 8, y - 6, x + 8, y + 6)) continue;
    if (taken.some(([a, b]) => Math.abs(a - x) < 16 && Math.abs(b - y) < 12)) continue;
    taken.push([x, y]);
    cushion(c, x, y, roll, roll() < 0.45 ? [K.lilacP, K.lilac] : null);
  }
}
