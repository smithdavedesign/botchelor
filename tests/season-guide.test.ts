// A closed season's episode guide (lib/season-guide.ts; Dave, 2026-12-30): the cut, the list that tells no ending, an
// episode's beats, the season's page, which leads with the episodes and folds the finale under them, and the viewer's
// own calls on each ending, kept on their device.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, has: () => false, getAll: () => [] }),
  headers: async () => new Headers(),
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => ({ refresh() {}, push() {}, replace() {}, back() {}, prefetch() {} }),
}));
import type { ReactNode } from "react";
import { prerender } from "react-dom/static";
import type { Turn } from "@/lib/conversation";
import { tFor } from "@/lib/i18n/server";
import { cutSeason, GUIDE_DATES, GUIDE_EPISODES, GUIDE_VERSION, guideEpisode, quotesOf, seasonGuide, type CutDate } from "@/lib/season-guide";
import { getSeasonRecap } from "@/lib/season-recap";
import { callsOn, saveCall, scoreOf, seasonCalls, settleCall } from "@/app/shows/botchelor/[slug]/watched-store";
import { startTestDb } from "./helpers";

const OCTOBER = "2026-10-19";
const START = new Date(`${OCTOBER}T00:00:00Z`);
/** A moment of the season: its day counted from 1, and the hour. */
const on = (day: number, hour = 12) => new Date(START.getTime() + (day - 1) * 86_400_000 + hour * 3_600_000);
const date = (id: string, a: string, b: string, day: number, opts: { calls?: number; hour?: number } = {}): CutDate => ({ id, a, b, at: on(day, opts.hour), calls: opts.calls ?? 0 });
const dayOf = (d: CutDate) => Math.floor((d.at.getTime() - START.getTime()) / 86_400_000) + 1;

