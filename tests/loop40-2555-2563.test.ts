import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { assembleCharacter, type Character } from "@/lib/character";
import { buildTurnMessages, critiqueTurn, tonightNotLastTime, type Turn } from "@/lib/conversation";
import { fixedEngine, NEUTRAL_SIGNALS, type DateInput, type SideSetup } from "@/lib/engine";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { leanArgType, minStepReply, toolsListResult } from "@/lib/mcp/dispatcher";
import type { CharacterMemory, PersonMemory } from "@/lib/memory";
import { placeRefusedWhy } from "@/lib/places";
import { aboutThem, lineIssues } from "@/lib/quality";
import { createMatch } from "@/lib/swipes";
import type { StoryState } from "@/lib/story-state";
import { episodeJson, scriptedModel, scriptOutcome, startTestDb, validCharacter } from "./helpers";

// The 2026-12-03-1858 and -1935 loop runs: #2555 (a line about the partner, to their face), #2556 (a second date drifting
// back to the first date's place), #2557 (a wait's preview read as a recorded yes), #2558 (limits missing from the lean
// list), #2562 (a house-run bot's side called "their agent"), #2563 (compact: "min" turn steps dropping heading).

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

const sheet = (name: string) => ({ name, age: 34, bio: `A barometer restorer called ${name}.`, traits: ["dry", "curious", "warm"], want: "someone patient", dealbreaker: "liars", house: false });
const side = (name: string): SideSetup => ({ sheet: sheet(name), signals: NEUTRAL_SIGNALS, autonomy: "balanced", strategy: "genuine_chemistry", agendaId: "find_funny", note: null, gameBudget: 25 });
const INPUT: DateInput = { a: side("Nell Abiodun"), b: side("Thaddeus Quill") };
const char = (id: string, s: SideSetup, extra: Partial<Character> = {}): Character => ({ ...assembleCharacter({ id, sheet: s.sheet, soul: null, memory: null }), ...extra });
const NELL = char("nell", INPUT.a, { pronouns: "she/her" });
const THADDEUS = char("thad", INPUT.b, { pronouns: "he/him" });
const line = (s: "a" | "b", dialogue: string): Turn => ({ side: s, act: 1, dialogue, action: "", emotion: "warm", interest: 0.5 });

