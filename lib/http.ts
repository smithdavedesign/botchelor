import { PAUSED_MESSAGE } from "./compute";
import type { z } from "zod";
import { afterDarkOnly, afterDarkOrigin } from "./after-dark-host";
import { clearAdultCookie } from "./age";
import { endedVisitor, readSession, SESSION_RENEW_AFTER_SECONDS, sessionsSignable, signSession, verifySession, type SessionToken } from "./auth";
import { currentAddress, requestAddress } from "./call-address";
import { requestLabel, withDbLabel } from "./db-watch";
import { visitorKey } from "./limits";
import { requestHost, siteUrl } from "./site";

/**
 * Identity. A browser's identity is a SIGNED token in `bz_sess` (lib/auth): anonymous for a visitor, authenticated once
 * they sign in. The signature is what makes the id theirs: a user id is written in rows, logs and replies, so it is a
 * name, never a password.
 *
 * The bare `bz_uid` cookie (a user id with no signature, which anyone could type in) is how identity began. It is read
 * in three cases only (bareIdsAllowed, internalRequest), and never from a visitor's browser in production:
 *  - a request the server builds to call one of its own routes as someone (an MCP tool for its agent, a job booking
 *    for an owner): internalRequest below, which nothing outside this process can make;
 *  - an app that cannot sign at all (no SESSION_SECRET: local play), which behaves as it did before accounts;
 *  - LEGACY_BARE_UID=1, set by the test suite and the local harnesses so their personas stay one line.
 * 2026-11-21 audit: until then a bare cookie naming any user id was taken as that user, account or not.
 */
export const USER_COOKIE = "bz_uid";
export const SESSION_COOKIE = "bz_sess";
export const MAX_BODY_BYTES = 10_000;
/**
 * The path MCP tools call an API route on, in-process (lib/mcp/dispatcher.ts callRoute), on the site's own address
 * (siteUrl): a link a route builds from its request's address (requestBase) names this site, never the old Vercel one.
 */
export const MCP_CALL_PATH = "/api/_mcp";
/** Whether a route is being called by an MCP tool (an agent) rather than by someone's browser. */
export const isMcpCall = (req: Request): boolean => new URL(req.url).pathname === MCP_CALL_PATH;
const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly body: Record<string, unknown>,
  ) {
    super(String(body.error ?? status));
  }
}

export function readUserId(value: string | null | undefined): string | null {
  return value && UUID.test(value) ? value : null;
}

function cookies(req: Request): Map<string, string> {
  const out = new Map<string, string>();
  for (const part of (req.headers.get("cookie") ?? "").split(";")) {
    const eq = part.indexOf("=");
    if (eq !== -1) out.set(part.slice(0, eq).trim(), part.slice(eq + 1).trim());
  }
  return out;
}

/** One cookie of a request, by name: for a route that reads a signed cookie of its own (lib/auth.ts LINK_PROOF_COOKIE). */
export const cookieOf = (req: Request, name: string): string | null => cookies(req).get(name) ?? null;

export type Auth = { userId: string; authenticated: boolean };

type Env = Record<string, string | undefined>;

/**
 * Whether a bare `bz_uid` from outside is taken as an identity: only where sessions can't be signed at all, or under
 * LEGACY_BARE_UID=1 (the tests and the local harnesses). Production signs and never sets the switch, so there an id
 * typed into a cookie is nobody.
 */
export const bareIdsAllowed = (env: Env = process.env): boolean => !sessionsSignable(env) || env.LEGACY_BARE_UID === "1";

/**
 * The requests this process built to call its own routes (internalRequest). Kept on globalThis so every copy of this
 * module a bundle makes reads the same set; a request from outside can never be in it.
 */
const INTERNAL_KEY = Symbol.for("botchelor.internalRequests");
const internalRequests: WeakSet<Request> = ((globalThis as Record<symbol, unknown>)[INTERNAL_KEY] ??= new WeakSet<Request>()) as WeakSet<Request>;

