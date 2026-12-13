/**
 * Heartsease-on-Sea as one map you walk around, seen from above (docs/PRDs/walkable-heartsease.md): the six
 * neighbourhoods the town already has (lib/social/world.ts) as six blocks round a crossroads, the sea along the south,
 * the show's house on the hill in the north-west. Every date venue is a building with a door, in its own
 * neighbourhood, in the town's own order; nothing is typed twice.
 *
 * Built by rule and seeded, so the town is the same on every visit and a test can walk all of it
 * (tests/town-world.test.ts). Pure: no database, no clock. The grid's letters and how a walker moves over them are in
 * lib/town-walk.ts. The layout is this show's own and copies no game's maps.
 */
import { NEIGHBOURHOODS } from "./social/world";
import { HOUSE_SPOT, NEWSSTAND_SPOT, VILLA_SPOT, townSlug } from "./town-map";
import { seeded } from "./town-scene-plan";
import { WALKABLE, tileKey, type Tile, type WorldMap } from "./town-walk";

export const WORLD_COLS = 74;
export const WORLD_ROWS = 52;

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
/** Something that only stands there: an old house on the hill, a warehouse, a crane, a boat. */
export type WorldDecor = { kind: "home" | "shed" | "crane" | "boat" | "fountain" | "bandstand"; tx: number; ty: number; w: number; h: number };
export type WorldDistrict = { slug: string; name: string; x0: number; y0: number; x1: number; y1: number; spawn: Tile };
export type World = WorldMap & { buildings: WorldBuilding[]; decor: WorldDecor[]; districts: WorldDistrict[] };

/** The six blocks: [x0, y0, x1, y1] in tiles, and the ground its lanes are laid in. */
const BLOCKS: Record<string, { rect: [number, number, number, number]; lane: string }> = {
  "the-heights": { rect: [1, 1, 22, 19], lane: "p" },
  gardenside: { rect: [25, 1, 47, 19], lane: "p" },
  "old-town": { rect: [50, 1, 72, 19], lane: "c" },
  "neon-mile": { rect: [1, 22, 22, 37], lane: "r" },
  "the-front": { rect: [25, 22, 47, 37], lane: "p" },
  "the-docks": { rect: [50, 22, 72, 37], lane: "w" },
};
const SEA_FROM = 43;
const SAND_FROM = 40;

/**
 * The whole town. `villa`: Bot Island's villa stands on the Front while that show runs.
 */
