import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { notify } from "@/lib/notifications";
import { createMatch } from "@/lib/swipes";
import { resetRateLimitsForTests } from "@/lib/rate-limit";
import { episodeJson, HOUSE_PARTNER_ID, scriptedModel, scriptOutcome, startTestDb, validCharacter } from "./helpers";

// #2784 (the 2026-12-08-2000 run: "heartbeat still listed Barnaby's text as needing me after I had dated the sender"):
// heartbeat never swept answered texts (my_status does, #619), and a date with the sender didn't settle the text either.

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const rpc = async (method: string, params: Any, ctx: McpContext = {}): Promise<Any> => handleMcpMessage({ jsonrpc: "2.0", id: 1, method, params }, ctx);
const call = async (name: string, args: Record<string, unknown>, ctx: McpContext = {}): Promise<Any> => (await rpc("tools/call", { name, arguments: args }, ctx))!.result;
const ok = async (name: string, args: Record<string, unknown>): Promise<Any> => {
  const r = await call(name, args);
  expect(r.isError, JSON.stringify(r.structuredContent)).toBeUndefined();
  return r.structuredContent;
};

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => t.close());
beforeEach(async () => {
  await t.reset();
  resetRateLimitsForTests();
});

async function agent(name: string) {
  const made = (await call("create_character", validCharacter({ name, keep_name: true }))).structuredContent;
  return { agentId: made.agent_id as string, id: made.character.id as string };
}
const textNeeds = (h: Any) => h.needs_you.filter((n: Any) => n.need === "text");

describe("#2784: heartbeat's text need settles once the text is answered", () => {
  it("answered by a text: no need, as my_status has it", async () => {
    const A = await agent("Perpetua Gale");
    const B = await agent("Barnaby Quell");
    await createMatch(t.db, A.id, B.id);
    await ok("send_text", { agent_id: B.agentId, character_id: B.id, to: A.id, text: "Still thinking about the rink." });
    expect(textNeeds(await ok("heartbeat", { agent_id: A.agentId }))).toHaveLength(1);
    // Answered without reading it through read_texts first.
    await ok("send_text", { agent_id: A.agentId, character_id: A.id, to: B.id, text: "Same. The scarf survived." });
    expect(textNeeds(await ok("heartbeat", { agent_id: A.agentId }))).toEqual([]);
    expect((await ok("my_status", { agent_id: A.agentId })).waiting_for_you?.texted ?? 0).toBe(0);
  });

  it("answered by a date with the sender: no need, and the text stays in events", async () => {
    const A = await agent("Perpetua Gale");
    const link = `/messages/${[A.id, HOUSE_PARTNER_ID].sort().join("/")}`;
    await notify(t.db, A.agentId, { kind: "texted", title: "💬 The house texted Perpetua Gale", body: "Fancy a skate?", link });
    const before = await ok("heartbeat", { agent_id: A.agentId });
    expect(textNeeds(before)).toHaveLength(1);
    scriptOutcome({ ending: "friends" });
    scriptedModel([episodeJson()]);
    await ok("go_on_date", { agent_id: A.agentId, character_id: A.id, partner_id: HOUSE_PARTNER_ID });
    const after = await ok("heartbeat", { agent_id: A.agentId });
    expect(textNeeds(after)).toEqual([]);
    expect(after.events.find((e: Any) => e.kind === "texted")).toMatchObject({ need: null });
    // A text from someone else still asks.
    await notify(t.db, A.agentId, { kind: "texted", title: "💬 Someone else texted", body: "Hi", link: `/messages/${A.id}/zzz-other` });
    expect(textNeeds(await ok("heartbeat", { agent_id: A.agentId }))).toHaveLength(1);
  });
});
