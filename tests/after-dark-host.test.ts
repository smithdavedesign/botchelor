import { AsyncLocalStorage } from "node:async_hooks";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { NextRequest } from "next/server";
import { aiTextPageHeaders } from "@/lib/ai-mark";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GET as carry } from "@/app/api/auth/carry/route";
import { runAdultTool } from "@/lib/adult/mcp";
import {
  AFTER_DARK_ROBOTS,
  afterDarkBase,
  afterDarkElsewhere,
  afterDarkHref,
  afterDarkNextConfig,
  afterDarkOnly,
  afterDarkOrigin,
  isAfterDarkPage,
} from "@/lib/after-dark-host";
import { signCarry, signSession, verifySession } from "@/lib/auth";
import { getDb, setDbForTests, type Db } from "@/lib/db";
import { SECURITY_HEADERS } from "@/lib/security-headers";
import { seenFilters, type ShowcaseViewer } from "@/lib/showcase";
import { requestBase } from "@/lib/site";
import { proxy as middleware } from "@/proxy";

// Next's own test helper for next.config's redirects expects the AsyncLocalStorage that Next's server sets up.
(globalThis as { AsyncLocalStorage?: unknown }).AsyncLocalStorage ??= AsyncLocalStorage;
const { unstable_getResponseFromNextConfig: viaNextConfig, getRedirectUrl } = await import("next/experimental/testing/server");

// After Dark on a host of its own (lib/after-dark-host.ts, docs/after-dark-hosting.md). The switch is off unless
// AFTER_DARK_ORIGIN is set, and off means exactly today's behaviour: the first block pins today's responses.
const UID = "0cbfb3b3-1111-4222-8333-444455556666";
const SECRET = ["carry", "test", "secret", "abcdefghij0123456789"].join("-");
const AD = "https://ad.botchelor.com";
const SHOW = "https://botchelor.com";
const ROOT = join(import.meta.dirname, "..");
const CHROME = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36";
const GOOGLEBOT = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";

afterEach(() => vi.unstubAllEnvs());

/** What a response does, in one line: status, where it sends the browser, whether it passes through, what it sets. */
function fingerprint(res: Response): string {
  const cookies = res.headers.getSetCookie().map((c) => c.split("=")[0]);
  return [res.status, res.headers.get("location") ?? "-", res.headers.get("x-middleware-next") ? "next" : "-", cookies.join(",") || "-"].join(" ");
}
const page = (url: string, headers: Record<string, string> = {}) =>
  fingerprint(middleware(new NextRequest(url, { headers: { "user-agent": CHROME, ...headers } })));

/** Today's answers (captured from main before After Dark could move), for every kind of request the switch touches. */
const TODAY: [string, Record<string, string>, string][] = [
  ["https://botchelor.com/after-dark", {}, "307 https://botchelor.com/gate?from=%2Fafter-dark - -"],
  ["https://botchelor.com/after-dark/house-a/house-b?play=1", { cookie: `bz_adult=1; bz_uid=${UID}` }, "200 - next -"],
  ["https://botchelor.com/admin/after-dark/settings", { cookie: "bz_adult=1" }, "200 - next -"],
  ["https://botchelor.com/admin/after-dark", {}, "307 https://botchelor.com/gate?from=%2Fadmin%2Fafter-dark - -"],
  ["https://botchelor.com/after-dark", { "user-agent": GOOGLEBOT }, "200 - next -"],
  ["https://botchelor.com/after-darkness", { cookie: "bz_adult=1" }, "200 - next -"],
  ["https://botchelor.com/watch", { cookie: "bz_adult=1" }, "200 - next -"],
  ["https://botchelor.com/", {}, "200 - next -"], // the PG show opens without the gate since 2026-11-14 (proxy.ts)
  ["https://botchelor.com/shop", {}, "307 https://botchelor.com/gate?from=%2Fshop - -"],
  ["https://botchelor.com/gate?from=/after-dark", {}, "200 - next -"],
  ["https://botchelor.com/llms.txt", {}, "200 - next -"],
  ["https://botchelor.com/robots.txt", {}, "200 - next -"],
  ["https://botchelor.com/after-dark?repohq-notrack=1", {}, "307 https://botchelor.com/gate?from=%2Fafter-dark%3Frepohq-notrack%3D1 - repohq_notrack"],
  ["https://botchelor.vercel.app/after-dark", {}, "308 https://botchelor.com/after-dark - -"],
  ["https://botchelor.vercel.app/after-dark?x=1", { cookie: `bz_uid=${UID}` }, "307 https://botchelor.vercel.app/api/auth/carry?to=%2Fafter-dark%3Fx%3D1 - -"],
  ["https://ad.botchelor.com/after-dark", { cookie: "bz_adult=1" }, "200 - next -"],
  ["https://ad.botchelor.com/watch", {}, "200 - next -"],
  ["https://ad.botchelor.com/shop", {}, "307 https://ad.botchelor.com/gate?from=%2Fshop - -"],
];

