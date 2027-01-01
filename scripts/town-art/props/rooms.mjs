/**
 * What stands inside the rooms you walk into (lib/town-rooms.ts): the arcade's cabinets, its prize counter and its
 * change machine; the diner's counter, stools, booths, jukebox and kitchen hatch; and the villa's breakfast bar, sofa,
 * low table, daybed, palms and the suitcase nobody has unpacked. Each is named "in.<thing>" and stands on the floor its
 * room's plan gives it. Made in the workshop at the top of old.mjs, and all this show's own.
 */
import { LIGHT, P } from "../palette.mjs";
import { M, Thing, ball, pad, standing, tube } from "./old.mjs";

// =====================================================================================================================
// The arcade
// =====================================================================================================================

/** Keep the Light's screen, twelve by nine: the lighthouse on the left, its beam across the sky, a boat on the swell. */
const KEEP = [
  "nnnnnnnnnnwn",
  "nnnnnnnnnnnn",
  "nwYyyynnnnnn",
  "nrnnyyyyynnn",
  "nwnnnnnyyyyn",
  "nrnnnnnnnnnn",
  "sssssssbbsss",
  "SsSSssSbbSsS",
  "SSSSSSSSSSSS",
];
const KEEPING = { n: P.navy, w: P.white, r: P.berry, Y: P.yellow, y: P.sand3, s: P.sea2, S: P.sea1, b: P.s5 };
/** Its marquee, fourteen by five: a lighthouse throwing light both ways. */
const MARQUEE = [
  "pppppppwppppppp",
  "yyyppppYppppyyy",
  "ppyyyyprpyyyypp",
  "ppppppwwwpppppp",
  "pppppprrrpppppp",
];
const MARQUEED = { p: P.berry, y: P.sand3, Y: P.yellow, w: P.white, r: P.pink };

/** A screen that is off: dark glass with the room's light lying across it. */
const OFF = ["kkkkkkkkkkkk", "kkkkkkkkkggk", "kkkkkkkkggkk", "kkkkkkkggkkk", "kkkkkkggkkkk", "kkkkkkkkkkkk", "kkkkkkkkkkkk", "kkkkkkkkkkkk", "kkkkkkkkkkkk"];
/** And one that has been taped over, which is how the arcade says sorry. */
const TAPED = ["kkkkkkkkkkkk", "yykkkkkkkkkk", "kyyykkkkkkkk", "kkkyyykkkkkk", "kkkkkyyykkkk", "kkkkkkkyyykk", "kkkkkkkkkyyy", "kkkkkkkkkkky", "kkkkkkkkkkkk"];

/**
 * One upright cabinet sixteen pixels wide, standing at `x` in a thing 38 high: its marquee, its screen, a stick and two
 * buttons on a sloped panel, and a coin door. Lit, the marquee and the screen shine; dark, they don't.
 */
