// What deleting goes on to delete, and what it keeps unlinked: someone who says they're under 18 (their chats paused at
// once, the account and everything in it deleted once an admin confirms), one character's casting, a deleted account's plans and payment records, and
// what the page says when a delete fails partway.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as flagsGet, POST as flagsPost } from "@/app/api/admin/minor-flags/route";
import { deleteFailure } from "@/app/account/DeleteAccount";
import { deleteAccount, deleteCharacter, unlinkEndedPlans } from "@/lib/account";
import { ADULT_PERSON_COLUMNS } from "@/lib/adult/person-columns";
import { rememberSfw } from "@/lib/character-memories";
import { getThread, openThread, sendMessage, setCompanionModelForTests } from "@/lib/companion";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { clearMinorFlag, confirmMinorFlag, declaredMinor, flagMinor, listMinorFlags, UNDER_18_MESSAGE } from "@/lib/minor-flags";
import { PERSON_COLUMNS, type PersonColumn } from "@/lib/person-columns";
import { DELETED_OWNER } from "@/lib/rules";
import { RENEWAL_GRACE_MS } from "@/lib/stripe";
import { BASE_URL, signedInCookie, startTestDb, TEST_SESSION_SECRET } from "./helpers";
import { makeWorld, readCatalog, seedPersonRows } from "./person-seed";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

