import { IncomingMessage, ServerResponse } from "node:http";
import { Socket } from "node:net";
import { readFileSync } from "node:fs";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { detectBot } from "@/lib/bots";
import { EDGE_RULE_EXPRESSION, EDGE_SECONDS, edgeCacheable, isEdgePage, type EdgeRequest } from "@/lib/edge-cache";
import { keepEdgeVary, withEdgeVary } from "@/lib/edge-vary";
import { proxy } from "@/proxy";

// Public show pages kept at Cloudflare's edge (lib/edge-cache.ts): only a page that is the same for everyone who'd get
// it from there is marked, and the place Cloudflare stamps has to match the one the page reads.

const CHROME = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const PLACE = { "cf-ipcountry": "US", "cf-region-code": "CA", "x-bz-place": "US-CA" };

const ask = (over: Partial<EdgeRequest> & { h?: Record<string, string> } = {}): boolean =>
  edgeCacheable({
    method: "GET",
    pathname: "/watch",
    search: "",
    canonicalHost: true,
    bot: false,
    ...over,
    headers: new Headers({ "user-agent": CHROME, ...PLACE, ...(over.h ?? {}) }),
  });

describe("which pages may be kept (isEdgePage)", () => {
  it("takes the show's read-only landing pages and their language versions", () => {
    for (const p of ["/", "/watch", "/characters", "/characters/abc", "/episodes/x", "/es/watch", "/ja", "/guides/x", "/seasons/2026-12"]) {
      expect(isEdgePage(p), p).toBe(true);
    }
  });
  it("leaves out personal, adult, money and form pages", () => {
    for (const p of ["/account", "/companion", "/companion/teo", "/after-dark", "/after-dark/x", "/swipe", "/messages/a/b", "/create", "/step-in", "/shop", "/admin", "/tools/ship", "/gate", "/es/account", "/characters/", "/watch/"]) {
      expect(isEdgePage(p), p).toBe(false);
    }
  });
});

describe("which requests may be kept (edgeCacheable)", () => {
  it("a cookieless visitor's page load, with the place stamp matching", () => {
    expect(ask()).toBe(true);
    expect(ask({ h: { cookie: "_ga=GA1.1.1; _ga_X=GS1" } })).toBe(true);
    expect(ask({ h: { "cf-ipcountry": "DE", "cf-region-code": "", "x-bz-place": "DE-" } })).toBe(true);
  });
  it("never with a cookie of ours: signed in, a language, a theme, the 18+ gate, a consent choice", () => {
    for (const c of ["bz_sess=x", "bz_uid=x", "bz_lang=es", "bz_theme=dark", "bz_adult=1", "bz_consent=granted", "_ga=1; bz_uid=y", "repohq_notrack=1"]) {
      expect(ask({ h: { cookie: c } }), c).toBe(false);
    }
  });
  it("never without the stamp, or with one that doesn't match where the visitor is", () => {
    expect(ask({ h: { "x-bz-place": "" } })).toBe(false);
    expect(ask({ h: { "x-bz-place": "US-TX" } })).toBe(false);
    expect(edgeCacheable({ method: "GET", pathname: "/watch", search: "", canonicalHost: true, bot: false, headers: new Headers({ "x-bz-place": "US-CA" }) })).toBe(false);
  });
  it("never a bot, a query, another host, a non-GET or one of Next's own fetches", () => {
    expect(ask({ bot: true })).toBe(false);
    expect(ask({ search: "?utm_source=x" })).toBe(false);
    expect(ask({ canonicalHost: false })).toBe(false);
    expect(ask({ method: "POST" })).toBe(false);
    expect(ask({ h: { rsc: "1" } })).toBe(false);
    expect(ask({ h: { "next-router-prefetch": "1" } })).toBe(false);
    expect(ask({ h: { "sec-purpose": "prefetch;prerender" } })).toBe(false);
    expect(ask({ h: { "signature-agent": '"https://agent.example"' } })).toBe(false);
    expect(ask({ h: { authorization: "Bearer x" } })).toBe(false);
    expect(ask({ pathname: "/account" })).toBe(false);
  });
});

describe("Cloudflare's rule keeps the bots lib/bots.ts knows away from the cache", () => {
  // The rule can only look at the user agent: each of these is a bot to the app and must be one to the rule too.
  const tokens = [...EDGE_RULE_EXPRESSION.matchAll(/lower\(http\.user_agent\) contains "([^"]+)"/g)].map((m) => m[1]);
  const uas = [
    "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
    "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)",
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2; +https://openai.com/gptbot)",
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)",
    "Mozilla/5.0 (compatible; PerplexityBot/1.0)",
    "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
    "Twitterbot/1.0",
    "Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)",
    "Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)",
    "WhatsApp/2.23.20.0",
    "python-requests/2.31.0",
    "curl/8.4.0",
  ];
  it("each is a bot to both", () => {
    for (const ua of uas) {
      expect(detectBot(ua), ua).not.toBeNull();
      expect(tokens.some((t) => ua.toLowerCase().includes(t)), ua).toBe(true);
    }
  });
  it("a browser isn't", () => {
    expect(tokens.some((t) => CHROME.toLowerCase().includes(t))).toBe(false);
    const safari = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
    expect(tokens.some((t) => safari.toLowerCase().includes(t))).toBe(false);
  });
  it("leaves out every cookie of ours and anything with a query", () => {
    expect(EDGE_RULE_EXPRESSION).toContain('not http.cookie contains "bz_"');
    expect(EDGE_RULE_EXPRESSION).toContain('http.request.uri.query eq ""');
    expect(EDGE_RULE_EXPRESSION.split("(").length).toBe(EDGE_RULE_EXPRESSION.split(")").length);
  });
});

