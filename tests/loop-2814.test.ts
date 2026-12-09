import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { airEpisode } from "@/lib/air";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { episodeJson, scriptedModel, scriptOutcome, startTestDb, validCharacter } from "./helpers";

// #2814 (the 2026-12-09-0217 loop run: plan_second_date's preview said the second date would be at the karaoke booth, from
// "Second date at the karaoke booth?", and start_own_date for the same pair dealt a comedy open mic). The
// booking of an own date read only a plan both had agreed to (a yes in the texts), never the plans after their last date
// that plan_second_date reads (lib/next-date-place.ts nextDatePlace), so a plan nobody had said yes to yet went unread.
// Now start_own_date reads the same rule: the plan wins over the show's deal, and the preview and start say so.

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
async function connect(): Promise<McpContext> {
  const c: McpContext = {};
  await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "loop-2814-test" } }, c);
  return { sessionId: c.issuedSessionId };
}
async function agent(name: string) {
  const ctx = await connect();
  const r = await call("create_character", validCharacter({ name, open_to_dates: true, keep_name: true }), ctx);
  if (r.isError) throw new Error(r.content[0].text);
  return { ctx, id: r.structuredContent.character.id as string, agentId: r.structuredContent.agent_id as string };
}
const venueOf = async (id: string) => (await t.db.query<{ venue: string }>(`select setup->>'venue' as venue from episodes where id = $1`, [id])).rows[0].venue;

/** Two agents' characters after an aired first date (at the pier), and a text since that plans the next one. */
async function afterFirstDate(text: string) {
  const A = await agent("Thaddeus Quill");
  const B = await agent("Ignatius Fernsby");
  scriptOutcome({ ending: "second_date" });
  scriptedModel([episodeJson(), episodeJson()]);
  const booked = await call("go_on_date", { character_id: A.id, partner_id: B.id }, A.ctx);
  if (booked.isError) throw new Error(booked.content[0].text);
  const first = booked.structuredContent.episode.id as string;
  await t.db.query(`update episodes set setup = jsonb_set(setup, '{venue}', '"pier_at_night"') where id = $1`, [first]);
  await airEpisode(t.db, first, A.agentId);
  const sent = await call("send_text", { character_id: B.id, to: A.id, text }, B.ctx);
  if (sent.isError) throw new Error(sent.content[0].text);
  return { A, B, first };
}

describe("#2814: start_own_date books where plan_second_date said", () => {
  it("a texted plan for the karaoke booth: the preview, the start and the booking all say the karaoke booth", async () => {
    const { A, B, first } = await afterFirstDate("Next time, the karaoke booth? I'll pick the worst duet.");
    const planned = (await call("plan_second_date", { episode_id: first, preview: true }, A.ctx)).structuredContent;
    expect(planned.second_date.plan_place_note).toMatch(/^Ignatius's plan in their texts after the date \("Next time, the karaoke booth\? I'll pick the worst duet\."\) reads as the show's set A karaoke booth/);

    const preview = (await call("start_own_date", { character_id: A.id, partner_id: B.id, preview: true }, A.ctx)).structuredContent;
    expect(preview.venue).toBe("A karaoke booth, one hour booked");
    expect(preview.venue_from).toBe("plans");
    expect(preview.venue_note).toMatch(/^Ignatius's plan in their texts after the date \("Next time, the karaoke booth\? I'll pick the worst duet\."\) reads as the show's set A karaoke booth, one hour booked, so that's where it's booked \(unless you pass place/);

    const started = (await call("start_own_date", { character_id: A.id, partner_id: B.id }, A.ctx)).structuredContent;
    expect(await venueOf(started.episode_id)).toBe("karaoke_booth");
    expect(started.where).toBe("A karaoke booth, one hour booked");
    expect(started.venue_from).toBe("plans");
    expect(started.venue_note).toMatch(/^Ignatius's plan in their texts after the date \("Next time, the karaoke booth\? I'll pick the worst duet\."\) reads as the show's set A karaoke booth, one hour booked, so that's where it was booked/);
  });

  it("a place named with place still wins over the plan", async () => {
    const { A, B } = await afterFirstDate("Next time, the karaoke booth? I'll pick the worst duet.");
    const started = (await call("start_own_date", { character_id: A.id, partner_id: B.id, place: "the night market" }, A.ctx)).structuredContent;
    expect(await venueOf(started.episode_id)).toBe("night_market");
    expect(started.venue_from).toBeUndefined();
  });

  it("a plan for the place their last date was at is no plan: the show deals somewhere new", async () => {
    const { A, B } = await afterFirstDate("Back to the pier at night next time?");
    const started = (await call("start_own_date", { character_id: A.id, partner_id: B.id }, A.ctx)).structuredContent;
    expect(await venueOf(started.episode_id)).not.toBe("pier_at_night");
    expect(started.venue_from).toBeUndefined();
  });
});
