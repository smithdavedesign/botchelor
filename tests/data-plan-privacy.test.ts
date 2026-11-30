// The data plan's privacy fixes (review of #666–#668/#676 on #678; docs/data-plan.md): nothing the data plan keeps
// outlives a forget or a delete, the soul-derived numbers go with the soul, and every kind of kept data is pruned on time.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PrivacySections } from "@/app/legal/sections";
import { deleteAccount, deleteCharacter, exportAccount, TRACE_SOUL_PATHS } from "@/lib/account";
import { setLineVote } from "@/lib/line-feedback";
import { AUDITION_HASH_HOLD_DAYS, deleteInBatches, pruneAddressHashes, pruneKeptData, RETENTION_DAYS } from "@/lib/retention";
import { slidingDoors } from "@/lib/simulation";
import { logTurnDraft } from "@/lib/turn-drafts";
import { api, episodeJson, HOUSE_PARTNER_ID, newUserCookie, scriptedModel, scriptOutcome, startTestDb, userIdOf, validCharacter } from "./helpers";

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
let t: Awaited<ReturnType<typeof startTestDb>>;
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
  vi.useRealTimers();
});

/** An owner's date with a house character, booked through the real route; the real engine unless told otherwise. */
async function bookedDate(o: { fixed?: boolean } = {}) {
  const cookie = newUserCookie();
  const owner = userIdOf(cookie);
  const character = (await (await api.createCharacter(validCharacter(), cookie)).json()).id as string;
  if (o.fixed) scriptOutcome({ ending: "friends" });
  scriptedModel([episodeJson()]);
  const res = await api.createEpisode({ character_id: character, partner_id: HOUSE_PARTNER_ID }, cookie);
  if (res.status !== 200) throw new Error(`booking failed: ${res.status}`);
  const ep = (await t.db.query<{ id: string; character_a: string; character_b: string }>(`select id, character_a, character_b from episodes where character_a = $1 or character_b = $1`, [character]))
    .rows[0];
  const side: "a" | "b" = ep.character_a === character ? "a" : "b";
  return { cookie, owner, character, episode: ep.id, side, other: (side === "a" ? "b" : "a") as "a" | "b", partner: side === "a" ? ep.character_b : ep.character_a };
}
const count = async (sql: string, params: unknown[]) => (await t.db.query(sql, params)).rows.length;
const episodeRow = async (id: string) => (await t.db.query<{ engine_trace: Any; setup: Any }>(`select engine_trace, setup from episodes where id = $1`, [id])).rows[0];
const at = (path: readonly string[], o: Any) => path.reduce((x, k) => (x == null ? undefined : x[k]), o);

/** Everything the data plan keeps about one date's characters, so a forget or delete has something to remove. */
async function keepEverything(d: Awaited<ReturnType<typeof bookedDate>>, fan: string) {
  const [lo, hi] = [d.character, d.partner].sort();
  await t.db.query(
    `insert into swipe_impressions (viewer, card, serve_id, rank, served_via) values ($1, $2, 'serve-1', 1, 'web'), ($2, $1, 'serve-2', 1, 'mcp')`,
    [d.character, d.partner],
  );
  await t.db.query(`insert into relationship_events (character_a, character_b, layer, from_stage, to_stage, episode_id) values ($1, $2, 'public', null, 'met', $3)`, [lo, hi, d.episode]);
  await logTurnDraft(t.db, { episodeId: d.episode, turnIndex: 0, side: d.side, source: "critic", reason: "too long", rejected: "Mine, rewritten." });
  await logTurnDraft(t.db, { episodeId: d.episode, turnIndex: 1, side: d.other, source: "critic", reason: "too long", rejected: "Theirs, rewritten." });
  expect(await slidingDoors(t.db, d.episode, d.owner, "bolder")).not.toBeNull();
  await setLineVote(t.db, { userId: fan, kind: "episode", refId: d.episode, lineIndex: 0, vote: 1 });
  await setLineVote(t.db, { userId: d.owner, kind: "episode", refId: d.episode, lineIndex: 1, vote: -1 });
}

