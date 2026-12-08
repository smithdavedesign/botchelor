/**
 * The show's week, whatever show it is (David 2026-12-08: "make sure this is scalable with a different type of show").
 * A season's format (lib/season-format.ts) decides what its big night is: a rose ceremony on a lead format, a recoupling
 * night on the others. What has to be true around that night is the same for all of them, and lives here:
 *
 *  - WHO IS OWED A DATE. A format with `mustDate` promises each of its people a date before the night that judges them:
 *    "the_lead" (a date with the season's lead) or "anyone" (a date with someone else on the cast). weekOwed counts the
 *    dates since the last such night and says who has had fewest. The lobby (lib/watch.ts; who the lead sees is lib/suitor-due.ts) reads it, so a
 *    day when no room was made, or a suitor who came late, puts nobody behind. Season 3's first ceremony sent two suitors
 *    home for never getting a date (2026-12-06): the turns went by the calendar, so a missed day was a missed suitor.
 *  - IN TIME. A house room nobody opens airs on its own a day later (lib/air.ts), which could be after the night:
 *    airBeforeShowNight airs them in the last hours before it.
 *
 * A new format needs no code here if its night is one of the two; a new kind of night is one more case in showNight. Nothing here touches an ending, points or odds: only who the house seats, and when a made date airs.
 */
import { airEpisode } from "./air";
import { ceremonyRunsAt, houseOf, verdictsSince } from "./ceremony";
import type { Db } from "./db";
import { nightRunsAt } from "./recoupling";
import { REPORT_HIDE_THRESHOLD } from "./rules";
import { showCastIds } from "./season-cast";
import { ceremonySundays, recouplingNightDays, type SeasonFormatDef } from "./season-format";
import { seasonFormatNow } from "./season-format-store";
import { seasonIdOf, seasonWindow } from "./season-window";
import { soft } from "./soft";

const DAY_MS = 24 * 60 * 60 * 1000;
/** House rooms nobody opened air from this long before the show's night. */
export const AIR_BEFORE_HOURS = 3;

export type ShowNight = {
  kind: "ceremony" | "recoupling";
  /** The night's UTC day, and when the hourly job runs it. */
  day: string;
  at: Date;
  /** The dates it judges start here: the night before it, else the season's start. */
  since: Date;
};

/** The season's next night that hasn't run, or null when it has none left. */
export async function showNight(db: Db, def: SeasonFormatDef, now: Date = new Date()): Promise<ShowNight | null> {
  const seasonId = seasonIdOf(now);
  const today = now.toISOString().slice(0, 10);
  if (def.lead) {
    const { rows } = await db.query<{ held_on: string }>(`select held_on from ceremonies where season_id = $1 and held_at is not null`, [seasonId]);
    const held = new Set(rows.map((r) => r.held_on));
    const days = ceremonySundays(def, now);
    const day = days.find((d) => d >= today && !held.has(d));
    // The week, not the finale's whole season: the last week's dates are owed like any other's.
    return day ? { kind: "ceremony", day, at: ceremonyRunsAt(day), since: await verdictsSince(db, seasonId, day, false, now) } : null;
  }
  const days = recouplingNightDays(def, now);
  const day = days.find((d) => d >= today && nightRunsAt(d).getTime() > now.getTime() - 60 * 60 * 1000);
  if (!day) return null;
  const before = days[days.indexOf(day) - 1];
  return { kind: "recoupling", day, at: nightRunsAt(day), since: before ? nightRunsAt(before) : seasonWindow(now).start };
}

export type WeekOwed = {
  night: ShowNight;
  /** The lead each of them is owed a date with; null when any of the cast will do. */
  lead: string | null;
  /** Everyone the format promises a date, fewest dates first; a tie keeps the cast's order, turned a place each day. */
  order: string[];
  /** Those with no date yet, in that order. */
  owed: string[];
  /** There are as many still owed as days left: the lobby makes their rooms without waiting for the open one to start. */
  pressing: boolean;
};

/** Who the format owes a date before its next night, or null when it promises none (no `mustDate`, no night left). */
export async function weekOwed(db: Db, def: SeasonFormatDef, now: Date = new Date()): Promise<WeekOwed | null> {
  if (!def.mustDate) return null;
  const night = await showNight(db, def, now);
  if (!night) return null;
  const house = def.mustDate === "the_lead" ? await houseOf(db, seasonIdOf(now)) : null;
  if (house && !house.lead) return null;
  const lead = house?.lead ?? null;
  const people = house ? house.suitors : showCastIds(now);
  if (!people.length) return null;
  // Aired since the last night, or made and waiting to air (a room too old to air on its own never will).
  const { rows } = await db.query<{ a: string; b: string }>(
    `select e.character_a as a, e.character_b as b from episodes e
      where e.status = 'ready' and e.visibility = 'public' and coalesce((e.setup ->> 'after_dark')::boolean, false) = false
        and (e.revealed_at >= $1 or (e.revealed_at is null and e.created_at >= $2))
        and (e.character_a = any($3::text[]) or e.character_b = any($3::text[]))`,
    [night.since.toISOString(), new Date(Math.max(seasonWindow(now).start.getTime(), now.getTime() - 7 * DAY_MS)).toISOString(), people],
  );
  const dates = new Map<string, number>(people.map((id) => [id, 0]));
  const others = new Set(lead ? [lead] : people);
  for (const { a, b } of rows) {
    if (dates.has(a) && others.has(b)) dates.set(a, dates.get(a)! + 1);
    if (dates.has(b) && others.has(a)) dates.set(b, dates.get(b)! + 1);
  }
  const turn = Math.floor((now.getTime() - seasonWindow(now).start.getTime()) / DAY_MS) % people.length;
  const turned = [...people.slice(turn), ...people.slice(0, turn)];
  const order = turned.map((id, i) => ({ id, i, n: dates.get(id)! })).sort((x, y) => x.n - y.n || x.i - y.i).map((x) => x.id);
  const owed = order.filter((id) => dates.get(id) === 0);
  const daysLeft = Math.max(0, Math.floor((night.at.getTime() - now.getTime()) / DAY_MS));
  return { night, lead, order, owed, pressing: owed.length > 0 && owed.length >= daysLeft };
}

/**
 * Airs the house rooms nobody opened, in the last hours before the show's night, so a date made for the week counts in
 * it (the hourly lobby job, before the night itself). A room somebody started airs on its own clock. Returns how many.
 */
export async function airBeforeShowNight(db: Db, now: Date = new Date()): Promise<number> {
  const def = await seasonFormatNow(db, now);
  if (!def.mustDate) return 0;
  const night = await showNight(db, def, now);
  if (!night || now.getTime() < night.at.getTime() - AIR_BEFORE_HOURS * 60 * 60 * 1000) return 0;
  const { rows } = await db.query<{ id: string; creator_id: string }>(
    `select e.id, e.creator_id from episodes e join watch_parties w on w.episode_id = e.id
      where w.kind = 'template' and w.starts_at is null and w.created_at >= $1 and w.created_at > $2
        and e.revealed_at is null and e.status = 'ready' and e.visibility = 'public' and jsonb_array_length(e.transcript) > 0
        and (select count(*) from reports r where r.episode_id = e.id) < $3
      order by e.created_at limit 10`,
    [seasonWindow(now).start.toISOString(), new Date(now.getTime() - 7 * DAY_MS).toISOString(), REPORT_HIDE_THRESHOLD],
  );
  let aired = 0;
  for (const r of rows) if (await airEpisode(db, r.id, r.creator_id).catch(soft("air before the show's night", null))) aired += 1;
  return aired;
}
