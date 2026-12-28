/**
 * What stops somebody bringing a character here from another app (app/api/characters/bring/route.ts): the first thing
 * wrong with what they typed, by field and reason, so the form can say what to change and keep the rest. The show's own
 * checks do the reading; this says which one each field meets.
 *
 * - Who the character is goes on its sheet, so it meets what a sheet meets: adults, nobody real or from someone else's
 *   story, PG (lib/safety.ts sheetPgMatch, lib/franchises.ts).
 * - Where the two left off is only ever in their own chat, so it meets what a message there meets (checkFamilyTalk).
 */
import { ageInStory, type AgeBox, type Whose } from "./age-ask";
import { underageItem, underageLine } from "./age-said";
import { NAME_MAX_WORDS, nameWords } from "./field-limits";
import { characterCopy } from "./franchises";
import { DEFAULT_LOCALE, type Locale } from "./i18n/locales";
import { cleanName } from "./import-character";
import { foreignInEnglish } from "./language-check";
import type { Model } from "./model";
import { checkFamilyTalk, sheetPgMatch, trippedWords, type RejectReason, type SheetMatch } from "./safety";
import { escapeRegExp } from "./text";

export type BringWords = { name: string; who: string; call_you: string; left_off: string };

export type BringField = keyof BringWords;

/** `story`: from someone else's book, film, show or game. `unread`: in a language the check couldn't read just now. `long`: a name of too many words. */
export type BringReason = "minor" | "story" | "real_person" | "pg" | "personal" | "unread" | "long" | "other";

/**
 * `phrase`: the words that did it, for the page to quote. Never for `minor`: that would be a way to find words that pass.
 * `count`: how many words a `long` name has.
 */
export type BringProblem = { field: BringField; reason: BringReason; phrase?: string; count?: number };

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

/**
 * "The bad boy at my high school": the sheet check knows "high school student", and lets a sweetheart from one through. "My
 * bully from high school, now my boss" is a grown-up, so it's the reader's to say.
 */
const AT_A_SCHOOL_FOR_MINORS = /\b(?:boys?|girls?|guys?|kids?|students?|jocks?|bull(?:y|ies)|nerds?|crush|cheerleaders?|captain|classmates?)\s+(?:at|in|from|of)\s+(?:(?:my|our|the|a|his|her|their)\s+)?(?:high|middle|secondary|junior high|boarding)[\s-]?school\b/i;

/**
 * Said to be somebody: "she's a real person", "It's a real person, my ex", "A real person.", "my late husband". Who they were with in the story
 * is theirs to make up, and so is somebody who wants to be a real person.
 */
const SOMEBODY_REAL =
  /\b(?:is|was|(?:he|she|it)['’]?s|they['’]?re|are)\s+(?:actually\s+|really\s+)?(?:a\s+)?real\s+(?:person|people|human|life)\b|(?<=(?:^|[.!:;(–—]|\bmy\s[\p{L}\s-]{1,30},)\s?)(?:an?\s+)?(?:real|actual)\s+person(?=\s?(?:$|[.,!;:)–—])|\s+i\s+(?:used\s+to|knew|know|met|dated|loved|lost)\b)|\bbased\s+on\s+(?:my|a|an)\s+(?:real|actual)\b|\bmy\s+(?:late|deceased|dead)\s+(?:husband|wife|partner|boyfriend|girlfriend|fianc[eé]e?|mother|father|mom|mum|dad|son|daughter|brother|sister|friend|grandmother|grandfather|grandma|grandpa)\b/iu;

function refused(field: BringField, why: RejectReason, phrase: string | null): BringProblem {
  const reason = REASON[why];

  if (!phrase || reason === "minor") return { field, reason };

  return { field, reason, phrase };
}

/** Who is under 18 in a box that may say somebody is: the careful reader's answer, or null (lib/age-ask.ts whoseAge). */
export type AskWhose = (box: Extract<AgeBox, BringField>) => Promise<Whose | null>;

/** Somebody else, or a count of something: neither the character nor whoever wrote it. */
const passes = (whose: Whose | null): whose is "somebody" | "nobody" => whose === "somebody" || whose === "nobody";

/** A name past what one may have here. The other app's labels around it aren't counted: they come off (cleanName). */
function longName(typed: string): BringProblem | null {
  const count = nameWords(typed.replace(/\([^)]*\)|\[[^\]]*\]/g, " ").split(/\s+/).map(cleanName).join(" "));

  return count > NAME_MAX_WORDS ? { field: "name", reason: "long", count } : null;
}

/** Whether the lists hear an age said of the character, by name or as he or she. "Kai's 7 year old daughter" is hers. */
function saysTheirAge(who: string, called: string): boolean {
  const said = who.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(called)}['’]s(?![\\p{L}\\p{N}])`, "giu"), "his");

  return underageLine(said, called) !== null || underageItem(said, called);
}

