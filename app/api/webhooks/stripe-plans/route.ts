import { z } from "zod";
import { track } from "@/lib/analytics";
import { getDb, type Db } from "@/lib/db";
import { handle, json, readBodyText } from "@/lib/http";
import { alertPayment } from "@/lib/payment-alerts";
import { checkoutOwner, claimPlanEvent, grantPlan, planPriceCents, PLANS, plansOn, renewsUnderAnother, sendPlanEmail, subscriptionOwner, type PlanOwner } from "@/lib/paid-plans";
import {
  invoicePeriodEnd,
  invoiceSubscription,
  paidAtLeast,
  subscriptionEnding,
  subscriptionPeriodEnd,
  testEventsGrant,
  verifyStripeSignature,
} from "@/lib/stripe";

/** Subscription events are a few KB; anything this big isn't one. */
const MAX_WEBHOOK_BYTES = 256 * 1024;

const StripeEvent = z.object({
  id: z.string(),
  type: z.string(),
  livemode: z.boolean().optional(),
  data: z.object({ object: z.record(z.string(), z.unknown()) }),
});

/** The checkout events that can start a plan, as in the token packs' webhook. */
const GRANTING_EVENTS = new Set(["checkout.session.completed", "checkout.session.async_payment_succeeded"]);

const invalidPayload = () => json({ error: "invalid_payload" }, 400);
const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

/**
 * The plans' Stripe subscription webhook (lib/paid-plans.ts): its own endpoint and secret (STRIPE_PLANS_WEBHOOK_SECRET),
 * apart from the token packs' and the operator pass's. It 404s until a plan is on sale. The signature is checked over
 * the raw text and each event is applied once (plan_events). A subscription checkout that paid at least the plan's price
 * (planPriceCents; anything less is recorded as `underpaid` and granted by hand if it should be) starts the plan, once it is paid
 * (checkout.session.completed, or async_payment_succeeded for a delayed payment method), and sends the
 * confirmation with how to cancel, to the address they paid with; a renewal invoice extends it; a cancel keeps it to the period's end, a resume undoes
 * that, and a deleted subscription ends it. Payloads from before and after Stripe's 2025-03-31 API both read.
 */
/**
 * A second subscription for somebody whose plan already renews under another: nothing is written, since the plan's one
 * row belongs to the first, and the house is told to cancel and refund one in Stripe (docs/runbooks/payments.md).
 */
async function second(db: Db, owner: PlanOwner, subscriptionId: string | null): Promise<string> {
  await alertPayment(
    db,
    {
      subject: "One person, two running plans",
      lines: [
        `A new ${owner.plan} plan subscription (${subscriptionId ?? "no id"}) started for somebody whose plan already renews under another one. Nothing was changed here: their plan is the first.`,
        `Their id: ${owner.userId}. Cancel and refund the new subscription in Stripe, unless they want it in place of the old one.`,
      ],
    },
    "/api/webhooks/stripe-plans",
  );

  return "second_subscription";
}

