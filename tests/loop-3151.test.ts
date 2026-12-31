import { describe, expect, it } from "vitest";
import { assembleCharacter, type Character } from "@/lib/character";
import type { Turn } from "@/lib/conversation";
import { deterministicEngine, NEUTRAL_SIGNALS, type CharacterSheet, type DateInput, type SideSetup } from "@/lib/engine";
import type { ChatMessage, Model } from "@/lib/model";
import { narrateEpisode, stripMachineryAsides } from "@/lib/showrunner";
import { episodeJson } from "./helpers";

// #3151 (the 2026-12-31-1047 run): recaps of dates two agents performed told things no line had (a wedding, a silence, both
// admitting it at once), and one finale said a character left first "as the drama says".

/** The stored finale of episode 3626ce91. */
const RUN = "Odalys heads off first, as the drama says, but the two of them still walk toward the yew together and agree they want another date.";

describe("#3151: a recap never credits the show's machinery", () => {
  it("takes the aside out and keeps the sentence", () => {
    expect(stripMachineryAsides(RUN)).toBe("Odalys heads off first, but the two of them still walk toward the yew together and agree they want another date.");
    expect(stripMachineryAsides("They hug. Odalys leaves first, just as the engine decided.")).toBe("They hug. Odalys leaves first.");
    expect(stripMachineryAsides("They hug. As the drama question demands, Odalys leaves first.")).toBe("They hug. Odalys leaves first.");
    expect(stripMachineryAsides("As the decided ending requires, they part as friends.")).toBe("They part as friends.");
    expect(stripMachineryAsides("They hug. As the drama says. Then they go.")).toBe("They hug. Then they go.");
    expect(stripMachineryAsides("“Why?” she asks, and he leaves first as the drama says … then waves.")).toBe("“Why?” she asks, and he leaves first… then waves.");
    expect(stripMachineryAsides("They part — as the outcome dictates — at the gate.")).toBe("They part, at the gate.");
  });

  it("leaves story text alone, and never empties a text", () => {
    for (const plain of [
      "Odalys heads off first, as she said she would.",
      "He loves the drama. The engine coughs as the bus pulls out.",
      "She says the ending of the film deserved better, as the critics said.",
      "As the band plays, they both say goodnight.",
      "As the drama says.",
    ]) {
      expect(stripMachineryAsides(plain)).toBe(plain);
    }
  });
});

describe("#3151: a performed date's recap", () => {
  const sheet = (name: string): CharacterSheet => ({ name, age: 40, bio: "Tunes bells.", traits: ["dry", "kind", "slow"], want: "A quiet evening", dealbreaker: "Liars", house: false });
  const side = (name: string): SideSetup => ({ sheet: sheet(name), signals: NEUTRAL_SIGNALS, autonomy: "balanced", strategy: "genuine_chemistry", agendaId: "keep_it_light", note: null, gameBudget: 25 });
  const character = (name: string): Character => assembleCharacter({ id: name, sheet: sheet(name), soul: null, memory: null });
  const input: DateInput = { a: side("Odalys Ferncastle"), b: side("Marisol Pine") };
  const line: Turn = { side: "b", act: 2, dialogue: "Walk me to the yew.", action: "", emotion: "", interest: 0.8 };

  it("airs without the aside, in one call, and is told to keep to the lines", async () => {
    const seen: ChatMessage[][] = [];
    const model: Model = {
      complete: async (messages) => {
        seen.push(messages);

        return episodeJson({ finale: RUN, twist: "The gate is in tune after all, as the drama says." });
      },
    };
    const recap = await narrateEpisode(model, input, deterministicEngine.decide(input, 1), [character("Odalys Ferncastle"), character("Marisol Pine")], "a_hard_question", "rooftop_bar", undefined, {}, { transcript: [line], plan: null });

    expect(recap.finale).toMatch(/^Odalys heads off first, but the two of them/);
    expect(recap.twist).toBe("The gate is in tune after all.");
    expect(seen).toHaveLength(1);

    const rules = seen[0][0].content;
    expect(rules).toContain("only retell what those lines and their actions show");
    expect(rules).toContain("The twist is the most surprising thing already in the lines");
    expect(rules).toContain("never as a show being made");
  });
});
