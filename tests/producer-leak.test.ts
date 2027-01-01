// The producer's leak (lib/producer-leak.ts; docs/PRDs/heartsease-world.md, phase 3): Pier Pressure prints the next thing
// on the network's calendar, a day to a week ahead. A night, never a person or an ending. Every time here is passed in.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { BOT_ISLAND } from "@/lib/bot-island-config";
import { COMING_KINDS, comingUp, LEAK_DAYS, LEAK_TEMPLATES, leakStory, PRODUCER, producerLeaksOn, type Coming } from "@/lib/producer-leak";
import { buildIssue, ENDING_WORDS, tabloidFacts, type TabloidFacts } from "@/lib/tabloid";
import { startTestDb } from "./helpers";

const at = (iso: string) => new Date(iso);
const ISLAND = { BOT_ISLAND: "1" };
const CONTACT = { id: "house-x", name: "Nell" };
const BASE: TabloidFacts = { day: "2027-02-10", lead: null, aired: [], unfollows: [], blind: null, town: null, today: null, family: null, title: null, crossover: null, villa: null, throwback: null, resident: null, leak: null, reunion: null, anniversary: null, race: null };

describe("what's coming (pure)", () => {
  it("is the soonest fixed thing on the calendar, a day to a week ahead", () => {
    // Mid-February: the lock-in on the 14th is the next of the calendar's days.
    expect(comingUp(at("2027-02-10T12:00:00Z"), {})).toEqual({ kind: "event", name: "The Valentine's lock-in", days: 4, where: expect.any(String) });
    expect(comingUp(at("2027-02-13T23:59:00Z"), {})).toMatchObject({ kind: "event", days: 1 });
    // The day itself is not a leak, and after it the next thing takes over.
    expect(comingUp(at("2027-02-14T00:00:00Z"), {})?.name).not.toBe("The Valentine's lock-in");
  });

  it("leaks Bot Island's first and last night only while the show is switched on", () => {
    const eve = at("2027-01-01T09:00:00Z");
    expect(comingUp(eve, ISLAND)).toEqual({ kind: "island", name: "Bot Island", days: 2, where: null });
    expect(comingUp(eve, {})?.kind).not.toBe("island");
    // The last night is the day before the morning the season ends on.
    const last = new Date(BOT_ISLAND.ends.getTime() - 24 * 60 * 60 * 1000);
    expect(comingUp(new Date(last.getTime() - 3 * 24 * 60 * 60 * 1000), ISLAND)).toEqual({ kind: "island-finale", name: "Bot Island", days: 3, where: null });
  });

  it("leaks the Awards night and the next season's first day, and nothing in a week with neither", () => {
    expect(comingUp(at("2027-12-27T10:00:00Z"), { TOWN_DAY: "0" })).toEqual({ kind: "awards", name: "the Heartsease Awards", days: 4, where: null });
    expect(comingUp(at("2027-12-27T10:00:00Z"), { TOWN_DAY: "0", AWARDS_NIGHT: "0" })).toEqual({ kind: "season", name: "the new season", days: 5, where: null });
    expect(comingUp(at("2027-06-10T10:00:00Z"), { TOWN_DAY: "0" })).toBeNull();
    for (const day of ["2027-03-03", "2027-07-19", "2027-10-28"]) {
      const c = comingUp(at(`${day}T10:00:00Z`), ISLAND);
      if (c) expect(c.days >= 1 && c.days <= LEAK_DAYS, day).toBe(true);
    }
  });

  it("never leaks a day that is already on", () => {
    // New Year's fireworks run over two days: on the first, the second is not news.
    const c = comingUp(at("2027-12-31T08:00:00Z"), { AWARDS_NIGHT: "0" });
    expect(c?.name).not.toBe("Fireworks off the pier");
  });
});

describe("the story (pure)", () => {
  const coming = (kind: Coming["kind"], days = 3): Coming => ({ kind, name: kind === "event" ? "The Valentine's lock-in" : kind === "awards" ? "the Heartsease Awards" : kind === "season" ? "the new season" : "Bot Island", days, where: kind === "event" ? "on Neon Mile" : null });

  it("names a night and when, quotes nobody but the producer, and ends on a text to someone who heard", () => {
    for (const kind of COMING_KINDS) {
      const story = leakStory(coming(kind), "2027-02-10", CONTACT);
      expect(story.kind).toBe("leak");
      expect(story.headline.startsWith("LEAKED: ")).toBe(true);
      expect(story.headline).toContain("in 3 days");
      expect(`${story.headline} ${story.body}`).not.toMatch(/\{\w+\}/);
      expect(story.body).toContain(PRODUCER.name);
      expect(story.body.endsWith("Nell has heard, obviously.")).toBe(true);
      expect(story.character_ids).toEqual(["house-x"]);
      expect(story.action).toEqual({ kind: "text", href: "/characters/house-x?text=1" });
      expect(leakStory(coming(kind), "2027-02-10", CONTACT)).toEqual(story);
    }
    expect(leakStory(coming("event", 1), "2027-02-13", CONTACT).headline).toBe("LEAKED: The Valentine's lock-in, tomorrow");
    expect(leakStory(coming("event"), "2027-02-11", CONTACT).body).toContain("the Valentine's lock-in on Neon Mile");
  });

  it("never says how a date ended, and never names a gender", () => {
    for (const line of LEAK_TEMPLATES) {
      expect(line, line).not.toMatch(ENDING_WORDS);
      expect(line, line).not.toMatch(/\b(he|she|him|her|his|hers)\b/i);
    }
  });

  it("is a back-page story: after the blind item, ahead of what's seen around town", () => {
    const kinds = buildIssue({
      ...BASE,
      blind: { role: "villain", season: "2026-12-01" },
      leak: { coming: coming("event"), contact: CONTACT },
      town: { id: "t", name: "Teo", line: "Teo was seen on the pier.", neighbourhood: "The Front" },
    }).stories.map((s) => s.kind);
    expect(kinds.filter((k) => k !== "blind")).toEqual(["leak", "town"]);
    expect(buildIssue(BASE).stories).toEqual([]);
  });

  it("is on unless PRODUCER_LEAKS=0", () => {
    expect(producerLeaksOn({})).toBe(true);
    expect(producerLeaksOn({ PRODUCER_LEAKS: "0" })).toBe(false);
  });
});

describe("in the day's facts", () => {
  let t: Awaited<ReturnType<typeof startTestDb>>;
  beforeAll(async () => {
    t = await startTestDb();
  });
  afterAll(async () => {
    await t.close();
  });
  beforeEach(async () => {
    await t.reset();
  });

  it("pairs what's coming with someone between shows the day's other stories don't name", async () => {
    const facts = await tabloidFacts(t.db, at("2027-02-10T00:20:00Z"));
    expect(facts.leak).toMatchObject({ coming: { kind: "event", name: "The Valentine's lock-in", days: 4 }, contact: { id: expect.any(String), name: expect.any(String) } });
    const taken = [facts.town?.id, facts.today?.witness.id, facts.villa?.watcher?.id].filter(Boolean);
    expect(taken).not.toContain(facts.leak!.contact.id);
    const story = buildIssue(facts).stories.find((s) => s.kind === "leak");
    expect(story?.headline).toBe("LEAKED: The Valentine's lock-in, in 4 days");
  });
});
