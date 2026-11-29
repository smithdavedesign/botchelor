import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as report } from "@/app/api/admin/crisis-report/route";
import { GET as health } from "@/app/api/health/route";
import { countReferral, crisisCheck, referralReport, referralsRecently } from "@/lib/crisis";
import type { Db } from "@/lib/db";
import { BASE_URL, startTestDb } from "./helpers";

// California SB 243's yearly report counts every crisis referral, on every surface (competitor review 2026-11-08, #5).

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
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const total = async () => (await t.db.query<{ n: number }>(`select coalesce(sum(n), 0)::int as n from crisis_referrals`)).rows[0].n;

describe("crisis referrals for the SB 243 report", () => {
  it("counts a referral from any surface that checks a person's words, and nothing for ordinary words", async () => {
    expect(crisisCheck("text_hint", "I'd kill for a coffee")).toBeNull();
    expect(crisisCheck("mcp_after_dark", "i want to kill myself")).not.toBeNull();
    await vi.waitFor(async () => expect(await total()).toBe(1));
    const row = (await t.db.query<{ surface: string }>(`select surface from crisis_referrals`)).rows[0];
    expect(row.surface).toBe("mcp_after_dark");
  });

  it("reports a calendar year by surface", async () => {
    // A past year, so no date here is still ahead (tests/clock-pins.test.ts).
    await countReferral(t.db, "companion", new Date("2025-03-01T12:00:00Z"));
    await countReferral(t.db, "companion", new Date("2025-07-01T12:00:00Z"));
    await countReferral(t.db, "text_hint", new Date("2025-12-31T23:00:00Z"));
    await countReferral(t.db, "text_hint", new Date("2026-01-01T01:00:00Z"));
    expect(await referralReport(t.db, 2025)).toEqual({ year: 2025, total: 3, by_surface: { companion: 2, text_hint: 1 }, protocol: "/safety" });
  });

  it("is admin only", async () => {
    const res = await report(new Request("http://localhost/api/admin/crisis-report?year=2026"));
    expect(res.status).toBe(403);
  });

  it("never loses a count silently: a failed one is logged and kept as a server error, and never throws", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    // A database that refuses the count, then takes the server error.
    const flaky = {
      query: async (sql: string, params?: unknown[]) => {
        if (sql.includes("crisis_referrals")) throw new Error("relation is locked");
        return t.db.query(sql, params);
      },
    } as unknown as Db;
    await expect(countReferral(flaky, "companion")).resolves.toBeUndefined();
    expect(errors).toHaveBeenCalledWith(expect.stringContaining("companion referral wasn't counted"), "relation is locked");
    expect((await t.db.query<{ kind: string; message: string }>(`select kind, message from server_errors`)).rows).toEqual([{ kind: "crisis_count", message: "companion: relation is locked" }]);
  });

  it("the monitor's health check shows the last 30 days' count", async () => {
    await countReferral(t.db, "companion");
    await countReferral(t.db, "step_in_line");
    await countReferral(t.db, "companion", new Date(Date.now() - 40 * 86_400_000));
    expect(await referralsRecently(t.db)).toBe(2);
    vi.stubEnv("CRON_SECRET", "cron-secret");
    const mon = await (await health(new Request(`${BASE_URL}/api/health`, { headers: { authorization: "Bearer cron-secret" } }))).json();
    expect(mon.crisis_referrals_30d).toBe(2);
  });
});
