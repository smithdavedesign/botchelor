// Who /companion lists (lib/companion-list.ts, lib/companion.ts listCompanions; docs/companions.md "The list"). Until
// 2026-12-29 a limit of 500 hid 363 of the 863 characters anybody could text, everyone from "Melissa" on: they weren't on
// the page, and its search, which only looked through what the browser had, said nobody matched.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";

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
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import CompanionsPage from "@/app/companion/(list)/page";
import CompanionBrowser from "@/app/companion/CompanionBrowser";
import { listCompanions, openThread, type CompanionListItem } from "@/lib/companion";
import { castToStartWith, companionFilters, COMPANIONS_PAGE, companionsHref, companionsList, FEATURED_FACES, matchesQuery, matchesWho, pictured, sorted } from "@/lib/companion-list";
import type { Db } from "@/lib/db";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { CATALOGS } from "@/lib/i18n/catalogs";
import type { Locale } from "@/lib/i18n/locales";
import { tFor } from "@/lib/i18n/server";
import { DELETED_OWNER } from "@/lib/rules";
import { setSharedCacheForTests } from "@/lib/shared-cache";
import { STATUSES, tagsIn } from "@/lib/tags";
import { escapeHtml } from "@/lib/text";
import { drawnTexts, inBrackets, outsideBrackets } from "./brackets";
import { api, signedInCookie, startTestDb, TEST_SESSION_SECRET, validCharacter } from "./helpers";

type Address = Parameters<typeof companionFilters>[0];

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterAll(() => t.close());
beforeEach(async () => {
  await t.reset();
  jar.cookies.clear();
  vi.stubEnv("COMPANION_OPEN", "1");
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
});
afterEach(() => {
  setSharedCacheForTests(null);
  vi.unstubAllEnvs();
});

const as = (cookie: string | null) => {
  jar.cookies.clear();
  if (cookie) jar.cookies.set(cookie.split("=")[0], cookie.split("=")[1]);
};
const person = (over: Partial<CompanionListItem> & { id: string }): CompanionListItem => ({
  name: over.id,
  bio: "Restores old radios.",
  portrait: "/p/face.webp",
  hue: null,
  house: false,
  yours: false,
  pronouns: null,
  thread_id: null,
  last: null,
  last_at: null,
  age: 30,
  traits: ["dry"],
  source: "agent",
  on_show: false,
  created_at: "2026-11-01T00:00:00.000Z",
  style: "realistic",
  tags: [],
  status: "single",
  ...over,
});
const crowd = (n: number, over: Partial<CompanionListItem> = {}) => Array.from({ length: n }, (_, i) => person({ id: `c${i}`, name: `Person ${String(i).padStart(3, "0")}`, ...over }));
const names = (people: { name: string }[]) => people.map((c) => c.name);
const list = (everyone: CompanionListItem[], address: Address = {}) => companionsList(everyone, companionFilters(address));
const browser = (everyone: CompanionListItem[], address: Address = {}, signIn = false) =>
  renderToStaticMarkup(createElement(CompanionBrowser, { list: list(everyone, address), filters: companionFilters(address), signIn }));
const tiles = (html: string) => html.match(/<li class="companion-tile tilt"/g)?.length ?? 0;

const nell = person({ id: "nell", name: "Nell Hart", source: "house", house: true, on_show: true, pronouns: "she/her", age: 27, traits: ["witty"] });
const dex = person({ id: "dex", name: "Dex Arlo", pronouns: "he/him", age: 34, bio: "Bakes at 4am.", created_at: "2026-11-05T00:00:00.000Z" });
const sam = person({ id: "sam", name: "Sam Reyes", source: "yours", yours: true, pronouns: "they/them", age: 22 });
const trio = [nell, dex, sam];

