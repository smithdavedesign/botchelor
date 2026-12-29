/**
 * The way back to a chat for somebody without an account (2026-12-28; docs/companions.md, "The way back"). Of 13 guests
 * in 45 days, none wrote to a character again half a day later: the chat hung on one browser's cookie, and nothing the
 * character said could reach them. Now a guest can say where their character should text them, without leaving the chat:
 *
 *  - **One link, one email.** askWayBack keeps a link (lib/email-links.ts) and sends it to the address they typed. It opens
 *    this chat on any device and makes the address their account (lib/link-sign-in.ts). They get
 *    COMPANION_WAY_BACK_REPLIES more replies at once, one time (lib/companion-plan.ts).
 *  - **The address may be a stranger's.** The email says that somebody asked, never quotes the chat, and names the
 *    character only when it's the show's own: any other name, a public character's too, is whatever somebody typed (a
 *    web address, a bank's name), and it would go out in our mail. An address whose owner
 *    turned our email off isn't written to. None of that shows on the page that asked, nor that the address is on an
 *    account: it gets the same answer in the same time, since the email goes after it.
 *  - **Asking signs nobody in**, and once the link is opened somewhere else this browser is out of the chat, which says so
 *    (openedElsewhere).
 */
import { AGENT_SQL } from "./account-claim";
import { accountMessage } from "./account-recovery";
import { track } from "./analytics";
import { hasAccount, sessionsSignable } from "./auth";
import { knownThreadSql } from "./brought";
import { wayBackOn } from "./companion-shared";
import type { Db } from "./db";
import { addressOffSql, emailConfig, emailRoom, emailStatus, looksLikeEmail, sendAccountEmail, sendsToday, startEmailOptIn } from "./email";
import { LINK_BUCKET, LINK_CONNECTION_LIMITS, LINK_PEOPLE_ONLY, linkNotSent, makeLink, WAY_BACK_LINK_DAYS } from "./email-links";
import { followUpTextsOn } from "./follow-up-texts";
import { DEFAULT_LOCALE, isLocale, type Locale } from "./i18n/locales";
import { tFor } from "./i18n/t-for";
import type { T } from "./i18n/translate";
import { overLimit } from "./limits";
import { maskEmail } from "./mask-email";
import { declaredMinor, saidUnder18Sql, UNDER_18_MESSAGE } from "./minor-flags";
import { shortName } from "./names";
import { setMuted } from "./notification-mutes";
import { siteUrl } from "./site";

type Env = Record<string, string | undefined>;

/** What the email is logged as (email_sends): everyday mail for the day's cap. */
const WAY_BACK_EMAIL = "way_back";

/** The note that the text they asked for is there (textIsThere), logged apart: a visitor is sent one, ever. */
export const TEXT_IS_THERE_EMAIL = "way_back_text";

/**
 * What the email says it is: a link back to the chat; the same with a text set for tomorrow evening; or, that evening,
 * word that the text is there.
 */
type WayBackSays = "link" | "evening" | "texted";

/** The page an email's link opens: the secret goes after the #, which never leaves the browser that opens it. */
export const linkPage = (secret: string, env: Env = process.env): string => `${siteUrl(env)}/email/open#t=${secret}`;

/**
 * Whether a way back can be asked for here: the switch is on, texts are too (they're what the address is for), and this
 * server can send the email and sign in who opens it.
 */
export const wayBackOpen = (env: Env = process.env): boolean => wayBackOn(env) && followUpTextsOn(env) && emailConfig(env) !== null && sessionsSignable(env);

/** What an ask is refused with, ready to show. */
export type WayBackRefusal = { ok: false; status: number; error: string; message: string };

type Chat = { name: string; known: boolean; paused: boolean; closed: boolean; agent: boolean };

/** Their own chat, for an ask from it. `agent`: theirs is an agent's id. */
async function chatOf(db: Db, userId: string, threadId: string): Promise<Chat | null> {
  const { rows } = await db.query<Chat>(
    `select c.name, c.is_house as known, t.paused_at is not null as paused, ${saidUnder18Sql("t.user_id")} as closed,
            ${AGENT_SQL("t.user_id")} as agent
       from companion_threads t join characters c on c.id = t.character_id
      where t.id = $1 and t.user_id = $2 and ${knownThreadSql("t")}`,
    [threadId, userId],
  );

  return rows[0] ?? null;
}

const refusal = (status: number, error: string, message: string): WayBackRefusal => ({ ok: false, status, error, message });
const enough = (t: T) => refusal(429, "too_many_emails", t("That's enough emails for now. Try again later."));
const notAnAddress = (t: T) => refusal(422, "invalid_email", t("That doesn't look like an email address."));
const notSetUp = (t: T) => refusal(503, "email_unavailable", t("Email isn't set up here yet."));

