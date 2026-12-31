/**
 * Rate limiting for cheap paths (create_character, swipe, send_text, start_own_date, submit_own_date_step).
 *
 * The product's economic model: cheap paths are *free* so people and agents can play without friction, but
 * free + unbounded = abuse. The expensive paths (go_on_date, autoplay_own_date) are already gated by the
 * token system; this is for the ones that aren't.
 *
 * Two stores, by window:
 *  - Buckets of an hour or a day (DURABLE_BUCKETS: start_own_date, feedback, report, set_webhook, new MCP sessions) are
 *    counted in the database, on lib/limits.ts's rate_hits limiter (overLimit), with checkRateLimitDb. A count held in
 *    memory started again at every deploy and doubled with two instances running, which for an hour or a day is a whole
 *    fresh allowance each time.
 *  - Buckets of a few minutes (swipe, swipe_deck, send_text, submit_own_date_step, create_character, key_check) stay a
 *    sliding window in process memory, checkRateLimit: they're burst guards on calls made many times a minute, where a
 *    database round trip on every call would cost more than the guard saves, and a deploy restarting a window of one to
 *    ten minutes hands out at most that window's few calls again. Tests use `resetRateLimitsForTests()` between runs.
 *
 * The returned decision is a plain object so callers can embed it in a tool reply: a rate-limited call gets
 * `{ ok: false, retry_after_seconds, limit, kind }` which the MCP handler maps to `code: "rate_limited"`.
 */
import type { Db } from "./db";
import { hitsSince, overLimit, uncountHit } from "./limits";

export type RateLimitBucket =
  | "create_character"
  | "swipe"
  | "swipe_deck"
  | "send_text"
  | "start_own_date"
  | "submit_own_date_step"
  | "feedback"
  | "key_check"
  | "report"
  | "set_webhook"
  | "mcp_initialize"
  | "mcp_initialize_day"
  | "mcp_call"
  | "guest_checkout";

/** The hour and day buckets, counted in the database (DURABLE_BUCKETS below); the rest are memory's. */
export type DurableBucket = "start_own_date" | "feedback" | "report" | "set_webhook" | "mcp_initialize" | "mcp_initialize_day" | "guest_checkout";
export type MemoryBucket = Exclude<RateLimitBucket, DurableBucket>;

/** Per-bucket window and limit, chosen so a healthy user never hits them and an abuser hits them fast. */
const LIMITS: Record<RateLimitBucket, { windowSeconds: number; max: number }> = {
  // A person's thoughtful character takes minutes; an agent probing the system makes 50 in a minute.
  create_character: { windowSeconds: 300, max: 10 },
  // A swipe is one click; thousands in a session is bot abuse.
  swipe: { windowSeconds: 60, max: 60 },
  // Reading the deck: a few times a minute while swiping through it; every call ranks the whole pool and logs what it
  // shows (lib/swipes.ts logImpressions), so a loop polling it is held back.
  swipe_deck: { windowSeconds: 60, max: 20 },
  // A text is a sentence; dozens a minute is spam.
  send_text: { windowSeconds: 60, max: 20 },
  // Starting a new own date takes time to play; starting many an hour is a DoS attempt.
  start_own_date: { windowSeconds: 3600, max: 30 },
  // One line a few seconds; dozens a second is bot churn.
  submit_own_date_step: { windowSeconds: 60, max: 60 },
  // Feedback is grateful, not a channel for noise.
  feedback: { windowSeconds: 3600, max: 10 },
  // Checking a key live (lib/connections.ts checkKey) sends it to its provider for us: a person connecting a few keys
  // checks a handful; anything more is someone using the show to test keys that aren't theirs.
  key_check: { windowSeconds: 600, max: 12 },
  // An agent's report of a date (MCP report, 2.52.0): a moderator reads each, so a handful an hour is plenty.
  report: { windowSeconds: 3600, max: 10 },
  // Setting a webhook (MCP set_webhook, 2.55.0) sends a ping to the URL: a few an hour, so it's never a way to aim the show at a host.
  set_webhook: { windowSeconds: 3600, max: 6 },
  // New MCP sessions from one address (app/api/mcp, keyed by lib/limits visitorKey): each writes a session row. The
  // busiest address in November (our own checks) opened 57 in an hour and 395 in a day; a registry's prober, fewer.
  mcp_initialize: { windowSeconds: 3600, max: 150 },
  mcp_initialize_day: { windowSeconds: 86_400, max: 1_500 },
  // A Buy pressed with no account (lib/guest-checkout.ts, keyed by the connection): each makes a pending order.
  guest_checkout: { windowSeconds: 3600, max: 6 },
  // 2.70.0: tool calls from one address (app/api/mcp), a burst guard over every tool, the reads too: open, keyless access
  // stays open, but one address can't hammer it. An agent's loop makes a few calls a minute (waits hold up to 30 s each);
  // the show's own visitor loop runs a handful of agents from one machine. MCP_CALLS_PER_MINUTE changes it without code.
  mcp_call: { windowSeconds: 60, max: envMax(process.env.MCP_CALLS_PER_MINUTE, 300) },
};

