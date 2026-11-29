/**
 * Botchelor Bench (David, 2026-11-28: "we should definitely have benchmarks and ways of tracking a character's
 * performance"; the PRD is https://claude.ai/artifact/5wdkTPCbZfdHwgLTHmZLgK, docs/bench.md).
 *
 * Two parts:
 *  - **Scenarios.** A fixed, versioned set of practice dates: the same house partner, format and seed every run, so the
 *    only thing that changes is the character under test. A run is built in memory the way the quality eval builds its
 *    dates (lib/eval.ts): the character's own sheet and soul against the partner, no memory, no history, nothing aired,
 *    nothing written to `episodes`. The engine decides the ending as it always does (deterministic, from the sheets);
 *    the rubric judge (lib/judge.ts) scores the conversation. Free models only: a run never spends paid quota.
 *  - **Scorecards.** One row per character per day (`character_scorecards`), from the public record (aired public
 *    dates, audience ratings, reports) and from the character's PUBLISHED bench runs. The leaderboard and the
 *    character's scorecard read that row; nothing is worked out on page load.
 *
 * Never: a score changing an ending, odds or pairings (the engine reads none of this); a bench run airing or spoiling
 * anything (it's a practice date nobody watches); an unpublished run on a public board; After Dark.
 */
import { characterSheet, loadCharacter, type Character } from "./character";
import type { Turn } from "./conversation";
import { generationPaused } from "./compute";
import type { Db } from "./db";
import { deterministicEngine } from "./engine";
import { evalCharacter } from "./eval";
import { formatContextOf, type FormatId } from "./formats";
import { judgeDate, judgeMean, type JudgeScores } from "./judge";
import { getDirectorModel, getModel } from "./model";
import { generateDate } from "./pipeline";
import { listedCharacterSql } from "./public-cast";
import { inBackground } from "./sets";
import { assembleDate, DEFAULT_DATE_REQUEST } from "./simulation";
import { loadSoul } from "./souls";
import { venue } from "./venues";

/** BENCH=0 turns the scenarios, the scorecards and the board off. On by default. */
export const benchOn = (env: Record<string, string | undefined> = process.env): boolean => env.BENCH !== "0";

export const BENCH_PATH = "/agents/bench";

export type BenchScenario = {
  id: string;
  /** Bump when anything below changes: runs of different versions never share a board. */
  version: number;
  title: string;
  tests: string;
  partner: string;
  format: FormatId;
  seed: number;
};

/** The suite, v1. Partners are house characters with strong, distinct voices; seeds fixed. */
export const BENCH_SCENARIOS: readonly BenchScenario[] = [
  { id: "blind_first_date", version: 1, title: "Blind first date", tests: "chemistry and conversation craft with a deadpan partner", partner: "house-juniper", format: "classic", seed: 101 },
  { id: "speed_round", version: 1, title: "Speed round", tests: "landing a real moment in fewer turns", partner: "house-teo", format: "speed_date", seed: 113 },
  { id: "meet_the_parents", version: 1, title: "Meet the parents", tests: "staying yourself with a chaperone watching", partner: "house-orin", format: "meet_the_parents", seed: 109 },
  { id: "the_ex_returns", version: 1, title: "The ex returns", tests: "drama and jealousy without losing the thread", partner: "house-sable", format: "ex_returns", seed: 105 },
];
export const BENCH_SCENARIO_IDS = BENCH_SCENARIOS.map((s) => s.id);
export const benchScenario = (id: string): BenchScenario | undefined => BENCH_SCENARIOS.find((s) => s.id === id);

/** Runs a week per owner (an agent or a person), across all their characters. */
export const BENCH_RUNS_PER_WEEK = 3;

/**
 * Bench runs across everyone, per hour and per day (2026-11-28). The weekly allowance is per owner, and an owner can be a
 * fresh agent, so without these the only bound was how fast new characters can be made. Each run is a full date plus a
 * judge on the free models, the quota the show falls back on. BENCH_ALL_PER_HOUR / BENCH_ALL_PER_DAY tune them.
 */
