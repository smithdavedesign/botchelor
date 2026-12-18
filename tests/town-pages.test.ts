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
import { CATALOGS } from "@/lib/i18n/catalogs";
import type { T } from "@/lib/i18n/translate";
import { CRISIS_LINKS } from "@/lib/rules";
import { clearSharedCache } from "@/lib/shared-cache";
import { NEIGHBOURHOODS } from "@/lib/social/world";
import { ENDING_WORDS } from "@/lib/tabloid";
import { TOWN_FIRST_SLUG, TOWN_LOCALS, TOWN_SLUGS, townAfterHoursOn, townHomeOn, townOn } from "@/lib/town-map";
import { signOf } from "@/lib/town-now";
import { TOWN_SIGNS, signWidth } from "@/lib/town-signs";
import { TILE, letterScale, viewScale } from "@/lib/town-walk";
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
/** What a rule's body sets a property to, or "" where it sets none. */
const valueOf = (body: string, prop: string): string => body.match(new RegExp(`(?:^|[;\\s])${prop}: ([^;]+);`))?.[1] ?? "";
/** The media query a piece of the town's stylesheet stands in, or "" for none (each of its blocks ends on a line of its own). */
const mediaOf = (css: string, piece: string): string => {
  const at = css.indexOf(piece);
  const open = css.lastIndexOf("@media ", at);
  return at >= 0 && open >= 0 && css.indexOf("\n}", open) > at ? css.slice(open + "@media ".length, css.indexOf(" {", open)) : "";
};
/**
 * How much a selector weighs where two rules set the same thing (CSS Selectors 4), as one number: ids, then classes,
 * attributes and pseudo-classes, then elements. :is() and :not() weigh what their heaviest argument does, :where()
 * nothing. Enough for the town's selectors and the site's buttons, where no list of arguments holds another.
 */
