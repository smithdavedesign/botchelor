import { z } from "zod";
import { signedAnonymousId } from "@/lib/account-claim";
import { track } from "@/lib/analytics";
import { sessionsSignable } from "@/lib/auth";
import { catalogItem, PACK_SKUS } from "@/lib/catalog";
import { getDb } from "@/lib/db";
import { guestCheckoutOn, guestRefusal, type GuestRefusal } from "@/lib/guest-checkout";
import { handle, json, parseBody, readJson, session } from "@/lib/http";
import { clientMsg } from "@/lib/i18n/translate";
import { visitorKey } from "@/lib/limits";
import { inStoreApp, NOT_SOLD_IN_APP } from "@/lib/store-app";
import { PAYMENT_HELD, paymentsHeld } from "@/lib/payment-disputes";
import { createPendingOrder } from "@/lib/payments";
import { paymentLinkFromEnv, paymentLinkUrl } from "@/lib/stripe";

// Only the packs the Payment Links sell are accepted: the list price comes from the catalog, and no SKU sells points.
const CheckoutInput = z.object({
  sku: z.enum(PACK_SKUS, "Pick an item from the shop."),
  attest: z.literal(true, "Confirm you are 18 or older."),
});

/**
 * Starts buying an episode pack: a pending order, and the owner's Stripe Payment Link for that pack carrying the
 * order's random id. No Stripe API call is made, so nothing here can fail halfway. The pack is granted
 * only by the signed webhook (app/api/webhooks/stripe), never here. Packs stack, so there is no 409.
 *
 * Each pack has its own link (lib/stripe.ts paymentLinkFromEnv): a pack whose link isn't set answers 503 for that
 * pack alone, and the shop doesn't show its tile (lib/catalog.ts onSale).
 *
 * No account is needed (lib/guest-checkout.ts, 2026-12-31; before that every Buy asked for one). A visitor's order
 * hangs off their anonymous id, so it is made only for a signed session this request carried: a browser that sent none
 * is given one and asked to press again (409 session_started), and one that still sends none isn't keeping cookies, so
 * nothing it bought could stay with it. With GUEST_CHECKOUT=0, as before: 401 account_required.
 */
const GUEST_REFUSED: Record<GuestRefusal, { status: number; error: string; message: string }> = {
  agent: { status: 403, error: "account_required", message: clientMsg("Sign in or create an account to buy. Nothing was charged.") },
  has_account: { status: 401, error: "account_required", message: clientMsg("Sign in or create an account to buy. Nothing was charged.") },
  under_18: { status: 403, error: "adults_only", message: clientMsg("Botchelor is 18+. Nothing was charged.") },
  too_many: { status: 429, error: "rate_limited", message: clientMsg("Too many checkouts from here. Nothing was charged. Try again in an hour.") },
};

export const POST = handle(async (req) => {
  const sess = session(req);
  if (inStoreApp(req.headers)) return json(NOT_SOLD_IN_APP, 403, sess);
  const input = parseBody(CheckoutInput, await readJson(req), "invalid_request");
  const item = catalogItem(input.sku)!;

  const link = paymentLinkFromEnv(process.env, item.sku);
  if (!link) {
    return json(
      { error: "payments_unavailable", message: `"${item.name}" isn't on sale yet. Nothing was charged.` },
      503,
      sess,
    );
  }

  const guest = sessionsSignable() && !sess.authenticated;

  if (guest && !guestCheckoutOn()) {
    return json(
      {
        error: "account_required",
        message: clientMsg("Sign in or create an account to buy, so your tokens follow you to any device. Nothing was charged."),
        signin: "/account?next=%2Fshop",
      },
      401,
      sess,
    );
  }

  // A visitor's purchase lives on the id in their cookie: no order for an id this browser hasn't shown it keeps.
  if (guest && signedAnonymousId(req) !== sess.userId) {
    return json({ error: "session_started", message: clientMsg("This browser isn't keeping cookies, so a purchase couldn't stay with it. Nothing was charged.") }, 409, sess);
  }

  const db = await getDb();
  const refused = guest ? await guestRefusal(db, sess.userId, visitorKey(req.headers)) : null;

  if (refused) {
    const { status, ...body } = GUEST_REFUSED[refused];

    return json(body, status, sess);
  }

  // A dispute open on one of their payments: new purchases wait until Stripe closes it (lib/payment-disputes.ts).
  if (await paymentsHeld(db, sess.userId)) return json(PAYMENT_HELD, 403, sess);
  const orderId = await createPendingOrder(db, sess.userId, item);

  if (guest) track("guest_checkout_started", { sku: item.sku });

  const url = paymentLinkUrl(link, orderId);

  // `guest` only for a visitor's order, for the page's count of checkouts with no account (app/conversion.ts).
  return json(guest ? { url, guest: true } : { url }, 200, sess);
});
