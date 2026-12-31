// The canon ledger's wider half (lib/canon-ledger.ts; docs/PRDs/heartsease-world.md, phase 4): a title won at the
// Awards night and a secret that came out go on a character's record, words only, and a check finds rows that can't
// both be true. The clock is pinned mid-season, as the secrets' own tests pin it (tests/cast-secrets.test.ts).
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as dailyJob } from "@/app/api/jobs/daily/route";
import { forgetTouchesForTests } from "@/lib/activity";
import { awardsCanon, CANON_RULES, canonContradictions, checkCanon, contradictionLine, runCanonPass, secretsCanon, writeWorldCanon } from "@/lib/canon-ledger";
import { castSecrets, SECRET_EVERY } from "@/lib/cast-secrets";
import { canonDelta, canonForDate, canonOf, ceremonyCanon, keepCanon, type CanonRow, type CeremonyFacts } from "@/lib/character-canon";
import { opsDetail } from "@/lib/ops-log";
import { setSeasonCastForTests } from "@/lib/season-cast";
import { seasonIdOf, seasonWindow } from "@/lib/season-window";
import { BASE_URL, HOUSE_PARTNER_ID, setupEpisode, startTestDb } from "./helpers";

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  const d = new Date();
  vi.useFakeTimers({ now: Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 15, 12), toFake: ["Date"], shouldAdvanceTime: true });
  await t.reset();
  forgetTouchesForTests();
  setSeasonCastForTests([HOUSE_PARTNER_ID]);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  setSeasonCastForTests(null);
});

const MIN = 60 * 1000;

/** `n` public dates of the house partner's that aired this season, a minute apart; the other side is a person's character. */
async function aired(n: number) {
  const { episode, character } = await setupEpisode("friends");
  for (let i = 0; i < n; i++) {
    const id = i === 0 ? episode.id : `${episode.id}-${i}`;
    if (i > 0) {
      await t.db.query(`create temp table copy_ep as select * from episodes where id = $1`, [episode.id]);
      await t.db.query(`update copy_ep set id = $1`, [id]);
      await t.db.query(`insert into episodes select * from copy_ep`);
      await t.db.query(`drop table copy_ep`);
    }
    await t.db.query(`update episodes set revealed_at = $2, visibility = 'public' where id = $1`, [id, new Date(Date.now() - (n - i) * MIN).toISOString()]);
  }
  return character.id as string;
}

const night = (year: number, winners: { id: string; category: string }[], heldAt = new Date(Date.now() - 60 * MIN).toISOString()) =>
  t.db.query(`insert into awards_nights (year, held_at, winners) values ($1, $2, $3::jsonb)`, [
    year,
    heldAt,
    JSON.stringify(winners.map((w) => ({ ...w, name: "Somebody", count: 3, speech: "Thank you.", by: "template", runners_up: [] }))),
  ]);
const ledger = async () => (await t.db.query<{ character_id: string; kind: string; line: string; source: string; effect: object }>(`select character_id, kind, line, source, effect from character_canon order by at, kind, source`)).rows;

const ceremony = (over: Partial<CeremonyFacts> = {}): CeremonyFacts => ({
  season_id: "2026-12-01",
  season_word: "Season 3",
  held_on: "2026-12-06",
  held_at: "2026-12-06T23:00:00.000Z",
  week: 1,
  finale: false,
  lead_name: "Teo Marchetti",
  remaining: ["a", "b", "c"],
  eliminated: ["d"],
  saved: "b",
  date_rose: "a",
  final_rose: null,
  ...over,
});
const finale = ceremony({ finale: true, week: 4, held_on: "2026-12-27", held_at: "2026-12-27T23:00:00.000Z", remaining: ["a"], eliminated: ["b"], final_rose: "a", saved: null, date_rose: null });
const row = (character_id: string, kind: CanonRow["kind"], at: string, source: string, season_id = "2026-12-01"): CanonRow => ({ character_id, season_id, at, kind, line: "x", effect: {}, source });

