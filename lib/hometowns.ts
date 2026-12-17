/**
 * Hometowns week on a lead season (format playbook move 5, the weekly producer of 2026-12-17). The season's twist for
 * week 3 is "Hometowns" (lib/season-format.ts, format meet_the_parents), but until now the chaperone on every one of
 * those dates was a random house regular (lib/simulation.ts pickChaperone): Teo met Barnaby, not Inés's grandfather.
 * This module names who a suitor brings home, so on a date between the season's lead and a suitor, the chaperone is
 * the suitor's own family:
 *
 *  - The house cast: one person from the character's public family line (lib/character-bible.ts `family`, shown on the
 *    character page under Their people). Every name below appears in that line (tests/hometowns.test.ts checks it), so
 *    nothing is invented. A character whose family line names nobody who is clearly an adult (a "little" or "younger" sibling, a niece, a child) is left out.
 *  - People's characters: their own "Who they'd bring home" (`extras.family`, public card), as they wrote it.
 *  - Nobody to bring: the date keeps the house regular chaperone, as before (the playbook: skipped, never invented).
 *
 * Flavour only: lib/engine.ts never reads it, so endings, odds and points are exactly as before. Pure: no server imports.
 */
import { msg } from "./i18n/translate";
import { HOUSE_PROFILES } from "./house-profiles";
import { shortName } from "./names";
import type { CharacterExtras } from "./extras";

/** Who a house character brings home: a first name from its family line, and what they are to it. */
export type HomeGuest = { name: string; relation: string };

/** The relation words, translatable where the season page shows them. */
const R = {
  grandfather: msg("grandfather"),
  grandmother: msg("grandmother"),
  aunt: msg("aunt"),
  dad: msg("dad"),
  dads: msg("dads"),
  mum: msg("mum"),
  sister: msg("sister"),
  brother: msg("brother"),
} as const;

export const HOUSE_HOME_GUESTS: Record<string, HomeGuest> = {
  "house-teo": { name: "Lena", relation: R.sister },
  "house-rafe": { name: "Nonna Bea", relation: R.grandmother },
  "house-marisol": { name: "Aunt Rosa", relation: R.aunt },
  "house-sable": { name: "Gil", relation: R.dad },
  "house-imogen": { name: "Elin", relation: R.sister },
  "house-kaz": { name: "Lars and Pete", relation: R.dads },
  "house-wally": { name: "Abena", relation: R.sister },
  "house-ines": { name: "Paco", relation: R.grandfather },
  "house-boaz": { name: "Meera", relation: R.mum },
  "house-lior": { name: "Aiko", relation: R.sister },
};

/** What a suitor brings home: a house character's named guest, or a person's own words for it. Null: nobody on file. */
export type HomeVisit = { guest: HomeGuest | null; family: string | null; hometown: string | null };

export function homeVisitOf(id: string, extras: Pick<CharacterExtras, "family" | "hometown"> | null | undefined): HomeVisit | null {
  const house = HOUSE_HOME_GUESTS[id];
  const hometown = (HOUSE_PROFILES[id]?.hometown ?? extras?.hometown ?? "").trim() || null;
  if (house) return { guest: house, family: null, hometown };
  const family = (extras?.family ?? "").trim();
  return family ? { guest: null, family, hometown } : null;
}

/** "a town with one newspaper" from "A town with one newspaper"; a place name keeps its capital. */
export const fromPlace = (place: string): string => (/^(A|An|The)\s/.test(place) ? place[0].toLowerCase() + place.slice(1) : place);

/**
 * The chaperone on a hometowns date, as the date's prompts name them: "Paco, Inés's grandfather, from Seville", or
 * "Siobhan's people (two older brothers who run the family diner)". English: it's the model's input, not the page's.
 */
export function homeGuestLine(suitorName: string, visit: HomeVisit): string {
  const first = shortName(suitorName) || suitorName;
  const who = visit.guest ? `${visit.guest.name}, ${first}'s ${visit.guest.relation}` : `${first}'s people (${visit.family})`;
  return visit.hometown ? `${who}, from ${fromPlace(visit.hometown)}` : who;
}

/**
 * The hometowns chaperone for a date between `aId` and `bId`, or null when it isn't the lead's date with someone who has
 * a family on file. `lead` is the running lead season's lead (lib/season-cast.ts leadAndSuitors), else null.
 */
export function hometownChaperone(
  lead: string | null | undefined,
  a: { id: string; name: string; extras?: CharacterExtras | null },
  b: { id: string; name: string; extras?: CharacterExtras | null },
): string | null {
  if (!lead || a.id === b.id) return null;
  const suitor = a.id === lead ? b : b.id === lead ? a : null;
  if (!suitor) return null;
  const visit = homeVisitOf(suitor.id, suitor.extras);
  return visit ? homeGuestLine(suitor.name, visit) : null;
}