/** A cap from the environment: a whole number of at least 1, or the default. */
function envMax(value: string | undefined, fallback: number): number {
  const n = Number(value?.trim() || NaN);
  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : fallback;
}

type Entry = { timestamps: number[]; windowMs: number };
/** Oldest hit first: a key is moved to the end on each hit, so the front is the key used longest ago. */
const BUCKETS: Map<string, Entry> = new Map();
/** Keys kept at most: one per caller and bucket, so one-off callers (a crawler's addresses) mustn't grow it for ever. */
export const MAX_RATE_KEYS = 20_000;
/** Every this many hits, the keys whose window has wholly passed are dropped. */
const SWEEP_EVERY = 1_000;
let hitsSinceSweep = 0;

/** Drops the keys with no hit left in their window, then, past MAX_RATE_KEYS, the ones used longest ago (to 90% of it, so a flood doesn't sweep on every hit). */
function sweepBuckets(now: number): void {
  hitsSinceSweep = 0;
  for (const [key, entry] of BUCKETS) {
    const last = entry.timestamps[entry.timestamps.length - 1];
    if (last === undefined || last < now - entry.windowMs) BUCKETS.delete(key);
  }
  if (BUCKETS.size <= MAX_RATE_KEYS) return;
  for (const key of BUCKETS.keys()) {
    if (BUCKETS.size <= MAX_RATE_KEYS * 0.9) break;
    BUCKETS.delete(key);
  }
}

/** Public read of a bucket's config, for the MCP tool `_meta` hints (`docs/history/mcp-best-practices-review.md`). */
export const rateLimitInfo = (kind: RateLimitBucket): { windowSeconds: number; max: number } => LIMITS[kind];

/** The buckets an agent's calls count against (MCP rate_limits, 2.52.0), in the order it lists them. */
export const AGENT_BUCKETS = ["create_character", "swipe", "swipe_deck", "send_text", "start_own_date", "submit_own_date_step", "feedback", "report"] as const satisfies readonly RateLimitBucket[];

/** What's left in a bucket for this key, without counting a hit (the MCP rate_limits tool). */
export function peekRateLimit(userId: string, kind: MemoryBucket, now: number = Date.now()): { window_seconds: number; max: number; used: number; remaining: number; resets_in_seconds: number } {
  const limit = LIMITS[kind];
  const horizon = now - limit.windowSeconds * 1000;
  const live = (BUCKETS.get(`${kind}:${userId}`)?.timestamps ?? []).filter((t) => t >= horizon);
  const resets = live.length ? Math.max(0, Math.ceil((live[0] + limit.windowSeconds * 1000 - now) / 1000)) : 0;
  return { window_seconds: limit.windowSeconds, max: limit.max, used: live.length, remaining: Math.max(0, limit.max - live.length), resets_in_seconds: resets };
}

export type RateDecision =
  /** `remaining` is known for the memory buckets; a database bucket only says there was room. */
  | { ok: true; remaining?: number }
  | { ok: false; retry_after_seconds: number; limit: number; kind: RateLimitBucket };

/**
 * Check and record a hit against a bucket in memory, keyed by `userId` (or IP for anonymous). Returns a decision
 * synchronously; nothing async, no DB round-trip in the hot path. The hour and day buckets go through checkRateLimitDb.
 */
export function checkRateLimit(userId: string, kind: MemoryBucket, now: number = Date.now()): RateDecision {
  const limit = LIMITS[kind];
  const key = `${kind}:${userId}`;
  const entry = BUCKETS.get(key) ?? { timestamps: [], windowMs: limit.windowSeconds * 1000 };
  const horizon = now - limit.windowSeconds * 1000;
  // Drop old timestamps so the array stays O(limit).
  while (entry.timestamps.length && entry.timestamps[0] < horizon) entry.timestamps.shift();
  if (entry.timestamps.length >= limit.max) {
    // Moved to the end: a caller still pressing against its limit is the last the cap lets go of.
    BUCKETS.delete(key);
    BUCKETS.set(key, entry);
    const retry = Math.ceil((entry.timestamps[0] + limit.windowSeconds * 1000 - now) / 1000);
    return { ok: false, retry_after_seconds: Math.max(1, retry), limit: limit.max, kind };
  }
  entry.timestamps.push(now);
  BUCKETS.delete(key);
  BUCKETS.set(key, entry);
  if (++hitsSinceSweep >= SWEEP_EVERY || BUCKETS.size > MAX_RATE_KEYS) sweepBuckets(now);
  return { ok: true, remaining: limit.max - entry.timestamps.length };
}

/**
 * Buckets counted in the database (the header above): each window is exactly an hour or a day, which is what
 * lib/limits.ts overLimit counts by.
 */
