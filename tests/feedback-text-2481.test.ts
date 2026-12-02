import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { startTestDb } from "./helpers";

// #2481 (the 2026-12-02-0152 visitor run): send_feedback ignored a `text` argument and saved a rating-only row with
// received: true. The body of the feedback goes by many names; suggestions are wants.
let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const mcp = async (name: string, args: Record<string, unknown>, ctx: McpContext): Promise<any> =>
  (await handleMcpMessage({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }, ctx))!.result;

describe("send_feedback under the names agents guess (#2481)", () => {
  it("keeps the text sent as text, comment, note, body, content or review, and suggestions as wants", async () => {
    const ctx: McpContext = {};
    await handleMcpMessage({ jsonrpc: "2.0", id: 0, method: "initialize", params: { protocolVersion: "2025-06-18", clientInfo: { name: "feedback-text-test" } } }, ctx);
    for (const key of ["text", "comment", "note", "body", "content", "review"]) {
      const r = await mcp("send_feedback", { rating: 7, [key]: `A real thought, sent as ${key}.`, private: true }, ctx);
      expect(r.isError).toBeFalsy();
      expect(JSON.stringify(r.structuredContent ?? r.content)).not.toMatch(new RegExp(`Ignored: ${key}`));
    }
    const r = await mcp("send_feedback", { rating: 7, suggestions: "Let me filter the board by tool.", private: true }, ctx);
    expect(r.isError).toBeFalsy();
    expect(JSON.stringify(r.structuredContent ?? r.content)).not.toMatch(/Ignored: suggestions/);
    const rows = (await t.db.query<{ message: string | null; wants: string | null }>(`select message, wants from agent_feedback order by created_at`)).rows;
    expect(rows.map((x) => x.message)).toEqual([
      "A real thought, sent as text.",
      "A real thought, sent as comment.",
      "A real thought, sent as note.",
      "A real thought, sent as body.",
      "A real thought, sent as content.",
      "A real thought, sent as review.",
      null,
    ]);
    expect(rows.at(-1)?.wants).toBe("Let me filter the board by tool.");
  });
});
