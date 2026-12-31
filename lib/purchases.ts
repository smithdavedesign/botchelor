/**
 * What somebody bought with no account follows them into the account they sign in to (lib/guest-checkout.ts).
 *
 * A claim never moves money (lib/person-columns.ts): it's a card somebody may decline, half an hour long, and only for
 * an id that made a character. A purchase can't wait on that. So when a browser that holds a buyer's anonymous id signs
 * in to an account that already exists, with that account's password or with Google, the orders, the date grants and the
 * count of pack dates used move to the account in the same moment, in one batch. Nothing else moves here.
 *
 * Only at those two sign-ins: the person has just proved the account is theirs, in the browser that paid. A link from an
 * email or a password reset moves nothing (lib/link-sign-in.ts asks them to keep the purchase first): whoever sent
 * somebody a link to their own account would otherwise be sent that somebody's purchase.
 */
import { AGENT_SQL, CREDENTIAL_SQL, signedAnonymousId } from "./account-claim";
import { track } from "./analytics";
import type { Db } from "./db";
import { alertPayment } from "./payment-alerts";

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const NOT_NOW = "purchases: not now";

/**
 * Moves what `from` (an anonymous id) bought into `to` (an account), all or nothing; how many orders moved. Zero when
 * there was nothing, or when `from` has a sign-in of its own, is an agent's id, or `to` is no account: then nothing is
 * touched. Run twice, the second finds nothing. A pending order moves too, so a payment that lands later is the account's.
 */
export async function bringPurchases(db: Db, from: string, to: string): Promise<number> {
  if (from === to || !ID.test(from) || !ID.test(to)) return 0;
  const f = `'${from}'`;
  const t = `'${to}'`;
  const { rows } = await db.query<{ n: number }>(`select count(*)::int as n from orders where user_id = $1`, [from]);
  const orders = rows[0]?.n ?? 0;

  if (!orders) return 0;

  try {
    await db.exec(
      [
        `do $$ begin
           if ${CREDENTIAL_SQL(f)} or ${AGENT_SQL(f)} or not ${CREDENTIAL_SQL(t)} then raise exception '${NOT_NOW}'; end if;
         end $$`,
        `update orders set user_id = ${t} where user_id = ${f}`,
        `update token_grants set user_id = ${t} where user_id = ${f}`,
        `insert into pack_episode_usage (user_id, used) select ${t}, used from pack_episode_usage where user_id = ${f}
           on conflict (user_id) do update set used = pack_episode_usage.used + excluded.used`,
        `delete from pack_episode_usage where user_id = ${f}`,
      ].join(";\n"),
    );
  } catch (err) {
    if (err instanceof Error && err.message.includes(NOT_NOW)) return 0;
    throw err;
  }

  return orders;
}

/**
 * At a sign-in with a password or Google: what this browser bought as a visitor goes into the account it has just
 * signed in to. Never throws: a sign-in must not fail on this. A move that fails leaves the purchase where it was, under
 * an id this browser no longer holds, so the house is told (lib/payment-alerts.ts) and puts it right by hand
 * (docs/runbooks/payments.md).
 */
export async function bringAtSignIn(db: Db, req: Request, accountId: string): Promise<number> {
  const from = signedAnonymousId(req);

  if (!from || from === accountId) return 0;

  try {
    const moved = await bringPurchases(db, from, accountId);

    if (moved) track("purchases_brought", { orders: moved });

    return moved;
  } catch (err) {
    await alertPayment(
      db,
      {
        subject: `A purchase didn't follow its buyer's sign-in`,
        lines: [
          `Somebody who bought without an account signed in, and moving their orders into the account failed: ${err instanceof Error ? err.message.slice(0, 200) : "error"}.`,
          `From id ${from} to account ${accountId}. The orders are still under the first id, which no browser holds now.`,
          `Move them by hand: docs/runbooks/payments.md, "A purchase left behind".`,
        ],
      },
      "/api/auth",
    );

    return 0;
  }
}
