import { describe, expect, it } from "vitest";
import { assembleCharacter, type Character } from "@/lib/character";
import type { Turn } from "@/lib/conversation";
import { fixedEngine, NEUTRAL_SIGNALS, type CharacterSheet, type DateInput, type SideSetup } from "@/lib/engine";
import { buildMessages } from "@/lib/showrunner";

// #3192 (the 2027-01-01-0610 run): the recap of a performed date closed "Both want to go again, and they say so out loud"
// when no line did. see_again is private, and the narrator's brief gave the two wishes as plain facts.

const sheet = (name: string): CharacterSheet => ({ name, age: 40, bio: "Keeps bees.", traits: ["dry", "kind", "slow"], want: "A quiet evening", dealbreaker: "Liars", house: false });
const side = (name: string): SideSetup => ({ sheet: sheet(name), signals: NEUTRAL_SIGNALS, autonomy: "balanced", strategy: "genuine_chemistry", agendaId: "keep_it_light", note: null, gameBudget: 25 });
const character = (name: string): Character => assembleCharacter({ id: name, sheet: sheet(name), soul: null, memory: null });
const INPUT: DateInput = { a: side("Bev Szabo"), b: side("Marguerite Lund") };
const LINE: Turn = { side: "a", act: 0, dialogue: "Pass the fries.", action: "", emotion: "", interest: 0.5 };

const brief = (ending: "second_date" | "friends", transcript?: Turn[]): string => {
  const outcome = fixedEngine({ ending }).decide(INPUT, 1);
  outcome.sides[0].wants_another = true;
  outcome.sides[1].wants_another = ending === "second_date";
  const [, user] = buildMessages(INPUT, outcome, [character("Bev Szabo"), character("Marguerite Lund")], "a_hard_question", "rooftop_bar", undefined, {}, transcript && { transcript, plan: null });

  return JSON.parse(user.content.replace(/^[^{]*/, "")).decided_outcome;
};

describe("#3192: who wants another date is private on a date that was played out", () => {
  it("the brief still says who does, as an answer neither has said", () => {
    expect(brief("second_date", [LINE])).toContain("Privately: Bev Szabo wants another date; Marguerite Lund wants another. Neither has said so unless a line of the date does:");
    expect(brief("friends", [LINE])).toContain("Privately: Bev Szabo wants another date; Marguerite Lund does not want another.");
  });

  it("and that nobody says so in the recap unless a line of the date does", () => {
    expect(brief("second_date", [LINE])).toContain("scenes, twist and finale never have anyone say it or know the other's answer");
  });

  it("a date written from the plan alone, with no lines to contradict, is briefed as before", () => {
    for (const none of [undefined, []]) {
      expect(brief("second_date", none)).toMatch(/Bev Szabo wants another date; Marguerite Lund wants another\.$/);
      expect(brief("second_date", none)).not.toContain("Privately");
    }
  });
});
