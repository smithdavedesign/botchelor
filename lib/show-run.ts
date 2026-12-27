/**
 * One show's season, for a show that isn't Botchelor (docs/shows-plan.md step 2). Botchelor keeps its calendar months
 * (lib/season-window.ts, lib/season-cast.ts); another show's seasons are rows with dates and ids of their own
 * (`<show>-s1`), so its cast, lead, format and ceremonies, all keyed by season id, are its own too.
 *
 * David's rules (2026-12-09), held here: two shows at most, a character on one running show at a time, and a daily
 * ceiling of its own for each show, so nothing a second show makes spends Botchelor's. Nothing calls this on the site yet.
 */
import { showDefaultDayUsd, showSwitchedOn } from "./bot-island-config";
import type { Db } from "./db";
import { seasonFormat, SEASON_FORMAT_SLUGS, type SeasonFormatDef, type SeasonFormatSlug } from "./season-format";
import { SHOW_ID } from "./show-id";
import { currentSeason, getShow, type ShowSeason } from "./show-seasons";

/** Shows on air at once, Botchelor included, until the site has 100 visitors a day. */
export const SHOWS_MAX = 2;

export type ShowPart = "lead" | "suitor" | "new";
export type ShowCastMember = { character_id: string; source: string; in_play: boolean };
export type ShowRun = { show: { id: string; title: string }; season: ShowSeason; format: SeasonFormatDef; cast: ShowCastMember[]; lead: string | null };
export type Refused = { ok: false; reason: string };

/**
 * Opens a show's next season, making the show on its first. Refused: Botchelor's id, dates the wrong way round, a season
 * overlapping the show's own, or a third show with a season running or to come.
 */
export async function openShowSeason(
  db: Db,
  s: { show: string; title: string; format: SeasonFormatSlug; starts: Date; ends: Date },
  now: Date = new Date(),
): Promise<{ ok: true; season: string } | Refused> {
  if (s.show === SHOW_ID) return { ok: false, reason: "Botchelor's seasons are the calendar's months" };
  if (!/^[a-z][a-z0-9-]{1,39}$/.test(s.show)) return { ok: false, reason: "a show's id is lower-case letters, numbers and dashes" };
  if (!SEASON_FORMAT_SLUGS.includes(s.format)) return { ok: false, reason: "no such format" };
  if (!(s.ends > s.starts) || s.ends <= now) return { ok: false, reason: "a season ends after it starts, and after today" };
  const others = (
    await db.query<{ show_id: string }>(`select distinct show_id from show_seasons where show_id <> all($1::text[]) and ends_at > $2`, [[SHOW_ID, s.show], now.toISOString()])
  ).rows;
  if (others.length + 2 > SHOWS_MAX) return { ok: false, reason: `${SHOWS_MAX} shows at most: ${others.map((o) => o.show_id).join(", ")} is on` };
  const own = (
    await db.query<{ number: number | null; overlaps: boolean }>(`select number, (starts_at < $3 and ends_at > $2) as overlaps from show_seasons where show_id = $1`, [
      s.show,
      s.starts.toISOString(),
      s.ends.toISOString(),
    ])
  ).rows;
  if (own.some((r) => r.overlaps)) return { ok: false, reason: "it overlaps another season of this show" };
  const number = Math.max(0, ...own.map((r) => r.number ?? 0)) + 1;
  const season = `${s.show}-s${number}`;
  await db.query(`insert into shows (id, title) values ($1, $2) on conflict (id) do nothing`, [s.show, s.title]);
  const { rows } = await db.query(
    `insert into show_seasons (id, show_id, number, starts_at, ends_at, format, format_source) values ($1, $2, $3, $4, $5, $6, 'admin') on conflict (id) do nothing returning id`,
    [season, s.show, number, s.starts.toISOString(), s.ends.toISOString(), s.format],
  );
  return rows.length ? { ok: true, season } : { ok: false, reason: "that season was just opened" };
}

/**
 * Of `ids` (everyone, without them), those on another show's season that overlaps `season`'s, sent home or not: they're free once it ends. A
 * Botchelor month that hasn't been cast yet holds nobody.
 */
export async function castElsewhere(db: Db, season: string, ids: readonly string[] | null = null): Promise<string[]> {
  const { rows } = await db.query<{ character_id: string }>(
    `select distinct c.character_id
       from show_seasons mine
       join show_seasons theirs on theirs.show_id <> mine.show_id and theirs.starts_at < mine.ends_at and theirs.ends_at > mine.starts_at
       join season_casts c on c.season_id = theirs.id
      where mine.id = $1 and ($2::text[] is null or c.character_id = any($2::text[]))`,
    [season, ids ? [...ids] : null],
  );
  return rows.map((r) => r.character_id);
}

