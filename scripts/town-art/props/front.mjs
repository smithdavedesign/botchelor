/**
 * The Front: the square's small things, the beach and what floats off it. Each is a little sculpture lit from the top
 * left, with its own shadow on the paving or the sand (or its ripple on the water) and one small joke for whoever
 * looks twice.
 *
 * Everything here stands on ground it knows, so a shadow is simply the next colour down that ground's ramp. A shadow
 * stays close under its thing: a picture is drawn over anyone who stands behind its bottom edge, feet and all.
 *
 * A joke told twice on one screen is half a joke, so whatever the map sets out more than once has other versions, with
 * somebody else in them and another outline: `parasol.1`, `beachparasol.3`, `buoy.1` and so on. `sprites` draws those,
 * and the pieces for the tide line and the end of the pier, only for a map that names them.
 */
import { LIGHT, P, castShadow, selective, shade, tint } from "../palette.mjs";
import { Pix, icos, isin, wave } from "../pix.mjs";

// ---- Modelling ----

/** A little figure from letters, with its outline round it (so it is two pixels wider and taller than its letters). */
const cutout = (rows, ink, line = selective) => new Pix(rows[0].length + 2, rows.length + 2).stamp(1, 1, rows, ink).outline(line);

/** Paint an ellipse: `paint(u, v, x, y)` gives the colour where u, v run from -1 to 1 across it (or pass one colour). */
function oval(p, cx, cy, rx, ry, paint) {
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
    for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
      const u = (x + 0.5 - cx) / rx;
      const v = (y + 0.5 - cy) / ry;
      if (u * u + v * v > 1) continue;
      const c = typeof paint === "function" ? paint(u, v, x, y) : paint;
      if (c) p.set(x, y, c);
    }
  return p;
}

/** How much light a round thing catches at u, v: 1 facing the light (top left), below 0 turned away from it. */
const onBall = (u, v) => -0.5 * u - 0.62 * v + 0.6 * Math.sqrt(Math.max(0, 1 - u * u - v * v));

/** A ball in hard steps: `tones` run dark to light, `cuts` are the light each step up needs. */
function ball(p, cx, cy, rx, ry, tones, cuts = [0.02, 0.42, 0.8, 0.96]) {
  return oval(p, cx, cy, rx, ry, (u, v) => {
    const l = onBall(u, v);
    let i = 0;
    while (i < tones.length - 1 && l > cuts[i]) i++;
    return tones[i];
  });
}

/** A curve through whole points, as a function of x: straight from each [x, y] to the next. */
const along = (points) => (x) => {
  let i = 0;
  while (i < points.length - 2 && x > points[i + 1][0]) i++;
  const [x0, y0] = points[i];
  const [x1, y1] = points[i + 1];
  return y0 + ((x - x0) * (y1 - y0)) / (x1 - x0);
};

/** Paint only where nothing is drawn yet: shadows and ripples go in last, behind everything. */
function behind(p, test, c) {
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) if (!p.opaque(x, y) && test(x, y)) p.set(x, y, typeof c === "function" ? c(x, y) : c);
  return p;
}
const inOval = (cx, cy, rx, ry) => (x, y) => {
  const u = (x + 0.5 - cx) / rx;
  const v = (y + 0.5 - cy) / ry;
  return u * u + v * v <= 1;
};

/**
 * A parasol's canopy, seen from above and in front: a dome of `gores` panels round a peak, with a scalloped valance
 * hanging from the near half of its rim. `lean` tips it (pixels down for every pixel to the right). Each panel is one
 * tone of its own stripe, as tight cloth is, so the dome turns from light to shade in clean wedges, and one band of
 * shine runs across the panels that face the sun. `stripes` are two ramps of five, dark to light.
 */
function canopy(p, { cx, cy, rx, ry, rise, gores = 8, turn = 0, lean = 0, stripes, hang = 3 }) {
  const ribs = Array.from({ length: gores + 1 }, (_, k) => [icos(turn + (k * 360) / gores) / 1024, isin(turn + (k * 360) / gores) / 1024]);
  const panel = (a, b) => {
    for (let k = 0; k < gores; k++) if (ribs[k][0] * b - ribs[k][1] * a >= 0 && ribs[k + 1][0] * b - ribs[k + 1][1] * a < 0) return k;
    return 0;
  };
  // Which way each panel faces: 3 the sun, 2 neither, 1 away from it.
  const facing = ribs.slice(0, gores).map(([x, y], k) => {
    const l = -0.66 * (x + ribs[k + 1][0]) - 0.5 * (y + ribs[k + 1][1]);
    return l > 0.35 ? 3 : l > -1 ? 2 : 1;
  });
  for (let y = 0; y < p.h; y++)
    for (let x = 0; x < p.w; x++) {
      const a = (x + 0.5 - cx) / rx;
      const down = y + 0.5 - cy - lean * (x + 0.5 - cx);
      // The dome stands rise * (1 - a*a - b*b) above its rim: solve for b, how far towards us this spot is.
      const q = ry * ry - 4 * rise * (rise * a * a - rise - down);
      if (q < 0) continue;
      const b = (Math.sqrt(q) - ry) / (2 * rise);
      const r = a * a + b * b;
      if (r > 1) continue;
      const k = panel(a, b);
      p.set(x, y, stripes[k % 2][facing[k] + (facing[k] === 3 && r > 0.2 && r < 0.5 ? 1 : 0)]);
    }
  // The valance: deepest in the middle of each panel, and drawn in towards the two ends of the rim, seen edge on.
  const hem = [];
  for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
    const a = (x + 0.5 - cx) / rx;
    const b = Math.sqrt(Math.max(0, 1 - a * a));
    if (b < 0.2) continue;
    const k = panel(a, b);
    const from = ribs[k][0] * b - ribs[k][1] * a;
    const to = ribs[k + 1][1] * a - ribs[k + 1][0] * b;
    const t = from / (from + to);
    const notch = (t < 0.16 || t > 0.84 ? 1 : 0) + (!lean && (t < 0.06 || t > 0.94) ? 1 : 0);
    const top = Math.round(cy + ry * b + lean * (x + 0.5 - cx));
    hem.push({ x, top, foot: top + Math.max(1, Math.min(hang, Math.round(5 * b)) - notch), c: stripes[k % 2][facing[k] - 1] });
  }
  hem.forEach(({ x, top, foot, c }, i) => {
    // No single pixel sticks out of the edge, or is missing from it.
    const [p0, p1] = [hem[i - 1]?.foot ?? foot, hem[i + 1]?.foot ?? foot];
    p.vline(x, top, Math.max(Math.min(p0, p1), Math.min(foot, Math.max(p0, p1))) - top, c);
  });
  return p;
}

// Canvas stripes, dark to light.
const CLOTH = {
  pink: [P.wine, P.berry, P.pink, P.pinkL, P.pinkP],
  cream: [P.stone2, P.stone3, P.cream, P.white, P.white],
  teal: [P.navy, P.sea1, P.sea2, P.sea3, P.sea4],
  lilac: [P.plum1, P.violet, P.lilac, P.lilacP, P.lilacP],
  orange: [P.terra1, P.terra2, P.orange, P.terra3, P.s7],
  gold: [P.s2, P.s3, P.honey, P.yellow, P.sand3],
};

// ---- The square ----

const GULL = [
  "...WWW.....",
  "..WWWWW....",
  ".yWKWWW....",
  "pyWWWWC....",
  "p..WWWCGG..",
  "...WWWGGGG.",
  "...WWCGGGGK",
  "....CCCCGKK",
  ".....y.y...",
];
const FEATHERS = { W: P.white, C: P.stone3, G: P.slate4, g: P.slate3, K: P.ink, y: P.orange, p: P.pinkL };

/** A waffle cone, mouth up: `w` wide at the mouth, narrowing to its tip over `h` rows. */
function waffle(p, cx, y0, w, h) {
  for (let j = 0; j < h; j++) {
    const half = (w / 2) * (1 - j / h);
    for (let x = Math.round(cx - half); x < Math.round(cx + half); x++) {
      const u = (x + 0.5 - cx) / half;
      const line = (x + j) % 4 === 0 || (x - j + 64) % 4 === 0;
      const lit = u < -0.3 ? 2 : u < 0.45 ? 1 : 0;
      p.set(x, y0 + j, [P.s3, P.honey, P.yellow][lit]);
      if (line) p.set(x, y0 + j, [P.s2, P.s3, P.honey][lit]);
    }
  }
  return p;
}

const WHEEL = [
  "....YYYYY....",
  "..YYkkYkkYy..",
  ".YYkkkYkkkyy.",
  ".YkYkkYkkYky.",
  "YkkkYkYkYkkky",
  "YkkkkYYykkkky",
  "YYYYYYpPyyyyy",
  "YkkkkYPykkkky",
  "YkkkYkYkykkky",
  ".YkYkkYkkyky.",
  ".YykkkYkkkyy.",
  "..yykkykkyy..",
  "....yyyyy....",
];
// What has run down the front of the cart: 32 wide, each drip with its own shaded tip.
const ICING = [
  "WWWWWWWWWWWWWWWWWWWWWWWWWWWWCCCC",
  "WWWWWWWWWWWWWWWWWWWWWWWWWWWWCCCC",
  "WWWW.WWWWW.WWWWWWW.WWWW.WWWWC.CC",
  ".WWC..WWWC.WWC.WWC..WWC..WWWC..c",
  ".WWC..WWWC.WC..WWC..WC...WWWC...",
  "..C...WWWC.....WC........WWC....",
  ".......WC.................C.....",
];
const HEART = [".HH.QP.", "HHQQPPP", "HQQPPPD", ".QPPPD.", "..PPD..", "...D..."];
const BIG_HEART = [".HHH.PPP.", "HHQQPPPPP", "HQQQPPPPD", "HQQPPPPPD", ".QPPPPPD.", "..PPPPD..", "...PPD...", "....D...."];

// Where the bulbs hang round the cart's umbrella: one in each notch of its edge.
const BULBS = [[24, 23], [32, 27], [44, 27], [52, 23]];

/** A string of little bulbs, switched on. */
function bulbs(p, at) {
  for (const [x, y] of at) p.round(x - 2, y - 2, 6, 6, 2, LIGHT.amber.halo);
  for (const [x, y] of at) p.rect(x, y, 2, 2, LIGHT.amber.core).set(x, y, LIGHT.amber.hot);
  return p;
}

