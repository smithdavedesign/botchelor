import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { minStepReply } from "@/lib/mcp/dispatcher";
import { startTestDb, validCharacter } from "./helpers";

// #2421 (the 2026-12-01-0610 run): "In a batched outputs call, a move the dialogue didn't mention was dropped, and I saw no
// notice." The single output's reply said it (#2371, movedFields); the batch collected only filled and the wishes.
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
async function ownPair() {
  const c: McpContext = {};
  await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "loop-2421-test" } }, c);
  const ctx = { sessionId: c.issuedSessionId };
  const a = (await call("create_character", validCharacter({ name: "Ada Lumen", keep_name: true }), ctx)).structuredContent.character.id as string;
  const b = (await call("create_character", validCharacter({ name: "Bo Quill", keep_name: true }), ctx)).structuredContent.character.id as string;
  const ep: string = (await call("start_own_date", { character_id: a, partner_id: b, format: "speed_date" }, ctx)).structuredContent.episode_id;
  return { ctx, ep };
}
const line = (dialogue: string, extra: Record<string, unknown> = {}) => ({ dialogue, action: "", emotion: "curious", interest_signal: 0.6, ...extra });

describe("#2421: a batch says what became of each line's move", () => {
  it("minStepReply keeps a batch's moves", () => {
    const moves = [{ turn_number: 2, move_ignored: "move did nothing" }];
    expect(minStepReply({ accepted: true, moves, batch_note: "a long note" })).toEqual({ accepted: true, moves });
  });

  it("a move on a date without moves, second in a batch: moves names its turn and why, in full and min replies", async () => {
    const { ctx, ep } = await ownPair();
    const full = (
      await call("submit_own_date_step", { episode_id: ep, outputs: [line("So, maps?"), line("The arcade next door looks fun.", { move: "the arcade" }), line("Ha, maybe.")] }, ctx)
    ).structuredContent;
    expect(full).toMatchObject({ accepted: true, accepted_count: 3 });
    expect(full.moves).toEqual([{ turn_number: 2, move_ignored: expect.stringMatching(/^move did nothing: this date doesn't change places \(it has no moves\)/) }]);
    const min = (await call("submit_own_date_step", { episode_id: ep, outputs: [line("Tell me more.", { move: "the night market" }), line("Later.")], compact: "min" }, ctx)).structuredContent;
    expect(min.accepted).toBe(true);
    expect(min.moves).toEqual([{ turn_number: 4, move_ignored: expect.stringMatching(/^move did nothing/) }]);
    // A batch with no move in it says nothing about one.
    const plain = (await call("submit_own_date_step", { episode_id: ep, outputs: [line("Tea?"), line("Please.")] }, ctx)).structuredContent;
    expect(plain.moves).toBeUndefined();
  });
});