function cabinet(t, x, body, { lit = false, screen = OFF, buttons = [M.pink, M.yellow] } = {}) {
  const [deep, shade, base, light, bright] = body.tones;
  t.part((s) => {
    s.rect(x, 4, 16, 31, base).rect(x, 4, 1, 31, light).rect(x + 15, 4, 1, 31, shade);
    s.rect(x, 3, 16, 1, bright).rect(x, 35, 16, 1, deep);
    // the hood over the screen and the slope of the panel, both lighter on top
    s.rect(x + 1, 9, 14, 1, shade).rect(x, 21, 16, 2, bright).rect(x, 23, 16, 2, shade);
    s.rect(x + 1, 25, 14, 10, base).rect(x + 1, 25, 14, 1, deep);
  }, { shadow: null });
  // the marquee
  if (lit) {
    t.stamp(x + 1, 4, MARQUEE, MARQUEED);
    for (let j = 0; j < 5; j++) for (let i = 0; i < 15; i++) t.lamp(x + 1 + i, 4 + j, MARQUEE[j][i] === "p" ? LIGHT.pink.core : LIGHT.pink.hot, "pink", 3);
  } else {
    t.rect(x + 1, 4, 14, 5, shade).rect(x + 3, 6, 10, 1, deep).rect(x + 5, 5, 6, 1, deep);
  }
  // the screen in its bezel
  t.rect(x + 1, 10, 14, 11, P.ink);
  if (lit) {
    t.stamp(x + 2, 11, screen, KEEPING);
    for (let j = 0; j < 9; j++) for (let i = 0; i < 12; i++) t.lamp(x + 2 + i, 11 + j, "Yyw".includes(screen[j][i]) ? LIGHT.cyan.hot : LIGHT.cyan.core, "cyan", 3);
  } else {
    t.stamp(x + 2, 11, screen, { k: P.coal, g: P.slate1, y: P.yellow });
  }
  // the stick and the buttons
  t.part((s) => {
    tube(s, [[x + 4, 18], [x + 4, 21]], 0.6, M.steel);
    ball(s, x + 4, 18, 1.8, 1.6, M.pink);
  }, { shadow: [1, 1] });
  buttons.forEach((m, i) => t.part((s) => s.rect(x + 9 + i * 3, 21, 2, 1, m.tones[3]).set(x + 9 + i * 3, 21, m.tones[4]), { shadow: null, line: "soft" }));
  // the coin door: two slots, lit orange when the machine is on
  t.rect(x + 5, 27, 6, 6, P.slate2).rect(x + 5, 27, 6, 1, P.slate3).rect(x + 10, 28, 1, 5, P.slate1);
  for (const sx of [x + 6, x + 8]) {
    t.rect(sx, 29, 1, 2, lit ? P.orange : P.coal);
    if (lit) t.lamp(sx, 29, LIGHT.amber.hot, "amber", 1).lamp(sx, 30, LIGHT.amber.core, "amber", 1);
  }
}

/** The one that works: Keep the Light, the game the arcade is known for, with its tape long gone. */
function litCabinet() {
  const t = new Thing(18, 38);
  cabinet(t, 1, M.blue, { lit: true, screen: KEEP, buttons: [M.yellow, M.pink] });
  t.outline();
  return standing("in.cabinet", t, 1, 1, { left: 1, spill: "#8fb6e4" });
}

/** Four cabinets in a row against the back wall, every one of them dark. One is taped. */
function darkRow(name, bodies, taped) {
  const t = new Thing(66, 38);
  bodies.forEach((m, i) => cabinet(t, 1 + i * 16, m, { screen: i === taped ? TAPED : OFF }));
  t.outline();
  return standing(name, t, 4, 1, { left: 1 });
}

/** A small bear won at the counter, and a heart: what the prize case holds. */
const PRIZE_BEAR = [".b..b.", "bbbbbb", "bkbbkb", "bbmmbb", ".bbbb.", "bb..bb"];
const PRIZE_HEART = ["pp.pp", "ppppp", ".ppp.", "..p.."];
/** The prize counter: a glass case of what tickets buy, the till on top at one end and a jar of tickets at the other. */
function prizes() {
  const t = new Thing(34, 32);
  // the case
  t.part((s) => pad(s, 1, 11, 32, 20, M.violet, { r: 2, puff: 1 }), { shadow: null });
  t.part((s) => {
    s.rect(3, 14, 28, 12, P.lilacP).rect(3, 14, 28, 1, P.white);
    for (let i = 0; i < 28; i += 9) s.rect(3 + i, 15, 1, 10, P.white);
  }, { shadow: null, line: "soft" });
  t.stamp(5, 18, PRIZE_BEAR, { b: P.honey, k: P.ink, m: P.sand3 });
  t.stamp(13, 20, PRIZE_HEART, { p: P.pink });
  t.stamp(20, 18, PRIZE_BEAR, { b: P.sea3, k: P.ink, m: P.white });
  t.stamp(27, 21, ["yy", "yy"], { y: P.yellow });
  // the top, and what stands on it
  t.rect(1, 10, 32, 2, P.cream).rect(1, 12, 32, 1, P.stone2);
  t.part((s) => {
    pad(s, 3, 3, 10, 8, M.iron, { r: 2, puff: 1 });
    s.rect(5, 4, 6, 2, P.honey).rect(5, 8, 2, 1, P.slate4).rect(8, 8, 2, 1, P.slate4);
  }, { shadow: [1, 1] });
  t.lamp(5, 4, LIGHT.amber.hot, "amber", 1).lamp(6, 4, LIGHT.amber.core, "amber", 1);
  t.part((s) => {
    pad(s, 24, 2, 7, 9, M.sky, { r: 2, puff: 1 });
    s.rect(25, 5, 5, 5, P.terra2).rect(25, 5, 5, 1, P.orange).rect(26, 3, 3, 1, P.slate3);
  }, { shadow: [1, 1] });
  t.outline();
  return standing("in.prizes", t, 2, 1, { left: 1, spill: "#d8a37a" });
}

