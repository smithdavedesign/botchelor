// Buying a date pack with no account (lib/guest-checkout.ts, lib/purchases.ts; David, 2026-12-29: "Agree to" checkout
// for guests). The purchase's one proof is the cookie of the browser that paid, so these pin who may start one, that it
// works there at once, the three ways it's kept, and that no email's link takes a paid id, or a paying browser, anywhere.
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as loginRoute } from "@/app/api/auth/login/route";
import { POST as registerRoute } from "@/app/api/auth/register/route";
import { POST as resetRoute } from "@/app/api/auth/reset/route";
import { POST as checkoutRoute } from "@/app/api/checkout/route";
import { POST as planCheckoutRoute } from "@/app/api/plans/checkout/route";
import { GET as plansRoute } from "@/app/api/plans/route";
import { episodeAllowance } from "@/lib/allowance";
import { PACKS } from "@/lib/catalog";
import { setEmailSenderForTests, type EmailMessage } from "@/lib/email";
import { readLink } from "@/lib/email-links";
import { isWebIdentity } from "@/lib/auth";
import { boughtAsGuest, isUnkeptBuyer } from "@/lib/guest-checkout";
import { guestOpening } from "@/lib/companion";
import { companionAllowance, guestLeft } from "@/lib/companion-plan";
import { closeForMinor } from "@/lib/minor-flags";
import { confirmGuestPack, PACK_CONFIRMATION, packEmail } from "@/lib/pack-email";
import { grantPlan, planEmail, planState, renewsUnderAnother } from "@/lib/paid-plans";
import { bringPurchases } from "@/lib/purchases";
import { inactiveIdentities, INACTIVE_IDENTITY_DAYS } from "@/lib/retention";
import { api, checkoutEvent, newSessionId, openPayments, startTestDb, stripeSignature } from "./helpers";
import { Browser, closeSite, guestWithLink, member, noAccounts, openSite, PASSWORD, secretIn, type Answer, type Site } from "./email-link-kit";

const PACK = PACKS[0];

let t: Awaited<ReturnType<typeof startTestDb>>;
let mail: EmailMessage[];
let counted: Site["counted"];

beforeAll(async () => {
  t = await startTestDb();
});

afterAll(async () => {
  await t.close();
});

beforeEach(async () => {
  await t.reset();
  await noAccounts(t.db);
  ({ mail, counted } = openSite());
  openPayments(vi.stubEnv);
});

afterEach(() => {
  closeSite();
});

/** A visitor with a signed session and no account, on a browser of their own. */
const visitor = () => {
  const id = randomUUID();

  return { id, browser: new Browser().as({ uid: id, authenticated: false }).confirm18() };
};

const pressBuy = (browser: Browser): Promise<Answer> => browser.read(checkoutRoute(browser.request("/api/checkout", { sku: PACK.sku, attest: true })));

/** Stripe saying the order of this checkout link was paid. */
async function pay(url: string): Promise<void> {
  const orderId = new URL(url).searchParams.get("client_reference_id");
  const payload = checkoutEvent({ id: newSessionId(), client_reference_id: orderId, amount_total: PACK.price_cents });
  const res = await api.stripeWebhook(payload, await stripeSignature(payload));

  expect(res.status).toBe(200);
}

/** A visitor who pressed Buy and paid. */
async function buyer() {
  const who = visitor();
  const asked = await pressBuy(who.browser);

  expect(asked.status).toBe(200);
  await pay(String(asked.body.url));

  return who;
}

const ordersOf = async (id: string) => (await t.db.query<{ status: string }>(`select status from orders where user_id = $1 order by created_at`, [id])).rows.map((r) => r.status);

