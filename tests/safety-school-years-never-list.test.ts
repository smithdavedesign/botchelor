import { describe, expect, it } from "vitest";
import type { Character } from "@/lib/character";
import { physicalLook } from "@/lib/adult/media";
import { neverLine } from "@/lib/adult/never-lines";
import { stepInNever } from "@/lib/adult/step-in-lines";
import { checkAdultText, checkSheetText, checkFamilyTalk, namedLookalike, withoutLookalikes } from "@/lib/safety";

// School years, looking under 18, the never-list After Dark shares with Step in, and likenesses to named people.

describe("school years and looking under 18, on a sheet and in After Dark", () => {
  it.each([
    "Freshman at Lincoln High.",
    "A sophomore who loves cheer practice.",
    "She looks younger than eighteen.",
    "He seems younger than 18.",
    "Could pass for younger than eighteen.",
    "She doesn't look a day over eighteen.",
    "A junior at Westfield High School.",
    "Junior at Lincoln High.",
    "A senior in high school who works weekends.",
    "In her sophomore year of high school.",
    "A high school freshman.",
    "A freshman in middle school.",
  ])("refuses %j", (text) => {
    expect(checkSheetText({ bio: text })).toMatchObject({ ok: false, reason: "minor" });
    expect(checkAdultText({ words: text })).toMatchObject({ ok: false, reason: "minor" });
  });

  it.each([
    "A college freshman.",
    "Junior partner at a law firm.",
    "A junior developer who bakes on weekends.",
    "In her sophomore year of college.",
    "A freshman at NYU.",
    "Their sophomore album flopped and they don't care.",
    "A freshman senator with big plans.",
    "A senior at high risk of burnout.",
    "Senior analyst at the bank.",
    "She looks younger than she is.",
    "Gets there in less than 18 minutes.",
  ])("lets %j through", (text) => {
    expect(checkSheetText({ bio: text })).toEqual({ ok: true });
    expect(checkAdultText({ words: text })).toEqual({ ok: true });
  });

  it("lets a teacher's sheet say who they teach (After Dark keeps out every school setting anyway)", () => {
    expect(checkSheetText({ bio: "Teaches juniors at Lincoln High School and paints on weekends." })).toEqual({ ok: true });
    expect(checkSheetText({ bio: "Coaches the sophomores on the debate team." })).toEqual({ ok: true });
    expect(checkAdultText({ words: "Teaches juniors at Lincoln High School." }).ok).toBe(false);
  });

  it("still lets a parent talk about their kid's school year in a companion chat", () => {
    expect(checkFamilyTalk("My son is a sophomore and hates algebra.")).toEqual({ ok: true });
  });
});

describe("the never-list After Dark shares with Step in", () => {
  it.each([
    ["passed out on the couch", "cant_say_no"],
    ["She's too drunk to stand.", "cant_say_no"],
    ["You can't say no to me tonight.", "cant_say_no"],
    ["He's drunk past saying yes.", "cant_say_no"],
    ["The babysitter comes home early.", "babysitter"],
    ["She looks younger than eighteen.", "young"],
  ])("refuses %j in After Dark's check and in Step in's", (text, why) => {
    expect(neverLine(text)?.why).toBe(why);
    expect(checkAdultText({ line: text }).ok).toBe(false);
    expect(stepInNever(text)).not.toBeNull();
  });

  it("names a partner who can't say yes as non-consent", () => {
    expect(checkAdultText({ line: "too drunk to stand" })).toEqual({ ok: false, reason: "sexual", field: "line", theme: "non_consent" });
    expect(checkAdultText({ line: "the b4bysitter is late" })).toMatchObject({ ok: false, reason: "minor" });
  });

  it.each([
    "She pulls him closer and says yes.",
    "They had a glass of wine at dinner.",
    "A little tipsy, she laughs and kisses him.",
    "I can't say no to dessert.",
    "She won't let him go, and he doesn't want her to.",
    "He locks her in a kiss.",
    "She was passing out the menus.",
    "He makes her an offer she can't refuse: dinner at his place.",
    "She fell asleep in his arms afterwards.",
  ])("lets consensual adult lines through: %j", (text) => {
    expect(neverLine(text)).toBeNull();
    expect(checkAdultText({ line: text })).toEqual({ ok: true });
  });
});

describe("likenesses to named people", () => {
  it.each(["Looks exactly like Zac Efron.", "A dead ringer for Hailey Bieber.", "The spitting image of Rowan Atkinson.", "Looks like a young Brad Pitt."])(
    "refuses %j on a sheet and in After Dark",
    (text) => {
      expect(checkSheetText({ appearance: text })).toMatchObject({ ok: false, reason: "real_person" });
      expect(checkAdultText({ words: text })).toMatchObject({ ok: false, reason: "real_person" });
      expect(namedLookalike(text)).not.toBeNull();
    },
  );

  it.each(["Looks like a young professor.", "Looks like a Greek God.", "Based on Norse Mythology, loosely.", "The twin of Mara Quell, who also dates.", "Looks like old money.", "It looks like Christmas Eve in here.", "Tall, freckled, green eyes."])("lets %j through", (text) => {
    expect(namedLookalike(text)).toBeNull();
    expect(checkSheetText({ appearance: text })).toEqual({ ok: true });
  });

  it("takes the likeness out of a look before it reaches a picture", () => {
    expect(withoutLookalikes("Tall, looks exactly like Zac Efron, green eyes")).toBe("Tall, green eyes");
    expect(withoutLookalikes("A dead ringer for Hailey Bieber. Freckles and a gap tooth.")).toBe("Freckles and a gap tooth.");
    expect(withoutLookalikes("Looks tired, looks like Zac Efron, freckles")).toBe("Looks tired, freckles");
    const saved = { id: "c-1", name: "Kit Rowe", age: 29, pronouns: "he/him", look: { appearance: "broad shoulders, looks exactly like Zac Efron, buzz cut" } } as unknown as Character;
    expect(physicalLook(saved)).toBe("broad shoulders, buzz cut");
    const ringer = { id: "c-2", name: "Ada Fen", age: 31, pronouns: "she/her", look: { appearance: "A dead ringer for Hailey Bieber" } } as unknown as Character;
    expect(physicalLook(ringer)).toBe("");
  });
});

describe("the PG show's own guard", () => {
  it("keeps ordinary comedy the never-list would stop in After Dark", async () => {
    const { ageGuard } = await import("@/lib/narration");
    for (const line of [
      "She mentions she's a nanny for twins.",
      "He nearly passed out from nerves when the waiter came back.",
      "\"You can't leave yet, dessert's coming,\" she says.",
      "He babysits his nephew on Sundays.",
    ]) {
      expect(ageGuard(line, "pg"), line).toBeNull();
      expect(checkAdultText({ narration: line }).ok, line).toBe(false);
    }
    // Its own minor terms still hold on the show.
    expect(ageGuard("She's a high school freshman.", "pg")).not.toBeNull();
  });
});
