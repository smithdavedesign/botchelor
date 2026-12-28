/**
 * Someone who says they're under 18 (the privacy notice's Children section: "If we learn an account or an agent belongs
 * to someone under 18, we delete it and its data"). Said once, in a companion chat, on the site or over MCP, on
 * /import's short form, on a date they step into or in an After Dark scene (lib/age-ask.ts), it closes all of them to that id
 * (closeForMinor, then declaredMinor at each door): nothing more they say is kept, and the id waits in minor_flags for
 * an admin on /admin/reports. Confirm deletes the account and all its data (lib/account.ts deleteAccount), once any
 * plan that still renews has been cancelled (docs/runbooks/takedown.md); Clear lifts the flag (a mistake, a joke about
 * someone else, a count read as an age) and everything opens again as it was. Nothing is deleted without an admin: a
 * line in a chat is not proof of age.
 */
import { currentAddress } from "./call-address";
import type { Db } from "./db";
import { clientMsg } from "./i18n/translate";
import { overLimit } from "./limits";
import { soft } from "./soft";

export type MinorFlagSurface = "companion" | "mcp_companion" | "step_in" | "after_dark" | "bring";

/** Where it was said, as the alert and /admin/reports put it. */
const SAID_IN: Record<MinorFlagSurface, string> = {
  companion: "a companion chat",
  mcp_companion: "an agent's companion chat",
  step_in: "a date they stepped into",
  after_dark: "an After Dark scene",
  bring: "what they wrote to bring a character from another app",
};

/** What they're told, there and at every door it closes. */
export const UNDER_18_MESSAGE = clientMsg(
  "You told us you're under 18, and Botchelor is for adults, so your chats and dates here are closed. That message wasn't kept. Someone here looks at every one of these: if we misread you, everything opens again. If you need someone to talk to, the help lines on /safety are free and open to anyone.",
);

export type MinorFlag = {
  user_id: string;
  surface: MinorFlagSurface;
  /** The surface in words: "an After Dark scene". */
  said_in: string;
  declared_at: string;
  /** Whether the id has a sign-in (an account), or is an anonymous identity or an agent. */
  account: boolean;
  /** What the id still holds, so the admin sees what Confirm deletes. */
  characters: number;
  /** Plans that still renew: deleting the account doesn't stop their charges, so they're cancelled (and refunded) first. */
  renewing: RenewingCharge[];
};

/** A subscription a processor still charges this id for. */
export type RenewingCharge = {
  /** What it is: "Companion Plan", "After Dark". */
  what: string;
  /** Who charges it: stripe, ccbill, segpay, verotel. */
  provider: string;
  /** The processor's subscription id, when the show keeps one (Stripe's sub_…). */
  subscription_id: string | null;
};

/**
 * Flags queued from one address (lib/call-address.ts): a few a day is a person, or a few people on one network. Past it
 * the id is closed the same, but it isn't queued and nobody is alerted: identities cost nothing to make, and a script
 * saying "I'm 15" from a fresh one on every call filled the queue and the house's alert email. /admin/reports lists those
 * folded, since a person misread on a busy network may be one of them.
 */
export const MINOR_FLAGS_PER_ADDRESS = { perHour: 3, perDay: 3 };
/**
 * Alerts about new flags, across the site: the first in an hour is emailed, with how many are waiting. The rest that hour
 * go only to the house webhook (free), so they can't use up the alert email that urgent reports also need (lib/email.ts).
 */
export const MINOR_FLAG_EMAILS = { perHour: 1, perDay: 8 };

/**
 * SQL that's true for an id that has said it's under 18 and hasn't been cleared, for a query that already reads the
 * person: `id` is where the query keeps it. The threads count too: the one it was said in is marked before the flag is.
 */
export const saidUnder18Sql = (id: string): string =>
  `(exists (select 1 from minor_flags said where said.user_id = ${id}) or exists (select 1 from companion_threads said where said.user_id = ${id} and said.minor_declared_at is not null))`;

/** Whether this id has said it's under 18, anywhere: what's for adults stays closed to it until an admin clears it. */
export async function declaredMinor(db: Db, userId: string): Promise<boolean> {
  return (await db.query(`select 1 where ${saidUnder18Sql("$1::text")}`, [userId])).rows.length > 0;
}

/**
 * They've just said it: every companion chat of theirs pauses, and the id is queued for an admin (flagMinor), which is
 * what closes the rest. `address`: the request's, for flagMinor's cap; null where only a paying account can say it.
 */
