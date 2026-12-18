#!/usr/bin/env node
/**
 * node scripts/town-art/kit-sheet.mjs <out dir> [page ...]
 *
 * The building kit's picture of itself: every part by day and, beside it, at night, with its name. Choose from these
 * before you draw a part of your own; buildings/KIT.md has the arguments. Pages: shapes, walls, roofs, openings, front,
 * signs, lights, roof-things, life, rooms, and examples (the first drafts of examples.mjs). No page named: all.
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { BUILDINGS } from "./buildings/examples.mjs";
import * as K from "./buildings/kit.mjs";
import { HOURS, lay } from "./compose.mjs";
import { LIGHT, P } from "./palette.mjs";
import { Pix, textWidth } from "./pix.mjs";

const { M } = K;
/** Something for a part to stand against: its own place is never thin air. */
const on = (c, draw) => (t) => {
  t.rect(1, 1, t.w - 2, t.h - 2, c);
  draw(t);
};
const ground = (t, y, c = P.stone3) => t.rect(1, y, t.w - 2, t.h - 1 - y, c);

/** Every grain, with the name it is called by. */
const GRAINS = {
  "brick": K.brick(M.terra), "boards": K.boards(M.sky), "planks": K.planks(M.timber), "blocks": K.blocks(M.stone),
  "siding": K.siding(M.steel), "panels": K.panels(M.aqua, { rivets: true }), "iron": K.iron(M.mint, { rust: 20 }), "plain paint": M.lilac,
  "tiles": K.tiles(M.berry), "slates": K.slates(M.violet), "scales": K.scales(M.aqua), "shingles": K.shingles(M.pine),
  "seams": K.seams(M.sea), "flutes": K.flutes(M.steel), "thatch": K.thatch(), "patched": K.patched(M.leather),
  "stripes": K.stripes(M.pink, M.cream, 5), "checks": K.checks(M.plum, M.cream, 4), "spots": K.spots(M.berry, M.cream, { every: 11, r: 3 }),
  "glazing": K.glazing(M.mint), "glass": K.glass(M.aqua), "foliage": K.foliage(M.leaf), "chrome": K.chrome(26), "darker": K.darker(K.boards(M.sky)),
};
/** A wall, its plinth and the shade of the roof to come. */
const house = (t, m, more = {}) => {
  const face = K.wall(t, { y: 46, m, ...more });
  K.under(t, 2, t.w - 4, 52, 5);
  return face;
};
const gabled = (shape, m, roof, more = {}) => (t) => {
  const line = K.gableLine({ x: 1, w: 82, peak: 26, drop: 28, shape });
  K.wall(t, { y: 24, m, top: (x) => line(x) + 2 });
  const g = K.gable(t, { peak: 26, drop: 28, deep: 22, m: roof, shape, trim: M.cream, ...more });
  K.under(t, 5, 74, g.edge, 4);
};
/** A wall seven tiles wide cut down to what a part needs, so it shows where the part goes. */
const front = (draw, m = K.boards(M.lilac)) => (t) => {
  K.wall(t, { x: 2, w: t.w - 4, y: 1, m, bow: 0, belly: 0, round: 4 });
  draw(t);
};
const room = (make, w = 34, h = 25, more = {}) => (t) => K.pane(t, { x: 1, y: 1, w, h, sill: null, inside: make, ...more });
const DOORS = { single: [M.berry, "panes"], double: [M.sea, "tall"], open: [M.pink, null], shutter: [M.steel, null], curtain: [M.berry, null] };
const people = (poses, lit) => (t) => {
  K.both(t, 1, 1, t.w - 2, 18, [P.s4, LIGHT.window.core]);
  poses.forEach((pose, i) => K.someone(t, 3 + i * 12, 7, { pose, lit, coat: [M.pink, M.sea, M.gold, M.plum][i], hair: [M.oak, M.terra, M.leather, M.gold][i] }));
};

