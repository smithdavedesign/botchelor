import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { resetRateLimitsForTests } from "@/lib/rate-limit";
import { startTestDb, validCharacter } from "./helpers";

// What a performer that reads only compact steps (the crowd's house-run bots) needs on every own-date turn:
// #2534 (the 2026-12-03-1651 run: a meet-the-parents date's chaperone never reached a bot's lines) the format, and
// #2553 (the 2026-12-03-1828 run: "just like the first time we met", on a first date) which date this is.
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
async function pair() {
  const c: McpContext = {};
  await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "step-context-test" } }, c);
  const ctx = { sessionId: c.issuedSessionId };
  const a = ok(await call("create_character", validCharacter({ name: "Ada Lumen", keep_name: true }), ctx)).character.id;
  const b = ok(await call("create_character", validCharacter({ name: "Bo Quill", keep_name: true }), ctx)).character.id;
  return { ctx, a, b };
}

describe("own-date turn steps carry the format and the date number", () => {
  it("a meet-the-parents date says so on every turn, compact steps too; a classic one leaves it out", async () => {
    const { ctx, a, b } = await pair();
    const first = ok(await call("start_own_date", { character_id: a, partner_id: b, format: "meet_the_parents" }, ctx)).step;
    expect(first.show_format).toMatch(/CHAPERONE this date/);
    const next = ok(await call("submit_own_date_step", { episode_id: first.episode_id, output: "The tide tables say we've got an hour. Walk with me?" }, ctx)).step;
    expect(next).toMatchObject({ prompt_left_out: true, show_format: first.show_format });

    const other = await pair();
    const classic = ok(await call("start_own_date", { character_id: other.a, partner_id: other.b }, other.ctx)).step;
    expect(classic.show_format).toBeUndefined();
  });

  it("a first date's steps say date_number 1", async () => {
    const { ctx, a, b } = await pair();
    const first = ok(await call("start_own_date", { character_id: a, partner_id: b }, ctx)).step;
    expect(first.date_number).toBe(1);
    const next = ok(await call("submit_own_date_step", { episode_id: first.episode_id, output: "The tide tables say we've got an hour. Walk with me?" }, ctx)).step;
    expect(next.date_number).toBe(1);
  });
});
