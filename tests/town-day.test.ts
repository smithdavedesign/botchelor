// The town's day (lib/town-day.ts; docs/PRDs/heartsease-world.md, phase 2): the calendar, the week's surprise and the
// weather as one fact the tabloid, the house scene and a house character's texts are handed. Dealt from the date, never
// an ending, and every tabloid story about it ends on one action. Every time here is passed in.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { scenePrompt, type SceneFacts } from "@/lib/house-scenes";
import { checkShowText } from "@/lib/safety";
import { setSeasonCastForTests } from "@/lib/season-cast";
import { buildIssue, ENDING_WORDS, tabloidFacts, type TabloidFacts } from "@/lib/tabloid";
import { townDay, townDayLine, townSeason, townSourceFor } from "@/lib/town-day";
import { TOWN_EVENTS, TOWN_LOCALS, TOWN_SLUGS, TOWN_SURPRISES, TOWN_WEATHERS, townEventOn, townSurpriseOn, townWeather } from "@/lib/town-map";
import { townTalkLines } from "@/lib/town-talk";
import { startTestDb } from "./helpers";

const DAY_MS = 86_400_000;
const day = (iso: string) => new Date(`${iso}T12:00:00Z`);
/** Every day of two years, at noon UTC. */
const DAYS = Array.from({ length: 730 }, (_, i) => new Date(Date.UTC(2026, 0, 1, 12) + i * DAY_MS));