describe("the cut (cutSeason)", () => {
  const cast = new Set(["juniper", "nell"]);

  it("follows the couples who met again, the one with the most dates first, and fills each episode with the most-called one-offs of its stretch", () => {
    const dates = [
      date("cs1", "chud", "sable", 1, { hour: 9 }),
      date("jn1", "juniper", "nell", 1, { hour: 10 }),
      date("x1", "moss", "odalys", 1, { hour: 11, calls: 5 }),
      date("x2", "pilar", "tobias", 1, { hour: 13 }),
      date("cs2", "sable", "chud", 2),
      date("jn2", "nell", "juniper", 4, { hour: 9 }),
      date("x3", "dorian", "lee", 4, { hour: 10, calls: 2 }),
      date("cs3", "chud", "sable", 5),
      date("jn3", "juniper", "nell", 8),
      date("cs4", "chud", "sable", 9),
      date("cs5", "chud", "sable", 10),
    ];
    const cut = cutSeason(dates, cast, START);
    // Five dates outrank two of the cast with three, so the busier couple names each episode; each couple once before
    // either again; then the one-offs, the most called first, and the one nobody called left out by nothing but room.
    expect(cut).toEqual([
      { lead: "cs1", dates: ["cs1", "jn1", "x1", "cs2", "jn2", "x3"] },
      { lead: "cs3", dates: ["cs3", "jn3", "cs4", "cs5"] },
    ]);
    expect(cutSeason([...dates].reverse(), cast, START)).toEqual(cut);
    // Level on dates, the cast's couple leads.
    expect(cutSeason(dates.slice(0, 9), cast, START)[0].lead).toBe("jn1");
  });

  it("shows every date of the couples a small season follows, closing an episode in the middle of a busy day to do it", () => {
    // October's shape: one couple meets again and again inside a day or two.
    const dates = [
      date("cs1", "chud", "sable", 1, { hour: 1 }),
      date("cs2", "chud", "sable", 1, { hour: 2 }),
      date("x1", "moss", "odalys", 1, { hour: 3, calls: 3 }),
      date("cs3", "chud", "sable", 1, { hour: 4 }),
      date("cs4", "chud", "sable", 1, { hour: 5 }),
      date("cs5", "chud", "sable", 1, { hour: 6 }),
      date("cs6", "chud", "sable", 1, { hour: 7 }),
      date("jn1", "juniper", "nell", 1, { hour: 8 }),
      date("cs7", "chud", "sable", 2),
      date("x2", "pilar", "tobias", 3, { hour: 1 }),
      date("jn2", "juniper", "nell", 3, { hour: 2 }),
      date("cs8", "chud", "sable", 3, { hour: 3 }),
      date("cs9", "chud", "sable", 4),
    ];
    const cut = cutSeason(dates, cast, START);
    expect(cut).toEqual([
      { lead: "cs1", dates: ["cs1", "cs2", "x1", "cs3", "cs4"] },
      { lead: "cs5", dates: ["cs5", "cs6", "jn1", "cs7"] },
      // A new day starts the third, so the one-off earlier that day is in it.
      { lead: "cs8", dates: ["x2", "jn2", "cs8", "cs9"] },
    ]);
    const shown = cut.flatMap((e) => e.dates);
    for (const d of dates) if (d.id.startsWith("cs") || d.id.startsWith("jn")) expect(shown, d.id).toContain(d.id);
  });

  it("keeps a big season's days whole, never cuts more than ten episodes of six dates, and gives no couple a whole episode", () => {
    const dates: CutDate[] = [];
    for (let day = 1; day <= 30; day++) {
      dates.push(date(`jn${day}`, "juniper", "nell", day, { hour: 1 }));
      if (day % 2) dates.push(date(`cs${day}`, "chud", "sable", day, { hour: 2 }));
      for (let i = 0; i < 10; i++) dates.push(date(`x${day}-${i}`, `p${day}-${i}`, `q${day}-${i}`, day, { hour: 3 + i, calls: i }));
    }
    const byId = new Map(dates.map((d) => [d.id, d]));
    const cut = cutSeason(dates, cast, START);
    expect(cut).toHaveLength(GUIDE_EPISODES);
    const shown = cut.flatMap((e) => e.dates);
    expect(new Set(shown).size).toBe(shown.length);
    let through = 0;
    for (const e of cut) {
      const days = e.dates.map((id) => dayOf(byId.get(id)!));
      expect(e.dates.length).toBeLessThanOrEqual(GUIDE_DATES);
      // The couple with the most dates names the episode.
      expect(e.lead).toMatch(/^jn/);
      expect(days).toEqual([...days].sort((x, y) => x - y));
      expect(days[0]).toBeGreaterThan(through);
      through = days[days.length - 1];
      // Both couples are in every episode, and the storylines never take more than their four dates of the six.
      expect(e.dates.some((id) => id.startsWith("cs"))).toBe(true);
      expect(e.dates.filter((id) => /^(jn|cs)/.test(id)).length).toBeLessThanOrEqual(4);
      // The rest of the room goes to the most called.
      expect(e.dates.some((id) => id.endsWith("-9"))).toBe(true);
    }
  });

  it("shares the dates out in order when nobody met twice, and cuts nothing from nothing", () => {
    const dates = Array.from({ length: 14 }, (_, i) => date(`d${String(i).padStart(2, "0")}`, `a${i}`, `b${i}`, i + 1));
    const cut = cutSeason(dates, cast, START);
    expect(cut.map((e) => e.dates.length)).toEqual([5, 5, 4]);
    expect(cut.flatMap((e) => e.dates)).toEqual(dates.map((d) => d.id));
    expect(cutSeason([], cast, START)).toEqual([]);
  });
});

describe("the lines an episode quotes (quotesOf)", () => {
  const line = (act: number, side: "a" | "b", dialogue: string, interest: number): Turn => ({ act, side, dialogue, action: "", emotion: "warm", interest });
  const turns = [line(0, "a", "Hello there.", 0.2), line(0, "b", "I brought the wrong map.", 0.6), line(1, "a", "Tell me the truth. Is the soup a crime?", 0.5), line(1, "b", "It is.", 0.4), line(2, "a", "Then we walk.", 0.9), line(2, "b", "", 1)];

  it("takes each act's line its speaker was most taken with, and the best line in place of the line it's from", () => {
    expect(quotesOf(turns, "Is the soup a crime?").map((q) => q.text)).toEqual(["I brought the wrong map.", "Is the soup a crime?", "Then we walk."]);
    expect(quotesOf(turns, null).map((q) => q.text)).toEqual(["I brought the wrong map.", "Tell me the truth. Is the soup a crime?", "Then we walk."]);
  });

  it("keeps the best line when a longer date has more acts than quotes", () => {
    const long = [...turns, line(3, "b", "One more act.", 0.95), line(4, "a", "And another.", 0.1)];
    expect(quotesOf(long, "Is the soup a crime?").map((q) => q.text)).toEqual(["Is the soup a crime?", "Then we walk.", "One more act."]);
    expect(quotesOf([], "anything")).toEqual([]);
  });
});

