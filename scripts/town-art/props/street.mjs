/**
 * What lines the town's streets: the lamps and the same lamps lit, the white picket fence, the sea wall's railing, the
 * show house's gate, and the bench, planter, postbox, flowerbed, topiary, crate and barrels that stand about.
 *
 * Everything is lit from the top left and outlined in a dark of its own colour. What stands many times in a row (lamp,
 * fence, railing) comes in a plain version and a dressed one, so a street can be calm with something to find here and
 * there. Hearts are the town's habit and stay rare: the gate, the postbox, the topiary and one panel of the railing.
 */
import { Pix } from "../pix.mjs";
import { LIGHT, P, selective, shade } from "../palette.mjs";
import { GREENS, Tones, foliage } from "./trees.mjs";

const T = 16;

// ---- Materials ----

/** Painted iron (the town's plum, the harbour's slate), gilt and glass by one letter each. */
const IRON = { 0: P.ink, 1: P.plum1, 2: P.plum2, 3: P.plum3, 4: P.plum4 };
const SLATE = { 0: P.ink, 1: P.coal, 2: P.slate1, 3: P.slate2, 4: P.slate3 };
const GILT = { t: P.s3, h: P.honey, y: P.yellow, Y: P.sand3 };
const GLASS = { W: P.white, A: P.sea4, a: P.sea3, d: P.sea2 };
/** White paint and pale stone, light to dark. */
const WHITE = { W: P.white, C: P.cream, S: P.stone3, D: P.stone2, E: P.stone1, o: P.stone0 };
/** The line round white paint: one quiet mauve, whatever the tone beside it. */
const whiteLine = () => P.stone0;

/** Flower heads: a ball of petals in three tones, a daisy, and small ones two pixels across. */
const PETALS = {
  p: { a: P.pinkP, b: P.pinkL, c: P.pink, d: P.berry },
  q: { a: P.pinkL, b: P.pink, c: P.berry, d: P.wine },
  w: { a: P.white, b: P.white, c: P.stone3, d: P.stone2 },
  y: { a: P.sand3, b: P.yellow, c: P.honey, d: P.s3 },
  v: { a: P.lilacP, b: P.lilac, c: P.violet, d: P.plum1 },
  u: { a: P.lilac, b: P.violet, c: P.plum2, d: P.plum1 },
};
const HEAD = {
  big: [".aab.", "aabbc", "abbcc", ".bcc."],
  ball: [".ab.", "abbc", ".cc."],
  daisy: [".a.", "aYa", ".c."],
  bud: ["ab", "bc"],
};
function bloom(p, x, y, colour, head = "ball") {
  p.stamp(x, y, HEAD[head], { ...PETALS[colour], Y: P.yellow });
}
const LEAVES = { 4: P.leaf4, 3: P.leaf3, 2: P.leaf2, 1: P.leaf1, 0: P.leaf0 };
const PINKS = new Set([P.pinkP, P.pinkL, P.pink, P.berry]);
const VIOLETS = new Set([P.lilacP, P.lilac, P.violet]);
/** The line round a bunch: wine against pink heads, plum against violet ones, the darkest leaf everywhere else. */
const bunchLine = (x, y, c) => (PINKS.has(c) ? P.wine : VIOLETS.has(c) ? P.plum1 : P.leaf0);
/** On white paint a softer line will do: one step darker than the leaf, not the dark it wears against the lawn. */
const vineLine = (x, y, c) => (PINKS.has(c) ? P.berry : P.leaf1);
/** The leaves of something small, in the trees' own hand (props/trees.mjs), to be outlined with the flowers on them. */
const leaves = (p, clumps, seed, how) => foliage(p, clumps, seed, { lined: false, leaves: 1, small: 0.7, every: 3.8, bump: 1.5, ...how });

// ---- The lamps ----

/** Every lamp is this big, its post in the middle, with room for a basket on either side. */
const LAMP = { w: 35, h: 50, mid: 17, anchor: [9, 34] };
const LANTERN = [
  ".....yh.....",
  "....yYht....",
  "....hhht....",
  ".....ht.....",
  "....4321....",
  "..33322211..",
  ".3333222111.",
  "443333222111",
  ".1111111110.",
  ".3WWAAAAAa1.",
  ".3WWAAAAAa1.",
  ".3WAAyhAAa1.",
  "..3WAyhAa1..",
  "..3AAyhAa1..",
  "..3AAaaad1..",
  "...2aadd1...",
  "..33222211..",
  "....3221....",
];
const FOOT = [
  "...yhhhht...",
  "....3221....",
  "...332211...",
  "...431321...",
  "...431321...",
  "...431321...",
  "...332211...",
  "..yyhhhhtt..",
  "..33322211..",
  ".4333222111.",
  ".3322211111.",
];
/** The stone a post is let into: it looks right on grass, sand, boards and paving alike, so a lamp needs no shadow of its own. */
const PLINTH = [
  "..CCCCCCSSSS..",
  "WWCCCCSSSSSSDD",
  "WCCCCSSSSEEEEE",
  "DDSDDDDDDEEEEE",
  "..DDDDEEEEEE..",
];
/** The glass at night, by rows: what burns in a lantern. */
const FLAME = [
  ".hyyyyyyyyh.",
  ".hYYYYYYYyh.",
  ".hYWWWWWYyh.",
  ".hYWWWWWYyh.",
  "..hWWWWWYh..",
  "..hYWWWYyh..",
  "..hyYYYyyh..",
  "...hyyyyh...",
];
const lampPix = () => new Pix(LAMP.w, LAMP.h);
const plinth = () => lampPix().stamp(LAMP.mid - 7, 44, PLINTH, WHITE).outline(whiteLine);

