// Search plumbing with nobody's hands on it (the 2026-11-11 growth plan): the sitemap and IndexNow reach every page
// worth indexing, aired dates come as RSS, episodes are TV episodes, and the PG tool pages open to a search visitor.
import { readFileSync } from "node:fs";
import { NextRequest } from "next/server";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as feed } from "@/app/feed.xml/route";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { recentPublicUrls } from "@/lib/indexnow";
import { rssXml } from "@/lib/rss";
import { contentSitemap, episodeVideosJsonLd, isoDuration, staticSitemap } from "@/lib/seo";
import { isUngatedPath, proxy as middleware, UNGATED_PREFIXES } from "@/proxy";
import { api, episodeJson, newUserCookie, scriptedModel, scriptOutcome, startTestDb, validCharacter } from "./helpers";

// The seasons index translates (getT reads the language cookie).
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, has: () => false, getAll: () => [] }),
  headers: async () => new Headers(),
}));

const CHROME = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const page = (path: string) => middleware(new NextRequest(`https://botchelor.com${path}`, { headers: { "user-agent": CHROME } }));

describe("the PG tool pages open to a search visitor", () => {
  it("lets /tools, /ship and /alternatives through without the 18+ cookie, and since 2026-11-14 the PG show too; dating and money still meet the gate", () => {
    expect([...UNGATED_PREFIXES]).toEqual([
      "/tools/",
      "/ship/",
      "/alternatives/",
      "/episodes/",
      "/seasons/",
      "/couples/",
      "/characters/",
      "/creators/",
      "/agents/",
      "/casting/invite/",
      "/showcase/",
      "/shows/",
      "/graph/world/",
      "/guides/",
      "/ai-dating-show/",
      "/week/",
      "/tournaments/",
      "/clubs/",
      "/text/",
      // "What's your type?" (2026-12-11): the quiz and its result.
      "/quiz/",
      // Pawchelor (2026-12-11): the form and its result.
      "/pawchelor/",
      // Practise a language with a companion (2026-12-11).
      "/language-practice/",
      // Dear Botchelor (2026-12-11): the column and its questions.
      "/dear-botchelor/",
      // The Botchelor Pod (2026-12-11): its pages and the feed podcast apps read.
      "/pod/",
      "/novella/",
      // Heartsease-on-Sea (2026-12-12): the Awards, Swoon and Pier Pressure.
      "/awards/",
      "/swoon/",
      "/pier-pressure/",
      // The walkable town (2026-12-13): its streets, and the front-door test that sends half its visitors there.
      "/town/",
      "/meet/",
      "/heartsease/",
      // The films of dates people bought (2026-12-31): a shared one is a cut of a public PG date. Paying still asks 18+.
      "/films/",
    ]);
    for (const p of ["/tools/ship-name-generator", "/tools/random-ship-generator", "/tools/oc-chemistry-test", "/ship/juniper/dex", "/alternatives/character-ai", "/tools", "/create", "/episodes/abc", "/characters/abc", "/watch", "/graph", "/graph/world/abc", "/films", "/films/abc", "/guides/save-character-ai"]) {
      expect(page(p).headers.get("location"), p).toBeNull();
    }
    for (const p of ["/swipe", "/matches", "/shop", "/after-dark"]) {
      expect(page(p).headers.get("location"), p).toContain("/gate?from=");
    }
  });
});

describe("every page the sitemap lists opens without the 18+ gate", () => {
  it("passes each static sitemap page to a visitor with no 18+ cookie", () => {
    const paths = staticSitemap("https://botchelor.com").map((e) => new URL(e.url).pathname);
    expect(paths.length).toBeGreaterThan(20);
    for (const p of paths) {
      expect(isUngatedPath(p), p).toBe(true);
      expect(page(p).headers.get("location"), p).toBeNull();
    }
  });

  it("opens the Sunday recaps, the records, the calendar, tournaments and clubs; the market is money and stays gated, off the sitemap", () => {
    for (const p of ["/week", "/week/2026-11-23", "/hall-of-fame", "/calendar", "/tournaments", "/tournaments/abc", "/clubs", "/clubs/abc"]) {
      expect(page(p).headers.get("location"), p).toBeNull();
    }
    expect(page("/market").headers.get("location")).toContain("/gate?from=");
    expect(staticSitemap("https://botchelor.com").map((e) => new URL(e.url).pathname)).not.toContain("/market");
  });
});