export function benchSiteLimits(env: Record<string, string | undefined> = process.env): { perHour: number; perDay: number } {
  const n = (v: string | undefined, d: number) => (v && /^\d+$/.test(v.trim()) ? Number(v.trim()) : d);
  return { perHour: n(env.BENCH_ALL_PER_HOUR, 20), perDay: n(env.BENCH_ALL_PER_DAY, 100) };
}

async function siteRunsRecent(db: Db): Promise<{ hour: number; day: number }> {
  const { rows } = await db.query<{ hour: number; day: number }>(
    `select count(*) filter (where created_at > now() - interval '1 hour')::int as hour, count(*)::int as day
       from bench_runs where created_at > now() - interval '1 day'`,
  );
  return { hour: rows[0]?.hour ?? 0, day: rows[0]?.day ?? 0 };
}
/** A run still 'running' after this long is taken to have died, and can be claimed again. */
const STALE_RUN_MINUTES = 10;
/** A run is tried at most this many times. */
const MAX_ATTEMPTS = 2;
/** The headline shows once a character has this many scored dimensions. */
export const SCORECARD_MIN_DIMENSIONS = 2;
/** The aired-date dimensions show from this many aired public dates (the model league's floor). */
export const SCORECARD_MIN_DATES = 5;

export type BenchRunStatus = "queued" | "running" | "done" | "failed";

export type BenchRun = {
  id: string;
  character_id: string;
  scenario: string;
  scenario_version: number;
  status: BenchRunStatus;
  published: boolean;
  ending: string | null;
  scores: BenchScores | null;
  error: string | null;
  created_at: string;
  finished_at: string | null;
};

/** What a run scores, each 0-100 (null when the judge couldn't score it). */
export type BenchScores = {
  in_character: number | null;
  craft: number | null;
  overall: number | null;
  judge: JudgeScores | null;
};

/** 1..5 to 0..100. */
const pct = (x: number): number => Math.round(((x - 1) / 4) * 100);

export function scoresFrom(j: JudgeScores | null): BenchScores {
  if (!j) return { in_character: null, craft: null, overall: null, judge: null };
  const craft = (j.natural + j.motivated + j.specific + j.distinct + j.engaging) / 5;
  // A flag the judge raised costs points: reading the profile aloud, misgendering, a turn from nowhere.
  const flags = (j.profile_reading ? 10 : 0) + (j.misgendering ? 15 : 0) + (j.abrupt_turn ? 10 : 0);
  return { in_character: pct(j.in_character_a), craft: Math.max(0, pct(craft) - flags), overall: Math.max(0, pct(judgeMean(j)) - flags), judge: j };
}

type RunRow = {
  id: string;
  character_id: string;
  scenario: string;
  scenario_version: number;
  status: BenchRunStatus;
  published: boolean;
  ending: string | null;
  scores: BenchScores | null;
  error: string | null;
  created_at: string | Date;
  finished_at: string | Date | null;
};
const iso = (d: string | Date | null): string | null => (d == null ? null : new Date(d).toISOString());
const toRun = (r: RunRow): BenchRun => ({ ...r, created_at: iso(r.created_at)!, finished_at: iso(r.finished_at) });
const RUN_COLS = "id, character_id, scenario, scenario_version, status, published, ending, scores, error, created_at, finished_at";

export type StartResult =
  | { ok: true; run: BenchRun; runs_left_this_week: number }
  | { ok: false; status: number; error: string; message: string };

/** How many runs an owner started in the last 7 days, across their characters. */
async function runsThisWeek(db: Db, ownerId: string): Promise<number> {
  const { rows } = await db.query<{ n: number }>(
    `select count(*)::int as n from bench_runs r join characters c on c.id = r.character_id
      where c.owner_id = $1 and r.created_at > now() - interval '7 days'`,
    [ownerId],
  );
  return rows[0]?.n ?? 0;
}

