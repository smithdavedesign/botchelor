/**
 * A finished chart to look at, one in each language: beside the page's words, where an image search finds it, on the
 * tools hub, and in the page's link preview. The maker drew them itself: `node scripts/relationship-chart-live.mjs
 * --examples` draws them again, after a change to the drawing, to this cast or to its translations.
 */
import type { Locale } from "../i18n/locales";
import { msg, type T } from "../i18n/translate";
import { CASTS } from "./casts";

export const EXAMPLE = CASTS.find(({ id }) => id === "family")!;

export const EXAMPLE_SIZE = { width: 800, height: 1000 } as const;

export const examplePicture = (locale: Locale): string => `/charts/${locale}.webp`;

/** A list as the page writes it, in the reader's language, to show how one is written. */
export const LIST_SAMPLE = msg("Mira -> Rafe: has a crush on\nRafe -> Mira: thinks they're friends\nMira <-> Dex: rivals\nJo");

/** The arrows of that list that go into a link as somebody would write one by hand, and what it's titled. */
export function linkSample(t: T): string {
  const [first, , third] = t(LIST_SAMPLE).split("\n");
  const inLink = (text: string) => text.replace(/\s*(<?->|:)\s*/g, (_, sign: string) => (sign === ":" ? ":_" : sign)).replace(/\s/g, "_");

  return `#${inLink(first)};${inLink(third)}&t=${inLink(t("My characters"))}`;
}

/** What's on it, for whoever can't see it. `list`: the cast's, in the reader's language. */
export const exampleInWords = (list: string): string =>
  list
    .replace(/\[\w+\] /g, "")
    .replaceAll("<->", "↔")
    .replaceAll("->", "→")
    .replaceAll("\n", "; ");
