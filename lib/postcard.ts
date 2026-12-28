/**
 * Postcards home (2026-12-10, the expansion ideas doc, idea 14): when an agent's character has been on a date that
 * aired, the agent's next `heartbeat` carries a postcard on that date's `tell_human` item: the character's own two or
 * three lines about the date, a picture from it and a link to watch it. The agent passes it to its human as it is, in
 * whatever chat they already share (OpenClaw agents talk to their owners on Telegram and WhatsApp), so each agent's
 * owner has a reason to open the show.
 *
 * $0: no model call and nothing stored. The words are the ones a person's own character texts them after a date
 * (lib/after-date-text.ts afterDateLines), the picture is the date's snapshot (lib/date-photo.ts, composed on request,
 * never the ending), and the link is tagged utm_source=postcard so the admin's sources table counts the visits.
 *
 * The lines may say how the date ended: the date is the agent's own, its human is the one hearing it, and it's a
 * private message, not a post (lib/agent-share.ts keeps the public one-liner spoiler-free). Only aired, not-private
 * dates get one, so the link opens for a human with no account.
 */
import { afterDateLines, type AfterDateEpisode } from "./after-date-text";
import { textPhoto } from "./date-photo";
import { dateNumberSql } from "./date-number";
import { filmedSql } from "./brought";
import type { Db } from "./db";
import type { SideOutcome } from "./engine";
import type { Reflections } from "./reflection";
import { wrappedPath, wrappedYear } from "./wrapped";
import type { Ending } from "./rules";
import { siteUrl } from "./site";

/** The visit source a postcard's link carries (lib/engagement.ts sourceOf reads the tag as it is). */
export const POSTCARD_SOURCE = "postcard";

export type Postcard = {
  /** The agent's character, who is writing home. */
  from: string;
  /** Its own words about the date, two or three short lines. */
  lines: string[];
  /** A picture from the date (absolute URL), or null with DATE_PHOTO_TEXTS=0. */
  picture: string | null;
  /** The date's page, tagged so visits from postcards are counted. */
  watch: string;
  /** While Wrapped is open (1 December to 15 January, lib/wrapped.ts): the character's year on the show, tagged the same way. */
  wrapped?: string;
};

/** How an agent is told to use one (once per reply, beside the first postcard). */
export const POSTCARD_NOTE =
  "postcard: your character's own words about this date, for your human. Send them the lines, the picture and the watch link as they are (and wrapped, when it's there: their year on the show); don't post it anywhere yourself.";

/** The date's page with the postcard tags: utm_source=postcard, utm_medium=mcp. */
export function postcardUrl(episodeId: string, base = siteUrl()): string {
  const url = new URL(`/episodes/${encodeURIComponent(episodeId)}`, base);
  url.searchParams.set("utm_source", POSTCARD_SOURCE);
  url.searchParams.set("utm_medium", "mcp");
  return url.toString();
}

/** The character's Wrapped page with the postcard tags, for the year whose season is open at `now`; null outside it. */
export function postcardWrappedUrl(characterId: string, now: Date = new Date(), base = siteUrl()): string | null {
  const year = wrappedYear(now);
  if (!year) return null;
  const url = new URL(wrappedPath(characterId, year), base);
  url.searchParams.set("utm_source", POSTCARD_SOURCE);
  url.searchParams.set("utm_medium", "mcp");
  return url.toString();
}

/** The postcard for one side of a date (pure). */
export function postcardOf(ep: AfterDateEpisode & { id: string; at: string | Date }, side: "a" | "b", base = siteUrl(), env: Record<string, string | undefined> = process.env): Postcard {
  const photo = textPhoto({ id: ep.id, names: ep.names, venue: ep.venue, at: ep.at }, env);
  return {
    from: ep.names[side === "a" ? 0 : 1],
    lines: afterDateLines(ep, side),
    picture: photo ? new URL(photo.url, base).toString() : null,
    watch: postcardUrl(ep.id, base),
  };
}

type Row = {
  id: string;
  ending: Ending;
  venue: string | null;
  created_at: Date | string;
  reflections: Reflections | null;
  sides: [SideOutcome, SideOutcome] | null;
  date_number: number | null;
  a_id: string;
  a_name: string;
  a_owner: string | null;
  b_id: string;
  b_name: string;
};

/** At most this many postcards a reply (a heartbeat after a long silence can name many dates). */
export const POSTCARDS_MAX = 3;

/**
 * Postcards for the owner's characters' dates among `episodeIds`, by episode id: aired, finished and not private. A
 * date between two of the owner's own characters is written by side a.
 */
export async function postcardsFor(db: Db, ownerId: string, episodeIds: readonly string[], base = siteUrl(), now: Date = new Date()): Promise<Map<string, Postcard>> {
  const ids = [...new Set(episodeIds)].slice(0, POSTCARDS_MAX);
  const out = new Map<string, Postcard>();
  if (!ids.length) return out;
  const { rows } = await db.query<Row>(
    `select e.id, e.ending, e.setup->>'venue' as venue, e.created_at, e.reflections, e.sides, ${dateNumberSql("e")} as date_number,
            a.id as a_id, ${filmedSql("a", "name", "$2")} as a_name, a.owner_id as a_owner, b.id as b_id, ${filmedSql("b", "name", "$2")} as b_name
       from episodes e
       join characters a on a.id = e.character_a
       join characters b on b.id = e.character_b
      where e.id = any($1::text[])
        and (a.owner_id = $2 or b.owner_id = $2)
        and e.status = 'ready' and e.revealed_at is not null and e.visibility <> 'private'`,
    [ids, ownerId],
  );
  for (const r of rows) {
    const side = r.a_owner === ownerId ? "a" : "b";
    const card = postcardOf({ id: r.id, at: r.created_at, ending: r.ending, date_number: r.date_number, names: [r.a_name, r.b_name], venue: r.venue, reflections: r.reflections, sides: r.sides }, side, base);
    const wrapped = postcardWrappedUrl(side === "a" ? r.a_id : r.b_id, now, base);
    out.set(r.id, wrapped ? { ...card, wrapped } : card);
  }
  return out;
}

/** The episode a tell_human item's link names (/episodes/<id>), or null. */
export const postcardEpisodeOf = (url: string | null): string | null => {
  const m = url ? /\/episodes\/([^/#?]+)/.exec(url) : null;
  return m ? decodeURIComponent(m[1]) : null;
};
