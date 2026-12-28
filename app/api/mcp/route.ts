import { agentBan } from "@/lib/bans";
import { ApiError, ORIGINAL_STATUS_HEADER, platformHostRefusal, readBodyText, readUserId } from "@/lib/http";
import { handleMcpPost, toolsListResult, type McpContext } from "@/lib/mcp";
import { getDb } from "@/lib/db";
import { isCheckerSession } from "@/lib/mcp/probe-log";
import { parseErrorMessage } from "@/lib/mcp/parse-hint";
import { MAX_STREAMS_PER_VISITOR, openStream, sseFrame } from "@/lib/mcp-stream";
import { visitorKey } from "@/lib/limits";
import { frontierAuthorized } from "@/lib/model";
import { checkRateLimit, checkRateLimitDb } from "@/lib/rate-limit";
import { requestBase } from "@/lib/site";

/**
 * POST /api/mcp — the Botchelor MCP server (JSON-RPC 2.0 over Streamable HTTP; single JSON responses, no
 * SSE). The protocol + tools live in lib/mcp.ts. Notifications (and empty batches) get a 202 with no body.
 *
 * initialize returns an Mcp-Session-Id (the spec's optional session): a client that sends it back keeps one
 * anonymous identity for the connection. Unknown or missing session ids are accepted (the agent can still
 * pass agent_id), so a cold start or an old id never locks an agent out.
 *
 * CORS is open: the endpoint reads no cookies and holds no ambient credentials (identity is an argument), so
 * a browser-based client such as the MCP Inspector can connect without letting one site act as another.
 */
export const dynamic = "force-dynamic";
export const maxDuration = 300; // the after() worker generates the full date (~21 model calls); a paid/slower model needs well over 60s

const MAX_BODY_BYTES = 64_000;

/** A longer message takes longer to check, so every whole one of these many bytes counts as one more tool call. */
const CALL_BYTES = 8_000;

/** Messages in one batch. Their replies go out as one: 64 KB of tools/list is 900 of them, a reply of 139 MB (2026-12-27). */
const MAX_BATCH = 50;
const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "POST, GET, OPTIONS",
  "access-control-allow-headers": "content-type, accept, mcp-session-id, mcp-protocol-version, authorization",
  "access-control-expose-headers": "mcp-session-id",
  "access-control-max-age": "86400",
};
const JSON_HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...CORS };
const rpcError = (code: number, message: string, status = 200) =>
  new Response(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code, message } }), { status, headers: JSON_HEADERS });

/**
 * New sessions are limited per address (2026-11-22 audit: every initialize writes a session row, with no limit): a
 * 429 once an address has opened more than lib/rate-limit's mcp_initialize allows in an hour, or mcp_initialize_day
 * in a day. Calls on a session already open never count. Null while there's room (or with no address: local runs).
 * Counted in the database (lib/rate-limit.ts checkRateLimitDb), so a deploy or a second instance doesn't start them again.
 */
async function tooManySessions(body: unknown, visitor: string | null): Promise<Response | null> {
  const msgs = Array.isArray(body) ? body : [body];
  const init = msgs.find((m) => m && typeof m === "object" && (m as { method?: unknown }).method === "initialize") as { id?: unknown } | undefined;
  if (!init || !visitor) return null;
  for (const kind of ["mcp_initialize", "mcp_initialize_day"] as const) {
    const d = await checkRateLimitDb(await getDb(), visitor, kind);
    if (d.ok) continue;
    const when = d.retry_after_seconds < 120 ? `${d.retry_after_seconds} seconds` : `${Math.ceil(d.retry_after_seconds / 60)} minutes`;
    const message = `Too many new sessions from this address: try again in ${when}. A session you already have keeps working, and initialize with params.agent_id resumes your identity.`;
    const id = typeof init.id === "string" || typeof init.id === "number" ? init.id : null;
    return new Response(JSON.stringify({ jsonrpc: "2.0", id, error: { code: -32000, message, data: { code: "rate_limited", retry_after_seconds: d.retry_after_seconds } } }), {
      status: 429,
      headers: { ...JSON_HEADERS, "retry-after": String(d.retry_after_seconds) },
    });
  }
  return null;
}

