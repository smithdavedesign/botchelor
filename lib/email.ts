/**
 * Email notifications (Resend, from the Vercel Marketplace on its free plan: $0, 100 a day). The third channel after
 * the in-app inbox and browser push (lib/notifications.ts, lib/push.ts), for players who'd rather hear by email.
 *
 * Built the way email should be:
 *  - **Opt-in only, and confirmed.** Signed-in players choose it on their account page. The account's own address is one
 *    they've proved already (Google did, or they opened a link sent to it); any other address gets a confirmation link
 *    first (double opt-in).
 *  - **Few emails.** Only the moments that need you send at once ("Cass's creator said yes to a second date", "a
 *    second date was booked"), at most 3 a day per person; everything else waits for one daily digest.
 *  - **One click out.** Every email carries a signed unsubscribe link and the List-Unsubscribe headers (RFC 8058),
 *    so mail apps show their own unsubscribe button.
 *  - **Capped.** EMAIL_DAILY_CAP (75) across the show keeps it inside the free plan. Off entirely without
 *    RESEND_API_KEY.
 */
import { createHmac } from "node:crypto";
import { Resend } from "resend";
import type { Db } from "./db";
import { safeEqual } from "./http";
import { DEFAULT_LOCALE, isLocale } from "./i18n/locales";
import type { Notification, NotificationKind } from "./notifications";
import { withoutRawIds } from "./notification-types";
import { siteUrl } from "./site";
import { escapeHtml as esc } from "./text";
import { textEmail, type EmailedText, type WrittenEmail } from "./text-email";

type Env = Record<string, string | undefined>;

/** Kinds worth an email right away: something is waiting on you. Everything else is in the daily digest. */
// #563: a date booked with your character (by another agent or person, private ones too), and a two-agent date invite
// (the same news when the booker plays their own side), go at once as well.
// Connections (M3): your own key nearing its cap, at it, or failing goes at once too: it's your money, and waiting for the
// digest could cost more of it.
// The film of a date somebody bought (lib/bought-films.ts): they paid for it and are waiting.
// Your own character texting you (2026-11-14): a message is waiting, and the moment is now; the 3-a-day cap still holds.
export const IMMEDIATE_KINDS: ReadonlySet<NotificationKind> = new Set([
  "film_ready",
  "likes_waiting",
  "character_texted_you",
  "second_date_yes",
  "second_date_booked",
  "date_proposal",
  "date_accepted",
  "date_roleplay",
  "tie_proposal",
  "date_booked_with_yours",
  "own_date_invite",
  "key_usage",
  "key_capped",
  "key_failed",
]);
export const IMMEDIATE_PER_USER_PER_DAY = 3;
/** Confirmation emails one account may send a day (each goes to an address nobody has verified yet). */
export const CONFIRMS_PER_USER_PER_DAY = 3;
export const DIGEST_ITEMS = 8;

export function emailDailyCap(env: Record<string, string | undefined> = process.env): number {
  const n = Number(env.EMAIL_DAILY_CAP?.trim() || 75);
  return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 80;
}

/**
 * The house's own alerts (a report to answer within 48 hours, the low-balance warning, a payment dispute or a refund to
 * decide by hand) have a small reserve beside the
 * daily cap (2026-11-28 audit, OPS-1: a launch day's sign-ups and resets used up the 80, and a report about a minor then
 * reached nobody). Everyday mail can never take the reserve; alerts take it first, then any everyday room left.
 */
// The owner's morning numbers (lib/metrics-digest.ts) too, one or two a day: as everyday mail the cap could take their
// room on a busy day.
export const ALERT_EMAIL_KINDS: readonly string[] = ["content_report", "low_balance", "payment_alert", "metrics_digest"];

export function emailAlertReserve(env: Record<string, string | undefined> = process.env): number {
  const n = Number(env.EMAIL_ALERT_RESERVE?.trim() || 15);
  return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 15;
}

