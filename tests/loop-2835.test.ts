import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { assembleCharacter, type Character } from "@/lib/character";
import { buildTurnMessages, KEEP_SHEET_FACTS } from "@/lib/conversation";
import { fixedEngine, NEUTRAL_SIGNALS, type DateInput, type SideSetup } from "@/lib/engine";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { buildMessages } from "@/lib/showrunner";
import { episodeJson, HOUSE_PARTNER_ID, scriptedModel, scriptOutcome, startTestDb, validCharacter } from "./helpers";

// #2835 (the 2026-12-09-0631 run): a visitor's Odalys, a weather balloon launcher, was played on a show-model date as a
// hardware-counter worker with a brother and a workshop. Her job reached the writers (in "you.details.occupation", and the
// narrator's character_a.details), but nothing said to keep it: the actor's brief was "a sketch of who you are, not a
// script. Grow from it." Both writers now say to keep the sheet's facts as given (what to keep, never a list of what to
// avoid, #1854), and the actor reads its job and home once more at the top of its data. How far a line may add to the
// sheet stays #2619's open question.

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const JOB = "Weather balloon launcher";

describe("#2835: the date writers keep the sheet's job and home", () => {
  const sheet = (name: string) => ({ name, age: 34, bio: `${name} sends weather balloons up from a field by the river.`, traits: ["dry", "curious", "warm"], want: "someone patient", dealbreaker: "liars", house: false });
  const side = (name: string): SideSetup => ({ sheet: sheet(name), signals: NEUTRAL_SIGNALS, autonomy: "balanced", strategy: "genuine_chemistry", agendaId: "find_funny", note: null, gameBudget: 25 });
  const INPUT: DateInput = { a: side("Odalys Wren"), b: side("Dex Harlow") };
  const chars = [
    assembleCharacter({ id: "c0", sheet: INPUT.a.sheet, soul: null, memory: null, extras: { occupation: JOB, hometown: "Fenmouth" } }),
    assembleCharacter({ id: "c1", sheet: INPUT.b.sheet, soul: null, memory: null }),
  ] as [Character, Character];
  const outcome = fixedEngine({ ending: "friends" }).decide(INPUT, 1);

  it("each line's prompt says to keep them, and carries them at the top of its data", () => {
    expect(KEEP_SHEET_FACTS).toMatch(/^Your sheet's facts stay exactly as given: your job/);
    const { messages } = buildTurnMessages(INPUT, outcome, chars, "a_hard_question", "rooftop_bar", [], 0, "classic", {}, { totalTurns: 12 });
    expect(messages[0].content).toContain(KEEP_SHEET_FACTS);
    const data = JSON.parse(messages.at(-1)!.content.replace(/^[^{]*/, ""));
    expect(data.keep_as_given).toEqual({ job: JOB, from: "Fenmouth" });
    expect(data.you.details).toMatchObject({ occupation: JOB, hometown: "Fenmouth" });
    // A side with no job or home on its sheet gets no such block.
    const plain = [assembleCharacter({ id: "c0", sheet: INPUT.a.sheet, soul: null, memory: null }), chars[1]] as [Character, Character];
    const b = buildTurnMessages(INPUT, outcome, plain, "a_hard_question", "rooftop_bar", [], 0, "classic", {}, { totalTurns: 12 }).messages;
    expect(JSON.parse(b.at(-1)!.content.replace(/^[^{]*/, "")).keep_as_given).toBeUndefined();
    // Facts to keep, never a list of lines or words to avoid (#1854).
    expect(messages[0].content).not.toMatch(/hardware|brother|workshop/i);
  });

  it("the narrator is told the same, and has the job in the sheet it reads", () => {
    const [system, user] = buildMessages(INPUT, outcome, chars, "a_hard_question", "rooftop_bar");
    expect(system.content).toContain("Keep each character's own facts as their sheet gives them: their job");
    expect(JSON.parse(user.content.replace(/^[^{]*/, "")).character_a.details.occupation).toBe(JOB);
  });
});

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

const rpc = async (method: string, params: Record<string, unknown>, ctx: McpContext = {}): Promise<Any> => handleMcpMessage({ jsonrpc: "2.0", id: 1, method, params }, ctx);
const call = async (name: string, args: Record<string, unknown>, ctx: McpContext): Promise<Any> => (await rpc("tools/call", { name, arguments: args }, ctx)).result;

describe("#2835 on the show: a go_on_date's writer gets the job an agent's character was made with", () => {
  it("create_character with extras.occupation, go_on_date with the house cast: the writer's prompt has the job and the rule", async () => {
    const c: McpContext = {};
    await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "loop-2835-test" } }, c);
    const ctx = { sessionId: c.issuedSessionId };
    const made = await call("create_character", validCharacter({ name: "Odalys Wren", keep_name: true, extras: { occupation: JOB, hobbies: ["Cloud spotting"] } }), ctx);
    expect(made.isError).toBeFalsy();
    scriptOutcome({ ending: "friends" });
    const model = scriptedModel([episodeJson(), episodeJson()]);
    const r = await call("go_on_date", { character_id: made.structuredContent.character.id, partner_id: HOUSE_PARTNER_ID }, ctx);
    expect(r.isError).toBeFalsy();
    expect(model.calls.length).toBeGreaterThan(0);
    const prompt = model.calls[0].map((m) => m.content).join("\n");
    expect(prompt).toContain(JOB);
    expect(prompt).toMatch(/Keep each character's own facts as their sheet gives them|Your sheet's facts stay exactly as given/);
  });
});
