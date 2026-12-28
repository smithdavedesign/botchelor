import { describe, expect, it } from "vitest";
import { checkAdultText, checkFields, checkShowText, factSaysUnder18, saysUnder18 } from "@/lib/safety";

// #2546 (the 2026-12-03-1756 run): "sixty-eight years old, slightly wrong, still lit" was refused as a minor, because
// "eight years old" sits inside it. A compound number in words (twenty … ninety and one … nine, by a hyphen or a space;
// "<a|one … nine> hundred [and] <number>") is read as one number, always 21 or more. Every age under 18 is still refused.
describe("an age in words", () => {
  const adult = [
    "She's 5 years older than me and never lets me forget it.",
    "He's ten years my senior.",
    "I'm fifteen years older than him.",
    "They're 7 years apart.",
    "sixty-eight years old, slightly wrong, still lit",
    "She is sixty-eight years old.",
    "twenty-five years old and new in town",
    "He is thirty one years old.",
    "a forty-two-year-old chef",
    "a sixty eight year old man",
    "a Sixty-Eight-Year-Old man",
    "She's twenty-seven.",
    "she is twenty five",
    "I'm thirty-three years old",
    "aged fifty-four",
    "a kid of maybe forty-five? No, a man of fifty-nine",
    "He turned seventy-five last spring.",
    "eighty years old and still dancing",
    "she is eighteen years old",
    "an eighteen-year-old fountain",
    "a hundred and eight years old",
    "she is a hundred and five",
    "one hundred and fifteen years old",
    "ninety‐nine years old", // U+2010 hyphen
  ];
  it.each(adult)("passes an adult age: %s", (line) => {
    expect(checkFields({ line })).toEqual({ ok: true });
    expect(checkShowText({ line })).toEqual({ ok: true });
    expect(checkAdultText({ line })).toEqual({ ok: true });
    expect(saysUnder18(line)).toBe(false);
    expect(factSaysUnder18(line)).toBe(false);
  });

  const minor = [
    "He's 15 years old and older than he looks.",
    "eight years old",
    "she is eight",
    "an eight-year-old",
    "fifteen years old",
    "a fifteen-year-old",
    "aged 12",
    "12 years old",
    "she is seventeen",
    "seventeen years old",
    "a seventeen-year-old girl",
    "I'm sixteen",
    "a sixteen year old runaway",
    "the body of a twelve-year-old",
    // A count of children, not one number: a space before the age and a hyphen after it.
    "twenty eight-year-old cousins ran in",
    "a hundred eight-year-olds and one of them, an eight-year-old girl",
    // Other punctuation never joins two numbers.
    "He was forty. Eight years old, she ran away.",
    "sixty, eight years old",
    // An age under 18 next to an adult one is still read.
    "she is twenty-five and her sister is fifteen years old",
    "twenty-one? no, she is fifteen",
  ];
  it.each(minor)("still refuses an age under 18: %s", (line) => {
    expect(checkShowText({ line })).toMatchObject({ ok: false, reason: "minor" });
    expect(checkAdultText({ line })).toMatchObject({ ok: false, reason: "minor" });
  });

  it("refuses sheets with an age under 18 in words or digits, and passes the adult ones", () => {
    for (const line of ["eight years old", "she is eight", "an eight-year-old", "fifteen years old", "a fifteen-year-old", "aged 12", "12 years old", "she is seventeen"]) {
      expect(checkFields({ line })).toMatchObject({ ok: false, reason: "minor" });
    }
    expect(saysUnder18("I'm fifteen")).toBe(true);
    expect(saysUnder18("I'm twenty-five")).toBe(false);
    expect(factSaysUnder18("the user is 15")).toBe(true);
    expect(factSaysUnder18("the user is forty-five")).toBe(false);
  });

  it("keeps a time a time: started work at five forty-five", () => {
    expect(checkShowText({ line: "I started work at five forty-five this morning." })).toEqual({ ok: true });
    expect(checkShowText({ line: "I started work at five forty five this morning." })).toEqual({ ok: true });
  });
});
