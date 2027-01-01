// The shared reunion in the paper (lib/reunion-story.ts; docs/PRDs/heartsease-world.md, phase 3): while the reunion's
// vote is open, Pier Pressure names a pair a day and links the ballot. The clock is pinned in January 2027, the month
// Bot Island's first season ends, so nothing here compares a fixed date with the real clock.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: unknown }) => createElement("a", { href, ...rest }, children as never) }));

import StoryAction from "@/app/StoryAction";
import { english } from "@/lib/i18n/translate";
import { nightsUntil, pairOfTheDay, REUNION_STORY_TEMPLATES, reunionFact, reunionStoriesOn, reunionStory, type ReunionFact } from "@/lib/reunion-story";
import { REUNION_PATH, REUNION_SPOILERS, runDueSharedReunion } from "@/lib/shared-reunion";
import { buildIssue, ENDING_WORDS, ensureTabloidIssue, TABLOID_MAX_STORIES, tabloidFacts, tabloidIssue, type TabloidFacts } from "@/lib/tabloid";
import { townTalkLines } from "@/lib/town-talk";
import { startTestDb } from "./helpers";

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});

const JAN = (day: number, hour = 12, min = 0) => new Date(Date.UTC(2027, 0, day, hour, min));
const ISLAND = "bot-island-s1";
const MONTH = "2027-01-01";

