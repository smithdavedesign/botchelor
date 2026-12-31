import { signedAnonymousId } from "@/lib/account-claim";
import { getDb } from "@/lib/db";
import { handle, json, session } from "@/lib/http";
import { PLAN_IDS, PLANS, planLink, planPrice, planState, portalLink } from "@/lib/paid-plans";

/** Your plans (lib/paid-plans.ts): each one's price, whether it's on sale, and where yours stands. */
export const GET = handle(async (req) => {
  const sess = session(req);
  // An account's, or a visitor's who subscribed with no account (lib/guest-checkout.ts): only on a signed session, never
  // a bare id somebody typed.
  const mine = sess.authenticated || signedAnonymousId(req) === sess.userId;
  const db = await getDb();
  const plans = await Promise.all(
    PLAN_IDS.map(async (id) => {
      const state = mine ? await planState(db, sess.userId, id) : { status: "none" as const, active: false, period_end: null };
      return { plan: id, name: PLANS[id].name, price: planPrice(id), on_sale: planLink(id) !== null, status: state.status, active: state.active, period_end: state.period_end, manage: state.status === "none" ? null : portalLink() };
    }),
  );
  return json({ plans }, 200, sess);
});