describe("what the town puts on the record (pure)", () => {
  it("writes a title on its winner's record, by the year and the title, and skips one the show no longer gives", () => {
    const rows = awardsCanon({ year: 2026, held_at: "2026-12-31T23:20:00.000Z", winners: [{ id: "a", category: "messiest" }, { id: "a", category: "flirt" }, { id: "b", category: "retired-title" }] });
    expect(rows.map((r) => [r.character_id, r.kind, r.source, r.line])).toEqual([
      ["a", "award", "awards:2026:messiest", "The Heartsease Awards 2026: voted Messiest by the audience."],
      ["a", "award", "awards:2026:flirt", "The Heartsease Awards 2026: voted Biggest flirt by the audience."],
    ]);
    expect(rows.every((r) => r.season_id === "2026-12-01" && r.at === "2026-12-31T23:20:00.000Z")).toBe(true);
  });

  it("writes a secret that's out by its own words, so a change in the order they came out writes nothing twice", () => {
    const first = secretsCanon("a", "2026-12-01", [{ secret: "Has never seen the sea", at: "2026-12-05T20:00:00.000Z" }, { secret: "Still can't fold a fitted sheet", at: "2026-12-09T20:00:00.000Z" }]);
    expect(first.map((r) => r.line)).toEqual(["Season 3: a secret of theirs came out. Has never seen the sea", "Season 3: a secret of theirs came out. Still can't fold a fitted sheet"]);
    expect(new Set(first.map((r) => r.source)).size).toBe(2);
    const again = secretsCanon("a", "2026-12-01", [{ secret: "Still can't fold a fitted sheet", at: "2026-12-04T20:00:00.000Z" }]);
    expect(again[0].source).toBe(first[1].source);
  });

  it("moves no signal: the town's kinds are words only", () => {
    const rows = [...awardsCanon({ year: 2026, held_at: "2026-12-31T23:20:00.000Z", winners: [{ id: "a", category: "villain" }] }), ...secretsCanon("a", "2026-12-01", [{ secret: "Has never seen the sea", at: "2026-12-05T20:00:00.000Z" }])];
    expect(rows.map((r) => r.effect)).toEqual([{}, {}]);
    expect(canonDelta(rows)).toEqual({});
  });
});

describe("writing it (the daily job's part)", () => {
  it("keeps each Awards night's titles once, for characters that still exist", async () => {
    await night(2026, [{ id: HOUSE_PARTNER_ID, category: "messiest" }, { id: "gone-since", category: "flirt" }]);
    expect(await writeWorldCanon(t.db)).toEqual({ awards: 1, secrets: 0 });
    expect(await ledger()).toEqual([{ character_id: HOUSE_PARTNER_ID, kind: "award", line: "The Heartsease Awards 2026: voted Messiest by the audience.", source: "awards:2026:messiest", effect: {} }]);
    expect(await writeWorldCanon(t.db)).toEqual({ awards: 0, secrets: 0 });
    // It reaches the character's own date prompt as history, and moves nothing.
    expect((await canonForDate(t.db, [HOUSE_PARTNER_ID])).get(HOUSE_PARTNER_ID)).toEqual({ lines: ["The Heartsease Awards 2026: voted Messiest by the audience."], delta: {} });
    expect((await canonOf(t.db, HOUSE_PARTNER_ID, 1))[0].kind).toBe("award");
  });

  it("keeps a secret once it's out, and never one still hidden", async () => {
    await aired(SECRET_EVERY - 1);
    expect(await writeWorldCanon(t.db)).toEqual({ awards: 0, secrets: 0 });
    await t.reset();
    const other = await aired(SECRET_EVERY);
    const { out } = (await castSecrets(t.db, HOUSE_PARTNER_ID))!;
    expect(out).toHaveLength(1);
    expect(await writeWorldCanon(t.db)).toEqual({ awards: 0, secrets: 1 });
    const rows = await ledger();
    expect(rows).toEqual([{ character_id: HOUSE_PARTNER_ID, kind: "secret_out", line: expect.stringContaining(`a secret of theirs came out. ${out[0].secret}`), source: expect.stringMatching(new RegExp(`^secret:${seasonIdOf(new Date())}:`)), effect: {} }]);
    // A person's character on those dates keeps none of the show's secrets, so none is written for it.
    expect(rows.some((r) => r.character_id === other)).toBe(false);
    expect(await writeWorldCanon(t.db)).toEqual({ awards: 0, secrets: 0 });
  });

  it("catches a season's last reveal the day after the season closes", async () => {
    await aired(SECRET_EVERY);
    const nextSeason = new Date(seasonWindow(new Date()).end.getTime() + 60 * MIN);
    expect(await writeWorldCanon(t.db, nextSeason)).toEqual({ awards: 0, secrets: 1 });
    expect((await ledger())[0].source).toMatch(new RegExp(`^secret:${seasonIdOf(new Date())}:`));
  });

  it("writes nothing with CHARACTER_CANON=0", async () => {
    await night(2026, [{ id: HOUSE_PARTNER_ID, category: "messiest" }]);
    await aired(SECRET_EVERY);
    expect(await writeWorldCanon(t.db, new Date(), { CHARACTER_CANON: "0" })).toEqual({ awards: 0, secrets: 0 });
    expect(await ledger()).toEqual([]);
  });
});