describe("a visitor buys a pack with no account", () => {
  it("gets Stripe's link, and the dates are theirs in that browser once it's paid", async () => {
    const who = visitor();
    const asked = await pressBuy(who.browser);

    expect(asked.status).toBe(200);
    expect(asked.body).toMatchObject({ guest: true });
    expect(String(asked.body.url)).toContain("client_reference_id=");
    expect(await ordersOf(who.id)).toEqual(["pending"]);
    expect(counted("guest_checkout_started")).toEqual([{ sku: PACK.sku }]);
    // Not theirs before the webhook says so.
    expect(await boughtAsGuest(t.db, who.id)).toBeNull();

    await pay(String(asked.body.url));
    expect(await ordersOf(who.id)).toEqual(["paid"]);
    expect((await episodeAllowance(t.db, who.id)).pack_left).toBe(PACK.episodes);
    expect(await boughtAsGuest(t.db, who.id)).toEqual({ dates: PACK.episodes, films: 0, plan: false });
  });

  it("makes no order for a browser that sent no session: it's given one, and the same press again goes through", async () => {
    const fresh = new Browser();
    const first = await pressBuy(fresh);

    expect(first.status).toBe(409);
    expect(first.body.error).toBe("session_started");
    expect((await t.db.query(`select 1 from orders`)).rows).toEqual([]);
    expect(fresh.session).toMatchObject({ authenticated: false });

    const again = await pressBuy(fresh);

    expect(again.status).toBe(200);
    expect(await ordersOf(fresh.session!.uid)).toEqual(["pending"]);
  });

  it("asks for an account first, as before, with GUEST_CHECKOUT=0", async () => {
    vi.stubEnv("GUEST_CHECKOUT", "0");
    const refused = await pressBuy(visitor().browser);

    expect(refused.status).toBe(401);
    expect(refused.body).toMatchObject({ error: "account_required", signin: "/account?next=%2Fshop" });
    expect((await t.db.query(`select 1 from orders`)).rows).toEqual([]);
  });

  it("refuses an agent's id, somebody who said they're under 18, and a seventh try in an hour from one connection", async () => {
    const agent = visitor();
    await t.db.query(`insert into agent_handles (agent_id, handle) values ($1, 'buyerbot')`, [agent.id]);
    expect((await pressBuy(agent.browser)).status).toBe(403);

    const young = visitor();
    await closeForMinor(t.db, young.id, "companion");
    expect(await pressBuy(young.browser)).toMatchObject({ status: 403, body: { error: "adults_only" } });

    const keen = visitor();

    for (let n = 0; n < 6; n++) expect((await pressBuy(keen.browser)).status).toBe(200);
    expect(await pressBuy(keen.browser)).toMatchObject({ status: 429, body: { error: "rate_limited" } });
    expect((await t.db.query(`select 1 from orders where user_id = any($1)`, [[agent.id, young.id]])).rows).toEqual([]);
  });
});

describe("keeping what was bought", () => {
  it("making an account in the browser that paid keeps it: the account is that same visitor", async () => {
    const who = await buyer();

    expect(await isUnkeptBuyer(t.db, who.id)).toBe(true);
    const made = await who.browser.read(registerRoute(who.browser.request("/api/auth/register", { handle: "keeper", password: PASSWORD, attest: true })));

    expect(made.status).toBeLessThan(300);
    expect(who.browser.session).toEqual(expect.objectContaining({ uid: who.id, authenticated: true }));
    expect(await ordersOf(who.id)).toEqual(["paid"]);
    expect(await isUnkeptBuyer(t.db, who.id)).toBe(false);
    expect(await boughtAsGuest(t.db, who.id)).toBeNull();
  });

  it("signing in to an account they already had takes the purchase with it, once", async () => {
    const old = await member(t.db, "oldhand");
    const who = await buyer();
    // One of the pack's dates is used, and an admin once gave this visitor two more.
    await t.db.query(`insert into pack_episode_usage (user_id, used) values ($1, 1)`, [who.id]);
    await t.db.query(`insert into token_grants (id, user_id, episodes, granted_by) values ($1, $2, 2, $3)`, [randomUUID(), who.id, old.id]);
    const before = (await episodeAllowance(t.db, who.id)).pack_left;

    const signedIn = await who.browser.read(loginRoute(who.browser.request("/api/auth/login", { handle: "oldhand", password: PASSWORD })));

    expect(signedIn.status).toBe(200);
    expect(who.browser.session).toEqual(expect.objectContaining({ uid: old.id, authenticated: true }));
    expect(await ordersOf(who.id)).toEqual([]);
    expect(await ordersOf(old.id)).toEqual(["paid"]);
    expect((await episodeAllowance(t.db, old.id)).pack_left).toBe(before);
    expect((await episodeAllowance(t.db, who.id)).pack_left).toBe(0);
    expect(counted("purchases_brought")).toEqual([{ orders: 1 }]);
    // Nothing is left to move, and nothing doubles.
    expect(await bringPurchases(t.db, who.id, old.id)).toBe(0);
    expect((await episodeAllowance(t.db, old.id)).pack_left).toBe(before);
  });

  it("an order still unpaid moves too, so a payment that lands after the sign-in is the account's", async () => {
    const old = await member(t.db, "latepayer");
    const who = visitor();
    const asked = await pressBuy(who.browser);

    await who.browser.read(loginRoute(who.browser.request("/api/auth/login", { handle: "latepayer", password: PASSWORD })));
    await pay(String(asked.body.url));

    expect(await ordersOf(old.id)).toEqual(["paid"]);
    expect((await episodeAllowance(t.db, old.id)).pack_left).toBe(PACK.episodes);
  });

  it("moves nothing out of an account, into an id that is none, or from an agent's id", async () => {
    const a = await member(t.db, "first");
    const b = await member(t.db, "second");
    await t.db.query(`insert into orders (id, user_id, sku, kind, amount_cents, currency, status, episodes, paid_at) values ($1, $2, $3, 'episode_pack', $4, 'usd', 'paid', $5, now())`, [randomUUID(), a.id, PACK.sku, PACK.price_cents, PACK.episodes]);

    expect(await bringPurchases(t.db, a.id, b.id)).toBe("refused");
    const who = await buyer();

    expect(await bringPurchases(t.db, who.id, randomUUID())).toBe("refused");
    expect(await bringPurchases(t.db, who.id, "not-an-id")).toBe(0);
    await t.db.query(`insert into agent_handles (agent_id, handle) values ($1, 'paidbot')`, [who.id]);
    expect(await bringPurchases(t.db, who.id, b.id)).toBe("refused");
    expect(await ordersOf(a.id)).toEqual(["paid"]);
    expect(await ordersOf(who.id)).toEqual(["paid"]);
  });
});

