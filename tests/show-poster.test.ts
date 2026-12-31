import { describe, expect, it } from "vitest";
import { castRows, showClock } from "@/app/shows/show-poster";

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
