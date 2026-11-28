"use client";

import { useWeeklyWords, useWeeklyWordsAt } from "./weekly-time";

/**
 * A weekly moment of the show in a server page's words (app/weekly-time.ts): "Monday at 00:00 UTC" as sent, then the
 * viewer's own day and time ("Sunday at 4:00 PM") once the page is up. For /pricing and /shop's "free dates come back"
 * (2026-11-22 audit: they read in UTC).
 */
export default function WeeklyTime({ weekday, hour = 0, minute = 0 }: { weekday: number; hour?: number; minute?: number }) {
  return <>{useWeeklyWords(weekday, hour, minute)}</>;
}

/** The same for a moment sent as an ISO time ("Sunday at 3:20 PM" in the viewer's clock once the page is up). */
export function WeeklyAt({ iso }: { iso: string }) {
  return <>{useWeeklyWordsAt(iso)}</>;
}
