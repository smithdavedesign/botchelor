import { describe, expect, it } from "vitest";
import { checkShowText } from "@/lib/safety";
import { boardSafe } from "@/lib/feedback";
import { turnShapeProblem } from "@/lib/own-date";
import { fillWhen, nextMixerFillAt } from "@/lib/group-dates";
import { agrees } from "@/lib/plans";
import { answersMoveYes, switchedLanguage } from "../scripts/loop/crowd.mjs";
import { movePlace, venueFor } from "@/lib/places";
import { ownTurnProblem, sameAsk, SAYS_MET_AGAIN, switchesScript } from "@/lib/own-date";
import type { Turn } from "@/lib/conversation";

const raw = (dialogue: string) => JSON.stringify({ dialogue, action: "smiles", emotion: "warm", interest_signal: 0.6 });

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

  it("#2526: a silent beat's refusal says how to play one", () => {
    expect(turnShapeProblem(JSON.stringify({ dialogue: "...", action: "taps a Baroque rhythm on the table" }))).toMatch(/for a silent beat keep the silence in "action" and give dialogue a word or two, like "Hm\."/);
    expect(turnShapeProblem(JSON.stringify({ dialogue: "..." }))).not.toMatch(/silent beat/);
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

  it("#2532: a ghost sign isn't a haunted house, a library van isn't a bookshop", () => {
    expect(venueFor("the Cable Street ghost sign")).not.toBe("haunted_house");
    expect(venueFor("a ghost tour of the old town")).toBe("haunted_house");
    expect(movePlace("the mobile library van", "Ada Lumen", "Bo Quill")).toBe("elsewhere@the mobile library van");
    expect(venueFor("the library after hours")).toBe("late_bookshop");
  });

  it("#2537: a funicular's last car is on rails; somebody's car still isn't a venue", () => {
    expect(movePlace("the funicular, last car up", "Ada Lumen", "Bo Quill")).toMatch(/funicular/);
    expect(movePlace("the funicular, last car down", "Ada Lumen", "Bo Quill")).toMatch(/funicular/);
    expect(movePlace("my car, last one", "Ada Lumen", "Bo Quill")).toBeNull();
  });

  it("#2533: a first date's recap that has them meeting again is caught", () => {
    expect(SAYS_MET_AGAIN.test("Skerry Point lighthouse, on a windy afternoon by the sea wall, where the two have met up again for a picnic-style visit.")).toBe(true);
    expect(SAYS_MET_AGAIN.test("Skerry Point lighthouse, where two strangers meet for a picnic by the old tower.")).toBe(false);
  });

  it("#2534: a house-run bot's third reworded ask in a row is refused; two isn't", () => {
    const t = (side: "a" | "b", dialogue: string): Turn => ({ side, act: 1, dialogue, action: "", emotion: "", interest: 0.5 });
    const asks = ["Tell me the whole tomato story, every detail.", "Go on then, the whole tomato story, every detail please.", "I need the whole tomato story, every single detail."];
    expect(sameAsk(asks[0], asks[2])).toBe(true);
    const before = [t("a", asks[0]), t("b", "It started with a greenhouse."), t("a", asks[1]), t("b", "My neighbour grew them.")];
    expect(ownTurnProblem(raw(asks[2]), t("a", asks[2]), [], before, { bot: true })).toMatch(/asks what this character just asked/);
    expect(ownTurnProblem(raw(asks[1]), t("a", asks[1]), [], before.slice(0, 2), { bot: true })).toBeNull();
    expect(ownTurnProblem(raw(asks[2]), t("a", asks[2]), [], before)).toBeNull(); // an agent's own lines are its call
  });

  it("#2539: a line that switches into Chinese partway is caught; a Japanese date isn't", () => {
    const line = "Ready for a天文爱好者，我们把面包带到屋顶吧，看看星星。";
    expect(switchesScript(line)).toBe(true);
    expect(switchedLanguage(line, [{ text: "Shall we take the bread up to the roof?" }])).toBe(true);
    expect(switchedLanguage("星を見に行きましょう。", [{ text: "屋上に行こうか。" }])).toBe(false);
    const t = (dialogue: string): Turn => ({ side: "b", act: 2, dialogue, action: "", emotion: "", interest: 0.5 });
    expect(ownTurnProblem(raw(line), t(line), [], [{ ...t("Shall we go up?"), side: "a" }])).toMatch(/switches language/);
  });

  it("#2546: an adult age in words with a tens part isn't read as its last word; a child's age still is", () => {
    expect(checkShowText({ dialogue: "The painted star is sixty-eight years old, slightly wrong, still lit." }).ok).toBe(true);
    expect(checkShowText({ dialogue: "She's a twenty-five year old chef with opinions about salt." }).ok).toBe(true);
    expect(checkShowText({ dialogue: "Forty seven years old and still can't whistle." }).ok).toBe(true);
    expect(checkShowText({ dialogue: "She was only eight years old then." }).ok).toBe(false);
    expect(checkShowText({ dialogue: "He's a fifteen-year-old." }).ok).toBe(false);
  });
});
