import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import I18nProvider from "@/app/I18nProvider";
import type { Locale } from "@/lib/i18n/locales";
import type { Messages } from "@/lib/i18n/translate";
import { keepWords } from "@/lib/i18n/words-kept";

/**
 * A made-up language that puts every text in brackets: ⟦Save⟧. A page drawn in it shows at once what nobody put through
 * `t()`: whatever stands outside a bracket.
 *
 * scripts/i18n-untranslated.ts reads the source, so it can't see words that reach a page in a variable: a label from a
 * list in lib/, a library's sentence, a part that falls back to English when it isn't given a `t`. This reads the page.
 */
const drawn = new Set<string>();
export const BRACKETS = new Proxy<Messages>(
  {},
  {
    get(_, key) {
      if (typeof key !== "string") return undefined;
      drawn.add(key);

      return `⟦${key}⟧`;
    },
  },
);

/** Every text asked for so far: how much of a page the cases of a test have drawn. */
export const drawnTexts = (): ReadonlySet<string> => drawn;

const PATH = "/i18n/brackets.json";
keepWords(PATH, BRACKETS);

/** A client component as somebody would see it whose language is the bracketed one. `locale`: whose lists and dates it has. */
export const inBrackets = (ui: ReactNode, locale: Locale = "es"): string => renderToStaticMarkup(createElement(I18nProvider, { locale, words: PATH, children: ui }));

const plain = (html: string) =>
  html.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

/** What's left of a text once its brackets are gone, those inside brackets first. */
export function unbracketed(text: string): string {
  const less = text.replace(/⟦[^⟦⟧]*⟧/g, " ");

  return less === text ? text : unbracketed(less);
}

/** The words a person would see or hear outside every bracket. `except`: names, and what they or a character wrote. */
export function outsideBrackets(html: string, except: readonly string[] = []): string[] {
  const shown = html.replace(/<(style|script)\b[^>]*>[\s\S]*?<\/\1>/g, " ");
  const heard = [...shown.matchAll(/\s(?:aria-label|aria-description|title|placeholder|alt)="([^"]*)"/g)].map(([, text]) => unbracketed(plain(text)));
  const read = unbracketed(plain(shown.replace(/<[^>]*>/g, "\n"))).split("\n");
  const left = (text: string) => except.reduce((rest, word) => rest.replaceAll(word, " "), text);

  return [...new Set([...heard, ...read].flatMap((text) => (/\p{L}{2,}/u.test(left(text)) ? [text.trim()] : [])))];
}
