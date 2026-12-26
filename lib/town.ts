/**
 * Heartsease-on-Sea's people between shows (the Heartsease world PRD, phase 1, 2026-12-12): every house character
 * from a past season who isn't on a running show lives in the town and has a place in it, a job or a regular spot,
 * in the neighbourhood the town already has for it (lib/social/world.ts). It's on their page ("Now"), in the tabloid's
 * Spotted stories (lib/tabloid.ts) and in their own texts, so a favourite from an old season stays in the story.
 *
 * Written by hand for the house cast, matched to each one's sheet and backstory (lib/house.ts, lib/house-profiles.ts).
 * Data and pure functions. Prompts and pages only; the engine never reads it.
 */
import { neighbourhoodOfVenue } from "./social/world";
import { BOT_ISLAND, botIslandOn } from "./bot-island-config";

/** Where a character is in town between shows: a line in their own world, at a date venue the town already has. */
export type TownSpot = {
  /** "teaches the Thursday pottery class", said after their name. */
  line: string;
  /** A date venue (lib/venues.ts DATE_VENUES id), so it sits in a neighbourhood. */
  venue: string;
};

export const TOWN_SPOTS: Readonly<Record<string, TownSpot>> = {
  "house-rafe": { line: "bakes at a stall in the night market, only when it rains", venue: "night_market" },
  "house-juniper": { line: "records her ghost podcast in the back room of the late bookshop", venue: "late_bookshop" },
  "house-dex": { line: "teaches the Thursday pottery class and flinches at the kiln", venue: "pottery_class" },
  "house-marisol": { line: "writes obituaries for the Heartsease Gazette and drinks alone at the jazz bar", venue: "jazz_bar" },
  "house-teo": { line: "teaches ballroom in Gardenside, where his students keep proposing", venue: "ballroom_lesson" },
  "house-nell": { line: "gives the after-dark tour at the museum, to whoever's there", venue: "museum_night" },
  "house-sable": { line: "throws surprise parties on the rooftop bar for people she's never met", venue: "rooftop_bar" },
  "house-orin": { line: "runs the dive bar's pub quiz and checks every answer twice", venue: "dive_bar" },
  "house-imogen": { line: "runs a 2am soup window beside the late-night diner", venue: "late_night_diner" },
  "house-kaz": { line: "sets routes at the climbing wall down at the Docks", venue: "climbing_wall" },
  "house-wally": { line: "keeps the arcade's old machines running for cash and silence", venue: "retro_arcade" },
  "house-perpetua": { line: "introduces the late film at the one-screen cinema, with pauses", venue: "old_cinema" },
  "house-ines": { line: "looks after the botanic park, mostly without permission", venue: "botanic_park" },
  "house-boaz": { line: "bowls alone on Sunday mornings at the Neon Mile lanes", venue: "bowling_alley" },
  "house-lior": { line: "fixes bikes for free by the pier and leaves them for whoever needs one", venue: "pier_at_night" },
  "house-vesper": { line: "does close-up magic between sets at the comedy club", venue: "comedy_club" },
  "house-odalys": { line: "runs the swan pedalos on the boating lake and keeps score of the passengers", venue: "swan_pedalo" },
};

/** Their spot with the neighbourhood it's in ("Neon Mile"), or null for a character with none. */
export function townSpotOf(characterId: string): (TownSpot & { neighbourhood: string }) | null {
  const spot = TOWN_SPOTS[characterId];
  if (!spot) return null;
  const n = neighbourhoodOfVenue(spot.venue);
  return n ? { ...spot, neighbourhood: n.name } : null;
}

/**
 * Whether a character is between shows now: it has a town spot, isn't on Botchelor's running season (`onSeason`, the
 * caller's isOnSeasonCast) and isn't Bot Island's bombshell while Bot Island runs (its switch on). A character on a show
 * lives in the house (or the villa), not at their spot.
 */
export function inTownNow(characterId: string, onSeason: boolean, now: Date = new Date(), env: Record<string, string | undefined> = process.env): boolean {
  if (!TOWN_SPOTS[characterId] || onSeason) return false;
  const b = BOT_ISLAND.bombshell;
  if (b && b.id === characterId && botIslandOn(env) && now >= b.joins && now < BOT_ISLAND.ends) return false;
  return true;
}

/** The line for their own prompts: where they are in town now, in the second person. */
export function townSelfLine(spot: TownSpot & { neighbourhood: string }): string {
  return `Between shows you live in Heartsease-on-Sea and ${spot.line.replace(/\bher\b|\bhis\b/g, "your")} (${spot.neighbourhood}). Locals recognise you from the show.`;
}