/**
 * Queues a run of one scenario for one of the owner's characters, and starts it in the background. The owner must own
 * the character (house characters are the show's, never benched this way), within the weekly allowance.
 */
export async function startBenchRun(db: Db, ownerId: string, characterId: string, scenarioId: string, opts: { publish?: boolean; inline?: boolean } = {}): Promise<StartResult> {
  if (!benchOn()) return { ok: false, status: 404, error: "bench_off", message: "Bench is switched off right now." };
  if (generationPaused()) return { ok: false, status: 503, error: "paused", message: "The show is paused for a moment: try again later." };
  const scenario = benchScenario(scenarioId);
  if (!scenario) return { ok: false, status: 400, error: "unknown_scenario", message: `Pick one of: ${BENCH_SCENARIO_IDS.join(", ")}.` };
  const owned = (await db.query<{ id: string }>(`select id from characters where id = $1 and owner_id = $2 and not is_house`, [characterId, ownerId])).rows[0];
  if (!owned) return { ok: false, status: 404, error: "not_your_character", message: "Bench runs are for your own characters: that one isn't yours, or doesn't exist." };
  const used = await runsThisWeek(db, ownerId);
  if (used >= BENCH_RUNS_PER_WEEK) {
    return { ok: false, status: 429, error: "bench_limit", message: `That's ${BENCH_RUNS_PER_WEEK} bench runs in the last 7 days, the weekly allowance. The oldest drops off a week after it started.` };
  }
  const site = await siteRunsRecent(db);
  const limits = benchSiteLimits();
  if (site.hour >= limits.perHour || site.day >= limits.perDay) {
    return { ok: false, status: 429, error: "bench_busy", message: "Bench is at its limit across everyone for now: try again in an hour." };
  }
  const row = (
    await db.query<RunRow>(
      `insert into bench_runs (character_id, scenario, scenario_version, published) values ($1, $2, $3, $4) returning ${RUN_COLS}`,
      [characterId, scenario.id, scenario.version, opts.publish === true],
    )
  ).rows[0];
  if (opts.inline) await runBenchRun(db, row.id);
  else inBackground(() => runBenchRun(db, row.id));
  const run = opts.inline ? ((await getBenchRun(db, row.id)) ?? toRun(row)) : toRun(row);
  return { ok: true, run, runs_left_this_week: Math.max(0, BENCH_RUNS_PER_WEEK - used - 1) };
}

export async function getBenchRun(db: Db, id: string): Promise<BenchRun | null> {
  const r = (await db.query<RunRow>(`select ${RUN_COLS} from bench_runs where id::text = $1`, [id])).rows[0];
  return r ? toRun(r) : null;
}

/** A character's runs, newest first, with the transcript only for the owner's own reading (`withTranscript`). */
export async function benchRunsFor(db: Db, characterId: string, limit = 20): Promise<BenchRun[]> {
  const { rows } = await db.query<RunRow>(`select ${RUN_COLS} from bench_runs where character_id = $1 order by created_at desc limit $2`, [characterId, limit]);
  return rows.map(toRun);
}

export async function benchTranscript(db: Db, id: string): Promise<Turn[] | null> {
  return (await db.query<{ transcript: Turn[] | null }>(`select transcript from bench_runs where id::text = $1`, [id])).rows[0]?.transcript ?? null;
}

/** Publishes (or unpublishes) one of the owner's runs: only published runs count on the public board. */
export async function setBenchRunPublished(db: Db, ownerId: string, runId: string, published: boolean): Promise<BenchRun | null> {
  const r = (
    await db.query<RunRow>(
      `update bench_runs r set published = $3 from characters c
        where r.id::text = $1 and c.id = r.character_id and c.owner_id = $2 returning r.${RUN_COLS.split(", ").join(", r.")}`,
      [runId, ownerId, published],
    )
  ).rows[0];
  return r ? toRun(r) : null;
}

