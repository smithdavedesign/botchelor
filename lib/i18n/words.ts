/**
 * What a page in the reader's language hands to the parts that write some of it (docs/i18n.md), and the few things a
 * translated string can't say by itself: a list of any length, a word that starts a sentence in one place and sits
 * inside one in another, a word with a gender. English comes out as the site writes it.
 *
 * Shared by the server and the browser: nothing here reads a request (lib/i18n/server.ts pageWords does).
 */
import { DEFAULT_LOCALE, HTML_LANG, type Locale } from "./locales";
import { english, type T } from "./translate";

/** The words and the language they're in. */
export type Words = { t: T; locale: Locale };

/** `Words` and where a link goes: `to("/create")` is /es/create on a page read at /es/…, and /create on a plain address. */
export type PageWords = Words & { to: (path: string) => string };

/** English at the plain addresses: what a builder or a component uses when no page hands it another language. */
export const IN_ENGLISH: PageWords = { t: english, locale: DEFAULT_LOCALE, to: (path) => path };

// British English lists without a comma before "and", as the site's own sentences do.
const lists = (locale: Locale) => new Intl.ListFormat(locale === "en" ? "en-GB" : HTML_LANG[locale], { type: "conjunction" });

/** "a, b and c", the way `locale` writes it ("a, b y c"; "a、b、c"). */
export const listIn = (locale: Locale, items: readonly string[]): string => lists(locale).format(items);

/** "a, b, c": the same with no "and", the way a row of traits or titles is written ("a、b、c"). */
export const rowIn = (locale: Locale, items: readonly string[]): string => items.join(locale === "ja" ? "、" : ", ");

/** `listIn` cut into its parts, for a list of links: each item by its place in `items`, and the words between them. */
export function listParts(locale: Locale, items: readonly string[]): { text: string; item: number | null }[] {
  let next = 0;

  return lists(locale)
    .formatToParts(items)
    .map((part) => ({ text: part.value, item: part.type === "element" ? next++ : null }));
}

/** A phrase that opens a sentence: its first letter capital. */
export const openSentence = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** One inside a sentence: its first letter small, except in German, whose nouns keep their capital. */
export const midSentence = (locale: Locale, text: string): string => (locale === "de" ? text : text.charAt(0).toLowerCase() + text.slice(1));

/**
 * A label in a longer one: `{label}` filled as it stands where the text opens with it ("Fantasy names"), and as part of
 * the sentence anywhere else ("Nombres de fantasía").
 */
export const withLabel = (locale: Locale, text: string, label: string): string =>
  text.replace("{label}", () => (text.startsWith("{label}") ? label : midSentence(locale, label)));

/**
 * A label in a list, with the whole phrase the catalogs translate where one word of English could be two things: "Blue"
 * is the eyes in one step and the hair in the next, so its `whole` is "Blue eyes" and a German reads "Blaue Augen".
 */
export type Label = { label: string; whole?: string };

/** A label as the reader reads it: its own words translated, or its whole phrase's, and `label` itself in English. */
export function labelIn(t: T, { label, whole }: Label): string {
  if (!whole) return t(label);
  const said = t(whole);

  return said === whole ? label : said;
}

/** Whom a word is about, in the order a translation gives its forms. */
export const GENDERS = ["feminine", "masculine", "neutral"] as const;

export type Gender = (typeof GENDERS)[number];

/** The form for somebody who goes by these pronouns ("she/her", "He"): neither, unless they start with one of the two. */
export const genderOf = (pronouns: string | null | undefined): Gender =>
  /^\s*she\b/i.test(pronouns ?? "") ? "feminine" : /^\s*he\b/i.test(pronouns ?? "") ? "masculine" : "neutral";

/** Between the three forms of a word with a gender: "una bruja leal | un brujo leal | alguien leal que hace magia". */
const FORMS = " | ";

/**
 * A translation as it's said of a woman, a man or neither: a string with three forms gives the one that fits, and one
 * without is the same for everyone. Only these may have forms: lib/random-oc.ts GENDERED, lib/cast-words.ts CAST_TRAITS,
 * lib/social/relations.ts RELATIONS.
 */
export function formFor(gender: Gender, text: string): string {
  const forms = text.split(FORMS);

  return forms.length === GENDERS.length ? forms[GENDERS.indexOf(gender)] : text;
}
