import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fixedEngine, setEngineForTests, type DateInput, type Outcome, type SideOutcome } from "@/lib/engine";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { resetRateLimitsForTests } from "@/lib/rate-limit";
import { applyWishes, wishRule } from "@/lib/wishes";
import { startTestDb, validCharacter, validEpisodeDraft } from "./helpers";

// #2418 (run 2026-12-01-0610): a performer sent see_again: true, the wishes didn't move the ending, and the recap, the
// debrief and a Heartbreaker milestone said that character turned the other down and didn't want another date.

const side = (wants_another: boolean, dealbreaker_hit: string | null = null): SideOutcome => ({
  wants_another,
  agenda_met: false,
  satisfied: wants_another,
  dealbreaker_hit,
  want_met: null,
  note_followed: null,
});
const outcome = (partial: Partial<Outcome> & { ending: Outcome["ending"] }): Outcome => fixedEngine(partial, { wishes: true }).decide({} as DateInput, 7);
const both = { a: true, b: true };

describe("a sent see_again is that side's own answer (#2418)", () => {
  afterEach(() => setEngineForTests(null));

  it("a disaster with one yes: the ending stands, the yes wants another, and the yes-sayer isn't the one who turned the other down", () => {
    setEngineForTests(fixedEngine({ ending: "disaster" }, { wishes: true }));
    // b's dealbreaker tripped, so the engine had b turning a down (a "gets rejected")... but b said yes.
    const o = outcome({ ending: "disaster", drama_question: "rejected", drama_answer: "a", sides: [side(false), side(false, "talks over")] });
    const r = applyWishes(o, { a: null, b: true }, 7, { ...wishRule(true, 5, -20), sent: { a: false, b: true } });
    expect(r.ending).toBe("disaster");
    expect(r.sides.map((s) => s.wants_another)).toEqual([false, true]);
    expect(r).toMatchObject({ drama_question: "rejected", drama_answer: "neither" });
    // And when a said no, it's the other way round: a turned b down.
    const other = applyWishes(o, { a: false, b: true }, 7, { ...wishRule(true, 5, -20), sent: { a: true, b: true } });
    expect(other.sides.map((s) => s.wants_another)).toEqual([false, true]);
    expect(other.drama_answer).toBe("b");
  });

  it("friends with one yes and one unsent: the yes wants another, the unsent side keeps the engine's", () => {
    setEngineForTests(fixedEngine({ ending: "friends" }, { wishes: true }));
    const o = outcome({ ending: "friends", sides: [side(false), side(false)] });
    // b's interest stood in as a yes, but b's performer never said it: only a's sent wish sets a side.
    const r = applyWishes(o, { a: true, b: true }, 7, { ...wishRule(true, 5, 0), sent: { a: true, b: false } });
    expect(r.ending).toBe("friends");
    expect(r.sides.map((s) => s.wants_another)).toEqual([true, false]);
    expect(r).toMatchObject({ drama_question: "leaves_first", drama_answer: "neither" });
  });

  it("only under the lift rule, and only with what was sent: a show date and an older settle are unchanged", () => {
    setEngineForTests(fixedEngine({ ending: "friends" }, { wishes: true }));
    const o = outcome({ ending: "friends", drama_question: "rejected", drama_answer: "a", sides: [side(false), side(false)] });
    expect(applyWishes(o, { a: true, b: null }, 7, { ...wishRule(true, 3, 0), sent: { a: true, b: false } })).toEqual(o);
    expect(applyWishes(o, { a: true, b: null }, 7, wishRule(true, 5, 0))).toEqual(o);
    // A test's forced outcome stands exactly.
    setEngineForTests(fixedEngine({ ending: "friends" }));
    expect(applyWishes(o, both, 7, { ...wishRule(true, 5, 0), sent: { a: true, b: true } })).toEqual(o);
  });
});

/* ---------------------------------- the live flow ---------------------------------- */

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
let t: Awaited<ReturnType<typeof startTestDb>>;
const call = async (name: string, args: Record<string, unknown>, ctx: McpContext): Promise<Any> =>
  (await handleMcpMessage({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }, ctx))!.result;
const line = (i: number, extra: Record<string, unknown> = {}) => ({ dialogue: `Line ${i}: so what's the strangest map you've ever drawn?`, action: "", emotion: "curious", interest_signal: 0.5, ...extra });

describe("an own date settles each sent see_again into its side (#2418)", () => {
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
    setEngineForTests(null);
  });

  async function playTo(wish: { a?: boolean; b?: boolean }) {
    const c: McpContext = {};
    await handleMcpMessage({ jsonrpc: "2.0", id: 0, method: "initialize", params: { protocolVersion: "2025-06-18", clientInfo: { name: "see-again-2418-test" } } }, c);
    const ctx = { sessionId: c.issuedSessionId };
    const a = (await call("create_character", validCharacter({ name: "Ada Lumen" }), ctx)).structuredContent.character.id as string;
    const b = (await call("create_character", validCharacter({ name: "Bo Quill" }), ctx)).structuredContent.character.id as string;
    resetRateLimitsForTests();
    let r = (await call("start_own_date", { character_id: a, partner_id: b, format: "speed_date" }, ctx)).structuredContent;
    const id: string = r.step.episode_id;
    let step = r.step;
    for (let i = 0; step.stage === "turn"; i++) {
      const said = step.see_again ? wish[step.side as "a" | "b"] : undefined;
      r = (await call("submit_own_date_step", { episode_id: id, output: line(i, said === undefined ? {} : { see_again: said }) }, ctx)).structuredContent;
      step = r.step;
    }
    await call("submit_own_date_step", { episode_id: id, output: validEpisodeDraft() }, ctx);
    return (await t.db.query<Any>(`select ending, drama_question, drama_answer, sides, wishes from episodes where id = $1`, [id])).rows[0];
  }

  it("a disaster where b sent yes: b wants another and isn't named as turning a down; the stored wishes say they follow", async () => {
    setEngineForTests(fixedEngine({ ending: "disaster", drama_question: "rejected", drama_answer: "a", sides: [side(false), side(false, "talks over")] }, { wishes: true }));
    const row = await playTo({ b: true });
    expect(row.ending).toBe("disaster");
    expect(row.sides.map((s: SideOutcome) => s.wants_another)).toEqual([false, true]);
    expect(row).toMatchObject({ drama_question: "rejected", drama_answer: "neither", wishes: { b: true, engine: "disaster", sent: { a: false, b: true }, follows: true } });
  });
});
