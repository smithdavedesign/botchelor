/**
 * Three of the house cast as the swipe deck shows a card (the visual pop audit's pass 3 leftovers, /create): beside an
 * empty form they take turns as the example, until the person types; on a phone their faces are a slim strip above the
 * first question. Real characters from lib/house.ts with their committed portraits, so the example is somebody on the
 * show rather than an "MV" in a circle. Built on the server and passed down, so the client never carries the whole cast.
 * Their words are in the reader's language: an example nobody can read is no example.
 */
import { HOUSE_CHARACTERS, type HouseCharacter } from "./house";
import { english, msg, type T } from "./i18n/translate";
import { formFor, type Gender } from "./i18n/words";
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

/**
 * What the three say in lib/house.ts, marked for the catalogs here: scripts/portraits.mjs loads that file in plain Node,
 * so it can't import `msg` itself. tests/create-house-deck.test.ts holds the two together.
 */
const WORDS: Record<(typeof HOUSE_DECK_IDS)[number], Pick<HouseCharacter, "bio" | "traits" | "want" | "dealbreaker">> = {
  "house-juniper": {
    bio: msg("A lighthouse keeper who hosts a ghost-story podcast with eleven loyal listeners. Talks to the gulls; the gulls have not talked back yet."),
    traits: [msg("curious"), msg("deadpan"), msg("loyal")],
    want: msg("A co-host who believes in at least one ghost"),
    dealbreaker: msg("Anyone who interrupts a story before the twist"),
  },
  "house-dex": {
    bio: msg("A retired stunt double who was set on fire nineteen times, professionally. Now teaches pottery and flinches at birthday candles."),
    traits: [msg("brave"), msg("gentle"), msg("superstitious")],
    want: msg("A quiet night that stays quiet"),
    dealbreaker: msg("Surprise parties"),
  },
  "house-sable": {
    bio: msg("Throws surprise parties for strangers and has never once been caught. Owns forty-one party hats and no dining table."),
    traits: [msg("reckless"), msg("warm"), msg("loud")],
    want: msg("Someone who says yes before hearing the plan"),
    dealbreaker: msg("Checking the time"),
  },
};

const FORM: Record<HouseCharacter["pronouns"], Gender> = { "she/her": "feminine", "he/him": "masculine", "they/them": "neutral" };

/** The three cards, in turn order; any id no longer in the house is left out. */
export function houseDeckCards(t: T = english): DeckCard[] {
  return HOUSE_DECK_IDS.flatMap((id) => {
    const c = HOUSE_CHARACTERS.find((h) => h.id === id);
    if (!c) return [];
    const { bio, traits, want, dealbreaker } = WORDS[id];

    return [
      {
        id: c.id,
        name: c.name,
        age: c.age,
        hue: c.hue,
        portrait: characterPortrait(c.id),
        bio: t(bio),
        traits: traits.map((trait) => formFor(FORM[c.pronouns], t(trait))),
        want: t(want),
        dealbreaker: t(dealbreaker),
      },
    ];
  });
}
