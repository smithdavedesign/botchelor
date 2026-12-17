/**
 * Meeting a character in town (docs/PRDs/walkable-heartsease.md): the one field the walkable town adds to a Companion
 * thread. Walking up to someone opens the thread you already have with them (lib/companion.ts openThread); this records
 * where the two of you are standing, so their next replies are said here and now, and so "we met at the dive bar" is
 * something they know afterwards. A thread's own columns: it never reaches a date, the show's memory or After Dark.
 */
import type { Db } from "./db";
import { soft } from "./soft";
import { shortName } from "./names";
import { neighbourhoodOfVenue } from "./social/world";
import { HOUSE_SPOT, isTownPhase, townOn, townPhase, type TownPhase } from "./town-map";
import { isAt, placePhrase, sharedTownFacts, standOf, townHereLine, townOpener } from "./town-now";

/** How long after walking up the two of you still count as standing together. */
export const TOWN_HERE_HOURS = 3;
/** A returning visitor gets a fresh "here and now" opener at most this often. */
export const TOWN_OPENER_GAP_HOURS = 12;

const HOUR_MS = 3_600_000;

export type TownMeeting = { place: string; phase?: string | null; as?: string | null };

/** A place someone can be met at: a date venue that's in town, the house's gate, or the newsstand where you arrive. */
export const isTownPlace = (place: unknown): place is string => typeof place === "string" && (place === HOUSE_SPOT || !!standOf(place) || !!neighbourhoodOfVenue(place));

/**
 * Whether this character really is at that place now, at that time of day (so a made-up meeting can't put words in a
 * prompt), and the lines they open with. Null when they aren't there or the town is closed.
 */
export async function townMeetingFor(db: Db, characterId: string, m: TownMeeting, now: Date = new Date()): Promise<{ place: string; phase: TownPhase; opener: string[] } | null> {
  if (!townOn() || !isTownPlace(m.place)) return null;
  const facts = await sharedTownFacts(db, now);
  const phases: TownPhase[] = isTownPhase(m.phase) ? [m.phase] : [townPhase(now.getUTCHours())];
  const phase = phases.find((p) => isAt(facts, characterId, m.place, p));
  return phase ? { place: m.place, phase, opener: townOpener(facts, characterId, m.place) } : null;
}

/** Records the meeting on the thread. `as`: the visitor's own character they're walking as, checked to be theirs. */
export async function recordTownMeeting(db: Db, threadId: string, userId: string, m: { place: string; phase: TownPhase; as?: string | null }, now: Date = new Date()): Promise<void> {
  const as = m.as ? ((await db.query<{ id: string }>(`select id from characters where id = $1 and owner_id = $2`, [m.as, userId])).rows[0]?.id ?? null) : null;
  await db.query(`update companion_threads set met_venue = $2, met_phase = $3, met_as = $4, met_at = $5 where id = $1`, [threadId, m.place, m.phase, as, now.toISOString()]);
}

export type MetRow = { character_id: string; met_venue?: string | null; met_phase?: string | null; met_as?: string | null; met_at?: string | Date | null };

/**
 * The town's lines for a character's prompt in this thread: standing together now (within a few hours of walking up),
 * or where the two last met; and, when the visitor walks as their own character, that the two have been on an aired
 * date. Public facts only; an aired date is named, never how it ended.
 */
export async function townMeetLines(db: Db, t: MetRow, now: Date = new Date()): Promise<string[]> {
  if (!t.met_venue || !t.met_at || !townOn()) return [];
  const at = new Date(t.met_at);
  const lines: string[] = [];
  if (now.getTime() - at.getTime() <= TOWN_HERE_HOURS * HOUR_MS) {
    const facts = await sharedTownFacts(db, now);
    const here = townHereLine(facts, t.character_id, t.met_venue, isTownPhase(t.met_phase) ? t.met_phase : townPhase(now.getUTCHours()));
    if (here) lines.push(here);
  } else {
    lines.push(`You and this person have met in person in town: last at ${placePhrase(t.met_venue)}, on ${at.toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" })}.`);
  }
  if (t.met_as) {
    const { rows } = await db
      .query<{ name: string; dated: boolean }>(
        `select c.name, exists (
            select 1 from episodes e where e.status = 'ready' and e.visibility = 'public' and e.revealed_at is not null
               and ((e.character_a = $1 and e.character_b = $2) or (e.character_a = $2 and e.character_b = $1))) as dated
           from characters c where c.id = $1`,
        [t.met_as, t.character_id],
      )
      .catch(soft("town meet: as", { rows: [] as { name: string; dated: boolean }[] }));
    const me = rows[0];
    if (me) {
      lines.push(
        me.dated
          ? `They are walking around town as their own character, ${shortName(me.name)}, who you have been on a date with on the show. You recognise ${shortName(me.name)} at once and say so.`
          : `They are walking around town as their own character, ${shortName(me.name)}. You haven't dated ${shortName(me.name)}; you may be curious about them.`,
      );
    }
  }
  return lines;
}

/** Whether a returning visitor is due a fresh opener: none yet, or the last meeting was long enough ago. */
export const dueTownOpener = (metAt: string | Date | null | undefined, now: Date): boolean => !metAt || now.getTime() - new Date(metAt).getTime() >= TOWN_OPENER_GAP_HOURS * HOUR_MS;
