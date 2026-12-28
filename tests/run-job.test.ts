// The off-server runner of the daily job (scripts/jobs/run-job.ts, the daily-job workflow): what it runs, how it reads an
// answer as .do/app.yaml's call() does, and how it takes the show's settings from the one SHOW_JOB_ENV secret.
import { readFileSync } from "node:fs";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { setConversationEnabledForTests } from "@/lib/conversation";
import { judge, loadJobEnv, parseJob, runJob, stopped } from "@/scripts/jobs/run-job";
import { setupEpisode, startTestDb } from "./helpers";

/** What the arcs' step meets, when a test wants it to fail: an error that quotes a row, as the database's do. */
const broken = vi.hoisted(() => ({ arcs: "" }));

vi.mock("@/lib/arcs", async (original) => {
  const real = await original<typeof import("@/lib/arcs")>();

  return { ...real, resolveExpiredArcs: async (...args: Parameters<typeof real.resolveExpiredArcs>) => (broken.arcs ? Promise.reject(new Error(broken.arcs)) : real.resolveExpiredArcs(...args)) };
});

describe("the daily job's runner", () => {
  it("runs the daily job only, whole or one part", () => {
    expect(parseJob("daily")?.query.get("part")).toBeNull();
    expect(parseJob("daily?part=upkeep")?.query.get("part")).toBe("upkeep");
    expect(parseJob("lobby")).toBeNull();
    expect(parseJob("")).toBeNull();
  });

  it("judges an answer as the scheduled job does: ok:true or failed, and the steps carried on past", () => {
    expect(judge('\n\n{"ok":true,"failed_steps":[]}')).toMatchObject({ ok: true, failedSteps: [] });
    expect(judge('{"ok":true,"failed_steps":["digests"]}')).toMatchObject({ ok: true, failedSteps: ["digests"] });
    expect(judge('{"error":"internal_error"}').ok).toBe(false);
    expect(judge("<html>504</html>").ok).toBe(false);
  });

  it("loads SHOW_JOB_ENV's settings and keys, keys last, and hands back the keys for the log's masks", () => {
    const env: Record<string, string | undefined> = {};
    const secrets = loadJobEnv(JSON.stringify({ env: { DEPLOY_ENV: "production", LLM_MODEL: "plain" }, secret: { DATABASE_URL: "postgres://x", LLM_MODEL: "kept" } }), env);
    expect(env).toEqual({ DEPLOY_ENV: "production", DATABASE_URL: "postgres://x", LLM_MODEL: "kept" });
    expect(secrets).toEqual(["postgres://x", "kept"]);
    expect(loadJobEnv(undefined, env)).toEqual([]);
    expect(() => loadJobEnv('{"secret":{"lower":"x"}}', {})).toThrow(/bad entry/);
    expect(() => loadJobEnv('{"secret":{"A":1}}', {})).toThrow(/bad entry/);
  });

  it("is never run by a pull request: the workflow runs on its schedule and by hand only, so forks never see the secret", () => {
    const wf = readFileSync(".github/workflows/daily-job.yml", "utf8");
    const on = wf.slice(wf.indexOf("\non:"), wf.indexOf("\npermissions:"));
    expect(on).toMatch(/schedule:/);
    expect(on).toMatch(/workflow_dispatch:/);
    expect(on).not.toMatch(/pull_request|push:/);
    expect(wf).toMatch(/SHOW_JOB_ENV: \$\{\{ secrets\.SHOW_JOB_ENV \}\}/);
  });
});

