// The season in the reader's language (lib/season-clock.ts): the bar under the header on every page of the show said
// "Noch 3 days" and "December 2026" in seven languages, and would have said "yesterday evening" on the season's last night.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import SeasonBanner from "@/app/SeasonBanner";
import { LOCALES, type Locale } from "@/lib/i18n/locales";
import { tFor } from "@/lib/i18n/server";
import { english } from "@/lib/i18n/translate";
import { clockWords, seasonMonthWords, seasonWords } from "@/lib/season-clock";
import { seasonFormat } from "@/lib/season-format";

const def = seasonFormat("botchelor");

/** The bar's words, a space between its parts, and what a screen reader hears of it. */
const bar = (at: string, locale: Locale) => {
  const html = renderToStaticMarkup(createElement(SeasonBanner, { now: new Date(at), def, format: "The Botchelor", next: "Bot Island", t: tFor(locale), locale }));

  return { words: html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(), heard: /aria-label="([^"]*)"/.exec(html)?.[1] ?? "" };
};

describe("the season's bar in every language", () => {
  const DECEMBER = {
    en: { month: "December 2026", night: "Night 31 of 31", three: "3 days left in the season", last: "Last night of the season", january: "January" },
    es: { month: "diciembre de 2026", night: "Noche 31 de 31", three: "Quedan 3 días de temporada", last: "Última noche de la temporada", january: "enero" },
    pt: { month: "dezembro de 2026", night: "Noite 31 de 31", three: "Faltam 3 dias para o fim da temporada", last: "Última noite da temporada", january: "janeiro" },
    fr: { month: "décembre 2026", night: "Soirée 31 sur 31", three: "Encore 3 jours dans la saison", last: "Dernière soirée de la saison", january: "janvier" },
    de: { month: "Dezember 2026", night: "Abend 31 von 31", three: "Noch 3 Tage in der Staffel", last: "Letzter Abend der Staffel", january: "Januar" },
    ja: { month: "2026年12月", night: "31夜中31夜目", three: "シーズン残り3日", last: "シーズン最後の夜", january: "1月" },
    ko: { month: "2026년 12월", night: "31밤 중 31번째 밤", three: "시즌 3일 남음", last: "시즌의 마지막 밤", january: "1월" },
    id: { month: "Desember 2026", night: "Malam 31 dari 31", three: "Sisa 3 hari di musim ini", last: "Malam terakhir musim ini", january: "Januari" },
  } satisfies Record<Locale, Record<string, string>>;

  it.each(LOCALES)("%s", (locale) => {
    const want = DECEMBER[locale];
    const three = bar("2026-12-28T12:00:00Z", locale);
    const last = bar("2026-12-31T12:00:00Z", locale);

    for (const said of [three, last]) {
      expect(said.words).toContain(want.month);
      expect(said.heard).toContain(want.month);
      expect(said.words).toContain(`${want.january}: Bot Island`);
    }

    expect(three.words).toContain(want.three);
    expect(three.heard).toContain(want.three);
    expect(last.words).toContain(want.last);
    expect(last.heard).toContain(want.last);
    expect(last.heard).toContain(want.night);

    if (locale !== "en") expect(`${three.words} ${three.heard} ${last.words} ${last.heard}`).not.toMatch(/\bdays?\b|\bnights?\b|December|January|\bleft\b|season/i);
  });

  it("counts one day as one", () => {
    expect(LOCALES.map((locale) => clockWords({ left: 1, to: "end" }, tFor(locale)).short)).toEqual(["1 day left", "Queda 1 día", "Falta 1 dia", "Encore 1 jour", "Noch 1 Tag", "残り1日", "1일 남음", "Sisa 1 hari"]);
  });
});

describe("a season's name", () => {
  it("is its month, or for the first ones, a week each, the week", () => {
    expect([seasonWords("2026-12-01", english, "en"), seasonWords("2026-10-12", english, "en")]).toEqual(["December 2026", "week of Oct 12"]);
    expect([seasonWords("2026-12-01", tFor("fr"), "fr"), seasonWords("2026-10-12", tFor("fr"), "fr")]).toEqual(["décembre 2026", "semaine du 12 oct."]);
    expect(seasonMonthWords("2026-12-01", "de")).toBe("Dezember");
  });
});
