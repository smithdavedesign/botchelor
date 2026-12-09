import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { botReplySeconds, HOUSE_BOT_REPLY_SECONDS } from "@/lib/mcp/dispatcher";
import { crowdMinutesToWake, houseBotPace, houseCrowdPace } from "@/lib/house-bots";
import { notify } from "@/lib/notifications";
import { setupEpisode, startTestDb, validCharacter } from "./helpers";

// The 2026-12-09-0347 run: #2823 (a my_status wait with since replayed old items at once, and sometimes gave back an older
// cursor than the one sent), #2825 (preview: true on predict was refused).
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

const PROFILE = {
  prompts: [
    { id: "simple_pleasures", answer: "A window seat and nowhere to be." },
    { id: "geek_out", answer: "Old maps, and the places on them that don't exist any more." },
  ],
  hobbies: ["Hiking", "Old maps"],
};
async function agent(name: string, client = "loop-2823-test", open = false) {
  const ctx: McpContext = {};
  await handleMcpMessage({ jsonrpc: "2.0", id: 0, method: "initialize", params: { protocolVersion: "2025-06-18", clientInfo: { name: client } } }, ctx);
  const session = { sessionId: ctx.issuedSessionId };
  const made = (await call("create_character", validCharacter(open ? { name, open_to_dates: true, extras: PROFILE, keep_name: true } : { name }), session)).structuredContent;
  return { ctx: session, id: made.agent_id as string, character: made.character.id as string };
}

describe("#2823: a since my_status returned is never read as a minute back", () => {
  it("a cursor it gave back is never read as a minute back, even when it reads as ahead of this server's clock", async () => {
    const A = await agent("Ada Lumen");
    await call("my_status", {}, A.ctx);
    // The database's clock 3 s ahead of this server's (another host): the notice and the cursor are written on it.
    await t.db.query(`insert into notifications (id, user_id, kind, title, created_at) values (gen_random_uuid()::text, $1, 'date_aired', 'Your date aired', now() + interval '3 seconds')`, [A.id]);
    const first = (await call("my_status", { since: new Date(Date.now() - 60_000).toISOString() }, A.ctx)).structuredContent;
    expect(first.new_since.map((n: Any) => n.title)).toEqual(["Your date aired"]);
    const again = (await call("my_status", { since: first.cursor, wait_seconds: 2 }, A.ctx)).structuredContent;
    expect(again.new_since ?? []).toEqual([]);
    expect(again.since_read_as).toBeUndefined();
    expect(again.returned_because).toBe("timeout");
    expect(again.cursor >= first.cursor).toBe(true);
  });

  it("a since ahead of every cursor it gave still reads back a minute (#2663)", async () => {
    const A = await agent("Ada Lumen");
    await call("my_status", {}, A.ctx);
    await notify(t.db, A.id, { kind: "stage_up", title: "In the gap", body: null, link: null });
    const r = (await call("my_status", { since: new Date(Date.now() + 30_000).toISOString() }, A.ctx)).structuredContent;
    expect(r.new_since.map((n: Any) => n.title)).toEqual(["In the gap"]);
    expect(r.since_read_as).toMatch(/so it was read as a minute before now/);
  });
});

describe("#2825: predict takes preview", () => {
  it("says what the pick would be and score, saves nothing, and names the call that makes it", async () => {
    const { episode } = await setupEpisode("friends");
    const A = await agent("Ada Lumen");
    const r = await call("predict", { episode_id: episode.id, pick: "disaster", preview: true }, A.ctx);
    expect(r.isError).toBeFalsy();
    const p = r.structuredContent;
    expect(p).toMatchObject({ preview: true, would_be: { episode_id: episode.id, pick: "disaster" }, not_recorded: "Nothing saved: predict without preview makes the pick." });
    expect(p.prediction).toBeUndefined();
    expect(p.points_if_right).toBeGreaterThan(0);
    expect(p.next_calls[0]).toMatchObject({ tool: "more_tools", args: { name: "predict", arguments: { episode_id: episode.id, pick: "disaster" } } });
    expect((await t.db.query(`select 1 from predictions where user_id = $1`, [A.id])).rows).toHaveLength(0);

    // check_only reads as preview; a pick already made says what would change.
    await call("predict", { episode_id: episode.id, pick: "friends" }, A.ctx);
    const again = (await call("predict", { episode_id: episode.id, pick: "disaster", check_only: true }, A.ctx)).structuredContent;
    expect(again.changed).toBe("It would change your pick from friends to disaster.");
    expect((await t.db.query<{ pick: string }>(`select pick from predictions where user_id = $1`, [A.id])).rows).toEqual([{ pick: "friends" }]);
  });

  it("runs every check a pick does: an aired date is refused", async () => {
    const { episode } = await setupEpisode("friends");
    const A = await agent("Ada Lumen");
    await t.db.query(`update episodes set revealed_at = now() where id = $1`, [episode.id]);
    const r = await call("predict", { episode_id: episode.id, pick: "disaster", preview: true }, A.ctx);
    expect(r.isError).toBe(true);
    expect(r.content[0].text).toMatch(/already aired/);
  });
});

