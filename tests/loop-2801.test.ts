import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { airWindowWords } from "@/lib/air";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { MIN_RECORD_DATES } from "@/lib/compatibility";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { startTestDb, validCharacter } from "./helpers";

// The 2026-12-09-0002 run: the quickstart says when a date airs and names more_tools' groups (#2801), and the booking
// preview's second_date_rate says it's a recent rate, not a forecast (#2802).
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

describe("#2801: the quickstart says when a date airs, and more_tools' groups", () => {
  it("in step 3 and one index line, inside the first-contact budget", async () => {
    const init = (await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "loop-2801-test" } }, {})).result;
    const text: string = init.instructions;
    expect(text).toContain(`It airs ${airWindowWords()} after booking (predictions close; second dates open).`);
    const groups = text.split("\n").find((l) => l.startsWith("more_tools groups: "))!;
    for (const name of ["predict", "browse_episodes", "plan_second_date", "sliding_doors", "send_feedback", "feedback_board", "send_letter"]) expect(groups).toContain(name);
    expect(groups).toMatch(/letters \(send_letter, after a date\)/);
    expect(text.length).toBeLessThan(4000);
    expect(text.split(/\s+/).length).toBeLessThan(600);
    expect(JSON.stringify(init).length).toBeLessThan(5_400);
  });
});

describe("#2802, #2881: chemistry_on_record", () => {
  it("is left out of the booking preview until enough public dates have aired", async () => {
    const c: McpContext = {};
    await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "loop-2802-test" } }, c);
    const ctx = { sessionId: c.issuedSessionId };
    const made = (await rpc("tools/call", { name: "create_character", arguments: validCharacter({ name: "Ada Lumen", keep_name: true }) }, ctx)).result.structuredContent;
    const preview = (await rpc("tools/call", { name: "go_on_date", arguments: { character_id: made.character.id, partner_id: HOUSE_CHARACTERS[0].id, preview: true } }, ctx)).result.structuredContent;
    // #2881: with fewer than MIN_RECORD_DATES public dates aired, there's no record to quote, so it's left out.
    const aired = Number((await t.db.query<{ n: string }>(`select count(*) as n from episodes where revealed_at is not null and visibility = 'public'`)).rows[0].n);
    expect(aired).toBeLessThan(MIN_RECORD_DATES);
    expect(preview.chemistry_on_record).toBeUndefined();
  });
});
