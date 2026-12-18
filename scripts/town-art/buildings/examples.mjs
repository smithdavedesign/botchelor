/**
 * Eight first drafts, not finished buildings: how far a list of fifteen parts goes, and what each kind of place is made
 * of. Start from the nearest one, then make it yours. `node scripts/town-art/kit-sheet.mjs <out dir> examples` draws them
 * by day and at night; the game never loads this file.
 */
import { LIGHT, P } from "../palette.mjs";
import {
  M, ROOMS, add, ball, banner, barrel, bat, blocks, board, boards, both, bottles, brick, bush, chimney, clay, column, cushion, dome, done, door,
  dormer, facade, festoon, flat, flight, glazing, gull, hip, icon, ivy, lanterns, lathe, lightUp, lip, mouth, pane, parasol, pipe, planks, plot,
  pot, rail, shutters, slates, someone, stall, steps, stool, tiles, tufts, turret, under, uplight, vane, wall, windowBox, wisp,
} from "./kit.mjs";

export const BUILDINGS = {
  /** KIT.md's worked example: a hatter's, which the town does not have. */
  hatter() {
    const b = plot(5, 4, { rise: 48 });
    wall(b, { y: 52, m: boards(M.sky), bands: [[5, 8, brick(M.terra)]] });
    const roof = hip(b, { y: 18, h: 37, m: tiles(M.lilac), dip: 3 });
    under(b, 4, 72, roof.eave);
    add(b, 8, 0, 64, 50, (t) => {
      lathe(t, 32, 8, [[0, 16], [12, 14], [23, 16], [25, 27], [28, 30], [30, 28]], (u, v) => (v > 14 && v < 20 ? M.pink : M.plum));
      uplight(t, 32, 46, 34, "pink");
    });
    gull(b, 50, 22, { pose: "nap" });
    const sign = board(b, { face: P.plum1, frame: M.gold });
    door(b, { arch: true, glass: "arch", who: "side", m: M.berry });
    pane(b, { x: 8, y: 78, w: 19, h: 23, inside: ROOMS.shelves() });
    pane(b, { x: 54, y: 78, w: 18, h: 21, bars: [1, 1], inside: ROOMS.home({ sill: "cat" }) });
    windowBox(b, 54, 99, 18);
    pot(b, 27, 110, { size: 5, r: 4, h: 6 });
    tufts(b, [8, 72], { bloom: M.pink });
    return done(b, { sign });
  },

  /** A lathe for the plate, a dome for the lid, and it is already far too grand for its size. */
  tasting_menu() {
    const b = plot(5, 4, { rise: 48 });
    wall(b, { y: 54, m: M.plum, bands: [[5, 3, M.gold]] });
    under(b, 2, 76, 55);
    add(b, 0, 0, 80, 62, (t) => {
      lathe(t, 40, 41, [[0, 37], [3, 38.5], [7, 36]], M.gold, { cap: false });
      dome(t, 40, 39, 32, M.steel, { rise: 0.94 });
      lathe(t, 40, 8, [[0, 2], [2, 3], [4, 6]], M.gold);
      ball(t, 40, 5, 4.4, M.gold);
      uplight(t, 34, 52, 40, "pink", { tall: 0.8 });
    }, { shadow: null });
    const sign = board(b, { face: P.wine, frame: M.gold, ink: P.sand3 });
    door(b, { arch: true, m: M.berry, frame: M.gold, glass: "arch" });
    for (const [x, who] of [[7, "bun"], [55, "side"]])
      pane(b, { x, y: 78, w: 18, h: 25, frame: M.gold, sill: M.gold, shape: "arch", inside: ROOMS.dinner({ who: [{ pose: who, coat: M.sea, hair: M.terra }] }) });
    for (const x of [26, 54]) pot(b, x, 110, { plant: "ball", size: 5, r: 4, h: 7, m: M.cream });
    tufts(b, [10, 70]);
    return done(b, { sign });
  },

  /** A turret, a dormer and a leaning chimney on a hipped roof: an old house, crooked because hip() sags by `dip`. */
  haunted_house() {
    const b = plot(5, 4, { rise: 48 });
    wall(b, { y: 52, m: boards(M.lilac), belly: -2 });
    const roof = hip(b, { y: 18, h: 37, m: slates(M.mauve), inset: 18, dip: 4, hang: 4 });
    under(b, 4, 72, roof.eave);
    chimney(b, 60, 30, { w: 10, h: 18, m: brick(M.stone, { w: 5, h: 4 }), pots: 1, lean: 4 });
    add(b, 0, 0, 34, 70, (t) => turret(t, 17, 52, { r: 11, h: 22, point: 24, m: boards(M.lilac), roof: tiles(M.berry), light: "green" }));
    dormer(b, 40, 34, {
      w: 16, h: 13, m: M.lilac, roof: tiles(M.berry), trim: M.blush, light: "green",
      inside: (s) => { // two eyes
        both(s, 0, 0, s.w, s.h, [P.ink, P.ink]);
        for (const x of [2, 7]) for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) s.set(x + i, 4 + j, P.plum1).beam(x + i, 4 + j, LIGHT.green.hot, "green", 2);
      },
    });
    vane(b, 48, 19, { h: 13, m: M.iron });
    bat(b, 33, 10);
    const sign = board(b, { rim: 2, face: P.plum1, frame: M.timber, ink: P.leaf4 });
    door(b, { arch: true, m: M.berry, frame: M.stone, glass: null });
    pane(b, { x: 10, y: 79, w: 15, h: 22, frame: M.timber, bars: [1, 2], light: "green", sill: M.timber });
    shutters(b, 10, 79, 15, 20, { m: M.mauve, wide: 4, hang: 4 });
    pane(b, { x: 56, y: 79, w: 18, h: 22, frame: M.timber, sill: M.timber, inside: ROOMS.home({ m: M.berry, who: "front", coat: M.plum }) });
    ivy(b, 2, 110, 8, 34);
    tufts(b, [28, 53, 72], { salt: 2 });
    return done(b, { sign, spill: LIGHT.green.core });
  },

  /** The same volumes in glass: glazing() on a wall, a barrel and a dome, and lightUp() to put a lamp inside each. */
  botanic_park() {
    const b = plot(7, 4, { rise: 48 });
    wall(b, { y: 60, m: glazing(M.mint, { w: 9, h: 11 }), bands: [[5, 9, blocks(M.cream, { h: 5 })]] });
    lightUp(b, 5, 60, 102, 37, "window", { cy: 88 });
    const roof = barrel(b, { y: 28, h: 30, m: glazing(M.aqua, { w: 9, h: 10 }) }); // left dark, so the dome is the light
    under(b, 4, 104, (x) => roof.eave(x) + 2);
    lip(b, 1, 110, (x) => roof.eave(x) - 2, 5, M.cream);
    add(b, 21, 0, 70, 60, (t) => {
      lathe(t, 35, 38, [[0, 30], [5, 31], [8, 30]], M.cream, { cap: false });
      dome(t, 35, 36, 28, glazing(M.aqua, { w: 10, h: 8, crown: 4 }), { rise: 1.04, shine: false });
      lightUp(t, 6, 5, 58, 42, "window", { test: (x, y) => y < 36 + 9 * Math.sqrt(Math.max(0, 1 - ((x - 34.5) / 28) * ((x - 34.5) / 28))) });
      lathe(t, 35, 1, [[0, 1], [2, 2.4], [5, 3], [7, 5]], M.cream);
    }, { shadow: [3, 2] });
    const sign = board(b, { face: P.leaf1, frame: M.cream, ink: P.white });
    door(b, { w: 26, kind: "double", glass: "tall", m: M.leaf });
    bush(b, 22, 102, 16, 9, { bloom: M.pink });
    bush(b, 90, 102, 16, 9, { bloom: M.yellow, salt: 4 });
    return done(b, { sign });
  },

  /** One profile turned on the lathe three times, the last one leaning; uplight() puts a lamp at each foot. */
  bowling_alley() {
    const b = plot(7, 4, { rise: 48 });
    wall(b, { y: 56, m: M.sea, bands: [[10, 3, M.yellow], [14, 3, M.pink]] });
    const roof = flat(b, { y: 18, h: 41, rim: M.pink, deck: planks(M.pine, { w: 8 }), lipH: 7 });
    under(b, 4, 104, roof.eave);
    const pin = (x, lean) => add(b, x, 0, 34, 50, (t) => {
      lathe(t, 17, 4, [[0, 2], [3, 5.6], [8, 6.4], [13, 4.6], [19, 5], [29, 10], [36, 9], [40, 6]], (u, v) => ((v > 12 && v < 14) || (v > 16 && v < 18) ? M.pink : M.cream), { lean });
      uplight(t, 17, 46, 22, "pink", { tall: 1.5 });
    }, { shadow: [4, 4] });
    pin(6, 0);
    pin(30, 0);
    pin(56, 12);
    add(b, 78, 18, 32, 32, (t) => {
      ball(t, 15, 15, 13, M.violet);
      for (const [x, y] of [[17, 9], [21, 11], [18, 14]]) t.rect(x, y, 2, 2, P.ink);
      uplight(t, 12, 30, 17, "cyan");
    }, { shadow: [3, 3] });
    const sign = board(b, { style: "marquee", rim: 4, face: P.sand3, frame: M.berry, ink: P.wine, night: LIGHT.window.hot });
    door(b, { w: 28, kind: "double", glass: "tall", m: M.berry });
    // a rack of balls, and whoever is up next
    pane(b, {
      x: 8, y: 79, w: 30, h: 22, r: 2, light: "cyan",
      inside: (s) => {
        both(s, 0, 0, s.w, s.h, [P.navy, "#4fb4c4"]);
        for (const [row, y] of [[[M.pink, M.yellow, M.violet], 6], [[M.green, M.berry, M.orange], 14]]) {
          row.forEach((m, i) => ball(s, 5 + i * 8, y, 3.4, m));
          both(s, 0, y + 3, s.w, 1, [P.slate4, P.white]);
        }
      },
    });
    pane(b, { x: 74, y: 79, w: 30, h: 22, r: 2, inside: ROOMS.bar({ staff: null, m: M.pink, stools: M.yellow }) });
    tufts(b, [7, 38, 72, 105], { salt: 2 });
    return done(b, { sign });
  },

  /** A flat roof you look down into: draw on its deck from the back to the front, then the rail, then the lights. */
  rooftop_bar() {
    const b = plot(7, 4, { rise: 48 });
    wall(b, { y: 56, m: M.cream, bands: [[5, 4, M.aqua]] });
    flight(b, 73, 110, 34, 50, { m: M.blush, tread: M.cream, railing: M.aqua }); // up behind the board to the terrace
    const roof = flat(b, { y: 10, h: 48, rim: M.cream, deck: planks(M.pine, { w: 7 }), lipH: 6, wide: 3 });
    under(b, 4, 104, roof.eave);
    // the bar at the back, the bottles, whoever is serving
    someone(b, 22, 10, { pose: "front", coat: M.sea, hair: M.oak, lit: true });
    cushion(b, 8, 20, 38, 11, M.pink, { r: 3, puff: 2 });
    bottles(b, 11, 20, 10, { salt: 3 });
    bottles(b, 34, 20, 10, { salt: 5 });
    for (const x of [14, 28]) stool(b, x, 43, M.aqua, { h: 13 });
    parasol(b, 95, 45, { r: 12, h: 13, a: M.pink });
    // a cocktail the size of a small car
    add(b, 46, 0, 40, 58, (t) => {
      lathe(t, 20, 45, [[0, 2], [4, 3], [6, 9], [7, 9.5]], M.mint);
      pipe(t, [[20, 28], [20, 47]], 1.6, M.mint);
      lathe(t, 20, 11, [[0, 17], [10, 8], [17, 1.5]], M.mint, { cap: false });
      mouth(t, 20, 11, 17, M.mint, { rim: 1.6, deep: 1, fill: M.orange, light: "amber", reach: 5 });
      ball(t, 27, 7.5, 4.2, M.berry);
      pipe(t, [[27, 4], [31, 1.5]], 0.7, M.leaf);
    }, { shadow: [4, 2] });
    rail(b, 2, 108, (x) => roof.eave(x) - 5, { h: 9, m: M.aqua, every: 6 });
    festoon(b, 2, 12, 46, 8, { sag: 5 });
    festoon(b, 82, 8, 109, 12, { sag: 4 });
    const sign = board(b, { face: P.sea1, frame: M.pink, ink: P.white });
    door(b, { w: 22, kind: "double", glass: "panes", m: M.aqua, frame: M.blush });
    pane(b, { x: 8, y: 78, w: 34, h: 23, bars: [2, 0], frame: M.aqua, sill: M.aqua, inside: ROOMS.dance() });
    windowBox(b, 8, 101, 34, { m: M.blush });
    tufts(b, [7, 42], { bloom: M.pink });
    return done(b, { sign });
  },

  /** A pediment with a coping (facade), columns, a flight of steps: the same parts make a bank, a temple or a town hall. */
  museum_night() {
    const b = plot(7, 4, { rise: 48 });
    const roof = flat(b, { y: 6, h: 40, rim: M.plaster, deck: glazing(M.aqua, { w: 10, h: 9 }), lipH: 6 });
    lightUp(b, roof.deck.x, roof.deck.y, roof.deck.w, roof.deck.h, "cyan");
    // somebody very old has put their head up through the glass
    add(b, 52, 0, 58, 38, (t) => {
      pipe(t, [[12, 38], [13, 26], [19, 15], [30, 11]], (k) => 5.4 - k * 2, (u, v) => (v % 5 < 1.5 ? M.stone : M.cream));
      clay(t, 27, 1, [
        "....ooooooo.............",
        "..oooooooooooo..........",
        ".ooooooooooooooooo......",
        "oooooooooooooooooooooo..",
        "ooooooooooooooooooooooo.",
        "oooooooooooooooooooooooo",
        "oooooooooooooooooooooooo",
        ".ooooooooooooooooooooooo",
        "..ooooooooooo...........",
        "..oooooooooooooooooo....",
        "....oooooooooooooooooo..",
        "......ooooooooooooooo...",
      ], M.cream, { puff: 4 });
      t.stamp(27, 1, ["", "", "", "......kkk..........k....", "......kkk...............", ".......k................", "", "", "............t.t.t.t.t.t.", ""], { k: P.ink, t: P.white });
      uplight(t, 20, 44, 40, "cyan");
    });
    facade(b, { peak: 27, drop: 16, shape: "straight", m: blocks(M.stone, { h: 9 }), trim: M.cream, trimH: 5 });
    const sign = board(b, { y: 54, face: P.stone3, frame: M.gold, ink: P.plum1, lamp: true }); // the door stands on steps, so the board hangs higher
    for (const x of [12, 34, 78, 100]) column(b, x, 106, 37, { r: 4 });
    banner(b, 18, 71, 10, 32, M.berry, { icon: "shell", hem: M.gold });
    banner(b, 84, 71, 10, 32, M.sea, { icon: "crown", hem: M.gold });
    door(b, { w: 24, h: 34, base: 104, kind: "double", glass: "panes", m: M.terra, frame: M.cream });
    steps(b, { w: 38, n: 3, tall: 2, out: 6 });
    return done(b, { sign });
  },

  /** Not a building at all: four stalls at two depths. The way in is the gap between them, 34 wide, so nothing stands in it. */
  night_market() {
    const b = plot(7, 4, { rise: 48 });
    const fish = (s, x, y, w) => {
      both(s, x, y - 4, w, 5, [P.sea4, P.white]);
      for (let i = x + 1; i < x + w - 7; i += 10) icon(s, i, y - 6, "fish", [P.sea1, P.sea2]);
    };
    const pans = (s, x, y, w) => {
      for (const cx of [x + 6, x + w - 7]) {
        lathe(s, cx, y - 5, [[0, 6], [3, 5]], M.iron, { cap: false });
        mouth(s, cx, y - 5, 6, M.iron, { rim: 1, deep: 1, fill: M.orange, light: "amber", reach: 3 });
      }
    };
    stall(b, 2, 58, { a: M.sea, goods: fish, coat: M.berry, hair: M.gold, light: "window" });
    stall(b, 74, 58, { a: M.leaf, goods: [M.pink, M.yellow], who: "side", coat: M.aqua, hair: M.coal });
    for (const x of [11, 98]) cushion(b, x, 50, 3, 20, M.oak, { r: 1, puff: 1 }); // the two posts the board hangs between
    stall(b, 2, 110, { h: 45, a: M.berry, goods: pans, coat: M.cream, hair: M.coal, canopy: 17 });
    stall(b, 74, 110, { h: 45, a: M.violet, b: M.yellow, goods: [M.leaf, M.orange, M.berry], hair: M.terra, canopy: 17 });
    for (const x of [11, 25]) wisp(b, x, 88, 9);
    lanterns(b, 2, 3, 110, 3, { sag: 9, lights: ["pink", "amber", "cyan"] });
    return done(b, { sign: board(b, { y: 53, face: P.wine, frame: M.gold }) });
  },
};
