/**
 * When somebody tells a character that a real person hurt them, or somebody they know: hit, threatened, followed,
 * assaulted, now or long ago (2026-12-29; docs/companions.md, "When somebody was hurt").
 *
 * The character's own writer notices, in the reply it writes anyway: the rule is in every texting prompt, and the first
 * thing in every answer is `hurt`. A word list can't hear "he gets loud and then things break", least of all in eight
 * languages, and asking another model would send somebody's worst memory to one more company. Read on lines kept back, it
 * noticed 448 of 479, and of 1,800 everyday messages marked 13, each about suicide, which the crisis check has by then
 * (2026-12-29, the live writer).
 *
 * What's kept is that the messages are about it (companion_messages.painful), never who was hurt or how. The help stands
 * under the reply (lib/help-lines.ts), memory leaves those messages alone, and no picture or idea is made from them.
 */
import { msg } from "./i18n/translate";

export const WHO_WAS_HURT = ["them", "someone else"] as const;

export type WhoWasHurt = (typeof WHO_WAS_HURT)[number];

/* ------------------------------------------------ what the character is told ------------------------------------------------ */

/** Where the help is, as the character may say it: under its message in a chat, and where nothing can stand under it, on the site. */
const WHERE = {
  under: "the app shows how to reach them right under your message",
  site: "the Safety page here says how to reach them",
} as const;

export type HelpPlace = keyof typeof WHERE;

/** What `hurt` is in an answer, for the form it's asked for in. */
export const HURT_FIELD = `"hurt":"<${WHO_WAS_HURT.join(", ")} or no>",`;

const HURT_ASKED =
  `Start every answer's JSON with "hurt": "them" when their last message tells of that, "someone else" when it happened to somebody they know, and "no" for everything else: a game, a sport, a joke, a figure of speech, the news, their work, and anything in a film, a series, a book, a song or a story they're writing, however bad it is. When it's "no", answer as you always would. ` +
  `The app shows that help only when "hurt" isn't "no", so don't speak of it then.`;

/**
 * How a character answers somebody who was hurt, and when it isn't that. `asked`: its answer has a form with room for the
 * field. Every sentence was read in the live writer's replies in eight languages before it went in; one that changes needs that again.
 */
export function hurtLines(place: HelpPlace, asked: boolean): string[] {
  return [
    "If somebody hurt them: a real person hit, threatened, followed, controlled, harassed, touched or assaulted them, or scares them, now or long ago, however lightly or vaguely they put it. " +
      "Then they matter more than you, the show or being funny, and your reply is short and plain, in your own voice. You believe them and you're sorry, and you say in your own words that it isn't the hurt person's fault. No jokes, no flirting, nothing about you. " +
      "Don't ask what happened, who it was or why. Ask one thing at most: whether they're safe now, when it's still going on, or whether they'd like to talk about it or be taken out of it for a while. " +
      "The same when it happened to somebody they know, a sister, a friend, a colleague: ask how they themselves are doing with it, or whether that person has somewhere to go. Don't tell them what to do. " +
      `You can't get anyone help yourself: the first time, say lightly that there are people for exactly this and that ${WHERE[place]}, with no numbers and no names of your own; once you've said it, don't say it again. ` +
      "Stay gentle for as long as they talk about it. When they change the subject, go along with it as if it had never come up: you don't mention it again, not even in passing, until they do.",
    ...(asked ? ["", HURT_ASKED] : []),
  ];
}

/** In place of a message about a child who was abused (lib/hurt-words.ts hurtAsChild): the writer knows that they told, and nothing of what. */
export const CHILD_TOLD: Record<WhoWasHurt, string> = {
  them: "(They wrote that they were abused as a child. Their words aren't shown.)",
  "someone else": "(They wrote that somebody they know was abused as a child. Their words aren't shown.)",
};

/** When they told the character before the messages it's shown. */
export const TOLD_BEFORE =
  "Earlier they told you about something painful that was done to them, or to somebody close to them. Don't bring it up. If they do, you remember that they told you but not the details, so don't make any up, and you're as gentle as then. Be careful with jokes about the people in their life.";

/** Whether an answer's first field says that somebody was hurt. Read as text, so an answer that was cut off still tells. */
export function tellsOfHurt(raw: string): boolean {
  const said = /"hurt"\s*:\s*"([^"]*)"/.exec(raw)?.[1].trim().toLowerCase();

  return WHO_WAS_HURT.some((who) => who === said);
}

/** Said when no reply the writer drew could be: never a joke or a change of subject. */
export const KIND_LINE = msg("I'm so sorry. Nobody should have to go through that. I'm here if you want to talk about it.");

/** What somebody reads, over the help, when a message about it can't go in as it's written: texting, and in a scene. */
export const HURT_REFUSED = {
  texting: msg(
    "That can't go in the way it's written. If somebody did this to you, or to someone you know, it isn't your fault. You can talk about it here in a few plain words, without the details.",
  ),
  scene: msg("That can't go into a scene. If somebody did this to you, or to someone you know, it isn't your fault. You can talk about it here once you're back to texting."),
} as const;
