import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as openRoute } from "@/app/api/companion/route";
import { GET as viewRoute, POST as actRoute } from "@/app/api/companion/[id]/route";
import { DELETE as deleteMe } from "@/app/api/me/route";
import { POST as checkoutRoute } from "@/app/api/plans/checkout/route";
import { GET as plansRoute } from "@/app/api/plans/route";
import { POST as plansWebhook } from "@/app/api/webhooks/stripe-plans/route";
import { setCompanionModelForTests } from "@/lib/companion";
import { COMPANION_FAIR_USE_PER_MONTH, COMPANION_FREE_PER_DAY, companionAllowance, giveBackReply, pruneCompanionUsage, takeReply } from "@/lib/companion-plan";
import { COMPANION_WAY_BACK_REPLIES } from "@/lib/companion-shared";
import { setEmailSenderForTests, type EmailMessage } from "@/lib/email";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { grantPlan, planLink, planPrice, planState, plansOn, PLANS, prunePlanCheckouts, sendPlanReminders, subscriptionOwner, yearSaving } from "@/lib/paid-plans";
import { quotable, VIEWER_QUOTE_MAX, viewerQuote } from "@/lib/viewer-quotes";
import { invoicePeriodEnd, invoiceSubscription, paidAtLeast, RENEWAL_GRACE_MS, subscriptionEnding, subscriptionPeriodEnd } from "@/lib/stripe";
import { BASE_URL, FAKE_WEBHOOK_SECRET, signedInCookie, startTestDb, stripeSignature, TEST_SESSION_SECRET } from "./helpers";

vi.mock("@/lib/sets", async (orig) => ({ ...((await orig()) as object), inBackground: () => {} }));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});

const CAST = HOUSE_CHARACTERS[0];
const LINK = "https://buy.stripe.com/companion_live";
let down = false;
let sent: EmailMessage[] = [];

beforeEach(async () => {
  await t.reset();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
  vi.stubEnv("COMPANION_OPEN", "1");
  down = false;
  sent = [];
  setEmailSenderForTests(async (m) => {
    sent.push(m);
  });
  setCompanionModelForTests({
    async complete(messages) {
      const system = messages[0]?.content ?? "";
      if (system.startsWith("You check one message")) return `{"risk": false}`;
      if (system.startsWith("You are ")) {
        if (down) throw new Error("model down");
        return JSON.stringify({ messages: ["Tell me more."] });
      }
      return "{}";
    },
  });
});
afterEach(() => {
  vi.useRealTimers();
  setCompanionModelForTests(null);
  setEmailSenderForTests(null);
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const person = async (opts: { admin?: boolean } = {}) => {
  const id = crypto.randomUUID();
  if (opts.admin) await t.db.query("insert into admins (user_id) values ($1)", [id]);
  return { id, cookie: `${signedInCookie(id)}; bz_adult=1` };
};
const req = (path: string, body: unknown, cookie?: string, method = "POST") =>
  new Request(BASE_URL + path, { method, headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) }, ...(method === "GET" ? {} : { body: JSON.stringify(body) }) });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
async function openThread(cookie: string) {
  const res = await openRoute(req("/api/companion", { character_id: CAST.id }, cookie));
  return ((await res.json()) as Any).thread_id as string;
}
async function say(cookie: string, id: string, body: Record<string, unknown> = { action: "send", text: "hi" }) {
  const res = await actRoute(req(`/api/companion/${id}`, body, cookie), ctx(id));
  return { status: res.status, body: (await res.json()) as Any };
}
const usage = async (userId: string) => (await t.db.query<{ replies: number }>(`select replies from companion_usage where user_id = $1`, [userId])).rows[0]?.replies ?? 0;

describe("the free tier", () => {
  it("gives COMPANION_FREE_PER_DAY replies a day across every companion, the opener free, then the plan before the next message", async () => {
    vi.stubEnv("COMPANION_PLAN_LINK", LINK);
    const me = await person();
    const id = await openThread(me.cookie);
    // Opening (and its first message) doesn't count.
    expect(await usage(me.id)).toBe(0);
    const first = await say(me.cookie, id);
    expect(first.status).toBe(200);
    expect(first.body.allowance).toMatchObject({ unlimited: false, per_day: COMPANION_FREE_PER_DAY, left: COMPANION_FREE_PER_DAY - 1, on_sale: true, price: "$9.99 a month" });
    // Another reply counts too.
    expect((await say(me.cookie, id, { action: "regenerate" })).body.allowance.left).toBe(COMPANION_FREE_PER_DAY - 2);
    await t.db.query(`update companion_usage set replies = $2 where user_id = $1`, [me.id, COMPANION_FREE_PER_DAY - 1]);
    expect((await say(me.cookie, id)).status).toBe(200);
    const out = await say(me.cookie, id, { action: "send", text: "one more?" });
    expect(out.status).toBe(402);
    expect(out.body).toMatchObject({ error: "free_used_up", allowance: { left: 0 } });
    expect(out.body.message).toContain("Companion Plan ($9.99 a month)");
    // Nothing was kept of the refused message: it never went in.
    const view = (await (await viewRoute(req(`/api/companion/${id}`, null, me.cookie, "GET"), ctx(id))).json()) as Any;
    expect(view.view.messages.some((m: Any) => m.text === "one more?")).toBe(false);
    expect(view.allowance.left).toBe(0);
  });

  it("gives a reply back when none came, and says nothing of a plan that isn't on sale", async () => {
    vi.useFakeTimers({ now: new Date(), toFake: ["Date"] }); // one day (and month) throughout, even across 00:00 UTC
    const me = await person();
    const id = await openThread(me.cookie);
    down = true;
    expect((await say(me.cookie, id)).status).toBe(409);
    expect(await usage(me.id)).toBe(0);
    down = false;
    await t.db.query(`insert into companion_usage (user_id, day, replies) values ($1, $2, $3)
      on conflict (user_id, day) do update set replies = excluded.replies`, [me.id, new Date().toISOString().slice(0, 10), COMPANION_FREE_PER_DAY]);
    const out = await say(me.cookie, id);
    expect(out.status).toBe(402);
    expect(out.body.allowance.on_sale).toBe(false);
    expect(out.body.message).not.toContain("Companion Plan");
  });

  it("has a ceiling for everyone together, and taking none of yours when it's reached", async () => {
    vi.stubEnv("COMPANION_FREE_ALL_PER_DAY", "2");
    const a = await person();
    const b = await person();
    const ida = await openThread(a.cookie);
    const idb = await openThread(b.cookie);
    expect((await say(a.cookie, ida)).status).toBe(200);
    expect((await say(b.cookie, idb)).status).toBe(200);
    const busy = await say(b.cookie, idb);
    // A 4xx, so its words (and the plan's offer) arrive: a 503 reached people as Cloudflare's bare 504 (docs/hosting.md).
    expect(busy.status).toBe(429);
    expect(busy.body.error).toBe("free_busy");
    expect(await usage(b.id)).toBe(1);
  });

  it("doesn't count admins", async () => {
    const admin = await person({ admin: true });
    const id = await openThread(admin.cookie);
    const r = await say(admin.cookie, id);
    expect(r.body.allowance).toMatchObject({ unlimited: true, admin: true, left: null });
    expect(await usage(admin.id)).toBe(0);
  });
});