describe("the check: rows that can't both be true (pure)", () => {
  it("finds nothing in a season the ceremonies wrote", () => {
    const season = [...ceremonyCanon(ceremony()), ...ceremonyCanon(ceremony({ week: 2, held_on: "2026-12-13", held_at: "2026-12-13T23:00:00.000Z", remaining: ["a", "b"], eliminated: ["c"], saved: null, date_rose: null })), ...ceremonyCanon(finale)];
    expect(canonContradictions([...season, ...awardsCanon({ year: 2026, held_at: "2026-12-31T23:20:00.000Z", winners: [{ id: "d", category: "messiest" }, { id: "d", category: "flirt" }] })])).toEqual([]);
    expect(canonContradictions([])).toEqual([]);
  });

  it("finds each kind of contradiction, and says which season and who", () => {
    const found = canonContradictions([
      row("a", "final_rose", "2026-12-27T23:00:00.000Z", "ceremony:2026-12-27"),
      row("b", "final_rose", "2026-12-27T23:00:00.000Z", "ceremony:2026-12-27"),
      row("b", "runner_up", "2026-12-27T23:00:00.000Z", "ceremony:2026-12-27"),
      row("c", "sent_home", "2026-12-06T23:00:00.000Z", "ceremony:2026-12-06"),
      row("c", "sent_home", "2026-12-13T23:00:00.000Z", "ceremony:2026-12-13"),
      row("d", "sent_home", "2026-12-06T23:00:00.000Z", "ceremony:2026-12-06"),
      row("d", "rose", "2026-12-13T23:00:00.000Z", "ceremony:2026-12-13"),
      row("e", "award", "2026-12-31T23:20:00.000Z", "awards:2026:messiest"),
      row("f", "award", "2026-12-31T23:20:00.000Z", "awards:2026:messiest"),
    ]);
    expect(found.map((c) => [c.rule, c.character_ids])).toEqual([
      ["two_final_roses", ["a", "b"]],
      ["won_and_lost", ["b"]],
      ["sent_home_twice", ["c"]],
      ["back_after_sent_home", ["d"]],
      ["two_winners", ["e", "f"]],
    ]);
    expect(new Set(found.map((c) => c.rule))).toEqual(new Set(CANON_RULES));
    expect(found.every((c) => c.season_id === "2026-12-01")).toBe(true);
    expect(contradictionLine(found[0])).toBe("two_final_roses in 2026-12-01: a, b");
  });

  it("keeps seasons apart, and a rose the same night as going home is the night's own business", () => {
    expect(
      canonContradictions([
        row("a", "final_rose", "2026-11-29T23:00:00.000Z", "ceremony:2026-11-29", "2026-11-01"),
        row("b", "final_rose", "2026-12-27T23:00:00.000Z", "ceremony:2026-12-27"),
        row("c", "sent_home", "2026-11-08T23:00:00.000Z", "ceremony:2026-11-08", "2026-11-01"),
        row("c", "rose", "2026-12-06T23:00:00.000Z", "ceremony:2026-12-06"),
        // Sent home in one season and back for the next: a new season, not a contradiction.
        row("c", "sent_home", "2026-12-13T23:00:00.000Z", "ceremony:2026-12-13"),
      ]),
    ).toEqual([]);
  });
});