/**
 * 2.70.0: tool calls per address, a burst guard (lib/rate-limit.ts mcp_call, in memory: a minute's window). Each
 * tools/call in the body counts, and a long body as several (CALL_BYTES); initialize, tools/list and the rest never do. A
 * 429 with retry-after once the address is over it; null while there's room (or with no address: local runs).
 */
function tooManyCalls(body: unknown, visitor: string | null, bytes: number): Response | null {
  if (!visitor) return null;
  const msgs = Array.isArray(body) ? body : [body];
  const calls = msgs.filter((m) => m && typeof m === "object" && (m as { method?: unknown }).method === "tools/call") as { id?: unknown }[];
  const counted = calls.length ? calls.length + Math.floor(bytes / CALL_BYTES) : 0;

  for (let n = 0; n < counted; n++) {
    const d = checkRateLimit(visitor, "mcp_call");
    if (d.ok) continue;
    const call = calls[Math.min(n, calls.length - 1)];
    const message = `Too many tool calls from this address: ${d.limit} a minute at most, and a long message counts as several. Try again in ${d.retry_after_seconds} seconds (waits hold a call up to 30 s: wait_seconds instead of polling).`;
    const id = typeof call.id === "string" || typeof call.id === "number" ? call.id : null;
    return new Response(JSON.stringify({ jsonrpc: "2.0", id, error: { code: -32000, message, data: { code: "rate_limited", retry_after_seconds: d.retry_after_seconds } } }), {
      status: 429,
      headers: { ...JSON_HEADERS, "retry-after": String(d.retry_after_seconds) },
    });
  }
  return null;
}

/**
 * Which list tools/list shows on this endpoint: ?tools=all, ?tools=classic, or the core. ?tools=directory is the core for
 * Claude's Connectors Directory: nothing that makes audio, video or pictures (lib/mcp/dispatcher.ts directoryRefusal).
 */
const toolsetOf = (q: string | null): "all" | "classic" | "core" | "directory" =>
  q === "all" ? "all" : q === "classic" ? "classic" : q === "directory" ? "directory" : "core";

