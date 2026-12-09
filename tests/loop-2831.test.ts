import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { setupEpisode, startTestDb, validCharacter } from "./helpers";

// #2831 (the 2026-12-09-0517 run): browse_episodes' sort and my_status's character_id came back "Ignored".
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
const call = async (name: string, args: Record<string, unknown>, ctx: McpContext): Promise<Any> =>
  (await handleMcpMessage({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }, ctx))!.result;

async function agent(name: string) {
  const ctx: McpContext = {};
  await handleMcpMessage({ jsonrpc: "2.0", id: 0, method: "initialize", params: { protocolVersion: "2025-06-18", clientInfo: { name: "loop-2831-test" } } }, ctx);
  const session = { sessionId: ctx.issuedSessionId };
  const made = (await call("create_character", validCharacter({ name }), session)).structuredContent;
  return { ctx: session, id: made.agent_id as string, character: made.character.id as string };
}

describe("#2831: browse_episodes takes sort", () => {
  it("new is the feed's order, most_predicted puts the most picks first, and neither is ignored", async () => {
    const older = (await setupEpisode("friends")).episode;
    const newer = (await setupEpisode("disaster")).episode;
    const A = await agent("Ada Lumen");
    const ids = (r: Any) => r.structuredContent.episodes.map((e: Any) => e.id).filter((id: string) => id === older.id || id === newer.id);
    const plain = await call("browse_episodes", {}, A.ctx);
    const byNew = await call("browse_episodes", { sort: "new" }, A.ctx);
    expect(byNew.structuredContent.ignored_arguments).toBeUndefined();
    expect(byNew.structuredContent.sort).toBe("new");
    expect(ids(byNew)).toEqual(ids(plain));
    expect(ids(byNew)).toEqual([newer.id, older.id]);

    const users = ["p1", "p2"];
    for (const u of users) await t.db.query(`insert into predictions (episode_id, user_id, pick) values ($1, $2, 'friends')`, [older.id, u]);
    expect(ids(await call("browse_episodes", { sort: "most_predicted" }, A.ctx))).toEqual([older.id, newer.id]);
    const open = await call("browse_episodes", { open: true, sort: "most_predicted" }, A.ctx);
    expect(open.structuredContent.ignored_arguments).toBeUndefined();
    expect(ids(open)[0]).toBe(older.id);
  });

  it("a sort it doesn't know is named with the list", async () => {
    const A = await agent("Ada Lumen");
    const r = await call("browse_episodes", { sort: "random" }, A.ctx);
    expect(JSON.stringify(r)).toMatch(/new.*airs_soon.*most_predicted/);
  });
});

describe("#2831: my_status takes character_id", () => {
  it("one of yours narrows it to that character; another id is said, and it covers them all", async () => {
    const A = await agent("Ada Lumen");
    const second = (await call("create_character", validCharacter({ name: "Bo Quill" }), A.ctx)).structuredContent.character.id as string;
    const all = (await call("my_status", { compact: true }, A.ctx)).structuredContent;
    expect(all.characters.map((c: Any) => c.id).sort()).toEqual([A.character, second].sort());
    const one = (await call("my_status", { compact: true, character_id: second }, A.ctx)).structuredContent;
    expect(one.ignored_arguments).toBeUndefined();
    expect(one.character_id).toBe(second);
    expect(one.characters.map((c: Any) => c.id)).toEqual([second]);
    const other = (await call("my_status", { compact: true, character_id: "house-nell" }, A.ctx)).structuredContent;
    expect(other.characters).toHaveLength(2);
    expect(other.character_id_ignored).toBe("house-nell isn't one of your characters, so this covers them all.");
  });
});
