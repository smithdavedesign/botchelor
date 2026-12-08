import type { Db } from "./db";
import { leadVerdicts, verdictsSince } from "./ceremony";
import { leadAndSuitors } from "./season-cast";
import { ceremonySundays, nextCeremonySunday, type SeasonFormatDef } from "./season-format";
import { seasonIdOf } from "./season-window";

/*
 * Date cards and the two-on-one (2026-12-08, Dave "do all 6"). On television each week opens with date cards: who gets
 * a one-on-one with the lead, and one week a two-on-one, two suitors on one date where one leaves with the rose and the
 * other goes home. Here every lead date the lobby deals is a one-on-one (lib/suitor-due.ts deals each suitor once before
 * anyone gets a second), and the Watch card lists the week's cards: who has had theirs, who is still waiting.
 *
 * The two-on-one: on the Wednesday before a ceremony, from the second week on (week one is everyone's first date) and
 * while four or more suitors are in, the two the lead's week ranks lowest by Wednesday morning date the lead back to back
 * (the day's first two deals). Whoever's date ends better keeps the rose (the week's date rose: safe Sunday); the other
 * goes home at the ceremony, and the audience's save can't change that. The dates themselves are ordinary dates: the
 * engine decides their endings as ever, nothing here touches one.
 */

const DAY_MS = 86_400_000;
const dayId = (d: Date): string => d.toISOString().slice(0, 10);

/** The two-on-one's day for the ceremony on `heldOn` (pure): its Wednesday, or null in week one or on the finale. */
export function twoOnOneDayFor(def: SeasonFormatDef, heldOn: string, now: Date): string | null {
  const days = ceremonySundays(def, now);
  const i = days.indexOf(heldOn);
  if (i < 1 || i === days.length - 1) return null;
  return dayId(new Date(Date.parse(`${heldOn}T00:00:00Z`) - 4 * DAY_MS));
}

/** This week's two-on-one day (pure), from the next ceremony. */
export function twoOnOneDay(def: SeasonFormatDef, now: Date): string | null {
  const heldOn = nextCeremonySunday(def, now);
  return heldOn ? twoOnOneDayFor(def, heldOn, now) : null;
}

export type TwoOnOne = {
  day: string;
  /** The two suitors, the first one dealt first. */
  pair: [string, string];
  /** Once both dates have aired: who kept the rose and who goes home Sunday. */
  kept: string | null;
  sent: string | null;
};

/** Who won a two-on-one (pure): the pair's verdicts on its day, worst first (lib/ceremony.ts leadVerdicts). Null until both dated. */
export function twoOnOneOutcome(day: readonly { suitor: string; dates: number }[]): { kept: string; sent: string } | null {
  if (day.length < 2 || day.some((v) => v.dates === 0)) return null;
  return { sent: day[0].suitor, kept: day[day.length - 1].suitor };
}

/**
 * The two-on-one for the ceremony on `heldOn` (the next one when left out), or null: no lead, week one, the finale, fewer
 * than four suitors. The pair is fixed by the verdicts before its day starts, so every read that day agrees.
 */
export async function twoOnOne(db: Db, def: SeasonFormatDef, now: Date, heldOn: string | null = nextCeremonySunday(def, now)): Promise<TwoOnOne | null> {
  const cast = leadAndSuitors(now);
  if (!def.lead || !cast || !heldOn) return null;
  const day = twoOnOneDayFor(def, heldOn, now);
  if (!day) return null;
  const dayStart = new Date(`${day}T00:00:00Z`);
  // Who was in on the morning of the day: a suitor sent home Sunday is already out of `cast`, and a bombshell who walked
  // in after it (lib/bombshell.ts) wasn't there yet. Four or more for one.
  const later = await import("./bombshell").then((m) => m.bombshellImmune(db, seasonIdOf(now), dayStart));
  const morning = cast.suitors.filter((s) => !later.has(s));
  if (morning.length < 4) return null;
  const since = await verdictsSince(db, seasonIdOf(now), heldOn, false, now);
  const before = await leadVerdicts(db, cast.lead, morning, since, dayStart);
  if (before.length < 2) return null;
  const pair: [string, string] = [before[0].suitor, before[1].suitor];
  const outcome = now >= dayStart ? twoOnOneOutcome(await leadVerdicts(db, cast.lead, pair, dayStart, new Date(Math.min(now.getTime(), dayStart.getTime() + DAY_MS)))) : null;
  return { day, pair, kept: outcome?.kept ?? null, sent: outcome?.sent ?? null };
}

/** The week's date cards (pure): each suitor still in, and whether they've had their one-on-one with the lead this week. */
export function dateCards(suitors: readonly string[], dated: ReadonlySet<string>): { id: string; dated: boolean }[] {
  return suitors.map((id) => ({ id, dated: dated.has(id) }));
}