/** The chat an ask comes from, or why it can't: not theirs, closed to somebody who said they're under 18, or paused on the help lines. */
async function openChat(db: Db, who: { userId: string; threadId: string }, t: T): Promise<Chat | WayBackRefusal> {
  const chat = await chatOf(db, who.userId, who.threadId);

  if (chat ? chat.closed : await declaredMinor(db, who.userId)) return refusal(403, "adults_only", t(UNDER_18_MESSAGE));

  if (!chat) return refusal(404, "not_found", t("Not found."));

  return chat.paused ? refusal(409, "paused", t("This conversation is paused. Carry on when you're ready.")) : chat;
}

/**
 * The email: who might have asked, what the button does, and what follows if they do nothing. With a text set for
 * tomorrow evening that is one email more, when the text comes (textIsThere), and the small print says so; after that
 * one, and after a bare link, nothing.
 */
function wayBackEmail(t: T, chat: Chat, href: string, says: WayBackSays) {
  const name = chat.known ? shortName(chat.name) : null;

  const asked =
    says === "texted"
      ? name
        ? t("Somebody, we hope you, asked {name} on Botchelor to text them this evening, and the text is there.", { name })
        : t("Somebody, we hope you, asked their character on Botchelor to text them this evening, and the text is there.")
      : says === "evening"
        ? name
          ? t("Somebody, we hope you, asked for this on Botchelor: {name} texts you tomorrow evening.", { name })
          : t("Somebody, we hope you, asked for this on Botchelor: your character texts you tomorrow evening.")
        : name
          ? t("Somebody, we hope you, asked for this on Botchelor: a link back to the chat with {name}.", { name })
          : t("Somebody, we hope you, asked for this on Botchelor: a link back to the chat with your character.");

  const subject =
    says === "texted"
      ? name
        ? t("{name} texted you", { name })
        : t("Your character texted you")
      : name
        ? t("Your chat with {name}", { name })
        : t("Your chat with your character");

  return accountMessage(
    subject,
    [asked, t("Open your chat with the button. It works once, for {n} days, on any device.", { n: WAY_BACK_LINK_DAYS })],
    { label: t("Open the chat"), href, button: true },
    says === "evening"
      ? t("If you didn't ask for this, ignore it: one more email comes when the text does, and then nothing.")
      : t("If you didn't ask for this, ignore it: nothing more is sent."),
  );
}

export type WayBackAsk = {
  userId: string;
  threadId: string;
  /** The address they typed, or null for the one the last link went to ("Send it again" on a page that only has it masked). */
  email: string | null;
  /** The connection it came from (lib/limits.ts visitorKey). */
  visitor: string | null;
  /** The page's language, which the email is in too. */
  locale: Locale;
};

/**
 * Sends the email of an address that was asked for, and says whether it went. `evening`: the chat's character is set to
 * text them tomorrow evening, and the email says so.
 */
export type SendWayBack = (evening: boolean) => Promise<boolean>;

/**
 * A guest's address: a link kept for it, and the email to send once they've been answered (`send`: app/api/companion's
 * way-back route). `sent_to` is the address masked, which is all a page is ever given of it.
 */
export async function askWayBack(db: Db, ask: WayBackAsk, env: Env = process.env, now: Date = new Date()): Promise<{ ok: true; sent_to: string; send: SendWayBack } | WayBackRefusal> {
  const made = await linkFor(db, ask, env, now);

  return made.ok ? { ok: true, sent_to: made.sent_to, send: (evening) => made.send(evening ? "evening" : "link") } : made;
}