describe("what a visitor's id is, once it has bought", () => {
  it("is refused as an agent's id: nobody spends a buyer's dates over MCP, or turns their id into an agent's", async () => {
    const looker = visitor();

    expect(await isWebIdentity(t.db, looker.id)).toBe(false);
    await pressBuy(looker.browser);
    expect(await isWebIdentity(t.db, looker.id)).toBe(true);
  });

  it("buys signed in once its id is an account's: a visitor's cookie that outlived that makes no order", async () => {
    const who = visitor();

    await t.db.query(`insert into accounts (user_id, email) values ($1, 'made-elsewhere@example.com')`, [who.id]);
    expect(await pressBuy(who.browser)).toMatchObject({ status: 401, body: { error: "account_required" } });
    expect(await ordersOf(who.id)).toEqual([]);
  });

  it("isn't kept past the expiry by a Buy that was never paid, and is by one that was", async () => {
    const long = `${INACTIVE_IDENTITY_DAYS + 30} days`;

    const old = async () => {
      const who = await guestWithLink(t.db, mail, `${randomUUID()}@example.com`);

      await t.db.query(`update companion_threads set created_at = now() - interval '${long}', last_at = now() - interval '${long}' where user_id = $1`, [who.id]);
      await t.db.query(`update companion_messages set created_at = now() - interval '${long}' where thread_id = $1`, [who.thread]);

      return who;
    };

    const looked = await old();
    const paid = await old();

    await pressBuy(looked.browser);
    await pay(String((await pressBuy(paid.browser)).body.url));
    await t.db.query(`update orders set created_at = now() - interval '${long}', paid_at = paid_at - interval '${long}'`);
    const due = await inactiveIdentities(t.db);

    expect(due).toContain(looked.id);
    expect(due).not.toContain(paid.id);
  });
});

