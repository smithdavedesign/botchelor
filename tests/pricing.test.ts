import { afterEach, describe, expect, it, vi } from "vitest";
import { episodeCostProps, trackEpisodeCost } from "@/lib/analytics";
import { fixedEngine } from "@/lib/engine";
import { buildEvalDate, EVAL_CASES } from "@/lib/eval";
import type { Model, Usage } from "@/lib/model";
import { countingModel, generateDate } from "@/lib/pipeline";
import { priceFor, summarizeUsage } from "@/lib/pricing";
import { CONVERSATION_TURNS } from "@/lib/rules";
import { episodeJson, planJson } from "./helpers";

const lite = (input: number, output: number, thinking = 0): Usage => ({ model: "gemini-3.5-flash-lite", input, cachedInput: 0, output, thinking });

afterEach(() => vi.restoreAllMocks());

describe("paid-tier prices", () => {
  it("knows the live model and the Flash price rise on 2027-01-01", () => {
    expect(priceFor("gemini-3.5-flash-lite")).toEqual({ input: 0.3, output: 2.5 });
    expect(priceFor("gemini-3.8-flash", new Date("2026-12-31T23:00:00Z"))).toEqual({ input: 0.75, output: 3.75 });
    expect(priceFor("gemini-3.8-flash", new Date("2027-01-01T00:00:00Z"))).toEqual({ input: 1.5, output: 7.5 });
    expect(priceFor("some-frontier-model")).toBeNull();
  });

  it("sums a date's calls into tokens and a cost (thinking bills as output)", () => {
    // A typical measured date: ~26k tokens in, ~2.2k out over 15 calls.
    const calls = Array.from({ length: 15 }, () => lite(1720, 145, 40));
    const u = summarizeUsage(calls, 15);
    expect(u.input_tokens).toBe(25_800);
    expect(u.output_tokens).toBe(2_175);
    expect(u.thinking_tokens).toBe(600);
    expect(u.cost_usd).toBeCloseTo((25_800 * 0.3 + 2_175 * 2.5) / 1e6, 5); // ~1.3¢ (stored to a millionth of a dollar)
    expect(u.models).toEqual(["gemini-3.5-flash-lite"]);
  });

  it("gives no cost rather than a wrong one: no usage reported, or a model with no known price", () => {
    expect(summarizeUsage([], 12).cost_usd).toBeNull();
    expect(summarizeUsage([lite(100, 10), { ...lite(100, 10), model: "mystery" }], 2).cost_usd).toBeNull();
  });
});

describe("a date's usage, end to end", () => {
  /** A scripted model that reports usage like the real client does. */
  function reporting(outputs: string[]): Model {
    const queue = [...outputs];
    return {
      async complete(_messages, options) {
        const next = queue.shift();
        if (next === undefined) throw new Error("out of outputs");
        options?.onUsage?.(lite(2000, 150, 50));
        return next;
      },
    };
  }
  const turn = (i: number) => JSON.stringify({ dialogue: `Line ${i}: tell me something true about you.`, action: "", emotion: "curious", interest_signal: 0.5 });

  it("counts every call's tokens across the actor and the director, and prices the date", async () => {
    const c = EVAL_CASES.find((x) => x.id === "mira-dex")!;
    const built = buildEvalDate(c);
    const o = fixedEngine({ ending: "friends" }).decide(built.input, built.seed);
    const director = reporting([planJson(), episodeJson()]);
    const actor = reporting(Array.from({ length: CONVERSATION_TURNS }, (_, i) => turn(i)));
    const gen = await generateDate({ actor, director }, built, o, { formatId: "classic", formatCtx: {}, conversation: true, afterglow: false, reflection: false });
    const calls = CONVERSATION_TURNS + 2;
    expect(gen.usage.calls).toBe(calls);
    expect(gen.usage.input_tokens).toBe(2000 * calls);
    expect(gen.usage.output_tokens).toBe(150 * calls);
    expect(gen.usage.thinking_tokens).toBe(50 * calls);
    expect(gen.usage.cost_usd).toBeCloseTo((2000 * calls * 0.3 + 150 * calls * 2.5) / 1e6, 6);
  });

  it("passes a caller's own usage callback through the counter", async () => {
    const seen: Usage[] = [];
    const counted = countingModel(reporting(["{}"]));
    await counted.model.complete([{ role: "user", content: "hi" }], { onUsage: (u) => seen.push(u) });
    expect(seen).toHaveLength(1);
    expect(counted.usage()).toHaveLength(1);
  });

  it("logs the tokens and the paid-tier cost on the unit-economics event, never content", () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    trackEpisodeCost({ episode_id: "e1", where: "job", model: "free", model_calls: 15, ms: 1234, transcript_turns: 10, usage: summarizeUsage([lite(25_800, 2_175, 600)], 15) });
    const event = JSON.parse(String(log.mock.calls[0][0]));
    expect(event).toMatchObject({ event: "episode_generated", where: "job", model_calls: 15, input_tokens: 25_800, output_tokens: 2_175, thinking_tokens: 600, models: "gemini-3.5-flash-lite" });
    expect(event.cost_usd).toBeCloseTo(0.013178, 5);
  });
});