/** The link for an address, and the email that carries it, sent when the caller says what it is. */
async function linkFor(
  db: Db,
  ask: WayBackAsk,
  env: Env,
  now: Date,
): Promise<{ ok: true; sent_to: string; send: (says: WayBackSays) => Promise<boolean> } | WayBackRefusal> {
  const t = tFor(ask.locale);

  if (!wayBackOpen(env)) return notSetUp(t);
  const chat = await openChat(db, ask, t);

  if ("ok" in chat) return chat;

  // An agent's id in a browser's cookie: whoever pressed the button would share the account with the agent.
  if (chat.agent) return refusal(403, LINK_PEOPLE_ONLY.error, LINK_PEOPLE_ONLY.message);
  const email = (ask.email ?? (await lastAddress(db, ask.userId)) ?? "").trim().toLowerCase();

  if (!looksLikeEmail(email)) return notAnAddress(t);

  if (ask.visitor !== null && (await overLimit(db, LINK_BUCKET, ask.visitor, LINK_CONNECTION_LIMITS, now))) return enough(t);

  if (!emailRoom(WAY_BACK_EMAIL, await sendsToday(db), env)) return enough(t);
  const link = await makeLink(db, { kind: "way_back", userId: ask.userId, email, threadId: ask.threadId }, now);

  if (!link) return enough(t);

  const send = async (says: WayBackSays): Promise<boolean> => {
    const off = await db.query(`select 1 where ${addressOffSql("$1")}`, [email]);

    if (off.rows.length) return false;
    const kind = says === "texted" ? TEXT_IS_THERE_EMAIL : WAY_BACK_EMAIL;
    const went = await sendAccountEmail(db, ask.userId, kind, email, wayBackEmail(t, chat, linkPage(link.secret, env), says), env);

    // `when` is left out (undefined) of the first email's count: lib/analytics.ts track drops it.
    if (went === "sent") track("way_back_sent", { who: "guest", when: says === "texted" ? "text" : undefined });
    else await linkNotSent(db, link.id);

    return went === "sent";
  };

  return { ok: true, sent_to: maskEmail(email), send };
}

/**
 * The text a visitor asked for is in their chat, and the link sent to the address they gave was never pressed: one note
 * to that address, with a new link in it. The first email's own words were "{name} texts you tomorrow evening", and
 * without this the text is kept only in a browser they may never open again: whoever gave an address and went on
 * talking, with the email unopened, would hear nothing.
 *
 *  - It says a text is there and never what the text says: the address is still nobody's for sure.
 *  - One per visitor, ever (`email_sends`, TEXT_IS_THERE_EMAIL). After it nothing goes to the address until its button
 *    is pressed, and then it's an account's, whose texts come by email like anybody's (lib/email.ts emailNow).
 *  - It's a link like any other: the address's and the visitor's limits hold it (lib/email-links.ts), an address whose
 *    owner turned our email off gets none, and neither does a chat that's closed or paused.
 *  - It goes where the first email couldn't be sent too (the day's cap, the provider down): they gave the address all
 *    the same, and this is then the one email it gets.
 *
 * Returns whether it went.
 */
export async function textIsThere(db: Db, who: { userId: string; threadId: string }, env: Env = process.env, now: Date = new Date()): Promise<boolean> {
  if (!wayBackOpen(env) || (await hasAccount(db, who.userId))) return false;

  const { rows } = await db.query<{ email: string | null; unopened: boolean | null; noted: boolean; locale: string | null }>(
    `select newest.email, newest.used_at is null as unopened,
            exists (select 1 from email_sends s where s.user_id = $1 and s.kind = $3) as noted,
            (select p.locale from companion_prefs p where p.user_id = $1) as locale
       from (select 1) one
       left join lateral (select l.email, l.used_at from email_links l
                           where l.user_id = $1 and l.thread_id = $2 and l.kind = 'way_back' order by l.created_at desc limit 1) newest on true`,
    [who.userId, who.threadId, TEXT_IS_THERE_EMAIL],
  );

  const found = rows[0];

  if (!found?.email || !found.unopened || found.noted) return false;
  const locale = isLocale(found.locale) ? found.locale : DEFAULT_LOCALE;
  const made = await linkFor(db, { ...who, email: found.email, visitor: null, locale }, env, now);

  return made.ok ? made.send("texted") : false;
}

/**
 * "Email me a link", typed with an address that no account has, by somebody who gave it to a character and never
 * pressed the link (or found the email after its three days): another link to that chat. It's what the page of a dead
 * link tells them to do (app/email/open), and until 2026-12-29 the sign-in card then answered "a link is on its way"
 * and none came, because there was no account to sign in to yet. Held by the address's limits like any link, so typing
 * a stranger's address here sends them no more than the chat's own box would. Returns whether it went.
 */
export async function chatLinkAgain(db: Db, address: string, locale: Locale, env: Env = process.env, now: Date = new Date()): Promise<boolean> {
  if (!wayBackOpen(env)) return false;
  const email = address.trim().toLowerCase();

  // The newest chat this address was given in whose visitor is still a visitor: an account's chat is signed in to.
  const { rows } = await db.query<{ user_id: string; thread_id: string }>(
    `select l.user_id, l.thread_id from email_links l
      where l.email = $1 and l.kind = 'way_back' and l.used_at is null and l.thread_id is not null
        and not exists (select 1 from accounts a where a.user_id = l.user_id and coalesce(a.handle, a.email, a.google_sub, a.password_hash) is not null)
      order by l.created_at desc limit 1`,
    [email],
  );

  const pending = rows[0];

  if (!pending) return false;
  const made = await linkFor(db, { userId: pending.user_id, threadId: pending.thread_id, email, visitor: null, locale }, env, now);

  return made.ok ? made.send("link") : false;
}

