/**
 * A translator for a language that is already known: an email in the language its reader chose, a text's notice, a page
 * whose address says which (lib/i18n/server.ts hands the same one out for a request).
 *
 * It lives apart from lib/i18n/server.ts because that file reads the request (next/headers). Library code that only
 * needs "these words in Spanish" imports this one, so a module as widely used as lib/email.ts doesn't bring the request
 * along with it: the test setup loads such modules before a test can stand in for next/headers (tests/setup-*.ts), and
 * the pages' tests would read the real one.
 */
import { catalogFor } from "./catalogs";
import { DEFAULT_LOCALE, isLocale, LOCALES, type Locale } from "./locales";
import { english, translator, type T } from "./translate";
import type { Words } from "./words";

/** Each language's translator, made once: its catalog's two halves are some seven thousand sentences to put together. */
const TRANSLATORS = new Map<Locale, T>();

export function tFor(locale: Locale): T {
  const made = TRANSLATORS.get(locale);

  if (made) return made;
  const c = catalogFor(locale);
  const t = c ? translator({ ...c.server, ...c.client }, locale) : english;
  TRANSLATORS.set(locale, t);

  return t;
}

/** All of the site's languages, for finding a sentence of ours that was saved in the one its reader had. */
export const everyLanguage = (): Words[] => LOCALES.map((locale) => ({ t: tFor(locale), locale }));

/** The same for a language kept in a row: English for none, or one the site no longer speaks. */
export const tKept = (kept: string | null | undefined): T => tFor(isLocale(kept) ? kept : DEFAULT_LOCALE);