/** The carry route's answers today for the requests the After Dark hop adds meaning to. */
const CARRY_TODAY: [string, Record<string, string>, string][] = [
  ["https://botchelor.com/api/auth/carry?to=/after-dark", {}, "302 /after-dark - -"],
  ["https://botchelor.com/api/auth/carry?to=/after-dark", { cookie: `bz_uid=${UID}` }, "302 /after-dark - -"],
  ["https://botchelor.com/api/auth/carry?n=abcdefghijklmnopqrstuv&to=/after-dark", { cookie: `bz_uid=${UID}` }, "302 https://botchelor.com/after-dark - -"],
  ["https://ad.botchelor.com/api/auth/carry?to=/after-dark", {}, "302 /after-dark - -"],
  ["https://ad.botchelor.com/api/auth/carry?n=abcdefghijklmnopqrstuv&to=/after-dark", { cookie: `bz_uid=${UID}` }, "302 https://botchelor.com/after-dark - -"],
  ["https://ad.botchelor.com/api/auth/carry?t=carry.v2.e30.AAAA&to=/after-dark", { cookie: "bz_carry=abcdefghijklmnopqrstuv" }, "302 /after-dark - bz_carry"],
];

describe("with the switch off (no AFTER_DARK_ORIGIN): exactly today's behaviour", () => {
  it("the middleware answers every request as it did before", () => {
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "botchelor.com");
    for (const [url, headers, today] of TODAY) expect(`${url} → ${page(url, headers)}`).toBe(`${url} → ${today}`);
  });

  it("the carry route answers as it did before: botchelor.com never mints, and no host starts an After Dark hop", async () => {
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "botchelor.com");
    vi.stubEnv("SESSION_SECRET", SECRET);
    for (const [url, headers, today] of CARRY_TODAY) expect(`${url} → ${fingerprint(await carry(new Request(url, { headers })))}`).toBe(`${url} → ${today}`);
  });

  it("next.config is what it was", async () => {
    vi.stubEnv("AFTER_DARK_ORIGIN", "");
    vi.stubEnv("AFTER_DARK_ONLY", "");
    vi.resetModules();
    const { default: config } = await import("@/next.config");
    // Plus the "AI-generated" headers on the shipped cast pictures (lib/ai-mark.ts), which don't depend on the switch.
    // And ffmpeg (lib/media-tools/ffmpeg.ts), only in the routes that run it (the face kit's stills too, 299f395), which don't depend on the switch either.
    const ffmpeg = ["./node_modules/ffmpeg-static/ffmpeg", "./node_modules/ffmpeg-static/index.js", "./node_modules/ffmpeg-static/package.json"];
    const fonts = ["./assets/fonts/*.ttf"];
    expect(config).toEqual({
      serverExternalPackages: ["@electric-sql/pglite", "ffmpeg-static"],
      outputFileTracingExcludes: { "/**": ["./public/**/*"] },
      outputFileTracingIncludes: {
        "/api/admin/after-dark/moments": ffmpeg,
        "/api/admin/after-dark/export": ffmpeg,
        "/api/admin/after-dark/shorts": ffmpeg,
        "/api/admin/showcase/animate": ffmpeg,
        "/api/jobs/showcase-check": ffmpeg,
        "/api/face-kit": ffmpeg,
        "/api/characters/[id]/tape": ffmpeg,
        // The share cards' fonts (lib/og-type.tsx, 2026-11-27), only in the routes that draw a card.
        "/opengraph-image": fonts,
        "/share-card.png": fonts,
        "/**/opengraph-image": fonts,
        "/characters/[id]/moment.png": fonts,
        "/shows/botchelor/[slug]/poster.png": fonts,
        "/api/og/**": fonts,
      },
      headers: expect.any(Function),
      // No X-Powered-By (2026-11-10 company pass), with or without the switch.
      poweredByHeader: false,
      // The image optimizer keeps sharp's memory limits (lib/sharp-limits.ts), and a wrong address gets a page built once
      // (app/global-not-found.tsx), with or without the switch.
      experimental: { imgOptConcurrency: 1, imgOptOperationCache: false, globalNotFound: true },
      // The show's words as addresses (lib/site-redirects.ts, 2026-11-07 audit item 14), with or without the switch.
      redirects: expect.any(Function),
    });
    expect(await config.redirects!()).toEqual([
      // The seasons, under their show (2026-12-09).
      { source: "/seasons", destination: "/shows/botchelor", permanent: true },
      { source: "/seasons/:path+", destination: "/shows/botchelor/:path+", permanent: true },
      { source: "/reels", destination: "/showcase/reels", permanent: false },
      { source: "/messages", destination: "/chat", permanent: false },
      // The town's name with no neighbourhood after it (lib/town-places.ts): the town's front page.
      { source: "/heartsease", destination: "/town", permanent: false },
      { source: "/december", destination: "/shows/botchelor/december-2026?utm_source=clip&utm_medium=clip&utm_campaign=december", permanent: false, missing: [{ type: "query", key: "utm_source" }] },
      { source: "/december", destination: "/shows/botchelor/december-2026", permanent: false },
      { source: "/tournaments", destination: "/calls#brackets", permanent: false },
      { source: "/clubs", destination: "/characters?tab=people#clubs", permanent: false },
    ]);
    expect(await config.headers!()).toEqual([
      // The security headers on every response (lib/security-headers.ts), which don't depend on the switch.
      { source: "/:path*", headers: [...SECURITY_HEADERS] },
      // Pages that show generated text carry the "AI-generated" header (lib/ai-mark.ts AI_TEXT_PAGES, 2026-11-29).
      ...aiTextPageHeaders(),
      // The cast's files, kept a week (a redrawn face gets a new name).
      {
        source: "/cast/:file*",
        headers: [
          { key: "x-ai-generated", value: "true" },
          { key: "link", value: '</content-policy>; rel="describedby"' },
          { key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=86400" },
        ],
      },
      // The walkable town's baked art (scripts/town-art/bake.mjs), kept a year: each file is named for its own pixels.
      { source: "/town/art/:file*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
      // The sitemap, an hour; /making-of's share picture, a day in a browser and a week at the edge.
      { source: "/sitemap.xml", headers: [{ key: "Cache-Control", value: "public, max-age=3600, s-maxage=3600" }] },
      { source: "/making-of/share.jpg", headers: [{ key: "Cache-Control", value: "public, max-age=86400, s-maxage=604800" }] },
    ]);
    expect(afterDarkNextConfig({}, SHOW)).toEqual({});
    expect(afterDarkNextConfig({ AFTER_DARK_ONLY: "1" }, SHOW)).toEqual({}); // only with an origin
  });

  it("the links, the link base, MCP's After Dark tools and the database are as they were", async () => {
    vi.stubEnv("AFTER_DARK_ORIGIN", "");
    for (const p of ["/after-dark", "/after-dark/a/b", "/admin/after-dark/settings"]) expect(afterDarkHref(p)).toBe(p);
    expect(afterDarkBase(SHOW)).toBe(SHOW);
    expect(requestBase(new Request("http://localhost:4466/api/mcp"))).toBe("http://localhost:4466");
    expect([afterDarkOrigin(), afterDarkOnly(), afterDarkElsewhere()]).toEqual([null, false, null]);
    const db = { query: async () => ({ rows: [] }) } as unknown as Db;
    // after_dark_settings works while After Dark is off; on the show with the switch on, it would refuse (below).
    expect(await runAdultTool(db, "after_dark_pairs", {})).toEqual({ error: "After dark is off: turn it on in its settings (/admin/after-dark/settings)." });
  });
});

