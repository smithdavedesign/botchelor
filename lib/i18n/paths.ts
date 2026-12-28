/**
 * An address per language (2026-12-08, David: "tackle all issues"; the site audit's last SEO item). The pages whose own
 * words are translated (docs/i18n.md "What's translated") answer at /es/…, /pt/… and the rest too, so a search engine
 * can find each language: it sends no cookie and no Accept-Language, so before this it only ever saw English.
 *
 * English keeps the plain address, which is also x-default. A page not listed here has no other address: /es/terms
 * goes to /terms. The proxy rewrites /es/watch to /watch with the URL's language on the request (LOCALE_HEADER), which
 * wins over the cookie and the browser's (lib/i18n/server.ts). Each listed page names every version as its hreflang
 * alternates and its own version as its canonical (lib/seo.ts pageMetadata), and the sitemap lists them all.
 *
 * Shared by the proxy, the server and the browser: nothing here reads a request.
 */
import { CHEMISTRY_RESULT_PATH, LOCALIZED_TOOL_PATHS } from "../tool-paths";
import { DEFAULT_LOCALE, HTML_LANG, isLocale, LOCALES, type Locale } from "./locales";

/**
 * The request header the proxy sets on a /xx/… page: that URL's language. Never trusted from outside there (proxy.ts
 * drops it). A form on such a page sends it with its own calls to /api, whose answers are then in the page's language.
 */
export const LOCALE_HEADER = "x-bz-locale";

/**
 * The pages with an address per language: the ones whose own words are translated (docs/i18n.md). Add a page here once
 * its words are; a page that's mostly English would only be a copy of itself at a second address.
 */
export const LOCALIZED_PATHS: ReadonlySet<string> = new Set(["/", "/watch", "/create", "/characters", "/hall-of-fame", "/calendar", "/tools/character-ai-export", "/import", ...LOCALIZED_TOOL_PATHS]);

/**
 * What a tool's form opens, which has an address per language too, so that somebody who asked at /es/… is answered in
 * Spanish whatever their browser says. What people type isn't for search, so these are in no sitemap and have no hreflang
 * line, and the plain address is their canonical and the link they share: a friend reads it in their own language.
 */
const LOCALIZED_RESULTS: ReadonlySet<string> = new Set([CHEMISTRY_RESULT_PATH]);

const pathnameOf = (path: string): string => path.split(/[?#]/)[0] || "/";

/** Whether a page (its path, a query allowed) has an address per language. */
export const isLocalizedPath = (path: string): boolean => LOCALIZED_PATHS.has(pathnameOf(path)) || LOCALIZED_RESULTS.has(pathnameOf(path));

/** A path's address in `locale`: the path itself in English, else /xx before it ("/" is /xx, "/watch?page=2" /xx/watch?page=2). */
export function localizedPath(locale: Locale, path: string): string {
  if (locale === DEFAULT_LOCALE) return path;

  return path === "/" || path.startsWith("/?") ? `/${locale}${path.slice(1)}` : `/${locale}${path}`;
}

/** Where a page is for someone reading in `locale`: its version in that language where it has one, else its only address. */
export const addressIn = (locale: Locale, path: string): string => (isLocalizedPath(path) ? localizedPath(locale, path) : path);

/** A path that starts with a language ("/es", "/es/watch"): that language and the path without it. Null for any other. */
export function splitLocalePath(pathname: string): { locale: Locale; path: string } | null {
  const m = /^\/([a-z]{2})(\/.*)?$/.exec(pathname);

  if (!m || !isLocale(m[1])) return null;

  return { locale: m[1], path: m[2] || "/" };
}

/**
 * Every version of a page, for its hreflang alternates: each language by its <html lang> code (pt-BR), and x-default,
 * the plain address. Empty for a page that has one address only, and for a result. Paths, made absolute by the page's
 * metadataBase (or `base`, for the sitemap).
 */
export function languageAlternates(path: string, base = ""): Record<string, string> {
  if (!LOCALIZED_PATHS.has(pathnameOf(path))) return {};
  const out: Record<string, string> = {};

  for (const l of LOCALES) out[HTML_LANG[l]] = `${base}${localizedPath(l, path)}`;
  out["x-default"] = `${base}${path}`;

  return out;
}