/** The ice-cream cart: icing runs down its front, and the giant cone on top has a gull where the cherry was. */
function icecream({ lit = false } = {}) {
  const p = new Pix(56, 66);
  const X = 12;
  if (lit) {
    bulbs(p, BULBS);
    // The heart on its front is a lamp, with a pixel of glow all round it.
    const heart = new Pix(56, 66).stamp(X + 13, 49, HEART, { H: LIGHT.pink.hot, Q: LIGHT.pink.hot, P: LIGHT.pink.core, D: LIGHT.pink.core });
    return p.blit(heart.outline(LIGHT.pink.halo, { corners: true }));
  }
  // The umbrella behind, on its pole, with its bulbs.
  p.rect(38, 22, 2, 16, P.stone3).vline(39, 22, 16, P.stone1);
  canopy(p, { cx: 38.5, cy: 18, rx: 16, ry: 7, rise: 9, gores: 8, turn: 22, stripes: [CLOTH.teal, CLOTH.cream] });
  for (const [x, y] of BULBS) p.rect(x, y, 2, 2, P.yellow).set(x + 1, y + 1, P.honey);
  // The box: a lid seen from above with two tubs let into it, and a pink front the icing has run down.
  p.rect(X, 34, 32, 7, P.cream).hline(X, 34, 32, P.white).rect(X + 28, 35, 4, 6, P.stone3);
  for (const [x, dark, mid, light] of [[27.5, P.sea2, P.sea3, P.sea4], [34, P.honey, P.yellow, P.sand3]]) {
    oval(p, x, 37.5, 3.5, 2.1, P.plum2);
    oval(p, x, 37, 2.6, 1.9, (u, v) => (u + v < -0.5 ? light : u + v < 0.5 ? mid : dark));
  }
  p.rect(X, 41, 32, 16, P.pink).rect(X, 41, 2, 16, P.pinkL).rect(X + 28, 41, 4, 16, P.berry).rect(X, 55, 32, 2, P.berry);
  // Each drip throws a little shade on the paint below and to the right of it, as far as the box's edge.
  p.stamp(X + 1, 42, ICING, { W: P.berry, C: P.berry, c: P.wine }).stamp(X, 41, ICING, { W: P.white, C: P.stone3, c: P.stone2 });
  for (let y = 41; y < 57; y++) p.clear(X + 32, y);
  // The bar it is pushed by.
  p.rect(X + 32, 40, 6, 2, P.honey).hline(X + 32, 40, 6, P.yellow).rect(X + 37, 38, 2, 5, P.plum3).vline(X + 37, 38, 5, P.plum4);
  p.stamp(X + 13, 49, HEART, { H: P.white, Q: P.white, P: P.cream, D: P.stone3 });
  p.outline(selective);
  const wheel = cutout(WHEEL, { Y: P.yellow, y: P.honey, k: P.plum1, p: P.pinkL, P: P.pink });
  p.blit(wheel, X - 2, 49).blit(wheel, X + 19, 49);
  // The giant cone, standing in its hole in the lid.
  oval(p, 18, 37.5, 5, 2.2, P.plum2);
  const cone = new Pix(56, 66);
  waffle(cone, 18, 25, 13, 17);
  cone.map((x, y) => (y > 37 || (y === 37 && (x < 16 || x > 19)) ? null : undefined));
  ball(cone, 18, 22.5, 8.5, 5, [P.s5, P.s7, P.cream, P.white], [0.12, 0.5, 0.93]);
  cone.stamp(11, 26, [".CCC.SSSS.ss..", "..C...SS......"], { C: P.cream, S: P.s7, s: P.s5 });
  ball(cone, 18, 16, 7.5, 6, [P.berry, P.pink, P.pinkL, P.pinkP, P.white], [-0.05, 0.4, 0.86, 0.97]);
  cone.stamp(13, 1, GULL, FEATHERS);
  p.blit(cone.outline(selective));
  behind(p, inOval(30, 61.5, 19, 4), P.stone2);
  return p;
}

const CHAIR = [
  "pP.......",
  "pPP......",
  "pPP......",
  ".pP......",
  ".pP......",
  ".pP......",
  ".pQQQQQL.",
  ".pRRRRRRD",
  ".pPPPPPPP",
  ".pP...pP.",
  ".pP...pP.",
  ".pP...pP.",
  "pP.....pP",
];
// Who sits at the cafe tables, all of them matched for a laugh and dressed for the evening. The one on the left faces
// right, the one on the right faces left.
const DRESSED = { P: P.pinkL, p: P.pink, k: P.ink, n: P.ink };
const DOG = {
  rows: [
    "...LLLB......",
    "..eLLBBBB....",
    ".eeBBkBBBBn..",
    ".eeBBBBBBBn..",
    ".eeBBBlllb...",
    "..eBBbbb.....",
    "..BBPPp......",
    ".BBBBPpl.....",
    ".BBBBBll.....",
    "BBBBBBlll....",
    "BBBbBBBllll..",
  ],
  ink: { B: P.s3, L: P.s4, b: P.s2, e: P.s1, l: P.s5 },
  line: P.s0,
};
const CAT = {
  rows: [
    "...C....C....",
    "...CS..SC....",
    "...CSSSSSC...",
    "..CyCSSyCSC..",
    "..CCnCSCCSC..",
    "...CCCCCCC...",
    "....PPPPp....",
    "....CCSSCC...",
    "...CCCCSSCC..",
    "...CCCCCSCC..",
    "..CCCcCCCCC..",
  ],
  ink: { C: P.slate1, S: P.slate2, c: P.coal, y: P.yellow },
  line: P.ink,
  tail: [".C", ".C", "CC", "C.", "C.", "CC"],
};
const CACTUS = {
  rows: [
    ".....ff......",
    "....fYYf.....",
    "....hGGd.....",
    ".hd.hGGd.hd..",
    ".hd.hGGd.Gd..",
    ".hGGhGGdGGd..",
    "..dPPGpPdd...",
    "....hGGd.....",
    "...TTTTTTt...",
    "....OTTTt....",
    "....OTTtt....",
  ],
  ink: { h: P.leaf3, G: P.leaf2, d: P.leaf1, f: P.pinkL, Y: P.yellow, T: P.terra2, O: P.terra3, t: P.terra1 },
  line: P.leaf0,
};
const HEDGEHOG = {
  rows: [
    ".............",
    ".....b.b.b...",
    "...b.BbBbB.b.",
    "...sbBbBbBbB.",
    "..sSSsbBbBbBb",
    ".sSkSSsBbBbB.",
    "nSSSSSsbBbBbb",
    ".lllSSsBbBbB.",
    "...PPPpbBbBb.",
    "...lSSSsBbB..",
    "...lSSSSsbb..",
  ],
  ink: { b: P.s1, B: P.s3, s: P.s4, S: P.s5, l: P.s7 },
  line: P.s0,
};
// The gull who has the table now: his napkin on, a chip in his beak, the rest of them in front of him.
const THIEF = {
  rows: [
    "....WWWW.....",
    "...WWWWWW....",
    "..oWKWWWWC...",
    "oooWWWWWWC...",
    "YyyWWWWWC....",
    "YY.WWWWCC....",
    ".Y.PWWWPCGG..",
    "...PPpPPGGGG.",
    "...PWWWPGGGGG",
    "...WWWCCGGGKK",
    "....CCCCCKKK.",
  ],
  ink: { ...FEATHERS, o: P.orange, y: P.terra2, P: P.pink, p: P.berry, Y: P.yellow },
  line: (x, y, c) => (c === P.yellow ? P.s1 : P.stone0),
};
const CHIPS = [".Y.Y..", "YYhYY.", "PWPWPW", "PWPWPW", ".PWPW.", "..PW.."];
// What the one who should be sitting there has left instead.
const NOTE = {
  rows: ["..WWWWWWWWW..", "..SWWWWWWWS..", "..WSWWWWWSW..", "..WWSPPPSWW..", "..WWWPPDWWW..", "..WWWWWWWWC..", "..WWWWWWWCC.."],
  ink: { W: P.white, C: P.stone3, S: P.stone2, P: P.pink, D: P.berry },
  line: P.stone0,
};

const IRON = { p: P.plum4, P: P.plum3, Q: P.pinkL, L: P.pinkP, R: P.pink, D: P.berry };
/** An iron chair with a pink seat, its back to the left or (`flipX`) to the right, where less light falls on it. */
const chair = (p, x, flipX = false) => p.blit(cutout(CHAIR, flipX ? { ...IRON, p: P.plum2, L: P.pinkL } : IRON), x, 32, { flipX });

/**
 * A cafe table for two under its parasol, seen from above, with somebody on each chair. The dog and the cat have never
 * met before tonight; at the spare tables sit a cactus with a hedgehog, and a note with a gull. `food` draws whatever
 * stands on the cloth beside the candle.
 */
function parasol(left, right, { lit = false, cloth = CLOTH.lilac, lean = 0, food = () => {} } = {}) {
  const p = new Pix(40, 56);
  const cx = 20;
  if (lit) {
    const { core, hot, halo } = LIGHT.amber;
    return p.round(cx - 7, 25, 8, 9, 3, halo).rect(cx - 4, 28, 2, 3, core).rect(cx - 4, 29, 1, 2, hot);
  }
  chair(p, 0);
  chair(p, 29, true);
  for (const [{ rows, ink, line, tail }, x] of [[left, 1], [right, 25]]) {
    p.blit(cutout(rows, { ...DRESSED, ...ink }, line), x, 39 - rows.length);
    if (tail) p.blit(cutout(tail, ink, line), 36, 38);
  }
  // A round top with a checked cloth that hangs in folds, on one iron foot.
  const table = new Pix(40, 56);
  table.rect(18, 45, 4, 4, P.plum2).vline(18, 45, 4, P.plum3).rect(16, 49, 8, 2, P.plum2).hline(16, 49, 7, P.plum3);
  for (let x = 12; x < 28; x++) {
    const dx = (x + 0.5 - cx) / 8;
    const y = Math.round(37 + 3.2 * Math.sqrt(1 - dx * dx));
    for (let j = 0; j < (x % 4 < 2 ? 5 : 6); j++) table.set(x, y + j, x % 4 < 2 ? (x < 22 ? P.pinkL : P.pink) : x < 22 ? P.cream : P.stone3);
  }
  oval(table, cx, 37, 8, 3.4, (u, v, x, y) => (((x >> 1) + (y >> 1)) % 2 ? P.pinkP : P.white));
  table.rect(cx - 1, 20, 2, 17, P.stone1).vline(cx, 20, 17, P.stone0);
  p.blit(table.outline(selective));
  // A candle in a saucer, lit when the lamps are.
  p.rect(cx - 5, 36, 4, 1, P.stone1).rect(cx - 4, 31, 2, 5, P.white).vline(cx - 3, 31, 5, P.stone2).set(cx - 4, 30, P.s1);
  food(p);
  const top = canopy(new Pix(40, 56), { cx, cy: 16, rx: 18.5, ry: 8.5, rise: 9, gores: 8, turn: 22, lean, stripes: [cloth, CLOTH.cream] });
  p.blit(top.outline(selective));
  return behind(p, inOval(21, 51, 15, 4), P.stone2);
}

// ---- The beach ----

const STARFISH = {
  rows: [
    ".....L.....",
    "....LOo....",
    "....LOo....",
    "LLLLOOOoooo",
    ".LKKKKKKKo.",
    "..KgKOKgK..",
    "..OOOOOOo..",
    "..LOkkOOo..",
    ".LOOo.OOoo.",
    ".LOo...Ooo.",
    ".oo.....oo.",
  ],
  ink: { L: P.s7, O: P.terra3, o: P.terra2, K: P.ink, g: P.slate4, k: P.terra1 },
  line: P.terra1,
};
// An octopus putting sun cream on its own head. It is the only one on the beach who can reach.
const OCTOPUS = {
  rows: [
    "..........YYYh.",
    "..........YPYh.",
    "..........YYYhv",
    "...........cc.v",
    "......WW...WW.v",
    "....LLWWWVV..vV",
    "...LLVWWVVVv.VV",
    "...LVVVWVVVv.Vv",
    "...KKKKKKKKKKVv",
    "...KgKKVVKgKKV.",
    "...VVVVVVVVVvv.",
    "...VVVVkkVVVv..",
    "..VVVVVVVVVVvv.",
    ".VVvVVvVVvVVvVv",
    "VVv.VV.vVv.VV.v",
    "Vv.VVv..VV.vVV.",
    ".v.Vv...Vv..vV.",
  ],
  ink: { L: P.lilacP, V: P.lilac, v: P.violet, K: P.ink, g: P.slate4, k: P.plum1, W: P.white, c: P.cream, Y: P.yellow, h: P.honey, P: P.pink },
  line: (x, y, c) => (c === P.yellow || c === P.honey || c === P.cream ? P.s1 : P.plum1),
};
// A dachshund who has rolled himself up in his towel to be funny, and has thought about the mustard.
const HOTDOG = [
  "...BBB....ssssssssss....",
  "..BLLBB.ssSSSSSSSSSSss..",
  ".BLkLBeeSSSSSSSSSSSSSSs.",
  "nBBBBeeeBYYBBBYYBBBYYBtt",
  "nBBBBeeeYBBYBYBBYBYBBYtt",
  ".BBBbeeeBBBBYBBBBYBBBbt.",
  "..bbb.eehhhhhhhhhhhhhh..",
  ".....hSSSSSSSSSSSSSSSSh.",
  ".....hhSSSSSSSSSSSSSShh.",
  ".......hhhhhhhhhhhhhh...",
];
const MUSTARD = ["..r..", "..r..", ".rrr.", "YYYyy", "YWWWy", "YWWWy", "YYYyy", "YYYyy", ".yyy."];
const PAPERBACK = [".WWWWW.WWWWC.", "WttttWcWtttCC", "WWWWWWcWWWWWC", "WtttWWcWttWWC", "WWWWWWcWWWWWC", "WttttWcWtttCC", "NNNNNPPNNNNNN", ".....PP......"];
const FLASK = [".rrr.", ".rRr.", ".rrr.", "QTTTt", "QTTTt", "CCCcc", "QTTTt", "QTTTt", "QTTTt", ".ttt."];
const CLAWS = ["..t..", ".ttt.", "t.t.t"];