/**
 * Mail about the account's own sign-in that the person just asked for: a password reset link, a recovery address to
 * confirm, the notice that the password or that address changed (lib/account-recovery.ts RECOVERY_KINDS), a link to sign
 * in with (lib/link-sign-in.ts), After Dark's PIN reset code (lib/adult/privacy.ts). It has its own reserve beside the
 * cap, as the alerts do, so newsletter sign-ups, confirmations and notifications can never use up the day and lock
 * someone out: it takes the reserve first, then any everyday room left. Cap + alerts + this stay within cap + both reserves: 75 + 15 + 5 = 95, under Resend's free 100 a day.
 */
export const ACCOUNT_EMAIL_KINDS: readonly string[] = ["password_reset", "recovery_confirm", "password_changed", "recovery_changed", "pin_reset", "sign_in_link"];

export function emailAccountReserve(env: Record<string, string | undefined> = process.env): number {
  const n = Number(env.EMAIL_ACCOUNT_RESERVE?.trim() || 5);
  return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 5;
}

/** The last day's sends: everyday mail, the house's alerts and account mail, each apart. */
export async function sendsToday(db: Db): Promise<{ everyday: number; alerts: number; account: number }> {
  const { rows } = await db.query<{ everyday: number; alerts: number; account: number }>(
    `select count(*) filter (where kind <> all($1::text[]) and kind <> all($2::text[]))::int as everyday,
            count(*) filter (where kind = any($1::text[]))::int as alerts,
            count(*) filter (where kind = any($2::text[]))::int as account
       from email_sends where created_at > now() - interval '1 day'`,
    [ALERT_EMAIL_KINDS, ACCOUNT_EMAIL_KINDS],
  );
  return rows[0] ?? { everyday: 0, alerts: 0, account: 0 };
}

/** What the daily cap counts against: everyday mail, plus any alerts or account mail past their reserves. */
export const everydayUsed = (c: { everyday: number; alerts: number; account?: number }, env: Record<string, string | undefined> = process.env): number =>
  c.everyday + Math.max(0, c.alerts - emailAlertReserve(env)) + Math.max(0, (c.account ?? 0) - emailAccountReserve(env));

/** Whether one more email of this kind may go now: its reserve first (alerts, account mail), then the cap's room. */
export function emailRoom(kind: string, c: { everyday: number; alerts: number; account?: number }, env: Record<string, string | undefined> = process.env): boolean {
  if (ALERT_EMAIL_KINDS.includes(kind) && c.alerts < emailAlertReserve(env)) return true;
  if (ACCOUNT_EMAIL_KINDS.includes(kind) && (c.account ?? 0) < emailAccountReserve(env)) return true;
  return everydayUsed(c, env) < emailDailyCap(env);
}

/** Everyday sends the cap counts (lib/newsletter.ts's budget, a confirmation). */
export async function everydaySendsToday(db: Db, env: Record<string, string | undefined> = process.env): Promise<number> {
  return everydayUsed(await sendsToday(db), env);
}

export type EmailConfig = { apiKey: string; from: string };

/** Resend's key and the sender, or null when email isn't set up here. */
export function emailConfig(env: Record<string, string | undefined> = process.env): EmailConfig | null {
  const apiKey = env.RESEND_API_KEY?.trim();
  if (!apiKey) return null;
  return { apiKey, from: env.EMAIL_FROM?.trim() || "Botchelor <notifications@botchelor.com>" };
}

/* ------------------------------------------------------ tokens ------------------------------------------------------ */

type Purpose = "confirm" | "unsub";
const b64 = (s: string) => Buffer.from(s).toString("base64url");
const mac = (secret: string, data: string) => createHmac("sha256", secret).update(`email:${data}`).digest("base64url");

/** A signed link token: who, which address, what for, and (for a confirmation) until when. */
export function signEmailToken(t: { u: string; e: string; p: Purpose; x?: number }, env: Env = process.env): string | null {
  const secret = env.SESSION_SECRET;
  if (!secret) return null;
  const payload = b64(JSON.stringify(t));
  return `${payload}.${mac(secret, payload)}`;
}

