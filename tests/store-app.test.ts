// The Google Play app is this site, opened full screen (lib/store-app.ts, docs/android.md). Google lets it open what
// someone already has, and nothing in it may sell anything or lead to After Dark: these hold the site to that.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as assetLinksRoute } from "@/app/.well-known/assetlinks.json/route";
import { POST as marketPost } from "@/app/api/money/market/route";
import { POST as tipsPost } from "@/app/api/money/tips/route";
import { POST as planCheckout } from "@/app/api/plans/checkout/route";
import { DELETE as unblockPost, POST as blockPost } from "@/app/api/watch-parties/[id]/block/route";
import { afterDarkDoor } from "@/lib/adult/door";
import { ADULT_COOKIE } from "@/lib/age";
import { EDGE_MARK_HEADER } from "@/lib/edge-cache";
import { ANDROID_PACKAGE, assetLinks, closedInStoreApp, hasStoreAppCookie, inStoreApp, keepStoreAppCookie, NOT_IN_APP_PATH, openedByStoreApp, STORE_APP_CLOSED, STORE_APP_HEADER, STORE_APP_SALES, storeAppScript } from "@/lib/store-app";
import { createPremiereParty, getRoomState, postMessage } from "@/lib/watch";
import { proxy } from "@/proxy";
import { api, jsonRequest, newUserCookie, openPayments, setupEpisode, signedInCookie, startTestDb, TEST_SESSION_SECRET, userIdOf } from "./helpers";

const ROOT = join(__dirname, "..");
const PHONE = "Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0 Mobile Safari/537.36";
const APP = "bz_app=play";
const visit = (path: string, headers: Record<string, string> = {}) => proxy(new NextRequest(`https://botchelor.com${path}`, { headers: { "user-agent": PHONE, ...headers } }));
const to = (res: Response) => (res.headers.get("location") ? new URL(res.headers.get("location")!).pathname : null);
/** What the proxy hands the page as a request header. */
const handed = (res: Response, name: string) => res.headers.get(`x-middleware-request-${name}`);

describe("knowing a visit from the app", () => {
  afterEach(() => vi.unstubAllEnvs());

  afterEach(() => vi.unstubAllEnvs());

  it("knows its query and Android's referrer, and nothing that only looks like them", () => {
    expect(openedByStoreApp(new URLSearchParams("bz_app=play"), null)).toBe(true);
    expect(openedByStoreApp(new URLSearchParams(), `android-app://${ANDROID_PACKAGE}`)).toBe(true);
    expect(openedByStoreApp(new URLSearchParams(), `android-app://${ANDROID_PACKAGE}/`)).toBe(true);
    expect(openedByStoreApp(new URLSearchParams(), `android-app://${ANDROID_PACKAGE}.other/`)).toBe(false);
    expect(openedByStoreApp(new URLSearchParams("bz_app=1"), "https://botchelor.com/")).toBe(false);
    expect(hasStoreAppCookie("a=1; bz_app=play")).toBe(true);
    expect(hasStoreAppCookie("xbz_app=play; bz_app=playing")).toBe(false);
  });

  it("marks the whole visit: a session cookie, and the page told", () => {
    const res = visit("/watch?bz_app=play");
    expect(handed(res, STORE_APP_HEADER)).toBe("play");
    const cookie = res.headers.getSetCookie().find((c) => c.startsWith("bz_app="));
    expect(cookie).toMatch(/^bz_app=play; Path=\/; Secure; SameSite=lax$/i);
    // The next page has no query: the cookie says it, and isn't set again.
    const next = visit("/watch", { cookie: APP });
    expect(handed(next, STORE_APP_HEADER)).toBe("play");
    expect(next.headers.getSetCookie().some((c) => c.startsWith("bz_app="))).toBe(false);
  });

  it("never takes the header's word from outside", () => {
    expect(handed(visit("/watch", { [STORE_APP_HEADER]: "play" }), STORE_APP_HEADER)).toBe(null);
    expect(visit("/watch").headers.getSetCookie().some((c) => c.startsWith("bz_app="))).toBe(false);
  });

  it("keeps the app's pages out of the edge cache, which everyone shares", () => {
    vi.stubEnv("SITE_URL", "https://botchelor.com");
    vi.stubEnv("GEO_HEADERS", "cloudflare");
    const place = { "cf-ipcountry": "US", "cf-region-code": "CA", "x-bz-place": "US-CA" };
    expect(visit("/watch", place).headers.get(EDGE_MARK_HEADER)).not.toBe(null);
    expect(visit("/watch", { ...place, referer: `android-app://${ANDROID_PACKAGE}/` }).headers.get(EDGE_MARK_HEADER)).toBe(null);
    expect(visit("/watch", { ...place, cookie: APP }).headers.get(EDGE_MARK_HEADER)).toBe(null);
  });
});

