/**
 * Fog: long low banks of it that drift over the town (app/town/TownWorldScene.ts moves them). See-through white in
 * three hard steps, like the light, puffed along the top and combed flat underneath. The rest of the weather (rain,
 * leaves) is in marks.mjs.
 *
 *   fx.fog.0  fx.fog.1    anchored at their middle
 */
import { Pix } from "./pix.mjs";

const THIN = "#ffffff2e";
const MID = "#ffffff4e";
const THICK = "#ffffff70";

/**
 * A bank from puffs, each [x, y, how wide, how tall] from its middle. A puff is round on top and squashed underneath,
 * so the bank lies on the ground; the white is thickest low down inside it. `wisps` are loose streaks, [x, y, width].
 */
function bank(w, h, puffs, wisps) {
  const p = new Pix(w, h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let best = 0;
      for (const [cx, cy, rx, ry] of puffs) {
        const dx = (x + 0.5 - cx) / rx;
        const dy = (y + 0.5 - cy) / (y + 0.5 > cy ? ry * 0.45 : ry);
        best = Math.max(best, 1 - dx * dx - dy * dy);
      }
      if (best > 0.6) p.set(x, y, THICK);
      else if (best > 0.28) p.set(x, y, MID);
      else if (best > 0) p.set(x, y, THIN);
    }
  for (const [x, y, len] of wisps)
    for (let row = 0; row < 3; row++) {
      const cut = row === 1 ? 0 : 5;
      for (let i = x + cut; i < x + len - cut; i++) if (p.inside(i, y + row) && !p.data[((y + row) * w + i) * 4 + 3]) p.set(i, y + row, THIN);
    }
  return p;
}

export function sprites() {
  const one = bank(176, 52, [[88, 32, 72, 15], [56, 26, 28, 19], [92, 20, 26, 18], [124, 27, 25, 16], [32, 34, 24, 11], [148, 35, 22, 11]], [[2, 41, 52], [108, 43, 64], [60, 46, 40]]);
  const two = bank(128, 40, [[64, 25, 52, 12], [42, 19, 22, 15], [76, 16, 21, 14], [98, 25, 20, 11]], [[4, 32, 46], [76, 34, 48]]);
  return [
    { name: "fx.fog.0", pix: one, anchor: [88, 26] },
    { name: "fx.fog.1", pix: two, anchor: [64, 20] },
  ];
}
