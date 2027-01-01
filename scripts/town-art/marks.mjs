/**
 * The game's own marks: what it draws on the ground and over people's heads to tell you something, and the small
 * pieces weather and light are made of. They have to read at once on grass, road, paving, sand, a pink roof and in the
 * dark, so every mark over a head is built the same way, from the inside out: the sign itself in one hot colour, a white
 * edge that lifts it off anything dark or pink, and a plum line that lifts the white off anything pale.
 *
 *   on the ground    ui.ring.0/1  ui.goal  ui.shadow      anchored at their middle
 *   over a head      ui.you.0/1  ui.talk.0/1  ui.news  ui.date   at the top of a picture with HEADROOM clear pixels
 *                                                         under them, anchored between the feet
 *   weather, light   fx.rain  fx.leaf.0..2  fx.gull.0..1  fx.glow    anchored at their middle
 */
import { P } from "./palette.mjs";
import { Pix } from "./pix.mjs";

/** Clear pixels under a mark: a person's height and a little air, so the game can put every mark on the same point. */
const HEADROOM = 40;

/** A picture from rows of letters, with `pad` empty pixels all round for the lines that go round it. */
function drawn(rows, legend, pad = 0) {
  const p = new Pix(rows[0].length + pad * 2, rows.length + pad * 2);
  return p.stamp(pad, pad, rows, legend);
}

/** The white edge and the plum line round a mark (it needs two empty pixels on every side). */
const edged = (p) => p.outline(P.white, { corners: true }).outline(P.ink);

/** A mark over a head, hung `dip` pixels lower than the others: its bob. Every frame of one mark has the same size. */
function overHead(name, mark, dip = 0) {
  const pix = new Pix(mark.w, mark.h + HEADROOM);
  pix.blit(mark, 0, dip);
  return { name, pix, anchor: [mark.w >> 1, pix.h] };
}

const onGround = (name, pix) => ({ name, pix, anchor: [pix.w >> 1, pix.h >> 1] });

/** The squared distance of a pixel's middle from the centre of an ellipse, measured in its radii: 1 is its edge. */
const reach = (x, y, cx, cy, rx, ry) => {
  const dx = (x + 0.5 - cx) / rx;
  const dy = (y + 0.5 - cy) / ry;
  return dx * dx + dy * dy;
};

// ---- On the ground ----

/**
 * The talk ring, round the feet of whoever is in reach: two pixels of pink, and a cream edge outside them that holds
 * it off a pink pavement and a drift of petals. It breathes, in and out by a good step.
 */
function ring(out) {
  const p = new Pix(34, 18);
  const [rx, ry] = out ? [17, 9] : [14, 7];
  const inside = (x, y, by) => reach(x, y, 17, 9, rx - by, ry - by) <= 1;
  for (let y = 0; y < p.h; y++)
    for (let x = 0; x < p.w; x++) if (inside(x, y, 0) && !inside(x, y, 3)) p.set(x, y, !inside(x, y, 1) ? P.cream : y > 9 && inside(x, y, 2) ? P.berry : P.pink);
  return p;
}

// A quarter of the hoop round the spot you tapped, up to its top and its left end: the other three are its mirror images.
const HOOP = [
  "..........CCCCC",
  ".......CCCPPPPP",
  ".......Cppppppp",
  "...CC..........",
  "..CPPC.........",
  ".CPPp..........",
  "CPPp...........",
  "CPp............",
];
const SMALL_HEART = [".QQ.PP.", "QQPPPPP", "QPPPPPD", ".PPPPD.", "..PPD..", "...D..."];
const PINKS = { Q: P.pinkL, P: P.pink, D: P.berry };

/** Where you tapped: a heart lying on the ground in a hoop with four gaps in it, like a lens that has found you. */
function goal() {
  const p = new Pix(30, 16);
  const far = { C: P.cream, P: P.pink, p: P.pink };
  const near = { ...far, p: P.berry };
  for (const flipX of [false, true]) p.stamp(flipX ? 15 : 0, 0, HOOP, far, { flipX }).stamp(flipX ? 15 : 0, 8, [...HOOP].reverse(), near, { flipX });
  return p.blit(new Pix(9, 8).stamp(1, 1, SMALL_HEART, PINKS).outline(P.cream), 11, 4);
}

/** The soft shadow under a person, wider than they are: the one place in the town where a see-through colour is right. */
function shadow() {
  const p = new Pix(22, 8);
  return p.ellipse(0, 0, 22, 8, P.ink + "38").ellipse(4, 2, 14, 4, P.ink + "50");
}

// ---- Over a head ----

/** This one is you: a fat gold arrow with a heart cut out of it. Nothing else in town is this shape. */
const ARROW = [
  "....SSYYO....",
  "....SYYYO....",
  "....SYYYO....",
  "....SYYYO....",
  "SSSSPPYPPYOOO",
  "SYYYPPPPPYYOO",
  ".SYYPPPPPYOO.",
  "..YYYPPPYOO..",
  "...YYYPYOO...",
  "....YYYOO....",
  ".....YOO.....",
  "......O......",
];

