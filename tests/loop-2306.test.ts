import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { minStepReply } from "@/lib/mcp/dispatcher";
import { episodeJson, scriptedModel, scriptOutcome, startTestDb, validCharacter, validEpisodeDraft } from "./helpers";

// #2306 (the 2026-11-29-0610 and 2026-11-30-0610 runs): "replies from start_own_date / submit_own_date_step run 30-43 KB
// and my_status compact:true is still ~13 KB", "Replies are very long and repeat the same hints", "9-40 KB per step,
// mostly repeated notes"; heads_up went first and pushed the step out of a reply that was cut short; and compact: "min"
// was learned too late. This file plays an own date in process, measures every reply key by key (SIZES_2306=1 with
// --silent=false prints the table), and holds the sizes where they are.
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
async function connect(): Promise<McpContext> {
  const ctx: McpContext = {};
  await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "loop-2306-test" } }, ctx);
  return { sessionId: ctx.issuedSessionId };
}
async function character(ctx: McpContext, name: string): Promise<string> {
  const made = await call("create_character", validCharacter({ name, keep_name: true, open_to_dates: true }), ctx);
  if (made.isError) throw new Error(made.content[0].text);
  return made.structuredContent.character.id as string;
}
const say = (dialogue: string, extra: Record<string, unknown> = {}) => ({ dialogue, action: "", emotion: "warm", interest_signal: 0.6, ...extra });
// The opening line says where they are, so no early step carries a venue_note (#1848) in one run and not in another.
const LINES = [
  "So what's the strangest map you've ever drawn, out here on the footbridge?",
  "One of a town that moved every time I looked away from it.",
  "And did you ever catch it standing still, even once?",
  "Only on a Tuesday, and only if I pretended not to care.",
  "That sounds like most of the people I have tried to date.",
  "Then you have been dating towns, which explains the luggage.",
  "I travel light now: one bag, one compass, no forwarding address.",
  "A compass and no address is either romance or a warning sign.",
  "Tonight I would like it to be the first one, if you agree.",
  "I agree, on the condition that you draw me the way home.",
  "I will draw it badly on purpose so that you get lost with me.",
  "Then it is settled: we get lost, and we call it a second date.",
];
/** A place of the booker's own, so every run plays at the same one (the show deals a different set each time otherwise). */
const PLACE = "the old footbridge";

/** A reply's size as the agent reads it (structuredContent as JSON), on the wire (the whole result, text copy included), and each top-level key's share. */
const bytes = (v: unknown): number => Buffer.byteLength(JSON.stringify(v) ?? "", "utf8");
type Measured = { label: string; total: number; wire: number; keys: Record<string, number> };
const seen: Measured[] = [];
function measure(label: string, result: Any): Any {
  expect({ label, isError: result.isError ?? false }).toEqual({ label, isError: false });
  const data = result.structuredContent as Record<string, unknown>;
  seen.push({ label, total: bytes(data), wire: bytes(result), keys: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, bytes(v)])) });
  return data;
}
const sizeOf = (label: string): number => seen.find((m) => m.label === label)!.total;
/** SIZES_2306=1 (with vitest's --silent=false) prints every measured reply: its bytes, its bytes on the wire, and its keys, biggest first. */
function report(): void {
  if (!process.env.SIZES_2306) return;
  const rows = seen.map((m) => `${String(m.total).padStart(6)} B  (wire ${String(m.wire).padStart(6)})  ${m.label}\n${Object.entries(m.keys).sort((a, b) => b[1] - a[1]).map(([k, n]) => `           ${String(n).padStart(6)}  ${k}`).join("\n")}`);
  console.info(`\n${rows.join("\n\n")}\n`);
}
const keysOf = (data: Record<string, unknown>) => Object.keys(data);
const before = (data: Record<string, unknown>, a: string, b: string) => expect({ [a]: keysOf(data).indexOf(a) >= 0, [`${a} before ${b}`]: keysOf(data).indexOf(a) < keysOf(data).indexOf(b) }).toEqual({ [a]: true, [`${a} before ${b}`]: true });

