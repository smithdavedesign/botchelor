/**
 * Heartsease-on-Sea as one map you walk around, seen from above (docs/PRDs/walkable-heartsease.md): the six
 * neighbourhoods the town already has (lib/social/world.ts) as six blocks round a crossroads, a bay with a pier in the
 * south, the harbour beside it, the show's house on the hill in the north-west. Every date venue is a building with a
 * door, in its own neighbourhood.
 *
 * Laid out by hand where a town is (which shop stands beside which, the square, the quay) and by rule where a town just
 * grows (trees, flowers, who stands where), and seeded, so it is the same on every visit and a test can walk all of it
 * (tests/town-world.test.ts). Pure: no database, no clock. The grid's letters and how a walker moves over them are in
 * lib/town-walk.ts. The layout is this show's own and copies no game's maps.
 *
 * Buildings are five or seven tiles wide, so a door can stand in the middle of its front, and four deep: big enough
 * that a doorway is taller than the person in it.
 */
import { NEIGHBOURHOODS } from "./social/world";
import { HOUSE_SPOT, NEWSSTAND_SPOT, VILLA_SPOT, townSlug } from "./town-map";
import { seeded } from "./town-scene-plan";
import { WALKABLE, tileAt, tileKey, type Tile, type WorldMap } from "./town-walk";

export const WORLD_COLS = 89;
export const WORLD_ROWS = 78;

export type WorldBuilding = {
  /** Unique on the map: a venue's id, "the_house", "the_villa", or "newsstand:<slug>". */
  key: string;
  /** The venue id, or the newsstand, the house or the villa (lib/town-map.ts). */
  id: string;
  kind: "venue" | "newsstand" | "house" | "villa";
  slug: string;
  tx: number;
  ty: number;
  w: number;
  h: number;
  /** The doorstep: the walkable tile in front of the door. */
  door: Tile;
  /** Where people stand outside it, in the order they are filled; and, for the house, behind its gate. */
  spots: Tile[];
  inside: Tile[];
};
/** Something that only stands there, by the name of its picture (docs/town-art.md): an old house, a crane, a café table. */
export type WorldDecor = { kind: string; tx: number; ty: number; w: number; h: number };
export type WorldDistrict = { slug: string; name: string; x0: number; y0: number; x1: number; y1: number; spawn: Tile };
export type World = WorldMap & { buildings: WorldBuilding[]; decor: WorldDecor[]; districts: WorldDistrict[] };

/** The six blocks: [x0, y0, x1, y1] in tiles, and the ground its lanes are laid in. */
const BLOCKS: Record<string, { rect: [number, number, number, number]; lane: string }> = {
  "the-heights": { rect: [1, 2, 27, 30], lane: "p" },
  gardenside: { rect: [31, 2, 57, 30], lane: "p" },
  "old-town": { rect: [61, 2, 87, 30], lane: "c" },
  "neon-mile": { rect: [1, 34, 27, 60], lane: "r" },
  "the-front": { rect: [31, 34, 57, 60], lane: "p" },
  "the-docks": { rect: [61, 34, 87, 60], lane: "w" },
};
/**
 * A block has three streets, each a row of fronts four tiles deep on a lane three deep. This is the top row of each
 * street's fronts, counted from its block's own top: two or three rows of green above it, where the roofs rise.
 */
const STREETS: Record<"north" | "south", readonly [number, number, number]> = { north: [3, 12, 21], south: [2, 11, 20] };
const FRONT_DEEP = 4;
const LANE_DEEP = 3;
/** The two ways down through town, three tiles wide from `x0`: their ground above the main road and below it. */
const WAYS_DOWN = [[28, "p", "r"], [58, "c", "p"]] as const;

/** Where each venue stands: its street (0 is the northernmost), how far in from its block's west side, how wide. */
const PLOTS: Record<string, readonly [street: 0 | 1 | 2, x: number, w: 5 | 7]> = {
  corner_cafe: [0, 3, 7],
  late_bookshop: [0, 12, 5],
  old_cinema: [0, 19, 7],
  jazz_bar: [1, 0, 5],
  museum_night: [1, 7, 7],
  haunted_house: [1, 16, 5],
  murder_mystery: [2, 0, 7],
  tasting_menu: [2, 9, 5],
  pottery_class: [2, 16, 5],

  retro_arcade: [0, 3, 7],
  karaoke_booth: [0, 12, 5],
  nightclub: [0, 19, 7],
  silent_disco: [1, 0, 5],
  comedy_club: [1, 7, 5],
  dive_bar: [1, 14, 5],
  bowling_alley: [1, 20, 7],
  late_night_diner: [2, 1, 7],
  laundromat: [2, 10, 5],

  night_market: [0, 3, 7],
  climbing_wall: [0, 12, 5],
  escape_room: [0, 19, 5],
  flat_pack: [1, 0, 7],
  paintball: [1, 9, 5],
  cooking_class: [1, 16, 5],

  swan_pedalo: [1, 4, 7],
  ice_rink: [1, 16, 7],
  botanic_park: [2, 3, 7],
  goat_yoga: [2, 12, 5],
  ballroom_lesson: [2, 19, 7],

  stargazing_hill: [2, 3, 7],

  rooftop_bar: [0, 3, 7],
  surf_lesson: [0, 11, 5],
};