export async function closeForMinor(db: Db, userId: string, surface: MinorFlagSurface, now: Date = new Date(), address: string | null = currentAddress()): Promise<void> {
  // A chat that already waits on the help lines keeps its own time, so clearing this doesn't open it.
  await db.query(`update companion_threads set paused_at = coalesce(paused_at, $2) where user_id = $1`, [userId, now.toISOString()]);
  await flagMinor(db, userId, surface, now, address);
}

/** Whether this id is in the queue. */
async function isFlaggedMinor(db: Db, userId: string): Promise<boolean> {
  return (await db.query(`select 1 from minor_flags where user_id = $1`, [userId])).rows.length > 0;
}

/**
 * The id goes in the queue and the house is told (a repeat changes nothing); nothing is deleted until an admin confirms.
 * Past MINOR_FLAGS_PER_ADDRESS from the request's address the flag isn't queued and no one is told; past MINOR_FLAG_EMAILS
 * the alert goes to the webhook only. Returns whether this was a new flag in the queue.
 */
export async function flagMinor(
  db: Db,
  userId: string,
  surface: MinorFlagSurface,
  now: Date = new Date(),
  address: string | null = currentAddress(),
): Promise<boolean> {
  if (await isFlaggedMinor(db, userId)) return false;
  const queued = !address || !(await overLimit(db, "minor_flag_address", address, MINOR_FLAGS_PER_ADDRESS, now));
  const added = (
    await db.query(`insert into minor_flags (user_id, surface, declared_at, queued) values ($1, $2, $3, $4) on conflict (user_id) do nothing returning user_id`, [
      userId,
      surface,
      now.toISOString(),
      queued,
    ])
  ).rows.length;

  if (!added || !queued) return false;
  const email = !(await overLimit(db, "minor_flag_email", "all", MINOR_FLAG_EMAILS, now).catch(soft("minor_flag_email_limit", false)));
  await alertMinorFlag(db, surface, email).catch(soft("minor_flag_alert"));

  return true;
}

export type MinorFlagList = { flags: MinorFlag[]; total: number };

/**
 * The queue, newest first (a flood of old ones can't hide a new one), and how many are waiting in all. `queued` false:
 * the ones past MINOR_FLAGS_PER_ADDRESS.
 */
export async function listMinorFlags(db: Db, queued = true): Promise<MinorFlagList> {
  const { rows } = await db.query<{ user_id: string; surface: MinorFlagSurface; declared_at: Date | string; account: boolean; characters: number }>(
    `select f.user_id, f.surface, f.declared_at,
            exists (select 1 from accounts a where a.user_id = f.user_id) as account,
            (select count(*)::int from characters c where c.owner_id = f.user_id) as characters
       from minor_flags f where f.queued = $1 order by f.declared_at desc limit 200`,
    [queued],
  );

  const total = rows.length < 200 ? rows.length : Number((await db.query<{ n: number }>(`select count(*)::int as n from minor_flags where queued = $1`, [queued])).rows[0]?.n ?? rows.length);
  const charges = await renewingCharges(db, rows.map((r) => r.user_id));
  const flags = rows.map((r) => ({ ...r, said_in: SAID_IN[r.surface], declared_at: new Date(r.declared_at).toISOString(), renewing: charges.get(r.user_id) ?? [] }));
  return { flags, total };
}

/**
 * The subscriptions a processor still charges each of these ids for: a Companion Plan Stripe renews (lib/paid-plans.ts),
 * and a paid After Dark subscription (lib/adult/entitlement.ts; a reviewer's, a beta or a taste is free and charges
 * nothing). DELETE /api/me asks a person to cancel theirs first; an admin confirming a flag is asked the same.
 */
export async function renewingCharges(db: Db, userIds: string[]): Promise<Map<string, RenewingCharge[]>> {
  const out = new Map<string, RenewingCharge[]>();
  if (!userIds.length) return out;
  const { PLANS, PLAN_IDS } = await import("./paid-plans");
  const { RENEWAL_GRACE_MS } = await import("./stripe");
  const { rows } = await db.query<{ user_id: string; what: string; provider: string | null; subscription_id: string | null }>(
    `select user_id, plan as what, provider, stripe_subscription_id as subscription_id from plan_entitlements
      where user_id = any($1::text[]) and status = 'active' and (period_end is null or period_end > $2)
     union all
     select user_id, 'after_dark', provider, null from adult_entitlements
      where user_id = any($1::text[]) and subscription_status = 'active' and (period_end is null or period_end > now())
        and coalesce(provider, '') not in ('reviewer', 'beta', 'taste')`,
    [userIds, new Date(Date.now() - RENEWAL_GRACE_MS).toISOString()],
  );
  for (const r of rows) {
    const what = r.what === "after_dark" ? "After Dark" : (PLAN_IDS as readonly string[]).includes(r.what) ? PLANS[r.what as (typeof PLAN_IDS)[number]].name : r.what;
    const list = out.get(r.user_id) ?? [];
    list.push({ what, provider: r.provider ?? "unknown", subscription_id: r.subscription_id });
    out.set(r.user_id, list);
  }
  return out;
}

