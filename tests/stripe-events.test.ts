import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { claimStripeEvent, storedEventId, type StripeEventTable } from "@/lib/stripe-events";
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

const TABLES: StripeEventTable[] = ["payment_events", "plan_events", "operator_pass_events"];

describe("claimStripeEvent (the three Stripe webhooks' shared claim)", () => {
  for (const table of TABLES) {
    it(`${table}: fresh once, in progress while claimed, taken over once the claim lapses, done once marked`, async () => {
      expect(await claimStripeEvent(t.db, table, "evt_1", "checkout.session.completed")).toBe("fresh");
      // A second delivery while the first is still running: come back later.
      expect(await claimStripeEvent(t.db, table, "evt_1", "checkout.session.completed")).toBe("in_progress");
      // The attempt died: ten minutes on, a retry takes it over.
      await t.db.query(`update ${table} set received_at = now() - interval '11 minutes' where event_id = 'evt_1'`);
      expect(await claimStripeEvent(t.db, table, "evt_1", "checkout.session.completed")).toBe("fresh");
      // Marked with what it did: every later delivery is done.
      await t.db.query(`update ${table} set outcome = 'initial' where event_id = 'evt_1'`);
      expect(await claimStripeEvent(t.db, table, "evt_1", "checkout.session.completed")).toBe("done");
      await t.db.query(`update ${table} set received_at = now() - interval '1 day' where event_id = 'evt_1'`);
      expect(await claimStripeEvent(t.db, table, "evt_1", "checkout.session.completed")).toBe("done");
      // Another event is its own claim.
      expect(await claimStripeEvent(t.db, table, "evt_2", "invoice.paid")).toBe("fresh");
    });
  }

  it("keeps each table's id rules: the operator pass's rows get their own id and keep Stripe's id whole", async () => {
    const long = `evt_${"x".repeat(200)}`;
    expect(storedEventId("plan_events", long)).toHaveLength(120);
    expect(storedEventId("operator_pass_events", long)).toBe(long);
    expect(await claimStripeEvent(t.db, "operator_pass_events", "evt_op", "invoice.paid")).toBe("fresh");
    expect((await t.db.query(`select id, outcome from operator_pass_events where event_id = 'evt_op'`)).rows[0]).toEqual({ id: "ope_evt_op", outcome: "received" });
  });

  it("honours a shorter claim window", async () => {
    expect(await claimStripeEvent(t.db, "plan_events", "evt_w", "invoice.paid", 1)).toBe("fresh");
    await t.db.query(`update plan_events set received_at = now() - interval '2 minutes' where event_id = 'evt_w'`);
    expect(await claimStripeEvent(t.db, "plan_events", "evt_w", "invoice.paid", 1)).toBe("fresh");
  });
});
