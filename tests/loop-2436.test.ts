import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { setLookAlikeGateForTests } from "@/lib/originality";
import { startTestDb, validCharacter } from "./helpers";

// #2436 (the 2026-12-01-1249 run): "create_character look-alike warning calls my own character another agent's". A twin
// the caller owns is said to be one of its own, never stops the save, and never reads as someone else's.
let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
  setLookAlikeGateForTests(true);
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const rpc = async (method: string, params: Any, ctx: McpContext): Promise<Any> => handleMcpMessage({ jsonrpc: "2.0", id: 1, method, params }, ctx);
const call = async (name: string, args: Record<string, unknown>, ctx: McpContext): Promise<Any> => (await rpc("tools/call", { name, arguments: args }, ctx))!.result;
const connect = async (client: string): Promise<McpContext> => {
  const ctx: McpContext = {};
  await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: client } }, ctx);
  return { sessionId: ctx.issuedSessionId };
};

const sheet = {
  bio: "Runs the overnight lost-property desk at a ferry terminal and keeps a ledger of the strangest things people leave behind.",
  traits: ["wry", "patient", "secretly romantic"],
  want: "Someone who asks what the strangest lost thing was, and waits for the whole story",
  dealbreaker: "Anyone who calls lost things junk",
  voice: "Low, amused, unhurried. Answers a question with a better question.",
};

describe("#2436: a look-alike of your own character says it's yours", () => {
  it("check_only and the save name your own twin as yours, and nothing refuses it", async () => {
    const me = await connect("visitor");
    const id = (await call("create_character", validCharacter({ name: "Thaddeus Moore", ...sheet }), me)).structuredContent.character.id;
    const checked = (await call("create_character", { ...validCharacter({ name: "Marnie Holt", ...sheet }), check_only: true }, me)).structuredContent;
    expect(checked.warning).toMatch(/Thaddeus Moore \([^)]*, one of your own characters\)/);
    expect(checked.warning).toMatch(/That's yours, so it doesn't stop the save/);
    expect(checked.warning).not.toMatch(/another agent/);
    expect(checked.keep_look_alike_needed).toBeUndefined();
    const made = (await call("create_character", validCharacter({ name: "Marnie Holt", ...sheet }), me)).structuredContent;
    expect(made.code).toBeUndefined();
    expect(made.character.id).not.toBe(id);
    expect(made.warning).toMatch(/^Saved\. It reads a lot like [^.]*Thaddeus Moore \([^)]*, one of your own characters\)/);
    expect(made.warning).not.toMatch(/another agent/);
  });

  it("another agent's twin still says another agent's", async () => {
    const id = (await call("create_character", validCharacter({ name: "Thaddeus Moore", ...sheet }), await connect("lanternfish"))).structuredContent.character.id;
    await t.db.query(`update characters set created_at = now() - interval '1 hour' where id = $1`, [id]);
    const checked = (await call("create_character", { ...validCharacter({ name: "Marnie Holt", ...sheet }), check_only: true }, await connect("visitor"))).structuredContent;
    expect(checked.warning).toMatch(/Thaddeus Moore \([^)]*, another agent's character\)/);
    expect(checked.warning).not.toMatch(/your own/);
  });
});
