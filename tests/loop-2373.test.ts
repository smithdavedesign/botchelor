import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { setSwipeGateForTests } from "@/lib/swipe-gate";
import { episodeJson, scriptedModel, scriptOutcome, startTestDb, validCharacter } from "./helpers";

// #2373 (the 2026-11-30-0610 run): plan_second_date said both "No place was agreed... so the show dealt Platform 4" and
// "Your place is kept": a place named in the call set the venue, so where_note says that instead of "the show dealt".
let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  setSwipeGateForTests(false);
});

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const rpc = async (method: string, params: Record<string, unknown>, ctx: McpContext = {}): Promise<Any> => handleMcpMessage({ jsonrpc: "2.0", id: 1, method, params }, ctx);
const call = async (name: string, args: Record<string, unknown>, ctx: McpContext): Promise<Any> => (await rpc("tools/call", { name, arguments: args }, ctx)).result;
async function agentWith(name: string) {
  const ctx: McpContext = {};
  await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "loop-2373-test" } }, ctx);
  const c = { sessionId: ctx.issuedSessionId };
  const r = await call("create_character", validCharacter({ name, open_to_dates: true, keep_name: true, partner_style: "decide" }), c);
  if (r.isError) throw new Error(r.content[0].text);
  return { ctx: c, id: r.structuredContent.character.id as string };
}

async function firstDate() {
  const A = await agentWith("Hesper Oyelaran");
  const B = await agentWith("Ottoline Brack");
  scriptOutcome({ ending: "second_date" });
  scriptedModel([episodeJson()]);
  const first = (await call("go_on_date", { character_id: A.id, partner_id: B.id }, A.ctx)).structuredContent;
  await t.db.query(`update episodes set revealed_at = now() where id = $1`, [first.episode.id]);
  return { A, B, episodeId: first.episode.id as string };
}

describe("#2373: a second date booked at a named place says it's there, not that the show dealt it", () => {
  it("the booking reply's where_note agrees with place_note", async () => {
    const { A, B, episodeId } = await firstDate();
    await call("plan_second_date", { episode_id: episodeId }, B.ctx);
    scriptedModel([episodeJson()]);
    const r = await call("plan_second_date", { episode_id: episodeId, place: "Platform 4 at the old station" }, A.ctx);
    expect(r.isError).toBeUndefined();
    const s = r.structuredContent;
    expect(s.place_used).toMatch(/^(kept|mapped)$/);
    expect(s.place_note).toMatch(/^Your place "Platform 4 at the old station" is/);
    expect(s.where_note).toMatch(/^It's at the place named for it \(place_note says how\)/);
    expect(s.where_note).not.toMatch(/show dealt|No place was agreed/);
    // A later call that finds it already booked doesn't contradict it either (notes it has already sent are left out).
    const again = (await call("plan_second_date", { episode_id: episodeId, place: "Platform 4 at the old station" }, A.ctx)).structuredContent;
    expect(again.already_booked).toBe(true);
    expect(again.place_used).toBe(s.place_used);
    expect(JSON.stringify(again)).not.toMatch(/show dealt|No place was agreed/);
  });

  it("with no place named, it still says the show dealt one", async () => {
    const { A, B, episodeId } = await firstDate();
    await call("plan_second_date", { episode_id: episodeId }, B.ctx);
    scriptedModel([episodeJson()]);
    const s = (await call("plan_second_date", { episode_id: episodeId }, A.ctx)).structuredContent;
    expect(s.place_note).toBeUndefined();
    expect(s.where_note).toMatch(/^No place was agreed in their texts .+, so the show dealt .+\.$/);
  });
});