describe("the settings", () => {
  it("read the origin as an origin, and After Dark's own host only with one", () => {
    expect(afterDarkOrigin({ AFTER_DARK_ORIGIN: " https://ad.botchelor.com/ " })).toBe(AD);
    expect(afterDarkOrigin({ AFTER_DARK_ORIGIN: "https://ad.botchelor.com/after-dark" })).toBe(AD);
    for (const bad of ["", "ad.botchelor.com", "javascript:alert(1)", "ftp://ad.botchelor.com"]) expect(afterDarkOrigin({ AFTER_DARK_ORIGIN: bad })).toBeNull();
    expect(afterDarkOnly({ AFTER_DARK_ORIGIN: AD, AFTER_DARK_ONLY: "1" })).toBe(true);
    expect(afterDarkOnly({ AFTER_DARK_ONLY: "1" })).toBe(false);
    expect(afterDarkOnly({ AFTER_DARK_ORIGIN: AD, AFTER_DARK_ONLY: "true" })).toBe(false);
    expect(afterDarkElsewhere({ AFTER_DARK_ORIGIN: AD })).toBe(AD);
    expect(afterDarkElsewhere({ AFTER_DARK_ORIGIN: AD, AFTER_DARK_ONLY: "1" })).toBeNull();
  });

  it("know After Dark's pages, and nothing that only starts like them", () => {
    for (const p of ["/after-dark", "/after-dark/a/b", "/after-dark/subscribe", "/admin/after-dark", "/admin/after-dark/graph"]) expect(isAfterDarkPage(p)).toBe(true);
    for (const p of ["/after-darkness", "/admin", "/admin/after-darker", "/", "/api/admin/after-dark"]) expect(isAfterDarkPage(p)).toBe(false);
  });

  it("make the show's After Dark links go in through its host's sign-in hop; on that host they stay as they are", () => {
    expect(afterDarkHref("/after-dark/a/b?play=1", { AFTER_DARK_ORIGIN: AD })).toBe(`${AD}/api/auth/carry?to=%2Fafter-dark%2Fa%2Fb%3Fplay%3D1`);
    expect(afterDarkHref("/after-dark", { AFTER_DARK_ORIGIN: AD, AFTER_DARK_ONLY: "1" })).toBe("/after-dark");
    expect(afterDarkBase(SHOW, { AFTER_DARK_ORIGIN: AD })).toBe(AD);
  });
});

/** The show's deployment (Vercel), with After Dark moved out. */
function asShow() {
  vi.unstubAllEnvs();
  vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "botchelor.com");
  vi.stubEnv("SESSION_SECRET", SECRET);
  vi.stubEnv("AFTER_DARK_ORIGIN", AD);
  vi.stubEnv("AFTER_DARK_ONLY", "");
}
/** After Dark's own deployment (DigitalOcean): not on Vercel, the show's address in SITE_URL. */
function asAfterDark() {
  vi.unstubAllEnvs();
  vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "");
  vi.stubEnv("SITE_URL", SHOW);
  vi.stubEnv("SESSION_SECRET", SECRET);
  vi.stubEnv("AFTER_DARK_ORIGIN", AD);
  vi.stubEnv("AFTER_DARK_ONLY", "1");
}

