import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { episodeAllowance } from "@/lib/allowance";
import { setEmailSenderForTests, type EmailMessage } from "@/lib/email";
import { earningsOf } from "@/lib/money/earnings";
import { startTip } from "@/lib/money/tips";
import { paymentsHeld } from "@/lib/payment-disputes";
import { grantOrder } from "@/lib/payments";
import { api, newUserCookie, openPayments, startCheckout, startTestDb, stripeSignature, userIdOf } from "./helpers";

// Stripe disputes (chargebacks) and the refunds that need a decision by hand, as the main webhook hears them
// (app/api/webhooks/stripe, lib/payment-disputes.ts, docs/runbooks/payments.md). Fake events, signed as Stripe signs.
let t: Awaited<ReturnType<typeof startTestDb>>;
let sent: EmailMessage[] = [];
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
  await t.db.query("delete from email_sends");
  openPayments(vi.stubEnv);
  vi.stubEnv("RESEND_API_KEY", "re_test_key");
  vi.stubEnv("CONTACT_EMAIL", "house@example.test");
  sent = [];
  setEmailSenderForTests(async (msg) => {
    sent.push(msg);
  });
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  setEmailSenderForTests(null);
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const deliver = async (payload: string) => api.stripeWebhook(payload, await stripeSignature(payload));
const evtId = () => `evt_test_${randomUUID().replace(/-/g, "")}`;

/** Buys the 5-pack and pays through PaymentIntent `pi`. */
async function buyWith(cookie: string, pi: string) {
  const { orderId, paidEvent } = await startCheckout("pack_5", cookie);
  expect((await deliver(paidEvent({ payment_intent: pi }))).status).toBe(200);
  return orderId;
}

function disputeEvent(kind: "created" | "closed", pi: string | null, opts: { id?: string; status?: string; eventId?: string } = {}): string {
  return JSON.stringify({
    id: opts.eventId ?? evtId(),
    object: "event",
    type: `charge.dispute.${kind}`,
    data: {
      object: {
        id: opts.id ?? "dp_1",
        object: "dispute",
        charge: "ch_1",
        payment_intent: pi,
        amount: 400,
        currency: "usd",
        reason: "fraudulent",
        status: opts.status ?? (kind === "created" ? "needs_response" : "lost"),
        evidence_details: { due_by: 1_800_000_000 },
      },
    },
  });
}

function refundEvent(pi: string | null, refunded: boolean, eventId = evtId()): string {
  return JSON.stringify({
    id: eventId,
    object: "event",
    type: "charge.refunded",
    data: { object: { id: "ch_r1", object: "charge", payment_intent: pi, refunded, amount: 400, amount_refunded: refunded ? 400 : 100, currency: "usd" } },
  });
}

const orderStatus = async (id: string) => (await t.db.query<{ status: string }>("select status from orders where id = $1", [id])).rows[0].status;
const dispute = async (id = "dp_1") => (await t.db.query<{ status: string; order_id: string | null }>("select status, order_id from payment_disputes where dispute_id = $1", [id])).rows[0];
const packLeft = async (cookie: string) => (await episodeAllowance(t.db, userIdOf(cookie))).pack_left;

describe("a dispute Stripe opens", () => {
  it("is recorded against its order, tells the house once, and holds new purchases; what was bought stays", async () => {
    const cookie = newUserCookie();
    const orderId = await buyWith(cookie, "pi_d1");
    const opened = disputeEvent("created", "pi_d1");
    expect((await deliver(opened)).status).toBe(200);
    expect(await dispute()).toEqual({ status: "open", order_id: orderId });
    expect(await orderStatus(orderId)).toBe("paid");
    expect(await packLeft(cookie)).toBe(5);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: "house@example.test", subject: `Dispute opened: $4.00 on order ${orderId} (episode_pack)` });
    expect(sent[0].text).toContain("reason: fraudulent");
    expect(sent[0].text).toContain("Evidence is due by");

    // Stripe's retry of the same event: applied and alerted once.
    expect((await deliver(opened)).status).toBe(200);
    expect(sent).toHaveLength(1);

    // While it's open, the buyer can't start another purchase.
    expect(await paymentsHeld(t.db, userIdOf(cookie))).toBe(true);
    const res = await api.checkout({ sku: "pack_5", attest: true }, cookie);
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ error: "payment_review" });
    // Someone else still can.
    expect((await api.checkout({ sku: "pack_5", attest: true }, newUserCookie())).status).toBe(200);
  });

  it("a dispute on a payment with no order is recorded and alerted, and changes nothing else", async () => {
    expect((await deliver(disputeEvent("created", "pi_plan_charge", { id: "dp_plan" }))).status).toBe(200);
    expect(await dispute("dp_plan")).toEqual({ status: "open", order_id: null });
    expect(sent.map((m) => m.subject)).toEqual(["Dispute opened: $4.00 on a payment with no order"]);
  });

  it("an unsigned dispute is refused and records nothing", async () => {
    const cookie = newUserCookie();
    await buyWith(cookie, "pi_forged");
    expect((await api.stripeWebhook(disputeEvent("created", "pi_forged"), "t=1,v1=00")).status).toBe(400);
    expect(await t.count("payment_disputes")).toBe(0);
    expect(sent).toEqual([]);
  });
});

