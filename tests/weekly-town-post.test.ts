// "This week in Heartsease" (lib/weekly-town-post.ts; docs/PRDs/heartsease-world.md, phase 6): a week of Pier Pressure as
// one post to paste. It shows text and posts nothing. Every day here is passed in or pinned.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const visitor = vi.hoisted(() => ({ cookie: null as string | null }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (visitor.cookie && visitor.cookie.split("=")[0] === name ? { name, value: visitor.cookie.split("=").slice(1).join("=") } : undefined),
    has: () => false,
    getAll: () => [],
  }),
  headers: async () => new Headers(),
}));

import { renderToStaticMarkup } from "react-dom/server";
import AdminTownPostPage from "@/app/admin/town-post/page";
import { ENDING_WORDS, type TabloidIssue, type TabloidStory } from "@/lib/tabloid";
import { TOWN_POST_DAYS, townPost, townWeek } from "@/lib/weekly-town-post";
import { startTestDb } from "./helpers";

const SITE = "https://botchelor.example";
const story = (headline: string): TabloidStory => ({ kind: "spotted", headline, body: "A source says it was 'a lot'.", image: null, character_ids: [], action: { kind: "watch", href: "/episodes/e1" } });
const issue = (day: string, ...headlines: string[]): TabloidIssue => ({ day, stories: headlines.map(story) });

describe("the post (pure)", () => {
  const WEEK = [
    issue("2027-02-08", "SPOTTED: Teo and Nell at a karaoke booth", "Blind item"),
    issue("2027-02-10", "Who was that with Marisol at a pottery class?"),
    issue("2027-02-09", "SPOTTED: Teo and Nell at a karaoke booth", "Teo leads Hottest"),
    issue("2027-02-14", "The Valentine's lock-in: Wally saw it all"),
  ];

  it("is a title, a short opening, one headline a day oldest first, and one link to the paper", () => {
    const post = townPost(WEEK, SITE)!;
    expect(post.title).toBe("This week in Heartsease-on-Sea (8 Feb to 14 Feb)");
    expect(post.body.split("\n")).toEqual([
      expect.stringContaining("Pier Pressure"),
      "",
      "- **Mon 8 Feb:** SPOTTED: Teo and Nell at a karaoke booth",
      // The same lead two days running: the second day's next story stands in.
      "- **Tue 9 Feb:** Teo leads Hottest",
      "- **Wed 10 Feb:** Who was that with Marisol at a pottery class?",
      "- **Sun 14 Feb:** The Valentine's lock-in: Wally saw it all",
      "",
      "The whole paper, and the dates themselves: https://botchelor.example/pier-pressure",
    ]);
    expect(post).toMatchObject({ from: "2027-02-08", to: "2027-02-14", days: 4 });
    expect(post.body.match(/https?:\/\//g)).toHaveLength(1);
  });

  it("says only what the paper printed, so never how a date ended, and carries no hashtag", () => {
    const post = townPost(WEEK, SITE)!;
    expect(`${post.title}\n${post.body}`).not.toMatch(ENDING_WORDS);
    expect(post.body).not.toContain("#");
  });

  it("is one day's post for a week with one issue, and nothing for a week with none", () => {
    expect(townPost([issue("2027-02-08", "Blind item")], SITE)).toMatchObject({ title: "This week in Heartsease-on-Sea (8 Feb)", days: 1 });
    expect(townPost([], SITE)).toBeNull();
    expect(townPost([{ day: "2027-02-08", stories: [] }], SITE)).toBeNull();
    // A day whose every story the week already ran adds no line.
    expect(townPost([issue("2027-02-08", "Blind item"), issue("2027-02-09", "Blind item")], SITE)).toMatchObject({ days: 1 });
  });
});

describe("the week it reads, and the admin page", () => {
  let t: Awaited<ReturnType<typeof startTestDb>>;
  beforeAll(async () => {
    t = await startTestDb();
  });
  afterAll(async () => {
    await t.close();
  });
  beforeEach(async () => {
    await t.reset();
    visitor.cookie = null;
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const NOW = new Date("2027-02-14T18:00:00Z");
  const print = (i: TabloidIssue) => t.db.query(`insert into tabloid_issues (day, stories, source, written_at) values ($1, $2::jsonb, 'template', $3)`, [i.day, JSON.stringify(i.stories), `${i.day}T00:20:00Z`]);

  it("reads the seven days ending today, oldest first, and skips a day that printed nothing", async () => {
    await print(issue("2027-02-14", "Today's lead"));
    await print(issue("2027-02-08", "A week ago's lead"));
    await print(issue("2027-02-07", "Too old"));
    await print({ day: "2027-02-11", stories: [] });
    const week = await townWeek(t.db, NOW);
    expect(week.map((i) => i.day)).toEqual(["2027-02-08", "2027-02-14"]);
    expect(TOWN_POST_DAYS).toBe(7);
    expect(townPost(week, SITE)!.body).toContain("- **Mon 8 Feb:** A week ago's lead");
  });

  it("shows nothing to anybody who isn't a signed-in admin", async () => {
    await print(issue("2027-02-14", "Today's lead"));
    const html = renderToStaticMarkup(await AdminTownPostPage());
    expect(html).toContain("Sign in to an admin account to see this.");
    expect(html).not.toContain("Today&#x27;s lead");
    expect(html).not.toContain("textarea");
  });
});