describe("the check against the ledger, and where its answer goes", () => {
  const TWO_ROSES = [row(HOUSE_PARTNER_ID, "final_rose", "2026-12-27T23:00:00.000Z", "ceremony:2026-12-27")];

  it("reads the ledger whole and reports what it found", async () => {
    await night(2026, [{ id: HOUSE_PARTNER_ID, category: "messiest" }]);
    await writeWorldCanon(t.db);
    expect(await checkCanon(t.db)).toEqual({ rows: 1, complete: true, contradictions: [] });
    const other = await aired(1);
    await keepCanon(t.db, [...TWO_ROSES, row(other, "final_rose", "2026-12-27T23:00:00.000Z", "ceremony:2026-12-27")]);
    const check = await checkCanon(t.db);
    expect(check.rows).toBe(3);
    expect(check.contradictions.map((c) => c.rule)).toEqual(["two_final_roses"]);
  });

  it("goes in the servers' log on the first of the month, and on any day it finds something", async () => {
    const mid = new Date();
    const first = new Date(Date.UTC(mid.getUTCFullYear(), mid.getUTCMonth(), 1, 16, 20));
    expect(await runCanonPass(t.db, mid)).toEqual({ awards: 0, secrets: 0, rows: 0, contradictions: 0, first: null, logged: false });
    expect((await runCanonPass(t.db, first)).logged).toBe(true);
    const other = await aired(1);
    await keepCanon(t.db, [...TWO_ROSES, row(other, "final_rose", "2026-12-27T23:00:00.000Z", "ceremony:2026-12-27")]);
    expect(await runCanonPass(t.db, mid)).toMatchObject({ rows: 2, contradictions: 1, first: expect.stringMatching(/^two_final_roses in 2026-12-01: /), logged: true });
  });

  it("reads plainly on /admin", () => {
    expect(opsDetail("canon_check", { rows: 412, contradictions: 0, first: null })).toBe("412 rows on the canon ledger, no contradictions");
    expect(opsDetail("canon_check", { rows: 412, contradictions: 2, first: "two_final_roses in 2026-12-01: a, b" })).toBe("412 rows on the canon ledger, 2 contradictions: two_final_roses in 2026-12-01: a, b");
  });

  it("runs in the daily job's show part: writes, checks, counts, and logs only what's worth a row", async () => {
    const secret = ["cron", "test", "secret", "0123456789"].join("-");
    vi.stubEnv("CRON_SECRET", secret);
    const show = async () => (await dailyJob(new Request(`${BASE_URL}/api/jobs/daily?backfill=0&part=show`, { headers: { authorization: `Bearer ${secret}` } }))).json();
    const logged = async () => (await t.db.query<{ props: Record<string, unknown> }>(`select props from ops_log where event = 'canon_check'`)).rows.map((r) => r.props);
    await night(2026, [{ id: HOUSE_PARTNER_ID, category: "messiest" }]);
    const clean = await show();
    expect(clean.canon).toEqual({ awards: 1, secrets: 0, rows: 1, contradictions: 0, first: null, logged: false });
    expect(clean.load.steps.map((s: { step: string }) => s.step)).toContain("canon");
    expect(await logged()).toEqual([]);
    const other = await aired(1);
    await keepCanon(t.db, [...TWO_ROSES, row(other, "final_rose", "2026-12-27T23:00:00.000Z", "ceremony:2026-12-27")]);
    expect((await show()).canon).toMatchObject({ awards: 0, contradictions: 1, logged: true });
    expect(await logged()).toEqual([{ rows: 3, contradictions: 1, first: expect.stringMatching(/^two_final_roses in 2026-12-01: /) }]);
  });
});
