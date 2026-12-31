import { FOLDED_PATHS } from "@/lib/site-redirects";
import { existsSync, statSync } from "node:fs";
import type { Metadata } from "next";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

// The shop reads the viewer from next/headers: an anonymous visitor here.
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, has: () => false, getAll: () => [] }),
  headers: async () => new Headers(),
}));

import { signinHere, trackCheckoutAnswer, trackConversion } from "@/app/conversion";
import { configureFunnel, isProductionBuild, NOTRACK_KEY, sendFunnel, SIGNAL_URL } from "@/app/funnel";
import JsonLd from "@/app/JsonLd";
import { metadata as rootMetadata } from "@/app/layout";
import * as ogImage from "@/app/opengraph-image";
import PrivacyPage from "@/app/privacy/page";
import robots from "@/app/robots";
import ShopPage from "@/app/shop/page";
import sitemap from "@/app/sitemap";
import TermsPage from "@/app/terms/page";
import { setDbForTests, type Db } from "@/lib/db";
import { splitLocalePath } from "@/lib/i18n/paths";
import { LEAGUE_PATH } from "@/lib/model-family";
import { DESCRIPTION_MAX, landingPaths, SHARE_IMAGE, siteJsonLd, siteOffers } from "@/lib/seo";
import { PUBLIC_PATHS } from "@/lib/site";
import { PLACE_PATHS } from "@/lib/town-places";
import nextConfig from "@/next.config";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

/** React escapes quotes and apostrophes; tests compare against the plain text. */
const text = (html: string) => html.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");

type PageModule = { metadata?: Metadata; generateMetadata?: (props: never) => Promise<Metadata> };
/** A page's own metadata: its static export, or what generateMetadata says for these search params. */
const meta = (load: () => Promise<PageModule>, search: Record<string, string> = {}) => async (): Promise<Metadata> => {
  const page = await load();
  if (page.metadata) return page.metadata;
  return page.generateMetadata!({ searchParams: Promise.resolve(search) } as never);
};

/** A database that can't be reached: what the sitemap and a page's metadata do without it. */
const DOWN: Db = {
  async query() {
    throw new Error("connection refused");
  },
  async exec() {},
};
/** A page whose metadata reads the database (the model league's, lib/model-league.ts leagueShown), here unreachable. */
const metaDbDown = (load: () => Promise<PageModule>) => async (): Promise<Metadata> => {
  setDbForTests(DOWN);
  try {
    return await meta(load)();
  } finally {
    setDbForTests(null);
  }
};

