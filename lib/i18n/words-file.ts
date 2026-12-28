/**
 * The words client components show in one language, as a file of its own, at an address that changes when they do. They
 * used to be in every page: on 2026-12-28 the German home page was 125 KB on the wire and the English one 34 KB, on every
 * visit to every page, in all seven languages. A browser fetches the file once and keeps it for a year.
 */
import { createHash } from "node:crypto";
import { catalogFor } from "./catalogs";
import type { Locale } from "./locales";
import { keepWords } from "./words-kept";

export type WordsFile = { path: string; body: string };

/** Each one is made once: it's the same for everybody until the next deploy. */
const files = new Map<Locale, WordsFile>();

/** The file a page in `locale` names, or null in English, whose words are in the code. */
export function wordsFile(locale: Locale): WordsFile | null {
  const made = files.get(locale);

  if (made) return made;
  const words = catalogFor(locale)?.client;

  if (!words) return null;
  const body = JSON.stringify(words);
  const file = { path: `/i18n/${locale}-${createHash("sha256").update(body).digest("hex").slice(0, 12)}.json`, body };
  files.set(locale, file);
  keepWords(file.path, words);

  return file;
}
