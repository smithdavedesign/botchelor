/**
 * Buying with no account (docs/accounts-and-byok.md, "Buying without an account").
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
 * The Companion Plan too (app/api/plans/checkout): a visitor's messages have no limit at once in the browser that
 * paid. Voice notes, pictures, calls and the other things that ask for an account still do, and say so.
 */
import { AGENT_SQL, CREDENTIAL_SQL } from "./account-claim";
import type { Db } from "./db";
import { clientMsg } from "./i18n/translate";
import { saidUnder18Sql } from "./minor-flags";
import { checkRateLimitDb } from "./rate-limit";

type Env = Record<string, string | undefined>;

/** GUEST_CHECKOUT: on unless "0". Off: Buy asks for an account first, as it did (401 account_required). */
export const guestCheckoutOn = (env: Env = process.env): boolean => env.GUEST_CHECKOUT !== "0";

/**
 * SQL: whether `id` (a SQL expression) is a buyer's id with no way to sign in: it has a paid order or a plan, and no account. Kept, it
 * stops being one: the account is the proof from then on. A Buy that was pressed and not paid doesn't count: holding a
 * link for somebody who only looked at Stripe's page would tell them they bought something, and keep them out of their
 * own chat on another device.
 */
export const unkeptBuyerSql = (id: string): string =>
  `((exists (select 1 from orders o where o.user_id = ${id} and o.status = 'paid') or exists (select 1 from plan_entitlements p where p.user_id = ${id}))
    and not ${CREDENTIAL_SQL(id)})`;

/** Whether this id paid for something and has no account. */
export async function isUnkeptBuyer(db: Db, id: string): Promise<boolean> {
  const { rows } = await db.query<{ buyer: boolean }>(`select ${unkeptBuyerSql("$1")} as buyer`, [id]);

  return rows[0]?.buyer === true;
}


export type GuestRefusal = "agent" | "has_account" | "under_18" | "too_many";

/** What each refusal answers with (app/api/checkout, app/api/plans/checkout). */
export const GUEST_REFUSED: Record<GuestRefusal, { status: number; error: string; message: string }> = {
  agent: { status: 403, error: "account_required", message: clientMsg("Sign in or create an account to buy. Nothing was charged.") },
  has_account: { status: 401, error: "account_required", message: clientMsg("Sign in or create an account to buy. Nothing was charged.") },
  under_18: { status: 403, error: "adults_only", message: clientMsg("Botchelor is 18+. Nothing was charged.") },
  too_many: { status: 429, error: "rate_limited", message: clientMsg("Too many checkouts from here. Nothing was charged. Try again in an hour.") },
};

/** A browser that sent no session was just given one (the answer's cookie): the same press again carries it. */
export const SESSION_STARTED = {
  error: "session_started",
  message: clientMsg("This browser isn't keeping cookies, so a purchase couldn't stay with it. Nothing was charged."),
} as const;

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

/**
 * What a visitor with no account holds that a lost cookie would lose: their paid dates, how many films of dates
 * (lib/bought-films.ts), and whether they have a plan (running or not: the row is what Stripe's renewals find). Null
 * with nothing paid.
 */
export async function boughtAsGuest(db: Db, id: string): Promise<{ dates: number; films: number; plan: boolean } | null> {
  const { rows } = await db.query<{ dates: number; films: number; plan: boolean; account: boolean }>(
    `select (select coalesce(sum(o.episodes), 0)::int from orders o where o.user_id = $1 and o.status = 'paid' and o.kind = 'episode_pack') as dates,
            (select count(*)::int from orders o where o.user_id = $1 and o.status = 'paid' and o.kind = 'episode_film') as films,
            exists (select 1 from plan_entitlements p where p.user_id = $1) as plan,
            ${CREDENTIAL_SQL("$1")} as account`,
    [id],
  );

  const r = rows[0];

  return r && !r.account && (r.dates > 0 || r.films > 0 || r.plan) ? { dates: r.dates, films: r.films, plan: r.plan } : null;
}
