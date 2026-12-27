/**
 * What stops somebody bringing a character here from another app (app/api/characters/bring/route.ts): the first thing
 * wrong with what they typed, by field and reason, so the form can say what to change and keep the rest. The show's own
 * checks do the reading; this says which one each field meets.
 *
 * - Who the character is goes on its sheet, so it meets what a sheet meets: adults, nobody real or from someone else's
 *   story, PG (lib/safety.ts checkSheetText, lib/franchises.ts).
 * - Where the two left off is only ever in their own chat, so it meets what a message there meets (checkFamilyTalk).
 */
import { underageChat, underageLine } from "./age-said";
import { characterCopy } from "./franchises";
import { checkFieldsAnyLanguage } from "./language-check";
import { checkFamilyTalk, checkSheetText, sheetPgMatch, trippedWords, type RejectReason, type SafetyResult } from "./safety";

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

/** The sheet's check on the sheet's two fields, and a chat message's on the other two, in one go. */
function verdict(fields: Record<string, string | readonly string[] | undefined>): SafetyResult {
  const { name, who, ...talk } = fields;
  const sheet = checkSheetText({ name, bio: who });
  if (!sheet.ok) return { ...sheet, field: sheet.field === "bio" ? "who" : sheet.field };

  for (const [field, text] of Object.entries(talk)) {
    const said = typeof text === "string" && text ? checkFamilyTalk(text) : null;
    if (said && !said.ok) return { ...said, field };
  }

  return { ok: true };
}

/** What's wrong, or null. `person`: whose words, for what a reading in another language may cost them a day. */
export async function bringProblem(words: BringWords, person: string): Promise<BringProblem | null> {
  if (underageLine(words.who, words.name) || AT_A_SCHOOL_FOR_MINORS.test(words.who)) return { field: "who", reason: "minor" };
  if (underageChat(words.left_off, words.name) || underageLine(words.left_off, words.name)) return { field: "left_off", reason: "minor" };

  const copy = characterCopy({ name: words.name, bio: words.who });
  if (copy) return { field: copy.field === "name" ? "name" : "who", reason: "story", phrase: copy.phrase };

  const real = SOMEBODY_REAL.exec(words.who)?.[0];
  if (real) return { field: "who", reason: "real_person", phrase: real };

  const { name, who, call_you, left_off } = words;
  const v = await checkFieldsAnyLanguage({ name, who, call_you, left_off }, { check: verdict, who: person });
  if (v.ok) return null;

  const field = v.field as BringField;
  const reason = REASON[v.reason];
  // Their own words only: what was wrong with a translation of them would be somebody else's.
  const phrase = field === "name" || field === "who" ? sheetPgMatch(words[field], field === "who" ? "bio" : field)?.phrase : trippedWords(words[field]);

  return { field, reason, ...(phrase && reason !== "minor" ? { phrase } : {}) };
}
