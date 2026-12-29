/**
 * "Want {name} to text you tomorrow evening?" (2026-12-28; docs/companions.md, "The way back"): the one question under a
 * chat, what a Yes sets, and what's true once a text is coming. Of 13 guests in 45 days none wrote to a character again
 * half a day later, so it's asked after the first exchange, of a guest and somebody signed in alike.
 *
 *  - **One Yes, one evening.** It turns on Settings' two switches (lib/follow-up-texts.ts), keeps their time zone, and leaves
 *    one row for the evening (companion_loops.asked_for) named after the chat and the day, so pressing twice asks once. The
 *    text is written on the evening by lib/follow-up-texts-pass.ts.
 *  - **Never a promise that can't be kept.** Nothing is asked in a chat that is closed, paused or in a scene, when their
 *    quiet hours take the whole evening, or when another companion texts them that evening: it's one a day from all of them.
 *  - **Not now is for good** in that chat, and so is turning its texts off in Settings.
 *  - **People only.** An agent's id is never asked, and can't say yes.
 *
 * What the question hangs on is one row, read beside the thread's own (TEXT_ME_SQL), so the chat waits on nothing more.
 * Off with WAY_BACK=0 or FOLLOW_UP_TEXTS=0. It never imports lib/companion.ts, which imports this.
 */
import { AGENT_SQL, CREDENTIAL_SQL } from "./account-claim";
import { track } from "./analytics";
import { addDays } from "./chart";
import { wayBackOn, type TextMeView, type TextMeWay } from "./companion-shared";
import type { Db } from "./db";
import { emailConfig } from "./email";
import { ASKED_FOR_DAYS, askNoMore, FOLLOW_UP_FROM_HOUR, followUpTextsOn, quietHoursFrom, saveQuietHours, switchFollowUps, switchTexts } from "./follow-up-texts";
import type { Locale } from "./i18n/locales";
import { tFor } from "./i18n/t-for";
import type { T } from "./i18n/translate";
import { maskEmail } from "./mask-email";
import { pushKeys } from "./push";
import { HOURS_OF_DAY, localDay, localHour, quietAt, type QuietHours } from "./quiet-hours";
import { wayBackOpen } from "./way-back";

type Env = Record<string, string | undefined>;

export const textMeOn = (env: Env = process.env): boolean => wayBackOn(env) && followUpTextsOn(env);

/* ------------------------------------------------ the evening ------------------------------------------------ */

/** The hour a new day starts at, to somebody still up: at one in the morning "tomorrow evening" is the evening after they've slept. */
const DAY_FROM_HOUR = 5;

/** The day (YYYY-MM-DD) it is for somebody, as they'd say it. */
function theirDay(now: Date, timeZone: string): string {
  const day = localDay(now, timeZone);

  return localHour(now, timeZone) < DAY_FROM_HOUR ? addDays(day, -1) : day;
}

/** The day whose evening "tomorrow evening" is, said now. */
export const tomorrowEvening = (now: Date, timeZone: string): string => addDays(theirDay(now, timeZone), 1);

/** Whether any of an evening's hours from `hour` on is outside their quiet hours. */
const eveningFrom = (hour: number, quiet: QuietHours): boolean => HOURS_OF_DAY.some((h) => h >= FOLLOW_UP_FROM_HOUR && h >= hour && !quietAt(h, quiet));

/** The day a text asked for on `due` still comes: its own, or the next once that evening has gone by without it. Null: no more. */
export function comesOn(due: string, quiet: QuietHours, now: Date): string | null {
  const today = localDay(now, quiet.time_zone);

  for (let late = 0; late <= ASKED_FOR_DAYS; late++) {
    const day = addDays(due, late);

    if (day >= today && eveningFrom(day === today ? localHour(now, quiet.time_zone) : 0, quiet)) return day;
  }

  return null;
}

/* ------------------------------------------------ what it hangs on ------------------------------------------------ */

export type TextMeRow = {
  quiet_from: number | null;
  quiet_to: number | null;
  time_zone: string | null;
  account: boolean;
  own_email: string | null;
  email: string | null;
  email_status: "pending" | "on" | "off" | null;
  link_to: string | null;
  link_asked: boolean;
  muted: boolean;
  push: boolean;
  telegram: boolean;
  discord: boolean;
  agent: boolean;
  declined: boolean;
  /** The texts asked for that haven't come and still may, in any of their chats. */
  coming: { thread: string; due: string }[];
  /** When the last one asked for in this chat came. */
  came_at: string | Date | null;
};

