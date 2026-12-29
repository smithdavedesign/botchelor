/**
 * How a list of words is read against what somebody wrote, in every language the site speaks: the text in small letters
 * without accents or punctuation, and the list as one pattern. For lists that say what a text is about
 * (lib/crisis-words.ts, lib/hurt-words.ts). Pure, and no model: they run on every message.
 */
import { normalized } from "./text";

/** Any mark typed for an apostrophe: "don´t" and "donʼt" are "don't". */
export const APOSTROPHES = /['’‘‛`´ʼʻ′‵＇]/g;

/** Accents off (NFKD, marks dropped, then composed again so Korean syllables stay whole). */
const unaccented = (s: string): string => normalized(s, "NFKD").replace(/\p{M}/gu, "").normalize("NFC");

/** Small letters, no accents, no apostrophes ("j'ai" → "jai", "don't" → "dont"), and anything but a letter, a digit or a hyphen as a space. */
export const plainWords = (s: string): string =>
  unaccented(s.replace(APOSTROPHES, ""))
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Whole words, in any script that puts spaces between them. Accents may be written: the text has none, so they go. */
export const whole = (words: string, flags = "u"): RegExp => new RegExp(`(?<![\\p{L}\\p{N}])(?:${unaccented(words)})(?![\\p{L}\\p{N}])`, flags);

/** For Japanese and Korean, which run their words together. */
export const within = (words: string): RegExp => new RegExp(unaccented(words), "u");

export const hits = (list: readonly RegExp[], said: string): boolean => list.some((re) => re.test(said));
