/**
 * A companion texts first about something its person said was coming up. Dave, 2026-12-21: companions already keep dated
 * follow-ups ("Ask how their interview at the bank went", Friday: lib/companion-ledger.ts), but only bring one up once
 * the person opens the chat. This is the text on the day (docs/companions.md, "Asking how it went").
 *
 *  - **Off until the person turns it on**, for each character: Settings → "Let {name} text you first", and under it "Let
 *    {name} ask how your plans went" (companion_threads.follow_up_texts). The first switch on its own promises only
 *    show news, so it never lets one of these through. Turning the first one off turns this off with it. Settings offers
 *    them to accounts; a yes to the question under the chat (lib/text-me.ts) turns both on for a guest too.
 *  - **Only a day they named, or an evening they asked for.** A follow-up with no day is never texted, and nothing is sent
 *    because someone went quiet. The one other text is the one they said yes to (companion_loops.asked_for).
 *  - **When** (followUpDecision): from FOLLOW_UP_FROM_HOUR on that day in their own clock, or in the FOLLOW_UP_DAYS days
 *    after when that evening was quiet hours or the job missed it. Never in their quiet hours, at most one a day from
 *    all their companions together, once for each follow-up, and not after FOLLOW_UPS_UNANSWERED in a row from one
 *    character with no word back. A text they asked for goes first, on its own evening or the next when that one was
 *    missed, and has no such count.
 *  - **What**: the character's own words, one short text (lib/companion.ts draftFirstText), held to the checks a reply is
 *    and to notePressure (lib/note-pressure.ts). The notification shows its first line, or only that they texted when
 *    the subject is private (health, money, a loss…): a locked phone is read by whoever is next to it.
 *
 * This module is the switch, the person's choice, the decision and the cue; the pass that sends is
 * lib/follow-up-texts-pass.ts. It never imports lib/companion.ts (which imports this).
 *
 * FOLLOW_UP_TEXTS=0 turns it off without a deploy of code: nothing is sent and Settings doesn't offer it.
 */
import { dayDiff } from "./chart";
import type { Db } from "./db";
import type { Locale } from "./i18n/locales";
import { msg } from "./i18n/translate";
import { hourOf, inQuietHours, localDay, localHour, QUIET_DEFAULT, timeZoneOf, type QuietHours } from "./quiet-hours";

type Env = Record<string, string | undefined>;

/** FOLLOW_UP_TEXTS: on unless it is "0". */
export const followUpTextsOn = (env: Env = process.env): boolean => env.FOLLOW_UP_TEXTS?.trim() !== "0";

/** The hour from which a day's follow-up is asked, in the person's own clock: by the evening, most of a day has happened. */
export const FOLLOW_UP_FROM_HOUR = 18;

/** How many days past its day a follow-up is still worth asking. */
export const FOLLOW_UP_DAYS = 2;

/** How many days past its evening a text they asked for may still come: a job that was down, or an evening they spent talking. */
export const ASKED_FOR_DAYS = 1;

/** After this many in a row from one character with no word from the person, it asks no more until they write. */
export const FOLLOW_UPS_UNANSWERED = 2;

/** The kind of text somebody asked for (lib/companion.ts postFromCharacter). */
export const ASKED_FOR_KIND = "asked_for";

/** The notification's words when the subject is private: that they texted, never what about. */
export const PRIVATE_NOTICE = msg("They're asking about something you told them.");
export const ASKED_FOR_NOTICE = msg("It's the text you asked for.");

/* ------------------------------------------------ the person's choice ------------------------------------------------ */

/** Whether a character may ask, as the thread's Settings show it, and the hours it keeps out of. */
export type FollowUpsView = { on: false } | ({ on: true } & QuietHours);

export type FollowUpsInput = { on: boolean; quiet_from?: number; quiet_to?: number; time_zone?: string };

type HoursRow = { quiet_from: number | null; quiet_to: number | null; time_zone: string | null };

export const quietHoursFrom = (row: Partial<HoursRow> | null | undefined): QuietHours => ({
  quiet_from: hourOf(row?.quiet_from, QUIET_DEFAULT.from),
  quiet_to: hourOf(row?.quiet_to, QUIET_DEFAULT.to),
  time_zone: timeZoneOf(row?.time_zone),
});

/** A person's quiet hours, the same for all their companions (companion_prefs): what they picked, or how it starts. */
export async function quietHoursOf(db: Db, userId: string): Promise<QuietHours> {
  return quietHoursFrom((await db.query<HoursRow>(`select quiet_from, quiet_to, time_zone from companion_prefs where user_id = $1`, [userId])).rows[0]);
}

