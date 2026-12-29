/**
 * The one show there is (lib/show-seasons.ts has the registry). A leaf with no imports, so the modules that compute a
 * character's story from dates (lib/relationships.ts) can name the show without pulling the registry in.
 */
export const SHOW_ID = "botchelor";

/** SQL: a date no second show made (`episodes.made_for`, lib/show-dates.ts), as Botchelor's own lists and tallies count them. */
export const notAnotherShowsSql = (e: string): string => `coalesce(${e}.made_for, '') in ('', '${SHOW_ID}')`;