/** { page: { scale, parts: [[name, width, height, draw(toy)], ...] } }: a toy stands on its last row but one. */
const PAGES = {
  shapes: { parts: [
    ["ball", 34, 34, (t) => K.ball(t, 17, 17, 15, M.pink)],
    ["lathe", 34, 40, (t) => K.lathe(t, 17, 8, [[0, 6], [3, 4.5], [7, 6], [16, 13], [24, 10], [28, 7]], M.sea)],
    ["lathe, lean", 40, 40, (t) => K.lathe(t, 16, 6, [[0, 2], [3, 5], [8, 4], [18, 9], [28, 6]], M.cream, { lean: 9 })],
    ["lathe, mouth", 44, 34, (t) => {
      K.lathe(t, 22, 10, [[0, 20], [3, 20], [12, 14], [17, 8], [19, 9]], M.cream, { cap: false });
      K.mouth(t, 22, 10, 20, M.cream, { fill: M.green, light: "green" });
    }],
    ["dome, lobes", 40, 34, (t) => K.dome(t, 20, 22, 18, (g) => (((g | 0) + 40) % 2 ? M.cream : M.berry), { lobes: 12, hang: 1 })],
    ["lobes", 46, 32, (t) => K.lobes(t, [[11, 19, 9], [22, 12, 11, 10], [34, 18, 10, 9], [22, 22, 12, 8]], M.blush)],
    ["pipe", 40, 36, (t) => K.pipe(t, [[6, 30], [8, 10], [20, 6], [30, 14], [34, 30]], 4, M.gold)],
    ["clay, heart", 34, 32, (t) => K.clay(t, 2, 2, K.heart(30, 28), M.pink, { w: 30, h: 28, puff: 9 })],
    ["clay, star", 36, 36, (t) => K.clay(t, 1, 1, K.star(17), M.yellow, { w: 34, h: 34, puff: 6 })],
    ["clay, polygon", 36, 32, (t) => K.clay(t, 2, 2, K.polygon([[0, 10], [16, 10], [16, 2], [32, 14], [16, 27], [16, 19], [0, 19]]), M.orange, { w: 32, h: 28, puff: 4 })],
    ["cushion", 44, 28, (t) => K.cushion(t, 2, 3, 40, 20, M.lilac, { r: 8, puff: 5, bow: 2 })],
    ["block", 30, 26, (t) => K.block(t, 3, 3, 24, 8, 13, M.terra)],
    ["disc", 34, 34, (t) => K.disc(t, 16, 16, [[15, M.coal], [6, M.pink], [2, M.cream]], { thick: 2 })],
    ["hoop", 34, 34, (t) => K.hoop(t, 17, 17, 11, 4.5, K.stripes(M.cream, M.terra, 45))],
    ["ribbon", 34, 34, (t) => K.ribbon(t, [[4, 6], [16, 4], [28, 12], [12, 20], [20, 31]], 6, M.berry)],
    ["gloss", 34, 34, (t) => { K.ball(t, 17, 17, 15, M.plum, { shine: false }); K.gloss(t, 17, 17, 15, 15, P.white); }],
    ...Object.entries({ "lathe, glazing": K.glazing(M.mint), "lathe, scales": K.scales(M.aqua), "lathe, stripes": K.stripes(M.pink, M.cream, 6), "lathe, planks": K.planks(M.timber) }).map(([name, m]) =>
      [name, 38, 42, (t) => K.lathe(t, 19, 10, [[0, 12], [10, 16], [26, 13]], m)]),
  ] },
  walls: { parts: [
    ...Object.entries(GRAINS).map(([name, m]) => [name, 44, 34, (t) => K.wall(t, { x: 2, w: 40, y: 1, m, bow: 0, belly: 0, round: 6 })]),
    ["bands", 44, 46, (t) => K.wall(t, { x: 2, w: 40, y: 1, m: M.cream, bow: 0, bands: [[5, 9, K.brick(M.terra)], [14, 2, M.gold], [30, 3, M.pink]] })],
    ["bow, belly", 44, 46, (t) => K.wall(t, { x: 2, w: 40, y: 1, m: K.boards(M.yellow), bow: 4, belly: 3 })],
    ["timbers", 64, 46, (t) => {
      const face = K.wall(t, { x: 3, w: 58, y: 1, m: M.cream, belly: 2 });
      K.timbers(t, face, { posts: [4, 22, 38, 56], rails: [6, 20], braces: [[8, 34, 21, 23], [53, 34, 40, 23]] });
    }],
    ["bay", 64, 46, (t) => {
      K.wall(t, { x: 2, w: 60, y: 1, h: t.foot - 3, m: K.brick(M.terra), bow: 0, belly: 0 });
      for (const x of [2, 42]) K.bay(t, { x, y: 1, w: 20, m: M.cream, bands: [[8, 2, M.pink]] });
    }],
    ["plinth, tufts", 64, 20, (t) => { K.plinth(t, { x: 2, w: 60 }); K.tufts(t, [6, 24, 40, 56], { bloom: M.pink }); }],
    ["ivy", 24, 46, front((t) => K.ivy(t, 3, t.foot, 10, 36, { bloom: M.pink }), M.cream)],
  ] },
  roofs: { scale: 3, wide: 536, parts: [
    ["hip", 84, 94, (t) => { house(t, K.brick(M.terra)); K.hip(t, { y: 4, h: 50, m: K.slates(M.violet) }); }],
    ["hip, inset 0", 84, 94, (t) => { house(t, M.cream); K.hip(t, { y: 4, h: 50, m: K.tiles(M.terra), inset: 0 }); }],
    ["hip, dip 5, thatch", 84, 94, (t) => { house(t, M.sand); K.hip(t, { y: 4, h: 50, m: K.thatch(), inset: 18, dip: 5, hang: 4 }); }],
    ["gable, straight", 84, 94, gabled("straight", K.boards(M.sky), K.tiles(M.berry))],
    ["gable, tent", 84, 94, gabled("tent", M.lilac, K.shingles(M.plum))],
    ["gable, barn", 84, 94, gabled("barn", K.boards(M.berry), K.slates(M.mauve))],
    ["gable, round", 84, 94, gabled("round", K.iron(M.mint), K.iron(M.aqua))],
    ["facade, stepped", 84, 94, (t) => K.facade(t, { peak: 10, drop: 32, m: K.brick(M.terra) })],
    ["facade, bell", 84, 94, (t) => K.facade(t, { peak: 10, drop: 30, shape: "bell", m: K.boards(M.yellow), trim: M.gold })],
    ["facade, straight", 84, 94, (t) => K.facade(t, { peak: 18, drop: 22, shape: "straight", m: K.blocks(M.plaster), trim: M.stone, trimH: 6 })],
    ["facade, drop 0", 84, 94, (t) => {
      K.hip(t, { x: 9, w: 66, y: 6, h: 34, m: K.slates(M.violet) });
      K.facade(t, { peak: 32, drop: 0, m: K.planks(M.berry), bands: [[5, 4, M.pink]] });
    }],
    ["flat", 84, 94, (t) => { house(t, M.cream, { bands: [[5, 3, M.aqua]] }); K.flat(t, { y: 6, h: 48, rim: M.cream, deck: K.planks(M.pine) }); }],
    ["barrel", 84, 94, (t) => { house(t, K.panels(M.steel)); K.barrel(t, { y: 10, h: 44, m: M.aqua }); }],
    ["pillow", 84, 94, (t) => { house(t, M.blush); K.pillow(t, { y: 8, h: 46, m: K.spots(M.lilac, M.cream) }); }],
    ["glass: lightUp", 84, 94, (t) => {
      K.wall(t, { y: 46, m: K.glazing(M.mint), bands: [[5, 5, M.cream]] });
      const roof = K.barrel(t, { y: 8, h: 42, m: K.glazing(M.aqua) });
      K.under(t, 5, 74, (x) => roof.eave(x) + 2, 3);
      K.lip(t, 1, 82, (x) => roof.eave(x) - 2, 4, M.cream);
      K.lightUp(t, 1, 6, 82, 74, "window");
    }],
    ["glass dome", 84, 62, (t) => {
      K.lathe(t, 42, 40, [[0, 37], [6, 38], [8, 37]], M.cream, { cap: false });
      K.dome(t, 42, 38, 36, K.glazing(M.aqua, { w: 10, h: 9, crown: 4 }), { rise: 0.9, shine: false });
      K.lightUp(t, 4, 0, 76, 52, "window", { test: (x, y) => y < 39 + 12 * Math.sqrt(Math.max(0, 1 - ((x - 41.5) / 36) * ((x - 41.5) / 36))) });
    }],
    ["a deck with things", 84, 94, (t) => {
      house(t, M.terra);
      const roof = K.flat(t, { y: 10, h: 44, rim: M.terra, deck: K.planks(M.pine), wide: 3, lipH: 5 });
      K.parasol(t, 24, 42, { r: 13, a: M.aqua });
      K.pot(t, 58, 34, { plant: "palm", size: 9, r: 4, h: 6 });
      K.stool(t, 46, 43, M.pink, { h: 12 });
      K.rail(t, 2, 80, (x) => roof.eave(x) - 4, { h: 9, m: M.coal, every: 5 });
      K.festoon(t, 2, 14, 81, 14, { sag: 5 });
    }],
  ] },
  openings: { parts: [
    ["pane, bars 1 1", 34, 34, (t) => K.pane(t, { x: 3, y: 3, w: 28, h: 26, bars: [1, 1] })],
    ["pane, round", 34, 34, (t) => K.pane(t, { x: 4, y: 4, w: 26, h: 26, shape: "round", frame: M.steel, sill: null })],
    ["pane, arch", 30, 38, (t) => K.pane(t, { x: 5, y: 3, w: 20, h: 31, shape: "arch", bars: [1, 2], frame: M.oak })],
    ["pane, heart", 34, 32, (t) => K.pane(t, { x: 2, y: 2, w: 30, h: 27, shape: "heart", frame: M.pink, sill: null, light: "pink" })],
    ["pane, screen", 40, 32, (t) => K.pane(t, { x: 3, y: 3, w: 34, h: 25, shape: "screen", frame: M.plum, light: "violet", sill: null })],
    ["pane, bulge 4", 38, 38, (t) => K.pane(t, { x: 3, y: 3, w: 32, h: 27, bulge: 4, bars: [3, 1], frame: M.berry, sill: M.berry, inside: K.ROOMS.books() })],
    ["shutters", 46, 32, front((t) => { K.pane(t, { x: 12, y: 4, w: 22, h: 20, bars: [1, 0] }); K.shutters(t, 12, 4, 22, 20, { hang: 3 }); }, M.cream)],
    ["ledge", 42, 30, front((t) => { K.ledge(t, 5, 20, 32); K.books(t, 8, 11, 17, 9); K.cat(t, 27, 5); }, M.sea)],
    ...Object.entries(DOORS).map(([kind, [m, glass]]) => {
      const w = kind === "single" ? 18 : 26;
      return [`door, ${kind}`, w + 12, 46, (t) => K.door(t, { mid: t.w / 2, base: 43, w, kind, m, glass, inside: K.ROOMS.plain(kind === "open" ? { who: "front" } : {}) })];
    }),
    ["door, arch, who", 30, 46, (t) => K.door(t, { mid: 15, base: 43, arch: true, glass: "arch", m: M.leaf, frame: M.oak, who: "side" })],
    ["door, round glass", 32, 46, (t) => K.door(t, { mid: 16, base: 43, w: 20, glass: "round", m: M.aqua, frame: M.steel })],
    ["door, no glass", 30, 46, (t) => K.door(t, { mid: 15, base: 43, glass: null, m: M.violet })],
    ["awning", 50, 30, front((t) => K.awning(t, { x: 5, y: 3, w: 40, h: 12 }), M.cream)],
    ["awning, light", 50, 30, front((t) => K.awning(t, { x: 5, y: 3, w: 40, h: 12, a: M.sea, light: "window" }), M.cream)],
    ["porch, barrel", 52, 60, front((t) => K.porch(t, { mid: 26, base: 57, m: K.stripes(M.berry, M.cream, 5) }), M.sky)],
    ["porch, pillow", 52, 60, front((t) => K.porch(t, { mid: 26, base: 57, kind: "pillow", m: M.lilac }), M.sky)],
    ["balcony", 46, 36, front((t) => K.balcony(t, 5, 14, 36), K.brick(M.terra))],
    ["steps", 46, 18, (t) => K.steps(t, { mid: 23, base: 15 })],
    ["stairwell", 80, 66, (t) => {
      K.wall(t, { y: 1, m: K.brick(M.mauve), bow: 0 });
      K.stairwell(t, { door: { m: M.blue, glass: "round" } });
    }],
    ["flight", 52, 66, front((t) => K.flight(t, 4, t.foot, 42, 44), M.sand)],
    ["column", 22, 52, (t) => K.column(t, 11, 48, 42)],
  ] },
  front: { parts: [
    ["pot, ball", 24, 34, (t) => K.pot(t, 12, 31)],
    ["pot, cone", 24, 34, (t) => K.pot(t, 12, 31, { plant: "cone", m: M.cream })],
    ["pot, bush", 26, 30, (t) => K.pot(t, 13, 27, { plant: "bush", m: M.aqua })],
    ["pot, flowers", 26, 30, (t) => K.pot(t, 13, 27, { plant: "flowers" })],
    ["pot, palm", 32, 44, (t) => K.pot(t, 16, 41, { plant: "palm", size: 10 })],
    ["pot, cactus", 24, 30, (t) => K.pot(t, 12, 27, { plant: "cactus", m: M.pink })],
    ["bush", 28, 22, (t) => K.bush(t, 14, 11, 11, 8)],
    ["bush, box", 42, 20, (t) => K.bush(t, 21, 10, 18, 7, { shape: "box", bloom: M.pink })],
    ["windowBox", 34, 20, front((t) => K.windowBox(t, 4, 8, 26), M.cream)],
    ["palm", 40, 50, (t) => K.palm(t, 20, 47)],
    ["lantern", 22, 26, front((t) => K.lantern(t, 5, 5), M.cream)],
    ["drainpipe", 16, 48, front((t) => K.drainpipe(t, 6, 3, 46), M.cream)],
    ["crate", 44, 26, (t) => { K.crate(t, 3, 23); K.crate(t, 23, 23, { full: [M.orange, M.gold, M.terra] }); }],
    ["cask", 24, 28, (t) => K.cask(t, 12, 23)],
    ["barrow", 30, 26, (t) => K.barrow(t, 3, 23)],
    ["pile", 30, 20, (t) => K.pile(t, 15, 17, 5)],
    ["stall", 42, 56, (t) => K.stall(t, 3, 53)],
    ["gumballs", 20, 32, (t) => K.gumballs(t, 10, 29)],
    ["stool", 18, 22, (t) => K.stool(t, 9, 19)],
    ["table", 38, 22, (t) => K.table(t, 19, 19)],
    ["deckchair", 20, 24, (t) => K.deckchair(t, 3, 21)],
    ["lounger", 18, 28, (t) => K.lounger(t, 3, 24)],
    ["ropes", 50, 24, (t) => K.ropes(t, [6, 25, 44], 21)],
    ["mat", 28, 8, (t) => K.mat(t, { mid: 14, base: 5, fringe: M.gold })],
    ["speakers", 22, 34, (t) => K.speakers(t, 3, 31)],
    ["tyres", 24, 28, (t) => K.tyres(t, 12, 25)],
    ["sandbags", 42, 24, (t) => K.sandbags(t, 4, 21, { w: 34 })],
    ["water", 46, 26, (t) => K.water(t, 2, 2, 42, 22, { light: "cyan" })],
    ["water as ice", 46, 26, (t) => K.water(t, 2, 2, 42, 22, { m: M.mint, rim: M.sky })],
    ["cabinet", 34, 28, (t) => { ground(t, 24); K.cabinet(t, 3, 3); K.cabinet(t, 13, 3, { m: M.berry, light: "pink", game: 1 }); K.cabinet(t, 23, 3, { m: M.yellow, dead: true }); }],
  ] },
  signs: { wide: 398, parts: [
    ["board, marquee", 90, 28, (t) => K.board(t, { x: 9, y: 8, w: 72, style: "marquee", night: LIGHT.window.hot })],
    ["board, wood, lamp", 86, 28, (t) => K.board(t, { x: 7, y: 10, w: 72, face: P.leaf0, frame: M.gold, lamp: true, night: P.leaf1 })],
    ["board, neon", 86, 24, (t) => K.board(t, { x: 7, y: 6, w: 72, face: P.plum1, frame: M.coal, style: "neon", light: "pink" })],
    ["board, rim 1", 80, 20, (t) => K.board(t, { x: 4, y: 4, w: 72, rim: 1, frame: M.aqua })],
    ["letters", 40, 20, on(P.plum1, (t) => K.letters(t, 10, 6, "BAR", "pink", { dead: [1] }))],
    ["letters, size 2", 44, 24, on(P.plum1, (t) => K.letters(t, 9, 5, "24", "amber", { size: 2 }))],
    ["bulbWord", 50, 36, (t) => K.bulbWord(t, 2, 2, "HA", { dead: [] })],
    ["hangSign", 46, 26, (t) => { K.hangSign(t, 2, 2); K.hangSign(t, 43, 2, { flip: true, shape: "round", m: M.leaf, icon: "glass" }); }],
    ["hangSign, shield", 26, 26, (t) => K.hangSign(t, 2, 2, { shape: "shield", m: M.blue, icon: "fork" })],
    ["poster", 46, 26, front((t) => { K.poster(t, 5, 3); K.poster(t, 25, 3, { icon: "note", m: M.blue, torn: true }); }, K.brick(M.terra))],
    ["aBoard", 24, 28, (t) => K.aBoard(t, 11, 25)],
    ["banner", 40, 44, front((t) => {
      K.banner(t, 5, 3, 11, 34, M.berry, { icon: "shell", hem: M.gold });
      K.banner(t, 23, 3, 11, 34, M.sea, { icon: "note" });
    }, M.stone)],
    ["flag", 30, 34, (t) => K.flag(t, 5, 32, { icon: "heart", tall: 11, w: 18 })],
    ["bunting", 60, 18, (t) => K.bunting(t, 3, 3, 57, 3)],
    ["clock", 26, 26, on(P.plum2, (t) => K.clock(t, 13, 13, { r: 9 }))],
    ["target", 30, 30, (t) => K.target(t, 14, 14, 12)],
    ["target, wedges 12", 30, 30, (t) => K.target(t, 14, 14, 12, { wedges: 12 })],
    ...[0, 12].map((from) => [`icon: ${Object.keys(K.ICONS).slice(from, from + 12).join(" ")}`, 122, 14, on(P.cream, (t) =>
      Object.keys(K.ICONS).slice(from, from + 12).forEach((name, i) => K.icon(t, 3 + i * 10, 3, name, i % 2 ? P.berry : P.sea1)))]),
  ] },
  lights: { parts: [
    ["neon", 40, 30, on(P.plum2, (t) => { K.neon(t, [[8, 22], [8, 8], [16, 22], [16, 8]], "cyan"); K.neon(t, K.ring(27, 15, 7), "pink"); })],
    ["neon, wide 2, soft", 40, 30, on(P.plum2, (t) => K.neon(t, [[6, 20], [14, 8], [22, 20], [32, 8]], "amber", { wide: 2, soft: true }))],
    ["neon, heartLine", 36, 32, on(P.plum2, (t) => K.neon(t, K.heartLine(6, 5, 24, 21), "pink", { closed: true }))],
    ["neon, the six", 60, 30, on(P.plum2, (t) => Object.keys(LIGHT).forEach((light, i) => K.neon(t, [[7 + i * 9, 6], [7 + i * 9, 23]], light)))],
    ["bulbs", 44, 22, on(P.berry, (t) => K.bulbRing(t, 6, 6, 32, 10, { lights: ["amber", "pink"] }))],
    ["bulb, and off", 30, 20, on(P.plum2, (t) => { K.bulb(t, 9, 9); K.bulb(t, 21, 9, "amber", { off: true }); })],
    ["festoon", 50, 22, on(P.sea1, (t) => K.festoon(t, 4, 5, 46, 5))],
    ["paperLantern", 18, 24, on(P.sea1, (t) => K.paperLantern(t, 9, 4))],
    ["lanterns", 64, 28, on(P.sea1, (t) => K.lanterns(t, 3, 4, 61, 4, { lights: ["pink", "amber", "cyan", "green"] }))],
    ["glowBall", 30, 30, (t) => { K.ball(t, 15, 15, 12, M.aqua); K.glowBall(t, 15, 15, 12, "cyan"); }],
    ["mirrorBall", 56, 48, on(P.plum2, (t) => K.mirrorBall(t, 28, 22, 14))],
    ["glint", 18, 18, on(P.slate2, (t) => K.glint(t, 9, 9, 3))],
    ["uplight", 30, 34, (t) => { K.lathe(t, 15, 6, [[0, 4], [8, 6], [18, 10], [22, 8]], M.cream); K.uplight(t, 15, 32, 18, "pink"); }],
    ["shaft", 60, 44, front((t) => K.shaft(t, 50, 3, 22, 33, 14), K.brick(M.plum))],
    ["searchlight", 60, 36, (t) => { K.block(t, 4, 24, 10, 3, 6, M.iron); K.searchlight(t, 12, 25, 56, 4); }],
    ["pool", 50, 34, on(P.stone3, (t) => K.pool(t, 25, 17, 22, 14))],
    ["flood, steps 0 to 4", 60, 22, on(P.stone3, (t) => [0, 1, 2, 3, 4].forEach((step) => K.flood(t, 4 + step * 11, 4, 9, 14, "window", step)))],
    ["showUp, and flood", 46, 22, (t) => [2, 24].forEach((x, i) => { K.crate(t, x + 2, 18, { full: [M.leaf, M.pink, M.yellow] }); (i ? K.flood : K.showUp)(t, x, 1, 20, 20, "amber"); })],
    ["fire", 34, 30, (t) => K.fire(t, 17, 27)],
    ["candle", 16, 18, on(P.plum2, (t) => K.candle(t, 7, 15, 6))],
    ["lantern", 22, 26, front((t) => K.lantern(t, 5, 5), M.cream)],
    ["pendant", 30, 24, (t) => { K.both(t, 1, 1, 28, 22, [P.s4, LIGHT.window.core]); K.pendant(t, 15, 1, { drop: 4 }); }],
  ] },
  "roof-things": { parts: [
    ["chimney", 34, 50, (t) => K.chimney(t, 8, 48)],
    ["turret", 34, 64, (t) => K.turret(t, 17, 56)],
    ["dormer", 34, 40, on(P.violet, (t) => K.dormer(t, 8, 20))],
    ["skylight", 30, 24, on(P.terra2, (t) => K.skylight(t, 6, 5))],
    ["vent", 22, 24, (t) => K.vent(t, 11, 21)],
    ["aircon", 28, 24, (t) => K.aircon(t, 4, 22)],
    ["tank", 34, 50, (t) => K.tank(t, 17, 46)],
    ["aerial", 24, 28, (t) => { ground(t, 25, P.terra1); K.aerial(t, 10, 25); }],
    ["dish", 26, 26, (t) => K.dish(t, 12, 10)],
    ["vane", 26, 30, (t) => K.vane(t, 12, 28)],
    ["rail", 50, 18, (t) => K.rail(t, 3, 44, 15)],
    ["parasol", 36, 42, on(P.s4, (t) => K.parasol(t, 17, 36))],
    ["washing", 66, 24, (t) => K.washing(t, 2, 4, 64, 4)],
    ["washing, wetsuit", 46, 24, (t) => K.washing(t, 2, 4, 44, 4, { things: ["wetsuit", "pants"], mats: [M.sea, M.pink, M.violet] })],
  ] },
  life: { parts: [
    ["cat, sit", 18, 20, (t) => K.cat(t, 3, 2)],
    ["cat, asleep", 30, 22, (t) => { t.rect(1, 11, 24, 10, P.lilac); K.cat(t, 2, 2, { pose: "asleep" }); }],
    ["gull, stand", 20, 18, (t) => K.gull(t, 3, 3)],
    ["gull, nap", 20, 12, (t) => K.gull(t, 3, 3, { pose: "nap" })],
    ["gull, glide", 28, 14, (t) => K.gull(t, 3, 3, { pose: "glide" })],
    ["bat", 20, 12, on(P.lilac, (t) => K.bat(t, 3, 2))],
    ["wisp", 20, 30, (t) => { K.vent(t, 10, 27); K.wisp(t, 9, 14, 12); }],
    ["puffs", 34, 34, (t) => { ground(t, 31, P.terra2); K.puffs(t, 6, 30, { n: 4 }); }],
    ["bubbles", 24, 40, (t) => { ground(t, 37, P.sea1); K.bubbles(t, 5, 37); }],
    ["chain", 46, 34, front((t) => K.chain(t, [[4, 4], [22, 18], [42, 8]], { r: 3.5 }), M.berry)],
    ["splat", 60, 34, front((t) => [M.pink, M.aqua, M.yellow].forEach((m, i) => K.splat(t, 12 + i * 18, 11 + (i % 2) * 4, 7 - i, m, { salt: i + 1 })), M.cream)],
    ["writing", 34, 22, on(P.cream, (t) => K.writing(t, 4, 4, 26, 5))],
    ["droop on a lip", 50, 14, (t) => { const d = K.droop(4); K.lip(t, 1, 48, (x) => 2 + d(x), 7, M.cream); }],
  ] },
  rooms: { parts: [
    ["home, who", 36, 27, room(K.ROOMS.home({ who: "side" }))],
    ["home, sill cat", 26, 27, room(K.ROOMS.home({ sill: "cat", m: M.sea }), 24)],
    ["home, sill plant", 26, 27, room(K.ROOMS.home({ sill: "plant", m: M.yellow }), 24)],
    ["plain, who", 26, 27, room(K.ROOMS.plain({ who: "front" }), 24)],
    ["bar", 42, 27, room(K.ROOMS.bar(), 40)],
    ["dinner", 42, 27, room(K.ROOMS.dinner(), 40)],
    ["dinner, narrow", 22, 27, room(K.ROOMS.dinner(), 20)],
    ["dance", 40, 30, room(K.ROOMS.dance(), 38, 28)],
    ["dance, arch", 22, 36, room(K.ROOMS.dance(), 20, 34, { shape: "arch" })],
    ["crowd, pink", 42, 27, room(K.ROOMS.crowd(), 40, 25, { light: "pink" })],
    ["booth, pink", 26, 27, room(K.ROOMS.booth(), 24, 25, { light: "pink" })],
    ["booth, cyan arms", 26, 27, room(K.ROOMS.booth({ light: "cyan", pose: "arms" }), 24, 25, { light: "cyan" })],
    ["booth, green", 26, 27, room(K.ROOMS.booth({ light: "green" }), 24, 25, { light: "green" })],
    ["kitchen", 42, 29, room(K.ROOMS.kitchen(), 40, 27)],
    ["kitchen, no cook", 28, 24, room(K.ROOMS.kitchen({ cook: false }), 26, 22)],
    ["shelves", 36, 27, room(K.ROOMS.shelves())],
    ["books", 36, 27, room(K.ROOMS.books())],
    ["plants", 36, 27, room(K.ROOMS.plants())],
    ["drum", 24, 24, room(K.ROOMS.drum(), 22, 22, { shape: "round", frame: M.steel, light: "cyan" })],
    ["drum, still", 24, 24, room(K.ROOMS.drum({ turning: false }), 22, 22, { shape: "round", frame: M.steel, light: "cyan" })],
    ["the part: curtains", 36, 32, room((s) => K.curtains(s), 34, 30)],
    ["the part: bottles", 38, 18, (t) => { K.both(t, 1, 1, 36, 16, [P.s1, LIGHT.window.core]); K.bottles(t, 2, 16, 34); }],
    ["the part: books", 38, 18, (t) => { K.both(t, 1, 1, 36, 16, [P.s1, LIGHT.window.core]); K.books(t, 1, 5, 36, 12); }],
    ["back bun front hat", 50, 20, people(["back", "bun", "front", "hat"])],
    ["the same, lit", 50, 20, people(["back", "bun", "front", "hat"], true)],
    ["side sing arms couple", 54, 20, people(["side", "sing", "arms", "couple"])],
    ["the same, lit", 54, 20, people(["side", "sing", "arms", "couple"], true)],
    ["stand, waltz", 46, 36, (t) => {
      K.both(t, 1, 1, 44, 33, [P.s4, LIGHT.window.core]);
      K.someone(t, 4, 3, { pose: "stand", coat: M.sea });
      K.someone(t, 24, 13, { pose: "waltz" });
    }],
  ] },
};

