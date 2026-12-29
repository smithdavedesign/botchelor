/**
 * SEO, 2026-11-19. Search Console's crawl stats had half of Googlebot's requests on the framework's prefetch payloads
 * (`?_rsc=`) while /pricing, /faq, /import and the /alternatives pages waited in "Discovered - currently not indexed".
 * The free tools (the pages that match what people search: "oc ship generator", "shipping name") had no page of their
 * own, and two of the four no footer link. Pinned here: robots.txt keeps crawlers off `_rsc`; the hub (/tools) links
 * every tool and their own landings; every tool, the chemistry result and every ship page link the others and the hub.
 */
import { existsSync, readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import robots from "@/app/robots";
import MoreTools from "@/app/tools/MoreTools";
import NamesPage from "@/app/tools/oc-name-generator/page";
import QuestionsPage from "@/app/tools/oc-questions/page";
import ToolsPage, { generateMetadata } from "@/app/tools/page";
import { RSC_PREFETCH } from "@/lib/bots";
import { CHEMISTRY_TEST_PATH } from "@/lib/chemistry-test";
import { tFor } from "@/lib/i18n/t-for";
import type { PageWords } from "@/lib/i18n/words";
import { OC_NAME_STYLES, OC_NAMES_PATH, ocNamesHref } from "@/lib/oc-names";
import { OC_QUESTION_THEMES, OC_QUESTIONS_PATH } from "@/lib/oc-questions";
import { staticSitemap } from "@/lib/seo";
import { PUBLIC_PATHS } from "@/lib/site";
import { PLACE_NAMES_PATH } from "@/lib/place-names";
import { TROPES_PATH } from "@/lib/relationship-tropes";
import { RELATIONSHIP_CHART_PATH } from "@/lib/tool-paths";
import { CHEMISTRY_TOOL_PATH, FREE_TOOLS, RANDOM_OC_TOOL_PATH, RANDOM_SHIP_TOOL_PATH, SHIP_TOOL_PATH, TOOLS_PATH } from "@/lib/tools";

const source = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const text = (html: string) => html.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
const words = (html: string) => text(html).replace(/<[^>]+>/g, "");
const sp = () => ({ searchParams: Promise.resolve({}) });

/** Google's robots.txt matching: `*` is any run of characters, and the longest matching rule wins (Allow on a tie). */
function crawlable(url: string, allow: readonly string[], disallow: readonly string[]): boolean {
  const matches = (rule: string) => new RegExp(`^${rule.split("*").map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*")}`).test(url);
  const longest = (rules: readonly string[]) => Math.max(-1, ...rules.filter(matches).map((rule) => rule.length));
  return longest(allow) >= longest(disallow);
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("robots.txt and the framework's prefetch requests", () => {
  it("keeps every crawler off `_rsc`, first query or not, and still lets every page and picture through", () => {
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "");
    vi.stubEnv("SITE_URL", "https://botchelor.com");
    const r = robots();
    const groups = Array.isArray(r.rules) ? r.rules : [r.rules];
    expect(groups).toHaveLength(2); // everyone, and the AI crawlers by name
    for (const group of groups) {
      const allow = [group.allow ?? []].flat();
      const disallow = [group.disallow ?? []].flat();
      expect(disallow).toContain(RSC_PREFETCH);
      // Search Console's own examples (crawl stats, "Other file type", 2026-11-09).
      for (const url of ["/tools/oc-chemistry-test?_rsc=Ddlz2elKnae4623i", "/showcase?medium=clip&_rsc=hkL1iE7Z3Y3tw3fi", "/?_rsc=WzUDN3am5ctH078F", "/api/whatever", "/api/assets/abc/teaser"]) {
        expect(crawlable(url, allow, disallow), url).toBe(false);
      }
      for (const url of ["/", "/tools", "/tools/oc-chemistry-test", "/episodes/abc", "/import?from=cai&utm_source=reddit", "/api/og/episode/abc", "/api/assets/abc", "/api/mcp"]) {
        expect(crawlable(url, allow, disallow), url).toBe(true);
      }
      // /create's pre-filled addresses are one form, endlessly (a crawler fetched about 235 in 47 minutes, 2026-11-22);
      // /create itself, and every page beside it, stays open.
      for (const url of ["/create?say=A%20hedge%20witch", "/create?name=Juniper", "/create?meet=house-nell", "/create?next=%2Fchat", "/es/create?say=Una%20bruja", "/ja/create?name=Juniper"]) {
        expect(crawlable(url, allow, disallow), url).toBe(false);
      }
      for (const url of ["/create", "/es/create", "/creators/botchelor", "/characters/house-nell", "/characters?tab=people", "/tools/random-oc-generator", "/es/tools/random-oc-generator"]) {
        expect(crawlable(url, allow, disallow), url).toBe(true);
      }
      // The show's PG media on public pages (2026-11-22 audit: Google rendered them blank): character photos, the home
      // video and its poster, a cast intro, an episode's scene picture.
      for (const url of ["/api/date-film/abc/scene.webp", "/api/date-film/abc/clip.mp4", "/api/shots/abc.webp", "/api/home-clip/abc/poster.jpg", "/api/home-clip/abc/loop.mp4", "/api/week-recap/2026-11-16/recap.mp4", "/api/cast-intro/abc/intro-1795213677.mp4", "/api/showcase/abc/media?size=tile"]) {
        expect(crawlable(url, allow, disallow), url).toBe(true);
      }
      // Only the showcase's pictures: its other endpoints (likes, lists) stay out.
      for (const url of ["/api/showcase", "/api/showcase/abc/like"]) expect(crawlable(url, allow, disallow), url).toBe(false);
    }
  });

  it("has no Host line, which Search Console reports as a rule Googlebot ignores", () => {
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "");
    vi.stubEnv("SITE_URL", "https://botchelor.com");
    expect(robots().host).toBeUndefined();
  });
});

