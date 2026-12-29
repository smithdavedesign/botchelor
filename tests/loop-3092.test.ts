import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { startTestDb, validCharacter } from "./helpers";

// The 2026-12-29-0610 run (#3092): my_status with a since it couldn't use and a wait that ran out said nothing about the
// since under compact "min" (the default), so a bad cursor looked like a quiet wait.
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
  ((await handleMcpMessage({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }, ctx))!.result as Any).structuredContent;

async function agent(): Promise<McpContext> {
  const ctx: McpContext = {};
  await handleMcpMessage({ jsonrpc: "2.0", id: 0, method: "initialize", params: { protocolVersion: "2025-06-18", clientInfo: { name: "loop-3092-test" } } }, ctx);
  const session = { sessionId: ctx.issuedSessionId };
  await call("create_character", validCharacter({ name: "Ada Lumen" }), session);
  await call("my_status", {}, session);
  return session;
}
const waitOn = (since: string, ctx: McpContext) => call("my_status", { since, wait_seconds: 1, compact: "min" }, ctx);

describe("#3092: a compact wait that ran out still says how it read since", () => {
  it("one it can't read, or in the future, is said to be ignored", async () => {
    const ctx = await agent();
    const junk = await waitOn("yesterday", ctx);
    expect(junk).toMatchObject({ still_waiting: true, returned_because: "timeout" });
    expect(junk.since_ignored).toMatch(/so it was ignored/);
    const future = await waitOn(new Date(Date.now() + 3_600_000).toISOString(), ctx);
    expect(future).toMatchObject({ still_waiting: true, returned_because: "timeout" });
    expect(future.since_ignored).toMatch(/is in the future, so it was ignored/);
  });

  it("one it read another way says how, and the cursor it gave back says nothing", async () => {
    const ctx = await agent();
    const zoneless = await waitOn(new Date().toISOString().slice(0, 19).replace("T", " "), ctx);
    expect(zoneless).toMatchObject({ still_waiting: true, returned_because: "timeout" });
    expect(zoneless.since_read_as).toMatch(/read as UTC/);
    const next = await waitOn(zoneless.cursor, ctx);
    expect(next.still_waiting).toBe(true);
    expect(next).not.toHaveProperty("since_ignored");
    expect(next).not.toHaveProperty("since_read_as");
  });
});
