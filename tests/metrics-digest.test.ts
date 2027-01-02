// The morning numbers (lib/metrics-digest.ts): yesterday's visitors, funnel, money and sources, once a UTC day.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { digestDay, digestFailed, digestForDiscord, digestPending, formatDigest, loadBusiness, loadHealth, metricsDigestOn, sendMetricsDigest, shareText, type Digest } from "@/lib/metrics-digest";
import { emailRoom } from "@/lib/email";
import { startTestDb } from "./helpers";

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
  await t.db.query(`delete from metrics_digests`);
  await t.db.query(`delete from web_events`);
  await t.db.query(`delete from landing_counts`);
  await t.db.query(`delete from orders`);
  await t.db.query(`delete from plan_checkouts`);
  await t.db.query(`delete from email_sends`);
  await t.db.query(`delete from plan_events`);
});

const NOW = new Date("2026-12-02T16:20:00Z");
const DAY = "2026-12-01";

async function event(visitor: string, event: string, at: string, extra: { path?: string; source?: string; user_id?: string } = {}) {
  await t.db.query(`insert into web_events (at, visitor, session, user_id, event, path, source) values ($1, $2, $3, $4, $5, $6, $7)`, [
    at,
    visitor,
    `${visitor}-s`,
    extra.user_id ?? null,
    event,
    extra.path ?? "/",
    extra.source ?? null,
  ]);
}

/** A visitor seen on screen (a page_view and a page_leave), with any further events. */
async function visit(visitor: string, events: string[] = [], source = "producthunt", at = `${DAY}T10:00:00Z`) {
  await event(visitor, "page_view", at, { source });
  await event(visitor, "page_leave", at, { source });
  for (const e of events) await event(visitor, e, at, { source });
}

describe("the day and the switch", () => {
  it("covers the last whole UTC day", () => {
    expect(digestDay(NOW)).toBe(DAY);
    expect(digestDay(new Date("2027-01-01T00:05:00Z"))).toBe("2026-12-31");
  });
  it("is on unless METRICS_DIGEST is 0", () => {
    expect(metricsDigestOn({})).toBe(true);
    expect(metricsDigestOn({ METRICS_DIGEST: "0" })).toBe(false);
  });
});

