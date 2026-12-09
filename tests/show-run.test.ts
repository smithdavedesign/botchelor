import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { castElsewhere, castShowSeason, holdShowBudget, openShowSeason, showRun } from "@/lib/show-run";
import { ensureShowSeasons } from "@/lib/show-seasons";
import { setSuitorPicks, suitorQueue } from "@/lib/season-cast";
import { seasonIdOf } from "@/lib/season-window";
import { startTestDb } from "./helpers";

let t: Awaited<ReturnType<typeof startTestDb>>;
const NOW = new Date("2027-01-10T12:00:00Z");
const island = { show: "bot-island", title: "Bot Island", format: "island" as const, starts: new Date("2027-01-08T00:00:00Z"), ends: new Date("2027-01-29T00:00:00Z") };
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
  await t.db.query(`delete from show_spend`);
  await t.db.query(`delete from season_casts`);
  await t.db.query(`delete from show_seasons`);
  await t.db.query(`delete from shows where id <> 'botchelor'`);
  await ensureShowSeasons(t.db, NOW);
});
const house = async () => (await t.db.query<{ id: string }>(`select id from characters where is_house and visibility = 'public' order by id limit 4`)).rows.map((r) => r.id);

describe("a second show's season", () => {
  it("opens with its own dates and format, beside Botchelor's month", async () => {
    expect(await openShowSeason(t.db, island, NOW)).toEqual({ ok: true, season: "bot-island-s1" });
    const run = (await showRun(t.db, "bot-island", NOW))!;
    expect(run).toMatchObject({ show: { title: "Bot Island" }, season: { number: 1 }, format: { slug: "island" }, cast: [], lead: null });
    expect((await showRun(t.db, "botchelor", NOW))!.season.id).toBe(seasonIdOf(NOW));
    expect(await showRun(t.db, "bot-island", new Date("2027-02-03T00:00:00Z"))).toBeNull();
  });

  it("refuses a third show, Botchelor's own id, and a season over another of its own", async () => {
    await openShowSeason(t.db, island, NOW);
    expect(await openShowSeason(t.db, { ...island, show: "housemates" }, NOW)).toMatchObject({ ok: false });
    expect(await openShowSeason(t.db, { ...island, show: "botchelor" }, NOW)).toMatchObject({ ok: false });
    expect(await openShowSeason(t.db, island, NOW)).toMatchObject({ ok: false });
    const next = { ...island, starts: island.ends, ends: new Date("2027-02-20T00:00:00Z") };
    expect(await openShowSeason(t.db, next, NOW)).toEqual({ ok: true, season: "bot-island-s2" });
    // Once its seasons are over there's room for another.
    const later = new Date("2027-03-02T00:00:00Z");
    expect(await openShowSeason(t.db, { ...island, show: "housemates", starts: later, ends: new Date("2027-03-20T00:00:00Z") }, later)).toMatchObject({ ok: true });
  });

  it("casts a character only while no other running show has them", async () => {
    const [a, b, c, d] = await house();
    await t.db.query(`insert into season_casts (season_id, character_id, slot, source, withdrawn_at) values ($1, $2, 0, 'dealt', null), ($1, $3, 1, 'dealt', $4)`, [seasonIdOf(NOW), a, b, NOW.toISOString()]);
    await openShowSeason(t.db, island, NOW);
    const part = "new" as const;
    expect(await castElsewhere(t.db, "bot-island-s1", [a, b, c])).toEqual(expect.arrayContaining([a, b]));
    expect(await castShowSeason(t.db, "bot-island-s1", [{ id: a, part }, { id: c, part }])).toMatchObject({ ok: false });
    expect(await castShowSeason(t.db, "bot-island-s1", [{ id: c, part }, { id: d, part }])).toEqual({ ok: true });
    expect((await showRun(t.db, "bot-island", NOW))!.cast.map((m) => m.character_id)).toEqual([c, d]);
    expect(await castElsewhere(t.db, seasonIdOf(NOW), [a, c])).toEqual([c]);
    expect(await castShowSeason(t.db, "bot-island-s1", [{ id: c, part }, { id: d, part }])).toMatchObject({ ok: false });
  });

  it("keeps Botchelor from casting anyone on the other show", async () => {
    const [, b, c, d] = await house();
    const lead = (await t.db.query<{ id: string }>(`select id from characters where is_house and id <> all($1::text[]) order by id limit 1`, [[b, c, d]])).rows[0].id;
    await t.db.query(`update characters set pronouns = null where id = $1`, [lead]);
    const season = seasonIdOf(NOW);
    await setSuitorPicks(t.db, season, [b, c, d]);
    const before = await suitorQueue(t.db, season, lead, 3);
    expect(before.length).toBeGreaterThan(0);
    const taken = before[0];
    const other = [b, c, d].find((x) => x !== taken)!;
    await openShowSeason(t.db, island, NOW);
    expect(await castShowSeason(t.db, "bot-island-s1", [{ id: taken, part: "new" }, { id: other, part: "new" }])).toEqual({ ok: true });
    expect(await suitorQueue(t.db, season, lead, 3)).not.toContain(taken);
  });

  it("spends from its own day, and nothing until a ceiling is set", async () => {
    await openShowSeason(t.db, island, NOW);
    expect(await holdShowBudget(t.db, "bot-island", 0.1, NOW, {})).toBe(false);
    const env = { SHOW_DAY_USD: "0.35" };
    expect(await holdShowBudget(t.db, "bot-island", 0.2, NOW, env)).toBe(true);
    expect(await holdShowBudget(t.db, "bot-island", 0.2, NOW, env)).toBe(false);
    expect(await holdShowBudget(t.db, "bot-island", 0.1, NOW, env)).toBe(true);
    expect(await holdShowBudget(t.db, "bot-island", 0.2, new Date("2027-01-11T00:00:00Z"), env)).toBe(true);
    expect(await holdShowBudget(t.db, "botchelor", 0.1, NOW, env)).toBe(false);
  });
});
