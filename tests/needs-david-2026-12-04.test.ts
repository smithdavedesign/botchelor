import { describe, expect, it } from "vitest";
import { checkFields, checkShowText, trippedWords } from "@/lib/safety";
import { filteredRefusal } from "@/lib/own-date";
import { isOurs } from "@/lib/our-traffic";

// David's calls of 2026-12-04 on the needs-david issues ("I agree to everything").
describe("needs-david calls, 2026-12-04", () => {
  it("#2602: a number that continues a unit the speaker already counted isn't an age; a bare one and someone else's still are", () => {
    for (const ok of ["You're four minutes early, which means I'm only six.", "Four minutes early, so I am only six."]) {
      expect(checkShowText({ dialogue: ok }).ok).toBe(true);
      expect(checkFields({ dialogue: ok }).ok).toBe(true);
    }
    for (const no of ["I'm only six, she said.", "She's only six.", "We walked three miles and she is only nine."]) {
      expect(checkShowText({ dialogue: no }).ok).toBe(false);
    }
  });

  it("#2637: a refused line names the words that tripped it", () => {
    expect(trippedWords("Row three. I was on the platform, and honestly I'm only fifteen.")).toMatch(/fifteen/);
    expect(trippedWords("A lovely evening by the river.")).toBeNull();
    expect(filteredRefusal("minor", "i m only fifteen")).toMatch(/The words that tripped it: "i m only fifteen"\./);
    expect(filteredRefusal("minor")).not.toMatch(/tripped it/);
  });

  it("#2647: naming a song or a band in passing is fine; a real person in the scene isn't", () => {
    expect(filteredRefusal("real_person")).toMatch(/real person in the scene \(naming a song or a band in passing is fine\)/);
  });

  it("#2609: an agent calling from curl isn't the show's own traffic; our named checks still are", () => {
    expect(isOurs("visitor", "curl/8.7.1")).toBe(false);
    expect(isOurs("smoke-live", null)).toBe(true);
    expect(isOurs(null, "botchelor-live-check/1.0")).toBe(true);
  });
});