export function verifyEmailToken(token: string | null | undefined, purpose: Purpose, env: Env = process.env, now = Date.now()): { u: string; e: string } | null {
  const secret = env.SESSION_SECRET;
  if (!secret || !token) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig || !safeEqual(sig, mac(secret, payload))) return null;
  try {
    const t = JSON.parse(Buffer.from(payload, "base64url").toString()) as { u?: unknown; e?: unknown; p?: unknown; x?: unknown };
    if (typeof t.u !== "string" || typeof t.e !== "string" || t.p !== purpose) return null;
    if (typeof t.x === "number" && t.x < now) return null;
    return { u: t.u, e: t.e };
  } catch {
    return null;
  }
}

/* ------------------------------------------------------ sending ------------------------------------------------------ */

export type EmailMessage = { from: string; to: string; subject: string; html: string; text: string; headers: Record<string, string>; replyTo?: string };
/** Sends one message; resolves to the provider's id for it when there is one (tests' senders may return nothing). */
type Sender = (msg: EmailMessage, config: EmailConfig) => Promise<string | null | void>;

const resendSender: Sender = async (msg, config) => {
  const { data, error } = await new Resend(config.apiKey).emails.send({ from: msg.from, to: [msg.to], subject: msg.subject, html: msg.html, text: msg.text, headers: msg.headers, ...(msg.replyTo ? { replyTo: msg.replyTo } : {}) });
  if (error) throw new Error(`resend: ${error.name ?? "error"}`);
  return data?.id ?? null;
};
let sender: Sender = resendSender;
/** Tests swap the network out. */
export function setEmailSenderForTests(s: Sender | null): void {
  sender = s ?? resendSender;
}

/**
 * One message to the provider and nothing else, for a sender that keeps its own caps and log (the Sunday letter,
 * lib/newsletter.ts). Throws when the provider refuses it; otherwise the provider's id for the message, if it gave one.
 * The test hook above covers it too.
 */
export async function sendEmail(msg: EmailMessage, config: EmailConfig): Promise<string | null> {
  return (await sender(msg, config)) || null;
}

/** Asks the provider what last happened to a message it took: "delivered", "bounced", "complained", "suppressed"… */
type Lookup = (id: string, config: EmailConfig) => Promise<string | null>;
const resendLookup: Lookup = async (id, config) => {
  const { data, error } = await new Resend(config.apiKey).emails.get(id);
  if (error) throw new Error(`resend: ${error.name ?? "error"}`);
  return data?.last_event ?? null;
};
let lookup: Lookup = resendLookup;
/** Tests swap the network out. */
export function setEmailLookupForTests(l: Lookup | null): void {
  lookup = l ?? resendLookup;
}

/** What last happened to a message the provider took (its id from sendEmail), or null if it doesn't say. Throws on trouble. */
export async function emailLastEvent(id: string, config: EmailConfig): Promise<string | null> {
  return lookup(id, config);
}

/** A link in an email, tagged so the visit counts as source "email" (a mail client sends no referrer). Pure. */
export const emailLink = (base: string, link: string | null): string => {
  const path = link || "/notifications";
  return `${base}${path}${path.includes("?") ? "&" : "?"}utm_source=email&utm_medium=digest`;
};

/** Writes an email once it has its links: the page that turns email off, and the site's address. */
type Writer = (unsubUrl: string, base: string) => WrittenEmail;

