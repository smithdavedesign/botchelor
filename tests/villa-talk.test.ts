// The villa and the town (lib/villa-talk.ts; docs/PRDs/heartsease-world.md, phase 3): while Bot Island is on air the
// tabloid prints who went out on a date from the villa, the house cast between shows have a line about it for their
// texts, and an islander's texts know the town is watching. Never an ending, and nothing at all off air or with
// VILLA_TALK=0. Every time here is passed in, so nothing leans on the real clock.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ensureBotIsland } from "@/lib/bot-island";
import { BOT_ISLAND } from "@/lib/bot-island-config";
import type { Db } from "@/lib/db";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { setSeasonCastForTests } from "@/lib/season-cast";
import { buildIssue, ENDING_WORDS, TABLOID_MAX_STORIES, tabloidFacts, type TabloidFacts } from "@/lib/tabloid";
import { townTalkLines } from "@/lib/town-talk";
import { islanderLines, villaDate, villaLineForTown, villaOnAir, villaTalkOn } from "@/lib/villa-talk";
import { startTestDb } from "./helpers";

let t: Awaited<ReturnType<typeof startTestDb>>;
const ON = { BOT_ISLAND: "1" };
const DEC = new Date(Date.UTC(2026, 11, 10, 12));
const JAN = (d: number, h = 12) => new Date(Date.UTC(2027, 0, d, h));
const FEB = new Date(Date.UTC(2027, 1, 2, 12));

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
  setSeasonCastForTests(null);
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

/** The island's cast and reserves as house-run characters, copied from one of the house (as tests/bot-island.test.ts does). */
async function seedCast(db: Db) {
  for (const p of [...BOT_ISLAND.cast, ...BOT_ISLAND.reserves]) {
    await db.query(`create temp table if not exists villa_seed as select * from characters where false`);
    await db.query(`truncate villa_seed`);
    await db.query(`insert into villa_seed select * from characters where id = 'house-rafe'`);
    await db.query(`update villa_seed set id = $1, name = $2`, [p.id, p.name]);
    await db.query(`insert into characters select * from villa_seed`);
  }
}

let n = 0;
/** One of the villa's dates: Bot Island's own (`made_for`), aired at `revealedAt` or not yet. */
async function islandDate(a: string, b: string, revealedAt: Date | null, over: { visibility?: string; madeFor?: string | null } = {}) {
  const id = `villa-ep-${++n}`;
  await t.db.query(
    `insert into episodes (id, creator_id, character_a, character_b, setting, goals, scenes, twist, finale, ending, revealed_at, created_at, visibility, setup, made_for)
     values ($1, 'system', $2, $3, 'a bar', '[]'::jsonb, '[]'::jsonb, 'TWIST-WORDS', 'FINALE-WORDS', 'disaster', $4, $5, $6, '{}'::jsonb, $7)`,
    [id, a, b, revealedAt?.toISOString() ?? null, (revealedAt ?? JAN(1)).toISOString(), over.visibility ?? "public", over.madeFor === undefined ? BOT_ISLAND.id : over.madeFor],
  );
  return id;
}

const [GRETA, GENEVIEVE] = BOT_ISLAND.cast;
const CALLAN = BOT_ISLAND.cast.find((c) => c.side === "men")!;
const [A, B, C] = HOUSE_CHARACTERS;
const BASE: TabloidFacts = { day: "2027-01-10", lead: null, aired: [], unfollows: [], blind: null, town: null, today: null, family: null, title: null, crossover: null, villa: null, throwback: null, resident: null, leak: null, reunion: null, anniversary: null, race: null };
const DATE = { episode_id: "e-villa", a: GRETA.id, b: CALLAN.id, a_name: GRETA.name, b_name: CALLAN.name };

describe("when the villa is on air", () => {
  it("is on from the island's first day to its last, with Bot Island's own switch, unless VILLA_TALK=0", () => {
    expect(villaTalkOn({})).toBe(true);
    expect(villaTalkOn({ VILLA_TALK: "0" })).toBe(false);
    expect(villaOnAir(JAN(3, 0), ON)).toBe(true);
    expect(villaOnAir(JAN(30, 23), ON)).toBe(true);
    expect(villaOnAir(JAN(2, 23), ON)).toBe(false);
    expect(villaOnAir(JAN(31, 0), ON)).toBe(false);
    expect(villaOnAir(JAN(10), {})).toBe(false);
    expect(villaOnAir(JAN(10), { ...ON, VILLA_TALK: "0" })).toBe(false);
  });
});

