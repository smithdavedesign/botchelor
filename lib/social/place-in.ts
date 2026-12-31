/**
 * A place inside a sentence, in the reader's language (docs/i18n.md). The show's house and its date venues
 * (lib/venues.ts) are in the catalogs; a street of Heartsease, a workplace or a school keeps the name it was given.
 */
import { midSentence as inSentence, type Words } from "../i18n/words";
import { DATE_VENUES } from "../venues";
import { midSentence } from "./place-name";
import { HOUSE_PLACE } from "./world";

const SAID: ReadonlySet<string> = new Set([HOUSE_PLACE.name, ...DATE_VENUES.map((v) => v.name)]);

export function placeIn({ t, locale }: Words, name: string): string {
  return locale !== "en" && SAID.has(name) ? inSentence(locale, t(name)) : midSentence(name);
}
