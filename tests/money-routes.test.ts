import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as castingPrizeGet, POST as castingPrizePost } from "@/app/api/admin/casting-prize/route";
import { GET as adminEarningsGet, POST as adminEarningsPost } from "@/app/api/admin/earnings/route";
import { GET as earningsGet, POST as earningsPost } from "@/app/api/money/earnings/route";
import { POST as claimPost } from "@/app/api/money/market/claim/route";
import { claimAdmin } from "@/lib/admins";
import { setDbForTests } from "@/lib/db";
import { buyTemplate, listTemplate } from "@/lib/money/marketplace";
import { startTip } from "@/lib/money/tips";
import { grantOrder } from "@/lib/payments";
import { BASE_URL, jsonRequest, signedInCookie, startTestDb, TEST_SESSION_SECRET } from "./helpers";

// The routes that move money or record it: a creator's earnings and payout address, claiming a bought template, an
// admin's payouts and the casting prize. Each refuses an outsider, does its job, and turns bad input away (a body that
// isn't JSON is a 400, one that fails its schema a 422, lib/http.ts parseBody).
let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
  setDbForTests(null);
});
beforeEach(async () => {
  await t.reset();
  setDbForTests(t.db);
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
});
afterEach(() => vi.unstubAllEnvs());

const LINK = "https://buy.stripe.com/test_abc";
const ON: Record<string, string> = { MONEY_TIPS: "1", MONEY_MARKETPLACE: "1", STRIPE_LINK_TIP_3: LINK, STRIPE_LINK_MARKET_5: LINK };

const get = (path: string, cookie?: string) => new Request(BASE_URL + path, { headers: cookie ? { cookie } : {} });
const person = () => {
  const id = randomUUID();
  return { id, cookie: signedInCookie(id) };
};
async function admin() {
  const p = person();
  await claimAdmin(t.db, p.id);
  return p;
}
async function character(id: string, owner: string) {
  await t.db.query(
    `insert into characters (id, owner_id, is_house, name, age, bio, traits, want, dealbreaker, visibility, open_to_dates)
     values ($1, $2, false, $3, 30, 'A lighthouse keeper.', '["a","b","c"]'::jsonb, 'w', 'd', 'public', true)`,
    [id, owner, `Char ${id}`],
  );
}
async function pay(orderId: string, cents: number) {
  expect(await grantOrder(t.db, { orderId, sessionId: `cs_${orderId}`, paymentLink: `plink_${cents}`, amountTotal: cents, currency: "usd" })).toBe("granted");
}
/** A creator with one paid $3 tip on their character: 261 cents owed. */
async function tipped(owner: string) {
  await character("ada", owner);
  const tip = await startTip(t.db, randomUUID(), { character_id: "ada", sku: "tip_3" }, ON);
  if (!tip.ok) throw new Error("tip didn't start");
  await pay(tip.order_id, 300);
}

describe("/api/money/earnings", () => {
  it("shows a creator their own earnings, and nobody else's", async () => {
    const alice = person();
    await tipped(alice.id);
    const mine = await earningsGet(get("/api/money/earnings", alice.cookie));
    expect(mine.status).toBe(200);
    expect(await mine.json()).toMatchObject({ earned_cents: 261, owed_cents: 261, tips: { count: 1 } });
    const stranger = await earningsGet(get("/api/money/earnings", person().cookie));
    expect(await stranger.json()).toMatchObject({ earned_cents: 0, owed_cents: 0 });
  });

  it("takes a payout address only from an account, and checks it", async () => {
    const res = await earningsPost(jsonRequest("/api/money/earnings", { method: "paypal", handle: "a@example.test" }));
    expect(res.status).toBe(401);
    expect((await t.db.query(`select 1 from creator_payout_methods`)).rows).toHaveLength(0);

    const alice = person();
    expect((await earningsPost(jsonRequest("/api/money/earnings", { method: "cheque", handle: "x" }, { cookie: alice.cookie }))).status).toBe(422);
    const notEmail = await earningsPost(jsonRequest("/api/money/earnings", { method: "paypal", handle: "my paypal" }, { cookie: alice.cookie }));
    expect(notEmail.status).toBe(400);
    expect((await notEmail.json()).error).toBe("handle");

    const ok = await earningsPost(jsonRequest("/api/money/earnings", { method: "paypal", handle: " a@example.test " }, { cookie: alice.cookie }));
    expect(ok.status).toBe(200);
    expect((await t.db.query(`select method, handle from creator_payout_methods where user_id = $1`, [alice.id])).rows).toEqual([{ method: "paypal", handle: "a@example.test" }]);
  });
});

describe("/api/money/market/claim", () => {
  async function bought() {
    const alice = person();
    const bob = person();
    await character("ada", alice.id);
    const listed = await listTemplate(t.db, alice.id, { character_id: "ada", sku: "market_5" }, ON);
    if (!listed.ok) throw new Error(listed.error);
    const sale = await buyTemplate(t.db, bob.id, listed.id, ON);
    if (!sale.ok) throw new Error(sale.error);
    return { bob, orderId: sale.order_id };
  }
  const claim = (body: unknown, cookie?: string) => claimPost(jsonRequest("/api/money/market/claim", body, { cookie }));

  it("lets only the buyer claim a paid purchase, once", async () => {
    const { bob, orderId } = await bought();
    expect((await claim({ order_id: orderId, name: "Beacon" }, bob.cookie)).status).toBe(400); // not paid yet
    await pay(orderId, 500);
    // Someone else holding the order id gets nothing, as if it weren't there.
    expect((await claim({ order_id: orderId, name: "Beacon" }, person().cookie)).status).toBe(404);
    expect((await claim({ order_id: orderId, name: "Beacon" })).status).toBe(404);

    const made = await claim({ order_id: orderId, name: "Beacon" }, bob.cookie);
    expect(made.status).toBe(201);
    const { character_id } = await made.json();
    expect((await t.db.query(`select owner_id, name, visibility from characters where id = $1`, [character_id])).rows[0]).toEqual({
      owner_id: bob.id,
      name: "Beacon",
      visibility: "private",
    });
    expect((await claim({ order_id: orderId, name: "Beacon Two" }, bob.cookie)).status).toBe(409);
  });

  it("turns away a malformed claim", async () => {
    const bob = person();
    expect((await claim({ name: "Beacon" }, bob.cookie)).status).toBe(422);
    expect((await claim({ order_id: "", name: "Beacon" }, bob.cookie)).status).toBe(422);
    expect((await claim("not json", bob.cookie)).status).toBe(400);
  });

  it("reads as not there with the marketplace off and no such order", async () => {
    vi.stubEnv("MONEY_MARKETPLACE", "0");
    const res = await claim({ order_id: "ord_nope", name: "Beacon" }, person().cookie);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "not_found" });
  });
});