describe("on the show, with After Dark moved out (AFTER_DARK_ORIGIN)", () => {
  it("sends After Dark's pages there: through the sign-in hop with an identity to bring, straight there without", () => {
    asShow();
    expect(page(`${SHOW}/after-dark/a/b?play=1`, { cookie: `bz_adult=1; bz_uid=${UID}` })).toBe(`307 ${AD}/api/auth/carry?to=%2Fafter-dark%2Fa%2Fb%3Fplay%3D1 - -`);
    expect(page(`${SHOW}/admin/after-dark/settings`, { cookie: "bz_sess=v1.x.y" })).toBe(`307 ${AD}/api/auth/carry?to=%2Fadmin%2Fafter-dark%2Fsettings - -`);
    expect(page(`${SHOW}/after-dark/subscribe`)).toBe(`307 ${AD}/after-dark/subscribe - -`);
    expect(page(`${SHOW}/after-dark`, { "user-agent": GOOGLEBOT, cookie: `bz_uid=${UID}` })).toBe(`307 ${AD}/after-dark - -`);
  });

  it("sends a browser that answered the 18+ question through the hop too, identity or not (2026-11-07 audit, item 21)", () => {
    asShow();
    expect(page(`${SHOW}/after-dark/subscribe`, { cookie: "bz_adult=1" })).toBe(`307 ${AD}/api/auth/carry?to=%2Fafter-dark%2Fsubscribe - -`);
    expect(page(`${SHOW}/after-dark`, { "user-agent": GOOGLEBOT, cookie: "bz_adult=1" })).toBe(`307 ${AD}/after-dark - -`);
  });

  it("leaves every other page exactly as it was", () => {
    asShow();
    const others = TODAY.filter(([u]) => !isAfterDarkPage(new URL(u).pathname));
    expect(others.length).toBeGreaterThan(5);
    for (const [url, headers, today] of others) expect(`${url} → ${page(url, headers)}`).toBe(`${url} → ${today}`);
    // The old host still moves to botchelor.com first, as before; After Dark's move happens there.
    expect(page("https://botchelor.vercel.app/after-dark")).toBe("308 https://botchelor.com/after-dark - -");
    expect(page("https://botchelor.vercel.app/after-dark?x=1", { cookie: `bz_uid=${UID}` })).toBe("307 https://botchelor.vercel.app/api/auth/carry?to=%2Fafter-dark%3Fx%3D1 - -");
  });

  it("sends After Dark's APIs and look tiles there, method and query kept, and nothing else (next.config)", async () => {
    asShow();
    const config = afterDarkNextConfig(process.env, SHOW);
    expect(config.env).toEqual({ AFTER_DARK_ORIGIN: AD });
    const go = async (path: string) => {
      const res = await viaNextConfig({ url: `${SHOW}${path}`, nextConfig: config });
      return `${res.status} ${getRedirectUrl(res) ?? "-"}`;
    };
    expect(await go("/api/admin/after-dark/media/pic-1?until=9&sig=x")).toBe(`307 ${AD}/api/admin/after-dark/media/pic-1?until=9&sig=x`);
    expect(await go("/api/admin/after-dark")).toBe(`307 ${AD}/api/admin/after-dark`);
    expect(await go("/api/jobs/eval-after-dark")).toBe(`307 ${AD}/api/jobs/eval-after-dark`);
    expect(await go("/api/looks/nsfw-woman-body-curvy")).toBe(`307 ${AD}/api/looks/nsfw-woman-body-curvy`);
    for (const stays of ["/api/looks/pg-woman", "/api/looks/nsfw-x/y", "/api/admin/after-darkness", "/api/jobs/eval", "/api/mcp", "/api/webhooks/stripe", "/api/jobs/daily", "/after-dark"]) {
      expect(`${stays} ${await go(stays)}`).toBe(`${stays} 200 -`);
    }
  });

  it("refuses After Dark's MCP tools, naming the host they run on", async () => {
    asShow();
    const db = { query: async () => ({ rows: [] }) } as unknown as Db;
    for (const tool of ["after_dark_settings", "after_dark_write", "after_dark_reel"]) {
      expect(await runAdultTool(db, tool, { a: "x", b: "y" })).toEqual({ error: `After Dark runs on its own host now: connect to ${AD}/api/mcp (with the admin key) for its tools.` });
    }
  });
});

