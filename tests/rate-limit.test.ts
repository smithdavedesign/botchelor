import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { checkRateLimit, checkRateLimitDb, isDurableBucket, MAX_RATE_KEYS, peekRateLimitDb, rateLimitInfo, rateLimitKeyCountForTests, rateLimitMessage, refundRateLimit, resetRateLimitsForTests } from "@/lib/rate-limit";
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
});
afterEach(() => resetRateLimitsForTests());

describe("rate limiting", () => {
  it("allows up to the limit, then refuses with a retry window", () => {
    // swipe = 60 in 60 s
    const uid = "u1";
    for (let i = 0; i < 60; i++) {
      const r = checkRateLimit(uid, "swipe");
      expect(r.ok).toBe(true);
    }
    const r = checkRateLimit(uid, "swipe");
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.limit).toBe(60);
      expect(r.retry_after_seconds).toBeGreaterThan(0);
      expect(r.retry_after_seconds).toBeLessThanOrEqual(60);
      expect(rateLimitMessage(r)).toMatch(/Too many swipe calls/);
      expect(rateLimitMessage(r)).toMatch(/BYOK or a paid pass/);
    }
  });

  it("isolates buckets per user and per bucket", () => {
    // Different user: not affected.
    for (let i = 0; i < 10; i++) checkRateLimit("same", "create_character");
    const u2 = checkRateLimit("other", "create_character");
    expect(u2.ok).toBe(true);
    // Same user, different bucket: not affected.
    const otherKind = checkRateLimit("same", "swipe");
    expect(otherKind.ok).toBe(true);
  });

  it("recovers after the window passes", () => {
    const start = Date.now();
    for (let i = 0; i < 10; i++) checkRateLimit("rolling", "create_character", start + i);
    // 11th at the same time: refused.
    const refused = checkRateLimit("rolling", "create_character", start + 11);
    expect(refused.ok).toBe(false);
    // The window is 300 s; advance past it.
    const ok = checkRateLimit("rolling", "create_character", start + 300_001);
    expect(ok.ok).toBe(true);
  });

  it("the message tells the user what the cap is for and when to retry", async () => {
    const uid = "fb";
    for (let i = 0; i < 10; i++) await checkRateLimitDb(t.db, uid, "feedback");
    const r = await checkRateLimitDb(t.db, uid, "feedback");
    expect(r.ok).toBe(false);
    if (!r.ok) {
      const msg = rateLimitMessage(r);
      expect(msg).toMatch(/limit 10/);
      expect(msg).toMatch(/try again/);
    }
  });
});

describe("refundRateLimit (2026-11-28 simulation #10)", () => {
  it("gives back the call counted at that moment, and only that one", async () => {
    const { refundRateLimit, peekRateLimit } = await import("@/lib/rate-limit");
    const t = Date.now();
    checkRateLimit("refund", "send_text", t);
    checkRateLimit("refund", "send_text", t + 1);
    refundRateLimit("refund", "send_text", t + 1);
    expect(peekRateLimit("refund", "send_text", t + 2).used).toBe(1);
    refundRateLimit("refund", "send_text", t + 99);
    expect(peekRateLimit("refund", "send_text", t + 2).used).toBe(1);
  });
});