async function expectForgotten(d: Awaited<ReturnType<typeof bookedDate>>) {
  expect(await count(`select 1 from swipe_impressions where viewer = $1 or card = $1`, [d.character])).toBe(0);
  expect(await count(`select 1 from relationship_events where character_a = $1 or character_b = $1`, [d.character])).toBe(0);
  expect(await count(`select 1 from episode_variations where varies_episode_id = $1`, [d.episode])).toBe(0);
  // Only their side's drafts go: the other side's stay with the shared date.
  expect((await t.db.query<{ side: string }>(`select side from turn_drafts where episode_id = $1`, [d.episode])).rows).toEqual([{ side: d.other }]);
  // The trace keeps what explains the ending, never what was read off a soul.
  const { engine_trace: trace, setup } = await episodeRow(d.episode);
  for (const path of TRACE_SOUL_PATHS) expect(at(path, trace), path.join(".")).toBeUndefined();
  expect(typeof trace.margin).toBe("number");
  expect(typeof trace.terms.chemistry.base).toBe("number");
  expect(setup[`signals_${d.side}`]).toBeUndefined();
  expect(setup[`signals_${d.other}`]).toBeDefined();
}

describe("forgetting a character", () => {
  it("removes its impressions, timeline, its side's drafts and the Sliding Doors runs, and strips the soul's numbers", async () => {
    const d = await bookedDate();
    const before = await episodeRow(d.episode);
    for (const path of TRACE_SOUL_PATHS) expect(at(path, before.engine_trace), path.join(".")).toBeDefined();
    expect(before.setup[`signals_${d.side}`]).toBeDefined();
    await keepEverything(d, "fan-1");
    expect((await exportAccount(t.db, d.owner)).episode_variations).toEqual([expect.objectContaining({ episode_id: d.episode, variation: "bolder" })]);

    expect(await deleteCharacter(t.db, d.owner, d.character)).toEqual({ deleted: false, anonymized: true });
    await expectForgotten(d);
    // Votes on a shared date are the voters' (they go with the voter's account, as predictions do).
    expect(await count(`select 1 from line_feedback where ref_id = $1`, [d.episode])).toBe(2);
  });
});

describe("deleting an account", () => {
  it("removes all of it: the forget above, plus their votes, their Sliding Doors runs and their agents' links", async () => {
    const d = await bookedDate();
    await keepEverything(d, "fan-2");
    await t.db.query(`insert into agent_links (agent_id, user_id) values ('agent-of-owner', $1)`, [d.owner]);
    const out = await exportAccount(t.db, d.owner);
    expect(out.line_feedback).toEqual([expect.objectContaining({ ref_id: d.episode, line_index: 1, vote: -1 })]);
    expect(out.episode_variations).toHaveLength(1);
    // The run's trace averages both characters' temperaments: not exported.
    expect(out.episode_variations[0]).not.toHaveProperty("alt_trace");

    await deleteAccount(t.db, d.owner);
    await expectForgotten(d);
    expect(await count(`select 1 from line_feedback where user_id = $1`, [d.owner])).toBe(0);
    expect(await count(`select 1 from line_feedback where user_id = 'fan-2'`, [])).toBe(1);
    expect(await count(`select 1 from agent_links where user_id = $1`, [d.owner])).toBe(0);
  });
});

describe("the privacy page says it", () => {
  it("names the Sliding Doors replays and the votes with the kept data, and how long each kind is kept", () => {
    const html = renderToStaticMarkup(createElement(PrivacySections));
    expect(html).toContain("Sliding Doors");
    expect(html).toContain("How long we keep it");
    expect(html).toContain(`${RETENTION_DAYS.turn_drafts} days`);
    // The promise the export keeps (scripts/eval/export-preferences.mjs refuses After Dark).
    expect(html).toMatch(/never After Dark/);
  });
});

