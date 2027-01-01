// A character's timeline (lib/character-timeline.ts; docs/PRDs/heartsease-world.md, phase 4): its seasons as eras,
// oldest first, with what the town has on record. What the rose ceremonies decided is read too, and the page keeps it
// folded. The clock is pinned inside December 2026, the season these rows belong to.
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, has: () => false, getAll: () => [] }),
  headers: async () => new Headers(),
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: unknown }) => createElement("a", { href, ...rest }, children as never) }));

import Credits from "@/app/characters/[id]/Credits";
import TimelinePage from "@/app/characters/[id]/timeline/page";
import { awardsCanon, secretsCanon, secretWords } from "@/lib/canon-ledger";
import { ceremonyCanon, keepCanon } from "@/lib/character-canon";
import { buildTimeline, characterTimeline, characterTimelineOn, momentOf, SHOW_KINDS, timelinePath, type CanonIn } from "@/lib/character-timeline";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { shortName } from "@/lib/names";
import { saveSeasonAwards, type CharacterCredit } from "@/lib/profile/credits";
import { setSeasonFormat } from "@/lib/season-format-store";
import { ensureShowSeasons } from "@/lib/show-seasons";
import { api, newUserCookie, setupEpisode, startTestDb, userIdOf, validCharacter } from "./helpers";

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 20, 12), toFake: ["Date"], shouldAdvanceTime: true });
  await t.reset();
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const NOW = new Date("2026-12-20T12:00:00Z");
const NOV = "2026-11-01";
const DEC = "2026-12-01";
const [LEAD, SUITOR] = HOUSE_CHARACTERS;
const LEAD_FIRST = shortName(LEAD.name);

const credit = (over: Partial<CharacterCredit>): CharacterCredit => ({
  season_id: DEC,
  show_id: "botchelor",
  number: 3,
  label: "December 2026",
  path: "/shows/botchelor/december-2026",
  format: null,
  format_title: null,
  role: "suitor",
  withdrawn: false,
  dates: 4,
  second_dates: 1,
  honours: [],
  when: "now",
  ...over,
});
const row = (over: Partial<CanonIn>): CanonIn => ({ season_id: DEC, at: "2026-12-06T23:00:00.000Z", kind: "rose", line: "Season 3, week 1: kept a rose from Teo.", source: "ceremony:2026-12-06", week: 1, lead_name: "Teo Marchetti", ...over });

describe("a ledger row as a moment", () => {
  it("carries a ceremony's week and its lead's first name, an award's year and title, and a secret's own words", () => {
    expect(momentOf(row({}))).toMatchObject({ kind: "rose", week: 1, lead: "Teo", year: null, category: null, secret: null });
    const [award] = awardsCanon({ year: 2026, held_at: "2026-12-19T23:00:00.000Z", winners: [{ id: "x", category: "messiest" }] });
    expect(momentOf({ ...award, week: null, lead_name: null })).toMatchObject({ kind: "award", year: 2026, category: "messiest", week: null, lead: null });
    const [secret] = secretsCanon("x", DEC, [{ secret: "She kept the ring.", at: "2026-12-10T20:00:00.000Z" }]);
    expect(secretWords(secret.line)).toBe("She kept the ring.");
    expect(momentOf({ ...secret, week: null, lead_name: null })).toMatchObject({ kind: "secret_out", secret: "She kept the ring." });
    // A line that isn't a secret's is given back whole, and a kind the ledger doesn't know is no moment.
    expect(secretWords("Something else.")).toBe("Something else.");
    expect(momentOf(row({ kind: "mystery" }))).toBeNull();
  });

  it("gives the town's own kinds no week or lead, even when a ceremony's row was joined to them", () => {
    expect(momentOf(row({ kind: "secret_out", line: "Season 3: a secret of theirs came out. Hm." }))).toMatchObject({ week: null, lead: null });
    expect(SHOW_KINDS).not.toContain("award");
    expect(SHOW_KINDS).not.toContain("secret_out");
  });
});

