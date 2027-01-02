/**
 * 2026-12-09 site audit (Dave: "Yes do that"), items 1 and 3. The Companion Plan's free trial is said wherever the plan
 * is priced, not only on /companion/plan; and a finished live room offers to text the cast, as the episode page does,
 * with the plan's trial under it, to signed-out viewers too.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SHARED_FAQ } from "@/lib/alternatives";
import { COMPANION_FREE_PER_DAY, COMPANION_GUEST_REPLIES } from "@/lib/companion-shared";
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

// 2027-01-02, the tightening list's "one sentence for what is free": the home page says a guest gets
// COMPANION_GUEST_REPLIES, and the FAQ (which llms.txt repeats) said "Everyone gets 15 free replies a day", an account's.
describe("what a companion gives for free is said the same way in the FAQ and on the comparison pages", () => {
  const companions = (env: Record<string, string>) => answerText(faqs({ COMPANION_OPEN: "1", ...env }).find((f) => f.id === "companions")?.a ?? []);

  it("the FAQ says a guest's replies first, then an account's", () => {
    expect(companions({})).toContain(`With no account you get ${COMPANION_GUEST_REPLIES} free replies to try one; a free account gets ${COMPANION_FREE_PER_DAY} free replies a day across every companion.`);
    expect(companions({})).not.toContain("Everyone gets");
  });

  it("and says only an account's when guests are turned off", () => {
    const off = companions({ COMPANION_GUEST_REPLIES: "0" });

    expect(off).toContain(`A free account gets ${COMPANION_FREE_PER_DAY} free replies a day across every companion.`);
    expect(off).not.toContain("no account");
  });

  it("the comparison pages' cost answer says both", () => {
    const cost = SHARED_FAQ.find((f) => f.q === "What does it cost?")?.a ?? "";

    expect(cost).toContain(`a Companion gives ${COMPANION_GUEST_REPLIES} free replies with no account and ${COMPANION_FREE_PER_DAY} a day with a free one`);
  });
});
