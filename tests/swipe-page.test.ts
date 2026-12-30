import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// The swipe and matches pages read the viewer from next/headers: hand them this cookie store.
const jar = vi.hoisted(() => ({ cookies: new Map<string, string>() }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (jar.cookies.has(name) ? { name, value: jar.cookies.get(name)! } : undefined) }),
  headers: async () => new Headers(),
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => ({ refresh() {}, push() {}, replace() {}, back() {}, prefetch() {} }),
}));
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { GET } from "@/app/api/swipes/route";
import I18nProvider from "@/app/I18nProvider";
import MatchesPage from "@/app/matches/page";
import SwipePage from "@/app/swipe/page";
import { CAST, castIn } from "@/lib/cast-words";
import { deckFiltersSaid } from "@/lib/deck-filters";
import { promptLabel } from "@/lib/extras";
import { LOCALE_COOKIE, LOCALES, type Locale } from "@/lib/i18n/locales";
import { LOCALE_HEADER } from "@/lib/i18n/paths";
import { tFor } from "@/lib/i18n/server";
import type { Words } from "@/lib/i18n/words";
import { wordsFile } from "@/lib/i18n/words-file";
import { deckFor, type DeckCard } from "@/lib/swipes";
import { tagById } from "@/lib/tags";
import { escapeHtml } from "@/lib/text";
import { twinsLast } from "@/lib/twins";
import { setSeasonCastForTests } from "@/lib/season-cast";
import { api, HOUSE_PARTNER_ID, newUserCookie, startTestDb, userIdOf, validCharacter } from "./helpers";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { CHARACTER_COOKIE } from "@/lib/current-character";
import { pairKey } from "@/lib/relationships";

// David, 2026-10-22: the swipe page picks whose deck it is the way /matches picks whose matches, with your characters'
// faces instead of a drop-down, and a taken one (in a relationship, wanting one partner) easy to tell apart. Since
// 2026-11-18 those faces live in the header's picker (app/CharacterPicker.tsx), and the deck follows it; on a phone the
// deck's slim bar carries the same picker, since the header isn't there.
let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
  jar.cookies.clear();
  setSeasonCastForTests([HOUSE_PARTNER_ID]);
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => {
  setSeasonCastForTests(null);
  vi.restoreAllMocks();
});

const PROFILE = {
  prompts: [
    { id: "simple_pleasures", answer: "A window seat and nowhere to be." },
    { id: "geek_out", answer: "Old maps, and the places on them that don't exist any more." },
  ],
  hobbies: ["Hiking", "Old maps"],
};

async function make(name: string, cookie: string, extra: Record<string, unknown> = {}) {
  const res = await api.createCharacter(validCharacter({ name, open_to_dates: true, extras: PROFILE, ...extra }), cookie);
  return (await res.json()).id as string;
}

/** An owner with two characters, each with a dating profile: Wren, and Lexi (the newer one), who's taken by Dex. */
async function ownerWithATakenOne() {
  const owner = newUserCookie();
  const wren = await make("Wren Kestrel", owner);
  const lexi = await make("Lexi Moreau", owner);
  await t.db.query(`update characters set created_at = created_at + interval '1 minute' where id = $1`, [lexi]); // the newest: first in the row
  expect((await api.editCharacter(lexi, { partner_style: "one" }, owner)).status).toBe(200);
  const dex = await make("Dex Marlow", newUserCookie());
  const [lo, hi] = [lexi, dex].sort();
  // computed_at set, so the graph doesn't recompute this hand-made edge from (no) episodes.
  await t.db.query(`insert into relationships (character_a, character_b, dates, second_dates, stage, computed_at) values ($1, $2, 3, 2, 'dating', now())`, [lo, hi]);
  jar.cookies.clear();
  jar.cookies.set(owner.split("=")[0], owner.split("=")[1]);
  return { owner, wren, lexi, dex };
}

