import { describe, expect, it } from "vitest";
import { ROOM_FIELD, ROOM_FLOOR, ROOM_IDS, buildRoom, roomOfVenue } from "@/lib/town-rooms";
import { WALKABLE, findPath, tileAt, tileKey } from "@/lib/town-walk";

const walkable = (c: string) => WALKABLE.includes(c);
const reachable = (room: ReturnType<typeof buildRoom>) => {
  const seen = new Set<number>([tileKey(room.mat.tx, room.mat.ty)]);
  const queue = [room.mat];
  while (queue.length) {
    const t = queue.shift()!;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const n = { tx: t.tx + dx, ty: t.ty + dy };
      if (!walkable(tileAt(room, n.tx, n.ty)) || seen.has(tileKey(n.tx, n.ty))) continue;
      seen.add(tileKey(n.tx, n.ty));
      queue.push(n);
    }
  }
  return seen;
};

describe("the rooms you walk into (lib/town-rooms.ts)", () => {
  it.each(ROOM_IDS)("%s: every spot, and the cabinet's front, can be walked to from the mat, and the mat is by the door", (id) => {
    const room = buildRoom(id);
    const open = reachable(room);
    for (const s of room.spots) expect(open.has(tileKey(s.tx, s.ty)), `${id} spot ${s.tx},${s.ty}`).toBe(true);
    if (room.cabinet) expect(open.has(tileKey(room.cabinet.front.tx, room.cabinet.front.ty))).toBe(true);
    expect(room.decor.find((d) => d.kind === "doorway")).toMatchObject({ tx: room.mat.tx, ty: room.mat.ty + 1 });
  });

  it.each(ROOM_IDS)("%s: nobody stands on a wall, a thing or another's spot, and the walls close it in", (id) => {
    const room = buildRoom(id);
    expect(new Set(room.spots.map((s) => tileKey(s.tx, s.ty))).size).toBe(room.spots.length);
    expect(room.spots.some((s) => s.tx === room.mat.tx && s.ty === room.mat.ty)).toBe(false);
    for (let tx = 0; tx < room.cols; tx++) expect(tileAt(room, tx, 0)).not.toBe(ROOM_FLOOR);
    for (let ty = 0; ty < room.rows; ty++) expect([tileAt(room, 0, ty), tileAt(room, room.cols - 1, ty)]).not.toContain(ROOM_FLOOR);
  });

  it("draws a run of one letter as one thing of that size, and only the arcade has the lit cabinet", () => {
    const arcade = buildRoom("arcade");
    // Where things stand in the plan, before the room is moved to the middle of its field.
    const { tx: ox, ty: oy } = arcade.inner;
    expect(arcade.decor.filter((d) => d.kind === "in.prizes")).toEqual([{ kind: "in.prizes", tx: ox + 1, ty: oy + 5, w: 2, h: 1 }]);
    expect(arcade.decor.filter((d) => d.kind.startsWith("in.cabinets")).map((d) => [d.kind, d.tx - ox, d.w])).toEqual([["in.cabinets", 1, 4], ["in.cabinets.1", 8, 4]]);
    expect(arcade.cabinet).toEqual({ tx: ox + 6, ty: oy + 2, front: { tx: ox + 6, ty: oy + 3 } });
    const diner = buildRoom("diner");
    expect(diner.decor.filter((d) => d.kind === "in.booth").map((d) => [d.w, d.h])).toEqual([
      [2, 2],
      [2, 2],
    ]);
    expect(diner.cabinet).toBeNull();
  });

  it("knows which venues open onto a room", () => {
    expect(roomOfVenue("retro_arcade")).toBe("arcade");
    expect(roomOfVenue("late_night_diner")).toBe("diner");
    expect(roomOfVenue("karaoke_booth")).toBeNull();
  });

  it("is walked by the street's own pathfinding", () => {
    const room = buildRoom("arcade");
    expect(findPath(room, new Set(), room.mat, room.cabinet!.front)?.at(-1)).toEqual(room.cabinet!.front);
  });

  it.each(ROOM_IDS)("%s: stands in the middle of a field bigger than any window, dark all round", (id) => {
    const room = buildRoom(id);
    expect([room.cols, room.rows]).toEqual([ROOM_FIELD.cols, ROOM_FIELD.rows]);
    expect(room.grid).toHaveLength(room.rows);
    for (const row of room.grid) expect(row).toHaveLength(room.cols);
    const { tx, ty, cols, rows } = room.inner;
    expect(Math.abs(tx - (room.cols - tx - cols))).toBeLessThanOrEqual(1);
    expect(Math.abs(ty - (room.rows - ty - rows))).toBeLessThanOrEqual(1);
    // Outside the room's own walls there is nothing to walk on.
    for (let y = 0; y < room.rows; y++)
      for (let x = 0; x < room.cols; x++) if (x < tx || x >= tx + cols || y < ty || y >= ty + rows) expect(room.grid[y][x]).toBe("W");
  });
});
