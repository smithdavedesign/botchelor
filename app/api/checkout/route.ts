import { z } from "zod";
import { signedAnonymousId } from "@/lib/account-claim";
import { track } from "@/lib/analytics";
import { sessionsSignable } from "@/lib/auth";
import { filmOffer, filmOrder, filmsOnSale } from "@/lib/bought-films";
import { catalogItem, EPISODE_FILM, PACK_SKUS } from "@/lib/catalog";
import { getDb } from "@/lib/db";
import { GUEST_REFUSED, guestCheckoutOn, guestRefusal, SESSION_STARTED } from "@/lib/guest-checkout";
import { handle, json, parseBody, readJson, session } from "@/lib/http";
import { clientMsg } from "@/lib/i18n/translate";
import { visitorKey } from "@/lib/limits";
import { inStoreApp, NOT_SOLD_IN_APP } from "@/lib/store-app";
import { PAYMENT_HELD, paymentsHeld } from "@/lib/payment-disputes";
import { createPendingOrder } from "@/lib/payments";
import { paymentLinkFromEnv, paymentLinkUrl } from "@/lib/stripe";

// Only what the Payment Links sell is accepted, the packs and the film of a date: the list price comes from the catalog,
// and no SKU sells points. `episode_id`: which date the film is of.
const CheckoutInput = z.object({
  sku: z.enum([...PACK_SKUS, EPISODE_FILM.sku], "Pick an item from the shop."),
  episode_id: z.string().regex(/^[\w-]{1,64}$/, "Pick a date.").optional(),
  attest: z.literal(true, "Confirm you are 18 or older."),
});

/**
 * Starts buying an episode pack, or the film of one date (lib/bought-films.ts): a pending order, and the owner's Stripe
 * Payment Link for that item carrying the order's random id. No Stripe API call is made, so nothing here can fail halfway. The pack is granted
 * only by the signed webhook (app/api/webhooks/stripe), never here. Packs stack, so there is no 409 for one. A film is
 * owned once: 409 already_yours for a date whose film this person has, 409 not_for_sale for one that can't be bought.
 *
 * Each pack has its own link (lib/stripe.ts paymentLinkFromEnv): a pack whose link isn't set answers 503 for that
 * pack alone, and the shop doesn't show its tile (lib/catalog.ts onSale).
 *
 * No account is needed (lib/guest-checkout.ts, 2026-12-31; before that every Buy asked for one). A visitor's order
 * hangs off their anonymous id, so it is made only for a signed session this request carried: a browser that sent none
 * is given one and asked to press again (409 session_started), and one that still sends none isn't keeping cookies, so
 * nothing it bought could stay with it. With GUEST_CHECKOUT=0, as before: 401 account_required.
 */
export const POST = handle(async (req) => {
  const sess = session(req);
  if (inStoreApp(req.headers)) return json(NOT_SOLD_IN_APP, 403, sess);
  const input = parseBody(CheckoutInput, await readJson(req), "invalid_request");
  const item = catalogItem(input.sku)!;

  const filmOf = item.sku === EPISODE_FILM.sku;

  if (filmOf && !input.episode_id) return json({ error: "invalid_request", message: clientMsg("Pick a date.") }, 422, sess);

  const link = paymentLinkFromEnv(process.env, item.sku);
  if (!link || (filmOf && !filmsOnSale())) {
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
    return json(SESSION_STARTED, 409, sess);
  }

  const db = await getDb();
  const refused = guest ? await guestRefusal(db, sess.userId, visitorKey(req.headers)) : null;

  if (refused) {
    const { status, ...body } = GUEST_REFUSED[refused];

    return json(body, status, sess);
  }

  // A dispute open on one of their payments: new purchases wait until Stripe closes it (lib/payment-disputes.ts).
  if (await paymentsHeld(db, sess.userId)) return json(PAYMENT_HELD, 403, sess);

  if (filmOf) {
    const offer = await filmOffer(db, input.episode_id!, sess.userId);

    if (offer.owned) return json({ error: "already_yours", message: clientMsg("You already have this film. Nothing was charged."), href: "/films" }, 409, sess);
    if (!offer.for_sale) return json({ error: "not_for_sale", message: clientMsg("This date can't be bought as a film. Nothing was charged.") }, 409, sess);
  }

  const orderId = filmOf ? await filmOrder(db, sess.userId, input.episode_id!) : await createPendingOrder(db, sess.userId, item);

  if (guest) track("guest_checkout_started", { sku: item.sku });

  const url = paymentLinkUrl(link, orderId);

  // `guest` only for a visitor's order, for the page's count of checkouts with no account (app/conversion.ts).
  return json(guest ? { url, guest: true } : { url }, 200, sess);
});
