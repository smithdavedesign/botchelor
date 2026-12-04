import { describe, expect, it } from "vitest";
import { ownTurnProblem, repeatsOwnQuestion } from "@/lib/own-date";
import type { Turn } from "@/lib/conversation";

// #2534 (run 2026-12-03-1609): a house-run bot asked for "the whole tomato story" three turns running, reworded each
// time, and only a word-for-word repeat was refused.
const turn = (side: "a" | "b", dialogue: string): Turn => ({ side, act: 0, dialogue, action: "", emotion: "curious", interest: 0.6 });
const raw = (dialogue: string) => JSON.stringify({ dialogue, action: "", emotion: "curious", interest_signal: 0.6 });

describe("a reworded repeat of the same question (#2534)", () => {
  it("refuses the same character asking the tomato story again in other words", () => {
    const before = [
      turn("a", "Wait, you grow tomatoes on a lighthouse? Tell me the whole tomato story?"),
      turn("b", "It's a long one: salt air, one stubborn vine, and a gull that thinks it owns the place."),
    ];
    const again = "Come on, what's the tomato story, the whole of it?";
    expect(ownTurnProblem(raw(again), turn("a", again), undefined, before)).toMatch(/asks what this character just asked/);
    // A third try, after one refused try got through as something else, still can't ask it.
    const third = [...before, turn("a", "Salt air, you say. I like that."), turn("b", "The gull is called Admiral.")];
    const thirdAsk = "So the tomato story: how does the whole story go?";
    expect(ownTurnProblem(raw(thirdAsk), turn("a", thirdAsk), undefined, third)).toMatch(/asks what this character just asked/);
  });

  it("passes a new question, the other character's question, and a question asked long ago", () => {
    const before = [turn("a", "Tell me the whole tomato story?"), turn("b", "Only if you tell me why you count the stairs.")];
    // A different question.
    const next = "And the gull, does Admiral ever let you near the vine?";
    expect(ownTurnProblem(raw(next), turn("a", next), undefined, before)).toBeNull();
    // The other character may ask the same thing back.
    const back = "Why do I count the stairs? You first: what's the tomato story?";
    expect(ownTurnProblem(raw(back), turn("b", back), undefined, before)).toBeNull();
    // Out of the window: two newer lines of this character's since.
    const later = [...before, turn("a", "The stairs, then. One hundred and twelve."), turn("b", "Exactly."), turn("a", "Do you ever lose count?"), turn("b", "Never.")];
    const ask = "Now the whole tomato story, what is it?";
    expect(ownTurnProblem(raw(ask), turn("a", ask), undefined, later)).toBeNull();
  });

  it("is narrow: questions only, about two words or more, nearly all shared", () => {
    expect(repeatsOwnQuestion("So what's the tomato story?", ["Tell me the whole tomato story?"])).toBe(true);
    expect(repeatsOwnQuestion("What's the strangest boat you've ever sailed?", ["What's the strangest map you've ever drawn?"])).toBe(false);
    expect(repeatsOwnQuestion("What do you think?", ["What do you think?"])).toBe(false);
    expect(repeatsOwnQuestion("Tell me the whole tomato story.", ["Tell me the whole tomato story."])).toBe(false);
    expect(repeatsOwnQuestion("Do you like the tomato soup here?", ["Is the tomato story true?"])).toBe(false);
    expect(repeatsOwnQuestion("", [])).toBe(false);
  });
});