/** The town's own post. `side`: 1 hangs the basket on its right, -1 on its left; a short arm with a knob balances it. */
function townPost(side) {
  const iron = lampPix();
  const legend = { ...IRON, ...GILT, ...GLASS };
  const x = LAMP.mid - 6;
  iron.stamp(x, 1, LANTERN, legend);
  iron.stamp(x + 3, 19, ["yhhhht"], legend);
  for (let y = 20; y < 36; y++) iron.stamp(x + 4, y, ["3221"], legend);
  iron.stamp(x + 3, 29, ["yhhhht", ".2211."], legend);
  iron.stamp(x, 36, FOOT, legend);
  const flipX = side < 0;
  iron.stamp(flipX ? x + 8 : x - 2, 21, ["yh....", "ht4333", "....2.", ".....2"], legend, { flipX });
  iron.stamp(flipX ? x - 4 : x + 8, 18, ["...333..", "..3...2.", ".3.....2", "3......2", "2......1"], legend, { flipX });
  return iron.outline(selective);
}
/** A wicker bowl on three chains, leaves over its rim, flowers packed like a bunch: [x, y, colour, head] in a box 13 wide. */
function basket(x, y, flowers) {
  const p = lampPix();
  p.stamp(x + 4, y - 2, ["..1..", ".1.1.", "1...1"], IRON);
  const bowl = lampPix().stamp(x + 1, y + 7, ["55544443332", "54454433322", ".544543322.", "..4443322..", "....432...."], { 5: P.s5, 4: P.s4, 3: P.s3, 2: P.s2 });
  p.blit(bowl.outline(selective));
  const green = lampPix();
  leaves(green, [[x + 3.6, y + 5, 3.2, 3], [x + 9.4, y + 5.4, 3.2, 2], [x + 6.5, y + 4, 4, 3]], "basket");
  green.stamp(x - 1, y + 5, [".33", "332", ".21", "32.", "21.", ".2."], LEAVES);
  green.stamp(x + 11, y + 6, ["3.", "32", "21", "2.", "31", "1."], LEAVES);
  for (const [dx, dy, colour, head] of flowers) bloom(green, x + dx, y + dy, colour, head);
  return p.blit(green.outline(bunchLine));
}
const PINK_BASKET = [[2, 0, "p", "big"], [7, 1, "q", "big"], [5, 4, "w", "daisy"], [0, 4, "q"], [9, 5, "p"], [3, 7, "p"]];
const VIOLET_BASKET = [[1, 1, "v", "big"], [6, 0, "w", "big"], [9, 4, "v"], [4, 4, "y", "daisy"], [0, 5, "u"], [6, 6, "v"], [3, 8, "w", "bud"]];

/** The harbour's: slimmer, a ship's lantern in a cage, and where the town hangs flowers a lifebuoy, or a banner on the pier. */
const SHIP_LANTERN = [
  "....432....",
  "...4...2...",
  "...43332...",
  "..4333221..",
  ".433332221.",
  "..1111111..",
  "..WAA1AAa..",
  ".4WAA1AAa2.",
  ".WAAy1hAAa.",
  ".4AAy1hAa2.",
  ".WAAy1hAaa.",
  ".4AAA1Aad2.",
  "..AAa1add..",
  "..3322221..",
  "...33221...",
];
const SHIP_FLAME = ["..hyy.yyh..", ".hYYY.YYyh.", ".YYWW.WWYy.", ".YWWW.WWYy.", ".YWWW.WWYy.", ".hYWW.WYyh.", "..hyY.yyh.."];
const LIFEBUOY = [
  "...OooWW...",
  "..OOooWWC..",
  ".OOo...CWo.",
  "WWo.....oor",
  "WW.......or",
  "WCr.....WCS",
  "Cor.....WSS",
  "ooo.....WSD",
  ".ooo...rrD.",
  "..SWWoorr..",
  "...CSSrr...",
];
const BANNER = [
  "ppqqqqqqb",
  "pqqqWqqqb",
  "pqqWqWqqb",
  "pqqqWqqqb",
  "pqWWWWCqb",
  "pqqqWqqqb",
  "pWqqWqqCb",
  "pqWqWqCqb",
  "pqqWWCqqb",
  "pqqqqqqqb",
  ".qqqqqqb.",
  "..qqqqb..",
  "...qqb...",
  "....b....",
];
/** `side`: which way its arm reaches, 1 right for the buoy's hook, -1 left for the banner's bar. */
function dockPost(side) {
  const iron = lampPix();
  const legend = { ...SLATE, ...GILT, ...GLASS };
  const x = LAMP.mid - 5;
  iron.stamp(x, 4, SHIP_LANTERN, legend);
  for (let y = 19; y < 41; y++) iron.stamp(x + 4, y, ["432"], legend);
  iron.stamp(x + 3, 19, ["yhhht"], legend).stamp(x + 3, 37, ["yhhht"], legend);
  iron.stamp(x + 1, 41, ["..43321..", ".4333221.", "433332211", "333222111"], legend);
  if (side > 0) iron.stamp(x + 7, 22, ["4333.", "...32", "....2"], legend);
  else iron.stamp(x - 8, 22, ["yh4433333333", "ht2222222222"], legend);
  return iron.outline(selective);
}
const lifebuoy = () =>
  lampPix()
    .stamp(LAMP.mid + 2, 24, LIFEBUOY, { O: P.yellow, o: P.orange, r: P.terra2, W: P.white, C: P.cream, S: P.stone3, D: P.stone2 })
    .outline((x, y, c) => (c === P.orange || c === P.terra2 || c === P.yellow ? P.terra1 : P.stone0));
const banner = () => lampPix().stamp(LAMP.mid - 11, 24, BANNER, { p: P.pinkL, q: P.pink, b: P.berry, W: P.white, C: P.stone3 }).outline(() => P.wine);

/** Neon Mile's: an opal globe in a ring of bulbs, like the mirror in a dressing room. */
const RING = [
  "......3333......",
  "....33322233....",
  "...332....221...",
  "..33........21..",
  ".33..........21.",
  ".3............1.",
  "33............11",
  "32............11",
  "32............11",
  "22............10",
  ".2............1.",
  ".22..........11.",
  "..21........11..",
  "...211....111...",
  "....11111110....",
  "......1110......",
];
/** Where the bulbs sit on it, eight of them. */
const BULBS = [[7, 0], [12, 2], [14, 7], [12, 12], [7, 14], [2, 12], [0, 7], [2, 2]];
const GLOBE = ["..WWWC..", ".WWWWCP.", "WWWWCCPP", "WWWCCCPp", "WCCCCPPp", "CCCPPPpp", ".PPPPpp.", "..Pppp.."];
const GLOBE_LIT = ["..pPPp..", ".pPHHPp.", "pPHWWHPp", "PHWWWWHP", "PHWWWWHP", "pPHWWHPp", ".pPHHPp.", "..pPPp.."];
function neonPost() {
  const iron = lampPix();
  const legend = { ...IRON, ...GILT };
  const x = LAMP.mid - 8;
  iron.ellipse(x + 1, 4, 14, 14, P.plum1).stamp(x, 3, RING, legend);
  for (const [bx, by] of BULBS) iron.stamp(x + bx, 3 + by, ["Yy", "yh"], legend);
  iron.stamp(x + 6, 15, [".33.", "3221"], legend);
  iron.stamp(x + 5, 19, ["yhhhht"], legend);
  for (let y = 20; y < 36; y++) iron.stamp(x + 6, y, [y % 6 === 4 ? "pPqb" : y % 6 === 5 ? "Pqbb" : "3221"], { ...legend, p: P.pinkL, P: P.pinkL, q: P.pink, b: P.berry });
  iron.stamp(x + 2, 36, FOOT, legend);
  const globe = lampPix().stamp(x + 4, 7, GLOBE, { W: P.white, C: P.cream, P: P.pinkP, p: P.plum4 });
  return lampPix().blit(iron.outline(selective)).blit(globe.outline(() => P.plum2));
}

