/** Small text helpers, one copy each for the whole site. */

/** The text as HTML shows it, in an element or an attribute: for an email, which no React writes. */
export const escapeHtml = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The text with every character a regular expression reads specially escaped, so a pattern matches it literally. */
export const escapeRegExp = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Whether a text says a word or a name, whole. In any case, unless the flags are "u" (a character called Will isn't in
 * "I will"). A plain word boundary won't do: it knows no accents, so nothing ever ends after "Zoë".
 */
export const mentions = (text: string, word: string, flags: "iu" | "u" = "iu"): boolean =>
  word.length > 1 && new RegExp(`(?<![\\p{L}])${escapeRegExp(word)}(?![\\p{L}])`, flags).test(text);

/** Writing that puts no space between its words: Japanese and Chinese, and Korean, whose particles join the word before. */
export const SIGN = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}ー]/u;

/** Made on first use: an older browser that loads this file for something else has none. */
let unspaced: Intl.Segmenter | null = null;

/**
 * A text's words in small letters, in any alphabet ("don't" is one). Japanese and Chinese put no space between theirs, so
 * where one ends is read from a dictionary.
 */
export function wordsIn(text: string): string[] {
  const small = text.toLowerCase();
  if (!SIGN.test(small)) return small.replace(/[^\p{L}\p{N}' ]+/gu, " ").split(/\s+/).filter(Boolean);
  unspaced ??= new Intl.Segmenter("ja", { granularity: "word" });

  return [...unspaced.segment(small)].flatMap((w) => (w.isWordLike ? [w.segment] : []));
}

/** How often a text says these words, whole ("Al", not "also"), in any case. */
export function timesSaid(text: string, words: string): number {
  if (!words) return 0;
  const said = escapeRegExp(words);

  return text.match(new RegExp(SIGN.test(words) ? said : `(?<![\\p{L}\\p{N}])${said}(?![\\p{L}\\p{N}])`, "giu"))?.length ?? 0;
}

/** The last place by `at` that cuts no letter in two: an emoji is one, or a consonant with its vowel signs, however many characters it takes. */
export const betweenLetters = (text: string, at: number): number => new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text).containing(at)?.index || at;

const GAP = "\n[…]\n";

/**
 * A long text's start and its most recent part (a third and two thirds), with a gap marked between. Cut between lines
 * where a line ends near enough, so half a sentence can't say something else ("I'm 15 | minutes away"), and never through
 * an emoji.
 */
export function startAndEnd(text: string, max: number): string {
  if (text.length <= max) return text;
  const room = Math.max(0, max - GAP.length);
  const head = Math.floor(room / 3);
  const start = text.slice(0, head).replace(/[\uD800-\uDBFF]$/, "");
  const end = text.slice(text.length - (room - head)).replace(/^[\uDC00-\uDFFF]/, "");
  const [last, first] = [start.lastIndexOf("\n"), end.indexOf("\n")];

  return `${last > head / 2 ? start.slice(0, last) : start}${GAP}${first >= 0 && first < end.length / 2 ? end.slice(first + 1) : end}`;
}

/** More than 30 accents on one letter: Unicode's own limit (UAX #15, stream-safe text), and more than any language uses. */
const ACCENTS_PAST_30 = /([\p{M}\uFF9E\uFF9F]{30})[\p{M}\uFF9E\uFF9F]+/gu;

/**
 * `String.normalize()` for text somebody sent. It sorts the accents on a letter one by one, so 31,000 of them in a row
 * held the site for 1.5 s a call (2026-12-27); the ones past the thirtieth are left out first.
 */
export const normalized = (text: string, form: "NFC" | "NFD" | "NFKC" | "NFKD"): string => text.replace(ACCENTS_PAST_30, "$1").normalize(form);

/** What somebody did on a line, in brackets, and then what they said: "(checks his watch) So, Tuesday?" */
export const didAndSaid = (action: string | null | undefined, words: string): string => (action ? `(${action}) ${words}` : words);

/**
 * A reply without the ``` fence around it; as it came when it hasn't got both ends. By position: as a pattern it took the
 * cube of a run of spaces (2026-12-27: 35 s for 4,000 of them).
 */
export const unfenced = (reply: string): string => (reply.length >= 6 && reply.startsWith("```") && reply.endsWith("```") ? reply.slice(3, -3).replace(/^json/i, "").trim() : reply);

/** The same for a reply that may have only one end of it, as one cut off by the token cap has. */
export const fencesOff = (reply: string): string => reply.replace(/^```(?:json)?\s*/, "").replace(/(?<!\s)\s*```$/, "");

/**
 * #2689 (the 2026-12-04-1119 run: a line aired as "TOMATOE&apos;S", the agent having escaped an apostrophe by hand in
 * shell-built JSON): the common HTML entities an agent's own words may carry, decoded once ("&amp;amp;" stays "&amp;").
 * Named: &apos; &quot; &amp; &lt; &gt; &nbsp;; numeric: &#39; &#x27; and the like, for any printable character.
 */
const ENTITY = /&(apos|quot|amp|lt|gt|nbsp|#\d{1,7}|#x[0-9a-f]{1,6});/gi;
const NAMED: Record<string, string> = { apos: "'", quot: '"', amp: "&", lt: "<", gt: ">", nbsp: " " };
export function decodeEntities(text: string): { text: string; decoded: string[] } {
  const decoded = new Set<string>();
  const out = text.replace(ENTITY, (whole, name: string) => {
    const lower = name.toLowerCase();
    let ch: string | undefined = NAMED[lower];
    if (ch === undefined) {
      const code = lower.startsWith("#x") ? parseInt(lower.slice(2), 16) : parseInt(lower.slice(1), 10);
      // Printable only: never a control character, a lone surrogate or past the last code point.
      if (!(code >= 32 && code <= 0x10ffff && !(code >= 0x7f && code < 0xa0) && !(code >= 0xd800 && code <= 0xdfff))) return whole;
      ch = String.fromCodePoint(code);
    }
    decoded.add(`${whole} → ${ch}`);
    return ch;
  });
  return { text: out, decoded: [...decoded] };
}

/** decodeEntities over every string in a value (an argument object), with what it decoded, once each. */
export function decodeEntitiesDeep<T>(value: T): { value: T; decoded: string[] } {
  const decoded = new Set<string>();
  const walk = (v: unknown): unknown => {
    if (typeof v === "string") {
      if (!v.includes("&")) return v;
      const r = decodeEntities(v);
      for (const d of r.decoded) decoded.add(d);
      return r.text;
    }
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
    return v;
  };
  const out = walk(value) as T;
  return { value: decoded.size ? out : value, decoded: [...decoded] };
}
