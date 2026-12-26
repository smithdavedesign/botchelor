import { z } from "zod";
import { getDb } from "@/lib/db";
import { handle, json, parseBody, readJson, session } from "@/lib/http";
import { inStoreApp, NOT_SOLD_IN_APP } from "@/lib/store-app";
import { PLAN_IDS, PLAN_TERMS, startPlanCheckout } from "@/lib/paid-plans";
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
 * says it was paid. Needs an account: a plan follows the person to any device, never a cookie.
 */
export const POST = handle(async (req) => {
  const sess = session(req);
  if (inStoreApp(req.headers)) return json(NOT_SOLD_IN_APP, 403, sess);
  const input = parseBody(CheckoutInput, await readJson(req), "invalid_request");
  if (!sess.authenticated) {
    return json({ error: "account_required", message: "Sign in or create an account first, so your plan follows you to any device. Nothing was charged.", signin: "/account?next=%2Fcompanion%2Fplan" }, 401, sess);
  }
  if (!passedAgeGate(req)) return json({ error: "age_gate", message: "Botchelor is 18+. Confirm your age first." }, 403, sess);
  const db = await getDb();
  // A dispute open on one of their payments: new purchases wait until Stripe closes it (lib/payment-disputes.ts).
  if (await paymentsHeld(db, sess.userId)) return json(PAYMENT_HELD, 403, sess);
  const url = await startPlanCheckout(db, sess.userId, input.plan, process.env, input.term);
  // 409, not 503: App Platform and Cloudflare swap a 503 for a bare 504, so these words never arrived (docs/hosting.md).
  if (!url) return json({ error: "payments_unavailable", message: "The plan isn't on sale right now. Nothing was charged." }, 409, sess);
  return json({ url }, 200, sess);
});
