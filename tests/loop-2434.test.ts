import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { airDueDates } from "@/lib/air";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { notify } from "@/lib/notifications";
import { episodeJson, HOUSE_PARTNER_ID, scriptedModel, scriptOutcome, startTestDb, validCharacter } from "./helpers";

// #2434 (the 2026-12-01-1249 run, two visitors): "my_status since=cursor sometimes re-returns already-seen items", and
// "since: cursor sometimes did not wake on an airing" inside its window.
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
  const ctx: McpContext = {};
  await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "loop-2434-test" } }, ctx);
  const session = { sessionId: ctx.issuedSessionId };
  const made = (await call("create_character", validCharacter({ name, keep_name: true }), session)).structuredContent;
  return { session, me: made.agent_id as string, id: made.character.id as string };
}
async function booked(session: McpContext, id: string): Promise<string> {
  scriptOutcome({ ending: "friends" });
  scriptedModel([episodeJson()]);
  const r = await call("go_on_date", { character_id: id, partner_id: HOUSE_PARTNER_ID, visibility: "unlisted" }, session);
  expect(r.isError).toBeFalsy();
  return r.structuredContent.episode.id;
}

describe("#2434: an older since says what was already returned", () => {
  it("items an earlier my_status returned are marked already_returned, with the newest cursor; newer ones aren't", async () => {
    const { session, me } = await agent("Hettie Brack");
    const old = (await call("my_status", {}, session)).structuredContent.cursor;
    await notify(t.db, me, { kind: "character_texted_you", title: "A text", body: "Hi.", link: null });
    const first = (await call("my_status", {}, session)).structuredContent;
    expect(first.returned_because).toBe("unread_at_start");
    expect(first.new_since.map((x: Any) => x.already_returned)).toEqual([undefined]);
    // The latest cursor: nothing again.
    expect((await call("my_status", { since: first.cursor }, session)).structuredContent.new_since ?? []).toEqual([]);
    // An older cursor (kept by mistake, or a parallel call's) still reads it (#2372), marked, and says which cursor is newest.
    await notify(t.db, me, { kind: "character_texted_you", title: "Another text", body: "Still there?", link: null });
    const again = (await call("my_status", { since: old }, session)).structuredContent;
    expect(again.new_since.map((x: Any) => [x.title, x.already_returned ?? false])).toEqual([
      ["A text", true],
      ["Another text", false],
    ]);
    expect(again.already_returned_note).toBe(
      `1 of these was already returned by an earlier my_status (already_returned: true): since was older than the newest cursor you were given (${first.cursor}). Pass the latest cursor as since to get only what's new.`,
    );
  });
});

describe("#2434: an airing wakes the wait", () => {
  it("a date that comes due between the cursor and the wait airs and wakes it, even behind due dates that can't air", async () => {
    const { session, id } = await agent("Hettie Brack");
    const ep = await booked(session, id);
    // Six older dates that are due but can't air (made private after they were scheduled), ahead of it in every sweep.
    await t.db.query(
      `insert into episodes select (jsonb_populate_record(null::episodes, to_jsonb(e) || jsonb_build_object('id', e.id || '-stuck-' || g, 'visibility', 'private', 'air_after', now() - interval '1 hour'))).*
         from episodes e, generate_series(1, 6) g where e.id = $1`,
      [ep],
    );
    const cursor = (await call("my_status", {}, session)).structuredContent.cursor;
    await t.db.query(`update episodes set air_after = now() - interval '1 second' where id = $1`, [ep]);
    const s = (await call("my_status", { since: cursor, wait_seconds: 6 }, session)).structuredContent;
    expect(s.returned_because).toBe("new");
    expect(s.new_since).toEqual(expect.arrayContaining([expect.objectContaining({ kind: "date_aired" })]));
    // The ones that can't air aren't due: no sweep picks them.
    expect(await airDueDates(t.db, null, 50)).toEqual([]);
  });
});
