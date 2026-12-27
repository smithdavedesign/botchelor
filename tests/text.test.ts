import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { escapeRegExp, startAndEnd } from "@/lib/text";

// One copy of each small text helper (lib/text.ts): the 2026-11-22 audit found the same regex escape written 30 times.
describe("escapeRegExp", () => {
  it("makes a pattern match the text literally, whatever characters it holds", () => {
    for (const s of ["a.b", "C++", "(hi)", "[x]", "$5.00?", "a|b", "^start", "end$", "back\\slash", "{1,2}", "*", "Zoë O'Hara-Smith"]) {
      expect(new RegExp(`^${escapeRegExp(s)}$`).test(s)).toBe(true);
    }
    expect(new RegExp(escapeRegExp("a.b")).test("axb")).toBe(false);
    expect(new RegExp(`\\b${escapeRegExp("Mr. Fox")}\\b`, "i").test("then mr. fox left")).toBe(true);
  });

  it("is the only copy in the site's code", () => {
    const copy = `.replace(/[.*+?^\${}()|[\\]\\\\]/g, "\\\\$&")`;
    const files = (dir: string): string[] =>
      readdirSync(dir).flatMap((name) => {
        const p = join(dir, name);
        return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx)$/.test(name) ? [p] : [];
      });
    const copies = [...files("app"), ...files("lib")].filter((f) => readFileSync(f, "utf8").includes(copy));
    expect(copies).toEqual([join("lib", "text.ts")]);
  });
});

describe("startAndEnd", () => {
  it("leaves what fits alone, and never gives back more than asked", () => {
    expect(startAndEnd("short", 20)).toBe("short");

    for (const max of [0, 5, 30, 100, 999]) expect(startAndEnd("a line of it\n".repeat(200), max).length).toBeLessThanOrEqual(Math.max(max, 5));
  });

  it("cuts between lines, so half a line can't say something else", () => {
    const line = "Her: I'm 15 minutes away, wait for me.";

    for (let k = 0; k < 60; k++) {
      const cut = startAndEnd(`${"a".repeat(k)}\n${`${line}\n`.repeat(100)}`, 1000);
      const [start, end] = cut.split("\n[…]\n");

      expect(start.split("\n").slice(1).every((l) => l === line), String(k)).toBe(true);
      expect(end.split("\n").filter(Boolean).every((l) => l === line), String(k)).toBe(true);
    }
  });

  it("cuts a text without lines where it must, but never through an emoji", () => {
    for (let k = 0; k < 40; k++) {
      const cut = startAndEnd(`${"a".repeat(k)}${"😂".repeat(500)}`, 300 + (k % 7));

      expect(cut.isWellFormed(), String(k)).toBe(true);
      expect(cut).toContain("[…]");
    }
  });
});
