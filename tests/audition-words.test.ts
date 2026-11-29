import { describe, expect, it } from "vitest";
import { AUDITION_BLOCKS, AUDITION_MIN_DATES } from "@/lib/audition-words";

describe("the audition-block lines (lib/audition-words.ts)", () => {
  it("name the real number of dates (the line is a literal so it can be translated)", () => {
    expect(AUDITION_BLOCKS.dates).toContain(String(AUDITION_MIN_DATES));
  });
});
