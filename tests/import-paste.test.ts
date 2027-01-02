/**
 * The paste box /import leads with (app/import/PasteFirst.tsx, lib/import-paste.ts; David, 2027-01-02: "Lead with it"):
 * what a paste is, and the handoff the short form's boxes are filled from.
 */
import { describe, expect, it } from "vitest";
import { BLANK, pastedOver } from "@/app/import/kept";
import { LEFT_OFF_MAX } from "@/lib/brought";
import { freeTextFallback, mapSource, readSource } from "@/lib/import-character";
import { readPaste } from "@/lib/import-paste";

/** The boxes a handoff fills, as app/import/BringForm.tsx reads it (wordsFrom). */
function boxes(text: string) {
  const read = readSource(text);
  const fields = read?.format === "free_text" ? freeTextFallback(read.freeText ?? "") : read?.fields;
  const draft = fields ? mapSource(fields).draft : null;

  return { name: draft?.sheet.name ?? "", who: draft?.sheet.bio ?? "" };
}

describe("a paste at the top of /import", () => {
  it("is nothing when nothing is in it", () => {
    expect(readPaste("")).toBeNull();
    expect(readPaste("  \n ")).toBeNull();
  });

  it("is a card when it is a card's JSON or labelled fields, handed on as it was pasted", () => {
    const json = JSON.stringify({ spec: "chara_card_v2", data: { name: "Kai Nakamura", description: "Runs a night bakery. Pretends not to like anybody.", first_mes: "You're late." } });
    const labelled = "Name: Kai Nakamura\nDescription: Runs a night bakery. Pretends not to like anybody.\nGreeting: You're late.";

    for (const text of [json, labelled]) {
      const read = readPaste(text);

      expect(read).toMatchObject({ kind: "card", handoff: { text, history: "", leftOff: "", pasted: true } });
      expect(boxes(read?.handoff.text ?? "")).toMatchObject({ name: "Kai Nakamura" });
      expect(boxes(read?.handoff.text ?? "").who).toContain("night bakery");
    }
  });

  it("is a description when it has no labels: all of it says who they are, and a first line that reads as a name is their name", () => {
    const text = "Kai Nakamura\nRuns a night bakery and pretends not to like anybody. Burns the last tray on purpose.";
    const read = readPaste(text);

    expect(read).toMatchObject({ kind: "description", handoff: { text, leftOff: "", pasted: true } });
    expect(boxes(text).name).toBe("Kai Nakamura");
    expect(boxes(text).who).toContain("Runs a night bakery and pretends not to like anybody.");
    // No name on the first line: the whole of it is who they are.
    expect(boxes("he runs a night bakery and pretends not to like anybody").name).toBe("");
  });

  it("is a chat when the same few people take turns: its end is where they left off, and the one they talked to is named", () => {
    const chat = ["Kai: You're late.", "You: The bus.", "Kai: The bus has a clock on it.", "You: You burned the last tray.", "Kai: The oven did that.", "You: You owe me a croissant."].join("\n");
    const read = readPaste(chat);

    expect(read?.kind).toBe("chat");
    expect(read?.handoff).toMatchObject({ text: "Name: Kai", history: "", pasted: true });
    expect(read?.handoff.leftOff).toBe(chat);
    expect(boxes(read?.handoff.text ?? "")).toEqual({ name: "Kai", who: "" });
    // A long one keeps its last whole lines, as many as the box holds, ending where the chat did.
    const long = Array.from({ length: 80 }, (_, i) => `${i % 2 ? "You" : "Kai"}: line ${i} ${"and more ".repeat(6)}`.trim()).join("\n");
    const end = readPaste(long)?.handoff.leftOff ?? "";

    expect(end.length).toBeLessThanOrEqual(LEFT_OFF_MAX);
    expect(end.length).toBeGreaterThan(LEFT_OFF_MAX / 2);
    expect(long.endsWith(end)).toBe(true);
    expect(end.startsWith("Kai: ") || end.startsWith("You: ")).toBe(true);
    // One last line longer than the box: its end.
    const ramble = ["Kai: hi", "You: hi", "Kai: well", `You: ${"so ".repeat(400)}that's where we stopped.`].join("\n");
    const tail = readPaste(ramble)?.handoff.leftOff ?? "";

    expect(tail.length).toBe(LEFT_OFF_MAX);
    expect(tail.startsWith("…")).toBe(true);
    expect(tail.endsWith("that's where we stopped.")).toBe(true);
    // Nobody but "You" and "Me" named: the boxes keep the end, and no name is guessed.
    expect(readPaste(["You: a", "Me: b", "You: c", "Me: d"].join("\n"))?.handoff.text).toBe("");
  });

  it("takes a list of a character's details for a description, not a chat", () => {
    const sheet = "Hair: black\nEyes: green\nHeight: tall\nLikes: tea and storms\nJob: night baker";

    expect(readPaste(sheet)?.kind).not.toBe("chat");
    // Three turns aren't a chat either, nor one voice talking to itself.
    expect(readPaste("Kai: hi\nYou: hi\nKai: bye")?.kind).toBe("description");
    expect(readPaste("Kai: one\nKai: two\nKai: three\nKai: four")?.kind).toBe("description");
    // Turns that are a small part of a long description don't make it a chat.
    expect(readPaste(["He runs a bakery.", "He is gruff.", "He is kind.", "He burns trays.", "He hums.", "He limps.", "He reads.", "He naps.", "Kai: hi", "You: hi", "Kai: well", "You: bye"].join("\n"))?.kind).toBe("description");
  });
});

describe("a paste over what is already in the short form's boxes (app/import/kept.ts)", () => {
  const card = { ...BLANK, name: "Kai Nakamura", age: "31", who: "Runs a night bakery." };
  const chat = { ...BLANK, name: "Kai", left_off: "Kai: The oven did that.\nYou: You owe me a croissant." };

  it("adds to them: a chat pasted after a card says where they left off and leaves who they are", () => {
    const after = pastedOver({ words: card, sent: null, filled: card }, chat, true);

    // Their name stays the fuller one: the chat only knew them as "Kai".
    expect(after.words).toEqual({ ...card, left_off: chat.left_off });
    expect(after.filled).toEqual(after.words);
    // The other way round, a card pasted after a chat gives them their whole name.
    expect(pastedOver({ words: chat, sent: null, filled: chat }, card, true).words).toEqual({ ...card, left_off: chat.left_off });
  });

  it("leaves what the person wrote themselves, and still knows they wrote it", () => {
    const theirs = { ...card, who: "My own words about him.", call_you: "Wren" };
    const after = pastedOver({ words: theirs, sent: null, filled: card }, { ...chat, who: "A description from somewhere." }, true);

    expect(after.words).toMatchObject({ who: "My own words about him.", call_you: "Wren", left_off: chat.left_off });
    // The fill's record of those boxes is as it was, so a third paste leaves them alone too.
    expect(after.filled).toMatchObject({ who: card.who, call_you: "" });
    expect(pastedOver({ words: after.words, sent: null, filled: after.filled }, { ...BLANK, who: "Another description." }, true).words.who).toBe("My own words about him.");
  });

  it("starts the boxes over for another character, and keeps only what they're called", () => {
    const theirs = { ...card, left_off: "We stopped at the bakery.", call_you: "Wren" };
    const other = { ...BLANK, name: "Mara Voss", who: "Keeps bees." };
    const after = pastedOver({ words: theirs, sent: null, filled: card }, other, false);

    expect(after.words).toEqual({ ...other, call_you: "Wren" });
  });
});
