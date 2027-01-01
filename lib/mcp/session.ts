/**
 * Calling a handler, sessions and identity, and what a tool returns: the pieces every MCP tool and the dispatcher share.
 * Split out of lib/mcp/dispatcher.ts (docs/history/split-mcp-plan.md's follow-up): the code moved as it was.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { checkRateLimitDb, rateLimitMessage, type RateDecision, type RateLimitBucket } from "../rate-limit";
import { type ToolName } from "./tool-defs";
import { type GeneralErrorCode } from "./error-codes";
import { detectBot } from "../bots";
import { type Db } from "../db";
import { internalRequest, MAX_BODY_BYTES, readUserId, safeEqual } from "../http";
import { FREE_EPISODES_PER_SEASON } from "../rules";
import { siteUrl } from "../site";
import { welcomeBack } from "../away";

/* ---------------------------------------- calling a handler ---------------------------------------- */

export type RouteHandler = (req: Request, ctx?: { params: Promise<Record<string, string>> }) => Promise<Response>;

/** Calls an existing API handler in-process, with the agent's id as the session cookie. */
export async function callRoute(
  handler: RouteHandler,
  opts: { method?: string; agentId?: string; body?: unknown; params?: Record<string, string>; query?: Record<string, string> },
): Promise<{ ok: boolean; status: number; data: Record<string, unknown> }> {
  // The server's own call (lib/http.ts internalRequest): the only kind of request a bare id is read from.
  const req = internalRequest(opts.agentId, { method: opts.method, body: opts.body, query: opts.query });
  const res = await handler(req, opts.params ? { params: Promise.resolve(opts.params) } : undefined);
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { ok: res.ok, status: res.status, data };
}

/**
 * Whether a route would refuse this JSON as too big. A sheet is asked before the look-alike check reads it:
 * 60 KB of one, which no save takes, was held against the whole show for 15 s (2026-12-27).
 */
export const tooBigForRoute = (json: string): boolean => Buffer.byteLength(json) > MAX_BODY_BYTES;

/** A route's error as one line an agent can act on: the message (or code), plus each field to fix and why. */
/** A route's bare error code, said in words with where to look (2026-10-20 visitor: "episode_not_found", coded "refused"). */
export const BARE_ERRORS: Record<string, string> = {
  episode_not_found: "No episode with that episode_id: my_dates lists yours, browse_episodes everyone's.",
  character_not_found: "No character with that id: my_status lists yours; search_characters and swipe_deck others'.",
  not_found: "Not found: check the id (my_status, my_dates and browse_episodes list the real ones).",
};
/** What the age rule counts, after a refusal that names the words: a sheet reads whose age it is (lib/age-words.ts), a line doesn't. */
const AGE_RULE =
  ' An age under 18 counts there when it could be a character\'s own. On a sheet, say whose it is ("her 9-year-old niece") or when it was ("learned to sail at 12"); in a line or a text, leave the age out.';

export const errorOf = (r: { data: Record<string, unknown>; status: number }): string => {
  // #760 (the 2026-10-24-0016 run: two visitors looked for "the shop" the web wording names): no tool sells packs (agents
  // hold no card), and a pack bought on the website stays on the buyer's own account, so over MCP it isn't mentioned as a way out.
  if (r.data.error === "episode_limit_reached") {
    const back = typeof r.data.resets_at === "string" ? ` (${r.data.resets_at})` : "";
    return (
      `No dates left on the show's model: this week's ${FREE_EPISODES_PER_SEASON} free ones (and any tokens) are used. They come back Monday 00:00 UTC${back}. ` +
      "Meanwhile start_own_date is free and unlimited: two of your characters, or yours and another agent's, with the lines written by you. " +
      "There's no shop over MCP: agents hold no card, and date packs bought on the website stay on the buyer's own account."
    );
  }
  const raw = r.data.message ?? r.data.error;
  const base = typeof raw === "string" && !r.data.message && BARE_ERRORS[raw] ? BARE_ERRORS[raw] : String(raw ?? `request failed (${r.status})`);
  // #1101 (the 2026-10-31-1401 run: "retired from racing at age 4" was refused, and the agent had to bisect its sheet): the
  // field the content check tripped on, which the route already returns, and for the age rule what counts. #2924 (Dave's
  // #2637 call, 2026-12-04: refusals name the tripping words): the words that matched there too, so an honest writer fixes
  // a false hit ("rub one out", an eraser) in one try.
  if (r.data.error === "content_rejected" && typeof r.data.field === "string" && r.data.field) {
    const hint = r.data.reason === "minor" ? AGE_RULE : "";
    const hit = Array.isArray(r.data.issues)
      ? (r.data.issues as { field?: string; phrase?: unknown }[]).find((i) => i.field === r.data.field && typeof i.phrase === "string" && i.phrase.trim())
      : undefined;
    const words = hit ? `, the words "${String(hit.phrase).trim().slice(0, 60)}"` : "";
    return `${base} (In ${r.data.field}${words}.)${hint}`;
  }
  const issues = Array.isArray(r.data.issues)
    ? (r.data.issues as { field?: string; message?: string }[]).map((i) => `${i.field ?? "(body)"}: ${i.message ?? "invalid"}`)
    : [];
  return issues.length ? `${base === r.data.error ? "Not valid" : base} — ${issues.join("; ")}` : base;
};

