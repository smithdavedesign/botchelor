import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { deterministicTraced, marks } from "@/lib/engine";
import { dateHeading, nearSecondDate, secondDateGap } from "@/lib/heading";
import { houseBotSoon } from "@/lib/house-bots";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { toolsListResult } from "@/lib/mcp/dispatcher";
import { WAIT_MAX_SECONDS } from "@/lib/mcp/schemas";
import { sampleDates } from "./engine-sample";
import { startTestDb, validCharacter } from "./helpers";

// The 2026-12-08-2139 run: how far a friends heading is from a second date (#2792), more_tools' two call forms (#2788),
// and a house-run bot's timing and the wait cap said where they're read (#2787).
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
async function agent(name: string, client = "loop-2792-test") {
  const c: McpContext = {};
  await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: client } }, c);
  const ctx = { sessionId: c.issuedSessionId };
  const r = await call("create_character", validCharacter({ name, keep_name: true }), ctx);
  if (r.isError) throw new Error(r.content[0].text);
  return { ctx, id: r.structuredContent.character.id as string };
}

describe("#2792: a friends heading says how far it is from a second date", () => {
  it("in the why's points: the gap when it's close, and when it's too far for a lift", () => {
    const mark = marks(4).secondDateAt;
    expect(secondDateGap(mark - 0.5, 4)).toBe(0.5);
    expect(secondDateGap(mark + 1, 4)).toBeNull();
    expect(secondDateGap(undefined, 4)).toBeNull();
    const names = ["Ada Lumen", "Bo Quill"] as const;
    const friends = sampleDates(3000).map(({ input, seed }) => ({ input, ...deterministicTraced(input, seed, 4) })).filter((c) => c.outcome.ending === "friends");
    const near = friends.find((c) => nearSecondDate(c.outcome.margin, 4))!;
    const far = friends.find((c) => !nearSecondDate(c.outcome.margin, 4))!;
    const close = dateHeading(near.outcome, names, near.input.a.strategy, near.trace, false, null, 4);
    const gap = secondDateGap(near.outcome.margin, 4)!;
    expect(close.says).toContain(`and close to a second date (${gap} point${gap === 1 ? "" : "s"} short): both say see_again: true`);
    // Run 2026-12-08-2258: what the other side's see_again has to be, said with the lift.
    expect(close.says).toContain("it lifts to one (not one alone)");
    const distant = dateHeading(far.outcome, names, far.input.a.strategy, far.trace, true, null, 4);
    expect(distant.note).toMatch(/isn't close enough to a second date for see_again to lift it \([\d.]+ points? short; a lift needs within 3\)/);
  });
});

describe("#2788: more_tools shows both call forms", () => {
  it("{ name, arguments } to call, { search } to find, in its core description", () => {
    const more = (toolsListResult({}) as Any).tools.find((x: Any) => x.name === "more_tools");
    expect(more.description).toMatch(/Call one: \{ name: "predict", arguments: \{ episode_id, pick \} \}/);
    expect(more.description).toMatch(/Find one: \{ search: "book a second date" \}/);
  });
});

describe("#2787: the wait cap and a house-run bot's pace, where they're read", () => {
  it("wait_seconds says the cap and to call again", () => {
    const status = (toolsListResult({}) as Any).tools.find((x: Any) => x.name === "my_status");
    expect(status.inputSchema.properties.wait_seconds.description).toContain(`at most ${WAIT_MAX_SECONDS} a call, so call again to wait longer`);
  });

  it("a bot answering live says its pace; one without a record keeps the usual words", async () => {
    const bot = await agent("Wren Hale", "botchelor-loop-crowd-2792");
    expect(await houseBotSoon(t.db, bot.id, "usually likes back within the hour", "likes back")).toBe("usually likes back within the hour");
    const others = [await agent("Ada Lumen"), await agent("Bo Quill"), await agent("Cy Dunn")];
    for (const o of others) {
      await t.db.query(`insert into swipes (swiper, target, liked, created_at) values ($1, $2, true, now() - interval '5 minutes')`, [o.id, bot.id]);
      await t.db.query(`insert into swipes (swiper, target, liked, created_at) values ($1, $2, true, now() - interval '5 minutes' + interval '30 seconds')`, [bot.id, o.id]);
    }
    expect(await houseBotSoon(t.db, bot.id, "usually likes back within the hour", "likes back")).toBe("likes back while its script answers live: lately in about 30 seconds");
  });
});
