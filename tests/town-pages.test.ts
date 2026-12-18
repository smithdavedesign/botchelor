// The walkable town's pages (app/town, app/TownDoor.tsx, app/after-dark/town; docs/PRDs/walkable-heartsease.md): each
// draws on the server, so a street shows (and reads, to a search engine and a screen reader) before any script runs;
// the three switches open and close what they say they do.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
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
import { CRISIS_LINKS } from "@/lib/rules";
import { clearSharedCache } from "@/lib/shared-cache";
import { NEIGHBOURHOODS } from "@/lib/social/world";
import { ENDING_WORDS } from "@/lib/tabloid";
import { TOWN_FIRST_SLUG, TOWN_SLUGS, townAfterHoursOn, townHomeOn, townOn } from "@/lib/town-map";
import { TILE } from "@/lib/town-walk";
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
const read = (file: string) => readFileSync(join(__dirname, "..", file), "utf8");
/** Every rule of a stylesheet, inside a media query or not, as its selector and what it declares. */
const rulesOf = (css: string): { selector: string; body: string }[] => [...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({ selector: selector.trim(), body }));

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

  it("is the whole window: its own bar and heading, About shut but in the page, and where everything stands as data", async () => {
    const html = await render(street("neon-mile", { t: "evening" }));
    const tag = (pattern: RegExp): string => html.match(pattern)?.[0] ?? "";
    // The root the site's header and footer step aside for (app/ux/town.css), at the scale a page has before its script
    // has measured the window: one, and two CSS pixels to a pixel of the town's letters.
    const root = tag(/<div[^>]*data-town="neon-mile"[^>]*>/);
    expect(root).toContain('class="town town-full town-evening');
    expect(root).toContain('style="--town-k:1;--town-letter:2px;--town-inset-right:0px"');
    expect(root).toContain('data-scene="plain"');
    // One heading, the neighbourhood's name in the bar, and one copy of the AI line: the browser suite finds it by its
    // words, and two would be one too many.
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toMatch(/<h1[^>]*class="town-where"[^>]*>Neon Mile<\/h1>/);
    expect(html.split("Everyone you meet here is an AI character.")).toHaveLength(2);
    // The way out leads home.
    expect(tag(/<a[^>]*class="town-out"[^>]*>/)).toContain('href="/"');
    // What used to sit under the map is in About: a dialog that is in the page's HTML and shut (no `open`), holding who
    // is out, the other streets and the site's doors.
    const sheet = tag(/<dialog[^>]*>/);
    expect(sheet).toContain('class="sheet-dialog town-about-sheet"');
    expect(sheet).not.toMatch(/\sopen(=|\s|>)/);
    const about = html.slice(html.indexOf(sheet), html.indexOf("</dialog>"));
    expect(text(about)).toContain("Out on Neon Mile right now");
    for (const slug of TOWN_SLUGS.filter((s) => s !== "neon-mile")) expect(about).toContain(`href="/town/${slug}"`);
    for (const door of ["/watch", "/companion", "/characters", "/create", "/town"]) expect(about).toContain(`href="${door}"`);
    // And where to find help, at its end: people talk to companions here, and the footer that says it on every other page
    // is out of sight (docs/safety-protocol.md).
    for (const { href } of CRISIS_LINKS) expect(about.indexOf(`href="${href}"`), href).toBeGreaterThan(about.indexOf('class="town-other town-doors"'));
    // Nothing is laid out in the script: every position is the map's own pixels times `--town-k` in CSS, and the same
    // numbers ride beside it as data for whatever needs to know where someone stands (scripts/e2e-town.mjs).
    const someone = tag(/<button[^>]*data-figure="house-[a-z]+"[^>]*>/);
    expect(someone).toMatch(/style="left:calc\((\d+)px \* var\(--town-k\)\);top:calc\((\d+)px \* var\(--town-k\)\)"/);
    const [, left, top] = someone.match(/left:calc\((\d+)px[^"]*top:calc\((\d+)px/) ?? [];
    expect(someone).toContain(`data-x="${left}"`);
    expect(someone).toContain(`data-y="${top}"`);
    const stand = tag(/<button[^>]*data-key="newsstand:neon-mile"[^>]*>/);
    const [, tx, ty] = stand.match(/data-tx="(\d+)"[^>]*data-ty="(\d+)"/) ?? [];
    expect(stand).toContain(`style="left:calc(${Number(tx) * TILE}px * var(--town-k));top:calc(${Number(ty) * TILE}px * var(--town-k));`);
    expect(tag(/<div[^>]*data-testid="town-world"[^>]*>/)).toMatch(/style="width:calc\(\d+px \* var\(--town-k\) \+ var\(--town-inset-right, 0px\)\);height:calc\(\d+px \* var\(--town-k\)\)"/);
  });

  // The stylesheet puts the card in its corner and the script opens it there by itself: asked two different questions, it
  // would open by itself where it hangs over the map, over you and whoever greets you.
  it("gives today's story its corner by one query, in the script and in the stylesheet, and sends the page with it shut", async () => {
    const roomy = read("app/town/TownStreet.tsx").match(/const ROOMY = "([^"]+)";/)?.[1];
    expect(roomy).toBeTruthy();
    const css = read("app/ux/town.css");
    const at = css.indexOf(`@media ${roomy} {`);
    expect(at).toBeGreaterThan(0);
    const corner = css.slice(at, css.indexOf("\n}", at));
    expect(corner).toMatch(/\.town-quest \{[^}]*position: fixed;[^}]*bottom: /);
    // What else stands along the map's foot is told how much the card takes, by the class the script sets while it is open there.
    expect(corner).toMatch(/\.has-story-low \{ --town-story: [^;]+; --town-story-mid: [^;]+; \}/);
    expect(read("app/town/TownStreet.tsx")).toContain('${storyLow ? " has-story-low" : ""}');
    // Nobody has taken a step in a page as it is sent: the story is shut on any screen, and no rule opens it but the script.
    expect(await render(street("neon-mile", { t: "evening" }))).toContain('data-story="closed"');
    expect(css).toContain('.town-full[data-story="closed"] .town-quest { display: none; }');
    expect(css).not.toContain('data-story="auto"');
    // In a window too short for both (a phone on its side) the story, opened by hand, lies over the first-run hint: the
    // hint waits for it, as the notices do. Its last line stuck out from under the card.
    const short = css.slice(css.indexOf('@media (max-height: 499px) {\n  .town-full[data-story="open"] .town-notices'));
    expect(short.slice(0, short.indexOf("\n}"))).toContain('.town-full[data-story="open"] .town-tips { display: none; }');
  });

  it("keeps About's list of who is out in the sheet's own flow: nothing else in the page has its class, and no rule lifts it out", async () => {
    const html = await render(street("neon-mile", { t: "evening" }));
    // The card of who you have walked up to once shared the class. Laid over the map and taking no taps, its rules printed
    // the list over the rest of About and made every name in it dead.
    expect(html.match(/class="town-who"/g)).toHaveLength(1);
    expect(html).toMatch(/<ul class="town-who"><li><a[^>]*href="\/characters\//);
    expect(html).toContain('<div class="town-met" role="status">');
    const list = rulesOf(read("app/ux/town.css")).filter((r) => /\.town-who(?![\w-])/.test(r.selector));
    expect(list.length).toBeGreaterThan(0);
    for (const r of list) expect(r.body, r.selector).not.toMatch(/position|pointer-events|transform|z-index|\bleft|\bbottom/);
  });

  it("opens the figures to walk as in a sheet that scrolls: with a character of your own it is taller than a phone", () => {
    const script = read("app/town/TownStreet.tsx");
    const sheet = script.match(/<Sheet open=\{open\?\.kind === "you"\}.*$/m)?.[0] ?? "";
    expect(sheet).toContain('title={t("Your figure")}');
    // `fit` is for short content that never scrolls: it took the sheet's top, and its way out, off the top of the screen.
    expect(sheet).not.toMatch(/\bfit\b/);
  });

  it("lets nothing lie over what somebody says: the notices wait for the first step, and step aside for whoever speaks", async () => {
    const html = await render(street("neon-mile", { t: "evening" }));
    // Somebody greets you in the page as it is sent, and the root says so for the stylesheet.
    expect(html).toMatch(/<div[^>]*class="town town-full[^"]* is-speaking[^"]*"[^>]*data-town="neon-mile"/);
    expect(html).toContain('class="town-bubble"');
    const css = read("app/ux/town.css");
    const hides = rulesOf(css).filter((r) => r.selector.endsWith(".town-notices") && /display: none/.test(r.body)).map((r) => r.selector);
    expect(hides).toContain(".town-full:not(.has-moved) .town-notices");
    expect(hides).toContain(".town-full.is-speaking .town-notices");
    expect(hides).toContain(".town-full.is-docked.is-speaking .town-notices");
    // The first of them on every screen: no media query round it.
    expect(css).toMatch(/\n\.town-full:not\(\.has-moved\) \.town-notices \{ display: none; \}/);
  });

  it("loads both files of the town's own letters, the second only when a name needs it, and asks for them in that order", () => {
    const files = readdirSync(join(__dirname, "..", "app/town/fonts")).filter((f) => f.endsWith(".woff2")).sort();
    expect(files).toEqual(["pixelify-sans-latin-ext-wght-normal.woff2", "pixelify-sans-latin-wght-normal.woff2"]);
    const layout = read("app/town/[slug]/layout.tsx");
    const loaded = [...layout.matchAll(/localFont\(\{([^}]*)\}\)/g)].map(([, options]) => ({
      file: options.match(/src: "\.\.\/fonts\/([^"]+)"/)?.[1] ?? "",
      variable: options.match(/variable: "([^"]+)"/)?.[1] ?? "",
      ahead: !/preload: false/.test(options),
    }));
    expect(loaded.map((f) => f.file).sort()).toEqual(files);
    const [ext, latin] = [...loaded].sort((a, b) => a.file.localeCompare(b.file));
    // Fetched with the page, and only for a letter the first one lacks.
    expect([latin.ahead, ext.ahead]).toEqual([true, false]);
    // Both names are on the element the street is drawn in, and the stylesheet asks for the first, then the second, then the site's.
    expect(layout.match(/\.variable\}/g)).toHaveLength(2);
    const family = read("app/ux/town.css").match(/--town-font:([^;]+);/)?.[1] ?? "";
    const order = [`var(${latin.variable},`, `var(${ext.variable},`, "var(--font-body)"].map((name) => family.indexOf(name));
    expect(order.every((at) => at >= 0), family).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it("sets the town's pixel letters without kerning, and moved onto the screen's own pixels, wherever it uses them", () => {
    const css = read("app/ux/town.css");
    const lettered = rulesOf(css).filter((r) => /font-family:\s*var\(--town-font\)/.test(r.body));
    expect(lettered).toHaveLength(1);
    for (const r of lettered) {
      expect(r.body, r.selector).toContain("font-kerning: none;");
      expect(r.body, r.selector).toContain("letter-spacing: 0.047em;");
      for (const kind of [".town-where", ".town .town-act", ".town-met-words strong", ".town-sign", ".town-marker", ".town-name", ".town-bubble"]) expect(r.selector).toContain(kind);
    }
    expect(css).toContain("--town-nudge: calc(0.28 * var(--town-letter));");
    // Each kind of words is moved by it: seven uses, one a kind (a sign's letters have a size of their own).
    expect(css.match(/var\(--town-nudge\)/g)?.length).toBeGreaterThanOrEqual(9);
    expect(css).toContain("left: calc(0.28 * var(--town-sign-letter, var(--town-art)));");
  });

  it("gives the map's box what a phone's controls cover of it, and reads that off the box where the stylesheet put it", () => {
    const css = read("app/ux/town.css");
    const box = rulesOf(css).find((r) => r.selector === ".town-world")?.body ?? "";
    expect(box).toContain("box-sizing: content-box;");
    expect(box).toContain("margin-left: var(--town-room-west);");
    expect(box).toContain("padding-bottom: var(--town-inset-bottom);");
    const script = read("app/town/TownStreet.tsx");
    expect(script).toContain("box?.marginLeft");
    expect(script).toContain("box?.paddingBottom");
    // Only where there is a pad to stand clear of: under you on a touch screen held upright, beside you with it on its side.
    expect(rulesOf(css).filter((r) => r.selector === ".town" && /--town-(room-west|inset-bottom): calc/.test(r.body))).toHaveLength(2);
    expect(css).toMatch(/@media \(pointer: coarse\) and \(min-height: 500px\) \{\n  \.town \{ --town-inset-bottom: /);
    expect(css).toMatch(/@media \(pointer: coarse\) and \(max-height: 499px\) \{\n  \.town \{ --town-room-west: /);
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
