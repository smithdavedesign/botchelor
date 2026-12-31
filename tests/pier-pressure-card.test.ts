// Pier Pressure's front page as a share card (app/api/og/pier-pressure/[day]; docs/PRDs/heartsease-world.md, phase 6):
// the masthead, the day and the first three headlines of a day's issue, named by the issue's own day in the page's
// metadata. Words the paper already printed, so never an ending. The clock is pinned where the page reads it.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, has: () => false, getAll: () => [] }),
  headers: async () => new Headers(),
}));

import { GET as cardGet } from "@/app/api/og/pier-pressure/[day]/route";
import { generateMetadata } from "@/app/pier-pressure/page";
import { SHARE_IMAGE } from "@/lib/seo";
import { clearSharedCache } from "@/lib/shared-cache";
import { FRONT_PAGE_HEADLINES, FRONT_PAGE_LEAD_MAX, FRONT_PAGE_LINE_MAX, frontPage, type TabloidIssue, type TabloidStory } from "@/lib/tabloid";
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
  clearSharedCache({ hard: true });
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const story = (headline: string): TabloidStory => ({ kind: "spotted", headline, body: "A source at the next table says it was 'a lot'.", image: null, character_ids: ["house-teo"], action: { kind: "watch", href: "/episodes/e1" } });
const HEADLINES = ["SPOTTED: Teo and Nell at a karaoke booth", "The Valentine's lock-in: Wally saw it all", "Blind item", "Teo leads Hottest"];
const issueOf = (day: string, headlines = HEADLINES): TabloidIssue => ({ day, stories: headlines.map(story) });
const print = (issue: TabloidIssue) => t.db.query(`insert into tabloid_issues (day, stories, source, written_at) values ($1, $2::jsonb, 'template', $3)`, [issue.day, JSON.stringify(issue.stories), `${issue.day}T00:20:00Z`]);
const card = (day: string) => cardGet(new Request(`http://localhost/api/og/pier-pressure/${day}`), { params: Promise.resolve({ day }) });
const metaFor = (day?: string) => generateMetadata({ searchParams: Promise.resolve(day ? { day } : {}) });
/** A page's metadata with this one share picture. */
const withCard = (url: string) => ({ openGraph: { images: [expect.objectContaining({ url })] } });

describe("the front page, as the card prints it", () => {
  it("is the issue's first three headlines", () => {
    expect(frontPage(issueOf("2027-02-14"))).toEqual(HEADLINES.slice(0, FRONT_PAGE_HEADLINES));
    expect(frontPage(issueOf("2027-02-14", ["Only one"]))).toEqual(["Only one"]);
  });

  it("cuts a headline that runs on, the lead with more room than the rest, and never mid-punctuation", () => {
    const long = 'Marisol, to camera: "He said no to the cemetery and admitted he\'s scared to be the first to jump, which is the most honest thing a man has said to me"';
    const [lead, second] = frontPage(issueOf("2027-02-14", [long, long]));
    expect(lead.length).toBeLessThanOrEqual(FRONT_PAGE_LEAD_MAX);
    expect(second.length).toBeLessThanOrEqual(FRONT_PAGE_LINE_MAX);
    expect(lead.length).toBeGreaterThan(second.length);
    for (const line of [lead, second]) {
      expect(line.endsWith("…")).toBe(true);
      expect(line).not.toMatch(/[\s,;:.!?"'“”]…$/);
      expect(long.startsWith(line.slice(0, -1))).toBe(true);
    }
  });
});

describe("GET /api/og/pier-pressure/<day>", () => {
  it("draws a day's front page, the same for everyone, and keeps it a day at the edge", async () => {
    await print(issueOf("2027-02-14"));
    const res = await card("2027-02-14");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("image/png");
    expect(res.headers.get("cache-control")).toContain("s-maxage=86400");
    expect((await res.arrayBuffer()).byteLength).toBeGreaterThan(5_000);
  });

  it("on a day with no issue of its own shows the newest of the days just before, as the page does, and nothing older", async () => {
    await print(issueOf("2027-02-14"));
    expect((await card("2027-02-16")).status).toBe(200);
    expect((await card("2027-02-17")).status).toBe(200);
    expect((await card("2027-02-18")).status).toBe(404);
    // Never a later day's issue for an earlier day.
    expect((await card("2027-02-13")).status).toBe(404);
  });

  it("is not found for anything that isn't a day, or a day with nothing printed", async () => {
    for (const day of ["latest", "2027-13-45", "20270214", "2027-02-14x", "..%2F..%2Fetc"]) expect((await card(day)).status, day).toBe(404);
    expect((await card("2027-02-14")).status).toBe(404);
    // An issue that printed nothing has no front page.
    await t.db.query(`insert into tabloid_issues (day, stories, source, written_at) values ('2027-02-14', '[]'::jsonb, 'empty', '2027-02-14T00:20:00Z')`);
    expect((await card("2027-02-14")).status).toBe(404);
  });
});

describe("the page names its card", () => {
  it("by the issue's own day: today's while it's the newest, the day asked for in the archive", async () => {
    vi.useFakeTimers({ now: new Date("2027-02-15T09:00:00Z"), toFake: ["Date"] });
    await print(issueOf("2027-02-14"));
    await print(issueOf("2027-02-10"));
    // No issue yet today: the newest one's card, under its own day.
    expect(await metaFor()).toMatchObject(withCard("/api/og/pier-pressure/2027-02-14"));
    expect(await metaFor("2027-02-10")).toMatchObject(withCard("/api/og/pier-pressure/2027-02-10"));
    await print(issueOf("2027-02-15"));
    clearSharedCache({ hard: true });
    expect(await metaFor()).toMatchObject(withCard("/api/og/pier-pressure/2027-02-15"));
  });

  it("keeps the site's own card when there is no issue to show", async () => {
    vi.useFakeTimers({ now: new Date("2027-02-15T09:00:00Z"), toFake: ["Date"] });
    expect(await metaFor()).toMatchObject(withCard(SHARE_IMAGE.url));
    expect(await metaFor("2027-02-01")).toMatchObject(withCard(SHARE_IMAGE.url));
  });
});