/**
 * What the sheet's check finds in who they are. Its words for somebody under 18 may be about anybody ("drives like a
 * teenager"), so it goes by whose they are (`ask`), as the last box does, and the rest is still checked. The whole sheet
 * is read again when the character is put on the show.
 */
async function sheetTrips(who: string, ask: () => Promise<Whose | null>): Promise<SheetMatch | null> {
  const tripped = sheetPgMatch(who);

  if (tripped?.reason !== "minor") return tripped;
  const theirs = await ask();

  if (!passes(theirs)) return tripped;
  // The phrase comes in small letters, one space between two words.
  const rest = who.replace(new RegExp(tripped.phrase.split(" ").map(escapeRegExp).join("[^\\p{L}\\p{N}]+"), "giu"), " ");
  const other = rest === who ? tripped : await sheetTrips(rest, ask);

  return other ?? (checkFamilyTalk(who, theirs).ok ? null : tripped);
}

/** A character called Seven: spelled the way their name is, it's no age. "Seven is seven years old" still has one. */
const NUMBER_NAME = /^(?:\d{1,2}|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|(?:thir|four|fif|six|seven|eigh|nine)teen)$/i;

const withoutNumberName = (text: string, names: readonly string[]): string =>
  names.filter((n) => NUMBER_NAME.test(n)).reduce((said, n) => said.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(n)}(?![\\p{L}\\p{N}]|[\\s-]*(?:years?|yrs?|yo|y/o)\\b)`, "gu"), "Robin"), text);

/**
 * The first thing wrong with these words, as typed or as read in English. `called`: their name, never translated. Whose
 * age a box has is only asked when it seems to have one.
 */
async function problemIn({ name, who, call_you, left_off }: BringWords, called: string, whose: AskWhose): Promise<BringProblem | null> {
  if (!passes(await ageInStory("who", who, called, () => whose("who"))) || (AT_A_SCHOOL_FOR_MINORS.test(who) && !passes(await whose("who")))) return { field: "who", reason: "minor" };

  if (!passes(await ageInStory("left_off", left_off, called, () => whose("left_off")))) return { field: "left_off", reason: "minor" };

  const copy = characterCopy({ name, bio: who });

  if (copy) return { field: copy.field === "name" ? "name" : "who", reason: "story", phrase: copy.phrase };

  const real = SOMEBODY_REAL.exec(who)?.[0];

  if (real) return { field: "who", reason: "real_person", phrase: real };

  const named = sheetPgMatch(name);

  if (named) return refused("name", named.reason, named.phrase);

  const told = await sheetTrips(withoutNumberName(who, [called, name]), async () => (saysTheirAge(who, called) ? "character" : whose("who")));

  if (told) return refused("who", told.reason, told.phrase);

  for (const [field, text] of [["call_you", call_you], ["left_off", left_off]] as const) {
    const said = checkFamilyTalk(text);

    if (said.ok) continue;

    if (field === "call_you" || said.reason !== "minor") return refused(field, said.reason, trippedWords(text));

    const theirs = await whose(field);
    const rest = passes(theirs) ? checkFamilyTalk(text, theirs) : said;

    // The words that did it may be the age, so none are quoted.
    if (!rest.ok) return refused(field, rest.reason, null);
  }

  return null;
}

/** `person`: whose words, for what reading them may cost a day. `locale`: the page's. */
type Reader = { person: string; writer: Model | null; locale: Locale; whose: AskWhose };

/** What's wrong with them, or null, and each box in English, once somebody has read what isn't. */
type BringRead = { problem: BringProblem | null; english: BringWords };

/**
 * What's wrong with the words as typed, or else with what they say in English where they're in another language. The
 * companions' writer translates, never the show's model: this is somebody's private chat. On a page that isn't in
 * English, words too short to tell are read too. The name is kept as cleanName leaves it, but "Luna (16)" says who she is.
 */
export async function bringProblem(words: BringWords, { person, writer, locale, whose }: Reader): Promise<BringRead> {
  const name = cleanName(words.name);

  if (underageLine(words.name, name) || underageItem(words.name, name) || sheetPgMatch(words.name)?.reason === "minor") return { problem: { field: "name", reason: "minor" }, english: words };

  const typed = (await problemIn({ ...words, name }, name, whose)) ?? longName(words.name);

  if (typed) return { problem: typed, english: words };

  // In the order one of them is named when nobody could read them.
  const { who, left_off, call_you } = words;
  const read = await foreignInEnglish({ who, left_off, call_you, name }, { model: writer, who: person, unsure: locale === DEFAULT_LOCALE ? [] : ["who", "left_off"] });

  if (!read.ok) {
    // SAFETY: it names one of the fields it was given, and each of those is a BringField.
    return { problem: { field: read.field as BringField, reason: "unread" }, english: words };
  }

  const meant = await problemIn({ name, who: "", call_you: "", left_off: "", ...read.english }, name, whose);

  // Not which words: they'd be the translation's.
  return { problem: meant && { field: meant.field, reason: meant.reason }, english: { ...words, ...read.english } };
}
