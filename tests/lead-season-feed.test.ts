/**
 * A Botchelor season's Recent episodes (app/watch/page.tsx, lib/game.ts listAiredFeed `with`): the lead's dates only,
 * every date one press away (David, 2026-12-02: "we should only care about and see dates for Teo").
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { listAiredFeed } from "@/lib/game";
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
});