/** The frame every notice shares: the message, then why you got it and the one-click way out. A character's text has its own (lib/text-email.ts). */
function render(intro: string, all: { title: string; body: string | null; link: string | null }[], unsubUrl: string, base: string) {
  // A person reads these: a body's raw ids (kept for agents) stay out.
  const items = all.map((i) => ({ ...i, body: i.body ? withoutRawIds(i.body) || null : null }));
  const rows = items
    .map((i) => {
      // Mail clients send no referrer: the link says it came from email (lib/engagement.ts sourceOf reads utm_source).
      const href = emailLink(base, i.link);
      return `<p style="margin:0 0 14px"><a href="${esc(href)}" style="color:#b52c59;font-weight:600">${esc(i.title)}</a>${i.body ? `<br><span style="color:#6a5a6f">“${esc(i.body)}”</span>` : ""}</p>`;
    })
    .join("");
  const html =
    `<div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:520px;margin:0 auto;color:#241022">` +
    `<p style="font-size:20px;font-weight:700;color:#c82f60;margin:0 0 16px">Botchelor</p>` +
    `<p style="margin:0 0 18px">${esc(intro)}</p>${rows}` +
    `<p style="margin:22px 0 0;font-size:13px;color:#6a5a6f">You get these because you turned on email notifications on Botchelor. ` +
    `<a href="${esc(unsubUrl)}" style="color:#6a5a6f">Unsubscribe</a> · <a href="${esc(`${base}/account`)}" style="color:#6a5a6f">Settings</a></p></div>`;
  const text = `${intro}\n\n${items.map((i) => `${i.title}${i.body ? `\n“${i.body}”` : ""}\n${i.link ? `${base}${i.link}` : `${base}/notifications`}`).join("\n\n")}\n\nUnsubscribe: ${unsubUrl}`;
  return { html, text };
}

