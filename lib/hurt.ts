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
 * What it says is kept on the messages it's about (companion_messages.painful): who was hurt, never what happened. The
 * help stands under the reply, memory leaves those messages alone, and no picture or idea is made from them.
 */
import type { CrisisResources } from "./crisis";
import { clientMsg, msg } from "./i18n/translate";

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

/** Who was hurt, as an answer's first field says it; null for nobody. Read as text, so an answer that was cut off still tells. */
export function hurtOf(raw: string): WhoWasHurt | null {
  const said = /"hurt"\s*:\s*"([^"]*)"/.exec(raw)?.[1].trim().toLowerCase();

  return WHO_WAS_HURT.find((who) => who === said) ?? null;
}

/** Said when no reply the writer drew could be: never a joke or a change of subject. */
export const KIND_LINE = msg("I'm so sorry. Nobody should have to go through that. I'm here if you want to talk about it.");

/** What somebody reads when a message about it can't go in as it's written. */
export const HURT_REFUSED = msg(
  "That can't go in the way it's written. If somebody did this to you, or to someone you know, it isn't your fault. You can tell them while you're texting, without the details. And these people know about exactly this, for free:",
);

/* ------------------------------------------------ the help ------------------------------------------------ */

/**
 * Who to call, in English, as the API and MCP send it (checked 2026-12-29: docs/safety-protocol.md has where). As in
 * CRISIS_RESOURCES (lib/crisis.ts), the last line in another language gives the numbers of the countries that speak it.
 */
export const HURT_RESOURCES: CrisisResources = {
  message: clientMsg("If somebody hurt you, or someone you know, you don't have to deal with it alone. These people know about exactly this, and it's free to call:"),
  lines: [
    {
      region: clientMsg("US"),
      how: clientMsg("Domestic violence: 800-799-7233, or text START to 88788. Sexual assault: 800-656-4673, or text HOPE to 64673"),
      href: "https://www.thehotline.org",
    },
    { region: clientMsg("UK"), how: clientMsg("Domestic abuse: 0808 2000 247. Rape and sexual assault: 0808 500 2222"), href: "https://www.nationaldahelpline.org.uk" },
    { region: clientMsg("Ireland"), how: clientMsg("Women's Aid: 1800 341 900. Rape Crisis: 1800 77 8888"), href: "https://www.womensaid.ie" },
    { region: clientMsg("Everywhere else"), how: clientMsg("findahelpline.com lists the free helplines for this in your country"), href: "https://findahelpline.com" },
  ],
  protocol: "/safety#hurt",
};

/** The help stays under the reply until they've written this many messages more. */
const HELP_STAYS = 3;

type Told = { id: string; role: "user" | "character" | "system"; painful?: boolean };

/** The message the help stands under: the newest reply about it, for as long as that's what the chat is about. */
export function helpUnder(messages: readonly Told[]): string | null {
  const at = messages.findLastIndex((m) => m.role === "character" && m.painful);
  const since = messages.slice(at + 1).filter((m) => m.role === "user").length;

  return at >= 0 && since < HELP_STAYS ? messages[at].id : null;
}

/**
 * Whether the newest reply is the first in a while to be about it. Telegram, Discord and an agent have nowhere for the
 * help to stand, so it's written out after that one, and not after each that follows.
 */
export function helpDue(messages: readonly Told[]): boolean {
  const theirs = messages.findLastIndex((m) => m.role === "user");
  const reply = messages.slice(theirs + 1);

  return reply.some((m) => m.role === "character" && m.painful) && helpUnder(messages.slice(0, theirs + 1)) === null;
}

/** The help as a message of its own, for a chat that lives in another app. */
export const helpLines = (resources: CrisisResources): string => [resources.message, ...resources.lines.map((l) => `${l.region}: ${l.how}`)].join("\n");
