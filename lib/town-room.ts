/**
 * The view of a room you walk into (lib/town-rooms.ts, the town-art lab's SPEC-F): the street's own view, with the
 * room's map in place of the town's and, standing on its spots, whoever the hour puts at that place (lib/town-now.ts
 * townWorld): a venue's people, or in the villa Bot Island's islanders, who are seen from outside on the street and
 * stood among in here. Everything else (the hour, the weather, the day's story, the paper) is the street's, so the
 * page draws a room with the same component as a street (app/town/TownStreet.tsx).
 */
import { BOT_ISLAND, botIslandOn } from "./bot-island-config";
import { buildRoom, type RoomId } from "./town-rooms";
import { HELLOS, townWorld, type TownFacts, type TownWorldView, type WorldFigure } from "./town-now";
import { townOn, type TownPhase } from "./town-map";
import { TILE, WALKABLE, tileAt, tileKey, type Tile } from "./town-walk";
import { tooClose } from "./town-world";

/** The room `id` at this hour, or null when its street or its place isn't there (the villa, outside Bot Island's run). */
export function townRoom(f: TownFacts, id: RoomId, phase: TownPhase): TownWorldView | null {
  const room = buildRoom(id);
  const street = townWorld(f, room.slug, phase, false);
  const place = street?.places.find((p) => p.slug === room.slug && p.id === room.venue);

  if (!street || !place) return null;
  const figures: WorldFigure[] = [];
  const free = (s: Tile) => WALKABLE.includes(tileAt(room, s.tx, s.ty)) && !(s.tx === room.mat.tx && s.ty === room.mat.ty) && !figures.some((o) => tooClose(o, s));

  /** The nearest floor a tile clear of everybody, from the middle of the room: for whoever finds every spot taken. */
  const spare = (): Tile | null => {
    const from = room.spots[0];
    const seen = new Set([tileKey(from.tx, from.ty)]);
    const queue = [from];

    while (queue.length) {
      const s = queue.shift()!;

      if (free(s)) return s;

      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const n = { tx: s.tx + dx, ty: s.ty + dy };

        if (seen.has(tileKey(n.tx, n.ty)) || !WALKABLE.includes(tileAt(room, n.tx, n.ty))) continue;
        seen.add(tileKey(n.tx, n.ty));
        queue.push(n);
      }
    }

    return null;
  };

  // Behind a gate (the villa), only whoever the street shows inside it: a show night's crowd at the gate stays there.
  const here = street.figures.filter((o) => o.slug === room.slug && o.place === room.venue && (!room.gated || o.inside));
  // Whoever keeps the place stands where the room has them work (behind the jazz bar's bar, at the dive bar's quiz desk).
  const keeper = room.staff && room.keeper ? here.find((o) => o.id === room.keeper) : undefined;

  for (const g of here) {
    const s = (g === keeper ? room.staff : null) ?? room.spots.find((o) => !figures.some((p) => p.tx === o.tx && p.ty === o.ty)) ?? spare();

    if (!s) continue;
    // In here nobody strolls: the room is small, and the spots are where people stand in it. Whoever the street shows
    // behind a gate (the villa's islanders) is in the room with you.
    figures.push({ ...g, greets: false, inside: false, stroll: undefined, tx: s.tx, ty: s.ty, x: (s.tx + 0.5) * TILE, y: (s.ty + 0.5) * TILE });
  }

  // Whoever keeps the place says hello as you come in; where nobody does, whoever is nearest the door, as on the street.
  const greeter = figures.find((o) => o.id === keeper?.id) ?? [...figures].sort((a, b) => Math.hypot(a.tx - room.mat.tx, a.ty - room.mat.ty) - Math.hypot(b.tx - room.mat.tx, b.ty - room.mat.ty))[0];
  const hello = greeter ? HELLOS[phase][greeter.id.length % HELLOS[phase].length] : null;

  if (greeter) {
    greeter.greets = true;
    greeter.bubble ??= hello;
  }

  return {
    ...street,
    name: place.name,
    event: null,
    map: {
      cols: room.cols,
      rows: room.rows,
      grid: room.grid,
      // The doorway is painted into the room's ground: everything else stands on the floor.
      decor: room.decor.filter((d) => d.kind !== "doorway"),
      districts: [{ slug: room.slug, name: street.name, x0: 0, y0: 0, x1: room.cols - 1, y1: room.rows - 1, spawn: room.mat }],
    },
    places: [],
    figures,
    spawn: room.mat,
    hello,
    room: { id, venue: room.venue, name: place.name, mat: room.mat, cabinet: room.cabinet },
  };
}

/**
 * The address of the villa's room while it has one: the town is on and Bot Island is running, the rule the town reads
 * the villa's people by (lib/town-now.ts townFacts). Null the rest of the year, when the address answers 404. For a
 * page outside the town that wants to send people in (the show's own page).
 */
export const villaRoomPath = (now: Date = new Date(), env: Record<string, string | undefined> = process.env): string | null =>
  townOn(env) && botIslandOn(env) && now >= BOT_ISLAND.starts && now < BOT_ISLAND.ends ? `/town/${buildRoom("villa").slug}/in/villa` : null;