/** Every public page (the sitemap's static part, and /legal) and where its metadata comes from. */
const PAGES: Record<(typeof PUBLIC_PATHS)[number] | "/legal", () => Promise<Metadata>> = {
  "/": meta(() => import("@/app/page")),
  "/create": meta(() => import("@/app/create/page")),
  "/watch": meta(() => import("@/app/watch/page")),
  "/reunion": meta(() => import("@/app/reunion/page")),
  "/hall-of-fame": meta(() => import("@/app/hall-of-fame/page")),
  "/calendar": meta(() => import("@/app/calendar/page")),
  "/tournaments": meta(() => import("@/app/tournaments/page")),
  "/clubs": meta(() => import("@/app/clubs/page")),
  "/house": meta(() => import("@/app/house/page")),
  "/graph": meta(() => import("@/app/graph/page")),
  "/casting": meta(() => import("@/app/casting/page")),
  "/shows/botchelor": meta(() => import("@/app/shows/botchelor/page")),
  "/shows": meta(() => import("@/app/shows/page")),
  "/characters": meta(() => import("@/app/characters/(list)/page")),
  "/characters?tab=people": meta(() => import("@/app/characters/(list)/page"), { tab: "people" }),
  "/characters?tab=agents": meta(() => import("@/app/characters/(list)/page"), { tab: "agents" }),
  "/agents": meta(() => import("@/app/agents/page")),
  "/reviews": meta(() => import("@/app/reviews/page")),
  "/terms": meta(() => import("@/app/terms/page")),
  "/privacy": meta(() => import("@/app/privacy/page")),
  "/content-policy": meta(() => import("@/app/content-policy/page")),
  "/report": meta(() => import("@/app/report/page")),
  "/cancel": meta(() => import("@/app/cancel/page")),
  "/2257": meta(() => import("@/app/2257/page")),
  "/tools": meta(() => import("@/app/tools/page")),
  "/tools/random-oc-generator": meta(() => import("@/app/tools/random-oc-generator/page")),
  "/tools/ship-name-generator": meta(() => import("@/app/tools/ship-name-generator/page")),
  "/tools/random-ship-generator": meta(() => import("@/app/tools/random-ship-generator/page")),
  "/tools/oc-chemistry-test": meta(() => import("@/app/tools/oc-chemistry-test/page")),
  "/tools/relationship-trope-generator": meta(() => import("@/app/tools/relationship-trope-generator/page")),
  "/tools/relationship-chart": meta(() => import("@/app/tools/relationship-chart/page")),
  "/tools/oc-name-generator": meta(() => import("@/app/tools/oc-name-generator/page")),
  "/tools/place-name-generator": meta(() => import("@/app/tools/place-name-generator/page")),
  "/tools/oc-questions": meta(() => import("@/app/tools/oc-questions/page")),
  "/tools/character-ai-export": meta(() => import("@/app/tools/character-ai-export/page")),
  "/quiz": meta(() => import("@/app/quiz/page")),
  "/pawchelor": meta(() => import("@/app/pawchelor/page")),
  "/language-practice": meta(() => import("@/app/language-practice/page")),
  "/guest": meta(() => import("@/app/guest/page")),
  "/awards": meta(() => import("@/app/awards/page")),
  "/swoon": meta(() => import("@/app/swoon/page")),
  "/pier-pressure": meta(() => import("@/app/pier-pressure/page")),
  "/town": meta(() => import("@/app/town/page")),
  "/dear-botchelor": meta(() => import("@/app/dear-botchelor/page")),
  "/about": meta(() => import("@/app/about/page")),
  "/costs": meta(() => import("@/app/costs/page")),
  "/marketing": meta(() => import("@/app/marketing/page")),
  "/making-of": meta(() => import("@/app/making-of/page")),
  "/ai-dating-show": meta(() => import("@/app/ai-dating-show/page")),
  "/ai-dating-show/numbers": meta(() => import("@/app/ai-dating-show/numbers/page")),
  "/safety": meta(() => import("@/app/safety/page")),
  "/agents/pricing": meta(() => import("@/app/agents/pricing/page")),
  "/agents/league": metaDbDown(() => import("@/app/agents/league/page")),
  "/agents/rankings": metaDbDown(() => import("@/app/agents/rankings/page")),
  "/agents/tools": meta(() => import("@/app/agents/tools/page")),
  "/agents/changelog": meta(() => import("@/app/agents/changelog/page")),
  "/showcase": meta(() => import("@/app/showcase/page")),
  "/import": meta(() => import("@/app/import/page")),
  "/step-in": meta(() => import("@/app/step-in/page")),
  "/alternatives/character-ai": meta(() => import("@/app/alternatives/character-ai/page")),
  "/companion": meta(() => import("@/app/companion/(list)/page")),
  "/pricing": meta(() => import("@/app/pricing/page")),
  "/faq": meta(() => import("@/app/faq/page")),
  "/contact": meta(() => import("@/app/contact/page")),
  "/press": meta(() => import("@/app/press/page")),
  "/security": meta(() => import("@/app/security/page")),
  "/accessibility": meta(() => import("@/app/accessibility/page")),
  "/newsletter": meta(() => import("@/app/newsletter/page")),
  "/everything": meta(() => import("@/app/everything/page")),
  "/legal": meta(() => import("@/app/legal/page")),
};

type Og = { url?: string; type?: string; siteName?: string; images?: { url: string; width?: number; height?: number }[] };

