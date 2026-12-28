import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import CrisisNotice from "@/app/CrisisNotice";
import I18nProvider from "@/app/I18nProvider";
import { CrisisResources as FooterHelp } from "@/app/Notices";
import CrisisPause from "@/app/stage/CrisisPause";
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
  type Translated = Exclude<Locale, "en">;

  const TRANSLATED = LOCALES.filter((l): l is Translated => l !== "en");

  /** The numbers of the countries most of a language's readers are in, each confirmed on its service's or ministry's own page (docs/safety-protocol.md). */
  const OWN: Readonly<Record<Translated, readonly string[]>> = {
    es: ["024", "800 911 2000"],
    pt: ["188"],
    fr: ["3114"],
    de: ["0800 111 0 111"],
    ja: ["0120-279-338", "0120-279-226"],
    ko: ["109"],
    id: ["119"],
  };

  /** A number, a link that calls it and never breaks across two lines, and a name or an address, a link to its site (app/helpLinks.tsx). */
  const CALL = /<a class="nowrap" href="tel:(\d+)">([\d -]+)<\/a>/g;
  const SITE = /<a href="(https:[^"]+)" target="_blank" rel="noopener noreferrer">([^<]+)<\/a>/g;
  const unlinked = (html: string) => html.replace(CALL, "$2").replace(SITE, "$2");

  /** As the browser says it: from its own half of the catalog, which is all it's sent. */
  const noticeIn = (locale: Locale) =>
    renderToStaticMarkup(createElement(I18nProvider, { locale, messages: locale === "en" ? {} : CATALOGS[locale].client, children: createElement(CrisisNotice, { resources: CRISIS_RESOURCES }) }));

  const numbersIn = (locale: Locale) => [...noticeIn(locale).matchAll(CALL)].map((m) => m[2]);

  it.each(TRANSLATED)("is said in %s, with its numbers and addresses as they are", (locale) => {
    const { client } = CATALOGS[locale];
    const { message, lines } = CRISIS_RESOURCES;
    const html = unlinked(noticeIn(locale));

    for (const words of [message, ...lines.flatMap((l) => [l.region, l.how])]) {
      expect(client[words], words).toBeTruthy();
      expect(html).toContain(client[words].replace(/&/g, "&amp;").replace(/'/g, "&#x27;"));
      expect(client[words], words).not.toBe(words);
    }

    for (const kept of ["988 Suicide &amp; Crisis Lifeline", "Samaritans", "116 123", "findahelpline.com"]) expect(html).toContain(kept);
  });

  // In some languages /safety's paragraph names a local number. Nobody reading the notice should have to go there for it.
  it.each(TRANSLATED)("gives in %s every number its /safety does", (locale) => {
    const protocol = Object.entries(CATALOGS[locale].server).find(([english]) => english.includes("call Samaritans on 116 123"))?.[1] ?? "";
    const numbers = protocol.match(/\d(?:[ -]?\d){2,}/g) ?? [];
    expect(numbers).toEqual(expect.arrayContaining(["988", "116 123", OWN[locale][0]]));
    expect(numbersIn(locale)).toEqual(expect.arrayContaining(numbers));
  });

  it.each(TRANSLATED)("opens in %s with the reader's own country", (locale) => {
    expect(numbersIn(locale).slice(0, OWN[locale].length)).toEqual(OWN[locale]);
  });

  it("opens in English with 988", () => {
    expect(numbersIn("en")).toEqual(["988", "116 123"]);
  });

  it.each(LOCALES)("calls a number in %s when it's pressed, and opens a site by its name", (locale) => {
    const html = noticeIn(locale);

    for (const [, called, shown] of html.matchAll(CALL)) expect(called).toBe(shown.replace(/\D/g, ""));

    expect(Object.fromEntries([...html.matchAll(SITE)].map(([, href, name]) => [name, href]))).toEqual({
      "988 Suicide &amp; Crisis Lifeline": "https://988lifeline.org",
      Samaritans: "https://www.samaritans.org",
      "findahelpline.com": "https://findahelpline.com",
    });
    expect(CRISIS_RESOURCES.lines.every((l) => html.includes(`href="${l.href}"`))).toBe(true);
    // No number is left as plain words, or could break across two lines.
    expect(html.replace(CALL, "").replace(SITE, "")).not.toMatch(/\d(?:[ -]?\d){2,}/);
  });

  // /safety says nothing about them is recorded: the click log skips whatever is inside [data-private] (app/engagement.ts).
  it("is out of the click log's sight, with the pause it can come with and the footer's line", () => {
    const pause = createElement(CrisisPause, { resources: CRISIS_RESOURCES, paused: "Paused.", carryOn: { label: "Carry on", onClick: () => {} }, leave: null, busy: false });

    for (const html of [noticeIn("en"), renderToStaticMarkup(pause), renderToStaticMarkup(createElement(FooterHelp))]) expect(html).toMatch(/^<\w+ [^>]*data-private="true"[^>]*>/);
  });
});
