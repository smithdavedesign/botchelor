/**
 * The two rooms you walk into (the town-art lab's SPEC-F, roadmap step 5): the arcade and the late-night diner on Neon
 * Mile. Each is a small map of its own, in the street's own letters (lib/town-walk.ts) plus a floor and a wall, laid out
 * by hand here and baked into a ground picture of its own like the street's. Pure: no database, no clock.
 *
 * A room's page is drawn by the same street component (app/town/TownStreet.tsx) with the room's view: the people the
 * hour puts at that venue stand on its spots, the lit cabinet is a place you walk up to, and the mat is the way out.
 * The layouts are this show's own and copy no game's interiors.
 */
import type { WorldDecor } from "./town-world";
import type { Tile, WorldMap } from "./town-walk";

/** Inside: the floor (walkable) and the walls (solid). */
export const ROOM_FLOOR = "i";
export const ROOM_WALL = "W";

export type RoomId = "arcade" | "diner";
export type Room = WorldMap & {
  id: RoomId;
  /** The venue it is the inside of (lib/social/world.ts) and the street it's on. */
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
};

/**
 * Each room drawn as letters, a tile each, with what each letter stands for. A run of one letter (across, then down as
 * far as the same run repeats) is one thing of that size: "TT" is one counter two tiles wide.
 */
const PLANS: Record<RoomId, { venue: string; plan: readonly string[]; key: Record<string, string>; spots: readonly [number, number][] }> = {
  arcade: {
    venue: "retro_arcade",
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
};

export const ROOM_IDS = Object.keys(PLANS) as RoomId[];

/** The room a venue opens onto, if it has one. */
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
  const { venue, plan, key, spots } = PLANS[id];
  const rows = plan.length;
  const cols = plan[0].length;
  if (plan.some((r) => r.length !== cols)) throw new Error(`town rooms: ${id}'s plan isn't square`);

  // Every thing is solid ("d"), the mat is floor, and the floor and walls are themselves.
  const grid = plan.map((r) => [...r].map((c) => (c === ROOM_WALL ? ROOM_WALL : c === ROOM_FLOOR || c === "M" ? ROOM_FLOOR : "d")).join(""));
  const decor: WorldDecor[] = Object.entries(key).flatMap(([letter, kind]) => boxes(plan, letter).map((b) => ({ kind, ...b })));
  const find = (letter: string): Tile | null => {
    const ty = plan.findIndex((r) => r.includes(letter));
    return ty < 0 ? null : { tx: plan[ty].indexOf(letter), ty };
  };
  const mat = find("M")!;
  const lit = find("H");

  return {
    id,
    venue,
    slug: "neon-mile",
    cols,
    rows,
    grid,
    decor,
    mat,
    cabinet: lit ? { ...lit, front: { tx: lit.tx, ty: lit.ty + 1 } } : null,
    spots: spots.map(([tx, ty]) => ({ tx, ty })),
  };
}
