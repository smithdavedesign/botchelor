// 2026-11-28 audit: the scheduled job routes caught each step's error and still answered ok: true, so a step failing
// every day looked exactly like one that worked. Now each such catch goes through lib/job-meter.ts jobFailures: the
// same fallback, a `[soft] <job>: <step>: <error>` line, and the step named in the answer's failed_steps (still ok: true,
// so the scheduled job doesn't start failing on an old flaky step). The daily job's job_runs report marks it failed: true.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as afterDarkDaily } from "@/app/api/jobs/after-dark-daily/route";
import { GET as dailyJob } from "@/app/api/jobs/daily/route";
import { GET as lobbyJob } from "@/app/api/jobs/lobby/route";
import { jobFailures, startJobMeter } from "@/lib/job-meter";
import { setModelForTests } from "@/lib/model";
import { BASE_URL, startTestDb } from "./helpers";

// One step of each route throws; the rest of the After Dark job is stubbed so nothing reaches a model or a checker.
vi.mock("@/lib/limits", async (orig) => ({
  ...(await orig<typeof import("@/lib/limits")>()),
  pruneRateHits: async () => {
    throw new Error("rate_hits is gone");
  },
}));
vi.mock("@/lib/air", async (orig) => ({
  ...(await orig<typeof import("@/lib/air")>()),
  airDueDates: async () => {
    throw new Error("air broke");
  },
}));
// Steps a test breaks on purpose (reset before each): the lobby's refresh, the daily job's backfill, queued jobs and voices.
const broken = vi.hoisted(() => ({ lobby: false, backfill: false, jobs: false, voices: false }));
vi.mock("@/lib/watch", async (orig) => ({
  ...(await orig<typeof import("@/lib/watch")>()),
  refreshLobby: async () => {
    if (broken.lobby) throw new Error("lobby broke");
    return { created: null, reason: "test" };
  },
}));
vi.mock("@/lib/backfill", async (orig) => {
  const real = await orig<typeof import("@/lib/backfill")>();
  return {
    ...real,
    backfillTranscripts: async (...args: Parameters<typeof real.backfillTranscripts>) => {
      if (broken.backfill) throw new Error("backfill broke");
      return real.backfillTranscripts(...args);
    },
  };
});
vi.mock("@/lib/jobs", async (orig) => {
  const real = await orig<typeof import("@/lib/jobs")>();
  return {
    ...real,
    runQueuedJobs: async (...args: Parameters<typeof real.runQueuedJobs>) => {
      if (broken.jobs) throw new Error("queue broke");
      return real.runQueuedJobs(...args);
    },
  };
});
vi.mock("@/lib/companion-voice", async (orig) => {
  const real = await orig<typeof import("@/lib/companion-voice")>();
  return {
    ...real,
    deleteUnusedVoices: async (...args: Parameters<typeof real.deleteUnusedVoices>) => {
      if (broken.voices) throw new Error("voices broke");
      return real.deleteUnusedVoices(...args);
    },
  };
});
vi.mock("@/lib/adult/overnight", async (orig) => ({
  ...(await orig<typeof import("@/lib/adult/overnight")>()),
  tellShowNightsOver: async () => {
    throw new Error("overnight broke");
  },
}));
vi.mock("@/lib/season-gen", async (orig) => ({ ...(await orig<typeof import("@/lib/season-gen")>()), ensureCastBaselines: async () => ({ made: 0, errors: [] }) }));
vi.mock("@/lib/adult/agent-cast", async (orig) => ({
  ...(await orig<typeof import("@/lib/adult/agent-cast")>()),
  checkSheets: async () => ({ checked: 0, passed: 0, failed: 0 }),
  checkPortraits: async () => ({ checked: 0, opened: 0, failed: 0, stopped: null }),
}));
vi.mock("@/lib/adult/step-in-notes-pass", async (orig) => ({ ...(await orig<typeof import("@/lib/adult/step-in-notes-pass")>()), writeDueNotes: async () => null }));

const secret = ["cron", "test", "secret", "0123456789"].join("-");
const authed = (path: string) => new Request(`${BASE_URL}${path}`, { headers: { authorization: `Bearer ${secret}` } });

let t: Awaited<ReturnType<typeof startTestDb>>;
let logged: string[] = [];
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
  Object.assign(broken, { lobby: false, backfill: false, jobs: false, voices: false });
  vi.stubEnv("CRON_SECRET", secret);
  // No model reaches the network: anything that asks one fails, and is carried on past like any other failed step.
  setModelForTests({
    async complete() {
      throw new Error("no model in this test");
    },
  });
  logged = [];
  vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
    logged.push(args.map(String).join(" "));
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  setModelForTests(null);
});

describe("jobFailures", () => {
  it("returns the fallback, names the step once, and logs the job, the step and the error's message only", async () => {
    const f = jobFailures("daily");
    expect(await Promise.reject(new Error("boom")).catch(f.soft("retention"))).toBeUndefined();
    expect(await Promise.reject(new Error("again")).catch(f.soft("retention", 0))).toBe(0);
    expect(await Promise.resolve(7).catch(f.soft("digests", 0))).toBe(7);
    expect(f.failed()).toEqual(["retention"]);
    expect(logged).toEqual(["[soft] daily: retention: Error: boom", "[soft] daily: retention: Error: again"]);
  });

  it("the meter marks a step that went through it failed: true, and leaves the others as they were", async () => {
    const meter = startJobMeter("daily");
    await meter.step("ok", async () => 1);
    await meter.step("broke", () => Promise.reject(new Error("x")).catch(meter.soft("broke", null)));
    const report = meter.finish();
    expect(report.steps.map((s) => [s.step, s.failed])).toEqual([
      ["ok", undefined],
      ["broke", true],
    ]);
    expect(report.steps[0]).not.toHaveProperty("failed");
    expect(meter.failedSteps()).toEqual(["broke"]);
  });
});

