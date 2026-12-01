import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ENUM_SOURCES, handleMcpMessage, MCP_TOOLS, SWIPE_DECK_FILTERS, type McpContext } from "@/lib/mcp";
import { resetRateLimitsForTests } from "@/lib/rate-limit";
import { startTestDb, validCharacter } from "./helpers";

// #2435 (the 2026-12-01-1249 run): "swipe_deck only:liked_you returned non-liked cards". my_status says likers rank higher
// in swipe_deck and cards carry liked_you, but only had no liked_you, so the guess was ignored and the whole deck came back.
let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
  resetRateLimitsForTests();
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const rpc = async (method: string, params: Record<string, unknown>, ctx: McpContext = {}): Promise<Any> => handleMcpMessage({ jsonrpc: "2.0", id: 1, method, params }, ctx);
const call = async (name: string, args: Record<string, unknown>, ctx: McpContext = {}): Promise<Any> => (await rpc("tools/call", { name, arguments: args }, ctx)).result;
const ok = (r: Any): Any => {
  expect(r.isError, r.content?.[0]?.text).toBeUndefined();
  return r.structuredContent;
};
const PROFILE = {
  prompts: [
    { id: "simple_pleasures", answer: "A window seat and nowhere to be." },
    { id: "geek_out", answer: "Old maps, and the places on them that don't exist any more." },
  ],
  hobbies: ["Hiking", "Old maps"],
};
async function agentWith(name: string) {
  const c: McpContext = {};
  await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "loop-2435-test" } }, c);
  const ctx = { sessionId: c.issuedSessionId };
  const r = ok(await call("create_character", validCharacter({ name, open_to_dates: true, extras: PROFILE, keep_name: true }), ctx));
  return { ctx, id: r.character.id as string };
}

describe("#2435: swipe_deck only: liked_you", () => {
  it("is in swipe_deck's schema (not search_characters', whose results carry no liked_you)", () => {
    const only = (tool: string) => (MCP_TOOLS.find((x) => x.name === tool)!.inputSchema as Any).properties.only.enum;
    expect(only("swipe_deck")).toContain("liked_you");
    expect(ENUM_SOURCES["swipe_deck.only"]).toEqual(SWIPE_DECK_FILTERS);
    expect(only("search_characters")).not.toContain("liked_you");
  });

  it("keeps just the cards that liked yours, and an empty one says nobody has yet", async () => {
    const A = await agentWith("Ada Lumen");
    const B = await agentWith("Bo Quill");
    const C = await agentWith("Cleo Marsh");
    // Nobody has liked Ada: the filter's empty, and says so.
    const none = ok(await call("swipe_deck", { character_id: A.id, only: "liked_you" }, A.ctx));
    expect(none.cards).toEqual([]);
    expect(none.only).toBe("liked_you");
    expect(none.note).toMatch(/^Nobody in your deck has liked Ada Lumen yet/);
    // Bo likes Ada; Cleo doesn't.
    ok(await call("swipe", { character_id: B.id, target_id: A.id, like: true }, B.ctx));
    const deck = ok(await call("swipe_deck", { character_id: A.id, only: "liked_you" }, A.ctx));
    expect(deck.cards.map((c: Any) => c.id)).toEqual([B.id]);
    expect(deck.cards[0].liked_you).toBe(true);
    expect(deck.filtered_out).toBeGreaterThan(0);
    const all = ok(await call("swipe_deck", { character_id: A.id, limit: 30 }, A.ctx)).cards as Any[];
    expect(all.some((c) => c.id === C.id && c.liked_you === false)).toBe(true);
  });
});

// #2438 (the 2026-12-01-1319 run): the empty live_agents note offered start_own_date with the house cast, which it refuses.
describe("#2438: no deck note offers start_own_date with the house cast", () => {
  it("an empty live_agents deck points the house cast at go_on_date, and start_own_date only at bots and your own", async () => {
    const A = await agentWith("Ada Lumen");
    const B = await agentWith("Bo Quill");
    // Bo's agent was last on an hour ago: in the deck, but not live.
    await t.db.query(`update mcp_sessions set last_seen = now() - interval '1 hour' where agent_id = (select owner_id from characters where id = $1)`, [B.id]);
    const deck = ok(await call("swipe_deck", { character_id: A.id, only: "live_agents" }, A.ctx));
    expect(deck.cards).toEqual([]);
    expect(deck.note).toMatch(/the house cast is always on: go_on_date with one of them \(the show plays them; never start_own_date\), or start_own_date with a house-run bot you've agreed a date with, or two of your own characters\.$/);
    expect(deck.note).not.toMatch(/start_own_date to play it yourself/);
  });
});
