import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as getEngagement } from "@/app/api/admin/engagement/route";
import { POST as beacon } from "@/app/api/e/route";
import { sectionShowing, sourceFrom } from "@/app/engagement";
import { cleanBeacon, cleanProps, deviceOf, loadEngagement, MAX_BATCH, MAX_PER_WINDOW, MAX_VISITORS_PER_ADDRESS, normalizePath, resetBudgetsForTests, sourceOf } from "@/lib/engagement";
import { setPlaceForTests } from "@/lib/place";
import { BASE_URL, newUserCookie, signedInCookie, startTestDb, TEST_SESSION_SECRET, userIdOf } from "./helpers";

// David, 2026-10-31: "Add analytics to track all engagements across the site, get us ready for first visitors and tracking".
const PASSWORD = ["engagement", "route", "pass"].join("-");
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";
const V1 = "11111111-1111-4111-8111-111111111111";
const V2 = "22222222-2222-4222-8222-222222222222";
const S1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const S2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const V3 = "33333333-3333-4333-8333-333333333333";
const S3 = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

let t: Awaited<ReturnType<typeof startTestDb>>;
// The day the events land on and the day asked for are one: the clock is held still for each test, so a run that
// crosses 00:00 UTC can't put them on two days.
let today: string;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
  resetBudgetsForTests();
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
  vi.stubEnv("FRONTIER_PASSWORD", PASSWORD);
  setPlaceForTests({ country: "CA", region: "ON" });
  vi.useFakeTimers({ now: new Date(), toFake: ["Date"] });
  today = new Date().toISOString().slice(0, 10);
});
afterEach(() => {
  vi.useRealTimers();
  setPlaceForTests(null);
  vi.unstubAllEnvs();
});

