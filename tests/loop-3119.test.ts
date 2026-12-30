import { describe, expect, it } from "vitest";
import { plannedPlanOf } from "@/lib/next-date-place";
import { agreedPlan, type PlanText, withoutPlaceTalk } from "@/lib/plans";

// #3119 (the 2026-12-30-0905 run): "I judge eggs and mostly they are breakfast. Are you free to compare failures?" / "Yes"
// booked an own date at the corner café, as the place the two had agreed in their texts.

const NAMES = { lo: "Nell Abiodun", hi: "Dot Pennycook" };
const lo = (text: string): PlanText => ({ who: "lo", text });
const hi = (text: string): PlanText => ({ who: "hi", text });
const EGGS = "You judge trees and they die. I judge eggs and mostly they are breakfast. Are you free to compare failures?";
const YES = "Yes, I suppose we can compare. But let's find a plant first.";

describe("#3119: food talked about isn't a place agreed", () => {
  it("the run's two texts agree no place", () => {
    expect(agreedPlan([lo(EGGS), hi(YES)], NAMES)).toBeNull();
    expect(agreedPlan([lo("I wrote a song about pigeons once. Are you free on Sunday?"), hi("Yes!")], NAMES)).toBeNull();
  });

  it("nor does it place the next date when it's kept as their plan", () => {
    expect(plannedPlanOf([{ text: EGGS, by: "lo", episode_id: "d1", from: "texts" }], "d1", NAMES)).toBeNull();
  });

  it.each([
    "Breakfast on Sunday?",
    "Let's get tacos.",
    "Tacos on Friday. Are you in?",
    "Tacos, then. Deal?",
    "I'll get the noodles. Are you free?",
    "I’ll get the noodles. Are you free?",
    "Dumplings it is. Deal?",
  ])("a sentence shaped like a plan still does: %s", (text) => {
    expect(agreedPlan([lo(text), hi("Yes!")], NAMES)?.place).toBe("corner_cafe");
  });

  it("an earlier place isn't lost to the food talk, and a place named in passing stays", () => {
    expect(agreedPlan([lo("How about karaoke?"), lo(EGGS), hi("Yes!")], NAMES)?.place).toBe("karaoke_booth");
    expect(withoutPlaceTalk("There is a jazz bar under the bridge that does breakfast. Are you free?")).toMatch(/jazz bar/);
  });
});
