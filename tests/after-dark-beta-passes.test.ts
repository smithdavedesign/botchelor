/** Admin: who got a beta pass and whether they used it (lib/adult/beta-passes.ts). Counts and dates only. */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { betaPasses, usedAtAll } from "@/lib/adult/beta-passes";
import { decideInvite, requestInvite } from "@/lib/adult/invites";
import { newUserCookie, startTestDb, userIdOf } from "./helpers";

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
});

const asked = async (email: string) => {
  const id = userIdOf(newUserCookie());
  await requestInvite(t.db, id, { email, note: null, country: "CA" });
  return id;
};

describe("beta passes", () => {
  it("lists approved people with their pass and what they used, and who's waiting", async () => {
    const now = new Date("2026-12-08T12:00:00Z");
    const used = await asked("used@example.com");
    const idle = await asked("idle@example.com");
    await asked("waiting@example.com");
    const declined = await asked("no@example.com");
    await decideInvite(t.db, used, "approved", {}, new Date("2026-12-01T00:00:00Z"));
    await decideInvite(t.db, idle, "approved", {}, new Date("2026-10-01T00:00:00Z"));
    await decideInvite(t.db, declined, "declined", {}, now);
    await t.db.query(
      `insert into adult_step_in_scenes (id, owner_id, character_id, place, last_at) values ('s1', $1, 'c1', 'bar', '2026-12-03T00:00:00Z'), ('s2', $1, 'c2', 'bar', '2026-12-05T00:00:00Z')`,
      [used],
    );
    await t.db.query(`insert into adult_usage (owner_id, month, step_in, pictures) values ($1, '2026-12', 12, 2)`, [used]);

    const { passes, pending } = await betaPasses(t.db, now);
    expect(passes.map((p) => p.email)).toEqual(["used@example.com", "idle@example.com"]);
    const [u, i] = passes;
    expect(u).toMatchObject({ open: true, step_ins: 2, last_step_in: "2026-12-05T00:00:00.000Z", step_in_replies: 12, pictures: 2, nights: 0 });
    expect(u!.approved).toBe("2026-12-01T00:00:00.000Z");
    expect(usedAtAll(u!)).toBe(true);
    // A pass approved in October has ended (30 days), and was never used.
    expect(i).toMatchObject({ open: false, step_ins: 0, scene_steps: 0 });
    expect(usedAtAll(i!)).toBe(false);
    expect(pending.map((r) => r.email)).toEqual(["waiting@example.com"]);
  });
});