/**
 * Where each neighbourhood's newsstand stands, by its top-left tile on the map: you arrive in front of it, on the street
 * the neighbourhood is about. Old Town, Neon Mile and the Docks at the west end of their top street. The Heights in the
 * corner west of the House's fence, on the lane under it, the gate and the film crew along it; Gardenside on the
 * swan-boat lane at the foot of the bandstand's path; the Front in its square, on the edge of the lane under the rooftop
 * bar, the fountain and the carousel in front of you.
 */
const NEWSSTANDS: Record<string, readonly [tx: number, ty: number]> = {
  "the-heights": [5, 14],
  gardenside: [33, 16],
  "old-town": [61, 7],
  "neon-mile": [1, 38],
  "the-front": [38, 42],
  "the-docks": [61, 38],
};

/**
 * What else stands about, by hand: [picture, tiles in from the block's west side, tiles down from its top, wide, deep].
 * Each takes its tiles up (nobody walks through a well), so none stands on a doorstep, in a lane's middle, in a way
 * through between two fronts or where people do. Where one kind of thing stands twice in sight of itself, the second is
 * another picture of it (`parasol.1`, `crate.1`: docs/town-art.md), so no two neighbours are alike.
 */
const STANDING: Record<string, readonly (readonly [kind: string, x: number, y: number, w: number, h: number])[]> = {
  "the-heights": [
    ["home.small.0", 0, 5, 5, 4],
    ["home.small.1", 22, 5, 5, 4],
    ["home.0", 12, 21, 7, 4],
    ["home.1", 20, 21, 7, 4],
    ["telescope", 11, 28, 1, 1],
    ["postbox", 8, 17, 1, 1],
    // The cast's dressing room, parked half on the lane with its door to it: the blue cottage's path runs round it, and
    // its roof stops a row short of the cottage's step.
    ["trailer", 22, 13, 4, 2],
    ["bench", 4, 17, 2, 1],
    ["bench", 21, 17, 2, 1],
    ["gnome", 19, 24, 1, 1],
    ["filmcamera", 7, 10, 1, 1],
    ["softbox", 9, 10, 1, 1],
    // The director's chairs a row out from the house and a tile in from its corner, clear of the foot of the stage flat
    // there (its brace and sandbags), and of whoever stands in the yard's corner by the fence.
    ["setchairs", 16, 11, 2, 1],
    ["topiary", 11, 9, 1, 1],
    ["topiary", 15, 9, 1, 1],
  ],
  gardenside: [
    // A row back from the lane, where the newsstand stands at the foot of its path.
    ["bandstand", 0, 10, 3, 3],
    ["flowerbed", 24, 12, 2, 1],
    ["flowerbed.1", 24, 14, 2, 1],
    ["picnic", 24, 8, 2, 2],
    ["topiary", 26, 24, 1, 1],
    ["swanboat.1", 6, 8, 2, 1],
    ["swanboat", 19, 6, 2, 1],
    ["ducks", 15, 5, 1, 1],
    ["bench", 0, 17, 2, 1],
    ["bench", 23, 17, 2, 1],
    ["postbox", 2, 19, 1, 1],
  ],
  "old-town": [
    ["cafetable", 10, 4, 1, 1],
    ["cafetable.1", 10, 6, 1, 1],
    ["bookcart", 17, 6, 2, 1],
    ["clocktower", 23, 12, 3, 4],
    ["barrels", 5, 15, 1, 1],
    ["planter", 14, 15, 1, 1],
    ["well", 24, 22, 2, 2],
    // A tile clear of the pottery's far place, whose legs it hid.
    ["bike", 23, 28, 2, 1],
    ["pots", 22, 24, 1, 1],
    ["bench", 25, 24, 2, 1],
    ["postbox", 2, 6, 1, 1],
  ],
  "neon-mile": [
    ["vending", 11, 5, 1, 1],
    ["claw", 17, 5, 1, 1],
    ["bin", 26, 5, 1, 1],
    ["neonarrow", 6, 14, 1, 1],
    ["aboard", 12, 14, 1, 1],
    ["hydrant", 8, 23, 1, 1],
    ["foodvan", 17, 20, 5, 2],
    // Out on the kerb in front of its lot, a row clear of the van's wheels.
    ["picnictable", 17, 24, 2, 1],
    ["picnictable.1", 21, 24, 2, 1],
    ["billboard", 23, 22, 4, 1],
    ["scooter", 24, 23, 1, 1],
  ],
  "the-front": [
    ["carousel", 2, 12, 5, 4],
    ["fountain", 11, 11, 5, 4],
    ["stall.0", 19, 11, 3, 2],
    ["stall.1", 23, 11, 3, 2],
    ["icecream", 8, 15, 2, 1],
    ["flowerbed.1", 8, 10, 2, 1],
    ["flowerbed", 17, 10, 2, 1],
    ["parasol", 18, 16, 1, 1],
    ["parasol.2", 21, 16, 1, 1],
    ["parasol.1", 25, 16, 1, 1],
    ["bench", 10, 16, 2, 1],
    ["bench", 15, 16, 2, 1],
  ],
  "the-docks": [
    ["barrels", 10, 5, 1, 1],
    ["crate", 17, 5, 1, 1],
    ["crate", 25, 4, 1, 1],
    ["crate.1", 25, 5, 1, 1],
    ["barrels.1", 26, 5, 1, 1],
    ["container.0", 22, 11, 5, 2],
    ["container.1", 22, 13, 5, 2],
    ["buoys", 1, 25, 1, 1],
    ["shed.0", 0, 20, 7, 4],
    ["shed.1", 9, 20, 7, 4],
    ["container.2", 18, 20, 5, 2],
    ["forklift", 18, 22, 2, 2],
    ["nets", 8, 25, 2, 1],
    ["anchor", 15, 25, 1, 1],
    ["crane", 24, 25, 3, 2],
  ],
};
/** What stands on the sand, the piers and the water, in tiles on the map itself: the shore belongs to no block's rows. */
const SHORE: readonly (readonly [kind: string, tx: number, ty: number, w: number, h: number])[] = [
  ["letters", 47, 54, 10, 1],
  ["lifeguard", 39, 55, 1, 2],
  ["volleyball", 49, 57, 5, 1],
  ["beachparasol.1", 33, 61, 1, 1],
  ["beachparasol.2", 55, 59, 1, 1],
  ["sandcastle", 40, 59, 1, 1],
  ["rowboat", 24, 63, 3, 1],
  ["tideline", 28, 62, 3, 1],
  ["beachparasol", 5, 62, 1, 1],
  ["deckchairs", 7, 62, 2, 1],
  ["beachparasol.3", 13, 63, 1, 1],
  ["deckchairs.1", 15, 63, 2, 1],
  ["sandcastle.1", 20, 64, 1, 1],
  ["surfboards", 10, 62, 1, 1],
  ["rocks.0", 58, 61, 3, 2],
  ["rocks.1", 59, 64, 2, 2],
  ["boat.0", 68, 64, 4, 2],
  ["boat.1", 80, 66, 4, 2],
  ["boat.2", 61, 68, 4, 2],
  ["buoy.1", 73, 70, 1, 1],
  ["buoy", 30, 70, 1, 1],
  ["sailboat", 16, 70, 2, 1],
  ["lifering", 39, 74, 1, 1],
  ["rod", 50, 74, 1, 1],
  // The main road's west end is a ferry slip down into the sea: a chain across its head, so nobody walks down onto it,
  // the ferry's sign on the verge above it, at the sea's edge beside the slip's lamp, where it rises over the shore's
  // grass and hides neither the slip nor anybody on the road; nothing on the verge below rises over the slip's setts: the
  // life ring stands on the third row below it, where the top of its board stops at the setts' foot. Rocks where the
  // shore opens, and where the beach comes round.
  ["slipchain", 1, 31, 1, 3],
  ["ferrypost", 0, 30, 1, 1],
  ["lifering", 0, 36, 1, 1],
  ["rocks.1", 0, 3, 2, 2],
  ["rocks.0", 0, 61, 3, 2],
];
/**
 * The west shore, under the woods' corner: its file of pines broken into clumps, with grass and rocks between them
 * (SHORE above), the rows of the first column left open here by hand and the rest where something stands to be seen: the
 * Heights' lane comes out on the shore at its west end, open to the sea across its three rows. In front of two clumps
 * their undergrowth a column in, [first row, last row], so the pines behind it can rise where nobody walks, the first
 * ending a row above the Heights' old tree: what grows on the shore is dealt so that nothing with a crown stands in front
 * of anybody (lib/town-things.ts).
 */
