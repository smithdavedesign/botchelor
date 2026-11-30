// Every pooled connection ends a runaway statement and an abandoned transaction (2026-11-29): neither had a limit, so a
// stuck query held one of the pool's ten connections for good.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createPool, IDLE_CLOSE_MS, pgPoolDb, poolLimitsSql } from "@/lib/db";
import { withDbLabel } from "@/lib/db-watch";
import { fakeClient, poolOf } from "./fake-pool";
import { startTestDb } from "./helpers";

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

// No connection is opened until a query runs, so a placeholder URL is fine for the pool itself.
const NOWHERE = "postgres://user@127.0.0.1:1/none";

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

describe("createPool", () => {
  it("sets the limits on every new connection", async () => {
    const pool = await createPool(NOWHERE);
    expect(pool.listenerCount("connect")).toBe(1);
    const client = fakeClient(async () => ({ rows: [] }));
    pool.emit("connect", client);
    expect(client.query).toHaveBeenCalledWith(poolLimitsSql({}));
    await pool.end();
  });

  it("sets none when DB_STATEMENT_TIMEOUT_MS is 0", async () => {
    vi.stubEnv("DB_STATEMENT_TIMEOUT_MS", "0");
    const pool = await createPool(NOWHERE);
    expect(pool.listenerCount("connect")).toBe(0);
    await pool.end();
  });

  it("keeps an idle connection a minute, not pg's 10 s", async () => {
    const pool = await createPool(NOWHERE);
    expect(IDLE_CLOSE_MS).toBe(60_000);
    expect(pool.options.idleTimeoutMillis).toBe(60_000);
    await pool.end();
  });
});

describe("a query the limits end", () => {
  const sql = `select id, name from characters where owner_id = $1 and bio like '%secret words%' order by created_at desc ${"and true ".repeat(20)}`;

  it("is logged with its route and the start of its text, never its parameters", async () => {
    const lines: string[] = [];
    const killed = Object.assign(new Error("canceling statement due to statement timeout"), { code: "57014" });
    const db = pgPoolDb(
      poolOf(
        fakeClient(async () => {
          throw killed;
        }),
      ).pool,
      { log: (line) => lines.push(line), later: () => {} },
    );
    await expect(withDbLabel("GET /characters", () => db.query(sql, ["person-uid-123"]))).rejects.toBe(killed);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^\[db\] GET \/characters statement timeout after \d+(\.\d)? s: select id, name from characters where owner_id = \$1/);
    expect(lines[0]).not.toContain("person-uid-123");
    expect(lines[0]).not.toContain("secret words");
    expect(lines[0].split(": ").slice(1).join(": ").length).toBeLessThanOrEqual(120);
  });

  it("an idle-in-transaction timeout too, and one on a connection back in the pool names its last query", async () => {
    const lines: string[] = [];
    const ended = Object.assign(new Error("terminating connection due to idle-in-transaction timeout"), { code: "25P03" });
    const client = fakeClient(async () => {
      throw ended;
    });
    const db = pgPoolDb(poolOf(client).pool, { log: (line) => lines.push(line), later: () => {} });
    await expect(withDbLabel("daily", () => db.exec("begin; update characters set bio = 'x'"))).rejects.toBe(ended);
    expect(lines[0]).toMatch(/^\[db\] daily idle-in-transaction timeout after \d+(\.\d)? s: begin; update characters set bio = '…'$/);

    const pool = await createPool(NOWHERE);
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    pool.emit("error", ended, client);
    expect(logged).toHaveBeenCalledWith(expect.stringMatching(/^\[db\] idle-in-transaction timeout closed a connection last used by daily: begin; update characters/));
    await pool.end();
  });
});
