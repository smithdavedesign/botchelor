/**
 * "On this day" (the Heartsease world PRD, phase 4, deep time): what happened in Heartsease on this day of an earlier
 * month. The tabloid reprints a photo from its back pages (lib/tabloid.ts, story kind `on-this-day`), and a house
 * character remembers its own date in its texts (lib/town-talk.ts). The plan words it as "a year ago today"; nothing
 * in Heartsease is a year old before October 2027, so it counts in months, a year being twelve of them.
 *
 *  - Never an ending: a throwback names who went and where, and the paper's one action is the episode. In a text, how
 *    the date went stays under the show's own rule (only with someone who watched it), which the prompt already carries.
 *  - Only what aired in public: a ready, public date between two public characters, one of them the house's, not
 *    reported away. Read through the index on `episodes (revealed_at)`: one small read a day for the paper, one for a
 *    house character's texts.
 *  - No model, no table, $0. ON_THIS_DAY=0 remembers nothing.
 */
import type { Db } from "./db";
import { shortName } from "./names";
import { REPORT_HIDE_THRESHOLD } from "./rules";
import { venueName } from "./venues";

type Env = Record<string, string | undefined>;

export const onThisDayOn = (env: Env = process.env): boolean => env.ON_THIS_DAY?.trim() !== "0";

/** How far back it looks: a year. */
export const ON_THIS_DAY_MONTHS = 12;

/**
 * This day of the month in each earlier month, the furthest back first (pure). A month with no such day is left out:
 * on the 31st there is no "a month ago today" in a thirty-day month.
 */
export function daysBack(now: Date, months: number = ON_THIS_DAY_MONTHS): { months: number; day: string }[] {
  const [y, m, d] = [now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()];
  const out: { months: number; day: string }[] = [];
  for (let back = months; back >= 1; back--) {
    const then = new Date(Date.UTC(y, m - back, d));
    if (then.getUTCDate() === d) out.push({ months: back, day: then.toISOString().slice(0, 10) });
  }
  return out;
}

const COUNT = ["", "A", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven"];
/** "A month ago", "Three months ago", "A year ago". */
export const agoWords = (months: number): string => (months >= 12 ? "A year ago" : `${COUNT[months]} month${months === 1 ? "" : "s"} ago`);

export type Throwback = { months: number; episode_id: string; a: string; b: string; a_name: string; b_name: string; venue: string | null };

/** The furthest-back date that aired on this day of an earlier month: anyone's of the house cast, or one character's own. */
async function throwback(db: Db, now: Date, characterId: string | null): Promise<Throwback | null> {
  const days = daysBack(now);
  if (!days.length) return null;
  const { rows } = await db.query<Throwback>(
    `select d.months, e.id as episode_id, e.character_a as a, e.character_b as b, ca.name as a_name, cb.name as b_name, e.setup->>'venue' as venue
       from unnest($1::timestamptz[], $2::int[]) as d(day, months)
       join episodes e on e.revealed_at >= d.day and e.revealed_at < d.day + interval '1 day'
       join characters ca on ca.id = e.character_a join characters cb on cb.id = e.character_b
      where e.status = 'ready' and e.visibility = 'public' and e.made_for is null
        and ca.visibility = 'public' and cb.visibility = 'public' and (ca.is_house or cb.is_house)
        and (select count(*) from reports r where r.episode_id = e.id) < $3
        and ($4::text is null or e.character_a = $4 or e.character_b = $4)
      order by d.months desc, (ca.is_house and cb.is_house) desc, e.revealed_at, e.id
      limit 1`,
    [days.map((x) => `${x.day}T00:00:00Z`), days.map((x) => x.months), REPORT_HIDE_THRESHOLD, characterId],
  );
  return rows[0] ?? null;
}

/** The paper's throwback for `now`: null with ON_THIS_DAY=0 or nothing on this day in the year before. */
export const townThrowback = (db: Db, now: Date, env: Env = process.env): Promise<Throwback | null> => (onThisDayOn(env) ? throwback(db, now, null) : Promise.resolve(null));

/** A character's own date on this day of an earlier month, for its texts. */
export const throwbackOf = (db: Db, characterId: string, now: Date, env: Env = process.env): Promise<Throwback | null> =>
  onThisDayOn(env) ? throwback(db, now, characterId) : Promise.resolve(null);

/** A venue's short name inside a sentence ("a karaoke booth"), or null where the date kept none. */
export const throwbackPlace = (venue: string | null): string | null => {
  if (!venue) return null;
  const name = venueName(venue).replace(/\s*\(.*?\)/g, "").split(",")[0].trim();
  return name ? name.charAt(0).toLowerCase() + name.slice(1) : null;
};

/** What a character is told of its own throwback, for its texts (pure): who and where, never how it went. */
export function throwbackLine(t: Throwback, characterId: string): string {
  const partner = shortName(t.a === characterId ? t.b_name : t.a_name);
  const at = throwbackPlace(t.venue);
  return `${agoWords(t.months)} today you were on a date with ${partner}${at ? ` at ${at}` : ""}. It aired, so the town saw it. You remember the day: bring it up only when it fits, and how it went stays under the show's rule about who has watched it.`;
}
