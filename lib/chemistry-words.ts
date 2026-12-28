/**
 * The ship compatibility test for characters typed in Spanish, Portuguese, French, German, Japanese, Korean and
 * Indonesian (2026-12-27). The date engine knows English words only, so a sheet typed in one of these is read into words
 * it knows (lib/chemistry-reader.ts, by the word lists in lib/chemistry-lists), scored by the same rules as an English
 * one (lib/chemistry-test.ts), and quoted back as it was typed.
 *
 * A text that is one of the random character's lines, as that language says it, is that line: the link from a random
 * character scores as it does in English. Any other text is read word by word.
 *
 * The answer depends on the words and the language they were typed in (the address's `in`), never on who reads it.
 * Server only: the lists and the catalogs don't go to the browser (tests/client-weight.test.ts).
 */
import de from "./chemistry-lists/de.json";
import es from "./chemistry-lists/es.json";
import fr from "./chemistry-lists/fr.json";
import id from "./chemistry-lists/id.json";
import ja from "./chemistry-lists/ja.json";
import ko from "./chemistry-lists/ko.json";
import pt from "./chemistry-lists/pt.json";
import { held, plain, standIn, turned, wordReader, type Reading, type TypedLanguage, type WordList } from "./chemistry-reader";
import { CHEMISTRY_EXAMPLE, chemistryTest, SIDES, type ChemistryResult, type OcSheet, type Quote, type Side } from "./chemistry-test";
import { cues } from "./engine";
import type { Locale } from "./i18n/locales";
import { tFor } from "./i18n/server";
import { formFor, GENDERS, IN_ENGLISH, type Words } from "./i18n/words";
import { GENDERED } from "./random-oc";

/** Each language's words, as its translator wrote them. */
export const WORD_LISTS: Record<TypedLanguage, WordList> = { es, pt, fr, de, ja, ko, id };

/**
 * How a dealbreaker begins that says "I don't like", which every dealbreaker does: "Je n'aime pas les gens sans humour" is
 * about people without humour. Only where it's their own dislike, by the "I" or by the people after it: "quien no gusta de
 * los perros" is about somebody who doesn't like dogs.
 */
const I_DONT_LIKE: Partial<Record<TypedLanguage, RegExp>> = {
  es: /^(?:a m[ií] )?no (?:me (?:gustan?|agradan?|van?)|soporto|aguanto|tolero|trago|(?:les? )?(?:gusta|soporta|aguanta|tolera)(?= (?:a )?(?:la gente|las personas))) /i,
  pt: /^(?:eu )?n[ãa]o (?:(?:gosto|suporto|aguento|tolero|curto)|(?:gosta|suporta|aguenta|tolera|curte)(?= (?:de |das )?(?:gente|pessoas))) /i,
  fr: /^(?:moi,? )?(?:(?:je n|j)['’]aime pas|je (?:ne )?(?:supporte|tol[èe]re) pas|n['’]aime pas(?= les (?:gens|personnes))|ne (?:supporte|tol[èe]re) pas(?= les (?:gens|personnes))) /i,
  de: /^(?:ich (?:mag|ertrage) (?:keine?[nrms]?|nicht)|ich kann keine?[nrms]?(?= .*(?:leiden|ausstehen|ertragen))|(?:mag|ertr[äa]gt) keine(?= (?:leute|menschen|personen))) /i,
  id: /^(?:(?:aku|saya|gue|gua|gw) (?:tidak|tak|ng?gak?|enggak?|gak?|gk) (?:suka|tahan)|(?:tidak|tak|ng?gak?|enggak?|gak?|gk) (?:suka|tahan)(?= (?:sama |dengan )?(?:orang|cowok|cewek|yang))) /i,
};

/** What nobody holds the lack of against anyone: a dealbreaker of "no liars" is about liars ("Mag keine Lügner"). */
const FAULTS =
  "cold aloof grumpy stern brusque distant cynical suspicious controlling jealous possessive arrogant lazy messy pessimistic rude selfish loud lie late snob nosy moody rigid insecure impulsive secretive sarcastic".split(" ");

const LACKED = new Map(FAULTS.map((fault) => [turned(held(fault)), held(fault)]));

/** The random character's lines and the example's, as `lang` says them and in English, each with its English. */
function linesIn(lang: TypedLanguage): Map<string, string> {
  const t = tFor(lang);
  const lines = new Map<string, string>();

  for (const line of [...GENDERED, ...CHEMISTRY_EXAMPLE.flatMap(({ traits, want, dealbreaker }) => [...traits, want, dealbreaker])]) {
    for (const said of [line, ...GENDERS.map((gender) => formFor(gender, t(line)))]) {
      const key = plain(lang, said);

      if (!lines.has(key)) lines.set(key, line);
    }
  }

  return lines;
}

const readers = new Map<TypedLanguage, (typed: string) => Reading>();

/** A language's reader, made the first time somebody types in it. */
function readerFor(lang: TypedLanguage): (typed: string) => Reading {
  const reader = readers.get(lang) ?? wordReader(lang, WORD_LISTS[lang], linesIn(lang));
  readers.set(lang, reader);

  return reader;
}

/** A dealbreaker typed in `lang`, in the engine's words: what they can't stand, however they say that they can't. */
export const dealbreakerIn = (lang: TypedLanguage, typed: string): string =>
  readerFor(lang)(typed.normalize("NFC").trim().replace(I_DONT_LIKE[lang] ?? "", ""))
    .english.split(" ")
    .map((word) => LACKED.get(word) ?? word)
    .join(" ");

/** Two sheets typed in `lang`: the engine's answer, with the reasons in `words` and the two's own words as they typed them. */
export function chemistryTypedIn(lang: Locale, a: OcSheet, b: OcSheet, words: Words = IN_ENGLISH): ChemistryResult {
  if (lang === "en") return chemistryTest(a, b, words);

  const read = readerFor(lang);

  // A trait none of whose words says anything ("buena gente", 推し活) is one word of its own, and still meets itself.
  const trait = (typed: string): Reading => {
    const said = read(typed);

    return said.english || !/\p{L}/u.test(typed) ? said : { ...said, english: standIn(plain(lang, typed.trim())) };
  };

  const said = { a: [...a.traits.map(trait), read(a.want)], b: [...b.traits.map(trait), read(b.want)] };

  const inEnglish = (sheet: OcSheet, [one, two, three, want]: readonly Reading[]): OcSheet => ({
    name: sheet.name,
    traits: [one.english, two.english, three.english],
    want: want.english,
    dealbreaker: dealbreakerIn(lang, sheet.dealbreaker),
  });

  return chemistryTest(inEnglish(a, said.a), inEnglish(b, said.b), words, quoting(lang, said));
}

/** What a reason quotes, as it was typed: the whole of what one of them wrote, and of what both did the words that say it. */
function quoting(lang: TypedLanguage, said: Record<Side, readonly Reading[]>): Quote {
  // As an English word is quoted, in small letters; German's nouns keep their capitals, and Japanese and Korean have none.
  const small = (typed: string) => (lang === "de" || lang === "ja" || lang === "ko" ? typed : typed.toLowerCase());

  return (word, from) => {
    const texts = SIDES.flatMap((side) => said[side].find(({ english }) => english === from[side]) ?? []);

    if (texts.length === 1) return texts[0].typed;
    const [cue] = cues(word);
    const shared = texts.find(({ english }) => english === word) ?? texts.flatMap(({ words }) => words).find(({ english }) => cues(english).has(cue)) ?? texts[0];

    return small(shared.typed);
  };
}
