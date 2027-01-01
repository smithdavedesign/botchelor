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
import { translator, type T } from "@/lib/i18n/translate";
import { CRISIS_LINKS } from "@/lib/rules";
import { clearSharedCache } from "@/lib/shared-cache";
import { NEIGHBOURHOODS } from "@/lib/social/world";
import { ENDING_WORDS } from "@/lib/tabloid";
import { HOUSE_SPOT, TOWN_FIRST_SLUG, TOWN_LOCALS, TOWN_SLUGS, VILLA_SPOT, townAfterHoursOn, townHomeOn, townOn } from "@/lib/town-map";
import { TOWN_PHASES, townPhase } from "@/lib/town-shared";
import { TOWN_SIGNS, doorLabel, signWidth } from "@/lib/town-signs";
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

  it("is sent who is out at each of the four times of day for every street, with the server's own hour showing until the page knows the visitor's", async () => {
    const html = await render(TownPage());
    const css = read("app/ux/town.css");

    for (const hour of TOWN_PHASES) {
      // One list (or the line that says it is quiet) for each street.
      expect(html.split(`class="town-hour" data-hour-of="${hour}"`).length - 1).toBe(NEIGHBOURHOODS.length);
      // The stylesheet shows the list for the hour the page names, and no other.
      expect(css).toContain(`.town-streets[data-hour="${hour}"] .town-hour[data-hour-of="${hour}"]`);
    }

    expect(html).toContain(`class="town-streets" data-hour="${townPhase(new Date().getUTCHours())}"`);
    expect(css).toContain(".town-hour { display: none; }");
    // Which one shows is the visitor's own clock's, as on a street: the page's script says so once it is up.
    expect(read("app/town/TownHour.tsx")).toContain("setHour(townPhase(new Date().getHours()))");
  });

  it("a street's open is logged with the time of day the visitor sees it at: their own clock's, or the one the address pins", () => {
    const street = read("app/town/TownStreet.tsx");

    expect(street).toContain('queueEvent("town_open", { street: slug, phase: pinned ? initial.phase : local });');
    expect(street).not.toContain('queueEvent("town_open", { street: slug, phase: initial.phase })');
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
    // Walking as one of your own who lives or works in town put a second of her at her place, to walk up to. Everything
    // the page draws from is the town without her (app/town/TownStreet.tsx withoutYou, tested in tests/town.test.ts).
    expect(script).toContain("const view = useMemo(() => withoutYou(laidOut, walkingAs), [laidOut, walkingAs]);");
    expect(script.match(/\bsetLaidOut\(/g)).toHaveLength(1);
    expect(script).not.toMatch(/\binitial\.figures\b|\blaidOut\.figures\b/);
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
    /** The body of the rule that sets `has` for `selector`, alone or one of a list. */
    const body = (selector: string, has: string) => rules.find((r) => r.selector.split(/,(?![^(]*\))/).some((s) => s.trim() === selector) && r.body.includes(has))?.body ?? "";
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

    // The widest word the button says, in the font's own pixels (lib/town-signs.ts): "Go into" or "Go onto" a place as
    // its sign has it, "Talk to" or "Listen to" a local, "Read the paper", in every language. A line breaks at a space and
    // beside a Japanese or Korean letter. German "Schwanenboote", 95 of them. (A venue's own name under the sign's words
    // is in the site's letters, smaller.)
    const words = new Set<string>();

    for (const [, say] of [["en", (s: string) => s] as const, ...Object.entries(CATALOGS).map(([l, c]) => [l, (s: string) => c.client[s] ?? s] as const)]) {
      const places = [...Object.keys(TOWN_SIGNS).filter((id) => id !== "newsstand").map((id) => say(TOWN_SIGNS[id])), say("The house"), say("The villa")];
      const labels = [...places.flatMap((place) => [say("Go into {place}"), say("Go onto {place}")].map((s) => s.replace("{place}", place))), say("Read the paper"), ...TOWN_LOCALS.flatMap(({ name }) => [say("Talk to {name}"), say("Listen to {name}")].map((s) => s.replace("{name}", name)))];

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

    // The card and the button are one box (.town-meet), the card over the button: placed by the box, never by
    // themselves, so neither lies over the other (a button of three lines once painted over the card's foot).
    const act = body(".town .town-act", "--town-act-frame:");
    expect(valueOf(act, "max-width")).toBe("100%");
    // Its words in the middle of its height, as a button's are: a grid's rows start at its top, and "Talk to Wally" sat
    // high on a phone with the empty half of the button under it.
    expect(valueOf(act, "display")).toBe("grid");
    expect(valueOf(act, "align-content")).toBe("center");

    for (const r of rules.filter((r) => r.selector === ".town-met" || r.selector === ".town .town-act")) expect(r.body, r.selector).not.toMatch(/position:|transform:|(^|[\s;])(left|right|bottom):/);
    const meet = element('<div className={`town-meet${actLong ? " is-long" : ""}`}>');
    expect(meet.indexOf('<div className="town-met" role="status">')).toBeGreaterThan(0);
    expect(meet.indexOf('<div className="town-met" role="status">')).toBeLessThan(meet.indexOf('className="button town-act"'));
    // With a mouse, in the middle: [the window's width, the panel beside the map, today's story open in its corner, the
    // browser's text size (16px unless its settings say larger: 20 and 24 are Chrome's "Large" and "Very large")]. The box
    // is as wide as the wider of the two up to its cap, the stylesheet's own sum, and the button as wide as the box lets
    // it be, never narrower than its own padding.
    const middle = body(".town-meet", "--town-at: translateX(-50%);");
    const [, padRight, , padLeft] = sides(valueOf(act, "padding"));

    for (const [width, panel, low, rem] of [[900, 0, true, 16], [1024, 0, true, 16], [1280, 0, true, 16], [1280, 400, true, 16], [1440, 400, true, 16], [900, 0, true, 24], [1000, 0, true, 24], [1200, 400, true, 20], [1240, 400, true, 20], [1200, 400, true, 24], [1240, 400, true, 24], [1440, 0, false, 16], [1000, 400, false, 16], [1440, 0, false, 24]] as const) {
      const letter = letterScale(viewScale(width, 700, 1), 1);
      const at = (value: string) => lengthOf(value, vars(panel, low, letter), width, rem);
      const mid = at("var(--town-mid)");
      const wide = Math.max(at(`calc(${padLeft} + ${padRight})`), at(valueOf(middle, "max-width")));
      const where = `${width} wide, a panel of ${panel}, the story ${low ? "open" : "shut"}, text ${rem}px`;

      // Where the widest card fits beside the story, the middle is where it always was: the map's own, or the story's reserve.
      if (width - panel >= at("calc(var(--town-story) + 3 * var(--space-3) + 25rem)")) expect(mid, where).toBe(at("max(calc((100% - var(--town-inset-right)) / 2), var(--town-story-mid))"));
      expect(mid - wide / 2, where).toBeGreaterThanOrEqual(at("calc(var(--town-story) + var(--space-3))"));
      expect(mid + wide / 2, where).toBeLessThanOrEqual(at("calc(100% - var(--town-inset-right) - var(--space-3))"));
      // A word longer than a line starts where the line does, after the padding on the left: the longest stays on the button.
      expect(wide - at(padLeft), where).toBeGreaterThanOrEqual(longest * letter);
    }

    // On a touch screen, in the right-hand corner: the pad is in the left one, three rows and columns of 48px. Held
    // upright under 560px across, the box is the window's foot in two columns, the pad's (with the gap beside it) and the
    // button's. [the window's width, its height, the screen's pixels to a CSS one, the panel beside the map]
    const corner = body(".town-meet", "--town-at: none;");
    const upright = body(".town-meet", "grid-template-columns:");
    expect(mediaOf(css, `.town-meet { left: calc(var(--space-3)`)).toBe("(pointer: coarse) and (width < 560px)");
    // Its column holds the gap beside the pad: one more of the box's own put "Go into Flat-pack maze" on two lines at 390px.
    expect(valueOf(upright, "column-gap")).toBe("0");
    const [padColumn] = sides(valueOf(upright, "grid-template-columns"));

    for (const [width, height, dpr, panel] of [[320, 640, 2, 0], [360, 740, 2, 0], [390, 844, 3, 0], [844, 390, 3, 0], [1024, 1366, 2, 400], [1080, 810, 2, 400], [1366, 1024, 2, 400]] as const) {
      const letter = letterScale(viewScale(width, height, dpr), dpr);
      const at = (value: string) => lengthOf(value.replace(/env\([^)]*\)/g, "0px"), vars(panel, false, letter), width, 16);
      const right = at(valueOf(corner, "right"));
      const left = width < 560 ? at(valueOf(upright, "left")) + at(padColumn) : width - right - Math.max(at(`calc(${padLeft} + ${padRight})`), at(valueOf(corner, "max-width")));
      const room = width - right - left;
      const where = `${width} wide, a panel of ${panel}`;
      expect(left, where).toBeGreaterThanOrEqual(at("calc(var(--space-3) + 144px + var(--space-3))"));

      // Not beside the pad in the narrowest window: there a word too long for the button gives it the row over the pad.
      if (width >= 360) expect(room - at(padLeft), where).toBeGreaterThanOrEqual(longest * letter);
      else expect(width - right - at(valueOf(upright, "left")) - at(padLeft), where).toBeGreaterThanOrEqual(longest * letter);

      // At a phone's 390px every door's words in English are one line: "Go into Mystery dinner", "Go onto the pier".
      if (width === 390) {
        for (const id of Object.keys(TOWN_SIGNS).filter((i) => i !== "newsstand")) {
          const label = doorLabel("en", en, { id, sign: TOWN_SIGNS[id] });
          expect(signWidth(label) * letter + at(`calc(${padLeft} + ${padRight})`), label).toBeLessThanOrEqual(room);
        }
      }
    }

    expect(css).toMatch(/\.town-meet\.is-long \{ grid-template-rows: auto auto 144px; \}/);
    expect(css).toMatch(/\.town-meet\.is-long \.town-act \{ grid-column: 1 \/ -1; grid-row: 2; \}/);
    // A word wider than the button there is found as it is laid out, and gives the button that row.
    expect(code()).toContain("if (b.scrollWidth > b.clientWidth + 1) setLongFor(actKey);");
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
    expect(rules[ring].body).toContain("box-shadow: 0 0 0 2px var(--town-glow);");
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
    expect(mediaOf(css, ".town-meet { max-width: min(20rem, calc(50% - 6rem)); }")).toBe(sideways);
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
  it("tells the loop where the speaker stands, and what stands across the map's foot, for it to test where it puts you", () => {
    const atFoot = code().match(/const AT_FOOT = "([^"]+)";/)?.[1].split(", ") ?? [];
    expect(atFoot).toEqual(expect.arrayContaining([".town-tips", ".town-hint", ".town-news", ".town-met-card", ".town-met-figure", ".town-act", ".town-pad button"]));

    // Each by a class the page really gives it.
    for (const selector of atFoot) expect(code(), selector).toMatch(new RegExp(`className="(?:[\\w-]+ )*${selector.split(" ")[0].slice(1)}"`));
    // Each as it is laid out now, from the view's west side and up from the foot of what the pad leaves: the boxes
    // themselves, not one floor measured across the middle of the view, which missed a box by you at the map's edge.
    const measure = piece("const roomOf = () => {");
    expect(measure).toContain("querySelectorAll<HTMLElement>(AT_FOOT)");
    expect(measure).toMatch(/const foot = [^;]+ - pastOf\(world\)\.foot;/);
    expect(measure).toMatch(/left: b\.left - edges\.left, right: b\.right - edges\.left, rise: foot - b\.top/);
    expect(measure).toContain("game.current?.setRoom(roomNow.current);");
    expect(measure).not.toContain("middle");
    const tell = piece("const tell = () => {");
    expect(tell).toMatch(/speechNow\.current = \{ x: speakerX, y: speakerY, above: [^}]+ \};\s*game\.current\?\.setSpeech\(speechNow\.current\);/);
    // And again whenever any of it comes, goes or changes size: the hint goes at the first step, the card and the button
    // come as you reach somebody or a doorstep, a panel opens beside the map.
    expect(code()).toContain("querySelectorAll<HTMLElement>(`${AT_FOOT}, .town-hud`) ?? []) sized?.observe(el);");
    const again = code().match(/\}, \[(k, letter, drawn, [^\]]+)\]\);/)?.[1].split(", ") ?? [];
    expect(again).toEqual(expect.arrayContaining(["moved", "met", "canAct", "inset", "past", "k"]));
    const said = code().match(/\}, \[(speaker, [^\]]+)\]\);/)?.[1].split(", ") ?? [];
    expect(said).toEqual(expect.arrayContaining(["speakerX", "speakerY", "moved", "met", "canAct", "inset", "past", "k", "boards"]));
    // The loop made after they were measured is told them at once.
    expect(code()).toContain("g.setRoom(roomNow.current);");
  });

  // A speech box lay over the sign boards round whoever greeted you: "News" cut in half, the first venue's name hidden
  // but for its last letters. Where the words go is lib/town-signs.ts placeWords, laid out against every board's letters.
  it("lays what somebody says out against every sign board's letters, sliding it along its rail with the tail kept on them", () => {
    const tell = piece("const tell = () => {");
    expect(tell).toContain('querySelectorAll<HTMLElement>(".town-sign.is-board > span")');
    expect(tell).toMatch(/placeWords\(\{ tries, tail: [^,]+, margin: [^,]+, left, right, foot: says\.bottom, top: [^,]+, boards, lift, under: hang \}\)/);
    // A line higher, the tail drawn out as long.
    expect(tell).toContain("const lift = parseFloat(getComputedStyle(bubble).lineHeight) || 0;");
    expect(tell).toContain('if (pick.lift) rail.style.setProperty("--town-lift", `${pick.lift}px`);');
    expect(tell).toContain('rail.style.setProperty("--town-shift", `${pick.shift}px`);');
    const css = read("app/ux/town.css");
    expect(css).toContain("margin-left: calc(14px - var(--town-says) + var(--town-shift, 0px));");
    expect(css).toMatch(/\.has-scene \.town-says::after \{[^}]*left: calc\(50% - var\(--town-shift, 0px\)\)/);
    expect(css).toContain("bottom: calc(100% + 4 * var(--town-art) + var(--town-lift, 0px));");
    expect(css).toContain("height: calc(4 * var(--town-art) + var(--town-lift, 0px));");
    expect(css).toContain("height: calc(3 * var(--town-art) + var(--town-lift, 0px));");
  });

  // At 320 by 453, at Neon Mile's west end, the map's box starts about 100px in from the window's side and cuts off what
  // is past its own: whoever greeted you said "on't come out for / t anyone". The words keep inside the window and the
  // box both (lib/town-signs.ts wordsBetween, tested there), and narrow to the room between: off the box's edge by two
  // art pixels, their outline and one of the map, not by the window's 12px, which left the first line two short.
  it("keeps what somebody says inside the map's box as well as the window, narrower where the box starts further in", () => {
    const tell = piece("const tell = () => {");
    expect(tell).toContain("const art = (TILE / 16) * k;");
    expect(tell.indexOf("const art = (TILE / 16) * k;")).toBeLessThan(tell.indexOf("wordsBetween("));
    expect(tell).toContain("const { left, right } = wordsBetween(edges, world.getBoundingClientRect(), inset, space, 2 * art);");
    expect(tell).toMatch(/\.filter\(\(w, i, all\) => w >= 60 \* letter && w <= right - left && all\.indexOf\(w\) === i\)/);
    // The outline one of those art pixels is: drawn past the words' box, where the map's box would cut it.
    const bubble = rulesOf(read("app/ux/town.css")).find((r) => r.selector === ".has-scene .town-bubble")?.body ?? "";
    expect(valueOf(bubble, "box-shadow")).toBe("0 calc(-1 * var(--town-art)) 0 var(--town-outline), 0 var(--town-art) 0 var(--town-outline), calc(-1 * var(--town-art)) 0 0 var(--town-outline), var(--town-art) 0 0 var(--town-outline)");
  });

  // Where no place over the speaker's head was clear of the boards (or could be read whole under the bar, in a 320 by 453
  // window) the words lay on a board anyway, or were cut off by the window's top.
  it("hangs what somebody says under their feet, its tail turned up, when over their head it can't be clear or whole", () => {
    const tell = piece("const tell = () => {");
    expect(tell).toContain('rail.removeAttribute("data-under");');
    expect(tell).toContain("const hang = { top: them.bottom + 4 * art, bottom: foot, keep, you: mine };");
    // Never on the bar, or what stands across the view's foot, which would hide them; on you only where nothing else can
    // be read whole (lib/town-signs.ts placeWords): with you among what hides them, a greeting too long for three lines
    // over its speaker's head went up under the bar on the smallest phone.
    expect(tell).toContain("const keep: ScreenBox[] = [...(root.current?.querySelectorAll<HTMLElement>(`${AT_FOOT}, .town-hud-left, .town-hud-right, .town-card, .town-quest, .town-notice`)");
    expect(tell).not.toMatch(/\[mine, /);
    expect(tell).toContain('if (pick.under) rail.setAttribute("data-under", "");');
    // Hung under them, the camera keeps room over the speaker's head only.
    expect(tell).toContain('const head = rail.hasAttribute("data-under") && them ? them.top : says.top;');
    const css = read("app/ux/town.css");
    expect(css).toContain(".has-scene .town-says[data-under] { top: calc(100% + 4 * var(--town-art)); bottom: auto; }");
    expect(css).toMatch(/\.has-scene \.town-says\[data-under\]::before,\s*\.has-scene \.town-says\[data-under\]::after \{ top: auto; bottom: 100%; transform: scaleY\(-1\); \}/);
    // Their name goes over their head meanwhile.
    expect(piece("const lay = () => {")).toContain('speaking: el.querySelector(".town-says:not([data-under])") !== null');
  });

  // The names under people's feet lay on whoever stood in front, on each other, under the bar and the card of who you
  // met. lib/town-signs.ts layNames says where each goes, and the page writes it on each person's button.
  it("lays the names out after the people, each frame something moved, and the stylesheet puts them where it says", () => {
    const lay = piece("const lay = () => {");
    expect(lay).toContain("layNames(people, {");
    expect(lay).toContain("el.dataset.name = where[i]");
    // Never under what lies over the map: the bar, the cards under it, and all that stands across its foot. Under a
    // phone's pad, or the first-run hint, a name was hidden with the room over its owner's head free.
    expect(lay).toContain("querySelectorAll<HTMLElement>(GLASS)");
    expect(code()).toContain("const GLASS = `.town-hud-left, .town-hud-right, .town-card, ${AT_FOOT}`;");
    expect(code().match(/const AT_FOOT = "([^"]+)";/)?.[1].split(", ")).toEqual(expect.arrayContaining([".town-pad button", ".town-hint", ".town-tips", ".town-news", ".town-act"]));
    const css = read("app/ux/town.css");
    expect(css).toMatch(/\.town-figure\[data-name="up"\] \.town-name \{ top: auto; bottom: calc\(100% \+ var\(--town-letter\)\); \}/);
    expect(css).toMatch(/\.town-figure\[data-name="gone"\] \.town-name \{ opacity: 0; \}/);
    expect(css).toContain(".has-scene .town-name { transition: opacity 150ms linear; }");
  });

  // On a laptop the town was as big as on a phone: thirteen tiles down a 1440 by 900 window, a third of a street.
  it("measures a laptop's window as one, with a mouse or a trackpad and no touch screen", () => {
    // In a room, with the room's size too (lib/town-walk.ts viewScale's fit).
    expect(code()).toMatch(/setK\(viewScale\(host\.clientWidth, host\.clientHeight, density, window\.matchMedia\(FINE\)\.matches && !window\.matchMedia\(TOUCH\)\.matches, fit\.current\)\)/);
    expect(code()).toContain('const FINE = "(pointer: fine)";');
    expect(code()).toContain('const TOUCH = "(any-pointer: coarse)";');
  });

  // At 320 by 453 the hint beside the pad was so narrow and tall it reached up over you as the street opened.
  it("keeps only the AI line beside the pad in the smallest windows", () => {
    const css = read("app/ux/town.css");
    expect(css).toMatch(/@media \(pointer: coarse\) and \(width < 560px\) and \(height < 500px\) \{\s*\.town-hint \{ display: none; \}\s*\}/);
    // The AI line itself is never put away there.
    expect(css).not.toMatch(/\(height < 500px\) \{[^}]*\.town-ai \{ display: none/);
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
  // A plan member's locals greet the character they walk as by name (lib/town-news.ts nextHi): the page hands the street
  // a yes or a no, read from the plan, and nothing else about the account.
  it("tells the street only whether you are on the plan, and greets by your character's name, never the account's", () => {
    // A street's page and a room's ask app/town/visitor.ts, which reads the plan only for someone with characters to walk as.
    const visitor = read("app/town/visitor.ts");
    expect(visitor).toContain('mine.length ? await planState(db, auth.userId, "companion", now).then((p) => p.active, soft("town: plan", false)) : false');
    expect(visitor).not.toMatch(/email|handle/);

    for (const path of ["app/town/[slug]/page.tsx", "app/town/[slug]/in/[room]/page.tsx"]) {
      const page = read(path);
      expect(page, path).toContain("member={visitor.member}");
      expect(page, path).not.toMatch(/email|handle/);
    }

    expect(code()).toContain("f.id === hi?.id && hi.live && me ? hiLine(shortName(me.name))");
    expect(code()).toContain("nextHi(hi, { member, walkingAs: me !== null && me !== undefined, reach: reachFigure, greetedBefore })");
  });

  it("says the day's notices once you have taken a step, in the notices' own words, and leaves them said", () => {
    const line = element('<p className="sr-only" role="status">');
    const notices = element('<div className="town-notices"');
    // Not in the notices' box, which has no voice of its own: it would speak again each time it came back.
    expect(notices.slice(0, notices.indexOf(">") + 1)).toBe('<div className="town-notices">');
    expect(code().indexOf(line)).toBeGreaterThan(code().indexOf(notices) + notices.length - 1);
    // A show night's words (nightText, lib/town-night.ts) and the event's name and line, as the notices have them.
    expect(notices).toContain("{nightText}");
    expect(notices).toMatch(/view\.event\.name[\s\S]*view\.event\.line/);
    const parts = said(line);
    expect(parts.some((part) => part.includes("nightText"))).toBe(true);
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
    expect(said(card)).toContain('reachFigure.bubble && <span className="sr-only">{bubbleOf(reachFigure)}</span>');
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

  // On a phone the day's notices came up under the bar after the first step, two boxes over the street with today's
  // story above them: three boxes over the first thing anybody sees. There nothing new comes up under the bar: the
  // news is one line in the slot over the pad that the first-run hint leaves, one thing at a time, the story's headline
  // first, and each folds away by itself into a dot on the bar's button for it.
  it("gives a phone the day's news as one line over the pad, each folding into a dot on the bar's button for it", async () => {
    const narrow = code().match(/const NARROW = "([^"]+)";/)?.[1];
    expect(narrow).toBe("(width < 560px)");
    expect(code()).toContain("const thin = window.matchMedia(NARROW);");
    const css = read("app/ux/town.css");
    expect(mediaOf(css, "  .town-notices { display: none; }\n  .town-quest { position: fixed;")).toBe(narrow);
    // In the hint's slot, across the window's foot over the pad.
    const line = rulesOf(css).find((r) => r.selector === ".town-news")?.body ?? "";
    expect(line).toContain("position: fixed;");
    expect(line).toContain("bottom: var(--town-hint-bottom);");
    // One line cut short at its end; in the corner beside the pad, where a short or a narrow phone puts it, two: in one,
    // at 320px across, the story's headline was cut to "Today's stor…".
    expect(element('<div className="town-news"')).toContain('<span className="town-news-text">');
    expect(rulesOf(css).find((r) => r.selector === ".town-news-text")?.body).toContain("text-overflow: ellipsis; white-space: nowrap;");
    const corner = ".town-full .town-news:not([data-whole]) .town-news-text";
    expect(rulesOf(css).find((r) => r.selector === corner)?.body).toContain("-webkit-line-clamp: 2;");
    expect(mediaOf(css, corner)).toBe(mediaOf(css, ".town-full .town-news { left: calc(144px"));
    expect(mediaOf(css, corner)).toContain("(pointer: coarse) and (width < 360px) and (min-height: 500px)");
    // Only after your first step, with nothing in reach (the card of who you met and the button take the foot), nothing
    // open over the map and the story shut; the story's headline first, then each notice not yet folded or closed.
    expect(code()).toContain("const newsUp = narrow && moved && news !== null && !canAct && !storyOpen && open === null;");
    expect(code()).toMatch(/const news: News \| null = \(\[quest && story === null \? "story" : null, showNight \? "night" : null, showEvent \? "event" : null\] as const\)\.find\(\(n\): n is News => n !== null && !folded\.includes\(n\)\)/);
    expect(element('<div className="town-news"')).toContain('className="town-news-line"');
    expect(code()).toMatch(/\{newsUp && news !== null && \(\s*<div className="town-news"/);
    // Folded by itself, unless it is open to be read whole, and never while focus is in it (lib/town-news.ts foldLater,
    // tested in tests/town-news.test.ts): the keys or a screen reader on it, the line stays up and the timer starts over.
    expect(code()).toContain("const NEWS_FOR = 8000;");
    expect(code()).toMatch(/if \(!newsUp \|\| news === null \|\| whole === news\) return;\s*(\/\/[^\n]*\n\s*)?const fold = \(\) => setFolded\(\(was\) => \(was\.includes\(news\) \? was : \[\.\.\.was, news\]\)\);\s*return foldLater\(fold, \(\) => Boolean\(root\.current\?\.querySelector\("\.town-news"\)\?\.contains\(document\.activeElement\)\), NEWS_FOR\);/);
    expect(code()).not.toMatch(/window\.setTimeout\(\(\) => setFolded/);
    // Into a dot on the story's button or on About's, which holds the notices whole. Opening About reads what it lists,
    // folded or not yet (lib/town-news.ts aboutDot and listedInAbout, tested in tests/town-news.test.ts).
    expect(element("<button ref={storyButton}")).toContain('{storyDot && <span className="town-dot" aria-hidden="true" />}');
    expect(element("<button ref={aboutButton}")).toContain('{aboutUnread && <span className="town-dot" aria-hidden="true" />}');
    expect(code()).toContain("const aboutUnread = aboutDot({ narrow, folded, closed, read: readInAbout });");
    expect(piece("function openAbout() {")).toContain("setReadInAbout(listedInAbout(view));");
    // Nobody has taken a step in the page as it is sent: no line yet.
    expect(await render(street("neon-mile", { t: "evening" }))).not.toContain('class="town-news"');
  });

  // Opened on a phone, today's story hung under the bar over the top half of the street: you, whoever greeted you, what
  // they said. It opens from the foot there, over the pad, and the map's box grows by as much (measured again as it opens,
  // the window's size unchanged), so the camera keeps you above the card.
  it("opens today's story from the foot on a phone, over the pad and never over you", () => {
    const css = read("app/ux/town.css");
    const phone = css.slice(css.indexOf("@media (width < 560px) {\n  .town-notices"));
    const block = phone.slice(0, phone.indexOf("\n}"));
    const tall = block.match(/\.town-quest \{ position: fixed; [^}]*bottom: calc\(var\(--space-2\) \+ env\(safe-area-inset-bottom, 0px\)\); [^}]*max-height: ([^;]+); \}/)?.[1];
    expect(tall).toBe("min(20rem, 50dvh)");
    expect(block).toContain(`.town-full[data-story="open"] { --town-inset-bottom: calc(${tall} + var(--space-2) + env(safe-area-inset-bottom, 0px)); }`);
    expect(block).toContain('.town-full[data-story="open"] .town-tips { display: none; }');
    expect(code()).toMatch(/const now = pastOf\(ground\.current\);\s*setPast\(\(was\) => \(was\.west === now\.west && was\.foot === now\.foot \? was : now\)\);\s*\}, \[storyOpen, narrow\]\);/);
    // And the card stands across the map's foot for the loop, as the pad and the button do.
    const measure = piece("const roomOf = () => {");
    expect(measure).toContain("const low = thin.matches && questCard.current ? [questCard.current] : [];");
    expect(measure).toContain("...low]");
  });

  // On a small screen the story under the bar took the words of whoever was speaking off the screen (a rule hid them
  // while it was open); on a wider one it lay over them. Whoever speaks keeps the screen: the card steps aside for them,
  // as the notices do. Asked for by hand over somebody already speaking, it is what was asked for: they are hushed until
  // they stop instead.
  it("has today's story under the bar step aside for whoever speaks, and hush them only when it was opened over them", () => {
    const css = read("app/ux/town.css");
    expect(css).toContain("\n.town-full.is-story-aside .town-quest { display: none; }");
    expect(css).toContain("\n.town-full.is-hushed .town-says { display: none; }");
    expect(css).not.toMatch(/\[data-story="open"\] \.town-says \{ display: none; \}/);
    expect(code()).toContain("const storyHung = quest !== null && storyOpen && !storyLow && !narrow;");
    expect(code()).toContain("const hushed = storyHung && speaker !== null && hush === speaker;");
    expect(code()).toContain("const storyAside = storyHung && speaker !== null && !hushed;");
    expect(piece("const openStory = () => {")).toContain("setHush(speaker);");
    expect(code()).toContain('${storyAside ? " is-story-aside" : ""}${hushed ? " is-hushed" : ""}');
    // The words are laid out again when the card comes or goes.
    const again = code().match(/\}, \[(speaker, [^\]]+)\]\);/)?.[1].split(", ") ?? [];
    expect(again).toEqual(expect.arrayContaining(["story", "hush", "narrow"]));
  });

  // A step of the story shut its card only where it hung over the map; asking someone what really happened opened the
  // chat beside the map, which left the story's corner too narrow, and the card then hung over the map with nobody to
  // shut it. The step shuts it where the chat it opens would crowd it out: the panel's own width, worked out as the
  // stylesheet works it out.
  it("shuts today's story for a step that opens a chat leaving no room for its corner", () => {
    expect(piece("const fromStory = (go: () => void, shut = false) => {")).toContain("if (!storyLow || shut) setStory(false);");
    expect(code()).toContain("fromStory(() => walkUp(questFigure, true), chatCrowds())");
    const crowds = piece("const chatCrowds = (): boolean => {");
    expect(crowds).toContain("if (!window.matchMedia(WIDE).matches) return false;");
    expect(crowds).toContain("return width - Math.min(400, Math.max(0.4 * width, 20 * rem)) < STORY_ROOM;");
    expect(rulesOf(read("app/ux/town.css")).find((r) => r.selector === ".town-panel")?.body).toContain("width: min(400px, max(40%, 20rem));");
  });

  // About is opened on a phone to find the way on, and the list of who is out runs to twenty names before it.
  it("lists the other streets in About before who is out, and the day's notices whole before both", async () => {
    const html = await render(street("neon-mile", { t: "evening" }));
    const about = html.slice(html.indexOf('class="sheet-dialog town-about-sheet"'), html.indexOf("</dialog>"));
    expect(about.indexOf('id="town-streets"')).toBeGreaterThan(0);
    expect(about.indexOf('id="town-streets"')).toBeLessThan(about.indexOf('id="town-who"'));
    const news = element('<section className="town-about-news"');
    expect(news).toContain('t("Today in town")');
    expect(news).toContain("{nightText} {nightMore}");
    expect(news).toMatch(/view\.event\.name[\s\S]*view\.event\.line/);
    const dialog = element('<dialog\n        ref={aboutSheet}');
    expect(dialog.indexOf('<section className="town-about-news"')).toBeLessThan(dialog.indexOf("{about}"));
  });

  // The figures to walk as, a local's lines, the paper and a place opened on the site's white card over a pixel game.
  // They are the town's own boxes: each holds .town-sheet, by which the stylesheet finds the sheet it is drawn in (a
  // Sheet is drawn into the body, out of the town's reach) and names the town's colours in it, and the page's own size
  // of the town's letters goes with it. The chat beside the map is a panel of its own (app/town/TownPanel.tsx).
  it("dresses every one of the town's sheets as the town", () => {
    const sheets = [...code().matchAll(/<Sheet [^\n]*>\n(\s*\{[^\n]*\n)?\s*(<[^\n]*)/g)].map(([, , inside]) => inside);
    expect(sheets).toHaveLength(7);

    for (const inside of sheets) expect(inside).toMatch(/^<div ref=\{dress\} className="town-sheet( [\w-]+)?">$/);
    // The page's size of the town's letters goes with it, and the letters themselves: the street's layout names their
    // family on the town alone (app/town/[slug]/layout.tsx), and in a sheet the title, the headings and your characters'
    // names fell back to the site's smooth type.
    const dressed = piece("const dress = useCallback(");
    expect(dressed).toContain('dialog.style.setProperty("--town-letter", `${letter}px`);');
    expect(dressed).toContain('const font = root.current ? getComputedStyle(root.current).getPropertyValue("--town-font").trim() : "";');
    expect(dressed).toContain('if (font) dialog.style.setProperty("--town-font", font);');
    expect(read("app/town/[slug]/layout.tsx")).toContain("return <div className={`${town.variable} ${townExt.variable}`}>{children}</div>;");
    const css = read("app/ux/town.css");
    const rules = rulesOf(css);
    // The town's colours are named on its sheets as on the town itself, and the sheet's half weighs nothing: the build
    // wraps a list holding :has() in :is(), which weighs as its heaviest part, and at two classes the rule outweighed
    // every `.town { --town-… }` set further down for a phone (the hint's slot over the pad, the room the camera keeps
    // over it, the story's corner), which then never took.
    expect(rules[0]?.selector.split(/,\s*/)).toEqual([".town", ":where(.sheet-dialog:has(.town-sheet))"]);
    const wrapped = Math.max(...(rules[0]?.selector.split(/,\s*/) ?? []).map((s) => (s.startsWith(":where(") ? 0 : specificity(s))));
    expect(wrapped).toBe(specificity(".town"));
    const later = rules.filter((r) => r.selector === ".town" && /--town-(hint-bottom|inset-bottom|room-west)\s*:/.test(r.body));
    expect(later.length).toBeGreaterThanOrEqual(4);
    const dress = rules.find((r) => r.selector === ":is(.town-about-sheet, .sheet-dialog:has(.town-sheet))")?.body ?? "";

    for (const said of ["--card: var(--town-board);", "--ink: var(--town-ink);", "--accent: var(--town-glow);", "border-radius: 0;", "background: var(--town-board);", "box-shadow: var(--town-frame);"]) expect(dress).toContain(said);
    // Titles and names in the town's letters.
    const lettered = rules.find((r) => /font-family:\s*var\(--town-font\)/.test(r.body))?.selector ?? "";

    for (const kind of [":is(.town-about-sheet, .sheet-dialog:has(.town-sheet)) :is(.sheet-head h2, .kicker)", ".town-about h3", ".town-who a", ".town-looks-mine .town-look span"]) expect(lettered).toContain(kind);
    // The Sheet itself is the site's, unchanged: what a screen reader hears, focus and Escape are its own.
    expect(read("app/Sheet.tsx")).not.toContain("town");
  });

  // At a door the button said the venue's whole name, "Go into a cooking class with a nervous smoke alarm", three lines on
  // a phone; in German it said the sign's word. In every language it says the words on the sign, an article written small
  // mid-sentence, and in English the venue's own name under them, smaller: the joke of the place, never English inside a
  // translated button.
  it("says at a door the words on its sign in the visitor's language, the venue's own name under them in English only", () => {
    expect(code()).toContain("const doorWords = (p: WorldPlaceView): string => doorLabel(locale, t, { id: p.id, sign: signText(p) });");
    expect(code()).toContain('const signText = (p: WorldPlaceView): string => (TOWN_SIGNS[p.id] ? t(TOWN_SIGNS[p.id]) : placeName(p));');
    expect(code()).toContain('const doorJoke = (p: WorldPlaceView): string | null => (locale === DEFAULT_LOCALE && p.kind === "venue" && p.name.toLowerCase() !== signText(p).toLowerCase() ? p.name : null);');
    const button = element("<button ref={actButton}");
    expect(button).toContain('<span className="town-act-main">{actWords}</span>');
    expect(button).toContain('{actJoke && <span className="town-act-more">{actJoke}</span>}');

    // What the button says at the pier, the house, the villa and the café (lib/town-signs.ts doorLabel), from the sign as
    // the board has it: an article written small mid-sentence; German says the place first, a capital where it stands;
    // Portuguese folds "em" into the article ("Entrar na casa"): it said "Entrar em A casa" and "Ir até O píer".
    const doors = (lang: "en" | keyof typeof CATALOGS) => {
      const say = lang === "en" ? en : translator(CATALOGS[lang].client);
      const at = (id: string, sign: string) => doorLabel(lang, say, { id, sign: say(sign) });

      return [at("pier_at_night", TOWN_SIGNS.pier_at_night), at(HOUSE_SPOT, "The house"), at(VILLA_SPOT, "The villa"), at("corner_cafe", TOWN_SIGNS.corner_cafe)];
    };

    expect(doors("en")).toEqual(["Go onto the pier", "Go into the house", "Go into the villa", "Go into Café"]);
    expect(doors("pt")).toEqual(["Ir até o píer", "Entrar na casa", "Entrar na villa", "Entrar em Café"]);
    expect(doors("es")).toEqual(["Entrar en el muelle", "Entrar en la casa", "Entrar en la villa", "Entrar en Café"]);
    expect(doors("fr")).toEqual(["Aller sur la jetée", "Entrer dans la maison", "Entrer dans la villa", "Entrer dans Café"]);
    expect(doors("de")).toEqual(["Die Seebrücke betreten", "Das Haus betreten", "Die Villa betreten", "Café betreten"]);
    expect(doors("id")).toEqual(["Pergi ke Dermaga", "Masuk ke Rumahnya", "Masuk ke Vila", "Masuk ke Kafe"]);
    expect(doors("ja")).toEqual(["桟橋へ行く", "ハウスに入る", "ヴィラに入る", "カフェに入る"]);
    expect(doors("ko")).toEqual(["부두에 가기", "하우스에 들어가기", "빌라에 들어가기", "카페에 들어가기"]);

    for (const [lang, c] of Object.entries(CATALOGS)) expect((c.client as Record<string, string>)["Go onto {place}"], lang).toContain("{place}");
    // A word too long for its line breaks where its language allows, with a hyphen, never past the button's edge.
    expect(valueOf(rulesOf(read("app/ux/town.css")).find((r) => r.selector === ".town .town-act")?.body ?? "", "hyphens")).toBe("auto");
  });

  // A phone was told to walk "with the arrow keys or the pad": it has no arrow keys.
  it("tells a touch screen to tap or use the pad, and a keyboard its arrow keys", () => {
    const hint = element('<p className="town-hint">');
    expect(hint).toContain('<span className="town-hint-keys">{t("Walk with the arrow keys or the pad, or tap where you want to go. Walk up to someone to talk.")}</span>');
    expect(hint).toContain('<span className="town-hint-touch">{t("Tap where you want to go, or use the pad. Walk up to someone to talk.")}</span>');
    const css = read("app/ux/town.css");
    expect(css).toContain("\n.town-hint-touch { display: none; }");
    expect(mediaOf(css, "  .town-hint-keys { display: none; }")).toBe("(pointer: coarse)");
    expect(mediaOf(css, "  .town-hint-touch { display: inline; }")).toBe("(pointer: coarse)");

    for (const [lang, c] of Object.entries(CATALOGS)) expect((c.client as Record<string, string>)["Tap where you want to go, or use the pad. Walk up to someone to talk."], lang).toBeTruthy();
  });

  // At 320 by 453 the card of who you met was 140px wide beside the pad, its name and words one word a line ("Wally /
  // Osei / keeps / the / arca…"); at 390 the name was cut beside the face. In a laptop's window 640px high one of the
  // cast stood up out of the card over your feet.
  it("fits the card of who you met to a phone, and stands one of the cast up out of it only in a window tall enough", () => {
    const css = read("app/ux/town.css");
    // In the corner, the name one line across the top of the card, over the portrait and the words, cut at three lines.
    expect(mediaOf(css, "  .town-met-card { display: grid;")).toBe("(pointer: coarse), (height < 500px)");
    expect(css).toContain('grid-template-areas: "name name" "face words";');
    expect(css).toContain(".town-met-words strong { grid-area: name; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }");
    // Under 360px across, the width of the window over the pad and the button, a smaller face, two lines of words.
    // Across the window only where it is tall enough for that; under 500px high it stands beside the pad, smaller too
    // (tests/town-css.test.ts).
    const small = "(pointer: coarse) and (width < 360px)";
    const short = "(pointer: coarse) and (width < 560px) and (height < 500px)";
    expect(mediaOf(css, "  .town-met { grid-column: 1 / -1; justify-self: stretch; max-width: none; }")).toBe(`${small} and (min-height: 500px)`);
    expect(mediaOf(css, "  .town-met-face .avatar-fill { width: 40px; height: 40px; }")).toBe(`${small}, ${short}`);
    expect(mediaOf(css, "  .town-met-words span { -webkit-line-clamp: 2; }")).toBe(`${small}, ${short}`);
    // The figure only from 720px high.
    expect(css).toMatch(/\n\.town-met-figure \{ display: none; \}/);
    expect(mediaOf(css, "  .town-met-figure { display: block;")).toBe("(min-width: 900px) and (min-height: 720px)");
  });

  // A notice or the story put away while it had focus (stepping aside for whoever speaks, folding away, giving way to
  // the action button) left focus on nothing: the next Tab started from the top of the page.
  it("gives the bar's button for what was put away the focus it had, never nothing", () => {
    const seen = piece("const seen = (e: FocusEvent) => {");

    for (const box of ['el.closest(".town-quest")', 'el?.closest<HTMLElement>(".town-news")', 'el.closest(".town-notices")']) expect(seen).toContain(box);
    const rescue = code().match(/useLayoutEffect\(\(\) => \{\s*const was = lastFocus\.current;[\s\S]*?\n {2}\}\);/)?.[0] ?? "";
    expect(rescue).toContain("if (was.el.isConnected && was.el.getClientRects().length > 0) return;");
    expect(rescue).toContain('const home = was.home === "story" ? storyButton.current : aboutButton.current;');
    expect(rescue).toContain("home.focus({ preventScroll: true });");
  });

  // In every other language whoever greeted you said their line in English, the first words on the screen.
  it("has whoever greets you say the time of day's line in the visitor's language until the first step", () => {
    const of = code().match(/const bubbleOf = \(f: WorldFigure\): string \| null => ([^\n]+);\n/)?.[1] ?? "";
    expect(of).toContain("t(view.hello)");
    expect(of).toContain("f.bubble === view.hello || (!moved && locale !== DEFAULT_LOCALE)");
    expect(element('<span className="town-bubble"')).toContain("{bubbleOf(f)}");
  });
  it("moves a person's button with them on a stroll, over the picture only, lays the names out again after each, and hands the loop the ways, the hour and the sky", () => {
    const css = read("app/ux/town.css");
    const moved = rulesOf(css).filter((r) => r.selector === ".has-scene .town-figure" && valueOf(r.body, "translate"));

    expect(moved.map((r) => valueOf(r.body, "translate"))).toEqual(["calc(var(--town-dx, 0) * var(--town-k) * 1px) calc(var(--town-dy, 0) * var(--town-k) * 1px)"]);
    expect(rulesOf(css).filter((r) => /\.town-figure/.test(r.selector) && !r.selector.startsWith(".has-scene") && /(^|[;\s])translate:/.test(r.body))).toEqual([]);
    expect(piece("const lay = () => {")).toContain("scroller.dataset.strolls");
    expect(code()).toContain("stroll: f.stroll");
    expect(code()).toContain("mood: { phase: v.phase, weather: v.weather }");
  });
});
