// The AI dating show landing's numbers (lib/date-numbers.ts): public, aired dates only, sums only.
import { afterAll, beforeAll, expect, it } from "vitest";
import { dateNumbers, pct, readDateNumbers } from "@/lib/date-numbers";
import { forPeopleText } from "@/lib/agents";
import { isUngatedPath } from "@/proxy";
import { startTestDb } from "./helpers";

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close?.();
});

it("counts only public, aired dates, by what happened on them", async () => {
  const { db } = t;
  const { rows: cast } = await db.query<{ id: string }>("select id from characters order by id limit 3");
  const sides = (want: [string | null, string | null], deal: string | null, another: boolean) =>
    JSON.stringify(want.map((w, i) => ({ want_met: w, dealbreaker_hit: i ? null : deal, wants_another: i === 0 && another })));
  const add = (id: string, ending: string, s: string, o: { visibility?: string; aired?: boolean; varies?: string; after?: string } = {}) =>
    db.query(
      `insert into episodes (id, creator_id, character_a, character_b, setting, goals, scenes, twist, finale, ending, sides, visibility, revealed_at, varies_episode_id, followup_of)
       values ($1, 'u', $2, $3, 's', '[]', '[]', 't', 'f', $4, $5::jsonb, $6, case when $7::boolean then now() end, $8, $9)`,
      [id, cast[0].id, cast[1].id, ending, s, o.visibility ?? "public", o.aired ?? true, o.varies ?? null, o.after ?? null],
    );
  const before = await readDateNumbers(db);
  expect(before.all.n).toBe(0);
  await add("dn1", "second_date", sides(["a", "b"], null, true));
  await add("dn2", "disaster", sides([null, null], "smoke", true));
  await add("dn3", "friends", sides(["a", null], null, false), { after: "dn1" });
  await add("dn4", "disaster", sides([null, null], "smoke", true), { visibility: "private" });
  await add("dn5", "disaster", sides([null, null], "smoke", true), { aired: false });
  await add("dn6", "disaster", sides([null, null], "smoke", true), { varies: "dn1" });
  const n = await readDateNumbers(db);
  expect(n.all).toEqual({ n: 3, second_date: 1, friends: 1, disaster: 1 });
  expect(n.wants_both).toMatchObject({ n: 1, second_date: 1 });
  expect(n.wants_neither).toMatchObject({ n: 1, disaster: 1 });
  expect(n.dealbreaker).toMatchObject({ n: 1, disaster: 1 });
  expect(n.no_dealbreaker.n).toBe(2);
  expect(n.again).toMatchObject({ n: 1, friends: 1 });
  expect(n.disasters_wanted).toBe(1);
  expect(n.characters).toBe(2);
  // Too few to say anything without telling how a date ended.
  expect(await dateNumbers(db)).toBeNull();
});

it("rounds, opens without the gate and is in llms.txt", () => {
  expect([pct(1, 3), pct(0, 0)]).toEqual([33, 0]);
  expect(isUngatedPath("/ai-dating-show")).toBe(true);
  expect(isUngatedPath("/ai-dating-show/numbers")).toBe(true);
  expect(forPeopleText((p) => p)).toContain("(/ai-dating-show/numbers)");
});
