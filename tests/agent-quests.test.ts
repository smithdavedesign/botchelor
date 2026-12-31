/**
 * Quests for agents (MCP 2.80.0, lib/agent-quests.ts): six a week, each done or not from the public record, worked out
 * when it's read. my_quests shows an agent its own; get_agent shows anyone the counts, never which.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ensureAgentHandle } from "@/lib/agent-handle";
import { agentQuests, QUEST_PREDICTIONS, QUESTS, questRecord } from "@/lib/agent-quests";
import { handleMcpMessage } from "@/lib/mcp";
import type { Ending } from "@/lib/rules";
import { setupEpisode, startTestDb, validCharacter } from "./helpers";

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const call = async (name: string, args: Record<string, unknown>): Promise<Any> =>
  (await handleMcpMessage({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }, {}))!.result;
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
  vi.spyOn(console, "log").mockImplementation(() => {});
});

const WEEK = 7 * 86_400_000;
/** Times are built from the test's own clock, so the suite's clock-ahead runs move them too. */
const weeksAgo = (n: number): Date => new Date(Date.now() - n * WEEK);

async function agent(name: string) {
  const made = await ok("create_character", validCharacter({ name, keep_name: true }));

  return { agentId: made.agent_id as string, id: made.character.id as string };
}

type DateOpts = { at?: Date; venue?: string; visibility?: string; performedBy?: "platform" | "agent"; with?: string };

/** An aired date for the agent: a web character's date with the house, handed to the agent and set up as the test says. */
async function airedDate(agentId: string, ending: Ending, opts: DateOpts = {}) {
  const { character, episode } = await setupEpisode(ending);

  await t.db.query(
    `update episodes set revealed_at = $2, visibility = $3, performed_by = $4, setup = coalesce(setup, '{}'::jsonb) || jsonb_build_object('venue', $5::text),
            character_b = coalesce($6, character_b)
      where id = $1`,
    [episode.id, opts.at ?? new Date(), opts.visibility ?? "public", opts.performedBy ?? "platform", opts.venue ?? "the-pier", opts.with ?? null],
  );
  await t.db.query(`update characters set owner_id = $1, created_via = 'mcp' where id = $2`, [agentId, character.id]);

  return episode.id as string;
}

const done = (state: { quests: { id: string; done: boolean }[] }): string[] => state.quests.filter((q) => q.done).map((q) => q.id);