const SHORE_OPEN: readonly number[] = [2, 11, 16, 17, 18, 27, 44, 52, 60];
const UNDERGROWTH: readonly (readonly [y0: number, y1: number])[] = [[21, 25], [54, 57]];
/**
 * And the rows of the first column where nothing grows and nobody walks, for the sea to bite into (ground/coast.mjs):
 * behind the ferry's sign, so that its plate stands against the water and not in a bush, and at the slip's foot on the
 * verge below, so that nobody walks round the chain onto the setts and nothing there rises over them.
 */
const SHORE_BARE: readonly number[] = [29, 34];
/**
 * What was planted by hand, in tiles on the map itself: four old trees, each with nothing to hide in the rows behind its
 * crown; the two stumps at the wood's edge; and the hedges along the verges, [first tile, last tile, row]. The Heights'
 * old tree stands at the west end of its bottom lane, beside the observatory, its crown over the shore's undergrowth: the
 * corner west of the House's fence, where it stood, is the newsstand's now.
 */
const OLD_TREES: readonly (readonly [tx: number, ty: number])[] = [[2, 26], [32, 9], [63, 4], [84, 4]];
const STUMPS: readonly (readonly [tx: number, ty: number])[] = [[16, 1], [74, 1]];
const HEDGES: readonly (readonly [x0: number, x1: number, ty: number])[] = [[14, 19, 19], [5, 8, 30], [17, 22, 30], [35, 38, 30], [49, 53, 30], [69, 73, 30], [78, 80, 30]];
/**
 * Bot Island's villa. Its plot is kept whether it stands or not, so the town's ground is one picture all year. While it
 * stands the lawn's plants are gone, and a plant beside the plot may be dealt its other picture (lib/town-things.ts looks
 * at what grows near): never one the ground was not painted for (tests/town-art.test.ts).
 */
const VILLA = { tx: 49, ty: 36, w: 9, h: 4 } as const;
/** What a street lamp can stand right beside: anything else is too wide for the tile it stands on, and would hide the post. */
const SLIM = /^(crate|postbox|topiary|planter)/;
/**
 * Where you arrive, as steps from the newsstand's door: two rows out and a tile along, far enough not to hide it. Right
 * below the door in Old Town and on Neon Mile: a tile along, the jazz bar's saxophone and the silent disco's headphones
 * reached up into the lane from the next street down and hid your legs. On the Front one row out, between the carousel's
 * canopy and the ice cream cart, which hide whoever stands a row further down. In the Heights a row out and five tiles
 * along the lane toward the House's gate: an upright phone shows 10.4 tiles across, and from there its first frame has
 * the newsstand at one side, the gate at the other, the House above it and whoever greets you in between (from in
 * front of the stand, the view ended four tiles short of the gate). By hand, because the map knows no picture;
 * tests/town-things.test.ts measures every arrival point on the pictures themselves.
 */
