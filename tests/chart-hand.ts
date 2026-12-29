/** What the relationship chart's tests share: letters to measure with, a reader, and a chart from a few lines. */
import { english } from "@/lib/i18n/translate";
import type { Locale } from "@/lib/i18n/locales";
import { tFor } from "@/lib/i18n/t-for";
import { fromList, wordsOf, type Reader } from "@/lib/relationship-chart/list";
import type { Chart, Hand } from "@/lib/relationship-chart/model";
import { letters } from "@/lib/relationship-chart/text";

export const IN_ENGLISH: Reader = { t: english, locale: "en" };

export const readerIn = (locale: Locale): Reader => ({ t: tFor(locale), locale });

/** Letters about as wide as the site's own: a test has no canvas to measure with. */
function wide(letter: string): number {
  if (/[\u3000-\u9fff\uac00-\ud7af\uff00-\uffef]|\p{Extended_Pictographic}/u.test(letter)) return 1;

  if (/[A-Z]/.test(letter)) return 0.68;

  return /[ilj.,'’‘:;|! ]/.test(letter) ? 0.28 : 0.54;
}

export const handIn = ({ t }: Reader): Hand => ({
  width: (text, font) => letters(text).reduce((sum, letter) => sum + wide(letter), 0) * Number(/([\d.]+)px/.exec(font)?.[1]),
  display: "Fraunces",
  body: "Inter",
  says: (tie) => wordsOf(tie, t),
});

export const nameIn = (chart: Pick<Chart, "people">, id: string) => chart.people.find((p) => p.id === id)?.name;

/** A chart's feelings as short lines, in the order they're in. */
export const told = (chart: Pick<Chart, "people" | "ties">) => chart.ties.map((t) => `${nameIn(chart, t.a)} ${t.both ? "<->" : "->"} ${nameIn(chart, t.b)} [${t.kind}] ${t.words}`.trim());

export const charted = (list: string, reader = IN_ENGLISH): Chart => {
  const { title, people, ties } = fromList(list, reader);

  return { title, people, ties, hand: false };
};
