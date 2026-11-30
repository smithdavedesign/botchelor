// The caps that two requests at once could both slip past, run against a real Postgres with many connections firing
// together (tests-pg/vitest.config.mts; .github/workflows/pg-races.yml). On PGlite (one connection, every query in turn)
// these pass whether or not the code is safe; here a count-then-insert cap lets several extra through at once.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Pool } from "pg";
import { ensureSchema, pgPoolDb, type Db } from "@/lib/db";
import { takeTranslation } from "@/lib/language-check";
import { overLimit } from "@/lib/limits";
import { earningsOf, recordPayout } from "@/lib/money/earnings";
import { startTip } from "@/lib/money/tips";
import { grantOrder } from "@/lib/payments";

const URL = process.env.PG_RACE_URL;
// Locally the suite skips itself without a database; in CI (GitHub sets CI=true) a missing URL would turn every test
// into a skip and the job green, so it fails instead.
if (process.env.CI && !URL) throw new Error("PG_RACE_URL is unset: the race suite needs a Postgres (.github/workflows/pg-races.yml)");
/** How many requests land at once, each on a connection of its own. */
const PARALLEL = 16;
/** Rounds per race: one round can go the safe way by luck; a dozen in a row with a bug in the code don't. */
const ROUNDS = 12;

let pool: Pool;
let db: Db;
let round = 0;
/** A key no other round has used, so every round starts from nothing without wiping the database. */
const fresh = (prefix: string) => `${prefix}-${process.pid}-${Date.now()}-${round++}`;

/** `n` calls of `fn` started together, once every connection in the pool is open (so none waits on a connect). */
async function together<T>(n: number, fn: (i: number) => Promise<T>): Promise<T[]> {
  await Promise.all(Array.from({ length: n }, () => pool.query("select 1")));
  return Promise.all(Array.from({ length: n }, (_, i) => fn(i)));
}

describe.skipIf(!URL)("races on a real Postgres", () => {
  beforeAll(async () => {
    const { Pool } = await import("pg");
    pool = new Pool({ connectionString: URL, max: PARALLEL + 4 });
    db = pgPoolDb(pool, { log: () => {} });
    await ensureSchema(db);
  });
  afterAll(async () => {
    await pool?.end();
  });

  it("overLimit lets at most the limit through, and keeps a row only for each one it let through", async () => {
    const limit = 5;
    const limits = { perHour: limit, perDay: 1000 };
    for (let r = 0; r < ROUNDS; r++) {
      const key = fresh("over");
      const at = new Date();
      const refused = await together(PARALLEL, () => overLimit(db, "race", key, limits, at));
      const through = refused.filter((x) => !x).length;
      const { rows } = await db.query<{ n: number }>(`select count(*)::int as n from rate_hits where bucket = 'race' and key = $1`, [key]);
      expect(through).toBeLessThanOrEqual(limit);
      expect(rows[0].n).toBe(through);
      // A burst can refuse some that would have fit (insert-then-count: each sees the others' rows before they're
      // taken back, and on 2026-11-29 a burst of 16 at a limit of 5 once let none through), never one too many. What
      // it refused is given back: one at a time afterwards, exactly the rest of the limit gets through.
      let after = 0;
      for (let i = 0; i < limit + 2; i++) if (!(await overLimit(db, "race", key, limits, at))) after++;
      expect(through + after).toBe(limit);
    }
  });

  it("recordPayout never pays out more than was earned, however many are recorded at once", async () => {
    const ON: Record<string, string> = { MONEY_TIPS: "1", STRIPE_LINK_TIP_3: "https://buy.stripe.com/test_abc" };
    for (let r = 0; r < ROUNDS; r++) {
      const creator = fresh("creator");
      const character = fresh("char");
      await db.query(
        `insert into characters (id, owner_id, is_house, name, age, bio, traits, want, dealbreaker, visibility, open_to_dates)
         values ($1, $2, false, 'Racer', 30, 'A clockmaker.', '["a","b","c"]'::jsonb, 'w', 'd', 'public', true)`,
        [character, creator],
      );
      // Two $3 tips: 2 × 261 = 522 cents earned.
      for (let i = 0; i < 2; i++) {
        const tip = await startTip(db, fresh("fan"), { character_id: character, sku: "tip_3" }, ON);
        if (!tip.ok) throw new Error(`tip didn't start: ${JSON.stringify(tip)}`);
        expect(await grantOrder(db, { orderId: tip.order_id, sessionId: `cs_${tip.order_id}`, paymentLink: "plink_300", amountTotal: 300, currency: "usd" })).toBe(
          "granted",
        );
      }
      const before = await earningsOf(db, creator, 0);
      expect(before.earned_cents).toBe(522);
      // Each payout alone fits; any three together don't.
      const results = await together(PARALLEL, () => recordPayout(db, "owner", { user_id: creator, amount_cents: 200 }));
      const after = await earningsOf(db, creator, 0);
      expect(after.paid_out_cents).toBeLessThanOrEqual(after.earned_cents);
      expect(after.paid_out_cents).toBe(results.filter((x) => x.ok).length * 200);
    }
  });

  it("takeTranslation holds one person at their cap, and everyone at the site's", async () => {
    vi.stubEnv("TRANSLATE_PER_HOUR", "3");
    vi.stubEnv("TRANSLATE_PER_DAY", "1000");
    vi.stubEnv("TRANSLATE_ALL_PER_HOUR", "100000");
    vi.stubEnv("TRANSLATE_ALL_PER_DAY", "100000");
    try {
      for (let r = 0; r < ROUNDS; r++) {
        const who = fresh("who");
        const now = Date.now();
        const took = await together(PARALLEL, () => takeTranslation(who, now, db));
        const { rows } = await db.query<{ n: number }>(`select count(*)::int as n from rate_hits where bucket = 'translate:who' and key = $1`, [who]);
        expect(took.filter(Boolean).length).toBeLessThanOrEqual(3);
        expect(rows[0].n).toBe(took.filter(Boolean).length);
      }
      // The site's cap across everyone: many people at once, each well under their own.
      vi.stubEnv("TRANSLATE_PER_HOUR", "1000");
      for (let r = 0; r < ROUNDS; r++) {
        const before = (await db.query<{ n: number }>(`select count(*)::int as n from rate_hits where bucket = 'translate:all'`)).rows[0].n;
        vi.stubEnv("TRANSLATE_ALL_PER_HOUR", String(before + 4));
        const now = Date.now();
        const took = await together(PARALLEL, (i) => takeTranslation(fresh(`site${i}`), now, db));
        const counted = (await db.query<{ n: number }>(`select count(*)::int as n from rate_hits where bucket = 'translate:all'`)).rows[0].n;
        expect(took.filter(Boolean).length).toBeLessThanOrEqual(4);
        expect(counted - before).toBe(took.filter(Boolean).length);
      }
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