/**
 * A towel spread on the sand, `w` by `h`, its near left corner at x, y. Its stripes run its whole length, its short
 * ends slant away from us and are fringed. Flat things get a lit edge and a dark one, not an outline.
 */
function towel(p, x, y, w, h, [dark, base, light]) {
  for (let j = 0; j < h; j++) {
    const from = x + j;
    const c = j === h - 1 ? light : j === 0 ? dark : ((h - j) >> 1) % 2 ? P.white : base;
    p.hline(from, y - j, w, c);
    if (j % 2) p.clear(from, y - j).clear(from + w - 1, y - j);
  }
  return p.hline(x + 1, y + 1, w - 2, P.s4);
}

/** Where the bulbs hang round a canopy: one at the foot of every rib on the near side. */
const festoon = ({ cx, cy, rx, ry, gores, turn, lean }) => {
  const at = [];
  for (let d = turn; d < 180; d += 360 / gores) if (isin(d) > 200) at.push([Math.round(cx - 1 + (rx - 0.5) * (icos(d) / 1024)), Math.round(cy + ry * (isin(d) / 1024) + lean * rx * (icos(d) / 1024)) + 2]);
  return at;
};

/**
 * A big striped beach parasol, planted aslant, with bulbs round its rim and its shade on the sand to the right of it.
 * `dome` says how its canopy is cut and which way it tips, `scene` draws what its owner has left in the sun beside it.
 */
function beachparasol(scene, { lit = false, cloth = CLOTH.pink, dome = {} } = {}) {
  const [W, H] = [40, 52];
  const top = { cx: 19.5, cy: 18, rx: 18.4, ry: 8, rise: 10, gores: 10, turn: 18, lean: -0.15, stripes: [cloth, CLOTH.cream], ...dome };
  if (lit) return bulbs(new Pix(W, H), festoon(top));
  const p = new Pix(W, H);
  // The pole, planted behind the towel, dark where the canopy shades it.
  for (let y = 16; y < 39; y++) {
    const x = 19 - Math.round((y - 27) * top.lean * 0.9);
    p.set(x, y, y < 31 ? P.stone1 : P.cream).set(x + 1, y, y < 31 ? P.stone0 : P.stone2);
  }
  const shade = inOval(27, 43, 13, 4.5);
  p.outline(selective).blit(scene(new Pix(W, H), shade));
  const cover = canopy(new Pix(W, H), top);
  cover.stamp(18 + Math.round(top.lean * 10), Math.round(top.cy - top.rise) - 4, [".y.", "yyh", "yhh"], { y: P.yellow, h: P.honey });
  for (const [x, y] of festoon(top)) cover.rect(x, y, 2, 2, P.yellow).set(x + 1, y + 1, P.honey);
  return behind(p.blit(cover.outline(selective)), shade, P.sand1);
}

/** Somebody in shades on a striped towel, who has kept out of the shade, with their own shadow beside them. */
const sunbather = ({ rows, ink, line }, stripes, x, y) => (p, shade) => {
  castShadow(towel(p, 2, 47, 27, 11, stripes), shade);
  const body = cutout(rows, ink, line);
  castShadow(p, (i, j) => body.opaque(i - x - 1, j - y - 1) && p.opaque(i, j));
  return p.blit(body, x, y);
};

/** A book left open at the good bit, a flask, and the prints of three-toed feet going off towards the sea. */
function goneSwimming(p, shade) {
  castShadow(towel(p, 6, 45, 25, 9, [P.berry, P.pink, P.pinkL]), shade);
  p.blit(cutout(PAPERBACK, { W: P.white, C: P.cream, c: P.stone2, t: P.stone1, P: P.pink, N: P.sea2, n: P.sea1 }, P.navy), 9, 36);
  p.blit(cutout(FLASK, { r: P.slate3, R: P.slate4, Q: P.yellow, T: P.honey, t: P.s3, C: P.cream, c: P.stone3 }), 32, 36);
  for (const [x, y] of [[11, 48], [5, 49], [1, 45]]) p.stamp(x, y, CLAWS, { t: P.s4 });
  return p;
}

/** A sausage dog in a bun, and the bottle he has thought to bring. */
function hotdog(p) {
  p.blit(cutout(HOTDOG, { B: P.s3, L: P.s4, b: P.s2, e: P.s1, k: P.ink, n: P.ink, t: P.s2, s: P.sand3, S: P.s7, h: P.s5, Y: P.yellow }, P.s0), 1, 36);
  return p.blit(cutout(MUSTARD, { r: P.terra2, Y: P.yellow, y: P.honey, W: P.pinkL }), 30, 35);
}

/**
 * A deckchair seen from its corner, facing the sea and a little to the right (`face` 1) or to the left (-1), so two of
 * them sit turned to each other. x, y is the ground under its near back leg. It is laid out in its own measures: `t`
 * from its back to its front, `s` across it, `h` up from the sand. The cloth hangs from a high bar to a low one and
 * sags between them, so its stripes curve with it: light on the back, dark in the lap. `sitter` draws whoever sits in
 * it: over the cloth and the top bar, behind the near side of the frame.
 */
function deckchair(p, x, y, face, cloth, sitter = () => {}) {
  const [deep, wide, top, bar, sag] = [18, 13, 14, 6, 1];
  const at = (t, s, h) => [Math.floor(x + face * (0.6 * t + 0.76 * s)), Math.floor(y + 0.5 * t - 0.24 * s - h)];
  const bend = (top - (top - bar) * 0.62 - sag) / 0.94;
  const hang = (u) => top - (top - bar) * u - bend * 4 * u * (1 - u);
  const pole = (q, a, b, light, dark) => q.line(...a, ...b, light).line(a[0] + 1, a[1], b[0] + 1, b[1], dark);
  const rail = (q, a, b) => q.line(...a, ...b, P.s7).line(a[0], a[1] + 1, b[0], b[1] + 1, P.s4);
  const far = new Pix(p.w, p.h);
  pole(far, at(0, wide, top), at(deep + 1, wide, 0), P.s3, P.s2);
  pole(far, at(deep, wide, bar), at(3, wide, 0), P.s3, P.s2);
  pole(far, at(deep, 0, bar), at(3, 0, 0), P.s3, P.s2);
  p.blit(far.outline(selective));
  const sling = new Pix(p.w, p.h);
  for (let i = 0; i <= 320; i++)
    for (let s = 0; s < wide; s += 0.2) {
      const u = i / 320;
      const tone = u < 0.08 ? 1 : u < 0.4 ? 2 : u < 0.62 ? 1 : 0;
      sling.set(...at(deep * u, s, hang(u)), cloth[Math.floor(s / 3) % 2][tone + (face < 0 && u < 0.62 ? 1 : 0)]);
    }
  p.blit(sling.outline(selective));
  p.blit(rail(new Pix(p.w, p.h), at(0, -1, top), at(0, wide + 1, top)).outline(selective));
  sitter();
  const near = pole(new Pix(p.w, p.h), at(0, 0, top + 1), at(deep + 1, 0, 0), P.s5, P.s3);
  return p.blit(rail(near, at(deep, -1, bar), at(deep, wide + 1, bar)).outline(selective));
}

// A crab, and the same crab behind a newspaper.
const CRAB = [
  ".OO.........OO.",
  "OL.O.......O.OO",
  "OOOO.wk.wk.OOOO",
  ".OO..wk.wk..OO.",
  "..O.OOOOOOO.O..",
  "..OOLLLOOOOOO..",
  "....LOOOOOOo...",
  ".ooOOOkkkOOooo.",
  "o..oOOOOOOOo..o",
  "..o.o.....o.o..",
];
const READER = [
  "...ww....ww......",
  "...wk....wk......",
  "....O....O.......",
  "...LOOOOOOOO.....",
  "..LLOOOOOOOOO....",
  "OOWWWWWWCCCCCCCOO",
  "OLWttttWCPPCPPCOL",
  "OOWWWWWWCPPPPPCOO",
  ".OWtttWWCCPPPCCO.",
  "..WWWWWWCCCPCCC..",
  "..WttttWCCCCCCC..",
  "..CCCCCCccccccc..",
  "...ooOOOOOOoo....",
  "..o..o....o..o...",
];
const SHELLED = { o: P.terra1, O: P.terra2, L: P.terra3, w: P.white, k: P.ink };
const NEWS = { ...SHELLED, W: P.white, C: P.cream, c: P.stone3, t: P.stone1, P: P.pink };
// Two snowmen on their holidays. One of them has been here since this morning.
const SNOWMAN = [
  ".....kkkkkk.....",
  ".....kkhkkk.....",
  ".....kkhkkk.....",
  ".....PPPPPP.....",
  "...kkkkkkkkkk...",
  "....WWWWWWCC....",
  "...WKKKKKKKKC...",
  "...WKgKWKgKCC...",
  "...WWWOOOWWCC...",
  "....WWkkWWCC....",
  "...tTTTTTTTs....",
  "..WWWtTsWWWCC...",
  ".WWWWtTsWWWWCC..",
  ".WWWWtTsWkWWCC..",
  ".WWWWWWWWWWWCc..",
  ".WWWWWWWWkWWCc..",
  "..WWWWWWWWCCc...",
  "...cCCCCCCcc....",
];
const THAWED = [
  "....kkkkkk...",
  "....kkhkkk...",
  "....TTTTTT...",
  "..kkkkkkkkkk.",
  "...WWWWWWWC..",
  "..KKKKKKKKKC.",
  ".WKgKWKgKWWCc",
  "WWWWOOOWWWWCc",
  "WWWWWkkWWWCCc",
  "cCWWWWWWCCCc.",
];
const SNOW = { W: P.white, C: P.sea4, c: P.sea3, k: P.plum1, h: P.plum2, K: P.ink, g: P.slate4, O: P.orange, P: P.pink, t: P.sea3, T: P.sea2, s: P.sea1 };
const STRAW_HAT = ["...yyyy...", "..yyYYhh..", "..pppPPP..", "yyyyYYYhhh", ".hhhhhhhh."];
const STRAW = { y: P.sand3, Y: P.yellow, h: P.honey, p: P.pinkL, P: P.pink };

/** The sand under a pair of chairs, in the shade of each. */
const shadedSand = (p, y) => behind(p, (i, j) => inOval(16, y, 12, 4)(i, j) || inOval(42, y, 12, 4)(i, j), P.sand1);

/** Two deckchairs turned to each other: somebody's hat is keeping one, and a crab has the other, and the paper. */
function deckchairs() {
  const p = new Pix(56, 36);
  deckchair(p, 3, 19, 1, [CLOTH.pink, CLOTH.cream], () => p.blit(cutout(STRAW_HAT, STRAW), 11, 11));
  deckchair(p, 52, 19, -1, [CLOTH.teal, CLOTH.cream]);
  p.blit(cutout(READER, NEWS, (x, y, c) => (c === P.white || c === P.cream || c === P.stone3 ? (y < 4 ? P.ink : P.stone0) : P.wine)), 30, 5);
  return shadedSand(p, 29);
}

