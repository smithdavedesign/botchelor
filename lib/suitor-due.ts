import type { Db } from "./db";
import { twoOnOne, twoOnOneDay } from "./date-cards";
import { seasonFormatNow } from "./season-format-store";
import { housePrizes, leadAndSuitors, suitorInTurn } from "./season-cast";
import { seasonIdOf, seasonWindow } from "./season-window";

/*
 * Who dates the lead next on a lead season (2026-12-08). The rotation alone (lib/season-cast.ts suitorInTurn, a day's
 * number modulo the suitors) left two of December's seven without a single date before the first ceremony: six days for
 * seven suitors, and a day's later rooms skipped ahead by two. Both then went home "for never getting a date", a
 * ceremony with no story in it. So the lobby deals the suitor who has had the fewest dates with the lead since the last
 * ceremony (or the season's start), the rotation breaking ties, and never one the lead already dated today while
 * another hasn't. A challenge's prize date still goes to its winner first. With up to FRESH_ROOMS_PER_DAY rooms a day,
 * every suitor still in dates the lead before Sunday.
 */

/** The pick among `suitors` (pure): fewest dates this week, then not dated today, then the rotation's order from `inTurn`. */
export function dueSuitor(suitors: readonly string[], inTurn: string, week: ReadonlyMap<string, number>, today: ReadonlySet<string>): string {
  const start = Math.max(0, suitors.indexOf(inTurn));
  const order = (s: string) => (suitors.indexOf(s) - start + suitors.length) % suitors.length;
  return [...suitors].sort((a, b) => (week.get(a) ?? 0) - (week.get(b) ?? 0) || Number(today.has(a)) - Number(today.has(b)) || order(a) - order(b))[0];
}

/** Since when the week's dates count: the last ceremony held this season, else the season's start. */
async function weekStart(db: Db, now: Date): Promise<Date> {
  const { rows } = await db.query<{ held_at: string | Date }>(
    `select held_at from ceremonies where season_id = $1 and held_at is not null order by held_on desc limit 1`,
    [seasonIdOf(now)],
  );
  return rows[0] ? new Date(rows[0].held_at) : seasonWindow(now).start;
}

/**
 * The lead and the suitor due a date with them, for the lobby's `offset`-th deal of the day (lib/watch.ts lobbyDeal), or
 * null on a month with no lead or no suitor left. Reads the week's dates; the rotation (suitorInTurn) only breaks ties.
 */
export async function suitorDue(db: Db, now: Date, offset = 0): Promise<[string, string] | null> {
  const cast = leadAndSuitors(now);
  const turn = suitorInTurn(now, offset);
  if (!cast || !turn || !cast.suitors.length) return null;
  // The week's challenge prize: on its day the winner's date comes first, as it always has.
  const day = now.toISOString().slice(0, 10);
  if (offset === 0 && housePrizes(now).some((p) => p.kind === "lead_date" && p.day === day && p.winner === turn[1])) return turn;
  // The two-on-one (lib/date-cards.ts): on its Wednesday the day's first two deals (and their retries) are its pair.
  if (offset < 4) {
    const def = await seasonFormatNow(db, now);
    const two = def.lead && twoOnOneDay(def, now) === day ? await twoOnOne(db, def, now) : null;
    if (two) return [cast.lead, two.pair[Math.floor(offset / 2)]];
  }
  const since = await weekStart(db, now);
  const { rows } = await db.query<{ partner: string; n: number; today: boolean }>(
    `select case when e.character_a = $1 then e.character_b else e.character_a end as partner, count(*)::int as n,
            bool_or(e.created_at >= $4::timestamptz) as today
       from episodes e
      where $1 in (e.character_a, e.character_b) and (e.character_a = any($2::text[]) or e.character_b = any($2::text[])) and e.created_at >= $3
      group by 1`,
    [cast.lead, cast.suitors, since.toISOString(), `${day}T00:00:00Z`],
  );
  const week = new Map(rows.map((r) => [r.partner, r.n]));
  const today = new Set(rows.filter((r) => r.today).map((r) => r.partner));
  return [cast.lead, dueSuitor(cast.suitors, turn[1], week, today)];
}
