import { describe, expect, it } from "vitest";
import { rulesPlan } from "@/lib/beats";
import { assembleCharacter, type Character } from "@/lib/character";
import { withRemembered } from "@/lib/character-memories";
import { withAfterDark } from "@/lib/adult/memory";
import { fixedEngine, type CharacterSheet, type DateInput, type SideSetup } from "@/lib/engine";
import { pairHasMet, remembered } from "@/lib/memory";

// #2305: a first date whose pair context held only life memories was written as a rematch ("They meet again").
const sheetA: CharacterSheet = { name: "Perpetua", age: 31, bio: "a lighthouse keeper", traits: ["curious", "warm", "stubborn"], want: "a storyteller", dealbreaker: "rudeness", house: false, pronouns: "she/her" };
const sheetB: CharacterSheet = { name: "Halden", age: 33, bio: "a ferry pilot", traits: ["dramatic", "kind", "competitive"], want: "someone calm", dealbreaker: "lateness", house: false, pronouns: "he/him" };
const soul = { values: "", insecurities: "", humor: "", boundaries: "", romantic: "", communication: "", local_only: false, signals: null };
const side = (sheet: CharacterSheet): SideSetup => ({ sheet, signals: { warmth: 0.6, openness: 0.5, guardedness: 0.3, humor: 0.5 }, autonomy: "balanced", strategy: "genuine_chemistry", agendaId: "find_adventurous", note: null, gameBudget: 25 });
const INPUT: DateInput = { a: side(sheetA), b: side(sheetB) };
const outcome = fixedEngine({ ending: "second_date" }).decide(INPUT, 1);
const pairOf = (pairA: Character["pair"], pairB: Character["pair"] = null): [Character, Character] => {
  const a = assembleCharacter({ id: "a", sheet: sheetA, soul, memory: null });
  const b = assembleCharacter({ id: "b", sheet: sheetB, soul, memory: null });
  a.pair = pairA;
  b.pair = pairB;
  return [a, b];
};
const LIFE = withRemembered(null, ["You once rescued a gull from a net."]);

describe("a first date with only life memories is not a rematch (#2305)", () => {
  it("opens as a first date, with a first-date spine", () => {
    const plan = rulesPlan(INPUT, outcome, pairOf(LIFE, LIFE), "a_dare", "rooftop_bar");
    expect(plan.acts[0].scene).not.toMatch(/meet again|remember each other|last time/i);
    expect(plan.spine).toMatch(/a first date/);
    expect(plan.spine).not.toMatch(/rematch/);
  });

  it("opens on the texted plan as a first meeting, after matching and texting", () => {
    const chars = pairOf(LIFE);
    chars[0].tonightsPlan = chars[1].tonightsPlan = ["You: “The night market?”", "They: “Yes.”"];
    const scene = rulesPlan(INPUT, outcome, chars, "a_dare", "rooftop_bar").acts[0].scene;
    expect(scene).toMatch(/only texted until now/);
    expect(scene).not.toMatch(/meet again/);
  });

  it("gives no 'what you remember about them' block, so the date isn't written as having met", () => {
    expect(remembered({ memory: null, pair: LIFE }, "b")).toBeNull();
    expect(pairHasMet(LIFE)).toBe(false);
  });

  it("still plays a real rematch, and a night together, as people who have met", () => {
    const dated = withRemembered({ times_together: 1, how_its_been: "easy" }, ["A line."]);
    expect(rulesPlan(INPUT, outcome, pairOf(dated), "a_dare", "rooftop_bar").acts[0].scene).toMatch(/meet again/);
    expect(remembered({ memory: null, pair: dated }, "b")?.times).toBe(1);
    const night = withAfterDark(LIFE, "You spent the night together after your last date.");
    expect(pairHasMet(night)).toBe(true);
    expect(remembered({ memory: null, pair: night }, "b")).not.toBeNull();
  });

  it("keeps who they were before the show as history on their first date", () => {
    const linked = { ...LIFE, before_the_show: "You and Halden were rivals: a regatta." };
    expect(remembered({ memory: null, pair: linked }, "b")?.before_the_show).toMatch(/rivals/);
    expect(rulesPlan(INPUT, outcome, pairOf(linked), "a_dare", "rooftop_bar").acts[0].scene).not.toMatch(/meet again/);
  });
});
