import { describe, expect, it } from "vitest";
import { TOWN_SPOTS } from "@/lib/town";
import { townRoom, villaRoomPath } from "@/lib/town-room";
import { townWorld, type TownFacts } from "@/lib/town-now";
import { VILLA_SPOT } from "@/lib/town-map";
import { ROOM_FIELD, ROOM_FLOOR, ROOM_IDS, buildRoom, roomOfVenue } from "@/lib/town-rooms";
import { WALKABLE, findPath, tileAt, tileKey, viewScale } from "@/lib/town-walk";
import { tooClose } from "@/lib/town-world";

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

  it("knows which places open onto a room, and which street each room is on", () => {
    expect(roomOfVenue("retro_arcade")).toBe("arcade");
    expect(roomOfVenue("late_night_diner")).toBe("diner");
    expect(roomOfVenue(VILLA_SPOT)).toBe("villa");
    expect(roomOfVenue("karaoke_booth")).toBeNull();
    expect(ROOM_IDS.map((id) => [id, buildRoom(id).slug])).toEqual([
      ["arcade", "neon-mile"],
      ["diner", "neon-mile"],
      ["villa", "the-front"],
    ]);
  });

  it("the villa has a place to stand for eight islanders, whoever walks in later and one over, none of them two abreast in the doorway", () => {
    const villa = buildRoom("villa");
    const { tx: ox, ty: oy } = villa.inner;
    expect(villa.spots.length).toBeGreaterThanOrEqual(10);
    expect(villa.cabinet).toBeNull();
    // Nobody is stood where they'd be too close to somebody else (lib/town-world.ts tooClose), or straight above the mat.

    for (const [i, a] of villa.spots.entries()) for (const b of villa.spots.slice(i + 1)) expect(tooClose(a, b), `${a.tx - ox},${a.ty - oy} and ${b.tx - ox},${b.ty - oy}`).toBe(false);
    expect(villa.spots.some((s) => s.tx === villa.mat.tx && s.ty === villa.mat.ty - 1)).toBe(false);
    expect(villa.decor.map((d) => d.kind).sort()).toEqual(["doorway", "in.bar", "in.case", "in.daybed", "in.palm", "in.palm", "in.sofa", "in.stool", "in.stool", "in.table"]);
    expect(villa.decor.find((d) => d.kind === "in.daybed")).toMatchObject({ w: 2, h: 2 });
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

  it("zooms in on a room until it nearly fills a desk's window, and never draws a phone's smaller", () => {
    const fit = { cols: 13, rows: 9 };
    // 1440 by 900 shows the street three device pixels to an art pixel; the arcade, four.
    expect(viewScale(1440, 900, 1, true) * 3).toBe(3);
    expect(viewScale(1440, 900, 1, true, fit) * 3).toBe(4);
    expect(viewScale(390, 844, 3, false, fit)).toBe(viewScale(390, 844, 3, false));
  });
});

/** Bot Island's eight, as the season casts them: the crowd's characters, not the house's. */
const ISLANDERS = Array.from({ length: 8 }, (_, n) => ({ id: `islander-${n}`, name: `Islander ${n} Test`, portrait: null, hue: 40 * n }));

/** A quiet evening: every cast member at their hours, nothing else going on (as tests/town.test.ts's). With `villa`, Bot Island is on. */
const facts = (villa: TownFacts["villa"] = null): TownFacts => ({
  now: "2026-11-10T19:30:00.000Z",
  cast: Object.keys(TOWN_SPOTS).map((id) => ({ id, name: `${id.replace("house-", "")} Test`, portrait: null, hue: 200 })),
  onSeason: [],
  lead: null,
  villa,
  dates: [],
  history: {},
  stories: [],
  paper_day: null,
  apart: [],
  race: [],
  night: null,
  residents: [],
  overheard: null,
  weather: "clear",
  event: null,
});

