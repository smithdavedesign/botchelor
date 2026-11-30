// The public job heartbeat (2026-11-29): minutes since the hourly lobby and the daily job last finished well, for the
// Worker that alerts from off the Mac. A failed run doesn't count; nothing else is said.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { GET as health } from "@/app/api/health/route";
import { jobHeartbeat } from "@/lib/job-meter";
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

const run = (job: string, minutesAgo: number, ok?: boolean) =>
  t.db.query(`insert into job_runs (job, part, ms, report, at) values ($1, 'p', 1, $2::jsonb, now() - make_interval(mins => $3))`, [
    job,
    JSON.stringify(ok === undefined ? { steps: [] } : { steps: [], ok }),
    minutesAgo,
  ]);

describe("the job heartbeat", () => {
  it("says how long ago each job last finished well, and nothing when it never has", async () => {
    expect(await jobHeartbeat(t.db)).toEqual({ lobby_min: null, daily_min: null });
    await run("lobby", 50, true);
    await run("lobby", 10, false); // a pass that threw doesn't count
    await run("daily", 600); // kept before runs said ok: counted
    const beat = await jobHeartbeat(t.db);
    expect(beat.lobby_min).toBeGreaterThanOrEqual(49);
    expect(beat.lobby_min).toBeLessThanOrEqual(51);
    expect(beat.daily_min).toBeGreaterThanOrEqual(599);
  });

  it("is open at /api/health?jobs=1 without the secret, and says only the ages", async () => {
    await run("lobby", 5, true);
    const res = await health(new Request(`${BASE_URL}/api/health?jobs=1`));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(Object.keys(body).sort()).toEqual(["daily_min", "lobby_min", "ok"]);
    expect(body.daily_min).toBeNull();
  });
});