describe("the timeline from its parts", () => {
  it("is the seasons as eras, oldest first, each named for its lead once it has started", () => {
    const tl = buildTimeline(
      [credit({ season_id: "2027-01-01", number: 4, label: "January 2027", when: "next", role: "cast", dates: 0 }), credit({}), credit({ season_id: NOV, number: 2, label: "November 2026", when: "past", role: "cast", dates: 9 })],
      [],
      [
        { id: DEC, starts: Date.parse("2026-12-01T00:00:00Z"), lead_name: "Teo Marchetti" },
        { id: NOV, starts: Date.parse("2026-11-01T00:00:00Z"), lead_name: null },
        { id: "2027-01-01", starts: Date.parse("2027-01-01T00:00:00Z"), lead_name: "Somebody New" },
      ],
      "2026-11-03T20:00:00.000Z",
      NOW,
    );
    expect(tl.first_aired).toBe("2026-11-03T20:00:00.000Z");
    expect(tl.eras.map((e) => e.season_id)).toEqual([NOV, DEC, "2027-01-01"]);
    expect(tl.eras.map((e) => e.lead)).toEqual([null, "Teo", null]);
    expect(tl.eras[0]).toMatchObject({ role: "cast", dates: 9, when: "past" });
  });

  it("never says a suitor left the cast, since a ceremony does that; anyone else's leaving is said", () => {
    const tl = buildTimeline([credit({ withdrawn: true }), credit({ season_id: NOV, number: 2, label: "November 2026", when: "past", role: "cast", withdrawn: true })], [], [], null, NOW);
    expect(tl.eras.map((e) => [e.role, e.withdrawn])).toEqual([
      ["cast", true],
      ["suitor", false],
    ]);
  });

  it("puts what the ceremonies decided in `show` and the town's record in `town`, each oldest first", () => {
    const tl = buildTimeline(
      [credit({ honours: [{ key: "final_rose", label: "🌹 The final rose" }, { key: "fan-favourite", label: "💗 Fan favourite" }] })],
      [
        row({ kind: "final_rose", at: "2026-12-27T23:00:00.000Z", line: "Season 3: got Teo's final rose.", source: "ceremony:2026-12-27", week: 4 }),
        row({ kind: "award", at: "2026-12-19T23:00:00.000Z", line: "The Heartsease Awards 2026: voted Messiest by the audience.", source: "awards:2026:messiest", week: null, lead_name: null }),
        row({}),
        row({ kind: "secret_out", at: "2026-12-10T20:00:00.000Z", line: "Season 3: a secret of theirs came out. She kept the ring.", source: "secret:x", week: null, lead_name: null }),
      ],
      [],
      null,
      NOW,
    );
    const [era] = tl.eras;
    expect(era.show.map((m) => m.kind)).toEqual(["rose", "final_rose"]);
    expect(era.town.map((m) => m.kind)).toEqual(["secret_out", "award"]);
    // The final rose is said once, by the ceremony that gave it; an award the ledger doesn't hold stays an honour.
    expect(era.honours).toEqual([{ key: "fan-favourite", label: "💗 Fan favourite" }]);
  });

  it("starts no era for an audition alone, and gives a title won in a month without a part its own era", () => {
    const tl = buildTimeline(
      [credit({ season_id: NOV, number: 2, label: "November 2026", role: "guest", dates: 0, when: "past", audition: "open" })],
      [
        row({ kind: "award", at: "2026-12-19T23:00:00.000Z", line: "The Heartsease Awards 2026: voted Messiest by the audience.", source: "awards:2026:messiest", week: null, lead_name: null }),
        row({ season_id: "bot-island-s9", kind: "rose" }),
      ],
      [],
      null,
      NOW,
    );
    expect(tl.eras).toHaveLength(1);
    expect(tl.eras[0]).toMatchObject({ season_id: DEC, number: 3, role: null, dates: 0, when: "now", path: "/shows/botchelor/december-2026" });
    expect(tl.eras[0].town).toHaveLength(1);
  });
});

/** The show's registry of seasons from November on: it writes the month it is asked about and the next. */
async function registry() {
  await ensureShowSeasons(t.db, new Date("2026-11-16T12:00:00Z"));
  await ensureShowSeasons(t.db, NOW);
}

/** December as a lead season: LEAD leads, SUITOR is a suitor who kept a rose in week 1 and went home in week 2. */
async function december() {
  await registry();
  await setSeasonFormat(t.db, DEC, "botchelor");
  await t.db.query(`insert into season_casts (season_id, character_id, slot, source) values ($1, $2, 1, 'lead'), ($1, $3, 2, 'suitor')`, [DEC, LEAD.id, SUITOR.id]);
  await t.db.query(`insert into season_leads (season_id, character_id) values ($1, $2)`, [DEC, LEAD.id]);
  const nights = [
    { held_on: "2026-12-06", week: 1, remaining: [SUITOR.id], eliminated: [] as string[] },
    { held_on: "2026-12-13", week: 2, remaining: [] as string[], eliminated: [SUITOR.id] },
  ];
  for (const n of nights) {
    const held_at = `${n.held_on}T23:00:00.000Z`;
    await t.db.query(`insert into ceremonies (season_id, held_on, week, lead_id, choices, finale, held_at) values ($1, $2, $3, $4, '{}'::jsonb, false, $5)`, [DEC, n.held_on, n.week, LEAD.id, held_at]);
    await keepCanon(t.db, ceremonyCanon({ season_id: DEC, season_word: "Season 3", held_on: n.held_on, held_at, week: n.week, finale: false, lead_name: LEAD.name, remaining: n.remaining, eliminated: n.eliminated, saved: null, date_rose: null, final_rose: null }));
  }
  // As the ceremony does it (lib/ceremony.ts): the one sent home is off the cast from that night.
  await t.db.query(`update season_casts set withdrawn_at = '2026-12-13T23:00:00Z' where season_id = $1 and character_id = $2`, [DEC, SUITOR.id]);
  await keepCanon(t.db, awardsCanon({ year: 2026, held_at: "2026-12-19T23:00:00.000Z", winners: [{ id: SUITOR.id, category: "messiest" }] }));
  await keepCanon(t.db, secretsCanon(SUITOR.id, DEC, [{ secret: "Once sold the lighthouse keys.", at: "2026-12-10T20:00:00.000Z" }]));
}

