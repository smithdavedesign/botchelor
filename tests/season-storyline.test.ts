import { describe, expect, it } from "vitest";
import { buildStorylines, messiness, type StorylineInput } from "@/lib/season-storyline";

const base = (over: Partial<StorylineInput> = {}): StorylineInput => ({
  suitors: ["a", "b", "c", "d"],
  inPlay: new Set(["a", "b", "c"]),
  ceremonies: [{ week: 1, remaining: ["a", "b", "c"], out: ["d"] }],
  week: [
    { suitor: "c", dates: 0, best: null },
    { suitor: "b", dates: 1, best: { ending: "friends", venue: null } },
    { suitor: "a", dates: 3, best: { ending: "second_date", venue: null } },
  ],
  totals: new Map([["a", 6], ["b", 2], ["c", 1], ["d", 1]]),
  rivalries: [
    { kind: "rivals", a: "a", b: "d", about: "lead", weight: 9 },
    { kind: "rivals", a: "b", b: "a", about: "lead", weight: 5 },
    { kind: "rivals", a: "c", b: "b", about: "someone-else", weight: 8 },
  ],
  lead: "lead",
  roles: { b: "villain" },
  lines: [
    { suitor: "a", line: "It was lovely.", episode_id: "e3" },
    { suitor: "a", line: "I'm not jealous. I just hate that she got the rose first.", episode_id: "e2" },
    { suitor: "a", line: "We agreed on a second date, and I never do that.", episode_id: "e1" },
  ],
  ...over,
});

describe("the season's storylines (lib/season-storyline.ts)", () => {
  it("gives each suitor her roses, dates, rival, role and standing", () => {
    const [a, b, c, d] = buildStorylines(base());
    expect(a).toMatchObject({ state: "in", roses: 1, dates_this_week: 3, dates_total: 6, role: null, in_danger: false });
    // Her rival is someone still in: d went home, so it is b.
    expect(a.rival_id).toBe("b");
    expect(b).toMatchObject({ rival_id: "a", role: "villain", in_danger: false });
    // A rivalry over somebody else isn't the season's.
    expect(c).toMatchObject({ rival_id: null, in_danger: true, dates_this_week: 0 });
    expect(d).toMatchObject({ state: "out", out_week: 1, roses: 0, dates_this_week: 0, rival_id: null, in_danger: false });
  });

  it("names nobody in danger before the week's first date, with two left, or when the worst already has a date rose", () => {
    expect(buildStorylines(base({ week: base().week.map((v) => ({ ...v, dates: 0, best: null })) })).some((s) => s.in_danger)).toBe(false);
    expect(buildStorylines(base({ inPlay: new Set(["a", "c"]) })).some((s) => s.in_danger)).toBe(false);
    expect(buildStorylines(base({ week: [{ suitor: "c", dates: 1, best: { ending: "second_date", venue: null } }, ...base().week.slice(1)] })).some((s) => s.in_danger)).toBe(false);
  });

  it("picks the messiest line to camera, never one that gives an ending away", () => {
    const [a] = buildStorylines(base());
    expect(a).toMatchObject({ messiest_line: "I'm not jealous. I just hate that she got the rose first.", episode_id: "e2" });
    expect(messiness("We agreed on a second date.")).toBe(0);
    expect(messiness("It ended as friends, and I hate it.")).toBe(0);
    expect(messiness("Fine.")).toBe(1);
    const [only] = buildStorylines(base({ lines: [{ suitor: "a", line: "A disaster, start to finish.", episode_id: "e9" }] }));
    expect(only).toMatchObject({ messiest_line: null, episode_id: null });
  });
});
