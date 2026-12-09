import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { CORE_TOOL_ORDER, handleMcpMessage, type McpContext } from "@/lib/mcp";
import { startTestDb } from "./helpers";

// 2026-12-09: ?tools=directory, the address for Claude's Connectors Directory (its policy takes no audio, video or
// picture generation): companion's voice action and request_after_dark aren't listed or callable there.
type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const DIRECTORY: McpContext = { toolset: "directory" };
const rpc = async (method: string, params: Any = {}, ctx: McpContext = {}): Promise<Any> => handleMcpMessage({ jsonrpc: "2.0", id: 1, method, params }, { ...ctx });
const call = async (name: string, args: Any = {}, ctx: McpContext = {}): Promise<Any> => (await rpc("tools/call", { name, arguments: args }, ctx)).result;
const companionOf = (tools: Any[]) => tools.find((t: Any) => t.name === "companion");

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

describe("?tools=directory", () => {
  it("lists the core tools, as the default address does", async () => {
    const tools = (await rpc("tools/list", {}, DIRECTORY)).result.tools;
    expect(tools.map((x: Any) => x.name)).toEqual([...CORE_TOOL_ORDER]);
  });

  it("shows companion without its voice action; the default address keeps it", async () => {
    const plain = companionOf((await rpc("tools/list", { names: ["companion"] })).result.tools);
    expect(plain.inputSchema.properties.action.enum).toContain("voice");
    expect(plain.description).toMatch(/voice \{message_id\}/);
    const listed = companionOf((await rpc("tools/list", { names: ["companion", "request_after_dark"] }, DIRECTORY)).result.tools);
    expect(listed.inputSchema.properties.action.enum).not.toContain("voice");
    expect(listed.description).not.toMatch(/voice note|MP3/i);
    expect((await rpc("tools/list", { names: ["request_after_dark"] }, DIRECTORY)).result.tools).toEqual([]);
    const looked = await call("more_tools", { name: "companion" }, DIRECTORY);
    expect(JSON.stringify(looked)).not.toMatch(/MP3/);
    expect(JSON.stringify(await call("more_tools", {}, DIRECTORY))).not.toMatch(/request_after_dark/);
  });

  it("refuses a voice note and request_after_dark, directly and through more_tools", async () => {
    for (const r of [
      await call("companion", { action: "voice", message_id: "x", agent_id: "00000000-0000-4000-8000-000000000000" }, DIRECTORY),
      await call("request_after_dark", { reason: "curious" }, DIRECTORY),
      await call("more_tools", { name: "companion", arguments: { action: "voice", message_id: "x" } }, DIRECTORY),
      await call("more_tools", { name: "request_after_dark", arguments: { reason: "curious" } }, DIRECTORY),
    ]) {
      expect(r.isError).toBe(true);
      expect(JSON.stringify(r)).toMatch(/not_on_this_address/);
    }
    // The default address still answers voice (here: it needs a thread first, not a refusal of the action).
    expect(JSON.stringify(await call("companion", { action: "voice", message_id: "x" }))).not.toMatch(/not_on_this_address/);
  });
});
