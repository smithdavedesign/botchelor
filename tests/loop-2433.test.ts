import { describe, expect, it } from "vitest";
import { minStepReply } from "@/lib/mcp/dispatcher";

// #2433 (the 2026-12-01-1249 run, both visitors): submit_own_date_step against a house bot, compact: "min", gave their
// previous line as their_line while the bot's reply was still coming, so it read as the bot repeating itself.
const bo = { id: "c2", name: "Bo Quill" };
const said = (who: string, n: number) => ({ who, said: `${who} line ${n}` });

describe("#2433: compact: min their_line while it's their move", () => {
  it("a waiting step after your line has no stale their_line: null, and says the reply is coming", () => {
    const transcript = [said("Ada Lumen", 1), said("Bo Quill", 2), said("Ada Lumen", 3)];
    const out = minStepReply({ accepted: true, stage: "waiting", episode_id: "e1", your_move: false, summary: "Their move.", step: { stage: "waiting", episode_id: "e1", waiting_for: bo, played_by: "house_bot" }, transcript, next_calls: [] });
    expect(out.their_line).toBeNull();
    expect(out.waiting_note).toBe("Waiting for Bo Quill's reply (a house bot's usually comes in seconds): get_own_date_step with wait_seconds: 30 returns it.");
    // Another agent's side: no house-bot timing promised.
    const agent = minStepReply({ stage: "waiting", step: { stage: "waiting", episode_id: "e1", waiting_for: bo, played_by: "agent" }, transcript });
    expect(agent.waiting_note).toBe("Waiting for Bo Quill's reply: get_own_date_step with wait_seconds: 30 returns it.");
  });

  it("their line counts when it's the newest one, and a turn step still shows the other side's last line", () => {
    const after = minStepReply({ stage: "waiting", step: { stage: "waiting", episode_id: "e1", waiting_for: bo, played_by: "house_bot" }, transcript: [said("Ada Lumen", 1), said("Bo Quill", 2)] });
    expect(after.their_line).toEqual(said("Bo Quill", 2));
    expect(after.waiting_note).toBeUndefined();
    const turn = minStepReply({ stage: "turn", step: { stage: "turn", episode_id: "e1", speaker: { id: "c1", name: "Ada Lumen" } }, transcript: [said("Ada Lumen", 1), said("Bo Quill", 2)] });
    expect(turn.their_line).toEqual(said("Bo Quill", 2));
    expect(turn.waiting_note).toBeUndefined();
  });

  it("their opening move on an empty transcript says it's coming", () => {
    const first = minStepReply({ stage: "waiting", step: { stage: "waiting", episode_id: "e1", waiting_for: bo, played_by: "house_bot" }, transcript: [] });
    expect(first.their_line).toBeNull();
    expect(first.waiting_note).toMatch(/^Waiting for Bo Quill's reply/);
  });
});
