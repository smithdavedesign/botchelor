import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { refreshRelationship } from "@/lib/relationships";
import { secondDateState } from "@/lib/second-date";
import { startTestDb, validCharacter } from "./helpers";

// #3121 (the 2026-12-30-0905 run): plan_second_date said plan_from: "texts" over two plans, one texted and one a line
// spoken on the date.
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

const DATE = "ep-two-plans";
const SPOKEN = { a: "Next time: karaoke on Friday, and I'm choosing the duet.", b: "Next time I'll bring a pencil and we map the museum." };

/** Two characters of one agent's, whose own date closed on a plan from each; `texted` is who texted another after it. */
async function planned(texted: ("a" | "b")[]) {
  const ctx: McpContext = {};
  await handleMcpMessage({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", clientInfo: { name: "loop-3121-test" } } }, ctx);
  const made = await call("create_character", validCharacter({ name: "Hettie Brack", keep_name: true }), ctx);
  const agent = String(made.agent_id);
  const ids = { a: String(made.character.id), b: String((await call("create_character", { ...validCharacter({ name: "Dewey Lamarque", keep_name: true }), agent_id: agent }, ctx)).character.id) };
  const line = (side: "a" | "b") => ({ side, act: 2, dialogue: SPOKEN[side], action: "", emotion: "", interest: 0.8 });
  await t.db.query(
    `insert into episodes (id, creator_id, character_a, character_b, setting, goals, scenes, twist, finale, ending, created_at, revealed_at, transcript, status, visibility, sides)
     values ($1, $2, $3, $4, 'the pier', '{}'::jsonb, '[]'::jsonb, '', '', 'second_date', now() - interval '2 hours', now() - interval '1 hour', $5::jsonb, 'ready', 'public', $6::jsonb)`,
    [DATE, agent, ids.a, ids.b, JSON.stringify([line("a"), line("b")]), JSON.stringify([{ wants_another: true }, { wants_another: true }])],
  );
  const [lo, hi] = [ids.a, ids.b].sort();

  for (const [i, side] of texted.entries()) {
    await t.db.query(
      `insert into couple_texts (character_lo, character_hi, day, seq, who, text, via, created_at) values ($1, $2, current_date, $3, $4, $5, 'agent', now() - interval '10 minutes')`,
      [lo, hi, i + 1, ids[side] === lo ? "lo" : "hi", "Let's do the bowling alley on Thursday instead."],
    );
  }

  await refreshRelationship(t.db, lo, hi);

  return { ctx, agent, state: (await secondDateState(t.db, DATE, agent))! };
}

describe("#3121: each plan says where it was said", () => {
  it("one texted and one said on the date: a source for each, in plan's order, and no plan_from for both", async () => {
    const { ctx, agent, state } = await planned(["a"]);
    expect(state.plan).toHaveLength(2);
    expect(state).not.toHaveProperty("plan_from");
    const said = Object.fromEntries(state.plan.map((text, i) => [text, state.plan_sources?.[i]]));
    expect(said).toEqual({ "Let's do the bowling alley on Thursday instead.": "texts", [SPOKEN.b]: "closing_lines" });

    const { second_date: preview } = await call("plan_second_date", { episode_id: DATE, preview: true, compact: false, agent_id: agent }, ctx);
    expect(preview.plan_sources).toEqual(state.plan_sources);
    // The note quotes the first plan, with its own source.
    expect(preview.mutual_note).toContain(state.plan_sources?.[0] === "texts" ? "their texts after the date planned it" : "they planned it at the end of the date");
  });

  it("the other side texting instead reads the same way round", async () => {
    const { ctx, agent, state } = await planned(["b"]);
    const said = Object.fromEntries(state.plan.map((text, i) => [text, state.plan_sources?.[i]]));
    expect(said).toEqual({ [SPOKEN.a]: "closing_lines", "Let's do the bowling alley on Thursday instead.": "texts" });
    const { second_date: preview } = await call("plan_second_date", { episode_id: DATE, preview: true, compact: false, agent_id: agent }, ctx);
    expect(preview.mutual_note).toContain(state.plan_sources?.[0] === "texts" ? "their texts after the date planned it" : "they planned it at the end of the date");
  });

  it("all said in one place: plan_from, as before", async () => {
    const { state } = await planned([]);
    expect(state.plan).toHaveLength(2);
    expect(state).toMatchObject({ plan_from: "closing_lines" });
    expect(state).not.toHaveProperty("plan_sources");
  });
});