describe("a character's timeline from the database", () => {
  it("reads the season, the part, each ceremony's week and lead, and the town's record", async () => {
    await december();
    const tl = await characterTimeline(t.db, SUITOR.id, { now: NOW });
    expect(tl?.eras).toHaveLength(1);
    const [era] = tl!.eras;
    // Sent home, so off the cast in the show's books; the era doesn't say so outside what the ceremonies decided.
    expect(era).toMatchObject({ season_id: DEC, number: 3, role: "suitor", when: "now", lead: LEAD_FIRST, withdrawn: false });
    expect(era.show.map((m) => [m.kind, m.week, m.lead])).toEqual([
      ["rose", 1, LEAD_FIRST],
      ["sent_home", 2, LEAD_FIRST],
    ]);
    expect(era.town.map((m) => m.kind)).toEqual(["secret_out", "award"]);
    expect(era.town[0].secret).toBe("Once sold the lighthouse keys.");
    expect(era.town[1]).toMatchObject({ year: 2026, category: "messiest" });
    // The lead's own timeline: the same era, as the lead, with nothing a ceremony did to a suitor.
    const lead = await characterTimeline(t.db, LEAD.id, { now: NOW });
    expect(lead?.eras[0]).toMatchObject({ role: "lead", lead: LEAD_FIRST, show: [], town: [] });
  });

  it("says when the first public date aired, and counts a season's aired dates without their endings", async () => {
    const made = await setupEpisode("second_date");
    await t.db.query(`update episodes set revealed_at = '2026-12-03T20:00:00Z', status = 'ready', visibility = 'public', season_id = $2 where id = $1`, [made.episode.id, DEC]);
    await ensureShowSeasons(t.db, NOW);
    const tl = await characterTimeline(t.db, String(made.character.id), { now: NOW });
    expect(tl?.first_aired).toBe("2026-12-03T20:00:00.000Z");
    expect(tl?.eras[0]).toMatchObject({ season_id: DEC, role: "guest", dates: 1 });
    expect(JSON.stringify(tl)).not.toMatch(/second_date|second date/i);
  });

  it("keeps a private character's timeline for its owner alone, and is off with the switch", async () => {
    await registry();
    const me = newUserCookie();
    const mine = await (await api.createCharacter(validCharacter({ name: "Odalys Brandt" }), me)).json();
    await t.db.query(`insert into season_casts (season_id, character_id, slot, source) values ($1, $2, 3, 'fan')`, [NOV, mine.id]);
    await keepCanon(t.db, awardsCanon({ year: 2026, held_at: "2026-12-19T23:00:00.000Z", winners: [{ id: mine.id, category: "likable" }] }));
    expect((await characterTimeline(t.db, mine.id, { now: NOW }))?.eras.map((e) => e.season_id)).toEqual([NOV, DEC]);
    await t.db.query(`update characters set visibility = 'private' where id = $1`, [mine.id]);
    expect(await characterTimeline(t.db, mine.id, { now: NOW, viewerId: "someone-else" })).toEqual({ first_aired: null, eras: [] });
    expect((await characterTimeline(t.db, mine.id, { now: NOW, viewerId: userIdOf(me) }))?.eras).toHaveLength(2);

    expect(characterTimelineOn({})).toBe(true);
    expect(characterTimelineOn({ CHARACTER_TIMELINE: "0" })).toBe(false);
    expect(await characterTimeline(t.db, mine.id, { now: NOW, viewerId: userIdOf(me), env: { CHARACTER_TIMELINE: "0" } })).toBeNull();
    // The ledger's own switch leaves the eras and takes the record.
    const quiet = await characterTimeline(t.db, mine.id, { now: NOW, viewerId: userIdOf(me), env: { CHARACTER_CANON: "0" } });
    expect(quiet?.eras.map((e) => e.season_id)).toEqual([NOV]);
  });
});

