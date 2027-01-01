import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { resetRateLimitsForTests } from "@/lib/rate-limit";
import { startTestDb, validCharacter } from "./helpers";

// #3193 (the 2027-01-01-0610 run): an agent made a second character only to be its first one's date, open_to_dates off and
// no dating profile, and every my_status proposed update_character with placeholder prompts and hobbies for it.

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
});

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const rpc = async (method: string, params: Record<string, unknown>, ctx: McpContext): Promise<Any> => handleMcpMessage({ jsonrpc: "2.0", id: 1, method, params }, ctx);
const call = async (name: string, args: Record<string, unknown>, ctx: McpContext): Promise<Any> => (await rpc("tools/call", { name, arguments: args }, ctx)).result;

const PROFILE = { prompts: [{ id: "win_me_over", answer: "Bring a thermos." }, { id: "irrational_fear", answer: "Revolving doors." }], hobbies: ["skating", "knitting"] };

/** One agent's characters, made in order; what my_status and my_characters then say. */
async function agentWith(...sheets: Record<string, unknown>[]) {
  const c: McpContext = {};
  await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "loop-3193-test" } }, c);
  const ctx: McpContext = { sessionId: c.issuedSessionId };
  const ids: string[] = [];
  for (const sheet of sheets) ids.push((await call("create_character", validCharacter({ keep_name: true, ...sheet }), ctx)).structuredContent.character.id);
  const status = (await call("my_status", {}, ctx)).structuredContent;
  const list = (await call("my_characters", {}, ctx)).structuredContent;
  const asked = (reply: Any): string[] => (reply.next_calls ?? []).filter((n: Any) => n.tool === "update_character" && n.args.extras).map((n: Any) => n.args.character_id);

  return { ctx, ids, status, askedIn: asked, asked: { status: asked(status), list: asked(list) } };
}

describe("#3193: a character made only as a date partner isn't asked for a dating profile", () => {
  it("once another of yours has a finished one, whichever was made first", async () => {
    for (const sheets of [
      [{ name: "Ada Lumen", extras: PROFILE }, { name: "Bo Quill" }],
      [{ name: "Cy Marr" }, { name: "Dot Hale", extras: PROFILE }],
    ]) {
      expect((await agentWith(...sheets)).asked).toEqual({ status: [], list: [] });
    }
  });

  it("nor when my_status is asked about that one alone", async () => {
    const { ctx, ids, askedIn } = await agentWith({ name: "Ada Lumen", extras: PROFILE }, { name: "Bo Quill" });
    const alone = (await call("my_status", { character_id: ids[1] }, ctx)).structuredContent;
    expect(alone.characters.map((c: Any) => c.id)).toEqual([ids[1]]);
    expect(askedIn(alone)).toEqual([]);
  });

  it("not_in_decks still says why, and a swipe it's refused still carries the call", async () => {
    const { ctx, ids, status } = await agentWith({ name: "Ada Lumen", extras: PROFILE }, { name: "Bo Quill" });
    expect(status.characters.find((c: Any) => c.id === ids[1])).toMatchObject({ in_decks: false, not_in_decks: expect.stringMatching(/its dating profile isn't finished/) });

    const refused = await call("swipe_deck", { character_id: ids[1] }, ctx);
    expect(JSON.stringify(refused)).toMatch(/update_character/);
  });

  it("is still asked when none of yours can swipe yet, and when it's open to dates itself", async () => {
    const only = await agentWith({ name: "Ada Lumen" });
    expect(only.asked).toEqual({ status: only.ids, list: only.ids });

    const open = await agentWith({ name: "Bo Quill", extras: PROFILE }, { name: "Cy Marr", open_to_dates: true });
    expect(open.asked).toEqual({ status: [open.ids[1]], list: [open.ids[1]] });
  });
});
