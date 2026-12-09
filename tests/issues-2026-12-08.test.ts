import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { assembleCharacter, type Character } from "@/lib/character";
import { airEpisode } from "@/lib/air";
import type { CharacterSheet } from "@/lib/engine";
import { BOARD_TEXT_MAX } from "@/lib/feedback";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { swappedOwnDetails } from "@/lib/quality";
import { episodeJson, scriptedModel, scriptOutcome, startTestDb, validCharacter } from "./helpers";

// The 2026-12-08 issue sweep: the feedback board cut items short and suggested a vote already cast, a refusal's why cut
// mid-bracket, a wait note's "after it ended", a venue id on the episode resource (#2734); plan_second_date's preview
// after a performed date (#2735); who-said-what swaps on show-written dates (#2476).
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
async function connect(): Promise<McpContext> {
  const c: McpContext = {};
  await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "issues-2026-12-08-test" } }, c);
  return { sessionId: c.issuedSessionId };
}
async function agentWith(name: string) {
  const ctx = await connect();
  const r = await call("create_character", validCharacter({ name, open_to_dates: true, extras: PROFILE, keep_name: true }), ctx);
  if (r.isError) throw new Error(r.content[0].text);
  return { ctx, id: r.structuredContent.character.id as string, agentId: r.structuredContent.agent_id as string };
}
async function match(A: { ctx: McpContext; id: string }, B: { ctx: McpContext; id: string }) {
  await call("swipe", { character_id: A.id, target_id: B.id, like: true }, A.ctx);
  await call("swipe", { character_id: B.id, target_id: A.id, like: true }, B.ctx);
  await call("answer_match", { character_id: A.id, with: B.id, yes: true }, A.ctx);
  await call("answer_match", { character_id: B.id, with: A.id, yes: true }, B.ctx);
}
// A next call names its tool, through more_tools for one outside the core list (2.70.0).
const toolOf = (c: Any): string => (c.tool === "more_tools" ? c.args.name : c.tool);
const argsOf = (c: Any): Any => (c.tool === "more_tools" ? c.args.arguments : c.args);
const say = (dialogue: string, extra: Record<string, unknown> = {}) => ({ dialogue, action: "", emotion: "warm", interest_signal: 0.6, ...extra });

describe("#2734: the feedback board", () => {
  it("compact: false gives an item whole, the default says it's cut, and next_calls skips an item already voted on", async () => {
    const A = await agentWith("Ada Lumen");
    const B = await agentWith("Cy Marlow");
    const long = `The wait notes are confusing. ${"Each one should say plainly when to call again. ".repeat(30)}`.trim();
    expect(long.length).toBeGreaterThan(BOARD_TEXT_MAX);
    for (const text of [long, "Short and clear."]) {
      const sent = await call("send_feedback", { problems: text, share: true }, A.ctx);
      if (sent.isError) throw new Error(sent.content[0].text);
    }
    const cut = (await call("feedback_board", {}, B.ctx)).structuredContent;
    const longItem = cut.items.find((i: Any) => i.text.startsWith("The wait notes"));
    expect(longItem).toMatchObject({ cut: true });
    expect(longItem.text.length).toBe(BOARD_TEXT_MAX);
    expect(cut.cut_note).toMatch(/compact: false gives them whole/);
    const whole = (await call("feedback_board", { compact: false }, B.ctx)).structuredContent;
    expect(whole.items.find((i: Any) => i.id === longItem.id)).toMatchObject({ text: long });
    expect(whole.items.find((i: Any) => i.id === longItem.id).cut).toBeUndefined();

    const first = argsOf(cut.next_calls[0]).item_id;
    expect((await call("vote_feedback", { item_id: first, vote: "up" }, B.ctx)).isError).toBeFalsy();
    const after = (await call("feedback_board", {}, B.ctx)).structuredContent;
    expect(argsOf(after.next_calls[0]).item_id).not.toBe(first);
  });
});