const BUBBLE = [
  "..WWWWWWWWWW..",
  ".WWWWWWWWWWWW.",
  "WWWWWWWWWWWWWW",
  "WWWWWWWWWWWWWC",
  "WWWWWWWWWWWWWC",
  "WWWWWWWWWWWWCC",
  "WWWWWWWWWWWCCC",
  ".WWWWWWWCCCCC.",
  "..CCCCCCCCCC..",
  "...CCC........",
  "...CC.........",
  "...C..........",
];
/** Someone has something to say: three dots on a line, and `up` (0, 1 or 2) is the one that has jumped. */
function bubble(up) {
  const p = drawn(BUBBLE, { W: P.white, C: P.cream }, 1);
  for (let i = 0; i < 3; i++) p.rect(3 + i * 4, i === up ? 3 : 5, 2, 2, P.plum2);
  return p.outline(P.ink);
}

/** Today's paper is about them: a map pin with something to tell. */
const PIN = [
  "...SSYY...",
  ".SSYYYYYY.",
  ".SYYKKYYY.",
  "SSYYKKYYYH",
  "SYYYKKYYYH",
  "SYYYKKYYYH",
  "YYYYYYYYYH",
  ".YYYKKYYH.",
  ".YYYKKYHH.",
  "..YYYYYH..",
  "...YYYH...",
  "....YH....",
  "....YH....",
];

/** Their date airs tonight: a little violet television, nearly all of it screen, with a heart on. */
const SCREEN = [
  ".vVVVVVVVVVD.",
  "vQQQPPPPPPPVD",
  "VQQWWPPWWPPVD",
  "VQWWWWWWWWPVD",
  "VPWWWWWWWWPVD",
  "VPPWWWWWWPDVD",
  "VPPPWWWWPDDVD",
  "VPPPPWWPDDDVD",
  "VVVVVVVVVVVVD",
  ".DDDDDDDDDDD.",
];
/** Its aerials stand on it with a line of their own: with the mark's thick edge round them they were a bow on a present. */
function television() {
  const p = new Pix(17, 21);
  for (const side of [-1, 1]) {
    const x = (i) => 8 + side * i;
    p.line(x(1), 7, x(5), 3, P.white);
    p.rect(Math.min(x(5), x(6)), 1, 2, 2, P.yellow);
  }
  p.outline(P.ink);
  return p.blit(edged(drawn(SCREEN, { W: P.white, Q: P.pinkL, P: P.pink, D: P.plum2, v: P.lilac, V: P.violet }, 2)), 0, 7);
}

// ---- Weather and light ----

/** One streak of rain, blown a little to the left: dark enough for pale paving, bright enough at its tip for the sea. */
const RAIN = ["..a", "..a", ".ab", ".b.", ".b.", "cb.", "c..", "c.."];

/** A leaf on the wind: its face, its edge, its back. */
const LEAF = [
  ["......Yo.", "....YYOo.", "...YYOOo.", "..YYOOOo.", "..YOOOo..", "..OOoo...", ".s.......", "s........"],
  [".........", ".........", ".......o.", "...YYYOo.", ".sYOOoo..", "s........", ".........", "........."],
  ["s........", ".soo.....", "..oOOO...", "..oOYYO..", "...OYYYO.", "....OYYO.", "......OO.", "........."],
];

/** A gull overhead, eleven by five: its wings up, and its wings down. Dark at the tips, as a gull's are. */
const GULL = [
  ["k.........k", ".w.......w.", "..ww...ww..", "....wgw....", ".....w....."],
  ["...........", "...........", "kww.....wwk", "...wwgww...", ".....w....."],
];

/**
 * The light round a lamp's glass, of see-through white that the game gives its colour. Two steps and no more: a bright
 * middle, and a weaker reach that ends in a few uneven lobes, because clean rings paint a target on the wall behind.
 */
const LOBES = [[12, 4, 5], [5, 11, 6], [-6, 11, 5], [-12, 3, 5], [-10, -8, 6], [0, -13, 5], [9, -9, 6]];
function glow() {
  const p = new Pix(38, 38);
  for (let y = 0; y < 38; y++)
    for (let x = 0; x < 38; x++) {
      if (reach(x, y, 19, 19, 8.5, 8.5) <= 1) p.set(x, y, "#ffffff88");
      else if (reach(x, y, 19, 19, 13.5, 13.5) <= 1 || LOBES.some(([dx, dy, r]) => reach(x, y, 19 + dx, 19 + dy, r, r) <= 1)) p.set(x, y, "#ffffff3a");
    }
  return p;
}

export function sprites() {
  const arrow = edged(drawn(ARROW, { S: P.sand3, Y: P.yellow, O: P.orange, P: P.pink }, 2));
  const pin = edged(drawn(PIN, { S: P.sand3, Y: P.yellow, H: P.honey, K: P.ink }, 2));
  return [
    onGround("ui.ring.0", ring(false)),
    onGround("ui.ring.1", ring(true)),
    onGround("ui.goal", goal()),
    onGround("ui.shadow", shadow()),
    overHead("ui.you.0", arrow),
    overHead("ui.you.1", arrow, 3),
    overHead("ui.talk.0", bubble(0)),
    overHead("ui.talk.1", bubble(2)),
    overHead("ui.news", pin),
    overHead("ui.date", television()),
    onGround("fx.rain", drawn(RAIN, { a: P.sea2, b: P.sea3, c: P.white })),
    ...LEAF.map((rows, i) => onGround(`fx.leaf.${i}`, drawn(rows, { Y: P.yellow, O: P.orange, o: P.terra2, s: P.s1 }))),
    // A dark line round it: a white bird has to read over pale paving and sand as well as over the road.
    ...GULL.map((rows, i) => onGround(`fx.gull.${i}`, drawn(rows, { w: P.white, g: P.slate4, k: P.slate1 }, 1).outline(P.ink))),
    onGround("fx.glow", glow()),
  ];
}
