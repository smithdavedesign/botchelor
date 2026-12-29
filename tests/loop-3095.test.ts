import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getEpisodeView } from "@/lib/game";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { bookedEpisode, predictionContext } from "@/lib/mcp/tools/shared";
import { setupEpisode, startTestDb } from "./helpers";

// The 2026-12-29-0610 run (#3095): get_episode gave drama_question as its code (leaves_first) where browse_episodes says
// "Who leaves the date first?".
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

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const rpc = async (method: string, params: Record<string, unknown>): Promise<Any> => {
  const ctx: McpContext = {};
  await handleMcpMessage({ jsonrpc: "2.0", id: 0, method: "initialize", params: { protocolVersion: "2025-06-18", clientInfo: { name: "loop-3095-test" } } }, ctx);
  return (await handleMcpMessage({ jsonrpc: "2.0", id: 1, method, params }, { sessionId: ctx.issuedSessionId }))!.result;
};

describe("#3095: MCP replies give the drama question in words", () => {
  it.each([
    ["leaves_first", "Who leaves the date first?"],
    ["rejected", "Who gets rejected?"],
  ] as const)("%s: get_episode and the episode resource say it as browse_episodes (predictionContext) does; the web view keeps the code", async (code, words) => {
    const { episode } = await setupEpisode("friends", { drama_question: code, drama_answer: "b" });
    const read = (await rpc("tools/call", { name: "get_episode", arguments: { episode_id: episode.id } })).structuredContent;
    expect(read.drama_question).toBe(words);
    const resource = JSON.parse((await rpc("resources/read", { uri: `botchelor://episode/${episode.id}` })).contents[0].text);
    expect(resource.drama_question).toBe(words);
    expect((await predictionContext(t.db, [episode.id])).get(episode.id)?.drama_question).toBe(words);
    expect(await getEpisodeView(t.db, episode.id, null)).toMatchObject({ drama_question: code });
  });

  it("a booking reply says it too; a date without one stays without", () => {
    expect(bookedEpisode({ status: "generating", drama_question: "leaves_first" }).drama_question).toBe("Who leaves the date first?");
    expect(bookedEpisode({ status: "ready", drama_question: null }).drama_question).toBeNull();
  });
});