export type ConfirmOutcome = { done: "deleted" } | { done: "no_flag" } | { done: "plan_renews"; renewing: RenewingCharge[] };

/**
 * Confirm: the account (or identity, or agent) and everything under it is deleted, the flag with it. While a plan still
 * renews it isn't: deleting the account doesn't stop the processor's charges, and what a minor paid is refunded by hand.
 * The admin cancels (and refunds) first, then confirms again with plansCancelled.
 */
export async function confirmMinorFlag(db: Db, userId: string, o: { plansCancelled?: boolean } = {}): Promise<ConfirmOutcome> {
  if (!(await isFlaggedMinor(db, userId))) return { done: "no_flag" };
  const renewing = (await renewingCharges(db, [userId])).get(userId) ?? [];
  if (renewing.length && !o.plansCancelled) return { done: "plan_renews", renewing };
  // The flag goes with the rest (lib/person-columns.ts minor_flags).
  await (await import("./account")).deleteAccount(db, userId);
  (await import("./graph-cache")).invalidateGraph();
  return { done: "deleted" };
}

/** Clear: the flag was wrong. Everything opens again, companion chats with all that was in them, as before it was made. */
export async function clearMinorFlag(db: Db, userId: string): Promise<boolean> {
  const gone = (await db.query<{ declared_at: Date | string }>(`delete from minor_flags where user_id = $1 returning declared_at`, [userId])).rows[0];
  if (!gone) return false;
  // The chats it paused (every one of theirs, at the moment it was said or after); a pause from before stays.
  await db.query(
    `update companion_threads set minor_declared_at = null, paused_at = case when paused_at < $2 then paused_at end
      where user_id = $1 and (minor_declared_at is not null or paused_at >= $2)`,
    [userId, new Date(gone.declared_at).toISOString()],
  );
  await db.query(`update mcp_sessions set minor_declared_at = null where agent_id = $1`, [userId]);

  return true;
}

/**
 * The report alert path (lib/content-reports.ts): every report recipient by email when `email`, and the house webhook. No
 * id, no words; how many flags are waiting, so one email stands for any that came after it within the hour.
 */
async function alertMinorFlag(db: Db, surface: MinorFlagSurface, email: boolean, env: Record<string, string | undefined> = process.env): Promise<void> {
  const { reportRecipients, postHouseAlert } = await import("./content-reports");
  const { sendAccountEmail } = await import("./email");
  const { siteUrl } = await import("./site");
  const waiting = Number((await db.query<{ n: number }>(`select count(*)::int as n from minor_flags where queued`)).rows[0]?.n ?? 1);
  const where = SAID_IN[surface];
  const subject = "[Under 18] Someone said they're under 18";
  const queue = waiting > 1 ? ` ${waiting} flags are waiting in all.` : "";
  const lines = [
    `Someone said they're under 18 in ${where} on Botchelor. Companion chats, dates they step into and After Dark are closed to them; nothing is deleted until you confirm.${queue}`,
    `Confirm (delete the account and all its data) or clear the flag: ${siteUrl()}/admin/reports`,
  ];
  const text = lines.join("\n");
  const html = `<div style="font-family:system-ui,sans-serif;max-width:560px">${lines.map((l) => `<p style="margin:0 0 10px">${l.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</p>`).join("")}</div>`;
  let emailed = 0;
  if (email) {
    for (const { userId, email: to } of await reportRecipients(db, env).catch(soft("minor_flag_recipients", []))) {
      if ((await sendAccountEmail(db, userId, "content_report", to, { subject, text, html }, env).catch(soft("minor_flag_email", null))) === "sent") emailed++;
    }
  }
  const posted = await postHouseAlert(`${subject} (${where}).${queue} Review it: ${siteUrl()}/admin/reports`, env);
  // Held from email this hour, an earlier alert already went: only a flag that should have been emailed and reached
  // nobody is an error.
  if (email && !emailed && !posted) {
    await (await import("./errors")).recordServerError("report_alert", "/admin/reports", "an under-18 flag reached nobody: no email sent, no webhook", db);
  }
}
