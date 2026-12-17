/**
 * Stand-in art for the walkable town: every picture the game asks for, as plain honest shapes in a small palette, so
 * the game can be built against a real bake before the real art lands (docs/town-art.md). Nothing here is meant to be
 * pretty. scripts/town-art/art.mjs hands these to the bake until a real picture of the same name replaces each one.
 *
 * Drawn with the kit (scripts/town-art/pix.mjs) and seeded by name, never by a clock or Math.random: the same world
 * gives the same pixels every time. Plain arithmetic and the kit's own shapes only (no Math.sin, no `**`: those can
 * differ in the last digit from one machine to the next), so every machine draws the same picture.
 */
import { Pix, mix, seeded, textWidth } from "./pix.mjs";

/** One ground tile's side, in art pixels. */
const T = 16;

// The stand-ins' small palette, in the show's colours. No pure black: the darkest is the plum ink.
const INK = "#2a1a2b";
/** A see-through plum, for a shadow lying on the ground. */
const SHADE = "#2a1a2b55";
const CREAM = "#f6ead6";
const STONE = "#d8d2c6";
const STONE_DARK = "#b3ab9d";
const PINK = "#e0447a";
const GILT = "#f2d16b";
const WOOD = "#b8834a";
const WOOD_DARK = "#7d5335";
const IRON = "#3a3148";
const GLASS = "#a9d3e6";
const LIT = "#ffd97a";
const LIT_CORE = "#fff1b8";
const SEA = "#3f8fc4";
const SEA_CREST = "#8fc8e8";
const POOL = "#6fc0df";
const SPRAY = "#e9f7fd";
const LEAVES = ["#3f8f4f", "#4c9a3f", "#2f7f5a"];
const WALLS = ["#f2e2c4", "#e9c9b1", "#cfe0d2", "#d7d0e8", "#f1d3d9", "#d4e3ee"];
const ROOFS = ["#b9475a", "#5a7fa6", "#6c8f5e", "#8a6aa8", "#c98a3f", "#4f8f93"];

// ---- The ground ----

/** Ground you can walk on (lib/town-walk.ts WALKABLE): g grass, f flowers, r road, c cobbles, p paving, s sand, w boardwalk. */
const WALKABLE = "gfrcpsw";
/** Each ground's colours: its flat base, then a darker and a lighter shade for its grain and its lines. `l` is the lake. */
const GROUND = {
  g: ["#6fae5a", "#5f9c4e", "#80bd69"],
  f: ["#6fae5a", "#5f9c4e", "#80bd69"],
  r: ["#5b5766", "#514d5c", "#676372"],
  c: ["#a3968c", "#8a7d74", "#b3a79d"],
  p: ["#d9cbb4", "#c2b39a", "#e6dac6"],
  s: ["#ecd38f", "#dcc07a", "#f5e1a8"],
  w: ["#9a6a44", "#7d5335", "#ab7b52"],
  l: ["#59b3d8", "#4aa0c6", "#8fd0ea"],
};
/** What these always stand on, whatever is beside them: a building's own tiles ("B") are paved, a tree ("t") is in grass. */
const ALWAYS_ON = { B: "p", t: "g" };
/** What the other solid things stand on when no ground beside them says: L lamp, h fence, G gate, F fountain, b bench, k crate. */
const ELSE_ON = { L: "g", h: "p", G: "p", F: "p", b: "p", k: "w" };

/** The ground drawn at a tile: its own letter, or for a tile something stands on, the ground under that thing. "~" is the sea: nothing. */
function groundAt(world, tx, ty) {
  const at = (x, y) => (x < 0 || y < 0 || x >= world.cols || y >= world.rows ? "~" : world.grid[y][x]);
  const ch = at(tx, ty);
  if (ch === "~" || ch === "l" || WALKABLE.includes(ch)) return ch;
  if (ALWAYS_ON[ch]) return ALWAYS_ON[ch];
  // Anything else stands on the ground beside it (south first, as the eye reads it): a lamp on a square stands on paving.
  for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
    const n = at(tx + dx, ty + dy);
    if (WALKABLE.includes(n)) return n === "f" ? "g" : n;
  }
  // A letter this file has not met yet still gets solid ground: the map can grow before the art does.
  return ELSE_ON[ch] ?? "g";
}