describe("retention (lib/retention.ts)", () => {
  it("prunes each kind of kept data past its time, keeps what's newer, and keeps consent decisions", async () => {
    const d = await bookedDate({ fixed: true });
    const now = new Date();
    const old = new Date(now.getTime() - (RETENTION_DAYS.choice_history + 1) * 86_400_000).toISOString();
    const recent = new Date(now.getTime() - 10 * 86_400_000).toISOString();
    const [lo, hi] = [d.character, d.partner].sort();
    for (const when of [old, recent]) {
      await t.db.query(`insert into choice_history (kind, user_id, episode_id, value, at) values ('prediction', 'fan', $1, '{"pick":"friends"}'::jsonb, $2)`, [d.episode, when]);
      await t.db.query(`insert into swipe_impressions (viewer, card, serve_id, rank, served_via, at) values ($1, $2, 's', 1, 'web', $3)`, [d.character, d.partner, when]);
      await t.db.query(`insert into turn_drafts (episode_id, turn_index, side, source, reason, rejected, created_at) values ($1, 0, 'a', 'critic', 'r', 'x', $2)`, [d.episode, when]);
      await t.db.query(`insert into relationship_events (character_a, character_b, layer, to_stage, at) values ($1, $2, 'all', 'met', $3)`, [lo, hi, when]);
      await t.db.query(`insert into language_seen (day, surface, lang, actor) values ($1::timestamptz::date, 'web_text', 'es', 'fan')`, [when]);
      await t.db.query(`insert into web_events (visitor, session, event, path, at) values ('v', 's', 'page_view', '/', $1)`, [when]);
      // Open casting's votes and the agent funnel's events: 400 days too.
      await t.db.query(`insert into audition_votes (season_id, voter_id, character_id, created_at, updated_at) values ($1::timestamptz::date::text, 'fan', $2, $1, $1)`, [when, d.partner]);
      await t.db.query(`insert into analytics_events (user_id, event, created_at) values ('agent-1', 'agent_tool_call', $1)`, [when]);
    }
    const variation = (name: string, when: string) =>
      t.db.query(
        `insert into episode_variations (varies_episode_id, variation, engine_version, base_ending, stored_ending, alt_ending, alt_box_score, alt_sides, faithful, created_at)
         values ($1, $2, 3, 'friends', 'friends', 'disaster', '{}'::jsonb, '[]'::jsonb, true, $3)`,
        [d.episode, name, when],
      );
    await variation("bolder", old);
    await variation("long_game", recent);
    // A consent decision is the record of what someone agreed to: it stays while the account does.
    await t.db.query(`insert into choice_history (kind, user_id, value, at) values ('ml_consent', 'fan', '{"granted":true}'::jsonb, $1)`, [old]);

    // A tap on the Plus tile (lib/plus-interest.ts) is kept the same 400 days.
    await t.db.query(`insert into plus_interest (user_id, place, with_email, created_at) values ('fan', 'shop', false, $1), ('fan', 'out_of_dates', false, $2)`, [old, recent]);
    // The social network (docs/PRDs/social-network.md §8): suggestions shown 400 days; the daily numbers 400 days a day,
    // then one day a week (Mondays) stays.
    for (const when of [old, recent]) {
      await t.db.query(`insert into social_suggestion_log (viewer, character_id, suggested_id, reason, shown_at) values ('fan', $1, $2, 'common_friends', $3)`, [
        d.character,
        d.partner,
        when,
      ]);
    }
    // MCP sessions: one unused for 400 days goes, unless it's its agent's last.
    for (const [id, agent, when] of [["s-old", "agent-a", old], ["s-new", "agent-a", recent], ["s-lone", "agent-b", old]]) {
      await t.db.query(`insert into mcp_sessions (id, agent_id, created_at, last_seen) values ($1, $2, $3, $3)`, [id, agent, when]);
    }
    // The email log goes at 400 days (the caps read its last day).
    await t.db.query(`insert into watch_parties (id, episode_id, kind) values ('room-1', $1, 'premiere')`, [d.episode]);
    await t.db.query(`insert into watch_presence (party_id, user_id, last_seen) values ('room-1', 'fan', $1), ('room-1', 'fan-2', $2)`, [old, recent]);
    await t.db.query(`insert into email_sends (id, user_id, kind, created_at) values ('e-old', 'fan', 'digest', $1), ('e-new', 'fan', 'digest', $2)`, [old, recent]);
    const monday = new Date(old);
    while (monday.getUTCDay() !== 1) monday.setUTCDate(monday.getUTCDate() - 1);
    const tuesday = new Date(monday.getTime() - 6 * 86_400_000);
    for (const day of [monday, tuesday, new Date(recent)]) {
      await t.db.query(`insert into social_metrics (character_id, day, layer, degree) values ($1, $2::date, 'all', 1)`, [d.character, day.toISOString().slice(0, 10)]);
    }
    expect(await pruneKeptData(t.db, now)).toEqual({
      choice_history: 1,
      swipe_impressions: 1,
      turn_drafts: 1,
      relationship_events: 1,
      episode_variations: 1,
      language_seen: 1,
      web_events: 1,
      plus_interest: 1,
      social_suggestion_log: 1,
      social_metrics: 1,
      mcp_sessions: 1,
      email_sends: 1,
      watch_presence: 1,
      audition_votes: 1,
      analytics_events: 1,
    });
    expect(await count(`select 1 from audition_votes where updated_at < $1`, [recent])).toBe(0);
    expect(await count(`select 1 from analytics_events where created_at < $1`, [recent])).toBe(0);
    expect(await count(`select 1 from analytics_events`, [])).toBe(1);
    expect((await t.db.query(`select id from email_sends`)).rows).toEqual([{ id: "e-new" }]);
    expect((await t.db.query(`select user_id from watch_presence`)).rows).toEqual([{ user_id: "fan-2" }]);
    expect((await t.db.query(`select id from mcp_sessions order by id`)).rows.map((r) => r.id)).toEqual(["s-lone", "s-new"]);
    expect((await t.db.query(`select to_char(day, 'YYYY-MM-DD') as day from social_metrics order by day`)).rows.map((r) => r.day)).toEqual([
      monday.toISOString().slice(0, 10),
      recent.slice(0, 10),
    ]);
    expect((await t.db.query(`select place from plus_interest`)).rows).toEqual([{ place: "out_of_dates" }]);
    expect((await t.db.query(`select kind from choice_history where user_id = 'fan' order by kind`)).rows).toEqual([{ kind: "ml_consent" }, { kind: "prediction" }]);
    expect(await count(`select 1 from swipe_impressions where at < $1`, [recent])).toBe(0);
    expect(await count(`select 1 from turn_drafts where created_at < $1`, [recent])).toBe(0);
    expect(await count(`select 1 from relationship_events where at < $1`, [recent])).toBe(0);
    expect((await t.db.query(`select variation from episode_variations`)).rows).toEqual([{ variation: "long_game" }]);
    // A second run has nothing left to do.
    expect(Object.values(await pruneKeptData(t.db, now)).every((n) => n === 0)).toBe(true);
  });
});

