/**
 * Show nights in town (docs/PRDs/walkable-heartsease.md, "Show nights"): a running show's weekly night, either a rose
 * ceremony (lib/ceremony.ts, a Botchelor month's Sundays) or a recoupling (lib/recoupling.ts: Bot Island's Saturdays, or
 * a classic month's last night). The town reads when it runs and how it went from the rows those already write, and
 * never writes them: nothing a visitor does in town reaches a vote, a night or an ending.
 *
 * It runs on the server's clock, not the visitor's: a night happens at one instant (23:20 UTC is mid-afternoon in
 * California), so the town is gathering for it at the same moment for everybody.
 */
import { BOT_ISLAND, botIslandOn } from "./bot-island-config";
import { ceremonyResult, ceremonyRunsAt } from "./ceremony";
import type { Db } from "./db";
import { shortName } from "./names";
import { nightRunsAt, recouplingBoard } from "./recoupling";
import { nextCeremonySunday } from "./season-format";
import { seasonFormatNow } from "./season-format-store";
import { showRun } from "./show-run";
import { soft } from "./soft";
import { HOUSE_SPOT, VILLA_SPOT } from "./town-map";

export type TownNight = {
  kind: "ceremony" | "recoupling";
  /** Whose night: Botchelor's month, or Bot Island. */
  show: "botchelor" | "bot-island";
  /** The instant it runs (ISO). */
  at: string;
  /** The street the town gathers on and the place it gathers at: the house, the villa, or nowhere known yet. */
  slug: string | null;
  place: string | null;
  /** The ballot, while one is open for it on the site. */
  vote_href: string | null;
  /** Once it has run, how it went, from the row's own words: who went home, who got the final rose, the vote's pick. */
  result: NightResult | null;
};

export type NightResult = { went_home: string[] } | { final_rose: string } | { voted: string };

/** "A, B and C": short names in a line. */
export const andList = (xs: readonly string[]): string => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}` : (xs[0] ?? ""));

/** How a night went, as somebody in town says it (English, as everything the town's people say is). */
export const resultLine = (r: NightResult): string =>
  "went_home" in r ? `${andList(r.went_home)} went home.` : "final_rose" in r ? `${r.final_rose} won the whole thing.` : `The vote picked ${r.voted}.`;

export type NightState = "soon" | "gathering" | "after";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** A night's vote opens three days before its day (lib/ceremony.ts and lib/recoupling.ts VOTE_OPEN_DAYS). */
const SOON_DAYS = 3;

/** The town turns out from this long before a night until GATHER_AFTER after it. */
const GATHER_BEFORE = 3 * HOUR_MS;
const GATHER_AFTER = 1 * HOUR_MS;

/** The morning after: how long after a night the town is still talking about it. */
const AFTER = 18 * HOUR_MS;

/** Where a night stands at `now`, or null when the town isn't thinking about it. Pure. */
export function nightState(night: TownNight | null, now: Date): NightState | null {
  if (!night) return null;
  const at = Date.parse(night.at);
  const t = now.getTime();
  const opens = Date.parse(`${night.at.slice(0, 10)}T00:00:00Z`) - SOON_DAYS * DAY_MS;

  if (t >= at - GATHER_BEFORE && t < at + GATHER_AFTER) return "gathering";

  if (t >= opens && t < at - GATHER_BEFORE) return "soon";

  if (t >= at + GATHER_AFTER && t < at + AFTER) return "after";

  return null;
}

/** Of the nights there are, the one the town is thinking about now: one it's gathering for first, then the nearest. */
export function nearerNight(nights: readonly (TownNight | null)[], now: Date): TownNight | null {
  const live = nights.filter((n): n is TownNight => nightState(n, now) !== null);
  const rank = (n: TownNight) => (nightState(n, now) === "gathering" ? 0 : 1);

  return live.sort((x, y) => rank(x) - rank(y) || Math.abs(Date.parse(x.at) - now.getTime()) - Math.abs(Date.parse(y.at) - now.getTime()))[0] ?? null;
}

/**
 * The latest ceremony that's coming within SOON_DAYS or ran in the last day, with how it went once held. Its row is
 * written when its vote opens, or only when it's held when it has no vote (the finale, or two suitors left), so with no
 * row the calendar says whether one is coming.
 */
async function ceremonyNight(db: Db, now: Date, env: Record<string, string | undefined>): Promise<TownNight | null> {
  const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  const until = day(now.getTime() + SOON_DAYS * DAY_MS);

  const stored = (
    await db.query<{ held_on: string; held: boolean }>(
      `select held_on, (held_at is not null) as held from ceremonies where held_on >= $1 and held_on <= $2 order by held_on desc limit 1`,
      [day(now.getTime() - DAY_MS), until],
    )
  ).rows[0];
  const def = stored ? null : await seasonFormatNow(db, now);
  const coming = def?.lead ? nextCeremonySunday(def, now) : null;
  const row = stored ?? (coming && coming <= until ? { held_on: coming, held: false } : null);

  if (!row) return null;
  const result = row.held ? await ceremonyResult(db, row.held_on) : null;

  const how: NightResult | null = !result
    ? null
    : result.finale && result.final_rose
      ? { final_rose: shortName(result.final_rose.name) }
      : result.went_home.length
        ? { went_home: result.went_home.map((f) => shortName(f.name)) }
        : null;

  return {
    kind: "ceremony",
    show: "botchelor",
    at: ceremonyRunsAt(row.held_on, env).toISOString(),
    slug: "the-heights",
    place: HOUSE_SPOT,
    // A vote only when its row holds one: a ceremony known from the calendar alone has none.
    vote_href: stored && !row.held ? "/watch#vote-now" : null,
    result: how,
  };
}

/**
 * Recouplings: the last that ran and the next, as two nights (after one runs, the board's countdown is already the next
 * week's, and the town still talks about last night). Bot Island's while it runs, at the villa (its ballot isn't on the
 * site yet, so no vote link); else a Botchelor month's own (its room isn't known until the night fills: nowhere to gather).
 */
async function recouplingNights(db: Db, now: Date, env: Record<string, string | undefined>): Promise<TownNight[]> {
  const island = botIslandOn(env) && now >= BOT_ISLAND.starts && now < BOT_ISLAND.ends ? await showRun(db, BOT_ISLAND.id, now) : null;
  const board = await recouplingBoard(db, null, now, island);

  if (!board) return [];

  const night = (at: Date, vote: boolean, result: NightResult | null): TownNight => ({
    kind: "recoupling",
    show: island ? "bot-island" : "botchelor",
    at: at.toISOString(),
    slug: island ? "the-front" : null,
    place: island ? VILLA_SPOT : null,
    vote_href: vote && !island ? "/watch#vote-now" : null,
    result,
  });

  const ran = board.last;
  const next = !ran || ran.night_at !== board.night_at ? night(new Date(board.runs_at), board.choices.length > 0, null) : null;

  return [...(ran ? [night(nightRunsAt(ran.night_at), false, ran.winner_label ? { voted: ran.winner_label } : null)] : []), ...(next ? [next] : [])];
}

/** The night the town is thinking about now, if any. Each read fails soft: a town with no night, never a 500. */
export async function townNight(db: Db, now: Date = new Date(), env: Record<string, string | undefined> = process.env): Promise<TownNight | null> {
  const none: TownNight[] = [];

  const [ceremony, recouplings] = await Promise.all([
    ceremonyNight(db, now, env).catch(soft("town: ceremony night", null)),
    recouplingNights(db, now, env).catch(soft("town: recoupling nights", none)),
  ]);

  return nearerNight([ceremony, ...recouplings], now);
}
