import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";
import { track } from "@/lib/analytics";
import { getDb } from "@/lib/db";
import { handle, json, readBodyText } from "@/lib/http";
import { alertPayment, money } from "@/lib/payment-alerts";
import { claimPaymentEvent, finishPaymentEvent, recordDispute, type StripeDispute } from "@/lib/payment-disputes";
import { confirmGuestPack } from "@/lib/pack-email";
import { grantOrder, orderForPayment, refundForPayment } from "@/lib/payments";
import { soft } from "@/lib/soft";
import { testEventsGrant, verifyStripeSignature } from "@/lib/stripe";

/** Checkout Session events are a few KB; anything this big isn't one. */
const MAX_WEBHOOK_BYTES = 256 * 1024;

/** The two events that mean "paid". Card payments arrive paid on completion; async methods later. */
const GRANTING_EVENTS = new Set(["checkout.session.completed", "checkout.session.async_payment_succeeded"]);

const StripeEvent = z.object({
  id: z.string(),
  type: z.string(),
  livemode: z.boolean().optional(),
  data: z.object({ object: z.record(z.string(), z.unknown()) }),
});

const CheckoutSessionObject = z.object({
  id: z.string(),
  object: z.literal("checkout.session"),
  client_reference_id: z.string().nullish(),
  payment_link: z.string().nullish(),
  payment_status: z.string(),
  amount_total: z.number().int().nullish(),
  currency: z.string().nullish(),
  payment_intent: z.string().nullish(),
  /**
   * The address given on Stripe's page, read for one email to a buyer with no account (lib/pack-email.ts). Whatever
   * shape it has, it parses: a payment is never refused over it.
   */
  customer_details: z.object({ email: z.string().optional().catch(undefined) }).optional().catch(undefined),
});

/** A refund made in the dashboard arrives as the charge, fully refunded or not. */
const ChargeObject = z.object({
  id: z.string(),
  object: z.literal("charge"),
  payment_intent: z.string().nullish(),
  refunded: z.boolean(),
  amount: z.number().int().nullish(),
  amount_refunded: z.number().int().nullish(),
  currency: z.string().nullish(),
});

/** A dispute (chargeback) Stripe opened or closed on a charge (lib/payment-disputes.ts). */
const DisputeObject = z.object({
  id: z.string(),
  object: z.literal("dispute"),
  charge: z.string().nullish(),
  payment_intent: z.string().nullish(),
  amount: z.number().int().nullish(),
  currency: z.string().nullish(),
  reason: z.string().nullish(),
  status: z.string(),
  evidence_details: z.object({ due_by: z.number().nullish() }).partial().nullish(),
});

const DISPUTE_EVENTS: Record<string, "created" | "closed"> = { "charge.dispute.created": "created", "charge.dispute.closed": "closed" };
const ROUTE = "/api/webhooks/stripe";

/** How long an answer to Stripe waits for a pack's confirmation email to be sent (lib/pack-email.ts). */
const CONFIRMATION_WAIT_MS = 5000;
const RUNBOOK = "What to do: docs/runbooks/payments.md.";

const invalidPayload = () => json({ error: "invalid_payload" }, 400);

/**
 * Stripe's webhook: how a payment on the owner's Payment Link becomes a pack. The signature is checked
 * over the raw text before anything is parsed; a bad one is a 400 that grants nothing. Every verified
 * event gets a 200 (unless malformed), so Stripe stops retrying; each Stripe session is granted at most
 * once (grantOrder). A test-mode event changes nothing on production (lib/stripe testEventsGrant). A payment we can't match is logged with its session id, for a grant by hand.
 * A refund (charge.refunded) and a dispute (charge.dispute.created / .closed, lib/payment-disputes.ts) are applied once
 * per event (payment_events); a dispute, a partial refund and a refund with no order alert the house (lib/payment-alerts.ts).
 */
