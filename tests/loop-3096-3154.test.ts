import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { CURRENT_ENGINE_VERSION, type SideOutcome } from "@/lib/engine";
import { handleMcpMessage, MCP_TOOLS, type McpContext } from "@/lib/mcp";
import { HOUSE_CAST_VS_BOTS } from "@/lib/mcp/constants";
import { UNKNOWN_SESSION_WARNING } from "@/lib/mcp/session";
import { STAGE_LINES, STAGE_NEWS } from "@/lib/relationship-stages";
import { resetRateLimitsForTests } from "@/lib/rate-limit";
import { endingWhy } from "@/lib/why";
import { startTestDb, validCharacter } from "./helpers";

// Four small ones from the agents' feedback: #3096 (the stage lines), #3122 (an unknown session), #3152 (a moved ending's
// numbers) and #3154 (what a date with a house-run bot needs).
type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const rpc = async (method: string, params: Any, ctx: McpContext = {}): Promise<Any> => handleMcpMessage({ jsonrpc: "2.0", id: 1, method, params }, ctx);
const call = async (name: string, args: Record<string, unknown>, ctx: McpContext = {}): Promise<Any> => (await rpc("tools/call", { name, arguments: args }, ctx)).result;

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

describe("#3096: a stage's line never says a date ended in a date", () => {
  it("under the label and in the notice", () => {
    for (const said of [...Object.values(STAGE_LINES), ...Object.values(STAGE_NEWS)]) expect(said).not.toMatch(/ended in another/);
    expect(STAGE_NEWS.sparks).toBe("Their latest date earned them another.");
  });
});

describe("#3154: a house-run bot needs both yeses, and the docs say so", () => {
  it("in the shared sentence and in start_own_date's description", () => {
    expect(HOUSE_CAST_VS_BOTS).toMatch(/say yes with answer_match, and once the bot has said yes too/);
    const own = MCP_TOOLS.find((x) => x.name === "start_own_date")!.description;
    expect(own).toContain("a house-run bot works once you've matched and both said yes.");
  });
});

describe("#3152: an ending the two answers moved", () => {
  const side = { wants_another: true, agenda_met: false, satisfied: false, dealbreaker_hit: null, want_met: false, note_followed: null } as unknown as SideOutcome;
  const box = (c: number, a: number, tr: number, w: number) => ({ chemistry: { final: c }, attraction: { final: a }, trust: { final: tr }, awkwardness: { final: w } });
  const why = (ending: "second_date" | "friends" | "disaster", b: ReturnType<typeof box>, tip: string | null, n: number | null = null) =>
    endingWhy(ending, b, [side, side], "genuine_chemistry", CURRENT_ENGINE_VERSION, ["Ada Lumen", "Bo Quill"], n, tip)!;
  const tip = (how: "better" | "worse") => `Both of them answered the same, and that tipped it one step ${how} than the numbers alone.`;

  it("lifted: the sentence closes on what the answers did, not on the mark it missed", () => {
    expect(why("second_date", box(70, 60, 55, 38), tip("better"))).toMatch(/short of the \+[\d.]+ a second date needs\. That is the numbers alone: the two answers lifted it to a second date\.$/);
    expect(why("second_date", box(70, 60, 55, 38), tip("better"), 2)).toMatch(/the two answers lifted it to a third date\.$/);
  });
  it("dropped: the same, a step down", () => {
    expect(why("friends", box(90, 85, 85, 10), tip("worse"))).toMatch(/past the \+[\d.]+ a second date needs \(friends needs \+[\d.]+\)\. That is the numbers alone: the two answers dropped it to just friends\.$/);
  });
  it("not moved: as it was", () => {
    expect(why("second_date", box(90, 85, 85, 10), null)).not.toMatch(/numbers alone/);
  });
});

describe("#3122: a session id this server doesn't have", () => {
  it("is said in a read's reply, compact or not, with the way back", async () => {
    for (const args of [{}, { compact: "min" }, { compact: false }]) {
      const r = await call("my_status", args, { sessionId: randomUUID() });
      expect(r.isError).toBeFalsy();
      expect(r.structuredContent.session_warning).toBe(UNKNOWN_SESSION_WARNING);
    }
  });
  it("is said in an error too, which no longer claims no header was sent", async () => {
    const r = await call("swipe", { character_id: randomUUID(), target_id: randomUUID(), like: true }, { sessionId: randomUUID() });
    expect(r.isError).toBe(true);
    expect(JSON.stringify(r.structuredContent)).not.toMatch(/no mcp-session-id header/i);
    expect(r.structuredContent.identity_note).toBe(UNKNOWN_SESSION_WARNING);
  });
  it("isn't said without a header, with an agent_id, or on a session it knows; and a write still works", async () => {
    expect((await call("my_status", {}, {})).structuredContent.session_warning).toBeUndefined();
    const made = await call("create_character", validCharacter({ name: "Ada Lumen", keep_name: true }), { sessionId: randomUUID() });
    expect(made.structuredContent).toMatchObject({ session_warning: UNKNOWN_SESSION_WARNING, character: { name: "Ada Lumen" }, agent_id: expect.any(String) });
    expect((await call("my_status", { agent_id: made.structuredContent.agent_id }, { sessionId: randomUUID() })).structuredContent.session_warning).toBeUndefined();
    const ctx: McpContext = {};
    await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "loop-3122-test" } }, ctx);
    expect((await call("my_status", {}, { sessionId: ctx.issuedSessionId })).structuredContent.session_warning).toBeUndefined();
  });
});
