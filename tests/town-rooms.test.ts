import { describe, expect, it } from "vitest";
import { TOWN_SPOTS } from "@/lib/town";
import { townRoom, villaRoomPath } from "@/lib/town-room";
import { townWorld, type TownFacts } from "@/lib/town-now";
import { VILLA_SPOT } from "@/lib/town-map";
import { ROOM_FIELD, ROOM_FLOOR, ROOM_IDS, buildRoom, roomOfVenue } from "@/lib/town-rooms";
import { TALK_REACH, WALKABLE, findPath, tileAt, tileKey, viewScale } from "@/lib/town-walk";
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
    expect(roomOfVenue("dive_bar")).toBe("dive");
    expect(roomOfVenue("jazz_bar")).toBe("jazz");
    expect(roomOfVenue(VILLA_SPOT)).toBe("villa");
    expect(roomOfVenue("karaoke_booth")).toBeNull();
    expect(ROOM_IDS.map((id) => [id, buildRoom(id).slug])).toEqual([
      ["arcade", "neon-mile"],
      ["diner", "neon-mile"],
      ["dive", "neon-mile"],
      ["jazz", "old-town"],
      ["villa", "the-front"],
    ]);
  });

  it("the jazz bar has a bar a tile out from the wall with a place behind it for whoever keeps it, a stage in the corner, four tables and nine places to stand", () => {
    const jazz = buildRoom("jazz");
    const { tx: ox, ty: oy } = jazz.inner;
    expect(jazz.spots).toHaveLength(9);
    expect([jazz.cabinet, jazz.gated]).toEqual([null, false]);

    for (const [i, a] of jazz.spots.entries()) for (const b of jazz.spots.slice(i + 1)) expect(tooClose(a, b), `${a.tx - ox},${a.ty - oy} and ${b.tx - ox},${b.ty - oy}`).toBe(false);
    expect(jazz.spots.some((s) => s.tx === jazz.mat.tx && s.ty === jazz.mat.ty - 1)).toBe(false);
    expect(jazz.decor.map((d) => d.kind).sort()).toEqual(["doorway", "in.jazzbar", "in.round", "in.round", "in.round", "in.round", "in.stage", "in.stool", "in.stool"]);
    expect(jazz.decor.find((d) => d.kind === "in.stage")).toMatchObject({ tx: ox + 8, ty: oy + 2, w: 6, h: 2 });
    const bar = jazz.decor.find((d) => d.kind === "in.jazzbar")!;
    expect(bar).toMatchObject({ tx: ox + 1, ty: oy + 3, w: 4, h: 1 });
    // Whoever keeps it stands straight behind the bar, on floor that can be walked to, apart from everybody's places.
    const staff = jazz.staff!;
    expect([staff.ty, staff.tx >= bar.tx && staff.tx < bar.tx + bar.w]).toEqual([bar.ty - 1, true]);
    expect(walkable(tileAt(jazz, staff.tx, staff.ty))).toBe(true);
    expect(reachable(jazz).has(tileKey(staff.tx, staff.ty))).toBe(true);
    expect(jazz.spots.some((s) => tooClose(s, staff))).toBe(false);
    // The floor in front of them, across the bar, is kept free: from there you are near enough to talk (lib/town-walk.ts).
    const front = { tx: staff.tx, ty: staff.ty + 2 };
    expect(walkable(tileAt(jazz, front.tx, front.ty))).toBe(true);
    expect(jazz.spots.some((s) => s.tx === front.tx && s.ty === front.ty)).toBe(false);
    expect(Math.hypot(front.tx - staff.tx, front.ty - staff.ty)).toBeLessThanOrEqual(TALK_REACH);
    // Nobody stands in the row under the stage: the piano, the bass and the saxophone are what you came down to see.
    expect(jazz.spots.filter((s) => s.ty === oy + 4 && s.tx >= ox + 8)).toEqual([]);
    // Two rooms have somebody working in them, each named: a place to stand and who stands on it go together.
    expect(ROOM_IDS.filter((id) => buildRoom(id).staff)).toEqual(["dive", "jazz"]);
    expect(ROOM_IDS.map((id) => buildRoom(id).keeper)).toEqual([null, null, "house-orin", "local-pilar", null]);
  });

  it("the dive bar has its bar against the wall, a quiz desk a tile out from it with a place behind for whoever runs the quiz, a pool table, three high tables, the jukebox and eight places to stand", () => {
    const dive = buildRoom("dive");
    const { tx: ox, ty: oy } = dive.inner;
    expect(dive.spots).toHaveLength(8);
    expect([dive.cabinet, dive.gated, dive.keeper]).toEqual([null, false, "house-orin"]);

    for (const [i, a] of dive.spots.entries()) for (const b of dive.spots.slice(i + 1)) expect(tooClose(a, b), `${a.tx - ox},${a.ty - oy} and ${b.tx - ox},${b.ty - oy}`).toBe(false);
    expect(dive.spots.some((s) => s.tx === dive.mat.tx && s.ty === dive.mat.ty - 1)).toBe(false);
    expect(dive.decor.map((d) => d.kind).sort()).toEqual(["doorway", "in.divebar", "in.hightop", "in.hightop", "in.hightop", "in.jukebox", "in.pool", "in.quizdesk", "in.stool", "in.stool", "in.stool"]);
    // The bar is against the back wall (nobody serves: the town has nobody who does), and the pool table is one thing.
    expect(dive.decor.find((d) => d.kind === "in.divebar")).toMatchObject({ tx: ox + 1, ty: oy + 2, w: 5, h: 1 });
    expect(dive.decor.find((d) => d.kind === "in.pool")).toMatchObject({ w: 3, h: 2 });
    const desk = dive.decor.find((d) => d.kind === "in.quizdesk")!;
    expect([desk.w, desk.h]).toEqual([2, 1]);
    // Whoever runs the quiz stands straight behind the desk, on floor you can walk round to.
    const staff = dive.staff!;
    expect([staff.ty, staff.tx >= desk.tx && staff.tx < desk.tx + desk.w]).toEqual([desk.ty - 1, true]);
    expect(walkable(tileAt(dive, staff.tx, staff.ty))).toBe(true);
    expect(reachable(dive).has(tileKey(staff.tx, staff.ty))).toBe(true);
    expect(dive.spots.some((s) => tooClose(s, staff))).toBe(false);
    // You talk to them across the desk: the floor in front of it is free, within reach, and nobody's spot is nearer to it than they are.
    const front = { tx: staff.tx, ty: staff.ty + 2 };
    const across = Math.hypot(front.tx - staff.tx, front.ty - staff.ty);
    expect(walkable(tileAt(dive, front.tx, front.ty))).toBe(true);
    expect(across).toBeLessThanOrEqual(TALK_REACH);

    for (const s of dive.spots) expect(Math.hypot(front.tx - s.tx, front.ty - s.ty), `${s.tx - ox},${s.ty - oy}`).toBeGreaterThan(across);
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

  it("the jazz bar is Old Town's: in the evening and late Pilar is behind her bar, and everybody else is on a place of their own in front of it", () => {
    const jazz = buildRoom("jazz");

    for (const p of ["evening", "late"] as const) {
      const v = townRoom(facts(), "jazz", p)!;
      expect(v.room).toMatchObject({ id: "jazz", venue: "jazz_bar", cabinet: null });
      expect(v.room!.name).toMatch(/jazz bar/i);
      expect(v.map.districts[0]).toMatchObject({ slug: "old-town" });
      const pilar = v.figures.find((g) => g.id === "local-pilar")!;
      expect([pilar.kind, pilar.tx, pilar.ty]).toEqual(["local", jazz.staff!.tx, jazz.staff!.ty]);
      // She keeps the place, so she is the one who says hello, in her own words, though others stand nearer the door.
      expect(v.figures.filter((g) => g.greets).map((g) => g.id)).toEqual(["local-pilar"]);
      expect(pilar.bubble).toBe("First set's at nine. The trumpet's late.");
      const others = v.figures.filter((g) => g !== pilar);
      expect(others.length).toBeGreaterThan(0);

      for (const g of others) expect(jazz.spots.some((s) => s.tx === g.tx && s.ty === g.ty)).toBe(true);
      expect(new Set(v.figures.map((g) => tileKey(g.tx, g.ty))).size).toBe(v.figures.length);
    }

    // By day she isn't in: nobody stands behind the bar.
    const day = townRoom(facts(), "jazz", "afternoon")!;
    expect(day.figures.some((g) => g.tx === jazz.staff!.tx && g.ty === jazz.staff!.ty)).toBe(false);
  });

  it("the dive bar is Neon Mile's: whenever Orin is in he is behind his quiz desk and says the hello, Gull the photographer is a customer like anybody else, and when Orin is out nobody stands there", () => {
    const dive = buildRoom("dive");
    const at = (g: { tx: number; ty: number }) => g.tx === dive.staff!.tx && g.ty === dive.staff!.ty;
    const seen = { orin: 0, gull: 0, without: 0 };

    for (const p of ["morning", "afternoon", "evening", "late"] as const) {
      const v = townRoom(facts(), "dive", p)!;
      expect(v.room).toMatchObject({ id: "dive", venue: "dive_bar", cabinet: null });
      expect(v.room!.name).toMatch(/dive bar/i);
      expect(v.map.districts[0]).toMatchObject({ slug: "neon-mile" });
      expect(new Set(v.figures.map((g) => tileKey(g.tx, g.ty))).size).toBe(v.figures.length);
      const orin = v.figures.find((g) => g.id === "house-orin");
      const gull = v.figures.find((g) => g.id === "local-gull");

      if (orin) {
        seen.orin += 1;
        expect([orin.kind, at(orin)]).toEqual(["cast", true]);
        expect(v.figures.filter((g) => g.greets).map((g) => g.id)).toEqual(["house-orin"]);
        expect(orin.bubble).toBeTruthy();
      } else {
        seen.without += 1;
        expect(v.figures.some(at)).toBe(false);
      }

      if (gull) {
        seen.gull += 1;
        // A local, but not this place's: he is at the bar with everybody else, never behind the quiz desk.
        expect([gull.kind, at(gull)]).toEqual(["local", false]);
      }

      for (const g of v.figures.filter((o) => o !== orin)) expect(dive.spots.some((s) => s.tx === g.tx && s.ty === g.ty)).toBe(true);
    }

    expect(seen.orin).toBeGreaterThan(0);
    expect(seen.gull).toBeGreaterThan(0);
  });

  it("finds the arcade's keeper in it at every hour, even when the street would send him to meet you at the newsstand", () => {
    for (const p of ["morning", "afternoon", "evening", "late"] as const) {
      expect(townRoom(facts(), "arcade", p)!.figures.map((g) => g.id)).toContain("house-wally");
    }
    expect(townWorld(facts(), "neon-mile", "morning")!.figures.find((g) => g.id === "house-wally")?.place).toBe("newsstand:neon-mile");
  });
});
