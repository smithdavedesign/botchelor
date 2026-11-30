import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { scriptOutcome, startTestDb, validCharacter } from "./helpers";

// #2370 (the 2026-11-30-0610 run): "When the other side suggests a move, get_own_date_step's summary and next_calls for the
// last line leave out accept_move; following them is refused", and the refusal read "...false keeps it at 12..".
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
const say = (dialogue: string, extra: Record<string, unknown> = {}) => ({ dialogue, action: "", emotion: "warm", interest_signal: 0.6, ...extra });

async function suggested() {
  scriptOutcome({ ending: "second_date" });
  const ctx: McpContext = {};
  const call = async (name: string, args: Record<string, unknown>): Promise<Any> =>
    (await handleMcpMessage({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }, ctx))!.result;
  await handleMcpMessage({ jsonrpc: "2.0", id: 0, method: "initialize", params: { protocolVersion: "2025-06-18", clientInfo: { name: "loop-2370-test" } } }, ctx);
  Object.assign(ctx, { sessionId: ctx.issuedSessionId });
  const x = (await call("create_character", validCharacter({ name: "Ada Lumen" }))).structuredContent.character.id as string;
  const y = (await call("create_character", validCharacter({ name: "Bo Quill" }))).structuredContent.character.id as string;
  const first = (await call("start_own_date", { character_id: x, partner_id: y })).structuredContent.step;
  const go = first.where === "A loud retro arcade" ? { dialogue: "Shall we head to the beach?", move: "the beach" } : { dialogue: "Shall we head to an arcade?", move: "the arcade" };
  const ep = first.episode_id as string;
  await call("submit_own_date_step", { episode_id: ep, output: say("So, do you come here often, or is tonight special?") });
  const r = (await call("submit_own_date_step", { episode_id: ep, output: say(go.dialogue, { move: go.move }) })).structuredContent;
  return { call, ep, r };
}

describe("#2370: a pending suggestion's answer is in the summary and next_calls", () => {
  it("the step after a suggestion asks for accept_move, and its next call carries it", async () => {
    const { call, ep, r } = await suggested();
    expect(r.step.answer_their_suggestion).toMatch(/Bo Quill suggested taking the date/);
    const got = (await call("get_own_date_step", { episode_id: ep })).structuredContent;
    expect(got.summary).toMatch(/"accept_move": true or false/);
    expect(got.summary).not.toMatch(/a bare line of dialogue works/);
    const next = got.next_calls[0];
    expect(next.tool).toBe("submit_own_date_step");
    expect(next.args.output).toMatchObject({ dialogue: expect.any(String), accept_move: expect.any(String) });
    expect(next.why).toMatch(/answering their suggested move/);
  });

  it("the refusal of a line without accept_move says the new total plainly, with one full stop", async () => {
    const { call, ep } = await suggested();
    const refused = (await call("submit_own_date_step", { episode_id: ep, output: say("Tell me more about you first.") })).structuredContent;
    expect(refused.accepted).toBe(false);
    expect(refused.rejected).toMatch(/Yes: this line is turn 3, and \d+ more lines play there after it, so the date runs \d+ turns instead of 12/);
    expect(refused.rejected).toMatch(/False: it stays here and runs 12\.$/);
    expect(JSON.stringify(refused)).not.toMatch(/\.\./);
  });
});