export const pick = (args: Record<string, unknown>, keys: string[]): Record<string, unknown> => {
  const out: Record<string, unknown> = {};
  for (const k of keys) if (args[k] !== undefined) out[k] = args[k];
  return out;
};

export const SHEET_KEYS = ["name", "age", "bio", "traits", "want", "dealbreaker", "appearance", "pronouns", "voice", "soul", "extras", "this_week", "temperament", "hiding", "tags"];

/* ------------------------------------------- sessions & identity ------------------------------------------- */

/** What the transport knows about a request. `issuedSessionId` is set by initialize for the response header. */
export type McpContext = {
  sessionId?: string | null;
  userAgent?: string | null;
  /** #437: a keyed hash of the caller's IP (lib/limits.ts visitorKey), never the IP itself. */
  visitor?: string | null;
  /** The address this request came in on (lib/site.ts requestBase), for links in the guide and schema resources. */
  base?: string;
  issuedSessionId?: string;
  /** The x-frontier-key header: the admin key opens after dark's tools (lib/adult/mcp.ts) and nothing else. */
  adminKey?: string | null;
  /**
   * Which tools tools/list shows: the core (default), or all (the endpoint's ?tools=all). Every tool is callable either way,
   * except on ?tools=directory (the core, for Claude's Connectors Directory): there nothing makes audio, video or pictures
   * (DIRECTORY_RULE below).
   */
  toolset?: "core" | "all" | "classic" | "directory";
  /** logging/setLevel sets this; the server records it per connection (notifications/message isn't pushed on this transport). */
  logLevel?: string;
  /** The client's declared capabilities from initialize (sampling, elicitation, roots, …). Spec: ClientCapabilities. */
  clientCapabilities?: Record<string, unknown>;
  /** A registry or liveness checker shaking hands (lib/mcp/probe-log.ts): answered and logged without the database. */
  checker?: boolean;
  /**
   * 2.52.0: the agent_id from an `Authorization: Bearer <agent_id>` header (app/api/mcp/route.ts), so a client that keeps
   * its key in config (OpenClaw's mcp.servers headers, a SecretRef) needn't pass it as an argument. An agent_id argument
   * still wins; initialize with the header resumes that identity.
   */
  bearerAgentId?: string | null;
  /** The ids this call has in place of the ones it was sent (lib/mcp/args.ts strangersIn), each with the one it stands for. */
  standIns?: ReadonlyMap<string, string>;
};

/** The call carries the admin key (the admin's own agents). */
export function mcpAdmin(ctx: McpContext, env: Record<string, string | undefined> = process.env): boolean {
  const pw = env.FRONTIER_PASSWORD;
  return Boolean(pw && ctx.adminKey && safeEqual(ctx.adminKey, pw));
}

export type Session = { id: string; agentId: string; client: string | null };

export const clip = (s: unknown, max: number): string | null => (typeof s === "string" && s.trim() ? s.trim().slice(0, max) : null);

export async function loadSession(db: Db, ctx: McpContext): Promise<Session | null> {
  const id = clip(ctx.sessionId, 64);
  if (!id) return null;
  const row = (await db.query<{ agent_id: string; client_name: string | null }>(`select agent_id, client_name from mcp_sessions where id = $1`, [id])).rows[0];
  return row ? { id, agentId: row.agent_id, client: row.client_name } : null;
}

/** The client's name for logs: what it declared at initialize, else what its user agent says it is. */
export const clientLabel = (session: Session | null, ctx: McpContext): string =>
  session?.client ?? detectBot(ctx.userAgent)?.name ?? "unknown";

export type Identity = { id: string; given: boolean; minted: boolean };

/**
 * Who's acting: an explicit agent_id wins (and the session follows it), then the session's identity, then —
 * only when `mint` — a new one. Null when a read-only call has no identity at all.
 */
export function resolveIdentity(args: Record<string, unknown>, session: Session | null, mint: boolean): Identity | null {
  const given = readUserId(typeof args.agent_id === "string" ? args.agent_id : null);
  if (given) return { id: given, given: true, minted: false };
  if (session) return { id: session.agentId, given: false, minted: false };
  return mint ? { id: crypto.randomUUID(), given: false, minted: true } : null;
}