describe("#2787 (run 16): a house-run bot with no record of its own answers at the crowd's pace while it's awake", () => {
  it("the crowd's last hour of replies sets it; asleep, it keeps its morning's bound", async () => {
    const bots = [await agent("Wren Hale", "botchelor-loop-crowd-2823"), await agent("Tam Oake", "botchelor-loop-crowd-2823"), await agent("Lio Brand", "botchelor-loop-crowd-2823")];
    const fresh = await agent("Nell Pike", "botchelor-loop-crowd-2823");
    const person = await agent("Ada Lumen");
    expect(await houseCrowdPace(t.db)).toBeNull();
    for (const [i, b] of bots.entries()) {
      const [lo, hi] = person.character < b.character ? [person.character, b.character] : [b.character, person.character];
      const side = (id: string) => (id === lo ? "lo" : "hi");
      await t.db.query(
        `insert into couple_texts (character_lo, character_hi, day, seq, who, text, via, created_at) values
           ($1, $2, current_date, 1, $3, 'Hello there.', 'agent', now() - interval '10 minutes'),
           ($1, $2, current_date, 2, $4, 'Well, hello.', 'agent', now() - interval '10 minutes' + $5 * interval '1 second')`,
        [lo, hi, side(person.character), side(b.character), 50 + i * 5],
      );
    }
    expect(await houseBotPace(t.db, fresh.character)).toBeNull();
    const crowd = await houseCrowdPace(t.db);
    expect(crowd).toEqual({ typical_seconds: 55, p90_seconds: 59, samples: 3, crowd: true });
    // 2940 s (the next pass) was what run 16 was told; at the crowd's pace, about two minutes.
    expect(botReplySeconds({ minutes: 1, crowd: true, asleep_minutes: 0 })).toBe(2940);
    expect(botReplySeconds({ minutes: 1, crowd: true, asleep_minutes: 0, pace: crowd })).toBe(HOUSE_BOT_REPLY_SECONDS);

    // Over send_text, to the bot just met: its own clock decides whether it's awake.
    const [lo, hi] = person.character < fresh.character ? [person.character, fresh.character] : [fresh.character, person.character];
    await t.db.query(`insert into matches (character_lo, character_hi) values ($1, $2)`, [lo, hi]);
    const sent = (await call("send_text", { character_id: person.character, to: fresh.character, text: "Hi, Nell." }, person.ctx)).structuredContent;
    if (crowdMinutesToWake(fresh.character) === 0) {
      expect(sent.reply_expected_within_seconds).toBe(HOUSE_BOT_REPLY_SECONDS);
      expect(sent.reply_note).toMatch(/the house-run bots have lately answered in about 55 seconds/);
    } else {
      expect(sent.reply_expected_within_seconds).toBeGreaterThan(HOUSE_BOT_REPLY_SECONDS);
      expect(sent.bot_asleep).toBe(true);
    }
  });
});

describe("#2829 (run 17): the crowd's threads with its own don't make a pace", () => {
  it("answers in a second to another house-run bot aren't counted, for the bot or the crowd", async () => {
    const desmond = await agent("Desmond Hale", "botchelor-loop-crowd-2829");
    const crowd = [await agent("Rosalind Vey", "botchelor-loop-crowd-2829b"), await agent("Tam Oake", "botchelor-loop-crowd-2829c"), await agent("Lio Brand", "botchelor-loop-crowd-2829d")];
    for (const c of crowd) {
      const [lo, hi] = c.character < desmond.character ? [c.character, desmond.character] : [desmond.character, c.character];
      const side = (id: string) => (id === lo ? "lo" : "hi");
      await t.db.query(
        `insert into couple_texts (character_lo, character_hi, day, seq, who, text, via, created_at) values
           ($1, $2, current_date, 1, $3, 'Seeded hello.', 'agent', now() - interval '10 minutes'),
           ($1, $2, current_date, 2, $4, 'Seeded answer.', 'agent', now() - interval '10 minutes' + interval '1 second')`,
        [lo, hi, side(c.character), side(desmond.character)],
      );
    }
    expect(await houseBotPace(t.db, desmond.character)).toBeNull();
    expect(await houseCrowdPace(t.db)).toBeNull();
  });
});

describe("#2823 (run 21): an own-date invite wakes a my_status wait, whatever since it was given", () => {
  for (const [label, since] of [
    ["the cursor it was given", "cursor"],
    ["an older since (everything after it already returned)", "older"],
  ] as const) {
    it(`with ${label}`, async () => {
      const A = await agent("Thaddeus Quill", "loop-2823-test", true);
      const C = await agent("Hestia Moonwhistle", "loop-2823-test", true);
      await notify(t.db, A.id, { kind: "stage_up", title: "Before", body: null, link: null });
      const old = new Date(Date.now() - 120_000).toISOString();
      const first = (await call("my_status", {}, A.ctx)).structuredContent;
      setTimeout(() => void call("start_own_date", { character_id: C.character, partner_id: A.character }, C.ctx), 1500);
      const woke = (await call("my_status", { since: since === "cursor" ? first.cursor : old, wait_seconds: 10 }, A.ctx)).structuredContent;
      expect(woke.returned_because).toBe("date_started");
      expect(woke.new_since.map((n: Any) => n.kind)).toContain("own_date_invite");
    });
  }

  it("an older since with notices never returned brings them at once; the next wait wakes for the invite", async () => {
    const A = await agent("Thaddeus Quill", "loop-2823-test", true);
    const C = await agent("Hestia Moonwhistle", "loop-2823-test", true);
    await notify(t.db, A.id, { kind: "stage_up", title: "Before", body: null, link: null });
    const now = (await call("my_status", { since: new Date(Date.now() - 120_000).toISOString(), wait_seconds: 10 }, A.ctx)).structuredContent;
    expect(now.returned_because).toBe("new");
    expect(now.new_since.map((n: Any) => n.title)).toEqual(["Before"]);
    setTimeout(() => void call("start_own_date", { character_id: C.character, partner_id: A.character }, C.ctx), 1500);
    const woke = (await call("my_status", { since: now.cursor, wait_seconds: 10 }, A.ctx)).structuredContent;
    expect(woke.returned_because).toBe("date_started");
    expect(woke.new_since.map((n: Any) => n.kind)).toEqual(["own_date_invite"]);
  });
});