const swipePage = async (character?: string) => renderToStaticMarkup(await SwipePage({ searchParams: Promise.resolve(character ? { character } : {}) }));
/** The faces in the slim bar's picker, in order. */
const tiles = (html: string) => [...html.matchAll(/<button[^>]*class="char-picker-tile[^"]*"[^>]*>.*?<\/button>/g)].map((m) => m[0]);
/** One face in the bar's picker, by its short name. */
const tile = (html: string, first: string) => tiles(html).find((t) => t.includes(`>${first}<`)) ?? "";

describe("the swipe page: whose deck, as faces", () => {
  it("follows the header: the bar carries the same picker, a taken one dimmed and tagged, and with nobody remembered it opens on one that can swipe", async () => {
    const { wren, lexi } = await ownerWithATakenOne();
    const html = await swipePage();
    // No character menu: the only menus are the deck's filters (app/swipe/DeckFilterForm.tsx).
    expect(html.replace(/<details class="deck-filters[\s\S]*?<\/details>/g, "")).not.toContain("<select");
    expect(html).not.toContain("character-tabs");
    // One picker, in the phone's slim bar (the header's own is the layout's); it names whose deck it is.
    expect(html.match(/class="char-picker char-picker--bar"/g)).toHaveLength(1);
    expect(html).toContain('<span class="char-picker-name">Wren</span>');
    const lexiFace = tile(html, "Lexi");
    expect(lexiFace).toContain('class="char-picker-tile is-taken"');
    expect(lexiFace).toContain('aria-label="Lexi: taken (dating Dex)"');
    expect(lexiFace).toContain(">💍 Taken<");
    // Lexi is the newer one (first among the faces), but she can't swipe: without one asked for or remembered, the
    // deck opens on Wren, and says so to the header.
    expect(tiles(html).map((t) => (t.includes(">Lexi<") ? "lexi" : "wren"))).toEqual(["lexi", "wren"]);
    expect(tile(html, "Wren")).toContain('aria-current="true"');
    expect(tile(html, "Wren")).not.toContain("Taken");
    expect(html).toMatch(/Who should <button type="button" class="heading-switch"[^>]*>Wren<\/button> meet\?/);
    expect(html).not.toContain("can&#x27;t swipe right now");
    expect(wren).not.toBe(lexi);
  });

  it("the one remembered in the header wins even when it's taken: the deck says why, and offers another", async () => {
    const { lexi } = await ownerWithATakenOne();
    jar.cookies.set(CHARACTER_COOKIE, lexi);
    const html = await swipePage();
    expect(html).toContain('<span class="char-picker-name">Lexi</span>');
    expect(html).toContain("Lexi can&#x27;t swipe right now");
    expect(html).toContain('<button type="button" class="button secondary" aria-haspopup="dialog">Swipe for another of yours</button>');
  });

  it("a card that reads like your own character says so on the web too, and twins go to the end of the page (#426 on the web)", async () => {
    const owner = newUserCookie();
    const mine = await make("Ambrose Fenn", owner, { bio: "Runs a 24-hour library for insomniac poets. Knows which books are sleeping." });
    // Someone else's character made from the same words; the house cast member is the only other card, so both render.
    await make("Seraphina Fenn", newUserCookie(), { bio: "Runs a 24-hour library for insomniac poets. Knows which books are sleeping." });
    jar.cookies.clear();
    jar.cookies.set(owner.split("=")[0], owner.split("=")[1]);
    const html = await swipePage(mine);
    expect(html).toContain("Seraphina Fenn");
    expect(html).toContain("Reads a lot like your own character");
    expect(html).toContain('class="swipe-twin"');
    // The order is the pure rule's (lib/twins.ts twinsLast): twins after everyone else, their line on them.
    const cards = [{ id: "a" }, { id: "twin" }, { id: "b" }, { id: "twin2" }];
    const twins = new Map([["twin", "the same bio"], ["twin2", "the same prompts"]]);
    expect(twinsLast(cards, twins).map((c) => `${c.id}${c.reads_like_yours ? "*" : ""}`)).toEqual(["a", "b", "twin*", "twin2*"]);
    expect(twinsLast(cards, new Map()).map((c) => c.id)).toEqual(["a", "twin", "b", "twin2"]);
  });

  it("a taken one stays a choice: asked for in the address, it shows why it can't swipe", async () => {
    const { lexi } = await ownerWithATakenOne();
    const html = await swipePage(lexi);
    expect(tile(html, "Lexi")).toContain('aria-current="true"');
    expect(html).toContain("Lexi can&#x27;t swipe right now");
    expect(html).toContain("Lexi is with someone and wants one partner");
  });

  it("one character: no picker, just its name", async () => {
    const owner = newUserCookie();
    await make("Wren Kestrel", owner);
    jar.cookies.set(owner.split("=")[0], owner.split("=")[1]);
    const html = await swipePage();
    expect(html).not.toContain("char-picker");
    expect(html).not.toContain("heading-switch");
    expect(html).toContain('<span class="swipe-topbar-name">Wren</span>');
    expect(html).toContain("Who should Wren meet?");
  });

  // David, 2026-11-11: new matches "didn't appear", and "Show N that didn't work out" mixed them back in with everyone
  // instead of filtering. Now two tabs, one list at a time, each pass saying whose it was, and nothing filed away unseen.
  it("/matches files the ones that didn't work out under their own tab, says why, and never before they're seen", async () => {
    const owner = newUserCookie();
    const wren = await make("Wren Kestrel", owner);
    const other = async (name: string, yes: { wren: boolean | null; them: boolean | null }) => {
      const id = await make(name, newUserCookie());
      const [lo, hi] = [wren, id].sort();
      const [yesLo, yesHi] = lo === wren ? [yes.wren, yes.them] : [yes.them, yes.wren];
      // Past the wait for texts (talk, then decide), so the answers show.
      await t.db.query(`insert into matches (character_lo, character_hi, yes_lo, yes_hi, matched_at) values ($1, $2, $3, $4, now() - interval '3 hours')`, [lo, hi, yesLo, yesHi]);
      return { id, lo, hi };
    };
    await other("Bo Quill", { wren: true, them: true }); // open: a date both want
    await other("Cy Marr", { wren: true, them: false }); // Cy passed, seen: filed away
    await other("Di Vale", { wren: false, them: true }); // Wren passed, seen: filed away
    const ed = await other("Ed Fenn", { wren: true, them: false }); // Ed passed, but the match is still unseen
    await t.db.query(`insert into notifications (id, user_id, kind, title, link) values ('n-ed', $1, 'matched', 'New match', $2)`, [userIdOf(owner), `/messages/${ed.lo}/${ed.hi}`]);
    jar.cookies.set(owner.split("=")[0], owner.split("=")[1]);
    const page = async (q: { show?: string; all?: string } = {}) => renderToStaticMarkup(await MatchesPage({ searchParams: Promise.resolve({ character: wren, ...q }) }));
    const shows = (html: string, name: string) => html.includes(`>${name}</span>`) || html.includes(`>${name}</strong>`);

    const open = await page();
    expect(["Bo", "Ed"].filter((n) => shows(open, n))).toEqual(["Bo", "Ed"]);
    expect(["Cy", "Di"].filter((n) => shows(open, n))).toEqual([]);
    expect(open).toContain('<nav class="tabs matches-filter" aria-label="Which matches">');
    expect(open).toMatch(/aria-current="page"[^>]*>Open · 2</);
    expect(open).toContain(`href="/matches?character=${wren}&amp;show=over#messages-title">Didn&#x27;t work out · 2<`);
    expect(open).toContain('title="Ed passed"'); // still here while unseen, with why on it

    const over = await page({ show: "over" });
    expect(["Cy", "Di"].filter((n) => shows(over, n))).toEqual(["Cy", "Di"]);
    expect(["Bo", "Ed"].filter((n) => shows(over, n))).toEqual([]); // only the ones that didn't work out
    expect(over).toContain("Cy passed");
    expect(over).toContain("Wren passed");
    expect(over).toContain("Matched, no texts");
    expect(over).toMatch(/aria-current="page"[^>]*>Didn&#x27;t work out · /);
    // The old link (?all=1) opens the same list.
    const legacy = await page({ all: "1" });
    expect(["Cy", "Di"].filter((n) => shows(legacy, n))).toEqual(["Cy", "Di"]);

    // Once Ed's match is seen, it's filed away too.
    await t.db.query(`update notifications set read_at = now() where id = 'n-ed'`);
    expect(shows(await page(), "Ed")).toBe(false);
    expect(shows(await page({ show: "over" }), "Ed")).toBe(true);
  });

  it("/matches shows no filter while nothing has been filed away", async () => {
    const owner = newUserCookie();
    const wren = await make("Wren Kestrel", owner);
    const bo = await make("Bo Quill", newUserCookie());
    const [lo, hi] = [wren, bo].sort();
    await t.db.query(`insert into matches (character_lo, character_hi, yes_lo, yes_hi, matched_at) values ($1, $2, true, true, now() - interval '3 hours')`, [lo, hi]);
    jar.cookies.set(owner.split("=")[0], owner.split("=")[1]);
    const html = renderToStaticMarkup(await MatchesPage({ searchParams: Promise.resolve({ character: wren }) }));
    expect(html).not.toContain("matches-filter");
    expect(html).toContain(">Bo</span>");
  });

  it("/matches follows the header's character, never the one with news (the header's dot says where that is)", async () => {
    const { owner, wren, lexi, dex } = await ownerWithATakenOne();
    const [lo, hi] = pairKey(lexi, dex);
    await t.db.query(`insert into notifications (id, user_id, kind, title, link) values (gen_random_uuid()::text, $1, 'texted', 'n', $2)`, [userIdOf(owner), `/messages/${lo}/${hi}`]);
    jar.cookies.set(CHARACTER_COOKIE, wren);
    const html = renderToStaticMarkup(await MatchesPage({ searchParams: Promise.resolve({}) }));
    expect(html).not.toContain("character-tabs");
    // The heading names whose matches these are, and its name opens the header's picker.
    // The name and its 's kept together (2026-11-20 mobile audit, B2).
    expect(html).toMatch(/<span class="heading-switch-keep"><button type="button" class="heading-switch"[^>]*>Wren<\/button>&#x27;s<\/span> matches/);
    expect(html).toContain(`href="/swipe?character=${wren}"`);
    // The address still wins.
    const asked = renderToStaticMarkup(await MatchesPage({ searchParams: Promise.resolve({ character: lexi }) }));
    expect(asked).toMatch(/class="heading-switch"[^>]*>Lexi</);
  });

  // UX audit 2026-11-22: "No matches yet for Orrin" while two of the owner's other characters had live matches.
  it("/matches with nobody for this one leads to the owner's others that have someone", async () => {
    const owner = newUserCookie();
    const wren = await make("Wren Kestrel", owner);
    const lexi = await make("Lexi Moreau", owner);
    const bo = await make("Bo Quill", newUserCookie());
    const [lo, hi] = [wren, bo].sort();
    await t.db.query(`insert into matches (character_lo, character_hi, yes_lo, yes_hi, matched_at) values ($1, $2, true, true, now() - interval '3 hours')`, [lo, hi]);
    jar.cookies.set(owner.split("=")[0], owner.split("=")[1]);
    const html = renderToStaticMarkup(await MatchesPage({ searchParams: Promise.resolve({ character: lexi }) }));
    expect(html).toContain("No matches yet for Lexi");
    expect(html).toContain(`Your other character has matches: <a href="/matches?character=${wren}">Wren</a>.`);
    // One who has someone points nowhere else.
    const own = renderToStaticMarkup(await MatchesPage({ searchParams: Promise.resolve({ character: wren }) }));
    expect(own).not.toContain("matches-elsewhere");
  });
});

// 2026-11-14 design audit: without a character, /swipe was a sentence, a button and four small faces. Now a real deck
// card from this season's cast to try, which sends nothing, and Make a character once it's swiped.
describe("the swipe page without a character: a demo card", () => {
  const house = HOUSE_CHARACTERS[0];

  it("deals one of this season's cast as a real deck card, with Pass, Like and the way to a real deck", async () => {
    const html = await swipePage();
    expect(html).toContain('class="swipe-deck swipe-demo"');
    expect(html).toContain(`aria-label="${house.name}, ${house.age}"`);
    expect(html).toContain('class="swipe-card swipe-top');
    expect(html).toContain(`aria-label="Pass on ${house.name}"`);
    expect(html).toContain(`aria-label="Like ${house.name}"`);
    expect(html).toContain(">On the show this season<");
    expect(html).toContain('href="/create?next=%2Fswipe"');
    expect(html).toContain("Match before you date");
    // Not the full-screen deck: a visitor keeps the site's header and footer.
    expect(html).not.toContain("swipe-fullscreen");
  });

  it("the profile that scrolls inside the card is reachable by keyboard, and the card peeking behind is never read or reached", async () => {
    const html = await swipePage();
    const top = html.slice(html.indexOf('class="swipe-card swipe-top'));
    expect(top).toMatch(/class="swipe-body" role="region" aria-label="[^"]+ profile" tabindex="0"/);
    const behind = html.match(/<article class="swipe-card swipe-next"[^>]*>/)?.[0];
    if (behind) {
      expect(behind).toContain('aria-hidden="true"');
      expect(behind).toContain('inert=""');
    }
  });

  it("the demo deck never calls the API: no fetch, no /api path, and the prompt names who likes back", () => {
    const src = readFileSync(join(__dirname, "..", "app", "swipe", "DemoDeck.tsx"), "utf8");
    const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    expect(code).not.toMatch(/\bfetch\s*\(/);
    expect(code).not.toMatch(/\/api\//);
    expect(code).not.toMatch(/sendBeacon|XMLHttpRequest|useRouter|"use server"/);
    expect(code).toContain("Make a character to swipe for real — {name} likes back.");
  });
});

// The cards you swipe were in English in every language until 2026-12-30 (docs/i18n.md).
describe("the swipe page in another language", () => {
  const OTHERS = LOCALES.filter((lang) => lang !== "en");
  const house = CAST.find((c) => c.id === HOUSE_PARTNER_ID)!;
  /** A text as the page's HTML holds it. */
  const shown = (text: string): string => escapeHtml(text).replace(/'/g, "&#x27;");
  const inWords = (locale: Locale): Words => ({ t: tFor(locale), locale });

  const pageIn = async (locale: Locale, character?: string): Promise<string> => {
    jar.cookies.set(LOCALE_COOKIE, locale);

    const children = await SwipePage({ searchParams: Promise.resolve(character ? { character } : {}) });

    return renderToStaticMarkup(createElement(I18nProvider, { locale, words: wordsFile(locale)?.path ?? null, children }));
  };

  it.each(OTHERS)("deals a visitor one of the show's own in %s: what they do, their answers, what they're into and looking for", async (lang) => {
    const html = await pageIn(lang);
    const said = castIn(tFor(lang), house);
    const { occupation, hobbies = [], prompts = [] } = said.extras;

    for (const words of [said.bio, said.want, occupation!, ...hobbies, ...prompts.flatMap(({ id, answer }) => [tFor(lang)(promptLabel(id)), answer])]) expect(html, words).toContain(shown(words));

    for (const words of [house.bio, house.want, house.extras.occupation!]) expect(html, words).not.toContain(shown(words));
  });

  it("says why a card is there and whether a like will be answered, on the page and in the cards it asks for next", async () => {
    const owner = newUserCookie();
    const both = { ...PROFILE, hobbies: ["Baking", "Old maps"], facts: [{ label: "Collects", value: "Tide tables" }] };
    const wren = await make("Wren Kestrel", owner, { extras: { ...both, drawn_to: ["werewolf"] } });
    const lon = await make("Lon Howl", newUserCookie(), { extras: { ...both, kind: "werewolf" } });

    const dealt = async (words?: Words) => {
      const deck = await deckFor(t.db, userIdOf(owner), wren, undefined, { words });

      if (!deck.ok) throw new Error(deck.message);

      return deck.cards.find((c) => c.id === lon)!;
    };

    const card = await dealt(inWords("de"));

    expect(card).toMatchObject({ kind: "🐺 Werwolf", replies_note: "Der Creator war vor Kurzem hier.", facts: ["Sammelt: Tide tables"] });
    expect(card.interests).toEqual(["Backen", "Old maps"]);
    expect(card.why).toEqual(expect.arrayContaining(["beide mögen Backen und old maps", "etwas gemeinsam (Sammelt: Tide tables)", "Wren hat eine Schwäche für Werwölfe"]));
    // The score is the same whoever reads it, and an agent's deck is in English.
    expect(await dealt()).toMatchObject({ kind: "🐺 Werewolf", replies_note: "Its creator was here recently.", facts: ["Collects: Tide tables"] });
    expect((await dealt()).why).toEqual(expect.arrayContaining(["you both love baking and old maps", "you both: collects Tide tables", "Wren is drawn to werewolves"]));

    const next = async (headers: Record<string, string>) => {
      const res = await GET(new Request(`http://localhost/api/swipes?character_id=${wren}`, { headers: { cookie: owner, ...headers } }));

      return ((await res.json()) as { cards: DeckCard[] }).cards.find((c) => c.id === lon)!;
    };

    expect((await next({ [LOCALE_HEADER]: "de" })).why).toEqual(card.why);
    expect((await next({ "accept-language": "de" })).kind).toBe("🐺 Werewolf");
  });

  it("marks no human as one, in any language", async () => {
    const owner = newUserCookie();
    const wren = await make("Wren Kestrel", owner);
    await make("Pim Alder", newUserCookie(), { extras: { ...PROFILE, kind: "human" } });
    jar.cookies.set(owner.split("=")[0], owner.split("=")[1]);

    for (const lang of LOCALES) expect(await pageIn(lang, wren), lang).not.toContain('<span class="badge">🧑');
  });

  it("says why one can't swipe, what a profile still needs, and what an empty deck was asked for", async () => {
    const { lexi, owner } = await ownerWithATakenOne();
    expect(await pageIn("es", lexi)).toContain("Lexi está con alguien y quiere una sola pareja");

    const bare = await make("Bare Fenn", owner, { extras: {} });
    const html = await pageIn("es", bare);
    expect(html).toContain("<li>2 preguntas respondidas más</li>");
    expect(html).not.toContain("more answered");

    const asked = { made_by: "human", style: "anime", kind: "fae", type: "sweet" } as const;
    expect(deckFiltersSaid(asked, tagById, inWords("es"))).toBe("hechos por personas, anime, hada, un amor");
    expect(deckFiltersSaid(asked, tagById)).toBe("made by people, anime, fae, sweetheart");
  });
});
