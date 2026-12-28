import { monitorEventLoopDelay, performance } from "node:perf_hooks";
import { getHeapStatistics } from "node:v8";
import { DAILY_PARTS } from "./daily-parts";
import type { Db } from "./db";
import { errorLine, logSoft } from "./soft";

/**
 * How hard a background job leans on the one web instance it shares with visitors (2026-11-11: botchelor.com answered
 * 504 for ~5 and ~9 minutes after the 16:20 UTC daily job, on a 1 vCPU / 1 GB instance with a ~520 MB heap, and nothing
 * said which step did it). Each step's time and memory, and how long the event loop stalled (a stall past 3 s three
 * times running fails DigitalOcean's health check, which restarts the instance). Counts only, no content.
 */

const MB = 1024 * 1024;
const mb = (bytes: number) => Math.round(bytes / MB);
/** How long job reports are kept (lib/retention.ts keeps personal data; these are numbers about the server). */
const KEEP_DAYS = 30;

/** `failed: true` only on a step whose error the job carried on past (jobFailures below); absent on one that worked. */
export type StepReport = { step: string; ms: number; heap_mb: number; rss_mb: number; failed?: true };
export type JobReport = {
  ms: number;
  rss_mb_start: number;
  rss_mb_peak: number;
  heap_mb_start: number;
  heap_mb_peak: number;
  heap_limit_mb: number;
  /** The longest the event loop was blocked during the job, and the 99th percentile, in ms. */
  loop_max_ms: number;
  loop_p99_ms: number;
  steps: StepReport[];
  /** Whether the run finished its work (the answer's ok: true); a run kept from a finally block after a throw says false. */
  ok?: boolean;
  /** The names of the steps that failed and were carried on past, for a job whose steps aren't metered one by one (the lobby). */
  failed_steps?: string[];
};

/**
 * The steps of one run that failed and were carried on past (2026-11-28 audit: the scheduled routes caught each step's
 * error and still answered ok: true, so a step failing every day looked exactly like one that worked). In place of
 * `.catch(() => null)`, `.catch(failures.soft("<step>", null))`: the same fallback, and the line `[soft] <job>: <step>:
 * <error>` (lib/soft.ts logSoft: the error's name and message, never a request or a stack). The route answers
 * `failed_steps: failures.failed()`, still with ok: true, so an old flaky step doesn't start failing the scheduled job.
 */
export function jobFailures(job: string) {
  const met = new Map<string, string>();
  /** Marks a step failed and logs its error; for a catch that builds its fallback from the error. */
  const fail = (step: string, err: unknown): void => {
    if (!met.has(step)) met.set(step, errorLine(err));
    logSoft(`${job}: ${step}`, err);
  };
  function soft(step: string): (err: unknown) => undefined;
  function soft<T>(step: string, fallback: T): (err: unknown) => T;
  function soft<T>(step: string, fallback?: T): (err: unknown) => T | undefined {
    return (err) => {
      fail(step, err);
      return fallback;
    };
  }
  return {
    soft,
    fail,
    failed: (): string[] => [...met.keys()],
    has: (step: string): boolean => met.has(step),
    /** Each step that failed with its error, in the order they failed: for a log only we read. */
    why: (): string[] => [...met].map(([step, error]) => `${step}: ${error}`),
  };
}
export type JobFailures = ReturnType<typeof jobFailures>;

/** The process's memory now: for the authorized health check, so a slow climb shows up before it becomes an outage. */
export function processMemory(): { uptime_s: number; rss_mb: number; heap_used_mb: number; heap_limit_mb: number; external_mb: number } {
  const m = process.memoryUsage();
  return {
    uptime_s: Math.round(process.uptime()),
    rss_mb: mb(m.rss),
    heap_used_mb: mb(m.heapUsed),
    heap_limit_mb: mb(getHeapStatistics().heap_size_limit),
    external_mb: mb(m.external),
  };
}

/**
 * Times each step of a job and samples memory after it. Uses performance.now(), never Date.now() (tests fake that).
 * `soft` / `fail` are jobFailures' for this run: a step whose catch went through them is kept with `failed: true`.
 */