describe("RSS", () => {
  it("writes well-formed RSS 2.0 with escaped text, newest first", () => {
    const xml = rssXml(
      [{ title: 'A & B: "quotes" <tags>', link: "https://botchelor.com/episodes/1?play=1", guid: "https://botchelor.com/episodes/1", description: "A meets B.", pubDate: new Date("2026-11-10T20:00:00Z") }],
      { title: "Botchelor: new dates", link: "https://botchelor.com/watch", description: "d", selfLink: "https://botchelor.com/feed.xml" },
    );
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"')).toBe(true);
    expect(xml).toContain("<title>A &amp; B: &quot;quotes&quot; &lt;tags&gt;</title>");
    expect(xml).toContain("<pubDate>Tue, 10 Nov 2026 20:00:00 GMT</pubDate>");
    expect(xml).toContain('<guid isPermaLink="true">https://botchelor.com/episodes/1</guid>');
    expect(xml).toContain('rel="self" type="application/rss+xml"');
    expect(xml.trim().endsWith("</rss>")).toBe(true);
  });

  it("the pages announce the feed; the sitemap lists pages, not the feed (2026-11-22 audit)", () => {
    expect(readFileSync("app/layout.tsx", "utf8") + readFileSync("lib/seo.ts", "utf8")).toContain('"application/rss+xml": "/feed.xml"');
    const urls = staticSitemap("https://botchelor.com").map((e) => e.url);
    expect(urls).toContain("https://botchelor.com/shows/botchelor");
    expect(urls).not.toContain("https://botchelor.com/feed.xml");
  });
});

describe("episodes are TV episodes, and the seasons have a page", () => {
  it("marks an aired episode as a TVEpisode of the series and its season, its videos as VideoObjects", () => {
    const src = readFileSync("app/episodes/[id]/page.tsx", "utf8");
    expect(src).toContain('"@type": ["CreativeWork", "TVEpisode"]');
    expect(src).toContain('partOfSeries: { "@type": "TVSeries", name: "Botchelor"');
    expect(src).toContain('"@type": "TVSeason"');
    // The page's VideoObjects (the cut and the confessionals) come from lib/seo.ts; tests/home-clip.test.ts renders one.
    expect(src).toContain("episodeVideosJsonLd(episodeVideos");
    expect(src).not.toContain("no VideoObject");
  });

  it("writes an episode's videos as VideoObjects, with an ISO 8601 duration, and none without a date", () => {
    const opts = { base: "https://b.example", pageUrl: "https://b.example/episodes/e1", fallbackThumb: "/episodes/e1/opengraph-image", airedAt: "2026-11-20T18:00:00.000Z" };
    expect(episodeVideosJsonLd([], opts)).toEqual([]);
    const [confessional] = episodeVideosJsonLd(
      [{ name: "Nell's confessional: Nell × Teo", description: "He folded the napkin into a swan.", src: "/api/date-film/f1/clip.mp4", poster: null, seconds: 6.4, madeAt: null }],
      opts,
    );
    expect(confessional).toEqual({
      "@context": "https://schema.org",
      "@type": "VideoObject",
      name: "Nell's confessional: Nell × Teo",
      description: "He folded the napkin into a swan.",
      thumbnailUrl: "https://b.example/episodes/e1/opengraph-image",
      contentUrl: "https://b.example/api/date-film/f1/clip.mp4",
      uploadDate: "2026-11-20T18:00:00.000Z",
      duration: "PT6S",
      isFamilyFriendly: true,
      url: "https://b.example/episodes/e1",
      publisher: { "@id": "https://b.example/#org" },
    });
    // No upload date at all: left out (Google drops a VideoObject without one). No length: no duration.
    expect(episodeVideosJsonLd([{ name: "x", description: "y", src: "/v.mp4", poster: "/p.jpg", seconds: null, madeAt: null }], { ...opts, airedAt: null })).toEqual([]);
    expect(episodeVideosJsonLd([{ name: "x", description: "y", src: "/v.mp4", poster: "/p.jpg", seconds: null, madeAt: "2026-11-21T00:00:00.000Z" }], opts)[0]).not.toHaveProperty("duration");
    expect([isoDuration(64.5), isoDuration(3725), isoDuration(0), isoDuration(Number.NaN), isoDuration(0.2)]).toEqual(["PT1M5S", "PT1H2M5S", null, null, "PT1S"]);
  });

  it("lists every closed season and points at the Reunion for the one running", async () => {
    // The index reads the database for the running cast's faces and the finales' golden couples (tests/season-pages.test.ts).
    const { default: SeasonsPage } = await import("@/app/shows/botchelor/page");
    const html = renderToStaticMarkup(await SeasonsPage());
    expect(html).toContain("<h1>Botchelor: every season</h1>");
    expect(html).toContain('href="/reunion"');
    expect(html).toContain('"@type":"ItemList"');
  });
});

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
});

