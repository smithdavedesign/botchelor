import { describe, expect, it } from "vitest";
import { baselineFromPortraitPrompt, baselinePrompt, leftToPicture, lookWords, nudeFromFacePrompt } from "@/lib/adult/media";
import { subjectOf } from "@/lib/adult/studio";
import type { Character } from "@/lib/character";

// 2026-12-02 (David): Dani Vosk's portrait has a pink-streaked undercut and pale skin; her looks picks say "Latina, warm
// tan skin, glossy jet-black hair pulled up into a neat high bun". Her nude baseline, an edit of the portrait, followed
// the words and came back with the bun, the tan and no streak. An edit of their own picture leaves those to the picture.
const dani = {
  id: "dani",
  name: "Dani Vosk",
  age: 23,
  pronouns: "she/her",
  ownerId: "owner",
  look: {},
  extras: { looks: { gender: "woman", ethnicity: "latina", hair_style: "bun", hair_color: "black", eyes: "brown", body: "athletic" } },
} as unknown as Character;

const typed = { ...dani, id: "typed", extras: {}, look: { appearance: "Latina woman, pale skin, magenta-streaked undercut, grey eyes, tall and wiry, in a black leather jacket" } } as unknown as Character;

describe("an edit of their own picture lets the picture lead", () => {
  it("drops the picks for hair, skin, eyes and origin, and keeps the body", () => {
    const words = lookWords(dani, true, null, true, false, true);
    expect(words).not.toMatch(/jet-black|bun|tan skin|Latin|brown/);
    expect(words).toContain("a toned athletic build");
    // Drawn from words, nothing changes.
    expect(lookWords(dani, true, null, true)).toMatch(/jet-black hair pulled up into a neat high bun/);
  });

  it("drops the same from a typed look, whole phrases only, clothes kept", () => {
    expect(leftToPicture("Latina, pale skin, magenta-streaked undercut, grey eyes, tall and wiry, in a black leather jacket")).toBe("tall and wiry, in a black leather jacket");
    expect(lookWords(typed, false, null, false, false, true)).not.toMatch(/undercut|pale skin|grey eyes|Latina/);
  });

  it("the nude baseline from their face says to keep the hair's colour, its streaks, the piercings", () => {
    const p = nudeFromFacePrompt(dani, null);
    expect(p).not.toMatch(/jet-black|high bun|tan skin/);
    expect(p).toMatch(/any dyed streaks or tips/);
    expect(p).toMatch(/piercings/);
    expect(p).toMatch(/23-year-old adult woman/);
    expect(p).toMatch(/Everyone shown is an adult/);
    expect(baselineFromPortraitPrompt(dani, null)).not.toMatch(/jet-black|high bun/);
  });

  it("a baseline drawn from words alone still describes them", () => {
    const p = baselinePrompt(dani, null, "natural light", { nude: true });
    expect(p).toMatch(/jet-black hair pulled up into a neat high bun/);
    expect(p).not.toMatch(/dyed streaks/);
  });

  it("a Studio subject (every shot an edit of their face) keeps only the body", () => {
    const s = subjectOf(dani, "owner", true);
    expect(s.look).not.toMatch(/jet-black|bun|tan skin/);
    expect(s.look).toContain("a toned athletic build");
  });
});