const ARRIVES: Readonly<Record<string, readonly [dx: number, dy: number]>> = { "old-town": [0, 2], "neon-mile": [0, 2], "the-front": [1, 1], "the-heights": [5, 1] };
/** A newsstand's places: only whoever steps over to greet you stands at one, at the far one if they can (lib/town-now.ts). */
const NEWS_PLACES = [[3, 0], [3, 2]] as const;
/**
 * Where people stand outside a door, in the order they are filled: either side of it against the wall, then along the
 * lane's far side, the door's own column clear, and last further along the wall, so that a second couple on a date
 * finds two places side by side too. Where the next door's places and what stands in the lane leave only three (the
 * dive bar's, the escape room's), the second couple, like any couple who find no two left, stands together on the open
 * ground beyond (lib/town-now.ts). No two that can be taken at once within a tile of each other, corners included, or
 * one right behind the other two rows back, where the name under the one behind lands on the one in front: a figure is
 * wider than its tile.
 */
const DOOR_PLACES = [[-2, 0], [2, 0], [-3, 2], [3, 2], [-1, 2], [1, 2], [-4, 0], [4, 0]] as const;
/** Whether two places to stand are too close to be taken at once: within a tile, corners included, or in line two rows apart. */
export const tooClose = (a: Tile, b: Tile): boolean => {
  const [dx, dy] = [Math.abs(a.tx - b.tx), Math.abs(a.ty - b.ty)];
  return (dx <= 1 && dy <= 1) || (dx === 0 && dy === 2);
};
/** Where nobody is stood, as steps from a building's door: somebody there would hide the hatch on the pier, the fire by the beach huts. */
const KEPT_CLEAR: Readonly<Record<string, readonly (readonly [dx: number, dy: number])[]>> = { pier_at_night: [[2, 0]], night_beach: [[2, 0]] };
/** Those tiles for one building: whoever finds every place taken is not stood there either (lib/town-now.ts). */
export const keptClear = (b: Pick<WorldBuilding, "key" | "door">): Tile[] => (KEPT_CLEAR[b.key] ?? []).map(([dx, dy]) => ({ tx: b.door.tx + dx, ty: b.door.ty + dy }));
/**
 * The tall things, and how many rows behind each somebody still disappears behind its picture: nobody is given a place
 * to stand there. tests/town-things.test.ts measures it on the pictures themselves.
 */
const HIDES: Readonly<Record<string, number>> = { crane: 5, billboard: 3, clocktower: 3, "container.0": 3, foodvan: 3, neonarrow: 3, pots: 3, "stall.0": 3, carousel: 2, claw: 2, fountain: 2, icecream: 2, "stall.1": 2, surfboards: 2, vending: 2 };
/**
 * Whether somebody on a tile is out of sight, by the ground round it (`at` reads its letters): a tree right below on
 * either side, whose crown stands in front of them; something on their right whose foot is on the same row (drawn right
 * after them, its picture lies across them); or something tall in front, as far back as it hides somebody.
 */
const outOfSight = (at: (tx: number, ty: number) => string, decor: readonly WorldDecor[], s: Tile): boolean =>
  at(s.tx - 1, s.ty + 1) === "t" ||
  at(s.tx + 1, s.ty + 1) === "t" ||
  decor.some((d) => (d.tx === s.tx + 1 && d.ty + d.h - 1 === s.ty) || (s.tx >= d.tx && s.tx < d.tx + d.w && s.ty < d.ty && s.ty >= d.ty - (HIDES[d.kind] ?? 0)));
/**
 * Whether somebody stood on a tile is seen (lib/town-now.ts, for whoever finds every place taken): what a place's own
 * places are held to, and not in the two rows behind a building either, where its roof rises over them.
 */
export const inSight = (world: Pick<World, "cols" | "rows" | "grid" | "decor" | "buildings">, s: Tile): boolean =>
  !outOfSight((tx, ty) => tileAt(world, tx, ty), world.decor, s) && !world.buildings.some((b) => s.tx >= b.tx && s.tx < b.tx + b.w && s.ty < b.ty && s.ty >= b.ty - 2);

/**
 * The whole town. `villa`: Bot Island's villa stands on the Front while that show runs.
 */