describe("a reply's ticket", () => {
  const NOW = new Date("2026-12-10T12:00:00Z");
  const TODAY = "2026-12-10";
  const ENV = { COMPANION_FREE_PER_DAY: "3", COMPANION_GUEST_REPLIES: "3", COMPANION_WAY_BACK: "1", RESEND_API_KEY: "re_x" };
  const counted = async (who: string) => (await t.db.query<{ n: number }>(`select coalesce(sum(replies), 0)::int as n from companion_usage where user_id = $1`, [who])).rows[0]?.n;
  const before = (who: string, day: string, replies: number) => t.db.query(`insert into companion_usage (user_id, day, replies) values ($1, $2, $3)`, [who, day, replies]);

  it.each([
    ["somebody new", {}, async () => {}, 3, "free_used_up"],
    ["somebody who used two yesterday", {}, (who: string) => before(who, "2026-12-09", 2), 3, "free_used_up"],
    ["a guest", { guest: true }, async () => {}, 3, "guest_used_up"],
    ["a guest who used two yesterday", { guest: true }, (who: string) => before(who, "2026-12-09", 2), 1, "guest_used_up"],
    [
      "a guest who gave an address",
      { guest: true },
      (who: string) => t.db.query(`insert into email_links (id, token_hash, user_id, email, kind, expires_at) values ($1, $1, $2, 'mara@example.com', 'way_back', '2027-01-10T12:00:00Z')`, [crypto.randomUUID(), who]),
      3 + COMPANION_WAY_BACK_REPLIES,
      "guest_used_up",
    ],
    ["a member close to the month's fair use", {}, (who: string) => grantPlan(t.db, who, "companion", "initial", { subscriptionId: "sub_1" }).then(() => before(who, "2026-12-02", COMPANION_FAIR_USE_PER_MONTH - 2)), 2, "fair_use"],
  ])("tells %s what a fresh look would, to the last reply they have", async (_, opts, was, replies, ending) => {
    const who = crypto.randomUUID();
    await was(who);
    const theirs = await counted(who);
    let taken = 0;
    let ticket = await takeReply(t.db, who, NOW, ENV, opts);

    while (ticket.ok) {
      taken++;
      expect(ticket).toMatchObject({ day: TODAY, counted: true });
      expect(ticket.allowance).toEqual(await companionAllowance(t.db, who, NOW, ENV, opts));
      expect(await counted(who)).toBe((theirs ?? 0) + taken);
      // What was read beside the last move is what the next one is taken from.
      ticket = await takeReply(t.db, who, NOW, ENV, { ...opts, allowance: ticket.allowance });
    }

    expect(ticket.error).toBe(ending);
    expect(ticket.allowance).toEqual(await companionAllowance(t.db, who, NOW, ENV, opts));
    expect(taken).toBe(replies);
    // The refusal took nothing, and everybody's count holds the free ones alone.
    expect(await counted(who)).toBe((theirs ?? 0) + taken);
    expect(await counted("*free*")).toBe(ending === "fair_use" ? 0 : taken);
  });

  it("keeps what somebody drew as a guest out of the day of the account they then make", async () => {
    const who = crypto.randomUUID();
    const row = async (id = who) => (await t.db.query<{ replies: number; as_guest: number }>(`select replies, as_guest from companion_usage where user_id = $1 and day = $2`, [id, TODAY])).rows[0];

    // A guest draws all three of theirs.
    for (let i = 0; i < 3; i++) expect((await takeReply(t.db, who, NOW, ENV, { guest: true })).ok).toBe(true);

    expect(await takeReply(t.db, who, NOW, ENV, { guest: true })).toMatchObject({ ok: false, error: "guest_used_up" });
    expect(await row()).toEqual({ replies: 3, as_guest: 3 });
    // The same person with an account now (it adopts the id): the day is theirs whole, and ends where an account's does.
    expect(await companionAllowance(t.db, who, NOW, ENV)).toMatchObject({ per_day: 3, left: 3 });

    for (const left of [2, 1, 0]) expect(await takeReply(t.db, who, NOW, ENV)).toMatchObject({ ok: true, allowance: { left } });

    expect(await takeReply(t.db, who, NOW, ENV)).toMatchObject({ ok: false, error: "free_used_up", allowance: { left: 0 } });
    expect(await row()).toEqual({ replies: 6, as_guest: 3 });
    expect(await counted("*free*")).toBe(6);

    // One of the account's given back leaves what the guest drew alone; a guest's own comes off both counts.
    await t.db.query(`update companion_usage set replies = 5 where user_id = $1 and day = $2`, [who, TODAY]);
    const again = await takeReply(t.db, who, NOW, ENV);

    if (!again.ok) throw new Error(again.error);

    await giveBackReply(t.db, who, again);
    expect(await row()).toEqual({ replies: 5, as_guest: 3 });
    const visitor = crypto.randomUUID();
    const first = await takeReply(t.db, visitor, NOW, ENV, { guest: true });

    if (!first.ok) throw new Error(first.error);

    expect(await row(visitor)).toEqual({ replies: 1, as_guest: 1 });
    await giveBackReply(t.db, visitor, first);
    expect(await row(visitor)).toEqual({ replies: 0, as_guest: 0 });
  });

  it("isn't counted for an admin, and one given back leaves everything as it was", async () => {
    const admin = (await person({ admin: true })).id;
    expect(await takeReply(t.db, admin, NOW, ENV)).toMatchObject({ ok: true, free: false, counted: false, allowance: { unlimited: true, left: null } });
    expect(await counted(admin)).toBe(0);

    const who = crypto.randomUUID();
    const as = await companionAllowance(t.db, who, NOW, ENV);
    const ticket = await takeReply(t.db, who, NOW, ENV);
    if (!ticket.ok) throw new Error(ticket.error);
    await giveBackReply(t.db, who, ticket);

    expect(await companionAllowance(t.db, who, NOW, ENV)).toEqual(as);
    expect(await counted("*free*")).toBe(0);
  });

  it("gives theirs back when everybody's have run out, and leaves everybody's alone when theirs have", async () => {
    const [a, b] = [crypto.randomUUID(), crypto.randomUUID()];
    const env = { ...ENV, COMPANION_FREE_ALL_PER_DAY: "4" };
    for (let i = 0; i < 3; i++) expect((await takeReply(t.db, a, NOW, env)).ok).toBe(true);
    // Out of their own: the count for everybody isn't touched.
    expect(await takeReply(t.db, a, NOW, env)).toMatchObject({ ok: false, status: 402, error: "free_used_up", allowance: { left: 0 } });
    expect(await counted("*free*")).toBe(3);
    expect((await takeReply(t.db, b, NOW, env)).ok).toBe(true);
    expect(await takeReply(t.db, b, NOW, env)).toMatchObject({ ok: false, status: 429, error: "free_busy", allowance: { left: 2 } });
    expect(await counted(b)).toBe(1);
    expect(await counted("*free*")).toBe(4);
  });

  it("takes a guest's back off both counts when everybody's have run out, and never marks a visitor's plan replies as a guest's", async () => {
    const row = async (id: string) => (await t.db.query<{ replies: number; as_guest: number }>(`select replies, as_guest from companion_usage where user_id = $1 and day = $2`, [id, TODAY])).rows[0];
    const [first, crowded, member] = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()];
    const env = { ...ENV, COMPANION_FREE_ALL_PER_DAY: "2" };

    // Two guests' replies are everybody's two for the day. The third is refused, and nothing of it stays counted.
    for (let i = 0; i < 2; i++) expect((await takeReply(t.db, first, NOW, env, { guest: true })).ok).toBe(true);

    expect(await takeReply(t.db, crowded, NOW, env, { guest: true })).toMatchObject({ ok: false, status: 429, error: "free_busy" });
    expect(await row(crowded)).toEqual({ replies: 0, as_guest: 0 });
    expect(await row(first)).toEqual({ replies: 2, as_guest: 2 });
    expect(await counted("*free*")).toBe(2);

    // A visitor who took the plan with no account: counted for the plan's fair use, never as a guest's, and given back as such.
    await grantPlan(t.db, member, "companion", "initial", { subscriptionId: "sub_visitor" });
    const paid = await takeReply(t.db, member, NOW, env, { guest: true });

    if (!paid.ok) throw new Error(paid.error);

    expect(paid).toMatchObject({ free: false, counted: true, allowance: { unlimited: true } });
    expect(paid.guest).toBeUndefined();
    expect(await row(member)).toEqual({ replies: 1, as_guest: 0 });
    await giveBackReply(t.db, member, paid);
    expect(await row(member)).toEqual({ replies: 0, as_guest: 0 });
    expect(await counted("*free*")).toBe(2);
  });

  it("never lets a count that went wrong give an account less than nothing used", async () => {
    // More marked as a guest's than counted at all can't come from the code; if a row ever says so, the account's day
    // reads as unused, not as a negative number that would hand out more than a day.
    const who = crypto.randomUUID();
    await t.db.query(`insert into companion_usage (user_id, day, replies, as_guest) values ($1, $2, 1, 4)`, [who, TODAY]);

    expect(await companionAllowance(t.db, who, NOW, ENV)).toMatchObject({ per_day: 3, left: 3 });
    expect(await takeReply(t.db, who, NOW, ENV)).toMatchObject({ ok: true, allowance: { left: 3 } });
  });

  it("is none at all where no reply is free", async () => {
    const who = crypto.randomUUID();
    expect(await takeReply(t.db, who, NOW, { ...ENV, COMPANION_FREE_PER_DAY: "0" })).toMatchObject({ ok: false, error: "free_used_up" });
    expect(await counted(who)).toBe(0);
  });
});