async function airedDate(name = "Pell Ardent") {
  const owner = newUserCookie();
  const character = (await (await api.createCharacter(validCharacter({ name }), owner)).json()).id;
  scriptOutcome({ ending: "second_date" });
  scriptedModel([episodeJson()]);
  const ep = await (await api.createEpisode({ character_id: character, partner_id: HOUSE_CHARACTERS[0].id }, owner)).json();
  expect((await api.reveal(ep.id, owner)).status).toBeLessThan(300);
  await t.db.query(`update episodes set visibility = 'public', revealed_at = now() - interval '2 hours' where id = $1`, [ep.id]);
  return { id: ep.id as string, character: character as string, owner };
}

describe("the feed, the sitemap and IndexNow carry the new pages", () => {
  it("/feed.xml has the aired date as a teaser with a tagged theater link, cached", async () => {
    const { id } = await airedDate();
    const res = await feed();
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/rss+xml");
    expect(res.headers.get("cache-control")).toContain("s-maxage=3600");
    const xml = await res.text();
    expect(xml).toContain(`/episodes/${id}?play=1&amp;utm_source=rss&amp;utm_medium=feed`);
    expect(xml).toContain("Pell Ardent ×");
    expect(xml).toContain("Guess how it ends");
    expect(xml).not.toMatch(/second date/i);
  });

  it("the sitemap lists the couple's ship page and a creator with a PG post; IndexNow sends the couple", async () => {
    const { id, character, owner } = await airedDate();
    const ownerId = (await t.db.query<{ owner_id: string }>(`select owner_id from characters where id = $1`, [character])).rows[0].owner_id;
    await t.db.query(`insert into creator_profiles (user_id, handle, display_name) values ($1, 'pell', 'Pell')`, [ownerId]);
    await t.db.query(
      `insert into showcase_posts (id, owner_id, source, media_id, character_id, rating, medium) values ('p1', $1, 'pg', 'm1', $2, 'pg', 'picture')`,
      [ownerId, character],
    );
    // A couple's pages are listed from their second aired date (SITEMAP_MIN_COUPLE_DATES).
    await t.db.query(`update relationships set public_dates = 2`);
    const urls = (await contentSitemap(t.db, "https://botchelor.com")).map((e) => e.url);
    expect(urls).toContain(`https://botchelor.com/episodes/${id}`);
    expect(urls).toContain("https://botchelor.com/creators/pell");
    expect(urls.some((u) => /^https:\/\/botchelor\.com\/ship\/pell\/[a-z0-9-]+$/.test(u) || /^https:\/\/botchelor\.com\/ship\/[a-z0-9-]+\/pell$/.test(u))).toBe(true);
    // Every page it lists opens without the 18+ gate, the per-recap pages' shape too (a recap needs an uploaded cut).
    for (const p of [...urls.map((u) => new URL(u).pathname), "/week", "/week/2026-11-23"]) expect(isUngatedPath(p), p).toBe(true);
    // A hidden creator, or one with only suggestive posts, is left out.
    await t.db.query(`update creator_profiles set hidden = true where handle = 'pell'`);
    expect((await contentSitemap(t.db, "https://botchelor.com")).map((e) => e.url)).not.toContain("https://botchelor.com/creators/pell");
    const recent = await recentPublicUrls(t.db, new Date(Date.now() - 86_400_000), "https://botchelor.com");
    expect(recent).toContain(`https://botchelor.com/episodes/${id}`);
    expect(recent.some((u) => u.startsWith("https://botchelor.com/couples/"))).toBe(true);
    void owner;
  });
});
