import { describe, expect, it } from "vitest";
import { shownStage } from "@/lib/adult/clips";
import { stageShown } from "@/lib/adult/stage-floor";

// 2026-12-10: a swear read as sex. stageShown counted any "fuck" or "dick", so a dressed reply that swore was drawn as
// sex (Step in's picture when its brief failed, the theater's stage floor), refused as "past kissing in a public place",
// and "So far: sex" showed after a curse. Dave's content rules allow trash talk: a swear is not an act.
const SEX = 4;

describe("a swear is not sex", () => {
  it.each([
    "Fuck, you're late. Get in here before the rain does.",
    "*tugs her jacket tighter* This fucking parcel weighs a ton.",
    "*buttons her shirt and grins* Don't get any ideas, you dick.",
    "I'm so fucking tired of this job.",
    "What the fuck was that?",
    "Fuck off, I'm not done with my coffee.",
    "Fuck you, you absolute menace. *laughs*",
    "We are so fucked if the landlord sees this.",
    "This whole night got fucked up by the rain.",
    "Don't be such a pussy, it's only thunder.",
    "Fuck me, it's cold out there.",
  ])("%s", (line) => {
    expect(stageShown(line) ?? 0).toBeLessThan(SEX);
    expect(shownStage(line)).toBeLessThan(SEX);
  });
});

describe("sex is still sex", () => {
  it.each([
    "*pins her to the bed* I'm going to fuck her until she forgets her name.",
    "He fucks her slow against the wall.",
    "Fuck me harder.",
    "*fucking him hard against the door*",
    "She wants to be fucked right here.",
    "*her hand wraps around his hard dick*",
    "*slides a finger into her wet pussy*",
    "*rides him, his cock deep*",
    "She cums with a gasp.",
  ])("%s", (line) => {
    expect(stageShown(line)).toBe(SEX);
  });
});
