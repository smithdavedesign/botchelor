/**
 * The rooms you walk into (the town-art lab's SPEC-F, roadmap step 5): the arcade, the late-night diner and the dive
 * bar on Neon Mile, the jazz bar under Old Town, and Bot Island's villa at the end of the Front while that show runs. Each is a
 * small map of its own, in the street's own letters (lib/town-walk.ts) plus a floor and a wall, laid out by hand here
 * and baked into a ground picture of its own like the street's. Pure: no database, no clock.
 *
 * A room's page is drawn by the same street component (app/town/TownStreet.tsx) with the room's view: the people the
 * hour puts at that place stand on its spots, the lit cabinet is a place you walk up to, and the mat is the way out.
 * The layouts are this show's own and copy no game's interiors and no other show's set.
 */
import type { WorldDecor } from "./town-world";
import type { Tile, WorldMap } from "./town-walk";

/** Inside: the floor (walkable) and the walls (solid). */
export const ROOM_FLOOR = "i";
export const ROOM_WALL = "W";

export type RoomId = "arcade" | "diner" | "dive" | "jazz" | "villa";
export type Room = WorldMap & {
  id: RoomId;
  /** The room itself, its walls included, inside the map: the rest of the map is the dark outside. */
  inner: { tx: number; ty: number; cols: number; rows: number };
  /** The place it is the inside of (a venue of lib/social/world.ts, or the villa: lib/town-map.ts VILLA_SPOT) and the street it's on. */
  venue: string;
  slug: string;
  /** Everything standing on the floor, by the name of its picture (docs/town-art.md). */
  decor: WorldDecor[];
  /** The tile inside the door: standing on it takes you back out. */
  mat: Tile;
  /** The lit cabinet, and the floor in front of it where you stand to play. Null in a room without one. */
  cabinet: { tx: number; ty: number; front: Tile } | null;
  /** Where the people the hour puts at this venue stand, in the order they are filled. */
  spots: Tile[];
  /** Where whoever keeps the place stands (the jazz bar's Pilar, behind her bar). Null where nobody does. */
  staff: Tile | null;
  /**
   * Who keeps it, by the id the town knows them by (lib/town-map.ts TOWN_LOCALS, lib/town.ts for the house's cast):
   * the only one who stands on `staff`, at the hours the town has them here. Null where nobody does.
   */
  keeper: string | null;
  /**
   * The street shows this place's own people behind a gate (the villa's islanders): only they are in the room, and
   * whoever the town has stood outside it (a show night's crowd) stays outside.
   */
  gated: boolean;
};

/**
 * Each room drawn as letters, a tile each, with what each letter stands for. A run of one letter (across, then down as
 * far as the same run repeats) is one thing of that size: "TT" is one counter two tiles wide.
 */
