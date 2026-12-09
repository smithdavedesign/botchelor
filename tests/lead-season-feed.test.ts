/**
 * A Botchelor season's Recent episodes (app/watch/page.tsx, lib/game.ts listAiredFeed `with`): the lead's dates only,
 * every date one press away (David, 2026-12-02: "we should only care about and see dates for Teo").
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { listAiredFeed, listAiringSoon, listStandoutDates } from "@/lib/game";
import { api, setupEpisode, startTestDb } from "./helpers";

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
});

const idsOf = (page: Awaited<ReturnType<typeof listAiredFeed>>) => page.items.flatMap((i) => (i.kind === "episode" ? [i.episode.id] : i.episodes.map((e) => e.id)));

describe("the feed with one character's dates", () => {
  it("lists only the dates that character is on, counted and paged on their own, and every date without it", async () => {
    const one = await setupEpisode("second_date");
    await api.reveal(one.episode.id, one.creator);
    const two = await setupEpisode("friends");
    await api.reveal(two.episode.id, two.creator);
    // The two dates are public and aired, and only the first is the "lead's".
    await t.db.query(`update episodes set visibility = 'public' where id = any($1)`, [[one.episode.id, two.episode.id]]);

    const all = await listAiredFeed(t.db, null);
    expect(idsOf(all)).toEqual(expect.arrayContaining([one.episode.id, two.episode.id]));

    const lead = await listAiredFeed(t.db, null, 1, 12, { with: one.character.id });
    expect(idsOf(lead)).toEqual([one.episode.id]);
    expect(lead.total).toBe(1);
    expect(lead.pages).toBe(1);

    // Page 2 of the lead's dates is past the end; with no one named it's the same as before.
    expect((await listAiredFeed(t.db, null, 2, 12, { with: one.character.id })).items).toEqual([]);
    expect(idsOf(await listAiredFeed(t.db, null, 1, 12, { with: null }))).toEqual(idsOf(all));
  });

  it("keeps the lead's dates off everyone else's list, and lists the mixers alone", async () => {
    const one = await setupEpisode("second_date");
    await api.reveal(one.episode.id, one.creator);
    const two = await setupEpisode("friends");
    await api.reveal(two.episode.id, two.creator);
    await t.db.query(`update episodes set visibility = 'public' where id = any($1)`, [[one.episode.id, two.episode.id]]);

    const rest = await listAiredFeed(t.db, null, 1, 12, { without: one.character.id });
    expect(idsOf(rest)).toEqual([two.episode.id]);
    expect(rest.total).toBe(1);
    expect((await listAiredFeed(t.db, null, 1, 12, { mixers: true })).total).toBe(0);
    await t.db.query(`insert into group_nights (id, kind, venue, created_by, status, couple_a, couple_b) values ('n1', 'mixer', 'dive_bar', 'house', 'done', '{}', '{}')`);
    await t.db.query(`update episodes set group_id = 'n1' where id = $1`, [two.episode.id]);
    expect(idsOf(await listAiredFeed(t.db, null, 1, 12, { mixers: true, without: one.character.id }))).toEqual([two.episode.id]);

    // The hero's pick and the dates still open to calls follow the same rule.
    const ids = async (scope: Parameters<typeof listStandoutDates>[4]) => (await listStandoutDates(t.db, null, 7, 12, scope)).map((e) => e.id);
    expect(await ids({ with: one.character.id })).not.toContain(two.episode.id);
    expect(await ids({ without: one.character.id })).not.toContain(one.episode.id);
    const open = await setupEpisode("friends");
    await t.db.query(`update episodes set visibility = 'public' where id = $1`, [open.episode.id]);
    const airing = async (scope: Parameters<typeof listAiringSoon>[4]) => (await listAiringSoon(t.db, null, 60, 8, scope)).map((e) => e.id);
    expect(await airing({})).toContain(open.episode.id);
    expect(await airing({ with: one.character.id })).not.toContain(open.episode.id);
    expect(await airing({ without: one.character.id })).toContain(open.episode.id);
  });
});