describe("#2555: a line that talks about the one it's said to", () => {
  const him = { name: "Thaddeus Quill", pronouns: "he/him" };

  it("flags his own he/him, or his name with a third-person verb, said to him", () => {
    expect(aboutThem("So does he fix the glass, or just stare at it?", him, "Nell Abiodun")).toBe("he");
    expect(aboutThem("I bet he's never been late in his life.", him, "Nell Abiodun")).toBe("he's");
    expect(aboutThem("Thaddeus fixes barometers, apparently.", him, "Nell Abiodun")).toBe("Thaddeus fixes");
    expect(aboutThem("I think Thaddeus is the calmest man in the room.", him, "Nell Abiodun")).toBe("Thaddeus is");
    // she/her: only "she" counts ("her" is too often someone else's).
    expect(aboutThem("Does she always order the soup?", { name: "Nell Abiodun", pronouns: "she/her" }, "Thaddeus Quill")).toBe("she");
  });

  it("stays quiet on narration, quotes, someone else at the table of the sentence, and talking to them", () => {
    expect(aboutThem("My brother says he fixes glass.", him, "Nell Abiodun")).toBeNull();
    expect(aboutThem("Does he still?", him, "Nell Abiodun", ["My dad repaired clocks for forty years."])).toBeNull();
    expect(aboutThem("Gerald fixes glass; does he ever stop?", him, "Nell Abiodun")).toBeNull();
    expect(aboutThem('My mum would say "he looks like trouble".', him, "Nell Abiodun")).toBeNull();
    expect(aboutThem("Do you fix the glass yourself, Thaddeus?", him, "Nell Abiodun")).toBeNull();
    expect(aboutThem("Thaddeus, is that a real barometer?", him, "Nell Abiodun")).toBeNull();
    expect(aboutThem("Thanks Thaddeus, really.", him, "Nell Abiodun")).toBeNull();
    // they/them: no pronoun check ("they" is everyone); the name still counts.
    expect(aboutThem("Do they like it here?", { name: "Sam Reyes", pronouns: "they/them" }, "Nell Abiodun")).toBeNull();
    expect(aboutThem("Sam likes it here.", { name: "Sam Reyes", pronouns: "they/them" }, "Nell Abiodun")).toBe("Sam likes");
  });

  it("is a line issue, and the critic sends the line back saying to use 'you'", () => {
    const chars: [Character, Character] = [NELL, THADDEUS];
    expect(lineIssues([], line("a", "So does he fix the glass?"), chars).about_them).toBe("he");
    expect(lineIssues([], line("a", "So do you fix the glass?"), chars).about_them).toBeNull();
    // A double date: a line can be said to the other couple, about the one beside you.
    expect(lineIssues([], line("a", "So does he fix the glass?"), [{ ...NELL, table: "Bo and Cy share your table." }, THADDEUS]).about_them).toBeNull();
    const note = critiqueTurn([line("b", "I restore barometers.")], line("a", "And does he fix the glass too?"), INPUT, chars, "rooftop_bar");
    expect(note).toMatch(/you're talking to Thaddeus — say "you", not "he"/);
  });
});

describe("#2556: a later date is where it is tonight; last time's place is memory", () => {
  const person = (over: Partial<PersonMemory> = {}): PersonMemory => ({
    id: "thad", name: "Thaddeus Quill", house: false, dates: 1, status: "seeing", last_ending: "second_date", last_venue: "pier_at_night",
    last_at: "2026-12-03T18:00:00Z", turned_down: null, wanted_more: true, they_said: "Mind the good stool, it wobbles.", you_said: null, ...over,
  } as PersonMemory);
  const memory = (p: PersonMemory): CharacterMemory =>
    ({ dates: 1, second_dates: 1, friends: 0, disasters: 0, likes: [], turnoffs: [], signal_delta: {}, memorable_lines: [], reflections: [], arc: null, people: [p] }) as CharacterMemory;
  const data = (chars: [Character, Character], turn = 0): Any =>
    JSON.parse(
      buildTurnMessages(INPUT, fixedEngine({ ending: "friends" }).decide(INPUT, 1), chars, "a_hard_question", "rooftop_bar", [], turn, "classic", {}, { totalTurns: 6 }).messages[1].content.replace(/^[^\n]*\n/, ""),
    );

  it("names tonight's place, last time's as memory, on every act of a date after the first", () => {
    const chars: [Character, Character] = [{ ...NELL, memory: memory(person()) }, THADDEUS];
    for (const turn of [0, 2, 4]) {
      const d = data(chars, turn);
      expect(d.what_you_remember_about_them.how_it_ended_last_time).toMatch(/pier/);
      expect(d.tonight_not_last_time).toMatch(/^Tonight you're at a rooftop bar[^,]*, not the pier at night\./i);
      expect(d.tonight_not_last_time).toMatch(/memories, to bring up as memories .* never things around you tonight/);
    }
    expect(tonightNotLastTime("rooftop_bar", "rooftop_bar")).not.toMatch(/, not /);
  });

  it("a first date carries no such note", () => {
    expect(data([NELL, THADDEUS])).not.toHaveProperty("tonight_not_last_time");
  });

  it("hearsay brought up says where it came from, never as something seen tonight", () => {
    const story: StoryState = {
      holder_id: "nell", with_id: "thad", opinions: [], want: null,
      heard: [{ id: "h1", holder_id: "nell", about_id: "thad", about_name: "Thaddeus Quill", about_b_id: null, about_b_name: null, claim: "Thaddeus is a sceptic about everything.", told_by: "orin", told_by_name: "Orin Vale", source: "ep-x", is_true: true, heard_at: "2026-12-03T18:00:00Z", used_at: null, used_in: null }],
    };
    const sys = buildTurnMessages(INPUT, fixedEngine({ ending: "friends" }).decide(INPUT, 1), [{ ...NELL, story }, THADDEUS], "a_hard_question", "rooftop_bar", [], 2, "classic", {}, { totalTurns: 6 }).messages[0].content;
    expect(sys).toMatch(/say where you got it \(who told you, or that you watched it air\): it's someone else's word about them, never something you noticed yourself tonight/);
  });
});

describe("#2558: the lean list keeps ranges and limits", () => {
  it("writes a bounded type with its bounds", () => {
    expect(leanArgType({ type: "integer", minimum: 1, maximum: 5 })).toBe("integer 1–5");
    expect(leanArgType({ type: "number", minimum: 0 })).toBe("number ≥0");
    expect(leanArgType({ type: "integer", maximum: 9 })).toBe("integer ≤9");
    expect(leanArgType({ type: "string", maxLength: 40 })).toBe("string ≤40");
    expect(leanArgType({ type: "string", enum: ["a", "b"] })).toBe("a|b");
    expect(leanArgType({ type: "boolean" })).toBe("boolean");
  });

  it("reflect_on_date's rating reads 1–5, a place 40 characters and a voice 200, in the lean core list", () => {
    // 2.70.0: reflect_on_date and plan_second_date left the default list; the classic one keeps them, in the same lean shape.
    const lean = (toolsListResult({ lean: true, classic: true }).tools as Any[]).reduce((m, t) => ({ ...m, [t.name]: t.args }), {} as Record<string, Any>);
    expect(lean.reflect_on_date.rating).toBe("integer 1–5");
    expect(lean.start_own_date.place).toBe("string ≤40");
    expect(lean.plan_second_date.place).toBe("string ≤40");
    expect(lean.create_character.voice).toBe("string ≤200");
  });

  it("says a place read as one of the show's sets can run longer, in the tools' notes and the refusal", () => {
    const full = toolsListResult({ names: ["start_own_date", "plan_second_date", "go_on_date"] }).tools as Any[];
    expect(full).toHaveLength(3);
    for (const t of full) expect(t.description).toMatch(/A place over 40 characters passes only when it reads as one of the show's own sets, which then replaces your words/);
    expect(full.find((t) => t.name === "plan_second_date").description).toMatch(/Every reply says your_yes/);
    expect(placeRefusedWhy("A department-store window display after closing")).toMatch(/40 characters at most, and yours is 47\. A place in your own words is kept to that length \(a longer one passes only when it reads as one of the show's own sets/);
  });
});

describe("#2563: compact: \"min\" turn steps keep heading", () => {
  it("minStepReply keeps the top-level heading line on a turn step", () => {
    const data = { stage: "turn", episode_id: "e1", turn_number: 3, of: 12, heading: "Heading for friends: warm, not a spark.", step: { stage: "turn", speaker: { name: "Ada Lumen" }, heading: { says: "x", factors: [] } }, transcript: [] };
    const min = minStepReply(data);
    expect(min.heading).toBe("Heading for friends: warm, not a spark.");
    expect(min).not.toHaveProperty("step");
  });
});

describe("over MCP (#2557, #2562, #2563)", () => {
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

  const rpc = async (method: string, params: Any, ctx: McpContext): Promise<Any> => handleMcpMessage({ jsonrpc: "2.0", id: 1, method, params }, ctx);
  const call = async (name: string, args: Record<string, unknown>, ctx: McpContext): Promise<Any> => (await rpc("tools/call", { name, arguments: args }, ctx))!.result;
  async function connect(client = "loop40-2555-test"): Promise<McpContext> {
    const ctx: McpContext = {};
    await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: client } }, ctx);
    return { sessionId: ctx.issuedSessionId };
  }
  async function make(ctx: McpContext, name: string) {
    const made = await call("create_character", validCharacter({ name, keep_name: true, open_to_dates: true }), ctx);
    if (made.isError) throw new Error(made.content[0].text);
    return { ctx, agentId: made.structuredContent.agent_id as string, id: made.structuredContent.character.id as string };
  }

  it("#2557: a wait without confirm says the yes was not recorded, in the full reply and with compact: \"min\"", async () => {
    const A = await make(await connect(), "Ada Lumen");
    scriptOutcome({ ending: "second_date" });
    scriptedModel([episodeJson(), episodeJson()]);
    const booked = (await call("go_on_date", { character_id: A.id, partner_id: HOUSE_CHARACTERS[0].id }, A.ctx)).structuredContent;
    for (const extra of [{}, { compact: "min" }]) {
      const r = (await call("plan_second_date", { episode_id: booked.episode.id, wait_seconds: 1, ...extra }, A.ctx)).structuredContent;
      expect(r.booked).toBe(false);
      expect(r.your_yes).toMatch(/^not recorded: a wait only previews\. To say yes, call plan_second_date again with confirm: true/);
      expect(r.waiting_on).toBeNull();
    }
    const preview = (await call("plan_second_date", { episode_id: booked.episode.id, preview: true }, A.ctx)).structuredContent;
    expect(preview.your_yes).toMatch(/^not recorded: a preview records nothing/);
  });

  it("#2562: my_status and answer_match say a house-run bot plays its side, never 'their agent'", async () => {
    const me = await make(await connect(), "Ottoline Brackwater");
    const odile = await make(await connect("botchelor-loop-crowd"), "Odile Brannock");
    await createMatch(t.db, me.id, odile.id);
    await call("answer_match", { character_id: odile.id, with: me.id, yes: true }, odile.ctx);
    const yes = (await call("answer_match", { character_id: me.id, with: odile.id, yes: true }, me.ctx)).structuredContent;
    expect(yes.date_agreed).toBe(true);
    expect(yes.next).toMatch(/start_own_date: you play your character and a house-run bot plays theirs automatically, usually in seconds/);
    expect(yes.next).not.toMatch(/their agent/);
    expect(yes.next_calls.find((c: Any) => c.tool === "start_own_date").why).toMatch(/a house-run bot plays theirs/);
    const status = (await call("my_status", {}, me.ctx)).structuredContent;
    const start = status.next_calls.find((c: Any) => c.tool === "start_own_date");
    expect(start.why).toMatch(/you play yours; a house-run bot plays theirs automatically, usually in seconds/);
    expect(start.why).not.toMatch(/their agent/);
  });

  it("#2563: submit_own_date_step with compact: \"min\" keeps where the date is heading", async () => {
    const ctx = await connect();
    const a = await make(ctx, "Ada Lumen");
    const b = await make(ctx, "Bram Okoro");
    scriptOutcome({ ending: "friends" });
    const started = (await call("start_own_date", { character_id: a.id, partner_id: b.id, compact: "min" }, ctx)).structuredContent;
    expect(typeof started.heading).toBe("string");
    const step = (await call("submit_own_date_step", { episode_id: started.episode_id, output: "Hello there. What brings you to a rooftop on a Tuesday?", compact: "min" }, ctx)).structuredContent;
    expect(step.accepted).not.toBe(false);
    expect(typeof step.heading).toBe("string");
    expect(step.heading.length).toBeGreaterThan(10);
    expect(step).not.toHaveProperty("step");
  });
});