describe("one phone, two windows: the app and Chrome share their cookies", () => {
  /** A browser tab, as far as the two scripts look at one. */
  function tab({ url = "https://botchelor.com/watch", referrer = "", standalone = false, jar, stored = new Map<string, string>() }: { url?: string; referrer?: string; standalone?: boolean; jar: { cookie: string }; stored?: Map<string, string> }) {
    const reload = vi.fn();
    const where = new URL(url);
    vi.stubGlobal("location", { search: where.search, protocol: where.protocol, reload });
    vi.stubGlobal("sessionStorage", { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => void stored.set(k, v) });
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: standalone && q.includes("standalone") }));
    vi.stubGlobal("document", {
      referrer,
      get cookie() {
        return jar.cookie;
      },
      set cookie(c: string) {
        jar.cookie = /Max-Age=0/.test(c) ? "" : c.split(";")[0];
      },
    });
    return { reload, stored };
  }
  const run = () => new Function(storeAppScript)();
  afterEach(() => vi.unstubAllGlobals());

  it("leaves the app alone, on its first page and the ones after", () => {
    const jar = { cookie: APP };
    const first = tab({ url: "https://botchelor.com/?bz_app=play", jar });
    run();
    expect(first.stored.get("bz_app")).toBe("play");
    const next = tab({ jar, stored: first.stored });
    run();
    expect([first.reload.mock.calls.length, next.reload.mock.calls.length, jar.cookie]).toEqual([0, 0, APP]);
  });

  it("gives Chrome the site back, then the app its rules when it's in front again", () => {
    const jar = { cookie: APP };
    const chrome = tab({ jar });
    run();
    expect(chrome.reload).toHaveBeenCalledTimes(1);
    expect(jar.cookie).toBe("");

    tab({ jar, stored: new Map([["bz_app", "play"]]) });
    expect(keepStoreAppCookie(true)).toBe(false); // the page on screen is already the app's
    expect(jar.cookie).toBe(APP);
    jar.cookie = "";
    expect(keepStoreAppCookie(false)).toBe(true); // this one came as the site: load it again
  });

  it("does nothing in a tab that was never the app", () => {
    const jar = { cookie: "" };
    tab({ jar });
    expect(keepStoreAppCookie(false)).toBe(false);
    expect(jar.cookie).toBe("");
  });
});

