/**
 * Disputes (chargebacks) on the show's Stripe payments, as the main Stripe webhook hears them (charge.dispute.created and
 * charge.dispute.closed; docs/runbooks/payments.md). The app can't contest or accept one (no Stripe API key: David does
 * that in Stripe → Disputes), so this keeps the app in step with what Stripe decides:
 *
 *  - opened: the dispute is recorded against its order. While it's open the buyer can't start another purchase
 *    (paymentsHeld: the terms say disputes can block paying again), and the order doesn't count toward a creator's
 *    earnings (lib/money/earnings.ts), so a disputed tip isn't paid out. What the order bought stays, since a dispute
 *    David contests and wins changes nothing.
 *  - lost (accepted in Stripe, or decided against us): the same as a full refund (refundOrder): the order is refunded,
 *    a pack's unused dates are taken back, and it stops counting toward earnings.
 *  - won, or closed any other way: recorded; the order stands.
 *
 * A dispute on a charge with no order (a Companion Plan or operator pass payment) is recorded and alerted, and nothing
 * else changes. Each event is applied once (claimPaymentEvent); events that come out of order can't reopen a closed
 * dispute.
 */
import type { Db } from "./db";
import { orderForPayment, refundOrder } from "./payments";

/** How long an event's claim holds before a retry may take it over (the attempt that claimed it died, or threw). */
const CLAIM_MINUTES = 10;

export type DisputeStatus = "open" | "won" | "lost" | "closed";
export type DisputeOutcome = "opened" | "won" | "lost_refunded" | "lost" | "closed" | "unknown_payment";

export type StripeDispute = {
  id: string;
  paymentIntent: string | null;
  charge: string | null;
  /** Stripe's status: needs_response, under_review, won, lost, warning_closed, … */
  status: string;
  reason: string | null;
  amountCents: number | null;
  currency: string | null;
  evidenceDueAt: Date | null;
};

/** What the buyer sees when a purchase waits on an open dispute. */
export const PAYMENT_HELD = {
  error: "payment_review",
  message: "A payment from this account is disputed with the bank, so new purchases wait until that's settled. Nothing was charged.",
} as const;

/**
 * Claims one Stripe event for this attempt: "fresh" to apply it, "in_progress" while another attempt holds a fresh
 * claim (answer 409 so Stripe retries later), "done" once it was applied (answer 200). A claim older than ten minutes
 * is taken over, so an attempt that threw is retried.
 */
export async function claimPaymentEvent(db: Db, eventId: string, type: string): Promise<"fresh" | "in_progress" | "done"> {
  const id = eventId.slice(0, 120);
  const fresh = await db.query(
    `insert into payment_events (event_id, type, outcome) values ($1, $2, 'received')
     on conflict (event_id) do update set received_at = now()
       where payment_events.outcome = 'received' and payment_events.received_at < now() - interval '${CLAIM_MINUTES} minutes'
     returning event_id`,
    [id, type.slice(0, 80)],
  );
  if (fresh.rows.length) return "fresh";
  const prior = (await db.query<{ outcome: string }>(`select outcome from payment_events where event_id = $1`, [id])).rows[0];
  return prior?.outcome === "received" ? "in_progress" : "done";
}

export async function finishPaymentEvent(db: Db, eventId: string, outcome: string, orderId: string | null): Promise<void> {
  await db.query(`update payment_events set outcome = $2, order_id = $3 where event_id = $1`, [eventId.slice(0, 120), outcome.slice(0, 40), orderId]);
}

const closedStatus = (stripeStatus: string): DisputeStatus => (stripeStatus === "won" ? "won" : stripeStatus === "lost" ? "lost" : "closed");

/** Records a dispute Stripe opened ("created") or closed, and applies what a lost one means. */
export async function recordDispute(
  db: Db,
  kind: "created" | "closed",
  d: StripeDispute,
): Promise<{ outcome: DisputeOutcome; order: Awaited<ReturnType<typeof orderForPayment>> }> {
  const order = await orderForPayment(db, d.paymentIntent);
  const status: DisputeStatus = kind === "created" ? "open" : closedStatus(d.status);
  // A closed dispute stays closed: a late or retried "created" can't reopen it.
  await db.query(
    `insert into payment_disputes (dispute_id, order_id, payment_intent, charge_id, status, stripe_status, reason, amount_cents, currency, evidence_due_at, closed_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, case when $5 = 'open' then null else now() end)
     on conflict (dispute_id) do update set
       order_id = coalesce(excluded.order_id, payment_disputes.order_id),
       status = case when payment_disputes.status <> 'open' and excluded.status = 'open' then payment_disputes.status else excluded.status end,
       stripe_status = case when payment_disputes.status <> 'open' and excluded.status = 'open' then payment_disputes.stripe_status else excluded.stripe_status end,
       reason = coalesce(excluded.reason, payment_disputes.reason),
       amount_cents = coalesce(excluded.amount_cents, payment_disputes.amount_cents),
       currency = coalesce(excluded.currency, payment_disputes.currency),
       evidence_due_at = coalesce(excluded.evidence_due_at, payment_disputes.evidence_due_at),
       closed_at = coalesce(payment_disputes.closed_at, excluded.closed_at),
       updated_at = now()`,
    [
      d.id.slice(0, 120),
      order?.id ?? null,
      d.paymentIntent,
      d.charge,
      status,
      d.status.slice(0, 40),
      d.reason?.slice(0, 80) ?? null,
      d.amountCents,
      d.currency?.slice(0, 8) ?? null,
      d.evidenceDueAt?.toISOString() ?? null,
    ],
  );
  if (!order) return { outcome: "unknown_payment", order: null };
  if (status === "open") return { outcome: "opened", order };
  if (status === "lost") return { outcome: (await refundOrder(db, order.id)) ? "lost_refunded" : "lost", order };
  return { outcome: status, order };
}

/** Whether a person has a dispute open on one of their orders: new purchases wait until it closes. */
export async function paymentsHeld(db: Db, userId: string): Promise<boolean> {
  const { rows } = await db.query(
    `select 1 from payment_disputes d join orders o on o.id = d.order_id where o.user_id = $1 and d.status = 'open' limit 1`,
    [userId],
  );
  return rows.length > 0;
}
