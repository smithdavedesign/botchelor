// The town's week in the Sunday letter (lib/newsletter-issue.ts letterTown; docs/newsletter.md; the Heartsease world
// plan, phase 6): Pier Pressure's headlines as one section of the letter that already goes out, ending on "Text them".
// Off unless NEWSLETTER_TOWN=1. Every day here is passed in.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { letterContent, letterTown, letterTownOn, renderLetter, TOWN_HEADLINES, type LetterContent } from "@/lib/newsletter-issue";
import { ENDING_WORDS, type StoryAction, type TabloidIssue, type TabloidStory } from "@/lib/tabloid";
import { startTestDb } from "./helpers";

const BASE = "https://botchelor.example";
const WATCH: StoryAction = { kind: "watch", href: "/episodes/e1" };
const TEXT_TEO: StoryAction = { kind: "text", href: "/characters/house-teo?text=1" };
const story = (headline: string, action: StoryAction = WATCH): TabloidStory => ({ kind: "spotted", headline, body: "A source says it was 'a lot'.", image: null, character_ids: [], action });
const issue = (day: string, ...stories: TabloidStory[]): TabloidIssue => ({ day, stories });

// The letter for the reveal of Sunday 27 December 2026, built that evening.
const WEEK = "2026-12-27";
const NOW = new Date("2026-12-27T20:00:00Z");
const ON = { NEWSLETTER_TOWN: "1" };
const LETTER: LetterContent = { week_id: WEEK, reveal: null, dates: [], callers: null };
const TOWN = { headlines: ["SPOTTED: Teo & Nell at a karaoke booth", "The Christmas Eve lock-in: Wally saw it all."], text_path: "/characters/house-teo?text=1" };

describe("the switch", () => {
  it("is off unless NEWSLETTER_TOWN is 1", () => {
    expect(letterTownOn({})).toBe(false);
    expect(letterTownOn({ NEWSLETTER_TOWN: "0" })).toBe(false);
    expect(letterTownOn({ NEWSLETTER_TOWN: "yes" })).toBe(false);
    expect(letterTownOn(ON)).toBe(true);
  });
});

describe("the section in the letter (pure)", () => {
  it("is not in a letter without it: the letter reads as it did", () => {
    const plain = renderLetter(LETTER, BASE);
    expect(plain.html).not.toContain("This week in Heartsease");
    expect(plain.text).not.toContain("Pier Pressure");
  });

  it("carries the headlines and ends on a text to somebody in them, the link tagged like the letter's others", () => {
    const { html, text, subject } = renderLetter({ ...LETTER, town: TOWN }, BASE);
    expect(html).toContain("This week in Heartsease</h2>");
    expect(html).toContain("SPOTTED: Teo &amp; Nell at a karaoke booth<br>The Christmas Eve lock-in: Wally saw it all.");
    expect(html).toContain("Text them and ask what really happened</a>");
    const href = "https://botchelor.example/characters/house-teo?text=1&utm_source=newsletter&utm_medium=email&utm_campaign=2026-W52";
    expect(html).toContain(`href="${href.replace(/&/g, "&amp;")}"`);
    expect(text).toContain(`This week in Heartsease\nSPOTTED: Teo & Nell at a karaoke booth\nThe Christmas Eve lock-in: Wally saw it all.\n`);
    expect(text).toContain(`Text them and ask what really happened: ${href}`);
    // It sits before what's next, and the subject is the letter's own.
    expect(text.indexOf("This week in Heartsease")).toBeLessThan(text.indexOf("Next: the vote"));
    expect(subject).toBe(renderLetter(LETTER, BASE).subject);
    expect(text.slice(text.indexOf("This week in Heartsease"), text.indexOf("Next: the vote"))).not.toMatch(ENDING_WORDS);
  });

  it("with nobody to text, sends them to the paper", () => {
    const { html, text } = renderLetter({ ...LETTER, town: { headlines: ["Blind item"], text_path: null } }, BASE);
    expect(html).toContain("Read the whole paper</a>");
    expect(text).toContain("Read the whole paper: https://botchelor.example/pier-pressure?utm_source=newsletter");
  });
});

describe("the week it reads", () => {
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

  const print = (i: TabloidIssue) => t.db.query(`insert into tabloid_issues (day, stories, source, written_at) values ($1, $2::jsonb, 'template', $3)`, [i.day, JSON.stringify(i.stories), `${i.day}T00:20:00Z`]);
  const printWeek = async () => {
    await print(issue("2026-12-20", story("Too old")));
    await print(issue("2026-12-21", story("Monday's lead")));
    await print(issue("2026-12-22", story("Who was that with Marisol at a pottery class?", TEXT_TEO)));
    await print(issue("2026-12-24", story("The Christmas Eve lock-in: Wally saw it all.")));
    await print(issue("2026-12-27", story("SPOTTED: Teo and Nell at a karaoke booth")));
  };

  it("reads nothing while the switch is off", async () => {
    await printWeek();
    expect(await letterTown(t.db, NOW, {})).toBeNull();
    expect(await letterTown(t.db, NOW, { NEWSLETTER_TOWN: "0" })).toBeNull();
  });

  it("on: the week's newest front pages, three at most, and the newest story with somebody to text", async () => {
    await printWeek();
    expect(await letterTown(t.db, NOW, ON)).toEqual({
      headlines: ["SPOTTED: Teo and Nell at a karaoke booth", "The Christmas Eve lock-in: Wally saw it all.", "Who was that with Marisol at a pottery class?"],
      text_path: "/characters/house-teo?text=1",
    });
    expect(TOWN_HEADLINES).toBe(3);
  });

  it("a week the paper printed nothing has no section, and the town alone is not a letter", async () => {
    expect(await letterTown(t.db, NOW, ON)).toBeNull();
    await printWeek();
    // No reveal and no aired date this week: still no letter, whatever the town printed.
    expect(await letterContent(t.db, WEEK, NOW, ON)).toBeNull();
  });
});
