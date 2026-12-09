import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { lastLineLead, sideLastTurn } from "@/lib/own-date";
import { scriptedModel, scriptOutcome, startTestDb, validCharacter } from "./helpers";

// #2803 (the 2026-12-09-0033 loop run: a move grew an own date past 12 turns, and the step had said "This is Cornelius's
// last line" on a line that wasn't the last; the see_again sent there had to be sent again on the real last line).
// The step on a side's last line as planned is worked out from the date as it stands, so when that line answers the
// other side's move, a yes makes it not the last: the step now says the lead holds only on a no, and where a yes puts the
// side's last line. And a see_again sent with a move the show's side takes in the same call is placed against the
// grown date, as #2566 did for a see_again sent with a yes.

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
  const c: McpContext = {};
  await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "loop-2803-test" } }, c);
  return { sessionId: c.issuedSessionId };
}
const line = (i: number, extra: Record<string, unknown> = {}) => ({ dialogue: `Line ${i}: tell me something true about the tide, and something false, number ${i}.`, action: "", emotion: "warm", interest_signal: 0.6, ...extra });
const turnJson = (i: number, extra: Record<string, unknown> = {}) => JSON.stringify(line(i, extra));

async function ownDate() {
  const ctx = await connect();
  const a = (await call("create_character", validCharacter({ name: "Ada Lumen", keep_name: true }), ctx)).structuredContent.character.id as string;
  const b = (await call("create_character", validCharacter({ name: "Bo Quill", keep_name: true }), ctx)).structuredContent.character.id as string;
  scriptOutcome({ ending: "friends" });
  const started = (await call("start_own_date", { character_id: a, partner_id: b }, ctx)).structuredContent;
  const id = started.episode_id as string;
  // The venue is dealt at random, and a move to where the date already is goes nowhere (lib/moves.ts): pick another place.
  const dealt = (await t.db.query<Any>(`select setup->>'venue' as venue from episodes where id = $1`, [id])).rows[0]?.venue;
  const [place, yes] = dealt === "night_market" ? ["the karaoke booth", "Yes, karaoke! Lead the way."] : ["the night market", "Yes, the night market. Lead the way."];
  return { ctx, id, started, place, yes };
}

