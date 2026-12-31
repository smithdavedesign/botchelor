/**
 * Buying a date pack with no account (docs/accounts-and-byok.md, "Buying without an account").
 *
 * Until 2026-12-31 every Buy asked for an account first (#119, 2026-10-16: "bought tokens hang off the buyer's id, and
 * an anonymous id is a cookie in one browser"). In the 60 days before, two people pressed Buy and both left at that
 * sheet within seconds. David, 2026-12-29: "Agree to" checkout for guests. So a visitor with a signed session may pay
 * now: the order hangs off their anonymous id, the dates work at once in the browser that paid, and they keep them by
 * making that id an account there (Google, a handle, or their chat's own link pressed in that browser), or by signing
 * in to an account they already have, which takes the purchase with it (lib/purchases.ts).
 *
 * What keeps a paid id from changing hands, since its one proof is a cookie:
 *  - an emailed link made for it acts only in the browser that holds it (lib/link-sign-in.ts): a mailbox alone, which
 *    may be a mistyped address's, never opens a buyer's id;
 *  - a link or a password reset for another account doesn't take this browser away from what it bought: it asks them
 *    to keep it first, so nothing is left behind on an id no browser holds;
 *  - purchases move only at a sign-in with a password or Google, in the browser that paid.
 * A cookie lost before any of that is put right by hand from the Stripe receipt, as the terms say.
 *
 * Packs only: a plan still needs an account (app/api/plans/checkout).
 */
import { AGENT_SQL, CREDENTIAL_SQL } from "./account-claim";
import type { Db } from "./db";
import { saidUnder18Sql } from "./minor-flags";
import { checkRateLimitDb } from "./rate-limit";

type Env = Record<string, string | undefined>;

/** GUEST_CHECKOUT: on unless "0". Off: Buy asks for an account first, as it did (401 account_required). */
export const guestCheckoutOn = (env: Env = process.env): boolean => env.GUEST_CHECKOUT !== "0";

/**
 * SQL: whether `id` (a SQL expression) is a buyer's id with no way to sign in: it has a paid order and no account. Kept, it
 * stops being one: the account is the proof from then on. A Buy that was pressed and not paid doesn't count: holding a
 * link for somebody who only looked at Stripe's page would tell them they bought something, and keep them out of their
 * own chat on another device.
 */
export const unkeptBuyerSql = (id: string): string => `(exists (select 1 from orders o where o.user_id = ${id} and o.status = 'paid') and not ${CREDENTIAL_SQL(id)})`;

/** Whether this id paid for something and has no account. */
export async function isUnkeptBuyer(db: Db, id: string): Promise<boolean> {
  const { rows } = await db.query<{ buyer: boolean }>(`select ${unkeptBuyerSql("$1")} as buyer`, [id]);

  return rows[0]?.buyer === true;
}

export type GuestRefusal = "agent" | "has_account" | "under_18" | "too_many";

/**
 * Why a visitor with no account may not start a checkout, or null: an agent's id (a bearer token, never a buyer), an id
 * that is an account's by now, one that said it's under 18, or more than a handful of tries from one connection in an hour (`connection`: lib/limits.ts
 * visitorKey; none, when it can't be told, shares one bucket).
 */
export async function guestRefusal(db: Db, id: string, connection: string | null): Promise<GuestRefusal | null> {
  const { rows } = await db.query<{ agent: boolean; account: boolean; minor: boolean }>(
    `select ${AGENT_SQL("$1")} as agent, ${CREDENTIAL_SQL("$1")} as account, ${saidUnder18Sql("$1::text")} as minor`,
    [id],
  );

  if (rows[0]?.agent) return "agent";

  // A visitor's session whose id has become an account since (a link pressed elsewhere): for up to a minute another
  // server still takes the old cookie (lib/session-versions.ts). The account buys signed in.
  if (rows[0]?.account) return "has_account";

  if (rows[0]?.minor) return "under_18";

  return (await checkRateLimitDb(db, connection ?? "unknown", "guest_checkout")).ok ? null : "too_many";
}

/** What a visitor with no account holds that a lost cookie would lose: their paid dates. Null with nothing paid. */
export async function boughtAsGuest(db: Db, id: string): Promise<{ dates: number } | null> {
  const { rows } = await db.query<{ dates: number }>(
    `select coalesce(sum(o.episodes), 0)::int as dates from orders o
      where o.user_id = $1 and o.status = 'paid' and o.kind = 'episode_pack' and not ${CREDENTIAL_SQL("$1")}`,
    [id],
  );

  const dates = rows[0]?.dates ?? 0;

  return dates > 0 ? { dates } : null;
}
