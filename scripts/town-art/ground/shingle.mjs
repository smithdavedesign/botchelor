/**
 * Between the Docks' sheds: shingle, with sand blown over it in long low drifts, and marram wherever it can get a hold.
 * The grass that is left stands in islands (survey.mjs).
 */
import { K, lumps, scatter } from "./paint.mjs";
import { M } from "./plan.mjs";
import { marram } from "./beach.mjs";

const S = { a: K.stone3, b: K.stone2, d: K.stone1h, n: K.stone1, 1: K.sand1, 2: K.sand2, 3: K.sand3, W: K.s7, L: K.s5, M: K.s4, D: K.s3, p: K.pinkP, P: K.pinkL };
const PEBBLES = [["ab", "bd"], [".a", "ab", ".d"], ["ab."], ["bd"], ["aab", "bdd"], ["b"], [".bd", "bd."]];

export function paintShingle(c) {
  const { w, h, sheet, shingle } = c;
  const px = sheet.c;
  const blow = lumps(w, h, 41, 861);
  const sand = new Uint8Array(w * h);
  for (let i = 0; i < shingle.length; i++) if (shingle[i] && blow[i] + c.rough[i] * 0.18 > 0.14) sand[i] = 1;
  for (let i = w; i < shingle.length - w - 1; i++) {
    if (!shingle[i]) continue;
    if (!sand[i]) px[i] = K.stone2h;
    // A drift lies on the stones: light where it rises to the north-west, a step of shade where it ends to the south-east.
    else px[i] = !sand[i + w] || !sand[i + 1] ? K.sand1h : !sand[i - w] || !sand[i - 1] ? K.sand3 : K.sand2;
  }
  const on = (x, y) => x > 0 && y > 0 && x < w && y < h && shingle[y * w + x] === 1;
  const stony = (x, y) => on(x, y) && !sand[y * w + x];
  // The shingle itself: thick in places, thin in others, never evenly spread.
  scatter(0, 0, w, h, 5, 4, 862, (x, y, roll) => {
    if (!stony(x, y) || !stony(x + 2, y + 2) || roll() > 0.36 + c.slow[y * w + x] * 0.5 + c.rough[y * w + x] * 0.4) return;
    sheet.stamp(x, y, PEBBLES[Math.floor(roll() * PEBBLES.length)], S, roll() < 0.5, stony);
  });
  // Pebbles that have rolled out on to the sand, and what the tide and the trade have left.
  const LEFT = [["..WWWWWWWWWW..", "WLLLLLLLLLLLW.", "MDLLLDMMMLLDMM", ".DDDDDDDDDDDD."], [".aab.", "aabbd", "bbbdn", ".dnn."], ["aab..", "abbd.", "bddn.", "..aab", ".abdn"], [".p.p.", "pPpPp", ".pPp."]];
  scatter(0, 0, w, h, 64, 36, 863, (x, y, roll) => {
    if (!on(x - 2, y - 1) || !on(x + 15, y - 1) || !on(x - 2, y + 6) || !on(x + 15, y + 6) || roll() > 0.8) return;
    const art = LEFT[Math.floor(roll() * LEFT.length)];
    for (let u = 1; u <= art[0].length; u++) c.shade(x + u, y + art.length);
    sheet.stamp(x, y, art, S, roll() < 0.5);
  });
  tracks(c, on);
  // Marram at the foot of the islands and along the kerbs, where sand comes to rest.
  const roots = [];
  scatter(0, 0, w, h, 30, 22, 864, (x, y, roll) => {
    if (!on(x, y) || !on(x + 9, y + 2) || !on(x - 1, y) || roll() > 0.62) return;
    roots.push([x, y, 3 + Math.floor(roll() * 4), Math.floor(roll() * 90)]);
  });
  roots.sort((a, b) => a[1] - b[1]);
  for (const [x, y, n, salt] of roots) marram(c, x, y, n, salt);
}

/** Where the forklift has come and gone: two broken lines of tread across the shingle. */
function tracks(c, on) {
  const { p, sheet } = c;
  const lift = p.things.find((t) => t.name === "forklift");
  if (!lift) return;
  const y0 = (lift.ty + lift.h) * 16 - 6;
  for (const dy of [0, 11])
    for (let x = lift.tx * 16 + lift.w * 16; x < (lift.tx + 9) * 16; x++) {
      const y = y0 + dy + Math.round(c.slow[y0 * c.w + x] * 4);
      if (on(x, y) && on(x, y + 2) && x % 4 < 2) sheet.rect(x, y, 1, 3, c.sheet.at(x, y) === K.sand2 ? K.sand1h : K.stone2);
    }
}
