/**
 * Translating a string (docs/i18n.md). The key is the English itself, so the code reads as it always did and a string
 * nobody has translated yet shows in English rather than as a key. `{name}` in a string is filled from `vars`.
 *
 * Shared by the server and the browser.
 */
import { cutAtSlots } from "./joins";
import { DEFAULT_LOCALE, type Locale } from "./locales";

export type Messages = Readonly<Record<string, string>>;

export type Vars = Readonly<Record<string, string | number>>;

export type T = (english: string, vars?: Vars) => string;

/** `s` with its slots filled, the words beside each agreeing with what went in (joins.ts). */
function fill(s: string, vars: Vars, locale: Locale): string {
  const valueOf = (slot: string) => (slot in vars ? String(vars[slot]) : null);

  return cutAtSlots(s, locale, valueOf)
    .map((part, i) => (i % 2 ? (valueOf(part) ?? `{${part}}`) : part))
    .join("");
}

/** The language each sentence was last asked for in with its slots still open: app/fillNodes.tsx gets only the sentence. */
const askedIn = new Map<string, Locale>();

/** The language of an unfilled sentence a translator gave out, for the words beside its slots. */
export const localeOf = (sentence: string): Locale => askedIn.get(sentence) ?? DEFAULT_LOCALE;

/**
 * French sets a space before : ; ? ! and » and after «, and a line never ends on it ("jusqu'à 4 / : c'est par là"). The
 * catalog is written with plain spaces; these are the unbreakable ones.
 */
const heldTogether = (french: string): string => french.replace(/ (?=[:;?!»])/g, "\u00a0").replace(/« /g, "«\u00a0");

/** A translator over one language's messages. */
export function translator(messages: Messages, locale: Locale = DEFAULT_LOCALE): T {
  return (english, vars) => {
    const written = messages[english];
    const said = written !== undefined && locale === "fr" ? heldTogether(written) : written;

    if (vars) return fill(said ?? english, vars, said === undefined ? DEFAULT_LOCALE : locale);

    if (said?.includes("{")) askedIn.set(said, locale);

    return said ?? english;
  };
}

/** English, which needs no messages. */
export const english: T = (s, vars) => (vars ? fill(s, vars, DEFAULT_LOCALE) : s);

/**
 * Marks a string in a list or a table for translation where it's shown (`t(link.label)`), so the catalog check
 * (tests/i18n.test.ts) finds it. Returns it unchanged.
 */
export const msg = <S extends string>(english: S): S => english;

/** `msg` for a string written outside a client component but shown by one, so it goes in the catalog's `client` half. */
export const clientMsg = msg;

/** One sentence of ours, and what goes in its slots. */
export type Sentence = { of: string; with?: Vars };

/**
 * Something the server says, in English where it's made (an agent's answer, a log), with the sentences it was made of
 * for whoever knows the reader's language (`inTheirs`). One sentence without slots needs none: it's its own key.
 */
export type Told = { message: string; made?: readonly Sentence[] };

export function told(...sentences: readonly Sentence[]): Told {
  const message = sentences.map((s) => english(s.of, s.with)).join(" ");

  return sentences.length === 1 && !sentences[0]!.with ? { message } : { message, made: sentences };
}

/** What was `told`, in the reader's language. */
export const inTheirs = ({ message, made }: Told, t: T): string => (made ? made.map((s) => t(s.of, s.with)).join(" ") : t(message));

/** Each language's catalog, in two halves: what the browser needs, and the rest (rendered on the server only). */
export type Catalog = { client: Messages; server: Messages };

export type Catalogs = Record<Exclude<Locale, "en">, Catalog>;
