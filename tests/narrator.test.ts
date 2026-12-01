import { describe, expect, it } from "vitest";
import { narratorVoice, voiceFor } from "@/app/stage/useSpeech";
import { readPieces, READ_PIECES_MAX, spokenPieces } from "@/lib/adult/step-in-shared";
import { actionSentence, hasNarration, proseParts, replyParts, sceneLineParts, turnParts } from "@/lib/narrator";
import { sayable } from "@/lib/voice";

// The narrator (lib/narrator.ts; David, 2026-12-01): what's read aloud of a line, by whom, in order.

describe("prose read aloud", () => {
  it("reads the narration in the narrator's voice and switches to the speaker's for what's quoted, audiobook style", () => {
    const prose = 'She set the glass down very deliberately. "You came," she said, "and you\'re late." The rain kept on.\n\nHe laughed. "Seven boats."';
    expect(proseParts(prose, "a")).toEqual([
      { who: "narrator", text: "She set the glass down very deliberately." },
      { who: "a", text: "You came," },
      { who: "narrator", text: "she said" },
      { who: "a", text: "and you're late." },
      { who: "narrator", text: "The rain kept on. He laughed." },
      { who: "a", text: "Seven boats." },
    ]);
  });

  it("gives a script line's action to the narrator as a short sentence about its speaker", () => {
    expect(actionSentence("sets her glass down", "Mara")).toBe("Mara sets her glass down.");
    expect(actionSentence("Leans in", "Mara")).toBe("Mara leans in.");
    expect(actionSentence("smiling", "Mara")).toBe("Mara, smiling.");
    expect(actionSentence("Her hand finds the glass", "Mara")).toBe("Her hand finds the glass.");
    expect(actionSentence("Mara laughs!", "Mara")).toBe("Mara laughs!");
    expect(actionSentence("  ", "Mara")).toBe("");
  });
});

describe("an After Dark line", () => {
  const script = { who: "a" as const, text: "*smiles* You kept me waiting by the railing. *pours two cups*" };
  const narrated = { who: "b" as const, text: "*leans on the rail* Seven boats?", beat: { before: "He counted them twice.", after: "The ferry horn went, low and late." } };

  it("with the narrator off, is only what's said, word for word as the voice always had it (the same kept audio)", () => {
    expect(sceneLineParts(script, "Juniper", false)).toEqual([{ who: "a", text: sayable(script.text) }]);
    expect(sceneLineParts(narrated, "Rafe", false)).toEqual([{ who: "b", text: "Seven boats?" }]);
    expect(sceneLineParts({ who: "a", text: "*laughs and pours two cups*" }, "Juniper", false)).toEqual([]);
  });

  it("script style: each action briefly where it comes, the words between them", () => {
    expect(sceneLineParts(script, "Juniper", true)).toEqual([
      { who: "narrator", text: "Juniper smiles." },
      { who: "a", text: "You kept me waiting by the railing." },
      { who: "narrator", text: "Juniper pours two cups." },
    ]);
    // A line that's only an action is heard now, and an action cut off mid-way is still one.
    expect(sceneLineParts({ who: "a", text: "*laughs and pours two cups*" }, "Juniper", true)).toEqual([{ who: "narrator", text: "Juniper laughs and pours two cups." }]);
    expect(sceneLineParts({ who: "b", text: "Then I'm staying. *grins" }, "Rafe", true)).toEqual([
      { who: "b", text: "Then I'm staying." },
      { who: "narrator", text: "Rafe grins." },
    ]);
  });

  it("narrated style: its prose before, the words in the speaker's voice, its prose after; the action isn't read again", () => {
    const parts = sceneLineParts(narrated, "Rafe", true);
    expect(parts).toEqual([
      { who: "narrator", text: "He counted them twice." },
      { who: "b", text: "Seven boats?" },
      { who: "narrator", text: "The ferry horn went, low and late." },
    ]);
    // The words are the same as with the narrator off: one kept audio for both.
    expect(parts[1].text).toBe(sceneLineParts(narrated, "Rafe", false)[0].text);
    expect(hasNarration([script])).toBe(false);
    expect(hasNarration([script, narrated])).toBe(true);
  });
});

