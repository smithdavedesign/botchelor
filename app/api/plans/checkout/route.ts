import { z } from "zod";
import { signedAnonymousId } from "@/lib/account-claim";
import { track } from "@/lib/analytics";
import { sessionsSignable } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { GUEST_REFUSED, guestCheckoutOn, guestRefusal, SESSION_STARTED } from "@/lib/guest-checkout";
import { handle, json, parseBody, readJson, session } from "@/lib/http";
import { clientMsg } from "@/lib/i18n/translate";
import { visitorKey } from "@/lib/limits";
import { inStoreApp, NOT_SOLD_IN_APP } from "@/lib/store-app";
import { PLAN_IDS, PLAN_TERMS, planState, startPlanCheckout } from "@/lib/paid-plans";
import { PAYMENT_HELD, paymentsHeld } from "@/lib/payment-disputes";
import { passedAgeGate } from "../../step-in/access";

const CheckoutInput = z.object({
  plan: z.enum(PLAN_IDS, "Pick a plan."),
  // Monthly unless they picked the year (lib/paid-plans.ts PlanSpec.year).
  term: z.enum(PLAN_TERMS).default("month"),
  attest: z.literal(true, "Confirm you are 18 or older."),
  // The auto-renewal terms, agreed to before paying (California's auto-renewal law): the price, monthly until cancelled.
  renews: z.literal(true, "Confirm you understand the plan renews automatically until you cancel."),
});

/**
 * Starts buying a plan (lib/paid-plans.ts): a random checkout id and the owner's Stripe Payment Link carrying it. No Stripe
 * API call, so nothing here can fail halfway; the plan starts only when the signed webhook (app/api/webhooks/stripe-plans)
 * says it was paid. No account is needed (lib/guest-checkout.ts): a visitor's plan is on the signed session this request
 * carried, as a pack is, and works in that browser until they make an account there. With GUEST_CHECKOUT=0, as before:
 * 401 account_required. Somebody whose plan is running is told so and sent nowhere: a second subscription would bill
 * beside the first.
 */
export const POST = handle(async (req) => {
  const sess = session(req);
  if (inStoreApp(req.headers)) return json(NOT_SOLD_IN_APP, 403, sess);
  const input = parseBody(CheckoutInput, await readJson(req), "invalid_request");
  const guest = !sess.authenticated;

  if (guest && !(sessionsSignable() && guestCheckoutOn())) {
    return json({ error: "account_required", message: "Sign in or create an account first, so your plan follows you to any device. Nothing was charged.", signin: "/account?next=%2Fcompanion%2Fplan" }, 401, sess);
  }

  // A visitor's plan lives on the id in their cookie: no checkout for an id this browser hasn't shown it keeps.
  if (guest && signedAnonymousId(req) !== sess.userId) return json(SESSION_STARTED, 409, sess);

  if (!passedAgeGate(req)) return json({ error: "age_gate", message: "Botchelor is 18+. Confirm your age first." }, 403, sess);

  const db = await getDb();
  const refused = guest ? await guestRefusal(db, sess.userId, visitorKey(req.headers)) : null;

  if (refused) {
    const { status, ...body } = GUEST_REFUSED[refused];

    return json(body, status, sess);
  }

  // A dispute open on one of their payments: new purchases wait until Stripe closes it (lib/payment-disputes.ts).
  if (await paymentsHeld(db, sess.userId)) return json(PAYMENT_HELD, 403, sess);

  if ((await planState(db, sess.userId, input.plan)).active) {
    return json({ error: "already_subscribed", message: clientMsg("You already have this plan, and it's running. Nothing was charged.") }, 409, sess);
  }

  const url = await startPlanCheckout(db, sess.userId, input.plan, process.env, input.term);
  // 409, not 503: App Platform and Cloudflare swap a 503 for a bare 504, so these words never arrived (docs/hosting.md).
  if (!url) return json({ error: "payments_unavailable", message: "The plan isn't on sale right now. Nothing was charged." }, 409, sess);

  if (guest) track("guest_checkout_started", { sku: `${input.plan}_plan` });

  return json(guest ? { url, guest: true } : { url }, 200, sess);
});