describe("search and sharing: every public page", () => {
  it("covers every page in the sitemap", () => {
    expect(Object.keys(PAGES)).toEqual(expect.arrayContaining([...PUBLIC_PATHS]));
  });

  it("has its own title and description, a canonical URL, Open Graph and a large Twitter card", async () => {
    const titles = new Map<string, string>();
    const descriptions = new Map<string, string>();
    for (const [path, load] of Object.entries(PAGES)) {
      const m = await load();
      const title = String(m.title ?? "");
      const description = String(m.description ?? "");
      expect(title, path).toMatch(/Botchelor/);
      // A search result shows about 60 characters of a title; none of these runs far past it (it was 84 on /tools).
      expect(title.length, `${path} title`).toBeLessThanOrEqual(70);
      expect(description.length, `${path} description`).toBeGreaterThan(50);
      // About what a search result shows (lib/seo.ts fitDescription; 2026-11-22 audit: up to 254 characters, cut mid-word).
      expect(description.length, `${path} description`).toBeLessThanOrEqual(DESCRIPTION_MAX);
      expect(titles.get(title), `${path} shares its title with ${titles.get(title)}`).toBeUndefined();
      expect(descriptions.get(description), `${path} shares its description with ${descriptions.get(description)}`).toBeUndefined();
      titles.set(title, path);
      descriptions.set(description, path);

      expect(m.alternates?.canonical, path).toBe(path);
      const og = m.openGraph as Og | undefined;
      expect(og?.url, path).toBe(path);
      expect(og?.siteName, path).toBe("Botchelor");
      expect(m.openGraph?.title, path).toBeTruthy();
      expect((m.twitter as { card?: string } | undefined)?.card, path).toBe("summary_large_image");
      // The share card: named here at 1200×630, or drawn by an opengraph-image file beside the page (which Next uses
      // only when the page's openGraph names no image).
      if (og?.images) {
        expect(og.images[0], path).toMatchObject({ width: 1200, height: 630 });
      } else {
        const own = new URL(`../app${path.split("?")[0]}/opengraph-image.tsx`, import.meta.url);
        expect(existsSync(own), `${path} has no share image`).toBe(true);
      }
    }
  });

  it("names /making-of's share picture as a small JPEG, kept at the edge", async () => {
    const m = await PAGES["/making-of"]();
    const image = (m.openGraph as Og).images![0] as { url: string; type?: string };
    expect(image).toMatchObject({ url: "/making-of/share.jpg", type: "image/jpeg" });
    // Link previews fetch it on every unfurl: under 250 KB (the PNG it replaced was 840 KB).
    expect(statSync(new URL(`../public${image.url}`, import.meta.url)).size).toBeLessThan(250_000);
    const rule = (await nextConfig.headers!()).find((r) => r.source === image.url);
    expect(rule?.headers).toEqual([{ key: "Cache-Control", value: "public, max-age=86400, s-maxage=604800" }]);
  });

  it("sends the sitemap out to be kept an hour, not expired at once at the edge", async () => {
    const rule = (await nextConfig.headers!()).find((r) => r.source === "/sitemap.xml");
    expect(rule?.headers).toEqual([{ key: "Cache-Control", value: "public, max-age=3600, s-maxage=3600" }]);
  });

  it("names the site's 1200×630 card with the card's own size and alt", () => {
    expect(ogImage.size).toEqual({ width: SHARE_IMAGE.width, height: SHARE_IMAGE.height });
    // Named by its .png address, which the CDN keeps (app/share-card.png/route.tsx): the same card as /opengraph-image.
    expect(SHARE_IMAGE).toMatchObject({ url: "/share-card.png", width: 1200, height: 630, alt: ogImage.alt });
  });

  it("keeps the pages behind the 18+ gate (a result there landed people on the gate) and /legal out of search, links followed", async () => {
    const { indexablePromptTags, promptTagPath } = await import("@/lib/prompts-library");
    const tag = indexablePromptTags()[0];
    const tagPage = await import("@/app/prompts/tag/[id]/page");
    for (const [path, m] of [
      // And /legal: the terms and the privacy notice together, each listed on its own page.
      ["/legal", (await import("@/app/legal/page")).metadata],
      ["/shop", await (await import("@/app/shop/page")).generateMetadata()],
      ["/companion/plan", await (await import("@/app/companion/plan/page")).generateMetadata()],
      ["/prompts", await (await import("@/app/prompts/page")).generateMetadata()],
      [promptTagPath(tag.id), await tagPage.generateMetadata({ params: Promise.resolve({ id: tag.id }) })],
    ] as [string, Metadata][]) {
      expect(m.robots, path).toEqual({ index: false, follow: true });
      expect(m.alternates?.canonical, path).toBe(path);
      expect([...PUBLIC_PATHS, ...landingPaths()], path).not.toContain(path);
    }
  });

  it("opens /shop on its prices: no loading screen in front of them (its HTML began with a loading line)", () => {
    expect(existsSync(new URL("../app/shop/loading.tsx", import.meta.url))).toBe(false);
  });

  it("leaves og:title and twitter:title to each page, so a page that sets neither never borrows the home page's", () => {
    // The share card is named, though: the .png the CDN keeps, so no page falls back to /opengraph-image, which it
    // doesn't (app/opengraph-image.tsx, 2026-11-22 audit).
    expect(rootMetadata.openGraph).toEqual({ type: "website", siteName: "Botchelor", locale: "en_US", images: [SHARE_IMAGE] });
    expect(rootMetadata.twitter).toEqual({ card: "summary_large_image" });
  });
});

