/**
 * A finished chart to look at, one in each language: beside the page's words, where an image search finds it, on the
 * tools hub, and in the page's link preview. The maker drew them itself: `node scripts/relationship-chart-live.mjs
 * --examples` draws them again, after a change to the drawing, to this cast or to its translations.
 */
import type { Locale } from "../i18n/locales";
import { CASTS } from "./casts";

export const EXAMPLE = CASTS.find(({ id }) => id === "family")!;

export const EXAMPLE_SIZE = { width: 800, height: 1000 } as const;

export const examplePicture = (locale: Locale): string => `/charts/${locale}.webp`;

/** What's on it, for whoever can't see it. `list`: the cast's, in the reader's language. */
export const exampleInWords = (list: string): string =>
  list
    .replace(/\[\w+\] /g, "")
    .replaceAll("<->", "↔")
    .replaceAll("->", "→")
    .replaceAll("\n", "; ");