const DURABLE_BUCKETS: ReadonlySet<RateLimitBucket> = new Set<DurableBucket>(["start_own_date", "feedback", "report", "set_webhook", "mcp_initialize", "mcp_initialize_day", "guest_checkout"]);
export const isDurableBucket = (kind: RateLimitBucket): kind is DurableBucket => DURABLE_BUCKETS.has(kind);
const HOUR_S = 3600;
const DAY_S = 86_400;
/** A database bucket's rate_hits name, so it never shares a row with lib/limits.ts's own buckets. */
const durableBucket = (kind: RateLimitBucket) => `rl:${kind}`;
const windowLimits = (kind: RateLimitBucket): { perHour: number; perDay: number } => {
  const { windowSeconds, max } = LIMITS[kind];
  if (windowSeconds === HOUR_S) return { perHour: max, perDay: Number.POSITIVE_INFINITY };
  if (windowSeconds === DAY_S) return { perHour: Number.POSITIVE_INFINITY, perDay: max };
  throw new Error(`rate-limit: ${kind}'s window (${windowSeconds} s) is neither an hour nor a day`);
};

/** Used and oldest use of a database bucket within its window. */
async function durableUse(db: Db, userId: string, kind: RateLimitBucket, now: number) {
  const windowMs = LIMITS[kind].windowSeconds * 1000;
  return hitsSince(db, durableBucket(kind), userId, new Date(now - windowMs));
}

/**
 * checkRateLimit for any bucket: the database buckets on lib/limits.ts overLimit, so their counts hold across deploys and
 * instances; the others in memory, with no round trip.
 */
export async function checkRateLimitDb(db: Db, userId: string, kind: RateLimitBucket, now: number = Date.now()): Promise<RateDecision> {
  if (!isDurableBucket(kind)) return checkRateLimit(userId, kind, now);
  if (!(await overLimit(db, durableBucket(kind), userId, windowLimits(kind), new Date(now)))) return { ok: true };
  // Refused: when the oldest use in the window leaves it is when there's room again.
  const limit = LIMITS[kind];
  const { oldest } = await durableUse(db, userId, kind, now);
  const retry = oldest ? Math.ceil((oldest.getTime() + limit.windowSeconds * 1000 - now) / 1000) : limit.windowSeconds;
  return { ok: false, retry_after_seconds: Math.max(1, retry), limit: limit.max, kind };
}

/** peekRateLimit for any bucket (the database buckets read their rate_hits rows). */
export async function peekRateLimitDb(db: Db, userId: string, kind: RateLimitBucket, now: number = Date.now()): Promise<ReturnType<typeof peekRateLimit>> {
  if (!isDurableBucket(kind)) return peekRateLimit(userId, kind, now);
  const limit = LIMITS[kind];
  const { used, oldest } = await durableUse(db, userId, kind, now);
  const resets = oldest ? Math.max(0, Math.ceil((oldest.getTime() + limit.windowSeconds * 1000 - now) / 1000)) : 0;
  return { window_seconds: limit.windowSeconds, max: limit.max, used, remaining: Math.max(0, limit.max - used), resets_in_seconds: resets };
}

/**
 * Give back a call counted at `at` (the 2026-11-28 simulation, #10: a call refused for a bad argument used up the limit,
 * so agents fixing a mistake were then rate limited). The dispatcher calls it when the tool refused the call. A database
 * bucket needs `db` (without it, nothing is given back).
 */
export async function refundRateLimit(userId: string, kind: RateLimitBucket, at: number, db?: Db): Promise<void> {
  if (isDurableBucket(kind)) {
    if (db) await uncountHit(db, durableBucket(kind), userId, new Date(at));
    return;
  }
  const entry = BUCKETS.get(`${kind}:${userId}`);
  if (!entry) return;
  const i = entry.timestamps.lastIndexOf(at);
  if (i >= 0) entry.timestamps.splice(i, 1);
  if (!entry.timestamps.length) BUCKETS.delete(`${kind}:${userId}`);
}

/** For tests: forget every rate-limit bucket. Never call in production code. */
export function resetRateLimitsForTests(): void {
  BUCKETS.clear();
  hitsSinceSweep = 0;
}

/** For tests: how many keys the memory buckets hold. */
export function rateLimitKeyCountForTests(): number {
  return BUCKETS.size;
}

/** Message helper for the MCP handler. */
export function rateLimitMessage(d: Extract<RateDecision, { ok: false }>): string {
  const minutes = Math.ceil(d.retry_after_seconds / 60);
  const when = d.retry_after_seconds < 60 ? `${d.retry_after_seconds} second${d.retry_after_seconds === 1 ? "" : "s"}` : `${minutes} minute${minutes === 1 ? "" : "s"}`;
  return `Too many ${d.kind.replace(/_/g, " ")} calls (limit ${d.limit}; try again in ${when}). This path is free, so it has an anti-abuse cap: BYOK or a paid pass raises it.`;
}