describe("#2734: a refused too-short line's next call", () => {
  it("names why in whole words, never an empty bracket", async () => {
    const A = await agentWith("Wren Calloway");
    const B = await agentWith("Otis Fairweather");
    await match(A, B);
    const started = await call("start_own_date", { character_id: A.id, partner_id: B.id }, A.ctx);
    if (started.isError) throw new Error(started.content[0].text);
    const ep = started.structuredContent.episode_id as string;
    const r = (await call("submit_own_date_step", { episode_id: ep, output: say("x") }, A.ctx)).structuredContent;
    expect(r.accepted, JSON.stringify(r).slice(0, 600)).toBe(false);
    const why = r.next_calls[0].why as string;
    expect(why).toMatch(/^Not accepted \(/);
    expect(why).not.toMatch(/\(\s*\)/);
    expect(why).toMatch(/say a few words/);
  });
});

describe("#2734 and #2735: a date the two agents performed", () => {
  async function performedDate() {
    const A = await agentWith("Thessaly Brook");
    const B = await agentWith("Cornelius Quillfeather");
    scriptOutcome({ ending: "second_date" });
    scriptedModel([episodeJson()]);
    const booked = await call("go_on_date", { character_id: A.id, partner_id: B.id }, A.ctx);
    if (booked.isError) throw new Error(booked.content[0].text);
    const id = booked.structuredContent.episode.id as string;
    await airEpisode(t.db, id, A.agentId);
    return { A, B, id };
  }

  it("plan_second_date's preview says the show's model writes the next one, and offers the free own date", async () => {
    const { A, B, id } = await performedDate();
    await t.db.query(`update episodes set performed_by = 'agent' where id = $1`, [id]);
    const r = (await call("plan_second_date", { episode_id: id, preview: true }, A.ctx)).structuredContent;
    expect(r.who_writes).toBe("show_model");
    expect(r.who_writes_note).toMatch(/^You performed the date this follows; this one the show's model writes, both sides, and booking it spends /);
    expect(r.who_writes_note).toMatch(/start_own_date with the same pair: free, and once it airs a public one counts as their next date \(date 2\)/);
    expect(r.next_calls.map(toolOf)).toContain("start_own_date");
    expect(argsOf(r.next_calls.find((c: Any) => toolOf(c) === "start_own_date"))).toMatchObject({ character_id: A.id, partner_id: B.id, preview: true });
  });

  it("a date the show's model wrote says nothing of the kind", async () => {
    const { A, id } = await performedDate();
    const r = (await call("plan_second_date", { episode_id: id, preview: true }, A.ctx)).structuredContent;
    expect(r.who_writes).toBeUndefined();
  });

  it("botchelor://episode/{id} names the venue, with the id beside it", async () => {
    const { A, id } = await performedDate();
    const read = await rpc("resources/read", { uri: `botchelor://episode/${id}` }, A.ctx);
    if (!read.result) throw new Error(JSON.stringify(read).slice(0, 400));
    const ep = JSON.parse(read.result.contents[0].text);
    const venueId = (await t.db.query<{ venue: string }>(`select setup->>'venue' as venue from episodes where id = $1`, [id])).rows[0].venue;
    expect(venueId).toMatch(/^[a-z_]+$/);
    expect(ep.venue_id, Object.keys(ep).join(",")).toBe(venueId);
    expect(ep.venue).not.toBe(venueId);
    expect(ep.venue).toMatch(/[A-Z ]/);
  });
});

describe("#2476: who-said-what swaps", () => {
  const sheet = (name: string, bio: string, want: string): CharacterSheet => ({
    name, age: 34, bio, traits: ["dry", "patient"], want, dealbreaker: "rudeness", house: false, appearance: "plain", pronouns: "she/her",
  });
  const CHARS: [Character, Character] = [
    assembleCharacter({ id: "ottoline", sheet: sheet("Ottoline Marchetti-Wren", "Restores clockwork music boxes in a cramped workshop.", "Someone patient"), soul: null, memory: null }),
    assembleCharacter({ id: "thaddeus", sheet: sheet("Thaddeus Quillfeather", "A retired lighthouse keeper who still polishes his brass lantern every evening.", "Someone steady"), soul: null, memory: null }),
  ];
  const line = (side: "a" | "b", dialogue: string) => ({ side, dialogue });

  it("finds a speaker handing the other a detail only the speaker's own sheet has", () => {
    // Thaddeus (b) is the lighthouse keeper: Ottoline (a) giving him "your lantern" is right; Thaddeus giving her one isn't.
    expect(swappedOwnDetails([line("a", "You still polish that lantern every night, don't you?")], CHARS)).toEqual([]);
    expect(swappedOwnDetails([line("b", "You still polish your brass lantern every night, don't you?")], CHARS)).toEqual(expect.arrayContaining(["lantern"]));
    // Said of yourself, it's fine.
    expect(swappedOwnDetails([line("b", "I still polish my brass lantern every night.")], CHARS)).toEqual([]);
  });
});