/** An agent's id in a browser, never an account an agent also works for. */
const isAgent = (row: Pick<TextMeRow, "agent" | "account">): boolean => row.agent && !row.account;

/**
 * One row about a thread ($1) and whose it is ($2) at a moment ($3), each part of it by an index. `beside`: more columns
 * for a query that already runs.
 */
export const textMeSql = (beside = ""): string => `
  select ${beside}
         p.quiet_from, p.quiet_to, p.time_zone,
         ${CREDENTIAL_SQL("who.id")} as account, a.email as own_email, e.email, e.status as email_status,
         (select l.email from email_links l where l.user_id = who.id and l.kind = 'way_back' and l.used_at is null and l.replaced_at is null and l.expires_at > $3::timestamptz) as link_to,
         exists (select 1 from email_links l where l.user_id = who.id and l.kind = 'way_back') as link_asked,
         exists (select 1 from notification_mutes m where m.user_id = who.id and m.type = 'texts') as muted,
         exists (select 1 from push_subscriptions s where s.user_id = who.id) as push,
         exists (select 1 from telegram_links x where x.user_id = who.id and x.chat_id is not null) as telegram,
         exists (select 1 from discord_links x where x.user_id = who.id and x.discord_id is not null and x.channel_id is not null) as discord,
         ${AGENT_SQL("who.id")} as agent,
         (select t.text_ask_declined_at is not null from companion_threads t where t.id = $1) as declined,
         (select coalesce(jsonb_agg(jsonb_build_object('thread', l.thread_id, 'due', l.due_on)), '[]'::jsonb)
            from companion_loops l join companion_threads t on t.id = l.thread_id
           where t.user_id = who.id and l.asked_for and l.status = 'open' and l.asked_at is null
             and t.follow_up_texts and not t.muted_proactive and t.paused_at is null) as coming,
         (select max(l.asked_at) from companion_loops l where l.thread_id = $1 and l.asked_for) as came_at
    from (select $2::text as id) who
    left join companion_prefs p on p.user_id = who.id
    left join accounts a on a.user_id = who.id
    left join email_prefs e on e.user_id = who.id`;

/** The day the text they asked for in this chat comes, or null for none. */
function comingTo(threadId: string, row: TextMeRow, quiet: QuietHours, now: Date): string | null {
  for (const c of row.coming) {
    const day = c.thread === threadId ? comesOn(c.due, quiet, now) : null;

    if (day) return day;
  }

  return null;
}

/** What stands between them and a text from this chat tomorrow evening, if anything: their quiet hours, or another companion's text. */
function inTheWay(threadId: string, row: TextMeRow, quiet: QuietHours, now: Date): "quiet_evening" | "evening_taken" | null {
  if (!eveningFrom(0, quiet)) return "quiet_evening";
  const evening = tomorrowEvening(now, quiet.time_zone);

  return row.coming.some((c) => c.thread !== threadId && comesOn(c.due, quiet, now) === evening) ? "evening_taken" : null;
}

const eveningOf = (day: string, quiet: QuietHours, now: Date): TextMeView["evening"] => (day > theirDay(now, quiet.time_zone) ? "tomorrow" : "this");

/** Where a text reaches them besides the page (lib/companion.ts postFromCharacter): a muted type of notice is neither pushed nor emailed. */
async function waysOf(row: TextMeRow, env: Env): Promise<TextMeWay[]> {
  const ways: [TextMeWay, boolean][] = [
    ["email", !row.muted && row.email_status === "on" && emailConfig(env) !== null],
    ["telegram", row.telegram && (await import("./telegram")).telegramOn(env)],
    ["discord", row.discord && (await import("./discord-app")).discordAppOn(env)],
    ["push", !row.muted && row.push && pushKeys(env) !== null],
  ];

  return ways.flatMap(([way, on]) => (on ? [way] : []));
}

/**
 * The line under a chat, or null for none. `open`: not closed, not paused, and not in a scene. `answered`: they've
 * written, and the last word is the character's. `last_said`: when they last wrote.
 */