/** The change machine: a steel box that turns notes into tokens, its green word lit. */
function changer() {
  const t = new Thing(16, 32);
  t.part((s) => pad(s, 1, 4, 14, 27, M.steel, { r: 2, puff: 1 }), { shadow: null });
  t.rect(3, 7, 10, 3, P.leaf1);
  for (let i = 0; i < 10; i++) t.lamp(3 + i, 7, LIGHT.green.hot, "green", 3).lamp(3 + i, 8, i % 2 ? LIGHT.green.core : LIGHT.green.hot, "green", 3).lamp(3 + i, 9, LIGHT.green.core, "green", 3);
  // the note slot, the coin on the front, and the cup they come out in
  t.rect(4, 13, 8, 1, P.coal);
  t.part((s) => ball(s, 8, 18.5, 3, 3, M.yellow), { shadow: null, line: "soft" });
  t.rect(7, 18, 2, 1, P.s3);
  t.rect(4, 24, 8, 4, P.slate1).rect(4, 24, 8, 1, P.coal).rect(6, 26, 3, 1, P.yellow);
  t.outline();
  return standing("in.changer", t, 1, 1, { left: 0, spill: "#9fd8a8" });
}

// =====================================================================================================================
// The diner
// =====================================================================================================================

/**
 * The counter, five tiles long: a white top on a chrome edge over a mint front, with a pie under a dome, a napkin box,
 * two mugs and the ketchup.
 */
function counter() {
  const t = new Thing(82, 28);
  t.part((s) => {
    s.rect(1, 9, 80, 17, P.sea3).rect(1, 9, 1, 17, P.sea4).rect(80, 9, 1, 17, P.sea2);
    for (let x = 9; x < 80; x += 8) s.rect(x, 11, 1, 13, P.sea2).rect(x + 1, 11, 1, 13, P.sea4);
    s.rect(1, 24, 80, 2, P.slate2).rect(1, 26, 80, 1, P.slate1);
  }, { shadow: null });
  t.rect(0, 6, 82, 3, P.white).rect(0, 6, 82, 1, P.cream).rect(0, 9, 82, 1, P.slate4).rect(0, 10, 82, 1, P.slate2);
  // the pie under its dome
  t.part((s) => {
    s.rect(6, 7, 12, 1, P.slate3);
    ball(s, 12, 4.5, 5.5, 3.5, M.gold);
    s.rect(8, 4, 8, 1, P.terra2).set(10, 3, P.terra2).set(13, 3, P.terra2);
  }, { shadow: [1, 0] });
  for (const [x, y] of [[8, 1], [9, 1], [7, 2]]) t.set(x, y, P.white);
  // the napkins, the mugs and the ketchup
  t.part((s) => pad(s, 30, 2, 6, 5, M.steel, { r: 1, puff: 1 }), { shadow: [1, 0] });
  t.rect(31, 1, 4, 1, P.white);
  for (const x of [44, 58]) t.part((s) => { s.rect(x, 3, 4, 4, P.white).rect(x, 3, 4, 1, P.s1).rect(x + 4, 4, 1, 2, P.white); }, { shadow: [1, 0] });
  t.part((s) => { s.rect(70, 1, 3, 6, P.berry).rect(70, 1, 1, 6, P.pink).rect(70, 0, 3, 1, P.white); }, { shadow: [1, 0] });
  t.outline();
  return standing("in.counter", t, 5, 1, { left: 1 });
}