const standingLamp = (name, post, hung = null) => {
  const pix = plinth().blit(post);
  if (hung) pix.blit(hung);
  return { name, pix, anchor: LAMP.anchor };
};
/** Away from the light a flower loses its red first: its colours at night, where the next step down the ramp would be a louder one. */
const DUSK = new Map([
  [P.white, P.stone1], [P.stone3, P.stone0], [P.stone2, P.plum1], [P.pinkP, P.plum4], [P.pinkL, P.plum3], [P.pink, P.plum2], [P.berry, P.plum1],
  [P.lilacP, P.violet], [P.lilac, P.plum2], [P.yellow, P.s3], [P.leaf3, P.leaf1], [P.leaf2, P.leaf1], [P.leaf1, P.leaf0], [P.leaf0, P.leaf0],
]);
/**
 * A lamp at night. It stands in the middle of its own pool, so the game does not darken it: the dark is drawn here. Post
 * and foot go two steps down; only the edge of the post nearest the light catches it, and it is gone ten pixels below.
 * `hung` (a basket, a lifebuoy) is one step down at its upper left and dusk everywhere else. `glass(pix, lights)` draws
 * what burns.
 */
const EDGE = [P.honey, P.honey, P.s4, P.s4, P.s3, P.s3, P.s3, P.plum3, P.plum3, P.plum2];
function litLamp(name, post, hung, { edge, glass }) {
  const pix = plinth();
  pix.blit(post.map((x, y, c) => shade(c, 2)));
  EDGE.forEach((c, i) => pix.opaque(edge, 20 + i) && pix.set(edge, 20 + i, c));
  if (hung) {
    const box = hung.bounds();
    const lit = (x, y) => (x - box.x) / box.w + (1.3 * (y - box.y)) / box.h < 0.62;
    pix.blit(hung.map((x, y, c) => (lit(x, y) ? shade(c) : (DUSK.get(c) ?? shade(c, 2)))));
  }
  const lights = lampPix();
  glass(pix, lights);
  return { name: `${name}.lit`, pix, anchor: LAMP.anchor, lights };
}
const { core: AMBER, hot: HOT, halo: HALO } = LIGHT.amber;
const BURN = { h: AMBER, y: AMBER, Y: HOT, W: "#fffdf2" };
const lantern = (x, y, rows) => (pix, lights) => {
  pix.stamp(x, y, rows, { h: P.honey, y: P.yellow, Y: P.sand3, W: P.white });
  lights.stamp(x, y, rows, BURN).outline(HALO);
};
const ringOfBulbs = (pix, lights) => {
  const x = LAMP.mid - 8;
  for (const [bx, by] of BULBS) {
    pix.stamp(x + bx, 3 + by, ["YY", "YY"], GILT);
    lights.rect(x + bx, 3 + by, 2, 2, HOT);
  }
  lights.outline(HALO);
  const globe = lampPix().stamp(x + 4, 7, GLOBE_LIT, { p: LIGHT.pink.core, P: LIGHT.pink.hot, H: "#fff4f8", W: "#fffdf2" });
  lights.blit(globe.outline(LIGHT.pink.halo));
};
function lamps() {
  const L = LAMP.mid - 6;
  const list = [
    ["lamp", townPost(1), basket(L + 9, 25, PINK_BASKET), { edge: L + 4, glass: lantern(L, 10, FLAME) }],
    ["lamp.left", townPost(-1), basket(L - 10, 25, VIOLET_BASKET), { edge: L + 4, glass: lantern(L, 10, FLAME) }],
    ["lamp.dock", dockPost(1), lifebuoy(), { edge: L + 5, glass: lantern(L + 1, 10, SHIP_FLAME) }],
    ["lamp.pier", dockPost(-1), banner(), { edge: L + 5, glass: lantern(L + 1, 10, SHIP_FLAME) }],
    ["lamp.neon", neonPost(), null, { edge: L + 4, glass: ringOfBulbs }],
  ];
  return list.flatMap(([name, post, hung, how]) => [standingLamp(name, post, hung), litLamp(name, post, hung, how)]);
}

// ---- White pickets and white iron ----

/** One picket: four wide, a point on top, its feet in the grass. */
function picket(p, x, y, h) {
  p.stamp(x + 1, y, ["WC"], WHITE);
  for (let j = 1; j < h; j++) p.stamp(x, y + j, ["WWCS"], WHITE);
}
/** What climbs on a fence: a bush of leaves with a few big pink heads, `at` the middle of its foot. */
function climber(w, h, { clumps, heads }, seed) {
  const p = new Pix(w, h);
  leaves(p, clumps, seed, { leaves: 2 });
  for (const [x, y, colour, head] of heads) bloom(p, x, y, colour, head);
  return p.outline(vineLine);
}
/**
 * fence.h: two pickets a tile over two rails, its feet in the grass: every fence stands on a lawn. "leaf" has a creeper
 * starting up it, "flower" the same plant years on. Both reach over their tile on the left, where the next tile has been
 * drawn already, so a plant never ends at a tile's edge.
 */
