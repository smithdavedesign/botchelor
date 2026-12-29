"use client";

import { createContext, use, useContext, useMemo, type ReactNode } from "react";
import { DEFAULT_LOCALE, type Locale } from "@/lib/i18n/locales";
import { english, translator, type Messages, type T } from "@/lib/i18n/translate";
import type { Words } from "@/lib/i18n/words";
import { wordsAt } from "@/lib/i18n/words-kept";

/**
 * The page's language in the browser (docs/i18n.md). The root layout passes this request's language and the address of
 * its words (lib/i18n/words-file.ts): only the strings client components show, in one language. Until they're here the
 * page stays as the server drew it, and nothing in it answers yet: React waits, as it does for the page's own data. (A
 * page the server couldn't draw, such as a character that isn't there, is drawn by the browser once they are.)
 */
const I18nContext = createContext<Words>({ locale: DEFAULT_LOCALE, t: english });

const NONE: Messages = {};

export default function I18nProvider({ locale, words, children }: { locale: Locale; words: string | null; children: ReactNode }) {
  const at = words === null ? NONE : wordsAt(words);
  const messages = at instanceof Promise ? use(at) : at;
  const value = useMemo(() => ({ locale, t: locale === DEFAULT_LOCALE ? english : translator(messages, locale) }), [locale, messages]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

/** The translator for a client component: `const t = useT(); t("Watch")`. */
export const useT = (): T => useContext(I18nContext).t;
export const useLocale = (): Locale => useContext(I18nContext).locale;

/** Both, for what is handed the reader's words and language together (lib/i18n/words.ts, app/request.ts `reader`). */
export const useWords = (): Words => useContext(I18nContext);
