import { existsSync, readFileSync } from "node:fs";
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
});
