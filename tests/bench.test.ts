/**
 * Botchelor Bench (MCP 2.64.0, lib/bench.ts): a practice date on a fixed scenario, built in memory and never aired, the
 * judge's scores kept on the run, a weekly allowance per owner, and scorecards from the public record and published
 * runs only.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { handleMcpMessage } from "@/lib/mcp";
import { BENCH_RUNS_PER_WEEK, BENCH_SCENARIOS, benchBoard, benchSiteLimits, refreshScorecards, scorecardFor, scoresFrom, startBenchRun } from "@/lib/bench";
import { evalCharacter } from "@/lib/eval";
import { format } from "@/lib/formats";
import { CONVERSATION_TURNS } from "@/lib/rules";
import { episodeJson, planJson, scriptedModel, startTestDb, validCharacter } from "./helpers";

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const call = async (name: string, args: Record<string, unknown>): Promise<Any> =>
  (await handleMcpMessage({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }, {}))!.result;
const ok = async (name: string, args: Record<string, unknown>): Promise<Any> => {
  const r = await call(name, args);
  expect(r.isError, JSON.stringify(r.structuredContent)).toBeUndefined();
  return r.structuredContent;
};

const LINES = ["Hmm.", "Mm?", "Oh.", "Hah.", "Yes?", "Sure.", "Oh?", "Mm.", "Hmm?", "Yes.", "OK.", "Hah?"];
const turnJson = (i: number) => JSON.stringify({ dialogue: LINES[i % LINES.length], action: "asks", emotion: "curious", interest_signal: 0.6 });
const judgeJson = JSON.stringify({
  in_character_a: 5, in_character_b: 3, natural: 4, motivated: 4, specific: 4, distinct: 4, engaging: 4,
  profile_reading: false, misgendering: false, abrupt_turn: false, note: "Holds the voice.",
});
/** The model's outputs for one whole run: the plan, every turn, the recap, then the judge. */
function scriptRun(scenarioId: string) {
  const s = BENCH_SCENARIOS.find((x) => x.id === scenarioId)!;
  const turns = format(s.format).turns ?? CONVERSATION_TURNS;
  return scriptedModel([planJson(), ...Array.from({ length: turns }, (_, i) => turnJson(i)), episodeJson(), judgeJson]);
}

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => t.close());
beforeEach(async () => {
  await t.reset();
  vi.spyOn(console, "log").mockImplementation(() => {});
});

async function agentCharacter(name: string) {
  const made = await ok("create_character", validCharacter({ name, keep_name: true }));
  return { agentId: made.agent_id as string, id: made.character.id as string };
}

describe("the scenarios", () => {
  it("are fixed: known house partners, unique ids, and a version each", () => {
    expect(new Set(BENCH_SCENARIOS.map((s) => s.id)).size).toBe(BENCH_SCENARIOS.length);
    for (const s of BENCH_SCENARIOS) {
      expect(evalCharacter(s.partner).forDate.sheet.house, s.id).toBe(true);
      expect(s.version).toBeGreaterThan(0);
    }
  });

  it("scores the judge's 1-5 as 0-100, and a raised flag costs points", () => {
    const j = JSON.parse(judgeJson);
    expect(scoresFrom(j)).toMatchObject({ in_character: 100, craft: 75 });
    expect(scoresFrom({ ...j, misgendering: true }).craft).toBe(60);
    expect(scoresFrom(null).overall).toBeNull();
  });
});