export const POST = handle(async (req) => {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;

  if (!secret) {
    console.error("[stripe] STRIPE_WEBHOOK_SECRET is not set; refusing the event so Stripe retries later");

    return json({ error: "webhook_not_configured" }, 500);
  }

  const payload = await readBodyText(req, MAX_WEBHOOK_BYTES);

  if (!verifyStripeSignature(payload, req.headers.get("stripe-signature"), secret)) {
    return json({ error: "invalid_signature" }, 400);
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(payload);
  } catch {
    return invalidPayload();
  }

  const event = StripeEvent.safeParse(parsed);

  if (!event.success) return invalidPayload();

  if (event.data.livemode === false && !testEventsGrant()) {
    console.warn(`[stripe] test-mode ${event.data.type} ignored on production (event ${event.data.id})`);

    return json({ received: true });
  }

  if (GRANTING_EVENTS.has(event.data.type)) {
    const checkout = CheckoutSessionObject.safeParse(event.data.data.object);

    if (!checkout.success) return invalidPayload();

    if (checkout.data.payment_status === "paid") {
      const db = await getDb();

      const outcome = await grantOrder(db, {
        orderId: checkout.data.client_reference_id ?? null,
        sessionId: checkout.data.id,
        paymentLink: checkout.data.payment_link ?? null,
        amountTotal: checkout.data.amount_total ?? null,
        currency: checkout.data.currency ?? null,
        paymentIntent: checkout.data.payment_intent ?? null,
      });

      if (outcome === "unknown_order" || outcome === "mismatch") {
        console.warn(`[stripe] ${event.data.type} not granted (${outcome}) for session ${checkout.data.id}`);
      } else if (outcome === "paid_twice") {
        // Something owned once, paid for again (Back, then pay): the second payment buys nothing, so it's owed back.
        const paid = money(checkout.data.amount_total, checkout.data.currency);

        console.warn(`[stripe] ${event.data.type} paid twice for session ${checkout.data.id}`);
        await alertPayment(
          await getDb(),
          {
            subject: `Paid twice: ${paid} to refund, order ${checkout.data.client_reference_id}`,
            lines: [
              `Session ${checkout.data.id} paid ${paid} on order ${checkout.data.client_reference_id}, which was paid or refunded already and is for something owned once.`,
              `Nothing more was granted. Refund this payment in Stripe${checkout.data.payment_intent ? ` (${checkout.data.payment_intent})` : ""}.`,
              RUNBOOK,
            ],
          },
          ROUTE,
        );
      } else {
        track("purchase_completed", { outcome, amount_cents: checkout.data.amount_total ?? null });
      }

      // The delivery that granted it tells a buyer with no account where the dates are and how to keep them. The grant
      // is already written: an email that can't be sent changes nothing about it, and Stripe is still answered 200. The
      // answer waits a few seconds for the send at most; a slow mail provider finishes after it.
      if (outcome === "granted") {
        const c = checkout.data;

        const sending = confirmGuestPack(db, { sessionId: c.id, email: c.customer_details?.email, amountTotal: c.amount_total ?? null, currency: c.currency ?? null })
          .catch(soft("stripe: pack confirmation", "threw" as const))
          .then((sent) => {
            if (sent !== "sent" && sent !== "has_account" && sent !== "no_pack") console.warn(`[stripe] no pack confirmation for session ${c.id}: ${sent}`);
          });

        await Promise.race([sending, delay(CONFIRMATION_WAIT_MS, null, { ref: false })]);
      }
    }
  }

  if (event.data.type === "charge.refunded") {
    const charge = ChargeObject.safeParse(event.data.data.object);

    if (!charge.success) return invalidPayload();
    const db = await getDb();
    const claim = await claimPaymentEvent(db, event.data.id, event.data.type);

    if (claim !== "fresh") return claimed(claim);
    const c = charge.data;
    const outcome = await refundForPayment(db, { paymentIntent: c.payment_intent ?? null, refunded: c.refunded });
    const order = await orderForPayment(db, c.payment_intent ?? null);

    if (outcome === "refunded") track("purchase_refunded", {});
    else {
      console.warn(`[stripe] charge.refunded for ${c.id}: ${outcome} (refund the order by hand if it needs it)`);

      // A partial refund, or a refund of a charge with no order (a plan's or the pass's payment), is a call to make by
      // hand: the house is told, once per event.
      if (outcome === "partial" || outcome === "unknown_payment") {
        const amounts = `${money(c.amount_refunded, c.currency)} of ${money(c.amount, c.currency)}`;
        await alertPayment(
          db,
          outcome === "partial"
            ? {
                subject: `Partial refund: ${amounts} on ${order ? `order ${order.id}` : `charge ${c.id}`}`,
                lines: [
                  `Stripe refunded ${amounts} of charge ${c.id}${c.payment_intent ? ` (${c.payment_intent})` : ""}.`,
                  order ? `Order ${order.id} (${order.kind}) is still ${order.status}: a partial refund changes nothing in the app.` : "No order matches this payment.",
                  "Decide by hand: leave it, or refund the order in full (refundOrder).",
                  RUNBOOK,
                ],
              }
            : {
                subject: `Refund with no order: ${amounts}, charge ${c.id}`,
                lines: [
                  `Stripe refunded ${amounts} of charge ${c.id}${c.payment_intent ? ` (${c.payment_intent})` : ""}, and no order matches it.`,
                  "If it was a Companion Plan or operator pass payment, the plan stays on until the subscription is cancelled in Stripe: cancel it there if it should end.",
                  RUNBOOK,
                ],
              },
          ROUTE,
        );
      }
    }

    await finishPaymentEvent(db, event.data.id, outcome, order?.id ?? null);
  }

  const disputeKind = DISPUTE_EVENTS[event.data.type];

  if (disputeKind) {
    const parsedDispute = DisputeObject.safeParse(event.data.data.object);

    if (!parsedDispute.success) return invalidPayload();
    const db = await getDb();
    const claim = await claimPaymentEvent(db, event.data.id, event.data.type);

    if (claim !== "fresh") return claimed(claim);
    const p = parsedDispute.data;
    const dueBy = p.evidence_details?.due_by;

    const dispute: StripeDispute = {
      id: p.id,
      paymentIntent: p.payment_intent ?? null,
      charge: p.charge ?? null,
      status: p.status,
      reason: p.reason ?? null,
      amountCents: p.amount ?? null,
      currency: p.currency ?? null,
      evidenceDueAt: typeof dueBy === "number" ? new Date(dueBy * 1000) : null,
    };

    const { outcome, order } = await recordDispute(db, disputeKind, dispute);
    console.warn(`[stripe] ${event.data.type} ${p.id} (${p.status}): ${outcome}`);
    track(disputeKind === "created" ? "purchase_disputed" : "purchase_dispute_closed", { outcome });
    await alertPayment(db, disputeAlert(disputeKind, dispute, outcome, order), ROUTE);
    await finishPaymentEvent(db, event.data.id, outcome, order?.id ?? null);
  }

  return json({ received: true });
});

