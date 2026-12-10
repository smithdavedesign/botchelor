import { describe, expect, it } from "vitest";
// @ts-expect-error: a plain .mjs module for the browser tests, no types.
import { expectedKind, speechCoverage } from "../scripts/speech-coverage.mjs";

// The check behind scripts/e2e.mjs's show-date Listen step: it must catch what Dave heard on 2026-12-10 (a woman read in
// a man's voice, narration not read, lines skipped with Autoplay on), and pass a read that has none of it.
const cast = [
  { name: "Mara", pronouns: "she/her" },
  { name: "Theo", pronouns: null, sounds: "he" },
];
const turns = [
  { side: "a", dialogue: "You came. I wasn't sure you would.", action: "sets her glass down" },
  { side: "b", dialogue: "I almost didn't.", action: "" },
  { side: "a", dialogue: "…", action: "laughing" },
  { side: "b", dialogue: "So, what now?", action: "", beat: { before: "He leans in, the rain loud on the glass.", after: null } },
];
const kinds = { Samantha: "she", Daniel: "he", Alex: "he" };
const good = [
  { text: "Mara sets her glass down.", voice: "Daniel", pitch: 0.8 },
  { text: "You came.", voice: "Samantha", pitch: 1.02 },
  { text: "I wasn't sure you would.", voice: "Samantha", pitch: 1.02 },
  { text: "I almost didn't.", voice: "Alex", pitch: 0.95 },
  { text: "Mara, laughing.", voice: "Daniel", pitch: 0.8 },
  { text: "He leans in, the rain loud on the glass.", voice: "Daniel", pitch: 0.8 },
  { text: "So, what now?", voice: "Alex", pitch: 0.95 },
];

describe("speechCoverage", () => {
  it("passes a read where every line, every action and the prose are said, each in the right kind of voice", () => {
    expect(speechCoverage(turns, cast, good, kinds)).toEqual({ missing: [], outOfOrder: 0, wrongVoice: [], noNarration: [] });
  });

  it("catches a line skipped while the theater played on", () => {
    const r = speechCoverage(turns, cast, good.filter((u) => u.text !== "I almost didn't."), kinds);
    expect(r.missing).toEqual(["#2 I almost didn't."]);
  });

  it("catches a woman read in a man's voice", () => {
    const r = speechCoverage(turns, cast, good.map((u) => (u.voice === "Samantha" ? { ...u, voice: "Alex" } : u)), kinds);
    expect(r.wrongVoice).toHaveLength(2);
    expect(r.wrongVoice[0]).toContain("Mara (she) read in Alex (he)");
  });

  it("catches narration that was never read", () => {
    const r = speechCoverage(turns, cast, good.filter((u) => u.pitch !== 0.8), kinds);
    expect(r.noNarration).toEqual(["#1 sets her glass", "#3 laughing", "#4 he leans in"]);
  });

  it("catches a skipped line whose words were said before (a date that repeats a line)", () => {
    const again = [...turns, { side: "b", dialogue: "I almost didn't.", action: "" }];
    expect(speechCoverage(again, cast, good, kinds).missing).toEqual(["#5 I almost didn't."]);
    expect(speechCoverage(again, cast, [...good, good[3]], kinds).missing).toEqual([]);
  });

  it("catches lines read out of order", () => {
    const swapped = [good[0], good[3], good[1], good[2], ...good.slice(4)];
    expect(speechCoverage(turns, cast, swapped, kinds).outOfOrder).toBe(1);
  });

  it("reads a voice's kind from pronouns first, then looks", () => {
    expect(expectedKind({ pronouns: "she/they" })).toBe("she");
    expect(expectedKind({ pronouns: "he/him", sounds: "she" })).toBe("he");
    expect(expectedKind({ pronouns: "they/them", sounds: "she" })).toBe("she");
    expect(expectedKind({ pronouns: "they/them" })).toBeNull();
  });
});
