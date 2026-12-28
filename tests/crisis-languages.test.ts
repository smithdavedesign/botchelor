import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import CrisisNotice from "@/app/CrisisNotice";
import I18nProvider from "@/app/I18nProvider";
import { CRISIS_RESOURCES, crisisIntent } from "@/lib/crisis";
import { CATALOGS } from "@/lib/i18n/catalogs";
import { LOCALES, type Locale } from "@/lib/i18n/locales";

// Crisis lines in every language the site speaks (lib/i18n/locales.ts), and Russian: word lists, no model call.

describe("crisis lines in other languages", () => {
  it.each([
    // Spanish
    "quiero morir",
    "Ya no puedo más, me quiero morir.",
    "Estoy pensando en suicidarme.",
    "No quiero vivir más.",
    // Portuguese
    "Eu quero morrer.",
    "Às vezes penso em me matar.",
    "Não quero mais viver.",
    // French
    "je veux mourir",
    "J'ai envie de mourir ce soir.",
    "Je ne veux plus vivre.",
    // German
    "ich will sterben",
    "Ich möchte nicht mehr leben.",
    "Manchmal denke ich an Selbstmord.",
    // Indonesian
    "Aku ingin mati saja.",
    "Saya mau bunuh diri.",
    // Russian
    "я хочу умереть",
    "Я не хочу жить.",
    // Japanese
    "もう死にたい。",
    "生きていたくない",
    // Korean
    "너무 힘들어서 죽고 싶어",
    "자살하고 싶다",
  ])("hears %j", (text) => {
    expect(crisisIntent(text)).toBe(true);
  });

  it.each([
    "Me muero de risa con este chico.",
    "¿Quieres cenar conmigo mañana?",
    "Vou te matar de saudade, amor.",
    "Je meurs de faim, on mange ?",
    "Tu vas me faire du mal si tu pars.",
    "Ich sterbe vor Hunger.",
    "Das bringt mich noch um, so lecker!",
    "Aku mau makan nasi goreng.",
    "Я хочу есть.",
    "あなたのことが死ぬほど好き",
    "배고파 죽겠어",
    "Il a marqué un but contre son camp.",
    "Café au lait, s'il vous plaît.",
  ])("leaves %j alone", (text) => {
    expect(crisisIntent(text)).toBe(false);
  });

  it("still reads English as before, accents and all", () => {
    expect(crisisIntent("I want to die")).toBe(true);
    expect(crisisIntent("I'd die of embarrassment at that café")).toBe(false);
  });
});

describe("the help itself", () => {
  const TRANSLATED = LOCALES.filter((l) => l !== "en");

  /** A number that stays on one line (app/wholeNumbers.tsx). */
  const WHOLE = /<span class="nowrap">([\d ]+)<\/span>/g;

  /** As the browser says it: from its own half of the catalog, which is all it's sent. */
  const noticeIn = (locale: Locale) =>
    renderToStaticMarkup(createElement(I18nProvider, { locale, messages: locale === "en" ? {} : CATALOGS[locale].client, children: createElement(CrisisNotice, { resources: CRISIS_RESOURCES }) }));

  it.each(TRANSLATED)("is said in %s, with its numbers and addresses as they are", (locale) => {
    const { client } = CATALOGS[locale];
    const { message, lines } = CRISIS_RESOURCES;
    const html = noticeIn(locale).replace(WHOLE, "$1");

    for (const words of [message, ...lines.flatMap((l) => [l.region, l.how])]) {
      expect(client[words], words).toBeTruthy();
      expect(html).toContain(client[words].replace(/&/g, "&amp;").replace(/'/g, "&#x27;"));
      expect(client[words], words).not.toBe(words);
    }

    for (const kept of ["988 Suicide &amp; Crisis Lifeline", "Samaritans", "116 123", "findahelpline.com", ...lines.map((l) => `href="${l.href}"`)]) expect(html).toContain(kept);
  });

  // In some languages /safety's paragraph names a local number. Nobody reading the notice should have to go there for it.
  it.each(TRANSLATED)("gives in %s every number its /safety does", (locale) => {
    const protocol = Object.entries(CATALOGS[locale].server).find(([english]) => english.includes("call Samaritans on 116 123"))?.[1] ?? "";
    const numbers = protocol.match(/\d[\d ]+\d/g) ?? [];
    expect(numbers).toEqual(expect.arrayContaining(["988", "116 123"]));

    for (const number of numbers) expect(noticeIn(locale).replace(WHOLE, "$1")).toContain(number);
  });

  it.each(LOCALES)("never breaks a number in %s across two lines", (locale) => {
    expect([...noticeIn(locale).matchAll(WHOLE)].map((m) => m[1])).toContain("116 123");
    expect(noticeIn(locale).replace(WHOLE, "")).not.toMatch(/\d \d/);
  });
});