/** One ground tile, 16 by 16 and solid all over: a flat colour, its lines, and a little seeded grain. Three variants of each, so it never looks stamped. */
function groundTile(ch, variant) {
  const [base, dark, light] = GROUND[ch];
  const t = new Pix(T, T, base);
  const rnd = seeded(`ground:${ch}:${variant}`);
  if (ch === "c") {
    // Cobbles: courses four pixels deep, the joints staggered.
    for (let y = 3; y < T; y += 4) t.hline(0, y, T, dark);
    for (let row = 0; row < 4; row++) for (let x = row % 2 ? 2 : 6; x < T; x += 8) t.vline(x, row * 4, 3, dark);
  } else if (ch === "p") {
    // Paving: a slab a tile, its joint along two sides.
    t.hline(0, 15, T, dark).vline(15, 0, T, dark);
  } else if (ch === "w") {
    // Boards running across, with a joint here and there.
    for (let y = 3; y < T; y += 4) t.hline(0, y, T, dark);
    t.vline(2 + variant * 5, 4, 3, dark).vline(13 - variant * 5, 12, 3, dark);
  } else if (ch === "l") {
    t.hline(2 + variant * 3, 4, 4, light).hline(8 - variant * 2, 11, 5, light);
  }
  t.speckle(0, 0, T, T, dark, 0.05, rnd, base).speckle(0, 0, T, T, light, 0.04, rnd, base);
  if (ch === "f") {
    // Three flowers: four petals round a yellow middle.
    for (const petal of [CREAM, PINK, "#c9a0e8"]) {
      const x = 2 + Math.floor(rnd() * 12);
      const y = 2 + Math.floor(rnd() * 12);
      t.set(x, y - 1, petal).set(x - 1, y, petal).set(x + 1, y, petal).set(x, y + 1, petal).set(x, y, GILT);
    }
  }
  return t;
}

/** The whole ground, a tile at a time. The sea is left empty: the game moves the water underneath. */
export function standInGround(world) {
  const out = new Pix(world.cols * T, world.rows * T);
  const tiles = new Map();
  for (let ty = 0; ty < world.rows; ty++)
    for (let tx = 0; tx < world.cols; tx++) {
      const ch = groundAt(world, tx, ty);
      if (ch === "~") continue;
      const variant = (tx * 7 + ty * 13) % 3;
      let tile = tiles.get(ch + variant);
      if (!tile) tiles.set(ch + variant, (tile = groundTile(ch, variant)));
      out.blit(tile, tx * T, ty * T);
    }
  return out;
}

// ---- Things that stand on the map ----

/** A picture with a soft shadow on the ground under it. */
function onShadow(pix, x, y, w, h) {
  return new Pix(pix.w, pix.h).ellipse(x, y, w, h, SHADE).blit(pix);
}

/** An ellipse's edge, one pixel thick, in the box x, y, w, h, with an optional fill inside it. */
function ring(p, x, y, w, h, edge, fill = null) {
  const inside = (i, j, bw, bh) => {
    const dx = (i + 0.5 - bw / 2) / (bw / 2);
    const dy = (j + 0.5 - bh / 2) / (bh / 2);
    return dx * dx + dy * dy <= 1;
  };
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      if (!inside(i, j, w, h)) continue;
      const within = i > 0 && j > 0 && i < w - 1 && j < h - 1 && inside(i - 1, j - 1, w - 2, h - 2);
      p.set(x + i, y + j, within ? fill : edge);
    }
  return p;
}

/** Open sea, one tile. Three crests slide a quarter of a tile a frame and wrap at the edge, so four frames loop and the tile repeats. */
function water(frame) {
  const p = new Pix(T, T, SEA);
  for (const [x, y, len] of [[1, 3, 5], [9, 8, 4], [4, 13, 5]]) for (let i = 0; i < len; i++) p.set((x + i + frame * 4) % T, y, SEA_CREST);
  return p;
}

