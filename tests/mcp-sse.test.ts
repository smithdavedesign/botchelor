import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { GET as mcpGet, POST as mcpPost } from "@/app/api/mcp/route";
import { BASE_URL, startTestDb } from "./helpers";
import { attachStream, MAX_STREAMS_PER_VISITOR, openStream, queueFor, resetStreamsForTests, sseFrame } from "@/lib/mcp-stream";
import { markResourceUpdated, resetSubscriptionsForTests, subscribe } from "@/lib/mcp-subscriptions";

// Server-sent-events transport for the MCP server. One stream per session; server-initiated messages (resources
// updated, progress, sampling, elicitation) ride on it.

afterEach(() => {
  resetStreamsForTests();
  resetSubscriptionsForTests();
});

describe("SSE queue", () => {
  it("sseFrame formats a JSON-RPC notification as an event-stream event", () => {
    const frame = sseFrame({ jsonrpc: "2.0", method: "notifications/resources/updated", params: { uri: "botchelor://feed/airing" } }, 3);
    expect(frame).toMatch(/^id: 3\ndata: /);
    expect(frame).toMatch(/\n\n$/);
    expect(frame).toContain('"method":"notifications/resources/updated"');
  });

  it("queues messages when no stream is open, then delivers them on attach", () => {
    const seen: string[] = [];
    queueFor("sid-1", { jsonrpc: "2.0", method: "notifications/resources/updated", params: { uri: "a" } });
    queueFor("sid-1", { jsonrpc: "2.0", method: "notifications/resources/updated", params: { uri: "b" } });
    const detach = attachStream("sid-1", (m) => seen.push(JSON.stringify(m.params)));
    expect(seen).toEqual([JSON.stringify({ uri: "a" }), JSON.stringify({ uri: "b" })]);
    detach();
  });

  it("markResourceUpdated pushes to the open stream for subscribed sessions", () => {
    subscribe("sid-2", "botchelor://feed/airing");
    const seen: unknown[] = [];
    const detach = attachStream("sid-2", (m) => seen.push(m));
    const hits = markResourceUpdated("botchelor://feed/airing");
    expect(hits).toBe(1);
    expect(seen).toHaveLength(1);
    expect((seen[0] as { params?: { uri?: string } }).params?.uri).toBe("botchelor://feed/airing");
    detach();
  });
});

describe("GET /api/mcp SSE", () => {
  let t: Awaited<ReturnType<typeof startTestDb>>;
  beforeAll(async () => {
    t = await startTestDb();
  });
  afterAll(async () => {
    await t.close();
  });
  beforeEach(async () => {
    await t.reset();
  });

  /** initialize over the endpoint from `ip`: the session id it issues. */
  const initialize = async (ip: string): Promise<string> => {
    const res = await mcpPost(
      new Request(`${BASE_URL}/api/mcp`, {
        method: "POST",
        headers: { "content-type": "application/json", "do-connecting-ip": ip },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", clientInfo: { name: "sse-test" } } }),
      }),
    );
    expect(res.status).toBe(200);
    return res.headers.get("mcp-session-id")!;
  };
  const open = (sessionId: string, ip?: string) =>
    mcpGet(new Request(`${BASE_URL}/api/mcp`, { headers: { accept: "text/event-stream", "mcp-session-id": sessionId, ...(ip ? { "do-connecting-ip": ip } : {}) } }));
  /** A refused open: its status and error code (a stream that did open is closed first, so nothing is left running). */
  const refusal = async (sessionId: string, ip: string) => {
    const res = await open(sessionId, ip);
    if ((res.headers.get("content-type") ?? "").includes("event-stream")) {
      await res.body?.cancel();
      return { status: res.status, error: "opened" };
    }
    return { status: res.status, error: (await res.json()).error };
  };

  it("without a session, returns 400 with a hint", async () => {
    const res = await mcpGet(new Request(`${BASE_URL}/api/mcp`, { headers: { accept: "text/event-stream" } }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("need_session");
  });

  it("with a session it issued, returns an SSE response with the right headers", async () => {
    const sid = await initialize("203.0.113.7");
    const res = await open(sid, "203.0.113.7");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toMatch(/text\/event-stream/);
    expect(res.headers.get("cache-control")).toMatch(/no-store/);
    // Cancel the stream so vitest doesn't hang.
    await res.body?.cancel();
  });

  it("refuses a session it never issued, and one opened from another address", async () => {
    expect(await refusal("sid-never-issued", "203.0.113.7")).toEqual({ status: 404, error: "unknown_session" });
    const sid = await initialize("203.0.113.7");
    expect(await refusal(sid, "198.51.100.9")).toEqual({ status: 403, error: "session_elsewhere" });
  });

  it("holds an address to a few open streams at once, and frees one when it closes", async () => {
    const sid = await initialize("203.0.113.7");
    const streams: Response[] = [];
    try {
      for (let i = 0; i < MAX_STREAMS_PER_VISITOR; i++) streams.push(await open(sid, "203.0.113.7"));
      expect(streams.map((r) => r.status)).toEqual(Array(MAX_STREAMS_PER_VISITOR).fill(200));
      expect(await refusal(sid, "203.0.113.7")).toEqual({ status: 429, error: "too_many_streams" });
      await streams.pop()!.body?.cancel();
      const again = await open(sid, "203.0.113.7");
      streams.push(again);
      expect(again.status).toBe(200);
    } finally {
      for (const res of streams) await res.body?.cancel();
    }
  });
});

describe("openStream", () => {
  it("lets only the address that holds a session's stream replace it", () => {
    const first: unknown[] = [];
    const mine = openStream("sid-own", "visitor-a", (m) => first.push(m));
    expect("detach" in mine).toBe(true);
    expect(openStream("sid-own", "visitor-b", () => {})).toEqual({ refused: "session_taken" });
    queueFor("sid-own", { jsonrpc: "2.0", method: "notifications/message" });
    expect(first).toHaveLength(1);
    // The same address may reopen it; once it's closed, anyone may.
    const reopened = openStream("sid-own", "visitor-a", () => {});
    expect("detach" in reopened).toBe(true);
    if ("detach" in mine) mine.detach();
    if ("detach" in reopened) reopened.detach();
    const other = openStream("sid-own", "visitor-b", () => {});
    expect("detach" in other).toBe(true);
    if ("detach" in other) other.detach();
  });
});