/** Two snowmen on their holidays. The one on the left has had a little more sun than he should. */
function snowmen() {
  const p = new Pix(56, 42);
  const cold = (x, y, c) => (c === P.orange ? P.terra1 : c === P.white || c === P.sea4 || c === P.sea3 ? P.sea1 : P.ink);
  deckchair(p, 3, 25, 1, [CLOTH.lilac, CLOTH.cream], () => p.blit(cutout(THAWED, SNOW, cold), 10, 14));
  deckchair(p, 52, 25, -1, [CLOTH.pink, CLOTH.cream], () => p.blit(cutout(SNOWMAN, { ...SNOW, t: P.pinkL, T: P.pink, s: P.berry }, cold), 31, 6));
  // What has run through the cloth, shining on the sand.
  const puddle = (cx, rx) => behind(p, inOval(cx, 35.5, rx, 2.6), (x, y) => (y < 35 ? P.sea3 : x < cx - 2 && y === 35 ? P.white : P.sea4));
  puddle(15, 9);
  puddle(42, 5);
  return shadedSand(p, 35);
}

/**
 * A surfboard standing on its tail, `h` tall and `wide` across its middle, with its tail dug into the sand. `lean` is
 * how far its nose leans (pixels); `paint(u, j)` gives the pattern: u from -1 to 1 across, j rows from the nose.
 */
function board({ x, y, h, wide, lean, line, paint }) {
  const p = new Pix(40, 56);
  for (let j = 0; j < h; j++) {
    const t = (j + 0.5) / h;
    const half = (wide / 2) * (t < 0.5 ? Math.sqrt(t / 0.5) * (1.2 - 0.4 * t) : 1 - 1.5 * (t - 0.5) * (t - 0.5));
    const cx = x + (1 - t) * lean;
    const from = Math.round(cx - half);
    const to = Math.round(cx + half);
    for (let i = from; i < to; i++) {
      const c = paint((i + 0.5 - cx) / half, j);
      p.set(i, y + j, i === from && j > 1 ? tint(c) : i === to - 1 || (i === to - 2 && j > 8 && j < h - 8) ? shade(c) : c);
    }
  }
  return p.outline(line);
}

/** Three surfboards standing in the sand, each with a long glint on its wax. Something has had a bite of the yellow one. */
function surfboards() {
  const p = new Pix(40, 56);
  const waxed = (c, from, to, stripe = () => null) => (u, j) => stripe(u, j) ?? (u > -0.7 && u < -0.25 && j > from && j < to ? tint(c) : c);
  const left = board({ x: 12, y: 13, h: 38, wide: 10, lean: -3, line: P.navy, paint: waxed(P.sea2, 6, 16, (u, j) => ((j > 21 && j < 26) || j === 27 || j === 28 ? P.cream : null)) });
  const right = board({ x: 27.5, y: 9, h: 42, wide: 12, lean: 4, line: P.s1, paint: waxed(P.yellow, 24, 30, (u, j) => ((j > 30 && j < 33) || (j > 33 && j < 36) ? P.orange : null)) });
  // The bite: five tooth marks round an arc, and the white foam inside the board showing along it.
  const teeth = [[32, 16.5], [29.5, 19.5], [28.5, 23], [29.5, 26.5], [32, 29.5]];
  const bitten = (x, y, r) => teeth.some(([cx, cy]) => inOval(cx, cy, r, r)(x, y)) || inOval(36, 23, 6, 7)(x, y);
  right.map((x, y) => (bitten(x, y, 2) ? null : undefined));
  right.map((x, y, c) => (c !== P.s1 && bitten(x, y, 3.1) ? P.white : undefined));
  right.outline(P.s2);
  const mid = board({ x: 19, y: 3, h: 49, wide: 12, lean: 0, line: P.wine, paint: waxed(P.pink, 9, 24, (u, j) => (j > 5 && u > -0.2 && u < 0.2 ? P.cream : null)) });
  p.blit(left).blit(right).blit(mid);
  // A little hill of dug sand round each tail, lit on its left, and the shadow they throw.
  const hill = (u, v) => (v > 0.6 || u + v > 0.75 ? P.sand1 : u + v < -0.45 ? P.sand3 : P.sand2);
  oval(p, 30, 52, 7, 3.5, hill);
  oval(p, 12, 52, 7, 3.5, hill);
  oval(p, 20.5, 53, 7, 3, hill);
  return behind(p, inOval(25, 51.5, 15, 4.5), P.sand1);
}

// Wet sand is darker than dry, and its far side a good step darker still, or a castle would sink into the beach.
const WET = { H: P.sand3, M: P.sand1, m: P.s4, D: P.s3, K: P.s2, k: P.s1 };
const KEEP = [
  "HH.MM.Mm.DD",
  "HMKMMKMDKDD",
  "HMMMMMMmDDD",
  ".KKKKKKKKK.",
  ".HMMMMMmDD.",
  ".HMMMkMmDD.",
  ".HMMkkkmDD.",
  ".HMMkkkmDD.",
  ".HMMMMMmDD.",
  "HMMMMMMmDDD",
  "HMMMMMMmDDD",
  "HMMMMMMmDDD",
];
const TOWER = ["HH.MM.DD", "HMKMMKDD", "HMMMMmDD", ".KKKKKK.", ".HMMMmD.", ".HMMMmD.", ".HMMMmD.", "HMMMMmDD", "HMMMMmDD", "HMMMMmDD"];
const TOP = ["H.M.D", "HKMKD", "HMMmD", ".KKK.", ".MMD."];
const PAPER_PARASOL = ["....y....", "...QPc...", "..QQPWc..", ".QQWPWWc.", "QQWWPPWcc", "....s...."];
const SPIRE = ["..W..", "..Wp.", ".WWp.", ".pWP.", "WWpP.", ".WWPp"];
const SHELL = { W: P.white, p: P.pinkP, P: P.pinkL };
const PAPER = { y: P.yellow, Q: P.sea3, P: P.sea2, W: P.cream, c: P.stone3, s: P.s2 };
const BUCKET = [".hhhhhh.", "h......h", "QPPPPPPD", "dddddddd", ".QPPPPD.", ".QPWPPD.", ".QPPPPD.", "..QPPD.."];

/** The castle itself, without what its builder stuck on it: the keep, two towers and the wall between them. */
function castle(p, cx) {
  p.stamp(cx - 2, 6, TOP, WET).stamp(cx - 5, 10, KEEP, WET);
  for (const x of [cx - 13, cx + 5]) p.stamp(x, 17, TOWER, WET).stamp(x, 22, TOWER.slice(5), WET);
  for (let x = cx - 6; x < cx + 7; x++) {
    const up = (x - cx + 6) % 4 < 2;
    p.rect(x, up ? 21 : 23, 1, up ? 11 : 9, x < cx + 1 ? P.sand1 : x < cx + 4 ? P.s4 : P.s3);
    if (up) p.set(x, 21, P.sand3);
  }
  return p.rect(cx - 2, 26, 5, 6, P.s2).rect(cx - 1, 26, 3, 6, P.s1).set(cx, 25, P.s2);
}

/** A sandcastle with a moat, a bridge made of a lolly stick and a shell for a spire. At night somebody is in. */
function sandcastle({ lit = false } = {}) {
  const p = new Pix(40, 37);
  const cx = 17;
  if (lit) {
    p.rect(cx - 1, 16, 3, 2, LIGHT.window.core).set(cx, 15, LIGHT.window.core).set(cx - 1, 16, LIGHT.window.hot);
    return p.rect(cx - 1, 27, 3, 4, LIGHT.window.core).rect(cx - 1, 28, 1, 2, LIGHT.window.hot);
  }
  castle(p, cx).outline(() => P.s1);
  // What the builder stuck on top: a flag, a shell, the paper parasol out of a drink.
  const bits = new Pix(40, 37).vline(cx, 1, 6, P.s2).stamp(cx + 1, 1, ["P...", "PPP.", "PPPD", "PD.."], { P: P.pink, D: P.berry });
  bits.stamp(cx - 12, 10, SPIRE, SHELL).stamp(cx + 5, 10, PAPER_PARASOL, PAPER);
  p.blit(bits.outline(selective));
  // The moat, filled from the bucket, with a bank of dug sand round it.
  const ringed = (rx, ry) => inOval(cx, 30, rx, ry);
  const water = (x, y) => ringed(16, 5.6)(x, y) && !ringed(13.2, 3.4)(x, y);
  behind(p, (x, y) => y > 27 && water(x, y), (x, y) => (!water(x, y - 1) ? P.sea1 : y > 33 ? P.sea3 : P.sea2));
  behind(p, (x, y) => y > 27 && ringed(17, 6.6)(x, y), (x, y) => (ringed(13.2, 3.4)(x, y) ? P.sand1 : x < cx ? P.sand3 : P.sand1));
  p.rect(cx - 1, 31, 3, 5, P.s7).vline(cx + 1, 31, 5, P.s5).hline(cx - 1, 36, 3, P.s3);
  p.blit(cutout(BUCKET, { h: P.slate4, Q: P.pinkL, P: P.pink, D: P.berry, d: P.berry, W: P.white }), 30, 25);
  return p;
}

// A king, his crown, and the paper parasol he is leaving in.
const ABDICATION = [
  "......s....",
  "..y.y.s....",
  "..yyy.s....",
  "..kOkOs....",
  "..OOOOs....",
  "QQQQPWWWccc",
  ".QQQPWWWcc.",
  "..QQPWWcc..",
  "....PWc....",
];

/** The same castle an hour later. Half of it has gone back to being beach, and its king is leaving by parasol. */
function washedCastle({ lit = false } = {}) {
  const p = new Pix(40, 39);
  const cx = 17;
  if (lit) return p.rect(cx - 1, 16, 3, 2, LIGHT.window.core).set(cx, 15, LIGHT.window.core).set(cx - 1, 16, LIGHT.window.hot);
  castle(p, cx);
  // The right side has slid: what stood above this line is gone, and lies below it as one long slope in its own shade.
  const slope = along([[0, 0], [cx + 1, 6], [cx + 3, 13], [cx + 5, 18], [cx + 8, 22], [cx + 12, 25.5], [cx + 16, 27], [cx + 20, 30]]);
  const foot = along([[cx, 32], [cx + 10, 32.5], [cx + 16, 31.5], [cx + 20, 30]]);
  for (let x = cx + 2; x < 40; x++)
    for (let y = 0; y < 34; y++) {
      const deep = y - Math.round(slope(x));
      if (deep < 0) p.clear(x, y);
      else if (y < Math.round(foot(x)) && (x > cx + 3 || deep < 2)) p.set(x, y, deep === 0 ? P.sand3 : deep < 3 ? P.sand1 : deep < 7 ? P.s4 : P.s3);
    }
  p.outline(() => P.s1);
  // The top of the right-hand tower, on its way down.
  const cap = new Pix(40, 39);
  ["HM.MM.mD", "HMMMMmmD", "HMMMmmDD", "HMMMmmDD"].forEach((row, j) => [...row].forEach((c, i) => cap.set(cx + 9 + i - (j >> 1), 18 + j + (i >> 1), WET[c])));
  p.blit(cap.outline(() => P.s1));
  const flag = new Pix(40, 39).vline(cx, 1, 7, P.s3).stamp(cx + 1, 1, ["WWW..WC", "WWWWWWC", "WWWWWCC", "WWCCWC.", "C...CC."], { W: P.white, C: P.stone3 });
  p.blit(flag.outline(selective));
  p.blit(cutout(ABDICATION, { ...PAPER, O: P.terra3, k: P.ink, y: P.yellow }), 0, 28);
  // The wave that did it, on its way out: foam at its edge, clear water over the sand, darker where it meets the walls.
  const wash = (grow) => inOval(19.5, 32, 19 + grow, 6 + grow);
  const dry = p.clone();
  behind(p, (x, y) => y > 27 && wash(-1)(x, y), (x, y) => (!wash(-1)(x, y - 2) || dry.opaque(x, y - 1) || dry.opaque(x, y - 2) ? P.sea2 : P.sea3));
  return behind(p, (x, y) => y > 28 && wash(0)(x, y), P.white);
}