describe("the paid model's dates (Claude Haiku 5.5 through OpenRouter)", () => {
  const HAIKU = "anthropic/claude-haiku-5.5";
  const haiku = (input: number, output: number, cost?: number): Usage => ({ model: HAIKU, input, cachedInput: 0, output, thinking: 0, ...(cost !== undefined ? { cost } : {}) });

  it("prices Haiku 5.5 at Anthropic's list price, the long-prompt rate past 100K tokens a call", () => {
    expect(priceFor(HAIKU)).toEqual({ input: 0.1, output: 0.5 });
    // A measured job date: ~95k tokens in, ~16k out over 20 calls (~1.75 cents), no longer a date with no cost.
    const u = summarizeUsage(Array.from({ length: 20 }, () => haiku(4_750, 800)), 20);
    expect(u.cost_usd).toBeCloseTo((95_000 * 0.1 + 16_000 * 0.5) / 1e6, 6);
    expect(summarizeUsage([haiku(120_000, 1_000)], 1).cost_usd).toBeCloseTo((120_000 * 0.5 + 1_000 * 2.5) / 1e6, 6);
  });

  it("counts what the provider billed when it says, and the list price for the rest", () => {
    expect(summarizeUsage([haiku(32_360, 4_490, 0.005482)], 1).cost_usd).toBe(0.005482);
    expect(summarizeUsage([haiku(1_000, 100, 0.01), lite(1_000, 100)], 2).cost_usd).toBeCloseTo(0.01 + (1_000 * 0.3 + 100 * 2.5) / 1e6, 6);
    // A model with no price is still counted when its provider billed it.
    expect(summarizeUsage([{ ...lite(100, 10), model: "mystery", cost: 0.002 }], 1).cost_usd).toBe(0.002);
  });

  it("logs a date the paid model answered as frontier, and one it didn't as free", () => {
    const env = { FRONTIER_LLM_MODEL: HAIKU };
    const paid = summarizeUsage([haiku(5_000, 800)], 1);
    expect(episodeCostProps({ episode_id: "e", where: "job", model: "free", model_calls: 1, ms: 1, transcript_turns: 6, usage: paid }, env)).toMatchObject({ model: "frontier", models: HAIKU, cost_usd: expect.any(Number) });
    const free = summarizeUsage([lite(5_000, 800)], 1);
    expect(episodeCostProps({ episode_id: "e", where: "job", model: "free", model_calls: 1, ms: 1, transcript_turns: 6, usage: free }, env)).toMatchObject({ model: "free" });
    expect(episodeCostProps({ episode_id: "e", where: "job", model: "frontier", model_calls: 1, ms: 1, transcript_turns: 6 }, {})).toMatchObject({ model: "frontier" });
  });
});
