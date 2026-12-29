import { describe, expect, it } from "vitest";
import type { SideOutcome } from "@/lib/engine";
import { endingWhy } from "@/lib/why";

// The 2026-12-29-0610 run (#3094): "trust 39 finished low, and that outweighed chemistry 65" on a date that scored above an
// ordinary one: chemistry added more than the low numbers took, and the date was only short of the friends mark.
const box = (chemistry: number, attraction: number, trust: number, awkwardness: number) => {
  const n = (final: number) => ({ start: final, delta: 0, final });
  return { chemistry: n(chemistry), attraction: n(attraction), trust: n(trust), awkwardness: n(awkwardness) };
};
const side: SideOutcome = { wants_another: false, agenda_met: false, satisfied: false, dealbreaker_hit: null, want_met: null, note_followed: null };
const why = (b: ReturnType<typeof box>, sides: [SideOutcome, SideOutcome] = [side, side]) => endingWhy("disaster", b, sides, "genuine_chemistry", 8, ["Ada Lumen", "Bo Quill"])!;

describe("#3094: a disaster's why says outweighed only when it did", () => {
  it("above an ordinary date but under the friends mark, it fell short, and the weak spot stays", () => {
    const line = why(box(65, 50, 39, 48));
    expect(line).toMatch(/^A disaster: awkwardness ran to 48 .*trust 39 finished low, and the date fell short overall, \+2\.9 where friends needs \+11\.0 \(best was chemistry 65\)\. The weak spot was awkwardness/);
    expect(line).not.toContain("outweighed");
    expect(line).toContain("This one came out +2.9 against an ordinary date");
  });

  it("below an ordinary date, what it cost did outweigh the best number", () => {
    const line = why(box(65, 50, 39, 60));
    expect(line).toMatch(/trust 39 finished low, and that outweighed chemistry 65\. /);
    expect(line).toContain("This one came out −1.9 against an ordinary date");
  });

  it("a best number under 60 is still left out of it", () => {
    expect(why(box(58, 50, 39, 45))).toMatch(/trust 39 finished low\. The weak spot/);
  });
});
