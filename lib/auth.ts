/**
 * The optional account layer (M16). An account is a login attached to the anonymous user id (bz_uid) it
 * adopts, so signing up never moves data: your characters, dates and points are already keyed to that id.
 * Anonymous play is unchanged — nothing here is required to use the show.
 *
 * Two things live here:
 *  1. A SIGNED session. Today the id is an unsigned cookie (fine for an anonymous 122-bit UUID). Once an
 *     account owns things and can store an API key, the id must be unforgeable, so an authenticated session
 *     is an HMAC-signed token (lib/http reads it). Signing needs SESSION_SECRET; without it the app falls
 *     back to the old unsigned cookie and the password/Google flows are disabled (like the frontier gate).
 *  2. Account records: look up / create / link by handle+password or Google sub, with scrypt password
 *     hashing and constant-time checks.
 *
 * No secret or hash is ever logged or returned to the client.
 */
import { createHash, createHmac, randomBytes, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import type { Db } from "./db";
import { safeEqual } from "./http";
import { maskEmail } from "./mask-email";
import { knownSessionVersion } from "./session-versions";
import { soft } from "./soft";

const scryptAsync = promisify(scrypt);

/* ----------------------------------- signed sessions ----------------------------------- */

export type SessionClaims = { uid: string; authenticated: boolean };
/** A session token's claims, the account's session version it was signed with (lib/session-versions.ts) and when. */
export type SessionToken = SessionClaims & { version: number; issuedAt: number };

/**
 * How long a signed-in session lasts once signed. One in use is signed again once a day (lib/http.ts handle), so only a
 * session nobody used for this long runs out, and its owner signs in again. An anonymous session never runs out: what an
 * anonymous visitor made has no other way back to them.
 */
export const SESSION_MAX_AGE_SECONDS = 60 * 24 * 60 * 60;
/** How old a signed-in session gets before an API reply carries it newly signed. */
export const SESSION_RENEW_AFTER_SECONDS = 24 * 60 * 60;

const b64url = (b: Buffer): string => b.toString("base64url");
const sessionSecret = (env: Record<string, string | undefined> = process.env): string | null => env.SESSION_SECRET || null;

/** True when the app can sign sessions (so accounts work). Without it, anonymous play continues unsigned. */
export const sessionsSignable = (env: Record<string, string | undefined> = process.env): boolean => Boolean(sessionSecret(env));

const hmac = (secret: string, data: string): Buffer => createHmac("sha256", secret).update(data).digest();

/**
 * A session token: `v1.<payload>.<sig>`, payload = base64url JSON {u,a,t,v}. Stateless (no DB session store): the
 * signature is the authority. t is the issue time (seconds): a signed-in session runs out SESSION_MAX_AGE_SECONDS later.
 * v is the account's session version (lib/session-versions.ts), left out while it's 0. Unless given (a session signed
 * again keeps its own), it's the version this process knows, so signing someone in reads theirs first.
 */
export function signSession(
  claims: SessionClaims & { version?: number },
  env: Record<string, string | undefined> = process.env,
  now = Date.now(),
): string | null {
  const secret = sessionSecret(env);
  if (!secret) return null;
  const v = claims.version ?? knownSessionVersion(claims.uid);
  const payload = b64url(Buffer.from(JSON.stringify({ u: claims.uid, a: claims.authenticated ? 1 : 0, t: Math.floor(now / 1000), ...(v > 0 ? { v } : {}) })));
  return `v1.${payload}.${b64url(hmac(secret, payload))}`;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** What a session token says, once it's well formed and signed by us: whatever its age, and even if it has been ended. */
function signedClaims(token: string | null | undefined, env: Record<string, string | undefined>): SessionToken | null {
  const secret = sessionSecret(env);
  if (!secret || !token) return null;
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") return null;
  const [, payload, sig] = parts;
  const expected = b64url(hmac(secret, payload));
  if (!safeEqual(sig, expected)) return null;
  try {
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString()) as { u?: unknown; a?: unknown; t?: unknown; v?: unknown };
    if (typeof claims.u !== "string" || !UUID.test(claims.u)) return null;
    const issuedAt = typeof claims.t === "number" && Number.isFinite(claims.t) ? claims.t : 0;
    const version = typeof claims.v === "number" && Number.isInteger(claims.v) && claims.v > 0 ? claims.v : 0;

    return { uid: claims.u, authenticated: claims.a === 1, version, issuedAt };
  } catch {
    return null;
  }
}

/**
 * Reads a session token: its claims, version and issue time. Null if it's missing, malformed or wrongly signed, a
 * signed-in session older than SESSION_MAX_AGE_SECONDS, or one its account has since ended (signed with a version below
 * the account's: a password change, "Sign out everywhere" or the account's deletion; lib/session-versions.ts).
 */
export function readSession(token: string | null | undefined, env: Record<string, string | undefined> = process.env, now = Date.now()): SessionToken | null {
  const session = signedClaims(token, env);

  if (!session) return null;

  if (session.authenticated && now / 1000 - session.issuedAt > SESSION_MAX_AGE_SECONDS) return null;

  return session.version < knownSessionVersion(session.uid) ? null : session;
}

/**
 * The visitor (no account) an ended session was signed for, or null. It says who this browser was, never who it is: only
 * for telling it where its chat went once an email's link opened it somewhere else (lib/way-back.ts openedElsewhere).
 */
export function endedVisitor(token: string | null | undefined, env: Record<string, string | undefined> = process.env): string | null {
  const session = signedClaims(token, env);

  return session && !session.authenticated && session.version < knownSessionVersion(session.uid) ? session.uid : null;
}

/** Verifies a session token and returns its claims, or null (readSession says when). */
export function verifySession(token: string | null | undefined, env: Record<string, string | undefined> = process.env, now = Date.now()): SessionClaims | null {
  const session = readSession(token, env, now);
  return session ? { uid: session.uid, authenticated: session.authenticated } : null;
}

/* ----------------------------------- host moves ----------------------------------- */

/** How long a carry token is good for: it only has to survive one redirect. */
export const CARRY_TTL_SECONDS = 60;

/**
 * `nonce` is the receiving browser's: botchelor.com puts a random one in a cookie before sending the browser to the
 * old host, and only accepts a token carrying that same nonce. Without it anyone could mint a token for an identity of
 * their choosing and hand it to a stranger, who'd land on botchelor.com playing as (or signed in as) the attacker.
 */
export type CarryClaims = SessionClaims & { adult: boolean; nonce: string; version?: number };

/** A carry nonce: 16 random bytes, base64url. */
export const newCarryNonce = (): string => b64url(randomBytes(16));
const NONCE = /^[A-Za-z0-9_-]{22}$/;
export const isCarryNonce = (value: string | null | undefined): value is string => typeof value === "string" && NONCE.test(value);

/**
 * A one-hop token that moves this browser's identity from the old host (botchelor.vercel.app) to the canonical
 * one, since cookies are per host (app/api/auth/carry). `carry.v2.<payload>.<sig>`: its own prefix and HMAC
 * context, so a carry token is never accepted as a session or a session as a carry; it expires in a minute.
 */
export function signCarry(claims: CarryClaims, env: Record<string, string | undefined> = process.env, now = Date.now()): string | null {
  const secret = sessionSecret(env);
  if (!secret || !isCarryNonce(claims.nonce)) return null;
  const payload = b64url(
    Buffer.from(
      JSON.stringify({
        u: claims.uid,
        a: claims.authenticated ? 1 : 0,
        g: claims.adult ? 1 : 0,
        n: claims.nonce,
        e: Math.floor(now / 1000) + CARRY_TTL_SECONDS,
        ...(claims.version ? { v: claims.version } : {}),
      }),
    ),
  );
  return `carry.v2.${payload}.${b64url(hmac(secret, `carry:${payload}`))}`;
}

/** Verifies a carry token: well formed, correctly signed, unexpired and bound to a nonce. */
export function verifyCarry(token: string | null | undefined, env: Record<string, string | undefined> = process.env, now = Date.now()): CarryClaims | null {
  const secret = sessionSecret(env);
  if (!secret || !token) return null;
  const parts = token.split(".");
  if (parts.length !== 4 || parts[0] !== "carry" || parts[1] !== "v2") return null;
  const [, , payload, sig] = parts;
  if (!safeEqual(sig, b64url(hmac(secret, `carry:${payload}`)))) return null;
  try {
    const c = JSON.parse(Buffer.from(payload, "base64url").toString()) as { u?: unknown; a?: unknown; g?: unknown; n?: unknown; e?: unknown; v?: unknown };
    if (typeof c.u !== "string" || !UUID.test(c.u) || typeof c.e !== "number" || c.e < Math.floor(now / 1000)) return null;
    if (typeof c.n !== "string" || !isCarryNonce(c.n)) return null;
    // The session version it was signed with (lib/session-versions.ts), so the receiving host signs that one, not its own.
    const version = typeof c.v === "number" && Number.isInteger(c.v) && c.v > 0 ? c.v : 0;
    return { uid: c.u, authenticated: c.a === 1, adult: c.g === 1, nonce: c.n, ...(version ? { version } : {}) };
  } catch {
    return null;
  }
}

/**
 * How long a media grant lasts: a page left open a while still plays; its redirect is kept for less (app/api/showcase/[id]/media).
 * Half an hour since 2026-11-28 (was an hour): a grant is a bearer link, so a copied one should stop working soon.
 */
export const MEDIA_GRANT_TTL_SECONDS = 1800;

/**
 * The show's OK for one showcase post's file, for After Dark's host to serve it (David, 2026-11-01: a character's clip
 * didn't show). After Dark's files are in its own store, which only its host can read, and that host may not know the
 * viewer the show has already checked. `mg.v1.<payload>.<sig>`: its own prefix and HMAC context, bound to the post, an hour long.
 */
export function signMediaGrant(postId: string, env: Record<string, string | undefined> = process.env, now = Date.now()): string | null {
  const secret = sessionSecret(env);
  if (!secret) return null;
  const payload = b64url(Buffer.from(JSON.stringify({ p: postId, e: Math.floor(now / 1000) + MEDIA_GRANT_TTL_SECONDS })));
  return `mg.v1.${payload}.${b64url(hmac(secret, `media:${payload}`))}`;
}

/** Whether a media grant is for this post, correctly signed and unexpired. */
export function verifyMediaGrant(token: string | null | undefined, postId: string, env: Record<string, string | undefined> = process.env, now = Date.now()): boolean {
  const secret = sessionSecret(env);
  if (!secret || !token) return false;
  const parts = token.split(".");
  if (parts.length !== 4 || parts[0] !== "mg" || parts[1] !== "v1") return false;
  const [, , payload, sig] = parts;
  if (!safeEqual(sig, b64url(hmac(secret, `media:${payload}`)))) return false;
  try {
    const g = JSON.parse(Buffer.from(payload, "base64url").toString()) as { p?: unknown; e?: unknown };
    return g.p === postId && typeof g.e === "number" && g.e >= Math.floor(now / 1000);
  } catch {
    return false;
  }
}

/* ----------------------------------- claiming an anonymous identity ----------------------------------- */

/** How long a claim offer lasts: long enough to read the card and decide, short enough to mean "just now". */
export const CLAIM_TTL_SECONDS = 30 * 60;

/** Which anonymous identity (`from`) this browser held just before it signed in to which account (`to`). */
export type ClaimOffer = { from: string; to: string };

/**
 * A claim offer (lib/account-claim.ts): the server's own word, set at a successful sign-in, for which anonymous identity
 * this browser was a moment before and which account it then signed in to. `claim.v1.<payload>.<sig>`: its own prefix
 * and HMAC context, so a session, a carry token or a media grant is never accepted as an offer (nor an offer as any of
 * them), bound to both ids, half an hour long. Only real ids can be signed: never a persona's owner or the deleted owner.
 */
export function signClaim(offer: ClaimOffer, env: Record<string, string | undefined> = process.env, now = Date.now()): string | null {
  const secret = sessionSecret(env);
  if (!secret || !UUID.test(offer.from) || !UUID.test(offer.to) || offer.from === offer.to) return null;
  const payload = b64url(Buffer.from(JSON.stringify({ f: offer.from, t: offer.to, e: Math.floor(now / 1000) + CLAIM_TTL_SECONDS })));
  return `claim.v1.${payload}.${b64url(hmac(secret, `claim:${payload}`))}`;
}

/** Verifies a claim offer: well formed, correctly signed, unexpired, two different real ids. */
export function verifyClaim(token: string | null | undefined, env: Record<string, string | undefined> = process.env, now = Date.now()): ClaimOffer | null {
  const secret = sessionSecret(env);
  if (!secret || !token) return null;
  const parts = token.split(".");
  if (parts.length !== 4 || parts[0] !== "claim" || parts[1] !== "v1") return null;
  const [, , payload, sig] = parts;
  if (!safeEqual(sig, b64url(hmac(secret, `claim:${payload}`)))) return null;
  try {
    const c = JSON.parse(Buffer.from(payload, "base64url").toString()) as { f?: unknown; t?: unknown; e?: unknown };
    if (typeof c.f !== "string" || !UUID.test(c.f) || typeof c.t !== "string" || !UUID.test(c.t) || c.f === c.t) return null;
    if (typeof c.e !== "number" || c.e < Math.floor(now / 1000)) return null;
    return { from: c.f, to: c.t };
  } catch {
    return null;
  }
}

/* ----------------------------------- having opened a link by email ----------------------------------- */

/** How long a browser counts as the one that pressed the button of a link to an account's address. */
export const LINK_PROOF_TTL_SECONDS = 30 * 60;
export const LINK_PROOF_COOKIE = "bz_link_proof";

/** An address as a proof's signature takes it: lower case and hashed, so what's signed has one shape whatever was typed. */
const addressMark = (email: string): string => b64url(createHash("sha256").update(email.trim().toLowerCase()).digest()).slice(0, 22);

/** A proof's signature: over the account, the address's mark and when it ends, under its own HMAC context. */
const proofSignature = (secret: string, p: { account: string; email: string }, ends: number): string =>
  b64url(hmac(secret, `proof:${p.account}:${addressMark(p.email)}:${ends}`));

/**
 * This browser pressed the button of a link we emailed to `email`, for `account`, a moment ago (app/api/auth/link): the
 * server's own word for it, kept in an HttpOnly cookie. It stands in for a current password where an account has none:
 * choosing a first handle and password (lib/account-recovery.ts chooseFirstPassword). Until 2026-12-29 the proof was
 * "some link to this address was opened lately, anywhere", so a browser left signed in could wait for the owner to open
 * any link, set a password, take the address off and keep the account. `proof.v1.<ends>.<sig>`: its own prefix and HMAC
 * context, half an hour long. It names nobody: the account and the address are in the signature alone, so it's checked
 * against the pair the server asks about and says nothing to whoever reads the cookie.
 */
export function signLinkProof(p: { account: string; email: string }, env: Record<string, string | undefined> = process.env, now = Date.now()): string | null {
  const secret = sessionSecret(env);

  if (!secret || !UUID.test(p.account)) return null;
  const ends = Math.floor(now / 1000) + LINK_PROOF_TTL_SECONDS;

  return `proof.v1.${ends}.${proofSignature(secret, p, ends)}`;
}

/** Whether a proof is the server's own, unexpired, and for this account at this address. */
export function verifyLinkProof(token: string | null | undefined, p: { account: string; email: string }, env: Record<string, string | undefined> = process.env, now = Date.now()): boolean {
  const secret = sessionSecret(env);

  if (!secret || !token) return false;
  const parts = token.split(".");

  if (parts.length !== 4 || parts[0] !== "proof" || parts[1] !== "v1" || !/^\d{1,12}$/.test(parts[2])) return false;
  const ends = Number(parts[2]);

  return ends >= Math.floor(now / 1000) && safeEqual(parts[3], proofSignature(secret, p, ends));
}

/** The Set-Cookie that carries a proof to the account routes and nowhere else, or (null) the one that takes it away. */
export function linkProofCookie(token: string | null): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";

  return token
    ? `${LINK_PROOF_COOKIE}=${token}; Path=/api/auth; HttpOnly; SameSite=Lax; Max-Age=${LINK_PROOF_TTL_SECONDS}${secure}`
    : `${LINK_PROOF_COOKIE}=; Path=/api/auth; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
}

/* ----------------------------------- passwords ----------------------------------- */

const SCRYPT_KEYLEN = 64;

/** `scrypt$<salt>$<hash>` (base64url). */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = (await scryptAsync(password, salt, SCRYPT_KEYLEN)) as Buffer;
  return `scrypt$${b64url(salt)}$${b64url(hash)}`;
}

/** The salt for checking a password against no password at all (verifyPassword). Nothing is ever stored with it. */
const NO_PASSWORD_SALT = Buffer.alloc(16, 7);

export async function verifyPassword(password: string, stored: string | null | undefined): Promise<boolean> {
  const [scheme, saltB64, hashB64] = (stored ?? "").split("$");
  if (scheme !== "scrypt" || !saltB64 || !hashB64) {
    // Nothing to check against (an unknown handle, an account with no password): the same work anyway, so a wrong handle
    // and a wrong password take the same time (2026-11-22 audit: this returned at once, and the gap told handles apart).
    await scryptAsync(password, NO_PASSWORD_SALT, SCRYPT_KEYLEN);
    return false;
  }
  const expected = Buffer.from(hashB64, "base64url");
  const actual = (await scryptAsync(password, Buffer.from(saltB64, "base64url"), expected.length)) as Buffer;
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

/* ----------------------------------- accounts ----------------------------------- */

export type Account = {
  user_id: string;
  handle: string | null;
  handle_display: string | null;
  email: string | null;
  google_sub: string | null;
  password_hash: string | null;
};

export const HANDLE_RE = /^[a-z0-9_]{3,20}$/;
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 200;

/** Normalises a handle for storage and lookup (case-insensitive); returns null if it isn't a legal handle. */
export const normaliseHandle = (handle: string): string | null => {
  const h = handle.trim().toLowerCase();
  return HANDLE_RE.test(h) ? h : null;
};

const ACCOUNT_COLUMNS = "user_id, handle, handle_display, email, google_sub, password_hash";

export async function accountForUser(db: Db, userId: string): Promise<Account | null> {
  const { rows } = await db.query<Account>(`select ${ACCOUNT_COLUMNS} from accounts where user_id = $1`, [userId]);
  return rows[0] ?? null;
}

export async function hasAccount(db: Db, userId: string): Promise<boolean> {
  // A real account has at least one credential. A shell row (user_id only, no handle/email/google_sub/password_hash)
  // is a non-account — the BYOK path writes one so user_connections's FK is satisfied for an anonymous MCP agent.
  const { rows } = await db.query(
    `select 1 from accounts where user_id = $1
       and (handle is not null or email is not null or google_sub is not null or password_hash is not null)`,
    [userId],
  );
  return rows.length > 0;
}

/**
 * Whether this id is a website visitor's: it owns a character made on the website, or pressed Buy or Subscribe there (an
 * order, a plan or its checkout: a visitor may buy with no account, lib/guest-checkout.ts, and nothing is sold over MCP). An agent's id owns only what it
 * made over MCP, and a visitor's identity is a signed cookie in their own browser, so an id like this was never handed
 * to an agent by us: over MCP it is refused (lib/mcp/dispatcher.ts), wherever the caller got it. Else whoever learnt a
 * buyer's id could spend their dates there, and one call would make it an agent's id, which no sign-in brings in.
 */
export async function isWebIdentity(db: Db, userId: string): Promise<boolean> {
  const { rows } = await db.query(
    `select 1 where exists (select 1 from characters where owner_id = $1 and coalesce(created_via, 'web') <> 'mcp')
                 or exists (select 1 from orders where user_id = $1)
                 or exists (select 1 from plan_entitlements where user_id = $1)
                 or exists (select 1 from plan_checkouts where user_id = $1)`,
    [userId],
  );

  return rows.length > 0;
}

/**
 * True when an anonymous identity (an unsigned legacy cookie, an unsigned-in session, an agent_id) names a user id
 * that has an account. An account's data is for its sign-in only, so a user id that got out (or was planted before
 * signing up) can't be used to export, delete or read the account.
 */
export async function needsSignIn(db: Db, auth: { userId: string; authenticated: boolean }): Promise<boolean> {
  return !auth.authenticated && (await hasAccount(db, auth.userId));
}

async function accountBy(db: Db, column: "handle" | "google_sub", value: string): Promise<Account | null> {
  const { rows } = await db.query<Account>(`select ${ACCOUNT_COLUMNS} from accounts where ${column} = $1`, [value]);
  return rows[0] ?? null;
}

/**
 * The account an address is on, in whatever case it was typed or Google gave it (the column's own unique key goes by
 * case): the oldest, should there be two.
 */
export async function accountWithEmail(db: Db, email: string): Promise<Account | null> {
  const { rows } = await db.query<Account>(`select ${ACCOUNT_COLUMNS} from accounts where lower(email) = $1 order by created_at, user_id limit 1`, [email.trim().toLowerCase()]);

  return rows[0] ?? null;
}

/** What to call an account back to its own owner: its handle, else its address, masked. Null for one with neither (a Google account that shared none). */
export const accountName = (a: Pick<Account, "handle" | "handle_display" | "email">): string | null => a.handle_display ?? a.handle ?? (a.email ? maskEmail(a.email) : null);

export class AuthError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/**
 * Registers a handle+password account that ADOPTS the current anonymous id, so the user's existing
 * characters and dates stay theirs. Fails if that id already has an account, or the handle is taken.
 */
export async function registerAccount(db: Db, userId: string, handleDisplay: string, password: string): Promise<Account> {
  const handle = normaliseHandle(handleDisplay);
  if (!handle) throw new AuthError(422, "bad_handle", "Handle must be 3-20 characters: letters, numbers or underscores.");
  if (password.length < PASSWORD_MIN || password.length > PASSWORD_MAX) {
    throw new AuthError(422, "bad_password", `Password must be ${PASSWORD_MIN}-${PASSWORD_MAX} characters.`);
  }
  if (await accountForUser(db, userId)) throw new AuthError(409, "already_account", "This session already has an account. Sign out first.");
  if (await accountBy(db, "handle", handle)) throw new AuthError(409, "handle_taken", "That handle is taken.");
  const password_hash = await hashPassword(password);
  try {
    await db.query(
      `insert into accounts (user_id, handle, handle_display, password_hash) values ($1, $2, $3, $4)`,
      [userId, handle, handleDisplay.trim(), password_hash],
    );
  } catch {
    // A race on the unique handle lands here.
    throw new AuthError(409, "handle_taken", "That handle is taken.");
  }
  return { user_id: userId, handle, handle_display: handleDisplay.trim(), email: null, google_sub: null, password_hash };
}

/** Logs in by handle+password. Returns the account's user id (the session id to issue), or throws. */
export async function loginWithPassword(db: Db, handleInput: string, password: string): Promise<string> {
  const handle = normaliseHandle(handleInput);
  const account = handle ? await accountBy(db, "handle", handle) : null;
  // Verify even when the handle is unknown, so a wrong handle and a wrong password take the same time.
  const ok = await verifyPassword(password, account?.password_hash ?? null);
  if (!account || !ok) throw new AuthError(401, "bad_credentials", "Wrong handle or password.");
  return account.user_id;
}

/**
 * The account a Google identity signs in to: its own, or the one an email's link made with the same address
 * (lib/link-sign-in.ts), which has no other way in. Without the second, "Continue with Google" put somebody who had
 * opened such a link into a new, empty account beside theirs. Only where the address is Google's to give (`hosted`): for
 * any other, "verified" may be years old and the mailbox somebody else's by now.
 */
async function googleAccount(db: Db, { sub, email, hosted }: GoogleIdentity): Promise<Account | null> {
  const own = await accountBy(db, "google_sub", sub);

  if (own || !email || !hosted) return own;
  const byLink = await accountWithEmail(db, email);

  return byLink && !byLink.google_sub && !byLink.password_hash ? byLink : null;
}

/** Whether this Google identity already has an account, so the callback can tell a sign-up from a sign-in. */
export async function googleAccountExists(db: Db, identity: GoogleIdentity): Promise<boolean> {
  return Boolean(await googleAccount(db, identity));
}

/**
 * Finds or creates the account for a Google identity, returning the session id to issue. If it has one (googleAccount),
 * logs into that. Otherwise links Google to the current anonymous id (adopting it) when that id has no account yet, or
 * creates a fresh id when it does.
 */
export async function loginWithGoogle(db: Db, currentUserId: string, identity: GoogleIdentity): Promise<string> {
  const { sub, email } = identity;
  const existing = await googleAccount(db, identity);

  if (existing) {
    if (!existing.google_sub) await db.query(`update accounts set google_sub = $2, updated_at = now() where user_id = $1 and google_sub is null`, [existing.user_id, sub]);

    return existing.user_id;
  }

  const currentHasAccount = Boolean(await accountForUser(db, currentUserId));
  const userId = currentHasAccount ? randomUUID() : currentUserId;
  // If this Google email already sits on another account, don't collide — link by sub only.
  const emailFree = email ? !(await accountWithEmail(db, email)) : false;

  // A row for this id that already signs somebody in is theirs, however it got there since the look above (a link by
  // email pressed in another browser makes an account of a visitor's id, lib/link-sign-in.ts): only an empty row is filled.
  const made = await db.query(
    `insert into accounts (user_id, google_sub, email) values ($1, $2, $3)
     on conflict (user_id) do update set google_sub = excluded.google_sub,
       email = coalesce(accounts.email, excluded.email), updated_at = now()
       where accounts.google_sub is null and accounts.handle is null and accounts.email is null and accounts.password_hash is null
     returning user_id`,
    [userId, sub, emailFree ? email : null],
  );

  if (made.rows.length) return userId;

  // The id became somebody's account while this ran. Once more from the top, as a browser nobody has used: the account
  // that appeared is joined when it's this person's own by the rule above (googleAccount: the same address, where Google
  // runs the mailbox), and else this sign-in gets an account of its own. A new id has no row, so this ends there.
  return loginWithGoogle(db, randomUUID(), identity);
}

/* ----------------------------------- Google OAuth ----------------------------------- */

export const googleConfigured = (env: Record<string, string | undefined> = process.env): boolean =>
  Boolean(env.GOOGLE_OAUTH_CLIENT_ID && env.GOOGLE_OAUTH_CLIENT_SECRET);

/**
 * The exact OAuth redirect URI, which MUST be byte-identical in the authorization request (/start), the token
 * exchange (/callback) and what's registered in Google — a mismatch is the classic "redirect_uri_mismatch".
 * So it comes from one place: OAUTH_REDIRECT_BASE if set (pin it to the canonical domain), else Vercel's
 * production domain, else the request's own origin (local dev). Always the same value in both routes.
 */
export function oauthRedirectUri(req: Request, env: Record<string, string | undefined> = process.env): string {
  const base =
    env.OAUTH_REDIRECT_BASE?.replace(/\/+$/, "") ||
    (env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${env.VERCEL_PROJECT_PRODUCTION_URL}` : null) ||
    new URL(req.url).origin;
  return `${base}/api/auth/google/callback`;
}