const PLANS: Record<RoomId, { venue: string; slug: string; gated?: true; plan: readonly string[]; key: Record<string, string>; spots: readonly [number, number][]; staff?: readonly [number, number]; keeper?: string }> = {
  arcade: {
    venue: "retro_arcade",
    slug: "neon-mile",
    plan: [
      "WWWWWWWWWWWWW", //
      "WWWWWWWWWWWWW",
      "WkkkkiHijjjjW",
      "WiiiiiiiiiiiW",
      "WiiiiiiiiiiiW",
      "WTTiiiiiiiCiW",
      "WiiiiiiiiiiiW",
      "WiiiiiMiiiiiW",
      "WWWWWWDWWWWWW",
    ],
    key: { k: "in.cabinets", j: "in.cabinets.1", H: "in.cabinet", T: "in.prizes", C: "in.changer", D: "doorway" },
    spots: [
      [2, 6],
      [10, 4],
      [3, 4],
      [9, 6],
      [8, 3],
    ],
  },
  diner: {
    venue: "late_night_diner",
    slug: "neon-mile",
    plan: [
      "WWWWWWWWWWW", //
      "WWWWWWWWWWW",
      "WSiiiiiibbW",
      "WKKKKKiibbW",
      "WqiqiqiiiiW",
      "WiiiiiiibbW",
      "WJiiiiiibbW",
      "WiiiiMiiiiW",
      "WWWWWDWWWWW",
    ],
    key: { S: "in.hatch", K: "in.counter", q: "in.stool", b: "in.booth", J: "in.jukebox", D: "doorway" },
    spots: [
      [7, 2],
      [7, 5],
      [2, 5],
      [6, 4],
      [4, 6],
    ],
  },
  // The dive bar, inside the old barrel at the end of Neon Mile, on trivia night: the bar along the wall with its
  // stools and nobody serving, the quiz desk with room behind it for whoever runs the quiz, a pool table under its
  // lamp, three high tables with a team's pints and answer sheet on each, and the jukebox. Eight places to stand: the
  // town sends it four people at its busiest.
  dive: {
    venue: "dive_bar",
    slug: "neon-mile",
    plan: [
      "WWWWWWWWWWWWWW", //
      "WWWWWWWWWWWWWW",
      "WVVVVViiiiiiiW",
      "WqiqiqiiiQQiiW",
      "WiiiiiiiiiiiiW",
      "WiiiiihiiiihiW",
      "WiPPPiiiiiiiiW",
      "WiPPPiiihiiiJW",
      "WiiiiiiMiiiiiW",
      "WWWWWWWDWWWWWW",
    ],
    key: { V: "in.divebar", q: "in.stool", Q: "in.quizdesk", h: "in.hightop", P: "in.pool", J: "in.jukebox", D: "doorway" },
    // The floor straight in front of the quiz desk is nobody's place: it is where you stand to talk to whoever runs it.
    spots: [
      [2, 3],
      [5, 5],
      [7, 5],
      [12, 5],
      [1, 6],
      [9, 7],
      [11, 7],
      [7, 2],
    ],
    staff: [10, 2],
    keeper: "house-orin",
  },
  // The jazz bar, down the steps under Old Town: the bar with room behind it for whoever keeps it, its stools, the
  // little stage set for a band that isn't on yet (a piano, a microphone, a double bass, a saxophone), and four round
  // tables with a candle on each. Nine places to stand: the town sends it four or five people at its busiest.
  jazz: {
    venue: "jazz_bar",
    slug: "old-town",
    plan: [
      "WWWWWWWWWWWWWWW", //
      "WWWWWWWWWWWWWWW",
      "WiiiiiiiEEEEEEW",
      "WGGGGiiiEEEEEEW",
      "WiqiqiiiiiiiiiW",
      "WiiiiiiiiiriiiW",
      "WiiriiiiiiiiiiW",
      "WiiiiriiiiiriiW",
      "WiiiiiiMiiiiiiW",
      "WWWWWWWDWWWWWWW",
    ],
    key: { G: "in.jazzbar", q: "in.stool", E: "in.stage", r: "in.round", D: "doorway" },
    // The floor straight in front of whoever is behind the bar is nobody's place: it is where you stand to talk to them.
    spots: [
      [5, 4],
      [9, 5],
      [11, 5],
      [4, 6],
      [7, 3],
      [12, 7],
      [2, 6],
      [8, 7],
      [1, 4],
    ],
    staff: [3, 2],
    keeper: "local-pilar",
  },
  // The villa's one big room: the breakfast bar and its stools, the sofa everybody ends up on with the low table in
  // front of it, the daybed somebody is always asleep on, two palms, and a suitcase nobody has unpacked. Ten places to
  // stand: eight islanders, whoever walks in later, and one over.
  villa: {
    venue: "the_villa",
    slug: "the-front",
    gated: true,
    plan: [
      "WWWWWWWWWWWWWWW", //
      "WWWWWWWWWWWWWWW",
      "WBBBBiiiiiiPYYW",
      "WiqiqiiiiiiiYYW",
      "WiiiiiiiiiiiiiW",
      "WPiiiSSSSiiiiiW",
      "WiiiiittiiiiiiW",
      "WiiiiiiiiiiiiiW",
      "WiiiiiiMiciiiiW",
      "WWWWWWWDWWWWWWW",
    ],
    key: { B: "in.bar", q: "in.stool", P: "in.palm", Y: "in.daybed", S: "in.sofa", t: "in.table", c: "in.case", D: "doorway" },
    spots: [
      [6, 3],
      [9, 6],
      [3, 4],
      [10, 3],
      [4, 6],
      [11, 5],
      [2, 7],
      [12, 7],
      [8, 4],
      [5, 8],
    ],
  },
};

export const ROOM_IDS = Object.keys(PLANS) as RoomId[];

/**
 * What the page needs of the room it is drawing (lib/town-room.ts townRoom): which room, the place it is the inside of
 * and its name, the mat that takes you back out, and the cabinet.
 */