describe("the free tools hub (/tools, lib/tools.ts)", () => {
  it("lists tools that exist, each in the sitemap with the hub", () => {
    expect(CHEMISTRY_TOOL_PATH).toBe(CHEMISTRY_TEST_PATH);
    expect(FREE_TOOLS.map((t) => t.path)).toEqual([RANDOM_OC_TOOL_PATH, OC_NAMES_PATH, PLACE_NAMES_PATH, OC_QUESTIONS_PATH, SHIP_TOOL_PATH, RANDOM_SHIP_TOOL_PATH, TROPES_PATH, RELATIONSHIP_CHART_PATH, CHEMISTRY_TOOL_PATH]);
    const sitemap = staticSitemap("https://botchelor.com").map((e) => new URL(e.url).pathname);
    for (const path of [TOOLS_PATH, ...FREE_TOOLS.map((t) => t.path)]) {
      expect(PUBLIC_PATHS, path).toContain(path);
      expect(sitemap, path).toContain(path);
      expect(existsSync(new URL(`../app${path}/page.tsx`, import.meta.url)), path).toBe(true);
    }
  });

  it("links every tool, the name styles, the question themes and /create, with the list as structured data", async () => {
    const raw = renderToStaticMarkup(await ToolsPage());
    const html = text(raw);
    expect(html).toContain("<h1>Free tools for original characters</h1>");
    for (const t of FREE_TOOLS) expect(html).toContain(`<a href="${t.path}">${t.name}</a>`);
    for (const s of OC_NAME_STYLES) expect(html).toContain(`href="${ocNamesHref(s)}"`);
    for (const theme of OC_QUESTION_THEMES) expect(html).toContain(`href="${OC_QUESTIONS_PATH}#${theme.id}"`);
    expect(html).toContain('href="/ship/juniper/dex"');
    expect(html).toContain('href="/create"');
    // The export reader too, though not as one of the generators: it has no result to share (app/tools/character-ai-export).
    expect(html).toContain('<a href="/tools/character-ai-export">Open your Character.AI export</a>');
    const ld = JSON.parse(raw.match(/<script type="application\/ld\+json">(.*?)<\/script>/)![1]) as Record<string, unknown>[];
    const list = ld.find((d) => d["@type"] === "ItemList") as { itemListElement: { url: string }[] };
    expect(list.itemListElement.map((i) => new URL(i.url).pathname)).toEqual(FREE_TOOLS.map((t) => t.path));
    expect(ld.find((d) => d["@type"] === "BreadcrumbList")).toBeTruthy();
  });

  it("has its own title, canonical and share card, and says what's true of all of them (no sign-up, no AI)", async () => {
    const metadata = await generateMetadata();
    expect(String(metadata.title)).toMatch(/^Free OC tools: /);
    expect(String(metadata.description)).toContain("No sign-up, no AI");
    expect(metadata.alternates?.canonical).toBe(TOOLS_PATH);
    expect(existsSync(new URL("../app/tools/opengraph-image.tsx", import.meta.url))).toBe(true);
    // A tool under /tools never takes the hub's card: each draws or names its own.
    for (const t of FREE_TOOLS) {
      const own = existsSync(new URL(`../app${t.path}/opengraph-image.tsx`, import.meta.url)) || /image: \{ \.\.\.CARD,/.test(source(`app${t.path}/page.tsx`));
      expect(own, t.path).toBe(true);
    }
  });

  it("is in every page's footer, after the two tools the design system lists", () => {
    const layout = source("app/layout.tsx");
    expect(layout).toContain('<li><Link prefetch={false} href="/tools" className="footer-all">{t("All free tools")} →</Link></li>');
    expect(source("app/everything/page.tsx")).toContain('<Link href="/tools">{t("All the free OC tools")}</Link>');
  });
});

describe("each tool links the others and the hub (app/tools/MoreTools.tsx)", () => {
  it("names the other tools and the hub, never the page it's on", () => {
    for (const t of FREE_TOOLS) {
      const html = text(renderToStaticMarkup(createElement(MoreTools, { current: t.path })));
      for (const other of FREE_TOOLS) expect(html.includes(`href="${other.path}"`), `${t.path} links ${other.path}`).toBe(other.path !== t.path);
      expect(html).toContain(`href="${TOOLS_PATH}"`);
    }
    expect(words(renderToStaticMarkup(createElement(MoreTools, { current: SHIP_TOOL_PATH })))).toBe(
      "More free tools: the random OC generator, the OC name generator, the place name generator, the questions to ask your OC, the random ship generator, the relationship trope generator, the relationship chart maker and the ship compatibility test. All the free OC tools.",
    );
  });

  it("names them as words in a sentence, in a language that writes a heading with a capital too", () => {
    const inSpanish = { t: tFor("es"), locale: "es", to: (href) => href } satisfies PageWords;

    expect(words(renderToStaticMarkup(createElement(MoreTools, { current: SHIP_TOOL_PATH, words: inSpanish })))).toContain("generador de OC aleatorio, generador de nombres de OC, ");
  });

  it("ends each tool's page, the chemistry result and every ship page", async () => {
    for (const [file, current] of [
      ["app/tools/random-oc-generator/page.tsx", "RANDOM_OC_PATH"],
      ["app/tools/ship-name-generator/page.tsx", "SHIP_TOOL_PATH"],
      ["app/tools/random-ship-generator/page.tsx", "RANDOM_SHIP_PATH"],
      ["app/tools/oc-chemistry-test/page.tsx", "CHEMISTRY_TEST_PATH"],
      ["app/tools/oc-chemistry-test/result/page.tsx", "CHEMISTRY_TEST_PATH"],
      ["app/tools/oc-questions/page.tsx", "OC_QUESTIONS_PATH"],
      ["app/tools/relationship-chart/page.tsx", "RELATIONSHIP_CHART_PATH"],
      ["app/tools/oc-name-generator/NamesView.tsx", "OC_NAMES_PATH"],
      ["app/ship/[a]/[b]/page.tsx", "SHIP_TOOL_PATH"],
    ]) {
      expect(source(file), file).toContain(`<MoreTools current={${current}} words={words} />`);
    }
    for (const html of [renderToStaticMarkup(await QuestionsPage(sp())), renderToStaticMarkup(await NamesPage(sp()))]) {
      expect(html).toContain('<p class="muted small more-tools">');
      expect(html).toContain(`href="${TOOLS_PATH}"`);
    }
  });
});
