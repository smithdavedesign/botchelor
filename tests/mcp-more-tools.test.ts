import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as mcpPost } from "@/app/api/mcp/route";
import { CORE_TOOL_ORDER, handleMcpMessage, PUBLIC_MCP_TOOLS, toolsListResult, type McpContext } from "@/lib/mcp";
import { CLASSIC_CORE_TOOL_ORDER, moreToolsLookup, unwrapMoreTools } from "@/lib/mcp/dispatcher";
import { resetRateLimitsForTests } from "@/lib/rate-limit";
import { BASE_URL, startTestDb } from "./helpers";

// 2.70.0 (2026-12-08): the default list is 16 tools, and more_tools finds and calls the rest.
type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const rpc = async (method: string, params: Any = {}, ctx: McpContext = {}): Promise<Any> => handleMcpMessage({ jsonrpc: "2.0", id: 1, method, params }, ctx);
const call = async (name: string, args: Any = {}, ctx: McpContext = {}): Promise<Any> => (await rpc("tools/call", { name, arguments: args }, ctx)).result;
async function connect(): Promise<McpContext> {
  const ctx: McpContext = {};
  await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "more-tools-test" } }, ctx);
  return { sessionId: ctx.issuedSessionId };
}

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

describe("the default list (2.70.0)", () => {
  it("is 16 tools, more_tools among them, under 32 KB", async () => {
    const list = (await rpc("tools/list")).result;
    expect(list.tools.map((x: Any) => x.name)).toEqual([...CORE_TOOL_ORDER]);
    expect(CORE_TOOL_ORDER.length).toBeLessThanOrEqual(16);
    expect(CORE_TOOL_ORDER).toContain("more_tools");
    expect(JSON.stringify(list.tools).length).toBeLessThan(32_000);
    expect(list.more_tools.how).toMatch(/more_tools/);
  });

  it("?tools=classic lists the 38 of before, and more_tools", async () => {
    expect(CLASSIC_CORE_TOOL_ORDER).toHaveLength(39);
    const classic = toolsListResult({}, { toolset: "classic" });
    expect((classic.tools as Any[]).map((x) => x.name)).toEqual([...CLASSIC_CORE_TOOL_ORDER]);
    expect((toolsListResult({ classic: true }).tools as Any[]).length).toBe(39);
  });
});

