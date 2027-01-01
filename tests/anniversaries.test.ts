// First-date anniversaries (lib/anniversaries.ts; docs/PRDs/heartsease-world.md, phase 4): on the day of the month a
// couple's first date aired, the paper prints who remembered, and each of the two is told its side for its texts.
// Only a public couple, never how a date went, never the show's own dates, and nothing with ANNIVERSARIES=0. The clock
// is pinned in March 2027, so nothing here compares a fixed date with the real clock.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ANNIVERSARY_TEMPLATES, anniversariesOn, anniversaryLine, anniversaryOf, anniversaryStory, remembered, sinceWords, townAnniversary, type Anniversary } from "@/lib/anniversaries";
import { datePhotoPath } from "@/lib/companion-shared";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { shortName } from "@/lib/names";
import { REPORT_HIDE_THRESHOLD } from "@/lib/rules";
import { buildIssue, ENDING_WORDS, tabloidFacts, type TabloidFacts } from "@/lib/tabloid";
import { townTalkLines } from "@/lib/town-talk";
import { startTestDb } from "./helpers";

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});

const at = (iso: string) => new Date(iso);
const NOW = at("2027-03-15T12:00:00Z");
const [A, B, C] = HOUSE_CHARACTERS;

beforeEach(async () => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"], shouldAdvanceTime: true });
  await t.reset();
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

let n = 0;
/** A date that aired at `revealedAt`, between two characters, at a venue. */
async function aired(a: string, b: string, revealedAt: string, over: { venue?: string | null; visibility?: string; madeFor?: string | null } = {}) {
  const id = `anniv-ep-${++n}`;
  await t.db.query(
    `insert into episodes (id, creator_id, character_a, character_b, setting, goals, scenes, twist, finale, ending, revealed_at, created_at, visibility, setup, made_for, status)
     values ($1, 'system', $2, $3, 'a bar', '[]'::jsonb, '[]'::jsonb, 'TWIST-WORDS', 'FINALE-WORDS', 'second_date', $4, $4, $5, $6::jsonb, $7, 'ready')`,
    [id, a, b, revealedAt, over.visibility ?? "public", JSON.stringify(over.venue === null ? {} : { venue: over.venue ?? "karaoke_booth" }), over.madeFor ?? null],
  );
  return id;
}
/** How the pair stands in public (the graph's row): `stage` as the site shows it. */
const stands = (a: string, b: string, stage: string | null, shown: string | null = stage) =>
  t.db.query(
    `insert into relationships (character_a, character_b, dates, public_dates, public_stage, public_shown_stage) values (least($1::text, $2::text), greatest($1::text, $2::text), 3, 3, $3, $4)
     on conflict (character_a, character_b) do update set public_stage = excluded.public_stage, public_shown_stage = excluded.public_shown_stage`,
    [a, b, stage, shown],
  );
/** Somebody's own character, not the house's. */
async function character(name: string) {
  const id = `oc-${name.toLowerCase()}`;
  await t.db.query(
    `insert into characters (id, owner_id, is_house, name, age, bio, traits, want, dealbreaker, created_via, visibility)
     values ($1, 'owner-anniv', false, $2, 29, 'Restores old radios.', '["dry","warm"]'::jsonb, 'Someone who listens', 'Rudeness', 'web', 'public')`,
    [id, name],
  );
  return id;
}

const THEN: Anniversary = { months: 3, episode_id: "e-first", a: A.id, b: B.id, a_name: A.name, b_name: B.name, a_house: true, b_house: true, venue: "karaoke_booth" };
const BASE: TabloidFacts = { day: "2027-03-15", lead: null, aired: [], unfollows: [], blind: null, town: null, today: null, family: null, title: null, crossover: null, villa: null, throwback: null, resident: null, leak: null, reunion: null, anniversary: null, race: null };
/** The first count (1 to 12) that deals this pair the wanted outcome. */
const monthsWhere = (x: Anniversary, want: (who: { a: boolean; b: boolean }) => boolean): number => {
  for (let months = 1; months <= 12; months++) if (want(remembered({ ...x, months }))) return months;
  throw new Error("no count deals that");
};

describe("who remembered", () => {
  it("is on unless ANNIVERSARIES=0", () => {
    expect(anniversariesOn({})).toBe(true);
    expect(anniversariesOn({ ANNIVERSARIES: "0" })).toBe(false);
  });

  it("is the same whichever way round the pair is read, and deals every outcome across the counts", () => {
    const seen = new Set<string>();
    for (let months = 1; months <= 12; months++) {
      const who = remembered({ ...THEN, months });
      const flipped = remembered({ a: THEN.b, b: THEN.a, a_house: true, b_house: true, months });
      expect([flipped.b, flipped.a]).toEqual([who.a, who.b]);
      expect(who.a || who.b).toBe(true);
      seen.add(`${who.a}-${who.b}`);
    }
    expect([...seen].sort()).toEqual(["false-true", "true-false", "true-true"]);
  });

  it("never has somebody's own character forget", () => {
    for (let months = 1; months <= 12; months++) {
      expect(remembered({ ...THEN, b: "oc-wren", b_house: false, months }).b).toBe(true);
      expect(remembered({ ...THEN, a: "oc-wren", a_house: false, months }).a).toBe(true);
      expect(remembered({ ...THEN, a: "oc-wren", b: "oc-ivo", a_house: false, b_house: false, months })).toEqual({ a: true, b: true });
    }
  });
});

describe("the story", () => {
  it("says how long, with A month, Three months and A year", () => {
    expect([1, 3, 12].map(sinceWords)).toEqual(["A month", "Three months", "A year"]);
  });

  it("with someone who forgot, names both and ends on a text to the one who forgot", () => {
    const months = monthsWhere(THEN, (w) => !w.b);
    const s = anniversaryStory({ ...THEN, months }, "2027-03-15");
    expect(s).toMatchObject({ kind: "anniversary", image: datePhotoPath("e-first"), character_ids: [A.id, B.id], action: { kind: "text", href: `/characters/${encodeURIComponent(B.id)}?text=1` } });
    for (const words of [s.headline, s.body]) {
      expect(words).toContain(shortName(B.name));
      expect(words).not.toMatch(/\{\w+\}/);
    }
    expect(s.headline).toContain(shortName(A.name));
    const other = anniversaryStory({ ...THEN, months: monthsWhere(THEN, (w) => !w.a) }, "2027-03-15");
    expect(other.action.href).toBe(`/characters/${encodeURIComponent(A.id)}?text=1`);
  });

  it("with nobody who forgot, ends on the first date's episode", () => {
    const months = monthsWhere(THEN, (w) => w.a && w.b);
    const s = anniversaryStory({ ...THEN, months, venue: null }, "2027-03-15");
    expect(s.action).toEqual({ kind: "watch", href: "/episodes/e-first" });
    expect(s.headline).toContain(shortName(A.name));
    expect(s.headline).toContain(shortName(B.name));
    expect(`${s.headline} ${s.body}`).not.toMatch(/\{\w+\}| at  /);
  });

  it("never says how a date went", () => {
    for (const line of ANNIVERSARY_TEMPLATES) expect(line, line).not.toMatch(ENDING_WORDS);
    for (let months = 1; months <= 12; months++) {
      const s = anniversaryStory({ ...THEN, months }, "2027-03-15");
      expect(`${s.headline} ${s.body}`).not.toMatch(ENDING_WORDS);
      expect(anniversaryLine({ ...THEN, months }, A.id)).not.toMatch(ENDING_WORDS);
    }
  });

  it("tells each of the two its own side for its texts", () => {
    const forgotB = { ...THEN, months: monthsWhere(THEN, (w) => !w.b) };
    expect(anniversaryLine(forgotB, B.id)).toMatch(/^Today is .+ since your first date with .+ at a karaoke booth\. .*You forgot/);
    expect(anniversaryLine(forgotB, A.id)).toContain(`You remembered. ${shortName(B.name)} forgot`);
    const both = { ...THEN, months: monthsWhere(THEN, (w) => w.a && w.b), venue: null };
    expect(anniversaryLine(both, A.id)).toContain("You both remembered.");
    expect(anniversaryLine(both, A.id)).toContain(`with ${shortName(B.name)}. It aired`);
  });
});

describe("whose anniversary it is", () => {
  it("is a public couple's first aired date, on this day of an earlier month", async () => {
    expect(await townAnniversary(t.db, NOW, {})).toBeNull();
    const first = await aired(A.id, B.id, "2026-12-15T20:00:00Z");
    await aired(A.id, B.id, "2027-01-15T20:00:00Z");
    // A pair with no standing kept, then one who only have sparks: neither is a couple yet.
    expect(await townAnniversary(t.db, NOW, {})).toBeNull();
    await stands(A.id, B.id, "sparks");
    expect(await townAnniversary(t.db, NOW, {})).toBeNull();
    await stands(A.id, B.id, "dating");
    expect(await townAnniversary(t.db, NOW, {})).toMatchObject({ months: 3, episode_id: first, a: A.id, b: B.id, a_house: true, b_house: true, venue: "karaoke_booth" });
    // The stage the site shows wins over the plain one: official is together, broken up is not.
    await stands(A.id, B.id, "dating", "official");
    expect(await townAnniversary(t.db, NOW, {})).not.toBeNull();
    await stands(A.id, B.id, "dating", "broke_up");
    expect(await townAnniversary(t.db, NOW, {})).toBeNull();
  });

  it("is only ever the pair's first date, and never on another day of the month", async () => {
    await stands(A.id, B.id, "going_steady");
    await aired(A.id, B.id, "2026-11-20T20:00:00Z");
    // Their second date aired on this day two months ago: not an anniversary.
    await aired(A.id, B.id, "2027-01-15T20:00:00Z");
    expect(await townAnniversary(t.db, NOW, {})).toBeNull();
    expect(await townAnniversary(t.db, at("2027-03-20T09:00:00Z"), {})).toMatchObject({ months: 4 });
    expect(await townAnniversary(t.db, at("2027-03-21T09:00:00Z"), {})).toBeNull();
  });

  it("leaves out what didn't air in public, a show's own date, a reported one and a pair with nobody of the house", async () => {
    await stands(A.id, B.id, "dating");
    const hidden = await aired(A.id, B.id, "2026-12-15T20:00:00Z", { visibility: "private" });
    expect(await townAnniversary(t.db, NOW, {})).toBeNull();
    await t.db.query(`delete from episodes where id = $1`, [hidden]);
    await aired(A.id, B.id, "2026-12-15T20:00:00Z", { madeFor: "botchelor" });
    expect(await townAnniversary(t.db, NOW, {})).toBeNull();

    await stands(A.id, C.id, "dating");
    const reported = await aired(A.id, C.id, "2027-01-15T20:00:00Z");
    expect(await townAnniversary(t.db, NOW, {})).toMatchObject({ episode_id: reported, months: 2 });
    for (let i = 0; i < REPORT_HIDE_THRESHOLD; i++) await t.db.query(`insert into reports (episode_id, reporter_id) values ($1, $2)`, [reported, `reporter-${i}`]);
    expect(await townAnniversary(t.db, NOW, {})).toBeNull();

    const [wren, ivo] = [await character("Wren"), await character("Ivo")];
    await stands(wren, ivo, "dating");
    await aired(wren, ivo, "2027-02-15T20:00:00Z");
    expect(await townAnniversary(t.db, NOW, {})).toBeNull();
  });

  it("never marks a season's lead with one of that season's cast: the show stays unspoiled", async () => {
    await stands(A.id, B.id, "dating");
    await aired(A.id, B.id, "2026-10-15T20:00:00Z");
    expect(await townAnniversary(t.db, NOW, {})).toMatchObject({ months: 5 });
    await t.db.query(`insert into season_leads (season_id, character_id) values ('2026-12-01', $1)`, [A.id]);
    expect(await townAnniversary(t.db, NOW, {})).not.toBeNull();
    await t.db.query(`insert into season_casts (season_id, character_id, slot, source) values ('2026-12-01', $1, 1, 'dealt')`, [B.id]);
    expect(await townAnniversary(t.db, NOW, {})).toBeNull();
    expect(await anniversaryOf(t.db, B.id, NOW, {})).toBeNull();
  });

  it("prints the longest-standing one, and marks none with ANNIVERSARIES=0", async () => {
    const wren = await character("Wren");
    await stands(A.id, wren, "dating");
    await stands(B.id, C.id, "dating");
    await aired(wren, A.id, "2027-02-15T20:00:00Z");
    const older = await aired(B.id, C.id, "2026-09-15T20:00:00Z");
    expect(await townAnniversary(t.db, NOW, {})).toMatchObject({ episode_id: older, months: 6 });
    expect(await townAnniversary(t.db, NOW, { ANNIVERSARIES: "0" })).toBeNull();
    // Each has its own: the house character with somebody's own keeps theirs, and the one who isn't the house's never forgot.
    const mine = (await anniversaryOf(t.db, A.id, NOW, {}))!;
    expect(mine).toMatchObject({ months: 1, a: wren, b: A.id, a_house: false, b_house: true });
    expect(remembered(mine).a).toBe(true);
    expect(await anniversaryOf(t.db, A.id, NOW, { ANNIVERSARIES: "0" })).toBeNull();
  });
});

describe("in the paper and in texts", () => {
  it("prints after a resident and ahead of the race, and the back pages don't reprint the same date", () => {
    const race = { danger: { id: C.id, name: "Cee", dates: 0 }, rivals: null, quote: null };
    const same = { months: 3, episode_id: "e-first", a: A.id, b: B.id, a_name: A.name, b_name: B.name, venue: "karaoke_booth" };
    const issue = buildIssue({ ...BASE, anniversary: THEN, throwback: same, race, lead: { id: A.id, name: "Ay" } });
    expect(issue.stories.map((s) => s.kind)).toEqual(["anniversary", "danger"]);
    const other = buildIssue({ ...BASE, anniversary: THEN, throwback: { ...same, episode_id: "e-other" } });
    expect(other.stories.map((s) => s.kind)).toEqual(["anniversary", "on-this-day"]);
    expect(buildIssue(BASE).stories.some((s) => s.kind === "anniversary")).toBe(false);
  });

  it("is among the day's facts, and both of them are told in their texts, once", async () => {
    await stands(A.id, B.id, "dating");
    const first = await aired(A.id, B.id, "2026-12-15T20:00:00Z");
    await aired(A.id, B.id, "2027-01-20T20:00:00Z");
    expect((await tabloidFacts(t.db, NOW)).anniversary).toMatchObject({ episode_id: first, months: 3 });
    for (const id of [A.id, B.id]) {
      const lines = await townTalkLines(t.db, id, NOW);
      expect(lines.filter((l) => l.includes("since your first date with"))).toHaveLength(1);
      // "On this day" would be the same date: it is said once, as the anniversary.
      expect(lines.some((l) => l.includes("ago today you were on a date"))).toBe(false);
    }
    expect((await townTalkLines(t.db, C.id, NOW)).some((l) => l.includes("since your first date with"))).toBe(false);
    vi.stubEnv("ANNIVERSARIES", "0");
    const off = await townTalkLines(t.db, A.id, NOW);
    expect(off.some((l) => l.includes("since your first date with"))).toBe(false);
    expect(off.some((l) => l.includes("ago today you were on a date"))).toBe(true);
  });
});