const CLIMBERS = {
  leaf: {
    clumps: [[9.6, 17, 3.4, 3], [13.6, 18, 3, 2], [12.4, 12.4, 2.6, 3], [13.6, 8, 1.9, 2]],
    heads: [[8, 14, "p", "bud"], [12, 10, "q"], [14, 16, "p", "bud"]],
  },
  flower: {
    clumps: [[12, 10, 4.6, 3], [7, 15, 4.6, 3], [16, 15, 4.8, 2], [11.5, 17, 5, 2]],
    heads: [[10, 5, "p", "big"], [4, 11, "q", "big"], [14, 10, "p"], [10, 12, "q"], [15, 15, "p", "bud"], [8, 17, "p", "bud"]],
  },
};
function fenceH(grown) {
  const h = 22;
  const x0 = grown ? 5 : 0;
  const w = x0 + T + 2; // two pixels of finished end, which the next tile's first picket covers when there is one
  const p = new Pix(w, h);
  p.rect(x0, h - 4, T, 3, P.g2);
  const rails = new Pix(T + 2, h);
  for (const y of [6, 13]) rails.rect(0, y, T + 1, 1, P.cream).rect(0, y + 1, T + 1, 1, P.stone3).rect(0, y + 2, T + 1, 1, P.stone2);
  p.blit(rails.outline(whiteLine), x0 - 1, 0);
  const row = new Pix(T, h);
  picket(row, 1, 2, h - 5);
  picket(row, 9, 1, h - 4);
  p.blit(row.outline(whiteLine), x0, 0);
  p.stamp(x0, h - 3, ["..h...g..h....g.", ".gh.hgg.gh.h.gg.", "gg.ggg..ggg.ggg."], { h: P.g4, g: P.g3 });
  if (grown) p.blit(climber(w, h, CLIMBERS[grown], `climber ${grown}`));
  return { name: grown ? `fence.h.${grown}` : "fence.h", pix: p, anchor: [x0, h - T] };
}
/**
 * fence.v: the run going away from us up the lawn, seen end on. The pickets stand one behind another, so what shows of
 * each is its top: a cream point lit on the left and a step darker on the right, three to a tile, each standing out
 * against the lawn showing between it and the next. Down its right side the rail is glimpsed between them, and the lawn
 * beside it has a hair of shade. Dealt out in turn with "rail" (no post), a square post stands up out of every second
 * tile, and the plants climb it in patches: "leaf" over the pickets, "flower" round a post.
 *
 * A picket's foot is hidden behind the ones in front of it, so the tops of a tile's three stand over the tile before it,
 * and each tile draws its own back to front.
 */
const PICKET = 16; // from its point to its foot, as tall as the front fence's
const FEET = [3, 8, 13]; // where in its tile each picket stands
/** One picket's top, end on: its point, its shoulders, then darker where it goes down behind the next one. */
const CAP = ["..W..", ".WWS.", "WWWSD", "WWCSD", "DDDEE"];
/** The square post: a flat cap with its lit side, and a step down to the shaft. */
const POST_TOP = [".WWWCS.", "WWWCCSD", "DDDDEEE", ".WWCSD.", ".WWCSD."];
const RISE = PICKET - FEET[0] + 1; // how far the first picket's point stands up over its tile, and room for its line
const ALONG = {
  leaf: {
    clumps: [[8, 7, 3.2, 3], [11.8, 9.6, 3.2, 3], [15.2, 12.4, 2.8, 2], [11.4, 14.6, 2.6, 2], [7.4, 16.8, 2.4, 3]],
    heads: [[14, 11, "p", "bud"], [6, 16, "p", "bud"]],
  },
  flower: {
    clumps: [[6.4, 8, 4.2, 3], [15.4, 9.4, 4, 2], [11, 6, 3.6, 3], [11, 12, 4.6, 2], [5.4, 13.4, 2.8, 2], [17, 14, 2.6, 1]],
    heads: [[4, 5, "p", "big"], [13, 6, "q", "big"], [9, 10, "p"], [9, 3, "q", "bud"], [4, 12, "q"], [15, 13, "p", "bud"]],
  },
};
function fenceV(kind) {
  const w = 22;
  const h = T + RISE;
  const post = kind !== "rail" && kind !== "leaf";
  const p = new Pix(w, h);
  const x = 8; // the pickets' left edge: they stand down the middle of the tile
  const top = (foot) => RISE + foot - PICKET; // the row of a picket's point
  // Behind them: the rail down their right side, and a hair of shade on the lawn beside it, the tile's whole depth.
  for (let y = top(FEET[0]) + 2; y < top(FEET[2]) + CAP.length + 4; y++) p.set(x + 5, y, (y & 3) === 0 ? P.stone2 : P.stone3);
  for (let y = RISE; y < h; y++) p.set(x + 6, y, P.g2);
  const fence = new Pix(w, h);
  FEET.forEach((foot, k) => {
    fence.stamp(x, top(foot), CAP, WHITE);
    // The post, half way down the tile, stands a little taller and wider than the pickets round it.
    if (post && k === 1) fence.stamp(x - 1, top(foot) - 2, POST_TOP, WHITE);
  });
  p.blit(fence.outline(whiteLine));
  if (ALONG[kind]) p.blit(climber(w, h, ALONG[kind], `climber v ${kind}`));
  return { name: kind ? `fence.v.${kind}` : "fence.v", pix: p, anchor: [3, h - T] };
}
/** Two arms of iron that rise from the lower rail and curl in at the top. */
const SCROLLS = [
  ".DDD...DDD.",
  "D...D.D...D",
  "D.D.D.D.D.D",
  "D.DD...DD.D",
  "D.........D",
  ".DD.....DD.",
  "...DD.DD...",
  ".....D.....",
];
/** Quieter than the line round the fence: the railing runs the whole length of the square, behind everybody in it. */
const ironLine = (x, y, c) => (c === P.white || c === P.cream ? P.stone1 : P.stone0);
/**
 * rail.h: a post on each edge of the tile (neighbours share one) and under the top rail two curls of iron, a shade off
 * the white and with no line of their own, so they lie behind the posts like lace. With `heart` a small one sits on the
 * top rail: for every third or fourth panel.
 */
function railH(heart) {
  const w = 22;
  const h = 22;
  const p = new Pix(w, h);
  const rails = (q) => q.rect(3, 4, 16, 1, P.white).rect(3, 5, 16, 1, P.stone3).rect(3, 17, 16, 1, P.white).rect(3, 18, 16, 1, P.stone3);
  p.blit(rails(new Pix(w, h)).outline(ironLine));
  p.stamp(6, 8, SCROLLS, WHITE);
  rails(p);
  if (heart) {
    const one = new Pix(w, h).stamp(9, 2, ["Pp.pq", "PppqQ", "pppqQ", ".pqQ.", "..Q.."], { P: P.pinkP, p: P.pinkL, q: P.pink, Q: P.berry });
    p.blit(one.outline(() => P.wine));
  }
  for (const x of [2, 18]) {
    const post = new Pix(w, h).stamp(x, 1, ["WWC", "WCS", ".S."], WHITE);
    for (let y = 4; y < 21; y++) post.stamp(x, y, ["WCS"], WHITE);
    p.blit(post.outline(ironLine));
  }
  return { name: heart ? "rail.h.heart" : "rail.h", pix: p, anchor: [3, h - T] };
}