describe("a closed season's guide", () => {
  let t: Awaited<ReturnType<typeof startTestDb>>;
  const [J, N, S] = ["house-juniper", "house-nell", "house-sable"];
  const transcript: Partial<Turn>[] = [
    { act: 0, side: "a", dialogue: "Is that a telescope or a threat?", action: "squints", emotion: "curious", interest: 0.6 },
    { act: 1, side: "b", dialogue: "It only ever finds the one star. Loyal, or bored.", action: "", emotion: "warm", interest: 0.7 },
    { act: 2, side: "a", dialogue: "Then we keep it company.", action: "", emotion: "smitten", interest: 0.9 },
  ];
  async function aired(id: string, a: string, b: string, day: number, ending: string, more: { title?: string; venue?: string; shared?: boolean } = {}) {
    await t.db.query(
      `insert into episodes (id, creator_id, character_a, character_b, setting, goals, scenes, twist, finale, ending, seed, status, visibility, revealed_at, transcript, sides, setup, best_line, confessionals, confessionals_shared, title)
       values ($1, 'u-show', $2, $3, $4, '[]'::jsonb, '[]'::jsonb, $5, $6, $7, 1, 'ready', 'public', $8, $9::jsonb, '[]'::jsonb, $10::jsonb, 'Loyal, or bored.', $11::jsonb, $12, $13)`,
      [id, a, b, `The hill, for ${id}`, `The twist of ${id}`, `The close of ${id}`, ending, on(day).toISOString(), JSON.stringify(transcript), JSON.stringify({ venue: more.venue ?? "stargazing_hill" }), JSON.stringify([`To camera, the first of ${id}`, `To camera, the second of ${id}`]), more.shared ?? false, more.title ?? null],
    );
  }
  /** The page rendered to the end, as the server streams it (its async parts suspend). */
  async function render(el: ReactNode): Promise<string> {
    const { prelude } = await prerender(el);
    return (await new Response(prelude).text()).replace(/<!-- -->/g, "");
  }

  beforeAll(async () => {
    t = await startTestDb();
    for (const [id, name] of [["u-chud", "Chud the crusher"], ["u-moss", "Moss Underbridge"]]) {
      await t.db.query(
        `insert into characters (id, owner_id, is_house, name, age, bio, traits, want, dealbreaker, visibility, open_to_dates, created_via)
         values ($1, $2, false, $3, 30, 'Somebody with a story.', '["bold","warm","odd"]'::jsonb, 'love', 'rudeness', 'public', true, 'web')`,
        [id, `owner-of-${id}`, name],
      );
    }
    await t.db.query(`insert into season_casts (season_id, character_id, slot, source) values ($1, $2, 0, 'dealt'), ($1, $3, 1, 'dealt')`, [OCTOBER, J, N]);
    await aired("cs1", "u-chud", S, 1, "second_date");
    await aired("jn1", J, N, 2, "second_date", { title: "Karaoke for two", venue: "jazz_bar" });
    await aired("x1", "u-moss", J, 3, "disaster");
    await aired("jn2", N, J, 5, "disaster");
    await aired("cs2", S, "u-chud", 6, "friends");
    await aired("jn3", J, N, 9, "friends");
    await aired("cs3", "u-chud", S, 10, "second_date");
    for (const viewer of ["v1", "v2"]) await t.db.query(`insert into predictions (episode_id, user_id, pick) values ('x1', $1, 'friends')`, [viewer]);
  }, 60_000);
  afterAll(async () => {
    await t.close();
  });

  it("has no guide until the finale is frozen, then lists its episodes without a word of how any date ended", async () => {
    expect(await seasonGuide(t.db, OCTOBER)).toEqual([]);
    expect((await getSeasonRecap(t.db, OCTOBER)).status).toBe("closed");
    const guide = await seasonGuide(t.db, OCTOBER);
    expect(guide.map((e) => ({ n: e.n, title: e.title, venue: e.venue, days: e.days, lead: e.lead.id, dates: e.dates.map((d) => d.id) }))).toEqual([
      { n: 1, title: "Karaoke for two", venue: "jazz_bar", days: [1, 5], lead: "jn1", dates: ["cs1", "jn1", "x1", "jn2"] },
      { n: 2, title: "A hill above the city, for the stars", venue: "stargazing_hill", days: [6, 10], lead: "jn3", dates: ["cs2", "jn3", "cs3"] },
    ]);
    const said = JSON.stringify(guide);
    for (const spoiler of ["second_date", "disaster", "friends", "The close of", "The twist of", "To camera"]) expect(said, spoiler).not.toContain(spoiler);
  });

  it("is cut once: a date that turns up later changes no episode", async () => {
    const before = await seasonGuide(t.db, OCTOBER);
    await aired("late", J, N, 3, "second_date");
    expect(await seasonGuide(t.db, OCTOBER)).toEqual(before);
    const kept = (await t.db.query<{ guide: { v: number; episodes: unknown[] } }>(`select guide from season_recaps where season_id = $1`, [OCTOBER])).rows[0].guide;
    expect(kept).toMatchObject({ v: GUIDE_VERSION, episodes: [{ lead: "jn1" }, { lead: "jn3" }] });
  });

  it("plays an episode beat by beat: each date's place, its lines, its twist, the takes that may be shown, then how it ended", async () => {
    const ep = (await guideEpisode(t.db, OCTOBER, 1))!;
    expect(ep).toMatchObject({ n: 1, title: "Karaoke for two", next: 2 });
    const kickers = ep.beats.map((b) => b.kicker);
    // The first episode has nothing to look back on.
    expect(kickers[0]).toBe("The date: Chud and Sable");
    expect(kickers.at(-1)).toBe("Next time");
    expect(ep.beats.at(-1)!.lines).toEqual(["Sable and Chud", "Juniper and Nell"]);
    const karaoke = ep.beats.filter((b) => b.href === "/episodes/jn1?play=1");
    expect(karaoke.map((b) => b.kicker)).toEqual(["The date: Juniper and Nell", "Juniper", "Nell", "Juniper", "The twist", "To camera", "To camera", "Call it", "How it ended"]);
    expect(karaoke[0].lines).toEqual(["Karaoke for two", "The hill, for jn1"]);
    expect(karaoke[0].backdrop).toMatch(/^\/cast\/venue-jazz_bar-/);
    expect(karaoke[2].lines).toEqual(["“Loyal, or bored.”"]);
    expect(karaoke.at(-1)!.lines).toEqual(["A second date", "The close of jn1"]);
    // A person's own character's take stays theirs until they share it; the house's is the show's.
    const beach = ep.beats.filter((b) => b.href === "/episodes/cs1?play=1" && b.kicker === "To camera");
    expect(beach.map((b) => b.lines[0])).toEqual(["“To camera, the second of cs1”"]);
    await t.db.query(`update episodes set confessionals_shared = true where id = 'cs1'`);
    expect((await guideEpisode(t.db, OCTOBER, 1))!.beats.filter((b) => b.href === "/episodes/cs1?play=1" && b.kicker === "To camera")).toHaveLength(2);
  });

  it("asks for a call on every date just before it tells, and the question gives nothing away", async () => {
    const { beats } = (await guideEpisode(t.db, OCTOBER, 1))!;
    const asks = beats.flatMap((b, i) => (b.ask ? [i] : []));
    expect(asks.map((i) => beats[i].ask)).toEqual(["cs1", "jn1", "x1", "jn2"]);
    expect(asks.map((i) => beats[i + 1].reveal)).toEqual([
      { id: "cs1", ending: "second_date" },
      { id: "jn1", ending: "second_date" },
      { id: "x1", ending: "disaster" },
      { id: "jn2", ending: "disaster" },
    ]);
    expect(beats.filter((b) => b.reveal)).toHaveLength(asks.length);
    expect(beats[asks[1]]).toMatchObject({ kicker: "Call it", lines: ["How does it end for Juniper and Nell?"], href: "/episodes/jn1?play=1" });
    expect(beats[asks[1]].reveal).toBeUndefined();
    expect((await guideEpisode(t.db, OCTOBER, 1, tFor("es")))!.beats[asks[1]].lines).toEqual(["¿Cómo termina lo de Juniper y Nell?"]);
  });

  it("opens a later episode on how it last went for the couples in it, in the reader's language, and closes the last on nothing", async () => {
    const ep = (await guideEpisode(t.db, OCTOBER, 2))!;
    expect(ep.beats[0]).toMatchObject({ kicker: "Previously on Botchelor", lines: ["Last time, Chud and Sable both wanted another date.", "Last time, Nell and Juniper ended in disaster."] });
    expect(ep.next).toBeNull();
    expect(ep.beats.some((b) => b.kicker === "Next time")).toBe(false);
    expect((await guideEpisode(t.db, OCTOBER, 2, tFor("es")))!.beats[0].lines[0]).toBe("La última vez, Chud y Sable quisieron otra cita.");
    expect(await guideEpisode(t.db, OCTOBER, 3)).toBeNull();
  });

  it("the season's page leads with the episodes and folds the finale; ?finale=1 is the finale as it was", async () => {
    const { default: SeasonPage } = await import("@/app/shows/botchelor/[slug]/page");
    const html = await render(await SeasonPage({ params: Promise.resolve({ slug: "october-2026" }), searchParams: Promise.resolve({}) }));
    const fold = html.indexOf('<details class="season-finale-fold" id="finale">');
    expect(fold).toBeGreaterThan(-1);
    const above = html.slice(0, fold);
    expect(above).toContain("<h1>October 2026</h1>");
    expect(above).toContain('href="/shows/botchelor/october-2026/episode/1"');
    expect(above).toContain("Play episode 1");
    expect(above).toContain('id="episodes"');
    expect(above.match(/class="card tap-card season-episode"/g)).toHaveLength(2);
    expect(above).toContain("Days 1 to 5");
    for (const spoiler of ["the finale", "Golden couple", "A second date", "A disaster", "Just friends", "The close of"]) expect(above, spoiler).not.toContain(spoiler);
    // Everything the finale tells is still on the page, one tap down.
    for (const id of ["previously", "numbers", "couples", "rewatch", "cast"]) expect(html.slice(fold), id).toContain(`id="${id}"`);

    const finale = await render(await SeasonPage({ params: Promise.resolve({ slug: "october-2026" }), searchParams: Promise.resolve({ finale: "1" }) }));
    expect(finale).not.toContain("season-finale-fold");
    expect(finale).toContain("Season 1 · the finale");
    expect(finale).toContain("🏆 Golden couple");
    expect(finale).toContain('id="episodes"');
  });

  it("an episode's own page says its number and name and waits for play", async () => {
    const { default: EpisodePage } = await import("@/app/shows/botchelor/[slug]/episode/[n]/page");
    const html = await render(await EpisodePage({ params: Promise.resolve({ slug: "october-2026", n: "1" }) }));
    expect(html).toContain("Season 1 · Episode 1");
    expect(html).toContain("<h1>Karaoke for two</h1>");
    expect(html).toContain("Play the episode");
    expect(html).not.toContain("How it ended");
    await expect(EpisodePage({ params: Promise.resolve({ slug: "october-2026", n: "7" }) })).rejects.toThrow();
    await expect(EpisodePage({ params: Promise.resolve({ slug: "october-2026", n: "x" }) })).rejects.toThrow();
  });

  it("a date taken down leaves its episode at once, and an episode with nothing left is gone without renumbering the rest", async () => {
    await t.db.query(`update episodes set visibility = 'private' where id = 'x1'`);
    expect((await seasonGuide(t.db, OCTOBER))[0].dates.map((d) => d.id)).toEqual(["cs1", "jn1", "jn2"]);
    expect(JSON.stringify(await guideEpisode(t.db, OCTOBER, 1))).not.toContain("x1");
    await t.db.query(`update episodes set visibility = 'private' where id in ('cs1', 'jn1', 'jn2')`);
    expect((await seasonGuide(t.db, OCTOBER)).map((e) => e.n)).toEqual([2]);
    expect(await guideEpisode(t.db, OCTOBER, 1)).toBeNull();
    // Nothing before it any more: no look back.
    expect((await guideEpisode(t.db, OCTOBER, 2))!.beats[0].kicker).toBe("The date: Sable and Chud");
  });

  it("cuts a season again when its kept cut is an older version's, from the dates public by then", async () => {
    await t.db.query(`update season_recaps set guide = $2::jsonb where season_id = $1`, [OCTOBER, JSON.stringify({ v: GUIDE_VERSION - 1, episodes: [{ lead: "jn3", dates: ["jn3"] }] })]);
    const guide = await seasonGuide(t.db, OCTOBER);
    expect(guide.map((e) => e.dates.map((d) => d.id))).toEqual([["late", "cs2", "jn3", "cs3"]]);
    const kept = (await t.db.query<{ guide: unknown }>(`select guide from season_recaps where season_id = $1`, [OCTOBER])).rows[0].guide;
    expect(kept).toEqual({ v: GUIDE_VERSION, episodes: [{ lead: "late", dates: ["late", "cs2", "jn3", "cs3"] }] });
  });
});