/** As on the live site: open characters of an agent's, each with a face, "Person 0001" and on, and one past them all. */
async function openCast(n: number) {
  await t.db.query(
    `with made as (
       insert into characters (id, owner_id, is_house, name, age, bio, traits, want, dealbreaker, created_via, visibility, companion_open)
       select 'many-' || g, 'agent-owner', false, case when g = $1 then 'Zoë Zimmer' else 'Person ' || lpad(g::text, 4, '0') end, 30,
              case when g = $1 then 'Winds the town clock.' else 'Restores old radios.' end, '["dry"]'::jsonb, 'Someone kind', 'Cruelty', 'mcp', 'public', true
         from generate_series(1, $1::int) g
       returning id
     )
     insert into character_assets (id, character_id, kind, source_type, source_model, url, review_status, content_rating)
     select 'face-' || id, id, 'portrait', 'generated', 'test-model', '/cast/house-nell-v5.webp', 'approved', 'pg' from made`,
    [n],
  );
}
const page = async (address: Record<string, string> = {}, cookie: string | null = null, lang: Locale = "en") => {
  as(cookie);
  jar.cookies.set("bz_lang", lang);

  return renderToStaticMarkup(await CompanionsPage({ searchParams: Promise.resolve(address) }));
};

describe("what the address asks for", () => {
  it("reads every filter, drops what the list doesn't have, and writes back only what was picked", () => {
    const asked = companionFilters({ q: "  bakes   bread ", who: "house", pronouns: "she/her", style: "anime", type: "cold", love: "single", sort: "az", page: "3" });

    expect(asked).toEqual({ q: "bakes bread", who: "house", pronouns: "she/her", style: "anime", type: "cold", love: "single", sort: "az", page: 3 });
    expect(companionsHref(asked)).toBe("/companion?q=bakes+bread&who=house&pronouns=she%2Fher&style=anime&type=cold&love=single&sort=az&page=3");
    expect(companionFilters(Object.fromEntries(new URL(companionsHref(asked), "https://botchelor.com").searchParams))).toEqual(asked);

    const junk = companionFilters({ q: undefined, who: "everybody", pronouns: "x", style: "watercolour", type: "slow_burn", love: "it's complicated", sort: "youngest", page: "-2" });
    expect(companionsHref(junk)).toBe("/companion");
    // A value given twice is its first.
    expect(companionFilters({ who: ["agent", "house"] }).who).toBe("agent");
  });
});

describe("who that leaves", () => {
  it("filters by who, searches name, bio and traits word by word whatever the accents, and sorts", () => {
    expect(names(trio.filter((c) => matchesWho(c, "on_show")))).toEqual(["Nell Hart"]);
    expect(names(trio.filter((c) => matchesWho(c, "agent")))).toEqual(["Dex Arlo"]);
    expect(trio.filter((c) => matchesWho(c, "all"))).toHaveLength(3);
    expect(matchesQuery(dex, "bakes 4am")).toBe(true);
    expect(matchesQuery(nell, "WITTY")).toBe(true);
    expect(matchesQuery(nell, "witty bakes")).toBe(false);
    const renee = person({ id: "renee", name: "Renée D'Aubigny" });
    expect(["renee", "Renée", "daubigny", "d'aubigny"].every((q) => matchesQuery(renee, q))).toBe(true);
    expect(names(sorted(trio, "az"))).toEqual(["Dex Arlo", "Nell Hart", "Sam Reyes"]);
    expect(sorted(trio, "newest")[0].id).toBe("dex");
    expect(sorted(trio, "suggested")).toEqual(trio);
  });

  it("looks for an emoji as it was typed, and for a name with dots in one piece", () => {
    const pair = [person({ id: "tj", name: "T.J. Moss", bio: "Plays 🎸 at weddings." }), person({ id: "ana", name: "Ana", bio: "Just tidy." })];
    const found = (q: string) => names(list(pair, { q }).people);

    expect([found("🎸"), found("T.J."), found("just, tidy!")]).toEqual([["T.J. Moss"], ["T.J. Moss"], ["Ana"]]);
    expect(found("!!!")).toEqual([]);
  });

  it("shows people as the page reads them, and finds them by that and by what they wrote", () => {
    const read = (c: CompanionListItem) => (c.id === "nell" ? { ...c, bio: "Vigila un museo.", traits: ["ingeniosa"] } : c);
    const found = (q: string) => companionsList(trio, companionFilters({ q }), read).people;

    expect(["museo", "ingeniosa", "witty", "nell vigila"].map((q) => names(found(q)))).toEqual(Array(4).fill(["Nell Hart"]));
    expect(found("witty")[0]).toMatchObject({ bio: "Vigila un museo.", traits: ["ingeniosa"] });
    expect(found("bakes")).toEqual([dex]);
  });

  it("offers only people with a face; yours always stay (2026-12-06)", () => {
    const [faceless, mine] = [person({ id: "f1", portrait: null }), person({ id: "m1", portrait: null, source: "yours" })];

    expect(pictured([faceless, mine, person({ id: "p1" })]).map((c) => c.id)).toEqual(["m1", "p1"]);
  });

  it("starts with six of the cast, once there are more than those to choose from", () => {
    const cast = crowd(9, { house: true });

    expect(castToStartWith([...crowd(3), ...cast])).toEqual(cast.slice(0, FEATURED_FACES));
    expect(castToStartWith(cast.slice(0, FEATURED_FACES))).toEqual([]);
  });
});

