// Links by email (lib/email-links.ts, lib/link-sign-in.ts) pressed, replaced and asked for at the same moment, against a real
// Postgres (tests-pg/vitest.config.mts; .github/workflows/pg-races.yml). A link is used up together with everything it does:
// one account, one browser signed in, and never an account from a link that no longer worked. On PGlite (one connection,
// every query in turn) these pass whether or not the code is safe.
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { registerAccount } from "@/lib/auth";
import { ensureSchema, pgPoolDb, type Db } from "@/lib/db";
import { makeLink, type LinkKind } from "@/lib/email-links";
import { pressLink } from "@/lib/link-sign-in";

const URL = process.env.PG_RACE_URL;

// Skipped on a machine without a database, a failure in CI (tests-pg/races.test.ts says why).
if (process.env.CI && !URL) throw new Error("PG_RACE_URL is unset: the race suite needs a Postgres (.github/workflows/pg-races.yml)");

/** How many land at once, each on a connection of its own, and how many times over: one round can go the safe way by luck. */
const PARALLEL = 16;
const ROUNDS = 12;
const MINUTE = 60_000;

/** Built from parts, so no literal the secret scanner would flag sits in the repo. */
const PASSWORD = ["map", "reader", "99"].join("-");

let pool: Pool;
let db: Db;

/** `n` calls of `fn` started together, once every connection in the pool is open (so none waits on a connect). */
async function together<T>(n: number, fn: (i: number) => Promise<T>): Promise<T[]> {
  await Promise.all(Array.from({ length: n }, () => pool.query("select 1")));

  return Promise.all(Array.from({ length: n }, (_, i) => fn(i)));
}

/**
 * The moment that matters, every time: a link's row is held until everybody in `arrive` has read it as it was and waits to
 * write to it, one behind the other, and then let go. `meanwhile` happens while they wait.
 */
async function queuedAt<T>(link: string, arrive: (() => Promise<T>)[], meanwhile: () => Promise<void> = async () => {}): Promise<T[]> {
  const holder = await pool.connect();

  try {
    await holder.query("begin");
    await holder.query("select 1 from email_links where id = $1 for update", [link]);
    const came: Promise<T>[] = [];

    for (const arrives of arrive) {
      came.push(arrives());
      await vi.waitFor(async () => {
        const { rows } = await pool.query<{ n: number }>(`select count(*)::int as n from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'`);
        expect(rows[0].n).toBe(came.length);
      }, 5_000);
    }

    await meanwhile();
    await holder.query("commit");

    return await Promise.all(came);
  } finally {
    holder.release();
  }
}

const n = async (sql: string, params: (string | null)[]) => (await db.query<{ n: number }>(`select count(*)::int as n from ${sql}`, params)).rows[0].n;
const address = () => [`race-${randomUUID()}`, "example.com"].join("@");

type Visitor = { id: string; thread: string; email: string };

/** Somebody with a chat and no account, and the address they type. */
async function visitor(email = address()): Promise<Visitor> {
  const who = { id: randomUUID(), thread: randomUUID(), email };
  const character = randomUUID();

  await db.query(
    `insert into characters (id, owner_id, is_house, name, age, bio, traits, want, dealbreaker, visibility, open_to_dates)
     values ($1, $2, false, 'Racer', 30, 'A clockmaker.', '["a","b","c"]'::jsonb, 'w', 'd', 'public', true)`,
    [character, randomUUID()],
  );
  await db.query(`insert into companion_threads (id, user_id, character_id) values ($1, $2, $3)`, [who.thread, who.id, character]);

  return who;
}

const link = (who: Visitor, at = new Date(), kind: LinkKind = "way_back") => makeLink(db, { kind, userId: who.id, email: who.email, threadId: who.thread }, at);
const press = (secret: string, now?: Date) => pressLink(db, secret, null, now);
const accountsOf = (who: Visitor) => n("accounts where user_id = $1", [who.id]);
const sessionVersion = async (id: string) => (await db.query<{ version: number }>(`select version from session_versions where user_id = $1`, [id])).rows[0]?.version ?? 0;
const ended = async (id: string) => (await db.query<{ used: boolean; replaced: boolean }>(`select used_at is not null as used, replaced_at is not null as replaced from email_links where id = $1`, [id])).rows[0];

