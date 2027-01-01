/**
 * The confirmation for a pack of dates bought with no account (lib/guest-checkout.ts), sent once to the address the
 * buyer gave Stripe. It says the one thing the buyer has to know: the dates are in the browser they pressed Buy in,
 * and an account made there keeps them. The Companion Plan's confirmation says the same for a plan (lib/paid-plans.ts).
 *
 * The address comes off Stripe's event and is used for this one email: we never store it (email_sends holds the
 * buyer's id and the kind, as for every email; the email provider has its own record of the message). Somebody with an account gets nothing from here: their dates follow
 * them already.
 */
import type { Db } from "./db";
import { addressOffSql, looksLikeEmail, sendAccountEmail, type AccountEmailResult } from "./email";
import { isUnkeptBuyer } from "./guest-checkout";
import { contactEmail } from "./legal-entity";
import { money } from "./payment-alerts";
import { siteUrl } from "./site";
import { escapeHtml as esc } from "./text";

type Env = Record<string, string | undefined>;

/** What the confirmation is logged as (email_sends.kind). */
export const PACK_CONFIRMATION = "pack_confirmation";

/** Why no confirmation went, when none did. */
export type PackConfirmation = AccountEmailResult | "no_address" | "no_pack" | "has_account" | "address_off";

/** The words: what was bought, where it is, how to keep it, and what to do when the browser is gone. */
export function packEmail(o: { dates: number; price: string | null; base: string }) {
  const account = `${o.base}/account`;

  const lines = [
    `Thanks. This confirms ${o.dates} more ${o.dates === 1 ? "date" : "dates"} on Botchelor${o.price ? `, for ${o.price}` : ""}. Stripe handled the payment.`,
    `You bought them without an account, so they are in the browser you pressed Buy in, and they work there now. Make an account there (${account}) and they follow you to any device you sign in on; until then, clearing that browser's cookies loses them.`,
    `If that happens, reply to this email with your Stripe receipt and we'll add them back. The terms: ${o.base}/terms#buy`,
    "If you didn't expect this email, reply and we'll look into it.",
  ];

  const html =
    `<div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:520px;margin:0 auto;color:#241022">` +
    `<p style="font-size:20px;font-weight:700;color:#c82f60;margin:0 0 16px">Botchelor</p>` +
    lines.map((l) => `<p style="margin:0 0 14px">${esc(l)}</p>`).join("") +
    `<p style="margin:0 0 14px"><a href="${esc(account)}" style="color:#b52c59;font-weight:600">Make an account</a></p></div>`;

  return { subject: "Your dates on Botchelor", text: `${lines.join("\n\n")}\n`, html };
}

/**
 * Sends the confirmation for the pack this Stripe session paid for, when its buyer has no account. Called by the
 * webhook once, on the delivery that granted the order, so a repeat delivery sends nothing. Never to an address whose
 * owner turned our email off.
 */
export async function confirmGuestPack(db: Db, paid: { sessionId: string; email: string | null | undefined; amountTotal: number | null; currency: string | null }, env: Env = process.env): Promise<PackConfirmation> {
  const to = (paid.email ?? "").trim().toLowerCase();

  if (!looksLikeEmail(to)) return "no_address";

  const order = (
    await db.query<{ user_id: string; episodes: number | null; off: boolean }>(
      `select o.user_id, o.episodes, ${addressOffSql("$2")} as off
         from orders o
        where o.stripe_session_id = $1 and o.status = 'paid' and o.kind = 'episode_pack'`,
      [paid.sessionId, to],
    )
  ).rows[0];

  if (!order || !order.episodes) return "no_pack";

  if (!(await isUnkeptBuyer(db, order.user_id))) return "has_account";

  if (order.off) return "address_off";

  const message = packEmail({ dates: order.episodes, price: paid.amountTotal === null ? null : money(paid.amountTotal, paid.currency), base: siteUrl(env) });

  // The email says "reply to this email": a reply goes to the support address, not to the sender's, which nobody reads.
  return sendAccountEmail(db, order.user_id, PACK_CONFIRMATION, to, { ...message, replyTo: contactEmail(env) }, env);
}