// ---- The lifeguard, the net, the boat ----

const LIFEBUOY = [
  "....OOOOO....",
  "..WWOOOOOWW..",
  ".WWWOOOOOWWC.",
  ".WWWW...WWWC.",
  "OOOW.....WOOo",
  "OOO.......OOo",
  "OOO.......OOo",
  "OOO.......OOo",
  "OOOW.....CooO",
  ".WWWW...CCCC.",
  ".WWCOoooOCCC.",
  "..CCOooooCC..",
  "....ooooo....",
];
const CORK = { O: P.orange, o: P.terra2, W: P.white, C: P.stone3 };
const ON_DUTY = [
  "....PPPP....",
  "...QPPPPP...",
  "...PPPPPDDDD",
  "...WWWWKW...",
  "...WWWWWWyyy",
  "..GCWWWWWyy.",
  ".GGGCWWPW...",
  ".GGGGCWYYW..",
  "KGGGGCCYWW..",
  "KKKGGCCCW...",
  "KK..CCCC....",
  "....y..y....",
];

/** The lifeguard's high chair, with its buoy and flag. A gull has passed the exam. */
function lifeguard() {
  const p = new Pix(40, 68);
  const X = 12;
  const spread = (y) => Math.floor((y - 32) / 8);
  // Back legs in shade, and the rungs between the front pair.
  const rungs = new Pix(40, 68);
  rungs.line(X + 3, 34, X + 2, 59, P.stone1).line(X + 12, 34, X + 13, 59, P.stone1);
  for (let y = 38; y < 62; y += 6) {
    const out = spread(y);
    rungs.rect(X + 2 - out, y, 12 + out * 2, 1, P.white).rect(X + 2 - out, y + 1, 12 + out * 2, 1, P.stone3).rect(X + 2 - out, y + 2, 12 + out * 2, 1, P.stone0);
  }
  for (let y = 33; y < 64; y++) {
    const out = spread(y);
    p.set(X - out, y, P.white).set(X + 1 - out, y, P.cream).set(X + 2 - out, y, P.stone3);
    p.set(X + 13 + out, y, P.cream).set(X + 14 + out, y, P.stone3).set(X + 15 + out, y, P.stone2);
  }
  // The flag: pink over yellow, the safe place to swim.
  p.vline(X + 16, 2, 28, P.s4).vline(X + 17, 2, 28, P.s2).rect(X + 16, 1, 2, 1, P.yellow);
  for (let x = 0; x < 9; x++) {
    const dy = wave(x, 9, 1, 20);
    p.rect(X + 18 + x, 3 + dy, 1, 4, x > 2 && x < 5 ? P.pinkL : x > 6 ? P.berry : P.pink).rect(X + 18 + x, 7 + dy, 1, 4, x > 2 && x < 5 ? P.sand3 : x > 6 ? P.honey : P.yellow);
  }
  // Seat and back.
  p.round(X + 1, 11, 14, 18, 2, P.cream).vline(X + 1, 13, 16, P.white).vline(X + 14, 13, 16, P.stone2).hline(X + 3, 11, 10, P.white);
  for (const x of [X + 5, X + 10]) p.vline(x, 12, 17, P.stone2);
  p.rect(X - 1, 28, 18, 3, P.cream).hline(X - 1, 28, 18, P.white).rect(X - 1, 31, 18, 2, P.pink).hline(X - 1, 32, 18, P.berry).hline(X, 31, 5, P.pinkL);
  p.outline(selective);
  behind(p, (x, y) => rungs.opaque(x, y), (x, y) => rungs.get(x, y));
  p.blit(cutout(LIFEBUOY, CORK), X - 7, 39);
  p.blit(cutout(ON_DUTY, { ...FEATHERS, P: P.pink, Q: P.pinkL, D: P.berry, Y: P.yellow }), X + 1, 16);
  behind(p, inOval(X + 10, 63.5, 14, 4), P.sand1);
  return p;
}

const FISH = ["....bbb.....", "..bLLBBb..b.", ".LLLBBBBbbB.", "LwkBSBSBBBB.", "LwwBBSBSBBb.", "pLBBBBBBb.B.", ".pSSSSSb..b.", "...SSS......"];
const SCALES = { L: P.sea3, B: P.sea2, b: P.sea1, S: P.sea4, w: P.white, k: P.ink, p: P.pinkL };
const BEACH_BALL = ["...WWPP....", "..WWWPPPP..", ".LWWWWPPPP.", "LLLWWWPPPYY", "LTTTWWWYYYY", "TTTTTWYYYYH", "TTTTPPWWYYH", "tTTPPPPWWWH", ".tPPPPPWWC.", "..DPPPDWC..", "...DDDCC..."];

/** A volleyball net between two padded posts, the ball in the sand. The net has caught something. */
function volleyball() {
  const p = new Pix(88, 50);
  const top = (x) => {
    const u = (x + 0.5 - 44) / 36;
    return 7 + Math.round(4 * (1 - u * u));
  };
  const post = (x) => {
    p.rect(x, 3, 3, 42, P.cream).vline(x, 3, 42, P.white).vline(x + 2, 3, 42, P.stone2);
    p.round(x - 1, 23, 5, 19, 1, P.pink).vline(x - 1, 24, 17, P.pinkL).vline(x + 3, 24, 17, P.berry);
    for (const y of [26, 37]) p.rect(x - 1, y, 5, 2, P.cream).rect(x - 1, y, 2, 2, P.white).rect(x + 3, y, 1, 2, P.stone2);
    p.rect(x, 2, 3, 1, P.yellow);
  };
  post(6);
  post(79);
  for (let x = 9; x < 79; x++) p.set(x, top(x), P.white).set(x, top(x) + 1, P.stone3);
  p.outline(selective);
  const net = new Pix(88, 50);
  const mesh = (x, j) => (x + 2) % 4 === 0 || j % 4 === 2;
  for (let x = 9; x < 79; x++) {
    const bag = Math.round(2 * Math.max(0, 1 - ((x - 56) * (x - 56)) / 90));
    for (let j = 2; j < 15 + bag; j++) if (mesh(x, j) || j >= 14 + bag - 1) net.set(x, top(x) + j, j >= 13 + bag ? P.plum3 : P.plum4);
  }
  // The fish, with two strands of the net still across it.
  net.blit(cutout(FISH, SCALES), 50, 13);
  net.vline(58, 14, 8, P.plum4).vline(62, 15, 6, P.plum4);
  behind(p, (x, y) => net.opaque(x, y), (x, y) => net.get(x, y));
  p.blit(cutout(BEACH_BALL, { W: P.white, C: P.stone3, P: P.pink, D: P.berry, L: P.sea4, T: P.sea2, t: P.sea1, Y: P.yellow, H: P.honey }), 24, 34);
  behind(p, inOval(34, 46, 7, 2.6), P.sand1);
  for (const x of [6, 79]) behind(p, inOval(x + 4, 45.5, 5, 2), P.sand1);
  // The shadow of the net on the sand, with the shadow of its fish.
  const slack = (x) => 46 + Math.round(2 * (1 - ((x - 46) / 37) * ((x - 46) / 37)));
  behind(p, (x, y) => x > 11 && x < 82 && (y === slack(x) || y === slack(x) + 1), P.sand1);
  return behind(p, (x, y) => inOval(58, 47.5, 5, 2.4)(x, y) || (x > 62 && x < 66 && y > 45 && y < 49), P.sand1);
}

const PLASTER = ["........SSSS.", ".....WWWSdSSS", "...WWWPWSSSdS", ".SSWPPPWWSSS.", "SdSSWPWWW....", "SSSdSWWW.....", ".SSSS........"];

const LANTERN = ["..kkk..", ".k...k.", ".kkkkk.", ".pyYYp.", ".pyYYp.", ".pYYhp.", ".kkkkk.", "kkkkkkk"];

/** A rowing boat pulled up out of the tide, one oar over the side. It has had a fall, and somebody has seen to it. */
function rowboat({ lit = false } = {}) {
  const p = new Pix(60, 42);
  if (lit) {
    const { core, hot, halo } = LIGHT.amber;
    return p.round(17, 2, 13, 11, 4, halo).rect(21, 5, 4, 3, core).rect(21, 5, 2, 2, hot);
  }
  const far = along([[5, 8], [10, 6.5], [18, 6], [30, 6], [42, 7], [50, 8.5], [55, 10.5]]);
  const near = along([[5, 8], [8, 12], [13, 15.5], [20, 18], [29, 19], [39, 18.5], [48, 16.5], [55, 13.5]]);
  const keel = along([[5, 10], [6, 15], [8, 20], [11, 25], [16, 29.5], [23, 32], [33, 33], [42, 32], [49, 29], [55, 24]]);
  for (let x = 5; x < 55; x++) {
    const a = Math.round(far(x + 0.5));
    const b = Math.round(near(x + 0.5));
    const c = Math.round(keel(x + 0.5));
    // Inside: the far wall in the light, the boards at the bottom in shade, a rib every few inches.
    for (let y = a; y < b; y++) {
      const wall = y < a + 2 + (b - a) * 0.45;
      const rib = (x + 2) % 7 === 0;
      p.set(x, y, wall ? (rib ? P.s4 : P.s3) : rib ? P.s2 : P.s1);
    }
    // Outside: four lapped boards that follow the curve of the hull, the top one white, each with a dark lip under it.
    // The hull turns away from the light as it goes back and under, in three clean planes.
    for (let y = b; y < c; y++) {
      const lap = Math.max(8, c - b) / 4;
      const board = Math.floor((y - b) / lap);
      const lip = Math.floor((y + 1 - b) / lap) > board;
      const turned = x - 5 + (y - b) * 1.1;
      const plane = turned < 14 ? 2 : turned < 37 ? 1 : 0;
      const tone = (board === 0 ? [P.stone2, P.cream, P.white] : board === 3 ? [P.navy, P.sea1, P.sea2] : [P.sea1, P.sea2, P.sea3])[plane];
      p.set(x, y, lip ? shade(tone) : tone);
    }
  }
  // Two benches: two boards each from the far side to the near one, broader as they come towards us, their far end in
  // the shade of the rail, and the shade they throw on the boards below.
  for (const x0 of [18, 37])
    for (let y = 9; y < 19; y++) {
      const t = (y - 9) / 9;
      const from = x0 - Math.round(t);
      const to = x0 + 8 + Math.round(t * 2);
      const gap = (from + to) >> 1;
      for (let x = from; x < to + 2; x++) {
        const a = Math.round(far(x + 0.5)) + 3;
        if (y < a || y >= Math.round(near(x + 0.5))) continue;
        if (x < to) p.set(x, y, x === gap ? P.s3 : y === a || x === to - 1 ? P.s4 : x === from || x === gap + 1 ? P.s7 : P.s5);
        else if (y > a + 1) p.set(x, y, P.s0);
      }
    }
  // The rail that runs all round the top.
  for (let x = 5; x < 55; x++) {
    p.set(x, Math.round(far(x + 0.5)), P.s5).set(x, Math.round(far(x + 0.5)) + 1, P.s2);
    p.set(x, Math.round(near(x + 0.5)) - 1, P.s7).set(x, Math.round(near(x + 0.5)), P.s4);
  }
  p.rect(53, 9, 2, 15, P.s3).vline(53, 9, 15, P.s4);
  p.outline(selective);
  // A lantern on the first bench, for the way home.
  p.blit(cutout(LANTERN, { k: P.plum3, p: P.plum2, y: P.sand3, Y: P.yellow, h: P.honey }, P.ink), 18, 1);
  p.blit(cutout(PLASTER, { S: P.s7, d: P.s4, W: P.white, P: P.pink }, P.navy), 13, 19);
  // The oar: a shaft over the rail and a blade with a pink tip on the sand.
  const oar = new Pix(60, 42);
  for (let i = 0; i < 20; i++) oar.rect(33 + Math.floor(i * 0.75), 10 + i, 2, 1, P.s7).set(34 + Math.floor(i * 0.75), 10 + i, P.s4);
  oar.stamp(46, 29, ["ss....", "sSs...", "sSSs..", ".sSSs.", ".sSPPs", "..PPPD", "...PD."], { s: P.s5, S: P.s7, P: P.pink, D: P.berry });
  p.blit(oar.outline(selective));
  behind(p, inOval(32, 35.5, 25, 5), P.sand1);
  return p;
}

