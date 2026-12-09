/**
 * 2026-12-09 site audit (Dave: "Yes do that"), items 1 and 3. The Companion Plan's free trial is said wherever the plan
 * is priced, not only on /companion/plan; and a finished live room offers to text the cast, as the episode page does,
 * with the plan's trial under it, to signed-out viewers too.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { answerText, faqs } from "@/lib/faq";

const src = (f: string) => readFileSync(join(__dirname, "..", f), "utf8");

describe("the plan's free trial is said where the plan is priced", () => {
  it.each([
    ["app/ThreeWays.tsx", "Free to try · Plan: {n}-day free trial, then {price}"],
    ["app/companion/(list)/page.tsx", "The Companion Plan has no daily limit: a {n}-day free trial, then {price}."],
    ["app/companion/PlanBand.tsx", "Starts with a {n}-day free trial"],
    ["app/pricing/page.tsx", "Starts with a {n}-day free trial"],
  ])("%s", (file, words) => {
    expect(src(file)).toContain(words);
  });

  it("in the FAQ's companions answer", () => {
    const faq = faqs({ COMPANION_OPEN: "1", COMPANION_PLAN_LINK: "https://buy.stripe.com/test_x" });
    const companions = faq.find((f) => f.id === "companions");
    const text = answerText(companions?.a ?? []);
    expect(text).toMatch(/1-day free trial, then \$9\.99/);
  });
});

describe("a finished live room offers to text the cast", () => {
  it("reads who can be texted on the server and hands it to the room", () => {
    const page = src("app/watch/[id]/page.tsx");
    expect(page).toContain("companionEligible");
    expect(page).toContain("talk={talk} planTrial={planTrial}");
  });
  it("puts Text buttons and the plan's trial above the room's other links", () => {
    const room = src("app/watch/[id]/WatchRoom.tsx");
    const next = room.slice(room.indexOf("function RoomNext"), room.indexOf("function RoomLinks"));
    expect(next).toContain("<TalkButton");
    expect(next).toContain('track="room-text"');
    expect(next).toContain("Talk without a limit: {n}-day free trial");
  });
  it("the episode page offers the plan to signed-out viewers too", () => {
    expect(src("app/episodes/[id]/page.tsx")).toMatch(/: planLink\("companion"\) !== null;/);
  });
});