/** A stool at the counter: a red seat on a chrome post. */
function stool() {
  const t = new Thing(16, 22);
  t.part((s) => ball(s, 8, 20, 5, 1.6, M.iron), { shadow: null });
  t.part((s) => tube(s, [[8, 10], [8, 19]], 1, M.steel), { shadow: null });
  t.part((s) => { ball(s, 8, 8, 6, 2.6, M.berry); ball(s, 8, 7.4, 5, 2, M.pink); }, { shadow: null });
  t.outline();
  return standing("in.stool", t, 1, 1, { left: 0 });
}

/** A milkshake with its cherry, and a plate somebody has finished. */
const SHAKE = [".r..", ".pp.", "pPPp", ".pp.", ".ww.", ".ww."];
/**
 * A booth, two tiles by two: the far bench's tall back, the table between with a milkshake on it, and the near bench's
 * back towards us.
 */
function booth() {
  const t = new Thing(34, 44);
  t.part((s) => pad(s, 1, 2, 32, 15, M.berry, { r: 4, puff: 2 }), { shadow: null });
  for (let x = 6; x < 30; x += 6) t.rect(x, 4, 1, 10, P.wine);
  t.rect(2, 16, 30, 4, P.pink).rect(2, 16, 30, 1, P.pinkL);
  t.part((s) => pad(s, 4, 19, 26, 10, M.cream, { r: 2, puff: 1 }), { shadow: [0, 2] });
  t.rect(4, 28, 26, 1, P.slate4);
  t.stamp(9, 17, SHAKE, { r: P.berry, p: P.pinkP, P: P.pinkL, w: P.white });
  t.part((s) => ball(s, 21, 24, 4, 2, M.cream), { shadow: null, line: "soft" });
  t.rect(20, 24, 3, 1, P.terra3);
  t.part((s) => pad(s, 1, 30, 32, 13, M.berry, { r: 4, puff: 2 }), { shadow: null });
  for (let x = 6; x < 30; x += 6) t.rect(x, 33, 1, 8, P.wine);
  t.outline();
  return standing("in.booth", t, 2, 2, { left: 1 });
}

/** The jukebox: an arch of coloured light over a record behind glass and a grille that hums. */
function jukebox() {
  const t = new Thing(18, 34);
  t.part((s) => pad(s, 1, 2, 16, 31, M.terra, { r: 7, puff: 2 }), { shadow: null });
  // the arch: three bands of light, pink, yellow and mint
  const bands = [[P.pink, "pink"], [P.yellow, "amber"], [P.sea4, "cyan"]];
  bands.forEach(([c, light], i) => {
    for (let a = 0; a <= 24; a++) {
      const th = Math.PI * (a / 24);
      const r = 6 - i * 1.4;
      const [x, y] = [Math.round(9 - Math.cos(th) * r), Math.round(10 - Math.sin(th) * r)];
      t.set(x, y, c).lamp(x, y, LIGHT[light].hot, light, 3);
    }
  });
  // the record behind its glass, and the grille
  t.rect(4, 11, 10, 7, P.navy).rect(4, 11, 10, 1, P.slate1);
  t.part((s) => ball(s, 9, 14.5, 3, 2.4, M.violet), { shadow: null, line: "soft" });
  t.set(9, 14, P.yellow);
  t.rect(3, 20, 12, 9, P.wine);
  for (let y = 21; y < 29; y += 2) t.rect(4, y, 10, 1, P.terra2);
  t.rect(2, 31, 14, 2, P.s1);
  t.outline();
  return standing("in.jukebox", t, 1, 1, { left: 1, spill: "#e7a4b8" });
}

