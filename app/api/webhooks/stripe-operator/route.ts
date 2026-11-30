import { z } from "zod";
import { recordAgentEvent } from "@/lib/agent-funnel";
import { track } from "@/lib/analytics";
import { getDb } from "@/lib/db";
import { handle, json, readBodyText } from "@/lib/http";
import { agentForSubscription, agentKnown, grantOperatorPass, operatorPassOn, operatorPassPriceCents } from "@/lib/operator-pass";
import { alertPayment, money } from "@/lib/payment-alerts";
import {
  invoicePeriodEnd,
  invoiceSubscription,
  paidAtLeast,
  subscriptionEnding,
  subscriptionPeriodEnd,
  testEventsGrant,
  verifyStripeSignature,
} from "@/lib/stripe";
import { soft } from "@/lib/soft";

/** Subscription events are a few KB; anything this big isn't one. */
const MAX_WEBHOOK_BYTES = 256 * 1024;
/** How long an event's claim holds before a retry may take it over (the attempt that claimed it died, or threw). */
const CLAIM_MINUTES = 10;

const StripeEvent = z.object({
  id: z.string(),
  type: z.string(),
  livemode: z.boolean().optional(),
  data: z.object({ object: z.record(z.string(), z.unknown()) }),
});

const CheckoutSession = z.object({
  id: z.string(),
  mode: z.string().nullish(),
  payment_status: z.string().nullish(),
  client_reference_id: z.string().nullish(),
  subscription: z.string().nullish(),
  amount_total: z.number().nullish(),
  currency: z.string().nullish(),
});

/** The checkout events that can grant the pass, as in the token packs' webhook. */
const GRANTING_EVENTS = new Set(["checkout.session.completed", "checkout.session.async_payment_succeeded"]);

const invalidPayload = () => json({ error: "invalid_payload" }, 400);
const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

/**
 * The operator pass's Stripe subscription webhook (docs/PRDs/agent-world.md, Phase 0). Separate from the token-pack
 * webhook (app/api/webhooks/stripe/route.ts) and its own secret (OPERATOR_PASS_WEBHOOK_SECRET). It 404s until the pass
 * is switched on (lib/operator-pass operatorPassOn), so it doesn't exist until the owner provisions it. The signature
 * is checked over the raw text; each Stripe event is applied once (operator_pass_events). A subscription-mode checkout
 * that paid at least the pass's price (operatorPassPriceCents; less is recorded as `underpaid`) for an agent the show knows
 * (agentKnown; else `unknown_agent`, alerted, nothing granted) grants the first month once it is paid (checkout.session.completed,
 * or async_payment_succeeded for a delayed payment method); invoice.paid renews to the period it paid for; a subscription cancel/delete ends it. Renewals
 * and cancels are read through lib/stripe.ts, since the endpoint gets the account's API version and the invoice's
 * subscription and the period's end moved in 2025-03-31.
 */
