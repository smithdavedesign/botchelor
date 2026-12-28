import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { bombshellCanJoin, ensureBotIsland, heldForIsland } from "@/lib/bot-island";
import { english } from "@/lib/i18n/translate";
import { llmsText } from "@/lib/agents";
import { formatsTakenIn, seasonBallot, seasonBallotTally, voteSeasonFormat } from "@/lib/season-vote";
import { staticSitemap } from "@/lib/seo";
import { storyLines } from "@/lib/show-story";
import { tabloidFacts } from "@/lib/tabloid";
import { BOT_ISLAND, botIslandOn, showDefaultDayUsd } from "@/lib/bot-island-config";
import type { Db } from "@/lib/db";
import { showCalendar } from "@/lib/events-calendar";
import { recouplingNightDays, seasonFormat } from "@/lib/season-format";
import { holdShowBudget, openShowSeason, secondShows, showDayUsd } from "@/lib/show-run";
import { showRows } from "@/lib/show-rows";
import { startTestDb } from "./helpers";

let t: Awaited<ReturnType<typeof startTestDb>>;
const ON = { BOT_ISLAND: "1" };
const DEC = new Date(Date.UTC(2026, 11, 10, 12));
const JAN = (d: number) => new Date(Date.UTC(2027, 0, d, 12));

beforeAll(async () => {
  t = await startTestDb();
});

afterAll(async () => {
  await t.close();
});

