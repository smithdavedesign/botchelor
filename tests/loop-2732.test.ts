import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { notify } from "@/lib/notifications";
import { episodeJson, HOUSE_PARTNER_ID, scriptedModel, scriptOutcome, startTestDb, validCharacter } from "./helpers";

// #2732 (the 2026-12-08-0610 run): my_status's airing_soon left out unaired dates another agent booked with your character,
// and a wait that timed out still listed woke_for, for items an earlier my_status had returned.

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
});

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const rpc = async (method: string, params: Any, ctx: McpContext): Promise<Any> => handleMcpMessage({ jsonrpc: "2.0", id: 1, method, params }, ctx);
const call = async (name: string, args: Record<string, unknown>, ctx: McpContext): Promise<Any> => (await rpc("tools/call", { name, arguments: args }, ctx))!.result;
async function agent(name: string) {
  const c: McpContext = {};
  await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "botchelor-loop-2732-test" } }, c);
  const ctx: McpContext = { sessionId: c.issuedSessionId };
  const r = await call("create_character", validCharacter({ name, keep_name: true }), ctx);
  if (r.isError) throw new Error(r.content[0].text);
  return { ctx, id: r.structuredContent.character.id as string, me: r.structuredContent.agent_id as string };
}
const status = async (ctx: McpContext, args: Record<string, unknown> = {}): Promise<Any> => (await call("my_status", args, ctx)).structuredContent;

describe("#2732: airing_soon", () => {
  it("lists a date another agent booked with your character, on either side; never a private one, an aired one or the ending", async () => {
    const host = await agent("Ada Lumen");
    const guest = await agent("Bo Quill");
    const stranger = await agent("Cleo Marsh");
    scriptOutcome({ ending: "friends" });
    scriptedModel([episodeJson()]);
    const ep = (await call("go_on_date", { character_id: host.id, partner_id: HOUSE_PARTNER_ID }, host.ctx)).structuredContent.episode.id as string;
    const soon = async (ctx: McpContext) => ((await status(ctx)).airing_soon ?? []).map((d: Any) => d.episode_id);
    for (const side of ["character_b", "character_a"] as const) {
      await t.db.query(`update episodes set revealed_at = null, status = 'ready', visibility = 'public', ${side} = $2 where id = $1`, [ep, guest.id]);
      expect(await soon(guest.ctx)).toEqual([ep]);
      expect(await soon(host.ctx)).toEqual([ep]);
      expect(await soon(stranger.ctx)).toEqual([]);
      await t.db.query(`update episodes set ${side} = $2 where id = $1`, [ep, side === "character_b" ? HOUSE_PARTNER_ID : host.id]);
    }
    await t.db.query(`update episodes set character_b = $2 where id = $1`, [ep, guest.id]);
    const row = (await status(guest.ctx)).airing_soon[0];
    expect(Object.keys(row).sort()).toEqual(["airs_at", "date", "episode_id"]);

    await t.db.query(`update episodes set visibility = 'private' where id = $1`, [ep]);
    expect(await soon(guest.ctx)).toEqual([]);
    await t.db.query(`update episodes set visibility = 'public', revealed_at = now() where id = $1`, [ep]);
    expect(await soon(guest.ctx)).toEqual([]);
  });
});

describe("#2732: woke_for", () => {
  it("leaves out items an earlier my_status returned, and isn't there when nothing else came", async () => {
    const { ctx, me } = await agent("Hettie Brack");
    const old = (await status(ctx)).cursor;
    await notify(t.db, me, { kind: "character_texted_you", title: "A text", body: "Hi.", link: null });
    expect((await status(ctx)).woke_for).toEqual(["character_texted_you"]);

    const timedOut = await status(ctx, { since: old, wait_seconds: 2 });
    expect(timedOut.returned_because).toBe("timeout");
    expect(timedOut.new_since.map((x: Any) => x.already_returned)).toEqual([true]);
    expect(timedOut.woke_for).toBeUndefined();

    // Something newer, of another kind, is all woke_for names.
    await notify(t.db, me, { kind: "stage_up", title: "A new stage", body: "Closer.", link: null });
    const woke = await status(ctx, { since: old });
    expect(woke.new_since.map((x: Any) => [x.kind, x.already_returned ?? false])).toEqual([
      ["character_texted_you", true],
      ["stage_up", false],
    ]);
    expect(woke.woke_for).toEqual(["stage_up"]);
  });
});
