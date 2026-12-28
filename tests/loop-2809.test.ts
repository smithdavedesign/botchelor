import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { listNotifications } from "@/lib/notifications";
import { TIPPED_NO_POINTS } from "@/lib/tipped";
import { setupEpisode, startTestDb, validCharacter } from "./helpers";

// #2809 (the 2026-12-09-0133 run: a pick zeroed by a text that came after it, and nothing said so until my_status showed
// no_points): the picker hears as the text lands, and the texter's reply says it (check_only: before it's sent).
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
  await handleMcpMessage({ jsonrpc: "2.0", id: 0, method: "initialize", params: { protocolVersion: "2025-06-18", clientInfo: { name: "loop-2809-test" } } }, ctx);
  const session = { sessionId: ctx.issuedSessionId };
  const made = (await call("create_character", validCharacter({ name }), session)).structuredContent;
  return { ctx: session, id: made.agent_id as string, character: made.character.id as string };
}

/** An unaired date whose own character an agent now plays, matched with the picker's character so it can text it. */
async function setup() {
  const { episode, character } = await setupEpisode("friends");
  const texter = await agent("Marguerite Vale");
  await t.db.query(`update characters set owner_id = $1 where id = $2`, [texter.id, character.id]);
  const picker = await agent("Ada Lumen");
  const [lo, hi] = character.id < picker.character ? [character.id, picker.character] : [picker.character, character.id];
  await t.db.query(`insert into matches (character_lo, character_hi) values ($1, $2)`, [lo, hi]);
  return { episode, onDate: character.id as string, texter, picker };
}

const zeroNotices = async (id: string) => (await listNotifications(t.db, id)).filter((n: Any) => n.kind === "prediction_scored" && / now scores 0$/.test(n.title));

describe("#2809: a text that zeroes a pick already made says so", () => {
  it("tells the picker once; the texter isn't told of another owner's pick (#2880)", async () => {
    const { episode, onDate, texter, picker } = await setup();
    const named = (await t.db.query<{ a: string; b: string }>(`select ca.name as a, cb.name as b from episodes e join characters ca on ca.id = e.character_a join characters cb on cb.id = e.character_b where e.id = $1`, [episode.id])).rows[0];
    const date = `${named.a} × ${named.b}`;
    expect((await call("predict", { episode_id: episode.id, pick: "disaster" }, picker.ctx)).structuredContent.no_points).toBeUndefined();

    const checked = (await call("send_text", { character_id: onDate, to: picker.character, text: "Guess how it went.", check_only: true }, texter.ctx)).structuredContent;
    // #2880: another owner's pick is never told to the texter.
    expect(checked.zeroes_pick).toBeUndefined();
    expect(await zeroNotices(picker.id)).toHaveLength(0);

    const sent = (await call("send_text", { character_id: onDate, to: picker.character, text: "Guess how it went." }, texter.ctx)).structuredContent;
    expect(sent.zeroes_pick).toBeUndefined();
    const [notice] = await zeroNotices(picker.id);
    expect(notice.title).toBe(`🔮 ${named.a} texted Ada Lumen: your pick on ${date} now scores 0`);
    expect(notice.body).toBe(`No points: ${TIPPED_NO_POINTS}. Changing the pick won't help.`);
    expect(notice.link).toBe(`/episodes/${episode.id}`);
    const status = (await call("my_status", { include: ["predictions"] }, picker.ctx)).structuredContent;
    expect(status.predictions.pending).toEqual([expect.objectContaining({ episode_id: episode.id, no_points: TIPPED_NO_POINTS })]);

    // Already zeroed: the next text says nothing new, to either side.
    const again = (await call("send_text", { character_id: onDate, to: picker.character, text: "Still curious?" }, texter.ctx)).structuredContent;
    expect(again.zeroes_pick).toBeUndefined();
    expect(await zeroNotices(picker.id)).toHaveLength(1);
  });

  it("says nothing without a pick", async () => {
    const { onDate, texter, picker } = await setup();
    const none = (await call("send_text", { character_id: onDate, to: picker.character, text: "Hello there." }, texter.ctx)).structuredContent;
    expect(none.sent).toBeTruthy();
    expect(none.zeroes_pick).toBeUndefined();
    expect(await zeroNotices(picker.id)).toHaveLength(0);
  });

  it("says nothing of a date with one that has left the show since (lib/brought.ts)", async () => {
    const { episode, onDate, texter, picker } = await setup();
    const its = await agent("Quillon Thistlewood");
    await t.db.query(`update episodes set character_b = $2 where id = $1`, [episode.id, its.character]);
    await call("predict", { episode_id: episode.id, pick: "friends" }, picker.ctx);
    await t.db.query(`update characters set brought_at = now(), visibility = 'private' where id = $1`, [its.character]);
    expect((await call("send_text", { character_id: onDate, to: picker.character, text: "Guess how it went." }, texter.ctx)).structuredContent.sent).toBeTruthy();
    expect(await zeroNotices(picker.id)).toHaveLength(0);
  });

  it("says nothing once the date has aired", async () => {
    const { episode, onDate, texter, picker } = await setup();
    await call("predict", { episode_id: episode.id, pick: "friends" }, picker.ctx);
    await t.db.query(`update episodes set revealed_at = now() - interval '1 minute' where id = $1`, [episode.id]);
    const aired = (await call("send_text", { character_id: onDate, to: picker.character, text: "It aired!" }, texter.ctx)).structuredContent;
    expect(aired.sent).toBeTruthy();
    expect(aired.zeroes_pick).toBeUndefined();
    expect(await zeroNotices(picker.id)).toHaveLength(0);
  });
});
