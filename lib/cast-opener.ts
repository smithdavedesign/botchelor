/**
 * A cast character opens with what happened to it (2026-11-15). When someone starts talking with a house or cast
 * character that isn't theirs, its first message used to be a model-written hello that could have come from any
 * companion app. What ours have is a life you can watch, so the opener is built from the character's last aired date:
 * who it was with, where, how it ended, its own reflection on it when the date has one (episodes.reflections), and a
 * link to watch it (lib/companion-shared.ts watchLinkEpisode: the thread puts "Watch the date" under the last bubble).
 *
 * Templates only: no model call (the hello it replaces was one). A character with no aired date opens the way it did.
 * The ending is told here on purpose when the date is between people's characters: it aired and is public, and the
 * character is telling its own news. A date with the show's own cast never tells it (lib/show-spoilers.ts).
 * COMPANION_DATE_OPENER=0 turns it off (lib/companion-shared.ts companionDateOpener).
 */
import { english, type T } from "./i18n/translate";
import type { LastDate } from "./last-date";

const firstNameOf = (name: string) => name.trim().split(/\s+/)[0] || name;

/** The tag on the opener's messages (lib/companion-shared.ts TEXT_TAG): the date it tells about. */
export const castOpenerTag = (episodeId: string): string => `opener:${episodeId}`;

/**
 * The opener's bubbles (pure): hello and the date, the character's own words about it (or a plain line by ending), and
 * an invitation to watch that ends on at most one question. `t`: the language it's told in (docs/companions.md, "In your
 * language"). The places' names and the reflections are English, so another language has neither.
 */
export function castOpenerLines(
  character: string,
  d: Pick<LastDate, "partner" | "venue" | "ending" | "reflection" | "dateNumber"> & { show?: boolean },
  t: T = english,
): string[] {
  const translated = t !== english;
  const them = firstNameOf(d.partner);
  const where = d.venue && !translated ? ` at ${d.venue}` : "";
  const hello = t("Hey, I'm {me}.", { me: firstNameOf(character) });
  const date = (d.dateNumber ?? 1) >= 2 ? t("My last date was another one with {them}{where}.", { them, where }) : t("My last date was with {them}{where}.", { them, where });
  const opener = (how: string, reflection: string, watch: string) => [`${hello} ${date} ${how}`, (translated ? null : d.reflection) ?? reflection, watch];
  // The show's own dates are never spoiled (David, 2026-11-28): who and where, and an invitation to watch, but not how
  // it went, and not the reflection (it gives the ending away).
  if (d.show) return [`${hello} ${date}`, t("I'm not saying how it went: it aired, so you can watch it yourself."), t("Come back and tell me what you made of it?")];
  switch (d.ending) {
    case "second_date":
      return opener(
        t("It went well: we both said yes to seeing each other again."),
        t("There was a moment in there I keep replaying."),
        t("It aired, so you can watch it. Tell me if you'd have said yes too."),
      );
    case "friends":
      return opener(
        t("Good company, and we left it as friends."),
        t("Nothing wrong with it, there just wasn't a spark on my side."),
        t("It aired, so you can watch it. Did I miss something?"),
      );
    case "disaster":
      return opener(
        t("It went about as badly as a date can."),
        t("It got away from both of us. I'm still a bit wound up about it."),
        t("It aired, so you can watch the whole thing. What would you have done?"),
      );
  }
}
