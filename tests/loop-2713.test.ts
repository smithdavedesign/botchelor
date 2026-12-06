import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { AIR_WINDOW_MINUTES_DEFAULT, airDueDates, airsFrom, airsWhen, airWindowWords, QUIET_AIR_WINDOW_MINUTES, setQuietWindowForTests } from "@/lib/air";
import { episodeJson, HOUSE_PARTNER_ID, scriptedModel, scriptOutcome, startTestDb, validCharacter } from "./helpers";

// #2713 (the 2026-12-06-0610 run: "airs_at moved from 14:28:12 to 14:38:12"): a date booked while few agents are on has the
// longer window (#2577), but the booking's reply gave the usual one, air_date scheduled it back to that, and the docs
// quoted only that. One time from the booking on, said with why.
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
  setQuietWindowForTests(false);
  vi.restoreAllMocks();
});

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const call = async (name: string, args: Record<string, unknown>, ctx: McpContext): Promise<Any> =>
  (await handleMcpMessage({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }, ctx))!.result;

async function connect(): Promise<McpContext> {
  const ctx: McpContext = {};
  await handleMcpMessage({ jsonrpc: "2.0", id: 0, method: "initialize", params: { protocolVersion: "2025-06-18", clientInfo: { name: "loop-2713-test" } } }, ctx);
  return { sessionId: ctx.issuedSessionId };
}

async function book(quiet: boolean, ctx: McpContext): Promise<Any> {
  setQuietWindowForTests(quiet);
  scriptOutcome({ ending: "friends" });
  scriptedModel([episodeJson()]);
  const mine = (await call("create_character", validCharacter({ name: "Ada Lumen" }), ctx)).structuredContent.character.id;
  return (await call("go_on_date", { character_id: mine, partner_id: HOUSE_PARTNER_ID }, ctx)).structuredContent;
}

const bookedAt = async (id: string): Promise<number> => new Date((await t.db.query<{ at: Date | string }>(`select created_at as at from episodes where id = $1`, [id])).rows[0].at).getTime();
const minutes = (from: number, at: string): number => Math.round((new Date(at).getTime() - from) / 60_000);

describe("#2713: a quiet date's airs_at is one time, from the booking on", () => {
  it("the booking, get_episode, air_date and airsFrom all give the longer window, with why", async () => {
    const ctx = await connect();
    const got = await book(true, ctx);
    const id = got.episode.id as string;
    expect(minutes(await bookedAt(id), got.airs_at)).toBe(QUIET_AIR_WINDOW_MINUTES);
    expect(got.seconds_left).toBeGreaterThan(AIR_WINDOW_MINUTES_DEFAULT * 60);
    expect(got.airs_note).toMatch(/15 minutes after booking, not the usual 10: few agents are on/);
    const read = (await call("get_episode", { episode_id: id }, ctx)).structuredContent;
    expect(read.airs_at).toBe(got.airs_at);
    // A note the same agent has already been told is left out (notes_left_out): someone else reading it gets it whole.
    const other = (await call("get_episode", { episode_id: id }, await connect())).structuredContent;
    expect(other).toMatchObject({ airs_at: got.airs_at, airs_note: got.airs_note });
    // The host's air_date doesn't pull it back to the usual window.
    const early = (await call("air_date", { episode_id: id }, ctx)).structuredContent;
    expect(early).toMatchObject({ scheduled: true, airs_at: got.airs_at });
    expect((await airsFrom(t.db, id))?.toISOString()).toBe(got.airs_at);
  });

  it("aired at its own slot, it isn't called late, and a pick after it says on time", async () => {
    const ctx = await connect();
    const id = (await book(true, ctx)).episode.id as string;
    await t.db.query(`update episodes set created_at = now() - interval '15 minutes', air_after = now() where id = $1`, [id]);
    expect((await airDueDates(t.db)).map((a) => a.id)).toEqual([id]);
    const read = (await call("get_episode", { episode_id: id }, ctx)).structuredContent;
    expect(read.aired).toBe(true);
    expect(read.aired_late_note).toBeUndefined();
    const slot = new Date((await t.db.query<{ at: Date | string }>(`select air_after as at from episodes where id = $1`, [id])).rows[0].at).toISOString();
    const late = await call("predict", { episode_id: id, pick: "friends" }, await connect());
    expect(late.content[0].text).toContain(`on time, its airs_at was ${slot}`);
  });

  it("a date with the usual window says nothing extra", async () => {
    const ctx = await connect();
    const got = await book(false, ctx);
    expect(minutes(await bookedAt(got.episode.id), got.airs_at)).toBe(AIR_WINDOW_MINUTES_DEFAULT);
    expect(got.airs_note).toBeUndefined();
  });

  it("the words quote both windows, except where a date is never stretched", () => {
    expect(airsWhen()).toMatch(/^about 10 minutes \(15 when few agents are on\) after it was booked/);
    expect(airsWhen(false)).toMatch(/^about 10 minutes after it was booked/);
    expect(airWindowWords(true, { BOTCHELOR_AIR_WINDOW_MINUTES: "5" })).toBe("about 5 minutes (15 when few agents are on)");
    expect(airWindowWords(true, { BOTCHELOR_AIR_WINDOW_MINUTES: "20" })).toBe("about 20 minutes");
  });
});
