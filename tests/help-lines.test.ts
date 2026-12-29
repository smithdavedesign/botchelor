// Who can help somebody who was hurt (lib/help-lines.ts): which reply it stands under, what it says in every language, as
// the card in a chat, on /safety and written out for another app, and the button under it that deletes what was said.
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import CrisisNotice, { crisisFrom } from "@/app/CrisisNotice";
import HurtHelp from "@/app/companion/[id]/HurtHelp";
import I18nProvider from "@/app/I18nProvider";
import { linkSafety } from "@/app/safetyLink";
import SafetyPage from "@/app/safety/page";
import { CRISIS_RESOURCES } from "@/lib/crisis";
import { helpDue, helpInFull, helpUnder, HURT_RESOURCES, HURT_RESOURCES_BRIEF, UNDER_18_LINES } from "@/lib/help-lines";
import { HURT_REFUSED } from "@/lib/hurt";
import { CATALOGS } from "@/lib/i18n/catalogs";
import { LOCALES, type Locale } from "@/lib/i18n/locales";
import { tFor } from "@/lib/i18n/t-for";
import { translator } from "@/lib/i18n/translate";
import { wordsFile } from "@/lib/i18n/words-file";
import { UNDER_18_MESSAGE } from "@/lib/minor-flags";
import { aBrowser, inUse } from "./in-use";

/** The visitor's language, as /safety finds it in the request. */
const visitor = vi.hoisted(() => ({ locale: "en" }));

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers({ "x-bz-locale": visitor.locale }) }));

type Translated = Exclude<Locale, "en">;

const TRANSLATED = LOCALES.filter((l): l is Translated => l !== "en");

/** What a reader in each language finds first, for somebody who was hurt and for somebody under 18 (docs/safety-protocol.md says where each was read). */
const OWN: Readonly<Record<Locale, { hurt: readonly string[]; young: readonly string[] }>> = {
  en: { hurt: ["800-799-7233", "88788", "800-656-4673", "64673", "0808 2000 247", "0808 500 2222", "1800 341 900", "1800 77 8888"], young: ["800-422-4453", "0800 1111", "1800 66 66 66"] },
  es: { hurt: ["079", "144", "155", "1455", "100", "016"], young: ["800 911 2000", "102", "141", "147", "116 111"] },
  pt: { hurt: ["180", "800 202 148"], young: ["100", "116 111"] },
  fr: { hurt: ["3919", "0 800 05 95 95", "116 006", "1 800 363-9010", "1 888 933-9007", "0800 30 030", "142"], young: ["119", "1 800 263-2266", "103", "147"] },
  de: { hurt: ["116 016", "0800 222 555", "142"], young: ["116 111", "147"] },
  ja: { hurt: ["0120-279-889", "#8891"], young: ["0120-99-7777", "189"] },
  ko: { hurt: ["1366"], young: ["1388"] },
  id: { hurt: ["129", "08111-129-129"], young: ["129", "08111-129-129"] },
};

/** A number, a link that never breaks across two lines, and a name, a link to its site (app/helpLinks.tsx). */
const NUMBER = /<a class="nowrap" href="([^"]+)">([^<]+)<\/a>/g;
const SITE = /<a href="https:[^"]+" target="_blank" rel="noopener noreferrer">([^<]+)<\/a>/g;