export function buildWorld(opts: { villa?: boolean } = {}): World {
  const g: string[][] = Array.from({ length: WORLD_ROWS }, () => Array.from({ length: WORLD_COLS }, () => "g"));
  const set = (tx: number, ty: number, ch: string) => {
    if (tx >= 0 && ty >= 0 && tx < WORLD_COLS && ty < WORLD_ROWS) g[ty][tx] = ch;
  };
  const fill = (x0: number, y0: number, x1: number, y1: number, ch: string) => {
    for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) set(tx, ty, ch);
  };
  const buildings: WorldBuilding[] = [];
  const decor: WorldDecor[] = [];
  const districts: WorldDistrict[] = [];
  /** Tiles that must stay clear: doorsteps and where people stand. */
  const keep = new Set<number>();

  // The sea, the beach, the promenade, the two roads through town and the one across it.
  fill(0, SEA_FROM, WORLD_COLS - 1, WORLD_ROWS - 1, "~");
  fill(0, SAND_FROM, WORLD_COLS - 1, SEA_FROM - 1, "s");
  fill(1, 38, 72, 39, "p");
  fill(1, 20, 72, 21, "r");
  fill(23, 1, 24, 39, "r");
  fill(48, 1, 49, 39, "r");
  // The edge of the map: trees to the north, east and west.
  fill(0, 0, WORLD_COLS - 1, 0, "t");
  fill(0, 0, 0, 39, "t");
  fill(WORLD_COLS - 1, 0, WORLD_COLS - 1, 39, "t");

  const place = (b: Omit<WorldBuilding, "spots" | "inside" | "door"> & { door?: Tile; inside?: Tile[] }): WorldBuilding => {
    fill(b.tx, b.ty, b.tx + b.w - 1, b.ty + b.h - 1, "B");
    const door = b.door ?? { tx: b.tx + (b.w >= 4 ? 1 : 0), ty: b.ty + b.h };
    const y = door.ty;
    // Against the wall either side of the door first, then the row in front; the doorstep itself stays clear.
    const row = [door.tx + 1, door.tx - 1, door.tx + 2, door.tx + 3].filter((x) => x >= b.tx && x <= b.tx + Math.max(b.w, 4));
    const spots: Tile[] = [...row.map((tx) => ({ tx, ty: y })), ...[door.tx + 1, door.tx + 2, door.tx - 1].map((tx) => ({ tx, ty: y + 1 }))];
    const built: WorldBuilding = { ...b, door, spots, inside: b.inside ?? [] };
    buildings.push(built);
    return built;
  };

  /** A block's buildings in rows of four, each row's doors on a lane two tiles deep that runs out to the roads. */
  const rowsOf = (slug: string, ids: { id: string; kind: WorldBuilding["kind"] }[], firstRow: number, pitch = 6, perRow = 4) => {
    const { rect, lane } = BLOCKS[slug];
    const [x0, , x1] = rect;
    const rows = Math.ceil(ids.length / perRow);
    for (let r = 0; r < rows; r++) {
      const ty = firstRow + r * pitch;
      fill(x0, ty + 3, x1, ty + 4, lane);
      for (let i = 0; i < perRow; i++) {
        const item = ids[r * perRow + i];
        if (!item) continue;
        const tx = x0 + 1 + i * 5;
        if (item.kind === "newsstand") place({ key: `${NEWSSTAND_SPOT}:${slug}`, id: NEWSSTAND_SPOT, kind: "newsstand", slug, tx: tx + 1, ty: ty + 1, w: 2, h: 2, door: { tx: tx + 1, ty: ty + 3 } });
        else place({ key: item.id, id: item.id, kind: item.kind, slug, tx, ty, w: 4, h: 3 });
        // A lamp in the gap beside it.
        if (tx + 4 <= x1) set(tx + 4, ty + 2, "L");
      }
    }
  };
  const venuesOf = (slug: string) => NEIGHBOURHOODS.find((n) => townSlug(n) === slug)!.venues.map((id) => ({ id, kind: "venue" as const }));
  const stand = { id: NEWSSTAND_SPOT, kind: "newsstand" as const };

  // Old Town and Neon Mile: full blocks of fronts. The Docks: warehouses, with sheds between.
  rowsOf("old-town", [stand, ...venuesOf("old-town")], 2);
  rowsOf("neon-mile", [stand, ...venuesOf("neon-mile")], 22);
  rowsOf("the-docks", [stand, ...venuesOf("the-docks")], 22);
  for (const [tx, ty] of [[66, 28], [51, 34], [56, 34], [66, 34]] as const) {
    fill(tx, ty, tx + 3, ty + 2, "B");
    decor.push({ kind: "shed", tx, ty, w: 4, h: 3 });
  }
  fill(50, 37, 72, 37, "w");
  for (const [tx, ty] of [[61, 36], [62, 36], [71, 31], [70, 25]] as const) set(tx, ty, "k");
  // The docks' jetty, with a crane and a boat tied up.
  fill(60, SAND_FROM, 61, 48, "w");
  fill(50, SAND_FROM, 72, SAND_FROM, "w");
  decor.push({ kind: "crane", tx: 66, ty: 40, w: 2, h: 3 });
  fill(66, 41, 67, 42, "k");
  decor.push({ kind: "boat", tx: 63, ty: 45, w: 3, h: 2 });

  // Gardenside: the boating lake at the top of the park, the venues below it, flowers everywhere.
  for (let ty = 2; ty <= 8; ty++) for (let tx = 29; tx <= 43; tx++) if (((tx - 36) / 7.2) ** 2 + ((ty - 5) / 3.4) ** 2 <= 1) set(tx, ty, "l");
  const byLake = ["swan_pedalo", "ice_rink"];
  rowsOf("gardenside", [stand, ...venuesOf("gardenside").filter((v) => !byLake.includes(v.id))], 15);
  // The pedalo hut and the rink on the lake's south shore, a path along them, and a bandstand.
  fill(25, 13, 47, 14, "p");
  fill(33, 12, 46, 12, "p");
  place({ key: "swan_pedalo", id: "swan_pedalo", kind: "venue", slug: "gardenside", tx: 34, ty: 9, w: 4, h: 3, door: { tx: 35, ty: 12 } });
  place({ key: "ice_rink", id: "ice_rink", kind: "venue", slug: "gardenside", tx: 41, ty: 9, w: 4, h: 3, door: { tx: 42, ty: 12 } });
  fill(27, 10, 28, 11, "B");
  decor.push({ kind: "bandstand", tx: 27, ty: 10, w: 2, h: 2 });

  // The Heights: the show's house behind its fence at the top of the hill, the observatory, big old houses.
  fill(6, 1, 17, 7, "p");
  for (let ty = 1; ty <= 7; ty++) {
    set(6, ty, "h");
    set(17, ty, "h");
  }
  fill(6, 7, 17, 7, "h");
  set(11, 7, "G");
  set(12, 7, "G");
  fill(1, 8, 22, 9, "p");
  place({
    key: HOUSE_SPOT,
    id: HOUSE_SPOT,
    kind: "house",
    slug: "the-heights",
    tx: 8,
    ty: 2,
    w: 8,
    h: 4,
    door: { tx: 11, ty: 8 },
    inside: [10, 13, 9, 14, 8, 15, 11, 12].map((tx) => ({ tx, ty: 6 })),
  });
  const house = buildings[buildings.length - 1];
  house.spots = [...[13, 10, 14, 9, 15, 8].map((tx) => ({ tx, ty: 8 })), ...[13, 10, 14].map((tx) => ({ tx, ty: 9 }))];
  rowsOf("the-heights", [stand, { id: "stargazing_hill", kind: "venue" }], 13);
  for (const [tx, ty] of [[12, 13], [17, 13], [2, 2], [18, 2]] as const) {
    const w = ty === 2 ? 3 : 4;
    fill(tx, ty, tx + w - 1, ty + 2, "B");
    decor.push({ kind: "home", tx, ty, w, h: 3 });
  }

  // The Front: a square with a fountain, the bar and the surf school on it, a hut on the beach, the pier and its pavilion.
  const front: { id: string; kind: WorldBuilding["kind"] }[] = [stand, { id: "rooftop_bar", kind: "venue" }, { id: "surf_lesson", kind: "venue" }];
  rowsOf("the-front", front, 22);
  if (opts.villa) place({ key: VILLA_SPOT, id: VILLA_SPOT, kind: "villa", slug: "the-front", tx: 41, ty: 21 + 1, w: 6, h: 3, door: { tx: 43, ty: 25 } });
  fill(25, 29, 47, 37, "p");
  fill(35, 32, 36, 33, "F");
  decor.push({ kind: "fountain", tx: 35, ty: 32, w: 2, h: 2 });
  for (const [tx, ty] of [[31, 32], [40, 32], [31, 35], [40, 35]] as const) set(tx, ty, "b");
  for (const tx of [27, 33, 39, 45]) set(tx, 29, "L");
  place({ key: "night_beach", id: "night_beach", kind: "venue", slug: "the-front", tx: 28, ty: SAND_FROM, w: 3, h: 2, door: { tx: 29, ty: 42 } });
  fill(36, SAND_FROM, 37, 44, "w");
  fill(33, 44, 40, 50, "w");
  place({ key: "pier_at_night", id: "pier_at_night", kind: "venue", slug: "the-front", tx: 35, ty: 46, w: 4, h: 3, door: { tx: 36, ty: 49 } });

  // Doorsteps and standing spots stay clear, and only ground you can stand on counts as a spot.
  for (const b of buildings) {
    b.spots = b.spots.filter((s) => WALKABLE.includes(g[s.ty]?.[s.tx] ?? "~"));
    keep.add(tileKey(b.door.tx, b.door.ty));
    for (const s of [...b.spots, ...b.inside]) keep.add(tileKey(s.tx, s.ty));
  }

  // Trees and flowers on what grass is left: thick on the hill and in the park, a few elsewhere.
  for (const n of NEIGHBOURHOODS) {
    const slug = townSlug(n);
    const [x0, y0, x1, y1] = BLOCKS[slug].rect;
    const rnd = seeded(`world:green:${slug}`);
    const trees = slug === "the-heights" ? 0.2 : slug === "gardenside" ? 0.13 : slug === "the-docks" ? 0.02 : 0.06;
    const flowers = slug === "gardenside" ? 0.22 : slug === "the-heights" ? 0.08 : 0.03;
    for (let ty = y0; ty <= y1; ty++)
      for (let tx = x0; tx <= x1; tx++) {
        const roll = rnd();
        if (g[ty][tx] !== "g" || keep.has(tileKey(tx, ty))) continue;
        if (roll < trees) g[ty][tx] = "t";
        else if (roll < trees + flowers) g[ty][tx] = "f";
      }
    const news = buildings.find((b) => b.key === `${NEWSSTAND_SPOT}:${slug}`)!;
    // You arrive a step out from the newsstand, on the lane.
    districts.push({ slug, name: n.name, x0, y0, x1, y1, spawn: { tx: news.door.tx + 1, ty: news.door.ty + 1 } });
    keep.add(tileKey(news.door.tx + 1, news.door.ty + 1));
  }

  return { cols: WORLD_COLS, rows: WORLD_ROWS, grid: g.map((row) => row.join("")), buildings, decor, districts };
}
