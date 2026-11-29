/**
 * Tells the house about a payment that needs a decision by hand: a dispute Stripe opened or closed, a partial refund, a
 * refund with no order, a pass paid for an agent we don't know (docs/runbooks/payments.md). The same people and the
 * same paths as a content report's alert (lib/content-reports.ts): an email to every admin with a confirmed address and
 * the contact address (`payment_alert`, one of the house's alert kinds, so it has the alerts' reserve beside the daily
 * cap), a line to REPORT_ALERT_WEBHOOK when it's set, and a server_errors row when neither reached anyone, which
 * GET /api/health counts. The webhook line is the subject alone: ids and amounts, never a person's name or address.
 */
import { postHouseAlert, reportRecipients } from "./content-reports";
import type { Db } from "./db";
import { sendAccountEmail } from "./email";
import { recordServerError } from "./errors";

type Env = Record<string, string | undefined>;

export const PAYMENT_ALERT_EMAIL = "payment_alert";

export type PaymentAlert = { subject: string; lines: string[] };

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Sends one payment alert; never throws (a webhook answers Stripe whatever happens here). */
export async function alertPayment(db: Db, alert: PaymentAlert, route: string, env: Env = process.env, doFetch: typeof fetch = fetch): Promise<{ emailed: number; posted: boolean }> {
  const subject = alert.subject.slice(0, 140);
  let emailed = 0;
  try {
    const text = alert.lines.join("\n");
    const html = `<div style="font-family:system-ui,sans-serif;max-width:560px">${alert.lines.map((l) => `<p style="margin:0 0 10px">${esc(l)}</p>`).join("")}</div>`;
    for (const { userId, email } of await reportRecipients(db, env)) {
      if ((await sendAccountEmail(db, userId, PAYMENT_ALERT_EMAIL, email, { subject, text, html }, env)) === "sent") emailed++;
    }
  } catch (err) {
    console.error(`[payments] alert email failed: ${err instanceof Error ? err.message : "unknown"}`);
  }
  const posted = await postHouseAlert(subject, env, doFetch);
  if (!emailed && !posted) await recordServerError("payment_alert", route, `${subject} reached nobody: no email sent, no webhook`, db);
  return { emailed, posted };
}

/** Cents as dollars for an alert ("$4.00"; another currency is named). */
export function money(cents: number | null | undefined, currency: string | null | undefined): string {
  if (typeof cents !== "number") return "an unknown amount";
  const cur = (currency ?? "usd").toLowerCase();
  return cur === "usd" ? `$${(cents / 100).toFixed(2)}` : `${(cents / 100).toFixed(2)} ${cur.toUpperCase()}`;
}
