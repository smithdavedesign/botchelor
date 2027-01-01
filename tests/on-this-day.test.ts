// "On this day" (lib/on-this-day.ts; docs/PRDs/heartsease-world.md, phase 4): the paper reprints a date that aired on
// this day of an earlier month, and a house character remembers its own in its texts. Only what aired in public, never
// how it went, and nothing with ON_THIS_DAY=0. Every time here is passed in, so nothing leans on the real clock.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { agoWords, daysBack, onThisDayOn, throwbackLine, throwbackOf, throwbackPlace, townThrowback, type Throwback } from "@/lib/on-this-day";
import { REPORT_HIDE_THRESHOLD } from "@/lib/rules";
import { buildIssue, ENDING_WORDS, TABLOID_MAX_STORIES, tabloidFacts, type TabloidFacts } from "@/lib/tabloid";
import { townTalkLines } from "@/lib/town-talk";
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
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const at = (iso: string) => new Date(iso);
const NOW = at("2027-03-15T12:00:00Z");
const [A, B, C] = HOUSE_CHARACTERS;

let n = 0;
/** A date that aired at `revealedAt` (or hasn't), between two characters, at a venue. */
async function aired(a: string, b: string, revealedAt: string | null, over: { venue?: string | null; visibility?: string; madeFor?: string | null; status?: string } = {}) {
  const id = `then-ep-${++n}`;
  await t.db.query(
    `insert into episodes (id, creator_id, character_a, character_b, setting, goals, scenes, twist, finale, ending, revealed_at, created_at, visibility, setup, made_for, status)
     values ($1, 'system', $2, $3, 'a bar', '[]'::jsonb, '[]'::jsonb, 'TWIST-WORDS', 'FINALE-WORDS', 'disaster', $4, $5, $6, $7::jsonb, $8, $9)`,
    [id, a, b, revealedAt, revealedAt ?? "2026-10-01T00:00:00Z", over.visibility ?? "public", JSON.stringify(over.venue === null ? {} : { venue: over.venue ?? "karaoke_booth" }), over.madeFor ?? null, over.status ?? "ready"],
  );
  return id;
}
/** Somebody's own character, not the house's. */
async function character(name: string) {
  const id = `oc-${name.toLowerCase()}`;
  await t.db.query(
    `insert into characters (id, owner_id, is_house, name, age, bio, traits, want, dealbreaker, created_via, visibility)
     values ($1, 'owner-then', false, $2, 29, 'Restores old radios.', '["dry","warm"]'::jsonb, 'Someone who listens', 'Rudeness', 'web', 'public')`,
    [id, name],
  );
  return id;
}

const BASE: TabloidFacts = { day: "2027-03-15", lead: null, aired: [], unfollows: [], blind: null, town: null, today: null, family: null, title: null, crossover: null, villa: null, throwback: null, resident: null, leak: null, reunion: null, anniversary: null, race: null };
const THEN: Throwback = { months: 3, episode_id: "e-then", a: A.id, b: B.id, a_name: A.name, b_name: B.name, venue: "karaoke_booth" };

describe("this day in earlier months", () => {
  it("lists this day of the month a year back to a month back, the furthest first", () => {
    const days = daysBack(NOW);
    expect(days).toHaveLength(12);
    expect(days[0]).toEqual({ months: 12, day: "2026-03-15" });
    expect(days.at(-1)).toEqual({ months: 1, day: "2027-02-15" });
    expect(days.find((d) => d.months === 3)).toEqual({ months: 3, day: "2026-12-15" });
  });

  it("leaves out a month that has no such day", () => {
    expect(daysBack(at("2027-01-31T08:00:00Z")).map((d) => d.day)).toEqual(["2026-01-31", "2026-03-31", "2026-05-31", "2026-07-31", "2026-08-31", "2026-10-31", "2026-12-31"]);
    // The 29th of March looks back to February only in a leap year.
    expect(daysBack(at("2027-03-29T08:00:00Z")).some((d) => d.day.slice(5, 7) === "02")).toBe(false);
    expect(daysBack(at("2028-03-29T08:00:00Z")).map((d) => d.day)).toContain("2028-02-29");
  });

  it("says how long ago in words", () => {
    expect(agoWords(1)).toBe("A month ago");
    expect(agoWords(2)).toBe("Two months ago");
    expect(agoWords(11)).toBe("Eleven months ago");
    expect(agoWords(12)).toBe("A year ago");
  });

  it("is on unless ON_THIS_DAY=0", () => {
    expect(onThisDayOn({})).toBe(true);
    expect(onThisDayOn({ ON_THIS_DAY: "0" })).toBe(false);
  });
});