describe("JSON-LD: the show as a SoftwareApplication with its price", () => {
  const app = (env: Record<string, string | undefined>) => {
    const [doc] = siteJsonLd("https://botchelor.com", env) as { "@graph": Record<string, unknown>[] }[];
    return doc["@graph"].find((node) => node["@type"] === "SoftwareApplication") as { offers: Record<string, unknown>[] };
  };

  it("offers the $4 pack, once, while purchases are open, beside the free dates", () => {
    const { offers } = app({ STRIPE_PAYMENT_LINK: "https://example.com/pay" });
    expect(offers).toEqual([
      expect.objectContaining({ "@type": "Offer", price: "0", priceCurrency: "USD" }),
      // The open price page: /shop is behind the 18+ gate for people.
      expect.objectContaining({ "@type": "Offer", name: "5 more dates", price: "4.00", priceCurrency: "USD", url: "https://botchelor.com/pricing" }),
    ]);
    expect(String(offers[1].description)).toMatch(/\$4, paid once\. Not a subscription\./);
  });

  it("lists only the free dates while there's no Payment Link (nothing to buy yet)", () => {
    expect(siteOffers({}, "https://botchelor.com")).toEqual([expect.objectContaining({ price: "0" })]);
  });

  it("renders as one ld+json script that a character's text can't close", () => {
    const html = renderToStaticMarkup(createElement(JsonLd, { data: siteJsonLd("https://botchelor.com", {}) }));
    expect(html).toMatch(/^<script type="application\/ld\+json">/);
    expect(html).toContain('"@type":"SoftwareApplication"');
  });
});

