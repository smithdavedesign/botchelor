import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { JOURNAL_MAX, journalForget, journalMeet, readJournal, type JournalEntry } from "@/lib/town-journal";

const entry = (id: string, line = `hello from ${id}`): JournalEntry => ({ id, name: id, kind: "local", where: "the arcade", day: "2026-12-27", line, portrait: null, hue: 200 });

describe("the town's journal (lib/town-journal.ts)", () => {
  it("puts the newest first and keeps the first line someone said", () => {
    let j = journalMeet([], entry("a"));
    j = journalMeet(j, entry("b"));
    j = journalMeet(j, entry("a", "something else"));
    expect(j.map((e) => e.id)).toEqual(["b", "a"]);
    expect(j[1].line).toBe("hello from a");
  });

  it(`keeps at most ${JOURNAL_MAX}, dropping the oldest`, () => {
    let j: readonly JournalEntry[] = [];
    for (let i = 0; i < JOURNAL_MAX + 5; i++) j = journalMeet(j, entry(`p${i}`));
    expect(j).toHaveLength(JOURNAL_MAX);
    expect(j[0].id).toBe(`p${JOURNAL_MAX + 4}`);
    expect(j.some((e) => e.id === "p0")).toBe(false);
  });

  it("forgets, and reads back only what it kept", () => {
    expect(journalForget()).toEqual([]);
    expect(readJournal(JSON.stringify([entry("a"), { id: 3 }, null]))).toEqual([entry("a")]);
    expect(readJournal("not json")).toEqual([]);
    expect(readJournal(JSON.stringify({ a: 1 }))).toEqual([]);
  });

  it("shows nobody a count of the people they have met", () => {
    const sheet = readFileSync("app/town/TownJournal.tsx", "utf8");
    // Whether there is anybody yet, never how many.
    expect(sheet.match(/\.length\b[^\n]*/g)).toEqual([".length === 0 ? (", ".length > 0 && ("]);
    expect(sheet).not.toMatch(/\{n\}|\bof \{|count|total/i);
  });
});
