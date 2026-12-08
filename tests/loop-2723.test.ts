import { describe, expect, it } from "vitest";
import { assembleCharacter, type Character } from "@/lib/character";
import { simulateConversation } from "@/lib/conversation";
import { fixedEngine, NEUTRAL_SIGNALS, type CharacterSheet, type DateInput, type SideOutcome, type SideSetup } from "@/lib/engine";
import type { Model } from "@/lib/model";
import { currentTell, ownPronounsToYou } from "@/lib/personality";
import { thoughtMisgenders } from "@/lib/quality";
import { CONVERSATION_TURNS } from "@/lib/rules";
import { pickVenue } from "@/lib/venues";

// #2723 (the 2026-12-07-0610 run): Nell's private thought called Gus (they/them) "he", and Gus's tell was put to the actor
// as "you count bars under their breath".

const GUS = { name: "Gus Pettibone", pronouns: "they/them" };
const THOUGHT = "Lovely voice, but he hasn't asked me anything he actually wants the answer to.";
// The scene it was thought in (episode b9d7e08e).
const SCENE = [
  "Both, if I'm honest. The cardigan's mine, the pockets hold notes. Each one has a card with a fact about whatever I'm standing beside.",
  "First one, I think. Usually it's the water department judging me. Do you have a card for the giraffe?",
  "No, thank you. I'd rather not spend breakfast recording a vending machine. Two questions from you so far, and both were jokes.",
];
const thinks = (thought: string, them: { name: string; pronouns?: string | null } = GUS, scene: string[] = []) => thoughtMisgenders(thought, "Nell Abiodun", them, scene);

describe("#2723: a private thought that genders the partner against their pronouns", () => {
  it("is caught for a they/them partner, and for a she or a he", () => {
    expect(thinks(THOUGHT, GUS, SCENE)).toBe("he");
    expect(thinks("I like her laugh.")).toBe("her");
    expect(thinks("Gus thinks I missed it. His hands gave it away.")).toBe("His");
    expect(thinks("Good shoes. She's nervous.", { name: "Otto Brisk", pronouns: "he/him" })).toBe("She");
    expect(thinks("He's nervous.", { name: "Ada Lumen", pronouns: "she/her" })).toBe("He");
  });

  it("leaves the right pronouns, a partner with none set, and anyone else's pronoun alone", () => {
    expect(thinks("They made a joke and I laughed before I could stop it.")).toBeNull();
    expect(thinks("He's nervous.", { name: "Otto Brisk", pronouns: "he/him" })).toBeNull();
    expect(thinks("He's nervous.", { name: "Otto Brisk", pronouns: null })).toBeNull();
    expect(thinks("He's nervous.", { name: "Otto Brisk", pronouns: "they/he" })).toBeNull();
    expect(thinks("My brother would like them, and he likes nobody.")).toBeNull();
    expect(thinks("Arthur would laugh. He always did.")).toBeNull();
    expect(thinks("I wonder if he still keeps pigeons.", GUS, ["I learned it from old Arthur, years ago."])).toBeNull();
    expect(thinks('I nearly said "he who hesitates".')).toBeNull();
  });

  it("is dropped from a date, and its line stands", async () => {
    const sheet = (name: string, pronouns: string): CharacterSheet => ({ name, age: 30, bio: "a piano tuner", traits: ["dry", "kind"], want: "a good listener", dealbreaker: "liars", house: false, pronouns });
    const a = sheet("Gus Pettibone", "they/them");
    const b = sheet("Nell Abiodun", "she/her");
    const side = (s: CharacterSheet): SideSetup => ({ sheet: s, signals: NEUTRAL_SIGNALS, autonomy: "balanced", strategy: "genuine_chemistry", agendaId: "find_funny", note: null, gameBudget: 25 });
    const so: SideOutcome = { wants_another: true, agenda_met: true, satisfied: true, dealbreaker_hit: null, want_met: null, note_followed: null };
    const input: DateInput = { a: side(a), b: side(b) };
    const chars: [Character, Character] = [assembleCharacter({ id: "gus", sheet: a, soul: null, memory: null }), assembleCharacter({ id: "nell", sheet: b, soul: null, memory: null })];
    const line = (dialogue: string, thought: string) => JSON.stringify({ dialogue, action: "", emotion: "curious", interest_signal: 0.6, feeling: "curious", feeling_strength: 0.5, thought, they_claimed: "" });
    const queue = [
      line("Morning. The giraffe is watching us.", "Good pockets. I want to see in them."),
      line("It likes the hat, I think.", THOUGHT),
      ...Array.from({ length: CONVERSATION_TURNS }, (_, i) => line(`Line ${i}: something friendly to say about the room.`, "")),
    ];
    const model: Model = { complete: async () => queue.shift()! };
    const t = await simulateConversation(model, input, fixedEngine({ ending: "friends", sides: [so, so] }).decide(input, 1), chars, "a_hard_question", pickVenue(1));
    expect(t[0].inner?.thought).toBe("Good pockets. I want to see in them.");
    expect(t[1].dialogue).toBe("It likes the hat, I think.");
    expect(t[1].inner?.thought).toBeUndefined();
    expect(t[1].inner?.feeling).toBe("curious");
  });
});

describe("#2723: a they/them character's own tell is put to it as you", () => {
  it("in the set phrases about oneself, and every other their is left as written", () => {
    const you = (text: string) => ownPronounsToYou(text, "they/them");
    expect(you("counts bars under their breath")).toBe("counts bars under your breath");
    expect(you("hums to themselves")).toBe("hums to yourself");
    expect(you("clears their throat and bites their lip")).toBe("clears your throat and bites your lip");
    expect(you("laughs at their own joke")).toBe("laughs at your own joke");
    expect(you("finish their sentences")).toBe("finish their sentences");
    expect(you("stares at their hands")).toBe("stares at their hands");
    // Only a they/them character's: a she's "under their breath" is someone else's.
    expect(ownPronounsToYou("listens for what's under their breath", "she/her")).toBe("listens for what's under their breath");
  });

  it("as the actor reads it", () => {
    const sheet: CharacterSheet = { name: "Gus Pettibone", age: 30, bio: "a piano tuner", traits: ["dry"], want: "a listener", dealbreaker: "liars", house: false, pronouns: "they/them" };
    const gus = assembleCharacter({ id: "gus", sheet, soul: null, memory: null, extras: { tells: { nervous: "counts bars under their breath" } } });
    const side: SideSetup = { sheet, signals: NEUTRAL_SIGNALS, autonomy: "balanced", strategy: "genuine_chemistry", agendaId: "find_funny", note: null, gameBudget: 25 };
    const so: SideOutcome = { wants_another: true, agenda_met: true, satisfied: true, dealbreaker_hit: null, want_met: null, note_followed: null };
    expect(currentTell(gus, fixedEngine({ ending: "friends", sides: [so, so] }).decide({ a: side, b: side }, 1), 0, 0)).toBe("When you're nervous, you count bars under your breath");
  });
});