describe("robots.txt and sitemap.xml", () => {
  it("both exist as the framework's own routes", () => {
    expect(existsSync(new URL("../app/robots.ts", import.meta.url))).toBe(true);
    expect(existsSync(new URL("../app/sitemap.ts", import.meta.url))).toBe(true);
  });

  it("robots.txt allows indexing, lets crawlers fetch the share cards, and points at the sitemap", () => {
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "");
    vi.stubEnv("SITE_URL", "https://botchelor.com");
    const r = robots();
    const everyone = (Array.isArray(r.rules) ? r.rules : [r.rules]).find((rule) => rule.userAgent === "*")!;
    expect(everyone.allow).toEqual(expect.arrayContaining(["/", "/api/og/"]));
    expect(everyone.disallow).not.toContain("/");
    // The framework's prefetch requests aren't pages (tests/seo-crawl.test.ts).
    expect(everyone.disallow).toContain("/*_rsc=");
    expect(r.sitemap).toBe("https://botchelor.com/sitemap.xml");
  });

  it("sitemap.xml lists the public pages, the policy pages among them, even when the database is down", async () => {
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "");
    vi.stubEnv("SITE_URL", "https://botchelor.com");
    // Companions open, as in production: /companion is listed then (lib/seo.ts staticSitemap).
    vi.stubEnv("COMPANION_OPEN", "1");
    setDbForTests(DOWN);
    try {
      const all = (await sitemap()).map((entry) => entry.url);
      // The plain addresses; a translated page's other languages (lib/i18n/paths.ts) come after it.
      const urls = all.filter((u) => !splitLocalePath(new URL(u).pathname));
      expect(all).toEqual(expect.arrayContaining(["https://botchelor.com/es/watch", "https://botchelor.com/pt", "https://botchelor.com/ja/create"]));
      // Plus the show's own page beside /shows and the search landings (lib/seo.ts landingPaths). Not the RSS feed: a
      // feed, not a page (every page's head names it). Not the pages behind the 18+ gate (/shop, the prompts library).
      // Not the model league until a family has its rates (lib/model-league.ts leagueShown): with the database down
      // that can't be counted, so it stays out.
      const listed = PUBLIC_PATHS.filter((path) => path !== LEAGUE_PATH && !FOLDED_PATHS.has(path)); // folded rooms redirect (lib/site-redirects.ts)
      // And a page for each neighbourhood of Heartsease (lib/town-places.ts): written pages, so they're listed with the database down too.
      expect(urls).toEqual([...listed, ...landingPaths(), ...PLACE_PATHS].map((path) => `https://botchelor.com${path}`));
      expect(urls).toEqual(expect.arrayContaining(["https://botchelor.com/privacy", "https://botchelor.com/terms", "https://botchelor.com/pricing"]));
      for (const path of ["/feed.xml", "/shop", "/prompts", LEAGUE_PATH]) expect(urls, path).not.toContain(`https://botchelor.com${path}`);
    } finally {
      setDbForTests(null);
    }
  });
});

describe("the shop's Buy button", () => {
  const renderShop = async () => text(renderToStaticMarkup(await ShopPage({ searchParams: Promise.resolve({}) })));
  const noPaymentEnv = () => {
    for (const key of ["STRIPE_PAYMENT_LINK", "NEXT_PUBLIC_STRIPE_PAYMENT_LINK", "STRIPE_PRICE_LABEL", "SESSION_SECRET", "AFTER_DARK_ONLY", "VERCEL_ENV", "DEPLOY_ENV"]) {
      vi.stubEnv(key, "");
    }
  };

  it("is shown but disabled while STRIPE_PAYMENT_LINK is unset, under the notice", async () => {
    noPaymentEnv();
    const html = await renderShop();
    expect(html).toContain("Purchases open soon");
    expect(html).toMatch(/<button[^>]*type="submit"[^>]*disabled=""/);
    expect(html).toMatch(/<input(?=[^>]*name="attest")[^>]*disabled=""/);
  });

  it("shows once the link is set, with the price, and never puts the link itself in the page", async () => {
    noPaymentEnv();
    vi.stubEnv("STRIPE_PAYMENT_LINK", "https://example.com/pay");
    const html = await renderShop();
    expect(html).toMatch(/<button[^>]*type="submit"[^>]*>Buy 5 more dates for \$4<\/button>/);
    expect(html).toContain('name="attest"');
    expect(html).not.toContain("Purchases open soon");
    // /api/checkout hands the link out with an order reference; the page never carries it.
    expect(html).not.toContain("example.com/pay");
  });

  it("reads NEXT_PUBLIC_STRIPE_PAYMENT_LINK as well", async () => {
    noPaymentEnv();
    vi.stubEnv("NEXT_PUBLIC_STRIPE_PAYMENT_LINK", "https://example.com/pay");
    expect(await renderShop()).toMatch(/>Buy 5 more dates for \$4</);
  });
});

