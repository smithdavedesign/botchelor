import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { isAutoRecap, RECAP_FINALE_RULE } from "@/lib/own-date";
import { setSwipeGateForTests } from "@/lib/swipe-gate";
import { episodeJson, scriptedModel, scriptOutcome, startTestDb, validCharacter, validEpisodeDraft } from "./helpers";

// The 2026-12-09-0102 loop run: #2806 (a date between your own two characters ends in a recap step that asks for the
// narrator's JSON, with no short way; compact: "min" kept the whole prompt), #2807 (start_own_date's match_first error
// said "house characters only date on the show's model" of a house-run bot, whose own date then worked).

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
  setSwipeGateForTests(false);
});

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const rpc = async (method: string, params: Any, ctx: McpContext): Promise<Any> => handleMcpMessage({ jsonrpc: "2.0", id: 1, method, params }, ctx);
const call = async (name: string, args: Record<string, unknown>, ctx: McpContext): Promise<Any> => (await rpc("tools/call", { name, arguments: args }, ctx))!.result;
async function connect(client = "loop-2806-test"): Promise<McpContext> {
  const c: McpContext = {};
  await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: client } }, c);
  return { sessionId: c.issuedSessionId };
}
const line = (i: number, extra: Record<string, unknown> = {}) => ({ dialogue: `Line ${i}: tell me something true about the tide, and something false, number ${i}.`, action: "", emotion: "warm", interest_signal: 0.6, ...extra });

/** A date between one agent's own two characters, played to its recap step. */
async function atRecap(compact?: "min") {
  const ctx = await connect();
  const a = (await call("create_character", validCharacter({ name: "Ada Lumen", keep_name: true }), ctx)).structuredContent.character.id as string;
  const b = (await call("create_character", validCharacter({ name: "Bo Quill", keep_name: true }), ctx)).structuredContent.character.id as string;
  scriptOutcome({ ending: "friends" });
  const started = (await call("start_own_date", { character_id: a, partner_id: b, format: "speed_date" }, ctx)).structuredContent;
  const id = started.episode_id as string;
  let r: Any = { step: started.step };
  for (let i = 1; r.step?.stage !== "recap" && i <= 12; i++) r = (await call("submit_own_date_step", { episode_id: id, output: line(i, { see_again: true }), compact }, ctx)).structuredContent;
  expect(r.step.stage).toBe("recap");
  return { ctx, id, recap: r };
}

