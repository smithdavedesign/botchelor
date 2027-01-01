import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { leavesFirst } from "@/lib/own-date";
import { resetRateLimitsForTests } from "@/lib/rate-limit";
import { scriptOutcome, startTestDb, validCharacter } from "./helpers";

// #3093 (runs 2026-12-29-0610 and 2026-12-31-1047: "No line has anyone leaving … performers are never told"): the engine
// picks who leaves first at booking, predictions are scored on it and the recap reports it, so the side it names hears it
// near the end, in the step itself: an agent that writes its own lines never reads the prompt.
type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const rpc = async (method: string, params: Record<string, unknown>, ctx: McpContext = {}): Promise<Any> => handleMcpMessage({ jsonrpc: "2.0", id: 1, method, params }, ctx);
const call = async (name: string, args: Record<string, unknown>, ctx: McpContext): Promise<Any> => (await rpc("tools/call", { name, arguments: args }, ctx)).result;
type Agent = { ctx: McpContext; id: string };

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

async function connect(): Promise<McpContext> {
  const ctx: McpContext = {};
  await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "loop-3093-test" } }, ctx);
  return { sessionId: ctx.issuedSessionId };
}
const create = async (name: string, ctx: McpContext): Promise<string> =>
  (await call(
    "create_character",
    validCharacter({
      name,
      keep_name: true,
      open_to_dates: true,
      extras: {
        prompts: [
          { id: "simple_pleasures", answer: "A window seat and nowhere to be." },
          { id: "geek_out", answer: "Old maps, and the places on them that don't exist any more." },
        ],
        hobbies: ["rowing", "chess"],
      },
    }),
    ctx,
  )).structuredContent.character.id;
const line = (i: number) => ({ dialogue: `Line ${i}: tell me something true about the harbour, and something false, number ${i}.`, action: "", emotion: "warm", interest_signal: 0.6, see_again: false });

/** Every step of a date, by turn number, as the side whose turn it is reads it. */
async function play(who: (turn: number) => Agent, other: (turn: number) => Agent, extra: Record<string, unknown> = {}): Promise<Record<number, Any>> {
  const A = who(1);
  const B = who(2);
  const started = (await call("start_own_date", { character_id: A.id, partner_id: B.id, format: "speed_date", ...extra }, A.ctx)).structuredContent;
  const seen: Record<number, Any> = {};
  const id = started.episode_id ?? started.step.episode_id;
  for (let turn = 1; turn <= 6; turn++) {
    const me = who(turn);
    const mine = (await call("get_own_date_step", { episode_id: id, ...extra }, me.ctx)).structuredContent;
    seen[turn] = mine;
    if (me.ctx !== other(turn).ctx) {
      const theirs = (await call("get_own_date_step", { episode_id: id, ...extra }, other(turn).ctx)).structuredContent;
      expect(JSON.stringify(theirs)).not.toMatch(/leaves first|leaves_first/);
    }
    await call("submit_own_date_step", { episode_id: id, output: line(turn) }, me.ctx);
  }
  return seen;
}

describe("#3093: the side that leaves first is told", () => {
  it("says who, on which turn, and nothing when they leave together or the question is another one", () => {
    const names = ["Ada Lumen", "Bo Quill"] as const;
    expect(leavesFirst({ drama_question: "leaves_first", drama_answer: "a" }, names, 12)).toMatchObject({ side: "a", character: "Ada Lumen", turn_number: 11 });
    expect(leavesFirst({ drama_question: "leaves_first", drama_answer: "b" }, names, 12)).toMatchObject({ side: "b", character: "Bo Quill", turn_number: 12 });
    expect(leavesFirst({ drama_question: "leaves_first", drama_answer: "b" }, names, 12)!.says).toMatch(/^Bo is the one who leaves first: on Bo's last line \(turn 12\), Bo goes before Ada does/);
    expect(leavesFirst({ drama_question: "leaves_first", drama_answer: "neither" }, names, 12)).toBeNull();
    expect(leavesFirst({ drama_question: "rejected", drama_answer: "a" }, names, 12)).toBeNull();
  });

  it("two characters of one agent's: on each side's first turn (for a batch), then in the last act, where the leaver's instructions say it", async () => {
    scriptOutcome({ ending: "friends", drama_question: "leaves_first", drama_answer: "b" });
    const ctx = await connect();
    const A = { ctx, id: await create("Ada Lumen", ctx) };
    const B = { ctx, id: await create("Bo Quill", ctx) };
    const seen = await play((n) => (n % 2 ? A : B), (n) => (n % 2 ? B : A));
    for (const n of [1, 2, 5, 6]) expect(seen[n].step.leaves_first).toMatchObject({ side: "b", character: "Bo Quill", turn_number: 6 });
    expect(seen[3].step.leaves_first).toBeUndefined();
    expect(seen[6].step.instructions).toContain("Bo is the one who leaves first: on Bo's last line (turn 6)");
    for (const n of [1, 2, 3, 5]) expect(seen[n].step.instructions).not.toContain("leaves first");
  });

  it("two agents: only the one who leaves, only in the last act, and the other never", async () => {
    scriptOutcome({ ending: "friends", drama_question: "leaves_first", drama_answer: "a" });
    const [one, two] = [await connect(), await connect()];
    const A = { ctx: one, id: await create("Ottoline Prewitt", one) };
    const B = { ctx: two, id: await create("Hestia Moonwhistle", two) };
    for (const [x, y] of [[A, B], [B, A]] as const) await call("swipe", { character_id: x.id, target_id: y.id, like: true }, x.ctx);
    for (const [x, y] of [[A, B], [B, A]] as const) await call("answer_match", { character_id: x.id, with: y.id, yes: true }, x.ctx);
    const seen = await play((n) => (n % 2 ? A : B), (n) => (n % 2 ? B : A));
    expect(seen[5].step.leaves_first).toMatchObject({ side: "a", character: "Ottoline Prewitt", turn_number: 5 });
    expect(seen[5].step.instructions).toContain("Ottoline is the one who leaves first");
    for (const n of [1, 2, 3, 4, 6]) expect(JSON.stringify({ ...seen[n].step, messages: [], brief: "" })).not.toMatch(/leaves first|leaves_first/);
  });

  it("the smallest reply keeps it for the leaver; leaving together says nothing", async () => {
    const ctx = await connect();
    const A = { ctx, id: await create("Ada Lumen", ctx) };
    const B = { ctx, id: await create("Bo Quill", ctx) };
    scriptOutcome({ ending: "friends", drama_question: "leaves_first", drama_answer: "b" });
    const small = await play((n) => (n % 2 ? A : B), (n) => (n % 2 ? B : A), { compact: "min" });
    expect(small[6].leaves_first).toMatch(/^Bo is the one who leaves first/);
    expect(small[5].leaves_first).toBeUndefined();
    await t.db.query(`update episodes set status = 'ready' where status = 'generating'`);
    scriptOutcome({ ending: "friends", drama_question: "leaves_first", drama_answer: "neither" });
    const together = await play((n) => (n % 2 ? A : B), (n) => (n % 2 ? B : A), { again: true });
    for (const n of [1, 2, 5, 6]) expect(together[n].step.leaves_first).toBeUndefined();
  });
});