describe("the plan", () => {
  it("has no daily limit, under a fair use a month", async () => {
    vi.useFakeTimers({ now: new Date(), toFake: ["Date"] }); // one day (and month) throughout, even across 00:00 UTC
    const me = await person();
    await grantPlan(t.db, me.id, "companion", "initial", { subscriptionId: "sub_1" });
    const id = await openThread(me.cookie);
    await t.db.query(`insert into companion_usage (user_id, day, replies) values ($1, $2, $3)`, [me.id, new Date().toISOString().slice(0, 10), COMPANION_FREE_PER_DAY + 5]);
    const r = await say(me.cookie, id);
    expect(r.status).toBe(200);
    expect(r.body.allowance).toMatchObject({ unlimited: true, plan: "active", left: null });
    await t.db.query(`update companion_usage set replies = $2 where user_id = $1`, [me.id, COMPANION_FAIR_USE_PER_MONTH]);
    const capped = await say(me.cookie, id);
    expect(capped.status).toBe(429);
    expect(capped.body.error).toBe("fair_use");
  });

  it("stays on through a late renewal, ends on a cancel's date, and lapses", async () => {
    const now = new Date("2026-11-04T12:00:00Z");
    const end = new Date("2026-12-04T12:00:00Z");
    await grantPlan(t.db, "u1", "companion", "initial", { periodEnd: end }, now);
    expect((await planState(t.db, "u1", "companion", now)).status).toBe("active");
    // A renewal Stripe sends a day late: still on.
    expect((await planState(t.db, "u1", "companion", new Date(end.getTime() + RENEWAL_GRACE_MS / 2))).active).toBe(true);
    expect((await planState(t.db, "u1", "companion", new Date(end.getTime() + RENEWAL_GRACE_MS + 1000))).status).toBe("lapsed");
    await grantPlan(t.db, "u1", "companion", "cancel", {}, now);
    expect((await planState(t.db, "u1", "companion", now)).status).toBe("cancelled");
    // A cancelled plan has no grace.
    expect((await planState(t.db, "u1", "companion", new Date(end.getTime() + 1000))).active).toBe(false);
    await grantPlan(t.db, "u1", "companion", "resume", {}, now);
    expect((await planState(t.db, "u1", "companion", now)).status).toBe("active");
    await grantPlan(t.db, "u1", "companion", "expiry", {}, now);
    expect((await planState(t.db, "u1", "companion", now)).status).toBe("lapsed");
    // A resume never starts a plan: only a payment does.
    await grantPlan(t.db, "u2", "companion", "resume", { periodEnd: end }, now);
    expect((await planState(t.db, "u2", "companion", now)).status).toBe("none");
  });

  it("is on sale only with a live https link on production", () => {
    expect(planLink("companion", {})).toBeNull();
    expect(plansOn({ COMPANION_PLAN_LINK: LINK })).toBe(true);
    expect(planLink("companion", { COMPANION_PLAN_LINK: "http://buy.stripe.com/x" })).toBeNull();
    expect(planLink("companion", { COMPANION_PLAN_LINK: "https://buy.stripe.com/test_x", DEPLOY_ENV: "production" })).toBeNull();
    expect(planLink("companion", { COMPANION_PLAN_LINK: "https://buy.stripe.com/test_x" })).not.toBeNull();
  });
});