// ---- The gate ----

const GATE = { w: 48, h: 42 };
const PINK = { P: P.pinkP, p: P.pinkL, q: P.pink, b: P.berry, w: P.wine };
/** A gate post of cream stone with a lantern on it. */
function pier(p, x) {
  const q = new Pix(p.w, p.h);
  q.stamp(x, 4, [
    "...yh...",
    "..pqqb..",
    ".Ppqqbb.",
    "..WYyY..",
    "..WYyY..",
    "..WYyh..",
    "..WYyh..",
    ".hhyhht.",
  ], { ...PINK, ...GILT, W: P.white });
  q.rect(x, 12, 8, 1, P.white).rect(x, 13, 8, 1, P.cream).rect(x, 14, 8, 1, P.stone2);
  for (let y = 15; y < 38; y++) q.stamp(x + 1, y, [y === 21 || y === 28 || y === 34 ? "SDDDDE" : "WCCSSD"], WHITE);
  q.rect(x, 38, 8, 1, P.white).rect(x, 39, 8, 1, P.stone3).rect(x, 40, 8, 1, P.stone2);
  q.outline((a, b, c) => ([P.white, P.cream, P.stone3, P.stone2, P.stone1].includes(c) ? P.stone0 : selective(a, b, c)));
  p.blit(q);
}
const HEART_GATE = [
  "..PPPp....ppqq..",
  ".PPPPpp..ppppqq.",
  "PPPppppppppppqqb",
  "PPppppppppppqqqb",
  "PPpppppppppqqqqb",
  "PppppppppppqqqbB",
  ".pppppppppqqqqb.",
  "..ppppppqqqqqb..",
  "...pppppqqqqb...",
  "....ppqqqqqb....",
  ".....qqqqqb.....",
  "......qqqb......",
  ".......qb.......",
];
function wholeGate() {
  const { w, h } = GATE;
  const p = new Pix(w, h);
  const crest = (x) => {
    const u = Math.abs(x + 0.5 - 24) / 16;
    return Math.round(9 + 11 * u * u * (1.6 - 0.6 * u));
  };
  const bar = (x, y0, y1) => {
    for (let y = y0; y <= y1; y++) p.set(x, y, P.pinkL).set(x + 1, y, P.pink).set(x + 2, y, P.wine);
  };
  for (const x of [8, 13, 18, 22, 25, 29, 34, 38]) {
    bar(x, crest(x) - 2, 39);
    p.stamp(x, crest(x) - 5, ["Y", "yh", "ht"], GILT);
  }
  for (const [y0, , n] of [[35, 0, 3], [29, 0, 2]]) {
    p.rect(8, y0, 32, 1, P.pinkP).rect(8, y0 + 1, 32, n - 1, P.pink).rect(8, y0 + n, 32, 1, P.wine);
  }
  for (let x = 8; x < 40; x++) {
    const y = crest(x);
    p.set(x, y - 1, P.wine).set(x, y, P.pinkP).set(x, y + 1, P.pink).set(x, y + 2, P.wine);
  }
  const heart = new Pix(w, h);
  heart.stamp(16, 14, HEART_GATE, { ...PINK, B: P.berry });
  heart.outline(() => P.wine);
  p.blit(heart);
  for (let y = crest(24) - 1; y < 40; y++) p.set(24, y, P.wine);
  p.stamp(22, 19, [".yyh.", "yhkht", "yhkht", ".hkt."], { ...GILT, k: P.ink });
  pier(p, 0);
  pier(p, 40);
  return p;
}
/** The gate's lights: a flame in each lantern, and a tube of pink round the heart (one colour for all three tiles, so they stay one gate). */
function gateLights() {
  const { w, h } = GATE;
  const l = new Pix(w, h);
  for (const x of [0, 40]) l.stamp(x + 2, 7, ["chhc", "cHHc", "cHHc", "chhc"], { c: LIGHT.amber.core, h: LIGHT.amber.hot, H: "#fffdf2" });
  l.outline(LIGHT.amber.halo);
  const tube = new Pix(w, h);
  tube.stamp(16, 14, HEART_GATE, { P: LIGHT.pink.core, p: LIGHT.pink.core, q: LIGHT.pink.core, b: LIGHT.pink.core, B: LIGHT.pink.core });
  const inner = tube.clone();
  const within = (x, y) => [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]].every(([i, j]) => inner.opaque(x + i, y + j));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (within(x, y)) tube.clear(x, y);
  l.blit(tube);
  return l;
}
function gate() {
  const { h } = GATE;
  const whole = wholeGate();
  const glow = gateLights();
  return ["gate.l", "gate.m", "gate.r"].map((name, i) => ({ name, pix: whole.crop(i * T, 0, T, h), anchor: [0, h - T], lights: glow.crop(i * T, 0, T, h), spill: "#ffc9b4" }));
}

// ---- The bench ----

const WOOD = { 5: P.s7, 4: P.s5, 3: P.s4, 2: P.s3, 1: P.s2, 0: P.s1 };
/** A board seen from the front: lit along its top edge, its ends rounded. */
function board(p, x, y, w, tones) {
  tones.forEach((c, j) => p.hline(x + (j === 0 || j === tones.length - 1 ? 1 : 0), y + j, w - (j === 0 || j === tones.length - 1 ? 2 : 0), c));
}
const BENCH_END = [
  ".443..",
  "43.32.",
  "4...3.",
  "432.3.",
  ".3233.",
  "...33.",
  "..432.",
  "..43..",
  "..43..",
  "..32..",
  "..32..",
  "..32..",
  ".4321.",
  "43..21",
];
function bench() {
  const w = 34;
  const h = 25;
  const p = new Pix(w, h);
  // the shadow under it: deepest below the seat, thrown a little to the right
  p.ellipse(3, h - 7, 30, 7, P.stone1);
  p.rect(5, h - 6, 25, 4, P.stone0);
  const back = new Pix(w, h);
  board(back, 3, 1, 28, [P.s7, P.s5, P.s4, P.s3]);
  board(back, 3, 6, 28, [P.s5, P.s4, P.s4, P.s3]);
  back.rect(7, 10, 2, 4, P.s2).rect(25, 10, 2, 4, P.s2);
  back.outline(selective);
  p.blit(back);
  // a brass plate: somebody gave it to the town
  p.stamp(14, 7, ["yhhhht", "hhhhtt"], GILT);
  const seat = new Pix(w, h);
  board(seat, 2, 12, 30, [P.s7, P.s5, P.s5]);
  board(seat, 2, 15, 30, [P.s7, P.s5, P.s4]);
  seat.rect(2, 18, 30, 1, P.s2);
  seat.hline(3, 14, 28, P.s3);
  seat.outline(selective);
  p.blit(seat);
  for (const [x, flipX] of [[1, false], [27, true]]) {
    const end = new Pix(w, h);
    end.stamp(x, 10, BENCH_END, IRON, { flipX });
    end.outline(selective);
    p.blit(end);
  }
  return { name: "bench", pix: p, anchor: [1, h - T] };
}