/** One page: the parts in rows, each by day with the same thing at night on its right. */
function page({ scale = 4, wide = 392, parts }) {
  const cells = [];
  let [x, y, tall] = [4, 4, 0];
  for (const [name, w, h, draw] of parts) {
    const t = new K.Toy(w, h);
    t.foot = h - 2;
    t.mid = w / 2;
    draw(t);
    t.rise = 0; // only now: a part on its own need not be as big as on a building
    const s = K.done(t);
    const cw = Math.max(w * 2 + 2, textWidth(name)) + 6;
    if (x + cw > wide) [x, y, tall] = [4, y + tall + 5, 0];
    cells.push({ name, s, x, y, w, h });
    x += cw;
    tall = Math.max(tall, h + 11);
  }
  const out = new Pix(wide, y + tall + 2, P.stone3);
  for (const { name, s, x, y, w, h } of cells) {
    out.text(x, y, name, P.ink);
    out.rect(x, y + 9, w, h, P.g3).rect(x + w + 2, y + 9, w, h, "#375649");
    lay(out, s.pix, x, y + 9);
    lay(out, s.pix, x + w + 2, y + 9, HOURS.late.tint);
    lay(out, s.lights, x + w + 2, y + 9);
  }
  return out.scale(scale);
}

/** Whole buildings, as many to a row as fit, by day over the same ones at night, with a name on each board as the game writes it. */
function examples() {
  const NAMES = { hatter: "THE HATTER", tasting_menu: "TASTING MENU", botanic_park: "BOTANIC PARK", haunted_house: "HAUNTED", bowling_alley: "BOWLING", rooftop_bar: "ROOFTOP BAR", museum_night: "MUSEUM", night_market: "NIGHT MARKET" };
  const [WIDE, GAP, TALL] = [520, 8, 124];
  const rows = [[]];
  for (const [key, draw] of Object.entries(BUILDINGS)) {
    const one = { name: NAMES[key] ?? key.toUpperCase().replaceAll("_", " "), s: draw() };
    if ([...rows.at(-1), one].reduce((sum, { s }) => sum + s.pix.w + GAP, GAP) > WIDE) rows.push([]);
    rows.at(-1).push(one);
  }
  const paper = new Pix(WIDE, rows.length * TALL * 2);
  rows.forEach((row, r) => [null, HOURS.late.tint].forEach((tint, k) => {
    const top = (r * 2 + k) * TALL;
    lay(paper, new Pix(WIDE, TALL, P.g3).rect(0, TALL - 9, WIDE, 9, P.road1), 0, top, tint);
    const gap = Math.floor((WIDE - row.reduce((sum, { s }) => sum + s.pix.w, 0)) / (row.length + 1));
    let x = gap;
    for (const { name, s } of row) {
      const y = top + TALL - 6 - s.pix.h;
      lay(paper, s.pix, x, y, tint);
      if (tint) lay(paper, s.lights, x, y);
      paper.text(Math.round(x + s.sign.x + s.sign.w / 2 - textWidth(name) / 2), Math.round(y + s.sign.y + s.sign.h / 2 - 3.5), name, s.sign.ink);
      x += s.pix.w + gap;
    }
  }));
  return paper.scale(3);
}

const [dir, ...asked] = process.argv.slice(2);
const ALL = [...Object.keys(PAGES), "examples"];
const unknown = asked.filter((name) => !ALL.includes(name));
if (!dir || unknown.length) {
  console.error(`Usage: node scripts/town-art/kit-sheet.mjs <out dir> [${ALL.join("|")}]${unknown.length ? `\n  there is no page called ${unknown.join(", ")}` : ""}`);
  process.exit(1);
}
mkdirSync(dir, { recursive: true });
for (const name of asked.length ? asked : ALL) {
  const file = join(dir, `${name}.png`);
  (name === "examples" ? examples() : page(PAGES[name])).save(file);
  console.log(`  ${file}`);
}
