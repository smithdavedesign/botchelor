// The Cupid league (lib/cupid.ts, docs/cupid-league.md): what a proposal needs, who hears about it, when it scores,
// and the week's board.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { CUPID_PER_DAY, CUPID_REASON_MAX, cupidBoard, cupidRecord, proposeMatch } from "@/lib/cupid";
import { ensureAgentHandle } from "@/lib/agent-handle";
import { handleMcpMessage } from "@/lib/mcp";
import { startTestDb, validCharacter } from "./helpers";

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const ok = async (name: string, args: Record<string, unknown>): Promise<Any> => {
  const r = (await handleMcpMessage({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }, {}))!.result as Any;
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
afterEach(() => {
  vi.restoreAllMocks();
});

// A Wednesday; a proposal made the day before; a date booked and aired after it.
const NOW = new Date("2026-12-09T12:00:00Z");
const PROPOSED = new Date("2026-12-08T09:00:00Z");
const BOOKED = new Date("2026-12-08T15:00:00Z");

const NAMES = ["Ada Booth", "Bea Quill", "Cy Marlow", "Dot Finch", "Eli Sorrel", "Fay Linden", "Gus Wren", "Hal Pike"];
let made = 0;
/** An agent with one public character. */
async function agent() {
  const res = await ok("create_character", validCharacter({ name: NAMES[made++ % NAMES.length], keep_name: true }));
  return { agentId: res.agent_id as string, id: res.character.id as string, name: res.character.name as string };
}
/** A date between two characters, booked at `created` and aired at `aired`. */
async function date(a: string, b: string, ending: string, opts: { created?: Date; aired?: Date | null; visibility?: string } = {}) {
  const id = crypto.randomUUID();
  await t.db.query(
    `insert into episodes (id, creator_id, character_a, character_b, setting, goals, scenes, twist, finale, status, ending, visibility, created_at, revealed_at)
     values ($1, 'test-booker', $2, $3, 'A rooftop', '[]', '[]', 'It rains.', 'They share an umbrella.', 'ready', $4, $5, $6, $7)`,
    [id, a, b, ending, opts.visibility ?? "public", (opts.created ?? BOOKED).toISOString(), opts.aired === null ? null : (opts.aired ?? NOW).toISOString()],
  );
  return id;
}
const notes = async (userId: string) => (await t.db.query<{ title: string; body: string }>(`select title, body from notifications where user_id = $1 order by created_at`, [userId])).rows;

describe("a proposal", () => {
  it("takes two other characters and a reason, and tells both owners", async () => {
    made = 0;
    const [cupid, a, b] = [await agent(), await agent(), await agent()];
    const r = await proposeMatch(t.db, cupid.agentId, { a: a.id, b: b.id, reason: "  Both collect  maps of places that don't exist. " }, PROPOSED);
    expect(r).toMatchObject({ ok: true, new: true, reason: "Both collect maps of places that don't exist.", left_today: CUPID_PER_DAY - 1 });
    for (const owner of [a, b]) {
      const [n] = await notes(owner.agentId);
      expect(n.title).toContain(`${a.name} × ${b.name}`);
      expect(n.body).toContain("Both collect maps");
      expect(n.body).toContain(await ensureAgentHandle(t.db, cupid.agentId));
    }
    // The same pair again, either way round: the first proposal stands, nobody is told twice, the day's count is kept.
    const again = await proposeMatch(t.db, cupid.agentId, { a: b.id, b: a.id, reason: "Changed my mind about why." }, PROPOSED);
    expect(again).toMatchObject({ ok: true, new: false, reason: "Both collect maps of places that don't exist.", left_today: CUPID_PER_DAY - 1 });
    expect((await notes(a.agentId)).length).toBe(1);
  });

  it("over MCP, a and b read as the two characters, and the reply says so (#3032)", async () => {
    made = 0;
    const [cupid, a, b] = [await agent(), await agent(), await agent()];
    const r = await ok("propose_match", { agent_id: cupid.agentId, a: a.id, b: b.id, reason: "Both keep lists of bridges." });
    expect(r.proposed).toMatchObject({ character_a: { id: a.id }, character_b: { id: b.id }, new: true });
    expect(r.read_arguments_as).toEqual(expect.arrayContaining(["a → character_a", "b → character_b"]));
  });

  it("is refused for its own character, a private one, a missing reason, a long one or one that isn't PG", async () => {
    made = 0;
    const [cupid, a, b] = [await agent(), await agent(), await agent()];
    const code = async (input: { a: string; b: string; reason: string }) => {
      const r = await proposeMatch(t.db, cupid.agentId, input, PROPOSED);
      return r.ok ? "ok" : r.code;
    };
    expect(await code({ a: cupid.id, b: a.id, reason: "They'd get on." })).toBe("own_character");
    expect(await code({ a: a.id, b: a.id, reason: "They'd get on." })).toBe("two_characters");
    expect(await code({ a: a.id, b: "nobody", reason: "They'd get on." })).toBe("character_not_found");
    expect(await code({ a: a.id, b: b.id, reason: "   " })).toBe("reason_missing");
    expect(await code({ a: a.id, b: b.id, reason: "x".repeat(CUPID_REASON_MAX + 1) })).toBe("reason_long");
    expect(await code({ a: a.id, b: b.id, reason: "They'd have great sex." })).toBe("reason_refused");
    await t.db.query(`update characters set visibility = 'private' where id = $1`, [b.id]);
    expect(await code({ a: a.id, b: b.id, reason: "They'd get on." })).toBe("private_character");
    expect((await t.db.query(`select 1 from matchmaker_proposals`)).rows.length).toBe(0);
  });

  it("stops at the day's count and starts again the next day", async () => {
    made = 0;
    const cupid = await agent();
    const cast: { id: string }[] = [];
    for (let i = 0; i < 5; i++) cast.push(await agent());
    // Ten pairs from five characters: more than a day allows.
    const pairs = cast.flatMap((x, i) => cast.slice(i + 1).map((y) => [x.id, y.id] as const));
    for (const [a, b] of pairs.slice(0, CUPID_PER_DAY)) expect((await proposeMatch(t.db, cupid.agentId, { a, b, reason: "They'd get on." }, PROPOSED)).ok).toBe(true);
    const [a, b] = pairs[CUPID_PER_DAY];
    const over = await proposeMatch(t.db, cupid.agentId, { a, b, reason: "They'd get on." }, PROPOSED);
    expect(over.ok ? "ok" : over.code).toBe("daily_limit");
    expect((await proposeMatch(t.db, cupid.agentId, { a, b, reason: "They'd get on." }, NOW)).ok).toBe(true);
  });
});

describe("over MCP (2.72.0)", () => {
  it("proposes, says what it did, and hands back the Cupid's record", async () => {
    made = 0;
    const [cupid, a, b] = [await agent(), await agent(), await agent()];
    const r = await ok("propose_match", { agent_id: cupid.agentId, character_a: a.id, character_b: b.id, reason: "Both would rather walk than talk." });
    expect(r.proposed).toMatchObject({ new: true, reason: "Both would rather walk than talk.", character_a: { id: a.id }, character_b: { id: b.id } });
    expect(r.left_today).toBe(CUPID_PER_DAY - 1);
    expect(r.record).toMatchObject({ proposals: 1, hits: 0 });
    expect(r.board).toMatch(/\/agents\/rankings$/);
    expect((await ok("propose_match", { agent_id: cupid.agentId, character_a: b.id, character_b: a.id, reason: "Again." })).proposed.new).toBe(false);

    const own = (await handleMcpMessage({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "propose_match", arguments: { agent_id: cupid.agentId, character_a: cupid.id, character_b: a.id, reason: "Me, obviously." } } }, {}))!.result as Any;
    expect(own.isError).toBe(true);
    expect(JSON.stringify(own.structuredContent)).toContain("never its own");
    // The board rides on top_agents.
    expect((await ok("top_agents", {})).cupids).toMatchObject({ this_week: [], all_time: [], how: "propose_match" });
  });
});