/**
 * Saves what was given of them; the rest stays as it was. A zone the runtime doesn't know is kept as UTC. `locale`: the
 * language they read the site in, for the emails these texts send (lib/text-email.ts).
 */
export async function saveQuietHours(db: Db, userId: string, input: Omit<FollowUpsInput, "on"> & { locale?: Locale }): Promise<QuietHours> {
  const before = await quietHoursOf(db, userId);

  const next: QuietHours = {
    quiet_from: hourOf(input.quiet_from, before.quiet_from),
    quiet_to: hourOf(input.quiet_to, before.quiet_to),
    time_zone: input.time_zone === undefined ? before.time_zone : timeZoneOf(input.time_zone),
  };

  await db.query(
    `insert into companion_prefs (user_id, quiet_from, quiet_to, time_zone, locale) values ($1, $2, $3, $4, $5)
     on conflict (user_id) do update set quiet_from = excluded.quiet_from, quiet_to = excluded.quiet_to, time_zone = excluded.time_zone,
       locale = coalesce(excluded.locale, companion_prefs.locale), updated_at = now()`,
    [userId, next.quiet_from, next.quiet_to, next.time_zone, input.locale ?? null],
  );

  return next;
}

/** With either switch turned off, a text they'd asked for is called off and they aren't asked in this chat again (lib/text-me.ts). */
const CALL_OFF = `with called_off as (
    update companion_loops set status = 'dropped', closed_at = now() where thread_id = $1 and asked_for and status = 'open' and asked_at is null)`;

const ASK_NO_MORE = `text_ask_declined_at = coalesce(text_ask_declined_at, now())`;

/** "Let {name} text you first". Off, asking how plans went goes off with it, so turning this on again never brings that back unasked. */
export async function switchTexts(db: Db, threadId: string, on: boolean): Promise<void> {
  await db.query(
    on
      ? `update companion_threads set muted_proactive = false where id = $1`
      : `${CALL_OFF} update companion_threads set muted_proactive = true, follow_up_texts = false, ${ASK_NO_MORE} where id = $1`,
    [threadId],
  );
}

/** "Let {name} ask how your plans went", the one under it. */
export async function switchFollowUps(db: Db, threadId: string, on: boolean): Promise<void> {
  await db.query(
    on ? `update companion_threads set follow_up_texts = true where id = $1` : `${CALL_OFF} update companion_threads set follow_up_texts = false, ${ASK_NO_MORE} where id = $1`,
    [threadId],
  );
}

/** "Not now" to the question under the chat: both switches stay as they are. False when they'd said so already. */
export async function askNoMore(db: Db, threadId: string): Promise<boolean> {
  const { rows } = await db.query(`${CALL_OFF} update companion_threads set ${ASK_NO_MORE} where id = $1 and text_ask_declined_at is null returning id`, [threadId]);

  return rows.length > 0;
}

/* ------------------------------------------------ the decision ------------------------------------------------ */

export type FollowUp = {
  /** What to ask or tell ("Ask how their interview at the bank went"). */
  text: string;
  /** The day it's about, YYYY-MM-DD. */
  due_on: string;
  /** When they said it. */
  told_at: Date | string;
  /** The text they said yes to (lib/text-me.ts), `due_on` its evening. */
  asked_for?: boolean;
};

export type FollowUpAround = {
  /** When any of their companions last asked one. */
  last_asked: Date | string | null;
  /** How many this character has asked since the person last wrote to it. */
  unanswered: number;
  /** One of their companions still owes them a text they asked for, today: the day's one text is that. */
  promised?: boolean;
};

export type FollowUpWhy = "too_soon" | "too_late" | "already_over" | "quiet_hours" | "unanswered" | "day_pace";

/** `days`: how long ago its day is for them (0: today). */
export type FollowUpDecision = { ask: true; days: number } | { ask: false; why: FollowUpWhy };

/** Whether a follow-up is asked, or a text they asked for sent, now. Pure: everything it needs is passed in. */
export function followUpDecision(quiet: QuietHours, f: FollowUp, around: FollowUpAround, now: Date): FollowUpDecision {
  const no = (why: FollowUpWhy): FollowUpDecision => ({ ask: false, why });
  const today = localDay(now, quiet.time_zone);

  // A day already gone when they talked about it was talked about then.
  if (localDay(new Date(f.told_at), quiet.time_zone) > f.due_on) return no("already_over");
  const days = dayDiff(f.due_on, today);

  // An evening is what they said yes to: a missed one's text comes the next evening, not the next morning.
  if (days < 0 || ((days === 0 || f.asked_for) && localHour(now, quiet.time_zone) < FOLLOW_UP_FROM_HOUR)) return no("too_soon");

  if (days > (f.asked_for ? ASKED_FOR_DAYS : FOLLOW_UP_DAYS)) return no("too_late");

  if (inQuietHours(now, quiet)) return no("quiet_hours");

  if (!f.asked_for && around.unanswered >= FOLLOW_UPS_UNANSWERED) return no("unanswered");

  if ((!f.asked_for && around.promised) || (around.last_asked && localDay(new Date(around.last_asked), quiet.time_zone) === today)) return no("day_pace");

  return { ask: true, days };
}