describe("a room's view (lib/town-room.ts)", () => {
  it.each(ROOM_IDS)("%s: has whoever the street has at its place, on its spots, and you on the mat", (id) => {
    for (const phase of ["morning", "afternoon", "evening", "late"] as const) {
      const room = buildRoom(id);
      const f = facts(id === "villa" ? ISLANDERS : null);
      const v = townRoom(f, id, phase)!;
      // The street as the hour has it, with nobody stepped over to the newsstand to meet you: you come into a room by its door.
      const street = townWorld(f, room.slug, phase, false)!;
      expect(v.room).toMatchObject({ id, venue: room.venue, mat: room.mat });
      expect([v.map.cols, v.map.rows, v.places, v.spawn, v.event]).toEqual([ROOM_FIELD.cols, ROOM_FIELD.rows, [], room.mat, null]);
      expect(v.map.decor.some((d) => d.kind === "doorway")).toBe(false);
      const here = street.figures.filter((g) => g.slug === room.slug && g.place === room.venue && (!room.gated || g.inside)).map((g) => g.id);
      expect(v.figures.map((g) => g.id)).toEqual(here);
      for (const g of v.figures) {
        expect(g.inside).toBe(false);
        expect(WALKABLE).toContain(tileAt(v.map, g.tx, g.ty));
        expect([g.tx, g.ty]).not.toEqual([room.mat.tx, room.mat.ty]);
        expect(g.stroll).toBeUndefined();
        expect([g.x, g.y]).toEqual([(g.tx + 0.5) * 48, (g.ty + 0.5) * 48]);
      }
      // One of them says hello, the nearest the door.
      expect(v.figures.filter((g) => g.greets).length).toBe(v.figures.length ? 1 : 0);
    }
  });

  it("the villa is a room only while Bot Island runs: all eight islanders stand in it, each on a spot of their own, and it is nowhere once the show is over", () => {
    const villa = buildRoom("villa");

    for (const p of ["morning", "afternoon", "evening", "late"] as const) {
      const v = townRoom(facts(ISLANDERS), "villa", p)!;
      expect(v.figures.map((g) => g.id).sort()).toEqual(ISLANDERS.map((i) => i.id).sort());
      expect(new Set(v.figures.map((g) => tileKey(g.tx, g.ty))).size).toBe(8);

      for (const g of v.figures) expect(villa.spots.some((s) => s.tx === g.tx && s.ty === g.ty)).toBe(true);
      expect(v.room).toMatchObject({ id: "villa", venue: VILLA_SPOT, name: "The villa", cabinet: null });
      expect(v.map.districts[0]).toMatchObject({ slug: "the-front" });
    }

    expect(townRoom(facts(), "villa", "evening")).toBeNull();
    // A ninth walks in (the bombshell) and a tenth: each still gets a place of their own.
    const more = [...ISLANDERS, { id: "bombshell", name: "Bombshell Test", portrait: null, hue: 300 }, { id: "tenth", name: "Tenth Test", portrait: null, hue: 10 }];
    const full = townRoom(facts(more), "villa", "afternoon")!;
    expect(full.figures).toHaveLength(10);
    expect(new Set(full.figures.map((g) => tileKey(g.tx, g.ty))).size).toBe(10);
  });

  it("on a recoupling night the town gathers at the villa's gate and stays there: only the islanders are in the room", () => {
    // Saturday 9 January 2027, an hour before the recoupling: everybody who is out has turned out for it.
    const at = new Date("2027-01-09T19:00:00.000Z");
    const night: TownFacts["night"] = { kind: "recoupling", show: "bot-island", at: new Date(at.getTime() + 60 * 60 * 1000).toISOString(), slug: "the-front", place: VILLA_SPOT, vote_href: null, result: null };
    const f = { ...facts(ISLANDERS), now: at.toISOString(), night };
    const street = townWorld(f, "the-front", "evening", false)!;
    const atGate = street.figures.filter((g) => g.slug === "the-front" && g.place === VILLA_SPOT);
    expect(atGate.some((g) => g.kind === "local")).toBe(true);
    expect(atGate.length).toBeGreaterThan(8);
    const v = townRoom(f, "villa", "evening")!;
    expect(v.figures.map((g) => g.id).sort()).toEqual(ISLANDERS.map((i) => i.id).sort());
    expect(v.figures.some((g) => g.kind === "local")).toBe(false);
  });

  it("the villa's room has an address only while the town is on and Bot Island is running", () => {
    const on = { BOT_ISLAND: "1" };
    expect(villaRoomPath(new Date("2027-01-03T00:00:00Z"), on)).toBe("/town/the-front/in/villa");
    expect(villaRoomPath(new Date("2027-01-30T23:59:59Z"), on)).toBe("/town/the-front/in/villa");
    expect(villaRoomPath(new Date("2027-01-02T23:59:59Z"), on)).toBeNull();
    expect(villaRoomPath(new Date("2027-01-31T00:00:00Z"), on)).toBeNull();
    expect(villaRoomPath(new Date("2027-01-10T12:00:00Z"), {})).toBeNull();
    expect(villaRoomPath(new Date("2027-01-10T12:00:00Z"), { ...on, TOWN: "0" })).toBeNull();
  });

  it("finds the arcade's keeper in it at every hour, even when the street would send him to meet you at the newsstand", () => {
    for (const p of ["morning", "afternoon", "evening", "late"] as const) {
      expect(townRoom(facts(), "arcade", p)!.figures.map((g) => g.id)).toContain("house-wally");
    }
    expect(townWorld(facts(), "neon-mile", "morning")!.figures.find((g) => g.id === "house-wally")?.place).toBe("newsstand:neon-mile");
  });
});