describe("the message", () => {
  const base: Digest = {
    day: DAY,
    visitors: 120,
    previous_visitors: 40,
    new_visitors: 100,
    returned: 7,
    left_out: { unseen: 31, glances: 1 },
    landings: 64,
    created: 12,
    brought: 2,
    started: 9,
    watched: 6,
    signups: 4,
    buy_clicks: 2,
    money: { orders: 1, order_cents: 1000, by_kind: { episode_pack: 1 }, new_plans: 1, checkouts: 3 },
    sources: [{ source: "producthunt", visitors: 80, created: 9 }],
    top_pages: [{ path: "/", visitors: 110 }],
    health: {
      activation_7d: { of: 40, n: 10 },
      engaged_visitors: 70,
      companion: { messages: 25, people: 3 },
      d7: { of: 30, n: 6 },
      d30: { of: 4, n: 1 },
      trials: { started: 2, converted: 1, paid_direct: 0, conversion_30d: { of: 0, n: 0 } },
    },
    business: {
      paywall: { limit_hit: 4, guests: 3, offer_seen: 6, checkouts: 2, started: 1 },
      cancels: { trial: 1, paid: 0, ended: 0 },
      cost: { fixed_usd: 2.4, metered_usd: 3.1, providers: ["openrouter", "venice"], plan_charges: 1, plan_usd: 9.99 },
      sources: { signups: [{ source: "reddit", n: 2 }], plans: [] },
      agents: { agents: 3, new_agents: 1, calls: 40, failed: 2 },
    },
  };
  it("says the numbers plainly", () => {
    const text = formatDigest(base, "https://botchelor.com");
    expect(text).toContain("*Visitors:* 120 (+200% on the day before)");
    expect(text).toContain("*Not counted as visitors:* 31 page loads that never said the page was shown or left · 1 glance (under 2 seconds, no scroll, no click)");
    expect(text).toContain("*Landings before any cookie choice:* 64 from other sites and tagged links (bots left out, our own visits in)");
    expect(text).toContain("12 made a character · 9 started a date · 6 watched one end · 4 made an account · 2 clicked Buy · 3 opened a checkout · 2 characters brought here to text with");
    expect(text).toContain("1 paid order ($10: 1 episode pack), 1 new plan");
    expect(text).toContain("producthunt 80 (9 made a character)");
    expect(text).toContain("https://botchelor.com/admin/analytics");
    expect(text).toContain("*Activation:* 10 of 40 (25%) of the last 7 days' new visitors made a character");
    expect(text).toContain("*Engagement:* 70 of 120 visitors did something beyond reading · 25 Companion messages from 3 people");
    expect(text).toContain("*Came back:* within 7 days 6 of 30 (20%) · within 30 days 1 of 4 (too few for a rate)");
    expect(text).toContain("*Paywall:* 4 used up their free replies (3 without an account) · 6 saw a plan offer · 2 opened checkout · 1 started a plan");
    expect(text).toContain("*Cancels:* 1 trial cancelled before paying · 0 paid plans cancelled · 0 ended");
    expect(text).toContain("*Cost vs money in:* $2.40 fixed + $3.10 metered (openrouter, venice) against $19.99 in (1 order, 1 plan charge)");
    expect(text).toContain("*Who buys (7 days), by first source:* sign-ups reddit 2 · plans none");
    expect(text).toContain("*Agents (MCP):* 3 outside agents (1 new) · 40 tool calls, 5% failed");
    expect(text).toContain("*Trials:* 2 started · 1 became paid · 0 paid without a trial · last 30 days none yet trials paid");
  });
  it("gives a rate only from ten up", () => {
    expect(shareText({ of: 0, n: 0 })).toBe("none yet");
    expect(shareText({ of: 9, n: 3 })).toBe("3 of 9 (too few for a rate)");
    expect(shareText({ of: 10, n: 3 })).toBe("3 of 10 (30%)");
  });
  it("says nothing came in when nothing did", () => {
    const text = formatDigest({ ...base, money: { orders: 0, order_cents: 0, by_kind: {}, new_plans: 0, checkouts: 0 }, previous_visitors: 0 }, "x");
    expect(text).toContain("*Money in:* nothing");
    expect(text).toContain("(new)");
  });
});

