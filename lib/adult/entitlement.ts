/**
 * Who may use after dark (docs/after-dark.md #2; David, 2026-10-18: "the switch only turns on with an active
 * subscription, that's how I make money"). An admin always may. Anyone else needs a signed-in account with an active
 * subscription AND a passed age check (adult_entitlements: the processors' postbacks write the subscription, and
 * subscribing records the 18+ self-declaration; lib/adult/billing.ts). A cancelled subscription stays open until the
 * end of what was paid for; a lapsed one closes it again. Checked server-side on every action.
 *
 * A reviewer pass (provider 'reviewer', written by hand: docs/after-dark.md "Reviewer pass") is a payment processor's
 * compliance reviewer looking at the subscriber experience. It's an ordinary subscription with an end date, except that
 * it's open in every place like an admin (CCBill reviews from Arizona, which After Dark blocks) and counts as ours. It
 * carries no admin powers.
 *
 * A beta pass (provider 'beta', lib/adult/invites.ts) is an invited person's free month while billing isn't live (David,
 * 2026-10-31): the subscription's scenes and pictures on the house, video on them (lib/adult/pricing.ts clipPrice). It
 * follows the place rules like any subscriber.
 *
 * A taste (provider 'taste', lib/adult/taste.ts) is a free, self-started 48 hours of scenes only, once per person: no
 * pictures, video or voiced lines (lib/adult/place.ts), and a small step cap (lib/adult/usage.ts).
 *
 * Somebody who has said they're under 18, here or on the show, is out whatever they've paid for, an admin too, until an
 * admin has looked (lib/minor-flags.ts).
 */
import { isAdmin } from "../admins";
import type { Db } from "../db";
import { saidUnder18Sql } from "../minor-flags";
import { RENEWAL_GRACE_MS } from "../stripe";

export type Entitlement =
  | { ok: true; why: "admin" | "subscribed" | "reviewer" | "beta" | "taste" }
  | { ok: false; why: "signed_out" | "under_18" | "needs_subscription" | "needs_age_check" };

export async function canAfterDark(db: Db, auth: { userId: string; authenticated: boolean } | null, now: Date = new Date()): Promise<Entitlement> {
  if (!auth?.authenticated) return { ok: false, why: "signed_out" };
  const admin = await isAdmin(db, auth.userId);
  const e = (
    await db.query<{ under_18: boolean; subscription_status: string | null; period_end: string | Date | null; age_verified_at: string | Date | null; provider: string | null }>(
      `select ${saidUnder18Sql("me.id")} as under_18, subscription_status, period_end, age_verified_at, provider
         from (select $1::text as id) me left join adult_entitlements e on e.user_id = me.id`,
      [auth.userId],
    )
  ).rows[0];
  if (e.under_18) return { ok: false, why: "under_18" };
  if (admin) return { ok: true, why: "admin" };
  if (!e.subscription_status || !paidUp({ ...e, subscription_status: e.subscription_status }, now)) return { ok: false, why: "needs_subscription" };
  if (!e.age_verified_at) return { ok: false, why: "needs_age_check" };
  return { ok: true, why: e.provider === REVIEWER_PROVIDER ? "reviewer" : e.provider === BETA_PROVIDER ? "beta" : e.provider === TASTE_PROVIDER ? "taste" : "subscribed" };
}

/**
 * When this person's pass (a beta or reviewer pass, a free taste) ends: its period_end, null with none set. For the
 * account page to say (the 2026-11-22 audit: it said "open to you" with no end, though the beta pass ends).
 */
export async function passEnds(db: Db, userId: string): Promise<Date | null> {
  const { rows } = await db.query<{ period_end: string | Date | null }>(`select period_end from adult_entitlements where user_id = $1`, [userId]);
  return rows[0]?.period_end ? new Date(rows[0].period_end) : null;
}

/** The processors that bill a subscription each period (lib/adult/billing.ts): only theirs get a grace past the date. */
const BILLED_PROVIDERS = new Set(["ccbill", "segpay", "verotel"]);

/**
 * How long past its period_end a running subscription stays open: a processor's rebill can land after the paid-up
 * instant (Segpay's ends to the second, batch rebills and card retries come later), so a paying subscriber keeps access
 * for RENEWAL_GRACE_MS, the same grace the Stripe plans get. A pass (beta, reviewer, taste) or a comp ends on its date.
 */
export const renewalGraceMs = (provider: string | null | undefined): number => (provider && BILLED_PROVIDERS.has(provider) ? RENEWAL_GRACE_MS : 0);

/**
 * Whether an entitlement row is paid up at `now`: active (with no end, or before its end plus the renewal grace), or
 * cancelled with paid-up time left (lib/adult/billing.ts: cancelling stops the next charge, not this month; a
 * cancelled one ends on its date, no grace). A cancelled row with no period_end has nothing paid up, so it's closed.
 */
export function paidUp(e: { subscription_status: string; period_end: string | Date | null; provider: string | null }, now: Date = new Date()): boolean {
  const end = e.period_end ? new Date(e.period_end).getTime() : null;
  if (e.subscription_status === "active") return end === null || end + renewalGraceMs(e.provider) > now.getTime();
  return e.subscription_status === "cancelled" && end !== null && end > now.getTime();
}

/** The provider a reviewer pass is written with. */
export const REVIEWER_PROVIDER = "reviewer";

/** The provider an invited beta pass is written with. */
export const BETA_PROVIDER = "beta";

/** The provider a free taste is written with (lib/adult/taste.ts). */
export const TASTE_PROVIDER = "taste";

/** Whether this entitlement is open in every place: an admin, or a processor's reviewer. */
export const openEverywhere = (e: Entitlement): boolean => e.ok && (e.why === "admin" || e.why === "reviewer");