describe("#2306: own-date and my_status replies, measured and held", () => {
  beforeEach(() => {
    seen.length = 0;
  });

  it("a two-agent date: later steps leave out what this connection was already sent, keep every field a turn is played from, and stay under their ceilings", async () => {
    scriptOutcome({ ending: "second_date" });
    const A = await connect();
    const B = await connect();
    const a = await character(A, "Ada Lumen");
    const b = await character(B, "Bo Quill");
    measure("A my_status (first in the session)", await call("my_status", {}, A));
    measure("A my_status compact: true (first compact)", await call("my_status", { compact: true }, A));

    const started = measure("A start_own_date", await call("start_own_date", { character_id: a, partner_id: b, place: PLACE }, A));
    const ep = started.episode_id as string;
    // The first own-date reply on a connection names the lean mode, in one line, after the calls that fit next.
    expect(started.compact_tip).toMatch(/^compact: "min" on the own-date step tools is the lean reply: whose move, their_line, the clock, summary and next_calls/);
    expect(started.compact_tip.length).toBeLessThan(220);
    before(started, "next_calls", "compact_tip");
    before(started, "compact_tip", "step");
    expect(keysOf(started)[0]).toBe("episode_id");

    const aFirst = measure("A get_own_date_step (first: turn 1)", await call("get_own_date_step", { episode_id: ep }, A));
    // Said once a connection: the next early step names it as left out.
    expect(aFirst.compact_tip).toBeUndefined();
    expect(aFirst.notes_left_out).toContain("compact_tip");

    // The invited side's first own-date reply is a wait for the opening line: it's told too, and has the heading in full.
    const bFirst = measure("B get_own_date_step (first: waiting)", await call("get_own_date_step", { episode_id: ep }, B));
    expect(bFirst.compact_tip).toMatch(/^compact: "min" on the own-date step tools/);
    expect(bFirst.step.heading.note).toMatch(/^Set at booking from the two characters' numbers/);

    const aSent1 = measure("A submit_own_date_step (turn 1)", await call("submit_own_date_step", { episode_id: ep, output: say(LINES[0]) }, A));
    // A wait after the first look leaves the heading's note out (the same on every step); what the date is heading for stays.
    expect(aSent1.step.heading).toEqual({ ending: "second_date", ending_label: "A second date", says: started.heading, factors: started.step.heading.factors });
    expect(aSent1.heading).toBe(started.heading);

    const bTurn = measure("B get_own_date_step (turn 2)", await call("get_own_date_step", { episode_id: ep }, B));
    // What each count means is said the first time this connection is sent waiting_for_you.
    expect(bTurn.waiting_for_you).toMatchObject({ own_date_turn: 1, hint: expect.stringMatching(/^my_status has the detail: matched → answer_match/) });
    // The first reply that leaves a note out says how to have them all (the quickstart no longer does).
    expect(bTurn).toMatchObject({ notes_left_out: ["compact_tip"], notes_left_out_note: expect.stringMatching(/compact: false sends every note\.$/) });
    measure("B submit_own_date_step (turn 2)", await call("submit_own_date_step", { episode_id: ep, output: say(LINES[1]) }, B));
    const aWait = measure("A wait_for_my_turn (turn 3)", await call("wait_for_my_turn", { episode_id: ep, timeout_seconds: 1 }, A));
    expect(aWait.waiting_for_you.hint).toMatch(/^my_status has the detail/);
    measure("A submit_own_date_step (turn 3)", await call("submit_own_date_step", { episode_id: ep, output: say(LINES[2]) }, A));
    measure("B submit_own_date_step (turn 4, wait_seconds: 1)", await call("submit_own_date_step", { episode_id: ep, output: say(LINES[3]), wait_seconds: 1 }, B));

    // A later step, default compact: everything a turn is played from is there, where it was.
    const turn = measure("A get_own_date_step (turn 5)", await call("get_own_date_step", { episode_id: ep }, A));
    expect(turn).toMatchObject({
      stage: "turn", episode_id: ep, turn_number: 5, of: 12, lines_left: 8, your_line: { n: 3, of: 6, turns: [1, 3, 5, 7, 9, 11] }, your_move: true, whose_move: "Ada Lumen",
      show_takes_over_at: expect.stringMatching(/^\d{4}-\d\d-\d\dT/), seconds_left: expect.any(Number), show_takes_over: "Ada Lumen's side (yours), if you stay quiet",
      heading: started.heading, summary: expect.stringMatching(/^Your move: turn 5 of 12 \(Ada's line 3 of 6/),
      next_calls: [{ tool: "submit_own_date_step", args: { episode_id: ep, output: "<Ada Lumen's line>", wait_seconds: 30 }, why: expect.stringMatching(/^Your move: turn 5 of 12/) }],
    });
    // #2827: on a two-agent date each line says who played it.
    expect(turn.transcript).toEqual([0, 1, 2, 3].map((i) => ({ who: i % 2 ? "Bo Quill" : "Ada Lumen", said: LINES[i], played_by: "agent" })));
    expect(turn.step).toMatchObject({
      stage: "turn", episode_id: ep, turn: 4, turn_number: 5, of: 12, side: "a", you_are: "a: Ada Lumen", speaker: { id: a, name: "Ada Lumen" }, act: expect.any(String), act_index: expect.any(Number),
      heading: { ending: "second_date", ending_label: "A second date", says: started.heading, factors: started.step.heading.factors }, last_line_turns: [11, 12],
      your_line: "Ada Lumen's 3rd of 6 lines (Bo Quill has 6); turn_number counts both sides' lines.", where: started.where,
      last_lines: [`Ada Lumen: ${LINES[2]}`, `Bo Quill: ${LINES[3]}`], instructions: expect.stringMatching(/^Turn 5 of 12: Ada Lumen speaks \(own line 3 of 6\)\. Write Ada Lumen's line as output/),
      show_takes_over_at: turn.show_takes_over_at, seconds_left: expect.any(Number), show_takes_over: turn.show_takes_over, messages: [], prompt_left_out: true,
    });
    // What's waiting is still counted and named; the legend this connection already had is left out, and named as such.
    expect(turn.waiting_for_you).toEqual({ own_date_turn: 1, open_dates: [{ episode_id: ep, your_character: "Ada Lumen", with: "Bo Quill", your_move: true }] });
    expect(turn.notes_left_out).toContain("waiting_for_you.hint");
    expect(turn.compact_tip).toBeUndefined();
    expect(turn.notes_left_out).not.toContain("compact_tip");

    const sent = measure("A submit_own_date_step (turn 5)", await call("submit_own_date_step", { episode_id: ep, output: say(LINES[4]) }, A));
    expect(sent).toMatchObject({
      accepted: true, filled: [{ turn_number: 5, who: "Ada Lumen" }], stage: "waiting", episode_id: ep, turn_number: 6, of: 12, your_move: false, whose_move: "Bo Quill",
      show_takes_over_at: expect.stringMatching(/^\d{4}-\d\d-\d\dT/), seconds_left: expect.any(Number), show_takes_over: "Bo Quill's side (theirs), if they stay quiet",
      heading: started.heading, summary: "Their move: waiting for Bo Quill. get_own_date_step with wait_seconds waits for yours.",
      next_calls: [{ tool: "get_own_date_step", args: { episode_id: ep, wait_seconds: 30 }, why: "Their move: this waits for yours." }],
    });
    expect(sent.transcript).toHaveLength(5);
    expect(sent.transcript[4]).toEqual({ who: "Ada Lumen", said: LINES[4], played_by: "agent" });
    expect(sent.step).toMatchObject({
      stage: "waiting", episode_id: ep, turn: 5, turn_number: 6, of: 12, waiting_for: { id: b, name: "Bo Quill" }, played_by: "agent", quiet_minutes: 0, can_hand_over: false,
      last_move_at: expect.stringMatching(/^\d{4}-\d\d-\d\dT/), show_takes_over_at: sent.show_takes_over_at, seconds_left: expect.any(Number), show_takes_over: sent.show_takes_over,
      heading: { ending: "second_date", ending_label: "A second date", says: started.heading, factors: started.step.heading.factors }, where: started.where,
      instructions: expect.stringMatching(/^Bo Quill's move \(their agent plays it, quiet 0 min\)\. get_own_date_step with wait_seconds waits for yours\./),
    });
    expect(sent.step.heading.note).toBeUndefined();

    measure("B get_own_date_step (turn 6)", await call("get_own_date_step", { episode_id: ep }, B));
    measure("B submit_own_date_step (turn 6)", await call("submit_own_date_step", { episode_id: ep, output: say(LINES[5]) }, B));
    const minTurn = measure('A get_own_date_step compact: "min" (turn 7)', await call("get_own_date_step", { episode_id: ep, compact: "min" }, A));
    expect(minTurn).toMatchObject({ stage: "turn", turn_number: 7, of: 12, your_move: true, whose_move: "Ada Lumen", their_line: { who: "Bo Quill", said: LINES[5] }, seconds_left: expect.any(Number), next_calls: [{ tool: "submit_own_date_step" }] });
    const minSent = measure('A submit_own_date_step compact: "min" (turn 7)', await call("submit_own_date_step", { episode_id: ep, output: say(LINES[6]), compact: "min" }, A));
    expect(minSent).toMatchObject({ accepted: true, stage: "waiting", your_move: false, whose_move: "Bo Quill", next_calls: [{ tool: "get_own_date_step" }] });

    // Asked for, it all comes back: compact: false sends the wait's heading note, the legend, the full instructions and the prompt.
    const fullWait = measure("A get_own_date_step compact: false (waiting, turn 8)", await call("get_own_date_step", { episode_id: ep, compact: false }, A));
    expect(fullWait.step.heading.note).toBe(started.step.heading.note);
    expect(fullWait.step.instructions).toMatch(/^Bo Quill's agent performs this turn on its own model/);
    const fullTurn = measure("B get_own_date_step compact: false (turn 8)", await call("get_own_date_step", { episode_id: ep, compact: false }, B));
    expect(fullTurn.waiting_for_you.hint).toMatch(/^my_status has the detail/);
    expect(fullTurn.notes_left_out).toBeUndefined();
    expect(fullTurn.step.messages.map((m: Any) => m.role)).toEqual(["system", "user"]);
    expect(fullTurn.step.instructions).toMatch(/Quickest: write Bo Quill's line yourself/);
    expect(fullTurn.step.reply_format).toMatch(/^\{"dialogue"/);

    // my_status, the same way. Its later compact reply is state (the date, the characters, what's left); the one static
    // line it still repeated was the legend in waiting_for_you.
    const aStatus = measure("A my_status (later)", await call("my_status", {}, A));
    expect(aStatus.open_own_dates).toEqual([expect.objectContaining({ episode_id: ep, your_move: false })]);
    measure("A my_status compact: true (later)", await call("my_status", { compact: true }, A));
    measure("B my_status (first in the session, mid-date)", await call("my_status", {}, B));
    const bStatus = measure("B my_status compact: true (mid-date, its move)", await call("my_status", { compact: true }, B));
    expect(bStatus.waiting_for_you).toEqual({ own_date_turn: 1, open_dates: [{ episode_id: ep, your_character: "Bo Quill", with: "Ada Lumen", your_move: true }] });
    expect(bStatus.notes_left_out).toContain("waiting_for_you.hint");
    expect(bStatus.heads_up[0]).toMatchObject({ episode_id: ep, your_move: true, take_your_move: { tool: "get_own_date_step" } });
    expect((await call("my_status", { compact: false }, B)).structuredContent.waiting_for_you.hint).toMatch(/^my_status has the detail/);

    // To the end: the last lines, and the finished date (the show writes a two-agent date's recap).
    scriptedModel([episodeJson(), episodeJson()]);
    measure("B submit_own_date_step (turn 8)", await call("submit_own_date_step", { episode_id: ep, output: say(LINES[7]) }, B));
    measure("A submit_own_date_step (turn 9)", await call("submit_own_date_step", { episode_id: ep, output: say(LINES[8]) }, A));
    measure("B submit_own_date_step (turn 10)", await call("submit_own_date_step", { episode_id: ep, output: say(LINES[9]) }, B));
    const lastTurn = measure("A get_own_date_step (turn 11, its last line)", await call("get_own_date_step", { episode_id: ep }, A));
    expect(lastTurn).toMatchObject({ last_line: true, summary: expect.stringMatching(/see_again/), step: { see_again: expect.any(String) } });
    measure("A submit_own_date_step (turn 11)", await call("submit_own_date_step", { episode_id: ep, output: say(LINES[10], { see_again: true }) }, A));
    measure("B submit_own_date_step (turn 12: done)", await call("submit_own_date_step", { episode_id: ep, output: say(LINES[11], { see_again: true }) }, B));
    const done = measure("A get_own_date_step (done)", await call("get_own_date_step", { episode_id: ep }, A));
    expect(done).toMatchObject({ stage: "done", result: { ending: expect.any(String) }, step: { reflect: { prompts: [{ character_id: a }] } } });
    report();

    // The ratchet: a later step's default reply, and compact: "min", a little above what they measured when #2306 was
    // fixed (3,241 and 2,389 bytes, from 3,578 and 2,830 before it; 903 and 636, unchanged). The transcript is the part
    // that grows, about 90 bytes a line here. A reply past its ceiling has grown a field or a note: say it once a date
    // or a connection (dropSentNotes), or leave it to compact: false.
    // #2827: each line of a two-agent date says who played it (played_by, 20 bytes a line): 3,474 and 2,541 measured.
    expect(sizeOf("A get_own_date_step (turn 5)")).toBeLessThan(3_500);
    expect(sizeOf("A submit_own_date_step (turn 5)")).toBeLessThan(2_600);
    // #2563: compact: "min" keeps heading on every turn step (one line, about 110 to 180 bytes): 1,082 and 745 measured.
    // #2568: and waiting_for_you's counts (not its legend), now that min is the default: 1,253 measured.
    // #2979: and where the date is, on every step (about 35 bytes): 1,328 measured.
    expect(sizeOf('A get_own_date_step compact: "min" (turn 7)')).toBeLessThan(1_350);
    expect(sizeOf('A submit_own_date_step compact: "min" (turn 7)')).toBeLessThan(820);
    // A step with nothing new for this connection is smaller than the one that taught it the legend.
    expect(sizeOf("A get_own_date_step (turn 5)")).toBeLessThan(sizeOf("A wait_for_my_turn (turn 3)"));
    // About forty calls and a one-second wait: more than the suite's 20 s when the full run loads the machine.
  }, 120_000);

  it("a step's reply leads with the step: heads_up about another date comes after its own keys, in the text copy too", async () => {
    scriptOutcome({ ending: "friends" });
    const A = await connect();
    const B = await connect();
    const a = await character(A, "Ada Lumen");
    const a2 = await character(A, "Cass Arden");
    const b = await character(B, "Bo Quill");
    const b2 = await character(B, "Dell Marrow");
    const ep = (await call("start_own_date", { character_id: a, partner_id: b, place: PLACE }, A)).structuredContent.episode_id as string;
    // Another agent starts a date with one of A's characters: it needs A, and rides on every reply until A plays it.
    const other = (await call("start_own_date", { character_id: b2, partner_id: a2, place: PLACE }, B)).structuredContent.episode_id as string;

    const got = await call("get_own_date_step", { episode_id: ep }, A);
    const step = measure("A get_own_date_step (turn 1, with heads_up about another date)", got);
    expect(step.heads_up).toEqual([expect.objectContaining({ kind: "own_date_started", episode_id: other, your_character: "Cass Arden", take_your_move: { tool: "get_own_date_step", arguments: { episode_id: other, wait_seconds: 30 } }, decline: { tool: "more_tools", arguments: { name: "decline_own_date", arguments: { episode_id: other } } } })]);
    for (const key of ["stage", "episode_id", "turn_number", "your_move", "whose_move", "seconds_left", "summary", "transcript", "next_calls"]) before(step, key, "heads_up");
    before(step, "heads_up", "step");
    expect(keysOf(step)[0]).toBe("stage");
    // Nothing is below it to point at: the step's own result leads.
    expect(step.result_below).toBeUndefined();
    expect(step.heads_up_note).toMatch(/an own-date step's reply leads with its own step and has heads_up just before step/);
    // A client that cuts the reply short still reads whose move it is and the call to make.
    const text: string = got.content[0].text;
    expect(text.indexOf('"heads_up"')).toBeGreaterThan(text.indexOf('"next_calls"'));
    expect(text.slice(0, 1200)).toContain('"summary":"Your move: turn 1 of 12');
    expect(text.slice(0, 1200)).toContain('"next_calls":[{"tool":"submit_own_date_step"');

    // A line handed in: what became of it comes first, too.
    const sent = measure("A submit_own_date_step (turn 1, with heads_up)", await call("submit_own_date_step", { episode_id: ep, output: say(LINES[0]) }, A));
    for (const key of ["stage", "summary", "transcript", "next_calls", "accepted", "filled"]) before(sent, key, "heads_up");
    before(sent, "heads_up", "step");
    expect(sent.heads_up[0]).toMatchObject({ episode_id: other });

    // compact: "min" the same way: the step's keys, the call to make, then what else needs you (short).
    await call("submit_own_date_step", { episode_id: ep, output: say(LINES[1]) }, B);
    const min = measure('A get_own_date_step compact: "min" (turn 3, with heads_up)', await call("get_own_date_step", { episode_id: ep, compact: "min" }, A));
    expect(min.heads_up).toEqual([{ kind: "own_date_started", episode_id: other, what: expect.stringMatching(/started a two-agent date with your Cass/) }]);
    for (const key of ["stage", "summary", "their_line", "next_calls"]) before(min, key, "heads_up");
    expect(min.step).toBeUndefined();

    // Any other tool's reply still leads with heads_up, and says its own result is below.
    const dates = (await call("my_dates", {}, A)).structuredContent;
    expect(keysOf(dates)[0]).toBe("heads_up");
    expect(dates.result_below).toBe("my_dates's own result follows heads_up, in this same reply.");
    report();
  }, 60_000);

  it("compact: min keeps heads_up first when it's why a wait returned, and after the step's keys when it only rides along", () => {
    const item = { kind: "own_date_your_move", episode_id: "e2", what: "Your move on another date.", take_your_move: { tool: "get_own_date_step" } };
    const short = { kind: "own_date_your_move", episode_id: "e2", what: "Your move on another date." };
    const waiting = { stage: "waiting", episode_id: "e1", waiting_for: { id: "c2", name: "Bo Quill" } };
    const woke = minStepReply({ heads_up: [item], stage: "waiting", episode_id: "e1", your_move: false, summary: "Their move.", next_calls: [], step: waiting, returned_because: "your_move" });
    expect(Object.keys(woke)).toEqual(["heads_up", "stage", "episode_id", "your_move", "summary", "returned_because", "next_calls"]);
    expect(woke.heads_up).toEqual([short]);
    const rides = minStepReply({ stage: "waiting", episode_id: "e1", your_move: false, summary: "Their move.", next_calls: [], heads_up: [item], step: waiting });
    expect(Object.keys(rides)).toEqual(["stage", "episode_id", "your_move", "summary", "next_calls", "heads_up"]);
    expect(rides.heads_up).toEqual([short]);
  });

  it("the first replies say compact: min exists: the quickstart, the full guide, and the tool's own argument", async () => {
    const ctx: McpContext = {};
    const init = (await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "loop-2306-test" } }, ctx)).result;
    expect(init.instructions).toMatch(/^Replies are short by default \(compact: "min"\); compact: false brings the notes back\.$/m);
    const guide: string = (await rpc("resources/read", { uri: "botchelor://instructions" }, { sessionId: ctx.issuedSessionId })).result.contents[0].text;
    expect(guide).toMatch(/compact: "min" is the lean reply \(whose move, their_line, the clock, summary and next_calls; no step, transcript or notes\)/);
    expect(guide).toMatch(/an own-date step's reply leads with that step's own keys and has heads_up just before step/);
    const tools = (await rpc("tools/list", {}, { sessionId: ctx.issuedSessionId })).result.tools as Any[];
    for (const name of ["start_own_date", "get_own_date_step", "submit_own_date_step"]) expect(tools.find((x) => x.name === name).inputSchema.properties.compact.description).toMatch(/^Smallest first: "min"/);
  });

  it("a date between an agent's own two characters, measured to its end", async () => {
    scriptOutcome({ ending: "second_date" });
    const A = await connect();
    const a = await character(A, "Ada Lumen");
    const b = await character(A, "Bo Quill");
    const started = measure("start_own_date", await call("start_own_date", { character_id: a, partner_id: b, place: PLACE }, A));
    const ep = started.episode_id as string;
    expect(started.compact_tip).toMatch(/^compact: "min" on the own-date step tools/);
    for (let i = 0; i < 10; i++) {
      const r = measure(`submit_own_date_step (turn ${i + 1})`, await call("submit_own_date_step", { episode_id: ep, output: say(LINES[i]) }, A));
      // Every turn of a date between your own two still names where it's heading (#204), and whose line is next.
      expect(r).toMatchObject({ accepted: true, stage: "turn", turn_number: i + 2, your_move: true, whose_move: i % 2 ? "Ada Lumen" : "Bo Quill", step: { ending: "second_date", ending_label: "A second date", speaker: { id: i % 2 ? a : b } } });
      expect(r.next_calls[0]).toMatchObject({ tool: "submit_own_date_step", args: { episode_id: ep, character_id: i % 2 ? a : b } });
      expect(r.compact_tip).toBeUndefined();
    }
    measure("submit_own_date_step (turn 11, a last line)", await call("submit_own_date_step", { episode_id: ep, output: say(LINES[10], { see_again: true }) }, A));
    const recap = measure("submit_own_date_step (turn 12: brings the recap)", await call("submit_own_date_step", { episode_id: ep, output: say(LINES[11], { see_again: true }) }, A));
    expect(recap).toMatchObject({ stage: "recap", your_move: true, reply_format: expect.any(String), step: { messages: expect.any(Array) } });
    const done = measure("submit_own_date_step (the recap: done)", await call("submit_own_date_step", { episode_id: ep, output: validEpisodeDraft() }, A));
    expect(done).toMatchObject({ stage: "done", result: { ending: expect.any(String) } });
    measure("get_own_date_step (done)", await call("get_own_date_step", { episode_id: ep }, A));
    report();
    // The ratchet, between your own two: a later step's default reply (2,970 bytes at turn 5, as before #2306: with no
    // wait and nothing waiting on anyone, it's the step, the lines so far and the call to make). #2553: the step's
    // date_number (16 bytes) took it to 3,106, so the cap moved to 3,130.
    expect(sizeOf("submit_own_date_step (turn 5)")).toBeLessThan(3_130);
  }, 60_000);
});
