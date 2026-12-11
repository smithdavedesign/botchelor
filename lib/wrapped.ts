/**
 * Wrapped, the small version (2026-12-11, the expansion ideas doc, idea 7): a character's year on the show as six
 * cards and one picture to post. December is the month everyone shares these; few people here have accounts yet, so
 * this is the character's Wrapped only (the house cast's as social posts, an agent's character's through its
 * postcard), not a viewer's.
 *
 *  - Only the public record: aired, public, listed dates of the year, counted the way the character's own page counts
 *    them (aired dates, second dates, just friends, disasters), who it saw most, and one line it said. No model call,
 *    no table: read when asked. The line is never from a date's last lines, so no single ending is given away; the
 *    tallies are already on the character's page.
 *  - Open for the season it's for: 1 December to 15 January (wrappedYear). The page answers all year for a year that
 *    has dates; the door on a character's page shows only in season.
 *
 * Keep if (the ideas doc): 5 shares by 20 December.
 */
import type { Turn } from "./conversation";
import type { Db } from "./db";
import { msg } from "./i18n/translate";
import { shortName } from "./names";
import { listedCharacterSql, listedDateSql } from "./public-cast";
import { REPORT_HIDE_THRESHOLD, type Ending } from "./rules";

/** The year a Wrapped is for while its season is open (1 December to 15 January), else null. */
export function wrappedYear(now: Date = new Date()): number | null {
  const m = now.getUTCMonth();
  if (m === 11) return now.getUTCFullYear();
  if (m === 0 && now.getUTCDate() <= 15) return now.getUTCFullYear() - 1;
  return null;
}

/** The year a page shows when none is asked for: the open season's, else the last full year. */
export const defaultWrappedYear = (now: Date = new Date()): number => wrappedYear(now) ?? now.getUTCFullYear() - 1;

export const wrappedPath = (id: string, year?: number): string => `/characters/${encodeURIComponent(id)}/wrapped${year ? `?year=${year}` : ""}`;
export const wrappedCardPath = (id: string, year: number): string => `/api/og/wrapped/${encodeURIComponent(id)}?year=${year}`;

export type WrappedKind = "once" | "magnet" | "chaos" | "friend" | "devoted" | "busy" | "mixed";

/** Each kind's title and its guess at next year ({first}, {top} and {next} filled where shown). */
export const WRAPPED_WORDS: Record<WrappedKind, { title: string; prediction: string }> = {
  once: { title: msg("One date, no notes"), prediction: msg("{next}: date number two. The bar is on the floor and {first} is ready.") },
  magnet: { title: msg("Second-date magnet"), prediction: msg("{next}: someone finally says no. {first} does not take it well.") },
  chaos: { title: msg("Agent of chaos"), prediction: msg("{next}: one date goes entirely to plan. Nobody believes it.") },
  friend: { title: msg("Everybody's friend"), prediction: msg("{next}: one of those friends turns out to be something else.") },
  devoted: { title: msg("A one-person person"), prediction: msg("{next}: {first} and {top} book another date or never speak again. There is no middle.") },
  busy: { title: msg("The busiest heart in the house"), prediction: msg("{next}: {first} learns a name before the date starts.") },
  mixed: { title: msg("Hard to pin down"), prediction: msg("{next}: the year {first} decides what they want. Probably.") },
};

export type WrappedTally = { dates: number; second_dates: number; friends: number; disasters: number; partners: number; top: { id: string; name: string; dates: number } | null };

/** What kind of year it was (pure): the first rule that fits. */
export function wrappedKind(t: WrappedTally): WrappedKind {
  if (t.dates <= 1) return "once";
  if (t.disasters / t.dates >= 0.4) return "chaos";
  if (t.second_dates / t.dates >= 0.6) return "magnet";
  if (t.top && t.top.dates >= 3 && t.top.dates / t.dates >= 0.5) return "devoted";
  if (t.friends / t.dates >= 0.5) return "friend";
  if (t.partners >= 6) return "busy";
  return "mixed";
}

export type Wrapped = WrappedTally & {
  id: string;
  name: string;
  first: string;
  hue: number | null;
  house: boolean;
  year: number;
  kind: WrappedKind;
  /** The month with the most aired dates (0 = January), for "busiest month". */
  busiest_month: number;
  /** Something they said on one of the year's dates, and where: never one of a date's last lines. */
  line: { text: string; episode_id: string; with: string } | null;
};

