/**
 * A month on, for a subscription whose processor sent no end date (lib/billing-dates.ts plusMonth, shared by the
 * Stripe plans, the operator pass and After Dark): the same day next month, or its last day when it has none. Before,
 * Jan 31 became Mar 3, a few days nobody paid for.
 */
import { describe, expect, it } from "vitest";
import { plusMonth } from "@/lib/billing-dates";
import { grantPlan } from "@/lib/paid-plans";
import { startTestDb } from "./helpers";

const on = (iso: string) => plusMonth(new Date(iso)).toISOString();

describe("plusMonth", () => {
  it("keeps the day and the time of day when next month has it", () => {
    expect(on("2027-01-15T10:30:00.000Z")).toBe("2027-02-15T10:30:00.000Z");
    expect(on("2026-11-30T23:59:59.000Z")).toBe("2026-12-30T23:59:59.000Z");
    expect(on("2026-12-31T08:00:00.000Z")).toBe("2027-01-31T08:00:00.000Z"); // into the new year
  });

  it("stops at the next month's last day at a month's end", () => {
    expect(on("2027-01-31T10:00:00.000Z")).toBe("2027-02-28T10:00:00.000Z");
    expect(on("2027-01-29T10:00:00.000Z")).toBe("2027-02-28T10:00:00.000Z");
    expect(on("2028-01-31T10:00:00.000Z")).toBe("2028-02-29T10:00:00.000Z"); // a leap year
    expect(on("2027-03-31T00:00:00.000Z")).toBe("2027-04-30T00:00:00.000Z");
    expect(on("2027-08-31T00:00:00.000Z")).toBe("2027-09-30T00:00:00.000Z");
  });

  it("never changes the date it was given", () => {
    const from = new Date("2027-01-31T10:00:00.000Z");
    plusMonth(from);
    expect(from.toISOString()).toBe("2027-01-31T10:00:00.000Z");
  });

  it("is what a plan started on the 31st runs to when Stripe gives no end", async () => {
    const { db } = await startTestDb();
    await grantPlan(db, "u-31", "companion", "initial", {}, new Date("2027-01-31T10:00:00Z"));
    const end = (await db.query<{ period_end: Date }>(`select period_end from plan_entitlements where user_id = 'u-31'`)).rows[0].period_end;
    expect(new Date(end).toISOString()).toBe("2027-02-28T10:00:00.000Z");
  });
});