describe("a page at a time (2026-11-08 UI audit, item 4)", () => {
  it(`is ${COMPANIONS_PAGE} people, then as many again under them, and says how many of how many`, () => {
    const everyone = crowd(60);
    const first = list(everyone);

    expect(names(first.people)).toEqual(names(everyone.slice(0, 24)));
    expect(first).toMatchObject({ found: 60, total: 60 });
    expect(names(list(everyone, { page: "2" }).people)).toEqual(names(everyone.slice(0, 48)));
    // Past the end is the end.
    expect(list(everyone, { page: "99" }).people).toHaveLength(60);

    expect(browser(everyone)).toContain('<p class="companion-more"><button type="button" class="button secondary">Show 24 more</button> <span class="muted small">24 of 60 shown</span></p>');
    expect(browser(everyone, { page: "2" })).toContain('>Show 12 more</button> <span class="muted small">48 of 60 shown</span>');
    expect(tiles(browser(everyone, { page: "2" }))).toBe(48);
    expect(browser(crowd(24))).not.toContain("companion-more");
  });
});

describe("the list on the page (app/companion/CompanionBrowser.tsx)", () => {
  it("shows the filters it was asked for, with counts on the pills and tiles with badges", () => {
    const html = browser(trio, { who: "house", sort: "az" });

    expect(html).toMatch(/<button type="button" aria-pressed="true">House cast <span class="filter-n">1<\/span><\/button>/);
    expect(html).not.toContain(">Creators&#x27;");
    expect(html).toContain("1 of 3");
    expect(html).toContain("Nell Hart");
    expect(html).not.toContain("Dex Arlo");
    expect(html).toMatch(/<span class="chip"><svg class="icon"[^>]*aria-hidden="true">.*?<\/svg> On the show<\/span>/); // an icon, not 📺 (2026-11-08 UI audit)
    expect(html).toContain("27 · she/her");
    expect(html).toContain("Clear filters");
    expect(html).toContain('<option value="az" selected="">Sort: A to Z</option>');
  });

  it("is a real search form, so it answers before its script has loaded", () => {
    const html = browser(trio, { q: "bakes" });

    expect(html).toContain('<form class="companion-filters" role="search" action="/companion">');
    expect(html).toMatch(/<input type="search"[^>]* name="q"[^>]* value="bakes"\/>/);
    for (const name of ["pronouns", "sort"]) expect(html).toContain(`<select name="${name}">`);
    expect(html).toContain("Dex Arlo");
    expect(tiles(html)).toBe(1);
  });

  it("signed out, every tile asks to sign in; a filter nobody matches offers to clear it", () => {
    expect(browser([dex], {}, true)).toContain("Sign in to talk");
    expect(browser([dex], { q: "zzz" })).toContain("Nobody matches that");
  });

  it("has a menu only for what somebody here is, and keeps the one that was picked", () => {
    const real = [person({ id: "a" }), person({ id: "b" })];
    expect(browser(real)).not.toContain('<span class="sr-only">Style</span>');
    expect(browser(real)).not.toContain('<span class="sr-only">Type</span>');

    const mixed = [person({ id: "a" }), person({ id: "b", style: "anime", tags: ["cold"], status: "taken" }), person({ id: "c", style: "anime" })];
    expect(browser(mixed)).toContain('<option value="any" selected="">Any style</option><option value="realistic">Realistic</option><option value="anime">Anime</option>');
    expect(list(mixed)).toMatchObject({ types: ["any", "cold"], loves: ["any", "single", "taken"] });
    expect([tiles(browser(mixed, { style: "anime" })), tiles(browser(mixed, { style: "realistic" })), tiles(browser(mixed, { style: "watercolour" }))]).toEqual([2, 1, 3]);
    expect([tiles(browser(mixed, { type: "cold" })), tiles(browser(mixed, { love: "taken" }))]).toEqual([1, 1]);

    const none = browser(real, { style: "anime" });
    expect(tiles(none)).toBe(0);
    expect(none).toContain('<span class="sr-only">Style</span>');
  });

  it("says every choice in the reader's language: until 2026-12-29 a love life was in English, or, taken, as a name is", () => {
    const everyone = [...STATUSES.map(({ id }) => person({ id, status: id, style: "anime" })), ...tagsIn("type").map(({ id }) => person({ id, tags: [id] as CompanionListItem["tags"] }))];
    const html = inBrackets(createElement(CompanionBrowser, { list: list(everyone), filters: companionFilters({}) }));
    const choices = html.match(/<option.*?<\/option>/g) ?? [];

    expect(choices.length).toBeGreaterThan(20);
    expect(choices.flatMap((choice) => outsideBrackets(choice))).toEqual([]);
    // Asked for isn't enough: the catalogs have to have it (2.5D and 3D are the same everywhere).
    expect([...drawnTexts()].filter((text) => /\p{L}{2,}/u.test(text) && !(text in CATALOGS.es.client))).toEqual([]);
    expect(html).not.toContain("⟦Taken⟧");
  });
});

