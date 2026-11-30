// The landing counts kept (lib/landing-counts.ts): the proxy's before-consent landings added up in memory and written to
// landing_counts as numbers only, bounded, and shown on /admin/analytics.
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { loadEngagement } from "@/lib/engagement";
import {
  countLanding,
  flushLandings,
  flushLandingsIfDue,
  LANDING_FLUSH_KEYS,
  LANDING_FLUSH_MS,
  LANDING_KEYS_PER_DAY,
  landingPath,
  landingsDue,
  OVERFLOW,
  pendingLandings,
  resetLandingCountsForTests,
} from "@/lib/landing-counts";
import { proxy } from "@/proxy";
import { startTestDb } from "./helpers";

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});

const T0 = Date.parse("2026-11-30T12:00:00Z");
beforeEach(async () => {
  await t.reset();
  resetLandingCountsForTests(T0);
});

type Row = { day: string; source: string; path: string; n: number };
const stored = async () => (await t.db.query<Row>(`select day, source, path, n from landing_counts order by day, source, path`)).rows;

describe("landingPath", () => {
  it("stores a page as its route's shape", () => {
    expect(landingPath("/")).toBe("/");
    expect(landingPath("/making-of")).toBe("/making-of");
    expect(landingPath("/alternatives/janitor-ai")).toBe("/alternatives/:slug");
    expect(landingPath("/episodes/:id")).toBe("/episodes/:id");
    expect(landingPath("/characters/ava/a/b/c")).toBe("/characters/:slug/:slug");
  });
});

