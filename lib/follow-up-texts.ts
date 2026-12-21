/**
 * A companion texts first about something its person said was coming up. Dave, 2026-12-21: companions already keep dated
 * follow-ups ("Ask how their interview at the bank went", Friday: lib/companion-ledger.ts), but only bring one up once
 * the person opens the chat. This is the text on the day (docs/companions.md, "Asking how it went").
 *
 *  - **Off until the person turns it on**, for each character: Settings → "Let {name} text you first", and under it "Let
 *    {name} ask how your plans went" (companion_threads.follow_up_texts). The first switch on its own promises only
 *    show news, so it never lets one of these through. Turning the first one off turns this off with it. Accounts only.
 *  - **Only a day they named.** A follow-up with no day is never texted, and nothing is sent because someone went quiet.
 *  - **When** (followUpDecision): from FOLLOW_UP_FROM_HOUR on that day in their own clock, or in the FOLLOW_UP_DAYS days
 *    after when that evening was quiet hours or the job missed it. Never in their quiet hours, at most one a day from
 *    all their companions together, once for each follow-up, and not after FOLLOW_UPS_UNANSWERED in a row from one
 *    character with no word back.
 *  - **What**: the character's own words, one short text (lib/companion.ts draftFirstText), held to the checks a reply is
 *    and to notePressure (lib/note-pressure.ts). The notification shows its first line, or only that they texted when
 *    the subject is private (health, money, a loss…): a locked phone is read by whoever is next to it.
 *
 * This module is the switch, the person's choice, the decision and the cue; the pass that sends is
 * lib/follow-up-texts-pass.ts. It never imports lib/companion.ts (which imports this).
 *
 * FOLLOW_UP_TEXTS=0 turns it off without a deploy of code: nothing is sent and Settings doesn't offer it.
 */
import type { Db } from "./db";
import { hourOf, inQuietHours, localDay, localHour, QUIET_DEFAULT, timeZoneOf, type QuietHours } from "./quiet-hours";

type Env = Record<string, string | undefined>;

/** FOLLOW_UP_TEXTS: on unless it is "0". */
export const followUpTextsOn = (env: Env = process.env): boolean => env.FOLLOW_UP_TEXTS?.trim() !== "0";

/** The hour from which a day's follow-up is asked, in the person's own clock: by the evening, most of a day has happened. */
export const FOLLOW_UP_FROM_HOUR = 18;

/** How many days past its day a follow-up is still worth asking. */
export const FOLLOW_UP_DAYS = 2;

/** After this many in a row from one character with no word from the person, it asks no more until they write. */
export const FOLLOW_UPS_UNANSWERED = 2;

/** The notification's words when the subject is private: that they texted, never what about. */
export const PRIVATE_NOTICE = "They're asking about something you told them.";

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

/** Saves what was given of them; the rest stays as it was. A zone the runtime doesn't know is kept as UTC. */
export async function saveQuietHours(db: Db, userId: string, input: Omit<FollowUpsInput, "on">): Promise<QuietHours> {
  const before = await quietHoursOf(db, userId);

  const next: QuietHours = {
    quiet_from: hourOf(input.quiet_from, before.quiet_from),
    quiet_to: hourOf(input.quiet_to, before.quiet_to),
    time_zone: input.time_zone === undefined ? before.time_zone : timeZoneOf(input.time_zone),
  };

  await db.query(
    `insert into companion_prefs (user_id, quiet_from, quiet_to, time_zone) values ($1, $2, $3, $4)
     on conflict (user_id) do update set quiet_from = excluded.quiet_from, quiet_to = excluded.quiet_to, time_zone = excluded.time_zone, updated_at = now()`,
    [userId, next.quiet_from, next.quiet_to, next.time_zone],
  );

  return next;
}

/* ------------------------------------------------ the decision ------------------------------------------------ */

export type FollowUp = {
  /** What to ask or tell ("Ask how their interview at the bank went"). */
  text: string;
  /** The day it's about, YYYY-MM-DD. */
  due_on: string;
  /** When they said it. */
  told_at: Date | string;
};

export type FollowUpAround = {
  /** When any of their companions last asked one. */
  last_asked: Date | string | null;
  /** How many this character has asked since the person last wrote to it. */
  unanswered: number;
};

export type FollowUpWhy = "too_soon" | "too_late" | "already_over" | "quiet_hours" | "unanswered" | "day_pace";

/** `days`: how long ago its day is for them (0: today). */
export type FollowUpDecision = { ask: true; days: number } | { ask: false; why: FollowUpWhy };

const daysBetween = (from: string, to: string): number => Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);

/** Whether a follow-up is asked now. Pure: everything it needs is passed in. */
export function followUpDecision(quiet: QuietHours, f: FollowUp, around: FollowUpAround, now: Date): FollowUpDecision {
  const no = (why: FollowUpWhy): FollowUpDecision => ({ ask: false, why });
  const today = localDay(now, quiet.time_zone);

  // A day already gone when they talked about it was talked about then.
  if (localDay(new Date(f.told_at), quiet.time_zone) > f.due_on) return no("already_over");
  const days = daysBetween(f.due_on, today);

  if (days < 0 || (days === 0 && localHour(now, quiet.time_zone) < FOLLOW_UP_FROM_HOUR)) return no("too_soon");

  if (days > FOLLOW_UP_DAYS) return no("too_late");

  if (inQuietHours(now, quiet)) return no("quiet_hours");

  if (around.unanswered >= FOLLOW_UPS_UNANSWERED) return no("unanswered");

  if (around.last_asked && localDay(new Date(around.last_asked), quiet.time_zone) === today) return no("day_pace");

  return { ask: true, days };
}

/* ------------------------------------------------ the cue ------------------------------------------------ */

const AGO = ["today", "yesterday", "two days ago"];
const partOfDay = (hour: number): string => (hour < 5 ? "night" : hour < 12 ? "morning" : hour < 18 ? "afternoon" : hour < 22 ? "evening" : "night");

/** What the character is asked for in place of a message of theirs (lib/companion.ts draftFirstText). Pure. */
export function followUpCue(f: Pick<FollowUp, "text">, days: number, now: Date, timeZone: string): string {
  return [
    `(They haven't written to you just now. You're texting them first, about one thing you meant to come back to: ${JSON.stringify(f.text)}. Its day was ${AGO[days] ?? "a few days ago"}, and it's ${partOfDay(localHour(now, timeZone))} where they are.`,
    ...(days === 0 ? ["It may be over by now or still to come tonight: when you can't tell, write something that fits both."] : []),
    "If that says to wish them luck beforehand, the moment has passed: ask how it went.",
    "Send one short text, two at most, about that and nothing else, in your own voice and in the language the two of you text in, easy to answer in a few words.",
    "Don't say you kept a note or were reminded. Never say you missed them or were waiting, never ask where they've been, and never make them feel they owe you an answer.",
    'Answer only JSON: {"messages":["your text"],"private":true}. "private" says whether it should stay off a locked phone\'s screen: true for anything to do with health, money, sex, faith, politics, the law, a loss, or trouble at home or at work; false for ordinary plans (an interview, an exam, a trip, a dinner).)',
  ].join(" ");
}