// ---- Rocks, and what floats ----

/**
 * A rock in flat planes, each a list of points: its whole outline, the side turned to the light, the side turned away,
 * the top that takes the sun, and the cracks. Below row `wet` the sea has stained it.
 */
function rock(p, { all, left, right, top, cracks = [], wet }) {
  const one = new Pix(p.w, p.h).poly(all, P.stone1);
  const inside = (points, c) => {
    const plane = new Pix(p.w, p.h).poly(points, c);
    one.map((x, y) => (plane.opaque(x, y) ? c : undefined));
  };
  inside(left, P.stone2);
  inside(right, P.stone0);
  inside(top, P.stone3);
  // Two edges catch the light: the rim against the sky and the lip where the top turns down.
  const lit = one.clone();
  one.map((x, y, c) => {
    if (c !== P.stone3) return undefined;
    if (!lit.opaque(x, y - 1) || !lit.opaque(x - 1, y)) return P.white;
    return lit.get(x, y + 1) === P.stone3 && lit.get(x + 1, y) === P.stone3 ? undefined : P.cream;
  });
  for (const line of cracks)
    for (let i = 0; i + 1 < line.length; i++) {
      const mark = new Pix(p.w, p.h).line(...line[i], ...line[i + 1], P.ink);
      one.map((x, y, c) => (mark.opaque(x, y) ? shade(c, c === P.stone0 ? 1 : 2) : undefined));
    }
  one.map((x, y, c) => (y < wet + wave(x, 9, 1, 300) ? undefined : c === P.stone0 || c === P.plum1 ? P.plum1 : P.plum2));
  return p.blit(one.outline(selective));
}

// Seaweed flung over a ledge: a heap on the top of the rock, and strands that hang down its face.
const WEED = [
  "....bb...bbb....",
  "..bbabb.bbaabb..",
  ".bbabbcbbabbcbb.",
  ".babccbabbccbabc",
  "bbcccdbbccddbbcc",
  "bbcd.bbcd.bbccbc",
  "bcd..bbcd.bbcd.b",
  "bcd..bcd..bcd..b",
  ".cd.bbcd..bcd.bc",
  ".c..bcd...bbcdb.",
  "....bcd....bcd..",
  "....bc.....bcd..",
  ".....cd....bc...",
  ".....cd.....c...",
  "......c.........",
];
/** A patch of barnacles. */
const barnacles = (p, x, y) => p.stamp(x, y, [".WW..", "WsWWW", ".WWsW", "..WW."], { W: P.cream, s: P.stone0 });

const BLOOM = [".ff.ff.", "fFfffFf", ".fFYFf.", "..fYf..", "...g...", "..gg...", "...g..."];

/** The bigger clump of shore rocks: weed, a pool the tide left behind, and a crab on a blind date with a flower to be known by. */
function rocks0() {
  const p = new Pix(56, 54);
  rock(p, {
    all: [[3, 46], [2, 36], [5, 27], [10, 21], [16, 17], [25, 17], [31, 21], [34, 29], [36, 40], [36, 48], [8, 49]],
    left: [[3, 46], [2, 36], [5, 27], [9, 30], [10, 39], [8, 49]],
    right: [[31, 21], [34, 29], [36, 40], [36, 48], [25, 49], [27, 38], [25, 26]],
    top: [[5, 27], [10, 21], [16, 17], [25, 17], [31, 21], [25, 26], [17, 27], [9, 30]],
    cracks: [[[17, 28], [19, 33], [16, 38]], [[29, 29], [31, 35]]],
    wet: 43,
  });
  rock(p, {
    all: [[28, 47], [27, 37], [31, 30], [38, 27], [47, 27], [52, 31], [54, 38], [53, 45], [49, 50], [32, 50]],
    left: [[28, 47], [27, 37], [32, 39], [34, 50], [30, 50]],
    right: [[52, 31], [54, 38], [53, 45], [49, 50], [45, 50], [47, 37]],
    top: [[27, 37], [31, 30], [38, 27], [47, 27], [52, 31], [47, 37], [40, 40], [32, 39]],
    cracks: [[[41, 41], [40, 45]]],
    wet: 46,
  });
  // The pool in the flat top of the right-hand rock, and what lives in it.
  oval(p, 40, 32.7, 8, 3.7, P.stone1);
  oval(p, 40, 33.2, 7, 3, (u, v) => (v < -0.45 ? P.sea1 : u + v < -0.35 ? P.sea4 : u - v > 0.9 ? P.sea2 : P.sea3));
  p.stamp(41, 31, ["p.p.p", "PpPpD", ".PPD."], { p: P.pinkP, P: P.pinkL, D: P.pink });
  p.blit(cutout(WEED, { a: P.leaf4, b: P.leaf3, c: P.leaf2, d: P.leaf1 }, P.leaf0), 7, 24);
  barnacles(p, 37, 43);
  rock(p, {
    all: [[17, 51], [15, 46], [18, 41], [24, 39], [31, 41], [34, 46], [33, 52], [20, 52]],
    left: [[17, 51], [15, 46], [20, 47], [21, 52]],
    right: [[31, 41], [34, 46], [33, 52], [27, 52], [28, 46]],
    top: [[15, 46], [18, 41], [24, 39], [31, 41], [28, 46], [20, 47]],
    wet: 50,
  });
  const waiting = new Pix(20, 18).stamp(1, 7, CRAB, SHELLED).stamp(10, 1, BLOOM, { f: P.pinkL, F: P.pink, Y: P.yellow, g: P.leaf2 });
  p.blit(waiting.outline((x, y, c) => (c === P.leaf2 ? P.leaf0 : c === P.pinkL || c === P.pink || c === P.yellow ? P.berry : P.wine)), 8, 1);
  return behind(p, (x, y) => x < 46 && inOval(29, 49, 27, 5)(x, y), P.sand1);
}

// A cormorant with its wings out, in two halves: the bird, its head held clear of them, and the wing on its right.
const CORMORANT = [
  "..snn.....",
  ".snnnn....",
  ".nnWnyyyy.",
  ".nnnnoo.y.",
  "..nnpp....",
  "...snn....",
  "...snn....",
  "..snn.....",
  "..snn.....",
  ".snnn.....",
  ".snnnn....",
  "ssnnnnn...",
  "ssnnnnn...",
  "snnnnnk...",
  "snnnnnk...",
  "snnnnnk...",
  "ssnnnkk...",
  "ssnnkk....",
  ".snnkk....",
  "..nkk.....",
  "..o.oo....",
];
const WING = [
  "........ss....",
  "......ssnns...",
  "....ssnnnnns..",
  "..ssnnnnnnnns.",
  "ssnnnnnnnnnnns",
  "nnnnsnnnsnnnnn",
  "nnnnnnnnnnnsnn",
  "nnknnnknnnknnk",
  ".nknnnknnnknnk",
  ".nknnnknnnknnk",
  "..knnnknnnknnk",
  "..knnnknnnknn.",
  "....nnknnnknn.",
  "....nnknnnknn.",
  ".......nnn.nn.",
  ".......nnn....",
];
const PUFFIN = [
  "..kkkk..",
  ".kkkkkk.",
  ".WWWWkk.",
  "oKKWWWk.",
  "OoWWWWk.",
  "rOWWWkk.",
  "..WWkkkk",
  ".WWWWkkk",
  ".WWWWkkk",
  ".WWWCkkk",
  "..WCkkk.",
  "..o..o..",
];
const SPRAT = [".ll..l", "lwlLLl", ".LL..L"];
// Green weed on a ledge the sea still reaches: a soft mat that hangs over the lip in points of every length.
const MAT = [
  ".....HHL....HHHL........",
  ".HHHHLLLHHHHLLLLLHHHL...",
  "HLLLLLLLLLLLLLLLLLLLLLHL",
  "LLLLmLLLLLmLLLLmLLLLmLLm",
  "mLLm.mLLLm.mLLm.mLLm.mLm",
  ".mLm..mLLm..mm..mLLm..md",
  ".mm...mLm...d....mLm..d.",
  "..d...mm.........mm.....",
  "......d...........d.....",
];

/** The smaller clump, at the water's edge: two flat ledges, and an angler telling a puffin about the one that got away. */
function rocks1() {
  const p = new Pix(40, 54);
  rock(p, {
    all: [[3, 49], [1, 43], [5, 38], [34, 37], [38, 41], [39, 47], [35, 51], [7, 52]],
    left: [[3, 49], [1, 43], [7, 45], [9, 52], [7, 52]],
    right: [[38, 41], [39, 47], [35, 51], [30, 52], [32, 44]],
    top: [[1, 43], [5, 38], [34, 37], [38, 41], [32, 44], [7, 45]],
    cracks: [[[18, 45], [20, 48], [18, 51]]],
    wet: 47,
  });
  rock(p, {
    all: [[5, 39], [4, 35], [8, 31], [23, 30], [27, 34], [27, 39], [23, 41], [8, 42]],
    left: [[5, 39], [4, 35], [9, 36], [10, 42], [8, 42]],
    right: [[27, 34], [27, 39], [23, 41], [19, 41], [21, 35]],
    top: [[4, 35], [8, 31], [23, 30], [27, 34], [21, 35], [9, 36]],
    wet: 60,
  });
  p.blit(cutout(MAT, { H: P.g4, L: P.g3, m: P.g2, d: P.g1 }, P.leaf0), 2, 41);
  barnacles(p, 30, 47);
  const black = { n: P.navy, s: P.sea1, k: P.ink, W: P.white, o: P.orange, y: P.sand1, p: P.yellow };
  const wing = cutout(WING, black);
  p.blit(wing, 0, 10, { flipX: true }).blit(wing, 19, 10);
  p.blit(cutout(CORMORANT, black), 13, 9);
  p.blit(cutout(PUFFIN, { k: P.plum1, K: P.ink, W: P.white, C: P.stone3, O: P.orange, o: P.yellow, r: P.terra2 }), 30, 28);
  p.blit(cutout(SPRAT, { l: P.sea3, L: P.sea2, w: P.white }), 19, 32);
  // It stands in the last of each wave: a broken line of foam round its foot, pale water beyond.
  const reach = (x, y, r) => y > 46 && inOval(20, 49, 18 + r, 3 + r * 0.7)(x, y);
  behind(p, (x, y) => reach(x, y, 1.2 + wave(x, 13, 1)), P.white);
  return behind(p, (x, y) => reach(x, y, 2.4 + wave(x + 5, 11, 1)), P.sea3);
}

const DUCK = ["..YYY...", ".YYKYoo.", ".YYYYo..", "Y.YYY...", "YYYYYYY.", "YYHHYYY.", ".YYYYY.."];

