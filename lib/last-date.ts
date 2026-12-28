import type { StoredInner } from "./inner-life";
import { isShowDate } from "./show-spoilers";
import { filmedSql } from "./brought";
import type { Db } from "./db";
import type { Reflections } from "./reflection";
import { dateNumberSql } from "./date-number";
import { endingLabel, REPORT_HIDE_THRESHOLD, type Ending } from "./rules";
import { soft } from "./soft";
import { venuePhrase } from "./venues";

/**
 * A character's last finished date, as its own companion prompt tells it (lib/companion-prompt.ts, the "yours" branch):
 * who with, where, how it ended and what it thought afterwards (lib/reflection.ts, best effort: null when none was
 * produced). Read only for the character's owner, so a private or unaired date is fine here: both are the owner's own.
 */
export type LastDate = {
  episodeId: string;
  partnerId: string;
  partner: string;
  /** The place in words ("the night market"), or null for a date written before venues existed. */
  venue: string | null;
  ending: Ending;
  endingLabel: string;
  reflection: string | null;
  at: string;
  /** Which date it was for the pair (lib/date-number.ts): 2 and up is "another one". */
  dateNumber: number | null;
  /** The place's id (episodes.setup.venue), for a picture of it; `venue` is the place in words. */
  venueId: string | null;
  /** The two names as the date has them, side a then side b (for the snapshot's alt text, lib/date-photo.ts). */
  names: [string, string];
  /** A date with the show's own cast (lib/show-spoilers.ts): how it ended is the episode's to tell. */
  show?: boolean;
  /** Which side of the date the character was. */
  side?: "a" | "b";
};

/** How many of its private thoughts from a date its private take carries, and whether it wanted to see them again. */
export const PRIVATE_TAKE_THOUGHTS = 3;

/**
 * Its private take on a date (docs/PRDs/lifelike-characters.md, "A private side"): the last few thoughts it had on its
 * own side that the other never heard (episodes.inner_life, already written as the date was filmed) and its own answer to
 * "see them again?" with its reason. No model call. Only its own side is read, never the other's. Null when the date
 * kept none. For the character's own prompt only: the person hears it through the character, in its own words.
 */
export type PrivateTake = { thoughts: string[]; seeAgain: string | null; reason: string | null };

export async function privateTakeOf(db: Db, episodeId: string, side: "a" | "b"): Promise<PrivateTake | null> {
  const r = (
    await db
      .query<{ inner_life: StoredInner | null; transcript: { side: "a" | "b" }[] | null }>(`select inner_life, transcript from episodes where id = $1`, [episodeId])
      .catch(soft("companion: private take", { rows: [] as { inner_life: StoredInner | null; transcript: { side: "a" | "b" }[] | null }[] }))
  ).rows[0];
  if (!r?.inner_life || !Array.isArray(r.inner_life.lines) || !Array.isArray(r.transcript)) return null;
  const own = r.transcript.map((t, i) => (t?.side === side ? r.inner_life!.lines[i]?.thought : null)).filter((t): t is string => typeof t === "string" && t.trim().length > 0);
  const fresh = [...new Set(own.map((t) => t.trim()))].slice(-PRIVATE_TAKE_THOUGHTS);
  const choice = r.inner_life.choices?.[side] ?? null;
  if (!fresh.length && !choice) return null;
  return { thoughts: fresh, seeAgain: choice && !choice.read ? choice.see_again : null, reason: choice && !choice.read ? choice.reason?.trim() || null : null };
}

/**
 * Whether this signed-in person watched this date to its end (the date_watched beacon, web_events). Since 2026-12-09
 * (David: "Yes, after they've watched"), a house character may tell someone who has how a show date really went; anyone
 * else is still told to watch it. False on any failure: the show stays unspoiled when we can't tell.
 */
export async function hasWatched(db: Db, userId: string, episodeId: string): Promise<boolean> {
  const { rows } = await db
    .query(
      `select 1 from web_events where event = 'date_watched' and user_id = $1 and coalesce(episode_id, props->>'episode_id') = $2 limit 1`,
      [userId, episodeId],
    )
    .catch(soft("companion: watched", { rows: [] as unknown[] }));
  return rows.length > 0;
}

type Row = { id: string; ending: Ending; venue: string | null; reflections: Reflections | null; side: "a" | "b"; partner: string; partner_id: string; a_name: string; b_name: string; a_house: boolean; b_house: boolean; date_number: number | null; created_at: Date | string };

/** Whose text or prompt it goes in: the owner of the character whose last date it is. */
const READER = "case when e.character_a = $1 then a.owner_id else b.owner_id end";