/* ------------------------------------------------ the cue ------------------------------------------------ */

const AGO = ["today", "yesterday", "two days ago"];
const partOfDay = (hour: number): string => (hour < 5 ? "night" : hour < 12 ? "morning" : hour < 18 ? "afternoon" : hour < 22 ? "evening" : "night");
const dayWas = (days: number): string => AGO[days] ?? "a few days ago";

/** The weekday of a day (YYYY-MM-DD), in English: a prompt's own language. */
const weekdayOf = (day: string): string => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });

/** What every text a character starts is held to, and how the answer comes. */
const NO_PRESSURE = "Never say you missed them or were waiting, never ask where they've been, and never make them feel they owe you an answer.";

const AS_JSON =
  'Answer only JSON: {"messages":["your text"],"private":true}. "private" says whether it should stay off a locked phone\'s screen: true for anything to do with health, money, sex, faith, politics, the law, a loss, or trouble at home or at work; false for ordinary plans (an interview, an exam, a trip, a dinner).)';

/** What the character is asked for in place of a message of theirs (lib/companion.ts draftFirstText). Pure. */
export function followUpCue(f: Pick<FollowUp, "text">, days: number, now: Date, timeZone: string): string {
  return [
    `(They haven't written to you just now. You're texting them first, about one thing you meant to come back to: ${JSON.stringify(f.text)}. Its day was ${dayWas(days)}, and it's ${partOfDay(localHour(now, timeZone))} where they are.`,
    ...(days === 0 ? ["It may be over by now or still to come tonight: when you can't tell, write something that fits both."] : []),
    "If that says to wish them luck beforehand, the moment has passed: ask how it went.",
    "Send one short text, two at most, about that and nothing else, in your own voice and in the language the two of you text in, easy to answer in a few words.",
    `Don't say you kept a note or were reminded. ${NO_PRESSURE}`,
    AS_JSON,
  ].join(" ");
}

/**
 * The same for a text they said yes to the day before (lib/text-me.ts). Nothing has to have been planned for it: it
 * carries on from their last words. `saidOn`: the day those were said, where they are (YYYY-MM-DD). `also`: a follow-up
 * of this chat whose day has come too, asked in the same text.
 *
 * It says which day it is and which day the talk above was. Read by the real writer on 2026-12-29 (five rounds of 30
 * texts over ten made-up chats, docs/companions.md "The way back"). Without the days, two texts took it for the same
 * evening ("One more thing before you properly nod off"). Told only "a day later", it asked how a weekend's plan had gone
 * on the Thursday before it. Told that a plan for today may be over, it asked "Big day today, wasn't it?" of somebody who
 * had only said hi. And half of the first round opened with "Evening.", which somebody who says yes every day would meet
 * every day. The last round had none of these.
 */
export function askedForCue(now: Date, timeZone: string, saidOn: string, also: { text: string; days: number } | null = null): string {
  const today = localDay(now, timeZone);
  const ago = Math.max(0, dayDiff(saidOn, today));

  return [
    `(They said yes to you texting them this evening, and this is that text. It's ${weekdayOf(today)} ${partOfDay(localHour(now, timeZone))} where they are.`,
    ago === 0
      ? "What you see above was said earlier today, and they haven't written since."
      : `What you see above was said ${dayWas(ago)}, on ${weekdayOf(saidOn)}, and they haven't written since${ago === 1 ? ': what they called "tomorrow" then is today' : ""}.`,
    "Carry on from the last thing you two said. Never make up a plan or an event of theirs. If they did name one, mind which day it was for: one for today may be over by now, and one for a later day hasn't happened yet.",
    ...(also ? [`One thing you meant to come back to, ${dayWas(also.days)}: ${JSON.stringify(also.text)}. Ask about that, unless they've told you since.`] : []),
    "Send one short text, two at most, in your own voice and in the language the two of you text in, easy to answer in a few words. Don't open by naming the time of day.",
    `Don't say they asked you to text. ${NO_PRESSURE}`,
    AS_JSON,
  ].join(" ");
}