describe("more_tools", () => {
  it("with nothing, lists every other tool once, one line each", () => {
    const out = moreToolsLookup({}).data as Any;
    const listed = Object.values(out.more as Record<string, string[]>).flat().map((line) => line.split(/[ :]/)[0]);
    expect(listed.sort()).toEqual(PUBLIC_MCP_TOOLS.map((x) => x.name).filter((n) => !(CORE_TOOL_ORDER as readonly string[]).includes(n)).sort());
    expect(out.count).toBe(listed.length);
  });

  it("finds tools by what you want to do, in full, with the call to make", () => {
    const found = (moreToolsLookup({ search: "book a second date" }).data as Any).found;
    expect(found[0].name).toBe("plan_second_date");
    expect(found[0].inputSchema.properties).toHaveProperty("episode_id");
    expect(found[0].call_as).toMatchObject({ tool: "more_tools", args: { name: "plan_second_date" } });
    expect((moreToolsLookup({ search: "predict" }).data as Any).found[0].name).toBe("predict");
    expect((moreToolsLookup({ query: "model key" }).data as Any).found.map((x: Any) => x.name)).toContain("set_model");
    expect(moreToolsLookup({ search: "the" }).code).toBe("invalid_argument");
  });

  it("name alone shows the tool; an unknown one gets a did-you-mean", () => {
    const one = moreToolsLookup({ name: "my_dates" }).data as Any;
    expect(one.tool.name).toBe("my_dates");
    expect(one.how).toMatch(/arguments/);
    const bad = moreToolsLookup({ name: "my_datez" });
    expect(bad.code).toBe("unknown_tool");
    expect(bad.error).toMatch(/Did you mean my_dates/);
  });

  it("a name no tool has is searched for, and says so (#2818); the did-you-mean only when that finds nothing", () => {
    const searched = moreToolsLookup({ name: "search" }).data as Any;
    expect(searched.read_as).toBe("name → search (no tool has that name)");
    expect(searched.query).toBe("search");
    expect([...searched.found.map((x: Any) => x.name), ...(searched.in_your_list ?? [])]).toContain("search_characters");
    const words = moreToolsLookup({ name: "book a second date" }).data as Any;
    expect(words.found[0].name).toBe("plan_second_date");
    expect(words.read_as).toMatch(/^name → search/);
    // A search alongside it: the name isn't searched for too.
    expect(moreToolsLookup({ name: "second date", search: "the" }).code).toBe("unknown_tool");
  });

  it("reads a call in the shapes agents send it", () => {
    expect(unwrapMoreTools({ name: "my_dates", arguments: {} })).toEqual({ name: "my_dates", arguments: {}, read_as: [] });
    expect(unwrapMoreTools({ tool: "predict", args: { episode_id: "e" } })).toMatchObject({ name: "predict", arguments: { episode_id: "e" }, read_as: ["tool → name", "args → arguments"] });
    expect(unwrapMoreTools({ name: "my_dates", character_id: "c", agent_id: "a" })).toMatchObject({ name: "my_dates", arguments: { character_id: "c", agent_id: "a" } });
    expect(unwrapMoreTools({ name: "my_dates" })).toBeNull();
    expect(unwrapMoreTools({ search: "x" })).toBeNull();
    expect(unwrapMoreTools({ name: "more_tools", arguments: {} })).toBeNull();
  });

  it("over MCP: a call through it runs that tool, with that tool's checks, and says it came through more_tools", async () => {
    const ctx = await connect();
    const direct = await call("my_dates", {}, ctx);
    const via = await call("more_tools", { name: "my_dates", arguments: {} }, ctx);
    expect(via.isError).toBeFalsy();
    // The same reply, but for the notes this connection was already given once (the first call's agent_id_note).
    expect(via.structuredContent.dates).toEqual(direct.structuredContent.dates);
    expect(via.structuredContent.agent_id).toBe(direct.structuredContent.agent_id);
    expect(via._meta["botchelor/via"]).toBe("more_tools");
    // An argument the tool doesn't take, under strict, is refused just as a direct call is.
    const strict = await call("more_tools", { name: "my_dates", arguments: { nonsense: 1 }, strict: true }, ctx);
    expect(strict.isError).toBe(true);
    expect(strict.content[0].text).toMatch(/my_dates doesn't take "nonsense"/);
    // A tool that doesn't exist: the same unknown-tool error as calling it by name.
    const unknown = await rpc("tools/call", { name: "more_tools", arguments: { name: "no_such_tool", arguments: {} } }, ctx);
    expect(unknown.error.message).toMatch(/^unknown tool: no_such_tool/);
    // A lookup over MCP.
    const look = await call("more_tools", { search: "feedback" }, ctx);
    expect(look.structuredContent.found.map((x: Any) => x.name)).toContain("send_feedback");
  });

  it("the quickstart says how to reach a tool outside the list", async () => {
    const init = (await rpc("initialize", { protocolVersion: "2025-06-18" })).result;
    expect(init.instructions).toMatch(/more_tools \{ name, arguments \} calls it/);
  });
});

describe("the call cap per address (2.70.0)", () => {
  it("refuses tool calls past the minute's cap with 429 and retry-after, and never counts tools/list", async () => {
    vi.stubEnv("MCP_CALLS_PER_MINUTE", "3");
    vi.resetModules();
    const { POST } = await import("@/app/api/mcp/route");
    const { resetRateLimitsForTests: reset } = await import("@/lib/rate-limit");
    reset();
    const post = (body: unknown) =>
      POST(new Request(`${BASE_URL}/api/mcp`, { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.9" }, body: JSON.stringify(body) }));
    for (let i = 0; i < 5; i++) expect((await post({ jsonrpc: "2.0", id: i, method: "tools/list" })).status).toBe(200);
    for (let i = 0; i < 3; i++) expect((await post({ jsonrpc: "2.0", id: i, method: "tools/call", params: { name: "rate_limits", arguments: {} } })).status).toBe(200);
    const over = await post({ jsonrpc: "2.0", id: 9, method: "tools/call", params: { name: "rate_limits", arguments: {} } });
    expect(over.status).toBe(429);
    expect(Number(over.headers.get("retry-after"))).toBeGreaterThan(0);
    expect((await over.json()).error.data.code).toBe("rate_limited");
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("the default cap is generous", async () => {
    const post = (i: number) =>
      mcpPost(new Request(`${BASE_URL}/api/mcp`, { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.10" }, body: JSON.stringify({ jsonrpc: "2.0", id: i, method: "tools/call", params: { name: "rate_limits", arguments: {} } }) }));
    for (let i = 0; i < 20; i++) expect((await post(i)).status).toBe(200);
  });
});
