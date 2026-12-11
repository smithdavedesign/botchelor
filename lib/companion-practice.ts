/**
 * Flirt in another language (docs/companions.md, "Practise a language"): a thread's own setting that has the character
 * text in the language the person is learning, at their level, with one short note under each reply: the fix for a
 * mistake they made, or a word the character just used. A Companion Plan perk.
 *
 * The note is a message like any other, kept in the thread and told apart by how it starts (PRACTICE_MARK), so nothing
 * else about a reply changes: the same guards, the same limits, the same memory. Texting only: a scene and a call go on
 * as they always did.
 *
 * Shared by the server and the browser: nothing here reads a request.
 */
import { LOCALES, type Locale } from "./i18n/locales";
import { LANGUAGE_NAMES, type LanguageCode } from "./language";
import { clientMsg } from "./i18n/translate";

/** The languages a companion can text in, each in its own words (the picker reads them out as written). */
export const PRACTICE_LANGS = {
  es: "Español",
  fr: "Français",
  de: "Deutsch",
  it: "Italiano",
  pt: "Português",
  ja: "日本語",
  ko: "한국어",
  zh: "中文",
  id: "Bahasa Indonesia",
  en: "English",
} as const satisfies Partial<Record<LanguageCode, string>>;
export type PracticeLang = keyof typeof PRACTICE_LANGS;
export const PRACTICE_LANG_CODES = Object.keys(PRACTICE_LANGS) as [PracticeLang, ...PracticeLang[]];

export const PRACTICE_LEVELS = ["new", "some", "good"] as const;
export type PracticeLevel = (typeof PRACTICE_LEVELS)[number];
export const PRACTICE_LEVEL_LABELS: Record<PracticeLevel, string> = {
  new: clientMsg("Just starting"),
  some: clientMsg("I get by"),
  good: clientMsg("Pretty good"),
};

/** What a thread keeps (companion_threads.practice): the language, the level, and the language the notes are written in. */
export type Practice = { lang: PracticeLang; level: PracticeLevel; from: Locale };

/** How a note starts. A pencil, so it reads as a margin note in any language and never as something the character says. */
export const PRACTICE_MARK = "✎";

/** Whether a message is a practice note rather than something said. */
export const isPracticeNote = (text: string): boolean => text.trimStart().startsWith(PRACTICE_MARK);

/** A note's words, without its mark. */
export const practiceNoteText = (text: string): string => text.trimStart().slice(PRACTICE_MARK.length).trim();

/** The stored setting, or null for none or one this code doesn't know (a language since dropped reads as off). */
export function practiceOf(raw: unknown): Practice | null {
  if (!raw || typeof raw !== "object") return null;
  const { lang, level, from } = raw as Record<string, unknown>;
  if (typeof lang !== "string" || !(lang in PRACTICE_LANGS)) return null;
  if (!PRACTICE_LEVELS.includes(level as PracticeLevel)) return null;
  const mine = LOCALES.includes(from as Locale) ? (from as Locale) : "en";
  if (mine === lang) return null;
  return { lang: lang as PracticeLang, level: level as PracticeLevel, from: mine };
}

const LEVEL_RULE: Record<PracticeLevel, string> = {
  new: "They've only just started, so keep every sentence very short and simple: everyday words, the present tense where you can, one idea at a time.",
  some: "They get by, so keep it easy to follow: short sentences, common words, an everyday expression now and then.",
  good: "They're pretty good, so write the way you'd really text someone who grew up with it, expressions and all.",
};

/**
 * The prompt's block for a thread that's practising: the language and the level, and the note that ends the reply.
 * Two messages and the note, so the three strings a reply may hold (lib/companion-prompt.ts MAX_BUBBLES) never fold the
 * note into something said.
 */
export function practiceLines(p: Practice): string[] {
  const lang = LANGUAGE_NAMES[p.lang];
  const mine = LANGUAGE_NAMES[p.from];
  return [
    `They're practising ${lang} with you, and their own language is ${mine}. Write your messages in ${lang}. ${LEVEL_RULE[p.level]} Stay yourself: the same humour, the same flirting, the same memory of them, only in ${lang}. If they write to you in ${mine}, answer in ${lang} anyway.`,
    `This time the JSON holds one or two messages and then one last string: a note that starts with "${PRACTICE_MARK} " and is written in ${mine}. If their last message had a mistake in ${lang}, the note gives the fixed version and a few words on why, kindly, the way a friend would. If it had none, or they didn't write in ${lang}, the note explains one word or expression you just used. One short line, plain text, one thing only.`,
  ];
}
