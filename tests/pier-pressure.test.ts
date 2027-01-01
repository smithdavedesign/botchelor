// Pier Pressure and Swoon (lib/tabloid.ts, lib/swoon.ts, lib/town-talk.ts; docs/PRDs/heartsease-world.md, 2026-12-12):
// the town tabloid never prints an ending, every story has one action, an issue is written once a day, and unfollows
// come from the house's own confrontations.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { setSeasonCastForTests } from "@/lib/season-cast";
import { followChanges, SWOON_CAPTIONS, swoonCaption, swoonPosts, unfollowWatch } from "@/lib/swoon";
import { buildIssue, ENDING_WORDS, ensureTabloidIssue, latestTabloidIssue, tabloidFacts, tabloidStale, type TabloidFacts } from "@/lib/tabloid";
import { townTalkLines } from "@/lib/town-talk";
import { startTestDb } from "./helpers";

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});

const [A, B, C, D] = HOUSE_CHARACTERS;
const NOW = new Date("2026-11-03T09:20:00Z");
beforeEach(async () => {
  await t.reset();
  setSeasonCastForTests([A.id, B.id]);
});
afterEach(() => setSeasonCastForTests(null));

let n = 0;
async function episode(a: string, b: string, ending: string, revealedAt: string) {
  const id = `pp-ep-${++n}`;
  await t.db.query(
    `insert into episodes (id, creator_id, character_a, character_b, setting, goals, scenes, twist, finale, ending, revealed_at, visibility, setup)
     values ($1, 'system', $2, $3, 'a bar', '[]'::jsonb, '[]'::jsonb, 'TWIST-WORDS', 'FINALE-WORDS', $4, $5, 'public', '{"venue":"rooftop_bar"}'::jsonb)`,
    [id, a, b, ending, revealedAt],
  );
  return id;
}
async function confrontation(day: string, a: string, b: string, outcome: string) {
  await t.db.query(
    `insert into house_scenes (id, day, season_id, kind, place, result, source, written_at)
     values ($1, $2, '2026-11-01', 'confrontation', 'kitchen', $3::jsonb, 'template', now())`,
    [`${day}-confrontation`, day, JSON.stringify({ kind: "confrontation", outcome, over: "said", a, b, witness: null, moved: [], settled: 0 })],
  );
}

const FACTS: TabloidFacts = {
  day: "2026-11-03",
  lead: null,
  aired: [{ episode_id: "e1", a: A.id, b: B.id, a_name: A.name, b_name: B.name, venue: "rooftop_bar" }],
  unfollows: [{ from: A.id, from_name: "Ann", to: B.id, to_name: "Bo", state: "unfollowed" }],
  blind: { role: "villain", season: "2026-11-01" },
  town: { id: C.id, name: "Cee", line: "runs the pub quiz", neighbourhood: "The Docks" },
  today: null,
  family: { id: D.id, name: "Dee", person: "Lena", who: "her older sister." },
  title: { id: A.id, name: "Ann", label: "Biggest flirt", count: 3 },
  crossover: { id: B.id, name: "Bo" },
  villa: null,
  throwback: null,
  resident: null,
  leak: null,
  reunion: null,
  anniversary: null,
  race: {
    danger: { id: C.id, name: "Cee", dates: 0 },
    rivals: { a: A.id, a_name: "Ann", b: B.id, b_name: "Bo" },
    quote: { id: D.id, name: "Dee", line: "I did not come here to share.", episode_id: "e9" },
  },
};

