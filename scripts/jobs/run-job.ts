/**
 * Runs the show's daily job in this process instead of on the web server (docs/hosting.md, "The daily job off the web
 * server"). The GitHub Actions workflow .github/workflows/daily-job.yml builds this file into one script
 * (scripts/jobs/build.mjs) and runs it on GitHub's runner, so the job's minutes of model calls, prunes and emails no
 * longer share the show's single 1 vCPU instance with visitors.
 *
 * It calls the job's own route handler (app/api/jobs/daily/route.ts) with a made-up request, so the code that runs is
 * exactly what the scheduled job reaches over HTTP: the same parts, ops_log rows, job_runs meter and "ok": true.
 *
 *   node .jobs/run-job.mjs daily                 the day's four parts, each unless it's done or running already
 *   node .jobs/run-job.mjs "daily?part=upkeep"   one part, as a manual run
 *
 * Before the parts it claims the day's run (lib/daily-parts.ts claimDailyRun), so the scheduled job's 16:20 part calls
 * on the show answer "skipped". It exits 1 when a part's answer lacks "ok":true, as .do/app.yaml's call() fails the run,
 * and prints "FAILED steps: ..." for steps carried on past.
 *
 * GitHub shows this run's log to anybody, as the repo is public. So there it's only whether each part went well, which
 * steps failed, and counts: no line of the job's own code, whose ids and errors are for a server's log, is printed.
 *
 * Its environment is the show's own: SHOW_JOB_ENV, one JSON secret {"env": {...}, "secret": {...}} that
 * scripts/jobs/sync-actions-env.mjs writes from the live app's settings and the keychain. CRON_SECRET is made up per
 * run, since the request never leaves this process.
 */
import { randomBytes } from "node:crypto";

const say = (line: string): void => void process.stdout.write(`${line}\n`);

const logIsPublic = (): boolean => process.env.GITHUB_ACTIONS === "true";

/** Splits "daily?part=upkeep" into the job and its query; null for anything this runner doesn't run. */
export function parseJob(arg: string): { job: "daily"; query: URLSearchParams } | null {
  const [job, query = ""] = arg.split("?", 2);
  return job === "daily" ? { job, query: new URLSearchParams(query) } : null;
}

/** An answer's numbers, by where each is, and how many are in each of its lists. Never a word of it, which could be an id or a name. */
function countsOf(answer: unknown, at = ""): Record<string, number> {
  if (typeof answer === "number") return { [at]: answer };

  if (Array.isArray(answer)) return { [at]: answer.length };

  if (!answer || typeof answer !== "object") return {};
  const parts = Object.entries(answer).filter(([key]) => /^[a-z][a-z0-9_]*$/.test(key));

  return Object.assign({}, ...parts.map(([key, value]) => countsOf(value, at ? `${at}.${key}` : key)));
}

/** What the scheduled job's call() makes of an answer (.do/app.yaml): ok, and the steps carried on past. And its counts. */
export function judge(text: string): { ok: boolean; failedSteps: string[]; counts: Record<string, number> } {
  let body: unknown = null;
  try {
    body = JSON.parse(text);
  } catch {
    /* not JSON: not ok */
  }
  const b = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const failed = Array.isArray(b.failed_steps) ? b.failed_steps.filter((s): s is string => typeof s === "string") : [];
  return { ok: b.ok === true, failedSteps: failed, counts: countsOf(b) };
}

/**
 * SHOW_JOB_ENV's settings into process.env: "env" (plain settings) then "secret" (keys), each value a string. Returns
 * the secret values, for the log masks. Throws on a value that isn't JSON of that shape.
 */
export function loadJobEnv(raw: string | undefined, env: Record<string, string | undefined> = process.env): string[] {
  if (!raw?.trim()) return [];
  const parsed = JSON.parse(raw) as { env?: Record<string, unknown>; secret?: Record<string, unknown> };
  const secrets: string[] = [];
  for (const [group, values] of [["env", parsed.env], ["secret", parsed.secret]] as const) {
    if (values === undefined) continue;
    if (!values || typeof values !== "object") throw new Error(`SHOW_JOB_ENV.${group} is not an object`);
    for (const [k, v] of Object.entries(values)) {
      if (!/^[A-Z][A-Z0-9_]*$/.test(k) || typeof v !== "string") throw new Error(`SHOW_JOB_ENV.${group}: bad entry ${k.slice(0, 40)}`);
      env[k] = v;
      if (group === "secret") secrets.push(v);
    }
  }
  return secrets;
}

type Call = (query: string) => Promise<{ status: number; text: string }>;