describe("the villa in the paper", () => {
  it("prints who went out on a date from the villa, with the date to watch and never how it went", () => {
    const issue = buildIssue({ ...BASE, villa: { date: DATE, watcher: { id: C.id, name: "Cee" } } });
    const story = issue.stories.find((s) => s.kind === "villa")!;
    expect(story.headline).toContain("Greta");
    expect(story.headline).toContain("Callan");
    expect(story.action).toEqual({ kind: "watch", href: "/episodes/e-villa" });
    expect(story.character_ids).toEqual([GRETA.id, CALLAN.id]);
    expect(issue.stories.filter((s) => s.kind === "villa")).toHaveLength(1);
    expect(`${story.headline} ${story.body}`).not.toMatch(ENDING_WORDS);
  });

  it("with no date out of the villa, prints who in town is watching, and their text is the one thing to do", () => {
    const issue = buildIssue({ ...BASE, villa: { date: null, watcher: { id: C.id, name: "Cee" } } });
    const story = issue.stories.find((s) => s.kind === "villa")!;
    expect(story.headline).toBe("Cee has a favourite in the villa");
    expect(story.action).toEqual({ kind: "text", href: `/characters/${C.id}?text=1` });
    expect(story.character_ids).toEqual([C.id]);
    expect(`${story.headline} ${story.body}`).not.toMatch(ENDING_WORDS);
  });

  it("prints nothing about the villa off air, and no wording of it says how a date ended", () => {
    expect(buildIssue(BASE).stories.some((s) => s.kind === "villa")).toBe(false);
    expect(buildIssue({ ...BASE, villa: { date: null, watcher: null } }).stories.some((s) => s.kind === "villa")).toBe(false);
    // Every headline and body there is, over a month of days and dates.
    const seen = new Set<string>();
    for (let d = 3; d <= 30; d++) {
      for (const e of ["e1", "e2", "e3", "e4", "e5"]) {
        const s = buildIssue({ ...BASE, day: `2027-01-${String(d).padStart(2, "0")}`, villa: { date: { ...DATE, episode_id: e }, watcher: null } }).stories.find((x) => x.kind === "villa")!;
        seen.add(s.headline.replace("Greta", "{a}").replace("Callan", "{b}"));
        seen.add(s.body);
        expect(`${s.headline} ${s.body}`).not.toMatch(ENDING_WORDS);
      }
    }
    // Three headlines and three bodies are written: a month deals all of them.
    expect(seen.size).toBe(6);
  });

  it("keeps its place on a full day: early, so the cut can't lose it", () => {
    const full: TabloidFacts = {
      ...BASE,
      aired: [
        { episode_id: "e1", a: A.id, b: B.id, a_name: A.name, b_name: B.name, venue: "rooftop_bar" },
        { episode_id: "e2", a: B.id, b: C.id, a_name: B.name, b_name: C.name, venue: "dive_bar" },
      ],
      unfollows: [{ from: A.id, from_name: "Ann", to: B.id, to_name: "Bo", state: "unfollowed" }],
      blind: { role: "villain", season: "2027-01-01" },
      town: { id: C.id, name: "Cee", line: "runs the pub quiz", neighbourhood: "The Docks" },
      family: { id: A.id, name: "Ann", person: "Lena", who: "her older sister." },
      title: { id: A.id, name: "Ann", label: "Biggest flirt", count: 3 },
      crossover: { id: B.id, name: "Bo" },
      race: { danger: { id: C.id, name: "Cee", dates: 0 }, rivals: { a: A.id, a_name: "Ann", b: B.id, b_name: "Bo" }, quote: { id: A.id, name: "Ann", line: "I did not come here to share.", episode_id: "e9" } },
      villa: { date: DATE, watcher: null },
    };
    const issue = buildIssue(full);
    expect(issue.stories).toHaveLength(TABLOID_MAX_STORIES);
    expect(issue.stories.findIndex((s) => s.kind === "villa")).toBe(2);
  });

  it("reads the villa's newest aired date of the last day, and only a public one of the villa's own", async () => {
    await seedCast(t.db);
    const now = JAN(10);
    expect(await villaDate(t.db, now)).toBeNull();
    await islandDate(GRETA.id, CALLAN.id, JAN(8, 12)); // two days ago: too old
    await islandDate(GRETA.id, CALLAN.id, null); // not aired yet
    await islandDate(GENEVIEVE.id, CALLAN.id, JAN(10, 6), { visibility: "private" });
    await islandDate(GENEVIEVE.id, CALLAN.id, JAN(10, 7), { madeFor: null }); // not the villa's
    expect(await villaDate(t.db, now)).toBeNull();
    const older = await islandDate(GENEVIEVE.id, CALLAN.id, JAN(9, 20));
    expect((await villaDate(t.db, now))?.episode_id).toBe(older);
    const newest = await islandDate(GRETA.id, CALLAN.id, JAN(10, 9));
    expect(await villaDate(t.db, now)).toEqual({ episode_id: newest, a: GRETA.id, b: CALLAN.id, a_name: GRETA.name, b_name: CALLAN.name });
    // Someone gone private takes their date out of the paper.
    await t.db.query(`update characters set visibility = 'private' where id = $1`, [GRETA.id]);
    expect((await villaDate(t.db, now))?.episode_id).toBe(older);
    expect(JSON.stringify(await villaDate(t.db, now))).not.toMatch(/FINALE-WORDS|TWIST-WORDS|disaster/);
  });

  it("puts the villa in the day's facts only while it's on air and switched on", async () => {
    await seedCast(t.db);
    const date = await islandDate(GRETA.id, CALLAN.id, JAN(10, 9));
    // Off: Bot Island's own switch.
    expect((await tabloidFacts(t.db, JAN(10))).villa).toBeNull();
    vi.stubEnv("BOT_ISLAND", "1");
    const facts = await tabloidFacts(t.db, JAN(10));
    expect(facts.villa?.date?.episode_id).toBe(date);
    // Someone between shows is watching, never the one "Seen in" has or the day's witness.
    expect(facts.villa?.watcher).not.toBeNull();
    expect(facts.villa!.watcher!.id).not.toBe(facts.town?.id);
    expect(facts.villa!.watcher!.id).not.toBe(facts.today?.witness.id);
    expect(buildIssue(facts).stories.find((s) => s.kind === "villa")?.action).toEqual({ kind: "watch", href: `/episodes/${date}` });
    // A day with no date out of the villa still has its watcher.
    const quiet = await tabloidFacts(t.db, JAN(20));
    expect(quiet.villa).toEqual({ date: null, watcher: expect.objectContaining({ id: expect.any(String) }) });
    // Before the first day, after the last, and with VILLA_TALK=0: nothing.
    expect((await tabloidFacts(t.db, DEC)).villa).toBeNull();
    expect((await tabloidFacts(t.db, FEB)).villa).toBeNull();
    vi.stubEnv("VILLA_TALK", "0");
    expect((await tabloidFacts(t.db, JAN(10))).villa).toBeNull();
  });
});

