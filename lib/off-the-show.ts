/**
 * What the show says of its regulars' life off it, on their pages (app/characters/[id]/HeartseaseCard.tsx): the family
 * they come from, who's in their life (lib/character-bible.ts) and what they do in town (lib/town.ts). Both files are read
 * by prompts too and mark nothing with msg(), so scripts/i18n-keys.ts asks for the page's part of them here. What's going
 * on with their people comes up in their texts, never on a page, and isn't in it.
 */
import { HOUSE_BIBLES } from "./character-bible";
import { ALL_HOUSE_CHARACTERS } from "./house";
import { shortName } from "./names";
import { TOWN_SPOTS, type TownSpot } from "./town";

/** What they do in town as a sentence, which is what the catalogs have: a line on its own is only the half after a name. */
export const inTownLine = (name: string, { line }: TownSpot): string => `${shortName(name)} ${line}.`;

/** Everything the card says in the show's own words, for the catalogs. */
export function offTheShowStrings(): string[] {
  const people = Object.values(HOUSE_BIBLES).flatMap(({ family, off_camera }) => [
    family,
    // "Lena" is Lena in every language. "Aunt Rosa" and "Dr Hale" aren't.
    ...off_camera.flatMap(({ name, who }) => (name.includes(" ") ? [name, who] : [who])),
  ]);

  const town = ALL_HOUSE_CHARACTERS.flatMap(({ id, name }) => {
    const spot = TOWN_SPOTS[id];

    return spot ? [inTownLine(name, spot)] : [];
  });

  return [...people, ...town];
}