describe("a viewer's calls on a closed season (watched-store)", () => {
  /** A browser's storage, as much of it as the store reads. */
  function browser(kept: Record<string, string> = {}) {
    const m = new Map(Object.entries(kept));
    vi.stubGlobal("window", { localStorage: { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) } });
    return m;
  }
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("keeps a call by season and date, and a call is right or wrong once its date has told", () => {
    browser();
    expect(seasonCalls(OCTOBER)).toEqual({});
    saveCall(OCTOBER, "jn1", { pick: "second_date" });
    saveCall(OCTOBER, "x1", { pick: "friends" });
    expect(seasonCalls(OCTOBER)).toEqual({ jn1: { pick: "second_date" }, x1: { pick: "friends" } });
    expect(seasonCalls("2026-11-01")).toEqual({});
    // Nothing counts until an episode has shown the ending.
    expect(scoreOf(seasonCalls(OCTOBER))).toEqual({ called: 0, right: 0 });
    expect(settleCall(seasonCalls(OCTOBER).jn1, "second_date")).toEqual({ pick: "second_date", right: true });
    expect(settleCall(seasonCalls(OCTOBER).x1, "disaster")).toEqual({ pick: "friends", right: false });
    saveCall(OCTOBER, "jn1", { pick: "second_date", right: true });
    const calls = saveCall(OCTOBER, "x1", { pick: "friends", right: false });
    expect(scoreOf(calls)).toEqual({ called: 2, right: 1 });
    // Settled once: playing the episode again changes nothing.
    expect(settleCall(calls.jn1, "second_date")).toBeNull();
  });

  it("shuts a date's question once it has told with no call, and never scores it", () => {
    browser();
    const passed = settleCall(undefined, "disaster");
    expect(passed).toEqual({ pick: null });
    const calls = saveCall(OCTOBER, "jn2", passed!);
    expect(seasonCalls(OCTOBER)).toEqual({ jn2: { pick: null } });
    expect(settleCall(calls.jn2, "disaster")).toBeNull();
    expect(scoreOf(calls)).toEqual({ called: 0, right: 0 });
  });

  it("scores an episode on the dates that were called, whatever the rest of the season holds", () => {
    const endings = [
      { id: "cs1", ending: "second_date" as const },
      { id: "jn1", ending: "second_date" as const },
      { id: "x1", ending: "disaster" as const },
    ];
    expect(callsOn(endings, {})).toEqual([]);
    expect(callsOn(endings, { cs1: { pick: "second_date", right: true }, jn1: { pick: null }, x1: { pick: "friends" }, cs3: { pick: "disaster", right: false } })).toEqual([true, false]);
  });

  it("reads past anything on the device that isn't a call, and plays on when nothing can be kept", () => {
    browser({ [`bz_calls_${OCTOBER}`]: JSON.stringify({ jn1: { pick: "second_date", right: true }, x1: { pick: "a wedding" }, jn2: "disaster", cs1: null, cs2: { pick: "friends", right: "yes" } }) });
    expect(seasonCalls(OCTOBER)).toEqual({ jn1: { pick: "second_date", right: true }, cs2: { pick: "friends" } });
    browser({ [`bz_calls_${OCTOBER}`]: "[not json" });
    expect(seasonCalls(OCTOBER)).toEqual({});
    browser({ [`bz_calls_${OCTOBER}`]: JSON.stringify(["second_date"]) });
    expect(seasonCalls(OCTOBER)).toEqual({});
    // A private window: reading and writing both throw.
    vi.stubGlobal("window", {
      get localStorage(): Storage {
        throw new Error("storage is off");
      },
    });
    expect(saveCall(OCTOBER, "jn1", { pick: "disaster" })).toEqual({ jn1: { pick: "disaster" } });
    expect(seasonCalls(OCTOBER)).toEqual({});
  });
});
