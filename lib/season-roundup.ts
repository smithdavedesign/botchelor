/**
 * A closed season rounded up for /seasons (David 2026-11-29, before Season 3: "a season round up with highlights of the
 * previous season"): what a visitor who missed it needs to catch up, split into what's safe to see and the ending.
 *
 *  - Open: the lead (a Botchelor season's), the cast's faces, and where to start watching (the finale's dates to rewatch,
 *    by who and where, never how they ended).
 *  - Folded (the ending): the final rose, the golden couple, the season's other awards, and the "Previously on"
 *    narrative, which names the golden couple. The show is never spoiled for someone who hasn't watched it
 *    (lib/show-spoilers.ts), so the page asks before it tells.
 *
 * Pure: everything is the frozen finale's (lib/season-recap.ts), so the round-up reads the same forever, as the finale does.
 */
import type { RecapChar, RecapCouple, RecapEpisode, SeasonRecap } from "./season-recap";

/** How many faces, dates to start with and awards a round-up shows. */
export const ROUNDUP_FACES = 10;
export const ROUNDUP_START_HERE = 3;
export const ROUNDUP_AWARDS = 3;

/** The final rose's award title (lib/ceremony.ts finalRoseAward), and the golden couple's (lib/reunion.ts). */
const FINAL_ROSE = "The final rose";
const GOLDEN = "🏆 The golden couple";

export type RoundUp = {
  lead: RecapChar | null;
  cast: RecapChar[];
  start_here: RecapEpisode[];
  has_ending: boolean;
  final_rose: { lead: RecapChar; winner: RecapChar } | null;
  golden: RecapCouple | null;
  awards: { title: string; name: string }[];
  previously: string | null;
};

export function roundUpOf(recap: SeasonRecap): RoundUp {
  const d = recap.data;
  const rose = (d.awards ?? []).find((a) => a.title === FINAL_ROSE && a.chars.length >= 2);
  const final_rose = rose ? { lead: rose.chars[0], winner: rose.chars[1] } : null;
  const lead = final_rose?.lead ?? null;
  const seen = new Set<string>();
  const cast = [...(lead ? [lead] : []), ...(d.cast ?? []).map((m) => m.character), ...(d.arrivals ?? [])]
    .filter((c) => (seen.has(c.id) ? false : (seen.add(c.id), true)))
    .slice(0, ROUNDUP_FACES);
  const awards = (d.awards ?? [])
    .filter((a) => a.title !== FINAL_ROSE && a.title !== GOLDEN && a.name)
    .slice(0, ROUNDUP_AWARDS)
    .map((a) => ({ title: a.title, name: a.name }));
  const previously = recap.narrative?.trim() || null;
  return {
    lead,
    cast,
    start_here: (d.rewatch ?? []).slice(0, ROUNDUP_START_HERE),
    has_ending: !!(final_rose || d.golden || awards.length || previously),
    final_rose,
    golden: d.golden ?? null,
    awards,
    previously,
  };
}

/** Every character a round-up shows a face for: the page fills in faces drawn after the finale froze. */
export const roundUpChars = (r: RoundUp): RecapChar[] => [
  ...r.cast,
  ...(r.final_rose ? [r.final_rose.lead, r.final_rose.winner] : []),
  ...(r.golden ? [r.golden.a, r.golden.b] : []),
];