export async function textMeOf(
  row: TextMeRow,
  chat: { id: string; open: boolean; answered: boolean; last_said: string | Date | null },
  now: Date = new Date(),
  env: Env = process.env,
): Promise<TextMeView | null> {
  if (!textMeOn(env) || !chat.open || isAgent(row)) return null;
  const quiet = quietHoursFrom(row);
  const day = comingTo(chat.id, row, quiet, now);
  const since = chat.last_said !== null && row.came_at !== null && new Date(chat.last_said) > new Date(row.came_at);

  // Asked once more after a text they asked for, and only once they've answered it.
  if (!day && (row.declined || !chat.answered || (row.came_at !== null && !since) || inTheWay(chat.id, row, quiet, now))) return null;
  const reaches = await waysOf(row, env);
  const canEmail = !reaches.includes("email") && (row.account ? emailConfig(env) !== null : wayBackOpen(env));
  const sentTo = row.account ? (row.email_status === "pending" ? row.email : null) : row.link_to;

  return {
    state: day ? "set" : row.came_at === null ? "ask" : "again",
    evening: day ? eveningOf(day, quiet, now) : "tomorrow",
    reaches,
    can_email: canEmail,
    own_email: row.account && canEmail && row.own_email ? maskEmail(row.own_email) : null,
    sent_to: sentTo && maskEmail(sentTo),
    extra_given: !row.account && row.link_asked,
  };
}

/* ------------------------------------------------ a Yes ------------------------------------------------ */

/** The row's words, for the character's own prompt (lib/companion-ledger.ts ledgerForPrompt) and the person's export. */
const ASKED_FOR = "Text them in the evening, as they asked you to.";

/** Why no text was set, ready to show. */
type NotSet = { ok: false; status: number; error: string; message: string };

const refusal = (status: number, error: string, message: string): NotSet => ({ ok: false, status, error, message });

/** What's in the way, said to somebody whose page was older than that (nobody is asked while it's there). */
const inTheWaySaid = (what: NonNullable<ReturnType<typeof inTheWay>>, t: T): NotSet =>
  what === "quiet_evening"
    ? refusal(409, what, t("Your quiet hours take up the whole evening. You can change them in Settings."))
    : refusal(409, what, t("Another character is texting you that evening, and it's one text a day."));

/**
 * They want that text: by the button, or by saying where it should reach them (the chat's way-back route). Both switches
 * on, their time zone and language kept, and one row for tomorrow evening, unless a text is coming to this chat already.
 * The caller has seen that the chat is theirs and open.
 */
export async function askForText(
  db: Db,
  a: { userId: string; threadId: string; time_zone?: string; locale: Locale },
  now: Date = new Date(),
  env: Env = process.env,
): Promise<{ ok: true; evening: TextMeView["evening"] } | NotSet> {
  const t = tFor(a.locale);

  if (!textMeOn(env)) return refusal(404, "not_found", t("Not found."));
  const row = (await db.query<TextMeRow>(textMeSql(), [a.threadId, a.userId, now.toISOString()])).rows[0];

  // i18n-ok: only an agent reads it.
  if (!row || isAgent(row)) return refusal(403, "people_only", "This is for people, in a browser.");
  const quiet = quietHoursFrom({ ...row, time_zone: a.time_zone ?? row.time_zone });
  const coming = comingTo(a.threadId, row, quiet, now);
  const blocked = coming ? null : inTheWay(a.threadId, row, quiet, now);

  if (blocked) return inTheWaySaid(blocked, t);
  await saveQuietHours(db, a.userId, { time_zone: a.time_zone, locale: a.locale });

  if (coming) return { ok: true, evening: eveningOf(coming, quiet, now) };
  await switchTexts(db, a.threadId, true);
  await switchFollowUps(db, a.threadId, true);
  const day = tomorrowEvening(now, quiet.time_zone);

  const { rows } = await db.query(
    `with older as (update companion_loops set status = 'dropped', closed_at = $5 where thread_id = $2 and id <> $1 and asked_for and status = 'open' and asked_at is null),
          asked as (update companion_threads set text_ask_declined_at = null where id = $2)
     insert into companion_loops (id, thread_id, text, due_on, asked_for, created_at) values ($1, $2, $3, $4::date, true, $5)
     on conflict (id) do update set status = 'open', closed_at = null where companion_loops.asked_at is null
     returning id`,
    [`${a.threadId}:${day}`, a.threadId, ASKED_FOR, day, now.toISOString()],
  );

  // That evening's text has come already: their clock moved since.
  if (!rows.length) return inTheWaySaid("evening_taken", t);
  track("companion_text_asked", { answer: "yes", who: row.account ? "account" : "guest" });

  return { ok: true, evening: "tomorrow" };
}

/** "Not now", or "No thanks" to another: this chat doesn't ask again. Settings' switches stay as they are. */
export async function noTextAsked(db: Db, threadId: string, who: "guest" | "account"): Promise<void> {
  if (await askNoMore(db, threadId)) track("companion_text_asked", { answer: "not_now", who });
}
