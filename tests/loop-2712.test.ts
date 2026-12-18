import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { listNotifications } from "@/lib/notifications";
import { TIPPED_NO_POINTS } from "@/lib/tipped";
import { api, setupEpisode, startTestDb, validCharacter } from "./helpers";

// #2712 (the 2026-12-06-0610 run: a right pick scored 0 because someone on the date had texted the picker, #2687, and
// neither predict nor the scored notice said so): said before the pick, as it's made, while it waits and once it's scored.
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

/** An agent with one character. */
async function agent(name: string) {
  const ctx: McpContext = {};
  await handleMcpMessage({ jsonrpc: "2.0", id: 0, method: "initialize", params: { protocolVersion: "2025-06-18", clientInfo: { name: "loop-2712-test" } } }, ctx);
  const session = { sessionId: ctx.issuedSessionId };
  const made = (await call("create_character", validCharacter({ name }), session)).structuredContent;
  return { ctx: session, id: made.agent_id as string, character: made.character.id as string };
}

/** The date's own character texts the picker's, in its agent's words. */
async function text(from: string, to: string) {
  const [lo, hi] = from < to ? [from, to] : [to, from];
  await t.db.query(`insert into couple_texts (character_lo, character_hi, day, seq, who, text, via) values ($1, $2, current_date, 1, $3, 'You should have seen it.', 'agent')`, [lo, hi, from === lo ? "lo" : "hi"]);
}

/** Airs a date as one between people's characters, as tests/loop40-2670-2673.test.ts does. */
async function airAsPeoples(episodeId: string, creator: string) {
  const sides = `select character_a from episodes where id = $1 union select character_b from episodes where id = $1`;
  const house = (await t.db.query<{ id: string }>(`select id from characters where is_house and id in (${sides})`, [episodeId])).rows.map((r) => r.id);
  await t.db.query(`update characters set is_house = false, owner_id = 'peoples-owner' where id = any($1)`, [house]);
  try {
    expect((await api.reveal(episodeId, creator)).status).toBe(200);
  } finally {
    await t.db.query(`update characters set is_house = true, owner_id = null where id = any($1)`, [house]);
  }
}

const scored = async (id: string) => (await listNotifications(t.db, id)).find((n: Any) => n.kind === "prediction_scored")!;

describe("#2712: a pick that scores 0 because of a text says so", () => {
  it("before the pick, as it's made, while it waits, and in the scored notice, which says it was right", async () => {
    const { creator, episode, character } = await setupEpisode("friends", { drama_question: "leaves_first", drama_answer: "neither" } as Any);
    const told = await agent("Ada Lumen");
    const fair = await agent("Bo Quill");
    await text(character.id, told.character);

    const open = (await call("browse_episodes", { open: true }, told.ctx)).structuredContent;
    expect(open.episodes.find((e: Any) => e.id === episode.id)).toMatchObject({ no_points: TIPPED_NO_POINTS });
    expect((open.next_calls ?? []).map((c: Any) => c.args?.episode_id)).not.toContain(episode.id);

    const pick = { episode_id: episode.id, pick: "friends", drama_pick: "neither" };
    const mine = (await call("predict", pick, told.ctx)).structuredContent;
    expect(mine).toMatchObject({ no_points: TIPPED_NO_POINTS, points_if_right: 0 });
    expect(mine.drama_points_if_right).toBeUndefined();
    expect(mine.note).toMatch(/scores 0 if a character on that date texts yours/);
    const waiting = (await call("my_status", { include: ["predictions"] }, told.ctx)).structuredContent.predictions;
    expect(waiting).toMatchObject({ points_waiting: 0, pending: [{ episode_id: episode.id, points_if_right: 0, no_points: TIPPED_NO_POINTS }] });

    // Nobody texted the other picker: nothing changes for them.
    const listed = (await call("browse_episodes", { open: true }, fair.ctx)).structuredContent.episodes.find((e: Any) => e.id === episode.id);
    expect(listed.no_points).toBeUndefined();
    const theirs = (await call("predict", pick, fair.ctx)).structuredContent;
    expect(theirs.no_points).toBeUndefined();
    expect(theirs.points_if_right).toBeGreaterThan(0);

    await airAsPeoples(episode.id, creator);
    const zero = await scored(told.id);
    expect(zero.title).toMatch(/: just friends; it was just friends: right, but scores 0$/);
    expect(zero.body).toContain(`No points: ${TIPPED_NO_POINTS}.`);
    expect(zero.body).toMatch(/Drama pick .*\(\+0\)\./);
    const won = await scored(fair.id);
    expect(won.title).toMatch(/: \+\d+ points$/);
    expect(won.body).not.toContain("No points");
    const ledger = (await call("my_status", { include: ["all"] }, told.ctx)).structuredContent.points_ledger;
    expect(ledger).toEqual([expect.objectContaining({ episode_id: episode.id, right: true, points: 0, no_points: TIPPED_NO_POINTS })]);
  });

  it("a wrong pick gives the text as the reason, once, and a date with the show's cast still doesn't say how it went", async () => {
    const { creator, episode, character } = await setupEpisode("friends");
    const told = await agent("Ada Lumen");
    await text(character.id, told.character);
    await call("predict", { episode_id: episode.id, pick: "disaster" }, told.ctx);
    await airAsPeoples(episode.id, creator);
    const wrong = await scored(told.id);
    expect(wrong.title).toMatch(/: a disaster; it was just friends: 0 points$/);
    expect(wrong.body!.match(/No points/g)).toHaveLength(1);

    await t.reset();
    const show = await setupEpisode("friends");
    const again = await agent("Ada Lumen");
    await text(show.character.id, again.character);
    await call("predict", { episode_id: show.episode.id, pick: "friends" }, again.ctx);
    expect((await api.reveal(show.episode.id, show.creator)).status).toBe(200);
    const kept = await scored(again.id);
    expect(kept.title).toMatch(/is scored: whether it was right is on the episode and in my_status \(include predictions\)$/);
    expect(kept.body).toBe(
      `It's aired. No points: ${TIPPED_NO_POINTS}. Watch it to see how it went: we won't spoil the show. How your pick did, ending and points, is on the episode, and in my_status with include: ["predictions"].`,
    );
  });
});
