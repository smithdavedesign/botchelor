/**
 * OC questions (app/tools/oc-questions): questions to ask an original character, by theme, plus one picked at random.
 *
 * Fixed content, no model and no database. Each question has a stable id (its theme and number), so "a question at
 * random" is an address anyone can share, and every question has an anchor on the page. The love-life theme is the
 * one Botchelor's dates answer by themselves; the page says so.
 *
 * English here, as agents read them (lib/mcp/oc-tools.ts); the page translates each where it shows it.
 */

import { msg } from "./i18n/translate";
import { OC_QUESTIONS_PATH } from "./tool-paths";

export { OC_QUESTIONS_PATH };

export type OcQuestionTheme = { id: string; title: string; blurb: string; questions: readonly string[] };

export const OC_QUESTION_THEMES: readonly OcQuestionTheme[] = [
  {
    id: "basics",
    title: msg("The basics"),
    blurb: msg("The things anyone would learn in the first ten minutes."),
    questions: [
      msg("What name do they go by, and who still calls them by their full name?"),
      msg("How old are they, and how old do they feel?"),
      msg("What do they do all day, and what do they tell people they do?"),
      msg("Where do they live, and what does it look like at eleven at night?"),
      msg("What's the first thing people notice about them?"),
      msg("What do they always have on them?"),
      msg("How do they take their coffee or tea, or what do they drink instead?"),
      msg("What does their voice sound like when they're tired?"),
      msg("Morning person or night person, and who made them that way?"),
      msg("What would they grab first if the building were on fire?"),
      msg("What do they spend too much money on?"),
      msg("What's on their phone's lock screen?"),
    ],
  },
  {
    id: "past",
    title: msg("Their past"),
    blurb: msg("Where they came from, and what they don't say about it."),
    questions: [
      msg("What's their earliest memory, and is it true?"),
      msg("Who raised them, and what did that person get wrong?"),
      msg("What did they want to be when they were small?"),
      msg("What's the worst thing that happened to them that they now tell as a funny story?"),
      msg("Who was their first best friend, and what happened to them?"),
      msg("What did they leave behind when they left home?"),
      msg("What's a smell that takes them straight back somewhere?"),
      msg("What's the one decision they'd undo?"),
      msg("What did they lose that they still look for?"),
      msg("Who do they owe something to?"),
      msg("What rumour about them is half true?"),
      msg("When did they last cry, and who saw?"),
    ],
  },
  {
    id: "personality",
    title: msg("Personality and quirks"),
    blurb: msg("How they move through a room, and the small things that give them away."),
    questions: [
      msg("What makes them laugh when they shouldn't?"),
      msg("What's a small rule they follow that nobody asked them to?"),
      msg("What do they do with their hands when they're nervous?"),
      msg("What do they lie about most often?"),
      msg("What do they think their best quality is, and what do their friends say it is?"),
      msg("How do they act when they're wrong?"),
      msg("What do they collect, on purpose or by accident?"),
      msg("What's a word they use too much?"),
      msg("What would they do with a free Tuesday?"),
      msg("What do they hate that everyone else seems to love?"),
      msg("Are they the one who plans the trip or the one who gets lost?"),
      msg("What's their tell when they're lying?"),
      msg("What do they hum without noticing?"),
    ],
  },
  {
    id: "love",
    title: msg("Love life and dating"),
    blurb: msg("The questions a first date asks. Botchelor's dates answer these ones for you."),
    questions: [
      msg("What's their idea of a perfect first date, and what would they actually enjoy?"),
      msg("What's their type, and who was the exception?"),
      msg("What's their dealbreaker?"),
      msg("How do they flirt, and do they know they're doing it?"),
      msg("What did their last relationship teach them?"),
      msg("Do they text first?"),
      msg("What would make them leave a date early?"),
      msg("What do they want from love that they'd never say out loud?"),
      msg("Who do they talk to after a good date? After a bad one?"),
      msg("What would they cook, or order, for someone they liked?"),
      msg("What's the most romantic thing anyone has done for them?"),
      msg("How do they say sorry?"),
      msg("Are they the one who falls first?"),
      msg("What would a second date with them look like?"),
    ],
  },
  {
    id: "relationships",
    title: msg("Friends, family and rivals"),
    blurb: msg("The people around them, and what they'd do for each one."),
    questions: [
      msg("Who would they call at three in the morning?"),
      msg("Who's their rival, and do they secretly like them?"),
      msg("Which friend do they envy a little?"),
      msg("What do their parents think they do?"),
      msg("Who are they trying to impress?"),
      msg("Who knows their real name, password or secret?"),
      msg("What do people say about them when they leave the room?"),
      msg("Who would they lie for?"),
      msg("Who have they never forgiven?"),
      msg("What do they do for the people they love that nobody notices?"),
      msg("Who would they want at their birthday, and who would actually come?"),
    ],
  },
  {
    id: "deep",
    title: msg("The deep end"),
    blurb: msg("Fears, wants and the stuff a story is really about."),
    questions: [
      msg("What are they most afraid of, and what are they afraid people will find out?"),
      msg("What do they want more than anything, and what are they doing to get it?"),
      msg("What would they never do, and what would make them do it?"),
      msg("What do they believe that most people don't?"),
      msg("What would they change about themselves?"),
      msg("What does a good day look like for them, ten years from now?"),
      msg("What do they think happens after we die?"),
      msg("What would make them walk away from everything?"),
      msg("What do they need that's different from what they want?"),
      msg("What's the kindest thing they've ever done, and did anyone know?"),
      msg("What would they tell their younger self?"),
      msg("What do they think love is?"),
    ],
  },
  {
    id: "fun",
    title: msg("Just for fun"),
    blurb: msg("Quick ones for a warm-up, an ask-the-OC post or a writing prompt."),
    questions: [
      msg("What's their go-to karaoke song?"),
      msg("What would their dating profile's first line be?"),
      msg("Which season are they?"),
      msg("What would they be famous for?"),
      msg("What's their comfort film, book or show?"),
      msg("What's their most useless talent?"),
      msg("What would their last meal be?"),
      msg("If they had a shop, what would it sell?"),
      msg("What animal would they be, and do they agree?"),
      msg("What would they do with a million?"),
      msg("What's in their fridge right now?"),
      msg("How would they spend the first hour of a zombie outbreak?"),
    ],
  },
];

/** One question with its stable id ("love-3") and its theme. */
export type OcQuestion = { id: string; text: string; theme: OcQuestionTheme };

export const OC_QUESTIONS: readonly OcQuestion[] = OC_QUESTION_THEMES.flatMap((theme) =>
  theme.questions.map((text, i) => ({ id: `${theme.id}-${i + 1}`, text, theme })),
);

/** A question from an address's ?q=, or null. */
export function readQuestion(raw: unknown): OcQuestion | null {
  return typeof raw === "string" ? (OC_QUESTIONS.find((q) => q.id === raw) ?? null) : null;
}

/** The next "ask me another" question after this one: steps by a prime so it hops between themes, and never repeats itself. */
export function nextQuestion(current: OcQuestion | null): OcQuestion {
  const i = current ? OC_QUESTIONS.indexOf(current) : -1;

  return OC_QUESTIONS[(i + 37) % OC_QUESTIONS.length];
}

export const ocQuestionHref = (q: OcQuestion) => `${OC_QUESTIONS_PATH}?q=${q.id}#ask`;