describe("sending", () => {
  it("posts yesterday's numbers to the house's Discord channel once, leaving our own traffic and purchases out", async () => {
    await visit("v-one-aaaaaa", ["character_created", "date_started"]);
    await visit("v-two-bbbbbb", ["begin_checkout"], "reddit");
    await visit("v-old-cccccc", [], "direct", "2026-11-29T10:00:00Z");
    // A load that never said its page was shown, and a glance: said in the message, never counted as visitors.
    await event("v-load-eeeeee", "page_view", `${DAY}T09:00:00Z`);
    await visit("v-peek-ffffff");
    // Landings counted before consent; the /meet door's arrival row is its page's landing counted a second time.
    await t.db.query(`insert into landing_counts (day, source, path, n) values ($1, 'reddit', '/', 4), ($1, 'threads', '/watch', 3), ($1, 'threads', '/meet/town/new', 9)`, [DAY]);
    // An admin's browser and test purchase: never counted.
    await t.db.query(`insert into admins (user_id) values ('admin-1') on conflict do nothing`);
    await event("v-admin-dddd", "page_view", `${DAY}T11:00:00Z`, { user_id: "admin-1" });
    await t.db.query(
      `insert into orders (id, user_id, sku, kind, amount_cents, currency, status, paid_at, episodes) values
         ('o1', 'buyer-1', 'pack_15', 'episode_pack', 1000, 'usd', 'paid', $1, 15),
         ('o2', 'admin-1', 'pack_5', 'episode_pack', 400, 'usd', 'paid', $1, 5)`,
      [`${DAY}T12:00:00Z`],
    );
    const posts: string[] = [];
    const fake = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      posts.push(JSON.parse(String(init?.body)).embeds[0].description);
      return new Response("ok");
    }) as unknown as typeof fetch;
    const env = { REPORT_ALERT_WEBHOOK: "https://discord.com/api/webhooks/1/x" };

    expect(await sendMetricsDigest(t.db, env, fake, NOW)).toEqual({ sent: "discord", day: DAY });
    expect(posts).toHaveLength(1);
    expect(posts[0]).toContain("**Visitors:** 2");
    expect(posts[0]).toContain("**Not counted as visitors:** 1 page load that never said the page was shown or left · 1 glance (under 2 seconds");
    expect(posts[0]).toContain("**Landings before any cookie choice:** 7 from other sites and tagged links");
    expect(posts[0]).toContain("1 made a character · 1 started a date");
    expect(posts[0]).toContain("1 clicked Buy");
    expect(posts[0]).toContain("1 paid order ($10\\: 1 episode pack)");
    expect(posts[0]).not.toContain("v-one");

    // The resume pass, an hour later: already sent.
    expect(await sendMetricsDigest(t.db, env, fake, new Date(NOW.getTime() + 3_600_000))).toMatchObject({ sent: null, reason: "already_sent" });
    expect(posts).toHaveLength(1);
  });

  it("lets the day go when Discord refuses, so the next pass tries again", async () => {
    const env = { REPORT_ALERT_WEBHOOK: "https://discord.com/api/webhooks/1/x" };
    const down = vi.fn(async () => new Response("no", { status: 500 })) as unknown as typeof fetch;
    expect(await sendMetricsDigest(t.db, env, down, NOW)).toMatchObject({ sent: null, reason: "failed" });
    const up = vi.fn(async () => new Response("ok")) as unknown as typeof fetch;
    expect(await sendMetricsDigest(t.db, env, up, NOW)).toEqual({ sent: "discord", day: DAY });
  });

  it("emails it as well when there's someone to email, and one of the two getting out is enough", async () => {
    vi.stubEnv("RESEND_API_KEY", "test");
    const mail = vi.fn(async () => Response.json({ id: "e1" }));
    vi.stubGlobal("fetch", mail);
    try {
      const env = { ...process.env, CONTACT_EMAIL: "owner@example.test", REPORT_ALERT_WEBHOOK: "https://discord.com/api/webhooks/1/x" };
      const up = vi.fn(async () => new Response(null, { status: 204 })) as unknown as typeof fetch;
      const down = vi.fn(async () => new Response("no", { status: 500 })) as unknown as typeof fetch;
      expect(await sendMetricsDigest(t.db, env, up, NOW)).toEqual({ sent: "both", day: DAY });
      expect(mail).toHaveBeenCalledTimes(1);
      await t.db.query(`delete from metrics_digests`);
      expect(await sendMetricsDigest(t.db, env, down, NOW)).toEqual({ sent: "email", day: DAY });
      await t.db.query(`delete from metrics_digests`);
      mail.mockImplementation(async () => new Response("no", { status: 500 }));
      expect(await sendMetricsDigest(t.db, env, up, NOW)).toEqual({ sent: "discord", day: DAY });
      expect(await digestPending(t.db, NOW)).toBe(false);
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  });

  it("reads as bold labels in Discord, and a source's own markdown stays words", () => {
    const { embeds } = digestForDiscord("*Top sources:* [free](x) 2 · a_b_c 1\nMore: https://botchelor.com/admin/analytics");
    expect(embeds?.[0].description).toBe("**Top sources:** \\[free\\](x) 2 · a\\_b\\_c 1\nMore\\: https://botchelor.com/admin/analytics");
  });

  it("sends nothing when switched off, and nothing by email without anyone to send to", async () => {
    const fake = vi.fn() as unknown as typeof fetch;
    expect(await sendMetricsDigest(t.db, { METRICS_DIGEST: "0", REPORT_ALERT_WEBHOOK: "https://x" }, fake, NOW)).toMatchObject({ reason: "off" });
    expect(await sendMetricsDigest(t.db, {}, fake, NOW)).toMatchObject({ sent: null, reason: "no_recipients" });
    expect(fake).not.toHaveBeenCalled();
    expect((await t.db.query(`select 1 from metrics_digests`)).rows).toHaveLength(0);
  });

  it("counts the checkouts opened that day, ours left out", async () => {
    await t.db.query(`insert into admins (user_id) values ('admin-1') on conflict do nothing`);
    await t.db.query(
      `insert into plan_checkouts (id, user_id, plan, created_at) values
         ('c1', 'buyer-1', 'companion', $1), ('c2', 'buyer-2', 'companion', $1), ('c3', 'admin-1', 'companion', $1),
         ('c4', 'buyer-3', 'companion', '2026-11-30T10:00:00Z')`,
      [`${DAY}T09:00:00Z`],
    );
    const posts: string[] = [];
    const fake = vi.fn(async (_u: string | URL | Request, init?: RequestInit) => {
      posts.push(JSON.parse(String(init?.body)).embeds[0].description);
      return new Response("ok");
    }) as unknown as typeof fetch;
    await sendMetricsDigest(t.db, { REPORT_ALERT_WEBHOOK: "https://discord.com/api/webhooks/1/x" }, fake, NOW);
    expect(posts[0]).toContain("2 opened a checkout");
  });

  it("is owed until it went out, and a claim from a run that died mid-send is taken back", async () => {
    const env = { REPORT_ALERT_WEBHOOK: "https://discord.com/api/webhooks/1/x" };
    const up = vi.fn(async () => new Response("ok")) as unknown as typeof fetch;
    expect(await digestPending(t.db, NOW)).toBe(true);
    expect(await digestPending(t.db, NOW, { METRICS_DIGEST: "0" })).toBe(false);
    // A run claimed the day and died before sending: fresh, the claim holds; 15 minutes on, it's taken over.
    await t.db.query(`insert into metrics_digests (day, via) values ($1, 'pending')`, [DAY]);
    expect(await digestPending(t.db, NOW)).toBe(true);
    expect(await sendMetricsDigest(t.db, env, up, NOW)).toMatchObject({ reason: "already_sent" });
    await t.db.query(`update metrics_digests set sent_at = '2026-11-01T00:00:00Z' where day = $1`, [DAY]);
    expect(await sendMetricsDigest(t.db, env, up, NOW)).toEqual({ sent: "discord", day: DAY });
    expect(await digestPending(t.db, NOW)).toBe(false);
    expect((await t.db.query(`select via from metrics_digests where day = $1`, [DAY])).rows[0]).toEqual({ via: "discord" });
  });

  it("says which results need someone to look", () => {
    expect(digestFailed({ sent: null, day: DAY, reason: "capped" })).toBe(true);
    expect(digestFailed({ sent: null, day: DAY, reason: "failed" })).toBe(true);
    expect(digestFailed({ sent: null, day: DAY, reason: "no_recipients" })).toBe(false);
    expect(digestFailed({ sent: null, day: DAY, reason: "no_email" })).toBe(false);
    expect(digestFailed({ sent: null, day: DAY, reason: "already_sent" })).toBe(false);
    expect(digestFailed({ sent: null, day: DAY, reason: "off" })).toBe(false);
    expect(digestFailed({ sent: "email", day: DAY })).toBe(false);
  });

  it("isn't stopped by the everyday email cap: it has the alerts' reserve", () => {
    const full = { everyday: 75, alerts: 0, account: 0 };
    expect(emailRoom("daily_digest", full, {})).toBe(false);
    expect(emailRoom("metrics_digest", full, {})).toBe(true);
  });

  it("works out activation, returns, Companion use and trials from the rows, ours left out", async () => {
    // Activation: two new this week, one made a character. An older visitor doesn't count.
    await visit("v-act-aaaaaa", ["character_created"], "direct", "2026-11-28T10:00:00Z");
    await visit("v-act-bbbbbb", ["click"], "direct", `${DAY}T10:00:00Z`);
    // 7-day cohort (first seen 11-18 .. 11-24): one came back on day 3, one on day 9 (too late), one never.
    await visit("v-d7-cccccc", ["click"], "direct", "2026-11-20T10:00:00Z");
    await visit("v-d7-cccccc", ["click"], "direct", "2026-11-23T10:00:00Z");
    await visit("v-d7-dddddd", ["click"], "direct", "2026-11-20T10:00:00Z");
    await visit("v-d7-dddddd", ["click"], "direct", "2026-11-29T10:00:00Z");
    await visit("v-d7-eeeeee", ["click"], "direct", "2026-11-22T10:00:00Z");
    // Companion: a person's two messages, the character's reply, and an admin's message.
    await t.db.query(`insert into admins (user_id) values ('admin-1') on conflict do nothing`);
    await t.db.query(
      `insert into characters (id, is_house, name, age, bio, traits, want, dealbreaker) values ('ch-health', true, 'Mira', 30, 'b', '[]', 'w', 'd') on conflict do nothing`,
    );
    const ch = { id: "ch-health" };
    {
      await t.db.query(`insert into companion_threads (id, user_id, character_id) values ('th-1', 'buyer-1', $1), ('th-2', 'admin-1', $1)`, [ch.id]);
      await t.db.query(
        `insert into companion_messages (id, thread_id, role, text, created_at) values
           ('m1', 'th-1', 'user', 'hi', $1), ('m2', 'th-1', 'character', 'hey', $1), ('m3', 'th-1', 'user', 'again', $1), ('m4', 'th-2', 'user', 'test', $1)`,
        [`${DAY}T12:00:00Z`],
      );
    }
    // Trials: one started on the day; an older one (11-20) that paid on the day; one paid straight away; an admin's trial.
    await t.db.query(
      `insert into plan_events (event_id, type, plan, user_id, stripe_subscription_id, outcome, received_at) values
         ('e1', 'checkout.session.completed', 'companion', 'buyer-2', 'sub-2', 'trial', $1),
         ('e2', 'checkout.session.completed', 'companion', 'buyer-3', 'sub-3', 'trial', '2026-11-20T10:00:00Z'),
         ('e3', 'invoice.paid', 'companion', 'buyer-3', 'sub-3', 'rebill', $1),
         ('e4', 'checkout.session.completed', 'companion', 'buyer-4', 'sub-4', 'initial', $1),
         ('e5', 'checkout.session.completed', 'companion', 'admin-1', 'sub-5', 'trial', $1)`,
      [`${DAY}T13:00:00Z`],
    );
    const h = await loadHealth(t.db, DAY, ["admin-1"], 5);
    expect(h.activation_7d).toEqual({ of: 2, n: 1 });
    expect(h.d7).toEqual({ of: 3, n: 1 });
    expect(h.companion).toEqual({ messages: 2, people: 1 });
    expect(h.trials).toEqual({ started: 1, converted: 1, paid_direct: 1, conversion_30d: { of: 1, n: 1 } });
  });

  it("works out the paywall, cancels, cost, sources and agents from the rows", async () => {
    await t.db.query(`delete from companion_usage`);
    await t.db.query(`delete from mcp_calls`);
    await t.db.query(`delete from spend_snapshots`);
    await t.db.query(`delete from money_entries`);
    await t.db.query(`delete from accounts where user_id in ('acct-cap', 'acct-low', 'acct-new')`);
    await t.db.query(`insert into accounts (user_id, handle) values ('acct-cap', 'acct_cap'), ('acct-low', 'acct_low'), ('acct-new', 'acct_new')`);
    // An account made that day: 30 replies, 20 of them drawn as a guest before it. Its own 10 are under the day's cap,
    // and the 20 are a guest's who met the wall that day: counted with the guests, though they have an account now.
    await t.db.query(`insert into companion_usage (user_id, day, replies, as_guest) values ('acct-new', $1, 30, 20)`, [DAY]);
    // An account at the daily cap, one under it; a guest who used their last free reply that day, one who ran out earlier.
    await t.db.query(
      `insert into companion_usage (user_id, day, replies) values
         ('acct-cap', $1, 30), ('acct-low', $1, 4), ('guest-new', $1, 3), ('guest-new', '2026-11-30', 2), ('guest-old', '2026-11-29', 5), ('guest-old', $1, 0)`,
      [DAY],
    );
    // Offers seen by one visitor (twice), checkouts, a trial cancelled before paying and a paid plan cancelled.
    await t.db.query(
      `insert into web_events (at, visitor, session, event, path, props) values
         ($1, 'v-off-aaaaaa', 's1', 'section_seen', '/pricing', '{"area":"plan-companion"}'),
         ($1, 'v-off-aaaaaa', 's1', 'section_seen', '/companion/x', '{"area":"companion-plan-offer"}'),
         ($1, 'v-off-bbbbbb', 's2', 'section_seen', '/', '{"area":"home-hero"}')`,
      [`${DAY}T09:00:00Z`],
    );
    await t.db.query(
      `insert into plan_events (event_id, type, plan, user_id, stripe_subscription_id, outcome, received_at) values
         ('c1', 'x', 'companion', 'b-1', 'sub-a', 'trial', '2026-11-30T10:00:00Z'),
         ('c2', 'x', 'companion', 'b-1', 'sub-a', 'cancel', $1),
         ('c3', 'x', 'companion', 'b-2', 'sub-b', 'initial', '2026-11-01T10:00:00Z'),
         ('c4', 'x', 'companion', 'b-2', 'sub-b', 'cancel', $1),
         ('c5', 'x', 'companion', 'b-3', 'sub-c', 'rebill', $1),
         ('c6', 'x', 'companion', 'b-4', 'sub-d', 'expiry', $1)`,
      [`${DAY}T12:00:00Z`],
    );
    // Cost: a $31 monthly bill (December has 31 days: $1 a day), a yearly one, and two readings a day apart.
    await t.db.query(
      `insert into money_entries (id, kind, category, provider, label, usd, every, starts_on) values
         ('me1', 'cost', 'infra', 'do', 'app', 31, 'month', '2026-11-01'), ('me2', 'cost', 'other', 'x', 'domain', 36.5, 'year', '2026-01-01'),
         ('me3', 'cost', 'api', 'venice', 'top-up', 50, 'once', $1)`,
      [DAY],
    );
    await t.db.query(
      `insert into spend_snapshots (day, provider, balance_usd, used_total_usd) values
         ('2026-11-30', 'openrouter', 20, null), ($1, 'openrouter', 18.5, null),
         ('2026-11-30', 'fal', null, 10), ($1, 'fal', null, 10.75)`,
      [DAY],
    );
    // A sign-up from reddit (first visit), and a plan whose buyer first came from a clip.
    await event("v-src-cccccc", "page_view", "2026-11-27T10:00:00Z", { source: "reddit" });
    await event("v-src-cccccc", "sign_up", `${DAY}T10:00:00Z`, { source: "direct" });
    await event("v-src-dddddd", "page_view", "2026-11-28T10:00:00Z", { source: "clip", user_id: "b-1" });
    // Agents: one new with two calls (one failed), one seen before; an agent of ours left out.
    await t.db.query(
      `insert into mcp_calls (agent_id, method, tool, ok, created_at) values
         ('ag-new', 'tools/call', 'x', true, $1), ('ag-new', 'tools/call', 'x', false, $1),
         ('ag-old', 'tools/call', 'x', true, '2026-11-20T10:00:00Z'), ('ag-old', 'tools/call', 'x', true, $1),
         ('ag-ours', 'tools/call', 'x', true, $1)`,
      [`${DAY}T11:00:00Z`],
    );
    // The rows above are laid out for a guest's allowance of five, whatever the show gives now.
    const b = await loadBusiness(t.db, DAY, ["ag-ours"], { COMPANION_GUEST_REPLIES: "5" });
    expect(b.paywall).toEqual({ limit_hit: 3, guests: 2, offer_seen: 1, checkouts: 0, started: 0 });
    expect(b.cancels).toEqual({ trial: 1, paid: 1, ended: 1 });
    expect(b.cost.fixed_usd).toBeCloseTo(1.1, 2);
    expect(b.cost.metered_usd).toBeCloseTo(2.25, 2);
    expect(b.cost.providers).toEqual(["fal", "openrouter"]);
    expect(b.cost.plan_charges).toBe(1);
    expect(b.cost.plan_usd).toBeCloseTo(9.99, 2);
    expect(b.sources.signups).toEqual([{ source: "reddit", n: 1 }]);
    expect(b.agents).toEqual({ agents: 2, new_agents: 1, calls: 3, failed: 1 });
  });
});
