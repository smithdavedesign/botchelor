// What everybody shares for the readers of a safety check (lib/shared-budget.ts): nobody can use up the rest of the site's,
// and the servers' log says when it's gone.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { requestAddress } from "@/lib/call-address";
import { handle, json } from "@/lib/http";
import { SHARED_NETWORK_FACTOR } from "@/lib/limits";
import { overSharedBudget } from "@/lib/shared-budget";
import { jsonRequest, startTestDb } from "./helpers";

const ALL = { perHour: 50, perDay: 200 };
const THEIRS = ALL.perHour / 10;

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

const ask = (person: string) => overSharedBudget(t.db, "read", person, ALL);
const shared = async () => (await t.db.query(`select 1 from rate_hits where bucket = 'read' and key = 'all'`)).rows.length;
/** How many of so many questions were let through. */
const through = async (n: number, person: (i: number) => string) => {
  let asked = 0;

  for (let i = 0; i < n; i++) if (!(await ask(person(i)))) asked++;

  return asked;
};

describe("a budget everybody shares", () => {
  it("stops one person at a tenth of it", async () => {
    expect(await through(THEIRS * 3, () => "me")).toBe(THEIRS);
    expect(await shared()).toBe(THEIRS);
    expect(await ask("somebody else")).toBe(false);
  });

  it("stops one address at a few people's worth, whoever it says it is", async () => {
    const theirs = THEIRS * SHARED_NETWORK_FACTOR;
    expect(await requestAddress.run("one address", () => through(theirs + 5, (i) => `person ${i}`))).toBe(theirs);
    expect(await requestAddress.run("another", () => ask("person 1000"))).toBe(false);
    expect(await shared()).toBe(theirs + 1);
  });

  it("says so in the servers' log when it's gone, once", async () => {
    await through(ALL.perHour, (i) => `person ${i % 20}`);
    expect((await t.db.query("select 1 from ops_log")).rows).toEqual([]);

    for (const person of ["a", "b", "c"]) expect(await ask(person)).toBe(true);
    expect((await t.db.query("select event, props from ops_log")).rows).toEqual([{ event: "budget_spent", props: { where: "read", reason: "50 an hour, 200 a day" } }]);
  });

  it("knows the address on every route", async () => {
    const seen: (string | null | undefined)[] = [];
    const route = handle(async () => (seen.push(requestAddress.getStore()), json({}, 200)));
    const from = (ip: string | null) => {
      const req = jsonRequest("/api/x", {});
      if (ip) req.headers.set("x-forwarded-for", ip);

      return route(req);
    };
    await from("203.0.113.1");
    await from("203.0.113.2");
    // The server's own call, on somebody's behalf (lib/http.ts internalRequest).
    await requestAddress.run("theirs", () => from(null));
    expect(seen[0]).toBeTruthy();
    expect(seen[1]).not.toBe(seen[0]);
    expect(seen[2]).toBe("theirs");
  });
});