const numbersIn = (html: string) => [...html.matchAll(NUMBER)].map((m) => m[2]);
const unlinked = (html: string) => html.replace(NUMBER, "$2").replace(SITE, "$1");
const escaped = (words: string) => words.replace(/&/g, "&amp;").replace(/'/g, "&#x27;");

/** As the browser says it: from its own half of the catalog, which is all it's sent. */
const said = (locale: Locale, children: ReactNode) => createElement(I18nProvider, { locale, words: wordsFile(locale)?.path ?? null, children });

const cardIn = (locale: Locale) => renderToStaticMarkup(said(locale, createElement(CrisisNotice, { resources: HURT_RESOURCES, standing: true })));

/** One part of /safety, from its id to the next card or heading. */
async function partOf(id: string, locale: Locale): Promise<string> {
  visitor.locale = locale;
  const page = renderToStaticMarkup(await SafetyPage());
  visitor.locale = "en";

  return page.slice(page.indexOf(`id="${id}"`)).split("</section>")[0];
}

describe("the numbers", () => {
  it.each(TRANSLATED)("are said in %s, all of it, from the browser's half", (locale) => {
    const { client } = CATALOGS[locale];
    const t = translator(client, locale);
    const html = unlinked(cardIn(locale));

    for (const words of [HURT_RESOURCES.message, ...HURT_RESOURCES.lines.flatMap((l) => [l.region, l.how])]) {
      expect(client[words], words).toBeTruthy();
      expect(client[words], words).not.toBe(words);
      expect(html).toContain(escaped(t(words)));
    }

    expect(client[HURT_RESOURCES_BRIEF.message]).toBeTruthy();
  });

  it.each(LOCALES)("open in %s with the reader's own country, in the chat and on /safety", async (locale) => {
    const { hurt, young } = OWN[locale];

    expect(numbersIn(cardIn(locale)).slice(0, hurt.length)).toEqual(hurt);
    expect(numbersIn(await partOf("hurt", locale)).slice(0, hurt.length)).toEqual(hurt);
    expect(numbersIn(await partOf("under-18", locale)).slice(0, young.length)).toEqual(young);
  });

  it.each(LOCALES)("are each a link in %s: called, or written to where a call does nothing", async (locale) => {
    const html = [cardIn(locale), await partOf("hurt", locale), await partOf("under-18", locale)].join("");

    for (const [, href, shown] of html.matchAll(NUMBER)) {
      const written = { "88788": "sms:88788?&amp;body=START", "64673": "sms:64673?&amp;body=HOPE", "08111-129-129": "https://wa.me/628111129129", "1388": "sms:1388" }[shown];
      expect(href, shown).toBe(written ?? `tel:${encodeURIComponent(shown.replace(/[^\d#]/g, ""))}`);
    }

    // No number is left as plain words, or could break across two lines.
    expect(html.replace(NUMBER, "").replace(SITE, "").replace(/<a [^>]*>/g, "")).not.toMatch(/\d(?:[ -]?\d){2,}/);
  });

  it("asks a phone to dial Japan's # and not to drop what follows it", () => {
    expect(cardIn("ja")).toContain('href="tel:%238891">#8891</a>');
  });
});

describe("the card", () => {
  it("is no alarm where it stands in the thread, and is out of the click log's sight", () => {
    expect(cardIn("en")).toMatch(/^<aside [^>]*data-private="true"[^>]*>/);
    expect(cardIn("en")).not.toContain('role="alert"');
    expect(renderToStaticMarkup(said("en", createElement(CrisisNotice, { resources: CRISIS_RESOURCES })))).toContain('role="alert"');
  });

  it("says the refusal it comes with first", () => {
    const html = renderToStaticMarkup(said("en", createElement(CrisisNotice, { resources: HURT_RESOURCES_BRIEF, said: HURT_REFUSED.texting })));

    expect(html.indexOf("isn&#x27;t your fault")).toBeGreaterThan(-1);
    expect(html.indexOf("isn&#x27;t your fault")).toBeLessThan(html.indexOf("800-799-7233"));
  });

  it("is read from its own field of an answer, and from nothing else", () => {
    const answer = { hurt_resources: HURT_RESOURCES_BRIEF };

    expect(crisisFrom(answer, "hurt_resources")).toEqual(HURT_RESOURCES_BRIEF);
    expect(crisisFrom(answer)).toBeNull();
    expect(crisisFrom({ hurt_resources: { message: "x" } }, "hurt_resources")).toBeNull();
    expect(crisisFrom(null, "hurt_resources")).toBeNull();
  });

  describe("and its button", () => {
    const open = (o: { onDelete?: () => void } = {}) => {
      aBrowser();
      const onClose = vi.fn();
      const page = inUse(said("en", createElement(HurtHelp, { name: "Dex", busy: false, onClose, ...o })));
      const press = (label: string) => page.fire(page.find((el) => el.tag === "button" && el.text === label)!, "onClick");

      return { page, press, onClose };
    };

    it("deletes only once it's said twice", () => {
      const onDelete = vi.fn();
      const { page, press } = open({ onDelete });

      expect(page.text()).not.toContain("for good?");
      press("Delete this from the chat");
      expect(page.text()).toContain("Delete what the two of you said about this, for good? Dex won't remember it.");
      expect(onDelete).not.toHaveBeenCalled();
      press("Keep");
      expect(page.text()).not.toContain("for good?");
      press("Delete this from the chat");
      press("Yes, delete");
      expect(onDelete).toHaveBeenCalledOnce();
    });

    it("isn't there while messages can't be deleted, and the help is", () => {
      const { page } = open();

      expect(page.text()).not.toContain("Delete");
      expect(page.text()).toContain("800-799-7233");
    });
  });
});

describe("which reply it stands under", () => {
  let n = 0;

  /** A talk: `!` tells of it, `?` is anything else; each gets its reply, in as many bubbles as it says. */
  const talk = (lines: string, bubbles = 1) => {
    n = 0;

    return [...lines].flatMap((c) => [
      { id: `u${++n}`, role: "user" as const, painful: c === "!" || undefined },
      ...Array.from({ length: bubbles }, (_, i) => ({ id: `c${n}${"abc"[i]}`, role: "character" as const, painful: c === "!" || undefined })),
    ]);
  };

  it("is the first one about it, its last bubble, and it stays there", () => {
    expect(helpUnder(talk("??!", 2))).toEqual(["c3b"]);
    expect(helpUnder(talk("??!!!??", 2))).toEqual(["c3b"]);
    expect(helpUnder(talk("???"))).toEqual([]);
  });

  it("comes back only after more than ten messages about something else", () => {
    expect(helpUnder(talk(`!${"?".repeat(9)}!`))).toEqual(["c1a"]);
    expect(helpUnder(talk(`!${"?".repeat(10)}!`))).toEqual(["c1a", "c12a"]);
    // Ten since they last spoke of it, not since it first stood there.
    expect(helpUnder(talk("!?????!?????!"))).toEqual(["c1a"]);
  });

  it("isn't under what they wrote, or a notice", () => {
    expect(helpUnder([{ id: "s", role: "system" }, { id: "u", role: "user", painful: true }])).toEqual([]);
  });

  it("goes in words, once, where nothing can stand under a reply", () => {
    expect(helpDue(talk("??!", 2))).toBe(true);
    expect(helpDue(talk("!!"))).toBe(false);
    expect(helpDue(talk("!?"))).toBe(false);
    expect(helpDue([])).toBe(false);
  });
});

describe("written out for another app", () => {
  it("has every line with its site, in English", () => {
    const text = helpInFull(HURT_RESOURCES, tFor("en"), "en").split("\n");

    expect(text).toHaveLength(1 + HURT_RESOURCES.lines.length);
    expect(text[1]).toBe("US: Domestic violence: 800-799-7233, or text START to 88788. Sexual assault: 800-656-4673, or text HOPE to 64673 (https://www.thehotline.org)");
  });

  it.each(TRANSLATED)("opens in %s with their own country", (locale) => {
    const [message, first] = helpInFull(HURT_RESOURCES, tFor(locale), locale).split("\n");

    expect(message).toBe(tFor(locale)(HURT_RESOURCES.message));

    for (const number of OWN[locale].hurt) expect(first).toContain(number);
  });
});

describe("/safety", () => {
  it("has the help for being hurt after the crisis help, and before the protocol", async () => {
    visitor.locale = "en";
    const page = renderToStaticMarkup(await SafetyPage());
    const at = ["help", "under-18", "hurt", "ai", "self-harm"].map((id) => page.indexOf(`id="${id}"`));

    expect(at).toEqual(at.toSorted((a, b) => a - b));
    expect(at[0]).toBeGreaterThan(-1);
    expect(HURT_RESOURCES.protocol).toBe("/safety#hurt");
  });

  it("says what a companion does with it only while companions are open", async () => {
    vi.stubEnv("COMPANION_OPEN", "");
    expect(await partOf("hurt", "en")).not.toContain("When you tell a companion");
    vi.stubEnv("COMPANION_OPEN", "1");
    expect(await partOf("hurt", "en")).toContain("When you tell a companion about it");
    vi.unstubAllEnvs();
  });

  it("is where the message that closes an under-18's chats sends them, to the lines for young people", () => {
    for (const locale of LOCALES) {
      const html = renderToStaticMarkup(createElement("p", null, linkSafety(tFor(locale)(UNDER_18_MESSAGE))));

      expect(html, locale).toContain('<a href="/safety#under-18">/safety</a>');
    }

    expect(UNDER_18_LINES.map((l) => l.region)).toEqual(HURT_RESOURCES.lines.map((l) => l.region));
  });
});
