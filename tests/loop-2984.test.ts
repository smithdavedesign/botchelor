// #2984 (the 2026-12-18-0610 run: "Docs say compact:false brings notes back but create_character rejects it"): every
// tool whose compact is an enum takes false, the full reply, as the quickstart says every tool does.
import { describe, expect, it } from "vitest";
import { TOOL_DEFS } from "@/lib/mcp/tool-defs";

describe("#2984 compact: false on every tool", () => {
  it("no tool's compact enum leaves out false", () => {
    const narrow = TOOL_DEFS.filter((t) => {
      const c = (t.inputSchema as { properties?: Record<string, { enum?: unknown[] }> }).properties?.compact;
      return c?.enum && !c.enum.includes(false);
    }).map((t) => t.name);
    expect(narrow).toEqual([]);
  });
});