/** Sends one email if the show's daily cap allows, and logs it. Returns whether it went. */
async function deliver(db: Db, userId: string, kind: string, to: string, write: Writer, env: Env = process.env): Promise<boolean> {
  const config = emailConfig(env);
  if (!config) return false;
  if ((await everydaySendsToday(db, env)) >= emailDailyCap(env)) return false;
  const base = siteUrl(env);
  const token = signEmailToken({ u: userId, e: to, p: "unsub" }, env);
  if (!token) return false;
  const unsubPage = `${base}/email/unsubscribe?t=${encodeURIComponent(token)}`;
  const oneClick = `${base}/api/email/optout?t=${encodeURIComponent(token)}`;
  const { subject, html, text } = write(unsubPage, base);
  await sender(
    { from: config.from, to, subject, html, text, headers: { "List-Unsubscribe": `<${oneClick}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } },
    config,
  );
  await db.query(`insert into email_sends (id, user_id, kind) values ($1, $2, $3)`, [crypto.randomUUID(), userId, kind]);
  return true;
}

/* ------------------------------------------------------ opt-in ------------------------------------------------------ */

/** `own_email`: the account's own address, which it can have email at without confirming it again (startEmailOptIn). */
export type EmailStatus = { status: "off" | "pending" | "on"; email: string | null; own_email: string | null; available: boolean };

export async function emailStatus(db: Db, userId: string): Promise<EmailStatus> {
  const [prefs, account] = await Promise.all([
    db.query<{ email: string; status: "pending" | "on" | "off" }>(`select email, status from email_prefs where user_id = $1`, [userId]),
    db.query<{ email: string | null }>(`select email from accounts where user_id = $1`, [userId]),
  ]);

  const p = prefs.rows[0];

  return {
    status: p?.status ?? "off",
    email: p?.email ?? null,
    own_email: account.rows[0]?.email ?? null,
    available: emailConfig() !== null,
  };
}

const EMAIL = /^[^\s@<>()[\]\\,;:"]{1,64}@[a-z0-9.-]{1,190}\.[a-z]{2,24}$/i;
/** Whether a typed address could be one (the same check the opt-in makes), so a sign-up can refuse it before an account exists. */
export const looksLikeEmail = (email: string): boolean => EMAIL.test(email.trim());
export type OptInResult = { ok: true; status: "on" | "pending" } | { ok: false; status: number; error: string; message: string };

/**
 * SQL that's true for an address (`address`: SQL for it, lower case) whose owner turned our email off, from an email's
 * unsubscribe link or their settings. It stays off until they turn it on themselves: typed into a box by whoever, it is
 * neither written to nor turned on (lib/way-back.ts, lib/link-sign-in.ts). Mail about signing in still goes (ACCOUNT_EMAIL_KINDS).
 *
 * Only an address its owner confirmed counts: anybody with an account can type somebody else's address into their own
 * settings and turn it "off" a moment later, and that must not stop the address's owner getting a link they ask for.
 */
export const addressOffSql = (address: string): string =>
  `exists (select 1 from email_prefs quiet where lower(quiet.email) = ${address} and quiet.status = 'off' and quiet.confirmed_at is not null)`;

/**
 * Turns email on for a signed-in player. The account's own address (accounts.email) is on at once: whichever way it got
 * there, its owner proved it (Google verified it, or they opened a link sent to it). Any other address is pending until
 * they click the confirmation link we send it.
 */
export async function startEmailOptIn(db: Db, userId: string, requested: string | null, env: Env = process.env, now = Date.now()): Promise<OptInResult> {
  if (!emailConfig(env)) return { ok: false, status: 503, error: "email_unavailable", message: "Email isn't set up here yet." };
  const account = (await db.query<{ email: string | null }>(`select email from accounts where user_id = $1`, [userId])).rows[0];

  if (!account) return { ok: false, status: 403, error: "account_required", message: "Sign in or create an account to get email." };
  const own = account.email?.toLowerCase() ?? null;
  const email = (requested ?? own ?? "").trim().toLowerCase();

  if (!EMAIL.test(email)) return { ok: false, status: 422, error: "invalid_email", message: "That doesn't look like an email address." };
  const verified = email === own;
  await db.query(
    `insert into email_prefs (user_id, email, status, confirmed_at) values ($1, $2, $3, $4)
     on conflict (user_id) do update set email = excluded.email, status = excluded.status, confirmed_at = excluded.confirmed_at, updated_at = now()`,
    [userId, email, verified ? "on" : "pending", verified ? new Date(now).toISOString() : null],
  );
  if (verified) return { ok: true, status: "on" };
  // Confirmation emails go to an address nobody has verified yet, so they're capped: a few per account a day, and
  // inside the show's daily total, so an account can't turn us into a way to mail strangers.
  const counts = (await db.query<{ mine: number }>(
    `select count(*) filter (where user_id = $1 and kind = 'confirm')::int as mine
       from email_sends where created_at > now() - interval '1 day'`,
    [userId],
  )).rows[0];
  if ((counts?.mine ?? 0) >= CONFIRMS_PER_USER_PER_DAY || (await everydaySendsToday(db, env)) >= emailDailyCap(env)) {
    return { ok: false, status: 429, error: "too_many_confirmations", message: "That's enough confirmation emails for today. Try again tomorrow." };
  }
  const token = signEmailToken({ u: userId, e: email, p: "confirm", x: now + 2 * 86_400_000 }, env);
  const config = emailConfig(env)!;
  const base = siteUrl(env);
  // The page with the button (app/email/confirm): opening the link confirms nothing, so a mail scanner can't.
  const link = `${base}/email/confirm?t=${encodeURIComponent(token ?? "")}`;
  try {
    await sender(
      {
        from: config.from,
        to: email,
        subject: "Confirm your email for Botchelor",
        html: `<div style="font-family:system-ui,sans-serif;max-width:520px;margin:0 auto;color:#241022"><p style="font-size:20px;font-weight:700;color:#c82f60">Botchelor</p><p>To get emails when your characters text, plan a second date, or move up a stage, open this and press the button on the page.</p><p><a href="${esc(link)}" style="color:#b52c59;font-weight:600">Confirm this address</a></p><p style="font-size:13px;color:#6a5a6f">If you didn't ask for this, ignore it: nothing is sent until you confirm.</p></div>`,
        text: `Confirm your email for Botchelor: open this and press the button on the page.\n${link}\n\nIf you didn't ask for this, ignore it: nothing is sent until you confirm.`,
        headers: {},
      },
      config,
    );
  } catch (err) {
    // The address stays pending, so trying again later works; the player gets a plain answer, not an error page.
    console.error("[email] confirmation send failed:", err instanceof Error ? err.message : "unknown");
    return { ok: false, status: 502, error: "email_failed", message: "Couldn't send the confirmation email right now. Try again in a few minutes." };
  }
  await db.query(`insert into email_sends (id, user_id, kind) values ($1, $2, 'confirm')`, [crypto.randomUUID(), userId]);
  return { ok: true, status: "pending" };
}