describe("subscribing", () => {
  const checkout = (body: unknown, cookie?: string) => checkoutRoute(req("/api/plans/checkout", body, cookie));
  const ok = { plan: "companion", attest: true, renews: true };

  it("needs an account, the 18+ gate and both boxes, and sends a random checkout id, never the person's", async () => {
    vi.stubEnv("COMPANION_PLAN_LINK", LINK);
    const me = await person();
    // A visitor may subscribe with no account since 2026-12-31 (tests/guest-checkout.test.ts): one with no session is
    // given one and asked again, and with GUEST_CHECKOUT=0 it needs an account, as it did.
    expect((await checkout(ok, "bz_adult=1")).status).toBe(409);
    vi.stubEnv("GUEST_CHECKOUT", "0");
    expect((await checkout(ok, "bz_adult=1")).status).toBe(401);
    vi.stubEnv("GUEST_CHECKOUT", "");
    expect((await checkout(ok, signedInCookie(me.id))).status).toBe(403);
    expect((await checkout({ ...ok, renews: false }, me.cookie)).status).toBe(422);
    const res = await checkout(ok, me.cookie);
    expect(res.status).toBe(200);
    const url = new URL(((await res.json()) as Any).url);
    expect(url.origin + url.pathname).toBe(LINK);
    const ref = url.searchParams.get("client_reference_id")!;
    expect(ref).not.toBe(me.id);
    expect((await t.db.query(`select user_id, plan from plan_checkouts where id = $1`, [ref])).rows[0]).toEqual({ user_id: me.id, plan: "companion" });
  });

  it("sells the year too (2026-12-09): its own link, the click remembered as a year, never while the plan is off sale", async () => {
    const me = await person();
    // Off sale: the yearly link is never offered alone.
    expect(planLink("companion", {}, "year")).toBeNull();
    expect(planLink("companion", { COMPANION_PLAN_LINK: LINK }, "year")?.href).toBe(PLANS.companion.year!.link);
    expect(planPrice("companion", {}, "year")).toBe("$59.99 a year");
    expect(yearSaving(999, 5999)).toBe(50);
    vi.stubEnv("COMPANION_PLAN_LINK", LINK);
    const res = await checkout({ ...ok, term: "year" }, me.cookie);
    expect(res.status).toBe(200);
    const url = new URL(((await res.json()) as Any).url);
    expect(url.origin + url.pathname).toBe(PLANS.companion.year!.link);
    const ref = url.searchParams.get("client_reference_id")!;
    expect((await t.db.query(`select plan, term from plan_checkouts where id = $1`, [ref])).rows[0]).toEqual({ plan: "companion", term: "year" });
    // Monthly stays the default.
    const month = new URL(((await (await checkout(ok, me.cookie)).json()) as Any).url);
    expect(month.origin + month.pathname).toBe(LINK);
  });

  it("is refused while the plan isn't on sale", async () => {
    const me = await person();
    expect((await checkout(ok, me.cookie)).status).toBe(409);
  });
});