describe("privacy and terms, plainly", () => {
  it("the privacy notice names the beacon's three events, says no cookies, and when the referrer goes", () => {
    const html = text(renderToStaticMarkup(createElement(PrivacyPage)));
    expect(html).toContain("<code>visit</code> (once per browser session)");
    expect(html).toContain("<code>activate</code> (the first date this browser starts, once)");
    expect(html).toContain("<code>checkout</code> (a click on Buy)");
    expect(html).toMatch(/three events, with no cookies/);
    expect(html).toMatch(/only when it's another site, never one of our own pages/);
    expect(html).toMatch(/Give us feedback/);
  });

  it("the terms say no warranty, the price once, and the refund", () => {
    const html = text(renderToStaticMarkup(createElement(TermsPage)));
    expect(html).toMatch(/<h2 id="disclaimers">No warranties<\/h2>/);
    expect(html).toMatch(/“as is” and “as\s+available”/);
    // Both packs, each priced once (#1720: the terms used to name only the $4 one while the shop sold two).
    expect(html).toContain("<strong>$4 once</strong>");
    expect(html).toContain("<strong>$10 once</strong>");
    expect(html).toMatch(/isn't a subscription/);
    expect(html).toMatch(/within 14 days of buying it, email us with your Stripe receipt and we'll refund you in full/);
  });
});

describe("the visit beacon (RepoHQ)", () => {
  const SITE = "https://botchelor.com";
  function browserAt(path: string, referrer = "", { webdriver = false } = {}) {
    const store = () => {
      const m = new Map<string, string>();
      return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
    };
    const url = new URL(path, SITE);
    const send = vi.fn(async (_url: string, _init: RequestInit) => new Response(null, { status: 204 }));
    const local = store();
    vi.stubGlobal("window", {});
    vi.stubGlobal("document", { cookie: "", referrer });
    vi.stubGlobal("location", { origin: url.origin, pathname: url.pathname, search: url.search });
    vi.stubGlobal("navigator", { webdriver });
    vi.stubGlobal("sessionStorage", store());
    vi.stubGlobal("localStorage", local);
    vi.stubGlobal("fetch", send);
    configureFunnel({ production: true, consentDefault: true });
    const beacons = () => send.mock.calls.filter(([to]) => to === SIGNAL_URL);
    return { local, beacons, kinds: () => beacons().map(([, init]) => JSON.parse(String(init.body)).kind) };
  }

  it("POSTs {slug, kind, referrer} fire-and-forget: keepalive, no cookies", () => {
    const { beacons } = browserAt("/watch", "https://www.reddit.com/r/CharacterAI/");
    sendFunnel("visit");
    const [[url, init]] = beacons();
    expect(url).toBe(SIGNAL_URL);
    expect(init).toMatchObject({ method: "POST", keepalive: true, credentials: "omit" });
    expect(JSON.parse(String(init.body))).toMatchObject({ slug: "botchelor", kind: "visit", referrer: "https://www.reddit.com/r/CharacterAI/" });
  });

  it("sends visit once a session, activate once a browser, and checkout on every Buy click", () => {
    const { kinds } = browserAt("/shop");
    sendFunnel("visit");
    sendFunnel("visit");
    sendFunnel("activate");
    sendFunnel("activate");
    sendFunnel("checkout");
    sendFunnel("checkout");
    expect(kinds()).toEqual(["visit", "activate", "checkout", "checkout"]);
  });

  it("activate is starting a date, the show's core action", () => {
    const { kinds } = browserAt("/create");
    trackConversion("date_started", { mode: "partner" });
    expect(kinds()).toEqual(["activate"]);
  });

  it("counts begin_checkout only when Stripe's page opens, and the account wall as checkout_blocked", () => {
    browserAt("/episodes/ep-1?play=1");
    const layer: Record<string, unknown>[] = [];
    vi.stubGlobal("window", { dataLayer: layer });
    trackCheckoutAnswer(401, { error: "account_required", signin: "/account?next=%2Fshop" }, { sku: "companion_plan", place: "companion_plan" });
    trackCheckoutAnswer(400, { error: "invalid_request" }, { sku: "companion_plan" });
    trackCheckoutAnswer(200, { url: "https://buy.stripe.com/x" }, { sku: "companion_plan", place: "companion_plan" });
    // A visitor's Buy with no account (lib/guest-checkout.ts) says so.
    trackCheckoutAnswer(200, { url: "https://buy.stripe.com/y", guest: true }, { sku: "pack_5", place: "shop" });
    expect(layer).toEqual([
      { event: "checkout_blocked", reason: "account_required", sku: "companion_plan", place: "companion_plan" },
      { event: "begin_checkout", sku: "companion_plan", place: "companion_plan" },
      { event: "begin_checkout", sku: "pack_5", place: "shop", guest: true },
    ]);
    // Signing in from the wall comes back to the page they were on, not the shop.
    expect(signinHere()).toBe(`/account?next=${encodeURIComponent("/episodes/ep-1?play=1")}`);
  });

  it("stepping into a date activates too, once a browser", () => {
    const { kinds } = browserAt("/step-in");
    trackConversion("step_in_started", { as: "you", length: "speed_date" });
    trackConversion("step_in_started", { as: "character", length: "classic" });
    expect(kinds()).toEqual(["activate"]);
  });

  it("sends null as the referrer for our own pages, so a shared link never leaves the page", () => {
    const { beacons } = browserAt("/watch", `${SITE}/episodes/ep-1?ref=share`);
    sendFunnel("visit");
    expect(JSON.parse(String(beacons()[0][1].body)).referrer).toBeNull();
  });

  it("sends nothing from an automated browser, the owner's browser, or anything but the production build", () => {
    const bot = browserAt("/", "", { webdriver: true });
    sendFunnel("visit");
    expect(bot.beacons()).toHaveLength(0);

    const owner = browserAt("/");
    owner.local.setItem(NOTRACK_KEY, "1");
    sendFunnel("visit");
    expect(owner.beacons()).toHaveLength(0);

    const preview = browserAt("/");
    configureFunnel({ production: false, consentDefault: true });
    sendFunnel("visit");
    expect(preview.beacons()).toHaveLength(0);
  });

  it("counts only the production build: NEXT_PUBLIC_DEPLOY_ENV, else NEXT_PUBLIC_VERCEL_ENV, else the server's say", () => {
    expect(isProductionBuild({ NEXT_PUBLIC_DEPLOY_ENV: "production" }, false)).toBe(true); // the Cloudflare build
    expect(isProductionBuild({ NEXT_PUBLIC_DEPLOY_ENV: "preview", NEXT_PUBLIC_VERCEL_ENV: "production" }, true)).toBe(false);
    expect(isProductionBuild({ NEXT_PUBLIC_VERCEL_ENV: "production" }, false)).toBe(true); // Vercel production
    expect(isProductionBuild({ NEXT_PUBLIC_VERCEL_ENV: "preview" }, true)).toBe(false); // a Vercel preview
    expect(isProductionBuild({}, true)).toBe(true); // DigitalOcean: DEPLOY_ENV=production on the server
    expect(isProductionBuild({}, false)).toBe(false); // a local run
  });
});

describe("the Companions page in search (2026-12-09 site audit, item 4)", () => {
  it("is listed while companions are open, and not while they're closed", async () => {
    const { staticSitemap } = await import("@/lib/seo");
    vi.stubEnv("COMPANION_OPEN", "1");
    expect(staticSitemap("https://botchelor.com").map((e) => e.url)).toContain("https://botchelor.com/companion");
    vi.stubEnv("COMPANION_OPEN", "");
    expect(staticSitemap("https://botchelor.com").map((e) => e.url)).not.toContain("https://botchelor.com/companion");
    vi.unstubAllEnvs();
  });
});
