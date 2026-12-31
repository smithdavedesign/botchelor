import sharp from "sharp";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { GET as getPoster } from "@/app/shows/[id]/poster.png/route";
import { castRows, showClock } from "@/app/shows/show-poster";
import { startTestDb } from "./helpers";

const season = { number: 1, starts_at: "2027-01-03T00:00:00.000Z", ends_at: "2027-01-31T00:00:00.000Z" };

describe("a second show's poster clock", () => {
  it("names the premiere's day before it opens", () => {
    expect(showClock({ state: "next", format: "island", season }, new Date("2026-12-31T12:00:00Z"))).toBe("Premieres Sunday, January 3");
  });

  it("counts the day and names the next recoupling night once on air", () => {
    expect(showClock({ state: "now", format: "island", season }, new Date("2027-01-05T12:00:00Z"))).toBe("Day 3 of 28 · Recoupling Saturday");
    expect(showClock({ state: "now", format: "island", season }, new Date("2027-01-09T20:00:00Z"))).toBe("Day 7 of 28 · Recoupling tonight");
    expect(showClock({ state: "now", format: "island", season }, new Date("2027-01-25T12:00:00Z"))).toBe("Day 23 of 28 · Final recoupling Saturday");
  });

  it("says nothing once the season has ended", () => {
    expect(showClock({ state: "now", format: "island", season }, new Date("2027-02-01T00:00:00Z"))).toBeNull();
  });
});

describe("a second show's poster rows", () => {
  const sides = new Map<string, "women" | "men">([
    ["a", "women"],
    ["b", "men"],
    ["c", "women"],
    ["d", "men"],
  ]);
  it("puts one side of the villa a row when every face has a side", () => {
    expect(castRows([{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }], 4, sides)).toEqual([[{ id: "a" }, { id: "c" }], [{ id: "b" }, { id: "d" }]]);
  });
  it("falls back to billing order when a face has no side", () => {
    expect(castRows([{ id: "a" }, { id: "x" }, { id: "b" }], 2, sides)).toEqual([[{ id: "a" }, { id: "x" }], [{ id: "b" }]]);
  });
});

describe("GET /shows/<id>/poster.png", () => {
  let t: Awaited<ReturnType<typeof startTestDb>>;
  beforeAll(async () => {
    t = await startTestDb();
  });
  afterAll(async () => {
    await t.close();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const get = (format?: string) =>
    getPoster(new Request(`http://localhost/shows/bot-island/poster.png${format ? `?format=${format}` : ""}`), { params: Promise.resolve({ id: "bot-island" }) });

  it("isn't there while the show's switch is off", async () => {
    vi.stubEnv("BOT_ISLAND", "");
    expect((await get()).status).toBe(404);
  });

  it("draws the story size when asked, and the link preview's size for a format it doesn't know", async () => {
    vi.stubEnv("BOT_ISLAND", "1");
    const story = await get("story");
    expect(story.status).toBe(200);
    expect(story.headers.get("content-type")).toContain("image/png");
    expect(await sharp(Buffer.from(await story.arrayBuffer())).metadata()).toMatchObject({ width: 1080, height: 1920 });
    const odd = await get("billboard");
    expect(await sharp(Buffer.from(await odd.arrayBuffer())).metadata()).toMatchObject({ width: 1200, height: 630 });
  }, 60_000);
});