describe("the webhook", () => {
  const post = (payload: string, sig: string) =>
    plansWebhook(new Request(BASE_URL + "/api/webhooks/stripe-plans", { method: "POST", headers: { "content-type": "application/json", "stripe-signature": sig }, body: payload }));
  const send = async (event: Record<string, unknown>) => {
    const payload = JSON.stringify(event);
    return post(payload, await stripeSignature(payload));
  };
  const on = () => {
    vi.stubEnv("COMPANION_PLAN_LINK", LINK);
    vi.stubEnv("STRIPE_PLANS_WEBHOOK_SECRET", FAKE_WEBHOOK_SECRET);
    vi.stubEnv("RESEND_API_KEY", "re_test");
    vi.stubEnv("STRIPE_PORTAL_LINK", "https://billing.stripe.com/p/login/abc");
  };
  async function subscribe(me: { id: string; cookie: string }) {
    const res = await checkoutRoute(req("/api/plans/checkout", { plan: "companion", attest: true, renews: true }, me.cookie));
    return new URL(((await res.json()) as Any).url).searchParams.get("client_reference_id")!;
  }

  it("404s until a plan is on sale, and refuses a bad signature", async () => {
    expect((await post("{}", "t=1,v1=00")).status).toBe(404);
    on();
    expect((await post("{}", "t=1,v1=deadbeef")).status).toBe(400);
  });

  it("starts the plan on a paid checkout, once, and sends the confirmation with how to cancel", async () => {
    on();
    const me = await person();
    const ref = await subscribe(me);
    const event = {
      id: "evt_1",
      type: "checkout.session.completed",
      data: { object: { id: "cs_1", mode: "subscription", payment_status: "paid", amount_total: 999, currency: "usd", client_reference_id: ref, subscription: "sub_1", customer_details: { email: "me@example.com" } } },
    };
    expect((await send(event)).status).toBe(200);
    expect((await planState(t.db, me.id, "companion")).status).toBe("active");
    expect(await subscriptionOwner(t.db, "sub_1")).toEqual({ userId: me.id, plan: "companion" });
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe("me@example.com");
    expect(sent[0].text).toContain("$9.99 a month, charged every month until you cancel");
    expect(sent[0].text).toContain("https://billing.stripe.com/p/login/abc");
    // The same event again changes nothing and sends nothing.
    expect((await send(event)).status).toBe(200);
    expect(sent).toHaveLength(1);
    // The page shows it.
    const plans = (await (await plansRoute(req("/api/plans", null, me.cookie, "GET"))).json()) as Any;
    expect(plans.plans[0]).toMatchObject({ plan: "companion", status: "active", active: true, manage: "https://billing.stripe.com/p/login/abc" });
    expect((await companionAllowance(t.db, me.id)).unlimited).toBe(true);
  });

  it("a paid yearly checkout runs a year, and its receipt says every year", async () => {
    on();
    const me = await person();
    const res = await checkoutRoute(req("/api/plans/checkout", { plan: "companion", term: "year", attest: true, renews: true }, me.cookie));
    const ref = new URL(((await res.json()) as Any).url).searchParams.get("client_reference_id")!;
    const before = Date.now();
    // A monthly price's worth isn't enough for a year's click.
    const cheap = { id: "evt_y0", type: "checkout.session.completed", data: { object: { id: "cs_y0", mode: "subscription", payment_status: "paid", amount_total: 999, currency: "usd", client_reference_id: ref, subscription: "sub_y0" } } };
    expect((await send(cheap)).status).toBe(200);
    expect((await planState(t.db, me.id, "companion")).status).toBe("none");
    await send({ id: "evt_y", type: "checkout.session.completed", data: { object: { id: "cs_y", mode: "subscription", payment_status: "paid", amount_total: 5999, currency: "usd", client_reference_id: ref, subscription: "sub_y", customer_details: { email: "me@example.com" } } } });
    const state = await planState(t.db, me.id, "companion");
    expect(state.status).toBe("active");
    expect(new Date(state.period_end!).getTime() - before).toBeGreaterThan(364 * 86_400_000);
    expect(sent.at(-1)!.text).toContain("$59.99 a year, charged every year until you cancel");
    expect(sent.at(-1)!.text).toContain("the end of the year you paid for");
  });

  it("a free trial (David, 2026-12-08): the $0 checkout starts the plan for the trial, and the first charge extends it", async () => {
    on();
    const me = await person();
    const ref = await subscribe(me);
    const before = Date.now();
    const trial = {
      id: "evt_trial",
      type: "checkout.session.completed",
      data: { object: { id: "cs_t", mode: "subscription", payment_status: "no_payment_required", amount_total: 0, currency: "usd", client_reference_id: ref, subscription: "sub_t", customer_details: { email: "me@example.com" } } },
    };
    expect((await send(trial)).status).toBe(200);
    const state = await planState(t.db, me.id, "companion");
    expect(state.status).toBe("active");
    // Through the trial's day, not a month.
    const end = new Date(state.period_end!).getTime();
    expect(end - before).toBeGreaterThan(23 * 3_600_000);
    expect(end - before).toBeLessThan(25 * 3_600_000);
    expect((await t.db.query<{ outcome: string }>(`select outcome from plan_events where event_id = 'evt_trial'`)).rows[0]?.outcome).toBe("trial");
    // The confirmation says it's a trial and when the first charge comes.
    expect(sent).toHaveLength(1);
    expect(sent[0].text).toContain("It starts with a free trial. The first charge, $9.99 a month, is on");
    // The trial ends and the card is charged: the first cycle invoice extends it a month.
    const monthOn = Math.floor((before + 32 * 86_400_000) / 1000);
    await send({ id: "evt_trial_paid", type: "invoice.paid", data: { object: { id: "in_t", billing_reason: "subscription_cycle", subscription: "sub_t", lines: { data: [{ period: { start: 1, end: monthOn } }] } } } });
    expect(new Date((await planState(t.db, me.id, "companion")).period_end!).getTime()).toBe(monthOn * 1000);
  });

  it("keeps an event whose grant failed for Stripe's retry, and grants it then (never marked done first)", async () => {
    // 2026-11-22 audit: the event was marked done before the grant, so a grant that threw was answered 200 on every retry.
    on();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const me = await person();
    const ref = await subscribe(me);
    const event = {
      id: "evt_fail",
      type: "checkout.session.completed",
      data: { object: { id: "cs_f", mode: "subscription", payment_status: "paid", amount_total: 999, currency: "usd", client_reference_id: ref, subscription: "sub_f", customer_details: { email: "me@example.com" } } },
    };
    // The plan can't be written: the grant throws.
    await t.db.query(`create function refuse_grant() returns trigger language plpgsql as $$ begin raise exception 'grant failed'; end $$`);
    await t.db.query(`create trigger refuse_grant before insert or update on plan_entitlements for each row execute function refuse_grant()`);
    try {
      expect((await send(event)).status).toBe(500);
    } finally {
      await t.db.query(`drop trigger refuse_grant on plan_entitlements`);
      await t.db.query(`drop function refuse_grant()`);
    }
    const outcome = async () => (await t.db.query<{ outcome: string }>(`select outcome from plan_events where event_id = 'evt_fail'`)).rows[0]?.outcome;
    expect(await outcome()).toBe("received");
    // Retried at once (the first attempt could still be running): come back later.
    expect((await send(event)).status).toBe(409);
    expect((await planState(t.db, me.id, "companion")).status).toBe("none");
    // Retried after the claim lapsed: granted, confirmed once, and marked.
    await t.db.query(`update plan_events set received_at = now() - interval '11 minutes' where event_id = 'evt_fail'`);
    expect((await send(event)).status).toBe(200);
    expect((await planState(t.db, me.id, "companion")).status).toBe("active");
    expect(await outcome()).toBe("initial");
    expect(sent).toHaveLength(1);
    // Done: a later delivery changes nothing.
    expect((await send(event)).status).toBe(200);
    expect(sent).toHaveLength(1);
  });

  it("ignores an unknown checkout, an unpaid one, and a test-mode event on production", async () => {
    on();
    const me = await person();
    const ref = await subscribe(me);
    const paid = { amount_total: 999, currency: "usd" };
    await send({ id: "evt_a", type: "checkout.session.completed", data: { object: { mode: "subscription", payment_status: "paid", ...paid, client_reference_id: "nobody", subscription: "sub_x" } } });
    await send({ id: "evt_b", type: "checkout.session.completed", data: { object: { mode: "subscription", payment_status: "unpaid", ...paid, client_reference_id: ref, subscription: "sub_x" } } });
    vi.stubEnv("DEPLOY_ENV", "production");
    await send({ id: "evt_c", livemode: false, type: "checkout.session.completed", data: { object: { mode: "subscription", payment_status: "paid", ...paid, client_reference_id: ref, subscription: "sub_x" } } });
    expect((await planState(t.db, me.id, "companion")).status).toBe("none");
  });

  it("a delayed payment method: the unpaid checkout and the first invoice start nothing; its async payment success starts the plan, once", async () => {
    on();
    const me = await person();
    const ref = await subscribe(me);
    const session = { id: "cs_d", mode: "subscription", amount_total: 999, currency: "usd", client_reference_id: ref, subscription: "sub_d", customer_details: { email: "me@example.com" } };
    // The bank debit is still on its way: the checkout completes unpaid.
    await send({ id: "evt_d1", type: "checkout.session.completed", data: { object: { ...session, payment_status: "unpaid" } } });
    expect((await planState(t.db, me.id, "companion")).status).toBe("none");
    // The first invoice is no renewal, paid or not: the checkout grants the first month.
    await send({ id: "evt_d2", type: "invoice.paid", data: { object: { id: "in_d", billing_reason: "subscription_create", subscription: "sub_d", lines: { data: [{ period: { start: 1, end: 2 } }] } } } });
    expect((await planState(t.db, me.id, "companion")).status).toBe("none");
    expect(sent).toHaveLength(0);
    // The debit cleared: Stripe sends the same session, paid.
    const succeeded = { id: "evt_d3", type: "checkout.session.async_payment_succeeded", data: { object: { ...session, payment_status: "paid" } } };
    expect((await send(succeeded)).status).toBe(200);
    expect((await planState(t.db, me.id, "companion")).status).toBe("active");
    expect(await subscriptionOwner(t.db, "sub_d")).toEqual({ userId: me.id, plan: "companion" });
    expect(sent).toHaveLength(1);
    expect((await send(succeeded)).status).toBe(200);
    expect(sent).toHaveLength(1);
  });

  it("counts a promotion code's discount as paid, never a cheaper link's price", () => {
    expect(paidAtLeast({ amount_total: 499, currency: "usd", total_details: { amount_discount: 500 } }, 999)).toBe(true);
    expect(paidAtLeast({ amount_total: 0, currency: "usd", total_details: { amount_discount: 999 } }, 999)).toBe(true);
    expect(paidAtLeast({ amount_total: 0, currency: "usd", total_details: { amount_discount: 499 } }, 999)).toBe(false);
    expect(paidAtLeast({ amount_total: 499, currency: "usd", total_details: { amount_discount: -900 } }, 999)).toBe(false);
    expect(paidAtLeast({ currency: "usd", total_details: { amount_discount: 999 } }, 999)).toBe(false);
  });

  it("starts no plan on a checkout that paid less than the plan's price, another currency, or no amount", async () => {
    // 2026-11-22 audit: any Payment Link in the account carries a checkout id, so a cheaper one could start the plan.
    on();
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const me = await person();
    const ref = await subscribe(me);
    const checkout = (id: string, paid: Record<string, unknown>) => ({
      id,
      type: "checkout.session.completed",
      data: { object: { id: `cs_${id}`, mode: "subscription", payment_status: "paid", client_reference_id: ref, subscription: `sub_${id}`, ...paid } },
    });
    const outcome = async (id: string) => (await t.db.query<{ outcome: string }>(`select outcome from plan_events where event_id = $1`, [id])).rows[0]?.outcome;
    for (const [id, paid] of [
      ["evt_cheap", { amount_total: 100, currency: "usd" }],
      ["evt_eur", { amount_total: 999, currency: "eur" }],
      ["evt_none", {}],
    ] as const) {
      expect((await send(checkout(id, paid))).status).toBe(200);
      expect(await outcome(id)).toBe("underpaid");
    }
    expect((await planState(t.db, me.id, "companion")).status).toBe("none");
    expect(sent).toHaveLength(0);
    expect(errors).toHaveBeenCalled();
    // The price the page shows is the floor: a dearer label raises it, and paying it starts the plan.
    vi.stubEnv("COMPANION_PLAN_PRICE", "$12 a month");
    expect((await send(checkout("evt_old", { amount_total: 999, currency: "usd" }))).status).toBe(200);
    expect(await outcome("evt_old")).toBe("underpaid");
    expect((await send(checkout("evt_full", { amount_total: 1200, currency: "USD" }))).status).toBe(200);
    expect((await planState(t.db, me.id, "companion")).status).toBe("active");
  });

  it("renews, cancels, resumes and ends, on the 2025-03-31 payload shapes and the older ones", async () => {
    on();
    const me = await person();
    await grantPlan(t.db, me.id, "companion", "initial", { subscriptionId: "sub_2" });
    const next = Math.floor(Date.UTC(2027, 0, 4) / 1000);
    // Renewal on the new shape: the subscription under parent, the period on the line.
    await send({
      id: "evt_r",
      type: "invoice.paid",
      data: { object: { id: "in_1", billing_reason: "subscription_cycle", parent: { subscription_details: { subscription: "sub_2" } }, lines: { data: [{ period: { end: next } }] } } },
    });
    expect((await planState(t.db, me.id, "companion")).period_end).toBe(new Date(next * 1000).toISOString());
    // Cancelled at the period's end (the period on the items).
    await send({ id: "evt_c", type: "customer.subscription.updated", data: { object: { id: "sub_2", status: "active", cancel_at_period_end: true, items: { data: [{ current_period_end: next }] } } } });
    expect((await planState(t.db, me.id, "companion", new Date(Date.UTC(2026, 11, 1)))).status).toBe("cancelled");
    // Changed their mind: on again.
    await send({ id: "evt_u", type: "customer.subscription.updated", data: { object: { id: "sub_2", status: "active", cancel_at_period_end: false, current_period_end: next } } });
    expect((await planState(t.db, me.id, "companion", new Date(Date.UTC(2026, 11, 1)))).status).toBe("active");
    await send({ id: "evt_d", type: "customer.subscription.deleted", data: { object: { id: "sub_2", status: "canceled" } } });
    expect((await planState(t.db, me.id, "companion")).status).toBe("lapsed");
    // The first invoice (subscription_create) isn't a renewal.
    await send({ id: "evt_f", type: "invoice.paid", data: { object: { id: "in_0", billing_reason: "subscription_create", subscription: "sub_2" } } });
    expect((await planState(t.db, me.id, "companion")).status).toBe("lapsed");
    // A cycle invoice delivered late, after the subscription was deleted, doesn't switch the plan back on.
    await send({ id: "evt_late", type: "invoice.paid", data: { object: { id: "in_2", billing_reason: "subscription_cycle", subscription: "sub_2", lines: { data: [{ period: { end: next + 2_592_000 } }] } } } });
    expect((await planState(t.db, me.id, "companion")).status).toBe("lapsed");
    const outcomes = (await t.db.query<{ outcome: string }>(`select outcome from plan_events order by received_at, event_id`)).rows.map((r) => r.outcome);
    expect(outcomes.sort()).toEqual(["cancel", "expiry", "ignored", "rebill", "rebill", "resume"].sort());
  });

  it("reads both API versions' fields", () => {
    expect(invoiceSubscription({ subscription: "sub_old" })).toBe("sub_old");
    expect(invoiceSubscription({ parent: { subscription_details: { subscription: "sub_new" } } })).toBe("sub_new");
    expect(invoicePeriodEnd({ lines: { data: [{ period: { end: 1800000000 } }] } })?.getTime()).toBe(1800000000 * 1000);
    expect(subscriptionPeriodEnd({ current_period_end: 1800000000 })?.getTime()).toBe(1800000000 * 1000);
    expect(subscriptionPeriodEnd({ items: { data: [{ current_period_end: 1800000001 }] } })?.getTime()).toBe(1800000001 * 1000);
    expect(subscriptionPeriodEnd({ cancel_at: 1800000002, current_period_end: 1800000000 })?.getTime()).toBe(1800000002 * 1000);
    expect(subscriptionEnding({ cancel_at_period_end: true })).toBe(true);
    expect(subscriptionEnding({ cancel_at: 1800000002 })).toBe(true);
    expect(subscriptionEnding({ cancel_at_period_end: false, cancel_at: null })).toBe(false);
  });
});