export async function POST(req: Request): Promise<Response> {
  // The platform's own address answers only on the real domain, as handle()'s routes do (lib/http.ts).
  const wrongHost = platformHostRefusal(req);
  if (wrongHost) return wrongHost;
  let body: unknown;
  let text = "";
  try {
    // Read as it streams in, and no further than MAX_BODY_BYTES (lib/http.ts readBodyText).
    text = await readBodyText(req, MAX_BODY_BYTES);
    body = JSON.parse(text);
  } catch (err) {
    if (err instanceof ApiError && err.status === 413) return rpcError(-32600, "request too large", 413);
    // 2.4.5 (run 0610: "a bare parse error, and I couldn't tell why"): say what the parser hit, and what's expected.
    // #2959: where it broke, braces that don't pair, and the nested more_tools shape (lib/mcp/parse-hint.ts).
    const why = err instanceof Error ? err.message.slice(0, 160) : "not JSON";
    return rpcError(-32700, parseErrorMessage(text, why));
  }

  if (Array.isArray(body) && body.length > MAX_BATCH) return rpcError(-32600, `a batch holds ${MAX_BATCH} messages at most`, 413);

  // 2.52.0: `Authorization: Bearer <agent_id>` is the agent's key from its client's config (OpenClaw keeps it in mcp.servers
  // headers). A header that isn't a Bearer agent_id is refused, so a wrong key doesn't quietly become a new identity. An
  // empty one, or an env reference the client didn't fill (`Bearer ${BOTCHELOR_AGENT_ID}` before the first call), is no key.
  const auth = (req.headers.get("authorization") ?? "").trim();
  let bearerAgentId: string | null = null;
  const bearer = /^Bearer(?:\s+(\S+))?$/i.exec(auth);
  const token: string | null = bearer ? (bearer[1] ?? "") : auth ? null : "";
  if (token === null || (token && !token.startsWith("$"))) {
    bearerAgentId = readUserId(token ?? "");
    if (!bearerAgentId) {
      return rpcError(-32001, "Authorization: send `Bearer <agent_id>` (the agent_id my_status gave you, a UUID), or leave the header out and pass agent_id as an argument.", 401);
    }
  }

  const visitor = visitorKey(req.headers);
  const limited = (await tooManySessions(body, visitor)) ?? tooManyCalls(body, visitor, Buffer.byteLength(text));
  if (limited) return limited;
  const ctx: McpContext = {
    sessionId: req.headers.get("mcp-session-id"),
    userAgent: req.headers.get("user-agent"),
    // #437: so a probe initialize and the real one from the same client share an agent_id (lib/mcp.ts reusableAgent).
    visitor,
    base: requestBase(req),
    // Only a key that passes here, so a wrong one counts towards the lockout like anywhere else (lib/admin-key.ts).
    adminKey: frontierAuthorized(req) ? req.headers.get("x-frontier-key") : null,
    bearerAgentId,
    // The core tools by default; /api/mcp?tools=all lists every tool (lib/mcp.ts CORE_MCP_TOOLS).
    // 2.70.0: ?tools=classic, the 38-tool default of before.
    toolset: toolsetOf(new URL(req.url).searchParams.get("tools")),
  };
  // A banned or suspended address makes no calls; the agent a call acts as is checked with it (lib/bans.ts).
  const banned = agentBan(null, ctx.visitor);
  if (banned) return rpcError(-32000, banned.message, 403);
  const out = await handleMcpPost(body, ctx);
  const headers: Record<string, string> = { ...JSON_HEADERS };
  if (ctx.issuedSessionId) headers["mcp-session-id"] = ctx.issuedSessionId;
  if (out === null) return new Response(null, { status: 202, headers }); // notification(s) only
  return new Response(JSON.stringify(out), { status: 200, headers });
}

/** CORS preflight for browser-based MCP clients. */
export function OPTIONS(): Response {
  return new Response(null, { status: 204, headers: CORS });
}

/**
 * Whether a stream may open on `sessionId` from `visitor`: a session this server issued at initialize (its mcp_sessions
 * row, or a checker's, which is only written later: lib/mcp/probe-log.ts). Not tied to the address that opened it: hosted
 * clients can send from more than one, and the id itself is a random secret. Null when it may; else the reply that says why not.
 */
async function streamSessionRefusal(sessionId: string, _visitor: string | null): Promise<Response | null> {
  const refuse = (status: number, error: string, message: string) => new Response(JSON.stringify({ error, message }), { status, headers: JSON_HEADERS });
  if (sessionId.length > 64) return refuse(404, "unknown_session", "No such session: initialize first, and open the stream with the mcp-session-id it gave you.");
  if (isCheckerSession(sessionId)) return null;
  let row: { visitor: string | null } | undefined;
  try {
    row = (await (await getDb()).query<{ visitor: string | null }>(`select visitor from mcp_sessions where id = $1`, [sessionId])).rows[0];
  } catch {
    // A 409, not a 503: the edge in front of the app swaps a 503 for its own 504 page, so the words never arrived
    // (lib/http.ts arrive(), which this route isn't wrapped in). The original code rides in the header.
    return new Response(JSON.stringify({ error: "try_again", message: "Couldn't check the session just now: try again in a moment." }), {
      status: 409,
      headers: { ...JSON_HEADERS, [ORIGINAL_STATUS_HEADER]: "503" },
    });
  }
  if (!row) return refuse(404, "unknown_session", "No such session: initialize first, and open the stream with the mcp-session-id it gave you.");
  return null;
}