const specificity = (selector: string): number => {
  const inner = selector.match(/:(is|not|where)\(([^()]*)\)/);
  if (inner) return (inner[1] === "where" ? 0 : Math.max(...inner[2].split(",").map(specificity))) + specificity(selector.replace(inner[0], ""));
  const count = (pattern: RegExp) => selector.match(pattern)?.length ?? 0;
  return count(/#[\w-]+/g) * 1e6 + count(/\.[\w-]+|\[[^\]]*\]|(?<!:):[\w-]+/g) * 1e3 + count(/(?:^|[\s>+~])[a-z][\w-]*|::[\w-]+/g);
};
/**
 * A length of the stylesheet worked out for one window, in CSS pixels: a var() is its value in `vars` (worked out in
 * turn) or else its fallback, a percentage is of `width` (the frame's, which is the window's), a rem is `rem` pixels.
 */
const lengthOf = (value: string, vars: Record<string, string>, width: number, rem: number): number => {
  const sum = value
    .replace(/var\((--[\w-]+)(?:, ([^()]+))?\)/g, (_, name: string, fallback?: string) => `(${lengthOf(vars[name] ?? fallback ?? "NaN", vars, width, rem)})`)
    .replace(/(\d*\.?\d+)(px|rem|%)/g, (_, n: string, unit: string) => String(Number(n) * (unit === "rem" ? rem : unit === "%" ? width / 100 : 1)))
    .replace(/\b(min|max)\(/g, "Math.$1(")
    .replace(/\bcalc\(/g, "(");
  return new Function(`return ${sum};`)() as number;
};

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
    // Only while the script says it is open there, with room beside it: opened by hand beside a panel in a window under
    // 1200px, the card in the corner lay over the action button and the card of who you met. It hangs under the bar there.
    expect(corner).toMatch(/\.has-story-low \.town-quest \{[^}]*position: fixed;[^}]*bottom: /);
    expect(corner).not.toMatch(/\n\s*\.town-quest \{/);
    // What else stands along the map's foot is told how much the card takes, by the class the script sets while it is open there.
    expect(corner).toMatch(/\.has-story-low \{ --town-story: [^;]+; --town-story-mid: [^;]+; \}/);
    expect(read("app/town/TownStreet.tsx")).toContain('${storyLow ? " has-story-low" : ""}');
    // Nobody has taken a step in a page as it is sent: the story is shut on any screen, and no rule opens it but the script.
    expect(await render(street("neon-mile", { t: "evening" }))).toContain('data-story="closed"');
    expect(css).toContain('.town-full[data-story="closed"] .town-quest { display: none; }');
    expect(css).not.toContain('data-story="auto"');
    // In a window too short for both (a phone on its side) the story, opened by hand, lies over the first-run hint: the
    // hint waits for it, as the notices do. Its last line stuck out from under the card.
    const short = css.slice(css.indexOf('@media (height < 500px) {\n  .town-full[data-story="open"] .town-notices'));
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
    // One call a line; its options hold braces of their own (a declaration for the @font-face).
    const loaded = [...layout.matchAll(/localFont\((\{.*\})\);$/gm)].map(([, options]) => ({
      file: options.match(/src: "\.\.\/fonts\/([^"]+)"/)?.[1] ?? "",
      variable: options.match(/variable: "([^"]+)"/)?.[1] ?? "",
      ahead: !/preload: false/.test(options),
      range: options.match(/prop: "unicode-range", value: "([^"]+)"/)?.[1] ?? "",
    }));
    expect(loaded.map((f) => f.file).sort()).toEqual(files);
    const [ext, latin] = [...loaded].sort((a, b) => a.file.localeCompare(b.file));
    // Fetched with the page, and only for a letter the first one lacks.
    expect([latin.ahead, ext.ahead]).toEqual([true, false]);
    // And only for one the second has. Without a range of its own it stood for every letter, so a Japanese or Korean
    // name, an emoji or an arrow, which neither file has, had the browser fetch it to find that out.
    expect(latin.range).toBe("");
    const spans = ext.range.split(", ").map((span) => span.replace("U+", "").split("-").map((hex) => parseInt(hex, 16)));
    const has = (c: string) => spans.some(([from, to = from]) => c.codePointAt(0)! >= from && c.codePointAt(0)! <= to);
    for (const c of "ŁłŞşČčĞğŐőȚțŴẞẀˇ˝₤†") expect(has(c), c).toBe(true);
    for (const c of ["カ", "新", "가", "→", "😀"]) expect(has(c), c).toBe(false);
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
    expect(css).toMatch(/@media \(pointer: coarse\) and \(height < 500px\) \{\n  \.town \{ --town-room-west: /);
  });

  // The action button stands in the middle of the map's foot, as wide as its words up to a cap: the cap is the
  // stylesheet's own sum, worked out here for windows people have, and laid out as a browser lays it out (a max-width
  // under nothing is nothing, and a button is never narrower than its own padding). At a door with a long name it ran
  // under today's story in its corner ("Go into A silent disco on the wrong channels" from 298px, the card to 364px, at
  // 1024 wide), under a panel beside the map, past the window's edge where the browser writes larger, and on a tablet over
  // the pad. With the browser's text larger and the chat beside the map, the middle both it and the card of who you met
  // stand on lay past the map, under the chat, and the button there was its padding alone.
  it("keeps the action button and the card of who you met on the map's foot, clear of today's story, a panel and the pad, with room for the longest word, at text sizes up to 24px", () => {
    const css = read("app/ux/town.css");
    const rules = rulesOf(css);
    const body = (selector: string, has: string) => rules.find((r) => r.selector === selector && r.body.includes(has))?.body ?? "";
    const story = body(".has-story-low", "--town-story:");
    const vars = (panel: number, low: boolean, letter: number): Record<string, string> => ({
      "--space-3": read("app/globals.css").match(/--space-3: ([^;]+);/)?.[1] ?? "NaN",
      "--town-letter": `${letter}px`,
      "--town-nudge": valueOf(body(".town", "--town-nudge:"), "--town-nudge"),
      "--town-inset-right": `${panel}px`,
      "--town-story": low ? valueOf(story, "--town-story") : "0px",
      "--town-story-mid": low ? valueOf(story, "--town-story-mid") : "0px",
      "--town-mid": valueOf(body(".town-frame", "--town-mid:"), "--town-mid"),
    });
    // The widest word the button says, in the font's own pixels (lib/town-signs.ts): "Go into" a place as its sign or its
    // name has it, "Talk to" or "Listen to" a local, "Read the paper", in every language. A line breaks at a space and
    // beside a Japanese or Korean letter. German "Schwanenboote", 95 of them.
    const words = new Set<string>();
    for (const [lang, say] of [["en", (s: string) => s] as const, ...Object.entries(CATALOGS).map(([l, c]) => [l, (s: string) => c.client[s] ?? s] as const)]) {
      const places = [...Object.keys(TOWN_SIGNS).filter((id) => id !== "newsstand").map((id) => (lang === "en" ? signOf(id) : say(TOWN_SIGNS[id]))), say("The house"), say("The villa")];
      const labels = [...places.map((place) => say("Go into {place}").replace("{place}", place)), say("Read the paper"), ...TOWN_LOCALS.flatMap(({ name }) => [say("Talk to {name}"), say("Listen to {name}")].map((s) => s.replace("{name}", name)))];
      for (const label of labels) for (const word of [...label].map((c) => (c > "⺀" ? ` ${c} ` : c)).join("").split(" ")) words.add(word);
    }
    const longest = Math.max(...[...words].map(signWidth));
    expect(longest).toBeGreaterThanOrEqual(signWidth("Schwanenboote"));
    /** The four sides of a padding: its parts, split where no bracket is open. */
    const sides = (value: string): string[] => {
      const parts = [""];
      let open = 0;
      for (const c of value) {
        open += c === "(" ? 1 : c === ")" ? -1 : 0;
        if (c === " " && open === 0) parts.push("");
        else parts[parts.length - 1] += c;
      }
      return parts;
    };
    // With a mouse, in the middle: [the window's width, the panel beside the map, today's story open in its corner, the
    // browser's text size (16px unless its settings say larger: 20 and 24 are Chrome's "Large" and "Very large")].
    const middle = body(".town .town-act", "--town-at: translateX(-50%);");
    const met = body(".town-met", "transform: translateX(-50%);");
    const [, padRight, , padLeft] = sides(valueOf(middle, "padding"));
    for (const [width, panel, low, rem] of [[900, 0, true, 16], [1024, 0, true, 16], [1280, 0, true, 16], [1280, 400, true, 16], [1440, 400, true, 16], [900, 0, true, 24], [1000, 0, true, 24], [1200, 400, true, 20], [1240, 400, true, 20], [1200, 400, true, 24], [1240, 400, true, 24], [1440, 0, false, 16], [1000, 400, false, 16], [1440, 0, false, 24]] as const) {
      const letter = letterScale(viewScale(width, 700, 1), 1);
      const at = (value: string) => lengthOf(value, vars(panel, low, letter), width, rem);
      const mid = at("var(--town-mid)");
      const most = Math.max(at(`calc(${padLeft} + ${padRight})`), at(valueOf(middle, "max-width")));
      const card = Math.max(0, at(valueOf(met, "max-width")));
      const where = `${width} wide, a panel of ${panel}, the story ${low ? "open" : "shut"}, text ${rem}px`;
      // Where the widest card fits beside the story, the middle is where it always was: the map's own, or the story's reserve.
      if (width - panel >= at("calc(var(--town-story) + 3 * var(--space-3) + 25rem)")) expect(mid, where).toBe(at("max(calc((100% - var(--town-inset-right)) / 2), var(--town-story-mid))"));
      for (const [what, wide] of [["the button", most], ["the card", card]] as const) {
        expect(mid - wide / 2, `${what}, ${where}`).toBeGreaterThanOrEqual(at("calc(var(--town-story) + var(--space-3))"));
        expect(mid + wide / 2, `${what}, ${where}`).toBeLessThanOrEqual(at("calc(100% - var(--town-inset-right) - var(--space-3))"));
      }
      // A word longer than a line starts where the line does, after the padding on the left: the longest stays on the button.
      expect(most - at(padLeft), where).toBeGreaterThanOrEqual(longest * letter);
    }
    // On a touch screen, in the right-hand corner: the pad is in the left one, three rows and columns of 48px. [the
    // window's width, its height, the screen's pixels to a CSS one, the panel beside the map]
    const corner = body(".town .town-act", "--town-at: none;");
    for (const [width, height, dpr, panel] of [[320, 640, 2, 0], [360, 740, 2, 0], [390, 844, 3, 0], [844, 390, 3, 0], [1024, 1366, 2, 400], [1080, 810, 2, 400], [1366, 1024, 2, 400]] as const) {
      const letter = letterScale(viewScale(width, height, dpr), dpr);
      const at = (value: string) => lengthOf(value.replace(/env\([^)]*\)/g, "0px"), vars(panel, false, letter), width, 16);
      const most = Math.max(at(`calc(${padLeft} + ${padRight})`), at(valueOf(corner, "max-width")));
      const left = width - at(valueOf(corner, "right")) - most;
      expect(left, `${width} wide, a panel of ${panel}`).toBeGreaterThanOrEqual(at("calc(var(--space-3) + 144px + var(--space-3))"));
      // Not in the narrowest corner: 140px there, and "Schwanenboote" runs on past the button (the pad is the harder edge).
      if (width >= 360) expect(most - at(padLeft), `${width} wide, a panel of ${panel}`).toBeGreaterThanOrEqual(longest * letter);
    }
  });

  // The site's button lifts and glows under the pointer (app/globals.css). The town's reset takes that off its buttons
  // that stand on the map; with the pad among them it took the pad's own frame and the gap between its buttons too, and
  // the action button's frame lost to the site's glow while the pointer was on it.
  it("keeps the frames of the pad and of the action button, under the pointer and pressed too", () => {
    const rules = rulesOf(read("app/ux/town.css"));
    const lift = Math.max(...rulesOf(read("app/globals.css")).flatMap((r) => r.selector.split(/,(?![^(]*\))/).map((s) => s.trim())).filter((s) => s.startsWith("button:hover")).map(specificity));
    expect(lift).toBe(specificity("button:hover:not(:disabled)"));
    const resets = rules.filter((r) => r.selector.startsWith(":is("));
    expect(resets.length).toBeGreaterThan(0);
    for (const r of resets) expect(r.selector).not.toContain(".town-pad button");
    const rule = (selector: string) => rules.findIndex((r) => r.selector === selector);
    const pad = rules[rule(".town-pad button")].body;
    expect(pad).toContain("box-shadow: var(--town-bevel), var(--town-line);");
    expect(pad).toContain("transition: none;");
    // A letter's pixel of ground round each of its 48px buttons, and still 44px to press where a letter's pixel is
    // larger: 1.33px on a phone, 2.5px on a tablet 1024px across at two device pixels to one.
    for (const letter of [4 / 3, 1.5, 2, 2.5, 7 / 3]) expect(48 - 2 * lengthOf(valueOf(pad, "margin"), { "--town-letter": `${letter}px` }, 390, 16), `a letter of ${letter}px`).toBeGreaterThanOrEqual(44);
    expect(lengthOf(valueOf(pad, "margin"), { "--town-letter": "1.5px" }, 390, 16)).toBe(1.5);
    // Under the pointer it keeps its place and its frame; pressed (a later rule, as heavy) it lights up without its bevel.
    const [over, down] = [rule(".town-pad button:is(:hover, :active):not(:disabled)"), rule(".town-pad button:active:not(:disabled)")];
    expect(rules[over]?.body).toContain("transform: none;");
    expect(rules[over]?.body).toContain("box-shadow: var(--town-bevel), var(--town-line);");
    expect(specificity(rules[over]?.selector ?? "")).toBeGreaterThan(lift);
    expect(down).toBeGreaterThan(over);
    expect(specificity(rules[down]?.selector ?? "")).toBe(specificity(rules[over]?.selector ?? ""));
    expect(rules[down]?.body).toContain("box-shadow: var(--town-line);");
    // The action button names its frame once and wears it under the pointer too; pressed, a later rule, it sinks.
    const act = rules[rule(".town .town-act")].body;
    expect(valueOf(act, "--town-act-frame")).toMatch(/^inset /);
    expect(act).toContain("box-shadow: var(--town-act-frame);");
    const hover = rule(".town .town-act:hover:not(:disabled)");
    expect(rules[hover]?.body).toContain("box-shadow: var(--town-act-frame);");
    expect(specificity(rules[hover]?.selector ?? "")).toBeGreaterThan(lift);
    expect(rule(".town .town-act:active:not(:disabled)")).toBeGreaterThan(hover);
  });

  // The reset above weighs as much as the ring, and came later: the figure you chose lost its ring while the pointer was
  // on it, and on a touch screen, where what was tapped stays hovered, from the moment it was chosen.
  it("keeps the ring round the figure you chose while the pointer is on it", () => {
    const rules = rulesOf(read("app/ux/town.css"));
    const reset = rules.findIndex((r) => r.selector.startsWith(":is(") && r.selector.includes(".town-look") && r.selector.includes(":hover") && r.body.includes("box-shadow: none;"));
    const ring = rules.findIndex((r) => r.selector.split(/,(?![^(]*\))/).some((s) => s.trim() === ".town-look.is-on:is(:hover, :active):not(:disabled)"));
    expect(reset).toBeGreaterThanOrEqual(0);
    expect(ring).toBeGreaterThan(reset);
    expect(specificity(".town-look.is-on:is(:hover, :active):not(:disabled)")).toBeGreaterThanOrEqual(specificity(rules[reset].selector));
    expect(rules[ring].body).toContain("box-shadow: 0 0 0 2px var(--accent);");
    expect(read("app/town/TownLooks.tsx")).toContain('className={`town-look${on ? " is-on" : ""}`}');
  });

  // The font sets most letters a hair wider than a whole number of its pixels (7.001), and "-" 4.2 where the table of
  // widths says 4 (lib/town-signs.ts): a name fitted to its board from end to end could come out a hair too wide for it
  // ("Presse" by 2/64px at 2.75 device pixels to a CSS one, by Chromium's rounding), and the page cut it short with a
  // dot-dot-dot. The ends of a line of these letters are blank for more than half a pixel (the space before a letter's
  // strokes, the gap after the last), so the words may run that far past each end of the board; a name really too long
  // is still cut.
  it("lets a sign's words run half a pixel of their letters past each end of the board before they are cut", () => {
    const rules = rulesOf(read("app/ux/town.css"));
    const words = rules.find((r) => r.selector === ".town-sign.is-board > span")?.body ?? "";
    expect(words).toContain("margin-inline: calc(-0.5 * var(--town-sign-letter, var(--town-art)));");
    expect(words).toContain("text-overflow: ellipsis;");
    expect(rules.find((r) => r.selector === ".has-scene .town-sign.is-board")?.body).toContain("justify-content: center;");
  });

  // A phone on its side has its words beside the bar and a corner for the hint; a window as short held upright (a small
  // phone with its display zoomed, a split screen) is narrow, and those lengths put the words under the bar's buttons,
  // the hint over the pad and the card of who you met at 64px. The script asks the same query where it makes room for
  // the words (SIDEWAYS), so the two agree at any size.
  it("keeps what only a phone on its side needs to the query the script asks, and gives a short upright window the pad's corner", () => {
    const sideways = read("app/town/TownStreet.tsx").match(/const SIDEWAYS = "([^"]+)";/)?.[1];
    expect(sideways).toBeTruthy();
    const css = read("app/ux/town.css");
    expect(css).toContain(`\n@media ${sideways} {\n`);
    expect(mediaOf(css, ".town-bubble { left: calc(11rem")).toBe(sideways);
    expect(mediaOf(css, ".town-met { max-width: min(20rem, calc(50% - 6rem)); }")).toBe(sideways);
    expect(mediaOf(css, ".town-tips { left: auto; max-width: 17rem;")).toBe(`(pointer: coarse) and ${sideways}`);
    // Clear of a notch, as the bar is.
    const bubble = rulesOf(css).find((r) => r.selector === ".town-bubble" && r.body.includes("11rem"))?.body ?? "";
    expect(valueOf(bubble, "left")).toContain("env(safe-area-inset-left, 0px)");
    expect(valueOf(bubble, "right")).toContain("env(safe-area-inset-right, 0px)");
    // Held upright under 500px high, the hint takes the corner beside the pad, as on any small phone.
    expect(mediaOf(css, ".town-tips { left: calc(144px").split(", ")).toContain("(pointer: coarse) and (width < 560px) and (height < 500px)");
  });

  // A window's size is often a fraction (a phone at 2.75 device pixels to a CSS one, a browser zoomed to 110%): between
  // (max-height: 499px) and (min-height: 500px) a window 499.5px high had neither, and a touch screen no room kept for
  // its pad. An upper bound is written as the exact opposite of the lower one beside it.
  it("leaves no size between two of its media queries", () => {
    const queries = [...read("app/ux/town.css").matchAll(/^@media ([^{]+) \{$/gm)].map(([, query]) => query);
    expect(queries.length).toBeGreaterThan(20);
    expect(queries.filter((query) => /max-(width|height)/.test(query))).toEqual([]);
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

describe("a street's page, as its script tells it (app/town/TownStreet.tsx)", () => {
  // What the script does once it runs in a browser (its effects, its handlers) runs in no test of this file, which draws
  // the page on the server; the browser suite looks at it whole (scripts/e2e-town.mjs). Some of these read the script, so
  // that a fix taken out of it fails here too, and at once.
  /** The page's script without its comments, whose words would pass for its code. */
  const code = () =>
    read("app/town/TownStreet.tsx")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "");
  /** A piece of it: from `start`, which ends on an opening bracket, to the bracket that closes that one. */
  const piece = (start: string): string => {
    const src = code();
    const at = src.indexOf(start);
    expect(at, `the script has ${start}`).toBeGreaterThanOrEqual(0);
    let depth = 0;
    for (let i = at + start.length - 1; i < src.length; i++) {
      if ("([{".includes(src[i])) depth++;
      else if (")]}".includes(src[i]) && --depth === 0) return src.slice(at, i + 1);
    }
    throw new Error(`${start} never closes`);
  };
  /** An element as the script writes it, from its opening tag (`open`, the start of it) to the tag that closes it. */
  const element = (open: string): string => {
    const src = code();
    const at = src.indexOf(open);
    expect(at, `the script has ${open}`).toBeGreaterThanOrEqual(0);
    const name = open.match(/^<(\w+)/)?.[1];
    const tags = new RegExp(`<${name}[\\s>]|</${name}>`, "g");
    tags.lastIndex = at;
    let depth = 0;
    for (let tag = tags.exec(src); tag; tag = tags.exec(src)) {
      depth += tag[0].startsWith("</") ? -1 : 1;
      if (depth === 0) return src.slice(at, tag.index + tag[0].length);
    }
    throw new Error(`${open} never closes`);
  };
  /** What an element holds between braces at its own level: the script's expressions in it, each without its braces. */
  const said = (jsx: string): string[] => {
    const parts: string[] = [];
    let depth = 0;
    let from = 0;
    for (let i = jsx.indexOf(">") + 1; i < jsx.length; i++) {
      if (jsx[i] === "{" && depth++ === 0) from = i + 1;
      else if (jsx[i] === "}" && --depth === 0) parts.push(jsx.slice(from, i).trim());
    }
    return parts;
  };

  it("has a line of its own for the day's notices, in the page from the start and empty until the first step", async () => {
    const html = await render(street("neon-mile", { t: "evening" }));
    // The notices' own box is out of the page until the first step and again whenever somebody speaks (app/ux/town.css):
    // nothing in it was ever said, and a status on it would be said again each time it came back.
    expect(html.match(/<p class="sr-only" role="status">([^<]*)<\/p>/)?.[1]).toBe("");
    expect(html).not.toMatch(/class="town-notices"[^>]*role=/);
  });

  it("says what somebody says as what describes them: the greeter's button names the words over its head", async () => {
    const html = await render(street("neon-mile", { t: "evening" }));
    // The button's label is its whole name: the words inside it were never read.
    const [, button, words] = html.match(/<button([^>]*)><span class="town-says"><span class="town-bubble" id="([^"]+)">/) ?? [];
    expect(words).toBeTruthy();
    expect(button).toContain('class="town-figure');
    expect(button).toContain(`aria-describedby="${words}"`);
    // One speaker at a time.
    expect(html.match(/<button[^>]*class="town-figure[^>]*aria-describedby=/g)).toHaveLength(1);
  });

  it("lets what is said rise beside the bar by the query the stylesheet asks, never by a height it rounded", () => {
    const script = read("app/town/TownStreet.tsx");
    expect(script).toMatch(/const SIDEWAYS = "[^"]+";/);
    expect(script).toContain("window.matchMedia(SIDEWAYS)");
    expect(script).toContain("sideways.matches ? bar.top : bar.bottom");
    expect(script).not.toMatch(/clientHeight[^;\n]*< ?500/);
  });

  // The loop makes room for what somebody says only when they stand in sight, and never stands you under what stands
  // across the foot of the map (app/town/TownGame.ts, tests/town-game.test.ts), each only as far as the page tells it.
  // Told no x, it made room for a greeter rows up the street; told no floor, it stood you under the first-run hint, the
  // card of who you met, or their figure standing up out of it, whose head is about a hundred pixels above the card's box.
  it("tells the loop where the speaker stands, and the top of whatever stands across the map's foot where you stand", () => {
    const atFoot = code().match(/const AT_FOOT = "([^"]+)";/)?.[1].split(", ") ?? [];
    expect(atFoot).toEqual(expect.arrayContaining([".town-tips", ".town-hint", ".town-met-card", ".town-met-figure", ".town-act", ".town-pad button"]));
    // Each by a class the page really gives it.
    for (const selector of atFoot) expect(code(), selector).toMatch(new RegExp(`className="(?:[\\w-]+ )*${selector.split(" ")[0].slice(1)}"`));
    const tell = piece("const tell = () => {");
    // Each as it is laid out now, measured up from the foot of what the pad leaves, in the middle of what a panel leaves.
    expect(tell).toContain("querySelectorAll<HTMLElement>(AT_FOOT)");
    expect(tell).toMatch(/const foot = [^;]+ - pastOf\(world\)\.foot;/);
    expect(tell).toMatch(/const middle = [^;]+ - inset\) \/ 2;/);
    expect(tell).toContain("floorUnder(boxes, middle, HALF_YOU * k, foot, UNDER_FEET * k)");
    expect(tell).toMatch(/speechNow\.current = \{ x: speakerX, y: speakerY, above: [^}]+, floor \};\s*game\.current\?\.setSpeech\(speechNow\.current\);/);
    // And again whenever any of it comes, goes or changes size: the hint goes at the first step, the card and the button
    // come as you reach somebody or a doorstep, a panel opens beside the map.
    expect(code()).toContain("querySelectorAll<HTMLElement>(AT_FOOT) ?? []) sized?.observe(over);");
    const again = code().match(/\}, \[(speaker, [^\]]+)\]\);/)?.[1].split(", ") ?? [];
    expect(again).toEqual(expect.arrayContaining(["speakerX", "speakerY", "moved", "met", "canAct", "inset", "past", "k"]));
  });

  // Told only after it was made, the loop opened as if a phone's pad took no room, and the map slid 13 to 84px to its
  // place over the first half second of every visit on a phone (tests/town-game.test.ts has the loop's half).
  it("makes the loop knowing what lies over the map's edges, read off the map's box as it is made", () => {
    const made = piece("createGame({");
    const [, lies] = made.match(/insets: \{ right: [^,]+, bottom: (\w+)\.foot \}/) ?? [];
    expect(lies, "the strip the pad covers at the map's foot").toBeTruthy();
    expect(made).toContain(`west: ${lies}.west,`);
    // Read off the box there and then: the page's own measure of it is still a render away.
    expect(code()).toContain(`const ${lies} = pastOf(ground.current);`);
  });

  // A screen reader heard none of the day's notices: they are out of the page until the first step and again whenever
  // somebody speaks (app/ux/town.css), and nothing said them as they came. The line that says them is always there.
  it("says the day's notices once you have taken a step, in the notices' own words, and leaves them said", () => {
    const line = element('<p className="sr-only" role="status">');
    const notices = element('<div className="town-notices"');
    // Not in the notices' box, which has no voice of its own: it would speak again each time it came back.
    expect(notices.slice(0, notices.indexOf(">") + 1)).toBe('<div className="town-notices">');
    expect(code().indexOf(line)).toBeGreaterThan(code().indexOf(notices) + notices.length - 1);
    // The ceremony's words and the event's name and line, as the notices have them.
    const ceremony = notices.match(/t\("Rose ceremony tonight\.[^"]*"\)/)?.[0];
    expect(ceremony).toBeTruthy();
    expect(notices).toMatch(/view\.event\.name[\s\S]*view\.event\.line/);
    const parts = said(line);
    expect(parts.some((part) => part.includes(ceremony!))).toBe(true);
    expect(parts.some((part) => /view\.event\.name[\s\S]*view\.event\.line/.test(part))).toBe(true);
    // Only from your first step, while whoever greets you has the screen before it; and kept as said when one is closed
    // by hand, which would otherwise have the other said again.
    for (const part of parts) expect(part).toMatch(/^moved && /);
    expect(line).not.toMatch(/\b(closed|showCeremony|showEvent)\b/);
  });

  // The figure's button is named by its label, so what they say over their head is never read with it (the greeter's
  // button has it as its description, above); walking up to them, the card of who they are says it, as it says who.
  it("says what they say in the card of who you have walked up to", () => {
    const card = element('<div className="town-met-card"');
    expect(element('<div className="town-met" role="status">')).toContain(card);
    expect(said(card)).toContain('reachFigure.bubble && <span className="sr-only">{reachFigure.bubble}</span>');
  });

  // With a thumb on one of the pad's buttons and a finger on another, lifting either stopped you: every press set the one
  // direction and every lift cleared it. Who holds what is lib/town-walk.ts's (tests/town-walk.test.ts); here, that the
  // buttons go through it, by each finger's own id.
  it("walks where the newest finger still on the pad points, each press and lift told by the finger's own id", () => {
    const pad = piece("const pad = (dx: number, dy: number) => ({");
    // A press adds its finger. The first finger down (the browser's primary pointer) finds nobody else on the pad.
    expect(pad).toMatch(/onPointerDown: [\s\S]*padTo\(padPress\(e\.isPrimary \? \[\] : padHeld\.current, \{ id: e\.pointerId, dx, dy \}\)\)/);
    // Lifted, slid off or cancelled, a finger takes out only what it held.
    const [, lift] = code().match(/const (\w+) = \(e: PointerEvent<HTMLButtonElement>\) => padTo\(padLift\(padHeld\.current, e\.pointerId\)\);/) ?? [];
    expect(lift).toBeTruthy();
    for (const end of ["onPointerUp", "onPointerLeave", "onPointerCancel"]) expect(pad).toContain(`${end}: ${lift},`);
    // The pad points where the newest finger still down does: nothing stops you outright.
    expect(piece("const padTo = (held: readonly PadHold[]) => {")).toMatch(/= padPoints\(held\);\s*game\.current\?\.setPad\(dx, dy\);/);
    expect(code()).not.toMatch(/setPad\(0, 0\)/);
    expect(code().match(/<button type="button" className="town-pad-(up|left|right|down)" aria-label=\{t\("Walk \1"\)\} \{\.\.\.pad\(-?[01], -?[01]\)\} \/>/g)).toHaveLength(4);
  });
});