/** One part through the route, printed and judged; true when it answered ok. */
async function callPart(call: Call, query: string): Promise<boolean> {
  const { status, text } = await call(query);
  const { ok, failedSteps, counts } = judge(text);
  say(logIsPublic() ? `runner daily?${query}: ${JSON.stringify({ ok, counts })}` : text);
  if (failedSteps.length) say(`FAILED steps: runner daily?${query} ${failedSteps.map((s) => JSON.stringify(s)).join(",")}`);
  if (!ok) say(`FAILED: runner daily?${query} (HTTP ${status})`);
  return ok;
}

/** The run `arg` asks for, as the process's exit code. */
export async function runJob(arg: string): Promise<number> {
  const parsed = parseJob(arg);
  if (!parsed) {
    say('usage: run-job.mjs daily | "daily?part=<upkeep|show|people|growth|resume>"');
    return 2;
  }
  if (logIsPublic()) for (const level of ["log", "info", "warn", "error", "debug"] as const) console[level] = () => {};
  let secrets: string[];
  try {
    secrets = loadJobEnv(process.env.SHOW_JOB_ENV);
  } catch {
    // The error quotes what it couldn't read, which can be a key.
    say("FAILED: runner: SHOW_JOB_ENV isn't what scripts/jobs/sync-actions-env.mjs writes: nothing ran.");
    return 1;
  }
  delete process.env.SHOW_JOB_ENV;
  // GitHub hides a secret's whole value in the log, not the values inside it: mask each one.
  if (logIsPublic()) for (const v of secrets) if (v.length >= 6) for (const line of v.split("\n")) if (line.trim()) say(`::add-mask::${line.trim()}`);
  if (!process.env.DATABASE_URL) {
    say("FAILED: runner: DATABASE_URL is not set (SHOW_JOB_ENV missing?): nothing ran.");
    return 1;
  }
  process.env.JOB_RUNNER ||= "local-runner";
  // The request never leaves this process, so its secret is this run's own.
  const secret = randomBytes(24).toString("hex");
  process.env.CRON_SECRET = secret;
  const site = (process.env.SITE_URL || "https://botchelor.com").replace(/\/$/, "");
  const runner = process.env.JOB_RUNNER;

  const [{ GET }, { getDb }, parts] = await Promise.all([import("@/app/api/jobs/daily/route"), import("@/lib/db"), import("@/lib/daily-parts")]);
  const call: Call = async (query) => {
    const res = await GET(new Request(`${site}/api/jobs/daily?${query}`, { headers: { authorization: `Bearer ${secret}`, "user-agent": `botchelor-cron/1.0 (${runner})` } }));
    return { status: res.status, text: (await res.text()).trim() };
  };

  const one = parsed.query.get("part");
  if (one) {
    parsed.query.set("runner", runner);
    return (await callPart(call, parsed.query.toString())) ? 0 : 1;
  }

  const db = await getDb();
  if (!(await parts.claimDailyRun(db))) say("runner: the claim wasn't kept; the 16:20 calls on the show may run parts too");
  let failed = 0;
  for (const part of parts.DAILY_PARTS) {
    // Done already today (an earlier run), or running on the show right now (the 16:20 call got there first): leave it.
    const status = (await parts.dailyStatus(db)).parts.find((p) => p.part === part);
    const running = status?.state === "started" && status.at !== null && Date.now() - Date.parse(status.at) < parts.STILL_RUNNING_MS;
    if (status?.state === "done" || running) {
      say(JSON.stringify({ part, skipped: status?.state === "done" ? "done" : "running" }));
      continue;
    }
    if (!(await callPart(call, new URLSearchParams({ part, runner }).toString()))) failed++;
  }
  return failed ? 1 : 0;
}

/**
 * What stopped the run, printed: on GitHub its kind alone ("error 42P01"), since a message can quote a row. The message is
 * kept with the servers' errors (lib/errors.ts), unless the database is what failed.
 */
export async function stopped(err: unknown): Promise<number> {
  const { name, message, code } = (err instanceof Error ? err : new Error(String(err))) as Error & { code?: unknown };
  await (await import("@/lib/errors")).recordServerError("job", "scripts/jobs/run-job", message);
  say(`FAILED: runner ${logIsPublic() ? [name, code].filter((s) => typeof s === "string").join(" ") : message}`);
  return 1;
}

// Run as the built script (the workflow sets BZ_RUN_JOB=1), never when a test imports this file.
if (process.env.BZ_RUN_JOB === "1") {
  // The database pool and the meters keep timers alive: leave once the answers are out.
  const leave = (code: number) => process.exit(code);
  const fail = (err: unknown) => void stopped(err).then(leave);
  // Left to Node, an error nobody caught is printed whole.
  process.on("uncaughtException", fail);
  process.on("unhandledRejection", fail);
  runJob(process.argv[2] ?? "").then(leave, fail);
}