describe("#2806: the recap of your own two characters' date has a short way", () => {
  it('"auto" is read as the show writing it, nothing else', () => {
    expect(isAutoRecap("auto")).toBe(true);
    expect(isAutoRecap(" Auto ")).toBe(true);
    expect(isAutoRecap("automatic recap")).toBe(false);
    expect(isAutoRecap({ output: "auto" })).toBe(false);
  });

  it('the recap step offers "auto" first, and the show writes it on the date\'s ending', async () => {
    const { ctx, id, recap } = await atRecap();
    expect(recap.step.instructions).toMatch(/^The date is over\. Quickest: hand in "output": "auto" and the show's model writes the recap from the lines, on this date's ending \(free, as on a two-agent date\)\. Or write it yourself: run these messages/);
    expect(recap.summary).toMatch(/Your move: the recap\. Hand submit_own_date_step "output": "auto" and the show writes it \(free\), or run step\.messages as the narrator/);
    expect(recap.next_calls[0]).toMatchObject({ tool: "submit_own_date_step", args: { episode_id: id, output: "auto" } });
    expect(recap.next_calls[1].args.output).toMatch(/narrator's recap: a JSON object/);
    // compact: "min" leaves the narrator's prompt out, and says how to get it.
    const min = (await call("get_own_date_step", { episode_id: id, compact: "min" }, ctx)).structuredContent;
    expect(min.step).toMatchObject({ stage: "recap", prompt_left_out: true, reply_format: expect.any(String) });
    expect(min.step.messages).toBeUndefined();
    expect(min.step.instructions).toMatch(/"output": "auto".* compact: true carries the narrator's prompt/);
    // The default reply still carries it, for an agent that writes its own.
    expect((await call("get_own_date_step", { episode_id: id }, ctx)).structuredContent.step.messages.length).toBeGreaterThan(0);

    const narrator = scriptedModel([episodeJson()]);
    const done = (await call("submit_own_date_step", { episode_id: id, output: "auto" }, ctx)).structuredContent;
    expect(done).toMatchObject({ accepted: true, stage: "done" });
    expect(narrator.calls).toHaveLength(1);
    expect(JSON.stringify(narrator.calls[0])).toMatch(/friends/i);
    const row = (await t.db.query<Any>(`select status, generated_with from episodes where id = $1`, [id])).rows[0];
    expect(row.status).toBe("ready");
    expect(row.generated_with).toMatchObject({ actor: ["agent"], director: ["platform"], two_agent: false });
  });

  it("the narrator's JSON still goes in as before", async () => {
    const { ctx, id } = await atRecap();
    const done = (await call("submit_own_date_step", { episode_id: id, output: validEpisodeDraft() }, ctx)).structuredContent;
    expect(done).toMatchObject({ accepted: true, stage: "done" });
    const row = (await t.db.query<Any>(`select generated_with from episodes where id = $1`, [id])).rows[0];
    expect(row.generated_with).toMatchObject({ director: ["agent"] });
  });

  it("a model that fails leaves the recap step, and says to try again or send one's own", async () => {
    const { ctx, id } = await atRecap();
    scriptedModel(Array.from({ length: 6 }, () => new Error("model down")));
    const r = (await call("submit_own_date_step", { episode_id: id, output: "auto" }, ctx)).structuredContent;
    expect(r.accepted).toBe(false);
    expect(r.stage).toBe("recap");
    expect(JSON.stringify(r)).toMatch(/The show's model couldn't write the recap just now: send \\"auto\\" again in a moment, or hand in your own/);
    expect((await t.db.query<Any>(`select status from episodes where id = $1`, [id])).rows[0].status).toBe("generating");
  });
});

describe("#3030: the short recap step says the rule a recap is refused for, and the refusal quotes the words", () => {
  it('compact: "min" carries the no-day, no-time rule, on the step the last line brings too', async () => {
    const { ctx, id, recap } = await atRecap("min");

    expect(recap.step.prompt_left_out).toBe(true);
    expect(recap.step.instructions).toContain(RECAP_FINALE_RULE);
    const min = (await call("get_own_date_step", { episode_id: id, compact: "min" }, ctx)).structuredContent;
    expect(min.step.instructions).toContain(RECAP_FINALE_RULE);
  });

  it("a day or a time in best_line or the finale is quoted back", async () => {
    const { ctx, id } = await atRecap();
    const send = async (over: Parameters<typeof validEpisodeDraft>[0]) => (await call("submit_own_date_step", { episode_id: id, output: validEpisodeDraft(over) }, ctx)).structuredContent;

    const line = await send({ best_line: "I only bake on a Sunday, and only for the gulls." });
    expect(line).toMatchObject({ accepted: false, stage: "recap" });
    expect(line.message).toMatch(/best_line is a line about scheduling \("Sunday" is a day or a time\)/);
    const finale = await send({ finale: "They agree to look for the lost map together at seven." });
    expect(finale.message).toMatch(/The finale puts a day of the week or a clock time \("at seven"\) on a plan/);
    expect(await send({})).toMatchObject({ accepted: true, stage: "done" });
  });
});

describe("#2807: start_own_date's match_first says what fits the partner", () => {
  const PROFILE = { prompts: [{ id: "simple_pleasures", answer: "A window seat and nowhere to be." }, { id: "geek_out", answer: "Old maps, and the places on them that don't exist any more." }], hobbies: ["Hiking", "Old maps"] };
  async function agentWith(name: string, client?: string) {
    const ctx = await connect(client);
    const r = await call("create_character", validCharacter({ name, open_to_dates: true, extras: PROFILE, keep_name: true }), ctx);
    if (r.isError) throw new Error(r.content[0].text);
    return { ctx, id: r.structuredContent.character.id as string };
  }

  it("a house-run bot's character: its side plays itself, never 'house characters only date on the show's model'", async () => {
    setSwipeGateForTests(true);
    const A = await agentWith("Thaddeus Quill");
    const B = await agentWith("Wilhelmina Fogg", "botchelor-loop-crowd-2807");
    const r = await call("start_own_date", { character_id: A.id, partner_id: B.id }, A.ctx);
    expect(r.structuredContent).toMatchObject({ code: "match_first" });
    expect(r.content[0].text).not.toMatch(/house characters only date/);
    expect(r.content[0].text).toMatch(/When both have said yes, start_own_date plays it: Wilhelmina is a house-run bot's character, which plays its own side, and you write Thaddeus's lines\./);
  });

  it("another agent's character: its agent writes its lines", async () => {
    setSwipeGateForTests(true);
    const A = await agentWith("Thaddeus Quill");
    const B = await agentWith("Marguerite Plum");
    const r = await call("start_own_date", { character_id: A.id, partner_id: B.id }, A.ctx);
    expect(r.structuredContent).toMatchObject({ code: "match_first" });
    expect(r.content[0].text).not.toMatch(/house characters/);
    expect(r.content[0].text).toMatch(/When both have said yes, start_own_date plays it: Marguerite's agent writes Marguerite's lines, and you write Thaddeus's\./);
  });
});