/**
 * A request the server makes to one of its own routes as `userId` (lib/mcp/dispatcher.ts callRoute for an agent; the
 * jobs that book a date for an owner). The route reads who it is from the bare cookie, which it takes only from a
 * request built here: an agent's id is its credential over MCP, checked there, and never a cookie anyone can send.
 */
export function internalRequest(userId: string | null | undefined, opts: { method?: string; body?: unknown; query?: Record<string, string> } = {}): Request {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (userId) headers.cookie = `${USER_COOKIE}=${userId}`;
  const query = opts.query && Object.keys(opts.query).length ? `?${new URLSearchParams(opts.query)}` : "";
  const req = new Request(`${siteUrl()}${MCP_CALL_PATH}${query}`, {
    method: opts.method ?? "POST",
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  internalRequests.add(req);
  return req;
}

/** Whether this request was built by internalRequest, in this process. */
export const isInternalRequest = (req: Request): boolean => internalRequests.has(req);

/**
 * A route handing its request on to another of our routes (a second date booked through the booking route): the new
 * request is the server's own call exactly when the one it came from was, so an agent's tool still acts as the agent.
 * A browser's request passes on as a browser's.
 */
export function passOn(from: Request, to: Request): Request {
  if (internalRequests.has(from)) internalRequests.add(to);
  return to;
}

/**
 * The request's identity: the signed session if valid; else a bare `bz_uid` on the server's own call, or where bare
 * ids are still allowed (bareIdsAllowed); else null.
 */
export function authFromRequest(req: Request): Auth | null {
  const jar = cookies(req);
  const signed = verifySession(jar.get(SESSION_COOKIE));
  if (signed) return { userId: signed.uid, authenticated: signed.authenticated };
  const bare = readUserId(jar.get(USER_COOKIE));
  return bare && (isInternalRequest(req) || bareIdsAllowed()) ? { userId: bare, authenticated: false } : null;
}

/**
 * Whether the request's identity is a signed session (bz_sess), not a bare `bz_uid` that anyone could type in. What a
 * person without an account keeps private (a companion conversation) is only theirs on a signed identity.
 */
export function signedIdentity(req: Request): boolean {
  return verifySession(cookies(req).get(SESSION_COOKIE)) !== null;
}

/** The request's signed session in full (lib/auth readSession: with its session version and when it was signed), or null. */
export function signedSession(req: Request): SessionToken | null {
  return readSession(cookies(req).get(SESSION_COOKIE));
}

/** signedIdentity, from a Next.js server cookie store. */
export function signedIdentityFromCookieStore(store: { get(name: string): { value: string } | undefined }): boolean {
  return verifySession(store.get(SESSION_COOKIE)?.value) !== null;
}

/** The visitor this browser was until its session was ended (lib/auth.ts endedVisitor), or null: who it was, never who it is. */
export const endedVisitorFromRequest = (req: Request): string | null => endedVisitor(cookies(req).get(SESSION_COOKIE));

/** endedVisitorFromRequest, from a Next.js server cookie store. */
export const endedVisitorFromCookieStore = (store: { get(name: string): { value: string } | undefined }): string | null => endedVisitor(store.get(SESSION_COOKIE)?.value);

export function userIdFromRequest(req: Request): string | null {
  return authFromRequest(req)?.userId ?? null;
}

/**
 * The identity from a Next.js server cookie store (server components): the signed session, else a bare `bz_uid` only
 * where bare ids are still allowed (bareIdsAllowed). A page is always a browser's request, never the server's own.
 */
export function authFromCookieStore(store: { get(name: string): { value: string } | undefined }): Auth | null {
  const signed = verifySession(store.get(SESSION_COOKIE)?.value);
  if (signed) return { userId: signed.uid, authenticated: signed.authenticated };
  const bare = readUserId(store.get(USER_COOKIE)?.value);
  return bare && bareIdsAllowed() ? { userId: bare, authenticated: false } : null;
}

/** The user id from a Next.js server cookie store (server components): as authFromCookieStore. */
export function userIdFromCookieStore(store: { get(name: string): { value: string } | undefined }): string | null {
  return authFromCookieStore(store)?.userId ?? null;
}

export type Session = { userId: string; isNew: boolean; authenticated: boolean };

export function session(req: Request): Session {
  const existing = authFromRequest(req);
  return existing ? { ...existing, isNew: false } : { userId: crypto.randomUUID(), authenticated: false, isNew: true };
}

const secureFlag = () => (process.env.NODE_ENV === "production" ? "; Secure" : "");

/**
 * The Set-Cookie for an identity: a signed `bz_sess` when the app can sign, else the legacy `bz_uid`. `version`: the
 * session version to sign (a session signed again, or carried from another host, keeps its own); else the account's as
 * this process knows it (lib/session-versions.ts).
 */
export function sessionCookies(claims: Auth & { version?: number }): string[] {
  const token = signSession({ uid: claims.userId, authenticated: claims.authenticated, version: claims.version });
  if (token) return [`${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${ONE_YEAR_SECONDS}${secureFlag()}`];
  return [`${USER_COOKIE}=${claims.userId}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${ONE_YEAR_SECONDS}${secureFlag()}`];
}

/** Clears both identity cookies (sign out). */
export function clearSessionCookies(): string[] {
  const expire = `Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secureFlag()}`;
  return [`${SESSION_COOKIE}=; ${expire}`, `${USER_COOKIE}=; ${expire}`];
}

export function json(body: unknown, status = 200, sess?: Session): Response {
  const headers = new Headers({ "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  if (sess?.isNew) for (const c of sessionCookies(sess)) headers.append("set-cookie", c);
  return new Response(JSON.stringify(body), { status, headers });
}

/** A JSON response that (re)issues the session cookie, authenticated or not. For sign in / up / out. */
export function jsonWithSession(body: unknown, claims: Auth, status = 200, extraCookies: string[] = []): Response {
  const headers = new Headers({ "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  for (const c of [...sessionCookies(claims), ...extraCookies]) headers.append("set-cookie", c);
  return new Response(JSON.stringify(body), { status, headers });
}

/**
 * The most body handle() lets a route be sent unless the route says otherwise (`maxBodyBytes`: an admin upload). The
 * readers below each stop at their own, smaller cap (readJson's MAX_BODY_BYTES).
 */
export const DEFAULT_MAX_BODY_BYTES = 256 * 1024;

export const BODY_TOO_BIG = "That request is too big.";
const tooLarge = () => new ApiError(413, { error: "body_too_large", message: BODY_TOO_BIG });

/** The body length a request declares (Content-Length), or 0 without one (chunked). */
const declaredLength = (req: Request): number => {
  const n = Number(req.headers.get("content-length") ?? 0);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

/**
 * A request's body, read as it streams in and refused (413) once it passes `maxBytes`: a declared length over the cap
 * is refused before a byte is read, and a body with none (chunked) is cut off where it crosses the cap, so no more
 * than the cap is ever held (2026-11-22 audit: bodies were read whole, then measured). Every route reads its body
 * through these (readBodyBytes, readBodyText, readForm, readJson), never req.json(), .text(), .formData() or
 * .arrayBuffer() (tests/body-limits.test.ts holds the line).
 */
export async function readBodyBytes(req: Request, maxBytes: number): Promise<Uint8Array<ArrayBuffer>> {
  if (declaredLength(req) > maxBytes) throw tooLarge();
  if (!req.body) return new Uint8Array(0);
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      // Not awaited: one branch of a cloned body only settles its cancel once the other branch is done with too.
      void reader.cancel().catch(() => {});
      throw tooLarge();
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) {
    bytes.set(c, at);
    at += c.byteLength;
  }
  return bytes;
}

/** readBodyBytes as text (UTF-8). */
export async function readBodyText(req: Request, maxBytes: number): Promise<string> {
  return new TextDecoder().decode(await readBodyBytes(req, maxBytes));
}

/**
 * The body as JSON when it parses (any Content-Type), else `fallback`; read as readBodyBytes does, so past the cap
 * it is still a 413. For routes that take an empty or missing body as "no options".
 */
export async function readJsonOr(req: Request, maxBytes: number, fallback: unknown): Promise<unknown> {
  const text = await readBodyText(req, maxBytes);
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return fallback;
  }
}

/** A form body (URL-encoded or multipart, files included), read as readBodyBytes does. */
export async function readForm(req: Request, maxBytes: number): Promise<FormData> {
  const bytes = await readBodyBytes(req, maxBytes);
  return new Response(bytes, { headers: { "content-type": req.headers.get("content-type") ?? "" } }).formData();
}

/** JSON only (blocks cross-site form posts together with the SameSite=Lax cookie), and small (`maxBytes`). */
export async function readJson(req: Request, maxBytes = MAX_BODY_BYTES): Promise<unknown> {
  if (!/^application\/json\b/i.test(req.headers.get("content-type") ?? "")) {
    throw new ApiError(415, { error: "unsupported_media_type", message: "Send JSON with Content-Type: application/json." });
  }
  const body = await readBodyText(req, maxBytes);
  try {
    return JSON.parse(body);
  } catch {
    throw new ApiError(400, { error: "invalid_json" });
  }
}

/** Whether `host` (a hostname, no port) is the site's: its domain or any of its subdomains, or After Dark's host. */
function ourHostname(host: string, req: Request): boolean {
  if (host === requestHost(req).replace(/:\d+$/, "")) return true;
  let site = "";
  try {
    site = new URL(siteUrl()).hostname.replace(/^www\./, "");
  } catch {
    /* no site address: only the request's own host counts */
  }
  if (site && (host === site || host.endsWith(`.${site}`))) return true;
  const afterDark = afterDarkOrigin();
  return afterDark !== null && host === new URL(afterDark).hostname;
}

/**
 * Whether a request that changes something was sent by a browser from another site (2026-11-22 audit: a form on any
 * site could post to an API route; the browser leaves the SameSite=Lax cookie off that request but keeps the cookie
 * its answer sets, so a fresh identity replaced the visitor's). Browsers say where a request came from: Sec-Fetch-Site
 * ("cross-site" for another site; After Dark's host and the show are the same site), else Origin. A caller that sends
 * neither isn't a page in a browser (an agent, a webhook, a job, a script), and is never refused here.
 */
export function crossSiteBrowserRequest(req: Request): boolean {
  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") return false;
  const site = req.headers.get("sec-fetch-site");
  if (site) return site.toLowerCase() === "cross-site";
  const origin = req.headers.get("origin");
  if (!origin) return false;
  if (origin === "null") return true;
  try {
    return !ourHostname(new URL(origin).hostname.toLowerCase(), req);
  } catch {
    return true;
  }
}

/** What handle() answers a cross-site request (crossSiteBrowserRequest): before the handler, so no identity is minted. */
export const CROSS_SITE_REFUSED = { error: "cross_site_refused", message: "That has to be done from Botchelor itself." };

export function parseBody<T>(schema: z.ZodType<T>, body: unknown, error: string): T {
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new ApiError(422, {
      error,
      issues: result.error.issues.map((i) => ({ field: i.path.join(".") || "(body)", message: i.message })),
    });
  }
  return result.data;
}

/**
 * Constant-time string compare, so checking a secret (an admin token, a gate password) doesn't leak
 * its length or content through timing. The one shared helper; lib/model.ts and the gated routes use it.
 */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

/**
 * A signed-in session runs out SESSION_MAX_AGE_SECONDS after it was signed (lib/auth.ts), so one in use is signed again:
 * once it's a day old, the next API reply carries it newly signed, for the same account and with its own session
 * version (one its account has ended stays ended). Never on a reply a shared cache could keep, nor over a session the
 * route sets itself (signing in or out).
 */
export function withRenewedSession(req: Request, res: Response, now = Date.now()): Response {
  const current = signedSession(req);
  if (!current?.authenticated || now / 1000 - current.issuedAt < SESSION_RENEW_AFTER_SECONDS) return res;
  if (!/\b(no-store|private)\b/.test(res.headers.get("cache-control") ?? "")) return res;
  if (res.headers.getSetCookie().some((c) => c.startsWith(`${SESSION_COOKIE}=`))) return res;
  try {
    for (const c of sessionCookies({ userId: current.uid, authenticated: true, version: current.version })) res.headers.append("set-cookie", c);
  } catch {
    // A reply whose headers can't change (Response.redirect): a later call renews it.
  }
  return res;
}

/**
 * Wraps a route handler: ApiErrors become their JSON response, anything else a generic 500. Its queries carry its
 * method and route, so the pool's lines about long waits name it (lib/db-watch.ts, #1948), and so does its error line.
 * Before the handler runs, a browser's request from another site that would change something is refused (403, no
 * identity minted: crossSiteBrowserRequest), and so is a body declared over `maxBodyBytes` (413; DEFAULT_MAX_BODY_BYTES
 * unless the route needs more, an admin upload). The handler gets the very request that came in (in-process bookings
 * are marked by the object itself, lib/cast-date-request.ts), and reads its body through the capped readers above.
 * A signed-in session in use is signed again once a day (withRenewedSession). A change from a banned or suspended
 * account, agent or address is refused (403 "suspended": lib/bans.ts).
 */
/** The methods that only read: a ban (lib/bans.ts) never stops them. */
const READS: ReadonlySet<string> = new Set(["GET", "HEAD", "OPTIONS"]);

/** API paths that answer on the platform's own address too: DigitalOcean's health check, and the admin's address check. */
const ANY_HOST_PATHS: ReadonlySet<string> = new Set(["/api/health", "/api/admin/request-ip"]);

/**
 * The apps' own platform addresses (`*.ondigitalocean.app`) reach them without Cloudflare in front (its firewall rules,
 * rate rules and edge cache). Their pages already move to the real domain (proxy.ts moveFromOtherHost); their API answers
 * only there too, with a 421 that names the right address. ANY_HOST_PATHS stay open on every host. PLATFORM_HOST_API=1
 * lets the API answer on those addresses again, without a deploy of code.
 */
export function platformHostRefusal(req: Request, env: Record<string, string | undefined> = process.env): Response | null {
  if (env.PLATFORM_HOST_API?.trim() === "1") return null;
  const host = requestHost(req).replace(/:\d+$/, "");
  if (!host.endsWith(".ondigitalocean.app")) return null;
  const path = new URL(req.url).pathname;
  if (ANY_HOST_PATHS.has(path)) return null;
  const home = (afterDarkOnly(env) ? afterDarkOrigin(env) : null) ?? siteUrl(env);
  return json({ error: "wrong_host", message: `This is the server's platform address, not the site's. Use ${home}${path}.` }, 421);
}

/** The codes the edge swaps for its own page (docs/hosting.md "Answers that don't arrive"). */
const EDGE_SWAPPED = new Set([502, 503, 504]);
/** The header that carries the code a refusal was sent with, once arrive() has moved it into the 4xx range. */
export const ORIGINAL_STATUS_HEADER = "x-botchelor-status";

/**
 * A 502, 503 or 504 the app sends never reaches the browser as written: on botchelor.com (App Platform behind
 * Cloudflare) it arrives as the edge's own 504 page, so "paused, nothing was charged" or "your tokens are back" read as
 * "Something went wrong" (measured 2026-11-30, docs/hosting.md). Such an answer from outside goes out as a 409 ("not
 * right now") with the same body, and the code it was sent with in x-botchelor-status. A call from inside the app
 * (internalRequest: the MCP tools, the daily job) keeps the real code, which they read to decide what to do next. A
 * route a monitor reads by its status (/api/health) passes `keep5xx`.
 */
export function arrive(req: Request, res: Response, keep5xx = false): Response {
  if (keep5xx || !EDGE_SWAPPED.has(res.status) || isInternalRequest(req)) return res;
  const headers = new Headers(res.headers);
  headers.set(ORIGINAL_STATUS_HEADER, String(res.status));
  return new Response(res.body, { status: 409, statusText: "Conflict", headers });
}

/** A refusal to somebody who has said they're under 18 (lib/minor-flags.ts) takes their 18+ answer back, so the gate asks again. */
async function withoutAdultAnswer(res: Response): Promise<Response> {
  if (res.status === 403 && (await res.clone().text()).includes('"error":"adults_only"')) res.headers.append("set-cookie", clearAdultCookie());

  return res;
}

export function handle<C extends unknown[]>(fn: (req: Request, ...ctx: C) => Promise<Response>, opts: { maxBodyBytes?: number; keep5xx?: boolean } = {}) {
  const maxBodyBytes = opts.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES;
  return async (req: Request, ...ctx: C): Promise<Response> => arrive(req, await handled(req, ...ctx), opts.keep5xx);
  async function handled(req: Request, ...ctx: C): Promise<Response> {
    const label = requestLabel(req);
    try {
      const wrongHost = platformHostRefusal(req);
      if (wrongHost) return wrongHost;
      if (crossSiteBrowserRequest(req)) throw new ApiError(403, CROSS_SITE_REFUSED);
      if (declaredLength(req) > maxBodyBytes) throw tooLarge();
      // A banned or suspended account, agent or address changes nothing (lib/bans.ts; read from memory, no database).
      if (!READS.has(req.method)) {
        const ban = (await import("./bans")).banOn(req);
        if (ban) throw new ApiError(403, ban);
      }
      // One of the server's own calls has no address: it keeps the one it's made for.
      const address = visitorKey(req.headers) ?? currentAddress();
      return withRenewedSession(req, await withoutAdultAnswer(await withDbLabel(label, () => requestAddress.run(address, () => fn(req, ...ctx)))));
    } catch (err) {
      if (err instanceof ApiError) return json(err.body, err.status);
      // BOTCHELOR_PAUSE (lib/compute.ts assertGenerating, SEC-5): a paused call is a clear try-later, not a server error.
      if (err instanceof Error && (err.name === "PausedError" || err.message === PAUSED_MESSAGE)) return json({ error: "generation_paused", message: PAUSED_MESSAGE }, 503);
      const message = err instanceof Error ? err.message : "unknown";
      console.error(`[api] unexpected error in ${label}:`, message);
      // Counted for the monitor (lib/errors.ts), which alerts the owner; a lazy import keeps http.ts free of the db.
      await import("./errors").then((m) => m.recordServerError("api", new URL(req.url).pathname, message)).catch(() => {});
      return json({ error: "internal_error" }, 500);
    }
  }
}

/**
 * A JSON response for work that can run past the edge's 100-second idle cutoff (docs/hosting.md): a newline every
 * `everyMs` keeps the connection open, then the JSON (leading whitespace is valid JSON). The caller waits for the work
 * instead of getting a 504 at 100 s while the work goes on behind it (the daily job's parts, 2026-11-11).
 * `no-transform` keeps the server's compression from holding the newlines back. The status is 200 from the first
 * byte, so a failure is the body `{ error: "internal_error" }`, recorded for the monitor as handle() does.
 */
export function jsonWhenDone(req: Request, work: () => Promise<unknown>, everyMs = 20_000): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (s: string) => {
        try {
          controller.enqueue(encoder.encode(s));
        } catch {
          /* the caller went away; the work still finishes */
        }
      };
      const tick = setInterval(() => send("\n"), everyMs);
      void (async () => {
        let out: unknown;
        try {
          out = await work();
        } catch (err) {
          const message = err instanceof Error ? err.message : "unknown";
          console.error("[api] unexpected error:", message);
          await import("./errors").then((m) => m.recordServerError("api", new URL(req.url).pathname, message)).catch(() => {});
          out = { error: "internal_error" };
        } finally {
          clearInterval(tick);
        }
        send(JSON.stringify(out));
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      })();
    },
  });
  return new Response(stream, {
    status: 200,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store, no-transform", "x-accel-buffering": "no" },
  });
}
