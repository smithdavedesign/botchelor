// The Character.AI rescue front door (2026-11-14): the home hero's "Bring your character" line for a visitor with no
// character, /import?from=cai with its three steps, the events the page sends, the landing's words, and how search
// engines hear of both pages (sitemap priority, IndexNow once).
import { readFileSync } from "node:fs";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const jar = vi.hoisted(() => ({ cookies: new Map<string, string>() }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (jar.cookies.has(name) ? { name, value: jar.cookies.get(name)! } : undefined) }),
  headers: async () => new Headers(),
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => ({ refresh() {}, push() {}, replace() {}, back() {}, prefetch() {} }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { POST as beacon } from "@/app/api/e/route";
import AlternativePage from "@/app/alternatives/AlternativePage";
import CaiGuide from "@/app/guides/save-character-ai/CaiGuide";
import HandedOver, { useHanded } from "@/app/import/Handed";
import ImportForm from "@/app/import/ImportForm";
import ImportPage, { generateMetadata } from "@/app/import/page";
import SafetyPage from "@/app/safety/page";
import { llmsText } from "@/lib/agents";
import { alternativeBySlug, alternativeFaq, ALTERNATIVES } from "@/lib/alternatives";
import { characterText } from "@/lib/cai-export";
import { CAI_TRADEMARK } from "@/lib/cai-guide";
import { COMPANION_GUEST_REPLIES } from "@/lib/companion-shared";
import { loadEngagement, resetBudgetsForTests } from "@/lib/engagement";
import { CAI_SOURCE, IMPORT_CAI_PATH, IMPORT_PATH } from "@/lib/import-character";
import { importDoor, importedEvent, importFailedEvent } from "@/lib/import-events";
import { IMPORT_HANDOFF_KEY, IMPORT_PASTE_ID } from "@/lib/import-paths";
import { changedLandingUrls, LANDING_CHANGES, recentPublicUrls } from "@/lib/indexnow";
import { staticSitemap } from "@/lib/seo";
import { api, BASE_URL, newUserCookie, startTestDb, validCharacter } from "./helpers";
import { aBrowser, inUse } from "./in-use";

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
  resetBudgetsForTests();
  jar.cookies.clear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const as = (cookie: string | null) => {
  jar.cookies.clear();
  if (cookie) jar.cookies.set(cookie.split("=")[0], cookie.split("=")[1]);
};
const sp = (q: Record<string, string> = {}) => ({ searchParams: Promise.resolve(q) });
const text = (html: string) => html.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");

describe("the home hero's rescue line", () => {
  it("offers the import door on the page as it was (HOME_OPEN=0), once; a first visit's one screen keeps to one field", async () => {
    as(null);
    const Home = (await import("@/app/page")).default;
    // The one screen (2026-11-21): seven first steps were too many, and this door had one click from home in a month.
    // It stays on /everything, in the outreach posts' own links, and on the old page.
    const first = text(renderToStaticMarkup(await Home(sp())));
    expect(first).not.toContain("Leaving Character.AI?");
    expect(first).not.toContain("hero-import");
    vi.stubEnv("HOME_OPEN", "0");
    const html = text(renderToStaticMarkup(await Home(sp())));
    vi.unstubAllEnvs();
    expect(IMPORT_CAI_PATH).toBe("/import?from=cai");
    expect(html).toContain("Leaving Character.AI?");
    expect(html.split('data-track="hero-import"').length - 1).toBe(1);
    expect(html.split(`href="${IMPORT_CAI_PATH}"`).length - 1).toBe(1);
    // The sample line stays, above it.
    expect(html.indexOf("Start from a sample character")).toBeLessThan(html.indexOf("Leaving Character.AI?"));
  });

  it("says nothing of it to a creator, whose hero has no sample line either", async () => {
    const owner = newUserCookie();
    expect((await api.createCharacter(validCharacter({ name: "Pell Ardent" }), owner)).status).toBe(201);
    as(owner);
    const Home = (await import("@/app/page")).default;
    const html = renderToStaticMarkup(await Home(sp()));
    expect(html).not.toContain("hero-import");
    expect(html).not.toContain("Leaving Character.AI?");
  });
});

describe("/import?from=cai", () => {
  it("shows the three steps and the promise; the plain page is unchanged", async () => {
    const cai = text(renderToStaticMarkup(await ImportPage(sp({ from: CAI_SOURCE }))));
    expect(cai).toContain("<h1>Bring your Character.AI character to Botchelor</h1>");
    const steps = cai.match(/<ol class="import-how-list import-cai-steps"[^>]*>(.*?)<\/ol>/)![1];
    expect(steps.split("<li>").length - 1).toBe(3);
    expect(steps).toMatch(/Edit character/);
    expect(steps).toMatch(/<code>Name:<\/code>/);
    expect(steps).toMatch(/<code>Greeting:<\/code>/);
    expect(steps).toMatch(/<code>Definition:<\/code>/);
    expect(cai).toContain("Then a speed date with the cast, right away.");
    expect(cai).toContain("Botchelor isn't connected to Character.AI: you bring what you wrote");
    // Nominative only, and nothing about the other company's affairs. The only such words are the trademark line's, saying the opposite.
    expect(cai).toContain(CAI_TRADEMARK);
    expect(cai.replace(CAI_TRADEMARK, "")).not.toMatch(/official|partner|affiliated|endorsed|bankrupt|chapter 11|shut(?:ting)? down/i);
    // The other formats stay on the page.
    expect(cai).toMatch(/first_mes/);
    expect(cai).toMatch(/SillyTavern/);

    const plain = text(renderToStaticMarkup(await ImportPage(sp())));
    expect(plain).toContain("<h1>Bring a character you made in another app</h1>");
    expect(plain).not.toContain("import-cai-steps");
    expect(plain).not.toContain("Leaving Character.AI?");
    // An unknown or malformed door is the plain page too.
    expect(text(renderToStaticMarkup(await ImportPage(sp({ from: "https://x.example" }))))).not.toContain("import-cai-steps");
  });

  // The 2026-11-22 audit: on a phone the band's clip and a 60-word lede put the paste box on the second screen.
  it("puts the paste box right under a short heading band, with no clip in it", async () => {
    for (const q of [sp(), sp({ from: CAI_SOURCE })]) {
      const html = text(renderToStaticMarkup(await ImportPage(q)));
      expect(html).toContain('<header class="set-hero set-hero--booth is-flush" data-set="booth">');
      expect(html).not.toContain("home-clip");
      expect(html.indexOf('id="import-text"')).toBeGreaterThan(html.indexOf("</header>"));
    }
    const lede = /<p class="lede">(.*?)<\/p>/.exec(text(renderToStaticMarkup(await ImportPage(sp()))))![1].replace(/<[^>]+>/g, "");
    expect(lede.split(/\s+/).length).toBeLessThanOrEqual(30);
  });

  it("has its own title, on the same canonical address", async () => {
    const meta = await generateMetadata(sp({ from: CAI_SOURCE }));
    expect(meta.title).toBe("Bring your Character.AI character to Botchelor");
    expect(meta.alternates?.canonical).toBe(IMPORT_PATH);
    expect((await generateMetadata(sp())).title).toBe("Bring your character from another app · Botchelor");
  });
});

describe("the short form (lib/bring.ts), where somebody without an account can chat", () => {
  beforeEach(() => vi.stubEnv("COMPANION_OPEN", "1"));
  const page = async (q: Record<string, string> = {}) => text(renderToStaticMarkup(await ImportPage(sp(q))));

  it("comes first, for whoever comes: who they are and where the two of them left off, then the button", async () => {
    const doors: Record<string, string>[] = [{}, { from: CAI_SOURCE }, { from: "https://x.example" }];
    for (const q of doors) {
      const html = await page(q);
      const at = ['<h1 id="bring-title">Pick up where you two left off</h1>', 'id="bring-name"', 'id="bring-age"', 'name="pronouns"', 'id="bring-who"', 'id="bring-left_off"', 'id="bring-call_you"', 'name="adult"', "Have them text me", "<details"].map((w) => html.indexOf(w));
      expect(at, JSON.stringify(q)).toEqual([...at].sort((a, b) => a - b));
      expect(at[0]).toBeGreaterThan(-1);
      expect(html).toContain(`no account for your first ${COMPANION_GUEST_REPLIES} replies`);
      expect(html.includes("Leaving Character.AI?")).toBe(q.from === CAI_SOURCE);
    }
    vi.stubEnv("COMPANION_GUEST_REPLIES", "3");
    expect(await page()).toContain("no account for your first 3 replies");
  });

  it("folds the paste box under it, with the steps for somebody from Character.AI, and draws it only when it's opened", async () => {
    const [plain, cai] = [await page(), await page({ from: CAI_SOURCE })].map((html) => html.slice(html.indexOf("<details"), html.indexOf("</details>")));
    expect(plain).toContain("Or open them in the builder, for a date on the show");
    expect(plain).toMatch(/first_mes/);
    expect(plain).not.toContain("import-cai-steps");
    expect(cai).toContain("import-cai-steps");
    for (const fold of [plain, cai]) expect(fold).not.toContain('id="import-text"');
    // The page leads with a paste box (David, 2027-01-02: "Lead with it"): after the heading and before the short
    // form's first field, with its own button, and it fills that form (app/import/PasteFirst.tsx). The builder's
    // paste box stays folded under the form, named for what it is, and still answers to #paste.
    const whole = await page();
    const order = ['<h1 id="bring-title">', '<label for="paste-first">Paste a card, a description or a whole chat</label>', 'data-track="import-paste-fill"', 'id="bring-name"', `<details id="${IMPORT_PASTE_ID}"`].map((mark) => whole.indexOf(mark));
    expect(order[0]).toBeGreaterThan(-1);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(whole).toContain("Nothing is sent until you press the button at the end.");
    // Whoever came for the builder has its paste box as the page: nothing to fill above it.
    expect(await page({ from: "builder" })).not.toContain("paste-first");
  });

  it("gives their name and their age a row each where the text is twice its size, and not on the smallest phones", () => {
    const narrow = /@media \(max-width: ([\d.]+)em\) \{\s*\.bring-who \{\s*display: contents;/.exec(readFileSync("app/ux/create.css", "utf8"));
    expect(Number(narrow?.[1]) * 32).toBeGreaterThan(390);
    expect(Number(narrow?.[1]) * 16).toBeLessThan(320);
  });

  it("keeps a pasted link inside its box, though the box grows with what's written", () => {
    const css = readFileSync("app/ux/create.css", "utf8");
    expect(css).toMatch(/\.bring-form textarea \{[^}]*field-sizing: content;/);
    expect(css).toMatch(/\.bring-form \{\s*grid-template-columns: minmax\(0, 1fr\);/);
  });

  it("sends nothing by itself, pressed before its script runs: what somebody wrote never lands in an address", async () => {
    for (const [q, box] of [[{}, 'name="left_off"'], [{ from: "builder" }, 'name="text"']] as const) {
      const html = await page(q);
      expect(html).toContain(box);
      const forms = html.match(/<form [^>]*>/g) ?? [];
      expect(forms).toHaveLength(1);
      expect(forms[0]).toContain('method="dialog"');
    }
  });

  it("isn't for somebody who came for the builder, and is gone with the switch or with chats closed to guests", async () => {
    for (const q of [{ from: "builder" }, { from: "casting" }, { from: "switching" }, { from: "cai-paste" }]) expect(await page(q)).toContain('id="import-text"');
    vi.stubEnv("IMPORT_DOOR", "0");
    expect(await page()).toContain('id="import-text"');
    vi.stubEnv("IMPORT_DOOR", "");
    vi.stubEnv("COMPANION_GUEST_REPLIES", "0");
    const html = await page({ from: CAI_SOURCE });
    expect(html).toContain('id="import-text"');
    expect(html).not.toContain("bring-name");
  });

  it("promises what happens and no more: an AI plays them, it knows what they write, and whose page this isn't", async () => {
    const html = await page({ from: CAI_SOURCE });
    expect(html).toContain("An AI plays them");
    expect(html).toContain("All they know of it is what you wrote");
    // They have a page, which their owner opens from the chat.
    expect(html).toContain("Nobody else can open their page, and they're on no list until you put them on the show.");
    expect(html).toContain("Botchelor isn't connected to Character.AI");
    // A long paste is cut to what the builder's fields hold.
    expect(html).toContain("filled in from what you paste");
    expect(html).not.toMatch(/everything you/);
    expect(html).toContain(CAI_TRADEMARK);
    const said = html.replace(CAI_TRADEMARK, "").replace(/<[^>]+>/g, " ");
    expect(said).not.toMatch(/they(?:'ll)? remember|the same character|exactly where|rescue|transfer|official|partner|affiliated|endorsed|bankrupt|chapter 11|shut(?:ting)? down/i);
  });

  it("says so in a search result", async () => {
    const cai = await generateMetadata(sp({ from: CAI_SOURCE }));
    expect(cai.title).toBe("Bring your Character.AI character to Botchelor");
    expect(cai.description).toContain("they text you first");
    expect((await generateMetadata(sp())).description).toContain("they text you first");
    vi.stubEnv("IMPORT_DOOR", "0");
    expect((await generateMetadata(sp())).description).toContain("builder");
  });

  it("is what the pages that lead here say, for as long as it's there, and no more than it does", async () => {
    const show = (el: ReactElement) => text(renderToStaticMarkup(el)).replace(/<[^>]+>/g, " ");
    const pages = async () => ({
      "Character.AI": show(createElement(AlternativePage, { alt: alternativeBySlug("character-ai")! })),
      Replika: show(createElement(AlternativePage, { alt: alternativeBySlug("replika")! })),
      guide: show(createElement(CaiGuide, { history: true })),
      "llms.txt": llmsText(BASE_URL),
    });
    const on = await pages();
    for (const [name, words] of Object.entries(on)) expect(words, name).toMatch(/where you two left off(?: at \/import\?from=cai)?, and they text you first/);
    for (const name of ["Character.AI", "Replika"] as const) {
      expect(on[name]).toContain("Nothing is saved until you press “Have them text me” there.");
      expect(on[name]).toContain("Or skip the copying");
      expect(on[name]).not.toMatch(/press Create|speed date|short first date|everything you wrote/);
    }

    // Not every character is kept: with nothing left of their name or who they are, the form is refused (tests/bring-route.test.ts).
    expect(show(await SafetyPage())).toContain("If what's left is enough to make the character, they're kept, and your conversation with them opens paused.");

    vi.stubEnv("IMPORT_DOOR", "0");
    for (const [name, words] of Object.entries(await pages())) expect(words, name).not.toMatch(/text you first|left off/);
    expect(show(await SafetyPage())).not.toContain("from another app");
  });

  it("isn't where a page for people switching apps sends somebody to paste: that's the open paste box", () => {
    const links = (slug: string) => {
      const html = renderToStaticMarkup(createElement(AlternativePage, { alt: alternativeBySlug(slug)!, now: new Date("2026-12-28"), apps: [] }));

      return [...html.matchAll(/href="(\/import[^"]*)"/g)].map((m) => m[1]);
    };

    // The hero, the dated note's "paste them here", the short way, "Paste it on", and the last button under "Paste them in".
    expect(links("character-ai")).toEqual([IMPORT_CAI_PATH, "/import?from=cai-paste", IMPORT_CAI_PATH, "/import?from=cai-paste", "/import?from=cai-paste"]);
    expect(links("replika")).toEqual([IMPORT_PATH, IMPORT_PATH, "/import?from=switching", "/import?from=switching"]);
    vi.stubEnv("IMPORT_DOOR", "0");
    expect(links("character-ai")).toEqual([IMPORT_CAI_PATH, IMPORT_CAI_PATH, IMPORT_PATH, IMPORT_PATH]);
  });

  it("says how to copy one from Character.AI, or open an export, to whoever comes from its page to paste", async () => {
    const [cai, other] = [await page({ from: "cai-paste" }), await page({ from: "switching" })];

    for (const words of ["import-cai-steps", 'href="/tools/character-ai-export"', "Leaving Character.AI?"]) {
      expect(cai).toContain(words);
      expect(other).not.toContain(words);
    }
  });

  it("has a big second box of its own, so whoever has a whole chat is told the paste box's by its label", async () => {
    expect((await page({ from: "switching" })).replace(/<[^>]+>/g, "")).toContain("Bring their history");
    const answers = ALTERNATIVES.flatMap((a) => alternativeFaq(a).map((f) => f.a));
    expect(answers.filter((a) => a.includes("“Bring their history” on the import page"))).toHaveLength(ALTERNATIVES.length + 3);
    expect(answers.join(" ")).not.toContain("second box");

    const guide = text(renderToStaticMarkup(createElement(CaiGuide, { history: true })));
    expect(guide).toContain("open “Or open them in the builder, for a date on the show” there");
    expect(guide).not.toContain("second box");
  });
});

describe("the paste box, filled from an export", () => {
  it("says nothing has been sent only until some of it has gone to a reader", async () => {
    const browser = aBrowser();
    browser.tab.set(IMPORT_HANDOFF_KEY, JSON.stringify({ text: characterText({ name: "Captain Oriel", title: "", description: "He used to fly.", greeting: "", definition: "Age: 34" }), history: "You: You came home late.\nCaptain Oriel: The lamp was out. I waited on the stairs until the tide turned.\n".repeat(4) }));
    const asked: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      asked.push(url);

      return Response.json({ error: "model_unavailable", reason: "model" }, { status: 503 });
    });
    const Opened = () => useHanded() && createElement(ImportForm, { history: true });
    const box = inUse(createElement(HandedOver, { children: createElement(Opened) }));
    const unsent = "Nothing has been sent yet.";
    expect(box.text()).toContain(unsent);

    box.fire(box.find((el) => el.tag === "form")!, "onSubmit");
    await box.until(() => expect(box.find((el) => el.text === "Back to the paste")).not.toBeNull());
    expect(asked).toEqual(["/api/characters/import/history"]);
    box.fire(box.find((el) => el.text === "Back to the paste")!, "onClick");
    expect(box.text()).toContain("Bring them in");
    expect(box.text()).not.toContain(unsent);
  });
});

describe("the import events", () => {
  it("name the format, who read it, whether it can date, and the door", () => {
    expect(importedEvent("labelled", null, true, "cai")).toEqual({ name: "imported", props: { format: "labelled", read_by: "parser", ready: true, from: "cai" } });
    expect(importedEvent("free_text", "model", false)).toEqual({ name: "imported", props: { format: "free_text", read_by: "model", ready: false, from: null } });
    expect(importedEvent("chara_card_v2", "fallback", false, "")).toEqual({ name: "imported", props: { format: "chara_card_v2", read_by: "fallback", ready: false, from: null } });
    expect(importFailedEvent("minor", "cai")).toEqual({ name: "import_failed", props: { reason: "minor", from: "cai" } });
    expect(importFailedEvent("storage")).toEqual({ name: "import_failed", props: { reason: "storage", from: null } });
  });

  it("read the door from the address: a short word or nothing", () => {
    expect(importDoor("cai")).toBe("cai");
    expect(importDoor(["cai", "x"])).toBe("cai");
    expect(importDoor(undefined)).toBeNull();
    expect(importDoor("")).toBeNull();
    expect(importDoor("https://evil.example/?x")).toBeNull();
    expect(importDoor("a".repeat(40))).toBeNull();
  });

  it("are kept by the beacon with their props, and import_opened sits in the events table", async () => {
    vi.useFakeTimers({ now: new Date(), toFake: ["Date"] }); // one day (and month) throughout, even across 00:00 UTC
    const V = "11111111-1111-4111-8111-111111111111";
    const S = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const ok = importedEvent("labelled", null, true, "cai");
    const bad = importFailedEvent("minor", "cai");
    const res = await beacon(
      new Request(`${BASE_URL}/api/e`, {
        method: "POST",
        headers: { "content-type": "text/plain", "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15" },
        body: JSON.stringify({
          v: V,
          s: S,
          src: { utm_source: "reddit", utm_campaign: "cai_rescue" },
          events: [
            { e: "page_view", path: "/import?from=cai" },
            { e: "import_opened", path: "/import?from=cai" },
            { e: ok.name, path: "/import?from=cai", props: ok.props },
            { e: bad.name, path: "/import?from=cai", props: bad.props },
          ],
        }),
      }),
    );
    expect(res.status).toBe(204);
    const rows = (await t.db.query<{ event: string; path: string; props: Record<string, unknown> }>(`select event, path, props from web_events order by id`)).rows;
    expect(rows.map((r) => r.event)).toEqual(["page_view", "import_opened", "imported", "import_failed"]);
    // The query string never reaches the table; the door rides the props instead.
    expect(rows.every((r) => r.path === "/import")).toBe(true);
    expect(rows[2].props).toEqual({ format: "labelled", read_by: "parser", ready: true, from: "cai" });
    expect(rows[3].props).toEqual({ reason: "minor", from: "cai" });
    const day = new Date().toISOString().slice(0, 10);
    const e = await loadEngagement(t.db, { from: day, to: day, includeOurs: true, host: "all" });
    expect(Object.fromEntries(e.events.map((r) => [r.key, r.count]))).toMatchObject({ import_opened: 1, imported: 1, import_failed: 1 });
    expect(e.sources.find((s) => s.source === "reddit")?.visitors).toBe(1);
  });
});

describe("the Character.AI landing", () => {
  it("speaks to moving now, sends people through the rescue door first, and keeps its FAQ words", () => {
    const alt = alternativeBySlug("character-ai")!;
    expect(alt.lede).toMatch(/new home for the characters you made/);
    expect(alt.now).toMatch(/speed date|first date/);
    expect(alt.now).toMatch(/texts you/);
    expect(alt.importHref).toBe(IMPORT_CAI_PATH);
    const html = text(renderToStaticMarkup(createElement(AlternativePage, { alt })));
    const button = html.indexOf(`href="${IMPORT_CAI_PATH}"`);
    expect(button).toBeGreaterThan(0);
    expect(button).toBeLessThan(html.indexOf("What your character does here"));
    expect(html).toContain('href="/import"');
    expect(html).toContain("Copy its creator fields (Name, Tagline, Description, Greeting, Definition)");
    // Nothing about Character.AI's affairs but the dated note quoting its own announcements, which hides itself
    // (tests/search-landings.test.ts).
    expect(html.replace(/<section class="card alt-note"[\s\S]*?<\/section>/, "")).not.toMatch(/bankrupt|chapter 11|shut(?:ting)? down/i);
    // The switching pages link each other, never themselves.
    expect(html).toContain('href="/alternatives/janitor-ai"');
    expect(html).not.toContain('href="/alternatives/character-ai"');
    // The other landings keep the plain door.
    expect(alternativeBySlug("janitor-ai")!.importHref).toBeUndefined();
  });
});

describe("how search engines hear of the door", () => {
  it("ranks /import and the landing with the agents page in the sitemap", () => {
    const map = new Map(staticSitemap("https://botchelor.com").map((e) => [e.url, e.priority]));
    expect(map.get("https://botchelor.com/import")).toBe(0.8);
    expect(map.get("https://botchelor.com/alternatives/character-ai")).toBe(0.8);
    expect(map.get("https://botchelor.com/agents")).toBe(0.8);
    // Not /shop: behind the 18+ gate, so a result there landed people on the gate (2026-11-22; /pricing is the open one).
    expect(map.has("https://botchelor.com/shop")).toBe(false);
    expect(map.get("https://botchelor.com/pricing")).toBe(0.5);
  });

  it("IndexNow hears of a rewritten landing once: in the daily window that covers its date, not before or after", async () => {
    const base = "https://botchelor.com";
    const changed = new Date("2026-11-15T00:00:00Z");
    for (const c of LANDING_CHANGES) expect(new Date(c.changedAt).getTime()).toBeGreaterThan(0);
    // The job at 16:20 UTC the next day: since = 26 hours before.
    const window = (runAt: string) => changedLandingUrls(new Date(new Date(runAt).getTime() - 26 * 3600_000), base, new Date(runAt), [{ path: "/import", changedAt: changed.toISOString() }]);
    expect(window("2026-11-14T16:20:00Z")).toEqual([]);
    expect(window("2026-11-15T16:20:00Z")).toEqual([`${base}/import`]);
    expect(window("2026-11-16T16:20:00Z")).toEqual([]);
    expect(changedLandingUrls(new Date("2026-11-14T14:20:00Z"), base, new Date("2026-11-15T16:20:00Z"))).toEqual([`${base}/import`, `${base}/alternatives/character-ai`]);
    // The daily job's own list carries them through recentPublicUrls.
    const recent = await recentPublicUrls(t.db, new Date("2026-11-14T14:20:00Z"), base, new Date("2026-11-15T16:20:00Z"));
    expect(recent).toEqual(expect.arrayContaining([`${base}/import`, `${base}/alternatives/character-ai`]));
    expect(await recentPublicUrls(t.db, new Date("2026-11-20T14:20:00Z"), base, new Date("2026-11-21T16:20:00Z"))).not.toContain(`${base}/import`);
  });
});
