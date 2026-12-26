/**
 * Bot Island's season, set up by the hourly job once its switch is on (lib/bot-island-config.ts; docs/shows-plan.md
 * step 5). Opening it writes the show and its season; casting it writes the eight in billing order, a reserve on the
 * same side standing in for anyone who's gone private, stopped dating or is on another show then. Both are idempotent,
 * so every pass after the first only checks. Off, it reads nothing and writes nothing.
 */
import { BOT_ISLAND, botIslandOn, type IslandPick } from "./bot-island-config";
import type { Db } from "./db";
import { isHouseBotSql } from "./house-bots";
import { castElsewhere, castShowSeason, openShowSeason } from "./show-run";

type Env = Record<string, string | undefined>;
export type BotIslandSetup =
  | { state: "off" }
  | { state: "over" }
  | { state: "ready"; season: string; cast: string[]; bombshell?: "walked_in" | "busy" }
  | { state: "refused"; season: string | null; reason: string };

/** Who can be cast: public, open to dates (or the house's own), and played by the house, so the show's dates can pair them. */
async function castable(db: Db, ids: readonly string[]): Promise<Set<string>> {
  const { rows } = await db.query<{ id: string }>(
    `select c.id from characters c where c.id = any($1::text[]) and c.visibility = 'public' and (c.is_house or c.open_to_dates)
        and c.owner_id is distinct from 'deleted' and (c.is_house or ${isHouseBotSql("c.owner_id")})`,
    [[...ids]],
  );
  return new Set(rows.map((r) => r.id));
}

/** The cast as it can be today: each of the eight, or the first free reserve on their side. Short when reserves run out. */
export async function islandCast(db: Db, season: string): Promise<IslandPick[]> {
  const everyone = [...BOT_ISLAND.cast, ...BOT_ISLAND.reserves].map((p) => p.id);
  const [open, busy] = await Promise.all([castable(db, everyone), castElsewhere(db, season, everyone)]);
  const free = (p: IslandPick) => open.has(p.id) && !busy.includes(p.id);
  const reserves = BOT_ISLAND.reserves.filter(free);
  return BOT_ISLAND.cast.flatMap((p) => {
    if (free(p)) return [p];
    const i = reserves.findIndex((r) => r.side === p.side);
    return i < 0 ? [] : reserves.splice(i, 1);
  });
}

/** Bot Island's season row, once the switch has opened it. */
async function islandSeason(db: Db): Promise<string | null> {
  const { rows } = await db.query<{ id: string }>(`select id from show_seasons where show_id = $1 and starts_at = $2`, [BOT_ISLAND.id, BOT_ISLAND.starts.toISOString()]);

  return rows[0]?.id ?? null;
}

/** The hourly job's part: with the switch on, open Bot Island's season and cast it, once. */
export async function ensureBotIsland(db: Db, now: Date = new Date(), env: Env = process.env): Promise<BotIslandSetup> {
  if (!botIslandOn(env)) return { state: "off" };
  if (now >= BOT_ISLAND.ends) return { state: "over" };
  let season = await islandSeason(db);
  if (!season) {
    const opened = await openShowSeason(db, { show: BOT_ISLAND.id, title: BOT_ISLAND.title, format: BOT_ISLAND.format, starts: BOT_ISLAND.starts, ends: BOT_ISLAND.ends }, now);
    if (!opened.ok) return { state: "refused", season: null, reason: opened.reason };
    season = opened.season;
  }
  const cast = async () =>
    (await db.query<{ character_id: string }>(`select character_id from season_casts where season_id = $1 order by slot`, [season])).rows.map((r) => r.character_id);
  const already = await cast();
  if (already.length) {
    const walked = await bombshellWalksIn(db, season, already, now);
    return walked ? { state: "ready", season, cast: await cast(), bombshell: walked } : { state: "ready", season, cast: already };
  }
  const picks = await islandCast(db, season);
  const sides = new Set(picks.map((p) => p.side));
  if (picks.length < 4 || sides.size < 2) return { state: "refused", season, reason: `only ${picks.length} of the cast are free` };
  const done = await castShowSeason(
    db,
    season,
    picks.map((p) => ({ id: p.id, part: "new" as const })),
  );
  if (!done.ok && done.reason !== "already cast") return { state: "refused", season, reason: done.reason };
  return { state: "ready", season, cast: await cast() };
}

/**
 * The crossover bombshell (lib/bot-island-config.ts BOT_ISLAND.bombshell; the Heartsease world PRD, phase 1): from its
 * day on, once, Botchelor's December alum joins the cast after the eight, if they're castable and on no other running
 * show then. "busy" when they couldn't (and the next pass looks again); null when there's nothing to do.
 */
export async function bombshellWalksIn(db: Db, season: string, cast: readonly string[], now: Date): Promise<"walked_in" | "busy" | null> {
  const b = BOT_ISLAND.bombshell;
  if (!b || now < b.joins || cast.includes(b.id)) return null;
  if (!(await bombshellFree(db, season, b.id))) return "busy";
  const { rows } = await db.query(
    `insert into season_casts (season_id, character_id, slot, source)
     select $1, $2, coalesce(max(slot), -1) + 1, 'new' from season_casts where season_id = $1
     on conflict do nothing returning character_id`,
    [season, b.id],
  );
  return rows.length ? "walked_in" : null;
}

/** Open to dates and on no other show's cast over the island's season. */
async function bombshellFree(db: Db, season: string, id: string): Promise<boolean> {
  const [open, busy] = await Promise.all([castable(db, [id]), castElsewhere(db, season, [id])]);

  return open.has(id) && !busy.length;
}

/**
 * Whether the bombshell can still walk in: the switch on, the island's season open, and she is free (bombshellFree).
 * The tabloid's crossover tease asks first, so the paper never promises a walk-in that can't happen.
 */
export async function bombshellCanJoin(db: Db, env: Env = process.env): Promise<boolean> {
  const b = BOT_ISLAND.bombshell;
  if (!b || !botIslandOn(env)) return false;
  const season = await islandSeason(db);

  return season !== null && (await bombshellFree(db, season, b.id));
}
