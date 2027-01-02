// The caps that two requests at once could both slip past, run against a real Postgres with many connections firing
// together (tests-pg/vitest.config.mts; .github/workflows/pg-races.yml). On PGlite (one connection, every query in turn)
// these pass whether or not the code is safe; here a count-then-insert cap lets several extra through at once.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Pool } from "pg";
import { giveBackUse, monthOf, takeIncludedClip, takeUse } from "@/lib/adult/usage";
import { spendBoughtTokens } from "@/lib/allowance";
import { saveBrought, type Bringing } from "@/lib/bring";
import { sayHello } from "@/lib/brought-hello";
import { claimPrize } from "@/lib/cast-date";
import { setCompanionModelForTests } from "@/lib/companion";
import { takeExtra } from "@/lib/companion-extras";
import { takeReply } from "@/lib/companion-plan";
import { ensureSchema, pgPoolDb, type Db } from "@/lib/db";
import { english } from "@/lib/i18n/translate";
import { takeTranslation } from "@/lib/language-check";
import { overLimit } from "@/lib/limits";
import { earningsOf, recordPayout } from "@/lib/money/earnings";
import { startTip } from "@/lib/money/tips";
import { claimPlanEvent } from "@/lib/paid-plans";
import { claimPaymentEvent } from "@/lib/payment-disputes";
import { grantOrder } from "@/lib/payments";
import { seasonCastIds } from "@/lib/season-cast";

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

  // The money and allowance writes that take one in a single statement: however many land at once, they take exactly
  // what there is, never one more.
  const n = async (sql: string, params: unknown[]) => (await db.query<{ n: number }>(sql, params)).rows[0]?.n ?? 0;

  it("spendBoughtTokens spends exactly the dates bought, never more", async () => {
    for (let r = 0; r < ROUNDS; r++) {
      const who = fresh("buyer");
      await db.query(
        `insert into orders (id, user_id, sku, kind, amount_cents, currency, status, episodes, paid_at) values ($1, $2, 'episode_pack_5', 'episode_pack', 400, 'usd', 'paid', 5, now())`,
        [fresh("order"), who],
      );
      const spent = await together(PARALLEL, () => spendBoughtTokens(db, who, 1));
      expect(spent.filter(Boolean).length).toBe(5);
      expect(await n(`select used as n from pack_episode_usage where user_id = $1`, [who])).toBe(5);
    }
  });

  it("takeIncludedClip takes exactly the month's included clips", async () => {
    for (let r = 0; r < ROUNDS; r++) {
      const who = fresh("clips");
      const took = await together(PARALLEL, () => takeIncludedClip(db, who, 3));
      expect(took.filter(Boolean).length).toBe(3);
      expect(await n(`select included_clips as n from adult_usage where owner_id = $1`, [who])).toBe(3);
    }
  });

  it("takeUse holds After Dark's monthly cap: pictures asked for at once take exactly what's left", async () => {
    await db.query(`insert into adult_settings (id) values (1) on conflict (id) do nothing`);
    await db.query(`update adult_settings set cap_pictures = 5 where id = 1`);
    for (let r = 0; r < ROUNDS; r++) {
      const who = fresh("pictures");
      // Four used already: one left, and sixteen ask for it at once (overCap then countUse let all sixteen through).
      await db.query(`insert into adult_usage (owner_id, month, pictures) values ($1, $2, 4)`, [who, monthOf()]);
      const took = await together(PARALLEL, () => takeUse(db, who, "pictures"));
      const taken = took.filter((t) => "month" in t);
      expect(taken.length).toBe(1);
      expect(took.filter((t) => "capped" in t).every((t) => "capped" in t && /this month's 5 pictures/.test(t.capped))).toBe(true);
      expect(await n(`select pictures as n from adult_usage where owner_id = $1`, [who])).toBe(5);
      // Given back, the one is there to take again.
      await giveBackUse(db, who, "pictures", monthOf());
      const again = await together(PARALLEL, () => takeUse(db, who, "pictures"));
      expect(again.filter((t) => "month" in t).length).toBe(1);
    }
  });

  it("claimPaymentEvent and claimPlanEvent apply the same Stripe event once, however many deliveries land together", async () => {
    for (let r = 0; r < ROUNDS; r++) {
      const payment = fresh("evt_pay");
      const pay = await together(PARALLEL, () => claimPaymentEvent(db, payment, "charge.refunded"));
      expect(pay.filter((x) => x === "fresh").length).toBe(1);
      expect(pay.filter((x) => x === "fresh" || x === "in_progress").length).toBe(PARALLEL);
      const plan = fresh("evt_plan");
      const plans = await together(PARALLEL, () => claimPlanEvent(db, plan, "invoice.paid"));
      expect(plans.filter((x) => x === "fresh").length).toBe(1);
      expect(plans.filter((x) => x === "fresh" || x === "in_progress").length).toBe(PARALLEL);
      // Once applied, a late delivery is told it's done.
      await db.query(`update plan_events set outcome = 'initial' where event_id = $1`, [plan]);
      expect(await claimPlanEvent(db, plan, "invoice.paid")).toBe("done");
    }
  });

  it("claimPrize books one date with a prize, however many taps land together", async () => {
    const castId = seasonCastIds()[0];
    for (let r = 0; r < ROUNDS; r++) {
      const who = fresh("winner");
      await db.query(`insert into cast_date_weeks (week_id, user_id, expires_at) values ($1, $2, now() + interval '7 days')`, [fresh("week"), who]);
      const claims = await together(PARALLEL, () => claimPrize(db, who, castId));
      expect(claims.filter((c) => c.ok).length).toBe(1);
    }
  });

  it("takeExtra spends exactly the credits there are", async () => {
    for (let r = 0; r < ROUNDS; r++) {
      const who = fresh("voice");
      await db.query(`insert into companion_credits (user_id, kind, credits) values ($1, 'voice', 3)`, [who]);
      const took = await together(PARALLEL, () => takeExtra(db, who, "voice"));
      expect(took.filter((t) => t.ok && t.source === "credit").length).toBe(3);
      expect(await n(`select credits as n from companion_credits where user_id = $1 and kind = 'voice'`, [who])).toBe(0);
    }
  });

  /** /import's short form, as somebody leaving another app sends it (lib/bring.ts). */
  const bringing = (): Bringing => ({
    userId: fresh("bringer"),
    key: crypto.randomUUID(),
    name: "Maren",
    age: 31,
    who: "Keeps a lighthouse. Hates being thanked.",
    pronouns: null,
    from: "cai",
    left: ["The storm had us stuck upstairs.", "She said she leaves in spring."],
    about: [{ kind: "name", text: "They go by Sam." }],
  });

  it("saveBrought makes one character, one chat and one set of facts, however often the button lands", async () => {
    for (let r = 0; r < ROUNDS; r++) {
      const b = bringing();
      const saved = await together(PARALLEL, () => saveBrought(db, b));
      expect(saved.filter((s) => s.fresh)).toHaveLength(1);
      expect(new Set(saved.map((s) => `${s.characterId} ${s.threadId}`)).size).toBe(1);
      const { rows } = await db.query<{ characters: number; threads: number; facts: number; notices: number }>(
        `select (select count(*)::int from characters where owner_id = $1) as characters,
                (select count(*)::int from companion_threads where user_id = $1) as threads,
                (select count(*)::int from companion_facts where thread_id = $2) as facts,
                (select count(*)::int from companion_messages where thread_id = $2) as notices`,
        [b.userId, saved[0].threadId],
      );
      expect(rows[0]).toEqual({ characters: 1, threads: 1, facts: 3, notices: 1 });
    }
  });

  it("sayHello has one page draw a brought character's first text, however many ask for it at once", async () => {
    let draws = 0;
    setCompanionModelForTests({
      complete: async () => {
        draws++;
        await new Promise((ok) => setTimeout(ok, 40));

        return JSON.stringify({ side: "I said I leave in spring.", messages: ["Still raining here. Did you get home dry?"] });
      },
    });
    try {
      for (let r = 0; r < ROUNDS; r++) {
        const b = bringing();
        const { threadId } = await saveBrought(db, b);
        draws = 0;
        const views = await together(PARALLEL, () => sayHello(db, b.userId, threadId, { t: english }));
        expect(views.every((v) => "ok" in v && v.ok)).toBe(true);
        expect(draws).toBe(1);
        const { rows } = await db.query<{ text: string }>(`select text from companion_messages where thread_id = $1 and role = 'character'`, [threadId]);
        expect(rows).toEqual([{ text: "Still raining here. Did you get home dry?" }]);
      }
    } finally {
      setCompanionModelForTests(null);
    }
  });

  it("takeReply holds one person to today's free replies, and everyone to the site's", async () => {
    const day = new Date().toISOString().slice(0, 10);
    for (let r = 0; r < ROUNDS; r++) {
      const who = fresh("talker");
      const env = { COMPANION_FREE_PER_DAY: "3", COMPANION_FREE_ALL_PER_DAY: "100000000" };
      const took = await together(PARALLEL, () => takeReply(db, who, new Date(), env));
      expect(took.filter((t) => t.ok).length).toBe(3);
      expect(await n(`select replies as n from companion_usage where user_id = $1 and day = $2`, [who, day])).toBe(3);
    }

    // Somebody who drew five as a guest that day and has an account now: the account's three are on top of those,
    // and no more, however many arrive at once (companion_usage.as_guest).
    for (let r = 0; r < ROUNDS; r++) {
      const who = fresh("joined");
      const env = { COMPANION_FREE_PER_DAY: "3", COMPANION_FREE_ALL_PER_DAY: "100000000" };
      await db.query(`insert into companion_usage (user_id, day, replies, as_guest) values ($1, $2, 5, 5)`, [who, day]);
      const took = await together(PARALLEL, () => takeReply(db, who, new Date(), env));

      expect(took.filter((t) => t.ok).length).toBe(3);
      expect(await n(`select replies as n from companion_usage where user_id = $1 and day = $2`, [who, day])).toBe(8);
      expect(await n(`select as_guest as n from companion_usage where user_id = $1 and day = $2`, [who, day])).toBe(5);
    }
    // The site-wide count: many people at once, each well under their own, with four left for everyone.
    for (let r = 0; r < ROUNDS; r++) {
      const before = await n(`select replies as n from companion_usage where user_id = '*free*' and day = $1`, [day]);
      const env = { COMPANION_FREE_PER_DAY: "1000", COMPANION_FREE_ALL_PER_DAY: String(before + 4) };
      const took = await together(PARALLEL, (i) => takeReply(db, fresh(`crowd${i}`), new Date(), env));
      expect(took.filter((t) => t.ok).length).toBe(4);
      expect(await n(`select replies as n from companion_usage where user_id = '*free*' and day = $1`, [day])).toBe(before + 4);
    }
  });
});
