import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as operatorWebhook } from "@/app/api/webhooks/stripe-operator/route";
import {
  agentForSubscription,
  grantOperatorPass,
  operatorPassActive,
  operatorPassOffered,
  operatorPassOn,
  operatorReserved,
  passView,
  releaseOperatorDate,
  reserveOperatorDate,
  RESERVED_PER_MONTH,
} from "@/lib/operator-pass";
import { getDb } from "@/lib/db";
import { RENEWAL_GRACE_MS } from "@/lib/stripe";
import { FAKE_WEBHOOK_SECRET, startTestDb, stripeSignature } from "./helpers";

// The pass is off unless a flag or a link turns it on; the module tests pass this as the env explicitly.
const ON: Record<string, string | undefined> = { OPERATOR_PASS_ENABLED: "1" };

describe("operator pass (lib/operator-pass)", () => {
  it("is off by default and on with the flag or a live link", () => {
    expect(operatorPassOn({})).toBe(false);
    expect(operatorPassOn({ OPERATOR_PASS_ENABLED: "1" })).toBe(true);
    expect(operatorPassOn({ OPERATOR_PASS_LINK: "https://buy.stripe.com/live_pass" })).toBe(true);
    // A test-mode link doesn't count as purchasable on production.
    expect(operatorPassOn({ OPERATOR_PASS_LINK: "https://buy.stripe.com/test_pass", VERCEL_ENV: "production" })).toBe(false);
  });

  it("is offered only with OPERATOR_PASS_SALE=1 beside a link; a pass that is on keeps working without it", () => {
    // 2026-11-21: the pass came off the pricing pages. Its link stays set in production, so on and offered differ.
    const link = { OPERATOR_PASS_LINK: "https://buy.stripe.com/live_pass" };
    expect(operatorPassOn(link)).toBe(true);
    expect(operatorPassOffered(link)).toBe(false);
    expect(passView(link)).toEqual({ on: true, purchasable: false, reserved_per_month: RESERVED_PER_MONTH });
    expect(operatorPassOffered({ ...link, OPERATOR_PASS_SALE: "1" })).toBe(true);
    expect(passView({ ...link, OPERATOR_PASS_SALE: "1" }).purchasable).toBe(true);
    // The switch alone sells nothing: there is no link to send anyone to (a comp flag isn't one either).
    expect(operatorPassOffered({ OPERATOR_PASS_SALE: "1" })).toBe(false);
    expect(operatorPassOffered({ OPERATOR_PASS_SALE: "1", OPERATOR_PASS_ENABLED: "1" })).toBe(false);
    // A test-mode link is no offer on production.
    expect(operatorPassOffered({ OPERATOR_PASS_SALE: "1", OPERATOR_PASS_LINK: "https://buy.stripe.com/test_pass", VERCEL_ENV: "production" })).toBe(false);
  });

  it("no pass means inactive, on or off", async () => {
    const { db } = await startTestDb();
    expect(await operatorPassActive(db, "agent:1", new Date(), {})).toBe(false); // off: short-circuits
    expect(await operatorPassActive(db, "agent:1", new Date(), ON)).toBe(false); // on, but no entitlement
    expect(await reserveOperatorDate(db, "agent:1", new Date(), ON)).toBe(false);
    expect(await operatorReserved(db, "agent:1", new Date(), ON)).toBeNull();
  });

  it("grants, reserves, releases, and lapses", async () => {
    const { db } = await startTestDb();
    const now = new Date("2026-11-10T00:00:00Z");
    await grantOperatorPass(db, "agent:1", "initial", { provider: "admin" }, now);
    expect(await operatorPassActive(db, "agent:1", now, ON)).toBe(true);
    // Off → inactive even with an entitlement.
    expect(await operatorPassActive(db, "agent:1", now, {})).toBe(false);

    expect(await operatorReserved(db, "agent:1", now, ON)).toEqual({ reserved_left: RESERVED_PER_MONTH, reserved_cap: RESERVED_PER_MONTH });
    expect(await reserveOperatorDate(db, "agent:1", now, ON)).toBe(true);
    expect((await operatorReserved(db, "agent:1", now, ON))!.reserved_left).toBe(RESERVED_PER_MONTH - 1);
    await releaseOperatorDate(db, "agent:1", now);
    expect((await operatorReserved(db, "agent:1", now, ON))!.reserved_left).toBe(RESERVED_PER_MONTH);

    await grantOperatorPass(db, "agent:1", "expiry", {}, now);
    expect(await operatorPassActive(db, "agent:1", now, ON)).toBe(false);
    expect(await reserveOperatorDate(db, "agent:1", now, ON)).toBe(false);    // A renewal delivered after the subscription ended doesn't bring the pass back; a new subscription does.
    await grantOperatorPass(db, "agent:1", "rebill", { provider: "stripe" }, now);
    expect(await operatorPassActive(db, "agent:1", now, ON)).toBe(false);
    await grantOperatorPass(db, "agent:1", "initial", { provider: "stripe" }, now);
    expect(await operatorPassActive(db, "agent:1", now, ON)).toBe(true);
  });

  it("reserved dates stop at the monthly cap and reset the next month", async () => {
    const { db } = await startTestDb();
    const nov = new Date("2026-11-10T00:00:00Z");
    await grantOperatorPass(db, "agent:2", "initial", {}, nov);
    for (let i = 0; i < RESERVED_PER_MONTH; i++) expect(await reserveOperatorDate(db, "agent:2", nov, ON)).toBe(true);
    expect(await reserveOperatorDate(db, "agent:2", nov, ON)).toBe(false); // this month is used up

    const dec = new Date("2026-12-10T00:00:00Z");
    await grantOperatorPass(db, "agent:2", "rebill", {}, dec); // the subscription renewed
    expect(await reserveOperatorDate(db, "agent:2", dec, ON)).toBe(true); // a fresh month
  });

  it("a date reserved before midnight and given back after it goes back to the month it was taken from", async () => {
    const { db } = await startTestDb();
    const late = new Date("2026-11-30T23:59:30Z");
    const after = new Date("2026-12-01T00:00:30Z");
    await grantOperatorPass(db, "agent:7", "initial", { provider: "admin", periodEnd: new Date("2027-01-10T00:00:00Z") }, late);
    expect(await reserveOperatorDate(db, "agent:7", late, ON)).toBe(true); // November's
    expect(await reserveOperatorDate(db, "agent:7", after, ON)).toBe(true); // December's, saved
    // November's episode was never saved; the give-back runs after midnight with the time it was reserved at.
    await releaseOperatorDate(db, "agent:7", late);
    expect((await operatorReserved(db, "agent:7", late, ON))!.reserved_left).toBe(RESERVED_PER_MONTH);
    expect((await operatorReserved(db, "agent:7", after, ON))!.reserved_left).toBe(RESERVED_PER_MONTH - 1);
    // The episodes route reserves and gives back with one time, taken once.
    const route = readFileSync("app/api/episodes/route.ts", "utf8");
    expect(route).toMatch(/reserveOperatorDate\(db, sess\.userId, reservedAt\)/);
    expect(route).toMatch(/releaseOperatorDate\(db, sess\.userId, reservedAt\)/);
  });

  it("without a date from Stripe, a month on from the 31st is the next month's last day, not a few days into the one after", async () => {
    const { db } = await startTestDb();
    const end = async (agentId: string) => new Date((await db.query<{ period_end: Date }>(`select period_end from operator_entitlements where user_id = $1`, [agentId])).rows[0].period_end).toISOString();
    await grantOperatorPass(db, "agent:8", "initial", { provider: "admin" }, new Date("2027-01-31T10:00:00Z"));
    expect(await end("agent:8")).toBe("2027-02-28T10:00:00.000Z");
    // A renewal from that date: a month on from Feb 28.
    await grantOperatorPass(db, "agent:8", "rebill", { provider: "admin" }, new Date("2027-02-20T00:00:00Z"));
    expect(await end("agent:8")).toBe("2027-03-28T10:00:00.000Z");
  });

  it("a pass Stripe renews keeps going while the renewal is billed; a comp ends on its date", async () => {
    const { db } = await startTestDb();
    const now = new Date("2026-11-10T00:00:00Z");
    const end = new Date("2026-12-10T00:00:00Z");
    await grantOperatorPass(db, "agent:5", "initial", { provider: "stripe", subscriptionId: "sub_5", periodEnd: end }, now);
    await grantOperatorPass(db, "agent:6", "initial", { provider: "admin", periodEnd: end }, now);
    const hourLate = new Date(end.getTime() + 60 * 60 * 1000);
    expect(await operatorPassActive(db, "agent:5", hourLate, ON)).toBe(true);
    expect(await operatorPassActive(db, "agent:5", new Date(end.getTime() + RENEWAL_GRACE_MS + 1000), ON)).toBe(false);
    expect(await operatorPassActive(db, "agent:6", hourLate, ON)).toBe(false);
  });

  it("cancel keeps access until period_end", async () => {
    const { db } = await startTestDb();
    const now = new Date("2026-11-10T00:00:00Z");
    await grantOperatorPass(db, "agent:3", "initial", {}, now); // active to ~Dec 10
    await grantOperatorPass(db, "agent:3", "cancel", {}, now); // cancelled, period_end unchanged
    expect(await operatorPassActive(db, "agent:3", now, ON)).toBe(true); // still inside the paid month
    expect(await operatorPassActive(db, "agent:3", new Date("2026-12-20T00:00:00Z"), ON)).toBe(false); // past period_end
  });

  it("maps a Stripe subscription id back to its agent", async () => {
    const { db } = await startTestDb();
    await grantOperatorPass(db, "agent:4", "initial", { provider: "stripe", subscriptionId: "sub_123" });
    expect(await agentForSubscription(db, "sub_123")).toBe("agent:4");
    expect(await agentForSubscription(db, "sub_nope")).toBeNull();
  });
});