describe("#2803: the last-line lead, when the line answers a move", () => {
  it("says the line is the last only on a no, and where a yes puts the last line", () => {
    expect(sideLastTurn("a", 12)).toBe(11);
    expect(sideLastTurn("b", 12)).toBe(12);
    expect(sideLastTurn("a", 23)).toBe(23);
    expect(sideLastTurn("b", 23)).toBe(22);
    // No move pending: as before.
    expect(lastLineLead("Ada Lumen", "Bo Quill")).toBe("This is Ada Lumen's last line: add see_again: true or false (private) to say whether Ada Lumen wants another date with Bo Quill; with theirs, it can tip the ending.");
    expect(lastLineLead("Ada Lumen", "Bo Quill", { of: 23, turn: 23 })).toBe(
      "This is Ada Lumen's last line only if Ada Lumen says no to the move. A yes (accept_move: true) runs the date to 23 turns and makes turn 23 Ada Lumen's last line: send see_again there (one sent now is kept until then). " +
        "On a no, add see_again: true or false (private) to say whether Ada Lumen wants another date with Bo Quill; with theirs, it can tip the ending.",
    );
  });

  it("on a date: the step answering a move on the side's last line says so, and a yes's next steps agree", async () => {
    const { ctx, id, started, place, yes } = await ownDate();
    let step = started.step;
    let i = 1;
    // Up to the line before side a's last (turn 10 of 12): there b suggests a move, which a answers on its last line.
    while (step.stage === "turn" && !(step.side === "b" && step.turn_number === step.of - 2)) {
      step = (await call("submit_own_date_step", { episode_id: id, output: line(i++) }, ctx)).structuredContent.step;
    }
    expect(step).toMatchObject({ stage: "turn", side: "b", turn_number: 10, of: 12 });
    const suggest = (await call("submit_own_date_step", { episode_id: id, output: line(i++, { dialogue: `Shall we take this to ${place}? I know a spot.`, move: place }), compact: false }, ctx)).structuredContent;
    expect(suggest.move_suggested.says).toMatch(/A yes makes it run 23 turns instead of 12\.$/);
    // Ada's turn 11: her last line as the date stands, but a yes runs it to 23, and turn 23 is hers then.
    const answering = suggest.step;
    expect(answering).toMatchObject({ stage: "turn", side: "a", turn_number: 11, of: 12 });
    expect(answering.answer_their_suggestion).toBeTruthy();
    expect(answering.see_again).toMatch(/^This is Ada Lumen's last line only if Ada Lumen says no to the move\. A yes \(accept_move: true\) runs the date to 23 turns and makes turn 23 Ada Lumen's last line: send see_again there/);
    expect(answering.see_again).not.toMatch(/^This is Ada Lumen's last line:/);
    expect(answering.instructions).toMatch(/^This is Ada Lumen's last line only if Ada Lumen says no to the move\./);
    expect(answering.last_line_note).toMatch(/Ada Lumen's is turn 11, its line 6 of 6 \(turn 23 of 23 if Ada Lumen says yes to the move\)\.$/);
    // The default (compact) reply leads with the same, in its summary and its step.
    const lean = (await call("get_own_date_step", { episode_id: id }, ctx)).structuredContent;
    expect(lean.summary).toMatch(/^This is Ada Lumen's last line only if Ada Lumen says no to the move\. A yes \(accept_move: true\) runs the date to 23 turns/);
    expect(lean.step.instructions).toMatch(/^This is Ada Lumen's last line only if Ada Lumen says no to the move\./);
    expect(JSON.stringify(lean.next_calls)).toContain("its last line on a no (a yes moves it later: step.see_again)");

    // She says yes, with see_again: the date runs 23, and the wish is placed against that.
    const took = (await call("submit_own_date_step", { episode_id: id, output: line(i++, { dialogue: yes, accept_move: true, see_again: true }), compact: false }, ctx)).structuredContent;
    expect(took.of).toBe(23);
    expect(took.wish_kept).toMatchObject({ last_line: false, turn_number: 11, last_turn: 23 });
    // Play on to Ada's real last line: it says so plainly, at the turn a yes was said to put it.
    step = took.step;
    while (step.stage === "turn" && !(step.side === "a" && step.see_again)) {
      // Bo's own last line (turn 22 of 23) is the only other one carrying see_again.
      if (step.see_again) expect(step).toMatchObject({ side: "b", turn_number: 22 });
      step = (await call("submit_own_date_step", { episode_id: id, output: line(i++), compact: false }, ctx)).structuredContent.step;
    }
    expect(step).toMatchObject({ stage: "turn", side: "a", turn_number: 23, of: 23 });
    expect(step.see_again).toMatch(/^This is Ada Lumen's last line: add see_again/);
  });

  it("a no keeps the line the last, as the step said", async () => {
    const { ctx, id, started, place } = await ownDate();
    let step = started.step;
    let i = 1;
    while (step.stage === "turn" && !(step.side === "b" && step.turn_number === step.of - 2)) {
      step = (await call("submit_own_date_step", { episode_id: id, output: line(i++) }, ctx)).structuredContent.step;
    }
    await call("submit_own_date_step", { episode_id: id, output: line(i++, { dialogue: `Shall we take this to ${place}? I know a spot.`, move: place }) }, ctx);
    const no = (await call("submit_own_date_step", { episode_id: id, output: line(i++, { dialogue: "No, let's stay right here, it's lovely.", accept_move: false, see_again: true }), compact: false }, ctx)).structuredContent;
    expect(no.of).toBe(12);
    expect(no.wish_kept).toMatchObject({ last_line: true });
  });
});

describe("#2803: a see_again sent with a move the show's side takes in the same call", () => {
  it("is placed against the grown date, and move_answered names the side's new last line", async () => {
    const { ctx, id, place, yes } = await ownDate();
    // The show plays Bo (b); Ada is yours. Bo's lines up to turn 10, then his yes to Ada's move on turn 12.
    scriptedModel([2, 4, 6, 8, 10].map((n) => turnJson(n)).concat(turnJson(12, { dialogue: yes, accept_move: true })));
    const handed = (await call("autoplay_own_date", { episode_id: id, side: "b" }, ctx)).structuredContent;
    expect(handed.step).toMatchObject({ stage: "turn", side: "a" });
    let step = handed.step;
    let i = 1;
    while (step.stage === "turn" && !step.see_again) {
      step = (await call("submit_own_date_step", { episode_id: id, output: line(i++), compact: false }, ctx)).structuredContent.step;
    }
    expect(step).toMatchObject({ stage: "turn", side: "a", turn_number: 11, of: 12 });
    // Ada suggests a move on her last line, with see_again; Bo (the show) says yes in the same call.
    const r = (await call("submit_own_date_step", { episode_id: id, output: line(11, { dialogue: `Shall we take this to ${place}? I know a spot.`, move: place, see_again: true }), compact: false }, ctx)).structuredContent;
    expect(r.move_answered).toMatchObject({ accepted: true, was_of: 12, of: 24, your_last_turn: 23 });
    expect(r.move_answered.says).toMatch(/runs 24 turns instead of 12 \(12 more lines\)\. Ada's last line is now turn 23: see_again counts there\.$/);
    expect(r.step).toMatchObject({ stage: "turn", side: "a", turn_number: 13, of: 24 });
    // Not "last line: it counts": turn 11 isn't Ada's last any more.
    expect(r.wish_kept).toMatchObject({ last_line: false, turn_number: 11, last_turn: 23 });
    expect(r.wish_kept.counts).toMatch(/^Kept as Ada's private wish, though turn 11 isn't Ada's last line \(that's turn 23: send see_again there\)/);
    const lean = (await call("get_own_date_step", { episode_id: id }, ctx)).structuredContent;
    expect(lean.move_answered).toMatchObject({ accepted: true, your_last_turn: 23 });
  });
});