describe("no email's link takes a paid id, or a paying browser, anywhere", () => {
  it("a buyer's chat link acts only in the browser that holds their id: elsewhere it's held, and stays good", async () => {
    const who = await guestWithLink(t.db, mail, "buyer@example.com");
    const asked = await pressBuy(who.browser);

    await pay(String(asked.body.url));
    const elsewhere = await new Browser().confirm18().press(who.secret);

    expect(elsewhere).toMatchObject({ status: 409, body: { error: "held" } });
    expect((await readLink(t.db, who.secret, new Date()))?.live).toBe(true);
    expect((await t.db.query(`select 1 from accounts where user_id = $1`, [who.id])).rows).toEqual([]);
    expect(counted("link_held")).toEqual([{ why: "held", kind: "way_back" }]);

    // Nor in a browser signed in to some account, which would bring the chat in and sign the buyer out.
    const other = await member(t.db, "bystander");

    expect(await other.browser.press(who.secret)).toMatchObject({ status: 409, body: { error: "held" } });
    expect(who.browser.session).toEqual(expect.objectContaining({ uid: who.id, authenticated: false }));

    // In their own browser it makes their id the account, purchase and all.
    const own = await who.browser.press(who.secret);

    expect(own.status).toBe(200);
    expect(who.browser.session).toEqual(expect.objectContaining({ uid: who.id, authenticated: true }));
    expect(await ordersOf(who.id)).toEqual(["paid"]);
  });

  it("their own link, in their own browser, to an address that already has an account: signed in to it, and the purchase goes along", async () => {
    const theirs = await member(t.db, "hadone", "mine@example.com");
    const who = await guestWithLink(t.db, mail, "mine@example.com");

    await pay(String((await pressBuy(who.browser)).body.url));
    await t.db.query(`insert into pack_episode_usage (user_id, used) values ($1, 2)`, [who.id]);

    // Anywhere else it is held, as any buyer's link.
    expect(await new Browser().confirm18().press(who.secret)).toMatchObject({ status: 409, body: { error: "held" } });
    const pressed = await who.browser.press(who.secret);

    expect(pressed.status).toBe(200);
    expect(who.browser.session).toEqual(expect.objectContaining({ uid: theirs.id, authenticated: true }));
    expect(await ordersOf(who.id)).toEqual([]);
    expect(await ordersOf(theirs.id)).toEqual(["paid"]);
    expect((await episodeAllowance(t.db, theirs.id)).pack_left).toBe((PACK.episodes ?? 0) - 2);
  });

  it("a Buy that was pressed and never paid holds nothing: the chat still opens on another device", async () => {
    const who = await guestWithLink(t.db, mail, "looker@example.com");

    expect((await pressBuy(who.browser)).status).toBe(200);
    expect(await isUnkeptBuyer(t.db, who.id)).toBe(false);
    expect((await new Browser().confirm18().press(who.secret)).status).toBe(200);
  });

  it("a link to somebody else's account doesn't sign a paying browser in as them: keep it first", async () => {
    const who = await buyer();
    // Somebody sends them the sign-in link to an account of their own.
    const theirs = await member(t.db, "sender", "sender@example.com");
    await t.db.query(`update accounts set password_hash = null, handle = null, handle_display = null where user_id = $1`, [theirs.id]);
    expect((await new Browser().emailMeALink("sender@example.com")).status).toBe(200);
    const secret = secretIn(mail[mail.length - 1]);

    const pressed = await who.browser.press(secret);

    expect(pressed).toMatchObject({ status: 409, body: { error: "keep_first", href: "/account" } });
    expect(who.browser.session).toEqual(expect.objectContaining({ uid: who.id, authenticated: false }));
    expect(await ordersOf(who.id)).toEqual(["paid"]);
    expect(await ordersOf(theirs.id)).toEqual([]);
    expect((await readLink(t.db, secret, new Date()))?.live).toBe(true);
    // The same link in a browser that bought nothing signs in as it always did.
    expect((await new Browser().confirm18().press(secret)).status).toBe(200);
  });

  it("nor does a password reset: the link is left as it was", async () => {
    const who = await buyer();
    const answer = await who.browser.read(resetRoute(who.browser.request("/api/auth/reset", { t: "x".repeat(43), password: PASSWORD })));

    expect(answer).toMatchObject({ status: 409, body: { error: "keep_first" } });
    expect(who.browser.session).toEqual(expect.objectContaining({ uid: who.id, authenticated: false }));
  });
});