describe("the paper's throwback", () => {
  it("finds the furthest-back date that aired in public on this day, and nothing that didn't", async () => {
    expect(await townThrowback(t.db, NOW, {})).toBeNull();
    const oc = await character("Lexi");
    const stranger = await character("Bram");
    await aired(A.id, B.id, "2027-02-14T20:00:00Z"); // the day before a month ago
    await aired(A.id, B.id, "2027-02-16T00:00:00Z"); // the day after
    await aired(A.id, B.id, null); // never aired
    await aired(A.id, B.id, "2026-12-15T20:00:00Z", { visibility: "private" });
    await aired(A.id, B.id, "2026-12-15T20:00:00Z", { madeFor: "bot-island" });
    await aired(A.id, B.id, "2026-12-15T20:00:00Z", { status: "generating" });
    await aired(oc, stranger, "2026-12-15T20:00:00Z"); // nobody of the house
    expect(await townThrowback(t.db, NOW, {})).toBeNull();
    const month = await aired(A.id, oc, "2027-02-15T21:00:00Z", { venue: "dive_bar" });
    expect(await townThrowback(t.db, NOW, {})).toMatchObject({ months: 1, episode_id: month, a: A.id, b: oc, b_name: "Lexi", venue: "dive_bar" });
    // Further back wins; on one day, two of the house before a date with somebody else, then the earlier.
    const withOc = await aired(C.id, oc, "2026-12-15T09:00:00Z");
    expect((await townThrowback(t.db, NOW, {}))?.episode_id).toBe(withOc);
    const late = await aired(A.id, B.id, "2026-12-15T22:00:00Z");
    const early = await aired(B.id, C.id, "2026-12-15T10:00:00Z");
    expect(await townThrowback(t.db, NOW, {})).toMatchObject({ months: 3, episode_id: early });
    expect(late).not.toBe(early);
    // Reported away, it's dropped; someone gone private takes their date with them.
    for (let i = 0; i < REPORT_HIDE_THRESHOLD; i++) await t.db.query(`insert into reports (episode_id, reporter_id) values ($1, $2)`, [early, `reporter-${i}`]);
    expect((await townThrowback(t.db, NOW, {}))?.episode_id).toBe(late);
    // A year back outranks them all, until one of its two goes private and takes the date along.
    const yearAgo = await aired(B.id, stranger, "2026-03-15T10:00:00Z");
    expect(await townThrowback(t.db, NOW, {})).toMatchObject({ months: 12, episode_id: yearAgo });
    await t.db.query(`update characters set visibility = 'private' where id = $1`, [stranger]);
    expect((await townThrowback(t.db, NOW, {}))?.episode_id).toBe(late);
    // Never an ending, and nothing at all when it's off.
    expect(JSON.stringify(await townThrowback(t.db, NOW, {}))).not.toMatch(/FINALE-WORDS|TWIST-WORDS|disaster/);
    expect(await townThrowback(t.db, NOW, { ON_THIS_DAY: "0" })).toBeNull();
  });

  it("prints it late in the issue with the photo and the episode to watch, and never how it went", () => {
    const story = buildIssue({ ...BASE, throwback: THEN }).stories.find((s) => s.kind === "on-this-day")!;
    expect(story.headline).toBe(`Three months ago today: ${A.name.split(" ")[0]} and ${B.name.split(" ")[0]} at a karaoke booth`);
    expect(story.action).toEqual({ kind: "watch", href: "/episodes/e-then" });
    expect(story.image).toBe("/api/og/date-photo/e-then");
    expect(story.character_ids).toEqual([A.id, B.id]);
    expect(buildIssue({ ...BASE, throwback: { ...THEN, months: 12, venue: null } }).stories[0].headline).toBe(`A year ago today: ${A.name.split(" ")[0]} and ${B.name.split(" ")[0]}`);
    expect(buildIssue(BASE).stories.some((s) => s.kind === "on-this-day")).toBe(false);
    // Every body there is, over a month of days: none says how a date ended.
    const bodies = new Set<string>();
    for (let d = 1; d <= 28; d++) for (const e of ["e1", "e2", "e3"]) bodies.add(buildIssue({ ...BASE, day: `2027-03-${String(d).padStart(2, "0")}`, throwback: { ...THEN, episode_id: e } }).stories[0].body);
    expect(bodies.size).toBe(3);
    for (const b of bodies) expect(b).not.toMatch(ENDING_WORDS);
  });

  it("fills a quiet day and gives way on a full one", () => {
    const title = { id: A.id, name: "Ann", label: "Biggest flirt", count: 3 };
    const quiet = buildIssue({ ...BASE, title, throwback: THEN });
    expect(quiet.stories.map((s) => s.kind)).toEqual(["on-this-day", "title"]);
    const full = buildIssue({
      ...BASE,
      aired: [
        { episode_id: "e1", a: A.id, b: B.id, a_name: A.name, b_name: B.name, venue: "rooftop_bar" },
        { episode_id: "e2", a: B.id, b: C.id, a_name: B.name, b_name: C.name, venue: "dive_bar" },
      ],
      unfollows: [{ from: A.id, from_name: "Ann", to: B.id, to_name: "Bo", state: "unfollowed" }],
      blind: { role: "villain", season: "2027-03-01" },
      town: { id: C.id, name: "Cee", line: "runs the pub quiz", neighbourhood: "The Docks" },
      family: { id: A.id, name: "Ann", person: "Lena", who: "her older sister." },
      title,
      race: { danger: { id: C.id, name: "Cee", dates: 0 }, rivals: { a: A.id, a_name: "Ann", b: B.id, b_name: "Bo" }, quote: { id: A.id, name: "Ann", line: "I did not come here to share.", episode_id: "e9" } },
      throwback: THEN,
    });
    expect(full.stories).toHaveLength(TABLOID_MAX_STORIES);
    expect(full.stories.some((s) => s.kind === "on-this-day")).toBe(false);
  });

  it("is in the day's facts", async () => {
    const then = await aired(A.id, B.id, "2026-11-15T20:00:00Z");
    expect((await tabloidFacts(t.db, NOW)).throwback).toMatchObject({ months: 4, episode_id: then });
    vi.stubEnv("ON_THIS_DAY", "0");
    expect((await tabloidFacts(t.db, NOW)).throwback).toBeNull();
  });
});

