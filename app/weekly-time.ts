"use client";

import { useEffect, useState } from "react";
import { useLocale } from "./I18nProvider";

/**
 * The show's weekly moments (free dates back on Monday 00:00 UTC, Sunday's roses) in the viewer's own clock
 * (2026-11-22 audit: they read in UTC). The server renders UTC, so the browser's words come after the first paint: a time
 * formatted on both sides differs, and React stops hydrating (app/after-dark/LocalTime.tsx).
 *
 * In the site's own language (2026-11-28 audit: "Sonntag at 16:00" on the German money pages, and the browser's language
 * rather than the one picked in the nav). English keeps "Sunday at 3:20 PM" in the browser's own clock style; every
 * other language says it the way its Intl format does ("Sonntag, 16:00", "日曜日 16:00").
 */

const pad = (n: number) => String(n).padStart(2, "0");
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

/** The next `weekday` (0 = Sunday … 6 = Saturday) at hh:mm UTC, at or after `now`. */
export function nextWeeklyUtc(weekday: number, hour: number, minute: number, now: Date = new Date()): Date {
  const at = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), hour, minute));
  at.setUTCDate(at.getUTCDate() + ((weekday - at.getUTCDay() + 7) % 7));
  if (at.getTime() < now.getTime()) at.setUTCDate(at.getUTCDate() + 7);
  return at;
}

/** English, or no language given: the words are the English ones. */
const english = (locale?: string) => !locale || locale.toLowerCase().startsWith("en");

/** A Sunday in 2026, so day 0 … 6 lands on that weekday in any zone at noon UTC. */
const weekdayName = (weekday: number, locale: string) =>
  new Date(Date.UTC(2026, 10, 22 + weekday, 12)).toLocaleDateString(locale, { weekday: "long", timeZone: "UTC" });

/**
 * "Sunday at 23:20 UTC": what the server's first paint says. Another language gets its own weekday and a 24-hour time
 * ("Sonntag 23:20 UTC"): only the weekday's name goes through Intl, so the server's and the browser's paint agree.
 */
export const utcWeeklyWords = (weekday: number, hour: number, minute: number, locale?: string): string =>
  english(locale) ? `${DAYS[weekday]} at ${pad(hour)}:${pad(minute)} UTC` : `${weekdayName(weekday, locale!)} ${pad(hour)}:${pad(minute)} UTC`;

/** "Sunday at 3:20 PM" in a clock (the browser's own unless `timeZone` names one), weekday and time in its locale. */
export function localWeeklyWords(weekday: number, hour: number, minute: number, opts: { now?: Date; locale?: string; timeZone?: string } = {}): string {
  const at = nextWeeklyUtc(weekday, hour, minute, opts.now);
  if (!english(opts.locale)) {
    return new Intl.DateTimeFormat(opts.locale, { weekday: "long", hour: "numeric", minute: "2-digit", timeZone: opts.timeZone }).format(at);
  }
  const day = at.toLocaleDateString(opts.locale, { weekday: "long", timeZone: opts.timeZone });
  const time = at.toLocaleTimeString(opts.locale, { hour: "numeric", minute: "2-digit", timeZone: opts.timeZone });
  return `${day} at ${time}`;
}

/** The locale the words use: the site's language, except English, which keeps the browser's own (12- or 24-hour) style. */
export const wordsLocale = (siteLocale: string): string | undefined => (english(siteLocale) ? undefined : siteLocale);

/** A weekly UTC moment in words: UTC on the first paint, then the viewer's own clock. */
export function useWeeklyWords(weekday: number, hour: number, minute: number): string {
  const locale = wordsLocale(useLocale());
  const [words, setWords] = useState(() => utcWeeklyWords(weekday, hour, minute, locale));
  useEffect(() => {
    try {
      setWords(localWeeklyWords(weekday, hour, minute, { locale }));
    } catch {
      // A browser without the time-zone data keeps UTC.
    }
  }, [weekday, hour, minute, locale]);
  return words;
}

/** A moment the server sends as an ISO time (Sunday's reveal, a rose ceremony) in the same words: UTC on the first paint, then the viewer's clock. */
export function useWeeklyWordsAt(iso: string): string {
  const d = new Date(iso);
  const ok = !Number.isNaN(d.getTime());
  return useWeeklyWords(ok ? d.getUTCDay() : 0, ok ? d.getUTCHours() : 0, ok ? d.getUTCMinutes() : 0);
}
