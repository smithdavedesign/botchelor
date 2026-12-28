/** Small text helpers, one copy each for the whole site. */

/** The text with every character a regular expression reads specially escaped, so a pattern matches it literally. */
export const escapeRegExp = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Whether a text says a word or a name, whole. In any case, unless the flags are "u" (a character called Will isn't in
 * "I will"). A plain word boundary won't do: it knows no accents, so nothing ever ends after "Zoë".
 */
export const mentions = (text: string, word: string, flags: "iu" | "u" = "iu"): boolean =>
  word.length > 1 && new RegExp(`(?<![\\p{L}])${escapeRegExp(word)}(?![\\p{L}])`, flags).test(text);

/** The text with each phone number written in groups ("116 123") on one line: the spaces inside it don't break. */
export const wholeNumbers = (text: string): string => text.replace(/(\d) (?=\d)/g, "$1\u00a0");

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
