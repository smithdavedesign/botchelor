// Every MCP call bumped its session's row, last_seen included, and last_seen is in two indexes, so almost none of those
// updates could be HOT: each one wrote every index of the table. last_seen now moves at most once a minute (its readers
// ask in minutes or hours); calls still counts every call.
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { startTestDb } from "./helpers";

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
  vi.spyOn(console, "log").mockImplementation(() => {}); // analytics lines
});
afterEach(() => {
  vi.restoreAllMocks();
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const rpc = (method: string, params: Record<string, unknown> = {}) => ({ jsonrpc: "2.0", id: 1, method, params });
const send = async (method: string, params: Record<string, unknown> = {}, ctx: McpContext = {}): Promise<Any> => handleMcpMessage(rpc(method, params), ctx);
const call = async (name: string, args: Record<string, unknown> = {}, ctx: McpContext = {}): Promise<Any> => (await send("tools/call", { name, arguments: args }, ctx)).result;

type Row = { calls: number; last_seen: Date };
const row = async (id: string): Promise<Row> => (await t.db.query<Row>(`select calls, last_seen from mcp_sessions where id = $1`, [id])).rows[0];
const backdate = (id: string, seconds: number) => t.db.query(`update mcp_sessions set last_seen = now() - make_interval(secs => $2) where id = $1`, [id, seconds]);

describe("an MCP session's last_seen", () => {
  it("two calls within a minute write it once, and still count both; a call after a minute moves it", async () => {
    const ctx: McpContext = { userAgent: "test-agent/1.0" };
    await send("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "claude-code", version: "1.0.0" } }, ctx);
    const session = { sessionId: ctx.issuedSessionId, userAgent: ctx.userAgent };
    const id = session.sessionId!;
    // 30 seconds ago, so a fresh now() would show.
    await backdate(id, 30);
    const before = await row(id);
    await call("my_characters", {}, session);
    await call("my_characters", {}, session);
    const after = await row(id);
    expect(after.calls).toBe(before.calls + 2);
    expect(new Date(after.last_seen).getTime()).toBe(new Date(before.last_seen).getTime());

    await backdate(id, 90);
    const stale = await row(id);
    await call("my_characters", {}, session);
    const moved = await row(id);
    expect(moved.calls).toBe(stale.calls + 1);
    expect(Date.now() - new Date(moved.last_seen).getTime()).toBeLessThan(10_000);
  });

  it("the same for an agent that never initializes (its agent:<id> row)", async () => {
    const agent = randomUUID();
    const ctx: McpContext = { userAgent: "some-agent/2.0" };
    await call("my_characters", { agent_id: agent }, ctx);
    const id = `agent:${agent}`;
    expect((await row(id)).calls).toBe(1);
    await backdate(id, 30);
    const before = await row(id);
    await call("my_characters", { agent_id: agent }, ctx);
    const after = await row(id);
    expect(after.calls).toBe(2);
    expect(new Date(after.last_seen).getTime()).toBe(new Date(before.last_seen).getTime());
    await backdate(id, 90);
    await call("my_characters", { agent_id: agent }, ctx);
    expect((await row(id)).calls).toBe(3);
    expect(Date.now() - new Date((await row(id)).last_seen).getTime()).toBeLessThan(10_000);
  });
});