export type TownRoomView = { id: RoomId; venue: string; name: string; mat: Tile; cabinet: Room["cabinet"] };

/**
 * The map a room stands in the middle of, in tiles: wider and taller than any window shows (lib/town-walk.ts
 * viewScale shows at most about 36 tiles across, on a very wide screen, and 29 down, on a tall phone), so the camera
 * follows you around a room as it does along a street, and what lies past the walls is the dark.
 */
export const ROOM_FIELD = { cols: 40, rows: 32 } as const;

/** A room's own size in tiles, its walls included: the page zooms in until it fills the window (lib/town-walk.ts viewScale). */
export const roomSize = (id: RoomId): { cols: number; rows: number } => ({ cols: PLANS[id].plan[0].length, rows: PLANS[id].plan.length });

/** The room a place opens onto, if it has one: a venue's id, or the villa's (lib/town-map.ts VILLA_SPOT). */
export const roomOfVenue = (venue: string): RoomId | null => ROOM_IDS.find((id) => PLANS[id].venue === venue) ?? null;

/** The runs of one letter in a plan, as boxes: across first, then down while the same run repeats under it. */
function boxes(plan: readonly string[], letter: string): { tx: number; ty: number; w: number; h: number }[] {
  const seen = new Set<number>();
  const out: { tx: number; ty: number; w: number; h: number }[] = [];
  for (let ty = 0; ty < plan.length; ty++) {
    for (let tx = 0; tx < plan[ty].length; tx++) {
      if (plan[ty][tx] !== letter || seen.has(ty * 1000 + tx)) continue;
      let w = 1;
      while (plan[ty][tx + w] === letter && !seen.has(ty * 1000 + tx + w)) w++;
      let h = 1;
      while (ty + h < plan.length && plan[ty + h].slice(tx, tx + w) === letter.repeat(w)) h++;
      for (let y = ty; y < ty + h; y++) for (let x = tx; x < tx + w; x++) seen.add(y * 1000 + x);
      out.push({ tx, ty, w, h });
    }
  }
  return out;
}

export function buildRoom(id: RoomId): Room {
  const { venue, slug, gated, plan, key, spots, staff, keeper } = PLANS[id];
  const rows = plan.length;
  const cols = plan[0].length;
  if (plan.some((r) => r.length !== cols)) throw new Error(`town rooms: ${id}'s plan isn't square`);

  // The room in the middle of its field, everything in it moved over by as much.
  const ox = Math.floor((ROOM_FIELD.cols - cols) / 2);
  const oy = Math.floor((ROOM_FIELD.rows - rows) / 2);
  // Every thing is solid ("d"), the mat is floor, the floor and walls are themselves, and the outside is wall.
  const inside = plan.map((r) => [...r].map((c) => (c === ROOM_WALL ? ROOM_WALL : c === ROOM_FLOOR || c === "M" ? ROOM_FLOOR : "d")).join(""));
  const grid = Array.from({ length: ROOM_FIELD.rows }, (_, ty) => {
    const row = inside[ty - oy];
    return row ? ROOM_WALL.repeat(ox) + row + ROOM_WALL.repeat(ROOM_FIELD.cols - ox - cols) : ROOM_WALL.repeat(ROOM_FIELD.cols);
  });
  const decor: WorldDecor[] = Object.entries(key).flatMap(([letter, kind]) => boxes(plan, letter).map((b) => ({ kind, ...b, tx: b.tx + ox, ty: b.ty + oy })));
  const find = (letter: string): Tile | null => {
    const ty = plan.findIndex((r) => r.includes(letter));
    return ty < 0 ? null : { tx: plan[ty].indexOf(letter) + ox, ty: ty + oy };
  };
  const mat = find("M")!;
  const lit = find("H");

  return {
    id,
    venue,
    slug,
    inner: { tx: ox, ty: oy, cols, rows },
    cols: ROOM_FIELD.cols,
    rows: ROOM_FIELD.rows,
    grid,
    decor,
    mat,
    cabinet: lit ? { ...lit, front: { tx: lit.tx, ty: lit.ty + 1 } } : null,
    spots: spots.map(([tx, ty]) => ({ tx: tx + ox, ty: ty + oy })),
    staff: staff ? { tx: staff[0] + ox, ty: staff[1] + oy } : null,
    keeper: keeper ?? null,
    gated: gated ?? false,
  };
}
