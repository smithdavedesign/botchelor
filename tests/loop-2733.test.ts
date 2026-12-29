import { describe, expect, it } from "vitest";
import { tipLine } from "@/lib/choices";
import type { SideOutcome } from "@/lib/engine";
import { dateHeading, pulls, weakSpotLine } from "@/lib/heading";
import { endingWhy } from "@/lib/why";

// #2733 (the 2026-12-08-0610 run): an ending's explanation named a 1-point awkwardness as what sank a date, a heading said
// the awkwardness never lifts beside "awkwardness is mild", and a second date both answers lifted read as a contradiction.

const box = (chemistry: number, attraction: number, trust: number, awkwardness: number) => {
  const n = (final: number) => ({ start: final, delta: 0, final });
  return { chemistry: n(chemistry), attraction: n(attraction), trust: n(trust), awkwardness: n(awkwardness) };
};
const side: SideOutcome = { wants_another: false, agenda_met: false, satisfied: false, dealbreaker_hit: null, want_met: null, note_followed: null };
const sides: [SideOutcome, SideOutcome] = [side, side];
const names = ["Ada Lumen", "Bo Quill"] as const;

describe("#2733: a disaster no one number sank", () => {
  // As reported: awkwardness 41 (an ordinary 40) beside chemistry 66.
  const b = box(66, 50, 47, 41);

  it("says it fell short overall, with the score and the mark, not that 1 point outweighed chemistry", () => {
    const why = endingWhy("disaster", b, sides, "genuine_chemistry", 6, names)!;
    expect(why).toMatch(/^A disaster: it fell short overall, \+7\.8 where friends needs \+11\.0 \(best was chemistry 66\)\. No number cost it much on its own; trust 47 just never got high enough\./);
    expect(why).not.toMatch(/outweighed|weak spot|ran to/);
    expect(weakSpotLine(b, "genuine_chemistry", 6)).toBeNull();
  });

  it("without the arithmetic (no sides), still names no culprit", () => {
    expect(endingWhy("disaster", b, null, "genuine_chemistry", 6, names)).toMatch(/^A disaster: nothing landed hard enough \(best was chemistry 66\)\. /);
  });

  it("a tripped dealbreaker still leads", () => {
    const why = endingWhy("disaster", b, [side, { ...side, dealbreaker_hit: "smoking" }], "genuine_chemistry", 6, names)!;
    expect(why).toMatch(/^A disaster: Bo's dealbreaker tripped, and the date fell short overall, \+5\.8 where friends needs \+11\.0 \(best was chemistry 66\)\. /);
  });

  it("a number that did cost it is still the weak spot", () => {
    expect(endingWhy("disaster", box(66, 50, 47, 62), sides, "genuine_chemistry", 6, names)).toMatch(/^A disaster: awkwardness finished at 62, .*outweighed chemistry 66\. The weak spot was awkwardness/);
  });

  it("the heading agrees", () => {
    expect(dateHeading({ ending: "disaster", variables: b, sides }, names, "genuine_chemistry", null).says).toBe("heading for a disaster: nothing drags it down much, but nothing lifts it far enough");
  });
});

describe("#2733: a friends heading and a mild awkwardness", () => {
  const friends = (b: ReturnType<typeof box>) => dateHeading({ ending: "friends", variables: b, sides }, names, "genuine_chemistry", null);

  it("hardly any: it isn't what holds them there, in the line or in how to play it", () => {
    const b = box(66, 56, 52, 42);
    expect(pulls(b, "genuine_chemistry").at(-1)!.v).toBe("awkwardness");
    const h = friends(b);
    expect(h.says).toBe("closing as friends: chemistry is there, but not enough for more");
    expect(h.note).not.toMatch(/awkwardness reads as/);
  });

  it("mild but costing something: a little stiffness", () => {
    const h = friends(box(66, 56, 52, 46));
    expect(h.factors.join("; ")).toMatch(/awkwardness .* is mild/);
    expect(h.says).toBe("closing as friends: chemistry is there, but a little stiffness holds it back");
  });

  it("high: it never lifts, as before", () => {
    expect(friends(box(66, 56, 52, 70)).says).toMatch(/but the awkwardness never lifts$/);
  });
});

describe("#2733: an ending the two sides' answers moved opens with that", () => {
  const b = box(70, 60, 55, 38);
  const tip = (engine: "second_date" | "friends" | "disaster", ending: "second_date" | "friends" | "disaster", want: boolean) => tipLine({ a: want, b: want, engine }, ending, names);

  it("a second date two yeses lifted", () => {
    const why = endingWhy("second_date", b, sides, "genuine_chemistry", 6, names, null, tip("friends", "second_date", true))!;
    expect(why).toMatch(/^A second date: both of them wanted to see each other again, and that tipped it one step better than the numbers alone\. Chemistry 70 and attraction 60 helped\. /);
    expect(why).not.toMatch(/carried it/);
    expect(why.match(/tipped it/g)).toHaveLength(1);
  });

  it("a show date's two answers, and a later date's own label", () => {
    const line = tipLine({ a: true, b: true, engine: "friends", choices: { a: "yes", b: "yes" } }, "second_date", names);
    expect(endingWhy("second_date", b, sides, "genuine_chemistry", 6, names, 2, line)).toMatch(/^A third date: asked privately whether they'd see each other again, Ada said yes and Bo said yes, and that moved it one step better/);
  });

  it("friends lifted out of a disaster", () => {
    expect(endingWhy("friends", box(58, 50, 45, 45), sides, "genuine_chemistry", 6, names, null, tip("disaster", "friends", true))).toMatch(/^Just friends: both of them wanted .* alone\. It was warm enough \(chemistry 58\), but trust 45 never got there\. /);
  });

  it("one moved a step down blames no number: the numbers alone would have ended it better", () => {
    for (const [engine, ending, label] of [["second_date", "friends", "Just friends"], ["friends", "disaster", "A disaster"]] as const) {
      const why = endingWhy(ending, b, sides, "genuine_chemistry", 6, names, null, tip(engine, ending, false))!;
      expect(why).toMatch(new RegExp(`^${label}: neither of them wanted to see the other again, and that tipped it one step worse than the numbers alone\\. Endings read`));
    }
  });

  it("an ending they didn't move reads as it did", () => {
    expect(tip("second_date", "second_date", true)).toBeNull();
    expect(endingWhy("second_date", b, sides, "genuine_chemistry", 6, names, null, null)).toBe(endingWhy("second_date", b, sides, "genuine_chemistry", 6, names));
  });
});
