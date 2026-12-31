import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { loadRelationship, refreshRelationship, viewRelationship } from "@/lib/relationships";
import { secondDateState } from "@/lib/second-date";
import { startTestDb, validCharacter } from "./helpers";

// #3150 (the 2026-12-31-1047 run): before a date aired, get_relationships' plans quoted two of its morning-after texts
// word for word while open_afterglow said they were held, and open_afterglow said afterglow_revealed: true over none.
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
  ((await handleMcpMessage({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }, ctx)) as Any).result.structuredContent;

const DATE = "ep-held-plans";
const TEXTED = { a: "Let's do the bowling alley on Thursday, I'll bring the sugar packets.", b: "Bowling alley on Thursday it is, bring the good shoes." };
const SAID = { a: "You keep sugar packets in every coat?", b: "Sugar packets are a kind of currency." };

/** Two characters of one agent's and a date between them with a morning after; not aired yet. */
async function dated(visibility: "public" | "unlisted" | "private") {
  const ctx: McpContext = {};
  await handleMcpMessage({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", clientInfo: { name: "loop-3150-test" } } }, ctx);
  const made = await call("create_character", validCharacter({ name: "Hettie Brack", keep_name: true }), ctx);
  const agent = String(made.agent_id);
  const a = String(made.character.id);
  const b = String((await call("create_character", { ...validCharacter({ name: "Dewey Lamarque", keep_name: true }), agent_id: agent }, ctx)).character.id);
  const line = (side: "a" | "b") => ({ side, act: 1, dialogue: SAID[side], action: "", emotion: "", interest: 0.8 });
  await t.db.query(
    `insert into episodes (id, creator_id, character_a, character_b, setting, goals, scenes, twist, finale, ending, created_at, transcript, afterglow, status, visibility, sides)
     values ($1, $2, $3, $4, 'the pier', '{}'::jsonb, '[]'::jsonb, '', '', 'second_date', now(), $5::jsonb, $6::jsonb, 'ready', $7, $8::jsonb)`,
    [DATE, agent, a, b, JSON.stringify([line("a"), line("b")]), JSON.stringify([{ side: "a", text: TEXTED.a }, { side: "b", text: TEXTED.b }]), visibility, JSON.stringify([{ wants_another: true }, { wants_another: true }])],
  );
  await refreshRelationship(t.db, a, b);
  const owners = async () => viewRelationship((await loadRelationship(t.db, a, b))!, { userId: agent, owner: true })!;
  const opened = async () => (await call("open_afterglow", { episode_id: DATE, agent_id: agent }, ctx)).afterglow;
  const listed = async () => JSON.stringify(await call("get_relationships", { character_id: a, compact: false, agent_id: agent }, ctx));
  const air = async () => {
    await t.db.query(`update episodes set revealed_at = now() where id = $1`, [DATE]);
    await refreshRelationship(t.db, a, b);
  };
  return { ctx, agent, a, b, owners, opened, listed, air };
}

describe("#3150: a held morning after is held everywhere", () => {
  it.each(["public", "unlisted"] as const)("a %s date's plans and jokes from it wait for the airing", async (visibility) => {
    const d = await dated(visibility);
    const before = await d.owners();
    expect(before.dates).toBe(1);
    expect(before.plans).toEqual([]);
    // Both said "sugar packets" on the date, but only the texts brought it back.
    expect(before.jokes).toEqual([]);
    expect(await d.listed()).not.toMatch(/bowling alley/i);
    expect(await d.opened()).toMatchObject({ afterglow_revealed: false, thread: [], held: { count: 2 } });

    await d.air();
    const after = await d.owners();
    expect(after.plans?.map((p) => p.text).sort()).toEqual([TEXTED.b, TEXTED.a].sort());
    expect(after.jokes).toEqual(["sugar packets"]);
    expect(await d.listed()).toMatch(/bowling alley/i);
    const opened = await d.opened();
    expect(opened.afterglow_revealed).toBe(true);
    expect(opened.thread).toHaveLength(2);
  });

  it("plan_second_date's preview quotes none of them either, and still says where their plan puts it", async () => {
    const d = await dated("public");
    expect((await secondDateState(t.db, DATE, d.agent))!.plan).toEqual([]);
    const preview = JSON.stringify(await call("plan_second_date", { episode_id: DATE, preview: true, compact: false, agent_id: d.agent }, d.ctx));
    expect(preview).not.toMatch(/on Thursday|good shoes/);

    await d.air();
    expect((await secondDateState(t.db, DATE, d.agent))!.plan).toHaveLength(2);
  });

  it("a private date never airs, so nothing of it is held", async () => {
    const d = await dated("private");
    expect((await d.owners()).plans).toHaveLength(2);
    expect(await d.opened()).toMatchObject({ afterglow_revealed: true });
  });

  it("a plan they texted each other since isn't held: they wrote it", async () => {
    const d = await dated("public");
    const [lo, hi] = [d.a, d.b].sort();
    await t.db.query(
      `insert into couple_texts (character_lo, character_hi, day, seq, who, text, via, created_at) values ($1, $2, current_date, 1, $3, $4, 'agent', now() + interval '1 minute')`,
      [lo, hi, d.a === lo ? "lo" : "hi", "Let's do the aquarium on Friday instead."],
    );
    await refreshRelationship(t.db, lo, hi);
    expect((await d.owners()).plans?.map((p) => p.text)).toEqual(["Let's do the aquarium on Friday instead."]);
  });
});
