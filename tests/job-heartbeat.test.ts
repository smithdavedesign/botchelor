// The public job heartbeat (2026-11-29): minutes since the hourly lobby and the daily job last finished well, for the
// Worker that alerts from off the Mac. A failed run doesn't count; nothing else is said.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { GET as health } from "@/app/api/health/route";
import { jobHeartbeat, lobbyPassOk } from "@/lib/job-meter";
import { forgetJobHeartbeatForTests } from "@/lib/public-health";
import { BASE_URL, startTestDb } from "./helpers";

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
  await t.db.query(`delete from job_runs`);
  forgetJobHeartbeatForTests();
});

const run = (job: string, minutesAgo: number, ok?: boolean, part = "p", extra: Record<string, unknown> = {}) =>
  t.db.query(`insert into job_runs (job, part, ms, report, at) values ($1, $2, 1, $3::jsonb, now() - make_interval(mins => $4))`, [
    job,
    part,
    JSON.stringify(ok === undefined ? { steps: [], ...extra } : { steps: [], ok, ...extra }),
    minutesAgo,
  ]);
const near = (got: number | null, want: number) => {
  expect(got).not.toBeNull();
  expect(Math.abs((got as number) - want)).toBeLessThanOrEqual(1);
};

describe("the job heartbeat", () => {
  it("says how long ago each job last finished well, and nothing when it never has", async () => {
    expect(await jobHeartbeat(t.db)).toEqual({ lobby_min: null, daily_min: null, lobby_failed: [], daily_failed: [] });
    await run("lobby", 50, true);
    await run("lobby", 10, false); // a pass that threw doesn't count
    await run("daily", 600, undefined, "all"); // kept before runs said ok, and a run of all four parts: counted
    const beat = await jobHeartbeat(t.db);
    near(beat.lobby_min, 50);
    near(beat.daily_min, 600);
  });

  it("gives the daily job the age of its part that last finished well longest ago", async () => {
    await run("daily", 60, true, "upkeep");
    await run("daily", 70, true, "people");
    await run("daily", 80, true, "growth");
    // The show part has failed since; only its run of three days ago was good.
    await run("daily", 60 * 72, true, "show");
    await run("daily", 65, false, "show");
    near((await jobHeartbeat(t.db)).daily_min, 60 * 72);
    // A part with no good run in two weeks: the daily job hasn't finished well.
    await t.db.query(`delete from job_runs where part = 'show'`);
    expect((await jobHeartbeat(t.db)).daily_min).toBeNull();
    // A run of all four counts for each.
    await run("daily", 90, true, "all");
    near((await jobHeartbeat(t.db)).daily_min, 90);
  });

  it("names the steps the latest runs carried on past", async () => {
    await run("lobby", 120, true, "pass", { failed_steps: ["portraits"] });
    await run("lobby", 60, false, "pass", { failed_steps: ["aired", "story_check"] });
    await run("daily", 90, true, "upkeep", { steps: [{ step: "rate_hits", failed: true }, { step: "voices" }] });
    await run("daily", 30 * 60, true, "show", { steps: [{ step: "backfill", failed: true }] }); // older than a day: left out
    const beat = await jobHeartbeat(t.db);
    expect(beat.lobby_failed).toEqual(["aired", "story_check"]);
    expect(beat.daily_failed).toEqual(["upkeep: rate_hits"]);
    near(beat.lobby_min, 120);
  });

  it("is open at /api/health?jobs=1 without the secret, and says only the ages", async () => {
    await run("lobby", 5, true);
    const res = await health(new Request(`${BASE_URL}/api/health?jobs=1`));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(Object.keys(body).sort()).toEqual(["daily_failed", "daily_min", "lobby_failed", "lobby_min", "ok"]);
    expect(body.daily_min).toBeNull();
    expect(body.lobby_failed).toEqual([]);
  });
});

describe("a lobby pass for the heartbeat", () => {
  it("is good with nothing failed or a couple of side steps failed, not when a core step or many failed", () => {
    expect(lobbyPassOk([])).toBe(true);
    expect(lobbyPassOk(["portraits", "story_check"])).toBe(true);
    expect(lobbyPassOk(["portraits", "story_check", "social"])).toBe(false);
    for (const core of ["aired", "premiere", "reveal", "producer", "lobby"]) expect(lobbyPassOk([core])).toBe(false);
  });
});