describe("the counts", () => {
  it("adds landings up and writes one row per day, source and page: numbers only", async () => {
    countLanding({ source: "hacker_news", path: "/" }, T0);
    countLanding({ source: "hacker_news", path: "/" }, T0 + 1000);
    countLanding({ source: "reddit", path: "/alternatives/janitor-ai" }, T0);
    countLanding({ source: "reddit", path: "/alternatives/candy-ai" }, T0);
    await flushLandings(t.db, T0 + 2000);
    expect(pendingLandings()).toBe(0);
    expect(await stored()).toEqual([
      { day: "2026-11-30", source: "hacker_news", path: "/", n: 2 },
      { day: "2026-11-30", source: "reddit", path: "/alternatives/:slug", n: 2 },
    ]);
    const cols = (await t.db.query<{ column_name: string }>(`select column_name from information_schema.columns where table_name = 'landing_counts' order by ordinal_position`)).rows;
    expect(cols.map((c) => c.column_name)).toEqual(["day", "source", "path", "n"]);
    // A later write adds to the row; a new UTC day is its own row.
    countLanding({ source: "hacker_news", path: "/" }, T0 + 5000);
    countLanding({ source: "hacker_news", path: "/" }, Date.parse("2026-12-01T00:00:01Z"));
    await flushLandings(t.db, T0 + 6000);
    expect((await stored()).filter((r) => r.source === "hacker_news")).toEqual([
      { day: "2026-11-30", source: "hacker_news", path: "/", n: 3 },
      { day: "2026-12-01", source: "hacker_news", path: "/", n: 1 },
    ]);
  });

  it("is written once a minute, or sooner when many pairs wait", () => {
    expect(landingsDue(T0 + LANDING_FLUSH_MS)).toBe(false); // nothing waits
    countLanding({ source: "x", path: "/" }, T0);
    expect(landingsDue(T0 + 1000)).toBe(false);
    expect(landingsDue(T0 + LANDING_FLUSH_MS)).toBe(true);
    for (let i = 0; i < LANDING_FLUSH_KEYS; i++) countLanding({ source: `s${i}`, path: "/" }, T0);
    expect(landingsDue(T0 + 1000)).toBe(true);
  });

  it("writes behind a request when due, and keeps what a failed write held", async () => {
    countLanding({ source: "x", path: "/" }, T0);
    const broken = { query: vi.fn().mockRejectedValue(new Error("down")), exec: vi.fn() };
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await flushLandings(broken, T0 + LANDING_FLUSH_MS);
    expect(pendingLandings()).toBe(1);
    flushLandingsIfDue(t.db, T0 + LANDING_FLUSH_MS); // not a minute since the failed try
    expect(pendingLandings()).toBe(1);
    flushLandingsIfDue(t.db, T0 + 2 * LANDING_FLUSH_MS);
    await flushLandings(t.db); // waits for the one running
    expect(await stored()).toEqual([{ day: "2026-11-30", source: "x", path: "/", n: 1 }]);
    vi.restoreAllMocks();
  });

  it("keeps a day to its cap: landings past it add up under one (more) row", async () => {
    for (let i = 0; i < LANDING_KEYS_PER_DAY + 30; i++) countLanding({ source: `tag${i}`, path: "/" }, T0);
    countLanding({ source: "tag0", path: "/" }, T0); // a pair already kept still counts as itself
    await flushLandings(t.db, T0);
    const rows = await stored();
    expect(rows.length).toBe(LANDING_KEYS_PER_DAY + 1);
    expect(rows.find((r) => r.source === OVERFLOW)).toEqual({ day: "2026-11-30", source: OVERFLOW, path: OVERFLOW, n: 30 });
    expect(rows.find((r) => r.source === "tag0")?.n).toBe(2);
  });

  it("holds the cap across processes too: a full day's new pairs go to (more)", async () => {
    const values = Array.from({ length: LANDING_KEYS_PER_DAY }, (_, i) => `('2026-11-30', 'other${i}', '/', 1)`).join(", ");
    await t.db.query(`insert into landing_counts (day, source, path, n) values ${values}`);
    countLanding({ source: "late", path: "/" }, T0);
    countLanding({ source: "other3", path: "/" }, T0);
    await flushLandings(t.db, T0);
    const rows = await stored();
    expect(rows.find((r) => r.source === "late")).toBeUndefined();
    expect(rows.find((r) => r.source === OVERFLOW)?.n).toBe(1);
    expect(rows.find((r) => r.source === "other3")?.n).toBe(2);
  });

  it("is counted by the proxy for a landing, never for a bot or our own page", async () => {
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    const run = (path: string, headers: Record<string, string>) => proxy(new NextRequest(new URL(path, "https://botchelor.com"), { headers: { host: "botchelor.com", ...headers } }));
    run("/making-of?utm_source=x", { "user-agent": "Mozilla/5.0 (Macintosh) Safari/605", "cf-ipcountry": "DE" });
    run("/making-of?utm_source=x", { "user-agent": "Googlebot/2.1 (+http://www.google.com/bot.html)" });
    run("/watch", { "user-agent": "Mozilla/5.0 Safari/605", referer: "https://botchelor.com/" });
    vi.restoreAllMocks();
    await flushLandings(t.db);
    expect((await stored()).map(({ source, path, n }) => ({ source, path, n }))).toEqual([{ source: "x", path: "/making-of", n: 1 }]);
  });

  it("shows on the admin's engagement tab for the range, and not for After Dark's host", async () => {
    await t.db.query(
      `insert into landing_counts (day, source, path, n) values ('2026-11-29', 'reddit', '/', 4), ('2026-11-30', 'reddit', '/', 1), ('2026-11-30', 'x', '/watch', 2), ('2026-11-01', 'old', '/', 9)`,
    );
    const e = await loadEngagement(t.db, { from: "2026-11-29", to: "2026-11-30", includeOurs: true, host: "all" });
    expect(e.landings).toEqual([
      { source: "reddit", path: "/", landings: 5 },
      { source: "x", path: "/watch", landings: 2 },
    ]);
    const ad = await loadEngagement(t.db, { from: "2026-11-29", to: "2026-11-30", includeOurs: true, host: "after_dark" });
    expect(ad.landings).toEqual([]);
  });
});