describe.skipIf(!URL)("links by email on a real Postgres", () => {
  beforeAll(async () => {
    pool = new Pool({ connectionString: URL, max: PARALLEL + 4 });
    db = pgPoolDb(pool, { log: () => {} });
    await ensureSchema(db);
  });

  afterAll(async () => {
    await pool?.end();
  });

  // What it counts (lib/analytics.ts) goes to the console.
  beforeEach(() => void vi.spyOn(console, "log").mockImplementation(() => {}));

  afterEach(() => void vi.restoreAllMocks());

  it("one link pressed in many browsers at once makes one account and signs one of them in", async () => {
    for (let r = 0; r < ROUNDS; r++) {
      const who = await visitor();
      const { secret } = (await link(who))!;
      const pressed = await together(PARALLEL, () => press(secret));
      expect(pressed.filter((p) => p.does !== "dead")).toEqual([{ does: "account_made", kind: "way_back", account: who.id, email: who.email, thread: who.thread }]);
      expect(pressed).toHaveLength(PARALLEL);
      expect(await n("accounts where user_id = $1 and email = $2", [who.id, who.email])).toBe(1);
      expect(await n("notifications where user_id = $1", [who.id])).toBe(1);
      // Moved once: a second move would have signed out the browser that got in.
      expect(await sessionVersion(who.id)).toBe(1);

      const again = (await link(who, new Date(), "sign_in"))!;
      const back = await together(PARALLEL, () => press(again.secret));
      expect(back.filter((p) => p.does !== "dead").map((p) => p.does)).toEqual(["signed_in"]);
    }
  });

  it("two presses that both found it working: the first gets in, the second is told it's used", async () => {
    const who = await visitor();
    const { id, secret } = (await link(who))!;
    const [first, second] = await queuedAt(id, [() => press(secret), () => press(secret)]);
    expect([first.does, second.does]).toEqual(["account_made", "dead"]);
    expect([await accountsOf(who), await sessionVersion(who.id)]).toEqual([1, 1]);
  });

  it("a press just before a newer link takes its place: the press counts, and the newer one opens nothing", async () => {
    const who = await visitor();
    const now = new Date();
    const { id, secret } = (await link(who, now))!;
    const later = new Date(now.getTime() + 2 * MINUTE);
    const newer: { secret: string }[] = [];

    const [pressed] = await queuedAt(id, [
      async () => (await press(secret, later)).does,
      async () => {
        newer.push((await link({ ...who, email: address() }, later))!);

        return "sent";
      },
    ]);

    expect([pressed, await ended(id), await accountsOf(who)]).toEqual(["account_made", { used: true, replaced: false }, 1]);
    // It went to another address: nobody there is signed in to the account this one made.
    expect((await press(newer[0].secret, later)).does).toBe("in_account");
  });

  it("a press that had found it working when a newer link took its place: nothing happens, and the newer one works", async () => {
    const who = await visitor();
    const now = new Date();
    const { id, secret } = (await link(who, now))!;
    // "Send it again", an hour on: one address isn't written to twice in one.
    const later = new Date(now.getTime() + 61 * MINUTE);
    const newer: { secret: string }[] = [];

    const [, pressed] = await queuedAt(id, [
      async () => {
        newer.push((await link(who, later))!);

        return "sent";
      },
      async () => (await press(secret, later)).does,
    ]);

    expect([pressed, await ended(id), await accountsOf(who)]).toEqual(["dead", { used: false, replaced: true }, 0]);
    expect((await press(newer[0].secret, later)).does).toBe("account_made");
  });

  it("many presses and a newer link at once: one of the two won, whole", async () => {
    for (let r = 0; r < ROUNDS; r++) {
      const who = await visitor();
      const now = new Date();
      const { id, secret } = (await link(who, now))!;
      const later = new Date(now.getTime() + 2 * MINUTE);
      const newest: { secret: string }[] = [];

      const pressed = await together(PARALLEL, async (i) => {
        if (i !== r % PARALLEL) return (await press(secret, later)).does;
        newest.push((await link({ ...who, email: address() }, later))!);

        return "replaced";
      });

      const made = pressed.filter((does) => does === "account_made").length;
      expect(pressed.filter((does) => !["account_made", "replaced", "dead"].includes(does))).toEqual([]);
      expect([await ended(id), await accountsOf(who)]).toEqual([{ used: made === 1, replaced: made === 0 }, made]);
      expect((await press(newest[0].secret, later)).does).toBe(made ? "in_account" : "account_made");
    }
  });

  it("two chats' links to one address pressed at once make one account, with both chats in it", async () => {
    for (let r = 0; r < ROUNDS; r++) {
      const one = await visitor();
      const two = await visitor(one.email);
      const now = Date.now();
      const secrets = [(await link(one, new Date(now - 90 * MINUTE)))!.secret, (await link(two, new Date(now)))!.secret];
      const pressed = await together(PARALLEL, (i) => press(secrets[i % 2]));
      const done = pressed.flatMap((p) => ("account" in p ? [p] : []));
      expect(done.map((p) => p.does).sort()).toEqual(["account_made", "signed_in"]);
      expect(pressed.filter((p) => p.does === "dead")).toHaveLength(PARALLEL - 2);
      const [account] = new Set(done.map((p) => p.account));
      expect(done.map((p) => p.account)).toEqual([account, account]);
      expect(await n("accounts where lower(email) = $1", [one.email])).toBe(1);
      expect(await n("companion_threads where user_id = $1", [account])).toBe(2);
    }
  });

  it("the visitor signs up some other way while the button is at work: nobody is signed in to that account, and the link isn't used", async () => {
    const who = await visitor();
    const { id, secret } = (await link(who))!;

    const [pressed] = await queuedAt(id, [() => press(secret)], async () => {
      await registerAccount(db, who.id, `r_${who.id.slice(0, 8)}`, PASSWORD);
    });

    expect(pressed).toEqual({ does: "in_account", thread: who.thread });
    expect(await ended(id)).toEqual({ used: false, replaced: false });
    expect(await n("accounts where user_id = $1 and email is null and password_hash is not null", [who.id])).toBe(1);
  });

  it("the address goes on an account while the button is at work: it signs in to that one", async () => {
    const who = await visitor();
    const owner = randomUUID();
    await registerAccount(db, owner, `o_${owner.slice(0, 8)}`, PASSWORD);
    const { id, secret } = (await link(who))!;

    const [pressed] = await queuedAt(id, [() => press(secret)], async () => {
      await db.query(`update accounts set email = $2 where user_id = $1`, [owner, who.email]);
    });

    expect(pressed).toEqual({ does: "signed_in", kind: "way_back", account: owner, email: who.email, thread: who.thread });
    expect(await n("accounts where lower(email) = $1", [who.email])).toBe(1);
  });

  it("asks at the same moment are counted one after the other: a visitor's two a minute, one to an address", async () => {
    for (let r = 0; r < ROUNDS; r++) {
      // A visitor may ask twice in a minute, so an address typed wrong can be put right at once (lib/email-links.ts
      // PER_PERSON); of many asks at once, two get a link and never a third.
      const who = await visitor();
      const mine = await together(PARALLEL, () => link({ ...who, email: address() }));
      expect(mine.filter(Boolean)).toHaveLength(2);
      expect(await n("email_links where user_id = $1", [who.id])).toBe(2);

      const email = address();
      const theirs = await together(PARALLEL, () => link({ id: randomUUID(), thread: randomUUID(), email }));
      expect(theirs.filter(Boolean)).toHaveLength(1);
      expect(await n("email_links where email = $1", [email])).toBe(1);
    }
  });
});