describe("a pack's confirmation, to the address a buyer with no account gave Stripe", () => {
  const ADDRESS = "buyer@example.com";

  /** Stripe saying this checkout was paid, with the address typed on its page (`absent`: no customer_details at all). */
  async function payAs(url: string, email: string | number | null, sessionId = newSessionId()): Promise<string> {
    const paid = { id: sessionId, client_reference_id: new URL(url).searchParams.get("client_reference_id"), amount_total: PACK.price_cents };
    const payload = checkoutEvent(email === "absent" ? paid : { ...paid, customer_details: { email } });
    const res = await api.stripeWebhook(payload, await stripeSignature(payload));

    expect(res.status).toBe(200);

    return payload;
  }

  const confirmations = () => mail.filter((m) => m.subject === "Your dates on Botchelor");
  const rows = async (sql: string, params: string[]) => (await t.db.query<{ n: number }>(`select count(*)::int as n from ${sql}`, params)).rows[0].n;
  const logged = (id: string) => rows(`email_sends where user_id = $1 and kind = $2`, [id, PACK_CONFIRMATION]);

  it("says where the dates are and how to keep them, once, and keeps the address nowhere", async () => {
    vi.stubEnv("CONTACT_EMAIL", "support@botchelor.test");
    const who = visitor();
    const asked = await pressBuy(who.browser);
    const payload = await payAs(String(asked.body.url), ` ${ADDRESS.toUpperCase()} `);

    expect(confirmations()).toHaveLength(1);
    const [sent] = confirmations();

    expect(sent.to).toBe(ADDRESS);
    // It says "reply to this email": a reply has to reach the support address, not the sender's.
    expect(sent.replyTo).toBe("support@botchelor.test");
    expect(sent.text).toContain(`${PACK.episodes} more dates`);
    expect(sent.text).toContain("for $4.00");
    expect(sent.text).toContain("the browser you pressed Buy in");
    expect(sent.text).toContain("/account");
    expect(sent.text).toContain("/terms#buy");
    expect(sent.html).toContain("/account");
    expect(await logged(who.id)).toBe(1);

    // Stripe delivers the same event again: nothing more is granted, and nothing more is sent.
    expect((await api.stripeWebhook(payload, await stripeSignature(payload))).status).toBe(200);
    expect(confirmations()).toHaveLength(1);
    expect((await episodeAllowance(t.db, who.id)).pack_left).toBe(PACK.episodes);

    // The address is used and not kept: no account, no email setting, no row of any table the buyer has holds it.
    expect(await rows(`accounts where lower(email) = $1`, [ADDRESS])).toBe(0);
    expect(await rows(`email_prefs where lower(email) = $1`, [ADDRESS])).toBe(0);
    expect(await isUnkeptBuyer(t.db, who.id)).toBe(true);
  });

  it("sends a second confirmation for a second payment on the same link", async () => {
    const who = visitor();
    const asked = await pressBuy(who.browser);

    await payAs(String(asked.body.url), ADDRESS);
    await payAs(String(asked.body.url), ADDRESS);

    expect(confirmations()).toHaveLength(2);
    expect((await episodeAllowance(t.db, who.id)).pack_left).toBe(2 * (PACK.episodes ?? 0));
  });

  it("sends nothing to somebody who bought signed in: their dates follow them already", async () => {
    const who = await member(t.db, "paying_member");
    const asked = await pressBuy(who.browser);

    await payAs(String(asked.body.url), ADDRESS);

    expect(confirmations()).toHaveLength(0);
    expect((await episodeAllowance(t.db, who.id)).pack_left).toBe(PACK.episodes);
  });

  it("grants the dates and sends nothing when Stripe gives no address, or one that isn't an address", async () => {
    for (const email of ["absent", null, "", "not an address", 42]) {
      const who = visitor();
      const asked = await pressBuy(who.browser);

      await payAs(String(asked.body.url), email);

      expect((await episodeAllowance(t.db, who.id)).pack_left).toBe(PACK.episodes);
    }

    expect(confirmations()).toHaveLength(0);
  });

  it("grants the dates whatever Stripe's customer_details looks like: the address is for an email, never a reason to refuse a payment", async () => {
    for (const details of ["text", 7, [], [ADDRESS], { email: { nested: ADDRESS } }, null]) {
      const who = visitor();
      const asked = await pressBuy(who.browser);
      const orderId = new URL(String(asked.body.url)).searchParams.get("client_reference_id");
      const payload = checkoutEvent({ id: newSessionId(), client_reference_id: orderId, amount_total: PACK.price_cents, customer_details: details });

      expect((await api.stripeWebhook(payload, await stripeSignature(payload))).status, JSON.stringify(details)).toBe(200);
      expect((await episodeAllowance(t.db, who.id)).pack_left, JSON.stringify(details)).toBe(PACK.episodes);
    }

    expect(confirmations()).toHaveLength(0);
  });

  it("never writes to an address whose owner turned our email off", async () => {
    await t.db.query(`insert into email_prefs (user_id, email, status, confirmed_at) values ($1, $2, 'off', now())`, [randomUUID(), ADDRESS]);
    const who = visitor();
    const asked = await pressBuy(who.browser);

    await payAs(String(asked.body.url), ADDRESS);

    expect(confirmations()).toHaveLength(0);
    expect(await logged(who.id)).toBe(0);
    expect((await episodeAllowance(t.db, who.id)).pack_left).toBe(PACK.episodes);
  });

  it("still grants, and still answers Stripe 200, when the email can't be sent", async () => {
    setEmailSenderForTests(async () => {
      throw new Error("the mail provider is down");
    });
    const silenced = vi.spyOn(console, "error").mockImplementation(() => {});
    const warned = vi.spyOn(console, "warn").mockImplementation(() => {});
    const who = visitor();
    const asked = await pressBuy(who.browser);

    await payAs(String(asked.body.url), ADDRESS);

    expect((await episodeAllowance(t.db, who.id)).pack_left).toBe(PACK.episodes);
    expect(await logged(who.id)).toBe(0);
    expect(warned.mock.calls.flat().join(" ")).toContain("no pack confirmation");
    silenced.mockRestore();
    warned.mockRestore();
  });

  it("still grants, and still answers Stripe 200, when the confirmation's own step throws", async () => {
    const silenced = vi.spyOn(console, "error").mockImplementation(() => {});
    const warned = vi.spyOn(console, "warn").mockImplementation(() => {});
    const who = visitor();
    const asked = await pressBuy(who.browser);

    // The table the confirmation reads is gone, as after a bad deploy: the grant doesn't read it, the email's step does.
    await t.db.query(`alter table email_prefs rename to email_prefs_gone`);

    try {
      await payAs(String(asked.body.url), ADDRESS);
    } finally {
      await t.db.query(`alter table email_prefs_gone rename to email_prefs`);
    }

    expect((await episodeAllowance(t.db, who.id)).pack_left).toBe(PACK.episodes);
    expect(confirmations()).toHaveLength(0);
    expect(silenced.mock.calls.flat().join(" ")).toContain("[soft] stripe: pack confirmation");
    expect(warned.mock.calls.flat().join(" ")).toContain("no pack confirmation");
    silenced.mockRestore();
    warned.mockRestore();
  });

  it("waits for a payment that clears later: nothing on the unpaid completion, one email when it succeeds", async () => {
    const who = visitor();
    const asked = await pressBuy(who.browser);
    const paid = { id: newSessionId(), client_reference_id: new URL(String(asked.body.url)).searchParams.get("client_reference_id"), amount_total: PACK.price_cents, customer_details: { email: ADDRESS } };
    const deliver = async (payload: string) => (await api.stripeWebhook(payload, await stripeSignature(payload))).status;

    expect(await deliver(checkoutEvent({ ...paid, payment_status: "unpaid" }))).toBe(200);
    expect(confirmations()).toHaveLength(0);
    expect(await deliver(checkoutEvent(paid, "checkout.session.async_payment_succeeded"))).toBe(200);
    expect(confirmations()).toHaveLength(1);
    expect((await episodeAllowance(t.db, who.id)).pack_left).toBe(PACK.episodes);
  });

  it("still writes to an address somebody else marked off without confirming it was theirs", async () => {
    await t.db.query(`insert into email_prefs (user_id, email, status, confirmed_at) values ($1, $2, 'off', null)`, [randomUUID(), ADDRESS]);
    const who = visitor();
    const asked = await pressBuy(who.browser);

    await payAs(String(asked.body.url), ADDRESS);

    expect(confirmations()).toHaveLength(1);
  });

  it("stops once the buyer has an account: a second payment on the link sends nothing more", async () => {
    const who = visitor();
    const asked = await pressBuy(who.browser);

    await payAs(String(asked.body.url), ADDRESS);
    const made = await who.browser.read(registerRoute(who.browser.request("/api/auth/register", { handle: "kept_it", password: PASSWORD, attest: true })));

    expect(made.status).toBeLessThan(300);
    await payAs(String(asked.body.url), ADDRESS);

    expect(confirmations()).toHaveLength(1);
    expect((await episodeAllowance(t.db, who.id)).pack_left).toBe(2 * (PACK.episodes ?? 0));
  });

  it("is only about packs: another kind of order, or a session that paid for nothing, sends nothing", async () => {
    const who = visitor();

    expect(await confirmGuestPack(t.db, { sessionId: newSessionId(), email: ADDRESS, amountTotal: 400, currency: "usd" })).toBe("no_pack");
    await t.db.query(
      `insert into orders (id, user_id, sku, kind, amount_cents, currency, status, stripe_session_id, paid_at) values ($1, $2, 'frame_gold', 'frame', 300, 'usd', 'paid', 'cs_test_frame', now())`,
      [randomUUID(), who.id],
    );
    expect(await confirmGuestPack(t.db, { sessionId: "cs_test_frame", email: ADDRESS, amountTotal: 300, currency: "usd" })).toBe("no_pack");
    expect(confirmations()).toHaveLength(0);
  });

  it("reads right for one date and with no price", () => {
    const one = packEmail({ dates: 1, price: null, base: "https://example.test" });

    expect(one.text).toContain("This confirms 1 more date on Botchelor.");
    expect(one.html).not.toContain("<script");
    expect(one.html).toContain('href="https://example.test/account"');
  });
});