const ALL: readonly PersonColumn[] = [...PERSON_COLUMNS, ...ADULT_PERSON_COLUMNS];
const CAST = HOUSE_CHARACTERS[0];

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
  setCompanionModelForTests({
    async complete(messages) {
      const system = messages[0]?.content ?? "";
      if (system.startsWith("You check one message")) return `{"risk": false}`;
      if (system.startsWith("You are ")) return JSON.stringify({ messages: ["Hey you.", "How was the day?"] });
      return "{}";
    },
  });
});
afterEach(() => {
  setCompanionModelForTests(null);
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const n = async (sql: string, params: unknown[] = []) => Number((await t.db.query<{ n: number }>(sql, params)).rows[0].n);

async function admin(): Promise<{ id: string; cookie: string }> {
  const id = crypto.randomUUID();
  await t.db.query("insert into admins (user_id) values ($1)", [id]);
  return { id, cookie: signedInCookie(id) };
}

/** A person (an admin, so the companions are open to them) with a thread, a few messages and a remembered fact. */
async function talker(): Promise<{ id: string; thread: string }> {
  const { id } = await admin();
  const o = await openThread(t.db, id, CAST.id, new Date());
  if (!o.ok) throw new Error("no thread");
  expect((await sendMessage(t.db, id, o.thread_id, "I baked bread today")).ok).toBe(true);
  await t.db.query(`insert into companion_facts (id, thread_id, kind, text) values ($1, $2, 'other', 'They bake.')`, [crypto.randomUUID(), o.thread_id]);
  return { id, thread: o.thread_id };
}

const req = (cookie: string, body?: unknown) =>
  new Request(`${BASE_URL}/api/admin/minor-flags`, {
    method: body ? "POST" : "GET",
    headers: { cookie, origin: BASE_URL, ...(body ? { "content-type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });

describe("someone who says they're under 18 in a companion chat", () => {
  it("has every chat paused and kept (nothing deleted), is queued for an admin, the house is told, and every chat stays closed", async () => {
    const posted: string[] = [];
    vi.stubEnv("REPORT_ALERT_WEBHOOK", "https://hooks.example.test/x");
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => (posted.push(String(init.body)), new Response("ok")));
    const me = await talker();
    expect(await n(`select count(*)::int as n from companion_messages where thread_id = $1`, [me.thread])).toBeGreaterThan(0);
    const other = await openThread(t.db, me.id, HOUSE_CHARACTERS[1].id, new Date());
    if (!other.ok) throw new Error("no second thread");

    expect(await sendMessage(t.db, me.id, me.thread, "im 15 btw")).toMatchObject({ ok: false, status: 403, error: "adults_only" });

    // A line in a chat is not proof of age: the conversations, with every message and fact in them, are kept and
    // paused; the id waits in the queue.
    expect(await n(`select count(*)::int as n from companion_threads where user_id = $1 and paused_at is not null`, [me.id])).toBe(2);
    expect(await n(`select count(*)::int as n from companion_threads where user_id = $1 and paused_at is null`, [me.id])).toBe(0);
    expect(await n(`select count(*)::int as n from companion_messages where thread_id = $1`, [me.thread])).toBeGreaterThan(0);
    expect(await n(`select count(*)::int as n from companion_facts where thread_id = $1`, [me.thread])).toBe(1);
    expect((await listMinorFlags(t.db)).flags).toMatchObject([{ user_id: me.id, surface: "companion", account: false, renewing: [] }]);
    // Told once, with no id and no words in the line.
    expect(posted).toHaveLength(1);
    expect(posted[0]).toContain("under 18");
    expect(posted[0]).not.toContain(me.id);
    // Closed: the thread says why, the other one takes nothing either, and no new one opens.
    expect(await declaredMinor(t.db, me.id)).toBe(true);
    expect(await getThread(t.db, me.id, me.thread)).toMatchObject({ ok: true, view: { paused: true, adults_only: UNDER_18_MESSAGE } });
    expect(await sendMessage(t.db, me.id, other.thread_id, "hello?")).toMatchObject({ ok: false, status: 403, error: "adults_only" });
    expect(await openThread(t.db, me.id, HOUSE_CHARACTERS[2].id, new Date())).toMatchObject({ ok: false, error: "adults_only" });
    // Saying it again changes nothing and tells nobody twice; the account itself is still there for the admin.
    expect(await flagMinor(t.db, me.id, "companion")).toBe(false);
    expect(posted).toHaveLength(1);
    expect(await n(`select count(*)::int as n from admins where user_id = $1`, [me.id])).toBe(1);
  });

  it("a count or someone else's age in a chat flags nothing and pauses nothing", async () => {
    const me = await talker();
    for (const line of ["My kids? They are 6 and 9.", "Im like 6 beers deep", "I am 7 episodes into that show", "ha, I am 12 pages into your book", "my nieces? they are 9"]) {
      // The PG line may still steer one away (a 422, nothing kept); it never closes the chat.
      const sent = await sendMessage(t.db, me.id, me.thread, line);
      expect(sent.ok ? "sent" : sent.error, line).not.toBe("adults_only");
    }
    expect(await listMinorFlags(t.db)).toEqual({ flags: [], total: 0 });
    expect(await declaredMinor(t.db, me.id)).toBe(false);
    expect(await n(`select count(*)::int as n from companion_threads where user_id = $1 and paused_at is null`, [me.id])).toBe(1);
  });

  it("an admin can clear the flag on /admin/reports: chats open again, with everything in them", async () => {
    const boss = await admin();
    const me = await talker();
    await sendMessage(t.db, me.id, me.thread, "I'm 16");
    const listed = await flagsGet(req(boss.cookie));
    expect(listed.status).toBe(200);
    expect((await listed.json()).flags).toMatchObject([{ user_id: me.id }]);
    // Nobody but an admin decides.
    expect((await flagsPost(req(signedInCookie(crypto.randomUUID()), { user_id: me.id, decision: "clear" }))).status).toBe(403);

    const cleared = await flagsPost(req(boss.cookie, { user_id: me.id, decision: "clear" }));
    expect(cleared.status).toBe(200);
    expect(await declaredMinor(t.db, me.id)).toBe(false);
    expect((await openThread(t.db, me.id, CAST.id, new Date())).ok).toBe(true);
    expect(await getThread(t.db, me.id, me.thread)).toMatchObject({ ok: true, view: { paused: false, facts: 1 } });
    expect(await n(`select count(*)::int as n from companion_threads where user_id = $1 and paused_at is not null`, [me.id])).toBe(0);
    expect(await clearMinorFlag(t.db, me.id)).toBe(false);
    expect((await flagsPost(req(boss.cookie, { user_id: me.id, decision: "confirm" }))).status).toBe(404);
  });

  it("an admin's Confirm deletes the conversations the flag paused, with everything in them", async () => {
    const boss = await admin();
    const me = await talker();
    expect(await sendMessage(t.db, me.id, me.thread, "i am 16 years old")).toMatchObject({ ok: false, error: "adults_only" });
    expect(await n(`select count(*)::int as n from companion_threads where user_id = $1`, [me.id])).toBe(1);
    expect((await flagsPost(req(boss.cookie, { user_id: me.id, decision: "confirm" }))).status).toBe(200);
    expect(await n(`select count(*)::int as n from companion_threads where user_id = $1`, [me.id])).toBe(0);
    expect(await n(`select count(*)::int as n from companion_messages where thread_id = $1`, [me.thread])).toBe(0);
    expect(await n(`select count(*)::int as n from companion_facts where thread_id = $1`, [me.thread])).toBe(0);
    expect(await n(`select count(*)::int as n from minor_flags`)).toBe(0);
  });

  it("an admin's Confirm deletes the account: no person column keeps the id, except what the registry says is kept", async () => {
    const catalog = await readCatalog(t.db);
    const names = new Set(ALL.map((e) => `${e.table}.${e.column}`));
    const world = await makeWorld(t.db, catalog, names);
    const person = crypto.randomUUID();
    // A row in every column the registry knows (minor_flags among them: the flag itself), as the registry test seeds them.
    await seedPersonRows(t.db, catalog, ALL, person, world, names, {
      identity_views: { studio: "pg" },
      showcase_posts: { source: "pg" },
      creator_roleplays: { mode: "safe" },
      "account_aliases.user_id": { alias_id: crypto.randomUUID() },
      social_ties: { to_id: "seed-social-tie-to" },
    });
    const boss = await admin();
    const res = await flagsPost(req(boss.cookie, { user_id: person, decision: "confirm" }));
    expect(res.status).toBe(200);

    const left: string[] = [];
    for (const e of ALL) {
      if (e.delete.does === "keep") continue;
      const c = await n(`select count(*)::int as n from ${e.table} where ${e.column} = $1`, [person]);
      if (c) left.push(`${e.table}.${e.column}: ${c}`);
    }
    expect(left).toEqual([]);
    expect(await n(`select count(*)::int as n from minor_flags`)).toBe(0);
    expect(await confirmMinorFlag(t.db, person)).toEqual({ done: "no_flag" });
  });

  it("over MCP, the agent's id is what's queued", async () => {
    const { id } = await admin();
    await flagMinor(t.db, id, "mcp_companion");
    expect((await listMinorFlags(t.db)).flags).toMatchObject([{ user_id: id, surface: "mcp_companion" }]);
  });
});

describe("deleting one character takes its casting with it", () => {
  async function made(owner: string): Promise<string> {
    const id = crypto.randomUUID();
    await t.db.query(
      `insert into characters (id, owner_id, is_house, name, age, bio, traits, want, dealbreaker, created_via)
       values ($1, $2, false, 'Ona Vale', 30, 'A lighthouse keeper.', '["bold","warm","odd"]'::jsonb, 'love', 'rudeness', 'web')`,
      [id, owner],
    );
    await t.db.query(
      `insert into audition_tapes (id, character_id, owner_id, status, seconds, line, model, prompt, mime, object_key, free, ready_at)
       values ($1, $2, $3, 'ready', 10, 'Hi.', 'm', 'p', 'video/mp4', $4, true, now())`,
      [crypto.randomUUID(), id, owner, `tapes/${id}.mp4`],
    );
    await t.db.query(`insert into cast_auditions (season_id, character_id, owner_id, status, post_url) values ('2026-12', $1, $2, 'open', 'https://example.test/post')`, [id, owner]);
    await t.db.query(`insert into audition_votes (season_id, voter_id, character_id) values ('2026-12', $1, $2)`, [crypto.randomUUID(), id]);
    return id;
  }
  const casting = async (id: string) =>
    [
      await n(`select count(*)::int as n from audition_tapes where character_id = $1`, [id]),
      await n(`select count(*)::int as n from cast_auditions where character_id = $1`, [id]),
      await n(`select count(*)::int as n from audition_votes where character_id = $1`, [id]),
    ];

  it("a character kept as a tombstone (it went on a date) keeps none of its tapes, auditions or votes; the tape's file is queued", async () => {
    const owner = crypto.randomUUID();
    const id = await made(owner);
    const other = await made(crypto.randomUUID());
    await t.db.query(
      `insert into episodes (id, creator_id, character_a, character_b, setting, goals, scenes, twist, finale, ending)
       values ('ep-1', $1, $2, $3, 'A pier', '{}'::jsonb, '[]'::jsonb, 'Rain', 'A kiss', 'friends')`,
      [owner, id, other],
    );
    expect(await deleteCharacter(t.db, owner, id)).toEqual({ deleted: false, anonymized: true });
    expect(await casting(id)).toEqual([0, 0, 0]);
    expect(await n(`select count(*)::int as n from media_deletions where key = $1`, [`tapes/${id}.mp4`])).toBe(1);
    // The other side's casting is untouched, and the tombstone is no one's.
    expect(await casting(other)).toEqual([1, 1, 1]);
    expect((await t.db.query<Any>(`select owner_id from characters where id = $1`, [id])).rows[0].owner_id).toBe(DELETED_OWNER);
  });

  it("a character deleted outright leaves no votes behind (they have no reference to cascade them)", async () => {
    const owner = crypto.randomUUID();
    const id = await made(owner);
    expect(await deleteCharacter(t.db, owner, id)).toEqual({ deleted: true, anonymized: false });
    expect(await casting(id)).toEqual([0, 0, 0]);
  });

  it("someone else's character is left alone", async () => {
    const id = await made(crypto.randomUUID());
    expect(await deleteCharacter(t.db, crypto.randomUUID(), id)).toEqual({ deleted: false, anonymized: false });
    expect(await casting(id)).toEqual([1, 1, 1]);
  });
});

describe("deleting one character takes its owner's conversation with it", () => {
  /** A chat with something kept from it: a note, and the level between the two. */
  async function talked(user: string, character: string): Promise<string> {
    const o = await openThread(t.db, user, character, new Date(), { opener: false });

    if (!o.ok) throw new Error(`no thread: ${o.error}`);
    await t.db.query(`insert into companion_facts (id, thread_id, kind, text) values ($1, $2, 'left_off', 'We were on the pier.')`, [crypto.randomUUID(), o.thread_id]);
    await t.db.query(`insert into companion_bonds (user_id, character_id, points) values ($1, $2, 12)`, [user, character]);

    return o.thread_id;
  }

  const left = async (user: string, thread: string) => [
    await n(`select count(*)::int as n from companion_threads where user_id = $1`, [user]),
    await n(`select count(*)::int as n from companion_messages where thread_id = $1`, [thread]),
    await n(`select count(*)::int as n from companion_facts where thread_id = $1`, [thread]),
    await n(`select count(*)::int as n from companion_bonds where user_id = $1`, [user]),
    await n(`select count(*)::int as n from character_episodes where source_ref = $1`, [thread]),
  ];

  it("when its name stays on its dates too, and never somebody else's", async () => {
    const { id: owner } = await admin();
    const { id: fan } = await admin();
    const character = crypto.randomUUID();
    await t.db.query(
      `insert into characters (id, owner_id, is_house, name, age, bio, traits, want, dealbreaker, visibility, companion_open)
       values ($1, $2, false, 'Ona Vale', 30, 'A lighthouse keeper.', '["bold","warm","odd"]'::jsonb, 'love', 'rudeness', 'public', true)`,
      [character, owner],
    );
    await t.db.query(
      `insert into episodes (id, creator_id, character_a, character_b, setting, goals, scenes, twist, finale, ending)
       values ('ep-talk', $1, $2, $3, 'A pier', '{}'::jsonb, '[]'::jsonb, 'Rain', 'A kiss', 'friends')`,
      [owner, character, CAST.id],
    );
    const own = await talked(owner, character);
    const theirs = await talked(fan, character);
    // Only its owner's talk teaches a character (lib/companion.ts companionFollowUp).
    await rememberSfw(t.db, { characterId: character, source: "companion_talk", sourceRef: own, text: "They like the pier.", visibility: "self", importance: 3 });
    expect(await left(owner, own)).toEqual([1, 1, 1, 1, 1]);
    expect(await left(fan, theirs)).toEqual([1, 1, 1, 1, 0]);

    expect(await deleteCharacter(t.db, owner, character)).toEqual({ deleted: false, anonymized: true });
    expect(await left(owner, own)).toEqual([0, 0, 0, 0, 0]);
    expect(await left(fan, theirs)).toEqual([1, 1, 1, 1, 0]);
  });
});

describe("a deleted account's money records", () => {
  const plan = (user: string, status: string, end: Date | null, planId = "companion") =>
    t.db.query(
      `insert into plan_entitlements (user_id, plan, status, period_end, stripe_subscription_id, email, subscribed_at) values ($1, $2, $3, $4, $5, 'them@example.test', $6)`,
      [user, planId, status, end?.toISOString() ?? null, `sub_${user.slice(0, 8)}_${planId}`, "2026-10-01T00:00:00Z"],
    );
  const event = (user: string, planId = "companion") =>
    t.db.query(`insert into plan_events (event_id, type, plan, user_id, outcome) values ($1, 'invoice.paid', $2, $3, 'granted')`, [crypto.randomUUID(), planId, user]);
  const rowsOf = async (user: string) => ({
    plans: await n(`select count(*)::int as n from plan_entitlements where user_id = $1`, [user]),
    emails: await n(`select count(*)::int as n from plan_entitlements where email = 'them@example.test'`),
    events: await n(`select count(*)::int as n from plan_events where user_id = $1`, [user]),
  });

  it("a plan that no longer renews loses the id and the address at once; its dates and status stay", async () => {
    const me = crypto.randomUUID();
    await plan(me, "cancelled", new Date(Date.now() + 5 * 86_400_000));
    await event(me);
    await event(me, "other-plan"); // an event that led to no plan of theirs
    await deleteAccount(t.db, me);
    expect(await rowsOf(me)).toEqual({ plans: 0, emails: 0, events: 0 });
    const kept = (await t.db.query<Any>(`select user_id, status, period_end, subscribed_at, email from plan_entitlements`)).rows;
    expect(kept).toHaveLength(1);
    expect(kept[0]).toMatchObject({ status: "cancelled", email: null });
    expect(kept[0].user_id).toMatch(/^deleted-plan:/);
    expect(kept[0].period_end).not.toBeNull();
    expect(await n(`select count(*)::int as n from plan_events`)).toBe(2);
  });

  it("a plan Stripe may still renew keeps both until it stops; the daily sweep unlinks it then", async () => {
    const me = crypto.randomUUID();
    const end = new Date(Date.now() + 10 * 86_400_000);
    await plan(me, "active", end);
    await event(me);
    await deleteAccount(t.db, me);
    // Still renewing: the yearly reminder is owed, so the row and its address stay.
    expect(await rowsOf(me)).toEqual({ plans: 1, emails: 1, events: 1 });
    expect(await unlinkEndedPlans(t.db, new Date(end.getTime() + RENEWAL_GRACE_MS - 60_000))).toBe(0);
    expect(await rowsOf(me)).toEqual({ plans: 1, emails: 1, events: 1 });
    // Past its date and the grace for a renewal: it has stopped renewing.
    expect(await unlinkEndedPlans(t.db, new Date(end.getTime() + RENEWAL_GRACE_MS + 60_000))).toBe(1);
    expect(await rowsOf(me)).toEqual({ plans: 0, emails: 0, events: 0 });
  });

  it("Stripe ending the subscription (lapsed) is caught by the next sweep; a live account's plans are never touched", async () => {
    const me = crypto.randomUUID();
    const someone = crypto.randomUUID();
    await plan(me, "active", new Date(Date.now() + 10 * 86_400_000));
    await plan(someone, "lapsed", new Date(Date.now() - 86_400_000));
    await deleteAccount(t.db, me);
    await t.db.query(`update plan_entitlements set status = 'lapsed', period_end = now() where user_id = $1`, [me]);
    expect(await unlinkEndedPlans(t.db)).toBe(1);
    expect(await n(`select count(*)::int as n from plan_entitlements where user_id = $1`, [me])).toBe(0);
    expect(await n(`select count(*)::int as n from plan_entitlements where user_id = $1`, [someone])).toBe(1);
  });

  it("orders are kept for tax, unlinked from the person", async () => {
    const me = crypto.randomUUID();
    await t.db.query(
      `insert into orders (id, user_id, sku, kind, amount_cents, currency, status, paid_at) values ('ord-1', $1, 'pack_5', 'episode_pack', 500, 'usd', 'paid', now())`,
      [me],
    );
    await deleteAccount(t.db, me);
    const rows = (await t.db.query<Any>(`select id, user_id, amount_cents, status, paid_at from orders`)).rows;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: "ord-1", user_id: null, amount_cents: 500, status: "paid" });
    expect(rows[0].paid_at).not.toBeNull();
  });
});

describe("what a failed delete says", () => {
  const t1 = (s: string) => s;
  it("a refusal says nothing was deleted; a server failure says some may be, and to try again", () => {
    expect(deleteFailure({ status: 400, message: "Type DELETE to confirm." }, t1)).toBe("Type DELETE to confirm. Nothing was deleted.");
    expect(deleteFailure({ status: 500, message: "Something went wrong." }, t1)).toBe("Some of your data may already be deleted. Try again to finish.");
    expect(deleteFailure({ status: 504, message: "" }, t1)).not.toContain("Nothing was deleted");
    expect(deleteFailure(null, t1)).toBe("Network error. Nothing was deleted: try again.");
  });
});