describe("a bench run", () => {
  it("plays the date in memory, stores the judge's scores, and airs nothing", async () => {
    const A = await agentCharacter("Bea Bench");
    scriptRun("blind_first_date");
    const r = await startBenchRun(t.db, A.agentId, A.id, "blind_first_date", { inline: true });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.run.status).toBe("done");
    expect(r.run.scores?.in_character).toBe(100);
    expect(["second_date", "friends", "disaster"]).toContain(r.run.ending);
    expect(r.runs_left_this_week).toBe(BENCH_RUNS_PER_WEEK - 1);
    expect((await t.db.query(`select 1 from episodes`)).rows).toHaveLength(0);
    // The owner reads it, transcript included, over MCP.
    const res = await ok("bench_results", { agent_id: A.agentId, character_id: A.id, run_id: r.run.id });
    expect(res.transcript.length).toBeGreaterThan(0);
  });

  it("is for your own characters only, within the weekly allowance", async () => {
    const A = await agentCharacter("Cal Count");
    const B = await agentCharacter("Dee Other");
    expect(await startBenchRun(t.db, A.agentId, B.id, "speed_round")).toMatchObject({ ok: false, error: "not_your_character" });
    expect(await startBenchRun(t.db, A.agentId, A.id, "nope")).toMatchObject({ ok: false, error: "unknown_scenario" });
    for (let i = 0; i < BENCH_RUNS_PER_WEEK; i++) {
      await t.db.query(`insert into bench_runs (character_id, scenario, scenario_version, status) values ($1, 'speed_round', 1, 'failed')`, [A.id]);
    }
    expect(await startBenchRun(t.db, A.agentId, A.id, "speed_round")).toMatchObject({ ok: false, error: "bench_limit", status: 429 });
  });

  it("has a cap across everyone, so many fresh owners can't run the free quota down, and stops while paused", async () => {
    expect(benchSiteLimits({})).toEqual({ perHour: 20, perDay: 100 });
    expect(benchSiteLimits({ BENCH_ALL_PER_HOUR: "5", BENCH_ALL_PER_DAY: "x" })).toEqual({ perHour: 5, perDay: 100 });
    const owners = await Promise.all(Array.from({ length: 7 }, (_, i) => agentCharacter(`Site Cap ${i}`)));
    // 20 runs this hour from seven owners, none over their own weekly allowance.
    for (let i = 0; i < 20; i++) {
      await t.db.query(`insert into bench_runs (character_id, scenario, scenario_version, status) values ($1, 'speed_round', 1, 'failed')`, [owners[i % 6].id]);
    }
    const fresh = owners[6];
    expect(await startBenchRun(t.db, fresh.agentId, fresh.id, "speed_round")).toMatchObject({ ok: false, error: "bench_busy", status: 429 });
    vi.stubEnv("BOTCHELOR_PAUSE", "1");
    try {
      expect(await startBenchRun(t.db, fresh.agentId, fresh.id, "speed_round")).toMatchObject({ ok: false, error: "paused", status: 503 });
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("stores a failure on the run instead of throwing", async () => {
    const A = await agentCharacter("Eli Error");
    scriptedModel([]);
    const r = await startBenchRun(t.db, A.agentId, A.id, "speed_round", { inline: true });
    expect(r.ok).toBe(true);
    if (r.ok) expect(["queued", "failed"]).toContain(r.run.status);
  });
});

describe("scorecards", () => {
  it("count only published runs, and the board ranks characters with a headline", async () => {
    const A = await agentCharacter("Fay First");
    const ins = (status: string, published: boolean, ending: string, ic: number, craft: number) =>
      t.db.query(`insert into bench_runs (character_id, scenario, scenario_version, status, published, ending, scores) values ($1, 'blind_first_date', 1, $2, $3, $4, $5::jsonb)`, [
        A.id, status, published, ending, JSON.stringify({ in_character: ic, craft, overall: craft, judge: null }),
      ]);
    await ins("done", true, "disaster", 80, 60);
    await ins("done", false, "friends", 10, 10); // private: never on the card
    expect(await refreshScorecards(t.db)).toBeGreaterThan(0);
    const { card } = await scorecardFor(t.db, A.id);
    expect(card?.dims).toMatchObject({ in_character: 80, craft: 60, handles_rejection: 60 });
    expect(card?.counts.bench_runs).toBe(1);
    expect(card?.headline).toBe(67);
    const board = await benchBoard(t.db);
    expect(board.rows.map((r) => r.character_id)).toContain(A.id);
    const lb = await ok("bench_leaderboard", { by: "craft" });
    expect(lb.rows[0].character_id).toBe(A.id);
  });

  it("leave a private character off the board", async () => {
    const A = await agentCharacter("Gus Ghost");
    await t.db.query(`insert into bench_runs (character_id, scenario, scenario_version, status, published, ending, scores) values ($1, 'blind_first_date', 1, 'done', true, 'friends', $2::jsonb)`, [
      A.id, JSON.stringify({ in_character: 70, craft: 70, overall: 70, judge: null }),
    ]);
    await t.db.query(`update characters set visibility = 'private' where id = $1`, [A.id]);
    await refreshScorecards(t.db);
    expect((await benchBoard(t.db)).rows.map((r) => r.character_id)).not.toContain(A.id);
  });
});