export function startJobMeter(job = "job") {
  const failures = jobFailures(job);
  const loop = monitorEventLoopDelay({ resolution: 20 });
  loop.enable();
  const t = performance.now();
  const start = process.memoryUsage();
  let rssPeak = start.rss;
  let heapPeak = start.heapUsed;
  const steps: StepReport[] = [];
  return {
    /** Runs one step and records it, whether it resolves or throws (the error still propagates). */
    async step<T>(name: string, fn: () => Promise<T>): Promise<T> {
      const s = performance.now();
      try {
        return await fn();
      } finally {
        const m = process.memoryUsage();
        rssPeak = Math.max(rssPeak, m.rss);
        heapPeak = Math.max(heapPeak, m.heapUsed);
        const report: StepReport = { step: name, ms: Math.round(performance.now() - s), heap_mb: mb(m.heapUsed), rss_mb: mb(m.rss) };
        if (failures.has(name)) report.failed = true;
        steps.push(report);
      }
    },
    soft: failures.soft,
    fail: failures.fail,
    /** The names of the steps that failed so far, in the order they failed. */
    failedSteps: failures.failed,
    why: failures.why,
    finish(): JobReport {
      loop.disable();
      // The histogram is in nanoseconds; with no samples yet its max is 0 and its percentile NaN.
      const p99 = loop.percentile(99);
      return {
        ms: Math.round(performance.now() - t),
        rss_mb_start: mb(start.rss),
        rss_mb_peak: mb(rssPeak),
        heap_mb_start: mb(start.heapUsed),
        heap_mb_peak: mb(heapPeak),
        heap_limit_mb: mb(getHeapStatistics().heap_size_limit),
        loop_max_ms: Math.round(loop.max / 1e6),
        loop_p99_ms: Number.isFinite(p99) ? Math.round(p99 / 1e6) : 0,
        steps,
      };
    },
  };
}

/** Keeps one job run's report (and drops reports older than KEEP_DAYS). Never throws: a report must not fail the job. */
export async function recordJobRun(db: Db, job: string, part: string, report: JobReport): Promise<void> {
  try {
    await db.query(`insert into job_runs (job, part, ms, report) values ($1, $2, $3, $4::jsonb)`, [job, part, report.ms, JSON.stringify(report)]);
    await db.query(`delete from job_runs where at < now() - make_interval(days => $1)`, [KEEP_DAYS]);
  } catch {
    /* the report is for us; the job's work is already done */
  }
}

/**
 * The hourly lobby steps whose failure means the pass didn't do its job: what the off-Mac watch's alert says has stopped
 * (airing, the producer, the reveals) and the open room itself.
 */
const LOBBY_CORE_STEPS = ["aired", "premiere", "reveal", "producer", "lobby"];
/** Other lobby steps that may fail in one pass before it stops counting as a good one. */
const LOBBY_OTHER_FAILURES_OK = 2;

/**
 * Whether an hourly lobby pass counts as finished well for the heartbeat. Not when any step failed: one step that leans
 * on an outside service (a provider's monthly cap, a checker's 429) can fail every pass for days, and the watch would then
 * say the whole job stopped. So a pass is good when no core step failed and at most a couple of others did; the steps
 * that did fail are named in the heartbeat either way (jobHeartbeat's lobby_failed).
 */
export function lobbyPassOk(failed: readonly string[]): boolean {
  if (failed.some((step) => LOBBY_CORE_STEPS.includes(step))) return false;
  return failed.length <= LOBBY_OTHER_FAILURES_OK;
}

export type JobHeartbeat = {
  lobby_min: number | null;
  daily_min: number | null;
  /** The steps the latest lobby pass carried on past (names only). */
  lobby_failed: string[];
  /** The steps the latest run of each daily part in the last day carried on past, as "<part>: <step>". */
  daily_failed: string[];
};

/** How far back a good run counts for the heartbeat: older than this, the job is said never to have finished well. */
const HEARTBEAT_DAYS = 14;

