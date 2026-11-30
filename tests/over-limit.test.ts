// overLimit counts a use before it judges it (2026-11-29): checked first and counted after, every request in flight at
// a cap passed it, so a burst got through the caps across everyone that bound a spend.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/lib/db";
import { overLimit } from "@/lib/limits";
import { startTestDb } from "./helpers";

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

const rows = async () => (await t.db.query<{ n: number }>(`select count(*)::int as n from rate_hits where bucket = 'b'`)).rows[0].n;

describe("overLimit", () => {
  it("lets the cap's worth through, refuses the next, and a refused use leaves nothing counted", async () => {
    const now = new Date("2026-11-29T12:00:00Z");
    for (let i = 0; i < 3; i++) expect(await overLimit(t.db, "b", "all", { perHour: 3, perDay: 10 }, now)).toBe(false);
    expect(await overLimit(t.db, "b", "all", { perHour: 3, perDay: 10 }, now)).toBe(true);
    expect(await rows()).toBe(3);
    // An hour on, the hour's room is back.
    expect(await overLimit(t.db, "b", "all", { perHour: 3, perDay: 10 }, new Date("2026-11-29T13:00:01Z"))).toBe(false);
  });

  it("counts a use another request committed between this one's insert and its count", async () => {
    // Two requests at the cap's last place: the other's use lands after this one's insert, before its count. Counted
    // first and inserted after, both passed; now this one sees the other and gives its place back.
    const now = new Date("2026-11-29T12:00:00Z");
    for (let i = 0; i < 2; i++) await overLimit(t.db, "b", "all", { perHour: 3, perDay: 10 }, now);
    let raced = false;
    const racing = {
      exec: (sql: string) => t.db.exec(sql),
      query: async (sql: string, params?: unknown[]) => {
        const res = await t.db.query(sql, params);
        if (!raced && sql.startsWith("insert into rate_hits")) {
          raced = true;
          await t.db.query(`insert into rate_hits (bucket, key, at) values ('b', 'all', $1)`, [now.toISOString()]);
        }
        return res;
      },
    } as unknown as Db;
    expect(await overLimit(racing, "b", "all", { perHour: 3, perDay: 10 }, now)).toBe(true);
    expect(await rows()).toBe(3);
  });
});
