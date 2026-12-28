/**
 * A name changes the words beside it in four of the site's languages: Spanish "Teo e Inés", French "le rendez-vous
 * d'Inés", German "Inés' Date", Korean "지민이" but "수아가". A catalog is written for whoever comes ("Teo y {name}",
 * "de {name}", "{name}s", "{name}이(가)"), so the words around a slot are put right once it's known what fills it.
 *
 * Shared by the server and the browser (translate.ts, app/fillNodes.tsx).
 */
import type { Locale } from "./locales";

/** The words before and after a slot, agreeing with what fills it. */
type Agree = (before: string, value: string, after: string) => readonly [before: string, after: string];

/** In small letters and without accents, to go by its sound. */
const plain = (value: string): string => value.normalize("NFD").replace(/\p{M}+/gu, "").toLowerCase();

/** "y" gives way to an i ("e Inés", but "y hielo") and "o" to an o ("u Óscar", "u 8"). A question's "¿Y Inés?" stays. */
const spanish: Agree = (before, value, after) => {
  const sound = plain(value);

  if (/^(?:i|hi(?![aeou])|y[^aeiou])/.test(sound)) return [before.replace(/(^|[\s…(])y (["“«]?)$/, "$1e $2"), after];

  if (/^(?:h?o|8|11(?!\d))/.test(sound)) return [before.replace(/(^|[\s…(])o (["“«]?)$/, "$1u $2"), after];

  return [before, after];
};

/** The French words in h that "de" runs into. A name in H ("de Hana") keeps its "de" unless it's a French one. */
const SILENT_H = /^h(?:ier|eures?|omme|abit|istoire|iver|umour|umeur|umain|elene|enri|ector)/;

/** "de" and "que" lose their e before a vowel: "d'Inés", "qu'Inés". Not before a figure, a single letter, "onze" or "oui". */
const french: Agree = (before, value, after) => {
  const sound = plain(value);
  const vowel = /^(?:[aeiouœæ]\p{L}|y[^aeiou\P{L}])/u.test(sound) && !/^(?:onz|oui(?!\p{L}))/u.test(sound);

  return [vowel || SILENT_H.test(sound) ? before.replace(/(^|[\s('’])(d|(?:jus|lors|puis)?qu)e $/i, "$1$2'") : before, after];
};

/** A name that ends on an s sound takes an apostrophe for its genitive: "Inés' Date", "Max' Date", "Alice' Date". */
const german: Agree = (before, value, after) => [before, /(?:[sßxz]|ce)$/i.test(plain(value)) ? after.replace(/^s(?![\p{L}\p{N}])/u, "'") : after];

/** Each Korean particle as the catalogs write it: after a final consonant, and after none. */
const PARTICLES = new Map<string, readonly [closed: string, open: string]>([
  ["이(가)", ["이", "가"]],
  ["은(는)", ["은", "는"]],
  ["는(은)", ["은", "는"]],
  ["을(를)", ["을", "를"]],
  ["와(과)", ["과", "와"]],
  ["과(와)", ["과", "와"]],
  ["(으)로", ["으로", "로"]],
  ["(이)", ["이", ""]],
]);

/** Whether a word ends on a consonant as Korean says it, and whether that's an ㄹ. Null when it can't be told. */
export function koreanEnding(value: string): "open" | "l" | "closed" | null {
  const word = value.replace(/["'“”‘’»」』!?.…\s]+$/, "");
  const last = word.at(-1) ?? "";
  const syllable = last.charCodeAt(0) - 0xac00;

  if (syllable >= 0 && syllable < 11172) return syllable % 28 === 0 ? "open" : syllable % 28 === 8 ? "l" : "closed";

  if (/\d/.test(last)) return /[178]/.test(last) ? "l" : /[036]/.test(last) ? "closed" : "open";

  if (/[ぁ-ヿ]/.test(last)) return /[んン]/.test(last) ? "closed" : "open";

  // Read letter by letter ("AI", "TV", "DM"), only L, M, N and R end on a consonant.
  if (/(?:^|[^\p{L}])\p{Lu}{2,}$/u.test(word)) return /[LR]/.test(last) ? "l" : /[MN]/.test(last) ? "closed" : "open";
  const latin = /[a-z]+$/.exec(plain(word))?.[0];

  if (!latin) return null;

  if (/le?$/.test(latin)) return "l"; // Nell, Cole, Google

  if (/(?:[mn]|ng|[aeiouy](?:nn?|mm?)e|otte)$/.test(latin)) return "closed"; // Adam, Sterling, Jane, Charlotte
  // A short vowel before k, p, t or b closes the syllable (Jack, Scott, Rob); a long one doesn't (Scout, Duke).
  const short = /[aeiouy](?:ck?|k|pp?|tt?|bb?)$/.test(latin) && !/(?:a[iuy]|e[aeu]|o[aiuw]|u[ei]|oo(?!k))(?:ck?|k|pp?|tt?|bb?)$/.test(latin);

  return short ? "closed" : "open";
}

/** "이(가)" and the like become the one the word before asks for. A word it can't read keeps both, as Korean pages do. */
const korean: Agree = (before, value, after) => {
  const end = koreanEnding(value);

  if (!end) return [before, after];

  return [
    before,
    after.replace(/^(["'”’»」』)]*)((?:[이가은는을를와과]\([이가은는을를와과]\))|\(으\)로|\(이\)(?=[가-힣]))/, (whole, close: string, pair: string) => {
      const forms = PARTICLES.get(pair);

      if (!forms) return whole;

      return close + forms[end === "open" || (end === "l" && pair === "(으)로") ? 1 : 0];
    }),
  ];
};

const AGREE: Partial<Record<Locale, Agree>> = { es: spanish, fr: french, de: german, ko: korean };

/**
 * `sentence` cut at its slots: words, a slot's name, words, a slot's name, words… The words beside each slot agree with
 * what `valueOf` says fills it (null: nothing does).
 */
export function cutAtSlots(sentence: string, locale: Locale, valueOf: (slot: string) => string | null): string[] {
  const parts = sentence.split(/\{(\w+)\}/);
  const agree = AGREE[locale];

  if (!agree) return parts;

  for (let i = 1; i < parts.length; i += 2) {
    const value = valueOf(parts[i]);

    if (value) [parts[i - 1], parts[i + 1]] = agree(parts[i - 1], value, parts[i + 1]);
  }

  return parts;
}