export const POST = handle(async (req) => {
  if (!plansOn()) return json({ error: "not_found" }, 404);
  const secret = process.env.STRIPE_PLANS_WEBHOOK_SECRET;

  if (!secret) {
    console.error("[plans] STRIPE_PLANS_WEBHOOK_SECRET is not set; refusing the event so Stripe retries later");

    return json({ error: "webhook_not_configured" }, 500);
  }

  const payload = await readBodyText(req, MAX_WEBHOOK_BYTES);

  if (!verifyStripeSignature(payload, req.headers.get("stripe-signature"), secret)) return json({ error: "invalid_signature" }, 400);

  let parsed: unknown;

  try {
    parsed = JSON.parse(payload);
  } catch {
    return invalidPayload();
  }

  const event = StripeEvent.safeParse(parsed);

  if (!event.success) return invalidPayload();

  if (event.data.livemode === false && !testEventsGrant()) {
    console.warn(`[plans] test-mode ${event.data.type} ignored on production (event ${event.data.id})`);

    return json({ received: true });
  }

  const db = await getDb();
  // Each event once (plan_events), and never lost: it's claimed here ('received') and marked with what it did only once
  // that's done (the update at the end). A grant that throws answers 500 and leaves the claim, so Stripe tries again:
  // while the claim is fresh, a retry is told to come back later (409); ten minutes on, a retry takes it over and the
  // grant runs again (grantPlan sets the plan to what the event says, the period it paid for). 2026-11-22 audit: the
  // event was marked done before the grant, so a grant that failed was answered 200 on every retry and never made.
  const claim = await claimPlanEvent(db, event.data.id, event.data.type);

  if (claim === "in_progress") return json({ error: "in_progress", message: "This event is being applied: try again later." }, 409);

  if (claim === "done") return json({ received: true });

  const o = event.data.data.object;
  let owner: PlanOwner | null = null;
  let subId: string | null = null;
  let outcome = "ignored";

  // A delayed payment method (a bank debit) completes its checkout unpaid and pays later, in async_payment_succeeded with
  // the same session: either one, once paid, starts the plan. The first invoice's invoice.paid (subscription_create)
  // grants nothing: the checkout does.
  if (GRANTING_EVENTS.has(event.data.type)) {
    const checkout = str(o.client_reference_id);
    // A free trial (the Payment Link's trial_period_days, PLANS[plan].trialDays): the checkout completes with nothing to
    // pay yet, and the plan runs through the trial. The first charge comes as the subscription's first cycle invoice
    // (invoice.paid, subscription_cycle), which extends it like any renewal; a card that fails then lets it lapse.
    const trial = o.mode === "subscription" && o.payment_status === "no_payment_required" && o.amount_total === 0 && Boolean(checkout);

    if (trial) {
      owner = await checkoutOwner(db, checkout!);
      subId = str(o.subscription);
      const days = owner ? PLANS[owner.plan].trialDays : 0;

      if (owner && (await renewsUnderAnother(db, owner.userId, owner.plan, subId))) {
        outcome = await second(db, owner, subId);
      } else if (owner && days > 0) {
        const email = str((o.customer_details as Record<string, unknown> | undefined)?.email);
        await grantPlan(db, owner.userId, owner.plan, "initial", { subscriptionId: subId, email, periodEnd: new Date(Date.now() + days * 86_400_000), term: owner.term });
        track("trial_started", { product: `${owner.plan}_plan` });
        outcome = "trial";
        await sendPlanEmail(db, owner.userId, owner.plan, "confirmation", process.env, true).catch((err) => console.error(`[plans] trial confirmation failed: ${err instanceof Error ? err.message : err}`));
      } else if (owner) {
        // A $0 checkout for a plan that has no trial here: another link, not granted.
        console.error(`[plans] checkout ${str(o.id) ?? "?"} paid nothing for the ${owner.plan} plan, which has no trial: not granted (event ${event.data.id})`);
        outcome = "underpaid";
      }
    } else if (o.mode === "subscription" && o.payment_status === "paid" && checkout) {
      owner = await checkoutOwner(db, checkout);
      subId = str(o.subscription);

      if (owner && !paidAtLeast(o, planPriceCents(owner.plan, process.env, owner.term))) {
        // Another Payment Link (a cheaper one) carrying this checkout id: what it paid isn't the plan's price.
        console.error(`[plans] checkout ${str(o.id) ?? "?"} paid less than the ${owner.plan} plan's price: not granted (event ${event.data.id})`);
        outcome = "underpaid";
      } else if (owner && (await renewsUnderAnother(db, owner.userId, owner.plan, subId))) {
        outcome = await second(db, owner, subId);
      } else if (owner) {
        const email = str((o.customer_details as Record<string, unknown> | undefined)?.email);
        await grantPlan(db, owner.userId, owner.plan, "initial", { subscriptionId: subId, email, term: owner.term });
        track("purchase_completed", { product: `${owner.plan}_plan` });
        outcome = "initial";
        await sendPlanEmail(db, owner.userId, owner.plan, "confirmation").catch((err) => console.error(`[plans] confirmation failed: ${err instanceof Error ? err.message : err}`));
      }
    }
  } else if (event.data.type === "invoice.paid") {
    subId = invoiceSubscription(o);

    if (subId && o.billing_reason === "subscription_cycle") {
      owner = await subscriptionOwner(db, subId);

      if (owner) {
        await grantPlan(db, owner.userId, owner.plan, "rebill", { subscriptionId: subId, periodEnd: invoicePeriodEnd(o) });
        outcome = "rebill";
      }
    }
  } else if (event.data.type === "customer.subscription.updated") {
    subId = str(o.id);
    owner = subId ? await subscriptionOwner(db, subId) : null;

    if (owner) {
      if (subscriptionEnding(o)) {
        await grantPlan(db, owner.userId, owner.plan, "cancel", { subscriptionId: subId, periodEnd: subscriptionPeriodEnd(o) });
        outcome = "cancel";
      } else if (o.status === "active" || o.status === "trialing") {
        await grantPlan(db, owner.userId, owner.plan, "resume", { subscriptionId: subId, periodEnd: subscriptionPeriodEnd(o) });
        outcome = "resume";
      }
    }
  } else if (event.data.type === "customer.subscription.deleted") {
    subId = str(o.id);
    owner = subId ? await subscriptionOwner(db, subId) : null;

    if (owner) {
      await grantPlan(db, owner.userId, owner.plan, "expiry", { subscriptionId: subId });
      outcome = "expiry";
    }
  }

  await db.query(`update plan_events set plan = $2, user_id = $3, stripe_subscription_id = $4, outcome = $5 where event_id = $1`, [
    event.data.id.slice(0, 120),
    owner?.plan ?? null,
    owner?.userId ?? null,
    subId,
    outcome,
  ]);

  return json({ received: true });
});