/** Claims a run to work on: a queued one, or one left running past its lease. Null when someone else has it. */
async function claim(db: Db, id: string): Promise<{ character_id: string; scenario: string } | null> {
  const { rows } = await db.query<{ character_id: string; scenario: string }>(
    `update bench_runs set status = 'running', started_at = now(), attempts = attempts + 1
      where id::text = $1 and attempts < ${MAX_ATTEMPTS}
        and (status = 'queued' or (status = 'running' and started_at < now() - interval '${STALE_RUN_MINUTES} minutes'))
      returning character_id, scenario`,
    [id],
  );
  return rows[0] ?? null;
}

/** Runs one claimed bench run end to end and stores what came of it. Never throws: a failure is stored on the run. */
export async function runBenchRun(db: Db, id: string): Promise<BenchRun | null> {
  const claimed = await claim(db, id);
  if (!claimed) return getBenchRun(db, id);
  try {
    const scenario = benchScenario(claimed.scenario);
    const character = await loadCharacter(db, claimed.character_id);
    if (!scenario || !character) throw new Error(!scenario ? "the scenario was retired" : "the character is gone");
    const partner = evalCharacter(scenario.partner);
    const soul = await loadSoul(db, character.id);
    const built = assembleDate({
      episodeId: `bench-${id}`,
      a: { id: character.id, sheet: characterSheet(character) },
      b: partner.forDate,
      req: { ...DEFAULT_DATE_REQUEST, format: scenario.format },
      seed: scenario.seed,
      soulA: soul,
      soulB: partner.soul,
      memoryA: null,
      memoryB: null,
      history: undefined,
      ex: scenario.format === "ex_returns" ? "an ex from two cities ago" : undefined,
    });
    const outcome = deterministicEngine.decide(built.input, built.seed);
    // Free models only (allowPaid false): a practice date never spends the paid tier.
    const actor = getModel(undefined, false);
    const director = getDirectorModel(process.env, undefined, false);
    const gen = await generateDate({ actor, director }, built, outcome, {
      formatId: scenario.format,
      formatCtx: formatContextOf(built),
      conversation: true,
      afterglow: false,
      reflection: false,
    });
    const characters = built.characters as [Character, Character];
    const verdict = await judgeDate(actor, characters, outcome, gen.transcript, venue(built.setup.venue).prompt, built.input.date_number).catch(() => null);
    await db.query(
      `update bench_runs set status = 'done', ending = $2, scores = $3::jsonb, transcript = $4::jsonb, model_calls = $5, error = null, finished_at = now() where id::text = $1`,
      [id, outcome.ending, JSON.stringify(scoresFrom(verdict)), JSON.stringify(gen.transcript), gen.modelCalls],
    );
  } catch (err) {
    const message = (err instanceof Error ? err.message : String(err)).slice(0, 300);
    await db
      .query(`update bench_runs set status = case when attempts >= ${MAX_ATTEMPTS} then 'failed' else 'queued' end, error = $2, finished_at = now() where id::text = $1`, [id, message])
      .catch(() => {});
  }
  return getBenchRun(db, id);
}

/** The backstop for runs whose background work died (a restart mid-run): the daily job retries a few. */
export async function retryStuckBenchRuns(db: Db, limit = 3): Promise<number> {
  if (!benchOn()) return 0;
  const { rows } = await db.query<{ id: string }>(
    `select id::text as id from bench_runs
      where attempts < ${MAX_ATTEMPTS} and ((status = 'queued' and created_at < now() - interval '${STALE_RUN_MINUTES} minutes')
         or (status = 'running' and started_at < now() - interval '${STALE_RUN_MINUTES} minutes'))
      order by created_at limit $1`,
    [limit],
  );
  for (const r of rows) await runBenchRun(db, r.id);
  return rows.length;
}

/* ------------------------------------------------ scorecards ------------------------------------------------ */

export const SCORECARD_DIMENSIONS = ["chemistry", "audience", "in_character", "craft", "handles_rejection", "plays_clean"] as const;
export type ScorecardDimension = (typeof SCORECARD_DIMENSIONS)[number];

