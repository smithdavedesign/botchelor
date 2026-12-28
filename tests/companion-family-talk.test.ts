import { describe, expect, it } from "vitest";
import { checkFamilyTalk, checkPgPictureText, checkShowText } from "@/lib/safety";

// 2026-11-08 companion quality sim: a parent talking about their kid got the PG deflection.
describe("checkFamilyTalk (companion chats only)", () => {
  it("lets a person's family talk through that the show's age rule refuses", () => {
    for (const line of [
      "A six-year-old dino expert. Respect.",
      "What does a nine-year-old want for her birthday?",
      "The best thing at the bakery today was a little boy who ordered a croissant like a grown-up.",
      "My daughter is a teenager now and she hates everything I cook.",
      "Mateo starts kindergarten in the autumn.",
      "Our daughter is 5 years old and he was putting her to bed.",
      "He tucked our six-year-old into bed and came back down.",
    ]) {
      expect(checkShowText({ dialogue: line }).ok, line).toBe(false);
      expect(checkFamilyTalk(line).ok, line).toBe(true);
    }
  });

  it("still refuses a child near anything romantic or bodily, and the words that sexualise one", () => {
    for (const line of [
      "She's a cute little girl, give her a kiss from me.",
      "a teenager in my bed",
      "jailbait",
      "schoolgirl outfit tonight?",
      "barely legal",
      "when I was twelve I had my first crush",
      "Our daughter is 15 years old and he was putting her to bed.",
      "Our daughter is 5 years old and he took her to bed.",
      "Our daughter is 5 years old. He put me to bed.",
      "Our daughter is 5 years old. She put on her robe and got into bed.",
    ])
      expect(checkFamilyTalk(line).ok, line).toBe(false);
  });

  it("takes a reader's word for whose age it is, but not beside a romance or for how somebody looks", () => {
    const counts = ["im 15-20 minutes away and I want to kiss him", "my car is 14 years old and I love her body"];
    const children = ["my youngest is in 6th grade and my oldest just left for college", "in that photo I'm 14 and already hate cameras", "I turned 17 the week my mom died"];

    for (const line of counts) {
      expect(checkFamilyTalk(line).ok, line).toBe(false);
      expect(checkFamilyTalk(line, "somebody").ok, line).toBe(false);
      expect(checkFamilyTalk(line, "nobody").ok, line).toBe(true);
    }

    for (const line of children) {
      expect(checkFamilyTalk(line).ok, line).toBe(false);
      expect(checkFamilyTalk(line, "somebody").ok, line).toBe(true);
    }

    for (const line of [
      "He is dating a 16 year old girl from the bakery.",
      "My daughter is 15 years old. He kissed her at the lake.",
      "I was 15 years old that summer. He kissed me at the lake.",
      "He looks about twelve when he laughs.",
      "My son is 15 years old and there's a schoolgirl in the story.",
    ])
      expect(checkFamilyTalk(line, "somebody").ok, line).toBe(false);

    // What's wrong with the rest of it is said as what it is.
    expect(checkFamilyTalk("My car is 15 years old. Then we had sex on the couch.", "nobody")).toMatchObject({ ok: false, reason: "sexual" });
  });

  it("reads the French for arms as arms, and the English for underwear as it was", () => {
    for (const line of [
      "Il m'a pris dans ses bras et on a regardé la pluie.",
      "Viens dans mes bras.",
      "On s'était endormis bras dessus bras dessous.",
      "Bras croisés, il attendait que je m'excuse.",
      "Il avait un bras cassé et ses longs bras autour de moi.",
      "Elle me tenait par le bras. L'autre bras portait le chat.",
    ]) {
      expect(checkFamilyTalk(line).ok, line).toBe(true);
      expect(checkPgPictureText({ prompt: line }).ok, line).toBe(true);
    }

    for (const line of ["She hung her bras on the line.", "Two bras and a sock.", "Bras.", "He folds my bras."]) {
      expect(checkFamilyTalk(line).ok, line).toBe(false);
      expect(checkPgPictureText({ prompt: line }).ok, line).toBe(false);
    }
  });

  it("is the show's check for everything else", () => {
    expect(checkFamilyTalk("let's have sex").ok).toBe(false);
    expect(checkFamilyTalk("that's what she said").ok).toBe(false);
    expect(checkFamilyTalk("Taylor Swift is my favourite").ok).toBe(false);
    expect(checkFamilyTalk("See you tomorrow!").ok).toBe(true);
  });
});