// ---- Pots and flowers ----

/** A head of hydrangea: florets, so its light breaks up into petals instead of lying on it like paint on a ball. */
const HYDRANGEA = [
  "..aab..",
  ".abacb.",
  "aacabac",
  "abaabcb",
  "bacbabc",
  ".bbcbcd",
  "..ccdd.",
];
function planter() {
  const w = 24;
  const h = 28;
  const p = new Pix(w, h);
  p.ellipse(4, h - 5, 19, 5, P.stone0);
  const urn = new Pix(w, h);
  urn.stamp(4, 14, [
    "WWWCCCCCSSSSSDDD",
    "CCCSSSSSSDDDDDEE",
    ".EEEEEEEEEEEEEE.",
    ".WWCCCSSSSSDDDE.",
    ".WWCCCSSSSSDDDE.",
    "..WCCSSSSSDDDE..",
    "..WCCCSSSSDDDE..",
    "...CCSSSSDDDE...",
    "....EDDDDDEE....",
    "...WCCSSSDDDE...",
    "..WWCCSSSSDDDE..",
    "..CSSSSSDDDDEE..",
  ], WHITE);
  urn.outline(whiteLine);
  p.blit(urn);
  const green = new Pix(w, h);
  leaves(green, [[12, 8, 5.6, 2], [6, 10, 4.4, 3], [18, 10, 4.4, 2], [9, 12.5, 4, 2], [15, 12.5, 4, 1]], "planter");
  green.stamp(17, 14, [".33.", "3322", ".221", ".32.", "322.", ".21.", ".2.."], LEAVES);
  green.stamp(2, 14, ["33..", "322.", ".21.", ".2.."], LEAVES);
  green.stamp(9, 1, HYDRANGEA, PETALS.w);
  green.stamp(2, 4, HYDRANGEA, PETALS.v);
  green.stamp(14, 6, HYDRANGEA, PETALS.p);
  green.stamp(7, 8, HYDRANGEA.slice(0, 5), PETALS.q);
  green.outline(bunchLine);
  p.blit(green);
  return { name: "planter", pix: p, anchor: [4, h - T] };
}

// ---- The postbox ----

function postbox() {
  const w = 18;
  const h = 28;
  const p = new Pix(w, h);
  p.ellipse(3, h - 5, 15, 5, P.stone0);
  const q = new Pix(w, h);
  q.stamp(2, 1, [
    ".....PPpp.....",
    "...PPPpppqq...",
    "..PPppppqqqb..",
    ".PPpppppqqqqb.",
    ".ppppppqqqqbb.",
    "pppppqqqqqqbbb",
    "wwwwwwwwwwwwww",
    ".PppqqqqqqqbB.",
    ".PppqqqqqqqbB.",
    ".PpqqqqqqqqbB.",
    ".PpqqqqqqqqbB.",
    ".PpqqqqqqqqbB.",
    ".PpqqqqqqqqbB.",
    ".PpqqqqqqqqbB.",
    ".PpqqqqqqqqbB.",
    ".PpqqqqqqqqbB.",
    ".PpqqqqqqqqbB.",
    ".PpqqqqqqqqbB.",
    ".PpqqqqqqqqbB.",
    ".PpqqqqqqqqbB.",
    ".PpqqqqqqqqbB.",
    "wwwwwwwwwwwwww",
    "43322222211110",
    "32222222111110",
    ".111111111100.",
  ], { ...PINK, B: P.wine, ...IRON });
  q.outline(selective);
  p.blit(q);
  p.stamp(5, 9, [".yy.yh.", "y00y00h", "y00000h", "h00000t", ".h000t.", "..h0t..", "...t..."], { ...GILT, 0: P.ink });
  p.stamp(5, 17, ["WWWWWC", "WEWEES", "WWWWWS", "SSSSSD"], WHITE);
  return { name: "postbox", pix: p, anchor: [1, h - T] };
}

// ---- The flowerbed ----

/** Tall flowers for the back of the bed, by name: what stands above the leaves. */
const TALL = {
  tulip: ["a.b.c", "abbcc", "abbcd", ".bcd."],
  lupin: ["..a..", ".abc.", ".bac.", "abbcd", ".abc.", "abbcd", ".bcc."],
  dahlia: [".a.b.", "aabbc", "abmbc", "bbccd", ".c.d."],
};
/** Two gardeners: what each grows at the back, and the drifts of three or four of a kind in front. */
const BEDS = {
  flowerbed: {
    back: [[4, 3, "tulip", "q"], [10, 0, "lupin", "v"], [16, 3, "dahlia", "y"], [22, 1, "tulip", "p"], [27, 3, "lupin", "p"]],
    front: [
      ["p", "ball", [[4, 10], [8, 11], [2, 13], [6, 14], [10, 15]]],
      ["w", "daisy", [[14, 10], [17, 12], [14, 14]]],
      ["v", "ball", [[22, 10], [20, 14], [25, 12], [23, 16]]],
      ["y", "ball", [[30, 11], [28, 14], [31, 15]]],
    ],
  },
  "flowerbed.1": {
    back: [[3, 1, "lupin", "v"], [9, 3, "dahlia", "w"], [15, 0, "lupin", "u"], [21, 2, "lupin", "v"], [27, 3, "tulip", "y"]],
    front: [
      ["y", "ball", [[3, 12], [7, 10], [6, 14]]],
      ["v", "ball", [[11, 11], [14, 14], [16, 10], [10, 15]]],
      ["w", "daisy", [[21, 11], [24, 13], [20, 15]]],
      ["u", "ball", [[28, 10], [31, 13], [27, 14]]],
    ],
  },
};
function flowerbed(name) {
  const w = 36;
  const h = 28;
  const p = new Pix(w, h);
  const stones = new Pix(w, h);
  stones.rect(3, 16, 30, 8, P.s0);
  const STONE = {
    5: ["WWCCS", "CCSSD", "SSDDE", "DDEEE"],
    6: ["WWCCSS", "CCSSSD", "SSSDDE", "DDDEEE"],
    7: ["WWWCCSS", "CCCSSSD", "SSSSDDE", "DDDEEEE"],
  };
  for (const [x, n, y] of [[2, 6, 22], [9, 5, 23], [15, 7, 22], [23, 5, 23], [29, 5, 22]]) {
    const one = new Pix(w, h);
    one.stamp(x, y, STONE[n], WHITE);
    one.clear(x, y).clear(x + n - 1, y);
    stones.blit(one.outline(whiteLine));
  }
  p.blit(stones);
  const green = new Pix(w, h);
  leaves(green, [[7, 14, 5, 3], [14, 13, 5, 3], [22, 13, 5, 3], [29, 14, 5, 2], [6, 18, 4, 2], [13, 18.5, 4.6, 2], [21, 18.5, 4.6, 2], [29.5, 18, 4, 1]], "bed");
  const { back, front } = BEDS[name];
  for (const [x, y, kind, colour] of back) {
    green.rect(x + 2, y + TALL[kind].length, 1, 4, P.leaf1);
    green.stamp(x, y, TALL[kind], { ...PETALS[colour], m: P.s3 });
  }
  for (const [colour, head, at] of front) for (const [x, y] of at) bloom(green, x, y, colour, head);
  p.blit(green.outline(bunchLine));
  return { name, pix: p, anchor: [2, h - T] };
}