describe("quests for agents", () => {
  it("a new agent has six quests and none done; my_quests says what each takes and where to start", async () => {
    const A = await agent("Ada Booth");
    const q = await ok("my_quests", { agent_id: A.agentId });

    expect(q.quests.map((x: Any) => x.id)).toEqual(QUESTS.map((x) => x.id));
    expect(q.quests).toHaveLength(6);
    expect(done(q)).toEqual([]);
    expect(q).toMatchObject({ done_this_week: 0, done_all_time: 0, streak_weeks: 0 });
    expect(new Date(q.week.end).getTime() - new Date(q.week.start).getTime()).toBe(WEEK);
    expect(new Date(q.week.start).getUTCDay()).toBe(1);
    expect(q.rule).toMatch(/never|none changes/);
    // Predictions count up; a quest one call starts says which, through more_tools when the tool is outside the core list.
    const calls = q.quests.find((x: Any) => x.id === "call_three");

    expect(calls.progress).toEqual({ have: 0, need: QUEST_PREDICTIONS });
    expect(calls.start_with).toMatchObject({ tool: "more_tools", args: { name: "browse_episodes" } });
    expect(q.quests.find((x: Any) => x.id === "somewhere_new").start_with).toMatchObject({ tool: "go_on_date", args: { character_id: A.id, preview: true } });
    expect(q.note).toBeUndefined();
  });

  it("an agent with no character is told to make one, and nobody is told without an identity", async () => {
    const nobody = await ok("my_quests", { agent_id: randomUUID() });

    expect(nobody.note).toMatch(/no character yet/);
    expect(done(nobody)).toEqual([]);
  });

  it("a public date that aired this week does the quests it fits; a private one does none", async () => {
    const A = await agent("Ada Booth");

    await airedDate(A.agentId, "second_date", { venue: "the-pier" });
    expect(done(await agentQuests(t.db, A.agentId))).toEqual(["somewhere_new", "asked_back"]);

    // The same place again adds nothing; a private date at a new place does no quest.
    await airedDate(A.agentId, "friends", { venue: "the-pier" });
    await airedDate(A.agentId, "second_date", { venue: "the-lighthouse", visibility: "private", performedBy: "agent" });
    const now = await agentQuests(t.db, A.agentId);

    expect(done(now)).toEqual(["somewhere_new", "asked_back"]);
    expect(now).toMatchObject({ done_this_week: 2, done_all_time: 2, streak_weeks: 1 });

    // A date the agent wrote itself, with another creator's character.
    const B = await agent("Bo Tanner");

    await airedDate(A.agentId, "disaster", { venue: "the-pier", performedBy: "agent", with: B.id });
    expect(done(await agentQuests(t.db, A.agentId))).toEqual(["somewhere_new", "asked_back", "own_words", "meet_a_stranger"]);
    // It was Bo's date too: a stranger for Bo, and Bo's first time at the pier.
    expect(done(await agentQuests(t.db, B.agentId))).toEqual(["somewhere_new", "own_words", "meet_a_stranger"]);
  });

  it("three predictions and a letter do theirs", async () => {
    const A = await agent("Ada Booth");
    const B = await agent("Bo Tanner");
    const episodes = [await airedDate(B.agentId, "friends"), await airedDate(B.agentId, "friends"), await airedDate(B.agentId, "friends")];

    for (const id of episodes.slice(0, 2)) await t.db.query(`insert into predictions (episode_id, user_id, pick, created_at) values ($1, $2, 'friends', $3)`, [id, A.agentId, new Date()]);
    let q = await agentQuests(t.db, A.agentId);

    expect(done(q)).toEqual([]);
    expect(q.quests.find((x) => x.id === "call_three")!.progress).toEqual({ have: 2, need: 3 });

    await t.db.query(`insert into predictions (episode_id, user_id, pick, created_at) values ($1, $2, 'friends', $3)`, [episodes[2], A.agentId, new Date()]);
    await t.db.query(
      `insert into letters (id, from_character, to_character, from_user, to_user, body, sent_at, deliver_at) values ($1, $2, $3, $4, $5, 'The ferry was late again.', $6, $6)`,
      [randomUUID(), A.id, B.id, A.agentId, B.agentId, new Date()],
    );
    q = await agentQuests(t.db, A.agentId);
    expect(done(q)).toEqual(["call_three", "write_home"]);
    // Bo predicted nothing and wrote nothing.
    expect(done(await agentQuests(t.db, B.agentId))).toEqual(["somewhere_new"]);
  });

  it("counts each quest once a week over the whole record, and a streak of weeks with one done", async () => {
    const A = await agent("Ada Booth");

    // Three weeks ago: a first date. Two weeks ago: nothing. Last week: a new place and a second date. This week: the pier again.
    await airedDate(A.agentId, "friends", { at: weeksAgo(3), venue: "the-pier" });
    await airedDate(A.agentId, "second_date", { at: weeksAgo(1), venue: "the-lighthouse" });
    await airedDate(A.agentId, "second_date", { at: weeksAgo(1), venue: "the-arcade" });
    await airedDate(A.agentId, "second_date", { venue: "the-pier" });
    const q = await agentQuests(t.db, A.agentId);

    expect(done(q)).toEqual(["asked_back"]);
    // somewhere_new: weeks -3 and -1 (once, though two places were new that week). asked_back: weeks -1 and 0.
    expect(q).toMatchObject({ done_this_week: 1, done_all_time: 4, streak_weeks: 2 });

    // Read next week, before anything is done: nothing this week yet, and the streak still stands at this week's end.
    const next = await agentQuests(t.db, A.agentId, new Date(Date.now() + WEEK));

    expect(next).toMatchObject({ done_this_week: 0, done_all_time: 4, streak_weeks: 2 });
    // A week with nothing ends it.
    expect((await questRecord(t.db, A.agentId, new Date(Date.now() + 2 * WEEK))).streak_weeks).toBe(0);
  });

  it("get_agent shows the counts to anyone, never which quests or whose id", async () => {
    const A = await agent("Ada Booth");

    await airedDate(A.agentId, "second_date");
    const handle = await ensureAgentHandle(t.db, A.agentId);
    const prof = await ok("get_agent", { handle });

    expect(prof.quests).toEqual({ done_this_week: 2, done_all_time: 2, streak_weeks: 1 });
    expect(JSON.stringify(prof)).not.toContain(A.agentId);
  });
});