/** A round tree on one tile: wider than its tile and a tile taller, so its anchor is [4, 16]. */
function tree(variant) {
  const [w, h] = [[20, 20], [22, 17], [18, 22]][variant];
  const p = new Pix(24, 32);
  p.rect(10, 20, 4, 9, WOOD_DARK);
  p.ellipse(12 - w / 2, 23 - h, w, h, LEAVES[variant]);
  // Light comes from the top-left.
  p.ellipse(15 - w / 2, 25 - h, Math.floor(w / 2), Math.floor(h / 2), mix(LEAVES[variant], "#ffffff", 0.2));
  return onShadow(p.outline(INK), 4, 26, 16, 5);
}

/** A post lamp, a tile taller than the tile it stands on. */
function lamp(lit) {
  const p = new Pix(T, 32);
  p.rect(7, 8, 2, 20, IRON).rect(5, 27, 6, 2, IRON);
  p.rect(5, 2, 6, 6, lit ? LIT : "#cfd6e2");
  if (lit) p.rect(6, 3, 4, 4, LIT_CORE);
  p.rect(4, 1, 8, 1, IRON);
  return onShadow(p.outline(INK), 3, 26, 10, 5);
}

/** A white picket fence running across a tile: the rails reach both edges, so a run of tiles joins up. */
function fenceAcross() {
  const p = new Pix(T, 20);
  p.hline(0, 8, T, STONE_DARK).hline(0, 13, T, STONE_DARK);
  for (let x = 1; x < T; x += 4) p.rect(x, 4, 2, 13, CREAM).vline(x + 1, 5, 12, STONE);
  return p;
}

/** The same fence running down a tile, seen from above: it starts four pixels over the tile above, so a run joins up. */
function fenceAlong() {
  const p = new Pix(T, 20);
  p.rect(7, 0, 2, 20, CREAM).vline(9, 0, 20, STONE_DARK);
  for (const y of [5, 13]) p.rect(6, y, 4, 3, CREAM).hline(6, y + 3, 4, STONE_DARK);
  return p;
}

/** The house's gate: iron bars with gilt tips. */
function gate() {
  const p = new Pix(T, 20);
  for (let x = 1; x < T; x += 3) p.vline(x, 4, 14, IRON).set(x, 3, GILT);
  p.hline(0, 6, T, IRON).hline(0, 16, T, IRON);
  return p;
}

function crate() {
  const p = new Pix(T, 18);
  p.rect(2, 3, 12, 12, WOOD).box(2, 3, 12, 12, WOOD_DARK);
  p.line(3, 4, 12, 13, WOOD_DARK).line(12, 4, 3, 13, WOOD_DARK);
  return onShadow(p.outline(INK), 2, 13, 13, 5);
}

function bench() {
  const p = new Pix(T, T);
  p.rect(2, 4, 12, 2, WOOD).rect(2, 7, 12, 3, WOOD).hline(2, 9, 12, WOOD_DARK);
  p.rect(3, 10, 2, 3, IRON).rect(11, 10, 2, 3, IRON);
  return onShadow(p.outline(INK), 1, 11, 14, 4);
}

/** The square's fountain, the whole of it (two tiles by two): the jet is tall on one frame and wide on the other. */
function fountain(frame) {
  const p = new Pix(32, 40);
  p.ellipse(1, 13, 30, 26, STONE).ellipse(4, 16, 24, 19, POOL);
  p.rect(14, 12, 4, 14, STONE_DARK).rect(12, 10, 8, 3, STONE);
  if (frame === 0) p.rect(15, 2, 2, 8, SPRAY).set(13, 5, SPRAY).set(18, 5, SPRAY);
  else p.rect(15, 5, 2, 5, SPRAY).set(12, 6, SPRAY).set(19, 6, SPRAY).set(13, 4, SPRAY).set(18, 4, SPRAY);
  p.hline(6 + frame * 3, 29, 4, SPRAY).hline(21 - frame * 3, 24, 4, SPRAY);
  return p.outline(INK);
}

/**
 * A flat-shaded building in the town's three-quarter view: the roof seen from above over the back of its footprint,
 * the front wall below it with a door and a window on every other tile. `w` and `h` are its footprint in tiles and
 * the roof stands `rise` pixels above it, so the picture is w*16 by h*16 + rise and its anchor is [0, rise].
 * `door` is the tile (from the left) the door is on. Also returns its lights layer: lit windows and the sign's glow.
 */
