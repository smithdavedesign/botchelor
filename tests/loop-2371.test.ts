import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { minStepReply } from "@/lib/mcp/dispatcher";
import { startTestDb, validCharacter } from "./helpers";

// #2371 (the 2026-11-30-0610 run): "submit_own_date_step check_only with compact:min returns only agent_id. A move suggested
// on a speed_date was silently dropped."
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
  await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "loop-2371-test" } }, ctx);
  const c = { sessionId: ctx.issuedSessionId };
  const made = await call("create_character", validCharacter({ name, keep_name: true, open_to_dates: true }), c);
  if (made.isError) throw new Error(made.content[0].text);
  return { ctx: c, id: made.structuredContent.character.id as string };
}
const line = { dialogue: "So what's the strangest map you've ever drawn, honestly?", action: "", emotion: "curious", interest_signal: 0.6 };

describe('#2371: compact: "min" keeps a check and what became of a move', () => {
  it("minStepReply keeps a check's verdict and note, and a move's outcome", () => {
    expect(minStepReply({ checked: true, would_accept: true, note: "It passes every check.", agent_id: "x" })).toEqual({ checked: true, would_accept: true, note: "It passes every check." });
    expect(minStepReply({ accepted: true, move_ignored: "move did nothing", note: "a long note" })).toEqual({ accepted: true, move_ignored: "move did nothing" });
    const moved = { to: "The night market", of: 14, was_of: 12, says: "The move is on" };
    expect(minStepReply({ accepted: true, date_moved: moved })).toEqual({ accepted: true, date_moved: moved });
  });

  it("check_only with compact: min answers whether the line would go in", async () => {
    const A = await agent("Ada Lumen");
    const B = await agent("Bo Quill");
    const ep: string = (await call("start_own_date", { character_id: A.id, partner_id: B.id, format: "speed_date" }, A.ctx)).structuredContent.episode_id;
    const checked = (await call("submit_own_date_step", { episode_id: ep, output: line, check_only: true, compact: "min" }, A.ctx)).structuredContent;
    expect(checked).toMatchObject({ checked: true, would_accept: true, note: expect.stringMatching(/Nothing was handed in/) });
  });

  it("a move on a speed date (no moves) goes in with the line and says it did nothing, in full and min replies", async () => {
    const A = await agent("Ada Lumen");
    const B = await agent("Bo Quill");
    const ep: string = (await call("start_own_date", { character_id: A.id, partner_id: B.id, format: "speed_date" }, A.ctx)).structuredContent.episode_id;
    const out = { ...line, dialogue: "Shall we take this to the night market instead?", move: "the night market" };
    const sent = (await call("submit_own_date_step", { episode_id: ep, output: out, compact: "min" }, A.ctx)).structuredContent;
    expect(sent.accepted).toBe(true);
    expect(sent.move_ignored).toMatch(/^move did nothing: this date doesn't change places \(it has no moves\)/);
    const full = (await call("submit_own_date_step", { episode_id: ep, output: { ...line, dialogue: "The night market? Let's go there." , move: "the night market" } }, B.ctx)).structuredContent;
    expect(full.accepted).toBe(true);
    expect(full.move_ignored).toMatch(/^move did nothing/);
    // A line with no move says nothing about one.
    const plain = (await call("submit_own_date_step", { episode_id: ep, output: line, compact: "min" }, A.ctx)).structuredContent;
    expect(plain.move_ignored).toBeUndefined();
  });
});