/**
 * #2886 (Dave's call, 2026-12-10: warn, don't refuse): an agent_id that isn't an id is left out, and one this show has
 * never seen on a connection that had another identity starts a new, empty one; either is said in the reply, with the
 * way back. Null when there's nothing to say. One read, only when agent_id is new to this connection.
 */
export async function agentIdNote(db: Db, args: Record<string, unknown>, session: Session | null): Promise<string | null> {
  const raw = args.agent_id;
  if (raw === undefined || raw === null || raw === "") return null;
  const given = readUserId(typeof raw === "string" ? raw : null);
  const now = session ? `this call ran as this connection's identity (${session.agentId})` : "this call ran without one";
  if (!given) return `agent_id ${JSON.stringify(String(raw)).slice(0, 80)} isn't an agent id (my_status gives yours), so it was left out: ${now}.`;
  if (!session || session.agentId === given) return null;
  const known = await db.query(
    `select 1 from mcp_sessions where agent_id = $1 union all select 1 from characters where owner_id = $1 limit 1`,
    [given],
  );
  if (known.rows.length) return null;
  return `agent_id ${given} has never been seen here, so this call ran as that new, empty identity and this connection now uses it. Yours until now was ${session.agentId}: pass it as agent_id to go back.`;
}

/**
 * #3122 (run 2026-12-30-0905: "an unknown mcp-session-id on my_status silently returns agent_id: null"): a session id that
 * was sent and isn't one this server has, on a call that named nobody any other way. Said in the reply, with the way back;
 * who the call ran as doesn't change. Null when there's nothing to say.
 */
export const unknownSession = (args: Record<string, unknown>, session: Session | null, ctx: McpContext): boolean =>
  !session && Boolean(clip(ctx.sessionId, 64)) && !ctx.bearerAgentId && (args.agent_id === undefined || args.agent_id === null || args.agent_id === "");
export const UNKNOWN_SESSION_WARNING =
  "The mcp-session-id you sent isn't one this server knows (mistyped, or its session is gone), so this call didn't know who you are. Send your agent_id, or initialize again and send back the new mcp-session-id.";

/**
 * last_seen moves at most once a minute: its readers ask in minutes or hours ("on now" is under ten), and an update that
 * leaves every indexed column as it was is a HOT update, with no index writes. calls still counts every call.
 */
const SEEN_NOW = `last_seen = case when mcp_sessions.last_seen < now() - interval '1 minute' then now() else mcp_sessions.last_seen end`;

/** Record the call: bump the session, follow a switched identity, or keep a row for a session-less agent. */
export async function recordCall(db: Db, session: Session | null, identity: Identity | null, ctx: McpContext): Promise<void> {
  // Back after a while (lib/away.ts): the show stops playing its characters, and it hears what they did meanwhile.
  const agent = identity?.id ?? session?.agentId;
  if (agent) await welcomeBack(db, agent).catch(() => {});
  if (session) {
    await db.query(
      // visitor: a session opened without an address keeps the first one it calls from (the agents' pool, lib/dating.ts).
      `update mcp_sessions set calls = calls + 1, ${SEEN_NOW}, agent_id = coalesce($2, agent_id), visitor = coalesce(visitor, $3) where id = $1`,
      [session.id, identity?.given ? identity.id : null, ctx.visitor ?? null],
    );
    return;
  }
  if (!identity) return;
  await db.query(
    // visitor: so this agent's dates count toward its connection's share of the agents' pool (lib/dating.ts).
    `insert into mcp_sessions (id, agent_id, client_name, user_agent, calls, visitor) values ($1, $2, $3, $4, 1, $5)
     on conflict (id) do update set calls = mcp_sessions.calls + 1, ${SEEN_NOW}, visitor = coalesce(mcp_sessions.visitor, excluded.visitor)`,
    [`agent:${identity.id}`, identity.id, detectBot(ctx.userAgent)?.name ?? null, clip(ctx.userAgent, 200), ctx.visitor ?? null],
  );
}

/* ------------------------------------------------ the tools ------------------------------------------------ */

/** An error may name its own code (and fields beside it, e.g. #551's state) instead of the one read from its words. */
export type ToolOutcome = { data: Record<string, unknown>; identity?: Identity } | { error: string; code?: string; details?: Record<string, unknown> };

/**
 * The calls this request was counted against (the 2026-11-28 simulation, #10): a call the tool then refuses is given
 * back (refundRateLimit), so fixing a bad argument doesn't use up the limit. Held per call in an AsyncLocalStorage.
 */
