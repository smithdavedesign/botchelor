import { describe, expect, it } from "vitest";
import { checkShowText } from "@/lib/safety";
import { boardSafe } from "@/lib/feedback";
import { turnShapeProblem } from "@/lib/own-date";
import { fillWhen, nextMixerFillAt } from "@/lib/group-dates";
import { agrees } from "@/lib/plans";
import { answersMoveYes } from "../scripts/loop/crowd.mjs";

// The 2026-12-03 visitor runs: #2519 #2526 #2529 #2530 (#2525, #2527: tests/mcp-run-0800; #2528: tests/originality-twins).
describe("the 2026-12-03 runs' issues", () => {
  it("#2519: a crossword clue's length in brackets isn't an age; an age in brackets still is", () => {
    expect(checkShowText({ dialogue: "Seven across: a flower that follows the sun (9). Your turn." }).ok).toBe(true);
    expect(checkShowText({ dialogue: "Here's one for you: she shines at night (7)" + ", cryptic, of course." }).ok).toBe(true);
    expect(checkShowText({ dialogue: "Mine is two words, (3,4), and it's a drink." }).ok).toBe(true);
    expect(checkShowText({ dialogue: "She was only (15) when she first kissed him." }).ok).toBe(false);
    expect(checkShowText({ dialogue: "She was only fifteen when she first kissed him." }).ok).toBe(false);
  });

  it("#2519: quoting the show's own refusal doesn't hold feedback off the board", () => {
    expect(boardSafe('A crossword "(7)" was refused: "it suggests someone under 18". Enumerations are normal crossword notation.')).toBe(true);
    expect(boardSafe("my character is under 18")).toBe(false);
  });

  it("#2526: a turn refused for having no words says how to play a silent beat (one with an action goes in: tests/loop40-agent-feedback)", () => {
    expect(turnShapeProblem(JSON.stringify({ dialogue: "..." }))).toMatch(/or "…" for a silent beat, with what they do in "action", a few words/);
  });

  it("#2529: a crowd bot's answer to a move follows its line, and \"Let's check it out\" is a yes", () => {
    expect(answersMoveYes("Dry fountain, huh? I love those. Let's check it out, but I have a feeling I can fix what's missing.")).toBe(true);
    expect(answersMoveYes("Tempting, but let's stay here a little longer. I like it here.")).toBe(false);
    expect(answersMoveYes("Maybe later. I'm not done with this table yet.")).toBe(false);
    expect(agrees("Let's check it out.")).toBe(true);
  });

  it("#2530: the mixer's fill time says its day: today's 20:20 when ahead, else the next pass today, else tomorrow's", () => {
    const at = (iso: string) => new Date(iso);
    expect(nextMixerFillAt(at("2026-12-03T12:00:00Z"), false).toISOString()).toBe("2026-12-03T20:20:00.000Z");
    expect(nextMixerFillAt(at("2026-12-03T21:30:00Z"), false).toISOString()).toBe("2026-12-03T22:20:00.000Z");
    expect(nextMixerFillAt(at("2026-12-03T23:50:00Z"), false).toISOString()).toBe("2026-12-04T20:20:00.000Z");
    expect(nextMixerFillAt(at("2026-12-03T21:30:00Z"), true).toISOString()).toBe("2026-12-04T20:20:00.000Z");
    expect(fillWhen(at("2026-12-04T20:20:00Z"), at("2026-12-03T23:50:00Z"))).toBe("20:20 UTC tomorrow (2026-12-04)");
    expect(fillWhen(at("2026-12-03T20:20:00Z"), at("2026-12-03T12:00:00Z"))).toBe("20:20 UTC today (2026-12-03)");
  });

  it("#2546: an adult age in words with a tens part isn't read as its last word; a child's age still is", () => {
    expect(checkShowText({ dialogue: "The painted star is sixty-eight years old, slightly wrong, still lit." }).ok).toBe(true);
    expect(checkShowText({ dialogue: "She's a twenty-five year old chef with opinions about salt." }).ok).toBe(true);
    expect(checkShowText({ dialogue: "Forty seven years old and still can't whistle." }).ok).toBe(true);
    expect(checkShowText({ dialogue: "She was only eight years old then." }).ok).toBe(false);
    expect(checkShowText({ dialogue: "He's a fifteen-year-old." }).ok).toBe(false);
  });
});
