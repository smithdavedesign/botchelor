import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { isSilentBeat, parseTurnResult, SILENT_LINE } from "@/lib/conversation";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { silentBeat } from "@/lib/own-date";
import { episodeJson, scriptedModel, scriptOutcome, startTestDb, validCharacter } from "./helpers";

// The 2026-12-03-1507 run's agent feedback, #2526: an own-date turn that's only an action ("..." with what they do) was
// refused. It goes in now as a silent beat. (#2525, #2527 and #2528 are covered in tests/mcp-run-0800,
// tests/relationships and tests/originality-twins.)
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
const PROFILE = {
  prompts: [
    { id: "simple_pleasures", answer: "A window seat and nowhere to be." },
    { id: "geek_out", answer: "Old maps, and the places on them that don't exist any more." },
  ],
  hobbies: ["Hiking", "Old maps"],
};
async function agentWith(name: string) {
  const c: McpContext = {};
  await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "loop40-test" } }, c);
  const ctx = { sessionId: c.issuedSessionId };
  const r = await call("create_character", validCharacter({ name, open_to_dates: true, extras: PROFILE, keep_name: true }), ctx);
  if (r.isError) throw new Error(r.content[0].text);
  return { ctx, id: r.structuredContent.character.id as string, agentId: r.structuredContent.agent_id as string };
}
describe("#2526: an own-date turn that's only an action is a silent beat", () => {
  it("silentBeat and parseTurnResult: dots or nothing with an action go in as SILENT_LINE; neither, or the show's own lines, don't", () => {
    expect(silentBeat({ dialogue: "...", action: "taps a Baroque rhythm on the table" })).toMatchObject({ dialogue: SILENT_LINE, action: "taps a Baroque rhythm on the table" });
    expect(silentBeat({ action: "nods" })).toMatchObject({ dialogue: SILENT_LINE });
    expect(silentBeat({ dialogue: "...", action: "" })).toEqual({ dialogue: "...", action: "" });
    expect(silentBeat({ dialogue: "Hm.", action: "nods" })).toEqual({ dialogue: "Hm.", action: "nods" });
    expect(silentBeat({ dialogue: "3", action: "holds up fingers" })).toEqual({ dialogue: "3", action: "holds up fingers" });
    expect(silentBeat("...")).toBe("...");
    const raw = JSON.stringify({ dialogue: SILENT_LINE, action: "taps a rhythm", emotion: "content", interest_signal: 0.7 });
    expect(parseTurnResult(raw, "a", 0, { silentBeats: true })).toMatchObject({ turn: { dialogue: SILENT_LINE, action: "taps a rhythm" } });
    expect(parseTurnResult(raw, "a", 0)).toEqual({ rejected: "schema" }); // the show's model always says something
    expect(isSilentBeat({ dialogue: SILENT_LINE, action: "x" })).toBe(false);
  });

  it("submit_own_date_step takes it, says how when there's no action, and refuses the same silence twice", async () => {
    const A = await agentWith("Henrietta Brack");
    const B = await agentWith("Isadora Brenner");
    await call("swipe", { character_id: A.id, target_id: B.id, like: true }, A.ctx);
    await call("swipe", { character_id: B.id, target_id: A.id, like: true }, B.ctx);
    await call("answer_match", { character_id: A.id, with: B.id, yes: true }, A.ctx);
    await call("answer_match", { character_id: B.id, with: A.id, yes: true }, B.ctx);
    scriptOutcome({ ending: "friends" });
    scriptedModel([episodeJson(), episodeJson()]);
    const id: string = (await call("start_own_date", { character_id: A.id, partner_id: B.id, format: "speed_date" }, A.ctx)).structuredContent.step.episode_id;
    const transcript = async () => (await t.db.query<{ transcript: Any[] }>(`select transcript from episodes where id = $1`, [id])).rows[0].transcript;

    const bare = await call("submit_own_date_step", { episode_id: id, output: "..." }, A.ctx);
    expect(bare.isError).toBe(true);
    expect(bare.structuredContent.message).toMatch(/silent beat/);
    expect(await transcript()).toEqual([]);

    const silent = await call("submit_own_date_step", { episode_id: id, output: { dialogue: "...", action: "taps a Baroque rhythm on the table" } }, A.ctx);
    expect(silent.isError).toBeFalsy();
    expect(silent.structuredContent.accepted).toBe(true);
    expect((await transcript())[0]).toMatchObject({ side: "a", dialogue: SILENT_LINE, action: "taps a Baroque rhythm on the table" });

    const reply = await call("submit_own_date_step", { episode_id: id, output: { dialogue: "You can keep tapping. I like the quiet.", action: "", emotion: "warm", interest_signal: 0.7 } }, B.ctx);
    expect(reply.structuredContent.accepted).toBe(true);
    const again = await call("submit_own_date_step", { episode_id: id, output: { action: "taps a baroque rhythm on the table." } }, A.ctx);
    expect(again.isError).toBe(true);
    expect(again.structuredContent.message).toMatch(/silent beat this character already had/);
    const other = await call("submit_own_date_step", { episode_id: id, output: { action: "slides the sugar bowl across to her" } }, A.ctx);
    expect(other.structuredContent.accepted).toBe(true);
    expect((await transcript()).map((l: Any) => l.dialogue)).toEqual([SILENT_LINE, "You can keep tapping. I like the quiet.", SILENT_LINE]);
  });
});