describe("pages that sell something, in the app", () => {
  it("are closed in every language, and open on the site", () => {
    for (const p of ["/shop", "/pricing", "/companion/plan", "/market", "/agents/pricing", "/after-dark/subscribe", "/about", "/es/pricing"]) {
      expect(to(visit(`${p}?bz_app=play`)), p).toBe(NOT_IN_APP_PATH);
      expect(to(visit(p, { cookie: `${APP}; ${ADULT_COOKIE}=1` })), p).toBe(NOT_IN_APP_PATH);
      expect(to(visit(p, { cookie: `${ADULT_COOKIE}=1` })), p).not.toBe(NOT_IN_APP_PATH);
    }
  });

  it("close themselves and what's under them, not a neighbour with the same start", () => {
    expect(closedInStoreApp("/shop")).toBe(true);
    expect(closedInStoreApp("/after-dark/studio/x")).toBe(true);
    for (const p of ["/marketing", "/shops", "/companion", "/agents", "/", NOT_IN_APP_PATH, "/delete-account"]) expect(closedInStoreApp(p), p).toBe(false);
  });

  it("aren't linked from anywhere that doesn't ask about the app first", () => {
    // Pages of words, where the link is inside a sentence: app/ux/chrome.css [data-store-app] makes it plain words there.
    const WORDS = new Set(["app/press/page.tsx", "app/legal/sections.tsx"]);
    // Drawn only for an admin, or for someone After Dark is open to, which nobody is in the app (lib/adult/place.ts); or a
    // path that's compared and never linked.
    const NOT_THERE = new Set([
      "app/account/keys/page.tsx",
      "app/characters/[id]/AfterDarkPhotos.tsx",
      "app/showcase/RemixButton.tsx",
      "app/FunnelBeacon.tsx",
      "app/account/AccountPanel.tsx",
      "app/showcase/reels/feed.tsx",
    ]);
    const roots = STORE_APP_SALES.map((r) => r.slice(0, -1).replace(/[/-]/g, "\\$&"));
    const link = new RegExp(`["'\`](?:${roots.join("|")})(?=["'\`/?#$])`);
    const loose = readdirSync(join(ROOT, "app"), { recursive: true })
      .map((f) => `app/${String(f)}`)
      .filter((f) => f.endsWith(".tsx") && !/^app\/(admin|api)\//.test(f))
      .filter((f) => !closedInStoreApp(f.slice("app".length).replace(/\/[^/]*$/, "")))
      .filter((f) => !WORDS.has(f) && !NOT_THERE.has(f))
      .filter((f) => {
        const src = readFileSync(join(ROOT, f), "utf8");
        return link.test(src) && !/\b(NotInStoreApp|useStoreApp|inStoreApp|STORE_APP_HEADER)\b/.test(src);
      });
    expect(loose, "Wrap the link in <NotInStoreApp> (app/StoreApp.tsx, docs/android.md)").toEqual([]);
    const css = readFileSync(join(ROOT, "app/ux/chrome.css"), "utf8");
    for (const r of ["/shop", "/pricing", "/companion/plan", "/market", "/agents/pricing", "/after-dark", "/about", "/costs", "/making-of"]) expect(css.slice(css.indexOf("[data-store-app]")), r).toContain(r);
  });
});

describe("the site's half of the app's proof", () => {
  const PRINT = Array.from({ length: 32 }, (_, i) => (i + 16).toString(16).toUpperCase()).join(":");
  afterEach(() => vi.unstubAllEnvs());

  it("is no page until a certificate is set, then names the app and it", async () => {
    vi.stubEnv("ANDROID_CERT_SHA256", "");
    expect(assetLinksRoute().status).toBe(404);
    vi.stubEnv("ANDROID_CERT_SHA256", ` ${PRINT.toLowerCase()} , not-a-print`);
    const res = assetLinksRoute();
    expect(res.headers.get("content-type")).toMatch(/^application\/json/);
    expect(await res.json()).toEqual([
      { relation: ["delegate_permission/common.handle_all_urls"], target: { namespace: "android_app", package_name: ANDROID_PACKAGE, sha256_cert_fingerprints: [PRINT] } },
    ]);
    expect(assetLinks({ ANDROID_CERT_SHA256: "AA:BB" })).toBe(null);
  });

  it("agrees with the app: the same id, the same query", () => {
    const gradle = readFileSync(join(ROOT, "android/app/build.gradle"), "utf8");
    expect(gradle).toContain(`applicationId "${ANDROID_PACKAGE}"`);
    const launcher = readFileSync(join(ROOT, "android/app/src/main/java/com/botchelor/app/LauncherActivity.java"), "utf8");
    expect(launcher).toContain(`PARAM = "bz_app"`);
    expect(launcher).toContain(`VALUE = "play"`);
    // A link the phone hands the app is never to a page that's closed in it.
    const manifest = readFileSync(join(ROOT, "android/app/src/main/AndroidManifest.xml"), "utf8");
    const paths = [...manifest.matchAll(/android:pathPrefix="([^"]+)"/g)].map((m) => m[1]);
    expect(paths.length).toBeGreaterThan(3);
    expect(paths.filter((p) => STORE_APP_CLOSED.some((c) => c.startsWith(p) || p.startsWith(c)))).toEqual([]);
  });
});

describe("the server, in the app", () => {
  let t: Awaited<ReturnType<typeof startTestDb>>;
  beforeAll(async () => {
    t = await startTestDb();
  });
  afterAll(async () => {
    await t.close();
  });
  beforeEach(async () => {
    await t.reset();
    openPayments(vi.stubEnv);
    vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
  });
  afterEach(() => vi.unstubAllEnvs());

  it("refuses every checkout before anything is recorded", async () => {
    const cookie = `${signedInCookie(crypto.randomUUID()).split(";")[0]}; ${APP}`;
    const answers = await Promise.all([
      api.checkout({ sku: "pack_5", attest: true }, cookie),
      planCheckout(jsonRequest("/api/plans/checkout", { plan: "companion", attest: true }, { cookie })),
      tipsPost(jsonRequest("/api/money/tips", {}, { cookie })),
      marketPost(jsonRequest("/api/money/market", { action: "buy", listing_id: "x", attest: true }, { cookie })),
    ]);
    // Tips and the market answer 404 where they're switched off; none of the four ever hands back an address to pay at.
    for (const res of answers) expect([403, 404, 422], String(res.status)).toContain(res.status);
    expect(answers[0].status).toBe(403);
    expect((await answers[0].json()).error).toBe("not_sold_in_app");
    expect(answers[1].status).toBe(403);
    expect((await t.db.query<{ n: number }>("select count(*)::int as n from orders")).rows[0].n).toBe(0);
  });

  it("has no door to After Dark, for anyone", async () => {
    vi.stubEnv("ADULT_MODE", "1");
    const id = crypto.randomUUID();
    const headers = new Headers({ cookie: APP });
    expect(inStoreApp(headers)).toBe(true);
    expect(await afterDarkDoor(t.db, { userId: id, authenticated: true }, headers)).toEqual({ door: false, threshold: false, admin: false });
  });
});

describe("blocking someone in a room's chat", () => {
  const T0 = new Date("2026-06-01T12:00:00.000Z");
  const now = new Date(T0.getTime() + 10_000);
  let t: Awaited<ReturnType<typeof startTestDb>>;
  beforeAll(async () => {
    t = await startTestDb();
  });
  afterAll(async () => {
    await t.close();
  });
  beforeEach(async () => {
    await t.reset();
  });

  it("hides their messages from the blocker only, until they take it back", async () => {
    const { creator, episode } = await setupEpisode("second_date");
    const room = await createPremiereParty(t.db, episode.id, userIdOf(creator), T0);
    if (!room.ok) throw new Error(room.error);
    const [loud, viewer] = [newUserCookie(), newUserCookie()];
    const posted = await postMessage(t.db, room.id, userIdOf(loud), "sit down, Greg", now);
    if (!posted.ok) throw new Error(posted.error);
    const block = (body: unknown, cookie: string) => blockPost(jsonRequest(`/api/watch-parties/${room.id}/block`, body, { cookie }), { params: Promise.resolve({ id: room.id }) });
    const seenBy = async (cookie: string) => {
      const state = (await getRoomState(t.db, room.id, userIdOf(cookie), now))!;
      return { messages: state.messages.length, blocked: state.chat_blocked };
    };

    expect(await seenBy(viewer)).toEqual({ messages: 1, blocked: 0 });
    expect((await block({}, viewer)).status).toBe(422);
    expect((await block({ message_id: "nope" }, viewer)).status).toBe(404);
    expect((await block({ message_id: posted.id }, loud)).status).toBe(422);

    expect((await block({ message_id: posted.id }, viewer)).status).toBe(201);
    expect((await block({ message_id: posted.id }, viewer)).status).toBe(201);
    expect(await seenBy(viewer)).toEqual({ messages: 0, blocked: 1 });
    expect(await seenBy(newUserCookie())).toEqual({ messages: 1, blocked: 0 });

    const undo = await unblockPost(jsonRequest(`/api/watch-parties/${room.id}/block`, {}, { cookie: viewer, method: "DELETE" }));
    expect(undo.status).toBe(200);
    expect(await seenBy(viewer)).toEqual({ messages: 1, blocked: 0 });
  });
});
