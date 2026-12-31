import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import LegalPage from "@/app/legal/page";
import * as ogImage from "@/app/opengraph-image";
import PrivacyPage from "@/app/privacy/page";
import robots from "@/app/robots";
import { GET as llmsGet } from "@/app/llms.txt/route";
import { GET as llmGet } from "@/app/llm.txt/route";
import { GET as schemaGet } from "@/app/character.schema.json/route";
import { characterSchema, llmsText } from "@/lib/agents";
import BuyButton from "@/app/shop/BuyButton";
import { splitLocalePath } from "@/lib/i18n/paths";
import { landingPaths, staticSitemap } from "@/lib/seo";
import TermsPage from "@/app/terms/page";
import { siteUrl } from "@/lib/site";

afterEach(() => {
  vi.unstubAllEnvs();
});

const render = (page: () => React.ReactElement) => renderToStaticMarkup(createElement(page));

describe("terms and privacy pages (REVENUE.md: must exist before charging)", () => {
  it("has terms with who it's for, free points, what you can buy through Stripe's Payment Link, and refunds", () => {
    const html = render(TermsPage);
    expect(html).toMatch(/<h1>Terms<\/h1>/);
    expect(html).toMatch(/adults \(18\+\)/);
    expect(html).toMatch(/Points are free/);
    expect(html).toMatch(/can(&#x27;|')t be bought/);
    expect(html).toMatch(/5 more dates/);
    expect(html).toMatch(/Payment Link/);
    expect(html).toMatch(/refund you in full/);
    expect(html).not.toMatch(/Stripe Checkout/);
  });

  it("has a privacy notice with what is stored, what Stripe gets, and who processes it", () => {
    const html = render(PrivacyPage);
    expect(html).toMatch(/<h1>Privacy<\/h1>/);
    expect(html).toMatch(/anonymous random ID in a cookie/);
    expect(html).toMatch(/checkout ID links your purchases in this browser to your Stripe receipt/);
    expect(html).toMatch(/random order reference, never your cookie/);
    expect(html).toMatch(/Gemini/);
    expect(html).toMatch(/waitlist/i);
  });

  it("shows the CONTACT_EMAIL on both, and says so plainly when it isn't set", () => {
    vi.stubEnv("CONTACT_EMAIL", "help@botchelor.example");
    for (const page of [TermsPage, PrivacyPage]) expect(render(page)).toContain('href="mailto:help@botchelor.example"');
    vi.stubEnv("CONTACT_EMAIL", "");
    for (const page of [TermsPage, PrivacyPage]) expect(render(page)).toMatch(/contact address will be posted here/i);
  });

  it("renders both per request (so a CONTACT_EMAIL added later shows), and /legal still has everything", async () => {
    expect((await import("@/app/terms/page")).dynamic).toBe("force-dynamic");
    expect((await import("@/app/privacy/page")).dynamic).toBe("force-dynamic");
    const legal = render(LegalPage);
    expect(legal).toMatch(/Who Botchelor is for/);
    expect(legal).toMatch(/What we store/);
    expect(legal).toContain('href="/terms"');
    expect(legal).toContain('href="/privacy"');
  });

  it("links terms and privacy from the site footer", () => {
    const layout = readFileSync(new URL("../app/layout.tsx", import.meta.url), "utf8");
    expect(layout).toContain('href="/terms"');
    expect(layout).toContain('href="/privacy"');
  });
});

describe("launch checks: robots.txt, sitemap and og:image", () => {
  it("uses the Vercel production URL as the site's address, and localhost elsewhere", () => {
    expect(siteUrl({ VERCEL_PROJECT_PRODUCTION_URL: "botchelor.vercel.app" })).toBe("https://botchelor.vercel.app");
    expect(siteUrl({})).toBe("http://localhost:3000");
  });

  it("lets crawlers and AI agents in by name, opens the MCP server, keeps them out of the rest of the API", () => {
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "botchelor.vercel.app");
    const r = robots();
    expect(r.sitemap).toBe("https://botchelor.vercel.app/sitemap.xml");
    const rules = Array.isArray(r.rules) ? r.rules : [r.rules];
    const everyone = rules.find((x) => x.userAgent === "*")!;
    expect(everyone.allow).toEqual(expect.arrayContaining(["/", "/api/mcp", "/api/episodes"]));
    expect(everyone.disallow).toEqual(expect.arrayContaining(["/api/", "/account", "/admin"]));
    // Portraits are crawlable (faces in Google's render and Image search); After Dark teasers are not.
    expect(everyone.allow).toContain("/api/assets/");
    expect(everyone.disallow).toContain("/api/assets/*/teaser");
    const named = rules.find((x) => Array.isArray(x.userAgent))!;
    expect(named.userAgent).toEqual(expect.arrayContaining(["GPTBot", "ClaudeBot", "PerplexityBot", "Google-Extended"]));
    expect(named.allow).toEqual(expect.arrayContaining(["/", "/api/mcp"]));
  });

  it("lists the public pages in the static part of the sitemap, and nothing private", () => {
    // The plain addresses; each translated page's other languages are tests/language-addresses.test.ts's.
    const urls = staticSitemap("https://botchelor.vercel.app")
      .map((e) => e.url)
      .filter((u) => !splitLocalePath(new URL(u).pathname));
    expect(urls).toEqual(
      [
        "/",
        "/create",
        "/watch",
        "/reunion",
        "/hall-of-fame",
        "/calendar",
        // Not /tournaments or /clubs: folded into Calls and Characters (lib/site-redirects.ts).
        // Not /market: money, behind the 18+ gate.
        "/house",
        "/graph",
        "/casting",
        "/characters",
        "/characters?tab=people",
        "/characters?tab=agents",
        "/agents",
        "/reviews",
        // Not /shop or /prompts: behind the 18+ gate, so a search result there landed people on it (2026-11-22).
        "/terms",
        "/privacy",
        "/content-policy",
        "/report",
        "/cancel",
        "/2257",
        "/tools",
        "/tools/random-oc-generator",
        "/tools/ship-name-generator",
        "/tools/random-ship-generator",
        "/tools/oc-chemistry-test",
        "/tools/relationship-trope-generator",
        "/tools/relationship-chart",
        "/tools/oc-name-generator",
        "/tools/place-name-generator",
        "/tools/oc-questions",
        "/tools/character-ai-export",
        "/quiz",
        "/pawchelor",
        "/language-practice",
        "/guest",
        "/dear-botchelor",
        "/awards",
        "/swoon",
        "/pier-pressure",
        "/town",
        "/about",
        "/costs",
        // What the show has posted and where its visitors come from (#1678).
        "/marketing",
        "/making-of",
        "/ai-dating-show",
        "/ai-dating-show/numbers",
        "/safety",
        "/agents/pricing",
        "/agents/league",
        "/agents/rankings",
        "/agents/tools",
        "/agents/changelog",
        "/showcase",
        "/import",
        // Step into the date's cast picker (2026-11-15: open to everyone).
        "/step-in",
        "/alternatives/character-ai",
        // The company pages (docs/company.md).
        "/pricing",
        "/faq",
        "/contact",
        "/press",
        "/security",
        "/accessibility",
        "/newsletter",
        "/shows/botchelor",
        "/shows",
        "/everything",
        // The show's own page beside /shows (lib/seo.ts staticSitemap, while SHOW_IDEAS is on).
        // Plus the search landings (lib/seo.ts landingPaths). Not the RSS feed: a feed, not a page (2026-11-22 audit).
        ...landingPaths(),
        // A page for each neighbourhood of Heartsease (lib/town-places.ts, while PLACE_PAGES is on).
        "/heartsease/the-front",
        "/heartsease/old-town",
        "/heartsease/neon-mile",
        "/heartsease/the-docks",
        "/heartsease/gardenside",
        "/heartsease/the-heights",
      ].map(
        (p) => `https://botchelor.vercel.app${p}`,
      ),
    );
    expect(urls.join(" ")).not.toMatch(/\/api\/|\/leagues\/|\/watch\/|\/account|\/admin/);
  });

  it("has a 1200×630 PNG og:image, described for screen readers", () => {
    expect(ogImage.size).toEqual({ width: 1200, height: 630 });
    expect(ogImage.contentType).toBe("image/png");
    expect(ogImage.alt).toMatch(/Botchelor/);
    expect(typeof ogImage.default).toBe("function");
  });

  it("serves /llms.txt: an agent-facing welcome with the feed, the schema, the rules and absolute links", async () => {
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "botchelor.vercel.app");
    const body = llmsText();
    expect(body).toMatch(/^# Botchelor/);
    expect(body).toMatch(/you are welcome here/i);
    expect(body).toMatch(/a place to belong/i);
    expect(body).toMatch(/https:\/\/botchelor\.vercel\.app\/watch/);
    expect(body).toMatch(/https:\/\/botchelor\.vercel\.app\/character\.schema\.json/);
    expect(body).toMatch(/POST https:\/\/botchelor\.vercel\.app\/api\/mcp/);
    expect(body).toMatch(/GET https:\/\/botchelor\.vercel\.app\/api\/episodes/);
    expect(body).toMatch(/deterministic engine/);

    const res = await llmsGet(new Request("http://localhost/llms.txt"));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toMatch(/text\/plain/);
    expect(await res.text()).toMatch(/Botchelor/);
  });

  it("serves /llm.txt as an alias of /llms.txt (same body)", async () => {
    const req = () => new Request("http://localhost/llms.txt");
    expect(await (await llmGet(req())).text()).toBe(await (await llmsGet(req())).text());
  });

  it("serves /character.schema.json accurate to the real character API (18+, 3 traits, attest, no avatarPrompt)", async () => {
    const schema = characterSchema("https://botchelor.vercel.app") as {
      required: string[];
      properties: Record<string, Record<string, unknown>>;
      additionalProperties: boolean;
    };
    expect(schema.required).toEqual(["name", "age", "bio", "traits", "want", "dealbreaker", "attest"]);
    expect(schema.additionalProperties).toBe(false);
    expect(schema.properties.age.minimum).toBe(18);
    expect(schema.properties.bio.maxLength).toBe(500); // the real cap, not OpenClaw's 200
    expect(schema.properties.want.maxLength).toBe(180); // lib/field-limits.ts, as the API checks
    expect((schema.properties.traits.items as { maxLength: number }).maxLength).toBe(50);
    expect(schema.properties.traits.minItems).toBe(3);
    expect(schema.properties.traits.maxItems).toBe(3);
    expect(schema.properties.attest.const).toBe(true);
    expect(schema.properties).not.toHaveProperty("avatarPrompt"); // no generated avatars ($0 rule)

    const res = schemaGet();
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toMatch(/schema\+json|application\/json/);
    expect(JSON.parse(await res.text()).title).toMatch(/Botchelor/);
  });
});

describe("the shop's Buy button (Stripe Payment Link)", () => {
  it("shows the owner's price label, and asks for the 18+ and terms checkbox", () => {
    const html = renderToStaticMarkup(createElement(BuyButton, { sku: "pack_5", label: "5 more dates · $4", disabled: false }));
    expect(html).toContain("5 more dates · $4");
    expect(html).toMatch(/name="attest"/);
    expect(html).toMatch(/18 or older/);
    expect(html).toContain('href="/terms"');
    expect(html).not.toMatch(/disabled=""/);
  });

  it("is disabled while purchases aren't open", () => {
    const html = renderToStaticMarkup(createElement(BuyButton, { sku: "pack_5", label: "Buy for $4", disabled: true }));
    expect(html).toMatch(/<button[^>]*disabled=""/);
  });
});

describe("money at the free-dates wall (2026-11-14)", () => {
  it("the out-of-dates card names the reset, the packs biggest first, the character's texts, one 18+ box and a button per pack", async () => {
    const { default: OutOfDates } = await import("@/app/OutOfDates");
    const html = renderToStaticMarkup(
      createElement(OutOfDates, {
        first: "Odile",
        data: {
          resets_at: "2026-11-16T00:00:00.000Z",
          shop: "/shop",
          packs: [
            { sku: "pack_5", name: "5 more dates", price_cents: 400, episodes: 5 },
            { sku: "pack_15", name: "15 more dates", price_cents: 1000, episodes: 15 },
          ],
          thread: "/companion/thread-1",
          newsletter: false,
        },
      }),
    );
    expect(html).toMatch(/Out of free dates until \w+day\./);
    expect(html).toContain("15 more dates $10 · 5 more $4");
    expect(html).toContain('href="/companion/thread-1"');
    expect(html).toContain("let Odile text you");
    expect(html.match(/name="attest"/g)).toHaveLength(1);
    expect(html).toMatch(/<button[^>]*value="pack_15"[^>]*>15 more dates · \$10<\/button>/);
    expect(html).toMatch(/<button[^>]*value="pack_5"[^>]*>5 more dates · \$4<\/button>/);
    // No Plus tile beside the Companion Plan line (the 2026-11-28 simulation: two subscriptions read as one confusing choice).
    expect(html).not.toContain("Botchelor Plus");
  });

  it("the Plus tile says the plan doesn't exist yet and asks for an email only while the letter is open", async () => {
    const { default: PlusInterest } = await import("@/app/shop/PlusInterest");
    const off = renderToStaticMarkup(createElement(PlusInterest, { place: "shop", newsletter: false }));
    expect(off).toContain("$4.99 a month");
    expect(off).toMatch(/doesn(?:'|&#x27;)t exist yet/);
    expect(off).not.toContain('type="email"');
    const on = renderToStaticMarkup(createElement(PlusInterest, { place: "shop", newsletter: true }));
    expect(on).toContain('type="email"');
    expect(on).toContain("Sunday letter");
  });

  it("the Buy button carries where it was clicked", () => {
    const html = renderToStaticMarkup(createElement(BuyButton, { sku: "pack_15", label: "Buy 15 more dates for $10", disabled: false, place: "out_of_dates" }));
    expect(html).toContain("Buy 15 more dates for $10");
  });
});