beforeEach(async () => {
  vi.useFakeTimers({ now: JAN(28), toFake: ["Date"], shouldAdvanceTime: true });
  await t.reset();
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const HOME = ["Ansel", "Bea", "Cato"];
const VILLA = ["Dex", "Elin", "Fenn"];

async function person(id: string, name: string) {
  await t.db.query(
    `insert into characters (id, owner_id, is_house, name, age, bio, traits, want, dealbreaker, visibility, open_to_dates, created_via)
     values ($1, $2, false, $3, 30, 'Someone with a story and a very good coat.', '["bold","warm","odd"]'::jsonb, 'love', 'rudeness', 'public', true, 'web')`,
    [id, `owner-${id}`, name],
  );
}
const cast = (season: string, id: string, slot: number) => t.db.query(`insert into season_casts (season_id, character_id, slot, source) values ($1, $2, $3, 'dealt')`, [season, id, slot]);

/** Bot Island's season (ends the morning of 31 January) with three islanders, Botchelor's January with three, and the reunion opened on the 28th. */
async function openReunion() {
  await t.db.query(`insert into shows (id, title) values ('bot-island', 'Bot Island') on conflict (id) do nothing`);
  await t.db.query(`insert into show_seasons (id, show_id, number, starts_at, ends_at, format, format_source) values ($1, 'bot-island', 1, '2027-01-03T00:00:00Z', '2027-01-31T00:00:00Z', 'island', 'admin')`, [ISLAND]);
  for (const [i, name] of HOME.entries()) {
    await person(`home-${i + 1}`, `${name} Home`);
    await cast(MONTH, `home-${i + 1}`, i + 1);
  }
  for (const [i, name] of VILLA.entries()) {
    await person(`villa-${i + 1}`, `${name} Villa`);
    await cast(ISLAND, `villa-${i + 1}`, i + 1);
  }
  expect(await runDueSharedReunion(t.db, JAN(28, 0, 20))).toEqual({ opened: ISLAND, pairs: 3 });
}

const FACT: ReunionFact = { home: { id: "home-1", name: "Ansel" }, island: { id: "villa-1", name: "Dex" }, show: "Bot Island", nights: 2 };
const BASE: TabloidFacts = { day: "2027-01-28", lead: null, aired: [], unfollows: [], blind: null, town: null, today: null, family: null, title: null, crossover: null, villa: null, throwback: null, resident: null, leak: null, reunion: null, anniversary: null, race: null };

describe("the story", () => {
  it("is on unless REUNION_STORIES=0", () => {
    expect(reunionStoriesOn({})).toBe(true);
    expect(reunionStoriesOn({ REUNION_STORIES: "0" })).toBe(false);
  });

  it("counts the nights to the other show's last night: two on the day the vote opens, none on its last day", () => {
    const airs = new Date("2027-01-31T00:00:00Z");
    expect([28, 29, 30].map((d) => nightsUntil(airs, JAN(d, 0, 20)))).toEqual([2, 1, 0]);
    expect(nightsUntil(airs, JAN(30, 23, 59))).toBe(0);
  });

  it("walks the couch a day at a time, so three days name three pairs", () => {
    const pairs = ["one", "two", "three"];
    const named = ["2027-01-28", "2027-01-29", "2027-01-30"].map((day) => pairOfTheDay(pairs, day));
    expect(new Set(named).size).toBe(3);
    expect(pairOfTheDay(["only"], "2027-01-29")).toBe("only");
  });

  it("names the pair, says when, and ends on the ballot", () => {
    const seen = new Set<string>();
    for (const [i, nights] of [2, 1, 0].entries()) {
      const s = reunionStory({ ...FACT, nights }, `2027-01-${28 + i}`);
      expect(s).toMatchObject({ kind: "reunion", image: null, character_ids: ["home-1", "villa-1"], action: { kind: "vote", href: REUNION_PATH } });
      expect(s.headline).toContain("Ansel");
      expect(s.headline).toContain("Dex");
      expect(`${s.headline} ${s.body}`).not.toMatch(/\{\w+\}/);
      seen.add(s.body);
    }
    // Every body is reached by some day, each with its own words for when.
    const days = Array.from({ length: 31 }, (_, i) => `2027-01-${String(i + 1).padStart(2, "0")}`);
    const bodies = new Set(days.map((day) => reunionStory({ ...FACT, nights: 0 }, day).body));
    expect(bodies.size).toBe(3);
    expect([...bodies].every((b) => /tonight/i.test(b))).toBe(true);
    expect(reunionStory({ ...FACT, nights: 1 }, "2027-01-29").body).toMatch(/tomorrow night/i);
    expect(days.some((day) => reunionStory({ ...FACT, nights: 2 }, day).body.includes("in 2 nights"))).toBe(true);
  });

  it("never says how a date or either show went", () => {
    for (const line of REUNION_STORY_TEMPLATES) {
      expect(line, line).not.toMatch(ENDING_WORDS);
      expect(line, line).not.toMatch(REUNION_SPOILERS);
    }
  });
});

describe("in the issue", () => {
  it("prints on the front page, after the villa's story and ahead of the race", () => {
    const villa = { date: null, watcher: { id: "house-nell", name: "Nell" } };
    const race = { danger: { id: "house-juniper", name: "Juniper", dates: 0 }, rivals: null, quote: null };
    const kinds = buildIssue({ ...BASE, villa, reunion: FACT, race, lead: { id: "house-teo", name: "Teo" } }).stories.map((s) => s.kind);
    expect(kinds).toEqual(["villa", "reunion", "danger"]);
    expect(buildIssue(BASE).stories.some((s) => s.kind === "reunion")).toBe(false);
  });

  it("keeps its place when the paper is full", () => {
    const aired = [1, 2].map((n) => ({ episode_id: `e-${n}`, a: "house-nell", b: `x-${n}`, a_name: "Nell", b_name: `Someone ${n}`, venue: null }));
    const full: TabloidFacts = {
      ...BASE,
      aired,
      villa: { date: null, watcher: { id: "house-nell", name: "Nell" } },
      reunion: FACT,
      lead: { id: "house-teo", name: "Teo" },
      race: { danger: { id: "house-juniper", name: "Juniper", dates: 0 }, rivals: { a: "house-juniper", a_name: "Juniper", b: "house-sable", b_name: "Sable" }, quote: { id: "house-sable", name: "Sable", line: "I came here to be chosen.", episode_id: "e-9" } },
      blind: { role: "villain", season: MONTH },
      town: { id: "house-ansel", name: "Ansel", line: "runs the tea hut", neighbourhood: "the Front" },
      family: { id: "house-ansel", name: "Ansel", person: "Aunt Dot", who: "his aunt." },
      title: { id: "house-nell", name: "Nell", label: "Most likable", count: 3 },
    };
    const issue = buildIssue(full);
    expect(issue.stories).toHaveLength(TABLOID_MAX_STORIES);
    expect(issue.stories.some((s) => s.kind === "reunion")).toBe(true);
  });
});

describe("from the night itself", () => {
  it("names a different pair each day the vote is open, and nobody once it has aired", async () => {
    await openReunion();
    const facts = [];
    for (const d of [28, 29, 30]) facts.push(await reunionFact(t.db, JAN(d, 0, 20)));
    expect(facts.map((f) => f?.nights)).toEqual([2, 1, 0]);
    expect(facts.every((f) => f?.show === "Bot Island")).toBe(true);
    expect(new Set(facts.map((f) => f!.home.id)).size).toBe(3);
    // A pair is Botchelor's own with the islander billed across from them, by short name.
    for (const f of facts) {
      const n = f!.home.id.replace("home-", "");
      expect(f!.island.id).toBe(`villa-${n}`);
      expect(f!.home.name).toBe(HOME[Number(n) - 1]);
    }
    // The vote closes as it airs: the pass that morning prints nothing, before or after the night's own step.
    expect(await reunionFact(t.db, JAN(31, 0, 20))).toBeNull();
    await runDueSharedReunion(t.db, JAN(31, 0, 20));
    expect(await reunionFact(t.db, JAN(31, 0, 20))).toBeNull();
  });

  it("prints nothing with no reunion open, or with either switch off", async () => {
    expect(await reunionFact(t.db, JAN(28, 0, 20))).toBeNull();
    await openReunion();
    expect(await reunionFact(t.db, JAN(28, 0, 20), { REUNION_STORIES: "0" })).toBeNull();
    expect(await reunionFact(t.db, JAN(28, 0, 20), { SHARED_REUNION: "0" })).toBeNull();
    expect(await reunionFact(t.db, JAN(28, 0, 20), {})).not.toBeNull();
  });

  it("passes over a pair with someone who has gone private", async () => {
    await openReunion();
    const day = JAN(28, 0, 20);
    const first = (await reunionFact(t.db, day))!;
    await t.db.query(`update characters set visibility = 'private' where id = $1`, [first.island.id]);
    const next = (await reunionFact(t.db, day))!;
    expect(next.home.id).not.toBe(first.home.id);
    await t.db.query(`update characters set visibility = 'private' where id like 'villa-%'`);
    expect(await reunionFact(t.db, day)).toBeNull();
  });

  it("is in the day's issue, and the two it names hear of it in their texts", async () => {
    await openReunion();
    const now = JAN(28, 0, 20);
    expect((await tabloidFacts(t.db, now)).reunion).not.toBeNull();
    await ensureTabloidIssue(t.db, now);
    const story = (await tabloidIssue(t.db, "2027-01-28"))!.stories.find((s) => s.kind === "reunion")!;
    expect(story.action).toEqual({ kind: "vote", href: REUNION_PATH });
    expect(`${story.headline} ${story.body}`).not.toMatch(ENDING_WORDS);
    const lines = await townTalkLines(t.db, story.character_ids[0], JAN(28, 9));
    expect(lines.some((l) => l.includes(story.headline))).toBe(true);
  });
});

describe("the story's button", () => {
  it("says to cast a vote and goes to the ballot, and a title's vote keeps its own words", () => {
    const reunion = renderToStaticMarkup(createElement(StoryAction, { t: english, action: { kind: "vote", href: REUNION_PATH } }));
    expect(reunion).toContain(`href="${REUNION_PATH}"`);
    expect(reunion).toContain("Cast your vote");
    expect(reunion).toContain('data-track="world-reunion-vote"');
    const title = renderToStaticMarkup(createElement(StoryAction, { t: english, action: { kind: "vote", href: "/characters/house-nell" } }));
    expect(title).toContain("Give them a title");
    expect(title).toContain('data-track="world-title-vote"');
  });
});
