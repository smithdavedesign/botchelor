// The paper's back pages take turns (lib/tabloid.ts layOut; David, 2026-12-31: "Take turns", keep 8 stories with a
// different mix in the last slots each day). Pure: every day here is passed in.
import { describe, expect, it } from "vitest";
import { layOut, TABLOID_BACK_SLOTS, TABLOID_MAX_STORIES, type StoryKind, type TabloidStory } from "@/lib/tabloid";

const story = (kind: StoryKind, n = 0): TabloidStory => ({ kind, headline: `${kind} ${n}`, body: "x", image: null, character_ids: [], action: { kind: "watch", href: "/house" } });
const FRONT: TabloidStory[] = [story("spotted", 1), story("spotted", 2), story("town-day"), story("villa"), story("resident"), story("danger"), story("rivals"), story("quote")];
const BACK: TabloidStory[] = [story("unfollow"), story("blind"), story("leak"), story("crossover"), story("town"), story("family"), story("on-this-day"), story("title")];
const days = (from: string, n: number) => Array.from({ length: n }, (_, i) => new Date(Date.parse(`${from}T00:00:00Z`) + i * 24 * 60 * 60 * 1000).toISOString().slice(0, 10));
const kinds = (stories: readonly TabloidStory[]) => stories.map((s) => s.headline);

describe("laying out an issue", () => {
  it("prints everything in its order when it all fits", () => {
    expect(layOut(FRONT.slice(0, 3), BACK.slice(0, 5), "2027-01-10")).toEqual([...FRONT.slice(0, 3), ...BACK.slice(0, 5)]);
    expect(layOut([], [], "2027-01-10")).toEqual([]);
    expect(layOut(FRONT, [], "2027-01-10")).toEqual(FRONT);
  });

  it("keeps a full paper at eight, the front pages first and in order", () => {
    for (const day of days("2027-01-01", 40)) {
      const out = layOut(FRONT.slice(0, 5), BACK, day);
      expect(out, day).toHaveLength(TABLOID_MAX_STORIES);
      expect(out.slice(0, 5), day).toEqual(FRONT.slice(0, 5));
    }
  });

  it("gives the back pages a different run each day, and every one of them a turn", () => {
    const front = FRONT.slice(0, 5);
    const printed = days("2027-01-01", 8).map((day) => kinds(layOut(front, BACK, day).slice(front.length)));
    // Three slots a day here (eight less the five in front), never the same three two days running.
    for (const [i, run] of printed.entries()) {
      expect(run).toHaveLength(3);
      if (i > 0) expect(run, `day ${i}`).not.toEqual(printed[i - 1]);
    }
    expect(new Set(printed.flat())).toEqual(new Set(kinds(BACK)));
    // Each prints about as often as the next: within one of each other over a full cycle.
    const counts = kinds(BACK).map((k) => printed.flat().filter((x) => x === k).length);
    expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1);
  });

  it("prints the back pages it picked in their usual order", () => {
    const order = new Map(kinds(BACK).map((k, i) => [k, i]));
    for (const day of days("2027-03-01", 20)) {
      const run = kinds(layOut(FRONT.slice(0, 6), BACK, day).slice(6)).map((k) => order.get(k)!);
      expect([...run].sort((a, b) => a - b), day).toEqual(run);
    }
  });

  it("keeps two slots for the back pages even when the front alone would fill the paper", () => {
    for (const day of days("2027-01-01", 10)) {
      const out = layOut(FRONT, BACK, day);
      expect(out, day).toHaveLength(TABLOID_MAX_STORIES);
      // The front's last two give way, in order: the resident and the first of the race stay.
      expect(out.slice(0, 6), day).toEqual(FRONT.slice(0, 6));
      expect(out.slice(6).every((s) => BACK.includes(s)), day).toBe(true);
    }
    expect(TABLOID_BACK_SLOTS).toBe(2);
    // With only one back-page story to print, the front keeps the rest.
    expect(kinds(layOut(FRONT, BACK.slice(0, 1), "2027-01-10"))).toEqual([...kinds(FRONT.slice(0, 7)), "unfollow 0"]);
  });

  it("is the same paper for the same day", () => {
    expect(layOut(FRONT, BACK, "2027-06-06")).toEqual(layOut(FRONT, BACK, "2027-06-06"));
  });
});