// The hour and day buckets used to be counted in process memory: every deploy started them again, and two instances each
// had their own. They're counted in the database now (lib/limits.ts rate_hits).
describe("the hour and day buckets are counted in the database", () => {
  it("are exactly the buckets of an hour or a day", () => {
    for (const kind of ["start_own_date", "feedback", "report", "set_webhook", "mcp_initialize", "mcp_initialize_day"] as const) {
      expect(isDurableBucket(kind)).toBe(true);
      expect([3600, 86_400]).toContain(rateLimitInfo(kind).windowSeconds);
    }
    for (const kind of ["swipe", "swipe_deck", "send_text", "submit_own_date_step", "create_character", "key_check"] as const) {
      expect(isDurableBucket(kind)).toBe(false);
      expect(rateLimitInfo(kind).windowSeconds).toBeLessThan(3600);
    }
  });

  it("a fresh module instance (a deploy) still sees the earlier uses", async () => {
    const t0 = Date.UTC(2026, 9, 1, 8, 0);
    for (let i = 0; i < 6; i++) expect((await checkRateLimitDb(t.db, "hook", "set_webhook", t0 + i)).ok).toBe(true);
    expect((await checkRateLimitDb(t.db, "hook", "set_webhook", t0 + 10)).ok).toBe(false);
    vi.resetModules();
    const fresh = await import("@/lib/rate-limit");
    const r = await fresh.checkRateLimitDb(t.db, "hook", "set_webhook", t0 + 20);
    expect(r).toMatchObject({ ok: false, limit: 6, kind: "set_webhook" });
    // The oldest use leaves the hour an hour after it was made.
    if (!r.ok) expect(r.retry_after_seconds).toBe(3600);
    expect(await fresh.peekRateLimitDb(t.db, "hook", "set_webhook", t0 + 20)).toMatchObject({ used: 6, remaining: 0 });
    // An hour on, there's room again; someone else always had theirs.
    expect((await fresh.checkRateLimitDb(t.db, "hook", "set_webhook", t0 + 3_600_001)).ok).toBe(true);
    expect((await fresh.checkRateLimitDb(t.db, "other", "set_webhook", t0 + 20)).ok).toBe(true);
  });

  it("counts a day bucket by the day", async () => {
    const t0 = Date.UTC(2026, 9, 1, 8, 0);
    const { max } = rateLimitInfo("mcp_initialize_day");
    await t.db.query("insert into rate_hits (bucket, key, at) select 'rl:mcp_initialize_day', 'addr', $1::timestamptz from generate_series(1, $2::int)", [new Date(t0).toISOString(), max]);
    expect((await checkRateLimitDb(t.db, "addr", "mcp_initialize_day", t0 + 5 * 3_600_000)).ok).toBe(false);
    expect((await checkRateLimitDb(t.db, "addr", "mcp_initialize_day", t0 + 86_400_001)).ok).toBe(true);
  });

  it("gives back a refused call's use in the database too", async () => {
    const t0 = Date.UTC(2026, 9, 1, 8, 0);
    await checkRateLimitDb(t.db, "fb2", "feedback", t0);
    await checkRateLimitDb(t.db, "fb2", "feedback", t0 + 1);
    await refundRateLimit("fb2", "feedback", t0 + 1, t.db);
    expect((await peekRateLimitDb(t.db, "fb2", "feedback", t0 + 2)).used).toBe(1);
  });

  it("the minute buckets never touch the database", async () => {
    const query = vi.spyOn(t.db, "query");
    expect((await checkRateLimitDb(t.db, "swiper", "swipe")).ok).toBe(true);
    expect(query).not.toHaveBeenCalled();
    query.mockRestore();
  });
});

describe("the memory buckets' keys", () => {
  it("are dropped once their window has passed, and a refund that empties a key drops it", async () => {
    // swipe = 60 in 60 s: a thousand one-off callers, then a minute later another thousand.
    for (let i = 0; i < 1_000; i++) checkRateLimit(`once-${i}`, "swipe", 1_000);
    for (let i = 0; i < 1_000; i++) checkRateLimit(`later-${i}`, "swipe", 120_000);
    expect(rateLimitKeyCountForTests()).toBeLessThanOrEqual(1_000);
    resetRateLimitsForTests();
    checkRateLimit("r", "swipe", 5_000);
    await refundRateLimit("r", "swipe", 5_000);
    expect(rateLimitKeyCountForTests()).toBe(0);
  });

  it("are capped, the key used longest ago going first, and a live key still counts", () => {
    for (let i = 0; i < 60; i++) checkRateLimit("heavy", "swipe", 10_000);
    for (let i = 0; i < MAX_RATE_KEYS + 50; i++) {
      checkRateLimit(`flood-${i}`, "swipe", 10_000);
      if (i % 1_000 === 0) checkRateLimit("heavy", "swipe", 10_000); // refused, still at its limit
    }
    expect(rateLimitKeyCountForTests()).toBeLessThanOrEqual(MAX_RATE_KEYS);
    expect(checkRateLimit("heavy", "swipe", 10_000).ok).toBe(false);
  });
});