function front({ w, h, rise, wall, roof, door, sign = "" }) {
  const W = w * T;
  const H = h * T + rise;
  const wallTop = H - 23;
  const trim = mix(wall, INK, 0.55);
  const p = new Pix(W, H);
  const lights = new Pix(W, H);
  // The roof, its ridge catching the light and the eave in shadow; then the wall and its foot.
  p.rect(1, 1, W - 2, wallTop - 1, roof);
  p.hline(3, Math.floor(wallTop / 3), W - 6, mix(roof, "#ffffff", 0.3));
  p.rect(1, wallTop - 3, W - 2, 3, mix(roof, INK, 0.3));
  p.rect(1, wallTop, W - 2, H - 1 - wallTop, wall);
  p.rect(1, H - 3, W - 2, 2, mix(wall, INK, 0.25));
  for (let col = 0; col < w; col++) {
    const x = col * T + 3;
    if (col === door) {
      p.rect(x, H - 17, 10, 16, trim).rect(x + 1, H - 16, 8, 15, mix(roof, INK, 0.35)).set(x + 7, H - 9, GILT);
    } else {
      p.rect(x, H - 17, 10, 9, trim).rect(x + 1, H - 16, 8, 7, GLASS);
      lights.rect(x + 1, H - 16, 8, 7, LIT).rect(x + 2, H - 15, 6, 5, LIT_CORE);
    }
  }
  if (sign) {
    // A sign board on the roof with the place's initials: enough to tell one stand-in from another.
    const tw = textWidth(sign);
    const x = Math.floor((W - tw) / 2) - 2;
    const y = Math.floor(wallTop / 3) + 3;
    p.rect(x, y, tw + 4, 11, CREAM).box(x, y, tw + 4, 11, INK);
    p.text(x + 2, y + 2, sign, INK);
    lights.box(x - 1, y - 1, tw + 6, 13, PINK);
  }
  return { pix: p.outline(INK), lights, anchor: [0, rise] };
}

/** A warehouse on the docks: a ribbed roof and a wide sliding door. */
function shed(variant) {
  const roof = ["#8d97a3", "#a3806b"][variant];
  const p = new Pix(64, 60);
  p.rect(1, 1, 62, 36, roof);
  for (let x = 5; x < 62; x += 5) p.vline(x, 2, 33, mix(roof, INK, 0.25));
  p.rect(1, 37, 62, 22, mix(roof, "#ffffff", 0.3));
  p.rect(20, 41, 24, 18, mix(roof, INK, 0.45)).vline(32, 41, 18, INK);
  return p.outline(INK);
}

/** The docks' crane: its cab on the left of its footprint (two tiles by three), the mast two tiles above it and the jib well out to the right. */
function crane() {
  const yellow = "#e0b84a";
  const dark = mix(yellow, INK, 0.35);
  const p = new Pix(56, 80);
  p.rect(13, 5, 6, 54, yellow);
  for (let y = 10; y < 54; y += 8) p.line(13, y, 18, y + 5, dark);
  p.rect(13, 5, 40, 4, yellow).rect(5, 3, 9, 6, dark);
  p.vline(49, 9, 18, IRON).rect(46, 27, 7, 5, "#8a4a3a");
  p.rect(5, 58, 22, 18, "#c9a13a").rect(9, 62, 8, 6, GLASS);
  return onShadow(p.outline(INK), 2, 72, 28, 7);
}

/** A boat tied up at the jetty, seen from above. It sits on the sea, so it casts no shadow. */
function boat() {
  const p = new Pix(48, 32);
  p.round(2, 8, 44, 18, 5, CREAM).round(6, 11, 36, 12, 4, "#b85c45");
  p.rect(18, 13, 12, 8, CREAM).rect(20, 15, 8, 3, GLASS);
  return p.outline(INK);
}

