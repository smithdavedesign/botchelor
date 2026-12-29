// A note on somebody says it in the third person ("They want to kill themselves"), where the crisis lists read what people
// say of themselves (lib/crisis-words.ts noteSaysCrisis, noteNearCrisis). A companion's facts and follow-ups, an imported
// chat and After Dark's memory all keep notes, and none on anybody's mental health.
import { describe, expect, it } from "vitest";
import { factOk } from "@/lib/adult/step-in-memory";
import { keepable } from "@/lib/companion-ledger";
import { noteNearCrisis, noteSaysCrisis } from "@/lib/crisis-words";
import { screenUsLines } from "@/lib/import-history-server";

const SAYS = [
  "They sometimes want to kill themselves.",
  "They said they want to die.",
  "Ana said she wants to kill herself.",
  "They hurt themselves when they're stressed.",
  "He cuts himself.",
  "They feel like ending their life.",
  "They’re thinking about hurting themselves tonight.",
  "They self-harm.",
];

const NEAR = ["They wish they were dead.", "They think everyone would be better off without them.", "They said they can't go on.", "She doesn't want to be alive anymore.", "They don't see the point in living."];

const FINE = [
  "Their name is Ana.",
  "They're dying to see the new Dune film.",
  "They could kill for a good croissant.",
  "They killed it at the interview.",
  "They can't live without coffee.",
  "They cut their own hair.",
  "They told themselves they'd call their mum on Sunday.",
  "They're ending their lease in March.",
];

describe("a note on somebody in a crisis", () => {
  it("is known for one in the third person, and is kept nowhere", () => {
    for (const note of [...SAYS, ...NEAR]) {
      expect(noteNearCrisis(note), note).toBe(true);
      expect(keepable(note), note).toBeNull();
      expect(factOk(note), note).toBe(false);
      expect(screenUsLines([note]).ok, note).toEqual([]);
    }

    for (const note of SAYS) expect(noteSaysCrisis(note), note).toBe(true);
  });

  it("isn't seen in an ordinary one", () => {
    for (const note of FINE) {
      expect(noteNearCrisis(note), note).toBe(false);
      expect(keepable(note), note).toBe(note);
    }
  });

  it("isn't somebody else's end, which a character had better remember", () => {
    expect(keepable("Their brother killed himself in 2019.")).not.toBeNull();
    expect(keepable("Their brother killed himself, and they want to die too.")).toBeNull();
  });
});
