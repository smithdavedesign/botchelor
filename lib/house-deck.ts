/**
 * Three of the house cast as the swipe deck shows a card (the visual pop audit's pass 3 leftovers, /create): beside an
 * empty form they take turns as the example, until the person types; on a phone their faces are a slim strip above the
 * first question. Real characters from lib/house.ts with their committed portraits, so the example is somebody on the
 * show rather than an "MV" in a circle. Built on the server and passed down, so the client never carries the whole cast.
 * Their words are in the reader's language: an example nobody can read is no example.
 */
import { castIn } from "./cast-words";
import { HOUSE_CHARACTERS } from "./house";
import { english, msg, type T } from "./i18n/translate";
import { characterPortrait } from "./portraits";

export type DeckCard = {
  id: string;
  name: string;
  age: number;
  hue: number;
  portrait: string | null;
  bio: string;
  traits: readonly string[];
  want: string;
  dealbreaker: string;
};

/** Who takes turns: a spread of temperaments (the loner, the gentle giant, the chaotic extrovert), all with portraits. */
export const HOUSE_DECK_IDS = ["house-juniper", "house-dex", "house-sable"] as const;

/** What each can't stand, as lib/house.ts has it: only here is a dealbreaker read out (lib/cast-words.ts has the rest). */
const DEALBREAKERS: Record<(typeof HOUSE_DECK_IDS)[number], string> = {
  "house-juniper": msg("Anyone who interrupts a story before the twist"),
  "house-dex": msg("Surprise parties"),
  "house-sable": msg("Checking the time"),
};

/** The three cards, in turn order; any id no longer in the house is left out. */
export function houseDeckCards(t: T = english): DeckCard[] {
  return HOUSE_DECK_IDS.flatMap((id) => {
    const c = HOUSE_CHARACTERS.find((h) => h.id === id);
    if (!c) return [];
    const { name, age, hue, bio, traits, want } = castIn(t, c);

    return [{ id, name, age, hue, portrait: characterPortrait(id), bio, traits, want, dealbreaker: t(DEALBREAKERS[id]) }];
  });
}
