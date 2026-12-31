// A page for every place (lib/town-places.ts, app/heartsease/[slug], app/TownStrip.tsx; docs/PRDs/heartsease-world.md,
// phase 2): each of the six neighbourhoods has a page to read, built from the town's own facts, that never says how a
// date ended; the strip links them from the tabloid and the town; PLACE_PAGES=0 takes all of it away. The page tests
// pin the clock, so nothing here leans on the day the suite runs.
import { NextRequest } from "next/server";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const visitor = vi.hoisted(() => ({ locale: "en" }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (name === "bz_lang" ? { name, value: visitor.locale } : undefined), has: () => false, getAll: () => [] }),
  headers: async () => new Headers(),
}));

vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));

import PlacePageView, { generateMetadata as placeMetadata } from "@/app/heartsease/[slug]/page";
import PierPressurePage from "@/app/pier-pressure/page";
import TownPage from "@/app/town/page";
import TownStrip from "@/app/TownStrip";
import type { T } from "@/lib/i18n/translate";
import { setSeasonCastForTests } from "@/lib/season-cast";
import { staticSitemap } from "@/lib/seo";
import { clearSharedCache } from "@/lib/shared-cache";
import { SHOW_WORD_REDIRECTS } from "@/lib/site-redirects";
import { NEIGHBOURHOODS } from "@/lib/social/world";
import { ENDING_WORDS } from "@/lib/tabloid";
import { TOWN_EVENTS, TOWN_LOCALS, TOWN_SLUGS } from "@/lib/town-map";
import { RESIDENTS_PER_PLACE, RESIDENTS_PER_STREET } from "@/lib/town-now";
import { LANDMARKS, NO_FACTS, PLACE_PATHS, PLACE_RESIDENTS_MAX, PLACE_RESIDENTS_PER_VENUE, placePage, placePagesOn, placePath, tonightBySlug, type PlaceFacts } from "@/lib/town-places";
import { proxy } from "@/proxy";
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
  clearSharedCache({ hard: true });
  visitor.locale = "en";
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => {
  setSeasonCastForTests(null);
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

// Valentine's night: the lock-in is on Neon Mile (lib/town-map.ts TOWN_EVENTS), so the day has something on there.
const NOW = new Date("2027-02-14T20:00:00Z");
const ENV = {};
const face = (id: string, name: string) => ({ id, name, portrait: null, hue: null });
const en: T = (s, vars) => s.replace(/\{(\w+)\}/g, (_, k) => String(vars?.[k] ?? ""));
const render = async (el: Promise<ReactElement | null> | ReactElement | null) => renderToStaticMarkup(await el);
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&[#\w]+;/g, " ").replace(/\s+/g, " ");
const place = (slug: string) => PlacePageView({ params: Promise.resolve({ slug }) });
const pinClock = () => vi.useFakeTimers({ now: NOW, toFake: ["Date"] });

const FACTS: PlaceFacts = {
  cast: [face("house-orin", "Orin Blackwood"), face("house-wally", "Wally Finch"), face("house-teo", "Teo Brandt"), face("house-nell", "Nell Abiodun")],
  onSeason: ["house-wally", "house-nell"],
  history: {
    karaoke_booth: { count: 2, recent: [{ episode_id: "ep-1", names: "Teo and Nell" }] },
    "karaoke_booth@the back booth": { count: 1, recent: [{ episode_id: "ep-2", names: "Orin and Sable" }] },
    dive_bar: { count: 1, recent: [{ episode_id: "ep-3", names: "Dex and Kaz" }] },
    swan_pedalo: { count: 4, recent: [{ episode_id: "ep-4", names: "Ines and Rafe" }] },
  },
  residents: [
    { ...face("oc-1", "Lexi Marlowe"), venue: "dive_bar", role: "works", companion: false },
    { ...face("oc-2", "Bram Stone"), venue: "swan_pedalo", role: "regular", companion: false },
  ],
  dates: [
    { episode_id: "ep-9", a: { ...face("house-teo", "Teo Brandt"), house: true }, b: { ...face("house-nell", "Nell Abiodun"), house: true }, venue: "karaoke_booth", aired: true },
    { episode_id: "ep-10", a: { ...face("house-orin", "Orin Blackwood"), house: true }, b: { ...face("house-wally", "Wally Finch"), house: true }, venue: "dive_bar@the trivia corner", aired: false },
    { episode_id: "ep-11", a: { ...face("house-teo", "Teo Brandt"), house: true }, b: { ...face("house-orin", "Orin Blackwood"), house: true }, venue: "swan_pedalo", aired: true },
  ],
  stories: [
    { headline: "Orin was seen at the arcade", character_ids: ["house-orin"], action: { kind: "text", href: "/characters/house-orin?text=1" } },
    { headline: "Teo fed the swans", character_ids: ["house-teo"], action: { kind: "text", href: "/characters/house-teo?text=1" } },
  ],
};

describe("a place's page, from the town's facts", () => {
  it("gathers a neighbourhood's people, places, dates and paper, and nobody else's", () => {
    const p = placePage(FACTS, "neon-mile", NOW, ENV)!;
    expect(p.name).toBe("Neon Mile");
    expect(p.description).toBe(NEIGHBOURHOODS.find((n) => n.name === "Neon Mile")!.description);
    // Who has a spot here; whoever is on this season's show is away.
    expect(p.cast.map((c) => [c.id, c.away])).toEqual([
      ["house-orin", false],
      ["house-wally", true],
    ]);
    expect(p.cast[0].line).toBeTruthy();
    // Named inside a sentence, so the venue's own article is lower case: "works at a sticky dive bar...".
    expect(p.residents).toEqual([expect.objectContaining({ id: "oc-1", role: "works", place: expect.stringMatching(/^a sticky dive bar/) })]);
    expect(p.house).toEqual([]);
    // The town's memory, added up by the venue itself however a date wrote its corner of it; busiest first.
    expect(p.venues.map((v) => [v.id, v.dates])).toEqual([
      ["karaoke_booth", 3],
      ["dive_bar", 1],
    ]);
    expect(p.venues[0].recent.map((d) => d.episode_id)).toEqual(["ep-1", "ep-2"]);
    expect(p.landmarks.find((l) => l.id === "booth-four")!.dates).toBe(3);
    expect(p.landmarks.find((l) => l.id === "corner-booth")!.dates).toBe(0);
    expect(p.tonight).toEqual([
      { episode_id: "ep-9", names: "Teo and Nell", place: "a karaoke booth", aired: true },
      { episode_id: "ep-10", names: "Orin and Wally", place: "the trivia corner", aired: false },
    ]);
    // A venue as a heading keeps its capital.
    expect(p.venues[0].name).toBe("A karaoke booth");
    expect(p.gossip.map((s) => s.headline)).toEqual(["Orin was seen at the arcade"]);
    expect(p.locals.map((l) => l.id)).toEqual(expect.arrayContaining(["local-dot", "local-sal"]));
    expect(p.calendar.map((e) => e.id)).toEqual(TOWN_EVENTS.filter((e) => e.slug === "neon-mile").map((e) => e.id));
    expect(p.today).toEqual({ sky: expect.any(String), happening: { name: "The Valentine's lock-in", line: expect.any(String) } });
    expect(p.walk).toBe(true);
    expect(p.others.map((o) => o.slug)).toEqual(TOWN_SLUGS.filter((s) => s !== "neon-mile"));
  });

  it("names as many of a street's people as the town itself draws: two to a venue, eight in all, the newest first", () => {
    expect([PLACE_RESIDENTS_PER_VENUE, PLACE_RESIDENTS_MAX]).toEqual([RESIDENTS_PER_PLACE, RESIDENTS_PER_STREET]);
    const regular = (n: number, venue: string) => ({ ...face(`oc-${venue}-${n}`, `Regular ${n}`), venue, role: "regular" as const, companion: false });
    const venues = ["dive_bar", "karaoke_booth", "late_night_diner", "bowling_alley", "retro_arcade"];
    const crowd = { ...FACTS, residents: [...Array.from({ length: 10 }, (_, i) => regular(i, "dive_bar")), ...venues.slice(1).flatMap((v) => [regular(0, v), regular(1, v), regular(2, v)]), regular(0, "swan_pedalo")] };
    const p = placePage(crowd, "neon-mile", NOW, ENV)!;
    expect(p.residents).toHaveLength(8);
    expect(p.residents.slice(0, 2).map((r) => r.id)).toEqual(["oc-dive_bar-0", "oc-dive_bar-1"]);
    for (const v of venues.slice(0, 4)) expect(p.residents.filter((r) => r.id.startsWith(`oc-${v}-`)), v).toHaveLength(2);
    // Nobody from another street, however few are here.
    expect(p.residents.some((r) => r.id.startsWith("oc-swan_pedalo"))).toBe(false);
  });

  it("says what's on only on the street it's on, and follows the town's own switches", () => {
    expect(placePage(FACTS, "gardenside", NOW, ENV)!.today).toEqual({ sky: expect.any(String), happening: null });
    expect(placePage(FACTS, "gardenside", NOW, { TOWN_DAY: "0" })!.today).toBeNull();
    expect(placePage(FACTS, "gardenside", NOW, { TOWN: "0" })!.walk).toBe(false);
  });

  it("puts whoever is on the season up at the house, on The Heights only", () => {
    expect(placePage(FACTS, "the-heights", NOW, ENV)!.house.map((c) => c.id)).toEqual(["house-wally", "house-nell"]);
    expect(placePage(FACTS, "old-town", NOW, ENV)!.house).toEqual([]);
  });

  it("still has the place's own words when the town's facts couldn't be read", () => {
    for (const slug of TOWN_SLUGS) {
      const p = placePage(NO_FACTS, slug, NOW, ENV)!;
      expect(p.cast.length + p.residents.length + p.venues.length + p.tonight.length + p.gossip.length, slug).toBe(0);
      expect(p.landmarks.length, slug).toBeGreaterThan(0);
      expect(p.locals.length, slug).toBeGreaterThan(0);
    }
  });

  it("is nothing for an address that isn't a neighbourhood", () => {
    expect(placePage(FACTS, "narnia", NOW, ENV)).toBeNull();
    expect(placePage(FACTS, "", NOW, ENV)).toBeNull();
  });

  it("counts tonight's dates by neighbourhood", () => {
    expect(tonightBySlug(FACTS)).toEqual({ "the-front": 0, "old-town": 0, "neon-mile": 2, "the-docks": 0, gardenside: 1, "the-heights": 0 });
    expect(tonightBySlug(NO_FACTS)).toEqual(Object.fromEntries(TOWN_SLUGS.map((s) => [s, 0])));
  });
});

describe("landmarks", () => {
  it("each stands at a date venue of its own neighbourhood, under an id of its own, and every neighbourhood has one", () => {
    expect(new Set(LANDMARKS.map((l) => l.id)).size).toBe(LANDMARKS.length);
    for (const l of LANDMARKS) {
      const n = NEIGHBOURHOODS.find((x) => x.venues.includes(l.venue));
      expect(n, l.id).toBeDefined();
      expect(TOWN_SLUGS, l.id).toContain(l.slug);
      expect(placePage(NO_FACTS, l.slug, NOW, ENV)!.name, l.id).toBe(n!.name);
    }
    for (const slug of TOWN_SLUGS) expect(LANDMARKS.some((l) => l.slug === slug), slug).toBe(true);
  });

  it("are legend about nobody: no ending, no cast name, no local's name", () => {
    const names = [...FACTS.cast.map((c) => c.name.split(" ")[0]), ...TOWN_LOCALS.map((l) => l.name.split(" ")[0])];
    for (const l of LANDMARKS) {
      const words = `${l.name} ${l.lore}`;
      expect(words, l.id).not.toMatch(ENDING_WORDS);
      for (const name of names) expect(words, `${l.id} ${name}`).not.toMatch(new RegExp(`\\b${name}\\b`));
      expect(l.lore.length, l.id).toBeLessThanOrEqual(200);
    }
  });
});

describe("the page itself", () => {
  let n = 0;
  async function episode(a: string, b: string, venue: string, revealedAt: string | null, createdAt = NOW.toISOString()) {
    const id = `place-ep-${++n}`;
    await t.db.query(
      `insert into episodes (id, creator_id, character_a, character_b, setting, goals, scenes, twist, finale, ending, revealed_at, created_at, visibility, setup)
       values ($1, 'system', $2, $3, 'a bar', '[]'::jsonb, '[]'::jsonb, 'TWIST-WORDS', 'FINALE-WORDS', 'disaster', $4, $5, 'public', $6::jsonb)`,
      [id, a, b, revealedAt, createdAt, JSON.stringify({ venue })],
    );
    return id;
  }
  const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000).toISOString();

  it("shows the street's people, landmarks, locals, calendar and the dates held there, each date a link to watch", async () => {
    pinClock();
    setSeasonCastForTests(["house-wally"]);
    const tonight = await episode("house-teo", "house-nell", "karaoke_booth", hoursAgo(2));
    const soon = await episode("house-orin", "house-imogen", "dive_bar", null, hoursAgo(1));
    const lastWeek = await episode("house-dex", "house-kaz", "karaoke_booth", hoursAgo(24 * 5));
    const html = await render(place("neon-mile"));
    const words = text(html);
    expect(html).toContain("<h1>Neon Mile</h1>");
    expect(words).toContain("The Valentine's lock-in.");
    expect(html).toContain('href="/town/neon-mile"');
    // Who has a spot here: a link to each, a text for whoever is in town, and away for whoever is on the show.
    expect(html).toContain('href="/characters/house-orin"');
    expect(html).toContain('href="/characters/house-orin?text=1"');
    expect(html).not.toContain('href="/characters/house-wally?text=1"');
    expect(words).toContain("Away on the show this season.");
    // Tonight: the aired date is a link, the one still to air is only named.
    expect(words).toContain("Teo and Nell at");
    expect(html).toContain(`href="/episodes/${tonight}"`);
    expect(words).toContain("On tonight");
    expect(html).not.toContain(`href="/episodes/${soon}"`);
    // The town's memory of the booth, and the landmark that stands in it.
    expect(words).toContain("Booth four and the cursed song.");
    expect(words).toContain("2 dates here in the last 30 days");
    expect(html).toContain(`href="/episodes/${lastWeek}"`);
    expect(words).toContain("Watch Dex and Kaz");
    expect(words).toContain("The locals");
    expect(words).toContain("On the town's calendar");
    expect(words).toContain("February 14");
    // The rest of town: the other five, never itself.
    for (const slug of TOWN_SLUGS) expect(html.includes(`href="/heartsease/${slug}"`), slug).toBe(slug !== "neon-mile");
    expect(html).toContain('href="/pier-pressure"');
    // Never how a date ended.
    expect(html).not.toMatch(/FINALE-WORDS|TWIST-WORDS/);
    expect(words).not.toMatch(ENDING_WORDS);
  });

  it("never says how a date ended on any of the six, with dates held on each", async () => {
    pinClock();
    for (const hood of NEIGHBOURHOODS) await episode("house-teo", "house-nell", hood.venues[0], hoursAgo(30));
    for (const slug of TOWN_SLUGS) {
      const html = await render(place(slug));
      expect(html, slug).not.toMatch(/FINALE-WORDS|TWIST-WORDS/);
      expect(text(html), slug).not.toMatch(ENDING_WORDS);
      expect(text(html), slug).toContain("Dates held here");
      expect(text(html), slug).toContain("Landmarks");
    }
  });

  it("names who is up at the house on The Heights, with the way to the house", async () => {
    pinClock();
    setSeasonCastForTests(["house-wally", "house-nell"]);
    const html = await render(place("the-heights"));
    expect(html).toContain('href="/characters/house-wally"');
    expect(html).toContain('href="/characters/house-nell"');
    expect(text(html)).toContain("In the house");
    expect(html).toContain('href="/house"');
    expect(text(html)).toContain("The gate on the hill.");
  });

  it("reads in the visitor's language around the show's own words", async () => {
    pinClock();
    visitor.locale = "es";
    const words = text(await render(place("gardenside")));
    expect(words).toContain("Quién está aquí");
    expect(words).toContain("Lugares emblemáticos");
    expect(words).toContain("El resto del pueblo");
    expect(words).not.toContain("Who's here");
    // The place's own words stay the show's English, like the tabloid's.
    expect(words).toContain("Swan number seven.");
  });

  it("titles each place for search, at its own address", async () => {
    for (const slug of TOWN_SLUGS) {
      const meta = await placeMetadata({ params: Promise.resolve({ slug }) });
      const name = NEIGHBOURHOODS.find((x) => placePage(NO_FACTS, slug, NOW, ENV)!.name === x.name)!.name;
      expect(String(meta.title), slug).toContain(name);
      expect(String(meta.description), slug).toContain(name);
      expect(meta.alternates?.canonical, slug).toMatch(new RegExp(`/heartsease/${slug}$`));
    }
  });

  it("is not found for a place that isn't one", async () => {
    await expect(render(place("narnia"))).rejects.toThrow("NOT_FOUND");
    await expect(placeMetadata({ params: Promise.resolve({ slug: "narnia" }) })).rejects.toThrow("NOT_FOUND");
  });
});

describe("the town strip and the ways in", () => {
  it("links the six places, leaves out the one you're on, and counts tonight's dates where it's told them", async () => {
    const html = await render(TownStrip({ t: en, where: "test", counts: { "neon-mile": 2, gardenside: 1 }, current: "old-town", title: "The rest of town" }));
    for (const slug of TOWN_SLUGS) expect(html.includes(`href="${placePath(slug)}"`), slug).toBe(slug !== "old-town");
    expect(text(html)).toContain("2 dates tonight");
    expect(text(html)).toContain("1 date tonight");
    expect(html).toContain("<h2>The rest of town</h2>");
    const bare = await render(TownStrip({ t: en, where: "test" }));
    expect(bare).not.toContain("tonight");
    expect(bare).toContain('aria-label="The town, street by street"');
  });

  it("is under the tabloid's issue with tonight's count, and each street of the town links its page", async () => {
    pinClock();
    await t.db.query(
      `insert into episodes (id, creator_id, character_a, character_b, setting, goals, scenes, twist, finale, ending, revealed_at, created_at, visibility, setup)
       values ('strip-ep', 'system', 'house-teo', 'house-nell', 'a bar', '[]'::jsonb, '[]'::jsonb, 'TWIST-WORDS', 'FINALE-WORDS', 'disaster', $1, $1, 'public', $2::jsonb)`,
      [new Date(NOW.getTime() - 3_600_000).toISOString(), JSON.stringify({ venue: "swan_pedalo" })],
    );
    const tabloid = await render(PierPressurePage({ searchParams: Promise.resolve({}) }));
    for (const slug of TOWN_SLUGS) expect(tabloid, slug).toContain(`href="/heartsease/${slug}"`);
    expect(text(tabloid)).toContain("Gardenside 1 date tonight");
    const town = await render(TownPage());
    for (const slug of TOWN_SLUGS) expect(town, slug).toContain(`href="/heartsease/${slug}"`);
    expect(text(town)).toContain("About Neon Mile");
  });

  it("opens the pages to everyone, lists them for search, and sends the bare address to the town", () => {
    const res = proxy(new NextRequest("https://botchelor.com/heartsease/neon-mile", { headers: { "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36" } }));
    expect(res.status).toBe(200);
    expect(res.headers.get("location")).toBeNull();
    const urls = staticSitemap("https://botchelor.com", NOW).map((e) => e.url);
    for (const path of PLACE_PATHS) expect(urls, path).toContain(`https://botchelor.com${path}`);
    expect(PLACE_PATHS).toHaveLength(6);
    expect(SHOW_WORD_REDIRECTS).toContainEqual({ source: "/heartsease", destination: "/town", permanent: false });
  });
});

describe("PLACE_PAGES=0", () => {
  it("closes every page, takes the strip and its links away and leaves the sitemap", async () => {
    expect(placePagesOn({})).toBe(true);
    expect(placePagesOn({ PLACE_PAGES: "0" })).toBe(false);
    pinClock();
    vi.stubEnv("PLACE_PAGES", "0");
    await expect(render(place("neon-mile"))).rejects.toThrow("NOT_FOUND");
    await expect(placeMetadata({ params: Promise.resolve({ slug: "neon-mile" }) })).rejects.toThrow("NOT_FOUND");
    expect(TownStrip({ t: en, where: "test" })).toBeNull();
    expect(await render(PierPressurePage({ searchParams: Promise.resolve({}) }))).not.toContain("/heartsease/");
    expect(await render(TownPage())).not.toContain("/heartsease/");
    expect(staticSitemap("https://botchelor.com", NOW).some((e) => e.url.includes("/heartsease/"))).toBe(false);
  });
});