describe("a dispute Stripe closes", () => {
  it("lost: the order is refunded as a full refund is, its unused dates go, and purchases open again", async () => {
    const cookie = newUserCookie();
    const orderId = await buyWith(cookie, "pi_lost");
    await deliver(disputeEvent("created", "pi_lost"));
    expect((await deliver(disputeEvent("closed", "pi_lost", { status: "lost" }))).status).toBe(200);
    expect(await dispute()).toMatchObject({ status: "lost" });
    expect(await orderStatus(orderId)).toBe("refunded");
    expect(await packLeft(cookie)).toBe(0);
    expect(await paymentsHeld(t.db, userIdOf(cookie))).toBe(false);
    expect(sent.at(-1)!.subject).toBe(`Dispute lost: $4.00 on order ${orderId} (episode_pack)`);
    expect(sent.at(-1)!.text).toContain("The order is refunded now");
  });

  it("won: the order stands", async () => {
    const cookie = newUserCookie();
    const orderId = await buyWith(cookie, "pi_won");
    await deliver(disputeEvent("created", "pi_won"));
    await deliver(disputeEvent("closed", "pi_won", { status: "won" }));
    expect(await dispute()).toMatchObject({ status: "won" });
    expect(await orderStatus(orderId)).toBe("paid");
    expect(await packLeft(cookie)).toBe(5);
    expect(await paymentsHeld(t.db, userIdOf(cookie))).toBe(false);
  });

  it("a late 'created' can't reopen a dispute already closed", async () => {
    const cookie = newUserCookie();
    await buyWith(cookie, "pi_late");
    await deliver(disputeEvent("closed", "pi_late", { status: "won" }));
    await deliver(disputeEvent("created", "pi_late"));
    expect(await dispute()).toMatchObject({ status: "won" });
    expect(await paymentsHeld(t.db, userIdOf(cookie))).toBe(false);
  });
});

describe("a dispute whose handling failed", () => {
  it("is kept for Stripe's retry: 409 while the claim holds, applied once after it lapses, never alerted twice", async () => {
    // claimPaymentEvent (lib/payment-disputes.ts): an attempt that threw leaves the event 'received', so a retry in the
    // next ten minutes waits (409) and one after takes it over. The same case as the plan and pass webhooks'
    // (tests/companion-plan.test.ts, tests/operator-pass.test.ts), for the main webhook's disputes.
    vi.spyOn(console, "error").mockImplementation(() => {});
    const cookie = newUserCookie();
    const orderId = await buyWith(cookie, "pi_retry");
    const eventId = evtId();
    const lost = disputeEvent("closed", "pi_retry", { id: "dp_retry", status: "lost", eventId });
    // The dispute can't be written: its handling throws.
    await t.db.query(`create function refuse_dispute() returns trigger language plpgsql as $$ begin raise exception 'dispute failed'; end $$`);
    await t.db.query(`create trigger refuse_dispute before insert or update on payment_disputes for each row execute function refuse_dispute()`);
    try {
      expect((await deliver(lost)).status).toBe(500);
    } finally {
      await t.db.query(`drop trigger refuse_dispute on payment_disputes`);
      await t.db.query(`drop function refuse_dispute()`);
    }
    const outcome = async () => (await t.db.query<{ outcome: string }>(`select outcome from payment_events where event_id = $1`, [eventId])).rows[0]?.outcome;
    expect(await outcome()).toBe("received");
    expect(sent).toEqual([]);

    // Retried at once (the first attempt could still be running): come back later, nothing applied.
    expect((await deliver(lost)).status).toBe(409);
    expect(await dispute("dp_retry")).toBeUndefined();
    expect(await orderStatus(orderId)).toBe("paid");
    expect(await packLeft(cookie)).toBe(5);
    expect(sent).toEqual([]);

    // Retried after the claim lapsed: applied once (refunded as a lost dispute is), alerted once, and marked.
    await t.db.query(`update payment_events set received_at = now() - interval '11 minutes' where event_id = $1`, [eventId]);
    expect((await deliver(lost)).status).toBe(200);
    expect(await dispute("dp_retry")).toMatchObject({ status: "lost", order_id: orderId });
    expect(await orderStatus(orderId)).toBe("refunded");
    expect(await packLeft(cookie)).toBe(0);
    expect(await outcome()).toBe("lost_refunded");
    expect(sent.map((m) => m.subject)).toEqual([`Dispute lost: $4.00 on order ${orderId} (episode_pack)`]);

    // Done: a fourth delivery changes nothing and sends nothing.
    expect((await deliver(lost)).status).toBe(200);
    expect(await t.count("payment_disputes")).toBe(1);
    expect(await orderStatus(orderId)).toBe("refunded");
    expect(await outcome()).toBe("lost_refunded");
    expect(sent).toHaveLength(1);
  });
});