describe("a show date's line and a companion's reply", () => {
  it("reads a show line's beat around its words, or its action first in script, and nothing for a silence", () => {
    const beat = { before: "Ada turned the cup a quarter turn.", after: "" };
    expect(turnParts({ side: "a", dialogue: "So, the ferris wheel.", action: "", beat }, "Ada", true)).toEqual([
      { who: "narrator", text: "Ada turned the cup a quarter turn." },
      { who: "a", text: "So, the ferris wheel." },
    ]);
    expect(turnParts({ side: "b", dialogue: "Only if you hold the snacks.", action: "grins" }, "Bo", true)).toEqual([
      { who: "narrator", text: "Bo grins." },
      { who: "b", text: "Only if you hold the snacks." },
    ]);
    expect(turnParts({ side: "b", dialogue: "Only if you hold the snacks.", action: "grins" }, "Bo", false)).toEqual([{ who: "b", text: "Only if you hold the snacks." }]);
    expect(turnParts({ side: "a", dialogue: "…", action: "" }, "Ada", true)).toEqual([]);
  });

  it("reads a story reply's narration and quotes, or only the quotes with the narrator off; never a stage direction", () => {
    const story = { text: 'He slid the menu across. "(softly) Try the pie."', form: "story" as const };
    expect(replyParts(story, "Bo", true)).toEqual([
      { who: "narrator", text: "He slid the menu across." },
      { who: "a", text: "Try the pie." },
    ]);
    expect(replyParts(story, "Bo", false)).toEqual([{ who: "a", text: "Try the pie." }]);
    expect(replyParts({ text: "(laughs) Fine, one slice.", action: "leans back" }, "Bo", true)).toEqual([
      { who: "narrator", text: "Bo leans back." },
      { who: "a", text: "Fine, one slice." },
    ]);
    expect(hasNarration([{ form: "story" }])).toBe(true);
  });
});

describe("a Step in reply read with the narrator", () => {
  it("is its narration and its quotes in order, cut at sentences like what's said, never more than READ_PIECES_MAX", () => {
    const reply = 'You hear the door before you see her. "Hey, you." She drops her keys in the bowl.';
    expect(readPieces(reply)).toEqual([
      { who: "narrator", text: "You hear the door before you see her." },
      { who: "a", text: "Hey, you." },
      { who: "narrator", text: "She drops her keys in the bowl." },
    ]);
    // Its quotes are what Hear it said without the narrator.
    expect(readPieces(reply).filter((p) => p.who === "a").map((p) => p.text)).toEqual(spokenPieces(reply));
    expect(readPieces(Array.from({ length: 30 }, (_, i) => `"Line ${i}." narration ${i}.`).join(" "))).toHaveLength(READ_PIECES_MAX);
  });
});

describe("the narrator's voice on the device", () => {
  const v = (name: string, lang = "en-US") => ({ name, lang, voiceURI: name, default: false, localService: true }) as SpeechSynthesisVoice;

  it("is never a character's when there's another, a British one first", () => {
    const voices = [v("Samantha"), v("Alex"), v("Daniel", "en-GB"), v("Karen", "en-AU")];
    const cast = [
      { id: "ada", pronouns: "she/her" as const },
      { id: "bo", pronouns: "he/him" as const },
    ];
    const taken = cast.map((c) => voiceFor(voices, c)?.name);
    const narrator = narratorVoice(voices, cast);
    expect(narrator?.name).toBe("Daniel");
    expect(taken).not.toContain(narrator?.name);
    // A British voice a character reads in is theirs: the narrator takes another.
    const british = [v("Daniel", "en-GB"), v("Serena", "en-GB")];
    const theirs = voiceFor(british, { id: "x" })!.name;
    expect(narratorVoice(british, [{ id: "x" }])?.name).toBe(british.find((b) => b.name !== theirs)!.name);
  });

  it("is the one voice there is on a device with one, and none on a device with none", () => {
    expect(narratorVoice([v("Samantha")], [{ id: "ada", pronouns: "she/her" }])?.name).toBe("Samantha");
    expect(narratorVoice([], [])).toBeNull();
  });
});