const render = async (el: Promise<ReactElement>) => renderToStaticMarkup(await el);
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&[#\w]+;/g, " ").replace(/\s+/g, " ");

describe("the page and the way to it", () => {
  it("shows the era and the town's record, and keeps what the ceremonies decided folded shut", async () => {
    await december();
    const html = await render(TimelinePage({ params: Promise.resolve({ id: SUITOR.id }) }));
    const words = text(html);
    expect(words).toContain(`${SUITOR.name}'s timeline`);
    expect(words).toContain("Season 3 · December 2026");
    expect(words).toContain(`The ${LEAD_FIRST} era`);
    expect(words).toContain("Suitor");
    expect(words).toContain("The Heartsease Awards 2026: voted Messiest by the audience.");
    expect(words).toContain("Once sold the lighthouse keys.");
    expect(html).toContain(`href="/awards/2026"`);
    expect(html).toContain(`href="/shows/botchelor/december-2026"`);
    expect(html).toContain(`href="/characters/${SUITOR.id}"`);
    // The fold: one <details>, never open, and the ceremonies' results are nowhere outside it.
    expect(html).not.toMatch(/<details[^>]*\sopen/);
    const [before, inside = ""] = html.split('<details class="timeline-spoilers">');
    const [fold, after = ""] = inside.split("</details>");
    expect(text(fold)).toContain(`Week 1: kept a rose from ${LEAD_FIRST}.`);
    expect(text(fold)).toContain(`Week 2: sent home by ${LEAD_FIRST} at the rose ceremony.`);
    expect(text(before + after)).not.toMatch(/sent home|kept a rose|final rose|left the cast/i);
  });

  it("folds a season's honours under their own words when it had no ceremonies, and says who left by choice", async () => {
    await registry();
    await t.db.query(`insert into season_casts (season_id, character_id, slot, source, withdrawn_at) values ($1, $2, 1, 'dealt', '2026-11-20T12:00:00Z')`, [NOV, SUITOR.id]);
    await saveSeasonAwards(t.db, NOV, [{ title: "🏆 The golden couple", chars: [{ id: SUITOR.id }] }]);
    const html = await render(TimelinePage({ params: Promise.resolve({ id: SUITOR.id }) }));
    const [before, inside = ""] = html.split('<details class="timeline-spoilers">');
    expect(text(inside)).toContain("Spoilers inside: the season's honours");
    expect(text(inside)).toContain("The golden couple");
    expect(text(before)).not.toContain("The golden couple");
    // On the cast of an Open Season, taken off it by their creator: no ceremony's secret, so it is said.
    expect(text(before)).toContain("On the cast (left the cast)");
  });

  it("is a 404 with the switch off or for nobody, and only a name for a stranger to a private character", async () => {
    await registry();
    await expect(render(TimelinePage({ params: Promise.resolve({ id: "nobody-here" }) }))).rejects.toThrow("NOT_FOUND");
    const me = newUserCookie();
    const mine = await (await api.createCharacter(validCharacter({ name: "Odalys Brandt" }), me)).json();
    await t.db.query(`insert into season_casts (season_id, character_id, slot, source) values ($1, $2, 3, 'fan')`, [NOV, mine.id]);
    await t.db.query(`update characters set visibility = 'private' where id = $1`, [mine.id]);
    const hidden = text(await render(TimelinePage({ params: Promise.resolve({ id: mine.id }) })));
    expect(hidden).toContain("Odalys Brandt");
    expect(hidden).toContain("keeps this character private");
    expect(hidden).not.toContain("Season 2");
    vi.stubEnv("CHARACTER_TIMELINE", "0");
    await expect(render(TimelinePage({ params: Promise.resolve({ id: SUITOR.id }) }))).rejects.toThrow("NOT_FOUND");
  });

  it("says so when there is nothing on the record yet", async () => {
    const words = text(await render(TimelinePage({ params: Promise.resolve({ id: SUITOR.id }) })));
    expect(words).toContain("Nothing on the record yet");
    expect(words).not.toContain("First date aired");
  });

  it("is linked from the character's credits only when it is given", () => {
    const credits = [credit({})];
    const withLink = renderToStaticMarkup(createElement(Credits, { credits, first: "Dex", timeline: timelinePath("house-dex") }));
    expect(withLink).toContain(`href="/characters/house-dex/timeline"`);
    expect(text(withLink)).toContain("See their timeline");
    expect(renderToStaticMarkup(createElement(Credits, { credits, first: "Dex" }))).not.toContain("/timeline");
  });
});