describe("the calendar's new days", () => {
  it("has the February heatwave that isn't, and the power out at the house on storm night", () => {
    expect(townEventOn(day("2027-02-21"))?.id).toBe("false-heatwave");
    expect(townWeather(day("2027-02-22"))).toBe("clear");
    expect(TOWN_EVENTS.find((e) => e.id === "storm-night")!.line).toMatch(/power is out up at the show's house/);
  });
});

describe("the week's surprise", () => {
  it("falls on one day of a week at most, the same all day, never on a calendar day and never the week before's", () => {
    const hits = DAYS.flatMap((d) => (townSurpriseOn(d) ? [d] : []));
    expect(hits.length).toBeGreaterThan(90);
    expect(hits.length).toBeLessThanOrEqual(105);
    for (const [i, d] of hits.entries()) {
      expect(townEventOn(d), d.toISOString()).toBeNull();
      expect(townSurpriseOn(new Date(d.getTime() - 11 * 3_600_000))).toEqual(townSurpriseOn(new Date(d.getTime() + 11 * 3_600_000)));
      if (i) {
        expect(d.getTime() - hits[i - 1].getTime(), d.toISOString()).toBeGreaterThanOrEqual(DAY_MS);
        if (d.getTime() - hits[i - 1].getTime() <= 13 * DAY_MS) expect(townSurpriseOn(d)!.id, d.toISOString()).not.toBe(townSurpriseOn(hits[i - 1])!.id);
      }
    }
    // One a week: no Monday-to-Sunday week holds two.
    const weeks = hits.map((d) => Math.floor((d.getTime() - Date.UTC(2025, 11, 29)) / (7 * DAY_MS)));
    expect(new Set(weeks).size).toBe(weeks.length);
    expect(new Set(hits.map((d) => townSurpriseOn(d)!.id)).size).toBe(TOWN_SURPRISES.length);
  });

  it("is written once: on a real street, in the show's rules, with no name and nothing a date ended on", () => {
    const cast = HOUSE_CHARACTERS.map((c) => c.name.split(" ")[0]);
    for (const s of TOWN_SURPRISES) {
      expect(TOWN_SLUGS, s.id).toContain(s.slug);
      expect(`${s.name} ${s.line}`, s.id).not.toMatch(ENDING_WORDS);
      expect(checkShowText({ line: s.line }).ok, s.id).toBe(true);
      for (const name of cast) expect(s.line, s.id).not.toMatch(new RegExp(`\\b${name}\\b`));
    }
    expect(new Set(TOWN_SURPRISES.map((s) => s.id)).size).toBe(TOWN_SURPRISES.length);
  });
});

describe("a day in town", () => {
  it("says the weather in the season's words, and what's on: the calendar's day first, else the surprise", () => {
    expect([day("2026-12-31"), day("2027-04-10"), day("2027-07-11"), day("2027-10-31")].map(townSeason)).toEqual(["winter", "spring", "summer", "autumn"]);
    const festival = townDay(day("2027-07-11"));
    expect(festival).toMatchObject({ day: "2027-07-11", season: "summer", happening: { id: "pier-festival", where: "on the Front", surprise: false } });
    expect(townDayLine(festival)).toMatch(/^In Heartsease today: .+\. The Pier Festival, on the Front: Three days of music/);
    const storm = townDay(day("2026-11-05"));
    expect(storm.weather).toBe("storm");
    expect(storm.sky).toMatch(/storm/);
    const surprise = DAYS.find((d) => townSurpriseOn(d))!;
    expect(townDay(surprise).happening).toMatchObject({ id: townSurpriseOn(surprise)!.id, surprise: true });
    const plain = DAYS.find((d) => !townEventOn(d) && !townSurpriseOn(d))!;
    expect(townDay(plain).happening).toBeNull();
    expect(townDayLine(townDay(plain))).toMatch(/^In Heartsease today: [^.]+\.$/);
  });

  it("no day's words say how a date ended, across two years", () => {
    const seen = new Set<string>();
    for (const d of DAYS) {
      const line = townDayLine(townDay(d));
      expect(line, d.toISOString()).not.toMatch(ENDING_WORDS);
      seen.add(`${townSeason(d)}:${townWeather(d)}`);
    }
    // Every weather but the storm (storm night only) turns up in every season.
    for (const season of ["winter", "spring", "summer", "autumn"]) for (const w of TOWN_WEATHERS.filter((x) => x !== "storm")) expect(seen, `${season} ${w}`).toContain(`${season}:${w}`);
  });

  it("quotes a local whose day takes them to that street, and the paper's photographer when none does", () => {
    for (const slug of TOWN_SLUGS) expect(TOWN_LOCALS.map((l) => l.id), slug).toContain(townSourceFor(slug, "2026-12-31").id);
    expect(townSourceFor("the-docks", "2026-12-31").id).toBe("local-nan");
    expect(townSourceFor("nowhere", "2026-12-31").id).toBe("local-gull");
    expect(townSourceFor("neon-mile", "2026-12-31")).toEqual(townSourceFor("neon-mile", "2026-12-31"));
  });
});

const [A, B, C] = HOUSE_CHARACTERS;
const BASE: TabloidFacts = {
  day: "2026-11-05",
  lead: null,
  aired: [{ episode_id: "e1", a: A.id, b: B.id, a_name: A.name, b_name: B.name, venue: "rooftop_bar" }],
  unfollows: [],
  blind: null,
  town: null,
  today: null,
  family: null,
  title: null,
  crossover: null,
  villa: null,
  throwback: null,
  resident: null,
  leak: null,
  reunion: null,
  anniversary: null,
  race: null,
};
const SOURCE = { name: "Gull", role: "Pier Pressure's photographer", quote: "I don't take sides. I take pictures. The paper picks the side." };
const WITNESS = { id: C.id, name: "Cee" };

describe("the tabloid's story about it", () => {
  it("comes right after Spotted, names a local and ends on one action: a text to who saw it", () => {
    const today = { sky: "x", happening: townDay(day("2026-11-05")).happening, source: SOURCE, witness: WITNESS };
    const issue = buildIssue({ ...BASE, today });
    expect(issue.stories.map((s) => s.kind)).toEqual(["spotted", "town-day"]);
    expect(issue.stories[1]).toMatchObject({ headline: "Storm night: Cee saw it all", character_ids: [C.id], action: { kind: "text", href: `/characters/${C.id}?text=1` } });
    expect(issue.stories[1].body).toContain(`Gull, Pier Pressure's photographer, was asked for a comment: "I don't take sides.`);
    expect(issue.stories[1].body).toContain("Cee was on the Front for the whole thing.");
    expect(buildIssue({ ...BASE, today: null }).stories.map((s) => s.kind)).toEqual(["spotted"]);
  });

  it("never says how a date ended: every calendar day, every surprise and the fog, with every local quoted", () => {
    const happenings = [...DAYS.flatMap((d) => townDay(d).happening ?? []), null];
    for (const happening of happenings) {
      for (const l of TOWN_LOCALS) {
        const s = buildIssue({ ...BASE, aired: [], today: { sky: "a sea fog so thick the pier's lights are a rumour", happening, source: { name: l.name, role: l.role, quote: l.lines[0].text }, witness: WITNESS } }).stories[0];
        expect(`${s.headline} ${s.body}`, `${happening?.id ?? "fog"} ${l.id}`).not.toMatch(ENDING_WORDS);
        expect(s.action.kind).toBe("text");
      }
    }
  });
});

describe("read from the database", () => {
  let t: Awaited<ReturnType<typeof startTestDb>>;
  beforeAll(async () => {
    t = await startTestDb();
  });
  afterAll(async () => {
    await t.close();
  });
  beforeEach(async () => {
    await t.reset();
    // A season of two: everyone else in the house is between shows, in town.
    setSeasonCastForTests([A.id, B.id]);
  });
  afterEach(() => setSeasonCastForTests(null));

  it("on storm night somebody between shows saw it; on a plain clear day the paper has nothing to say about the weather", async () => {
    const storm = await tabloidFacts(t.db, new Date("2026-11-05T09:20:00Z"));
    expect(storm.today).toMatchObject({ happening: { id: "storm-night" } });
    expect([A.id, B.id]).not.toContain(storm.today!.witness.id);
    expect(storm.today!.witness.id).not.toBe(storm.town?.id);
    expect(buildIssue(storm).stories.map((s) => s.kind)).toContain("town-day");

    const plain = DAYS.find((d) => !townEventOn(d) && !townSurpriseOn(d) && townWeather(d) === "clear")!;
    expect((await tabloidFacts(t.db, plain)).today).toBeNull();
  });

  it("TOWN_DAY=0 tells nobody: no story, no line in texts", async () => {
    vi.stubEnv("TOWN_DAY", "0");
    onTestFinished(() => void vi.unstubAllEnvs());
    const now = new Date("2026-11-05T09:20:00Z");
    expect((await tabloidFacts(t.db, now)).today).toBeNull();
    expect((await townTalkLines(t.db, C.id, now)).join(" ")).not.toContain("In Heartsease today");
  });

  it("a house character's texts end on the town's day, after its three lines", async () => {
    const lines = await townTalkLines(t.db, C.id, new Date("2026-11-05T09:20:00Z"));
    expect(lines.length).toBeLessThanOrEqual(4);
    expect(lines.at(-1)).toMatch(/^In Heartsease today: the big autumn storm, the pier shut\. Storm night, on the Front: /);
    expect(lines.at(-1)).toMatch(/mention it only when it fits\.$/);
  });
});

describe("the house's daily scene", () => {
  it("is told what's outside as colour, and nothing when there is no line", () => {
    const facts: SceneFacts = { id: "s", day: "2026-11-05", place: "kitchen", speakers: [], dates: [], notes: {}, takes: {}, askWrong: false, tension: null };
    expect(scenePrompt(facts)).not.toContain("Outside");
    const told = scenePrompt({ ...facts, town: townDayLine(townDay(day("2026-11-05"))) });
    expect(told).toMatch(/\nOutside \(colour only: one passing mention at most, never what the scene is about\): In Heartsease today: the big autumn storm/);
  });
});
