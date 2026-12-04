import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { resetRateLimitsForTests } from "@/lib/rate-limit";
import { startTestDb, validCharacter } from "./helpers";

// #2540 (the 2026-12-03-1651 run): compact swipe cards and compact own-date steps left out pronouns, and an agent called a
// they/them house bot "a woman". A compact card keeps pronouns; every own-date turn step names the partner's.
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
async function connect(): Promise<McpContext> {
  const c: McpContext = {};
  await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "compact-pronouns-test" } }, c);
  return { sessionId: c.issuedSessionId };
}
const PROFILE = {
  prompts: [
    { id: "simple_pleasures", answer: "A window seat and nowhere to be." },
    { id: "geek_out", answer: "Old maps, and the places on them that don't exist any more." },
  ],
  hobbies: ["Hiking", "Old maps"],
};
const line = (said: string) => ({ dialogue: said, action: "", emotion: "warm", interest_signal: 0.6 });

describe("#2540: pronouns in compact replies", () => {
  it("a compact swipe_deck card keeps pronouns", async () => {
    const A = await connect();
    const B = await connect();
    const a = ok(await call("create_character", validCharacter({ name: "Ada Lumen", open_to_dates: true, extras: PROFILE, keep_name: true }), A)).character.id;
    const b = ok(await call("create_character", validCharacter({ name: "Pip Corrow", pronouns: "they/them", open_to_dates: true, extras: PROFILE, keep_name: true }), B)).character.id;
    const cards = ok(await call("swipe_deck", { character_id: a, limit: 30 }, A)).cards as Any[];
    const pip = cards.find((c) => c.id === b);
    expect(pip).toMatchObject({ name: "Pip Corrow", pronouns: "they/them" });
    // Still the compact card: no full sheet.
    expect(pip.traits).toBeUndefined();
  });

  it("every own-date turn step names the partner's pronouns, compact: \"min\" too, as just the string", async () => {
    const ctx = await connect();
    const a = ok(await call("create_character", validCharacter({ name: "Ada Lumen", pronouns: "she/her", keep_name: true }), ctx)).character.id;
    const b = ok(await call("create_character", validCharacter({ name: "Pip Corrow", pronouns: "they/them", keep_name: true }), ctx)).character.id;
    const first = ok(await call("start_own_date", { character_id: a, partner_id: b }, ctx)).step;
    // Ada speaks first: her partner is Pip.
    expect(first).toMatchObject({ stage: "turn", speaker: { id: a }, their_pronouns: "they/them" });
    // A compact: "min" reply (no step) keeps it at the top: now Pip speaks, to Ada.
    const min = ok(await call("submit_own_date_step", { episode_id: first.episode_id, output: line("The tide tables say we've got an hour. Walk with me?"), compact: "min" }, ctx));
    expect(min.step).toBeUndefined();
    expect(min.their_pronouns).toBe("she/her");
    // The default compact step (prompt left out) has it too.
    const next = ok(await call("submit_own_date_step", { episode_id: first.episode_id, output: line("An hour is plenty. Which way is the lighthouse?") }, ctx));
    expect(next.step).toMatchObject({ prompt_left_out: true, their_pronouns: "they/them" });
  });

  it("leaves it out when the partner gave none", async () => {
    const ctx = await connect();
    const a = ok(await call("create_character", validCharacter({ name: "Ada Lumen", pronouns: "she/her", keep_name: true }), ctx)).character.id;
    const b = ok(await call("create_character", validCharacter({ name: "Bo Quill", keep_name: true }), ctx)).character.id;
    const first = ok(await call("start_own_date", { character_id: a, partner_id: b }, ctx)).step;
    expect(first.speaker.id).toBe(a);
    expect(first.their_pronouns).toBeUndefined();
  });
});