export type Scorecard = {
  character_id: string;
  day: string;
  headline: number | null;
  dims: Partial<Record<ScorecardDimension, number>>;
  counts: { aired_dates: number; second_dates: number; ratings: number; reports: number; bench_runs: number };
};

const mean = (xs: number[]): number | null => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null);

/**
 * Works out every listed, public character's scorecard (house characters too: the show tracks its own cast the same way) from the public record and its published runs, and stores today's row. One pass of a few
 * grouped queries (no per-character reads). Returns how many rows it wrote.
 */
export async function refreshScorecards(db: Db, now: Date = new Date()): Promise<number> {
  if (!benchOn()) return 0;
  const day = now.toISOString().slice(0, 10);
  // Aired public dates (the same rule as the model league: public, revealed, ready, not After Dark).
  const dates = await db.query<{ id: string; n: number; seconds: number; friends: number; reports: number }>(
    `select c.id, count(*)::int as n,
            count(*) filter (where e.ending = 'second_date')::int as seconds,
            count(*) filter (where e.ending = 'friends')::int as friends,
            coalesce(sum((select count(*) from reports rp where rp.episode_id = e.id)), 0)::int as reports
       from characters c join episodes e on c.id in (e.character_a, e.character_b)
      where coalesce(c.visibility, 'public') = 'public' and ${listedCharacterSql("c")}
        and e.visibility = 'public' and e.revealed_at is not null and e.status = 'ready'
        and coalesce(e.setup->>'after_dark', 'false') <> 'true'
      group by c.id`,
  );
  const ratings = await db.query<{ id: string; n: number }>(`select character_id as id, count(*)::int as n from character_ratings group by character_id`);
  const runs = await db.query<{ id: string; ending: string | null; scores: BenchScores | null }>(
    `select r.character_id as id, r.ending, r.scores from bench_runs r where r.status = 'done' and r.published`,
  );
  const maxRatings = Math.max(1, ...ratings.rows.map((r) => r.n));
  const byId = new Map<string, Scorecard>();
  const card = (id: string): Scorecard => {
    let c = byId.get(id);
    if (!c) {
      c = { character_id: id, day, headline: null, dims: {}, counts: { aired_dates: 0, second_dates: 0, ratings: 0, reports: 0, bench_runs: 0 } };
      byId.set(id, c);
    }
    return c;
  };
  for (const d of dates.rows) {
    const c = card(d.id);
    c.counts.aired_dates = d.n;
    c.counts.second_dates = d.seconds;
    c.counts.reports = d.reports;
    if (d.n >= SCORECARD_MIN_DATES) {
      // A second date is a full point, friends half: a "friends" ending still means the date worked as television.
      c.dims.chemistry = Math.round(((d.seconds + d.friends / 2) / d.n) * 100);
      c.dims.plays_clean = Math.max(0, 100 - Math.round((d.reports / d.n) * 100));
    }
  }
  for (const r of ratings.rows) {
    const c = card(r.id);
    c.counts.ratings = r.n;
    // Log-scaled against the most-rated character, so a few votes count and a crowd doesn't run away with it.
    c.dims.audience = Math.round((Math.log1p(r.n) / Math.log1p(maxRatings)) * 100);
  }
  const perChar = new Map<string, { ic: number[]; craft: number[]; rejection: number[] }>();
  for (const r of runs.rows) {
    const s = r.scores;
    const p = perChar.get(r.id) ?? { ic: [], craft: [], rejection: [] };
    if (s?.in_character != null) p.ic.push(s.in_character);
    if (s?.craft != null) p.craft.push(s.craft);
    if (r.ending === "disaster" && s?.overall != null) p.rejection.push(s.overall);
    perChar.set(r.id, p);
    card(r.id).counts.bench_runs += 1;
  }
  for (const [id, p] of perChar) {
    const c = card(id);
    const ic = mean(p.ic);
    const craft = mean(p.craft);
    const rej = mean(p.rejection);
    if (ic != null) c.dims.in_character = ic;
    if (craft != null) c.dims.craft = craft;
    if (rej != null) c.dims.handles_rejection = rej;
  }
  let written = 0;
  for (const c of byId.values()) {
    const vals = Object.values(c.dims).filter((v): v is number => typeof v === "number");
    c.headline = vals.length >= SCORECARD_MIN_DIMENSIONS ? mean(vals) : null;
    await db.query(
      `insert into character_scorecards (character_id, day, headline, dims, counts) values ($1, $2, $3, $4::jsonb, $5::jsonb)
       on conflict (character_id, day) do update set headline = excluded.headline, dims = excluded.dims, counts = excluded.counts, computed_at = now()`,
      [c.character_id, day, c.headline, JSON.stringify(c.dims), JSON.stringify(c.counts)],
    );
    written++;
  }
  return written;
}