beforeEach(async () => {
  await t.reset();
  vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

/** The island's cast and reserves as house characters (in production they're the house-run crowd), copied from one. */
async function seedCast(db: Db, skip: string[] = []) {
  for (const p of [...BOT_ISLAND.cast, ...BOT_ISLAND.reserves]) {
    if (skip.includes(p.id)) continue;
    await db.query(`create temp table if not exists island_seed as select * from characters where false`);
    await db.query(`truncate island_seed`);
    await db.query(`insert into island_seed select * from characters where id = 'house-rafe'`);
    await db.query(`update island_seed set id = $1, name = $2`, [p.id, p.name]);
    await db.query(`insert into characters select * from island_seed`);
  }
}

it("is off unless BOT_ISLAND=1, and off it writes nothing and spends nothing", async () => {
  expect(botIslandOn({})).toBe(false);
  expect(botIslandOn({ BOT_ISLAND: "0" })).toBe(false);
  expect(botIslandOn(ON)).toBe(true);
  await seedCast(t.db);
  expect(await ensureBotIsland(t.db, DEC, {})).toEqual({ state: "off" });
  expect((await t.db.query(`select 1 from show_seasons where show_id = 'bot-island'`)).rows).toEqual([]);
  expect(showDayUsd({}, "bot-island")).toBe(0);
  expect(showDefaultDayUsd("bot-island", {})).toBe(0);
  expect(await holdShowBudget(t.db, "bot-island", 0.05, JAN(3), {})).toBe(false);
});

it("on, opens Sunday 3 to Saturday 30 January, casts the eight once, and holds $0.25 a day", async () => {
  await seedCast(t.db);
  const first = await ensureBotIsland(t.db, DEC, ON);

  expect(first).toEqual({ state: "ready", season: "bot-island-s1", cast: BOT_ISLAND.cast.map((p) => p.id) });
  expect(await ensureBotIsland(t.db, DEC, ON)).toEqual(first);
  const { rows } = await t.db.query<{ starts_at: Date; ends_at: Date; format: string }>(`select starts_at, ends_at, format from show_seasons where id = 'bot-island-s1'`);
  expect(rows[0].format).toBe("island");
  expect(new Date(rows[0].starts_at).toISOString()).toBe("2027-01-03T00:00:00.000Z");
  // The recouplings fall on the season's Saturdays, never on Botchelor's Sunday ceremonies.
  const nights = recouplingNightDays(seasonFormat("island"), JAN(5), { start: BOT_ISLAND.starts, end: BOT_ISLAND.ends });
  expect(nights).toEqual(["2027-01-09", "2027-01-16", "2027-01-23", "2027-01-30"]);
  expect(nights.every((d) => new Date(`${d}T00:00:00Z`).getUTCDay() === 6)).toBe(true);
  // Its day: SHOW_DAY_USD unset, $0.25 while on (a date and a night fit; a third night wouldn't).
  expect(showDayUsd(ON, "bot-island")).toBe(0.25);
  expect(await holdShowBudget(t.db, "bot-island", 0.05, JAN(9), ON)).toBe(true);
  expect(await holdShowBudget(t.db, "bot-island", 0.15, JAN(9), ON)).toBe(true);
  expect(await holdShowBudget(t.db, "bot-island", 0.15, JAN(9), ON)).toBe(false);
  // Before it starts it isn't running, and it's listed as coming up; once it starts, running.
  expect(await secondShows(t.db, DEC, ON)).toEqual([]);
  expect((await showRows(t.db, DEC, ON)).map((r) => [r.id, r.state, r.cast.length])).toEqual([["bot-island", "next", 8]]);
  expect((await secondShows(t.db, JAN(4), ON)).map((r) => r.show.id)).toEqual(["bot-island"]);
});

it("fills all eight places when some of the eight are closed to dates, as five were on 26 December", async () => {
  await seedCast(t.db);

  const close = async (names: string[]) => {
    const ids = [...BOT_ISLAND.cast, ...BOT_ISLAND.reserves].flatMap((p) => (names.includes(p.name) ? [p.id] : []));

    expect(ids).toHaveLength(names.length);
    // Not the house's own and not dating: the copies of a house character are otherwise always castable.
    await t.db.query(`update characters set is_house = false, owner_id = 'island-test-owner', open_to_dates = false where id = any($1::text[])`, [ids]);
  };

  await close(["Genevieve Tiercel", "Brig Ransom", "Callan Skye", "Carson Vallis", "Mack Blaze"]);
  const name = (id: string) => [...BOT_ISLAND.cast, ...BOT_ISLAND.reserves].find((p) => p.id === id)?.name;
  const first = await ensureBotIsland(t.db, DEC, ON);

  expect(first.state === "ready" && first.cast.map(name)).toEqual(["Greta Harlow", "Sigrid Croft", "Zalia Gearwrench", "Marlo Sable", "Marcel Fontaine", "Felix DeVere", "Armand Valois", "Dax Veer"]);
});

it("still fills eight with two more closed on each side before the switch goes on", async () => {
  await seedCast(t.db);
  await t.db.query(`update characters set is_house = false, owner_id = 'island-test-owner', open_to_dates = false where name = any($1::text[])`, [
    ["Genevieve Tiercel", "Brig Ransom", "Callan Skye", "Carson Vallis", "Mack Blaze", "Greta Harlow", "Sigrid Croft", "Felix DeVere", "Marcel Fontaine"],
  ]);
  const set = await ensureBotIsland(t.db, DEC, ON);
  expect(set.state).toBe("ready");
  expect(set.state === "ready" && set.cast).toHaveLength(8);
});

it("turned off again, it stops running and leaves the site", async () => {
  await seedCast(t.db);
  await ensureBotIsland(t.db, DEC, ON);
  expect(await secondShows(t.db, JAN(4), {})).toEqual([]);
  expect(await showRows(t.db, JAN(4), {})).toEqual([]);
});

it("a reserve on the same side stands in for someone who isn't free", async () => {
  const [greta] = BOT_ISLAND.cast;
  const felix = BOT_ISLAND.cast.find((p) => p.name === "Felix DeVere")!;
  await seedCast(t.db, [greta.id]);
  await t.db.query(`update characters set visibility = 'private' where id = $1`, [felix.id]);
  const done = await ensureBotIsland(t.db, DEC, ON);
  expect(done.state).toBe("ready");
  const cast = done.state === "ready" ? done.cast : [];
  expect(cast).toHaveLength(8);
  expect(cast).not.toContain(greta.id);
  expect(cast).not.toContain(felix.id);
  expect(cast).toContain(BOT_ISLAND.reserves[0].id);
  expect(cast).toContain(BOT_ISLAND.reserves.find((r) => r.side === "men")!.id);
});

it("never casts someone on another show's overlapping season", async () => {
  await seedCast(t.db);
  const [greta] = BOT_ISLAND.cast;
  await openShowSeason(t.db, { show: "other", title: "Other", format: "island", starts: JAN(1), ends: JAN(20) }, DEC);
  await t.db.query(`insert into season_casts (season_id, character_id, slot, source) values ('other-s1', $1, 0, 'new')`, [greta.id]);
  // Two shows at most: the other one's season holds the second place, so Bot Island is refused, not doubled up.
  expect(await ensureBotIsland(t.db, DEC, ON)).toMatchObject({ state: "refused" });
});

it("is over once the season has ended", async () => {
  expect(await ensureBotIsland(t.db, new Date(Date.UTC(2027, 0, 31, 1)), ON)).toEqual({ state: "over" });
});

// The Heartsease world PRD, phase 1 (2026-12-12): December's alum walks into the villa halfway through, once.
it("lets the crossover bombshell walk in from its day, once, after the eight", async () => {
  const b = BOT_ISLAND.bombshell!;
  await seedCast(t.db);
  await ensureBotIsland(t.db, DEC, ON);
  const before = await ensureBotIsland(t.db, JAN(16), ON);
  expect(before).toMatchObject({ state: "ready", cast: BOT_ISLAND.cast.map((p) => p.id) });
  const walked = await ensureBotIsland(t.db, JAN(17), ON);
  expect(walked).toMatchObject({ state: "ready", bombshell: "walked_in", cast: [...BOT_ISLAND.cast.map((p) => p.id), b.id] });
  expect(await ensureBotIsland(t.db, JAN(18), ON)).toEqual({ state: "ready", season: "bot-island-s1", cast: [...BOT_ISLAND.cast.map((p) => p.id), b.id] });
});

// The launch check (2026-12-19): the paper's crossover tease, and Marisol leaving town, only if she can really walk in.
it("teases the bombshell only when she can still walk in", async () => {
  const b = BOT_ISLAND.bombshell!;

  await seedCast(t.db);
  expect(await bombshellCanJoin(t.db, ON)).toBe(false);
  await ensureBotIsland(t.db, DEC, ON);
  expect(await bombshellCanJoin(t.db, {})).toBe(false);
  expect(await bombshellCanJoin(t.db, ON)).toBe(true);
  vi.stubEnv("BOT_ISLAND", "1");
  expect((await tabloidFacts(t.db, JAN(12))).crossover).toEqual({ id: b.id, name: "Marisol" });
  expect((await tabloidFacts(t.db, JAN(5))).crossover).toBeNull();
  await t.db.query(`update characters set is_house = false, owner_id = 'island-test-owner', open_to_dates = false where id = $1`, [b.id]);
  expect(await bombshellCanJoin(t.db, ON)).toBe(false);
  expect((await tabloidFacts(t.db, JAN(12))).crossover).toBeNull();
});

it("leaves the island format off Botchelor's January ballot while Bot Island is on", async () => {
  expect(formatsTakenIn("2027-01-01", ON)).toEqual(["island"]);
  expect(formatsTakenIn("2027-01-01", {})).toEqual([]);
  expect(formatsTakenIn("2027-02-01", ON)).toEqual([]);
  expect(formatsTakenIn("2026-12-01", ON)).toEqual([]);

  for (const [user, pick] of [["u1", "island"], ["u2", "island"], ["u3", "island"], ["u4", "classic"]]) {
    await t.db.query(`insert into season_format_votes (season_id, user_id, pick) values ('2027-01-01', $1, $2)`, [user, pick]);
  }

  expect([...(await seasonBallotTally(t.db, "2027-01-01", {})).entries()]).toEqual(expect.arrayContaining([["island", 3]]));
  expect([...(await seasonBallotTally(t.db, "2027-01-01", ON)).entries()]).toEqual([["classic", 1]]);
  const ballot = await seasonBallot(t.db, "u1", "classic", DEC, ON);

  expect(ballot.choices.map((c) => c.slug)).not.toContain("island");
  expect(ballot.my_pick).toBeNull();
  expect(await voteSeasonFormat(t.db, "u5", "island", DEC, ON)).toMatchObject({ ok: false, error: "not_on_the_ballot" });
  expect(await voteSeasonFormat(t.db, "u5", "island", DEC, {})).toMatchObject({ ok: true });
});

it("words the show's story in the visitor's language, and lists the show's page while it's on", () => {
  expect(storyLines({ previously: { a: "Greta", b: "Dax" }, tonight: "recoupling" }, english)).toEqual({
    previously: "Previously: Greta and Dax went on a date.",
    tonight: "Tonight: the Recoupling. Everyone chooses again.",
  });
  expect(storyLines({ previously: null, tonight: "date" }, english)).toEqual({ previously: null, tonight: "Tonight: another pair, another date." });
  const listed = () => staticSitemap("https://botchelor.com").some((e) => e.url === "https://botchelor.com/shows/bot-island");

  expect(listed()).toBe(false);
  expect(llmsText("https://botchelor.com", null, null)).not.toContain("/shows/bot-island");
  vi.stubEnv("BOT_ISLAND", "1");
  expect(listed()).toBe(true);
  expect(llmsText("https://botchelor.com", null, null)).toContain("/shows/bot-island");
});

// 2026-12-26: four of the eight had settled on one partner in December, so they were closed to dates and taken.
it("opens its own house-run bots to dates, so one who settled down is still cast, and nobody else's character", async () => {
  await seedCast(t.db);
  const carson = BOT_ISLAND.cast.find((p) => p.name === "Carson Vallis")!;
  const callan = BOT_ISLAND.cast.find((p) => p.name === "Callan Skye")!;
  const settled = `is_house = false, open_to_dates = false, partner_style = 'decide', partner_style_decided = 'one'`;
  await t.db.query(`update characters set ${settled}, owner_id = 'crowd-carson' where id = $1`, [carson.id]);
  await t.db.query(`update characters set ${settled}, owner_id = 'a-person' where id = $1`, [callan.id]);
  await t.db.query(`insert into mcp_sessions (id, agent_id, client_name) values ('s-carson', 'crowd-carson', 'botchelor-loop-crowd-carson')`);
  const done = await ensureBotIsland(t.db, DEC, ON);
  const cast = done.state === "ready" ? done.cast : [];
  expect(cast).toContain(carson.id);
  expect(cast).not.toContain(callan.id);
  const { rows } = await t.db.query<{ id: string; partner_style: string; open_to_dates: boolean }>(`select id, partner_style, open_to_dates from characters where id = any($1)`, [[carson.id, callan.id]]);
  expect(rows.find((r) => r.id === carson.id)).toMatchObject({ partner_style: "open", open_to_dates: true });
  expect(rows.find((r) => r.id === callan.id)).toMatchObject({ partner_style: "decide", open_to_dates: false });
});

// 2026-12-28: the switch went on before the islanders were opened to dates, so the season was cast with stand-ins.
it("gives the eight their places back from the stand-ins before the start, and never after it", async () => {
  await seedCast(t.db);
  const eight = BOT_ISLAND.cast.map((p) => p.id);
  const away = BOT_ISLAND.cast.filter((p) => ["Genevieve Tiercel", "Brig Ransom", "Callan Skye", "Carson Vallis"].includes(p.name)).map((p) => p.id);
  const close = () => t.db.query(`update characters set is_house = false, owner_id = 'island-test-owner', open_to_dates = false where id = any($1::text[])`, [away]);
  await close();
  const first = await ensureBotIsland(t.db, DEC, ON);
  const standIns = first.state === "ready" ? first.cast : [];
  expect(standIns).toHaveLength(8);
  expect(standIns.filter((id) => away.includes(id))).toEqual([]);
  // Still away: nothing moves.
  expect(await ensureBotIsland(t.db, DEC, ON)).toEqual(first);
  // The house runs them, as on the site. Once the season has started, a pass opens them and leaves the cast alone.
  await t.db.query(`insert into mcp_sessions (id, agent_id, client_name) values ('s-island', 'island-test-owner', 'botchelor-loop-crowd-island')`);
  expect(await ensureBotIsland(t.db, BOT_ISLAND.starts, ON)).toEqual(first);
  // Before it, the same pass opens and seats them, in billing order, and the next one changes nothing.
  await close();
  expect(await ensureBotIsland(t.db, DEC, ON)).toEqual({ state: "ready", season: "bot-island-s1", cast: eight });
  expect(await ensureBotIsland(t.db, DEC, ON)).toEqual({ state: "ready", season: "bot-island-s1", cast: eight });
});

it("keeps the bombshell off Botchelor's January once its season is open, and only that month", async () => {
  await seedCast(t.db);
  const [jan, feb, mar] = [0, 1, 2].map((m) => new Date(Date.UTC(2027, m, 1)));
  expect(await heldForIsland(t.db, jan, feb)).toEqual([]);
  await ensureBotIsland(t.db, DEC, ON);
  expect(await heldForIsland(t.db, jan, feb)).toEqual([BOT_ISLAND.bombshell!.id]);
  expect(await heldForIsland(t.db, feb, mar)).toEqual([]);
});

it("puts its premiere and its four recouplings on the calendar while it's on", async () => {
  await seedCast(t.db);
  await ensureBotIsland(t.db, DEC, ON);
  const mine = (cal: Awaited<ReturnType<typeof showCalendar>>) => cal.events.filter((e) => e.path === "/shows/bot-island");
  const on = mine(await showCalendar(t.db, DEC, 60, ON));
  expect(on.map((e) => [e.kind, e.starts_at])).toEqual([
    ["season", "2027-01-03T00:00:00.000Z"],
    ["recoupling", "2027-01-09T20:20:00.000Z"],
    ["recoupling", "2027-01-16T20:20:00.000Z"],
    ["recoupling", "2027-01-23T20:20:00.000Z"],
    ["recoupling", "2027-01-30T20:20:00.000Z"],
  ]);
  expect(mine(await showCalendar(t.db, DEC, 60, {}))).toEqual([]);
});