/** The hatch through to the kitchen: a chrome frame in the wall, a bowl going out, and the bell. */
function hatch() {
  const t = new Thing(16, 34);
  // the window in the wall, and the kitchen's light through it
  t.rect(1, 0, 14, 14, P.slate4).rect(2, 1, 12, 11, P.honey).rect(2, 1, 12, 2, P.sand3);
  for (let j = 1; j < 12; j++) for (let i = 2; i < 14; i++) t.lamp(i, j, j < 3 ? LIGHT.window.hot : LIGHT.window.core, "window", 4);
  t.stamp(4, 3, ["..s.s", ".s.s.", "..s.s"], { s: P.white });
  // the ledge, the bowl and the bell
  t.rect(0, 12, 16, 3, P.slate3).rect(0, 12, 16, 1, P.white);
  t.part((s) => { ball(s, 5, 11, 3, 1.6, M.cream); s.rect(3, 10, 5, 1, P.orange); }, { shadow: [1, 0] });
  t.part((s) => { ball(s, 11.5, 10.5, 2, 1.6, M.gold); s.set(11, 8, P.yellow); }, { shadow: [1, 0] });
  // under it, a steel cupboard
  t.part((s) => pad(s, 1, 15, 14, 17, M.steel, { r: 1, puff: 1 }), { shadow: null });
  t.rect(7, 16, 1, 15, P.slate2).rect(5, 22, 1, 3, P.slate1).rect(9, 22, 1, 3, P.slate1);
  t.outline();
  return standing("in.hatch", t, 1, 1, { left: 0, spill: "#ffd79a" });
}

// =====================================================================================================================
// The villa
// =====================================================================================================================

/**
 * The breakfast bar, four tiles long: a wooden top on a blue front, with a bowl of fruit, a jug of juice with two
 * glasses poured, and a little lamp with a yellow shade that is on all night.
 */
function bar() {
  const t = new Thing(66, 30);
  t.part((s) => {
    s.rect(1, 10, 64, 17, P.blue).rect(1, 10, 1, 17, P.blueL).rect(64, 10, 1, 17, P.navy);
    // four panels, each with its lit top edge and its shaded foot

    for (let x = 3; x < 62; x += 16) s.rect(x, 13, 13, 11, P.blueL).rect(x, 13, 13, 1, P.lilacP).rect(x + 1, 14, 11, 9, P.blue).rect(x, 23, 13, 1, P.navy);
    s.rect(1, 26, 64, 2, P.navy);
  }, { shadow: null });
  t.rect(0, 7, 66, 3, P.s5).rect(0, 7, 66, 1, P.s7).rect(0, 10, 66, 1, P.s3);
  // the fruit: a wide bowl, two oranges, something pink and a leaf
  t.part((s) => {
    ball(s, 12, 6.5, 7, 3, M.cream);
    ball(s, 9.5, 3.5, 2.5, 2.5, M.orange);
    ball(s, 14, 3, 2.5, 2.5, M.orange);
    ball(s, 12, 1.8, 2, 1.8, M.pink);
    s.rect(15, 1, 2, 1, P.leaf2);
  }, { shadow: [1, 0] });
  // the jug and two glasses
  t.part((s) => {
    s.rect(28, 0, 5, 7, P.sea4).rect(28, 2, 5, 5, P.orange).rect(28, 2, 1, 5, P.yellow).rect(33, 2, 1, 3, P.sea4);
  }, { shadow: [1, 0] });

  for (const x of [37, 42]) t.part((s) => s.rect(x, 3, 3, 4, P.sea4).rect(x, 4, 3, 3, P.orange).rect(x, 4, 1, 3, P.yellow), { shadow: [1, 0] });
  // the lamp: a brass foot and a yellow shade
  t.part((s) => {
    s.rect(55, 4, 2, 3, P.honey).rect(53, 6, 6, 1, P.s3);
    s.rect(52, 0, 8, 4, P.yellow).rect(53, 0, 6, 1, P.sand3).rect(52, 3, 8, 1, P.honey);
  }, { shadow: [1, 0] });

  for (let j = 0; j < 4; j++) for (let i = 0; i < 8; i++) t.lamp(52 + i, j, j < 2 ? LIGHT.window.hot : LIGHT.window.core, "window", 5);
  t.outline();

  return standing("in.bar", t, 4, 1, { left: 1, spill: "#ffd79a" });
}

