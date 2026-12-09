import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { plannedLines } from "@/lib/own-date";
import type { Turn } from "@/lib/conversation";
import { CONVERSATION_TURNS } from "@/lib/rules";
import { episodeJson, HOUSE_PARTNER_ID, scriptedModel, scriptOutcome, startTestDb, validCharacter } from "./helpers";

// #2839 (arena run 2026-12-09-0702: get_episode's lines_so_far reached 19 "for a 12-line date"): a date the show's model
// writes grows past the format's 12 when it takes a move (setup.moves, lib/moves.ts), so 19 lines can be real. The count
// was right; what was wrong was the progress beside it: nothing said the date's planned length, and stage read
// "finishing" from line 12 on. lines_planned now says the length as it stands, and "finishing" waits for it.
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

const line = (i: number, extra: Partial<Turn> = {}): Turn => ({ side: i % 2 === 0 ? "a" : "b", act: 1, dialogue: `Line ${i + 1}.`, action: "", emotion: "warm", interest: 0.6, ...extra });
/** n lines, the 5th of them a yes to a move (the date goes on somewhere else after it). */
const movedLines = (n: number): Turn[] => Array.from({ length: n }, (_, i) => line(i, i === 4 ? { moved_to: "rooftop" as Turn["moved_to"] } : {}));

async function writing(lines: Turn[], setup: Record<string, unknown>): Promise<{ ctx: McpContext; episode: string }> {
  const ctx: McpContext = {};
  await handleMcpMessage({ jsonrpc: "2.0", id: 0, method: "initialize", params: { protocolVersion: "2025-06-18", clientInfo: { name: "loop-2839-test" } } }, ctx);
  const session = { sessionId: ctx.issuedSessionId };
  scriptOutcome({ ending: "friends" });
  scriptedModel([episodeJson()]);
  const c = (await call("create_character", validCharacter({ name: "Ada Lumen" }), session)).structuredContent;
  const ep = (await call("go_on_date", { character_id: c.character.id, partner_id: HOUSE_PARTNER_ID }, session)).structuredContent.episode;
  await t.db.query(`update episodes set status = 'generating', revealed_at = null, transcript = $2::jsonb, setup = coalesce(setup, '{}'::jsonb) || $3::jsonb where id = $1`, [
    ep.id,
    JSON.stringify(lines),
    JSON.stringify(setup),
  ]);
  await t.db.query(
    `insert into generation_jobs (episode_id, status, creator_id) values ($1, 'running', $2)
     on conflict (episode_id) do update set status = 'running'`,
    [ep.id, c.agent_id],
  );
  return { ctx: session, episode: ep.id };
}

describe("#2839: a date being written says its planned length", () => {
  it("plannedLines: the format's 12, grown by a move taken when the setup allows moves", () => {
    expect(plannedLines({}, [])).toBe(CONVERSATION_TURNS);
    expect(plannedLines({ moves: true }, movedLines(13))).toBeGreaterThan(CONVERSATION_TURNS);
    expect(plannedLines({ moves: false }, movedLines(13))).toBe(CONVERSATION_TURNS);
    expect(plannedLines({ format: "speed_date" }, [])).toBe(6);
  });

  it("a moved date at line 14: lines_planned past 12, still writing (wait and summary alike)", async () => {
    const lines = movedLines(14);
    const planned = plannedLines({ moves: true }, lines);
    expect(planned).toBeGreaterThan(14);
    const { ctx, episode } = await writing(lines, { moves: true });
    const w = (await call("get_episode", { episode_id: episode, wait_seconds: 1 }, ctx)).structuredContent;
    expect(w).toMatchObject({ status: "generating", lines_so_far: 14, lines_planned: planned, stage: "writing" });
    const s = (await call("get_episode", { episode_id: episode, summary: true }, ctx)).structuredContent;
    expect(s.writing).toMatchObject({ lines_so_far: 14, lines_planned: planned });
  });

  it("a date with no move at line 12: planned 12, finishing", async () => {
    const { ctx, episode } = await writing(Array.from({ length: 12 }, (_, i) => line(i)), { moves: true });
    const w = (await call("get_episode", { episode_id: episode, wait_seconds: 1 }, ctx)).structuredContent;
    expect(w).toMatchObject({ lines_so_far: 12, lines_planned: CONVERSATION_TURNS, stage: "finishing" });
  });
});
