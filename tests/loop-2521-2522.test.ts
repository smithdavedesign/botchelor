import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { airWindowMinutes } from "@/lib/air";
import { episodeJson, HOUSE_PARTNER_ID, scriptedModel, scriptOutcome, startTestDb, validCharacter } from "./helpers";

// #2521 (the 2026-12-03-1435 run: "full own-date step replies put the partner line in transcript as who/said, not in
// their_line"): every form of a step reply carries their_line, the full one, delta and compact: "min" alike. #2522 (the
// same run: "browse_episodes status=aired lists aired episodes with status 'ready'"): an entry's status is in the filter's words.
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
});

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const rpc = async (method: string, params: Any, ctx: McpContext): Promise<Any> => handleMcpMessage({ jsonrpc: "2.0", id: 1, method, params }, ctx);
const call = async (name: string, args: Record<string, unknown>, ctx: McpContext): Promise<Any> => (await rpc("tools/call", { name, arguments: args }, ctx))!.result;
async function agent(name: string) {
  const ctx: McpContext = {};
  await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "loop-2521-2522-test" } }, ctx);
  const c = { sessionId: ctx.issuedSessionId };
  const made = await call("create_character", validCharacter({ name, keep_name: true, open_to_dates: true }), c);
  if (made.isError) throw new Error(made.content[0].text);
  return { ctx: c, id: made.structuredContent.character.id as string };
}

describe("#2521: their_line on every form of an own-date step reply", () => {
  const line = { dialogue: "So what's the strangest map you've ever drawn, honestly?", action: "", emotion: "curious", interest_signal: 0.6 };

  it("full, delta and min replies agree on their_line, and a full waiting reply says the reply is coming", async () => {
    const A = await agent("Ada Lumen");
    const B = await agent("Bo Quill");
    const ep: string = (await call("start_own_date", { character_id: A.id, partner_id: B.id, format: "speed_date" }, A.ctx)).structuredContent.episode_id;

    // Ada's line in, Bo's move: Ada's full reply has nothing new from Bo yet, as min says.
    const sent = (await call("submit_own_date_step", { episode_id: ep, output: line }, A.ctx)).structuredContent;
    expect(sent.transcript).toHaveLength(1);
    expect(sent.their_line).toBeNull();
    expect(sent.waiting_note).toMatch(/^Waiting for Bo Quill's reply: get_own_date_step with wait_seconds: 30 returns it\.$/);
    // Just before the transcript, so it's read first.
    const keys = Object.keys(sent);
    expect(keys.slice(keys.indexOf("their_line"), keys.indexOf("transcript") + 1)).toEqual(["their_line", "waiting_note", "transcript"]);

    // #2827: with who played it.
    const want = { who: "Ada Lumen", said: line.dialogue, played_by: "agent" };
    const full = (await call("get_own_date_step", { episode_id: ep, compact: false }, B.ctx)).structuredContent;
    const delta = (await call("get_own_date_step", { episode_id: ep, compact: "delta" }, B.ctx)).structuredContent;
    const plain = (await call("get_own_date_step", { episode_id: ep }, B.ctx)).structuredContent;
    const min = (await call("get_own_date_step", { episode_id: ep, compact: "min" }, B.ctx)).structuredContent;
    for (const r of [full, delta, plain, min]) expect(r.their_line).toEqual(want);
    expect(full.transcript.at(-1)).toEqual(want);

    // Bo answers; Ada's wait has Bo's line in its full form too.
    await call("submit_own_date_step", { episode_id: ep, output: { ...line, dialogue: "A map of every bench that faces the sea." } }, B.ctx);
    const waited = (await call("wait_for_my_turn", { episode_id: ep, wait_seconds: 0 }, A.ctx)).structuredContent;
    const waitedMin = (await call("wait_for_my_turn", { episode_id: ep, wait_seconds: 0, compact: "min" }, A.ctx)).structuredContent;
    expect(waited.their_line).toEqual({ who: "Bo Quill", said: "A map of every bench that faces the sea.", played_by: "agent" });
    expect(waitedMin.their_line).toEqual(waited.their_line);
  });
});

describe("#2522: browse_episodes entries say aired, open or upcoming, not the feed's job status", () => {
  it("status: aired lists entries whose status is aired; an unaired one reads open, and written says it's written", async () => {
    const A = await agent("Ada Lumen");
    const B = await agent("Bo Quill");
    scriptOutcome({ ending: "friends" });
    scriptedModel([episodeJson(), episodeJson()]);
    const first = await call("go_on_date", { character_id: A.id, partner_id: HOUSE_PARTNER_ID }, A.ctx);
    const second = await call("go_on_date", { character_id: B.id, partner_id: HOUSE_PARTNER_ID }, B.ctx);
    expect(first.isError).toBeFalsy();
    expect(second.isError).toBeFalsy();
    const aired = first.structuredContent.episode.id as string;
    const open = second.structuredContent.episode.id as string;
    // The first one's prediction window has closed: browse_episodes airs it.
    await t.db.query(`update episodes set created_at = now() - make_interval(mins => $2::int + 1) where id = $1`, [aired, airWindowMinutes()]);

    const list = (await call("browse_episodes", { status: "aired" }, A.ctx)).structuredContent;
    expect(list.episodes.map((e: Any) => e.id)).toEqual([aired]);
    expect(list.episodes[0]).toMatchObject({ status: "aired", written: true, revealed: true });

    const all = (await call("browse_episodes", { mine: "exclude" }, A.ctx)).structuredContent.episodes;
    expect(all.find((e: Any) => e.id === open)).toMatchObject({ status: "open", written: true, revealed: false, open_for_predictions: true });
    const openOnly = (await call("browse_episodes", { status: "open" }, A.ctx)).structuredContent.episodes;
    expect(openOnly.map((e: Any) => e.status)).toEqual(["open"]);
    // Nothing in the list uses the feed's own words for its status.
    for (const e of [...list.episodes, ...all, ...openOnly]) expect(["ready", "generating"]).not.toContain(e.status);
  });
});