describe("the scheduled routes name the steps that failed, and still answer ok: true", () => {
  it("After Dark's daily job", async () => {
    const body = await (await afterDarkDaily(authed("/api/jobs/after-dark-daily"))).json();
    expect(body.ok).toBe(true);
    expect(body.failed_steps).toEqual(["overnights_told"]);
    expect(body.overnights_told).toBe(0); // the same fallback as before
    expect(body.agent_cast_sheets).toEqual({ checked: 0, passed: 0, failed: 0 });
    expect(logged).toContain("[soft] after-dark-daily: overnights_told: Error: overnight broke");
  });

  it("the daily job's upkeep part, and its job_runs report", async () => {
    const body = await (await dailyJob(authed("/api/jobs/daily?backfill=0&part=upkeep"))).json();
    expect(body.ok).toBe(true);
    expect(body.failed_steps).toEqual(["rate_hits"]);
    // The steps after it still ran.
    expect(body.load.steps.map((s: { step: string }) => s.step)).toContain("metrics_digest");
    expect(body.load.steps.find((s: { step: string }) => s.step === "rate_hits")).toMatchObject({ failed: true });
    const kept = (await t.db.query<{ report: { steps: { step: string; failed?: boolean }[] } }>(`select report from job_runs where job = 'daily' and part = 'upkeep'`)).rows;
    expect(kept).toHaveLength(1);
    expect(kept[0].report.steps.filter((s) => s.failed).map((s) => s.step)).toEqual(["rate_hits"]);
    expect(logged).toContain("[soft] daily: rate_hits: Error: rate_hits is gone");
  });

  it("the daily job's voices step, which used to log its error and report nothing", async () => {
    broken.voices = true;
    const body = await (await dailyJob(authed("/api/jobs/daily?backfill=0&part=upkeep"))).json();
    expect(body.ok).toBe(true);
    expect(body.failed_steps).toEqual(["rate_hits", "voices"]);
    expect(body.load.steps.find((s: { step: string }) => s.step === "voices")).toMatchObject({ failed: true });
    expect(body.load.steps.map((s: { step: string }) => s.step)).toContain("metrics_digest");
    expect(logged).toContain("[soft] daily: voices: Error: voices broke");
  });

  it("the daily job's backfill and queued jobs, which used to end the show part", async () => {
    broken.backfill = true;
    broken.jobs = true;
    const body = await (await dailyJob(authed("/api/jobs/daily?backfill=0&part=show"))).json();
    expect(body.ok).toBe(true);
    expect(body.failed_steps).toEqual(expect.arrayContaining(["backfill", "queued_jobs"]));
    expect(body.backfill).toEqual({ filled: [], failed: [] });
    expect(body.jobs_ran).toBe(0);
    // The steps after them still ran.
    expect(body.load.steps.map((s: { step: string }) => s.step)).toEqual(expect.arrayContaining(["arcs", "bench_scorecards"]));
    expect(logged).toContain("[soft] daily: backfill: Error: backfill broke");
    expect(logged).toContain("[soft] daily: queued_jobs: Error: queue broke");
  });

  it("the hourly lobby pass's refresh, which used to fail the whole pass", async () => {
    broken.lobby = true;
    const body = await (await lobbyJob(authed("/api/jobs/lobby"))).json();
    expect(body.ok).toBe(true);
    expect(body.failed_steps).toContain("lobby");
    expect(body).toMatchObject({ created: null, reason: "error" });
    expect(logged).toContain("[soft] lobby: lobby: Error: lobby broke");
  });

  it("the hourly lobby pass", async () => {
    const body = await (await lobbyJob(authed("/api/jobs/lobby"))).json();
    expect(body.ok).toBe(true);
    expect(body.failed_steps).toContain("aired");
    expect(body.aired).toBe(0); // [] as before, counted
    expect(logged).toContain("[soft] lobby: aired: Error: air broke");
    // Kept in job_runs as not ok (airing failed), with the steps that failed: the heartbeat doesn't count it as good.
    const kept = (await t.db.query<{ report: { ok: boolean; failed_steps: string[]; steps: { step: string; ms: number; failed?: true }[] } }>(`select report from job_runs where job = 'lobby' order by at desc limit 1`)).rows;
    expect(kept[0].report.ok).toBe(false);
    expect(kept[0].report.failed_steps).toEqual(body.failed_steps);
    // Each step is timed, as the daily job's are, so a slow pass says which step it was (2026-11-29: 15 s became 100 s
    // with no deploy between, and nothing said where); the one that failed is marked.
    const steps = kept[0].report.steps;
    expect(steps.map((s) => s.step)).toEqual(expect.arrayContaining(["aired", "premiere", "sets_drawn", "producer", "house_scene", "lobby", "stuck_generations", "cast_opened"]));
    expect(steps.find((s) => s.step === "aired")).toMatchObject({ failed: true });
    expect(steps.find((s) => s.step === "lobby")?.failed).toBeUndefined();
    for (const s of steps) expect(s.ms).toBeGreaterThanOrEqual(0);
  });
});