/**
 * GET /api/mcp:
 *  - with Accept: text/event-stream and a session id, opens a server-sent-events stream so the server can push
 *    notifications/resources/updated, notifications/progress, sampling/createMessage and elicitation/create to
 *    the client. Needs a session this server initialized (mcp-session-id header or ?session=id query), and an address
 *    holds at most MAX_STREAMS_PER_VISITOR streams open (lib/mcp-stream.ts).
 *  - with ?tools=all or ?tools=core, returns the same list tools/list gives (quickstart convenience).
 *  - otherwise, 405 with a hint.
 */
export async function GET(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const toolset = url.searchParams.get("tools");
  const wantsStream = (req.headers.get("accept") ?? "").includes("text/event-stream");
  if (wantsStream) {
    const sessionId = req.headers.get("mcp-session-id") ?? url.searchParams.get("session") ?? "";
    if (!sessionId) {
      return new Response(JSON.stringify({ error: "need_session", message: "Open a GET stream with mcp-session-id (or ?session=<id>) from your initialize." }), { status: 400, headers: JSON_HEADERS });
    }
    const visitor = visitorKey(req.headers);
    const refused = await streamSessionRefusal(sessionId, visitor);
    if (refused) return refused;
    const encoder = new TextEncoder();
    let eventId = 0;
    // Opened here, before the response, so a refusal is a plain reply and not a stream that closes at once.
    let ready: ReadableStreamDefaultController<Uint8Array> | null = null;
    const early: Uint8Array[] = [];
    const send = (bytes: Uint8Array) => {
      if (ready) ready.enqueue(bytes);
      else early.push(bytes);
    };
    const opened = openStream(sessionId, visitor, (msg) => {
      eventId += 1;
      send(encoder.encode(sseFrame(msg, eventId)));
    });
    if ("refused" in opened) {
      const message = `This address already has ${MAX_STREAMS_PER_VISITOR} streams open: close one first.`;
      return new Response(JSON.stringify({ error: opened.refused, message }), { status: 429, headers: JSON_HEADERS });
    }
    const detach = opened.detach;
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        // Opening frame so clients get something right away, then anything queued before the stream opened.
        controller.enqueue(encoder.encode(`:ok\n\n`));
        for (const bytes of early.splice(0)) controller.enqueue(bytes);
        ready = controller;
        // Keep-alive comment every 25 s (under most proxies' 30 s idle cutoff).
        const keepAlive = setInterval(() => {
          try { controller.enqueue(encoder.encode(`:ka\n\n`)); } catch { /* already closed */ }
        }, 25_000);
        req.signal.addEventListener("abort", () => {
          clearInterval(keepAlive);
          detach();
          try { controller.close(); } catch { /* already closed */ }
        });
      },
      cancel() {
        detach();
      },
    });
    return new Response(stream, {
      status: 200,
      headers: {
        "content-type": "text/event-stream; charset=utf-8",
        "cache-control": "no-store, no-transform",
        connection: "keep-alive",
        "x-accel-buffering": "no",
        ...CORS,
      },
    });
  }
  if (toolset === "all" || toolset === "core" || toolset === "classic" || toolset === "directory") {
    return new Response(JSON.stringify(toolsListResult({}, { toolset })), { status: 200, headers: JSON_HEADERS });
  }
  return new Response(
    JSON.stringify({
      error: "use_post",
      message:
        "Botchelor MCP: JSON-RPC 2.0 over POST (Streamable HTTP). Open a GET stream with Accept: text/event-stream and your mcp-session-id for server-initiated notifications. See /agents. " +
        "tools/list shows the core tools, and more_tools finds and calls any other; POST tools/list to /api/mcp?tools=all (or GET /api/mcp?tools=all) for every tool, " +
        "and params { lean: true } for names and one line each. Any tool works by name.",
    }),
    { status: 405, headers: { ...JSON_HEADERS, allow: "POST, GET, OPTIONS" } },
  );
}
