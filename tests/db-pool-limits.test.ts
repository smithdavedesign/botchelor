// Every pooled connection ends a runaway statement and an abandoned transaction (2026-11-29): neither had a limit, so a
// stuck query held one of the pool's ten connections for good.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { poolLimitsSql } from "@/lib/db";
import { startTestDb } from "./helpers";

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});

describe("poolLimitsSql", () => {
  it("is two minutes by default, follows DB_STATEMENT_TIMEOUT_MS, 0 turns it off, and a typo keeps the default", () => {
    expect(poolLimitsSql({})).toBe("set statement_timeout = 120000; set idle_in_transaction_session_timeout = 120000");
    expect(poolLimitsSql({ DB_STATEMENT_TIMEOUT_MS: "30000" })).toBe("set statement_timeout = 30000; set idle_in_transaction_session_timeout = 60000");
    expect(poolLimitsSql({ DB_STATEMENT_TIMEOUT_MS: "0" })).toBeNull();
    expect(poolLimitsSql({ DB_STATEMENT_TIMEOUT_MS: "nonsense" })).toBe(poolLimitsSql({}));
  });

  it("is SQL Postgres takes", async () => {
    await t.db.exec(poolLimitsSql({})!);
    expect((await t.db.query<{ statement_timeout: string }>("show statement_timeout")).rows[0].statement_timeout).toBe("2min");
    await t.db.exec("reset statement_timeout; reset idle_in_transaction_session_timeout");
  });
});