describe("everybody somebody could talk with (lib/companion.ts listCompanions)", () => {
  it("leaves nobody out, however many there are, and the page's search finds the last of them", async () => {
    await openCast(880);
    const house = HOUSE_CHARACTERS.length;
    const { cast } = await listCompanions(t.db, "a-viewer");

    expect(cast.filter((c) => c.id.startsWith("many-"))).toHaveLength(880);
    expect(cast.at(-1)?.name).toBe("Zoë Zimmer");

    const all = await page();
    expect(tiles(all)).toBe(COMPANIONS_PAGE);
    expect(all).toContain(`${880 + house} to choose from`);
    expect(all).not.toContain("Zoë Zimmer");

    for (const address of [{ q: "zoe zimmer" }, { q: "town clock" }]) {
      const found = await page(address);
      expect(found).toContain(`1 of ${880 + house}`);
      expect(found).toContain("<strong>Zoë Zimmer</strong>");
      expect(tiles(found)).toBe(1);
    }
  });

  it("never lists a private one, a premium one of the house, one that isn't open, or a deleted owner's; your own are first", async () => {
    await openCast(5);
    const me = crypto.randomUUID();
    await t.db.query("update characters set visibility = 'private' where id = 'many-1'");
    await t.db.query("update characters set companion_open = false where id = 'many-2'");
    await t.db.query("update characters set owner_id = $1 where id = 'many-3'", [DELETED_OWNER]);
    await t.db.query("update characters set owner_id = $1, companion_open = false, visibility = 'private' where id = 'many-4'", [me]);
    // The cast outlives the reset between tests.
    onTestFinished(async () => void (await t.db.query("update characters set premium_sku = null where id = 'house-nell'")));
    await t.db.query("update characters set premium_sku = 'pass' where id = 'house-nell'");

    const { yours, cast } = await listCompanions(t.db, me);
    const ids = cast.map((c) => c.id);
    expect(yours.map((c) => c.id)).toEqual(["many-4"]);
    expect(ids).toContain("many-5");
    for (const id of ["many-1", "many-2", "many-3", "many-4", "house-nell"]) expect(ids, id).not.toContain(id);

    // Somebody else, and somebody nobody knows yet, see nothing of mine.
    for (const viewer of ["someone-else", ""]) {
      const theirs = await listCompanions(t.db, viewer);
      expect([...theirs.yours, ...theirs.cast].some((c) => c.id === "many-4"), viewer).toBe(false);
    }
    expect(await page({ q: "Person 0004" }, signedInCookie(me))).toContain("Person 0004");
    expect(await page({ q: "Person 0004" })).toContain("Nobody matches that");
  });

  it("keeps every conversation on the page: past fifty, the oldest were neither in it nor in the list under it", async () => {
    const me = crypto.randomUUID();
    await openCast(55);
    await t.db.query(
      `insert into companion_threads (id, user_id, character_id, last_at)
       select 'thread-' || g, $1, 'many-' || g, now() - g * interval '1 hour' from generate_series(1, 55) g`,
      [me],
    );
    const mine = await page({}, signedInCookie(me));

    expect(mine.match(/companion-thread-row/g)).toHaveLength(55);
    expect(mine).toContain("<strong>Zoë Zimmer</strong>");
    expect(mine).toContain(`${HOUSE_CHARACTERS.length} to choose from`);
  });

  it("lists somebody once, as theirs, right after they brought them into their account", async () => {
    setSharedCacheForTests(true);
    await openCast(2);
    expect((await listCompanions(t.db, "")).cast.map((c) => c.id)).toContain("many-1");
    await t.db.query("update characters set owner_id = 'newcomer' where id = 'many-1'");

    const { yours, cast } = await listCompanions(t.db, "newcomer");
    expect(yours.map((c) => c.id)).toEqual(["many-1"]);
    expect(cast.map((c) => c.id)).not.toContain("many-1");
  });

  it("is one read for everybody, with nobody's own in it, and forgets somebody the moment they go private", async () => {
    setSharedCacheForTests(true);
    const me = crypto.randomUUID();
    const mine = signedInCookie(me);
    const made = async (name: string) => (await (await api.createCharacter(validCharacter({ name }), mine)).json()).id as string;
    const [open, kept] = [await made("Pell Ardent"), await made("Quill Ardent")];
    await t.db.query("update characters set companion_open = true, visibility = 'public' where id = $1", [open]);
    await t.db.query("update characters set companion_open = false, visibility = 'private' where id = $1", [kept]);

    const sent: string[] = [];
    const counting = { ...t.db, query: (sql: string, params?: unknown[]) => (sent.push(sql), t.db.query(sql, params as never)) } as unknown as Db;
    const reads = () => sent.filter((sql) => sql.includes("companion_open and")).length;
    const listed = async (viewer: string) => {
      const { yours, cast } = await listCompanions(counting, viewer);

      return [...yours, ...cast].flatMap((c) => (c.id === open || c.id === kept ? [c.name] : []));
    };

    // The first to ask is their owner: what's kept for the next one is still only what anybody may see.
    expect(await listed(me)).toEqual(["Pell Ardent", "Quill Ardent"]);
    expect([await listed(""), await listed(""), await listed("someone")]).toEqual([["Pell Ardent"], ["Pell Ardent"], ["Pell Ardent"]]);
    expect(reads()).toBe(1);

    // Whom you've talked with is up in your conversations, from the moment you did.
    const opened = await openThread(t.db, "someone", open, new Date());
    expect(opened.ok).toBe(true);
    expect([await listed("someone"), await listed("")]).toEqual([[], ["Pell Ardent"]]);
    expect(reads()).toBe(1);

    expect((await api.editCharacter(open, { visibility: "private" }, mine)).status).toBe(200);
    expect([await listed(""), await listed("someone-else")]).toEqual([[], []]);
  });
});