const select = (where: string) => `select e.id, e.ending, e.setup->>'venue' as venue, e.reflections, e.created_at,
            case when e.character_a = $1 then 'a' else 'b' end as side,
            case when e.character_a = $1 then ${filmedSql("b", "name", READER)} else ${filmedSql("a", "name", READER)} end as partner,
            case when e.character_a = $1 then b.id else a.id end as partner_id,
            ${filmedSql("a", "name", READER)} as a_name, ${filmedSql("b", "name", READER)} as b_name, a.is_house as a_house, b.is_house as b_house,
            ${dateNumberSql("e")} as date_number
       from episodes e
       join characters a on a.id = e.character_a
       join characters b on b.id = e.character_b
      where (e.character_a = $1 or e.character_b = $1) and e.status = 'ready' ${where}
      order by e.created_at desc limit 1`;

function toLastDate(r: Row | undefined): LastDate | null {
  if (!r) return null;
  const reflection = r.reflections?.[r.side] ?? null;
  return {
    episodeId: r.id,
    partnerId: r.partner_id,
    partner: r.partner,
    venue: r.venue ? venuePhrase(r.venue) : null,
    ending: r.ending,
    endingLabel: endingLabel(r.ending, r.date_number),
    reflection: typeof reflection === "string" && reflection.trim() ? reflection.trim() : null,
    at: new Date(r.created_at).toISOString(),
    dateNumber: r.date_number,
    venueId: r.venue,
    names: [r.a_name, r.b_name],
    show: isShowDate(r.a_house, r.b_house),
    side: r.side,
  };
}

export async function lastDateOf(db: Db, characterId: string): Promise<LastDate | null> {
  const { rows } = await db.query<Row>(select(""), [characterId]);
  return toLastDate(rows[0]);
}

/**
 * A character's last date anyone may watch, for someone who isn't its owner (the cast's opener and its prompt,
 * lib/cast-opener.ts): finished, aired, public, on the show (never After Dark's) and not hidden by reports. The
 * reflection is the character's own words about it; a cast character's sheet and memory already reach the people it
 * talks with through its prompt (lib/companion-prompt.ts), so this adds no new kind of thing a stranger may hear.
 */
export async function lastAiredDateOf(db: Db, characterId: string): Promise<LastDate | null> {
  const { rows } = await db.query<Row>(
    select(`and e.revealed_at is not null and e.visibility = 'public'
        and coalesce((e.setup->>'after_dark')::boolean, false) = false
        and (select count(*) from reports r where r.episode_id = e.id) < $2::int`),
    [characterId, REPORT_HIDE_THRESHOLD],
  );
  return toLastDate(rows[0]);
}

/** How many of its recent aired dates a companion thread carries (lib/companion-prompt.ts AIRED_DATES_RULE). */
export const AIRED_DATES_IN_PROMPT = 4;

/** One aired public date as any companion thread may hear of it: who, where and when, never how it ended. */
export type AiredDate = { partner: string; venue: string | null; at: string };

/**
 * A character's recent aired dates, newest first, as anyone may watch them (the same filter as lastAiredDateOf:
 * finished, aired, public, on the show, not hidden by reports), for every companion thread with it, its maker's or
 * not (2026-12-01: "the more context the better"). Who, where and when only: an ending is the episode's to tell.
 * [] on any failure.
 */
export async function airedDatesOf(db: Db, characterId: string, limit = AIRED_DATES_IN_PROMPT): Promise<AiredDate[]> {
  const { rows } = await db
    .query<{ partner: string; venue: string | null; created_at: Date | string }>(
      `select case when e.character_a = $1 then b.name else a.name end as partner, e.setup->>'venue' as venue, e.created_at
         from episodes e
         join characters a on a.id = e.character_a
         join characters b on b.id = e.character_b
        where (e.character_a = $1 or e.character_b = $1) and e.status = 'ready'
          and e.revealed_at is not null and e.visibility = 'public'
          and coalesce((e.setup->>'after_dark')::boolean, false) = false
          and (select count(*) from reports r where r.episode_id = e.id) < $2::int
        order by e.created_at desc limit $3`,
      [characterId, REPORT_HIDE_THRESHOLD, limit],
    )
    .catch(soft("companion: aired dates", { rows: [] as { partner: string; venue: string | null; created_at: Date | string }[] }));
  return rows.map((r) => ({ partner: r.partner, venue: r.venue ? venuePhrase(r.venue) : null, at: new Date(r.created_at).toISOString() }));
}