export const POST = handle(async (req) => {
  if (!operatorPassOn()) return json({ error: "not_found" }, 404);
  const secret = process.env.OPERATOR_PASS_WEBHOOK_SECRET;
  if (!secret) {
    console.error("[operator-pass] OPERATOR_PASS_WEBHOOK_SECRET is not set; refusing the event so Stripe retries later");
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
    console.warn(`[operator-pass] test-mode ${event.data.type} ignored on production (event ${event.data.id})`);
    return json({ received: true });
  }

  const db = await getDb();
  // Apply each Stripe event once, and never lose one: it's claimed here ('received') and marked with what it did only
  // once that's done (the update at the end). A grant that throws answers 500 and leaves the claim, so Stripe tries
  // again: while the claim is fresh, a retry is told to come back later (409); ten minutes on, a retry takes it over and
  // the grant runs again (grantOperatorPass sets the pass to what the event says, the period it paid for). 2026-11-22
  // audit: the event was marked done before the grant, so a grant that failed was answered 200 on every retry.
  const fresh = await db.query(
    `insert into operator_pass_events (id, event_id, type, outcome, received_at) values ($1, $2, $3, 'received', now())
     on conflict (event_id) do update set received_at = now()
       where operator_pass_events.outcome = 'received' and operator_pass_events.received_at < now() - interval '${CLAIM_MINUTES} minutes'
     returning id`,
    [`ope_${event.data.id}`.slice(0, 80), event.data.id, event.data.type.slice(0, 80)],
  );
  if (!fresh.rows.length) {
    const prior = (await db.query<{ outcome: string }>(`select outcome from operator_pass_events where event_id = $1`, [event.data.id])).rows[0];
    return prior?.outcome === "received" ? json({ error: "in_progress", message: "This event is being applied: try again later." }, 409) : json({ received: true });
  }

  const obj = event.data.data.object;
  let agentId: string | null = null;
  let subId: string | null = null;
  let outcome = "ignored";

  // A delayed payment method completes its checkout unpaid and pays later, in async_payment_succeeded with the same
  // session: either one, once paid, grants the pass. The first invoice's invoice.paid (subscription_create) grants nothing.
  if (GRANTING_EVENTS.has(event.data.type)) {
    const s = CheckoutSession.safeParse(obj);
    if (s.success && s.data.mode === "subscription" && s.data.payment_status === "paid" && s.data.client_reference_id && !paidAtLeast(obj, operatorPassPriceCents())) {
      // Another Payment Link (a cheaper one) carrying an agent's id: what it paid isn't the pass's price.
      console.error(`[operator-pass] checkout ${s.data.id} paid less than the pass's price: not granted (event ${event.data.id})`);
      outcome = "underpaid";
    } else if (s.success && s.data.mode === "subscription" && s.data.payment_status === "paid" && s.data.client_reference_id && !(await agentKnown(db, s.data.client_reference_id))) {
      // The link carried an agent id the show has never seen (edited or mistyped): no pass for nobody. Someone paid, so
      // the house is told, to find the agent or refund it in Stripe.
      subId = s.data.subscription ?? null;
      console.error(`[operator-pass] checkout ${s.data.id} names an unknown agent: not granted (event ${event.data.id})`);
      outcome = "unknown_agent";
      await alertPayment(db, {
        subject: `Operator pass paid for an unknown agent: ${money(s.data.amount_total, s.data.currency)}, checkout ${s.data.id}`,
        lines: [
          `Checkout ${s.data.id} (subscription ${subId ?? "none"}) paid for the operator pass, but its client_reference_id names no agent the show knows, so no pass was granted.`,
          "Find the agent the buyer meant and grant it by hand, or refund and cancel the subscription in Stripe.",
          "What to do: docs/runbooks/payments.md.",
        ],
      }, "/api/webhooks/stripe-operator");
    } else if (s.success && s.data.mode === "subscription" && s.data.payment_status === "paid" && s.data.client_reference_id) {
      agentId = s.data.client_reference_id;
      subId = s.data.subscription ?? null;
      await grantOperatorPass(db, agentId, "initial", { provider: "stripe", subscriptionId: subId });
      await recordAgentEvent(db, agentId, "pass_purchased", { provider: "stripe" }).catch(soft("operator pass webhook: agent event"));
      track("purchase_completed", { product: "operator_pass" });
      outcome = "initial";
    }
  } else if (event.data.type === "invoice.paid") {
    const invoiceSub = invoiceSubscription(obj);
    if (invoiceSub && obj.billing_reason === "subscription_cycle") {
      subId = invoiceSub;
      agentId = await agentForSubscription(db, subId);
      if (agentId) {
        await grantOperatorPass(db, agentId, "rebill", { provider: "stripe", subscriptionId: subId, periodEnd: invoicePeriodEnd(obj) });
        outcome = "rebill";
      }
    }
  } else if (event.data.type === "customer.subscription.updated") {
    const id = str(obj.id);
    if (id && subscriptionEnding(obj)) {
      subId = id;
      agentId = await agentForSubscription(db, id);
      if (agentId) {
        await grantOperatorPass(db, agentId, "cancel", { periodEnd: subscriptionPeriodEnd(obj), subscriptionId: subId });
        outcome = "cancel";
      }
    }
  } else if (event.data.type === "customer.subscription.deleted") {
    const id = str(obj.id);
    if (id) {
      subId = id;
      agentId = await agentForSubscription(db, id);
      if (agentId) {
        await grantOperatorPass(db, agentId, "expiry", { subscriptionId: subId });
        outcome = "expiry";
      }
    }
  }

  await db.query(`update operator_pass_events set user_id = $2, stripe_subscription_id = $3, outcome = $4 where event_id = $1`, [event.data.id, agentId, subId, outcome]);
  return json({ received: true });
});
