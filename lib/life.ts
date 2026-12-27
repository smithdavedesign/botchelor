/**
 * A life that moves (David, 2026-10-15: "more room to grow"). Every character has something going on THIS
 * week: a small, fresh piece of their life to bring up on a date, so a character on its tenth date isn't
 * retelling its bio. It changes every season (the Monday-to-Monday week, lib/season-cast.ts).
 *
 * Where it comes from:
 *  - its creator can write one ("Just adopted a very old cat"), which lasts for the season it was written in;
 *  - otherwise the show deals one from the pool below, by seed (character id + season), so it's stable all week
 *    and different next week. A creator can also say "nothing this week" (an empty update).
 *
 * Public (it's on the card, like a status line). Prompts only: the engine never reads it, so it changes what a
 * character might mention, never how a date ends. Pure, no database.
 */
import { seedFrom } from "./engine";
import { weekIdOf as seasonIdAt } from "./season-window";

export const THIS_WEEK_MAX = 140;

/** What's stored on characters.this_week: the creator's own update and the season it was written for. */
export type StoredThisWeek = { text: string; season: string };

/**
 * Small, harmless, adult-life news, written as a status line with no subject ("Pet-sitting a very judgemental
 * cat"), so the same words work on the card and in the character's own prompt, whatever its pronouns.
 */
export const LIFE_EVENTS: readonly string[] = [
  "A new houseplant, already named",
  "Got locked out twice this week",
  "Learning to juggle from videos",
  "Signed up for a 5k, now having second thoughts",
  "Won a pub quiz on a technicality",
  "A new upstairs neighbour who plays the tuba",
  "Finally fixed a squeaky door, and unreasonably proud of it",
  "Accidentally joined a book club",
  "Day four of giving up coffee",
  "A new haircut, still deciding about it",
  "Found a twenty in an old coat",
  "Dreamt about being a pirate and can't shake it",
  "Pet-sitting a very judgemental cat",
  "Rearranged the furniture; keeps walking into the sofa",
  "Got stuck in a lift for forty minutes",
  "Started a sourdough starter named Gerald",
  "Signed up for a pottery class on impulse",
  "Halfway through a very long novel, with opinions",
  "Lost a bet: wearing a ridiculous hat all week",
  "Phone screen cracked in a perfect star shape",
  "Learning the name of every bird in the park",
  "Just found out a word they use all the time is pronounced differently",
  "A new job title, same desk",
  "Writing the speech for a friend's wedding next month",
  "Finally finished a video game started years ago",
  "Booked a holiday and immediately started worrying about it",
  "Has viewed eleven tiny flats this week",
  "First ever karaoke night, and now can't stop",
  "Started journaling; it's mostly lists",
  "A parking ticket in a spot with no sign (allegedly)",
  "Adopted a very old, very calm dog",
  "Repainting the kitchen a colour that's already a regret",
  "Asked to judge a chilli cook-off",
  "Took up birdwatching; one pigeon so far",
  "Cooking every recipe in one cookbook",
  "Fighting a cold and denying it",
  "Bought a bicycle and relearning to ride it",
  "Deep in a feud with a vending machine",
  "Volunteered at an animal shelter; wants to adopt all of them",
  "Saying yes to everything this week",
  // #2628: more of the low-key kind, so two characters sharing a week's news is rarer.
  "Reorganised the spice rack alphabetically, then by colour",
  "Trying to drink more water; mostly forgetting",
  "Found an old school report and feels seen",
  "Taught a niece a card trick and now regrets it",
  "A new pair of shoes that are winning the argument",
  "Started running in the mornings; twice so far",
  "Fixed a wobbly table with a folded receipt",
  "Got really into a podcast about lighthouses",
  "Lent out a favourite book and is quietly worried",
  "Took a wrong bus and found a great bakery",
  "Learning three chords on a borrowed ukulele",
  "Agreed to help a friend move house on Saturday",
  "Has a tomato plant that finally fruited",
  "Mid-way through a jigsaw with a lot of sky",
  "Planning a surprise party and terrible at secrets",
  "Started a crossword streak; day nine",
  "Locked in a friendly rivalry over a chess app",
  "Cleared out a cupboard and found three umbrellas",
  "Taking a weekend course in first aid",
  "Watching a whole cooking show in one go",
  "Got a compliment from a stranger and is still riding it",
  "Wore odd socks to work and nobody said a thing",
  "Built a flat-pack wardrobe with one screw left over",
  "Trying a new route to work every day",
  "Organising old photos into albums at last",
  "Just started learning to swim properly",
  "Has been asked to be a godparent",
  "Growing basil on the windowsill, and very proud of it",
  "Keeps bumping into the same person at the corner shop",
  "Took up knitting; one very long scarf",
  "Mending a jumper instead of buying a new one",
  "Lost an hour to a documentary about bridges",
  "Signed up for a choir that meets on Wednesdays",
  "Has a library book that's three weeks overdue",
  "Trying to learn the names of the neighbours' kids",
  "Making a playlist for every mood and labelling them",
  "Bought a fancy notebook and is scared to write in it",
  "A cousin is staying on the sofa all week",
  "Practising a work presentation on an unimpressed cat",
  "Learned to make proper dumplings, nearly",
] as const;

