/**
 * What grows out of the ground: the beds a gardener has planted and the bushes that have seeded themselves along a kerb.
 * Both are built from back to front: the dark between the leaves, the leaves with the light on their upper left, then
 * the blooms, most of one kind together.
 */
import { K, hash, pick, scatter } from "./paint.mjs";
import { Z } from "./plan.mjs";

export const L = {
  1: K.g1, 2: K.g2, 3: K.g3, 4: K.g4,
  a: K.leaf0, b: K.leaf1, e: K.leaf2, f: K.leaf3, g: K.leaf4,
  w: K.white, c: K.cream, S: K.stone2, y: K.yellow, o: K.orange, h: K.honey,
  p: K.pink, P: K.pinkL, q: K.pinkP, B: K.berry, v: K.violet, l: K.lilac, L: K.lilacP,
  t: K.terra2, T: K.terra3, m: K.plum3, M: K.plum4, n: K.terra1,
};

/** Blooms, each with its light on the upper left and, where the flower has one, an eye. The last rows of a tall one are its stalk. */
const BLOOMS = {
  // Low and round, for the front of a bed.
  pompom: [".qP..", "qPPp.", "PPppp", ".ppB."],
  cloud: [".LLl.", "LLllv", "Llllv", ".lvv."],
  daisy: [".www.", "wwyww", "wyhyc", "cwwwc", ".ccc."],
  sunny: [".yyh.", "yyohy", "yohoh", ".hhh."],
  pansy: [".v.v.", "vvvvv", "LvyvL", "lLLLl", "..L.."],
  button: [".qP.", "qPPp", ".pp."],
  buttercup: [".yy.", "yyhh", ".hh."],
  heartsease: ["v.v", "LyL", ".L."],
  // Tall, for the back.
  tulip: ["P.p", "PPp", "Ppp", ".p.", ".b.", ".b."],
  flame: ["T.t", "TTt", "Ttt", ".t.", ".b.", ".b."],
  spike: [".L.", ".Ll", "Lll", ".lv", "Llv", "llv", ".v.", ".b."],
  foxglove: [".q.", ".qP", "qPp", ".Pp", "qPp", "PPp", "Pp.", ".b."],
  allium: [".LLl.", "LLllv", "Lllvv", ".lvv.", "..b..", "..b.."],
};
/** What each neighbourhood plants. The first is its own flower. */
const PLANTS = {
  [Z.front]: ["pompom", "daisy", "button"],
  [Z.old]: ["spike", "heartsease", "cloud", "foxglove"],
  [Z.neon]: ["pompom", "button", "tulip"],
  [Z.docks]: ["sunny", "flame", "buttercup"],
  [Z.garden]: ["pompom", "spike", "sunny", "foxglove", "cloud", "tulip", "daisy"],
  [Z.heights]: ["spike", "cloud", "daisy"],
  [Z.woods]: ["heartsease", "button"],
};
/** Leaves: a bush along the edge is in the grass's own greens, a tended bed in deeper ones. */
const LEAVES = [["32", ".2"], ["33.", ".22"], [".3", "32"], ["3", "2"], ["32"], ["23", "2."]];
const LIT = [["43", "32"], ["43.", ".32"], ["4", "3"], [".43", "32."]];
const WILD = { ...L, 1: K.g1, 2: K.g2, 3: K.g3, 4: K.g4 };
const TENDED = { ...L, 1: K.leaf1, 2: K.leaf2, 3: K.leaf3, 4: K.leaf4 };

