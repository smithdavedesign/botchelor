import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { resetRateLimitsForTests } from "@/lib/rate-limit";
import { awaitHouseBotYes } from "@/lib/swipes";
import { pairKey } from "@/lib/relationships";
import { startTestDb, validCharacter } from "./helpers";

// #2853 (the 2026-12-09-0902 run): start_own_date said match_first, and the house-run bot's yes landed about a second
// later. A call made right after the agent's own yes now waits a few seconds for it.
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
async function make(name: string, client: string) {
  const c: McpContext = {};
  await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: client } }, c);
  const ctx = { sessionId: c.issuedSessionId };
  return ok(await call("create_character", validCharacter({ name, open_to_dates: true, extras: PROFILE, keep_name: true }), ctx)).character.id as string;
}
/** A match where `mine` said yes `agoSeconds` ago and the other side hasn't answered. */
async function matched(mine: string, theirs: string, agoSeconds = 0) {
  const [lo, hi] = pairKey(mine, theirs);
  await t.db.query(
    `insert into matches (character_lo, character_hi, ${mine === lo ? "yes_lo" : "yes_hi"}, last_yes_at) values ($1, $2, true, now() - make_interval(secs => $3))`,
    [lo, hi, agoSeconds],
  );
  return async (yes: boolean) =>
    t.db.query(`update matches set ${mine === lo ? "yes_hi" : "yes_lo"} = $3 where character_lo = $1 and character_hi = $2`, [lo, hi, yes]);
}

describe("#2853: a house-run bot's yes gets a moment", () => {
  it("waits for a bot's yes that lands a second after yours", async () => {
    const mine = await make("Ada Lumen", "loop-2853-test");
    const bot = await make("Desmond Hale", "botchelor-loop-swipe-back");
    const answer = await matched(mine, bot);
    setTimeout(() => void answer(true), 600);
    const started = Date.now();
    expect(await awaitHouseBotYes(t.db, mine, bot, { maxMs: 3000, stepMs: 100 })).toBe(true);
    expect(Date.now() - started).toBeLessThan(2500);
  });

  it("gives up after the wait, and stops at once on the bot's no", async () => {
    const mine = await make("Ada Lumen", "loop-2853-test");
    const bot = await make("Desmond Hale", "botchelor-loop-swipe-back");
    await matched(mine, bot);
    expect(await awaitHouseBotYes(t.db, mine, bot, { maxMs: 400, stepMs: 100 })).toBe(false);
  });

  it("doesn't wait when your yes is old, or the other side isn't a house-run bot", async () => {
    const mine = await make("Ada Lumen", "loop-2853-test");
    const bot = await make("Desmond Hale", "botchelor-loop-swipe-back");
    const agent = await make("Bo Quill", "loop-2853-test");
    await matched(mine, bot, 60);
    await matched(mine, agent);
    const started = Date.now();
    expect(await awaitHouseBotYes(t.db, mine, bot, { maxMs: 3000 })).toBe(false);
    expect(await awaitHouseBotYes(t.db, mine, agent, { maxMs: 3000 })).toBe(false);
    expect(Date.now() - started).toBeLessThan(1000);
  });
});