describe("the log GitHub keeps of a run, which anybody can read", () => {
  let t: Awaited<ReturnType<typeof startTestDb>>;
  let printed: string[] = [];
  const keep = (...said: unknown[]) => void printed.push(said.map(String).join(" ").trimEnd());

  beforeAll(async () => {
    t = await startTestDb();
  });
  afterAll(async () => {
    await t.close();
  });
  beforeEach(async () => {
    await t.reset();
    vi.stubEnv("DATABASE_URL", "postgres://the-test-database");
    vi.stubEnv("SHOW_JOB_ENV", "");
    vi.stubEnv("CRON_SECRET", "");
    vi.stubEnv("JOB_RUNNER", "github-actions");
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    setConversationEnabledForTests(false);
    broken.arcs = "";
  });

  /** What a run prints, by the console or past it. */
  async function printing(run: () => Promise<number>): Promise<{ code: number; log: string }> {
    printed = [];

    for (const level of ["log", "info", "warn", "error", "debug"] as const) vi.spyOn(console, level).mockImplementation(keep);
    vi.spyOn(process.stdout, "write").mockImplementation((said) => (keep(said), true));

    return { code: await run(), log: printed.join("\n") };
  }

  /** A date still to be written and one that has no lines, as the job finds them, and what gives either away. */
  async function waiting(): Promise<string[]> {
    const [written, queued] = [await setupEpisode(), await setupEpisode()];
    await t.db.query(`update episodes set status = 'generating', revealed_at = null where id = $1`, [queued.episode.id]);
    await t.db.query(`update generation_jobs set status = 'queued', attempts = 0, leased_until = null where episode_id = $1`, [queued.episode.id]);
    // From here on dates have lines, so the one written without them is one to fill.
    setConversationEnabledForTests(true);

    return [written, queued].flatMap((d) => [d.episode.id, d.character.id, d.character.name]);
  }

  it("says whether a part went well, which steps failed and how many there were, and names no date and nobody", async () => {
    vi.stubEnv("GITHUB_ACTIONS", "true");
    const tells = await waiting();
    broken.arcs = `insert violates a key: (character_id)=(${tells[1]})`;
    const { code, log } = await printing(() => runJob("daily?part=show"));

    expect(code).toBe(0);
    const [answer, ...rest] = log.split("\n");
    expect(rest).toEqual([`FAILED steps: runner daily?part=show&runner=github-actions "arcs"`]);
    expect(answer).toMatch(/^runner daily\?part=show&runner=github-actions: \{"ok":true,"counts":\{("[a-z0-9_.]+":-?[\d.]+,?)+\}\}$/);
    // Both dates were met: one filled or not, one written or not.
    expect(answer).toMatch(/"backfill\.failed":1,/);
    expect(answer).toMatch(/"jobs_ran":1,/);

    for (const word of tells) expect(log).not.toContain(word);
    // Why it failed is kept where only we read.
    const { rows } = await t.db.query<{ reason: string }>(`select props->>'reason' as reason from ops_log where event = 'daily_part' and props->>'state' = 'done'`);
    expect(rows).toEqual([{ reason: `arcs: Error: ${broken.arcs}` }]);
  });

  it("is the whole answer anywhere else, with the lines the job's own code logs", async () => {
    vi.stubEnv("GITHUB_ACTIONS", "");
    const [written] = await waiting();
    const { log } = await printing(() => runJob("daily?part=show"));

    expect(log).toContain(`"failed":["${written}"]`);
    expect(log).toContain(`"event":"conversation_failed","episode_id":"${written}"`);
  });

  it("gives an error's kind and never its words, which are kept with the servers' errors", async () => {
    vi.stubEnv("GITHUB_ACTIONS", "true");
    const quoted = Object.assign(new Error("a row went missing: (id)=(house-nell)"), { code: "23503" });
    expect(await printing(() => stopped(quoted))).toEqual({ code: 1, log: "FAILED: runner Error 23503" });
    expect((await t.db.query(`select message from server_errors`)).rows).toEqual([{ message: "a row went missing: (id)=(house-nell)" }]);

    // Nor what it couldn't read of its settings, which can be a key.
    vi.stubEnv("SHOW_JOB_ENV", "a-key-of-ours{");
    const { code, log } = await printing(() => runJob("daily?part=show"));
    expect(code).toBe(1);
    expect(log).toMatch(/^FAILED: runner: SHOW_JOB_ENV isn't what .+ writes: nothing ran\.$/);
  });
});
