/**
 * What belongs to the show (David, 2026-12-08: "make sure we only show relevant things to the show. Find another place
 * for it to live"). On a lead season the show is the lead's dates, so the show's own pages (home, the 18+ gate, Watch,
 * an episode's Up next, the Sunday letter and the week in review) list only those. Everyone else's dates and the mixers
 * have their own page, /dates. On any other format every public date is the show's, and /dates lists them all.
 *
 * One function, so a second show (docs/shows-plan.md) changes the answer here and not on each page.
 */
import { leadAndSuitors } from "./season-cast";

/** The character a date must be with to be on the show tonight, or null when every date is. */
export const onShowWith = (now: Date = new Date()): string | null => leadAndSuitors(now)?.lead ?? null;

/** Whether a pair's date is the show's. */
export const isOnShow = (characters: readonly { id: string }[], lead: string | null): boolean => lead === null || characters.some((c) => c.id === lead);