describe("a disputed tip", () => {
  it("doesn't count toward its creator's earnings while the dispute is open, and does again once it's won", async () => {
    const ON = { MONEY_TIPS: "1", STRIPE_LINK_TIP_3: "https://buy.stripe.com/test_tip3" };
    await t.db.query(
      `insert into characters (id, owner_id, is_house, name, age, bio, traits, want, dealbreaker, visibility, open_to_dates)
       values ('ada', 'alice', false, 'Ada', 30, 'A clockmaker.', '["a","b","c"]'::jsonb, 'w', 'd', 'public', true)`,
    );
    const tip = await startTip(t.db, "bob", { character_id: "ada", sku: "tip_3" }, ON);
    if (!tip.ok) throw new Error("tip didn't start");
    expect(await grantOrder(t.db, { orderId: tip.order_id, sessionId: "cs_tip", paymentLink: "plink_tip", amountTotal: 300, currency: "usd", paymentIntent: "pi_tip" })).toBe("granted");
    expect((await earningsOf(t.db, "alice")).owed_cents).toBe(261);
    await deliver(disputeEvent("created", "pi_tip", { id: "dp_tip" }));
    expect((await earningsOf(t.db, "alice")).owed_cents).toBe(0);
    await deliver(disputeEvent("closed", "pi_tip", { id: "dp_tip", status: "won" }));
    expect((await earningsOf(t.db, "alice")).owed_cents).toBe(261);
  });
});

describe("refunds that need a decision by hand", () => {
  it("a partial refund changes nothing, is recorded, and tells the house once", async () => {
    const cookie = newUserCookie();
    const orderId = await buyWith(cookie, "pi_part");
    const id = evtId();
    expect((await deliver(refundEvent("pi_part", false, id))).status).toBe(200);
    expect((await deliver(refundEvent("pi_part", false, id))).status).toBe(200);
    expect(await orderStatus(orderId)).toBe("paid");
    expect(await packLeft(cookie)).toBe(5);
    expect((await t.db.query("select outcome, order_id from payment_events where event_id = $1", [id])).rows).toEqual([{ outcome: "partial", order_id: orderId }]);
    expect(sent.map((m) => m.subject)).toEqual([`Partial refund: $1.00 of $4.00 on order ${orderId}`]);
  });

  it("a refund with no order (a plan's charge) is alerted; a full refund of an order isn't", async () => {
    const cookie = newUserCookie();
    await buyWith(cookie, "pi_full");
    await deliver(refundEvent("pi_full", true));
    expect(sent).toEqual([]);
    await deliver(refundEvent("pi_subscription", true));
    expect(sent.map((m) => m.subject)).toEqual(["Refund with no order: $4.00 of $4.00, charge ch_r1"]);
    expect(sent[0].text).toContain("cancel it there if it should end");
  });

  it("with no email and no alert webhook, the alert that reached nobody is counted as a server error", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    vi.stubEnv("REPORT_ALERT_WEBHOOK", "");
    await deliver(refundEvent("pi_nobody", false));
    expect((await t.db.query<{ kind: string }>("select kind from server_errors")).rows).toEqual([{ kind: "payment_alert" }]);
  });
});