/**
 * The sofa everybody ends up on, four tiles long: a deep blue back and arms, a paler seat in four cushions, and two
 * cushions somebody threw, one pink and one yellow.
 */
function sofa() {
  const t = new Thing(68, 30);
  t.part((s) => pad(s, 3, 1, 62, 16, M.blue, { r: 5, puff: 3 }), { shadow: null });
  t.part((s) => pad(s, 6, 13, 56, 13, M.sky, { r: 3, puff: 2 }), { shadow: null, line: "soft" });

  for (const x of [20, 34, 48]) t.rect(x, 15, 1, 9, P.blue);
  t.part((s) => pad(s, 0, 8, 8, 20, M.blue, { r: 4, puff: 3 }), { shadow: null });
  t.part((s) => pad(s, 60, 8, 8, 20, M.blue, { r: 4, puff: 3 }), { shadow: null });
  t.part((s) => pad(s, 10, 8, 10, 9, M.pink, { r: 3, puff: 3 }), { shadow: [1, 1], line: "soft" });
  t.part((s) => pad(s, 45, 9, 10, 8, M.yellow, { r: 3, puff: 3 }), { shadow: [1, 1], line: "soft" });
  t.rect(8, 26, 52, 2, P.navy);
  t.outline();

  return standing("in.sofa", t, 4, 1, { left: 2 });
}

/** The low table in front of it: a pale oval of wood on short legs, two tall pink drinks with straws, and a candle in a jar. */
function lowTable() {
  const t = new Thing(32, 20);

  for (const x of [5, 24]) t.rect(x, 12, 3, 7, P.s2).rect(x, 12, 1, 7, P.s3);
  t.part((s) => {
    ball(s, 16, 11, 15, 4, M.timber);
    ball(s, 16, 9, 15, 4.5, M.pine);
  }, { shadow: null });

  for (const x of [8, 20]) {
    t.part((s) => s.rect(x, 3, 3, 6, P.pinkP).rect(x, 5, 3, 4, P.pinkL).rect(x, 5, 1, 4, P.pinkP), { shadow: [1, 0] });
    t.set(x + 2, 1, P.white).set(x + 2, 2, P.white).set(x + 3, 0, P.white);
  }

  t.part((s) => s.rect(14, 5, 4, 5, P.sea4).rect(14, 7, 4, 3, P.cream).rect(14, 5, 1, 5, P.white), { shadow: [1, 0] });
  t.set(15, 6, P.yellow).set(16, 6, P.yellow).set(15, 5, P.orange);

  for (const [x, y] of [[15, 5], [15, 6], [16, 6], [14, 7], [15, 7], [16, 7], [17, 7]]) t.lamp(x, y, y < 7 ? LIGHT.amber.hot : LIGHT.amber.core, "amber", 6);
  t.outline();

  return standing("in.table", t, 2, 1, { left: 0, spill: "#ffcf8a" });
}

/**
 * The daybed, two tiles by two: a wooden head with a string of little bulbs along it, two pillows, and a pink blanket
 * over somebody who has been asleep under it since the first morning. Their feet stick out at the end.
 */