describe("/api/admin/earnings", () => {
  it("refuses anyone but a signed-in admin", async () => {
    const someone = person();
    expect((await adminEarningsGet(get("/api/admin/earnings", someone.cookie))).status).toBe(401);
    expect((await adminEarningsGet(get("/api/admin/earnings"))).status).toBe(401);
    const res = await adminEarningsPost(jsonRequest("/api/admin/earnings", { user_id: someone.id, amount_cents: 100 }, { cookie: someone.cookie }));
    expect(res.status).toBe(401);
    expect((await t.db.query(`select 1 from creator_payouts`)).rows).toHaveLength(0);
  });

  it("shows every creator's balance and records a payout, never more than is owed", async () => {
    const boss = await admin();
    const alice = person();
    await tipped(alice.id);
    const view = await adminEarningsGet(get("/api/admin/earnings", boss.cookie));
    expect(view.status).toBe(200);
    expect(JSON.stringify(await view.json())).toContain(alice.id);

    const post = (body: unknown) => adminEarningsPost(jsonRequest("/api/admin/earnings", body, { cookie: boss.cookie }));
    expect((await post({ user_id: alice.id, amount_cents: -5 })).status).toBe(422);
    expect((await post({ user_id: alice.id })).status).toBe(422);
    const over = await post({ user_id: alice.id, amount_cents: 10_000 });
    expect(over.status).toBe(400);
    expect((await over.json()).error).toBe("over");

    const ok = await post({ user_id: alice.id, amount_cents: 200, note: "PayPal" });
    expect(ok.status).toBe(200);
    expect((await ok.json()).id).toMatch(/^po_/);
    expect((await t.db.query(`select amount_cents, paid_by from creator_payouts where user_id = $1`, [alice.id])).rows).toEqual([{ amount_cents: 200, paid_by: boss.id }]);
  });
});

describe("/api/admin/casting-prize", () => {
  const SEASON = "2027-01-01";

  it("refuses anyone but an admin", async () => {
    const someone = person();
    expect((await castingPrizeGet(get(`/api/admin/casting-prize?season=${SEASON}`, someone.cookie))).status).toBe(401);
    await character("ada", someone.id);
    await t.db.query(`insert into casting_prizes (season_id, character_id, votes, usd) values ($1, 'ada', 3, 10)`, [SEASON]);
    const res = await castingPrizePost(jsonRequest("/api/admin/casting-prize", { season: SEASON, action: "paid" }, { cookie: someone.cookie }));
    expect(res.status).toBe(401);
    expect((await t.db.query(`select paid_at from casting_prizes`)).rows[0].paid_at).toBeNull();
  });

  it("shows a season's prize, and marks a decided one paid once", async () => {
    const boss = await admin();
    const view = await castingPrizeGet(get(`/api/admin/casting-prize?season=${SEASON}`, boss.cookie));
    expect(view.status).toBe(200);
    expect(await view.json()).toMatchObject({ season_id: SEASON, standings: [], result: null });
    // A season that isn't a first-of-month falls back to the open one, never into the query as typed.
    const fallback = await (await castingPrizeGet(get("/api/admin/casting-prize?season=nope", boss.cookie))).json();
    expect(fallback.season_id).toMatch(/^\d{4}-\d{2}-01$/);

    const post = (body: unknown) => castingPrizePost(jsonRequest("/api/admin/casting-prize", body, { cookie: boss.cookie }));
    expect((await post({ season: SEASON, action: "paid" })).status).toBe(409); // nothing decided yet
    await character("ada", randomUUID());
    await t.db.query(`insert into casting_prizes (season_id, character_id, votes, usd) values ($1, 'ada', 3, 10)`, [SEASON]);
    // Held until an admin confirms it: it can't be paid before.
    expect((await post({ season: SEASON, action: "paid" })).status).toBe(409);
    expect((await post({ season: SEASON, action: "confirm" })).status).toBe(200);
    const paid = await post({ season: SEASON, action: "paid" });
    expect(paid.status).toBe(200);
    expect((await paid.json()).result).toMatchObject({ season_id: SEASON, character_id: "ada", paid_at: expect.any(String) });
    expect((await post({ season: SEASON, action: "paid" })).status).toBe(409);
  });

  it("turns away a malformed mark", async () => {
    const boss = await admin();
    const post = (body: unknown) => castingPrizePost(jsonRequest("/api/admin/casting-prize", body, { cookie: boss.cookie }));
    expect((await post({ season: "2027-01", action: "paid" })).status).toBe(422);
    expect((await post({ season: SEASON, action: "unpaid" })).status).toBe(422);
    expect((await post({ season: SEASON, action: "paid", extra: 1 })).status).toBe(422);
  });
});