/** Casts a show's season, once: public characters that aren't on another running show, in billing order. */
export async function castShowSeason(db: Db, season: string, picks: readonly { id: string; part: ShowPart }[]): Promise<{ ok: true } | Refused> {
  const row = (await db.query<{ show_id: string }>(`select show_id from show_seasons where id = $1`, [season])).rows[0];
  if (!row || row.show_id === SHOW_ID) return { ok: false, reason: "no such season of a second show" };
  const ids = picks.map((p) => p.id);
  if (ids.length < 2 || new Set(ids).size !== ids.length) return { ok: false, reason: "a cast is two or more different characters" };
  if (picks.filter((p) => p.part === "lead").length > 1) return { ok: false, reason: "one lead at most" };
  const open = (
    await db.query<{ id: string }>(`select id from characters where id = any($1::text[]) and visibility = 'public' and (is_house or open_to_dates) and owner_id is distinct from 'deleted'`, [ids])
  ).rows.map((r) => r.id);
  const shut = ids.filter((id) => !open.includes(id));
  if (shut.length) return { ok: false, reason: `not public and open to dates: ${shut.join(", ")}` };
  const busy = await castElsewhere(db, season, ids);
  if (busy.length) return { ok: false, reason: `on another show: ${busy.join(", ")}` };
  const { rows } = await db.query(
    `insert into season_casts (season_id, character_id, slot, source)
     select $1, x.id, x.slot - 1, x.part from unnest($2::text[], $3::text[]) with ordinality as x(id, part, slot)
      where not exists (select 1 from season_casts where season_id = $1)
     on conflict do nothing returning character_id`,
    [season, ids, picks.map((p) => p.part)],
  );
  return rows.length ? { ok: true } : { ok: false, reason: "already cast" };
}

/** A show as it stands at `now`: its season, format and cast. Null between seasons. */
export async function showRun(db: Db, showId: string, now: Date = new Date()): Promise<ShowRun | null> {
  const [show, season] = await Promise.all([getShow(db, showId), currentSeason(db, showId, now)]);
  if (!show || !season) return null;
  const cast = (
    await db.query<ShowCastMember>(
      `select s.character_id, s.source, (s.withdrawn_at is null and c.visibility = 'public' and c.owner_id is distinct from 'deleted') as in_play
         from season_casts s join characters c on c.id = s.character_id where s.season_id = $1 order by s.slot`,
      [season.id],
    )
  ).rows;
  return { show: { id: show.id, title: show.title }, season, format: seasonFormat(season.format as SeasonFormatSlug), cast, lead: cast.find((c) => c.source === "lead")?.character_id ?? null };
}

/** One show's run at `now` while its switch is on (lib/bot-island-config.ts): null when off, between seasons, or unknown. */
export async function liveShowRun(db: Db, showId: string, now: Date = new Date(), env: Record<string, string | undefined> = process.env): Promise<ShowRun | null> {
  return showSwitchedOn(showId, env) ? showRun(db, showId, now) : null;
}

/** Every show but Botchelor with a season running at `now`, and its switch on (lib/bot-island-config.ts). */
export async function secondShows(db: Db, now: Date = new Date(), env: Record<string, string | undefined> = process.env): Promise<ShowRun[]> {
  const { rows } = await db.query<{ show_id: string }>(
    `select distinct s.show_id from show_seasons s join shows w on w.id = s.show_id
      where s.show_id <> $1 and w.status = 'on_air' and s.starts_at <= $2 and s.ends_at > $2 order by s.show_id`,
    [SHOW_ID, now.toISOString()],
  );
  const on = rows.filter((r) => showSwitchedOn(r.show_id, env));
  return (await Promise.all(on.map((r) => showRun(db, r.show_id, now)))).filter((r) => r !== null);
}

/**
 * A second show's daily ceiling in dollars: SHOW_DAY_USD when it's set (0 stops every show's spending), else the show's
 * own approved day (Bot Island's $0.25 while its switch is on), else nothing (David decides what a show may spend).
 */
export const showDayUsd = (env: Record<string, string | undefined> = process.env, showId: string | null = null): number => {
  const set = env.SHOW_DAY_USD?.trim();
  if (set) {
    const n = Number(set);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }
  return showId ? showDefaultDayUsd(showId, env) : 0;
};

/** Holds `usd` against a show's own day before anything is made, in one statement; false past its ceiling. Never settled down. */
export async function holdShowBudget(db: Db, showId: string, usd: number, now: Date = new Date(), env: Record<string, string | undefined> = process.env): Promise<boolean> {
  const cap = showDayUsd(env, showId);
  if (showId === SHOW_ID || !(usd > 0) || usd > cap) return false;
  const { rows } = await db.query(
    `insert into show_spend (show_id, day, usd) values ($1, $2, $3)
     on conflict (show_id, day) do update set usd = show_spend.usd + excluded.usd where show_spend.usd + excluded.usd <= $4
     returning show_id`,
    [showId, now.toISOString().slice(0, 10), usd, cap],
  );
  return rows.length > 0;
}