/** A short-lived signed value tying the OAuth redirect to this browser (CSRF protection for the callback). */
export function signOAuthState(nonce: string, env: Record<string, string | undefined> = process.env): string | null {
  const secret = sessionSecret(env);
  return secret ? `${nonce}.${b64url(hmac(secret, nonce))}` : null;
}

export function verifyOAuthState(state: string | null | undefined, env: Record<string, string | undefined> = process.env): string | null {
  const secret = sessionSecret(env);
  if (!secret || !state) return null;
  const dot = state.lastIndexOf(".");
  if (dot < 1) return null;
  const nonce = state.slice(0, dot);
  return safeEqual(state.slice(dot + 1), b64url(hmac(secret, nonce))) ? nonce : null;
}

/** `hosted`: the address is one Google itself hands out (gmail.com, or a Workspace domain), so its word on whose it is holds now. */
export type GoogleIdentity = { sub: string; email: string | null; hosted: boolean };

/**
 * Exchanges an OAuth code for the user's Google identity. fetchImpl is injectable for tests. The id_token's
 * payload is read without a signature check, which is safe here: it came straight from Google's token
 * endpoint over TLS in direct response to our client-secret-authenticated request (not from the browser).
 */
export async function exchangeGoogleCode(
  code: string,
  redirectUri: string,
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<GoogleIdentity> {
  const res = await fetchImpl("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_OAUTH_CLIENT_ID ?? "",
      client_secret: env.GOOGLE_OAUTH_CLIENT_SECRET ?? "",
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
  });
  if (!res.ok) throw new AuthError(502, "google_exchange_failed", "Google sign-in failed. Try again.");
  const body = (await res.json().catch(soft("auth: Google token reply", null))) as { id_token?: unknown } | null;
  const idToken = typeof body?.id_token === "string" ? body.id_token : null;
  const payload = idToken ? decodeJwtPayload(idToken) : null;
  const sub = typeof payload?.sub === "string" ? payload.sub : null;
  if (!sub) throw new AuthError(502, "google_exchange_failed", "Google sign-in failed. Try again.");
  const email = typeof payload?.email === "string" && payload.email_verified ? payload.email : null;
  const hosted = email !== null && (/@(gmail|googlemail)\.com$/i.test(email) || Boolean(payload?.hd));

  return { sub, email, hosted };
}

function decodeJwtPayload(jwt: string): Record<string, unknown> | null {
  const parts = jwt.split(".");
  if (parts.length !== 3) return null;
  try {
    return JSON.parse(Buffer.from(parts[1], "base64url").toString()) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export { randomUUID };
