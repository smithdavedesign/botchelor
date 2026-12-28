/**
 * What the short form on /import says when somebody can't be brought (app/api/characters/bring/route.ts), in the
 * visitor's language. Said by the server, which knows why, so none of it is in anybody else's page.
 */
import type { BringProblem } from "./bring-check";
import { NAME_MAX_WORDS } from "./field-limits";
import type { T } from "./i18n/translate";
import { UNDER_18_MESSAGE } from "./minor-flags";

/**
 * Why nothing was saved, when it isn't about their words. `replies` and `characters`: what somebody without an account
 * has run out of. `closed`: nobody can chat without one here, or the form is off.
 */
export type BringStop = "invalid_bring" | "closed" | "adults_only" | "no_cookies" | "replies" | "characters" | "limited";

export function stopWords(t: T, stop: BringStop): string {
  switch (stop) {
    case "invalid_bring":
      return t("Fill in their name, an age of 18 or more and who they are, and tick the box.");
    case "closed":
      return t("This isn't open right now. Try again later.");
    case "adults_only":
      return t(UNDER_18_MESSAGE);
    case "no_cookies":
      return t("This browser didn't keep the cookie that makes the chat yours. Allow cookies for this site, then press the button again.");
    case "replies":
      return t("You've used your free replies without an account. With a free account they can text you now.");
    case "characters":
      return t("That's as many characters as you can talk with without an account. With a free one they can text you now.");
    case "limited":
      // Theirs, their address's or everybody's, for the hour or the day: true of each.
      return t("We can't take another character right now. Try again later: what you wrote stays on this page.");
  }
}

/** What to change in one box. Never which words, for somebody under 18: that would be a way to find words that pass. */
export function problemWords(t: T, { reason, phrase: words, count = 0 }: BringProblem): string {
  if (reason === "minor") return t("This reads as somebody under 18. Every character here is an adult, so we can't bring them in.");

  if (reason === "long") return t("{n} words: a name can have at most {max}. Shorten it here (a nickname works).", { n: count, max: NAME_MAX_WORDS });

  if (reason === "personal") return t("Leave out phone numbers, addresses, emails and links.");
  if (reason === "unread") return t("We couldn't read this just now. Try again in a minute.");
  if (words && reason === "story") return t("“{words}” is from somebody else's story. Here they need a name and a life you made up.", { words });
  if (words && reason === "real_person") return t("“{words}” reads as a real person. Only made-up characters can come.", { words });
  if (words && reason === "pg") return t("“{words}” is too much for a PG show. Put it another way.", { words });

  return t("We can't keep this the way it's written. Put it another way.");
}