/**
 * The house cast's ids (lib/house.ts HOUSE_CHARACTERS, in its order; tests/loop40-2624-2632.test.ts keeps the two lists the
 * same). Kept here, not imported, so this module stays light for the pages that only need THIS_WEEK_MAX.
 */
export const HOUSE_LIFE_IDS: readonly string[] = [
  "house-rafe", "house-juniper", "house-dex", "house-marisol", "house-teo", "house-nell", "house-sable", "house-orin", "house-imogen",
  "house-kaz", "house-wally", "house-perpetua", "house-ines", "house-boaz", "house-lior",
];

/**
 * The event the show deals a character for a season: stable all week, different next week. #2628 (the 2026-12-04-0345
 * run: house Kaz and another agent's Thessaly both "Adopted a very old, very calm dog", which read as a leak between them):
 * the house cast is dealt a block of the pool, one each in a seeded order, so no two of them share one; every other
 * character is dealt by its seed from the rest, so it never shares one with the house cast, and with another agent's
 * character only by chance (1 in the rest of the pool). Pure: the same character and season, the same event.
 */
export function dealtEvent(characterId: string, season: string): string {
  const n = LIFE_EVENTS.length;
  const offset = seedFrom("house-block", "this-week", season) % n;
  const house = [...HOUSE_LIFE_IDS].sort((x, y) => seedFrom(x, "this-week", season) - seedFrom(y, "this-week", season) || (x < y ? -1 : 1));
  const rank = house.indexOf(characterId);
  if (rank >= 0) return LIFE_EVENTS[(offset + rank) % n];
  return LIFE_EVENTS[(offset + house.length + (seedFrom(characterId, "this-week", season) % (n - house.length))) % n];
}

/**
 * What's new in a character's life this week, or null for "nothing this week". The creator's own update wins
 * during the season it was written for; after that (or with none) the show deals one. Never to a character somebody
 * brought here from another app (`brought`, lib/brought.ts): the show makes nothing up about who that is.
 */
export function thisWeek(characterId: string, stored: StoredThisWeek | null | undefined, now: Date = new Date(), brought: unknown = null): string | null {
  const season = seasonIdAt(now);
  if (stored && stored.season === season) return stored.text.trim() || null;
  return brought ? null : dealtEvent(characterId, season);
}

/** Whether the creator wrote this week's update themselves (vs the show dealing one). */
export function isOwnUpdate(stored: StoredThisWeek | null | undefined, now: Date = new Date()): boolean {
  return Boolean(stored && stored.season === seasonIdAt(now));
}

/** Stamps a creator's update with the current season; null (back to the show's pick) stays null. */
export function stampThisWeek(text: string | null, now: Date = new Date()): StoredThisWeek | null {
  return text === null ? null : { text: text.trim(), season: seasonIdAt(now) };
}