describe("operator pass webhook (app/api/webhooks/stripe-operator)", () => {
  beforeEach(() => vi.unstubAllEnvs());

  const post = (payload: string, sig: string) =>
    operatorWebhook(
      new Request("http://localhost:3000/api/webhooks/stripe-operator", {
        method: "POST",
        headers: { "content-type": "application/json", "stripe-signature": sig },
        body: payload,
      }),
    );

  /** An agent the show knows: it has connected over MCP (the pass is granted only to one). */
  const known = async (agentId: string) => {
    await (await getDb()).query(`insert into mcp_sessions (id, agent_id) values ($1, $2)`, [randomUUID(), agentId]);
  };

  it("404s when the pass is off", async () => {
    await startTestDb();
    expect((await post("{}", "t=1,v1=00")).status).toBe(404);
  });

  it("grants a pass on a paid subscription checkout, once", async () => {
    const { db } = await startTestDb();
    vi.stubEnv("OPERATOR_PASS_ENABLED", "1");
    vi.stubEnv("OPERATOR_PASS_WEBHOOK_SECRET", FAKE_WEBHOOK_SECRET);
    await known("agent:9");
    const event = JSON.stringify({
      id: "evt_pass_1",
      type: "checkout.session.completed",
      data: { object: { id: "cs_1", mode: "subscription", payment_status: "paid", amount_total: 900, currency: "usd", client_reference_id: "agent:9", subscription: "sub_9" } },
    });
    expect((await post(event, await stripeSignature(event))).status).toBe(200);
    expect(await operatorPassActive(db, "agent:9", new Date(), { OPERATOR_PASS_ENABLED: "1" })).toBe(true);
    expect(await agentForSubscription(db, "sub_9")).toBe("agent:9");
    // A duplicate delivery of the same event changes nothing.
    expect((await post(event, await stripeSignature(event))).status).toBe(200);
  });

  it("grants no pass to an agent the show doesn't know, records unknown_agent and tells the house", async () => {
    const { db } = await startTestDb();
    vi.stubEnv("OPERATOR_PASS_ENABLED", "1");
    vi.stubEnv("OPERATOR_PASS_WEBHOOK_SECRET", FAKE_WEBHOOK_SECRET);
    vi.stubEnv("REPORT_ALERT_WEBHOOK", "https://hooks.example.test/alert");
    const posted: string[] = [];
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      posted.push(JSON.parse(String(init.body)).content);
      return new Response("ok");
    });
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const event = JSON.stringify({
        id: "evt_pass_nobody",
        type: "checkout.session.completed",
        data: { object: { id: "cs_nobody", mode: "subscription", payment_status: "paid", amount_total: 900, currency: "usd", client_reference_id: "agent:nobody", subscription: "sub_nobody" } },
      });
      expect((await post(event, await stripeSignature(event))).status).toBe(200);
      expect((await db.query<{ outcome: string }>(`select outcome from operator_pass_events where event_id = 'evt_pass_nobody'`)).rows[0]?.outcome).toBe("unknown_agent");
      expect(await operatorPassActive(db, "agent:nobody", new Date(), { OPERATOR_PASS_ENABLED: "1" })).toBe(false);
      expect((await db.query(`select 1 from operator_entitlements where user_id = 'agent:nobody'`)).rows).toEqual([]);
      expect(posted).toEqual([expect.stringContaining("unknown agent: $9.00, checkout cs_nobody")]);
      // Stripe's retry of the same event alerts nobody twice.
      expect((await post(event, await stripeSignature(event))).status).toBe(200);
      expect(posted).toHaveLength(1);
    } finally {
      errors.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it("grants no pass on a checkout that paid less than the pass's price, another currency, or no amount", async () => {
    // 2026-11-22 audit: any Payment Link in the account carries an agent's id, so a cheaper one could grant the pass.
    const { db } = await startTestDb();
    vi.stubEnv("OPERATOR_PASS_ENABLED", "1");
    vi.stubEnv("OPERATOR_PASS_WEBHOOK_SECRET", FAKE_WEBHOOK_SECRET);
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    await known("agent:7");
    const deliver = async (id: string, paid: Record<string, unknown>) => {
      const event = JSON.stringify({
        id,
        type: "checkout.session.completed",
        data: { object: { id: `cs_${id}`, mode: "subscription", payment_status: "paid", client_reference_id: "agent:7", subscription: `sub_${id}`, ...paid } },
      });
      return (await post(event, await stripeSignature(event))).status;
    };
    const outcome = async (id: string) => (await db.query<{ outcome: string }>(`select outcome from operator_pass_events where event_id = $1`, [id])).rows[0]?.outcome;
    for (const [id, paid] of [
      ["evt_cheap", { amount_total: 100, currency: "usd" }],
      ["evt_eur", { amount_total: 900, currency: "eur" }],
      ["evt_none", {}],
    ] as const) {
      expect(await deliver(id, paid)).toBe(200);
      expect(await outcome(id)).toBe("underpaid");
    }
    expect(await operatorPassActive(db, "agent:7", new Date(), { OPERATOR_PASS_ENABLED: "1" })).toBe(false);
    expect(errors).toHaveBeenCalled();
    // The price it's sold at is the floor: a dearer one raises it, and paying it grants the pass.
    vi.stubEnv("OPERATOR_PASS_PRICE_USD", "15");
    expect(await deliver("evt_old", { amount_total: 900, currency: "usd" })).toBe(200);
    expect(await outcome("evt_old")).toBe("underpaid");
    expect(await deliver("evt_full", { amount_total: 1500, currency: "usd" })).toBe(200);
    expect(await operatorPassActive(db, "agent:7", new Date(), { OPERATOR_PASS_ENABLED: "1" })).toBe(true);
    vi.restoreAllMocks();
  });

  it("keeps an event whose grant failed for Stripe's retry, and grants it then (never marked done first)", async () => {
    // 2026-11-22 audit: the event was marked done before the grant, so a grant that threw was answered 200 on every retry.
    const { db } = await startTestDb();
    vi.stubEnv("OPERATOR_PASS_ENABLED", "1");
    vi.stubEnv("OPERATOR_PASS_WEBHOOK_SECRET", FAKE_WEBHOOK_SECRET);
    vi.spyOn(console, "error").mockImplementation(() => {});
    await known("agent:8");
    const event = JSON.stringify({
      id: "evt_pass_fail",
      type: "checkout.session.completed",
      data: { object: { id: "cs_f", mode: "subscription", payment_status: "paid", amount_total: 900, currency: "usd", client_reference_id: "agent:8", subscription: "sub_8" } },
    });
    const deliver = async () => (await post(event, await stripeSignature(event))).status;
    // The pass can't be written: the grant throws.
    await db.query(`create function refuse_grant() returns trigger language plpgsql as $$ begin raise exception 'grant failed'; end $$`);
    await db.query(`create trigger refuse_grant before insert or update on operator_entitlements for each row execute function refuse_grant()`);
    try {
      expect(await deliver()).toBe(500);
    } finally {
      await db.query(`drop trigger refuse_grant on operator_entitlements`);
    }
    const outcome = async () => (await db.query<{ outcome: string }>(`select outcome from operator_pass_events where event_id = 'evt_pass_fail'`)).rows[0]?.outcome;
    expect(await outcome()).toBe("received");
    // Retried at once (the first attempt could still be running): come back later.
    expect(await deliver()).toBe(409);
    expect(await operatorPassActive(db, "agent:8", new Date(), { OPERATOR_PASS_ENABLED: "1" })).toBe(false);
    // Retried after the claim lapsed: granted, and marked.
    await db.query(`update operator_pass_events set received_at = now() - interval '11 minutes' where event_id = 'evt_pass_fail'`);
    expect(await deliver()).toBe(200);
    expect(await operatorPassActive(db, "agent:8", new Date(), { OPERATOR_PASS_ENABLED: "1" })).toBe(true);
    expect(await outcome()).toBe("initial");
    // Done: a later delivery changes nothing.
    expect(await deliver()).toBe(200);
    vi.restoreAllMocks();
  });

  const ends = async (db: Awaited<ReturnType<typeof startTestDb>>["db"], agentId: string) =>
    (await db.query<{ subscription_status: string; period_end: Date | string | null }>(`select subscription_status, period_end from operator_entitlements where user_id = $1`, [agentId])).rows[0];
  const at = (unix: number) => new Date(unix * 1000).toISOString();
  const send = async (event: object) => {
    const body = JSON.stringify(event);
    return post(body, await stripeSignature(body));
  };
  const bought = async (n: number) => {
    await known(`agent:${n}`);
    return send({
      id: `evt_buy_${n}`,
      type: "checkout.session.completed",
      data: { object: { id: `cs_${n}`, mode: "subscription", payment_status: "paid", amount_total: 900, currency: "usd", client_reference_id: `agent:${n}`, subscription: `sub_${n}` } },
    });
  };

  it("renews on a paid cycle invoice, to the period it paid for, in the shape the account's API version sends", async () => {
    const { db } = await startTestDb();
    vi.stubEnv("OPERATOR_PASS_ENABLED", "1");
    vi.stubEnv("OPERATOR_PASS_WEBHOOK_SECRET", FAKE_WEBHOOK_SECRET);
    await bought(20);
    await bought(21);
    const period = { start: 1_800_000_000, end: 1_802_678_400 };
    // From 2025-03-31 on: the subscription is under parent.subscription_details.
    const renewed = await send({
      id: "evt_renew_20",
      type: "invoice.paid",
      data: { object: { id: "in_20", billing_reason: "subscription_cycle", parent: { type: "subscription_details", subscription_details: { subscription: "sub_20" } }, lines: { data: [{ period }] } } },
    });
    expect(renewed.status).toBe(200);
    expect(await ends(db, "agent:20")).toMatchObject({ subscription_status: "active" });
    expect(new Date((await ends(db, "agent:20")).period_end!).toISOString()).toBe(at(period.end));
    // Before it: on the invoice itself.
    await send({ id: "evt_renew_21", type: "invoice.paid", data: { object: { id: "in_21", billing_reason: "subscription_cycle", subscription: "sub_21", lines: { data: [{ period }] } } } });
    expect(new Date((await ends(db, "agent:21")).period_end!).toISOString()).toBe(at(period.end));
    // The first invoice isn't a renewal: the checkout already granted that month.
    await send({ id: "evt_first_21", type: "invoice.paid", data: { object: { id: "in_21a", billing_reason: "subscription_create", subscription: "sub_21", lines: { data: [{ period: { start: 1, end: 2 } }] } } } });
    expect(new Date((await ends(db, "agent:21")).period_end!).toISOString()).toBe(at(period.end));
  });

  it("a delayed payment method: the unpaid checkout grants nothing; its async payment success grants the pass", async () => {
    const { db } = await startTestDb();
    vi.stubEnv("OPERATOR_PASS_ENABLED", "1");
    vi.stubEnv("OPERATOR_PASS_WEBHOOK_SECRET", FAKE_WEBHOOK_SECRET);
    await known("agent:40");
    const session = { id: "cs_40", mode: "subscription", amount_total: 900, currency: "usd", client_reference_id: "agent:40", subscription: "sub_40" };
    await send({ id: "evt_40a", type: "checkout.session.completed", data: { object: { ...session, payment_status: "unpaid" } } });
    expect(await ends(db, "agent:40")).toBeUndefined();
    await send({ id: "evt_40b", type: "invoice.paid", data: { object: { id: "in_40", billing_reason: "subscription_create", subscription: "sub_40", lines: { data: [{ period: { start: 1, end: 2 } }] } } } });
    expect(await ends(db, "agent:40")).toBeUndefined();
    expect((await send({ id: "evt_40c", type: "checkout.session.async_payment_succeeded", data: { object: { ...session, payment_status: "paid" } } })).status).toBe(200);
    expect(await ends(db, "agent:40")).toMatchObject({ subscription_status: "active" });
    expect(await agentForSubscription(db, "sub_40")).toBe("agent:40");
  });

  it("a cancel keeps the pass to the date Stripe ends it, set either way", async () => {
    const { db } = await startTestDb();
    vi.stubEnv("OPERATOR_PASS_ENABLED", "1");
    vi.stubEnv("OPERATOR_PASS_WEBHOOK_SECRET", FAKE_WEBHOOK_SECRET);
    await bought(30);
    await bought(31);
    const periodEnd = Math.floor(Date.now() / 1000) + 20 * 24 * 60 * 60;
    // Today's shape: the period's end is on the items, and a cancel can come as cancel_at.
    await send({
      id: "evt_cancel_30",
      type: "customer.subscription.updated",
      data: { object: { id: "sub_30", status: "active", cancel_at_period_end: false, cancel_at: periodEnd, items: { data: [{ current_period_end: periodEnd }] } } },
    });
    expect(await ends(db, "agent:30")).toMatchObject({ subscription_status: "cancelled" });
    expect(new Date((await ends(db, "agent:30")).period_end!).toISOString()).toBe(at(periodEnd));
    expect(await operatorPassActive(db, "agent:30", new Date(), ON)).toBe(true);
    expect(await operatorPassActive(db, "agent:30", new Date((periodEnd + 60) * 1000), ON)).toBe(false); // a cancelled pass gets no grace
    // The older shape: cancel_at_period_end with the date on the subscription.
    await send({ id: "evt_cancel_31", type: "customer.subscription.updated", data: { object: { id: "sub_31", status: "active", cancel_at_period_end: true, current_period_end: periodEnd } } });
    expect(new Date((await ends(db, "agent:31")).period_end!).toISOString()).toBe(at(periodEnd));
    // An update that doesn't end it changes nothing, and a deleted subscription lapses the pass.
    await send({ id: "evt_upd_31", type: "customer.subscription.updated", data: { object: { id: "sub_31", status: "active", cancel_at_period_end: false, cancel_at: null } } });
    expect(await ends(db, "agent:31")).toMatchObject({ subscription_status: "cancelled" });
    await send({ id: "evt_del_31", type: "customer.subscription.deleted", data: { object: { id: "sub_31", status: "canceled" } } });
    expect(await ends(db, "agent:31")).toMatchObject({ subscription_status: "lapsed" });
  });

  it("rejects a bad signature", async () => {
    await startTestDb();
    vi.stubEnv("OPERATOR_PASS_ENABLED", "1");
    vi.stubEnv("OPERATOR_PASS_WEBHOOK_SECRET", FAKE_WEBHOOK_SECRET);
    expect((await post("{}", "t=1,v1=deadbeef")).status).toBe(400);
  });
});
