import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/mcp/route";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { cheatSheet, fullInstructions, unwrapMoreTools } from "@/lib/mcp/dispatcher";
import { bracketCounts, MORE_TOOLS_CALL_JSON, MORE_TOOLS_HTTP_LINE, MORE_TOOLS_SEARCH_JSON, MY_STATUS_CALL_JSON, parseErrorMessage } from "@/lib/mcp/parse-hint";
import { startTestDb } from "./helpers";

// #2959 (run 2026-12-12-0610, both visitors): "a quickstart that shows the real call shape for more_tools (nested
// arguments)"; a nested call was easy to mis-close, and the parse error didn't say where the nesting went wrong. The
// quickstart is at its byte budget (tests/loop-1361.test.ts), so the worked call is in the full guide, the cheat sheet
// and the parse error, which now also points at where the body broke and at braces that don't pair.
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
const post = async (body: string): Promise<Any> =>
  (await POST(new Request("http://localhost:3000/api/mcp", { method: "POST", headers: { "content-type": "application/json" }, body }))).json();

describe("#2959: the nested more_tools call, written out", () => {
  it("is valid JSON-RPC, and more_tools reads it as predict with its own arguments", () => {
    for (const body of [MY_STATUS_CALL_JSON, MORE_TOOLS_CALL_JSON, MORE_TOOLS_SEARCH_JSON]) expect(() => JSON.parse(body)).not.toThrow();
    const call = JSON.parse(MORE_TOOLS_CALL_JSON);
    expect(call.params.name).toBe("more_tools");
    expect(unwrapMoreTools(call.params.arguments)).toEqual({ name: "predict", arguments: { episode_id: "<from browse_episodes>", pick: "second_date" }, read_as: [] });
    // Four braces close after the inner arguments, as the line says.
    expect(MORE_TOOLS_CALL_JSON).toMatch(/"second_date"\}\}\}\}$/);
  });

  it("the search form finds the tool", async () => {
    const ctx: McpContext = {};
    await handleMcpMessage({ jsonrpc: "2.0", id: 0, method: "initialize", params: { protocolVersion: "2025-06-18", clientInfo: { name: "loop-2959-test" } } }, ctx);
    const res = (await handleMcpMessage(JSON.parse(MORE_TOOLS_SEARCH_JSON), { sessionId: ctx.issuedSessionId }))!.result as Any;
    expect(res.isError).toBeFalsy();
    expect(JSON.stringify(res.structuredContent)).toContain('"predict"');
  });

  it("is in the full guide and the cheat sheet", () => {
    expect(fullInstructions()).toContain(MORE_TOOLS_HTTP_LINE);
    expect(cheatSheet()).toContain(MORE_TOOLS_HTTP_LINE);
  });
});

describe("#2959: a body that isn't JSON says where it broke", () => {
  it("points at the spot, counts the braces that don't pair, and shows the nested shape", async () => {
    // A nested more_tools call missing one closing brace.
    const body = MORE_TOOLS_CALL_JSON.slice(0, -1);
    const res = await post(body);
    expect(res.error.code).toBe(-32700);
    expect(res.error.message).toMatch(/isn't valid JSON \(/);
    expect(res.error.message).toContain(`It broke at character ${body.length}:`);
    expect(res.error.message).toContain('second_date\\"}}}<<HERE>>"');
    expect(res.error.message).toContain("Outside strings it has 4 { and 3 }");
    expect(res.error.message).toContain(MORE_TOOLS_CALL_JSON);
    expect(res.error.message).toMatch(/JSON-escaped/);
  });

  it("shows a short stretch either side of a break in the middle", () => {
    const body = '{"jsonrpc":"2.0","id":1,"method":"tools/call" "params":{"name":"my_status","arguments":{}}}';
    let why = "";
    try {
      JSON.parse(body);
    } catch (e) {
      why = (e as Error).message;
    }
    const msg = parseErrorMessage(body, why);
    expect(msg).toMatch(/It broke at character \d+: "….*tools\/call\\" ?<<HERE>>.*…"/);
    // Balanced braces: no count.
    expect(msg).not.toContain("Outside strings");
  });

  it("counts braces outside strings only", () => {
    expect(bracketCounts('{"a":"{[}","b":[1,{"c":"\\"}"}]}')).toEqual({ braces: [2, 2], brackets: [1, 1] });
    expect(bracketCounts('{"a":{"b":1}')).toEqual({ braces: [2, 1], brackets: [0, 0] });
  });
});