describe("the Companion Plan with no account", () => {
  const PLAN_LINK = "https://buy.stripe.com/test_botchelorCompanionPlan";
  const NOW = new Date();
  const inDays = (n: number) => new Date(NOW.getTime() + n * 24 * 60 * 60 * 1000);

  beforeEach(() => {
    vi.stubEnv("COMPANION_PLAN_LINK", PLAN_LINK);
    vi.stubEnv("STRIPE_ALLOW_TEST_LINK", "1");
  });

  const subscribe = (browser: Browser): Promise<Answer> =>
    browser.read(planCheckoutRoute(browser.request("/api/plans/checkout", { plan: "companion", term: "month", attest: true, renews: true })));

  /** Stripe's word that the subscription started, as the plans webhook applies it. */
  const started = (id: string, sub = `sub_${randomUUID().slice(0, 8)}`) => grantPlan(t.db, id, "companion", "initial", { periodEnd: inDays(30), subscriptionId: sub, email: "paid-with@example.com" }, NOW);

  it("a visitor subscribes on their own session, and their messages have no limit once Stripe says it started", async () => {
    const who = visitor();
    const asked = await subscribe(who.browser);

    expect(asked.status).toBe(200);
    expect(asked.body).toMatchObject({ guest: true });
    expect(String(asked.body.url)).toContain("client_reference_id=");
    expect((await t.db.query(`select 1 from plan_checkouts where user_id = $1`, [who.id])).rows).toHaveLength(1);
    // Until it starts they stand as any visitor: a handful of replies, and the plan on offer with no account.
    expect(await companionAllowance(t.db, who.id, NOW, process.env, { guest: true })).toMatchObject({ guest: true, unlimited: false, plan_open: true });

    await started(who.id);
    const allowance = await companionAllowance(t.db, who.id, NOW, process.env, { guest: true });

    expect(allowance).toMatchObject({ unlimited: true, plan: "active" });
    expect(allowance.guest).toBeUndefined();
    expect(await boughtAsGuest(t.db, who.id)).toEqual({ dates: 0, films: 0, plan: true });
    expect(await isUnkeptBuyer(t.db, who.id)).toBe(true);
    // The page that waits for Stripe sees it, on their signed session only.
    const mine = await who.browser.read(plansRoute(who.browser.request("/api/plans")));
    const bare = await new Browser().withCookie("bz_uid", who.id).read(plansRoute(new Browser().withCookie("bz_uid", who.id).request("/api/plans")));

    expect(JSON.stringify(mine.body)).toContain('"active":true');
    expect(JSON.stringify(bare.body)).toContain('"active":false');
  });

  it("refuses a second subscription beside a running one, a browser with no session, and everybody at GUEST_CHECKOUT=0", async () => {
    const who = visitor();

    await started(who.id);
    expect(await subscribe(who.browser)).toMatchObject({ status: 409, body: { error: "already_subscribed" } });

    const fresh = new Browser().confirm18();

    expect(await subscribe(fresh)).toMatchObject({ status: 409, body: { error: "session_started" } });
    expect((await subscribe(fresh)).status).toBe(200);

    vi.stubEnv("GUEST_CHECKOUT", "0");
    expect(await subscribe(visitor().browser)).toMatchObject({ status: 401, body: { error: "account_required" } });
  });

  it("their plan goes into the account they sign in to, when it has none or one that ran out", async () => {
    const none = await member(t.db, "noplan");
    const first = visitor();

    await started(first.id, "sub_first");
    await first.browser.read(loginRoute(first.browser.request("/api/auth/login", { handle: "noplan", password: PASSWORD })));
    expect((await planState(t.db, none.id, "companion", NOW)).active).toBe(true);
    expect((await planState(t.db, first.id, "companion", NOW)).status).toBe("none");

    const lapsed = await member(t.db, "ranout");
    await grantPlan(t.db, lapsed.id, "companion", "initial", { periodEnd: inDays(-40), subscriptionId: "sub_old" }, inDays(-70));
    await grantPlan(t.db, lapsed.id, "companion", "expiry", {}, inDays(-40));
    const second = visitor();

    await started(second.id, "sub_second");
    await second.browser.read(loginRoute(second.browser.request("/api/auth/login", { handle: "ranout", password: PASSWORD })));
    expect((await planState(t.db, lapsed.id, "companion", NOW)).active).toBe(true);
    expect((await t.db.query<{ s: string }>(`select stripe_subscription_id as s from plan_entitlements where user_id = $1`, [lapsed.id])).rows).toEqual([{ s: "sub_second" }]);
    expect((await t.db.query(`select 1 from plan_entitlements where user_id = $1`, [second.id])).rows).toEqual([]);
  });

  it("two running plans both stay where they are, and the house is told", async () => {
    const has = await member(t.db, "hasplan");
    await grantPlan(t.db, has.id, "companion", "initial", { periodEnd: inDays(20), subscriptionId: "sub_account" }, NOW);
    const who = visitor();

    await started(who.id, "sub_visitor");
    await who.browser.read(loginRoute(who.browser.request("/api/auth/login", { handle: "hasplan", password: PASSWORD })));

    expect((await t.db.query<{ s: string }>(`select stripe_subscription_id as s from plan_entitlements where user_id = $1`, [has.id])).rows).toEqual([{ s: "sub_account" }]);
    expect((await t.db.query<{ s: string }>(`select stripe_subscription_id as s from plan_entitlements where user_id = $1`, [who.id])).rows).toEqual([{ s: "sub_visitor" }]);
    const told = (await t.db.query<{ message: string }>(`select message from server_errors where kind = 'payment_alert'`)).rows;

    expect(told.map((r) => r.message).join(" ")).toContain("two running plans");
  });

  it("a Subscribe that wasn't paid before the sign-in starts the plan on the account", async () => {
    const old = await member(t.db, "clicked");
    const who = visitor();

    await subscribe(who.browser);
    await who.browser.read(loginRoute(who.browser.request("/api/auth/login", { handle: "clicked", password: PASSWORD })));
    expect((await t.db.query<{ user_id: string }>(`select user_id from plan_checkouts`)).rows).toEqual([{ user_id: old.id }]);
  });

  it("a visitor with a plan opens a chat with anybody new, though their free replies are spent", async () => {
    const who = await guestWithLink(t.db, mail, "talker@example.com");
    const someoneNew = "house-not-yet-met";

    await t.db.query(`insert into companion_usage (user_id, day, replies) values ($1, current_date - 1, 50)`, [who.id]);
    const spent = await companionAllowance(t.db, who.id, NOW, process.env, { guest: true });

    expect(guestLeft(spent)).toBe(0);
    expect((await guestOpening(t.db, who.id, someoneNew, guestLeft(spent))).out).toBe("replies");

    await started(who.id);
    const paying = await companionAllowance(t.db, who.id, NOW, process.env, { guest: true });

    expect(guestLeft(paying)).toBeNull();
    expect(await guestOpening(t.db, who.id, someoneNew, guestLeft(paying))).toEqual({ fresh: true, block: null, out: null });
  });

  it("a plan, or a Subscribe, makes an id a website visitor's: it's refused as an agent's", async () => {
    const who = visitor();

    expect(await isWebIdentity(t.db, who.id)).toBe(false);
    await subscribe(who.browser);
    expect(await isWebIdentity(t.db, who.id)).toBe(true);
    const granted = visitor();

    await started(granted.id);
    expect(await isWebIdentity(t.db, granted.id)).toBe(true);
  });

  it("the account's plan gives way only when it won't bill again: a cancelled one to a renewing one, never a renewing one", async () => {
    // Cancelled with time left on the account, renewing on the visitor: the visitor's is the plan from here on.
    const ending = await member(t.db, "ending");
    await grantPlan(t.db, ending.id, "companion", "initial", { periodEnd: inDays(10), subscriptionId: "sub_ending" }, NOW);
    await grantPlan(t.db, ending.id, "companion", "cancel", { periodEnd: inDays(10) }, NOW);
    const first = visitor();

    await started(first.id, "sub_renewing");
    await first.browser.read(loginRoute(first.browser.request("/api/auth/login", { handle: "ending", password: PASSWORD })));
    expect((await t.db.query<{ s: string; status: string }>(`select stripe_subscription_id as s, status from plan_entitlements where user_id = $1`, [ending.id])).rows).toEqual([{ s: "sub_renewing", status: "active" }]);
    expect((await t.db.query(`select 1 from plan_entitlements where user_id = $1`, [first.id])).rows).toEqual([]);

    // Renewing on the account, though days past its date while Stripe retries the card: it is never taken away.
    const retrying = await member(t.db, "retrying");
    await grantPlan(t.db, retrying.id, "companion", "initial", { periodEnd: inDays(-5), subscriptionId: "sub_retrying" }, inDays(-35));
    const second = visitor();

    await started(second.id, "sub_other");
    await second.browser.read(loginRoute(second.browser.request("/api/auth/login", { handle: "retrying", password: PASSWORD })));
    expect((await t.db.query<{ s: string }>(`select stripe_subscription_id as s from plan_entitlements where user_id = $1`, [retrying.id])).rows).toEqual([{ s: "sub_retrying" }]);
    expect((await t.db.query<{ s: string }>(`select stripe_subscription_id as s from plan_entitlements where user_id = $1`, [second.id])).rows).toEqual([{ s: "sub_other" }]);
  });

  it("knows a second subscription for a plan that renews under another, so the first isn't written over", async () => {
    const has = await member(t.db, "twice");

    await grantPlan(t.db, has.id, "companion", "initial", { periodEnd: inDays(20), subscriptionId: "sub_first" }, NOW);
    expect(await renewsUnderAnother(t.db, has.id, "companion", "sub_new")).toBe(true);
    // The same subscription again (a second delivery), no plan yet, or one that no longer renews: an ordinary start.
    expect(await renewsUnderAnother(t.db, has.id, "companion", "sub_first")).toBe(false);
    expect(await renewsUnderAnother(t.db, randomUUID(), "companion", "sub_new")).toBe(false);
    await grantPlan(t.db, has.id, "companion", "cancel", { periodEnd: inDays(20) }, NOW);
    expect(await renewsUnderAnother(t.db, has.id, "companion", "sub_new")).toBe(false);
  });

  it("the confirmation tells a visitor how to keep the plan, and nobody else", () => {
    const o = { price: "$9.99", renews: inDays(30), manage: "https://billing.stripe.com/p/x", base: "https://botchelor.com" };

    expect(planEmail("companion", "confirmation", { ...o, visitor: true }).text).toContain("You subscribed without an account");
    expect(planEmail("companion", "confirmation", o).text).not.toContain("without an account");
  });
});