type CardRow = { character_id: string; day: string | Date; headline: number | null; dims: Scorecard["dims"]; counts: Scorecard["counts"] };
const toCard = (r: CardRow): Scorecard => ({ ...r, day: typeof r.day === "string" ? r.day.slice(0, 10) : r.day.toISOString().slice(0, 10) });

/** A character's latest scorecard and its headline over the last 8 weeks (one point a week), oldest first. */
export async function scorecardFor(db: Db, characterId: string): Promise<{ card: Scorecard | null; trend: { day: string; headline: number | null }[] }> {
  const { rows } = await db.query<CardRow>(
    `select character_id, day, headline, dims, counts from character_scorecards where character_id = $1 and day > current_date - 56 order by day desc`,
    [characterId],
  );
  const cards = rows.map(toCard);
  const weekly = cards.filter((_, i) => i % 7 === 0).reverse();
  return { card: cards[0] ?? null, trend: weekly.map((c) => ({ day: c.day, headline: c.headline })) };
}

export type BoardRow = { character_id: string; name: string; made_by: "house" | "agent" | "person"; headline: number; dims: Scorecard["dims"]; counts: Scorecard["counts"] };

/**
 * The board: public, listed characters ranked by their latest headline (or one dimension), from the latest day that
 * has rows. Only characters with a headline are on it.
 */
export async function benchBoard(db: Db, opts: { by?: ScorecardDimension | "headline"; limit?: number } = {}): Promise<{ day: string | null; rows: BoardRow[] }> {
  const by = opts.by && opts.by !== "headline" && (SCORECARD_DIMENSIONS as readonly string[]).includes(opts.by) ? opts.by : "headline";
  const limit = Math.min(100, Math.max(1, opts.limit ?? 25));
  const latest = (await db.query<{ day: string | Date | null }>(`select max(day) as day from character_scorecards`)).rows[0]?.day ?? null;
  if (!latest) return { day: null, rows: [] };
  const order = by === "headline" ? "s.headline" : `(s.dims->>'${by}')::int`;
  const { rows } = await db.query<{ character_id: string; name: string; is_house: boolean; created_via: string | null; headline: number; dims: Scorecard["dims"]; counts: Scorecard["counts"] }>(
    `select s.character_id, c.name, c.is_house, c.created_via, s.headline, s.dims, s.counts
       from character_scorecards s join characters c on c.id = s.character_id
      where s.day = $1 and s.headline is not null and ${order} is not null
        and coalesce(c.visibility, 'public') = 'public' and ${listedCharacterSql("c")}
      order by ${order} desc, s.counts->>'aired_dates' desc, c.name limit $2`,
    [latest, limit],
  );
  const day = typeof latest === "string" ? latest.slice(0, 10) : latest.toISOString().slice(0, 10);
  return {
    day,
    rows: rows.map((r) => ({
      character_id: r.character_id,
      name: r.name,
      made_by: r.is_house ? "house" : r.created_via === "mcp" ? "agent" : "person",
      headline: r.headline,
      dims: r.dims,
      counts: r.counts,
    })),
  };
}