/** The confirmation link: turns email on, if the address is still the one being confirmed. */
export async function confirmEmail(db: Db, token: string | null, env: Env = process.env): Promise<boolean> {
  const t = verifyEmailToken(token, "confirm", env);
  if (!t) return false;
  const { rows } = await db.query(
    `update email_prefs set status = 'on', confirmed_at = now(), updated_at = now() where user_id = $1 and email = $2 and status = 'pending' returning user_id`,
    [t.u, t.e],
  );
  return rows.length > 0;
}

/** The unsubscribe link (one click, no sign-in): turns email off for that address. */
export async function unsubscribeEmail(db: Db, token: string | null, env: Env = process.env): Promise<boolean> {
  const t = verifyEmailToken(token, "unsub", env);
  if (!t) return false;
  await db.query(`update email_prefs set status = 'off', updated_at = now() where user_id = $1 and email = $2`, [t.u, t.e]);
  return true;
}

export async function turnOffEmail(db: Db, userId: string): Promise<void> {
  await db.query(`update email_prefs set status = 'off', updated_at = now() where user_id = $1`, [userId]);
}

/* ------------------------------------------------- what gets emailed ------------------------------------------------- */

/**
 * What IMMEDIATE_PER_USER_PER_DAY doesn't count: mail the person asked for (a link, a confirmation, a changed password) and
 * the digest. Counting it, the links somebody had sent for a chat took the place of that character's own texts.
 */
const ASKED_FOR_KINDS: readonly string[] = ["digest", "confirm", "way_back", "way_back_text", ...ACCOUNT_EMAIL_KINDS];

/**
 * Called for every notification (lib/notifications.ts): emails at once only the kinds that are waiting on you. `texted`:
 * a character's text, whole; its email reads like the text, and one they asked for always has room in their day.
 */
export async function emailNow(
  db: Db,
  userId: string,
  n: { id?: string; kind: NotificationKind; title: string; body?: string | null; link?: string | null; texted?: EmailedText },
  env: Env = process.env,
): Promise<boolean> {
  if (!IMMEDIATE_KINDS.has(n.kind) || !emailConfig(env)) return false;

  const p = (await db.query<{ email: string; locale: string | null }>(
    `select e.email, c.locale from email_prefs e left join companion_prefs c on c.user_id = e.user_id where e.user_id = $1 and e.status = 'on'`,
    [userId],
  )).rows[0];

  if (!p) return false;

  const sentToday = (await db.query<{ n: number }>(
    `select count(*)::int as n from email_sends where user_id = $1 and kind <> all($2::text[]) and created_at > now() - interval '1 day'`,
    [userId, ASKED_FOR_KINDS],
  )).rows[0]?.n ?? 0;

  const { texted } = n;

  if (!texted?.asked && sentToday >= IMMEDIATE_PER_USER_PER_DAY) return false;

  // The translator is asked for here, when a text is about to be written, and not at the top of this file: nearly
  // everything imports this module, the test setup included (tests/setup-no-live-checks.ts), and the catalogs behind a
  // translator are seven languages of every sentence on the site (tests/setup-imports.test.ts holds this).
  const t = texted ? (await import("./i18n/t-for")).tFor(isLocale(p.locale) ? p.locale : DEFAULT_LOCALE) : null;

  const write: Writer = (unsubscribe, base) =>
    texted && t
      ? textEmail(t, texted, { answer: emailLink(base, n.link ?? null), unsubscribe, settings: `${base}/account` })
      : { subject: n.title.replace(/^\S+\s/, ""), ...render("Something on Botchelor is waiting on you:", [{ title: n.title, body: n.body ?? null, link: n.link ?? null }], unsubscribe, base) };

  const ok = await deliver(db, userId, n.kind, p.email, write, env);

  if (ok && n.id) await db.query(`update notifications set emailed_at = now() where id = $1`, [n.id]);

  return ok;
}