/** A small sailing boat with a lamp at its masthead, a heart on its sail and a rubber duck in tow. */
function sailboat({ lit = false } = {}) {
  const p = new Pix(56, 66);
  const mast = 21;
  if (lit) {
    const { core, hot, halo } = LIGHT.amber;
    p.round(mast - 4, 0, 10, 8, 3, halo).rect(mast - 1, 2, 4, 3, core).rect(mast - 1, 2, 2, 2, hot);
    // What the lamp leaves on the water.
    for (const [x, y, n] of [[mast - 5, 63, 10], [mast - 2, 65, 5]]) p.hline(x, y, n, halo);
    return p;
  }
  // The mainsail, full of wind: its free edge bellies out, and its stripes follow the curve.
  for (let y = 7; y < 44; y++) {
    const t = (y - 7) / 37;
    const w = 2 + Math.round(20 * Math.sqrt(t) * (0.55 + 0.45 * t));
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const row = y + 5 * u * (1 - u);
      const pink = (row > 13 && row < 19.5) || row > 37.5;
      p.set(mast + 3 + x, y, pink ? (u < 0.1 ? P.pink : u < 0.62 ? P.pinkL : P.pink) : u < 0.1 ? P.stone3 : u < 0.62 ? P.white : u < 0.84 ? P.cream : P.stone3);
    }
  }
  // The jib: stretched from the masthead down to the bow.
  for (let y = 12; y < 45; y++) {
    const t = (y - 12) / 33;
    const w = 1 + Math.round(14 * t * (1.3 - 0.3 * t));
    for (let x = 0; x < w; x++) p.set(mast - 2 - x, y, x > w - 3 ? P.white : x < w * 0.3 ? P.stone3 : P.cream);
  }
  // The hull: the far rail, the seats inside it in shade, the near rail, then its painted side.
  const far = along([[3, 45], [10, 46], [22, 46.5], [34, 46.5], [43, 45]]);
  const near = along([[3, 45], [8, 48], [16, 50], [28, 50.5], [37, 49.5], [43, 46]]);
  const keel = along([[3, 46], [5, 52], [9, 57], [14, 60], [34, 60], [40, 57], [43, 51]]);
  for (let x = 3; x < 43; x++) {
    const a = Math.round(far(x + 0.5));
    const b = Math.round(near(x + 0.5));
    const c = Math.round(keel(x + 0.5));
    p.vline(x, a, 1, P.s4);
    if (b - a > 2) p.vline(x, a + 1, b - a - 2, x > 30 && x < 38 ? P.s3 : P.s1);
    for (let y = b; y < c; y++) {
      const d = y - b;
      p.set(x, y, d < 3 ? (x < 30 ? P.white : P.cream) : d === 3 ? P.stone2 : y > 57 ? P.berry : x < 9 ? P.pinkL : x > 36 ? P.berry : P.pink);
    }
    p.set(x, b - 1, P.s7).set(x, b, P.s4);
  }
  p.rect(mast, 6, 2, 42, P.s4).vline(mast + 1, 6, 42, P.s2).rect(mast + 2, 43, 22, 1, P.s4).hline(mast + 2, 44, 22, P.s2);
  p.rect(mast - 1, 5, 4, 1, P.plum2).rect(mast - 1, 2, 4, 3, P.yellow).rect(mast - 1, 2, 1, 2, P.sand3).vline(mast + 2, 2, 3, P.honey).rect(mast - 1, 1, 4, 1, P.plum3);
  p.stamp(mast + 5, 24, BIG_HEART, { H: P.pinkL, Q: P.pinkL, P: P.pink, D: P.berry });
  p.outline(selective);
  p.blit(cutout(DUCK, { Y: P.yellow, H: P.honey, K: P.ink, o: P.orange }), 46, 53);
  // The line it is towed on, sagging.
  const line = [[43, 49], [44, 51], [45, 53], [46, 55], [46, 56]];
  behind(p, (x, y) => line.some(([i, j]) => x === i && (y === j || y === j + 1)), P.s7);
  // The wave at the bow, foam along the side, and a wake that opens out behind.
  const foam = [[0, 57, 5], [2, 56, 2], [4, 59, 5], [1, 60, 3], [9, 61, 4], [16, 62, 8], [27, 62, 3], [33, 61, 6], [40, 59, 4], [45, 62, 9], [42, 64, 5], [12, 64, 3]];
  for (const [x, y, n] of foam) behind(p, (i, j) => j === y && i >= x && i < x + n, P.white);
  for (const [x, y, n] of foam) behind(p, (i, j) => j === y + 1 && i >= x + 1 && i < x + n + 1, P.sea3);
  return behind(p, inOval(24, 60, 21, 4.5), P.sea1);
}

const SEAL = [
  "...ssss.......",
  ".ssLLSSs......",
  ".sLLSSSSs.....",
  "sLLSSSSSSs.ss.",
  "sLwkSSwkSssSSs",
  "sSkkSSkkSssSSs",
  "sSWWnnWWSs.sSs",
  "wwWWWWWWww.sS.",
  "sSWWkkWWSs.sS.",
  ".sSWWWWSs.sSs.",
  ".sSSSSSSSssS..",
  "sSLSSSSSSSSs..",
  "sSLSSSSSSSs...",
];

// A sea otter asleep on its back, with a heart cockle it is keeping. It has moored itself, so as not to drift.
const OTTER = [
  ".................bbb.....",
  "................bLLLb....",
  ".bb............bLLLLLb...",
  "bBBb.....bb.bb.LkkWkkLb..",
  "bBBb....bPPpPPbLWWWWWLL..",
  ".bBBb..bbHPPPDbLWWnWWLb..",
  "..bBBbbBLbPPDbLBLWWWLLb..",
  "...bBBBBBBbDbBBBBLLLbb...",
  "....bbBBBBBBBBBBBBBb.....",
  "......bbbbbbbbbbbb.......",
];

/**
 * A buoy with a lamp on top, heeling in the swell: everything above the water leans, higher up is further over.
 * `body` draws what stands between the water and the lamp.
 */
const lean = (y) => 15 + (34 - y) * 0.15;
const heel = (y) => Math.round(lean(y));
function buoy(body, { lit = false } = {}) {
  const p = new Pix(40, 50);
  const glass = (pane, shine, rim) => {
    for (let y = 6; y < 12; y++) p.rect(heel(y) - 2, y, 5, 1, pane).rect(heel(y) - 2, y, 2, 1, y < 10 ? shine : pane).set(heel(y) + 2, y, rim);
  };
  if (lit) {
    const { core, hot, halo } = LIGHT.amber;
    p.round(heel(8) - 5, 3, 11, 12, 3, halo);
    glass(core, hot, core);
    // What the lamp leaves on the water.
    for (const [x, y, n] of [[6, 46, 9], [10, 48, 6]]) p.hline(x, y, n, halo);
    return p;
  }
  // The lamp: a little deck, the glass, a cap with a knob.
  const bar = (y, from, w, c, dark) => p.rect(heel(y) + from, y, w, 1, c).rect(heel(y) + from + w - 2, y, 2, 1, dark);
  bar(12, -4, 9, P.plum4, P.plum3);
  bar(13, -4, 9, P.plum2, P.plum1);
  bar(5, -3, 7, P.plum3, P.plum2);
  bar(4, -2, 5, P.plum4, P.plum3);
  bar(3, -1, 3, P.plum3, P.plum2);
  glass(P.yellow, P.sand3, P.honey);
  body(p);
  return behind(p, inOval(17, 44, 17, 5), P.sea1);
}

/** Foam where something breaks the water. */
const foam = (p, at, c = P.white) => at.forEach(([x, y, n]) => behind(p, (i, j) => j === y && i >= x && i < x + n, c));

/** The striped drum with the open frame. Somebody has swum up to say hello. */
function sealBuoy(p) {
  const cx = 15;
  // The drum: its top in the light, a fat pink side with a cream belt, dark where the water wets it.
  for (let x = cx - 13; x < cx + 13; x++) {
    const u = (x + 0.5 - cx) / 13;
    const rim = 3.6 * Math.sqrt(1 - u * u);
    const mid = 34.5 + u * 1.6;
    const back = Math.round(mid - rim);
    const front = Math.round(mid + rim);
    for (let y = back; y < front + 8; y++) {
      const d = y - front;
      const i = u < -0.6 ? 3 : u < 0.35 ? 2 : 1;
      p.set(x, y, d < 0 ? (y < back + 1 ? P.white : P.pinkP) : d === 0 ? CLOTH.pink[i + 1] : d > 2 && d < 5 ? CLOTH.cream[i] : d === 7 ? P.wine : CLOTH.pink[i]);
    }
  }
  p.outline(selective);
  // The frame: two white legs spread wide, one behind them, two cross-bars, and the sea showing through.
  const at = (y, from, to) => Math.round(from + ((to - from) * (y - 14)) / 22);
  const top = heel(14);
  const left = (y) => at(y, top - 3, cx - 8);
  const right = (y) => at(y, top + 2, cx + 8);
  for (let y = 14; y < 31; y++) p.set(at(y, top, cx), y, P.stone0);
  for (const y of [20, 27]) p.rect(left(y), y, right(y) - left(y), 1, P.stone2).rect(left(y), y + 1, right(y) - left(y), 1, P.stone0);
  for (let y = 14; y < 37; y++) {
    p.rect(left(y), y, 2, 1, P.white).set(left(y) - 1, y, P.stone0);
    p.rect(right(y), y, 2, 1, P.stone2).set(right(y) + 2, y, P.plum1);
  }
  p.blit(cutout(SEAL, { S: P.slate3, s: P.slate2, L: P.slate4, W: P.stone3, k: P.ink, w: P.white, n: P.coal }, P.slate1), 24, 31, { sh: 14 });
  foam(p, [[0, 43, 3], [3, 45, 6], [11, 47, 8], [22, 46, 4], [25, 45, 12]]);
  foam(p, [[4, 46, 6], [12, 48, 8], [26, 46, 12]], P.sea4);
}

/** A yellow cone, as plain as the other one is bony. Somebody has tied up to it for the night with a turn of weed. */
function otterBuoy(p) {
  const mid = (y) => lean(y) + 0.5;
  const half = (y) => 2.6 + (y - 14) * 0.36;
  const across = (x, y) => (x + 0.5 - mid(y)) / half(y);
  // How far the skin of the cone comes towards us at x, y: its bands, its waterline and the weed all sag by that much.
  const bulge = (x, y) => 2 * Math.sqrt(Math.max(0, 1 - across(x, y) * across(x, y)));
  for (let y = 14; y < 44; y++)
    for (let x = Math.round(mid(y) - half(y)); x < Math.round(mid(y) + half(y)); x++) {
      const row = y - bulge(x, y);
      if (row > 41) continue;
      const i = across(x, y) < -0.45 ? 3 : across(x, y) < 0.35 ? 2 : 1;
      p.set(x, y, row < 18 || row > 29 ? CLOTH.gold[i + 1] : row < 21 || row > 26 ? CLOTH.cream[i] : CLOTH.pink[i]);
    }
  p.outline(selective);
  p.blit(cutout(OTTER, { b: P.s2, B: P.s3, L: P.s4, W: P.s7, k: P.s0, n: P.ink, P: P.pink, p: P.pinkL, H: P.pinkP, D: P.berry }, P.s0), 13, 36);
  // The weed: round the cone with its leaves out on both sides...
  const end = Math.round(mid(33) + half(33));
  for (let x = Math.ceil(mid(33) - half(33)); x < end; x++) {
    const y = Math.round(32 + bulge(x, 33));
    p.set(x, y, x < 13 ? P.leaf3 : P.leaf2).set(x, y + 1, P.leaf0);
    if (x % 5 === 2) p.set(x, y - 1, P.leaf2).set(x + 1, y - 2, P.leaf3);
    if (x % 5 === 4) p.set(x, y + 1, P.leaf2).set(x, y + 2, P.leaf1);
  }
  // ...then down to the otter and round that.
  const strand = [[end, 33], [25, 36], [23, 39], [20, 41], [19, 45]];
  for (const [dx, c] of [[1, P.leaf0], [0, P.leaf2]])
    strand.slice(1).forEach(([x, y], i) => p.line(strand[i][0] + dx, strand[i][1], x + dx, y, c));
  foam(p, [[1, 43, 4], [4, 45, 7], [13, 47, 9], [24, 48, 11], [36, 45, 4]]);
  foam(p, [[5, 46, 7], [14, 48, 9], [25, 49, 10]], P.sea4);
}