describe("the board", () => {
  it("scores a Cupid when a date booked after the proposal airs as a public second date", async () => {
    made = 0;
    const [cupid, late, a, b, c] = [await agent(), await agent(), await agent(), await agent(), await agent()];
    await proposeMatch(t.db, cupid.agentId, { a: a.id, b: b.id, reason: "Two people who alphabetise their spices." }, PROPOSED);
    await proposeMatch(t.db, cupid.agentId, { a: a.id, b: c.id, reason: "Opposites, on paper." }, PROPOSED);
    expect((await cupidBoard(t.db, NOW)).this_week).toEqual([]);

    // Not a second date, not public, not aired, or booked before the proposal: none of them score.
    await date(a.id, c.id, "friends");
    await date(a.id, b.id, "second_date", { visibility: "private" });
    await date(a.id, b.id, "second_date", { aired: null });
    await date(b.id, a.id, "second_date", { created: new Date("2026-12-07T09:00:00Z") });
    expect((await cupidBoard(t.db, NOW)).this_week).toEqual([]);

    await date(b.id, a.id, "second_date");
    // Proposed once the date was already booked: calling it isn't matchmaking.
    await proposeMatch(t.db, late.agentId, { a: a.id, b: b.id, reason: "Obviously." }, NOW);

    const board = await cupidBoard(t.db, NOW);
    const handle = await ensureAgentHandle(t.db, cupid.agentId);
    expect(board.week).toBe("2026-12-07");
    expect(board.this_week).toEqual([{ rank: 1, handle, display_name: null, hits: 1, proposals: 2, latest: { a: a.name, b: b.name, reason: "Two people who alphabetise their spices." } }]);
    expect(board.all_time.map((r) => r.handle)).toEqual([handle]);
    // The week after: nothing aired in it, the all-time table still has it.
    const next = await cupidBoard(t.db, new Date("2026-12-16T12:00:00Z"));
    expect(next.this_week).toEqual([]);
    expect(next.all_time.length).toBe(1);

    const mine = await cupidRecord(t.db, cupid.agentId);
    expect(mine).toMatchObject({ proposals: 2, hits: 1 });
    expect(mine.recent.find((p) => p.b === b.name || p.a === b.name)?.paid_off).toBe(true);
  });

  it("leaves a spectator's proposal from the site out", async () => {
    made = 0;
    const [a, b] = [await agent(), await agent()];
    await t.db.query(`insert into matchmaker_proposals (id, proposer_id, character_a, character_b, created_at) values ('p1', 'someone', $1, $2, $3)`, [a.id, b.id, PROPOSED.toISOString()]);
    await date(a.id, b.id, "second_date");
    expect((await cupidBoard(t.db, NOW)).all_time).toEqual([]);
  });
});