describe("on After Dark's own host (AFTER_DARK_ONLY=1)", () => {
  it("serves After Dark's pages and the 18+ gate, kept out of search, and sends the show's pages to the show", () => {
    asAfterDark();
    // With a fresh signed place (lib/place.ts; the middleware reads only its expiry), the page is served.
    const placed = `bz_adult=1; bz_place=place.v1.US.CA.${Math.floor(Date.now() / 1000) + 600}.sig`;
    const res = middleware(new NextRequest(`${AD}/after-dark/a/b`, { headers: { "user-agent": CHROME, cookie: placed } }));
    expect(fingerprint(res)).toBe("200 - next -");
    // Without one, past the 18+ gate, it goes through the sign-in hop for one (2026-10-24, lib/jurisdiction.ts).
    expect(page(`${AD}/after-dark/a/b`, { cookie: "bz_adult=1" })).toBe(`307 ${AD}/api/auth/carry?to=%2Fafter-dark%2Fa%2Fb - -`);
    // A link's fetch once the place has run out: no hop (it goes by the show's host, and CORS blocks it; David's console
    // 2026-11-03), a plain answer so Next loads the page in full, and that load makes the hop.
    const stale = middleware(new NextRequest(`${AD}/after-dark/studio/x`, { headers: { "user-agent": CHROME, cookie: "bz_adult=1", "sec-fetch-dest": "empty", "sec-fetch-mode": "cors" } }));
    expect([stale.status, stale.headers.get("location"), stale.headers.get("cache-control")]).toEqual([200, null, "private, no-store"]);
    expect(page(`${AD}/after-dark/a/b`, { cookie: "bz_adult=1; bz_place_tried=1" })).toBe("200 - next -");
    expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(page(`${AD}/after-dark`)).toBe(`307 ${AD}/gate?from=%2Fafter-dark - -`); // the gate, here, as on the show
    expect(page(`${AD}/gate?from=/after-dark`)).toBe("200 - next -");
    // The 2257 statement, the content policy and the report form stay on its own address (2026-11-22 audit).
    for (const own of ["/2257", "/content-policy", "/report?what=x"]) expect(`${own} ${page(`${AD}${own}`, { cookie: "bz_adult=1" })}`).toBe(`${own} 200 - next -`);
    expect(page(`${AD}/admin/after-dark/graph`, { cookie: "bz_adult=1" })).toBe("200 - next -");
    expect(page(`${AD}/`, { cookie: "bz_adult=1" })).toBe(`307 ${SHOW}/after-dark - -`); // #1034: its own address opens it
    expect(page(`${AD}/characters?tab=people`, { cookie: `bz_adult=1; bz_uid=${UID}` })).toBe(`307 ${SHOW}/characters?tab=people - -`);
    expect(page(`${AD}/after-darkness`)).toBe(`307 ${SHOW}/after-darkness - -`);
    for (const doc of ["/llms.txt", "/sitemap.xml", "/.well-known/mcp.json"]) expect(page(`${AD}${doc}`)).toBe(`307 ${SHOW}${doc} - -`);
    // A Nav link's client-side fetch (its prefetch, or the click) gets no redirect to the other host, which the browser
    // blocks (CORS, David's console 2026-10-31): a plain answer here, so Next loads the page in full and that redirects.
    const rsc = middleware(new NextRequest(`${AD}/shop?_rsc=abc`, { headers: { "user-agent": CHROME, cookie: "bz_adult=1", rsc: "1", "next-router-prefetch": "1" } }));
    expect([rsc.status, rsc.headers.get("location"), rsc.headers.get("content-type"), rsc.headers.get("cache-control")]).toEqual([200, null, "text/html; charset=utf-8", "private, no-store"]);
    // As it arrives in production: Next has taken `rsc` off and `_rsc` out, and only the browser's own header says fetch.
    const fetched = middleware(new NextRequest(`${AD}/watch`, { headers: { "user-agent": CHROME, cookie: "bz_adult=1", "sec-fetch-dest": "empty", "sec-fetch-mode": "cors" } }));
    expect([fetched.status, fetched.headers.get("location")]).toEqual([200, null]);
    expect(page(`${AD}/shop`, { cookie: "bz_adult=1", "sec-fetch-dest": "document", "sec-fetch-mode": "navigate" })).toBe(`307 ${SHOW}/shop - -`);
    expect(page(`${AD}/shop`, { cookie: "bz_adult=1" })).toBe(`307 ${SHOW}/shop - -`);
  });

  it("tells every crawler to stay out", async () => {
    asAfterDark();
    const res = middleware(new NextRequest(`${AD}/robots.txt`, { headers: { "user-agent": GOOGLEBOT } }));
    expect(res.status).toBe(200);
    expect(await res.text()).toBe(AFTER_DARK_ROBOTS);
    expect(AFTER_DARK_ROBOTS).toBe("User-agent: *\nDisallow: /\n");
  });

  it("keeps its own APIs and the ones its pages call, and sends every other API to the show (next.config)", async () => {
    asAfterDark();
    const config = afterDarkNextConfig(process.env, SHOW);
    expect(config.env).toEqual({ AFTER_DARK_ORIGIN: AD, AFTER_DARK_ONLY: "1" });
    const go = async (path: string) => {
      const res = await viaNextConfig({ url: `${AD}${path}`, nextConfig: config });
      return `${res.status} ${getRedirectUrl(res) ?? "-"}`;
    };
    const kept = [
      "/api/admin/after-dark",
      "/api/admin/after-dark/reel?id=r1",
      "/api/jobs/eval-after-dark",
      "/api/auth/carry?to=/after-dark",
      "/api/auth/logout",
      "/api/age",
      "/api/health",
      "/api/assets/abc",
      "/api/sets/the%20observatory",
      "/api/looks/nsfw-woman",
      "/api/feedback",
      "/api/feedback/prompt",
      "/api/waitlist",
      "/api/mcp",
      "/api/me",
      "/api/line-feedback?kind=after_dark&ref=x",
      "/api/library",
      "/api/content-reports",
      // The jobs that run on this host: the two the scheduler calls every hour, and the notes pass's own route, which
      // answered 307 to the show the first time it was called here (2026-11-23).
      "/api/jobs/after-dark-daily",
      "/api/jobs/showcase-check",
      "/api/jobs/step-in-notes",
    ];
    for (const path of kept) expect(`${path} ${await go(path)}`).toBe(`${path} 200 -`);
    const sent = ["/api/episodes/e1/reveal?x=1", "/api/auth/login", "/api/auth/google/start", "/api/auth/carry2", "/api/admin/after-darkness", "/api/webhooks/stripe", "/api/jobs/daily", "/api/me/keys"];
    for (const path of sent) expect(`${path} ${await go(path)}`).toBe(`${path} 307 ${SHOW}${path}`);
  });

  it("keeps every API After Dark's pages call (a new one fails here until it's kept, lib/after-dark-host.ts)", async () => {
    asAfterDark();
    const config = afterDarkNextConfig(process.env, SHOW);
    // After Dark's pages, what every page has (the Nav, the gate, the feedback dock), the sets, and every app/ file they
    // import (2026-10-31: the theater's line votes, app/useLineVotes.ts, were missed and failed on After Dark's host).
    const start = [
      ...[join(ROOT, "app/after-dark"), join(ROOT, "app/admin/after-dark")].flatMap((d) => readdirSync(d, { recursive: true, encoding: "utf8" }).map((f) => join(d, f))),
      ...["app/Nav.tsx", "app/AgeGate.tsx", "app/FeedbackDock.tsx", "app/WaitlistForm.tsx", "lib/venues.ts"].map((f) => join(ROOT, f)),
      // The pages it serves besides its own (lib/after-dark-host.ts AFTER_DARK_HOST_PAGES): the report form posts here.
      ...["app/gate/page.tsx", "app/2257/page.tsx", "app/content-policy/page.tsx", "app/report/page.tsx"].map((f) => join(ROOT, f)),
    ].filter((f) => /\.tsx?$/.test(f));
    const files = new Set<string>();
    const visit = (f: string) => {
      if (files.has(f)) return;
      files.add(f);
      for (const [, spec] of readFileSync(f, "utf8").matchAll(/from ["'](@\/app\/[^"']+|\.{1,2}\/[^"']+)["']/g)) {
        const base = spec.startsWith("@/") ? join(ROOT, spec.slice(2)) : join(dirname(f), spec);
        const found = ["", ".ts", ".tsx", "/index.ts", "/index.tsx"].map((x) => base + x).find((x) => /\.tsx?$/.test(x) && existsSync(x));
        if (found?.startsWith(join(ROOT, "app/")) && !found.includes("/api/")) visit(found);
      }
    };
    start.forEach(visit);
    expect([...files].some((f) => f.endsWith("useLineVotes.ts"))).toBe(true);
    const called = new Set([...files].flatMap((f) => [...readFileSync(f, "utf8").matchAll(/["'`](\/api\/[A-Za-z0-9/_-]+)/g)].map((m) => m[1])));
    expect(called.size).toBeGreaterThan(8);
    // The PG Studio's, next to After Dark's own in a file both import (app/studio/selection.ts PG_API): never called there.
    for (const pg of ["/api/studio/export", "/api/studio/captions"]) called.delete(pg);
    const sent: string[] = [];
    for (const api of called) {
      const path = api.endsWith("/") ? `${api}x` : api;
      if ((await viaNextConfig({ url: `${AD}${path}`, nextConfig: config })).status !== 200) sent.push(path);
    }
    expect(sent).toEqual([]);
  });

  it("refuses to build without the show's address to send things to", () => {
    expect(() => afterDarkNextConfig({ AFTER_DARK_ORIGIN: AD, AFTER_DARK_ONLY: "1" }, "http://localhost:3000")).toThrow(/SITE_URL/);
    expect(() => afterDarkNextConfig({ AFTER_DARK_ORIGIN: AD, AFTER_DARK_ONLY: "1" }, AD)).toThrow(/SITE_URL/);
  });

  it("names its own address in links (behind the platform's proxy, req.url is the server's own)", () => {
    asAfterDark();
    expect(requestBase(new Request("https://0.0.0.0:8080/api/admin/after-dark/reel"))).toBe(AD);
    expect(afterDarkBase(SHOW)).toBe(AD);
  });

  it("never falls back to a database of its own", async () => {
    asAfterDark();
    vi.stubEnv("DATABASE_URL", "");
    setDbForTests(null);
    const cache = globalThis as { __botchelorDb?: unknown };
    const before = cache.__botchelorDb;
    cache.__botchelorDb = undefined;
    try {
      await expect(getDb()).rejects.toThrow(/DATABASE_URL is not configured/);
    } finally {
      cache.__botchelorDb = before;
    }
  });
});

describe("signing in across to After Dark's host (app/api/auth/carry)", () => {
  const nonceOf = (res: Response) => res.headers.getSetCookie().find((c) => c.startsWith("bz_carry="))?.split(";")[0].slice("bz_carry=".length);
  const cookieOf = (res: Response, name: string) => res.headers.getSetCookie().find((c) => c.startsWith(`${name}=`))?.split(";")[0].slice(name.length + 1);
  const at = (url: string, cookie?: string) => carry(new Request(url, { headers: cookie ? { cookie } : {} }));

  /** The way a browser follows it: After Dark's host → botchelor.com → After Dark's host. */
  async function walk(to: string, showCookie: string, adCookie = "") {
    asAfterDark();
    const begin = await at(`${AD}/api/auth/carry?to=${encodeURIComponent(to)}`, adCookie || undefined);
    const nonce = nonceOf(begin)!;
    expect(nonce).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(begin.headers.getSetCookie().find((c) => c.startsWith("bz_carry="))).toMatch(/Path=\/api\/auth\/carry; Max-Age=300; HttpOnly; SameSite=Lax/);
    const ask = new URL(begin.headers.get("location")!);
    expect(`${ask.origin}${ask.pathname}`).toBe(`${SHOW}/api/auth/carry`);
    expect(ask.searchParams.get("n")).toBe(nonce);
    asShow();
    const minted = await at(ask.toString(), showCookie);
    expect(minted.headers.get("referrer-policy")).toBe("no-referrer");
    const back = new URL(minted.headers.get("location")!);
    asAfterDark();
    const landed = await at(back.toString(), [adCookie, `bz_carry=${nonce}`].filter(Boolean).join("; "));
    return { back, landed };
  }

  it("brings a signed-in admin's session and 18+ confirmation from the show, and opens the page they were headed to", async () => {
    asShow();
    const sess = signSession({ uid: UID, authenticated: true })!;
    const { back, landed } = await walk("/after-dark/a/b?play=1", `bz_sess=${sess}; bz_adult=1`);
    expect(`${back.origin}${back.pathname}`).toBe(`${AD}/api/auth/carry`);
    expect(back.searchParams.get("t")).toMatch(/^carry\.v2\./);
    expect(landed.status).toBe(302);
    expect(landed.headers.get("location")).toBe("/after-dark/a/b?play=1");
    expect(verifySession(cookieOf(landed, "bz_sess"))).toEqual({ uid: UID, authenticated: true });
    expect(cookieOf(landed, "bz_adult")).toBe("1");
    expect(nonceOf(landed)).toBe(""); // used once, then cleared
  });

  it("asks the show every time, and follows it: an identity already on After Dark's host is replaced by the show's", async () => {
    asShow();
    const stale = signSession({ uid: "99999999-1111-4222-8333-444455556666", authenticated: false })!;
    const sess = signSession({ uid: UID, authenticated: true })!;
    const { landed } = await walk("/after-dark", `bz_sess=${sess}`, `bz_sess=${stale}`);
    expect(verifySession(cookieOf(landed, "bz_sess"))).toEqual({ uid: UID, authenticated: true });
  });

  it("brings only where it's connecting from for a browser the show doesn't know: no identity is set", async () => {
    const { back, landed } = await walk("/after-dark", "");
    expect(`${back.origin}${back.pathname}`).toBe(`${AD}/api/auth/carry`);
    expect(back.searchParams.get("t")).toBeNull();
    expect(back.searchParams.get("pl")).toMatch(/^place\.v1\./);
    expect(landed.headers.get("location")).toBe("/after-dark");
    expect(landed.headers.getSetCookie().some((c) => c.startsWith("bz_sess="))).toBe(false);
    expect(landed.headers.getSetCookie().some((c) => c.startsWith("bz_place=place.v1."))).toBe(true);
  });

  it("carries the show's 18+ answer for a browser with no identity, so After Dark doesn't ask again (item 21)", async () => {
    const { back, landed } = await walk("/after-dark", "bz_adult=1");
    expect(back.searchParams.get("t")).toBeNull();
    expect(back.searchParams.get("a")).toMatch(/^adult\.v1\.\d+\./);
    expect(landed.headers.get("location")).toBe("/after-dark");
    expect(cookieOf(landed, "bz_adult")).toBe("1");
    expect(landed.headers.getSetCookie().some((c) => c.startsWith("bz_sess="))).toBe(false);
    // Nothing is carried for a browser that never answered on the show.
    const { back: none, landed: asked } = await walk("/after-dark", "");
    expect(none.searchParams.get("a")).toBeNull();
    expect(cookieOf(asked, "bz_adult")).toBeUndefined();
  });

  it("never lets a handed-out 18+ answer count in another browser: it's bound to the nonce it was minted for", async () => {
    asShow();
    const minted = await at(`${SHOW}/api/auth/carry?n=attackerattackerattack&to=/after-dark`, "bz_adult=1");
    const back = new URL(minted.headers.get("location")!);
    expect(back.searchParams.get("a")).toMatch(/^adult\.v1\./);
    asAfterDark();
    const victim = await at(back.toString(), "bz_carry=victimvictimvictimvict1");
    expect(cookieOf(victim, "bz_adult")).toBeUndefined();
    const noNonce = await at(back.toString());
    expect(cookieOf(noNonce, "bz_adult")).toBeUndefined();
  });

  it("never lets someone else's token set an identity on After Dark's host", async () => {
    // The attacker runs the show's step with their own identity and a nonce they know, and hands out the link.
    asShow();
    const attacker = signSession({ uid: "77777777-1111-4222-8333-444455556666", authenticated: true })!;
    const minted = await at(`${SHOW}/api/auth/carry?n=attackerattackerattack&to=/after-dark`, `bz_sess=${attacker}`);
    const link = minted.headers.get("location")!;
    expect(new URL(link).origin).toBe(AD); // the show mints only for After Dark's own address
    asAfterDark();
    for (const victim of [undefined, "bz_carry=victimvictimvictimvict"]) {
      const landed = await at(link, victim);
      expect(landed.headers.get("location")).toBe("/after-dark");
      expect(landed.headers.getSetCookie().some((c) => c.startsWith("bz_sess="))).toBe(false);
    }
    // A forged or stale token sets nothing either.
    const nonce = "abcdefghijklmnopqrstuv";
    expect((await at(`${AD}/api/auth/carry?t=carry.v2.e30.AAAA&to=/after-dark`, `bz_carry=${nonce}`)).headers.getSetCookie().some((c) => c.startsWith("bz_sess="))).toBe(false);
    const stale = signCarry({ uid: UID, authenticated: true, adult: false, nonce }, process.env, Date.now() - 120_000)!;
    expect((await at(`${AD}/api/auth/carry?t=${stale}&to=/after-dark`, `bz_carry=${nonce}`)).headers.getSetCookie().some((c) => c.startsWith("bz_sess="))).toBe(false);
  });

  it("mints only on botchelor.com itself, only for After Dark's address, and only ever returns to a path", async () => {
    asShow();
    const preview = await at(`https://botchelor-git-x-team.vercel.app/api/auth/carry?n=abcdefghijklmnopqrstuv&to=/after-dark`, `bz_uid=${UID}`);
    expect(new URL(preview.headers.get("location")!).searchParams.get("t")).toBeNull();
    asAfterDark();
    // After Dark's host never mints, whatever it's asked.
    const onAd = await at(`${AD}/api/auth/carry?n=abcdefghijklmnopqrstuv&to=/after-dark`, `bz_uid=${UID}`);
    expect(onAd.headers.get("location")).toBe(`${SHOW}/after-dark`);
    for (const bad of ["//evil.example", "https://evil.example", "/\\evil.example"]) {
      const begin = await at(`${AD}/api/auth/carry?to=${encodeURIComponent(bad)}`);
      expect(new URL(begin.headers.get("location")!).searchParams.get("to")).toBe("/");
    }
  });

  it("still moves the old host's players to botchelor.com as before, with After Dark moved out", async () => {
    asShow();
    const start = await at(`https://botchelor.vercel.app/api/auth/carry?to=/feed`, `bz_uid=${UID}`);
    expect(start.headers.get("location")).toBe(`${SHOW}/api/auth/carry?from=botchelor.vercel.app&to=%2Ffeed`);
    const minted = await at(`https://botchelor.vercel.app/api/auth/carry?n=abcdefghijklmnopqrstuv&to=/feed`, `bz_uid=${UID}`);
    expect(new URL(minted.headers.get("location")!).origin).toBe(SHOW);
  });
});

import { afterDarkPageMove } from "@/lib/after-dark-host";

describe("After Dark's own address (#1034)", () => {
  it("opens After Dark by way of the show's link, which brings who they are; other show pages still go to the show", () => {
    const env = { AFTER_DARK_ORIGIN: AD, AFTER_DARK_ONLY: "1" };
    expect(afterDarkPageMove("/", "", { identity: true, bot: false, show: SHOW }, env)).toEqual({ redirect: `${SHOW}/after-dark` });
    expect(afterDarkPageMove("/watch", "", { identity: true, bot: false, show: SHOW }, env)).toEqual({ redirect: `${SHOW}/watch` });
    expect(afterDarkPageMove("/after-dark", "", { identity: true, bot: false, show: SHOW }, env)).toBeNull();
  });
});

// David, 2026-11-18: "can we consolidate the after dark showcase in ad.botchelor". Its After Dark side is After Dark's
// own page now (lib/showcase-paths.ts): an address that asks for it the old way goes there, from either host, and the
// show's deployment never lists an explicit post.
describe("the showcase's After Dark side", () => {
  it("moves from the show to After Dark's page: through the hop with an identity, its filters and the reel to open at kept", () => {
    asShow();
    expect(page(`${SHOW}/showcase?side=after_dark&creator=mara&medium=clip`, { cookie: `bz_adult=1; bz_uid=${UID}` })).toBe(
      `307 ${AD}/api/auth/carry?to=%2Fafter-dark%2Fshowcase%3Fcreator%3Dmara%26medium%3Dclip - -`,
    );
    expect(page(`${SHOW}/showcase/reels?side=after_dark&start=p1`)).toBe(`307 ${AD}/after-dark/showcase/reels?start=p1 - -`);
    expect(page(`${SHOW}/creators/mara?side=after_dark`, { "user-agent": GOOGLEBOT })).toBe(`307 ${AD}/after-dark/showcase?creator=mara - -`);
    // A link's fetch gets the plain answer, so Next loads the page in full and that load moves.
    const fetched = middleware(new NextRequest(`${SHOW}/showcase?side=after_dark`, { headers: { "user-agent": CHROME, "sec-fetch-dest": "empty", "sec-fetch-mode": "cors" } }));
    expect([fetched.status, fetched.headers.get("location")]).toEqual([200, null]);
    // The safe side, and the showcase's other pages, stay.
    for (const stays of ["/showcase", "/showcase?side=pg", "/showcase/reels", "/creators/mara", "/showcase/requests?side=after_dark"]) {
      expect(`${stays} ${page(`${SHOW}${stays}`)}`).toBe(`${stays} 200 - next -`);
    }
  });

  it("moves within After Dark's own host (the reels' own side tabs and links), and within one host with the switch off", () => {
    asAfterDark();
    expect(page(`${AD}/showcase/reels?side=after_dark&start=p1`, { cookie: "bz_adult=1" })).toBe(`307 ${AD}/after-dark/showcase/reels?start=p1 - -`);
    expect(page(`${AD}/showcase?character=c1&side=after_dark`, { cookie: "bz_adult=1" })).toBe(`307 ${AD}/after-dark/showcase?character=c1 - -`);
    // The safe side is the show's, as every show page is.
    expect(page(`${AD}/showcase/reels`, { cookie: "bz_adult=1" })).toBe(`307 ${SHOW}/showcase/reels - -`);
    vi.unstubAllEnvs();
    expect(page(`${SHOW}/showcase?side=after_dark&page=2`)).toBe(`307 ${SHOW}/after-dark/showcase?page=2 - -`);
    expect(page(`${SHOW}/creators/mara?side=after_dark&medium=clip`)).toBe(`307 ${SHOW}/after-dark/showcase?medium=clip&creator=mara - -`);
  });

  it("is never listed by the show's deployment, even for an admin", () => {
    const admin: ShowcaseViewer = { id: "a", admin: true, ratings: ["pg", "suggestive", "nsfw"] };
    expect(seenFilters(admin, { side: "after_dark", creator: "mara" }, { AFTER_DARK_ORIGIN: AD })).toEqual({ side: undefined, creator: "mara" });
    expect(seenFilters(admin, { side: "after_dark" }, { AFTER_DARK_ORIGIN: AD, AFTER_DARK_ONLY: "1" })).toEqual({ side: "after_dark" });
    expect(seenFilters(admin, { side: "after_dark" }, {})).toEqual({ side: "after_dark" });
    expect(seenFilters({ ...admin, admin: false, ratings: ["pg", "suggestive"] }, { side: "after_dark" }, {})).toEqual({ side: undefined });
  });
});