describe("the proxy marks only what may be kept", () => {
  beforeEach(() => {
    vi.stubEnv("SITE_URL", "https://botchelor.com");
    vi.stubEnv("GEO_HEADERS", "cloudflare");
  });
  afterEach(() => vi.unstubAllEnvs());
  const load = (url: string, headers: Record<string, string> = {}) =>
    proxy(new NextRequest(url, { headers: { "user-agent": CHROME, ...PLACE, ...headers } }));

  it("a kept page carries the mark, its Vary and the flag for the layout", () => {
    const res = load("https://botchelor.com/watch");
    expect(res.headers.get("x-bz-edge")).toBe("public");
    expect(res.headers.get("vary")).toBe("Accept-Language, X-Bz-Place");
    expect(res.headers.get("x-middleware-request-x-bz-edge-page")).toBe("1");
    expect(load("https://botchelor.com/es/watch").headers.get("x-bz-edge")).toBe("public");
  });
  it("a signed-in visitor, a bot, a personal page or another host gets none", () => {
    expect(load("https://botchelor.com/watch", { cookie: "bz_sess=abc" }).headers.get("x-bz-edge")).toBeNull();
    expect(load("https://botchelor.com/watch", { "user-agent": "Mozilla/5.0 (compatible; Googlebot/2.1)" }).headers.get("x-bz-edge")).toBeNull();
    expect(load("https://botchelor.com/account").headers.get("x-bz-edge")).toBeNull();
    expect(load("https://staging.botchelor.com/watch").headers.get("x-bz-edge")).toBeNull();
  });
  it("a forged flag from outside never reaches the layout", () => {
    const res = load("https://botchelor.com/watch", { cookie: "bz_uid=x", "x-bz-edge-page": "1" });
    expect(res.headers.get("x-middleware-request-x-bz-edge-page")).toBeNull();
  });
});

describe("the steps in docs/edge-cache.md match the code", () => {
  const doc = readFileSync("docs/edge-cache.md", "utf8");
  it("pastes the same Cache Rule expression and keeps pages as long", () => {
    expect(doc).toContain(EDGE_RULE_EXPRESSION);
    expect(doc).toContain(`Set \`s-maxage\` = \`${EDGE_SECONDS}\``);
  });
});

describe("a kept page's landing, counted from the browser (app/api/landing)", () => {
  const lines: string[] = [];
  afterEach(() => {
    vi.restoreAllMocks();
    lines.length = 0;
  });
  const send = async (body: unknown, ua = CHROME) => {
    vi.spyOn(console, "log").mockImplementation((s: unknown) => void lines.push(String(s)));
    const { POST } = await import("@/app/api/landing/route");
    const res = await POST(new Request("https://botchelor.com/api/landing", { method: "POST", headers: { host: "botchelor.com", "user-agent": ua, "content-type": "text/plain" }, body: typeof body === "string" ? body : JSON.stringify(body) }));
    expect(res.status).toBe(204);
    return lines.filter((l) => l.startsWith("{")).map((l) => JSON.parse(l) as Record<string, unknown>).filter((l) => l.event === "landing");
  };

  it("counts a visit another site sent to a kept page, as the proxy would", async () => {
    const [line, ...more] = await send({ path: "/watch", referrer: "https://www.reddit.com/r/x" });
    expect(more).toEqual([]);
    expect({ source: line.source, path: line.path }).toEqual({ source: "reddit", path: "/watch" });
  });
  it("counts nothing from our own pages, a page that isn't kept, a bot or a bad body", async () => {
    expect(await send({ path: "/watch", referrer: "https://botchelor.com/" })).toEqual([]);
    expect(await send({ path: "/account", referrer: "https://www.reddit.com/" })).toEqual([]);
    expect(await send({ path: "/watch", referrer: "https://www.reddit.com/" }, "Googlebot/2.1 (+http://www.google.com/bot.html)")).toEqual([]);
    expect(await send("not json")).toEqual([]);
    expect(await send({ path: "watch", referrer: "https://www.reddit.com/" })).toEqual([]);
  });
});

describe("Next's own Vary keeps the edge's headers on marked pages (lib/edge-vary.ts)", () => {
  keepEdgeVary();
  const answer = (headers: Record<string, string>) => {
    const req = new IncomingMessage(new Socket());
    Object.assign(req.headers, headers);
    return new ServerResponse(req);
  };
  it("adds Accept-Language and X-Bz-Place when Next sets Vary on a marked page", () => {
    const res = answer({ "x-bz-edge-page": "1" });
    res.setHeader("Vary", "rsc, next-router-state-tree, next-router-prefetch, next-router-segment-prefetch");
    expect(res.getHeader("vary")).toBe("rsc, next-router-state-tree, next-router-prefetch, next-router-segment-prefetch, Accept-Language, X-Bz-Place");
    res.setHeader("vary", ["Accept-Encoding", "accept-language"]);
    expect(res.getHeader("vary")).toBe("Accept-Encoding, accept-language, X-Bz-Place");
  });
  it("leaves every other answer alone, and patches once", () => {
    keepEdgeVary();
    const res = answer({ "x-bz-edge": "public" });
    res.setHeader("Vary", "rsc");
    expect(res.getHeader("vary")).toBe("rsc");
    res.setHeader("x-other", "1");
    expect(res.getHeader("x-other")).toBe("1");
    expect(withEdgeVary("rsc, Accept-Language, x-bz-place")).toBe("rsc, Accept-Language, x-bz-place");
  });
});