/** The leaves of a bed, in the greens `G`. Returns the test for what may be drawn on. */
function leafage(c, [x0, y0, x1, y1], inside, G, salt, over = null) {
  const { w, h, sheet } = c;
  const ok = (x, y) => x >= 0 && y >= 0 && x < w && y < h && sheet.at(x, y) > 0;
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      if (!ok(x, y) || !inside(x, y)) continue;
      const foot = !inside(x, y + 1) || !inside(x, y + 2) || !inside(x + 1, y);
      sheet.put(x, y, foot ? G[1] : G[2]);
      if (over && !inside(x, y + 1) && ok(x, y + 1)) over(x, y + 1);
      if (over && !inside(x + 1, y) && ok(x + 1, y)) over(x + 1, y);
    }
  // The gaps you can see down into, then leaf over leaf with the light on the upper left ones.
  scatter(x0, y0, x1, y1, 5, 4, 999 + salt, (x, y, roll) => {
    if (inside(x, y) && inside(x + 2, y + 1) && inside(x, y - 2)) sheet.stamp(x, y, [["11", ".1"], ["1", "1"], ["11"]][Math.floor(roll() * 3)], G, roll() < 0.5);
  });
  scatter(x0, y0, x1, y1, 4, 3, 1000 + salt, (x, y, roll) => {
    if (!inside(x, y) || !inside(x + 1, y + 1)) return;
    const high = !inside(x, y - 4) || (!inside(x - 4, y) && roll() < 0.6);
    const art = (high || roll() < 0.14 ? LIT : LEAVES)[Math.floor(roll() * 4)];
    const up = !inside(x, y - 2) && roll() < 0.6 ? 1 : 0;
    sheet.stamp(x, y - up, art, G, roll() < 0.35, ok);
  });
  return ok;
}

/** What a gardener puts in one bed: three or four kinds, the tall ones first. */
const PLANS = {
  [Z.garden]: [["foxglove", "daisy", "cloud"], ["spike", "sunny", "daisy"], ["tulip", "cloud", "pompom"], ["foxglove", "allium", "pompom", "daisy"], ["spike", "pompom", "sunny"]],
  [Z.old]: [["spike", "pansy", "daisy"], ["foxglove", "allium", "pansy"], ["spike", "foxglove", "cloud"]],
  [Z.heights]: [["spike", "daisy"], ["spike", "cloud", "daisy"]],
};
const HIGH = /tulip|flame|spike|foxglove|allium/;

/**
 * Plant a bed as a gardener would: each kind in a drift of its own, a stride across, that runs into the next one; what is
 * tall towards the back, what is round before it, every head a little over the one behind it. `flat`: 1 for a bed that runs
 * east-west, 0 for one that runs north-south.
 */
export function tend(c, box, inside, { zone, salt = 0, flat, over = null }) {
  const { sheet } = c;
  const [x0, y0, x1, y1] = box;
  const G = TENDED;
  const ok = leafage(c, box, inside, G, salt, over);
  const plans = PLANS[zone] ?? PLANS[Z.garden];
  const kinds = plans[pick(x0, y0, plans.length, 1030 + salt)];
  // The middles of the drifts, zigzag down the bed.
  const middles = [];
  const long = flat ? x1 - x0 : y1 - y0;
  for (let at = 6, k = 0; at < long + 6; k++) {
    const side = k & 1 ? 0.72 : 0.28;
    middles.push(flat ? [x0 + at, y0 + (y1 - y0) * side, kinds[k % kinds.length]] : [x0 + (x1 - x0) * side, y0 + at, kinds[k % kinds.length]]);
    at += 9 + pick(x0 + k, y0, 7, 1031 + salt);
  }
  const spots = [];
  for (let y = y0 - 2, row = 0; y < y1; y += 4, row++)
    for (let x = x0 + (row & 1 ? 2 : 0); x < x1; x += 5) {
      const r = hash(x, y, 1032 + salt);
      if (r % 9 === 0) continue; // one that did not come up
      const X = x + ((r >>> 4) % 3) - 1;
      const Y = y + ((r >>> 8) % 3) - 1;
      let [kind, near] = ["", 1e9];
      for (const [a, b, name] of middles) {
        const d = (a - X) * (a - X) + (b - Y) * (b - Y) * 1.6;
        if (d < near) [kind, near] = [name, d];
      }
      const art = BLOOMS[kind];
      const foot = Y + (HIGH.test(kind) ? 5 : 2);
      // The leaves show all round: a head may lean out to the front, its foot may not.
      if ([[0, 0], [-2, 0], [2, 0], [0, 2]].every(([u, v]) => inside(X + u, foot + v))) spots.push([X - (art[0].length >> 1), foot - art.length + 2, art, (r >>> 12) & 1, foot]);
    }
  spots.sort((a, b) => a[4] - b[4] || a[0] - b[0]);
  for (const [x, y, art, flip] of spots) {
    sheet.stamp(x, y + 1, art.map((row) => row.replace(/\S/g, (ch) => (ch === "." ? "." : "1"))), G, false, (X, Y) => ok(X, Y) && inside(X, Y));
    sheet.stamp(x, y, art, G, flip === 1 && art[0].length === 5 && art.length > 5, ok);
  }
}

