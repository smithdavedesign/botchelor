/**
 * What stops somebody bringing a character here from another app (app/api/characters/bring/route.ts): the first thing
 * wrong with what they typed, by field and reason, so the form can say what to change and keep the rest. The show's own
 * checks do the reading; this says which one each field meets.
 *
 * - Who the character is goes on its sheet, so it meets what a sheet meets: adults, nobody real or from someone else's
 *   story, PG (lib/safety.ts sheetPgMatch, lib/franchises.ts).
 * - Where the two left off is only ever in their own chat, so it meets what a message there meets (checkFamilyTalk).
 */
import { underageChat, underageLine } from "./age-said";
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

const YOUNG = "(?:1[0-7]|thirteen|fourteen|fifteen|sixteen|seventeen)";

/** What a description is listed in: "17, hacker, grumpy." Not the comma in "1,17" or the point in "17.5". */
const BETWEEN_ITEMS = /[;:!?/|()[\]\n、。·•–—]|\s-\s|(?<!\d)[.,]|[.,](?!\d)/u;
const AGE_ALONE = new RegExp(`^(?:(?:age[ds]?|only|just|barely|still)\\s+)?${YOUNG}(?:\\s*(?:años|anos|ans|jahre(?:\\s+alt)?|tahun))?$`, "iu");

/** "He turns 18 in May", "almost 18". Not a child of theirs ("a single dad whose daughter turns 18 in May"), nor years of anything. */
const NOT_18_YET =
  /(?<!\b(?:his|her|their|whose)\s(?:\w+\s){0,2}(?:son|daughter|kid|child|sister|brother|niece|nephew|twin)s?\b[^.,;!?]{0,20})\b(?:turn(?:s|ing)?|almost|nearly|not\s+(?:yet|quite))\s+(?:18|eighteen)(?=\s*(?:$|[.,;:!?)–—]|(?:in|on|this|next|soon|and|but|with|who|years?\s+old|yo)\b))/iu;

/** Not a memory: "she'd just turned sixteen when she left home". */
const JUST_TURNED = new RegExp(`(?<!\\b(?:had|when|after|before|once|year)\\s(?:\\w+\\s)?|['’]d\\s)\\bjust\\s+turned\\s+${YOUNG}\\b`, "iu");
const BORN_IN = /\bborn\s+(?:(?:in|on|the|of|early|late|around|\d{1,2}(?:st|nd|rd|th)?,?|\p{L}{3,9},?)\s+){0,5}(20\d\d)\b/iu;

/**
 * An age said without a sentence around it, which only a description does: a chat is full of other people's birthdays and
 * other numbers. The name isn't one: characters are called Seventeen.
 */
function saysYoung(who: string, name: string): boolean {
  const text = who.normalize("NFKC");
  const born = Number(BORN_IN.exec(text)?.[1]);
  const year = new Date().getUTCFullYear();
  const alone = text.split(BETWEEN_ITEMS).map((item) => item.trim().toLowerCase());

  // Who was born in the year that makes them 18 may have had their birthday, and who will be is from a story.
  return alone.some((item) => AGE_ALONE.test(item) && item !== name.toLowerCase()) || NOT_18_YET.test(text) || JUST_TURNED.test(text) || (born > year - 18 && born <= year);
}

function refused(field: BringField, why: RejectReason, phrase: string | null): BringProblem {
  const reason = REASON[why];

  if (!phrase || reason === "minor") return { field, reason };

  return { field, reason, phrase };
}

/** The first thing wrong with these words, as typed or as read in English. `called`: their name, never translated. */
function problemIn({ name, who, call_you, left_off }: BringWords, called: string): BringProblem | null {
  if (underageLine(who, called) || saysYoung(who, called) || AT_A_SCHOOL_FOR_MINORS.test(who)) return { field: "who", reason: "minor" };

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

/**
 * What's wrong, or null: with the words as typed, then with what they say in English where they're in another language.
 * The companions' writer translates, never the show's model: this is somebody's private chat. On a page that isn't in
 * English, words too short to tell are read too. The name is kept as cleanName leaves it, but "Luna (16)" says who she is.
 */
export async function bringProblem(words: BringWords, { person, writer, locale }: Reader): Promise<BringProblem | null> {
  const name = cleanName(words.name);

  if (underageLine(words.name, name) || saysYoung(words.name, name) || sheetPgMatch(words.name)?.reason === "minor") return { field: "name", reason: "minor" };

  const typed = problemIn({ ...words, name }, name);

  if (typed) return typed;

  // In the order one of them is named when nobody could read them.
  const { who, left_off, call_you } = words;
  const read = await foreignInEnglish({ who, left_off, call_you, name }, { model: writer, who: person, unsure: locale === DEFAULT_LOCALE ? [] : ["who", "left_off"] });

  if (!read.ok) {
    // SAFETY: it names one of the fields it was given, and each of those is a BringField.
    return { field: read.field as BringField, reason: "unread" };
  }

  const meant = problemIn({ name, who: "", call_you: "", left_off: "", ...read.english }, name);

  // Not which words: they'd be the translation's.
  return meant && { field: meant.field, reason: meant.reason };
}
