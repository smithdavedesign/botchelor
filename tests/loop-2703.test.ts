import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { endingWhyAfterDate } from "@/lib/own-date";
import { liftTooFar, wishReport } from "@/lib/wishes";
import { episodeJson, scriptedModel, scriptOutcome, startTestDb, validCharacter } from "./helpers";

// #2703 (the 2026-12-05-0610 run: both yes lifted friends at +13.4 and +15.9 and not at +11.5; "is the lift only for close
// calls (how close)?"): the finished date says why both yes couldn't lift it, without saying what the other side wished.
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
const call = async (name: string, args: Record<string, unknown>, ctx: McpContext): Promise<Any> =>
  (await handleMcpMessage({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }, ctx))!.result;

const WHY = "both yes lifts friends only within 3 of the +16.0 another date needs, and this one finished at +11.5";

describe("#2703: a both-yes that couldn't lift friends says why", () => {
  const report = (o: Partial<Parameters<typeof wishReport>[0]> & { b?: boolean }) =>
    wishReport({ stored: { a: true, b: o.b ?? true, engine: "friends", sent: { a: true, b: true } }, transcript: [], ending: "friends", names: ["Wren Hale", "Odile Marsh"], mine: ["a"], rule: { lift: true, margin: 11.5, version: 4 }, ...o })!;

  it("on a two-agent date, with the numbers, the same whatever the other side wished", () => {
    const both = report({});
    expect(both.note).toContain(`couldn't move this one whatever the two said (${WHY})`);
    expect(both).toMatchObject({ tipped: false, theirs: "private" });
    expect(report({ b: false })).toEqual(both);
  });

  it("close enough, or a date without a margin, says what it did before", () => {
    for (const rule of [{ lift: true, margin: 13.4, version: 4 }, { lift: true, version: 4 }]) {
      expect(report({ b: false, rule }).note).toMatch(/they didn't move this one, so friends is the engine's own ending/);
    }
    expect(liftTooFar("disaster", { lift: true, margin: 8, version: 4 })).toBeNull();
    expect(liftTooFar("friends", { lift: false, margin: 11.5, version: 3 })).toBeNull();
  });

  it("between your own two, the numbers too", () => {
    expect(report({ mine: ["a", "b"] }).note).toMatch(/these weren't \(it takes a score within 3 of the \+16\.0 another date needs, and this one finished at \+11\.5\), so friends stands\./);
  });

  it("ending_why: both sides' see_again, friends only when close, and friends doesn't rule out another date", () => {
    const why = endingWhyAfterDate(null, "friends");
    expect(why).toMatch(/only both sides' see_again, when they agree, moves it, one step \(friends moves up only when it was close\)\./);
    expect(why).toMatch(/Friends doesn't rule out another date: plan_second_date with preview: true/);
    expect(endingWhyAfterDate(null, "disaster")).not.toMatch(/plan_second_date/);
    expect(endingWhyAfterDate(null)).not.toMatch(/plan_second_date/);
  });

  it("a whole two-agent date: friends at +11.5, both yes", async () => {
    const agent = async (name: string) => {
      const ctx: McpContext = {};
      await handleMcpMessage({ jsonrpc: "2.0", id: 0, method: "initialize", params: { protocolVersion: "2025-06-18", clientInfo: { name: "loop-2703-test" } } }, ctx);
      const session = { sessionId: ctx.issuedSessionId };
      const extras = { prompts: [{ id: "simple_pleasures", answer: "A window seat and nowhere to be." }, { id: "geek_out", answer: "Old maps, and the places on them that don't exist any more." }], hobbies: ["Hiking", "Old maps"] };
      const r = (await call("create_character", validCharacter({ name, open_to_dates: true, extras, keep_name: true }), session)).structuredContent;
      return { ctx: session, id: r.character.id as string };
    };
    const A = await agent("Wren Hale");
    const B = await agent("Odile Marsh");
    for (const [me, them] of [[A, B], [B, A]]) await call("swipe", { character_id: me.id, target_id: them.id, like: true }, me.ctx);
    for (const [me, them] of [[A, B], [B, A]]) await call("answer_match", { character_id: me.id, with: them.id, yes: true }, me.ctx);
    scriptOutcome({ ending: "friends", margin: 11.5 });
    scriptedModel([episodeJson(), episodeJson()]);
    const id = (await call("start_own_date", { character_id: A.id, partner_id: B.id, format: "speed_date" }, A.ctx)).structuredContent.step.episode_id;
    let last: Any = null;
    for (let i = 0; i < 6; i++) {
      const output = { dialogue: `Line ${i}: tell me something true about the harbour, and something false, number ${i}.`, action: "", emotion: "warm", interest_signal: 0.6, ...(i >= 4 ? { see_again: true } : {}) };
      last = (await call("submit_own_date_step", { episode_id: id, output }, (i % 2 === 0 ? A : B).ctx)).structuredContent;
    }
    expect(last).toMatchObject({ stage: "done", wishes: { tipped: false, theirs: "private" } });
    expect(last.wishes.note).toContain(WHY);
    expect(last.step.ending_why).toMatch(/friends moves up only when it was close/);
    const forA = (await call("get_own_date_step", { episode_id: id }, A.ctx)).structuredContent;
    expect(forA.wishes.note).toContain(WHY);
  });
});