describe("the yearly reminder", () => {
  it("goes once on each anniversary to a running plan", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    const start = new Date("2025-10-01T00:00:00Z");
    const now = new Date("2026-11-04T00:00:00Z");
    await grantPlan(t.db, "u9", "companion", "initial", { email: "u9@example.com", periodEnd: new Date("2026-12-01T00:00:00Z") }, start);
    expect(await sendPlanReminders(t.db, now)).toBe(1);
    expect(sent[0].text).toContain("A yearly reminder");
    expect(await sendPlanReminders(t.db, now)).toBe(0);
    // A plan under a year old gets none.
    await grantPlan(t.db, "u10", "companion", "initial", { email: "u10@example.com" }, new Date("2026-06-01T00:00:00Z"));
    expect(await sendPlanReminders(t.db, now)).toBe(0);
  });
});

describe("deleting the account", () => {
  const del = (cookie: string, body: unknown) => deleteMe(req("/api/me", body, cookie, "DELETE"));

  it("says first that a renewing plan isn't stopped by it, deletes on purpose, and keeps the billing record", async () => {
    vi.stubEnv("STRIPE_PORTAL_LINK", "https://billing.stripe.com/p/login/test");
    const me = await person();
    await grantPlan(t.db, me.id, "companion", "initial", { subscriptionId: "sub_gone", email: "me@example.com" });
    const first = await del(me.cookie, { confirm: true });
    expect(first.status).toBe(409);
    expect(await first.json()).toMatchObject({ error: "plan_renews", manage: "https://billing.stripe.com/p/login/test" });
    expect((await del(me.cookie, { confirm: true, plan_renews: true })).status).toBe(200);
    // Stripe's later events still find it (a cancel in the portal, the end), and the yearly reminder still goes.
    expect(await subscriptionOwner(t.db, "sub_gone")).toEqual({ userId: me.id, plan: "companion" });
  });

  it("goes straight through once the plan is cancelled", async () => {
    const me = await person();
    await grantPlan(t.db, me.id, "companion", "initial", { subscriptionId: "sub_cancelled" });
    await grantPlan(t.db, me.id, "companion", "cancel", {});
    expect((await del(me.cookie, { confirm: true })).status).toBe(200);
  });
});

