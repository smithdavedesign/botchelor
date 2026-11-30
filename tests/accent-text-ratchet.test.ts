/**
 * The brand pink (--accent) is for outlines, borders and indicators: as small text on paper it is 4.15:1, under the
 * 4.5:1 that body text needs. Text takes --accent-text (app/globals.css). These are the `color: var(--accent)` rules
 * left today (large or decorative glyphs); the count may only go down. When you remove one, lower BASELINE.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(__dirname, "..");
const BASELINE = 10;

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : p.endsWith(".css") ? [p] : [];
  });

/** Text colour declarations only: border-color, background-color and the like don't count. */
export const accentTextRules = (css: string) => (css.match(/(?<![\w-])color\s*:\s*var\(--accent\)/g) ?? []).length;

describe("accent as text colour", () => {
  it("counts only the color property", () => {
    expect(accentTextRules("a{color: var(--accent);border-color: var(--accent);background-color:var(--accent)}")).toBe(1);
    expect(accentTextRules("a{color:var(--accent-text)}")).toBe(0);
  });

  it("doesn't grow past the baseline", () => {
    const where: string[] = [];
    let n = 0;
    for (const file of walk(join(ROOT, "app"))) {
      const k = accentTextRules(readFileSync(file, "utf8"));
      if (k) where.push(`${relative(ROOT, file)} ×${k}`);
      n += k;
    }
    expect(n, `color: var(--accent) in:\n${where.join("\n")}\nUse var(--accent-text) for text.`).toBeLessThanOrEqual(BASELINE);
  });
});