describe("a character's own throwback, in its texts", () => {
  it("remembers its own date on this day, whoever it was with, and nobody else's", async () => {
    const oc = await character("Lexi");
    await aired(B.id, C.id, "2026-12-15T20:00:00Z");
    expect(await throwbackOf(t.db, A.id, NOW, {})).toBeNull();
    const mine = await aired(oc, A.id, "2027-01-15T20:00:00Z", { venue: "swan_pedalo" });
    const found = (await throwbackOf(t.db, A.id, NOW, {}))!;
    expect(found).toMatchObject({ months: 2, episode_id: mine });
    const line = throwbackLine(found, A.id);
    expect(line).toMatch(/^Two months ago today you were on a date with Lexi at /);
    expect(line).not.toMatch(ENDING_WORDS);
    expect(line).not.toMatch(/FINALE-WORDS|TWIST-WORDS/);
    // The same date, told to the other of the two, names the first.
    expect(throwbackLine({ ...found, a: A.id, b: B.id, a_name: A.name, b_name: B.name }, B.id)).toContain(`with ${A.name.split(" ")[0]}`);
    expect(await throwbackOf(t.db, A.id, NOW, { ON_THIS_DAY: "0" })).toBeNull();
  });

  it("names the place the way a sentence does, and none where the date kept none", () => {
    expect(throwbackPlace("karaoke_booth")).toBe("a karaoke booth");
    expect(throwbackPlace(null)).toBeNull();
    expect(throwbackLine({ ...THEN, venue: null }, A.id)).toMatch(/with \S+\. It aired/);
  });

  it("tells a house character after the town's day, and says nothing on a day with no date to remember", async () => {
    expect((await townTalkLines(t.db, A.id, NOW)).some((l) => l.includes("ago today"))).toBe(false);
    await aired(A.id, B.id, "2026-12-15T20:00:00Z");
    const lines = await townTalkLines(t.db, A.id, NOW);
    const i = lines.findIndex((l) => l.startsWith("Three months ago today you were on a date with "));
    expect(i).toBeGreaterThan(0);
    expect(lines[i - 1]).toMatch(/^In Heartsease today: /);
    expect(lines.join(" ")).not.toMatch(/FINALE-WORDS|TWIST-WORDS/);
    vi.stubEnv("ON_THIS_DAY", "0");
    expect((await townTalkLines(t.db, A.id, NOW)).some((l) => l.includes("ago today"))).toBe(false);
  });
});
