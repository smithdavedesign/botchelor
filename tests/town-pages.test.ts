// The walkable town's pages (app/town, app/TownDoor.tsx, app/after-dark/town; docs/PRDs/walkable-heartsease.md): each
// draws on the server, so a street shows (and reads, to a search engine and a screen reader) before any script runs;
// the three switches open and close what they say they do.
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, has: () => false, getAll: () => [] }),
  headers: async () => new Headers(),
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => ({ refresh() {}, push() {}, replace() {}, back() {}, prefetch() {} }),
  usePathname: () => "/town/neon-mile",
  useSearchParams: () => new URLSearchParams(),
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));

import AfterHoursTownPage from "@/app/after-dark/town/page";
import HeartseaseToday from "@/app/HeartseaseToday";
import TownDoor from "@/app/TownDoor";
import TownStreetPage, { generateMetadata as streetMetadata } from "@/app/town/[slug]/page";
import TownPage from "@/app/town/page";
import type { T } from "@/lib/i18n/translate";
import { clearSharedCache } from "@/lib/shared-cache";
import { NEIGHBOURHOODS } from "@/lib/social/world";
import { ENDING_WORDS } from "@/lib/tabloid";
import { TOWN_FIRST_SLUG, TOWN_SLUGS, townAfterHoursOn, townHomeOn, townOn } from "@/lib/town-map";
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
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const en: T = (s, vars) => s.replace(/\{(\w+)\}/g, (_, k) => String(vars?.[k] ?? ""));
const render = async (el: Promise<ReactElement> | ReactElement) => renderToStaticMarkup(await el);
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&[#\w]+;/g, " ").replace(/\s+/g, " ");
const street = (slug: string, sp: Record<string, string> = {}) => TownStreetPage({ params: Promise.resolve({ slug }), searchParams: Promise.resolve(sp) });

describe("the town's front page", () => {
  it("lists the six streets, each a link, with one button onto the first", async () => {
    const html = await render(TownPage());
    for (const [i, n] of NEIGHBOURHOODS.entries()) {
      expect(html).toContain(`href="/town/${TOWN_SLUGS[i]}"`);
      expect(text(html)).toContain(n.name);
    }
    expect(html).toContain(`href="/town/${TOWN_FIRST_SLUG}"`);
    expect(text(html)).toContain("Everyone you meet in town is an AI character.");
  });

  it("is not found while the town is closed", async () => {
    vi.stubEnv("TOWN", "0");
    await expect(render(TownPage())).rejects.toThrow("NOT_FOUND");
  });
});

describe("a street's page", () => {
  it("draws the street with everyone on it as buttons, before any script runs", async () => {
    const html = await render(street("neon-mile", { t: "evening" }));
    expect(html).toContain('data-testid="town-world"');
    expect(html).toContain('data-testid="town-you"');
    // The people out are real buttons with a name a screen reader says, and the newsstand is a place.
    expect(html).toMatch(/<button[^>]*data-figure="house-[a-z]+"[^>]*aria-label="Talk to /);
    expect(html).toContain('data-place="newsstand"');
    // The ring's two neighbours are links, so the next street is a page load, never a dead end.
    expect(html).toContain('href="/town/old-town"');
    expect(html).toContain('href="/town/the-docks"');
    expect(text(html)).toContain("Everyone you meet here is an AI character.");
    // Who's out is also there as words, for a search engine and for no-script.
    expect(text(html)).toContain("Out on Neon Mile right now");
  });

  it("never says how a date ended, on any street at any time of day", async () => {
    for (const slug of TOWN_SLUGS) {
      for (const phase of ["morning", "afternoon", "evening", "late"]) {
        expect(text(await render(street(slug, { t: phase }))), `${slug} ${phase}`).not.toMatch(ENDING_WORDS);
      }
    }
  });

  it("is not found for a street that isn't one, and for every street while the town is closed", async () => {
    await expect(render(street("narnia"))).rejects.toThrow("NOT_FOUND");
    vi.stubEnv("TOWN", "0");
    await expect(render(street("neon-mile"))).rejects.toThrow("NOT_FOUND");
    expect((await streetMetadata({ params: Promise.resolve({ slug: "neon-mile" }), searchParams: Promise.resolve({}) })).robots).toEqual({ index: false, follow: false });
  });

  it("titles each street for search", async () => {
    const meta = await streetMetadata({ params: Promise.resolve({ slug: "the-docks" }), searchParams: Promise.resolve({}) });
    expect(String(meta.title)).toContain("The Docks");
    expect(meta.alternates?.canonical).toMatch(/\/town\/the-docks$/);
  });
});

describe("the switches", () => {
  it("opens the town unless TOWN=0, and the home door and after hours only when asked", () => {
    expect(townOn({})).toBe(true);
    expect(townOn({ TOWN: "0" })).toBe(false);
    expect(townHomeOn({})).toBe(false);
    expect(townHomeOn({ TOWN_HOME: "1" })).toBe(true);
    expect(townHomeOn({ TOWN_HOME: "1", TOWN: "0" })).toBe(false);
    expect(townAfterHoursOn({})).toBe(false);
    expect(townAfterHoursOn({ TOWN_AFTER_HOURS: "1" })).toBe(true);
    expect(townAfterHoursOn({ TOWN_AFTER_HOURS: "1", TOWN: "0" })).toBe(false);
  });

  it("the home door is one line and one button onto the first street", async () => {
    const html = await render(TownDoor({ t: en }));
    expect(html).toContain(`href="/town/${TOWN_FIRST_SLUG}"`);
    expect(html).toContain('data-track="town-walk-in"');
    expect(text(html)).toContain("No account needed.");
  });

  it("the Heartsease row links the town while it's open, and not while it's closed", async () => {
    const issue = { day: "2026-11-10", stories: [{ kind: "spotted", headline: "Spotted at the pier", body: "Two of them.", characters: [], action: { kind: "watch", href: "/watch", label: "Watch" } }] } as never;
    expect(await render(HeartseaseToday({ issue, t: en, where: "home" }) as ReactElement)).toContain('href="/town"');
    vi.stubEnv("TOWN", "0");
    expect(await render(HeartseaseToday({ issue, t: en, where: "home" }) as ReactElement)).not.toContain('href="/town"');
  });

  it("after hours is not found unless it's switched on, and then only behind After Dark's own door", async () => {
    await expect(render(AfterHoursTownPage())).rejects.toThrow("NOT_FOUND");
    vi.stubEnv("TOWN_AFTER_HOURS", "1");
    // Switched on, a visitor with no After Dark access still gets nothing.
    await expect(render(AfterHoursTownPage())).rejects.toThrow("NOT_FOUND");
  });
});