describe("address hashes (lib/retention.ts pruneAddressHashes): two days, as the privacy page says", () => {
  it("clears an MCP session's address hash two days after it was last used, and drops an address ban two days after it ended", async () => {
    const now = new Date();
    const days = (n: number) => new Date(now.getTime() - n * 86_400_000).toISOString();
    for (const [id, when] of [["s-idle", days(3)], ["s-live", days(1)]]) {
      await t.db.query(`insert into mcp_sessions (id, agent_id, visitor, created_at, last_seen) values ($1, 'agent-x', 'hash-1', $2, $2)`, [id, when]);
    }
    const ban = (target: string, until: string | null) =>
      t.db.query(`insert into bans (kind, target, until, banned_by) values ($1, $2, $3, 'admin')`, [target.startsWith("acct") ? "account" : "address", target, until]);
    await ban("addr-ended", days(3));
    await ban("addr-just-ended", days(1));
    await ban("addr-forever", null);
    await ban("acct-ended", days(30));
    const htmlSays = renderToStaticMarkup(createElement(PrivacySections));
    expect(htmlSays).toMatch(/keyed hash of your IP address[^<]*two days/);

    expect(await pruneAddressHashes(t.db, now)).toEqual({ mcp_sessions: 1, bans: 1, audition_votes: 0 });
    // The session stays (it says the identity is an agent's); only the hash goes.
    expect((await t.db.query(`select id, visitor from mcp_sessions order by id`)).rows).toEqual([
      { id: "s-idle", visitor: null },
      { id: "s-live", visitor: "hash-1" },
    ]);
    expect((await t.db.query(`select target from bans order by target`)).rows.map((r) => r.target)).toEqual(["acct-ended", "addr-forever", "addr-just-ended"]);
    expect(await pruneAddressHashes(t.db, now)).toEqual({ mcp_sessions: 0, bans: 0, audition_votes: 0 });
  });

  it("clears an audition vote's address hash two days after the season's voting closed; a prize season's once an admin confirmed it", async () => {
    // Every "now" below is passed in; the clock is pinned too, so nothing here depends on today's date.
    vi.useFakeTimers({ now: new Date("2026-12-04T12:00:00Z"), toFake: ["Date"] });
    // Votes and prizes outlive a reset (tests/helpers.ts): start from none.
    await t.db.query(`delete from audition_votes`);
    await t.db.query(`delete from casting_prizes`);
    const vote = (season: string, voter: string) =>
      t.db.query(`insert into audition_votes (season_id, voter_id, character_id, account, visitor_key) values ($1, $2, 'c-1', true, 'hash-' || $2)`, [season, voter]);
    const hashes = async () =>
      Object.fromEntries((await t.db.query<{ voter_id: string; visitor_key: string | null }>(`select voter_id, visitor_key from audition_votes`)).rows.map((r) => [r.voter_id, r.visitor_key]));
    // A season without a prize: voting closed 2026-12-01.
    await vote("2026-12-01", "dec");
    // January 2027 carries a prize (lib/casting-prize.ts CASTING_PRIZES).
    await vote("2027-01-01", "jan");
    // Next season, still voting.
    await vote("2027-02-01", "feb");

    // A day after December's voting closed: everything stays.
    expect(await pruneAddressHashes(t.db, new Date("2026-12-02T12:00:00Z"))).toMatchObject({ audition_votes: 0 });
    // Three days after: December's hash goes.
    expect(await pruneAddressHashes(t.db, new Date("2026-12-04T12:00:00Z"))).toMatchObject({ audition_votes: 1 });
    expect(await hashes()).toEqual({ dec: null, jan: "hash-jan", feb: "hash-feb" });
    // January's prize: decided but not yet confirmed, its hashes stay while an admin looks.
    await t.db.query(`insert into casting_prizes (season_id, character_id, votes, usd) values ('2027-01-01', null, 1, 10)`);
    expect(await pruneAddressHashes(t.db, new Date("2027-01-05T12:00:00Z"))).toMatchObject({ audition_votes: 0 });
    // Confirmed: they go.
    await t.db.query(`update casting_prizes set confirmed_at = now() where season_id = '2027-01-01'`);
    expect(await pruneAddressHashes(t.db, new Date("2027-01-06T12:00:00Z"))).toMatchObject({ audition_votes: 1 });
    expect(await hashes()).toEqual({ dec: null, jan: null, feb: "hash-feb" });
  });

  it("never holds a prize season's audition hashes past the hold, confirmed or not", async () => {
    vi.useFakeTimers({ now: new Date("2027-01-20T00:00:00Z"), toFake: ["Date"] });
    await t.db.query(`delete from audition_votes`);
    await t.db.query(`delete from casting_prizes`);
    await t.db.query(`insert into audition_votes (season_id, voter_id, character_id, account, visitor_key) values ('2027-01-01', 'jan', 'c-1', true, 'hash-jan')`);
    expect(await pruneAddressHashes(t.db, new Date("2027-01-20T00:00:00Z"))).toMatchObject({ audition_votes: 0 });
    expect(await pruneAddressHashes(t.db, new Date(Date.parse("2027-01-01T00:00:00Z") + (AUDITION_HASH_HOLD_DAYS + 1) * 86_400_000))).toMatchObject({ audition_votes: 1 });
  });
});

describe("pruning in batches (lib/retention.ts deleteInBatches)", () => {
  it("deletes a backlog a few rows a statement until none are left, and stops at its batch limit", async () => {
    for (let i = 0; i < 7; i++) await t.db.query(`insert into web_events (visitor, session, event, path, at) values ('v', 's', 'page_view', '/', now() - interval '500 days')`);
    await t.db.query(`insert into web_events (visitor, session, event, path, at) values ('v', 's', 'page_view', '/', now())`);
    const cutoff = new Date(Date.now() - 400 * 86_400_000).toISOString();
    // Two batches of 2 at most: 4 go now, the rest on the next run.
    expect(await deleteInBatches(t.db, "web_events", `from web_events where at < $1`, [cutoff], 2, 2)).toBe(4);
    expect(await deleteInBatches(t.db, "web_events", `from web_events where at < $1`, [cutoff], 2)).toBe(3);
    expect(await count(`select 1 from web_events`, [])).toBe(1);
  });
});
