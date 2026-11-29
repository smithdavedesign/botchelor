/**
 * What a date costs in model calls (docs/costs.md). The show runs on Google's free tier, so the cash cost
 * of a date is $0 today; these are the paid-tier list prices, so every logged date also says what it WOULD cost
 * the moment the show moves to a paid key. That number, measured on real dates, is what pricing is set against.
 *
 * Gemini: read from https://ai.google.dev/gemini-api/docs/pricing on 2026-10-15 (Standard tier, text). Thinking tokens
 * bill as output. Cached input is priced at the full input rate here, so the figure is an upper bound.
 *
 * A call whose provider says what it cost (OpenRouter's usage accounting: Usage.cost) is counted at that, not at these.
 */
import type { Usage } from "./model";

/** USD per 1M tokens. */
export type Price = { input: number; output: number };

const FLASH_2026: Price = { input: 0.75, output: 3.75 };
const FLASH_2027: Price = { input: 1.5, output: 7.5 };
/** Google doubles the 3.6/3.8 Flash prices on this date. */
const FLASH_PRICE_RISE = Date.UTC(2027, 0, 1);

/**
 * Claude Haiku 5.5, the show's paid model through OpenRouter (FRONTIER_LLM_MODEL): Anthropic's list price, $0.10 in and
 * $0.50 out per 1M tokens for a prompt up to 100K tokens, $0.50 / $2.50 beyond (Anthropic's Claude API model table,
 * read 2026-11-28). OpenRouter billed a 2026-11-24 Step in date the same: 32,360 in and 4,490 out for $0.005482.
 */
const HAIKU_5_5: Price = { input: 0.1, output: 0.5 };
const HAIKU_5_5_LONG: Price = { input: 0.5, output: 2.5 };
/** The prompt length (input tokens) past which Haiku 5.5's long-prompt price applies, per call. */
const HAIKU_LONG_PROMPT = 100_000;

const PRICES: Record<string, Price | ((at: Date) => Price)> = {
  "gemini-3.5-flash-lite": { input: 0.3, output: 2.5 },
  "gemini-3.1-flash-lite": { input: 0.25, output: 1.5 },
  "gemini-3-flash-preview": { input: 0.5, output: 3.0 },
  "gemini-3.6-flash": (at) => (at.getTime() >= FLASH_PRICE_RISE ? FLASH_2027 : FLASH_2026),
  "gemini-3.8-flash": (at) => (at.getTime() >= FLASH_PRICE_RISE ? FLASH_2027 : FLASH_2026),
  // OpenRouter's name for it, and Anthropic's own (a key of the person's own: lib/connections-shared.ts).
  "anthropic/claude-haiku-5.5": HAIKU_5_5,
  "anthropic/claude-haiku-5-5": HAIKU_5_5,
  "claude-haiku-5-5": HAIKU_5_5,
};

/** One call's price: the model's, at the long-prompt rate when its prompt is past that (Haiku 5.5). */
function callPrice(model: string, input: number, at: Date): Price | null {
  const p = priceFor(model, at);
  return p === HAIKU_5_5 && input > HAIKU_LONG_PROMPT ? HAIKU_5_5_LONG : p;
}

/** The paid-tier price of a model at a date, or null for a model we have no price for (a frontier model, say). */
export function priceFor(model: string, at: Date = new Date()): Price | null {
  const p = PRICES[model];
  return p === undefined ? null : typeof p === "function" ? p(at) : p;
}

/** One date's model usage, summed over every call, and its cost at paid-tier list prices. */
export type DateUsage = {
  calls: number;
  input_tokens: number;
  cached_input_tokens: number;
  output_tokens: number;
  thinking_tokens: number;
  /** USD: what the provider billed where it says, else paid-tier list prices; null when no call reported usage, or one ran on a model with no known price and no billed cost. */
  cost_usd: number | null;
  models: string[];
};

export function summarizeUsage(usage: readonly Usage[], calls: number, at: Date = new Date()): DateUsage {
  let input = 0, cached = 0, output = 0, thinking = 0, cost = 0;
  let priced = usage.length > 0;
  for (const u of usage) {
    input += u.input;
    cached += u.cachedInput;
    output += u.output;
    thinking += u.thinking;
    // What the provider billed, when it says; else the list price; else no figure at all.
    if (typeof u.cost === "number" && Number.isFinite(u.cost) && u.cost >= 0) {
      cost += u.cost;
      continue;
    }
    const p = callPrice(u.model, u.input, at);
    if (p) cost += (u.input * p.input + u.output * p.output) / 1e6;
    else priced = false;
  }
  return {
    calls,
    input_tokens: input,
    cached_input_tokens: cached,
    output_tokens: output,
    thinking_tokens: thinking,
    cost_usd: priced ? Math.round(cost * 1e6) / 1e6 : null,
    models: [...new Set(usage.map((u) => u.model))],
  };
}
