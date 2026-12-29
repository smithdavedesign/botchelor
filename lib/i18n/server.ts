/**
 * The page's language on the server (docs/i18n.md): the address's own (/es/…, lib/i18n/paths.ts), else the nav's pick
 * (the `bz_lang` cookie), else the browser's Accept-Language, else English. Read once a request.
 *
 * Reading the cookie makes a page dynamic, as the root layout's cookies() already does for every page of the show.
 */
import { cookies, headers } from "next/headers";
import { unstable_rethrow } from "next/navigation";
import { cache } from "react";
import { afterDarkOnly } from "@/lib/after-dark-host";
import { catalogFor } from "./catalogs";
import { DEFAULT_LOCALE, isLocale, LOCALE_COOKIE, LOCALES, pickLocale, type Locale } from "./locales";
import { addressIn, LOCALE_HEADER } from "./paths";
import { english, translator, type Messages, type T } from "./translate";
import type { PageWords, Words } from "./words";

/**
 * After Dark stays in English (docs/languages.md: its checks read English until they're proven in other languages), so
 * its own host is always English.
 */
export const getLocale = cache(async (): Promise<Locale> => {
  if (afterDarkOnly()) return DEFAULT_LOCALE;
  const [cookieStore, h] = await Promise.all([cookies(), headers()]);
  // A page at its own language's address (/es/watch: lib/i18n/paths.ts) is in that language, whatever else is picked.
  const fromUrl = h.get(LOCALE_HEADER);

  if (isLocale(fromUrl)) return fromUrl;

  return pickLocale(cookieStore.get(LOCALE_COOKIE)?.value, h.get("accept-language"));
});

/**
 * The language of this page's address (lib/i18n/paths.ts): Spanish at /es/watch, English at /watch whatever the visitor
 * reads it in. For the page's canonical and hreflang (lib/seo.ts pageMetadata), which name addresses, not readers.
 */
export const urlLocale = cache(async (): Promise<Locale> => {
  if (afterDarkOnly()) return DEFAULT_LOCALE;

  try {
    const fromUrl = (await headers()).get(LOCALE_HEADER);

    return isLocale(fromUrl) ? fromUrl : DEFAULT_LOCALE;
  } catch {
    // Outside a request (a build, a test reading a page's metadata): the plain address.
    return DEFAULT_LOCALE;
  }
});

/**
 * For a page with an address per language (lib/i18n/paths.ts): its title and description in the address's language,
 * whoever reads it. /watch is English and /es/watch Spanish, as their canonical, hreflang and og:locale say
 * (lib/seo.ts pageMetadata, passed as both `lang` and `locale`). English outside a request.
 */
export async function urlMetaT(): Promise<{ lang: Locale; t: T }> {
  const lang = await urlLocale();

  return { lang, t: tFor(lang) };
}

/** A translator for this request's language, over both halves of its catalog. */
export const getT = cache(async (): Promise<T> => tFor(await getLocale()));

/**
 * A route's answer in its asker's language: the one a page of ours sends with the call (app/request.ts `reader`), and
 * English for anyone who sends none. An agent's call over MCP never does (lib/http.ts internalRequest), so it's told in
 * English, where getMetaT would go by whatever its client accepts.
 */
export function askedT(req: Request): T {
  const asked = req.headers.get(LOCALE_HEADER);

  return isLocale(asked) ? tFor(asked) : english;
}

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

/** The browser's half, for app/I18nProvider.tsx. */
export function clientMessages(locale: Locale): Messages {
  return catalogFor(locale)?.client ?? {};
}

/** What `read` finds in the request, or `fallback` where there is none. Next's own signals still pass through. */
async function orOutside<V>(read: () => Promise<V>, fallback: V): Promise<V> {
  try {
    return await read();
  } catch (e) {
    unstable_rethrow(e);

    return fallback;
  }
}

/**
 * A translator that is English outside a request: for a page's metadata (its title and description), and for pages that
 * tests render directly or a build reads, where there is no cookie or header to read.
 */
export const getMetaT = (): Promise<T> => orOutside(getT, english);

/** The language getMetaT's translator is in, for a date or a number beside its words. */
export const getMetaLocale = (): Promise<Locale> => orOutside(getLocale, DEFAULT_LOCALE);

/**
 * A page's words, for itself and the parts it hands them to: the reader's language, and links that keep the language of
 * the address (from /es/tools to /es/create; plain from a plain address, whoever reads it). English outside a request.
 */
export async function pageWords(): Promise<PageWords> {
  const [t, locale, lang] = await Promise.all([getMetaT(), getMetaLocale(), urlLocale()]);

  return { t, locale, to: (path) => addressIn(lang, path) };
}