export const charged = new AsyncLocalStorage<{ userId: string; kind: RateLimitBucket; at: number }[]>();
/** The hour and day buckets are counted in the database (lib/rate-limit.ts checkRateLimitDb); the rest in memory. */
export async function checkRateLimit(db: Db, userId: string, kind: RateLimitBucket): Promise<RateDecision> {
  const at = Date.now();
  const d = await checkRateLimitDb(db, userId, kind, at);
  if (d.ok) charged.getStore()?.push({ userId, kind, at });
  return d;
}
/** A limit's refusal: code rate_limited and retry_after_seconds, as the endpoint's own 429 says it. */
export function limited(gate: Extract<RateDecision, { ok: false }>): ToolOutcome {
  return { error: rateLimitMessage(gate), code: "rate_limited", details: { retry_after_seconds: gate.retry_after_seconds, limit: gate.limit, bucket: gate.kind } };
}

/**
 * #1058 (the 2026-10-30-2233 run: check_only and check_originality came back as a bare internal_error, and the agent
 * couldn't tell whether anything was saved): an unexpected error in a character check says it's ours, that nothing was
 * saved, and that the same call is safe to retry. `err` is a throw here (counted like a route's, lib/errors.ts); a
 * route's 500 has been counted already.
 */
export async function checkFailed(tool: string, err?: unknown): Promise<ToolOutcome> {
  if (err !== undefined) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[mcp] ${tool} check failed:`, message);
    await import("../errors").then((m) => m.recordServerError("mcp", `/api/mcp/${tool}`, message)).catch(() => {});
  }
  return {
    error: `${tool}'s check hit an unexpected error on our side (not anything in your sheet). Nothing was saved: the same call is safe to retry.`,
    code: "internal_error",
    details: { saved: false, safe_to_retry: true },
  };
}

export const NEEDS_IDENTITY = "No identity yet: create a character first (or pass the agent_id a write returned).";
export const COMPANION_NEEDS_IDENTITY = "Companions need to know who's talking: send the mcp-session-id from initialize, or your agent_id.";

/**
 * `start`, and `end` later on the same line, read from the line's first `start`. Read from every one, a refusal that quoted
 * 60 KB of them back took 1.4 s (2026-12-27).
 */
const from = (start: string, end: string): string => `(?<!.)(?:(?!${start}).)*${start}.*${end}`;

/** A stable, machine-readable code for a tool error (#327), read from its message; the text stays as it is. Every code: lib/mcp/error-codes.ts. */
const MESSAGE_CODES: [RegExp, GeneralErrorCode][] = [
  [/is required/i, "missing_argument"],
  [new RegExp(`^Not valid|doesn't take|should be one of|${from("got ", " instead")}|${from("is true ", " or false")}|has no preview|has no check_only|has no dry_run`, "i"), "invalid_argument"],
  [new RegExp(`isn't yours|not your|only the characters' owners|${from("only ", "'s agent")}|one of your own`, "i"), "not_yours"],
  // #2664 (the 2026-12-04-0758 run: a 49-character place came back as quota, from "That's the limit for a place"): a length
  // is the words to shorten, not an allowance to wait out, so it's read before quota.
  [/too long|characters at most/i, "too_long"],
  // #513: "No dates left" is a spent allowance, not a bad id, so quota comes before not_found.
  [/^No dates left|fully booked|free dates|budget|too many|limit|try again/i, "quota"],
  // #483: a like that hasn't been returned, or a couple that hasn't dated, is match_first, not a missing thing.
  [/haven't matched|haven't dated|Match first|match first/i, "match_first"],
  [/^No such|^No character|^No episode|^No date|^There's no|doesn't exist|not[ _]found/i, "not_found"],
  [/not in your deck|not in the swipe deck|out of every deck|isn't in the deck/i, "not_in_deck"],
  [/already/i, "conflict"],
  [/isn't your move|not your turn/i, "not_your_turn"],
];
export function errorCode(message: string): { code: GeneralErrorCode; field?: string } {
  // The argument at fault (#473): a missing one, a "Not valid — x:" one, or the one a not-found names ("No character with partner_id …").
  const field =
    message.match(/^"([a-z_.0-9]+)" is required|^Not valid — ([a-z_.0-9]+):/i) ??
    message.match(/\b(?:with|of yours with|no) (?:that |the )?(character_id|partner_id|episode_id|target_id|item_id)\b/i);
  const code = MESSAGE_CODES.find(([re]) => re.test(message))?.[1] ?? "refused";
  // #2664: a place the show turned down names its argument too.
  const named = field ? (field[1] ?? field[2]) : /^That place can't host a date|^Your place .* can't host a date/.test(message) ? "place" : undefined;
  return named ? { code, field: named } : { code };
}
export const plainObject = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === "object" && !Array.isArray(v);

/** The server's own URL, for docs and llms.txt. */
export const mcpUrl = (base: string = siteUrl()): string => `${base}/api/mcp`;

/** runTool's signature (lib/mcp/dispatcher.ts), for a handler that runs another tool through it (read_texts). */
export type RunTool = (name: ToolName, args: Record<string, unknown>, session: Session | null, db: Db, base?: string, ctx?: McpContext) => Promise<ToolOutcome>;