describe("pruning", () => {
  it("keeps this month's and last month's reply counts, and a week of Subscribe clicks", async () => {
    const me = await person();
    await t.db.query(`insert into companion_usage (user_id, day, replies) values ($1, '2026-09-30', 4), ($1, '2026-10-01', 5), ($1, '2026-11-03', 6)`, [me.id]);
    await pruneCompanionUsage(t.db, new Date("2026-11-04T12:00:00Z"));
    const days = (await t.db.query<{ day: string }>(`select day::text as day from companion_usage where user_id = $1 order by day`, [me.id])).rows;
    expect(days.map((r) => r.day)).toEqual(["2026-10-01", "2026-11-03"]);
    await t.db.query(
      `insert into plan_checkouts (id, user_id, plan, created_at) values ('old', $1, 'companion', now() - interval '8 days'), ('new', $1, 'companion', now() - interval '6 days')`,
      [me.id],
    );
    await prunePlanCheckouts(t.db);
    expect((await t.db.query<{ id: string }>(`select id from plan_checkouts`)).rows.map((r) => r.id)).toEqual(["new"]);
  });
});

describe("subscribers' texts on the show (lib/viewer-quotes.ts, 2026-12-09)", () => {
  it("quotes only a short, clean line with nothing that points back at them", () => {
    expect(quotable("Keep Sable, she actually listens to you.")).toBe("Keep Sable, she actually listens to you.");
    expect(quotable("hi")).toBeNull();
    expect(quotable("Call me on 555 123 4567 tonight please")).toBeNull();
    expect(quotable("follow me @somebody for more of this")).toBeNull();
    expect(quotable("check out https://example.com it is great")).toBeNull();
    expect(quotable("x".repeat(VIEWER_QUOTE_MAX + 1))).toBeNull();
  });

  it("reads a plan member's text to the lead only once they've switched it on", async () => {
    vi.stubEnv("COMPANION_PLAN_LINK", LINK);
    const me = await person();
    const id = await openThread(me.cookie);
    await grantPlan(t.db, me.id, "companion", "initial", { subscriptionId: "sub_q" });
    expect((await say(me.cookie, id, { action: "send", text: "Keep Sable, she actually listens to you." })).status).toBe(200);
    const since = new Date(Date.now() - 86_400_000);
    // Off until they turn it on.
    expect(await viewerQuote(t.db, CAST.id, since)).toBeNull();
    const on = await say(me.cookie, id, { action: "quote", on: true });
    expect(on.status).toBe(200);
    expect(on.body.view.quote_ok).toBe(true);
    expect((await viewerQuote(t.db, CAST.id, since))?.text).toBe("Keep Sable, she actually listens to you.");
    // A lapsed plan isn't quoted.
    await grantPlan(t.db, me.id, "companion", "expiry", { subscriptionId: "sub_q" });
    expect(await viewerQuote(t.db, CAST.id, since)).toBeNull();
  });
});