function bandstand() {
  const p = new Pix(32, 44);
  p.ellipse(2, 28, 28, 14, STONE);
  for (const x of [5, 12, 18, 25]) p.rect(x, 18, 2, 18, CREAM);
  p.ellipse(1, 2, 30, 20, "#c9485a").ellipse(8, 5, 16, 10, "#e4707e").rect(15, 1, 2, 4, CREAM);
  return onShadow(p.outline(INK), 1, 34, 30, 9);
}

// ---- Marks, weather and light ----

/** How far above the ground a mark over a head floats: the height of a figure's cell (24 by 40), so it clears any head or hat. */
const OVER_HEAD = 40;
/**
 * A mark held over someone's head. Its anchor is still the point between their feet, like every mark's, so the picture
 * is the mark with clear space under it all the way down: the game never needs to know how tall a figure is.
 */
function overHead(mark) {
  return { pix: new Pix(mark.w, mark.h + OVER_HEAD).blit(mark), anchor: [mark.w / 2, mark.h + OVER_HEAD] };
}

/** The talk ring under someone in reach: wider on its second frame. Both frames share one size, so the pulse does not jump. */
function talkRing(frame) {
  const p = new Pix(28, 14);
  return frame === 0 ? ring(p, 2, 2, 24, 10, "#ffffff", "#ffe08a59") : ring(p, 0, 0, 28, 14, "#ffffff", "#ffe08a59");
}

/** "This is you": an arrow pointing down at your head, two pixels higher on its second frame. */
function youMark(frame) {
  const p = new Pix(10, 8);
  p.stamp(1, frame === 0 ? 3 : 1, ["########", ".######.", "..####..", "...##..."], { "#": PINK });
  return p.outline(INK);
}

/** A speech mark over someone with something to say: the middle dot hops on its second frame. */
function talkMark(frame) {
  const p = new Pix(12, 10);
  p.round(1, 1, 10, 6, 1, CREAM).rect(5, 7, 2, 2, CREAM);
  for (const x of [2, 5, 8]) p.set(x, x === 5 && frame === 1 ? 3 : 4, INK);
  return p.outline(INK);
}

/** Today's paper is about them: a little front page on a pin. */
function newsMark() {
  const p = new Pix(10, 11);
  p.rect(1, 1, 8, 7, CREAM).hline(2, 2, 6, INK).hline(2, 4, 6, STONE_DARK).hline(2, 6, 4, STONE_DARK).rect(4, 8, 2, 2, CREAM);
  return p.outline(INK);
}

/** Their date airs tonight: a heart. */
function dateMark() {
  const p = new Pix(10, 8);
  p.stamp(1, 1, [".##..##.", "########", "########", ".######.", "..####..", "...##..."], { "#": PINK }).set(2, 2, "#f7a8c4");
  return p.outline(INK);
}

/** A round light in stepped rings, white, for the game to tint and lay over a lamp or a window at night. */
function glow() {
  const p = new Pix(48, 48);
  for (const [inset, alpha] of [[0, 0x1c], [6, 0x38], [12, 0x60], [18, 0xa0]]) p.ellipse(inset, inset, 48 - inset * 2, 48 - inset * 2, [255, 255, 255, alpha]);
  return p;
}

const LEAF_SHAPES = [
  ["..##..", ".####.", "####..", ".#...."],
  [".##...", "####..", ".####.", "...#.."],
  ["...##.", ".####.", "####..", "#....."],
];

/** A place's initials, for its stand-in's sign: "late_night_diner" is "LND". */
const initials = (key) => key.split(/[^a-z0-9]+/).filter(Boolean).map((word) => word[0]).join("").toUpperCase().slice(0, 4);

/** How far a building's roof stands above its footprint, in pixels, by what it is. */
const RISE = { venue: 20, newsstand: 12, house: 28, villa: 24 };

/** A stand-in for one of the map's buildings (lib/town-world.ts WorldBuilding): its own size and door, colours dealt by its name. */
function buildingFront(b, name) {
  const rnd = seeded(`stand-in:${name}`);
  const wall = WALLS[Math.floor(rnd() * WALLS.length)];
  const roof = ROOFS[Math.floor(rnd() * ROOFS.length)];
  const door = Math.max(0, Math.min(b.w - 1, b.door.tx - b.tx));
  return front({ w: b.w, h: b.h, rise: RISE[b.kind] ?? RISE.venue, wall, roof, door, sign: initials(name.slice(2)) });
}

