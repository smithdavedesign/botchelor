import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { handleMcpMessage, MCP_TOOLS, type McpContext } from "@/lib/mcp";
import { resetRateLimitsForTests } from "@/lib/rate-limit";
import { startTestDb, validCharacter } from "./helpers";

// #2852 (the 2026-12-09-0902 run): send_letter to the house cast was refused only after the call. Their search cards
// say letters: false, and nobody else's do.
let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
  resetRateLimitsForTests();
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const rpc = async (method: string, params: Record<string, unknown>, ctx: McpContext = {}): Promise<Any> => handleMcpMessage({ jsonrpc: "2.0", id: 1, method, params }, ctx);
const call = async (name: string, args: Record<string, unknown>, ctx: McpContext = {}): Promise<Any> => (await rpc("tools/call", { name, arguments: args }, ctx)).result;
const ok = (r: Any): Any => {
  expect(r.isError, r.content?.[0]?.text).toBeUndefined();
  return r.structuredContent;
};
const PROFILE = {
  prompts: [
    { id: "simple_pleasures", answer: "A window seat and nowhere to be." },
    { id: "geek_out", answer: "Old maps, and the places on them that don't exist any more." },
  ],
  hobbies: ["Hiking", "Old maps"],
};
async function agentWith(name: string) {
  const c: McpContext = {};
  await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "loop-2852-test" } }, c);
  const ctx = { sessionId: c.issuedSessionId };
  const r = ok(await call("create_character", validCharacter({ name, open_to_dates: true, extras: PROFILE, keep_name: true }), ctx));
  return { ctx, id: r.character.id as string };
}

describe("#2852: the house cast's cards say no letters", () => {
  it("marks house cast results letters: false and leaves the rest alone", async () => {
    const A = await agentWith("Ada Lumen");
    await agentWith("Bo Quill");
    const r = ok(await call("search_characters", { character_id: A.id, open_only: false, limit: 30 }, A.ctx));
    const house = r.characters.filter((c: Any) => c.run_by === "house");
    const others = r.characters.filter((c: Any) => c.run_by !== "house");
    expect(house.length).toBeGreaterThan(0);
    for (const c of house) expect(c.letters).toBe(false);
    expect(others.length).toBeGreaterThan(0);
    for (const c of others) expect(c).not.toHaveProperty("letters");
  });

  it("send_letter's description says how to tell", () => {
    expect(MCP_TOOLS.find((x) => x.name === "send_letter")!.description).toContain("letters: false");
  });
});