// ---- What the tide and the anglers left ----

// A hermit crab who has found a bottle with the letter still in it, and moved in.
const TENANT = [
  "...ggggggggg...........",
  ".ggaaaaaaaaagg.........",
  "gaSSSaaaaaaaaag........",
  "gSWWWWWWWWWWaaagggggSg.",
  "gaWCWWWWWWCWaaaaaaaaab.",
  "gaWWCWWWWCWWaaaaaaaaab.",
  "gaWWWPWPWWWCaaaaaaaaab.",
  "gaWWWPPPWWCCaabbbbbbbb.",
  "gaWWWWPWWCCCabbggggggg.",
  "gbbbbbbbbbbbbbg........",
  ".ggbbbbbbbbbgg.........",
  "...ggggggggg...........",
];
const PINCERS = [
  "..w..w....",
  "..k..k....",
  "...O.O..OO",
  "..LOOOOLO.",
  ".LOOOOOOOO",
  ".OOOOoo.OO",
  ".o.oo.o...",
  "o..o...o..",
];
const COCKLE = ["....HHH....", "..HpHPpPp..", ".HpHpPpPpP.", "HpPHpPpPPpP", "HpPHpPpPPpP", "pPpPHPpPpPD", ".PpPHPpPPD.", "..PpPPPPD..", "...PpPPD...", "..QQPPDDD.."];

/** The line the tide leaves: a great bleached branch, one good shell, and a bottle with somebody in it. */
function tideline() {
  const p = new Pix(64, 30);
  // The branch, silver where the sun gets it: thick at its broken end, thinner where it rises, with one stump of a twig.
  const wood = new Pix(64, 30);
  for (let i = 0; i < 7; i++) wood.rect(37 - i, 10 - i, 4, 2, i > 4 ? P.stone3 : P.stone2).set(40 - i, 11 - i, P.stone1);
  const spine = along([[2, 13], [12, 10], [26, 11], [42, 8], [56, 1]]);
  for (let x = 3; x < 56; x++) {
    const thick = 10 - Math.round((x - 3) * 0.12);
    const y0 = Math.round(spine(x + 0.5));
    for (let j = 0; j < thick; j++) wood.set(x, y0 + j, j < 2 ? P.stone3 : j < thick * 0.6 ? P.stone2 : j < thick - 1 ? P.stone1 : P.stone0);
    if (x % 11 > 3 && x < 40) wood.set(x, y0 + 4 + wave(x, 22, 1), P.stone1);
  }
  oval(wood, 4, 17.5, 2.6, 5, (u, v) => (u * u + v * v < 0.2 ? P.s3 : P.s5));
  p.blit(wood.outline(selective));
  p.blit(cutout(["..bb..b....", ".baabbab.b.", "bab.bb.babb", "bb.bab..bab", "b..bb..bb.b", "...b...b..."], { a: P.leaf3, b: P.leaf2 }, P.leaf0), 18, 8);
  p.blit(cutout(COCKLE, { H: P.white, p: P.pinkP, P: P.pinkL, D: P.pink, Q: P.pinkL }), 6, 17);
  p.blit(cutout(TENANT, { g: P.sea1, a: P.sea3, b: P.sea2, S: P.white, W: P.white, C: P.stone3, P: P.pink }, P.navy), 22, 15);
  p.blit(cutout(PINCERS, SHELLED, (x, y, c) => (c === P.white || c === P.ink ? P.ink : P.wine)), 42, 17);
  return behind(p, (x, y) => inOval(28, 20, 26, 5)(x, y) || inOval(40, 27, 18, 2.6)(x, y) || inOval(14, 27, 8, 2)(x, y), P.sand1);
}

// A fish who has the bucket, the hat and the rod, and is waiting for a bite.
const ANGLER = [
  "....yyyyy....",
  "...yyYYYhh...",
  "...pppPPPP...",
  ".yyyyYYYhhhh.",
  "...LLLBBBB...",
  "..LLLBBwwkB..",
  "..LLBBBwwkBp.",
  "..LBBBBwwwBPp",
  "..LBSBSBBBpp.",
  "b.LBBSBSSSS..",
  "BBLBSBSBSSS..",
  "BBBBBSBSSSS..",
  ".bBBSBSBSS...",
  "..BBBSBSSS...",
];
const PAIL = [".eeeeeeeeee.", "eWWWWWWWWWWe", "QaaaaaaaaaaD", "QQPPPPPPPPDD", ".QPPPPPPPPD.", ".QPPWWWWPPD.", ".QPPPPPPPPD.", "..QPPPPPPD..", "..QPPPPPPD..", "..QPPPPPPD.."];

/** The end of the pier: a rod out over the water, held by the last one you would expect. */
function rod() {
  const p = new Pix(40, 46);
  p.blit(cutout(ANGLER, { ...SCALES, ...STRAW }), 4, 17);
  p.blit(cutout(PAIL, { e: P.slate4, W: P.slate2, a: P.sea3, Q: P.pinkL, P: P.pink, D: P.berry }), 4, 31);
  // The rod bends under its own line; the float sits on the sea beside the boards.
  const bend = along([[15, 32], [22, 19], [28, 10], [33, 5], [37, 3]]);
  for (let x = 15; x < 37; x++)
    for (let y = Math.round(bend(x + 1)); y <= Math.round(bend(x)); y++) p.set(x, y, x < 19 ? P.s3 : P.honey).set(x + 1, y, P.s1);
  p.vline(37, 4, 33, P.white);
  p.blit(cutout(["PP", "PP", "WW", "WW"], { P: P.pink, W: P.white }), 35, 37).hline(33, 42, 2, P.sea4).hline(39, 42, 1, P.sea4).hline(35, 44, 4, P.sea4);
  return behind(p, (x, y) => inOval(14, 43.5, 11, 2.5)(x, y) && x < 28, P.s4);
}

// The pier's cat, asleep where it is warm, with its tail where it likes.
const NAPPING = [
  "..C..C..........",
  ".CSCCSC..CCCC...",
  ".CCCCCCCCSSSCCC.",
  ".CyyCyyCCSSCCCCC",
  ".CCnnCCCCCCCCCCC",
  "..CCCCcCCCCCCCcC",
  "...cccccccccc.CC",
  "..............CC",
  "..............CC",
  ".............CC.",
  "............CC..",
];

/** The life ring on its board at the end of the pier, under a little roof that gets the sun all afternoon. */
function lifering() {
  const p = new Pix(32, 50);
  p.rect(14, 30, 4, 19, P.cream).vline(14, 30, 19, P.white).vline(17, 30, 19, P.stone2);
  p.rect(6, 13, 20, 20, P.pink).rect(6, 13, 2, 20, P.pinkL).rect(24, 13, 2, 20, P.berry).rect(6, 31, 20, 2, P.berry);
  p.rect(3, 10, 26, 4, P.cream).hline(3, 10, 26, P.white).hline(3, 13, 26, P.stone2).rect(27, 10, 2, 4, P.stone3);
  p.outline(selective);
  p.blit(cutout(LIFEBUOY, CORK), 8, 16);
  p.blit(cutout(NAPPING, { C: P.slate1, S: P.slate2, c: P.coal, y: P.coal, n: P.ink }, P.ink), 8, 2);
  return behind(p, inOval(19, 47.5, 8, 2.4), P.s4);
}

// ---- The sprites ----

/** Standing on `w` by `h` tiles: the picture's bottom edge is the footprint's, and it may spread past both sides. */
function standing(name, pix, w, h, more = {}) {
  return { name, pix, anchor: [(pix.w - w * 16) >> 1, pix.h - h * 16], ...more };
}

export function sprites(world) {
  const table = { lights: parasol(null, null, { lit: true }), spill: "#cfa6a8" };
  const lamp = { lights: buoy(null, { lit: true }), spill: "#cbb0ae" };
  const inhabited = (draw) => ({ lights: draw({ lit: true }), spill: "#a88a8c" });
  const planted = (name, scene, cut = {}) => standing(name, beachparasol(scene, cut), 1, 1, { lights: beachparasol(null, { ...cut, lit: true }), spill: "#b39aab" });

  // What the map may ask for by name: the other versions of what it has several of, the tide line for an empty stretch
  // of beach, and for the bare end of the pier the life ring and (on its right-hand edge, the float over the water) the rod.
  const chips = (p) => p.blit(cutout(CHIPS, { Y: P.yellow, h: P.honey, P: P.sea2, W: P.white }), 19, 35);
  const others = {
    "parasol.1": (name) => standing(name, parasol(CACTUS, HEDGEHOG, { cloth: CLOTH.pink, lean: 0.1 }), 1, 1, table),
    "parasol.2": (name) => standing(name, parasol(NOTE, THIEF, { cloth: CLOTH.teal, lean: -0.12, food: chips }), 1, 1, table),
    "beachparasol.1": (name) => planted(name, goneSwimming, { cloth: CLOTH.teal, dome: { lean: 0.15 } }),
    "beachparasol.2": (name) => planted(name, sunbather(OCTOPUS, CLOTH.gold.slice(2), 2, 31), { cloth: CLOTH.lilac, dome: { lean: 0, rx: 16.5, ry: 7, rise: 12 } }),
    "beachparasol.3": (name) => planted(name, hotdog, { cloth: CLOTH.orange, dome: { lean: -0.2, rise: 8 } }),
    "deckchairs.1": (name) => standing(name, snowmen(), 2, 1),
    "sandcastle.1": (name) => standing(name, washedCastle(), 1, 1, inhabited(washedCastle)),
    "buoy.1": (name) => standing(name, buoy(otterBuoy), 1, 1, lamp),
    tideline: (name) => standing(name, tideline(), 3, 1),
    lifering: (name) => standing(name, lifering(), 1, 1),
    rod: (name) => standing(name, rod(), 1, 1),
  };
  // A map says what it wants as `decor` (by kind), or as the `things` made from it (by name).
  const asked = new Set([...(world?.things ?? []).map((t) => t.name), ...(world?.decor ?? []).map((d) => d.kind)]);

  return [
    standing("icecream", icecream(), 2, 1, { lights: icecream({ lit: true }), spill: "#d2a5ae" }),
    standing("parasol", parasol(DOG, CAT), 1, 1, table),
    planted("beachparasol", sunbather(STARFISH, CLOTH.teal.slice(1, 4), 9, 35)),
    standing("deckchairs", deckchairs(), 2, 1),
    standing("surfboards", surfboards(), 1, 1),
    standing("sandcastle", sandcastle(), 1, 1, inhabited(sandcastle)),
    standing("lifeguard", lifeguard(), 1, 2),
    standing("volleyball", volleyball(), 5, 1),
    standing("rowboat", rowboat(), 3, 1, { lights: rowboat({ lit: true }), spill: "#c4a0ab" }),
    standing("rocks.0", rocks0(), 3, 2),
    standing("rocks.1", rocks1(), 2, 2),
    standing("sailboat", sailboat(), 2, 1, { lights: sailboat({ lit: true }), spill: "#a9a3bd" }),
    standing("buoy", buoy(sealBuoy), 1, 1, lamp),
    ...Object.entries(others).flatMap(([name, draw]) => (asked.has(name) ? [draw(name)] : [])),
  ];
}