/** The address this visitor's newest link went to. */
async function lastAddress(db: Db, userId: string): Promise<string | null> {
  const { rows } = await db.query<{ email: string }>(`select email from email_links where user_id = $1 and kind = 'way_back' order by created_at desc limit 1`, [userId]);

  return rows[0]?.email ?? null;
}

/**
 * For the page of a link that no longer works: the chat this visitor last asked a link for, still theirs, and where that
 * link went (masked), so the page can send another. By this browser's own session, never by the link. Null: nothing to send again.
 */
export async function lastAsked(db: Db, userId: string, env: Env = process.env): Promise<{ thread: string; sent_to: string } | null> {
  if (!wayBackOpen(env)) return null;

  const { rows } = await db.query<{ thread: string; email: string }>(
    `select t.id as thread, l.email from email_links l join companion_threads t on t.id = l.thread_id and t.user_id = l.user_id
      where l.user_id = $1 and l.kind = 'way_back' and ${knownThreadSql("t")} and not ${saidUnder18Sql("l.user_id")} order by l.created_at desc limit 1`,
    [userId],
  );

  return rows[0] ? { thread: rows[0].thread, sent_to: maskEmail(rows[0].email) } : null;
}

/**
 * The same ask from somebody signed in: their account's email notifications (lib/email.ts startEmailOptIn), on at once at
 * the account's own address and confirmed by a link at any other. `email` null: their own address, or with `again` the
 * one still waiting to be confirmed.
 */
export async function askAccountEmail(
  db: Db,
  ask: { userId: string; threadId: string; email: string | null; again: boolean; locale: Locale },
  env: Env = process.env,
  now: Date = new Date(),
): Promise<{ ok: true; status: "on" | "pending"; sent_to: string } | WayBackRefusal> {
  const t = tFor(ask.locale);
  const chat = await openChat(db, ask, t);

  if ("ok" in chat) return chat;
  // Asking for their texts by email undoes having turned that kind of notice off: with it off, none would come.
  await setMuted(db, ask.userId, "texts", false);
  const { status, email: kept, own_email: own } = await emailStatus(db, ask.userId);
  const asked = (ask.email ?? (ask.again ? kept : null) ?? own ?? "").trim().toLowerCase();

  // Asked for again where it's on already: startEmailOptIn would have them confirm it a second time.
  if (status === "on" && kept?.toLowerCase() === asked) return { ok: true, status, sent_to: maskEmail(asked) };

  // Somebody else's address, which its owner turned our email off for: it isn't written to because it was typed here,
  // and the answer is the one any other address gets.
  if (asked !== own?.toLowerCase() && looksLikeEmail(asked)) {
    const off = await db.query(`select 1 from email_prefs quiet where lower(quiet.email) = $1 and quiet.user_id <> $2 and quiet.status = 'off' and quiet.confirmed_at is not null`, [asked, ask.userId]);

    if (off.rows.length) {
      // Kept as waiting, the way a send would leave it, so their own settings don't tell the two apart.
      await db.query(
        `insert into email_prefs (user_id, email, status, confirmed_at) values ($1, $2, 'pending', null)
         on conflict (user_id) do update set email = excluded.email, status = 'pending', confirmed_at = null, updated_at = now()`,
        [ask.userId, asked],
      );

      return { ok: true, status: "pending", sent_to: maskEmail(asked) };
    }
  }
  const r = await startEmailOptIn(db, ask.userId, asked || null, env, now.getTime());

  if (r.ok) {
    track("way_back_sent", { who: "account" });

    return { ok: true, status: r.status, sent_to: maskEmail(asked) };
  }

  if (r.error === "invalid_email") return notAnAddress(t);

  if (r.error === "too_many_confirmations") return enough(t);

  if (r.error === "email_unavailable") return notSetUp(t);

  return refusal(r.status, r.error, t("Couldn't send the email right now. Try again in a few minutes."));
}

/**
 * Whether this chat went on somewhere else because its email's button was pressed there: `visitor` is who this browser was
 * until then (lib/http.ts endedVisitorFromRequest), and the chat was that visitor's, wherever it is now.
 */
export async function openedElsewhere(db: Db, visitor: string | null, threadId: string): Promise<boolean> {
  if (!visitor) return false;

  const { rows } = await db.query(
    `select 1 from email_links l join companion_threads t on t.id = $2
      where l.user_id = $1 and l.kind = 'way_back' and l.used_at is not null
        and t.user_id in (l.user_id, (select a.user_id from account_aliases a where a.alias_id = l.user_id)) limit 1`,
    [visitor, threadId],
  );

  return rows.length > 0;
}
