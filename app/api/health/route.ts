import { getDb, pingDb } from "@/lib/db";
import { flushCheckerLog } from "@/lib/mcp/probe-log";
import { handle, json } from "@/lib/http";
import { internalJobAuthorized } from "@/lib/jobs";
import { paidDatesPerDay, paidDatesToday } from "@/lib/limits";
import { serverErrorSummary } from "@/lib/errors";
import { openReportSummary } from "@/lib/moderation";
import { contentReportSummary } from "@/lib/content-reports";
import { companionReportSummary } from "@/lib/companion-reports";
import { jobHeartbeat, latestJobRuns, processMemory } from "@/lib/job-meter";
import { databaseReachable, publicJobHeartbeat } from "@/lib/public-health";
import { referralsRecently } from "@/lib/crisis";
import { commitSha } from "@/lib/deploy";

export const dynamic = "force-dynamic";

/** A date still 'generating' after this long means the worker and its cron backstop both missed it. */
const STUCK_AFTER_MINUTES = 15;

/**
 * Liveness. Public callers, DigitalOcean's 10-second health check among them, get only {ok} and the database isn't
 * touched: a `select 1` every 10 seconds kept Neon from ever scaling to zero, so the database ran (and billed) around the
 * clock (2026-11-01). Restarting the app wouldn't fix an unreachable database anyway.
 * `?db=1` is for the outside uptime monitor (UptimeRobot, every 5 minutes, on both hosts): `{"ok":true,"db":"ok"}`, or
 * 503 `{"ok":false,"db":"unreachable"}` when this server can't reach its database. No secret, nothing else said, and the
 * database is asked at most every 30 s per instance (lib/public-health.ts), so it can't be used to load it.
 * Both public answers also say which commit this server runs (`commit`, from COMMIT_SHA, when it is set), so the live
 * smoke workflow can wait for a push's deploy to land before checking (.github/workflows/smoke-live.yml). The repo is
 * public, so a commit hash says nothing new.
 * `?jobs=1`: minutes since the hourly lobby and the daily job last finished well ({ok, lobby_min, daily_min}), and the
 * names of the steps their latest runs carried on past (lobby_failed, daily_failed: step names only), read at
 * most once a minute per instance (lib/public-health.ts), for the Worker that alerts from off the Mac.
 * The system monitor (RepoHQ's collector, hourly) sends the cron secret (Authorization: Bearer $CRON_SECRET): it gets
 * 200 when the app can reach its database, 503 when it can't, and what needs the owner: episodes with open reports,
 * complaints and takedown requests waiting (/report), companion replies reported (lib/companion-reports.ts), dates stuck
 * generating, today's paid-model dates against the cap, and the crisis referrals counted in the last 30 days (California
 * SB 243's yearly count: lib/crisis.ts), so a counter that stops counting shows.
 */
export const GET = handle(async (req: Request) => {
  if (!internalJobAuthorized(req)) {
    const sha = commitSha();
    const commit = sha ? { commit: sha } : {};
    if (new URL(req.url).searchParams.get("jobs") === "1") {
      // Minutes since the hourly and daily jobs last finished well (lib/job-meter.ts jobHeartbeat), for the Worker
      // that alerts from off the Mac when they go quiet.
      const ages = await publicJobHeartbeat(async () => jobHeartbeat(await getDb())).catch(() => null);
      return ages ? json({ ok: true, ...ages, ...commit }) : json({ ok: false, ...commit }, 503);
    }
    if (new URL(req.url).searchParams.get("db") === "1") {
      return (await databaseReachable()) ? json({ ok: true, db: "ok", ...commit }) : json({ ok: false, db: "unreachable", ...commit }, 503);
    }
    // Opening the shared database also brings the schema up to date: start it on a new replica's first check without
    // making the check wait for it. After the first call it's cached and sends nothing.
    void getDb().catch(() => {});
    return json({ ok: true, ...commit });
  }
  try {
    await pingDb();
  } catch {
    return json({ ok: false, db: "unreachable" }, 503);
  }
  const db = await getDb();
  // The MCP checkers' rows wait for the database to be awake for something else (lib/mcp/probe-log.ts): at least hourly.
  await flushCheckerLog(db).catch(() => 0);
  const [reports, takedowns, companionReports, stuck, paidToday, errors, daily, crisis] = await Promise.all([
    openReportSummary(db),
    contentReportSummary(db),
    companionReportSummary(db),
    db.query<{ n: number }>(
      `select count(*)::int as n from episodes where status = 'generating' and created_at < now() - make_interval(mins => $1)`,
      [STUCK_AFTER_MINUTES],
    ),
    paidDatesToday(db),
    serverErrorSummary(db),
    // The daily job's parts in the last day: what each cost this instance (lib/job-meter.ts, after the 2026-11-11 504s).
    latestJobRuns(db, "daily").catch(() => []),
    referralsRecently(db).catch(() => null),
  ]);
  return json({
    ok: true,
    reports,
    content_reports: takedowns,
    companion_reports: companionReports,
    stuck_generating: stuck.rows[0]?.n ?? 0,
    paid_dates: { today: paidToday, cap: paidDatesPerDay() },
    errors,
    // This instance's memory: a slow climb toward heap_limit_mb shows here before it becomes an outage.
    process: processMemory(),
    daily_job: daily,
    crisis_referrals_30d: crisis,
  });
}, { keep5xx: true });
