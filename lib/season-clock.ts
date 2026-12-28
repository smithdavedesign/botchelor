/**
 * Where in the season tonight is, and what a season is called, in the reader's language. The bar under the header
 * (app/SeasonBanner.tsx), the seasons index and the season's own page say it in these words, by one count
 * (lib/season-format.ts seasonArc), so no two of them disagree.
 *
 * The season's last night has words of its own: "Last night" alone is also yesterday evening, and that is what all seven
 * translations had made of it.
 */
import { MONTHLY_FROM, seasonLabel } from "./season-window";
import type { SeasonArc } from "./season-format";
import type { T } from "./i18n/translate";

/** The days left, for a wide bar or a sentence of its own ("3 days to the finale"), and for a phone ("3 days left"). */
type ClockWords = { long: string; short: string };

const startOf = (seasonId: string): Date => new Date(`${seasonId}T00:00:00.000Z`);

export function clockWords({ left, to }: Pick<SeasonArc, "left" | "to">, t: T): ClockWords {
  const days = left === 1 ? t("{n} day", { n: left }) : t("{n} days", { n: left });
  const short = left === 1 ? t("1 day left") : t("{days} left", { days });

  if (to === "end") {
    if (left === 0) return { long: t("Last night of the season"), short: t("The last night") };

    return { long: left === 1 ? t("1 day left in the season") : t("{days} left in the season", { days }), short };
  }

  if (left === 0) return { long: t("The finale is tonight"), short: t("Finale tonight") };

  return { long: t("{days} to the finale", { days }), short };
}

/** A season's name in the reader's language: "December 2026", or "week of Oct 12" for one of the first, weekly ones. */
export function seasonWords(seasonId: string, t: T, locale: string): string {
  if (locale === "en") return seasonLabel(seasonId);

  const start = startOf(seasonId);

  if (start.getTime() >= MONTHLY_FROM) return start.toLocaleDateString(locale, { month: "long", year: "numeric", timeZone: "UTC" });

  return t("week of {date}", { date: start.toLocaleDateString(locale, { month: "short", day: "numeric", timeZone: "UTC" }) });
}

/** The month a season runs in, on its own: "December". */
export const seasonMonthWords = (seasonId: string, locale: string): string => startOf(seasonId).toLocaleDateString(locale, { month: "long", timeZone: "UTC" });