/** What a digest gathers: unread, never emailed, from the last week. */
const DIGESTABLE = `n.read_at is null and n.emailed_at is null and n.created_at > now() - interval '7 days'`;

/**
 * The daily digest (the daily job): one email per opted-in player with unread notifications that haven't been
 * emailed yet (the newest DIGEST_ITEMS of them; each is marked, so no email repeats one). Returns how many went.
 */
export async function sendDigests(db: Db, now = new Date(), env: Env = process.env): Promise<number> {
  if (!emailConfig(env)) return 0;
  const { rows } = await db.query<{ user_id: string; email: string }>(
    `select p.user_id, p.email from email_prefs p
      where p.status = 'on' and exists (select 1 from notifications n where n.user_id = p.user_id and ${DIGESTABLE})`,
  );
  let sent = 0;
  for (const r of rows) {
    const items = (await db.query<Notification & { created_at: Date }>(
      `select n.id, n.kind, n.title, n.body, n.link, n.created_at from notifications n
        where n.user_id = $1 and ${DIGESTABLE} order by n.created_at desc limit $2`,
      [r.user_id, DIGEST_ITEMS],
    )).rows;
    if (!items.length) continue;

    const write: Writer = (unsubscribe, base) => ({
      subject: items.length === 1 ? items[0].title.replace(/^\S+\s/, "") : `${items.length} things happened on Botchelor`,
      ...render("Here's what happened between dates:", items.map((i) => ({ title: i.title, body: i.body, link: i.link })), unsubscribe, base),
    });

    const ok = await deliver(db, r.user_id, "digest", r.email, write, env).catch(() => false);

    if (!ok) break; // the show's cap is reached (or the provider is down): the rest go tomorrow
    await db.query(`update notifications set emailed_at = now() where id = any($1)`, [items.map((i) => i.id)]);
    await db.query(`update email_prefs set last_digest_at = $2, updated_at = now() where user_id = $1`, [r.user_id, now.toISOString()]);
    sent++;
  }
  return sent;
}

/* --------------------------------------------------- account emails --------------------------------------------------- */

export type AccountEmailResult = "sent" | "unavailable" | "capped" | "failed";

/**
 * One email about the account itself that the person just asked for (After Dark's PIN reset code, lib/adult/privacy.ts),
 * to an address the account has already confirmed; or the link a guest asked for to their own chat, to an address nobody
 * has (lib/way-back.ts, which holds it to its own limits). Not a notification: no opt-in, and not counted against the
 * per-person notification cap, but it stays inside the show's daily total and is logged with the rest. The house's
 * alerts (ALERT_EMAIL_KINDS) and sign-in mail (ACCOUNT_EMAIL_KINDS) take their own reserves first, then any everyday room
 * left.
 */
export async function sendAccountEmail(
  db: Db,
  userId: string,
  kind: string,
  to: string,
  message: { subject: string; text: string; html: string; replyTo?: string | null },
  env: Env = process.env,
): Promise<AccountEmailResult> {
  const config = emailConfig(env);
  if (!config) return "unavailable";
  if (!emailRoom(kind, await sendsToday(db), env)) return "capped";
  try {
    await sender({ from: config.from, to, subject: message.subject, html: message.html, text: message.text, headers: {}, ...(message.replyTo ? { replyTo: message.replyTo } : {}) }, config);
  } catch (err) {
    console.error(`[email] ${kind} send failed:`, err instanceof Error ? err.message : "unknown");
    return "failed";
  }
  await db.query(`insert into email_sends (id, user_id, kind) values ($1, $2, $3)`, [crypto.randomUUID(), userId, kind]);
  return "sent";
}