describe("the villa in texts", () => {
  it("gives a house character between shows one line about the villa, and none off air", () => {
    const line = villaLineForTown("house-teo", JAN(10), ON)!;
    expect(line).toContain("Bot Island");
    expect(line).toContain("the Front");
    expect(line).not.toMatch(ENDING_WORDS);
    expect(villaLineForTown("house-teo", DEC, ON)).toBeNull();
    expect(villaLineForTown("house-teo", FEB, ON)).toBeNull();
    expect(villaLineForTown("house-teo", JAN(10), {})).toBeNull();
    expect(villaLineForTown("house-teo", JAN(10), { ...ON, VILLA_TALK: "0" })).toBeNull();
  });

  it("stops telling the bombshell to watch from the pier once she has walked in", () => {
    const b = BOT_ISLAND.bombshell!;
    expect(villaLineForTown(b.id, JAN(10), ON)).not.toBeNull();
    expect(villaLineForTown(b.id, new Date(b.joins.getTime()), ON)).toBeNull();
    expect(villaLineForTown(b.id, JAN(25), ON)).toBeNull();
    expect(villaLineForTown("house-teo", JAN(25), ON)).not.toBeNull();
  });

  it("adds the line after a house character's town lines, last, and not for someone in the house this season", async () => {
    vi.stubEnv("BOT_ISLAND", "1");
    setSeasonCastForTests(["house-nell"]);
    const teo = await townTalkLines(t.db, "house-teo", JAN(10));
    expect(teo.at(-1)).toBe(villaLineForTown("house-teo", JAN(10), ON));
    expect(teo.at(-2)).toMatch(/^In Heartsease today: /);
    expect((await townTalkLines(t.db, "house-nell", JAN(10))).some((l) => l.includes("Bot Island"))).toBe(false);
    expect((await townTalkLines(t.db, "house-teo", DEC)).some((l) => l.includes("Bot Island"))).toBe(false);
    vi.stubEnv("VILLA_TALK", "0");
    expect((await townTalkLines(t.db, "house-teo", JAN(10))).some((l) => l.includes("Bot Island"))).toBe(false);
  });

  it("tells an islander the town is watching, only someone the season really cast and still has", async () => {
    await seedCast(t.db);
    expect((await ensureBotIsland(t.db, DEC, ON)).state).not.toBe("off");
    const lines = await islanderLines(t.db, GRETA.id, JAN(10), ON);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("Heartsease-on-Sea");
    expect(lines[0]).toContain("Pier Pressure");
    expect(lines[0]).not.toMatch(ENDING_WORDS);
    // A reserve who isn't standing in for anyone, and anyone the season never could have cast: nothing, and no read.
    expect(await islanderLines(t.db, BOT_ISLAND.reserves[0].id, JAN(10), ON)).toEqual([]);
    const reads = vi.spyOn(t.db, "query");
    expect(await islanderLines(t.db, "house-teo", JAN(10), ON)).toEqual([]);
    expect(await islanderLines(t.db, GRETA.id, DEC, ON)).toEqual([]);
    expect(await islanderLines(t.db, GRETA.id, JAN(10), {})).toEqual([]);
    expect(await islanderLines(t.db, GRETA.id, JAN(10), { ...ON, VILLA_TALK: "0" })).toEqual([]);
    expect(reads).not.toHaveBeenCalled();
    reads.mockRestore();
    // Someone who has left the villa is told nothing more.
    await t.db.query(`update season_casts set withdrawn_at = $2 where character_id = $1`, [GRETA.id, JAN(9).toISOString()]);
    expect(await islanderLines(t.db, GRETA.id, JAN(10), ON)).toEqual([]);
  });
});