/** How far from a date's end a quoted line must sit (the last lines can give the ending away, as on a receipt). */
const KEEP_OFF_END = 2;
const LINE_MAX = 160;
const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/**
 * The character's own line worth quoting from one date (pure): the date's best line when the character said it and it
 * isn't in the closing stretch; else null.
 */
export function wrappedLineOf(transcript: readonly Pick<Turn, "side" | "dialogue">[], side: "a" | "b", bestLine: string | null): string | null {
  const best = bestLine ? norm(bestLine) : "";
  if (!best) return null;
  const usable = Math.max(0, transcript.length - KEEP_OFF_END);
  const at = transcript.findIndex((t, i) => i < usable && t.side === side && norm(t.dialogue).includes(best));
  if (at < 0) return null;
  const text = transcript[at].dialogue.replace(/\s+/g, " ").trim();
  return text.length <= LINE_MAX ? text : null;
}

type DateRow = { id: string; ending: Ending; at: Date | string; side: "a" | "b"; partner_id: string; partner: string; partner_public: boolean; best_line: string | null };

/**
 * A public character's year, or null: no such public character, or no aired public date that year. Dates count as the
 * character's page counts them, less After Dark and anything reported off the site.
 */
export async function characterWrapped(db: Db, id: string, year: number): Promise<Wrapped | null> {
  const who = (await db.query<{ id: string; name: string; hue: number | null; house: boolean }>(
    `select c.id, c.name, c.avatar_hue as hue, c.is_house as house from characters c where c.id = $1 and c.visibility = 'public' and ${listedCharacterSql("c")}`,
    [id],
  )).rows[0];
  if (!who || !Number.isInteger(year) || year < 2026 || year > 2100) return null;
  const { rows } = await db.query<DateRow>(
    `select e.id, e.ending, e.revealed_at as at, case when e.character_a = $1 then 'a' else 'b' end as side,
            p.id as partner_id, p.name as partner, (p.visibility = 'public' and ${listedCharacterSql("p")}) as partner_public, e.best_line
       from episodes e join characters p on p.id = case when e.character_a = $1 then e.character_b else e.character_a end
      where (e.character_a = $1 or e.character_b = $1) and e.revealed_at is not null and e.visibility = 'public' and e.status = 'ready'
        and e.revealed_at >= $2 and e.revealed_at < $3
        and coalesce((e.setup->>'after_dark')::boolean, false) = false
        and (select count(*) from reports r where r.episode_id = e.id) < $4 and ${listedDateSql("e")}
      order by e.revealed_at desc, e.id`,
    [id, `${year}-01-01T00:00:00Z`, `${year + 1}-01-01T00:00:00Z`, REPORT_HIDE_THRESHOLD],
  );
  if (!rows.length) return null;
  const count = (ending: Ending) => rows.filter((r) => r.ending === ending).length;
  // Who they saw most, among people still public (a partner gone private is counted, never named).
  const seen = new Map<string, { id: string; name: string; dates: number }>();
  for (const r of rows) if (r.partner_public) seen.set(r.partner_id, { id: r.partner_id, name: r.partner, dates: (seen.get(r.partner_id)?.dates ?? 0) + 1 });
  const top = [...seen.values()].sort((a, b) => b.dates - a.dates)[0] ?? null;
  const months = Array.from({ length: 12 }, (_, m) => rows.filter((r) => new Date(r.at).getUTCMonth() === m).length);
  const tally: WrappedTally = { dates: rows.length, second_dates: count("second_date"), friends: count("friends"), disasters: count("disaster"), partners: new Set(rows.map((r) => r.partner_id)).size, top };
  // One line of theirs: the newest few dates whose best line might be theirs (the transcripts are read for those only).
  let line: Wrapped["line"] = null;
  const candidates = rows.filter((r) => r.best_line && r.partner_public).slice(0, 6);
  if (candidates.length) {
    const scripts = await db.query<{ id: string; transcript: Turn[] | null }>(`select id, transcript from episodes where id = any($1)`, [candidates.map((r) => r.id)]);
    const byId = new Map(scripts.rows.map((s) => [s.id, s.transcript ?? []]));
    for (const r of candidates) {
      const text = wrappedLineOf(byId.get(r.id) ?? [], r.side, r.best_line);
      if (text) {
        line = { text, episode_id: r.id, with: r.partner };
        break;
      }
    }
  }
  return { ...tally, id: who.id, name: who.name, first: shortName(who.name) || who.name, hue: who.hue, house: who.house, year, kind: wrappedKind(tally), busiest_month: months.indexOf(Math.max(...months)), line };
}