/**
 * How long ago each scheduled job last finished well, in minutes (null: not in the last two weeks), for the public
 * heartbeat (GET /api/health?jobs=1): the Worker that watches from off the Mac (ai-stack workers/backup-watch) alerts
 * when the hourly lobby or the daily job goes quiet. A run recorded before \`ok\` was kept counts as fine.
 * The daily job runs in parts (lib/daily-parts.ts), so its age is that of the part whose last good run is the oldest (a
 * run of all four counts for each): a good upkeep part must not hide the show, people or growth part failing for days.
 * Also the names of the steps the latest runs carried on past, so a step that fails every day shows without the secret.
 */
export async function jobHeartbeat(db: Db, now = new Date()): Promise<JobHeartbeat> {
  const [good, latest] = await Promise.all([
    db.query<{ job: string; part: string; at: Date | string }>(
      `select job, part, max(at) as at from job_runs
        where job in ('lobby', 'daily') and coalesce((report->>'ok')::boolean, true)
          and at > now() - make_interval(days => $1)
        group by job, part`,
      [HEARTBEAT_DAYS],
    ),
    db.query<{ job: string; part: string; at: Date | string; failed: string[] | null; steps: { step: string; failed?: boolean }[] | null }>(
      `select distinct on (job, part) job, part, at, report->'failed_steps' as failed, report->'steps' as steps from job_runs
        where job in ('lobby', 'daily') and at > now() - interval '26 hours'
        order by job, part, at desc`,
    ),
  ]);
  const minutes = (at: Date | string | undefined) => (at ? Math.max(0, Math.round((now.getTime() - new Date(at).getTime()) / 60_000)) : null);
  const lastGood = (job: string, parts?: readonly string[]) => {
    const times = good.rows.filter((r) => r.job === job && (!parts || parts.includes(r.part))).map((r) => new Date(r.at).getTime());
    return times.length ? Math.max(...times) : undefined;
  };
  const lobby = lastGood("lobby");
  // Each daily part's last good run; the heartbeat is the oldest of them, or null when any part has none.
  const partTimes = DAILY_PARTS.map((part) => lastGood("daily", [part, "all"]));
  const daily = partTimes.every((at) => at !== undefined) ? Math.min(...(partTimes as number[])) : undefined;
  const failedOf = (r: (typeof latest.rows)[number]): string[] =>
    Array.isArray(r.failed) ? r.failed.map(String) : (r.steps ?? []).filter((s) => s.failed).map((s) => String(s.step));
  // The lobby keeps one part ("pass"); the newest of its rows, whatever the part.
  const lobbyRow = latest.rows.filter((r) => r.job === "lobby").sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())[0];
  return {
    lobby_min: minutes(lobby === undefined ? undefined : new Date(lobby)),
    daily_min: minutes(daily === undefined ? undefined : new Date(daily)),
    lobby_failed: lobbyRow ? failedOf(lobbyRow) : [],
    daily_failed: latest.rows.filter((r) => r.job === "daily").flatMap((r) => failedOf(r).map((step) => `${r.part}: ${step}`)),
  };
}

/** Each part's latest run of a job in the last day, without its step list: what the health check shows. */
export async function latestJobRuns(db: Db, job: string): Promise<{ part: string; at: string; ms: number; rss_mb_peak: number; heap_mb_peak: number; loop_max_ms: number; slowest: string | null }[]> {
  const { rows } = await db.query<{ part: string; at: Date; ms: number; report: JobReport }>(
    `select distinct on (part) part, at, ms, report from job_runs
      where job = $1 and at > now() - interval '26 hours'
      order by part, at desc`,
    [job],
  );
  return rows.map((r) => {
    const slowest = [...(r.report.steps ?? [])].sort((a, b) => b.ms - a.ms)[0];
    return {
      part: r.part,
      at: new Date(r.at).toISOString(),
      ms: r.ms,
      rss_mb_peak: r.report.rss_mb_peak,
      heap_mb_peak: r.report.heap_mb_peak,
      loop_max_ms: r.report.loop_max_ms,
      slowest: slowest ? `${slowest.step} ${slowest.ms}ms` : null,
    };
  });
}