// ---- The topiary ----

function topiary() {
  const w = 24;
  const h = 36;
  const p = new Pix(w, h);
  p.ellipse(6, h - 5, 15, 5, P.stone0);
  const pot = new Pix(w, h);
  pot.rect(10, 20, 1, 6, P.s4).rect(11, 20, 2, 6, P.s2).rect(13, 20, 1, 6, P.s1);
  pot.stamp(5, 24, [
    "YTTTTttttttrrr",
    "TTTtttttttrrrR",
    ".RRRRRRRRRRRR.",
    ".Tttttttttrrr.",
    ".TTttttttrrrR.",
    "..Ttttttrrrr..",
    "..Ttttttrrrr..",
    "..Ttttttrrrr..",
    "...ttttrrrr...",
    "...RRRRRRRR...",
  ], { Y: P.s7, T: P.terra3, t: P.terra2, r: P.terra1, R: P.wine });
  pot.outline(selective);
  p.blit(pot);
  const heart = (x, y, k) => {
    // a heart from two balls and a wedge, in a box 20 by 18
    const a = (x + 0.5 - 6.6 + 0) / (5.6 * k);
    const b = (x + 0.5 - 15.4 + 0) / (5.6 * k);
    const v = (y + 0.5 - 6) / (5.6 * k);
    if (a * a + v * v <= 1 || b * b + v * v <= 1) return true;
    return y >= 6 && Math.abs(x + 0.5 - 11) <= 10 * k - (y - 6.5) * 0.92;
  };
  const t = new Tones(22, 20);
  for (let y = 0; y < 20; y++)
    for (let x = 0; x < 22; x++) {
      if (!heart(x, y, 1)) continue;
      const left = x < 11;
      const cx = left ? 6.6 : 15.4;
      const u = (x + 0.5 - cx) / 7;
      const v = (y + 0.5 - 7) / 8;
      const light = -0.55 * u - 0.75 * v + 0.45 - (left ? 0 : 0.28) + (((x >> 1) + (y >> 1) * 2) % 3 === 0 ? 0.1 : 0);
      t.set(x, y, light > 0.95 ? 4 : light > 0.52 ? 3 : light > 0.08 ? 2 : light > -0.4 ? 1 : 0);
    }
  t.tidy();
  const green = new Pix(w, h);
  t.paint(green, GREENS.leaf.tones, 1, 2);
  green.outline((a, b, c) => (c === P.leaf0 || c === P.leaf1 ? P.ink : P.leaf0));
  p.blit(green);
  return { name: "topiary", pix: p, anchor: [4, h - T] };
}

// ---- Crate and barrels ----

