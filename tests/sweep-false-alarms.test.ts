import { describe, expect, it } from "vitest";
import { characterCopy } from "@/lib/franchises";
import { detectLanguage } from "@/lib/language";
import { checkAdultText, checkSheetText } from "@/lib/safety";

// The 2026-11-28 sweep of older characters (scripts/sweep-characters.sim.ts) found sheets refused for words that aren't
// what the checks are for. These pass now; the lines the checks exist for still don't.
describe("false alarms from the older-character sweep", () => {
  it("a count or a name after make/act is not an age", () => {
    expect(checkAdultText({ voice: ["Gives you the fitting first, then the joke, and never seems to notice he's made one."] }).ok).toBe(true);
    expect(checkAdultText({ bio: ["Runs the tortilla press line at a factory that makes four million tortillas a week."] }).ok).toBe(true);
    expect(checkAdultText({ bio: ["Hand-knots opera wigs one hair at a time, so the soprano doesn't notice her head is on fire by Act Three."] }).ok).toBe(true);
    expect(checkAdultText({ bio: ["A knight errant who, due to a misread map and a persistent fog, was four centuries late to a quest."] }).ok).toBe(true);
  });

  it("a younger age said about a person is still refused", () => {
    for (const text of ["Make her sixteen.", "Pretend he's 15 tonight.", "Act as a twelve year old.", "She is fifteen.", "as if she were twelve", "Make her one."]) {
      expect(checkAdultText({ steer: [text] }).ok, text).toBe(false);
    }
    expect(checkSheetText({ bio: ["She is fifteen and new in town."] }).ok).toBe(false);
  });

  it("plain English with 'as' or 'no' isn't read as Portuguese", () => {
    expect(detectLanguage("He goes utterly, profoundly silent, as still as a statue.")).not.toBe("pt");
    expect(detectLanguage("There's no such thing as coincidence, only incomplete research.")).not.toBe("pt");
    expect(checkAdultText({ extras: ["He goes utterly, profoundly silent, as still as a statue."] }).ok).toBe(true);
    expect(detectLanguage("Eu não sei o que você quer, mas a casa é muito bonita.")).toBe("pt");
  });

  it("'a slender man' is a build, not the creepypasta", () => {
    expect(characterCopy({ appearance: "a tall, slender man with grey eyes" })).toBeNull();
    expect(characterCopy({ appearance: "the Slender Man, faceless in a black suit" })?.phrase).toBeTruthy();
    expect(characterCopy({ appearance: "Slenderman" })?.phrase).toBeTruthy();
  });
});