/** A round of leaves: the light on its upper left, its underside dark. Two or more overlap to make a bush. */
const ROUNDS = [
  ["..44.3..", ".443233.", "44322332", "43224322", "32233222", "22322221", ".2222211", "..1111.."],
  [".44.3..", "4432233", "4322432", "3224322", "2232221", ".222211", "..111.."],
  ["..44.3.", ".443243", "4322332", "3243222", "2332222", "2222211", ".1111.."],
  [".44.3", "43243", "32332", "22222", ".2211"],
];

/**
 * A bush of wild flowers about (x, y) that breaks a long edge: rounds of leaves side by side (`along` 1, east-west) or
 * one before the other (`along` 0), each with its own flower, nearly all of one kind. `over` colours what its shade
 * falls on.
 */
export function clump(c, x, y, along, size, { zone, salt = 0, over }) {
  const { w, h, sheet } = c;
  const kinds = PLANTS[zone] ?? PLANTS[Z.garden];
  const main = pick(x, y, kinds.length, 1020 + salt);
  const ok = (X, Y) => X >= 0 && Y >= 0 && X < w && Y < h && sheet.at(X, Y) > 0;
  const rounds = [];
  for (let k = 0; k < size; k++) {
    const r = hash(x + k * 31, y, 1021 + salt);
    const off = k - (size - 1) / 2;
    const art = ROUNDS[k === 0 || k === size - 1 ? 1 + (r % 3) : r % 3];
    const X = Math.round(x + (along ? off * 6 : ((r >> 3) % 5) - 2)) - (art[0].length >> 1);
    const Y = Math.round(y + (along ? ((r >> 3) % 4) - 1 : off * 5)) - (art.length >> 1);
    rounds.push([X, Y, art, r]);
  }
  rounds.sort((a, b) => a[1] + a[2].length - b[1] - b[2].length);
  for (const [X, Y, art] of rounds)
    for (let i = 1; i < art[0].length; i++) if (ok(X + i, Y + art.length)) over(X + i, Y + art.length);
  rounds.forEach(([X, Y, art, r], k) => {
    sheet.stamp(X, Y, art, WILD, false, ok);
    if (r % 9 === 0) return;
    const kind = kinds[(r >> 7) % 4 === 0 ? (main + 1) % kinds.length : main];
    const bloom = BLOOMS[kind];
    const bx = X + ((art[0].length - bloom[0].length) >> 1) + ((r >> 9) % 3) - 1;
    const by = Y + (bloom.length > 4 ? -2 : (art.length - bloom.length) >> 1) - ((r >> 11) & 1);
    sheet.stamp(bx, by, bloom, WILD, false, ok);
  });
}

/** A cushion of moss or thyme that has filled a gap between two stones and lies over their corners. */
const CUSHIONS = [
  ["..333..", ".343322", "3433222", "2332221", ".12211."],
  [".33....", "3433.33.", "33223432", "22223321", ".1122211", "...111.."],
  [".333.", "34322", "23221", ".121."],
];
/** `bloom`: the colours it flowers in, if it does. */
export function cushion(c, x, y, roll, bloom = null) {
  const art = CUSHIONS[Math.floor(roll() * CUSHIONS.length)];
  const flip = roll() < 0.5;
  const [X, Y] = [x - (art[0].length >> 1), y - (art.length >> 1)];
  for (let i = 1; i < art[0].length; i++) c.shade(X + i, Y + art.length);
  c.sheet.stamp(X, Y, art, { 1: K.g1, 2: K.g1, 3: K.g2, 4: K.g3 }, flip);
  if (!bloom) return;
  for (let k = 0; k < 4; k++) c.sheet.stamp(X + Math.floor(roll() * (art[0].length - 2)), Y + Math.floor(roll() * (art.length - 2)), ["ab"], { a: bloom[0], b: bloom[1] });
}
