import { clientMsg, type T } from "./i18n/translate";
import { escapeRegExp } from "./text";

/**
 * The short name the show calls a character by ("Mira" for "Mira Quell"). Usually the first word, but not when the
 * first word isn't a name on its own: a possessive ("David's OC"), a title ("Mr. Fox", "Dr. Vale"), an article
 * ("The Duke") or an initial ("J. Wren"). Those keep going to the next word, so a short name is never "The" or "Mr.".
 */
const PREFIXES = new Set(
  [
    "the", "a", "an", "la", "le", "el", "los", "las", "les", "der", "die", "das", "lil", "lil'", "big", "little", "old", "young",
    "mr", "mrs", "ms", "mx", "miss", "mister", "dr", "doctor", "prof", "professor", "sir", "dame", "lady", "lord", "madam", "madame",
    "mme", "mlle", "señor", "senor", "señora", "senora", "herr", "frau", "don", "doña", "dona", "st", "saint", "father", "sister",
    "brother", "uncle", "aunt", "auntie", "captain", "capt", "agent", "detective", "officer", "king", "queen", "prince", "princess",
    "count", "countess", "duke", "duchess", "baron", "baroness",
  ],
);

const isPrefix = (word: string): boolean => {
  const bare = word.toLowerCase().replace(/[.,]+$/, "");
  return PREFIXES.has(bare) || /['’]s$/i.test(word) || /^\p{L}\.?$/u.test(word);
};

export function shortName(name: string | null | undefined): string {
  const words = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "";
  const out = [words[0]];
  // At most three words ("The Old Duke"), and only while the words so far are all prefixes.
  for (let i = 1; i < words.length && out.length < 3 && out.every(isPrefix); i++) out.push(words[i]);
  return out.join(" ");
}

/**
 * What a line may call somebody, longest first (a pattern tries its choices in order): the whole name, the short one,
 * and the short one without its title ("Captain Oriel Vane": also "Captain Oriel" and "Oriel").
 */
export function calledNames(name: string): string[] {
  const short = shortName(name);

  return [...new Set([name.trim(), short, short.split(" ").pop() ?? ""])].filter(Boolean).sort((x, y) => y.length - x.length);
}

/**
 * Their own name in front of a line, as a model labels it ("Don Draper: Evening."): anything they may be called, or the
 * name's first word ("Don:", "J:"), which isn't a name by itself and before a colon can't be anything else.
 */
export function ownLabel(name: string): RegExp {
  const first = name.trim().split(/\s+/)[0];
  const labels = [...calledNames(name), first, first.replace(/\.$/, "")].filter(Boolean);

  return new RegExp(`^\\s*(?:${labels.map(escapeRegExp).join("|")})\\s*:\\s*`, "i");
}

/**
 * Two characters' short names for one sentence ("Mira and Otto"), falling back to their full names when the short
 * ones are the same (#502: "Marguerite and Marguerite haven't matched yet" named nobody).
 */
export function pairNames(a: string | null | undefined, b: string | null | undefined): [string, string] {
  const x = shortName(a);
  const y = shortName(b);
  return x.toLowerCase() === y.toLowerCase() ? [(a ?? "").trim() || x, (b ?? "").trim() || y] : [x, y];
}

/** Up to three names or things in a sentence: "Nell", "Nell and Sable", "Nell, Sable and Otto". */
export function andWords(parts: readonly string[], t: T): string {
  const [a = "", b, c] = parts;

  if (b === undefined) return a;

  return c === undefined ? t(clientMsg("{a} and {b}"), { a, b }) : t(clientMsg("{a}, {b} and {c}"), { a, b, c });
}

/** First words that make a label, not a name: "Unit 9", "Model Seven", "Subject Zero". */
const NOT_A_GIVEN_NAME = new Set(["unit", "model", "subject", "specimen", "prototype", "robot", "android", "bot", "droid", "serial", "number", "series", "type", "version", "mark", "user", "player", "character", "anon", "anonymous", "unknown", "nameless", "untitled"]);

/**
 * Whether a name reads like a person's (2026-11-30, David: home's quick create named a robot "Unit 9", "that's odd"):
 * one to four words of letters (an apostrophe, hyphen or full stop inside a word is fine, any script), no digits, and not
 * a label like "Unit" or "Model" up front. For a name the show invents; a name someone typed is theirs. Pure.
 */
export function personLikeName(name: string): boolean {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (!words.length || words.length > 4) return false;
  if (NOT_A_GIVEN_NAME.has(words[0].toLowerCase().replace(/[.,]+$/, ""))) return false;
  return words.every((w) => /^\p{L}[\p{L}\p{M}'’.-]*$/u.test(w));
}

/** A name as it's searched: lower case, accents off ("Inès" is found by "ines"). */
export const fold = (s: string): string => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/**
 * #2819 (the 2026-12-09-0317 run: "a submitted line that begins with the character name gets duplicated in the transcript
 * (Odalys: Odalys: …)"): a line that opens with its own speaker's name as a label ("Odalys: …", "**Odalys Vane:** …"),
 * without the label, and the label it dropped; null when there's none. Only the speaker's full or short name followed
 * by a colon counts, so "Note: …" and a line that merely says the name ("Odalys, really?") are left alone.
 */
export function withoutOwnLabel(line: string, name: string): { line: string; dropped: string } | null {
  const names = calledNames(name).map(escapeRegExp);
  if (!names.length) return null;
  const label = new RegExp(`^\\s*[*_]{0,2}\\s*(?:${names.join("|")})\\s*[*_]{0,2}\\s*:\\s*[*_]{0,2}\\s*`, "iu");
  let rest = line;
  let dropped = "";
  // "Odalys: Odalys: …" loses both.
  for (let m = label.exec(rest); m && /\p{L}/u.test(rest.slice(m[0].length)); m = label.exec(rest)) {
    dropped ||= m[0].trim();
    rest = rest.slice(m[0].length);
  }
  return dropped ? { line: rest, dropped } : null;
}