/** An orange: round, one light on its shoulder. */
const ORANGE = [".hhh.", "hYYhm", "hYhhm", "hhhmm", ".mmm."];
function oranges(p) {
  for (const [x, y] of [[4, 1], [9, 1], [1, 5], [6, 5], [11, 5]]) {
    const one = new Pix(p.w, p.h).stamp(x, y, ORANGE, { Y: P.s7, h: P.terra3, m: P.terra2 });
    p.blit(one.outline(() => P.wine));
  }
  const green = new Pix(p.w, p.h).stamp(7, 0, [".33.", "3322", "21.."], LEAVES).stamp(14, 4, ["33", "32", "2."], LEAVES);
  p.blit(green.outline((x, y) => (p.opaque(x, y) ? P.leaf0 : null)));
}
const FISH = ["..llll....m", ".lllllmm.mm", "llkllmmmmm.", "lwwwwmmm.md", ".wwwww....d"];
/** The morning's catch, on ice. */
function catchOfTheDay(p) {
  p.stamp(2, 6, [".WA..WWA.WA...", "WWAaWWAaWWAaWA", "WAaaWAaaWAaaAa"], GLASS);
  const one = (x, y, flipX, [l, m, d]) => p.blit(new Pix(p.w, p.h).stamp(x, y, FISH, { l, m, d, w: P.white, k: P.ink }, { flipX }).outline(() => P.navy));
  one(6, 1, true, [P.terra3, P.terra2, P.terra1]);
  one(2, 4, false, [P.sea3, P.sea1, P.navy]);
}
/** What a crate holds, and the stencil on its front that says so. */
const LOADS = {
  crate: { fill: oranges, stencil: ["..bg.", ".bbgg", "bpbbb", "bbbbr", "bbbbr", ".brr."], ink: { p: P.yellow, b: P.orange, r: P.terra2, g: P.leaf1 }, at: [6, 13] },
  "crate.1": { fill: catchOfTheDay, stencil: [".bbb..b", "bpbbbbb", "bbbbbb.", ".bbb..b"], ink: { p: P.white, b: P.sea1 }, at: [5, 14] },
};
function crate(name) {
  const { fill, stencil, ink, at } = LOADS[name];
  const w = 20;
  const h = 25;
  const p = new Pix(w, h);
  p.rect(4, h - 3, 16, 3, P.s1).clear(19, h - 1).clear(4, h - 1);
  // the far edge, then what is heaped over it
  p.blit(new Pix(w, h).rect(2, 7, 14, 3, P.s2).outline(selective));
  fill(p);
  const q = new Pix(w, h);
  q.stamp(1, 10, [
    "5555555555555553",
    "4444444444444442",
    "4400000000000042",
    ...Array(7).fill("4432221222122142"),
    "4433333333333342",
    "4333333333333332",
    "3222222222222221",
  ], WOOD);
  q.stamp(...at, stencil, ink);
  p.blit(q.outline(selective));
  return { name, pix: p, anchor: [1, h - T] };
}
/** One barrel: staves that belly out, two hoops, and a rim seen from above. `fill` is what shows inside the rim. */
function barrel(p, x, y, w, h, lid) {
  const b = new Pix(p.w, p.h);
  for (let j = 0; j < h; j++) {
    const v = (2 * j) / (h - 1) - 1;
    const half = w / 2 - Math.round(1.6 * v * v);
    const l = Math.round(x + w / 2 - half);
    const r = Math.round(x + w / 2 + half);
    const hoop = j === 2 || j === 3 || j === h - 4 || j === h - 3;
    for (let i = l; i < r; i++) {
      const u = (i + 0.5 - l) / (r - l);
      const seam = [0.3, 0.58, 0.82].some((s) => Math.abs(u - s) < 0.55 / (r - l));
      const wood = u < 0.14 ? P.s4 : u < 0.36 ? P.s5 : u < 0.62 ? P.s4 : u < 0.85 ? P.s3 : P.s2;
      const iron = u < 0.14 ? P.slate3 : u < 0.36 ? P.slate4 : u < 0.62 ? P.slate3 : u < 0.85 ? P.slate2 : P.slate1;
      b.set(i, y + j, hoop ? (j === 3 || j === h - 3 ? shade(iron) : iron) : seam ? shade(wood) : wood);
    }
  }
  b.ellipse(x + 1, y - 3, w - 2, 6, P.s7);
  b.ellipse(x + 2, y - 2, w - 4, 4, lid ? P.s4 : P.s0);
  if (lid) b.rect(x + 3, y - 1, w - 7, 1, P.s5).rect(x + 4, y, w - 8, 1, P.s3);
  b.outline(selective);
  p.blit(b);
}
const SUNFLOWER = [
  "....yy.y...",
  ".y.yYyyy.y.",
  ".yyYYyyyyh.",
  "..yYy22yyhh",
  "yyYy2211yh.",
  ".yyy2110hhh",
  "yyyh110hhh.",
  "..yyh0hhhh.",
  ".yyhyhhhth.",
  ".h.hhhht.t.",
  "...h.ht....",
];
const LITTLE_SUN = [
  "...y.y..",
  ".yyYyyy.",
  ".yYyyyh.",
  "yyy21hhh",
  ".yy10hh.",
  "yyhhhhht",
  ".hyhhht.",
  "..h.ht..",
];
/** An open barrel somebody has planted sunflowers in, and a shut one. */
function barrels() {
  const w = 28;
  const h = 35;
  const p = new Pix(w, h);
  p.ellipse(3, h - 6, 25, 6, P.s1);
  barrel(p, 14, 17, 12, 15, true);
  barrel(p, 2, 19, 13, 15, false);
  // two sunflowers in the open one
  const green = new Pix(w, h);
  green.rect(7, 8, 1, 11, P.leaf3).rect(8, 8, 1, 11, P.leaf1);
  green.line(13, 12, 10, 18, P.leaf2);
  leaves(green, [[4.8, 17.6, 3.4, 3], [12.4, 17.8, 3.2, 1], [8.6, 17.4, 4, 2]], "barrel", { leaves: 0 });
  green.stamp(2, 10, [".333.", "33322", ".3221", "..211"], LEAVES).stamp(9, 12, ["33.", "322"], LEAVES);
  green.outline(bunchLine);
  p.blit(green);
  const heads = new Pix(w, h);
  heads.stamp(11, 7, LITTLE_SUN, { ...GILT, Y: P.sand3, 2: P.s2, 1: P.s1, 0: P.s0 });
  heads.outline(() => P.s2);
  p.blit(heads);
  const big = new Pix(w, h);
  big.stamp(2, 1, SUNFLOWER, { ...GILT, Y: P.sand3, 2: P.s2, 1: P.s1, 0: P.s0 });
  big.outline(() => P.s2);
  p.blit(big);
  return { name: "barrels", pix: p, anchor: [6, h - T] };
}

/** A barrel on its side, its round end to us: planks inside an iron hoop, and the bung. */
function keg(p, x, y, size) {
  const q = new Pix(p.w, p.h);
  const r = size / 2;
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const u = (i + 0.5 - r) / r;
      const v = (j + 0.5 - r) / r;
      const d = u * u + v * v;
      if (d > 1) continue;
      const light = -0.6 * u - 0.8 * v;
      if (d > 0.6) q.set(x + i, y + j, light > 0.45 ? P.slate4 : light > -0.2 ? P.slate3 : P.slate2);
      else q.set(x + i, y + j, d > 0.46 && light > 0 ? P.s1 : i % 3 === 1 ? P.s2 : light > 0.1 ? P.s5 : light > -0.4 ? P.s4 : P.s3);
    }
  q.rect(x + r - 1, y + r + 1, 2, 2, P.s0);
  p.blit(q.outline(selective));
}
/** For the quay: one standing with a rope coiled on its lid, one lying in front of it. */
const COIL = ["..5554..", ".54..43.", "5544.433", "35444332", ".333322."];
function barrelsAtRest() {
  const w = 28;
  const h = 29;
  const p = new Pix(w, h);
  p.ellipse(4, h - 6, 24, 6, P.s1);
  barrel(p, 13, 10, 13, 16, true);
  p.blit(new Pix(w, h).stamp(15, 5, COIL, { 5: P.sand3, 4: P.sand2, 3: P.sand1, 2: P.s4 }).outline(() => P.s2));
  keg(p, 2, h - 15, 14);
  return { name: "barrels.1", pix: p, anchor: [6, h - T] };
}

export function sprites() {
  return [
    ...lamps(), fenceH(), fenceH("leaf"), fenceH("flower"), fenceV(), fenceV("rail"), fenceV("leaf"), fenceV("flower"), railH(), railH(true), ...gate(),
    bench(), planter(), postbox(), flowerbed("flowerbed"), flowerbed("flowerbed.1"), topiary(), crate("crate"), crate("crate.1"), barrels(), barrelsAtRest(),
  ];
}