describe("the tabloid's words", () => {
  it("no template can say how a date ended", () => {
    for (const day of ["2026-11-03", "2026-11-04", "2026-11-05", "2026-11-06", "2026-11-07"]) {
      for (const role of ["villain", "schemer", "jealous"]) {
        for (const s of buildIssue({ ...FACTS, day, blind: { role, season: "x" } }).stories) expect(`${s.headline} ${s.body}`, s.kind).not.toMatch(ENDING_WORDS);
      }
    }
    for (const c of SWOON_CAPTIONS) expect(c).not.toMatch(ENDING_WORDS);
    expect(swoonCaption("e1", A.id, B.name, null)).not.toContain("{");
    expect(swoonCaption("e1", A.id, B.name, "rooftop_bar")).not.toContain("{");
  });
  it("every story ends on one action: watch the date, text someone, or vote", () => {
    const issue = buildIssue(FACTS);
    expect(issue.stories.map((s) => s.kind)).toEqual(["spotted", "danger", "rivals", "quote", "unfollow", "blind", "crossover", "town"]);
    // The race stories come from the shared storyline: text the one in danger, watch the feud and the quoted date.
    expect(issue.stories[1].action).toEqual({ kind: "text", href: `/characters/${C.id}?text=1` });
    expect(issue.stories[3].action).toEqual({ kind: "watch", href: "/episodes/e9" });
    expect(buildIssue({ ...FACTS, race: null }).stories.map((s) => s.kind)).toEqual(["spotted", "unfollow", "blind", "crossover", "town", "family", "title"]);
    for (const s of issue.stories) expect(s.action.href, s.kind).toMatch(/^\/(episodes|characters|house)/);
    expect(issue.stories[0].action).toEqual({ kind: "watch", href: "/episodes/e1" });
    expect(issue.stories[0].image).toBe("/api/og/date-photo/e1");
    expect(buildIssue(FACTS)).toEqual(issue);
    // The venue's own article is the only one (the first live issue printed "at the a corner café").
    for (const day of ["2026-11-03", "2026-11-04", "2026-11-05", "2026-11-06"]) {
      for (const venue of ["rooftop_bar", "A corner café that closes in an hour", "The long walk home"]) {
        const h = buildIssue({ ...FACTS, day, aired: [{ ...FACTS.aired[0], venue }] }).stories[0].headline;
        expect(h, h).not.toMatch(/\b(?:the|at) (?:the|a|an) (?:the|a|an) /i);
        expect(h, h).not.toMatch(/\bthe (?:a|an) /i);
      }
    }
  });
  it("an issue older than two weeks is kept out of search", () => {
    expect(tabloidStale("2026-10-01", NOW)).toBe(true);
    expect(tabloidStale("2026-11-01", NOW)).toBe(false);
  });
});

describe("unfollows come from the house's rows", () => {
  it("worse than before is an unfollow, clearing the air is the follow back, and the villain does the unfollowing", () => {
    const rows = [
      { id: "s1", day: "2026-11-01", season_id: "S", a: "x", b: "y", outcome: "worse_than_before" },
      { id: "s2", day: "2026-11-02", season_id: "S", a: "x", b: "y", outcome: "agreed_to_disagree" },
      { id: "s3", day: "2026-11-03", season_id: "S", a: "y", b: "x", outcome: "cleared_the_air" },
      { id: "s4", day: "2026-11-04", season_id: "S", a: "p", b: "q", outcome: "cleared_the_air" },
    ];
    expect(followChanges(rows, {}).map((c) => `${c.from}>${c.to}:${c.state}`)).toEqual(["x>y:unfollowed", "x>y:refollowed"]);
    expect(followChanges(rows.slice(0, 1), { S: { y: "villain" } })[0]).toMatchObject({ from: "y", to: "x" });
  });
});

describe("written once a day, read from the row", () => {
  it("writes today's issue from what aired, once, and the page's read finds it", async () => {
    const ep = await episode(A.id, B.id, "disaster", "2026-11-02T20:00:00Z");
    await confrontation("2026-11-02", A.id, B.id, "worse_than_before");
    const facts = await tabloidFacts(t.db, NOW);
    expect(facts.aired.map((d) => d.episode_id)).toEqual([ep]);
    expect(facts.unfollows).toHaveLength(1);
    expect(await ensureTabloidIssue(t.db, NOW, {})).toMatchObject({ day: "2026-11-03" });
    expect(await ensureTabloidIssue(t.db, NOW, {})).toEqual({ day: "2026-11-03", skipped: "already" });
    const issue = await latestTabloidIssue(t.db, NOW);
    expect(issue?.stories[0]).toMatchObject({ kind: "spotted", action: { kind: "watch", href: `/episodes/${ep}` } });
    expect(JSON.stringify(issue)).not.toMatch(/FINALE-WORDS|disaster/);
    // The cast's posts and the unfollow watch read the same facts.
    const posts = await swoonPosts(t.db, { now: NOW });
    expect(posts.map((p) => p.character_id).sort()).toEqual([A.id, B.id].sort());
    expect((await unfollowWatch(t.db, NOW))[0]).toMatchObject({ state: "unfollowed" });
    // And the character knows: its texts get the story and the unfollow, three lines at most, then the town's day.
    const lines = await townTalkLines(t.db, A.id, NOW);
    expect(lines.length).toBeLessThanOrEqual(4);
    expect(lines.at(-1)).toMatch(/^In Heartsease today: /);
    expect(lines.join(" ")).toMatch(/Pier Pressure/);
    expect(lines.join(" ")).toMatch(/Swoon/);
    // "The version they didn't print" is the plan's: an insider gets the character's side, everyone else a tease.
    expect(lines.join(" ")).toMatch(/keep that part for the people you're closest to/);
    expect((await townTalkLines(t.db, A.id, NOW, { insider: true })).join(" ")).toMatch(/the version they didn't print/);
  });
  it("PIER_PRESSURE=0 writes nothing", async () => {
    expect(await ensureTabloidIssue(t.db, NOW, { PIER_PRESSURE: "0" })).toEqual({ day: "2026-11-03", skipped: "off" });
    expect(await latestTabloidIssue(t.db, NOW)).toBeNull();
  });
});
