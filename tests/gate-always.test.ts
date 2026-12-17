import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The local gate (scripts/gate.mjs) runs a fixed list of ratchet tests every time: a renamed or deleted one would silently
// drop out of it, so each must exist.
describe("the gate's always-run ratchets", () => {
  const src = readFileSync("scripts/gate.mjs", "utf8");
  const list = [...(src.match(/const ALWAYS = \[([\s\S]*?)\];/)?.[1] ?? "").matchAll(/"([^"]+)"/g)].map((m) => m[1]);

  it("lists the ratchets, and every one exists", () => {
    expect(list.length).toBeGreaterThanOrEqual(9);
    for (const f of list) expect(existsSync(f), f).toBe(true);
    expect(list).toContain("tests/dead-exports.test.ts");
    expect(list).toContain("tests/switches-doc.test.ts");
  });

  it("includes every ratchet and budget test, and the two that failed CI most (2026-11-28 → 11-30)", () => {
    const ratchets = readdirSync("tests").filter((f) => /-(ratchet|budget)\.test\.ts$/.test(f)).map((f) => `tests/${f}`);
    expect(ratchets.length).toBeGreaterThanOrEqual(5);
    expect(ratchets.filter((f) => !list.includes(f))).toEqual([]);
    expect(list).toContain("tests/i18n-coverage.test.ts");
    expect(list).toContain("tests/pause-everything.test.ts");
  });

  it("runs the test of a whole folder when anything in it changes", () => {
    // The gate's own pattern: a folder two names deep or more with two stars after it, so "app" alone stays CI's job.
    const folder = new RegExp(/const FOLDER = \/(.+)\/g;/.exec(src)?.[1] ?? "$^", "g");
    expect("the art, scripts/town-art/**, not app/** nor lib/town-art.json".match(folder)).toEqual(["scripts/town-art/"]);
    expect(readFileSync("tests/town-art.test.ts", "utf8").match(folder)).toContain("scripts/town-art/");
  });
});