const send = (body: unknown, opts: { ua?: string; cookie?: string; ip?: string } = {}) =>
  beacon(
    new Request(`${BASE_URL}/api/e`, {
      method: "POST",
      headers: { "content-type": "text/plain", "user-agent": opts.ua ?? MAC, ...(opts.cookie ? { cookie: opts.cookie } : {}), ...(opts.ip ? { "do-connecting-ip": opts.ip } : {}) },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
const rows = async () => (await t.db.query(`select * from web_events order by id`)).rows;

describe("the funnel's step filters", () => {
  it("counts a step's events, minus the gate's own page for the 'entered' step", async () => {
    const { ENGAGEMENT_FUNNEL, funnelStepFilter } = await import("@/lib/engagement");
    const entered = ENGAGEMENT_FUNNEL.find((s) => s.key === "entered")!;
    expect(funnelStepFilter(entered)).toBe("event in ('page_view') and path <> '/gate'");
    expect(funnelStepFilter({ key: "x", label: "x", events: ["a", "b"] })).toBe("event in ('a', 'b')");
  });
});

describe("what the beacon keeps", () => {
  it("replaces ids in paths, drops queries, and hides ship names", () => {
    expect(normalizePath("/characters/3f2a9c1e-1b2c-4d5e-8f90-1234567890ab?x=1#y")).toBe("/characters/:id");
    expect(normalizePath("/episodes/12345/watch")).toBe("/episodes/:id/watch");
    expect(normalizePath("/ship/Ada+Bo")).toBe("/ship");
    // A casting invite's code is private: every invite is the one page.
    expect(normalizePath("/casting/invite/Ab3_x-9QzK?x=1")).toBe("/casting/invite");
    expect(normalizePath("/casting")).toBe("/casting");
    expect(normalizePath("/c/juniper-a1b2c3d4")).toBe("/c/:id");
    expect(normalizePath("/Watch/")).toBe("/watch");
    expect(normalizePath("")).toBe("/");
  });

  it("keeps small props only", () => {
    const p = cleanProps({ label: "  Make   your character ", seconds: 12.3456, ok: true, "Bad Key": "x", nested: { a: 1 }, to: "/characters/3f2a9c1e-1b2c-4d5e-8f90-1234567890ab", long: "x".repeat(200) });
    expect(p).toEqual({ label: "Make your character", seconds: 12.35, ok: true, to: "/characters/:id", long: "x".repeat(80) });
  });

  it("names where a visit came from", () => {
    // A tagged share link is its own source, by the kind of share (app/funnel.ts BEACON_REFS).
    expect(sourceOf({ ref: "share" })).toBe("share_link");
    expect(sourceOf({ ref: "invite" })).toBe("date_link");
    expect(sourceOf({ ref: "double" })).toBe("double_link");
    expect(sourceOf({ ref: "owner" })).toBe("owner_share");
    expect(sourceOf({ ref: "report" })).toBe("report_share");
    expect(sourceOf({ ref: "casting_invite" })).toBe("invite");
    expect(sourceOf({ ref: "constructor" })).toBe("direct"); // not a known tag, and never a prototype name
    expect(sourceOf({ ref_host: "www.google.com" })).toBe("google");
    expect(sourceOf({ ref_host: "old.reddit.com" })).toBe("reddit");
    expect(sourceOf({ ref_host: "t.co" })).toBe("x");
    expect(sourceOf({ ref_host: "chatgpt.com" })).toBe("chatgpt");
    expect(sourceOf({ ref_host: "gemini.google.com" })).toBe("gemini");
    expect(sourceOf({ ref_host: "ad.botchelor.com" })).toBe("direct");
    expect(sourceOf({ ref_host: "someblog.net" })).toBe("other");
    expect(sourceOf({})).toBe("direct");
    expect(sourceOf({ ref: "share" })).toBe("share_link");
    // A tagged link wins over the referrer.
    expect(sourceOf({ ref_host: "www.google.com", utm_source: "Reddit Ads" })).toBe("reddit_ads");
    // One site, one bucket, however the link was tagged: a tagged launch link and the site's own referrer agree.
    expect(sourceOf({ utm_source: "producthunt" })).toBe("product_hunt");
    expect(sourceOf({ ref_host: "www.producthunt.com" })).toBe("product_hunt");
    expect(sourceOf({ utm_source: "hn" })).toBe("hacker_news");
    expect(sourceOf({ ref_host: "news.ycombinator.com" })).toBe("hacker_news");
    expect(sourceOf({ utm_source: "chatgpt.com" })).toBe("chatgpt");
    expect(sourceOf({ utm_source: "bsky" })).toBe("bluesky");
    expect(sourceOf({ utm_source: "newsletter" })).toBe("newsletter");
  });

  it("reads the source from the landing address, the 18+ gate included", () => {
    expect(sourceFrom("?utm_source=bsky&utm_medium=social&utm_campaign=launch&utm_content=post1", "/", "https://bsky.app/profile/x", "https://botchelor.com")).toEqual({
      ref_host: "bsky.app",
      utm_source: "bsky",
      utm_medium: "social",
      utm_campaign: "launch",
      utm_content: "post1",
      ref: null,
    });
    // The gate holds the page someone was headed to, query and all, in ?from.
    const gate = sourceFrom(`?from=${encodeURIComponent("/watch?utm_source=reddit&ref=share")}`, "/gate", "", "https://botchelor.com");
    expect(gate).toMatchObject({ utm_source: "reddit", ref: "share", ref_host: null });
    // Our own pages are never a referrer.
    expect(sourceFrom("", "/watch", "https://botchelor.com/", "https://botchelor.com").ref_host).toBeNull();
  });

  it("tells phones, tablets and desktops apart", () => {
    expect(deviceOf(IPHONE)).toBe("phone");
    expect(deviceOf("Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X)")).toBe("tablet");
    expect(deviceOf("Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile Safari")).toBe("phone");
    expect(deviceOf(MAC)).toBe("desktop");
  });

  it("refuses a beacon without ids, and drops bad events one by one", () => {
    expect(cleanBeacon({ v: "x", s: S1, events: [{ e: "page_view", path: "/" }] })).toBeNull();
    const b = cleanBeacon({ v: V1, s: S1, events: [{ e: "page_view", path: "/" }, { e: "Bad Name!", path: "/" }, { e: "link_click" }, null] });
    expect(b?.events.map((e) => e.event)).toEqual(["page_view"]);
    expect(cleanBeacon({ v: V1, s: S1, events: Array.from({ length: 60 }, () => ({ e: "page_view", path: "/" })) })?.events).toHaveLength(MAX_BATCH);
  });
});

describe("the beacon route", () => {
  it("stores a batch with its visit's source, the device, the country and who's signed in", async () => {
    const me = userIdOf(newUserCookie());
    const cookie = signedInCookie(me);
    const res = await send(
      {
        v: V1,
        s: S1,
        src: { ref_host: "www.reddit.com", utm_source: null },
        events: [
          { e: "page_view", path: "/watch", t: Date.now() - 5_000 },
          { e: "link_click", path: "/watch", props: { to: "/create", area: "main" } },
          { e: "page_leave", path: "/watch", props: { seconds: 41, scroll: 80 } },
        ],
      },
      { ua: IPHONE, cookie },
    );
    expect(res.status).toBe(204);
    const r = await rows();
    expect(r).toHaveLength(3);
    expect(r[0]).toMatchObject({ visitor: V1, session: S1, user_id: me, event: "page_view", path: "/watch", source: "reddit", device: "phone", country: "CA", host: "show" });
    expect(r[1].props).toEqual({ to: "/create", area: "main" });
  });

  it("drops bots, junk and a browser over its budget, always with a 204", async () => {
    expect((await send({ v: V1, s: S1, events: [{ e: "page_view", path: "/" }] }, { ua: "Googlebot/2.1 (+http://www.google.com/bot.html)" })).status).toBe(204);
    expect((await send("not json")).status).toBe(204);
    expect((await send({ v: V1 })).status).toBe(204);
    expect(await rows()).toHaveLength(0);
    const batch = { v: V2, s: S2, events: Array.from({ length: MAX_BATCH }, () => ({ e: "button_click", path: "/" })) };
    for (let i = 0; i * MAX_BATCH <= MAX_PER_WINDOW; i++) await send(batch);
    const kept = (await rows()).length;
    expect(kept).toBeLessThanOrEqual(MAX_PER_WINDOW);
    expect(kept).toBeGreaterThan(0);
  });

  it("holds one address to a few browsers' worth: made-up visitor ids from it stop counting (2026-11-22 audit)", async () => {
    const id = (n: number) => `${String(n).padStart(8, "0")}-1111-4111-8111-111111111111`;
    for (let n = 0; n < MAX_VISITORS_PER_ADDRESS + 10; n++) {
      expect((await send({ v: id(n), s: S1, events: [{ e: "page_view", path: "/" }] }, { ip: "203.0.113.9" })).status).toBe(204);
    }
    expect(new Set((await rows()).map((r) => r.visitor)).size).toBe(MAX_VISITORS_PER_ADDRESS);
    // A browser it already counted still gets in, and so does another address.
    await send({ v: id(0), s: S1, events: [{ e: "page_view", path: "/watch" }] }, { ip: "203.0.113.9" });
    await send({ v: V2, s: S2, events: [{ e: "page_view", path: "/" }] }, { ip: "198.51.100.4" });
    const visitors = (await rows()).map((r) => r.visitor);
    expect(visitors.filter((v) => v === id(0))).toHaveLength(2);
    expect(visitors).toContain(V2);
  });
});

describe("the Engagement tab", () => {
  async function visit(visitor: string, session: string, src: Record<string, string | null>, events: { e: string; path: string; props?: Record<string, unknown> }[], ua = MAC, cookie?: string) {
    expect((await send({ v: visitor, s: session, src, events }, { ua, cookie })).status).toBe(204);
  }

  it("counts visitors, visits, pages, time, sources, clicks and the funnel, our own traffic left out", async () => {
    await visit(V1, S1, { ref_host: "www.google.com" }, [
      // They were headed for the swipe deck and met the gate first: that view alone never counts as "past the gate".
      { e: "page_view", path: "/gate" },
      { e: "page_view", path: "/" },
      { e: "link_click", path: "/", props: { to: "/create", area: "nav" } },
      { e: "page_leave", path: "/", props: { seconds: 20, scroll: 50 } },
      { e: "create_opened", path: "/create" },
      { e: "page_view", path: "/create" },
      { e: "character_created", path: "/create", props: { open_to_dates: true } },
      { e: "date_started", path: "/create", props: { mode: "blind" } },
      { e: "date_watched", path: "/episodes/_", props: { just_filmed: true } },
      { e: "push_subscribed", path: "/episodes/_", props: { place: "episode" } },
      { e: "page_leave", path: "/create", props: { seconds: 100, scroll: 90 } },
    ]);
    // A bounce from a tagged link, on a phone.
    await visit(V2, S2, { utm_source: "reddit", utm_medium: "social", utm_campaign: "launch", utm_content: "sillytavern" }, [
      { e: "page_view", path: "/watch" },
      { e: "page_leave", path: "/watch", props: { seconds: 4, scroll: 10 } },
    ], IPHONE);
    // An admin's browser: left out unless asked for.
    const admin = userIdOf(newUserCookie());
    await t.db.query(`insert into admins (user_id) values ($1)`, [admin]);
    await visit("33333333-3333-4333-8333-333333333333", "cccccccc-cccc-4ccc-8ccc-cccccccccccc", {}, [{ e: "page_view", path: "/admin" }], MAC, signedInCookie(admin));

    const e = await loadEngagement(t.db, { from: today, to: today, includeOurs: false, host: "all" });
    expect(e.totals).toMatchObject({ visitors: 2, new_visitors: 2, sessions: 2, page_views: 4, pages_per_session: 2, avg_session_seconds: 62, bounce_rate: 50 });
    expect(e.pages.find((p) => p.path === "/create")).toMatchObject({ views: 1, visitors: 1, avg_seconds: 100, avg_scroll: 90 });
    // Each source says how far its people got: the Google visitor made a character, started a date and watched it end.
    expect(e.sources.map((s) => [s.source, s.sessions, s.created, s.started, s.watched])).toEqual(expect.arrayContaining([["google", 1, 1, 1, 1], ["reddit", 1, 0, 0, 0]]));
    expect(e.campaigns).toEqual([{ key: "reddit / social / launch / sillytavern", count: 1, visitors: 1 }]);
    expect(e.clicks).toEqual([{ key: "/create · nav", count: 1, visitors: 1 }]);
    expect(e.landing.map((l) => l.key).sort()).toEqual(["/gate", "/watch"]);
    expect(e.devices.map((d) => d.key).sort()).toEqual(["desktop", "phone"]);
    expect(Object.fromEntries(e.funnel.map((f) => [f.key, f.visitors]))).toMatchObject({ visited: 2, entered: 2, engaged: 1, create_opened: 1, character_created: 1, date_started: 1, date_watched: 1, push_opted: 1, sign_up: 0 });
    expect(e.funnel.map((f) => f.key)).toEqual(["visited", "entered", "engaged", "create_opened", "express_started", "express_drafted", "character_created", "date_started", "date_watched", "after_date_text", "push_opted", "sign_up", "begin_checkout", "purchase"]);
    expect(e.funnel.find((f) => f.key === "date_started")?.of_first).toBe(50);
    expect(e.events).toEqual(expect.arrayContaining([{ key: "push_subscribed", count: 1, visitors: 1 }]));
    expect(e.daily.find((d) => d.day === today)).toMatchObject({ visitors: 2, page_views: 4 });
    // Nobody has a row on a later day yet.
    expect(e.returning).toEqual({ new_visitors: 2, returned: 0, rate: 0 });

    const withOurs = await loadEngagement(t.db, { from: today, to: today, includeOurs: true, host: "all" });
    // The admin's lone page_view is also a never-shown load, so it is left out either way and counted as unseen.
    expect(withOurs.totals).toMatchObject({ visitors: 2, unseen_visitors: 1 });
  });

  it("counts what was bought from the orders and the plans themselves, our own accounts left out", async () => {
    const buyer = userIdOf(newUserCookie());
    const admin = userIdOf(newUserCookie());
    await t.db.query(`insert into admins (user_id) values ($1)`, [admin]);
    const order = (id: string, user: string, status: string, paidAt: Date | null) =>
      t.db.query(`insert into orders (id, user_id, sku, kind, amount_cents, currency, status, paid_at) values ($1, $2, 'pack_5', 'episode_pack', 400, 'usd', $3, $4)`, [id, user, status, paidAt]);
    await order("o-paid", buyer, "paid", new Date());
    await order("o-pending", buyer, "pending", null);
    await order("o-ours", admin, "paid", new Date());
    await order("o-old", buyer, "paid", new Date(Date.now() - 40 * 86_400_000));
    for (const user of [buyer, admin]) {
      await t.db.query(`insert into plan_entitlements (user_id, plan, status, subscribed_at) values ($1, 'companion', 'active', $2)`, [user, new Date()]);
    }
    expect((await loadEngagement(t.db, { from: today, to: today, includeOurs: false, host: "all" })).paid).toEqual({ orders: 1, plans: 1 });
    expect((await loadEngagement(t.db, { from: today, to: today, includeOurs: true, host: "all" })).paid).toEqual({ orders: 2, plans: 2 });
  });

  it("counts stepping into a date as starting one, in the funnel and by source", async () => {
    await visit(V1, S1, { ref_host: "news.ycombinator.com" }, [
      { e: "page_view", path: "/step-in" },
      { e: "step_in_started", path: "/step-in", props: { as: "you", length: "speed_date" } },
      { e: "page_leave", path: "/step-in", props: { seconds: 30, scroll: 20 } },
    ]);
    const e = await loadEngagement(t.db, { from: today, to: today, includeOurs: false, host: "all" });
    expect(e.funnel.find((f) => f.key === "date_started")?.visitors).toBe(1);
    expect(e.sources.find((s) => s.source !== "direct")?.started).toBe(1);
  });

  it("counts a visitor who only saw the 18+ gate as visited, not entered (2026-11-14, the gate step)", async () => {
    await visit(V1, S1, {}, [{ e: "page_view", path: "/gate" }, { e: "page_leave", path: "/gate", props: { seconds: 8, scroll: 0 } }]);
    await visit(V2, S2, {}, [{ e: "page_view", path: "/gate" }, { e: "page_view", path: "/swipe" }, { e: "page_leave", path: "/swipe", props: { seconds: 3, scroll: 0 } }], IPHONE);
    const e = await loadEngagement(t.db, { from: today, to: today, includeOurs: false, host: "all" });
    const by = Object.fromEntries(e.funnel.map((f) => [f.key, f]));
    expect([by.visited.visitors, by.entered.visitors, by.entered.of_first]).toEqual([2, 1, 50]);
  });

  it("leaves out page loads that were never on screen (prerender, scripts), and says how many (2026-11-11 bounce review)", async () => {
    await visit(V1, S1, {}, [{ e: "page_view", path: "/" }, { e: "button_click", path: "/", props: { label: "Make your character", area: "main" } }]);
    await visit(V2, S2, {}, [{ e: "page_view", path: "/" }]);
    const e = await loadEngagement(t.db, { from: today, to: today, includeOurs: false, host: "all" });
    expect(e.totals).toMatchObject({ visitors: 1, unseen_visitors: 1, bounce_rate: 0 });
    expect(e.funnel.find((f) => f.key === "visited")?.visitors).toBe(1);
    expect(e.returning.new_visitors).toBe(1);
  });

  it("leaves out glances, a link preview's under-2-second look, and counts who did something", async () => {
    await visit(V1, S1, {}, [{ e: "page_view", path: "/" }, { e: "page_leave", path: "/", props: { seconds: 1.1, scroll: 0 } }]);
    await visit(V2, S2, {}, [{ e: "page_view", path: "/" }, { e: "page_leave", path: "/", props: { seconds: 1.5, scroll: 40 } }]);
    await visit(V3, S3, {}, [{ e: "page_view", path: "/" }, { e: "button_click", path: "/", props: { label: "Watch", area: "main" } }, { e: "page_leave", path: "/", props: { seconds: 0.8, scroll: 0 } }]);
    const e = await loadEngagement(t.db, { from: today, to: today, includeOurs: false, host: "all" });
    // V1 glanced (1.1 s, no scroll, no click); V2 scrolled; V3 clicked: both stay, one of them did something.
    expect(e.totals).toMatchObject({ visitors: 2, glance_visitors: 1, unseen_visitors: 0, engaged_visitors: 1 });
  });

  it("counts a hand on the page, not what a page sends by itself: a clip that starts alone, a page that opens (2026-12-29)", async () => {
    const V4 = "44444444-4444-4444-8444-444444444444";
    const S4 = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    // A script that ran the home page: the clip started by itself, and nothing else ever came.
    await visit(V1, S1, {}, [{ e: "page_view", path: "/" }, { e: "cut_play", path: "/", props: { place: "home", where: "home_wide", auto: true, of: 24 } }]);
    // Somebody who watched the clip play for twelve seconds and left: a visitor, and a bounce.
    await visit(V2, S2, {}, [
      { e: "page_view", path: "/" },
      { e: "cut_play", path: "/", props: { place: "home", where: "home_phone", auto: true, of: 24 } },
      { e: "cut_left", path: "/", props: { place: "home", where: "home_phone", via: "hidden", at: 12, of: 24, pct: 50 } },
      { e: "page_leave", path: "/", props: { seconds: 12, scroll: 0 } },
    ], IPHONE);
    // Somebody who pressed the clip's own play button: that is a hand, however short the stay.
    await visit(V3, S3, {}, [
      { e: "page_view", path: "/" },
      { e: "cut_play", path: "/", props: { place: "home", where: "home_wide", auto: false, of: 24 } },
      { e: "page_leave", path: "/", props: { seconds: 1, scroll: 0 } },
    ]);
    // The import page opening says so by itself: a fetcher that loaded it for under a second is still a glance.
    await visit(V4, S4, {}, [{ e: "import_opened", path: "/import" }, { e: "page_view", path: "/import" }, { e: "page_leave", path: "/import", props: { seconds: 0.5, scroll: 0 } }]);
    const e = await loadEngagement(t.db, { from: today, to: today, includeOurs: false, host: "all" });
    expect(e.totals).toMatchObject({ visitors: 2, glance_visitors: 2, unseen_visitors: 0, engaged_visitors: 1, bounce_rate: 50 });
    // The clip's own counts are still read from the events table, for the visitors who were there.
    expect(e.events.find((r) => r.key === "cut_play")).toMatchObject({ count: 2, visitors: 2 });
  });

  it("reads each section as seen → clicked, and a section seen is never engagement on its own (2026-12-06)", async () => {
    // V1 saw the hero and the ways in, and clicked in the ways in; V2 saw the hero, scrolled and clicked nothing.
    await visit(V1, S1, {}, [
      { e: "page_view", path: "/" },
      { e: "section_seen", path: "/", props: { area: "home-hero" } },
      { e: "section_seen", path: "/", props: { area: "home-ways" } },
      { e: "ways_watch", path: "/", props: { area: "home-ways" } },
      { e: "page_leave", path: "/", props: { seconds: 9, scroll: 60 } },
    ]);
    await visit(V2, S2, {}, [
      { e: "page_view", path: "/" },
      { e: "section_seen", path: "/", props: { area: "home-hero" } },
      { e: "page_leave", path: "/", props: { seconds: 6, scroll: 30 } },
    ]);
    // A third only glanced (1.2 s, no scroll): left out like every glance, though its hero counted as seen.
    await visit(V3, S3, {}, [
      { e: "page_view", path: "/" },
      { e: "section_seen", path: "/", props: { area: "home-hero" } },
      { e: "page_leave", path: "/", props: { seconds: 1.2, scroll: 0 } },
    ]);
    const e = await loadEngagement(t.db, { from: today, to: today, includeOurs: false, host: "all" });
    expect(e.sections).toEqual([
      { area: "home-hero", seen: 2, clicked: 0, rate: 0 },
      { area: "home-ways", seen: 1, clicked: 1, rate: 100 },
    ]);
    // Seeing a section doesn't make V2 engaged, nor V3 more than a glance.
    expect(e.totals).toMatchObject({ visitors: 2, glance_visitors: 1, engaged_visitors: 1 });
    expect(e.events.map((r) => r.key)).not.toContain("section_seen");
  });

  it("counts a section as on screen at 40% of itself, or 40% of the screen for a tall one", () => {
    expect(sectionShowing(0.4, 100, 800)).toBe(true);
    expect(sectionShowing(0.39, 100, 800)).toBe(false);
    expect(sectionShowing(0.2, 400, 800)).toBe(true); // a tall section filling half the screen
    expect(sectionShowing(0.1, 0, 0)).toBe(false);
  });

  it("counts a new visitor as back once any later day has a row of theirs (2026-11-07 review, the fourth number)", async () => {
    await visit(V1, S1, {}, [{ e: "page_view", path: "/" }, { e: "page_leave", path: "/", props: { seconds: 5, scroll: 20 } }]);
    await visit(V2, S2, {}, [{ e: "page_view", path: "/watch" }, { e: "page_leave", path: "/watch", props: { seconds: 3, scroll: 0 } }], IPHONE);
    // V1 comes back tomorrow (written straight to the table: the beacon only writes "now").
    await t.db.query(`insert into web_events (at, visitor, session, event, path) values (now() + interval '1 day', $1, $2, 'page_view', '/watch')`, [
      V1,
      "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
    ]);
    const e = await loadEngagement(t.db, { from: today, to: today, includeOurs: false, host: "all" });
    expect(e.returning).toEqual({ new_visitors: 2, returned: 1, rate: 50 });
  });

  it("is owner-only", async () => {
    const get = (headers: Record<string, string>) => getEngagement(new Request(`${BASE_URL}/api/admin/engagement?from=${today}&to=${today}`, { headers }));
    expect((await get({ "x-frontier-key": "wrong" })).status).toBe(403);
    const res = await get({ "x-frontier-key": PASSWORD });
    expect(res.status).toBe(200);
    expect((await res.json()).query).toMatchObject({ from: today, to: today, host: "all", includeOurs: false });
  });
});