describe("the show's cast in the reader's language (lib/cast-words.ts)", () => {
  const nellBio = HOUSE_CHARACTERS.find((c) => c.id === "house-nell")!.bio;
  const shown = (text: string) => escapeHtml(text).replace(/'/g, "&#x27;");

  it.each(["es", "ja"] as const)("reads them in %s on their tiles, found by those words and by the English ones", async (lang) => {
    const t = tFor(lang);

    for (const q of [t(nellBio), nellBio]) {
      const found = await page({ q }, null, lang);
      expect(tiles(found), q).toBe(1);
      expect(found).toContain(`<p class="companion-tile-bio small">${shown(t(nellBio))}</p>`);
    }
  });

  it("reads them so in your conversations too, and leaves a person's own character as they wrote it", async () => {
    const me = crypto.randomUUID();
    await openCast(1);

    for (const id of ["house-nell", "many-1"]) expect((await openThread(t.db, me, id, new Date())).ok).toBe(true);
    await t.db.query("delete from companion_messages");

    const mine = await page({}, signedInCookie(me), "es");
    expect(mine).toContain(`<p class="muted small companion-card-line">${shown(tFor("es")(nellBio))}</p>`);
    expect(mine).toContain('<p class="muted small companion-card-line">Winds the town clock.</p>');
  });
});
