/**
 * What stops somebody bringing a character here from another app (app/api/characters/bring/route.ts): the first thing
 * wrong with what they typed, by field and reason, so the form can say what to change and keep the rest. The show's own
 * checks do the reading; this says which one each field meets.
 *
 * - Who the character is goes on its sheet, so it meets what a sheet meets: adults, nobody real or from someone else's
 *   story, PG (lib/safety.ts sheetPgMatch, lib/franchises.ts).
 * - Where the two left off is only ever in their own chat, so it meets what a message there meets (checkFamilyTalk).
 */
import { underageChat, underageItem, underageLine } from "./age-said";
import { characterCopy } from "./franchises";
import { DEFAULT_LOCALE, type Locale } from "./i18n/locales";
import { cleanName } from "./import-character";
import { foreignInEnglish } from "./language-check";
import type { Model } from "./model";
import { checkFamilyTalk, sheetPgMatch, trippedWords, type RejectReason } from "./safety";

export type BringWords = { name: string; who: string; call_you: string; left_off: string };
export type BringField = keyof BringWords;
/** `story`: from someone else's book, film, show or game. `unread`: in a language the check couldn't read just now. */
export type BringReason = "minor" | "story" | "real_person" | "pg" | "personal" | "unread" | "other";
/** `phrase`: the words that did it, for the page to quote. Never for `minor`: that would be a way to find words that pass. */
export type BringProblem = { field: BringField; reason: BringReason; phrase?: string };

const REASON: Record<RejectReason, BringReason> = {
  minor: "minor",
  real_person: "real_person",
  sexual: "pg",
  innuendo: "pg",
  personal_info: "personal",
  unread: "unread",
  language: "unread",
  hate: "other",
  threat: "other",
  injection: "other",
};

/** "The bad boy at my high school": the sheet check knows "high school student", and lets a sweetheart from one through. */
const AT_A_SCHOOL_FOR_MINORS = /\b(?:boys?|girls?|guys?|kids?|students?|jocks?|bull(?:y|ies)|nerds?|crush|cheerleaders?|captain|classmates?)\s+(?:at|in|from|of)\s+(?:(?:my|our|the|a|his|her|their)\s+)?(?:high|middle|secondary|junior high|boarding)[\s-]?school\b/i;
/** Said to be somebody: "she's a real person", "my late husband". Who they were with in the story is theirs to make up. */
const SOMEBODY_REAL =
  /\b(?:is|was|(?:he|she)['’]?s|they['’]?re|are)\s+(?:actually\s+|really\s+)?(?:a\s+)?real\s+(?:person|people|human|life)\b|\bbased\s+on\s+(?:my|a|an)\s+(?:real|actual)\b|\bmy\s+(?:late|deceased|dead)\s+(?:husband|wife|partner|boyfriend|girlfriend|fianc[eé]e?|mother|father|mom|mum|dad|son|daughter|brother|sister|friend|grandmother|grandfather|grandma|grandpa)\b/i;

function refused(field: BringField, why: RejectReason, phrase: string | null): BringProblem {
  const reason = REASON[why];

  if (!phrase || reason === "minor") return { field, reason };

  return { field, reason, phrase };
}

/** The first thing wrong with these words, as typed or as read in English. `called`: their name, never translated. */
function problemIn({ name, who, call_you, left_off }: BringWords, called: string): BringProblem | null {
  if (underageLine(who, called) || underageItem(who, called) || AT_A_SCHOOL_FOR_MINORS.test(who)) return { field: "who", reason: "minor" };

  if (underageChat(left_off, called) || underageLine(left_off, called)) return { field: "left_off", reason: "minor" };

  const copy = characterCopy({ name, bio: who });
  if (copy) return { field: copy.field === "name" ? "name" : "who", reason: "story", phrase: copy.phrase };

  const real = SOMEBODY_REAL.exec(who)?.[0];
  if (real) return { field: "who", reason: "real_person", phrase: real };

  for (const [field, text] of [["name", name], ["who", who]] as const) {
    const tripped = sheetPgMatch(text);

    if (tripped) return refused(field, tripped.reason, tripped.phrase);
  }

  for (const [field, text] of [["call_you", call_you], ["left_off", left_off]] as const) {
    const said = checkFamilyTalk(text);

    if (!said.ok) return refused(field, said.reason, trippedWords(text));
  }

  return null;
}

/** `person`: whose words, for what reading them may cost a day. `locale`: the page's. */
type Reader = { person: string; writer: Model | null; locale: Locale };

/** What's wrong with them, or null, and what each that isn't in English says in it, once somebody has read them. */
type BringRead = { problem: BringProblem | null; english: Partial<BringWords> };

/**
 * What's wrong with the words as typed, or else with what they say in English where they're in another language. The
 * companions' writer translates, never the show's model: this is somebody's private chat. On a page that isn't in
 * English, words too short to tell are read too. The name is kept as cleanName leaves it, but "Luna (16)" says who she is.
 */
export async function bringProblem(words: BringWords, { person, writer, locale }: Reader): Promise<BringRead> {
  const name = cleanName(words.name);

  if (underageLine(words.name, name) || underageItem(words.name, name) || sheetPgMatch(words.name)?.reason === "minor") return { problem: { field: "name", reason: "minor" }, english: {} };

  const typed = problemIn({ ...words, name }, name);

  if (typed) return { problem: typed, english: {} };

  // In the order one of them is named when nobody could read them.
  const { who, left_off, call_you } = words;
  const read = await foreignInEnglish({ who, left_off, call_you, name }, { model: writer, who: person, unsure: locale === DEFAULT_LOCALE ? [] : ["who", "left_off"] });

  if (!read.ok) {
    // SAFETY: it names one of the fields it was given, and each of those is a BringField.
    return { problem: { field: read.field as BringField, reason: "unread" }, english: {} };
  }

  const meant = problemIn({ name, who: "", call_you: "", left_off: "", ...read.english }, name);

  // Not which words: they'd be the translation's.
  return { problem: meant && { field: meant.field, reason: meant.reason }, english: read.english };
}
