// The off-server runner of the daily job (scripts/jobs/run-job.ts, the daily-job workflow): what it runs, how it reads an
// answer as .do/app.yaml's call() does, and how it takes the show's settings from the one SHOW_JOB_ENV secret.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { judge, loadJobEnv, parseJob } from "@/scripts/jobs/run-job";

describe("the daily job's runner", () => {
  it("runs the daily job only, whole or one part", () => {
    expect(parseJob("daily")?.query.get("part")).toBeNull();
    expect(parseJob("daily?part=upkeep")?.query.get("part")).toBe("upkeep");
    expect(parseJob("lobby")).toBeNull();
    expect(parseJob("")).toBeNull();
  });

  it("judges an answer as the scheduled job does: ok:true or failed, and the steps carried on past", () => {
    expect(judge('\n\n{"ok":true,"failed_steps":[]}')).toEqual({ ok: true, failedSteps: [] });
    expect(judge('{"ok":true,"failed_steps":["digests"]}')).toEqual({ ok: true, failedSteps: ["digests"] });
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