function daybed() {
  const t = new Thing(34, 44);
  t.part((s) => pad(s, 1, 1, 32, 11, M.pine, { r: 3, puff: 2 }), { shadow: null });
  t.part((s) => pad(s, 1, 9, 32, 33, M.cream, { r: 3, puff: 2 }), { shadow: null });

  for (const x of [4, 18]) t.part((s) => pad(s, x, 11, 12, 7, M.cream, { r: 3, puff: 3 }), { shadow: [0, 1], line: "soft" });
  // the blanket, and the shape of whoever is under it: a shoulder, a hip, and a fold where the knees are
  t.part((s) => {
    pad(s, 2, 18, 30, 21, M.pink, { r: 3, puff: 2 });
    ball(s, 14, 24, 9, 5, M.pink);
    ball(s, 19, 31, 8, 4.5, M.pink);
  }, { shadow: [0, 1] });
  t.rect(2, 19, 30, 2, P.pinkP).rect(8, 36, 14, 1, P.berry);
  // a tuft of dark hair on the pillow, and two feet out of the end
  t.part((s) => ball(s, 11, 17, 3.5, 2.5, M.timber), { shadow: null, line: "soft" });

  for (const x of [20, 24]) t.part((s) => ball(s, x, 40, 1.8, 1.8, M.pine), { shadow: null, line: "soft" });
  // a string of little bulbs along the head, pink and amber by turns

  for (let n = 0; n < 6; n++) {
    const [x, y, light] = [4 + n * 5, 3 + (n % 2), n % 2 ? "amber" : "pink"];
    t.set(x, y, n % 2 ? P.yellow : P.pinkL).lamp(x, y, LIGHT[light].hot, light, 4);

    if (n < 5) t.set(x + 2, y + (n % 2 ? 0 : 1), P.s1).set(x + 3, y + (n % 2 ? 0 : 1), P.s1);
  }

  t.outline();

  return standing("in.daybed", t, 2, 2, { left: 1, spill: "#e7a4b8" });
}

/** A palm in a clay pot: five fronds that arch out and droop, the near ones lighter. */
function palm() {
  const t = new Thing(28, 40);

  const fronds = [
    [[14, 24], [8, 12], [3, 12], [1, 17]],
    [[14, 24], [20, 11], [25, 12], [27, 18]],
    [[14, 24], [11, 6], [6, 3], [3, 6]],
    [[14, 24], [17, 5], [22, 3], [25, 7]],
    [[14, 24], [14, 8], [14, 2], [13, 0]],
  ];

  for (const path of fronds) t.part((s) => tube(s, path, (k) => 2.4 - k * 1.6, M.leaf), { shadow: null, line: "soft" });
  t.part((s) => {
    s.rect(9, 27, 10, 2, P.terra3);
    pad(s, 9, 28, 10, 10, M.terra, { r: 2, puff: 2 });
  }, { shadow: null });
  t.rect(10, 26, 8, 1, P.s1);
  t.outline();

  return standing("in.palm", t, 1, 1, { left: 6 });
}

/** The suitcase by the door: orange, strapped shut, with a paper tag on its handle. Nobody has said whose it is. */
function suitcase() {
  const t = new Thing(16, 24);
  t.part((s) => tube(s, [[5, 6], [5, 2], [11, 2], [11, 6]], 1, M.iron), { shadow: null });
  t.part((s) => pad(s, 2, 5, 12, 17, M.orange, { r: 2, puff: 2 }), { shadow: null });

  for (const x of [5, 10]) t.rect(x, 6, 1, 15, P.terra1);
  t.rect(2, 21, 12, 1, P.terra1).rect(3, 22, 2, 1, P.coal).rect(11, 22, 2, 1, P.coal);
  t.part((s) => s.rect(11, 3, 4, 5, P.white).rect(11, 3, 4, 1, P.stone2), { shadow: [0, 1], line: "soft" });
  t.set(12, 5, P.pink).set(13, 5, P.pink).set(12, 6, P.pink);
  t.outline();

  return standing("in.case", t, 1, 1, { left: 0 });
}

/** Every picture the rooms stand on their floors. They go on the town's atlas with everything else. */
export function sprites() {
  return [
    litCabinet(),
    darkRow("in.cabinets", [M.berry, M.mint, M.gold, M.violet], 2),
    darkRow("in.cabinets.1", [M.terra, M.lilac, M.copper, M.pink], 1),
    prizes(),
    changer(),
    counter(),
    stool(),
    booth(),
    jukebox(),
    hatch(),
    bar(),
    sofa(),
    lowTable(),
    daybed(),
    palm(),
    suitcase(),
  ];
}