export function buildWorld(opts: { villa?: boolean } = {}): World {
  const g: string[][] = Array.from({ length: WORLD_ROWS }, () => Array.from({ length: WORLD_COLS }, () => "g"));
  const at = (tx: number, ty: number) => g[ty]?.[tx] ?? "";
  const set = (tx: number, ty: number, ch: string) => {
    if (tx >= 0 && ty >= 0 && tx < WORLD_COLS && ty < WORLD_ROWS) g[ty][tx] = ch;
  };
  const fill = (x0: number, y0: number, x1: number, y1: number, ch: string) => {
    for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) set(tx, ty, ch);
  };
  const buildings: WorldBuilding[] = [];
  const decor: WorldDecor[] = [];
  const districts: WorldDistrict[] = [];

  // The shore: the beach under Neon Mile, a bay that curves up to the square, and the harbour under the Docks, where the
  // water comes straight to the quay.
  for (let tx = 0; tx < WORLD_COLS; tx++) {
    const inBay = tx >= 31 && tx <= 57;
    const harbour = tx >= 61;
    const out = Math.max(0, Math.min(1, (Math.abs(tx - 44) - 7) / 9));
    const sea = harbour ? 61 : 60 + Math.round(6 * out * out * (3 - 2 * out));
    const sand = inBay ? 52 : 61;
    for (let ty = sand; ty < WORLD_ROWS; ty++) set(tx, ty, ty >= sea ? "~" : "s");
  }
  // The main road across town, and the two ways down through it: avenues above the road (paving by the park, cobbles by
  // Old Town) with trees down the middle, streets below it.
  fill(1, 31, 87, 33, "r");
  for (const [x0, above, below] of WAYS_DOWN) {
    fill(x0, 2, x0 + 2, 30, above);
    fill(x0, 34, x0 + 2, 60, below);
  }
  // The edge of the map: woods to the north and east, and the shore down the west, a file of pines along the sea. The
  // main road runs on out of the picture at both ends: through the woods in the east, down a slip into the sea in the
  // west. The quay runs on out of the picture too.
  fill(0, 0, WORLD_COLS - 1, 1, "t");
  fill(0, 0, 0, 60, "t");
  fill(WORLD_COLS - 1, 0, WORLD_COLS - 1, 60, "t");
  // A wood is no wall: along its front and down its side about a tile in `every` is left bare, never two together.
  const glade = seeded("world:woods");
  const thin = (tiles: readonly (readonly [tx: number, ty: number])[], every: number) => {
    let bare = false;
    for (const [tx, ty] of tiles) {
      bare = !bare && glade() * every < 1;
      if (bare) set(tx, ty, "g");
    }
  };
  thin(Array.from({ length: WORLD_COLS - 4 }, (_, i) => [i + 2, 1] as const), 6);
  for (const tx of [0, WORLD_COLS - 1]) {
    thin(Array.from({ length: 57 }, (_, i) => [tx, i + 3] as const), 7);
    fill(tx, 31, tx, 33, "r");
  }
  // The west side is the shore, laid out by hand: the pines whole again, then broken into clumps.
  fill(0, 2, 0, 30, "t");
  fill(0, 34, 0, 60, "t");
  for (const ty of SHORE_OPEN) set(0, ty, "g");
  for (const ty of SHORE_BARE) set(0, ty, "d");
  for (const [y0, y1] of UNDERGROWTH) fill(1, y0, 1, y1, "t");

  const streetOf = (slug: string, n: 0 | 1 | 2) => {
    const { rect } = BLOCKS[slug];
    return rect[1] + STREETS[rect[1] < 31 ? "north" : "south"][n];
  };
  /** Every lane first, its full width and out to the roads, so whatever stands on a street stands beside one. */
  const lane = (slug: string, n: 0 | 1 | 2) => {
    const { rect, lane: ch } = BLOCKS[slug];
    const ty = streetOf(slug, n) + FRONT_DEEP;
    fill(rect[0], ty, rect[2], ty + LANE_DEEP - 1, ch);
  };
  /** A way through between two fronts, from the lane behind to the lane they stand on. */
  const alley = (slug: string, n: 0 | 1 | 2, x: number, w = 2) => {
    const { rect, lane: ch } = BLOCKS[slug];
    const ty = streetOf(slug, n);
    for (let y = ty - 2; y < ty + FRONT_DEEP; y++) for (let i = 0; i < w; i++) if (at(rect[0] + x + i, y) === "g") set(rect[0] + x + i, y, ch);
  };
  const place = (b: Omit<WorldBuilding, "spots" | "inside" | "door"> & { door?: Tile; spots?: Tile[]; inside?: Tile[] }): WorldBuilding => {
    fill(b.tx, b.ty, b.tx + b.w - 1, b.ty + b.h - 1, "B");
    const door = b.door ?? { tx: b.tx + Math.floor(b.w / 2), ty: b.ty + b.h };
    // Either side of the door first, against the wall; then along the lane's far side (DOOR_PLACES). The doorstep and the
    // tiles beside it stay clear. Nobody stands in front of a newsstand, where they would hide it, or within a word of
    // where you arrive: three tiles along, because nearer a name lay across the face of whoever had just arrived, and
    // whoever stood there hid the lamp (in Old Town the postbox) at the stand's corner.
    const round = b.kind === "newsstand" ? NEWS_PLACES : DOOR_PLACES;
    const free = round.filter(([dx, dy]) => !KEPT_CLEAR[b.key]?.some(([x, y]) => x === dx && y === dy));
    const spots = b.spots ?? free.map(([dx, dy]) => ({ tx: door.tx + dx, ty: door.ty + dy }));
    const built: WorldBuilding = { ...b, door, spots, inside: b.inside ?? [] };
    buildings.push(built);
    return built;
  };
  const stand = (kind: string, tx: number, ty: number, w: number, h: number) => {
    // On water it is the water's; anywhere else its tiles are taken up.
    for (let y = ty; y < ty + h; y++) for (let x = tx; x < tx + w; x++) if (at(x, y) !== "~" && at(x, y) !== "l") set(x, y, "d");
    decor.push({ kind, tx, ty, w, h });
  };

  for (const slug of ["old-town", "neon-mile", "the-docks"]) for (const n of [0, 1, 2] as const) lane(slug, n);

  // Gardenside: the boating lake at the top of the park with a jetty, the hut and the rink on its south shore.
  for (let ty = 3; ty <= 14; ty++) for (let tx = 32; tx <= 56; tx++) if (((tx - 44) / 11.4) ** 2 + ((ty - 8.4) / 5.3) ** 2 <= 1) set(tx, ty, "l");
  lane("gardenside", 1);
  lane("gardenside", 2);
  fill(43, 11, 45, 17, "w");

  // The Heights: the show's house in its own yard behind a fence, with a gate on the lane.
  fill(8, 11, 20, 14, "p");
  for (let ty = 3; ty <= 15; ty++) {
    set(7, ty, "h");
    set(21, ty, "h");
  }
  fill(7, 15, 21, 15, "h");
  fill(13, 15, 15, 15, "G");
  fill(1, 16, 27, 18, "p");
  // A garden path from each cottage's door to the lane: the east one goes round the show's trailer.
  fill(3, 11, 3, 15, "p");
  fill(25, 11, 25, 12, "p");
  fill(26, 12, 27, 12, "p");
  fill(27, 13, 27, 15, "p");
  lane("the-heights", 2);
  place({
    key: HOUSE_SPOT,
    id: HOUSE_SPOT,
    kind: "house",
    slug: "the-heights",
    tx: 9,
    ty: 5,
    w: 11,
    h: 6,
    door: { tx: 14, ty: 16 },
    // On the lane, a tile apart and the gate's own way clear, and none within a tile of where you arrive: first the one
    // between you and the gate, so that whoever stands there and greets you is in the first frame with the newsstand;
    // then under the fence east of the gate, clear of the yard's front row; then along the lane's far side.
    spots: [{ tx: 12, ty: 18 }, ...[17, 19].map((tx) => ({ tx, ty: 16 })), ...[16, 18, 20].map((tx) => ({ tx, ty: 18 }))],
    // In the yard, a loose group with a clear tile between any two: either side of the gate first, then the yard's two
    // back corners, talked to through the side fences, then along the front. Everybody near enough to talk to.
    inside: [[12, 14], [16, 14], [8, 13], [20, 13], [14, 14], [10, 14], [18, 14]].map(([tx, ty]) => ({ tx, ty })),
  });

  // The Front: the bar and the surf school, the villa while Bot Island runs, and a square that opens on the bay.
  lane("the-front", 0);
  fill(31, 43, 57, 51, "p");
  if (opts.villa)
    place({
      key: VILLA_SPOT,
      id: VILLA_SPOT,
      kind: "villa",
      slug: "the-front",
      ...VILLA,
      // Out in front of it, with room for the whole of Bot Island, its eight and the one who joins later, a tile apart:
      // along its front, then along the lane's far side, clear of the duck stall's roof, and on round the corner, its
      // door's own way clear.
      spots: [[51, 40], [55, 40], [49, 40], [57, 40], [54, 42], [56, 42], [48, 42], [58, 42], [59, 40]].map(([tx, ty]) => ({ tx, ty })),
    });
  // The sea wall's railing, with steps down to the sand at the pier and on either side of it: the west ones clear of
  // the beach huts, whose roofs would hide them.
  for (let tx = 31; tx <= 57; tx++) if (!(tx >= 42 && tx <= 46) && !(tx >= 38 && tx <= 39) && !(tx >= 53 && tx <= 54)) set(tx, 51, "h");
  place({ key: "night_beach", id: "night_beach", kind: "venue", slug: "the-front", tx: 33, ty: 53, w: 5, h: 3 });
  fill(43, 52, 45, 64, "w");
  fill(38, 65, 50, 75, "w");
  place({ key: "pier_at_night", id: "pier_at_night", kind: "venue", slug: "the-front", tx: 40, ty: 67, w: 9, h: 5 });

  // The Docks' two jetties, and the quay on out of the picture.
  fill(65, 61, 66, 70, "w");
  fill(77, 61, 78, 72, "w");
  fill(WORLD_COLS - 1, 58, WORLD_COLS - 1, 60, "w");

  // Every venue on its plot, and a newsstand on the street you arrive on, its door on the lane below it.
  for (const n of NEIGHBOURHOODS) {
    const slug = townSlug(n);
    const [x0] = BLOCKS[slug].rect;
    const [sx, sy] = NEWSSTANDS[slug];
    place({ key: `${NEWSSTAND_SPOT}:${slug}`, id: NEWSSTAND_SPOT, kind: "newsstand", slug, tx: sx, ty: sy, w: 2, h: 2, door: { tx: sx, ty: sy + 2 } });
    for (const id of n.venues) {
      const plot = PLOTS[id];
      if (plot) place({ key: id, id, kind: "venue", slug, tx: x0 + plot[1], ty: streetOf(slug, plot[0]), w: plot[2], h: FRONT_DEEP });
    }
  }
  alley("old-town", 1, 14);
  alley("old-town", 2, 14);
  alley("old-town", 1, 21);
  alley("old-town", 2, 7);
  alley("neon-mile", 1, 12);
  alley("neon-mile", 2, 8);
  alley("neon-mile", 2, 15);
  alley("the-docks", 1, 7);
  alley("the-docks", 2, 7);
  alley("the-docks", 2, 16);
  alley("gardenside", 2, 10);
  alley("gardenside", 2, 17);
  alley("the-heights", 2, 10);
  // The Heights' lane lies two rows higher than a street's would: its way through goes on up to it.
  fill(11, 19, 12, 20, "p");

  for (const [slug, things] of Object.entries(STANDING)) for (const [kind, x, y, w, h] of things) stand(kind, BLOCKS[slug].rect[0] + x, BLOCKS[slug].rect[1] + y, w, h);
  for (const [kind, tx, ty, w, h] of SHORE) stand(kind, tx, ty, w, h);
  for (const [tx, ty] of OLD_TREES) stand("tree.old", tx, ty, 1, 1);
  for (const [tx, ty] of STUMPS) stand("stump", tx, ty, 1, 1);
  for (const [x0, x1, ty] of HEDGES) for (let tx = x0; tx <= x1; tx++) stand(tx === x0 ? "hedge.l" : tx === x1 ? "hedge.r" : "hedge.m", tx, ty, 1, 1);
  // The bandstand's steps come down onto a path, and not into a flower bed, and the path on down to the lane.
  for (const d of decor) if (d.kind === "bandstand") for (let ty = d.ty + d.h; !"rcpw".includes(at(d.tx, ty)); ty++) fill(d.tx, ty, d.tx + 1, ty, "p");

  // Lamps: at the corners of the streets, on the lane at both ends of the house's fence, along the square and down the
  // pier. None where the next thing along would stand half in front of the post.
  const wide = (tx: number, ty: number) => decor.some((d) => d.tx === tx && d.ty <= ty && d.ty + d.h > ty && !SLIM.test(d.kind));
  for (const [slug, { rect }] of Object.entries(BLOCKS)) {
    for (const n of [0, 1, 2] as const) {
      const ty = streetOf(slug, n) + FRONT_DEEP - 1;
      const fronts = buildings.filter((b) => b.slug === slug && b.ty <= ty && b.ty + b.h > ty).map((b) => [b.tx, b.tx + b.w - 1] as const);
      for (const [, x1] of fronts) if (x1 + 1 <= rect[2] && !"Bdh".includes(at(x1 + 1, ty)) && !wide(x1 + 2, ty)) set(x1 + 1, ty, "L");
    }
  }
  // And one at the head of the slip, on the verge above its chain, so the slip is a lit place at night.
  for (const [tx, ty] of [[7, 16], [21, 16], [31, 45], [41, 44], [47, 44], [57, 44], [31, 50], [58, 50], [1, 30]] as const) set(tx, ty, "L");
  for (const ty of [54, 58, 62]) for (const tx of [42, 46]) if (at(tx, ty) === "~" || at(tx, ty) === "s") set(tx, ty, "L");

  const keep = new Set<number>();
  for (const n of NEIGHBOURHOODS) {
    const slug = townSlug(n);
    const [x0, y0, x1, y1] = BLOCKS[slug].rect;
    const news = buildings.find((b) => b.key === `${NEWSSTAND_SPOT}:${slug}`)!;
    // You arrive on the lane in front of the newsstand, far enough out not to hide it.
    const [dx, dy] = ARRIVES[slug] ?? [1, 2];
    const spawn = { tx: news.door.tx + dx, ty: news.door.ty + dy };
    districts.push({ slug, name: n.name, x0, y0, x1, y1, spawn });
    keep.add(tileKey(spawn.tx, spawn.ty));
  }

  // Doorsteps and standing spots stay clear. Only ground you can stand on counts as a spot, and not in behind the woods
  // at the map's edge or behind something tall, nor right beside something on its right whose foot is on the same row
  // (drawn right after whoever stands there, its picture lies across them), or within a tile of where you arrive. Nor
  // too close to another place that can be taken at the same time, the house's yard and the next door's places too
  // (tooClose): a newsstand's first, so whoever greets you keeps theirs, and a newsstand's own places never at once, as
  // only that one person stands there. Where the woods come right up to a doorstep, they leave a gap beside it.
  const arriving = (s: Tile) => districts.some(({ spawn }) => Math.abs(spawn.tx - s.tx) <= 1 && Math.abs(spawn.ty - s.ty) <= 1);
  const taken: Tile[] = [];
  for (const b of [...buildings].sort((a, c) => Number(c.kind === "newsstand") - Number(a.kind === "newsstand"))) {
    const before = taken.length;
    const apart = (s: Tile) => !taken.some((t, i) => (b.kind !== "newsstand" || i < before) && tooClose(t, s)) && taken.push(s) > 0;
    b.inside = b.inside.filter(apart);
    b.spots = b.spots.filter((s) => WALKABLE.includes(at(s.tx, s.ty) || "~") && !outOfSight(at, decor, s) && !arriving(s) && apart(s));
    for (const s of [b.door, ...b.spots, ...b.inside]) keep.add(tileKey(s.tx, s.ty));
    if (at(b.door.tx - 1, b.door.ty) === "t") set(b.door.tx - 1, b.door.ty, "g");
    // Whoever stands in a yard's back corner is talked to through the side fence: the ground two tiles across stays
    // clear for whoever talks to them, and so does the way down from it to the lane.
    for (const s of b.inside)
      if (s.ty < b.door.ty - 2) for (let ty = s.ty; ty < b.door.ty; ty++) keep.add(tileKey(s.tx < b.door.tx ? s.tx - 2 : s.tx + 2, ty));
  }

  // The avenues' middle strip: something growing in every third bed, low enough to keep off the lanes either side
  // (lib/town-things.ts), flowers in the rest, and gaps where a lane crosses.
  for (const tx of [29, 59])
    for (let ty = 3; ty <= 29; ty++) {
      const crossing = STREETS.north.some((top) => ty >= 2 + top + FRONT_DEEP - 1 && ty <= 2 + top + FRONT_DEEP + LANE_DEEP);
      if (!crossing) set(tx, ty, ty % 3 === 0 ? "t" : "f");
    }

  // Trees and flowers on what grass is left: thick on the hill and in the park, a few elsewhere. Never on a tile that
  // is the only way between two others: an alley is paved, so what is left of the grass is verge and garden. No tree in
  // front of what is there to be seen: right below where somebody stands or where you arrive, below or beside a bench, a
  // van's hatch or a cottage's door; and none right behind a roof, a bench or something tall, where what shows of it
  // would only muddle the outline in front.
  const seen = new Set<number>();
  const show = (tx: number, ty: number) => seen.add(tileKey(tx, ty));
  for (const s of buildings.flatMap((b) => [b.door, ...b.spots])) for (const dy of [1, 2]) for (const dx of [-1, 0, 1]) show(s.tx + dx, s.ty + dy);
  // Below where you arrive too, but for the wood at the map's own edge: that stands beside you, and hides nothing of you.
  for (const { spawn } of districts) for (const dy of [1, 2]) for (const dx of [-1, 0, 1]) if (spawn.tx + dx > 0 && spawn.tx + dx < WORLD_COLS - 1) show(spawn.tx + dx, spawn.ty + dy);
  // Two rows below whatever stands there, and beside it too when it is low; right of the foot of a tall one, where a
  // crown is drawn after it and would lie across its side.
  for (const d of decor) for (let tx = d.tx - 1; tx <= d.tx + d.w; tx++) for (let ty = d.h > 2 ? d.ty + d.h : d.ty; ty <= d.ty + d.h + 1; ty++) show(tx, ty);
  for (const d of decor) if (d.h > 2) show(d.tx + d.w, d.ty + d.h - 1);
  // The woods along the edge of the map give way there too, and leave a glade. Where they are only a backdrop they stay.
  for (let ty = 1; ty < WORLD_ROWS; ty++) for (let tx = 0; tx < WORLD_COLS; tx++) if ((ty === 1 || tx === 0 || tx === WORLD_COLS - 1) && at(tx, ty) === "t" && seen.has(tileKey(tx, ty))) set(tx, ty, "g");
  // Behind something tall, as far up as it rises (a row more than it hides somebody), and right behind anything else:
  // a trunk coming up out of a bench, a tuft over a roof.
  for (const d of decor) {
    const tall = d.kind in HIDES;
    for (let tx = tall ? d.tx - 1 : d.tx; tx < d.tx + d.w + (tall ? 1 : 0); tx++) for (let ty = d.ty - (tall ? HIDES[d.kind] + 1 : 1); ty < d.ty; ty++) show(tx, ty);
  }
  for (const b of buildings) for (let tx = b.tx; tx < b.tx + b.w; tx++) show(tx, b.ty - 1);
  // Nor right beside a newsstand, which is no wider than a crown: a tree there muddled the stand's outline (on Neon
  // Mile, behind its lamp), and in the Heights' corner it hung over the cottage's path too.
  for (const b of buildings) if (b.kind === "newsstand") for (let ty = b.ty; ty < b.ty + b.h; ty++) for (const tx of [b.tx - 1, b.tx + b.w]) show(tx, ty);
  // Nor behind an old tree, whose crown is three tiles wide and rises four rows: a tree there showed only as a sliver of
  // blossom at its side.
  for (const [tx, ty] of OLD_TREES) for (let y = ty - 4; y < ty; y++) for (let x = tx - 1; x <= tx + 1; x++) show(x, y);
  for (let tx = VILLA.tx; tx < VILLA.tx + VILLA.w; tx++) for (const up of [1, 2]) show(tx, VILLA.ty - up);
  // Nor right beside the two ways down, the avenues from the woods to the main road and the streets from it to the sea,
  // where a crown would hang over whoever walks down them: their trees stand a tile back (under the main road itself and
  // down an avenue's middle strip lib/town-things.ts plants low).
  for (const [x0] of WAYS_DOWN) for (let ty = 2; ty <= 60; ty++) for (const tx of [x0 - 1, x0 + 3]) show(tx, ty);
  for (const { slug, x0, y0, x1, y1 } of districts) {
    const rnd = seeded(`world:green:${slug}`);
    const trees = slug === "the-heights" ? 0.46 : slug === "gardenside" ? 0.36 : slug === "the-docks" ? 0.14 : 0.2;
    const flowers = slug === "gardenside" ? 0.26 : slug === "the-heights" ? 0.12 : 0.07;
    for (let ty = y0; ty <= y1; ty++)
      for (let tx = x0; tx <= x1; tx++) {
        const roll = rnd();
        if (at(tx, ty) !== "g" || keep.has(tileKey(tx, ty))) continue;
        // A crown is two tiles wide: no two trunks side by side, or one right behind the other.
        const crowded = (tx > x0 && at(tx - 1, ty) === "t") || (ty > y0 && at(tx, ty - 1) === "t");
        if (roll < trees && !crowded && !seen.has(tileKey(tx, ty))) set(tx, ty, "t");
        else if (roll < trees + flowers) set(tx, ty, "f");
      }
  }

  return { cols: WORLD_COLS, rows: WORLD_ROWS, grid: g.map((row) => row.join("")), buildings, decor, districts };
}