/**
 * Every picture the game asks for by name (docs/town-art.md lists them), each with its anchor: the point of the picture
 * that sits on the top-left corner of the thing's footprint, or for a mark, on the point between the feet of whoever
 * it marks.
 */
export function standInSprites(world) {
  const out = [];
  const add = (name, pix, anchor, lights) => out.push(lights ? { name, pix, anchor, lights } : { name, pix, anchor });

  for (let i = 0; i < 4; i++) add(`water.${i}`, water(i), [0, 0]);

  // What stands on a single tile of the map, by its letter.
  for (let i = 0; i < 3; i++) add(`tree.${i}`, tree(i), [4, 16]);
  add("lamp", lamp(false), [0, 16]);
  add("lamp.lit", lamp(true), [0, 16]);
  add("fence.h", fenceAcross(), [0, 4]);
  add("fence.v", fenceAlong(), [0, 4]);
  add("gate", gate(), [0, 4]);
  add("crate", crate(), [0, 2]);
  add("bench", bench(), [0, 0]);
  for (let i = 0; i < 2; i++) add(`fountain.${i}`, fountain(i), [0, 8]);

  // What only stands there (world.decor): old houses with their windows lit at night like any building's, warehouses,
  // the crane, the boat, the bandstand.
  for (const [name, w, wall, roof] of [["home.0", 4, WALLS[0], ROOFS[0]], ["home.1", 4, WALLS[3], ROOFS[1]], ["home.small.0", 3, WALLS[2], ROOFS[4]]]) {
    const { pix, lights, anchor } = front({ w, h: 3, rise: 20, wall, roof, door: 1 });
    add(name, pix, anchor, lights);
  }
  add("shed.0", shed(0), [0, 12]);
  add("shed.1", shed(1), [0, 12]);
  add("crane", crane(), [0, 32]);
  add("boat", boat(), [0, 0]);
  add("bandstand", bandstand(), [0, 12]);

  // The map's buildings, each with its lights. Every newsstand is the same kiosk, so they share one picture.
  const drawn = new Set();
  for (const b of world.buildings) {
    const name = b.kind === "newsstand" ? "b.newsstand" : `b.${b.key}`;
    if (drawn.has(name)) continue;
    drawn.add(name);
    const { pix, lights, anchor } = buildingFront(b, name);
    add(name, pix, anchor, lights);
  }

  // Marks, each anchored on the point between the feet of whoever it marks: one on the ground at its own middle, one
  // over a head with clear space under it down to that point.
  add("ui.ring.0", talkRing(0), [14, 7]);
  add("ui.ring.1", talkRing(1), [14, 7]);
  add("ui.goal", ring(new Pix(16, 10), 1, 1, 14, 8, "#ffffff").rect(7, 4, 2, 2, "#ffffff").outline(INK), [8, 5]);
  add("ui.shadow", new Pix(16, 6).ellipse(0, 0, 16, 6, SHADE), [8, 3]);
  for (const [name, mark] of [["ui.you.0", youMark(0)], ["ui.you.1", youMark(1)], ["ui.talk.0", talkMark(0)], ["ui.talk.1", talkMark(1)], ["ui.news", newsMark()], ["ui.date", dateMark()]]) {
    const { pix, anchor } = overHead(mark);
    add(name, pix, anchor);
  }

  // Weather and light, each anchored at its middle: the game scatters, tints and scales these.
  add("fx.rain", new Pix(4, 8).line(3, 0, 0, 7, "#dbe9ffb0"), [2, 4]);
  LEAF_SHAPES.forEach((rows, i) => add(`fx.leaf.${i}`, new Pix(6, 4).stamp(0, 0, rows, { "#": ["#d98a3a", "#b8642a", "#e0b04a"][i] }), [3, 2]));
  add("fx.glow", glow(), [24, 24]);
  add("fx.window", new Pix(8, 8).rect(0, 0, 8, 8, "#ffd97a55").rect(1, 1, 6, 6, LIT).rect(2, 2, 4, 4, LIT_CORE), [4, 4]);

  return out;
}
