import { describe, expect, it } from "vitest";
import { assembleCharacter, type Character } from "@/lib/character";
import type { Turn } from "@/lib/conversation";
import { deterministicEngine, NEUTRAL_SIGNALS, type CharacterSheet, type DateInput, type SideSetup } from "@/lib/engine";
import type { Model } from "@/lib/model";
import { fixMergedNames, narrateEpisode, type EpisodeDraft } from "@/lib/showrunner";
import { episodeJson, validEpisodeDraft } from "./helpers";

// #3123 (runs 2026-12-30-0905 and 2026-12-31-1047): a show-written recap joined one character's first name to the
// other's surname, "Dot Abiodun" for Dot Pennycook on a date with Nell Abiodun, and "Odalys Pine".

const draft = (over: Record<string, unknown>): EpisodeDraft => validEpisodeDraft(over) as EpisodeDraft;
const goal = (names: [string, string], text: string, known: string[] = []) => fixMergedNames(draft({ goals: [text, "Have fun."] }), names, known).goals[0];

describe("#3123: one character's first name on the other's surname", () => {
  it("becomes the full name of whoever the first name is", () => {
    const pair: [string, string] = ["Dot Pennycook", "Nell Abiodun"];
    expect(goal(pair, "Find out whether Dot Abiodun will ask a follow-up question.")).toBe("Find out whether Dot Pennycook will ask a follow-up question.");
    expect(goal(pair, "Get past Nell Pennycook's guard.")).toBe("Get past Nell Abiodun's guard.");
    expect(goal(["Odalys Ferncastle", "Marisol Pine"], "whether Odalys Pine will open up")).toBe("whether Odalys Ferncastle will open up");
  });

  it("in every text of the recap", () => {
    const wrong = "Dot Abiodun waves.";
    const all = draft({ setting: wrong, goals: [wrong, wrong], scenes: [wrong, wrong, wrong], twist: wrong, finale: wrong, best_line: wrong, confessionals: [wrong, wrong] });
    const text = JSON.stringify(fixMergedNames(all, ["Dot Pennycook", "Nell Abiodun"]));
    expect(text).not.toContain("Abiodun");
    expect(text.match(/Dot Pennycook waves\./g)).toHaveLength(11);
  });

  it("reads titles, several-word surnames and one-word names", () => {
    expect(goal(["Dr. Ada Vale", "Juno van Hale"], "Ask Ada Hale and Dr. Ada van Hale about Juno Vale.")).toBe("Ask Dr. Ada Vale and Dr. Ada Vale about Juno van Hale.");
    expect(goal(["Juniper", "Otto Fenn"], "See if Juniper Fenn laughs.")).toBe("See if Juniper laughs.");
    expect(goal(["Dot Pennycook", "Marguerite Osei-Lund"], "Dot Osei-Lund waits.")).toBe("Dot Pennycook waits.");
  });

  it("leaves real names, and a merged name somebody really used, alone", () => {
    const pair: [string, string] = ["Dot Pennycook", "Nell Abiodun"];
    for (const right of ["Dot Pennycook meets Nell Abiodun.", "Dot, Abiodun's date, waves.", "Dot Abiodunson is an extra."]) expect(goal(pair, right)).toBe(right);
    expect(goal(["Dot Pine", "Nell Pine"], "Dot Pine meets Nell Pine.")).toBe("Dot Pine meets Nell Pine.");
    expect(goal(["Dot Pennycook", "Dot Abiodun"], "Dot Abiodun meets Dot Pennycook.")).toBe("Dot Abiodun meets Dot Pennycook.");
    expect(goal(pair, "She tries on “Dot Abiodun”.", ["Dot Abiodun. It has a ring to it."])).toBe("She tries on “Dot Abiodun”.");
  });

  it("the show's recap comes out right, and a joke about the name on the date can still be quoted", async () => {
    const sheet = (name: string): CharacterSheet => ({ name, age: 40, bio: "Keeps bees.", traits: ["dry", "kind", "slow"], want: "A quiet evening", dealbreaker: "Liars", house: false });
    const side = (name: string): SideSetup => ({ sheet: sheet(name), signals: NEUTRAL_SIGNALS, autonomy: "balanced", strategy: "genuine_chemistry", agendaId: "keep_it_light", note: null, gameBudget: 25 });
    const character = (name: string): Character => assembleCharacter({ id: name, sheet: sheet(name), soul: null, memory: null });
    const input: DateInput = { a: side("Dot Pennycook"), b: side("Nell Abiodun") };
    const model: Model = { complete: async () => episodeJson({ goals: ["Find out who Nell is.", "Find out whether Dot Abiodun will ask a follow-up question."] }) };
    const recap = (story?: { transcript: Turn[]; plan: null }) =>
      narrateEpisode(model, input, deterministicEngine.decide(input, 1), [character("Dot Pennycook"), character("Nell Abiodun")], "a_hard_question", "rooftop_bar", undefined, {}, story);

    expect((await recap()).goals[1]).toBe("Find out whether Dot Pennycook will ask a follow-up question.");

    const joke: Turn = { side: "a", act: 0, dialogue: "Dot Abiodun. It has a ring to it.", action: "", emotion: "", interest: 0.5 };
    expect((await recap({ transcript: [joke], plan: null })).goals[1]).toContain("Dot Abiodun");
  });
});