/** An event another attempt holds (409, so Stripe tries again) or already applied (200). */
const claimed = (claim: "in_progress" | "done") =>
  claim === "in_progress" ? json({ error: "in_progress", message: "This event is being applied: try again later." }, 409) : json({ received: true });

function disputeAlert(
  kind: "created" | "closed",
  d: StripeDispute,
  outcome: string,
  order: { id: string; kind: string; status: string } | null,
): { subject: string; lines: string[] } {
  const amount = money(d.amountCents, d.currency);
  const what = order ? `order ${order.id} (${order.kind})` : "a payment with no order";

  const lines = [
    `Stripe ${kind === "created" ? "opened" : `closed (${d.status})`} dispute ${d.id} for ${amount}${d.reason ? `, reason: ${d.reason}` : ""}, on ${what}.`,
    `Payment: ${d.paymentIntent ?? "(none)"}, charge ${d.charge ?? "(none)"}.`,
  ];

  if (kind === "created") {
    if (d.evidenceDueAt) lines.push(`Evidence is due by ${d.evidenceDueAt.toISOString().slice(0, 16).replace("T", " ")} UTC.`);

    if (order) lines.push("Until it closes, that account can't start another purchase, and the order doesn't count toward a creator's earnings. What it bought stays.");
    else lines.push("No order matches it: a Companion Plan or operator pass payment? Nothing changed in the app.");
    lines.push("Decide in Stripe → Disputes: contest it with the evidence, or accept it (accepting refunds the order here when Stripe closes it).");
  } else if (outcome === "lost_refunded") {
    lines.push("The order is refunded now, as a full refund is: a pack's unused dates are taken back, and it no longer counts toward a creator's earnings. Purchases are open to the account again; suspend it by hand if the terms call for it.");
  } else if (outcome === "lost") {
    lines.push("The order was already refunded: nothing more changed.");
  } else if (order) {
    lines.push("The order stands, and purchases are open to the account again.");
  }

  lines.push(RUNBOOK);

  return { subject: `Dispute ${kind === "created" ? "opened" : d.status}: ${amount} on ${what}`, lines };
}
