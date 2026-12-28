/**
 * The showrunner's model client: one OpenAI-compatible chat-completions call.
 *
 * Default: Google's free Gemini tier through its OpenAI-compatible endpoint, keyed by GOOGLE_API_KEY.
 * Any other free OpenAI-compatible endpoint (a LiteLLM proxy, OpenRouter ":free" models, …) works by
 * setting LLM_BASE_URL, LLM_API_KEY and LLM_MODEL. With no key configured, every call fails closed.
 */

import { adminKeyAllowed } from "./admin-key";
import { generationPaused, PAUSED_MESSAGE } from "./compute";
import { safeEqual } from "./http";
import { sseData } from "./sse";

export { sseData };

export type ChatMessage = { role: "system" | "user" | "assistant"; content: string };

/**
 * How much a model "thinks" before it answers (Gemini 3 can't turn thinking off; the default level applies when
 * none is sent). Thinking bills as output, so it's the biggest cost lever: a short in-character line needs
 * almost none (docs/costs.md).
 */
export const REASONING_EFFORTS = ["minimal", "low", "medium", "high"] as const;
export type ReasoningEffort = (typeof REASONING_EFFORTS)[number];

/**
 * Room for the thinking itself, on top of a call's maxTokens: providers count both against one limit. Until 2026-12-27
 * nothing was added, and at "low" the thinking took about 670 of a drafted character's 700 tokens, so 4 replies in 12
 * came cut off in the middle (at "minimal": none in 42, and it never thought).
 */
const THINKING_ROOM: Record<ReasoningEffort, number> = { minimal: 0, low: 1500, medium: 4000, high: 8000 };

/**
 * One call's token usage, as the provider billed it (output includes thinking). `cost` is what the provider itself says
 * the call cost in USD, when it says (OpenRouter's usage accounting); lib/pricing.ts prices the rest from the tokens.
 */
export type Usage = { model: string; input: number; cachedInput: number; output: number; thinking: number; cost?: number };

/** Per-call generation settings. Optional: a model may ignore them (scripted test models do). */
export type ModelOptions = {
  /** Sampling temperature: higher for spoken dialogue (variety), lower for plans and recaps (fidelity). */
  temperature?: number;
  /**
   * OpenAI-style penalties, passed on as frequency_penalty / presence_penalty (OpenRouter forwards them to the models
   * that take them). Frequency grows with how often a token has already come up in the reply; presence is flat.
   */
  frequencyPenalty?: number;
  presencePenalty?: number;
  /** Open models' multiplicative repetition_penalty (1 is off). Most providers count the prompt's tokens in it too. */
  repetitionPenalty?: number;
  /**
   * A ceiling on the reply's length; what the model thinks first has its own room (THINKING_ROOM). Some providers
   * (OpenRouter) reserve credit for the model's whole maximum when none is sent, and refuse a call a small key could
   * easily afford.
   */
  maxTokens?: number;
  /** Called with the call's token usage when the provider reports it (lib/pricing.ts turns it into a cost). */
  onUsage?: (usage: Usage) => void;
  /**
   * Called with the id of the model that actually answered ("google/gemini-3.5-flash-lite"). A fallback wrapper
   * passes it through, so whichever model really served the call reports itself (lib/pipeline.ts records them).
   */
  onModel?: (id: string) => void;
  /**
   * Called with what the response itself says served the call, when it says: the model id (OpenRouter reports the one
   * it routed to, e.g. "deepseek/deepseek-chat-v3.1") and the host (OpenRouter's `provider`, e.g. "DeepInfra").
   * After Dark logs both on each step (lib/adult/steps.ts).
   */
  onServed?: (served: { model: string | null; provider: string | null }) => void;
  /**
   * Called with why the reply ended, when the provider says ("stop", "length"): a reply that ran out of room ("length")
   * can still carry text, cut off mid-way (After Dark's writer hands such a step to its fallback, lib/adult/scenes.ts).
   */
  onFinish?: (reason: string | null) => void;
};

export interface Model {
  complete(messages: ChatMessage[], options?: ModelOptions): Promise<string>;
  /**
   * The reply as it's written, piece by piece (plain text, not JSON mode): companions' live calls speak it as it comes
   * (docs/companions.md, P6). Optional: a model without it is called with complete(). Throws a ModelError when the call
   * fails before anything came; `signal` stops it (a barge-in), and then it just ends.
   */
  stream?(messages: ChatMessage[], options?: ModelOptions & { signal?: AbortSignal }): AsyncIterable<string>;
}

export class ModelError extends Error {
  override name = "ModelError";
  /** The provider's HTTP status when it refused the call (401, 402, 429…); unset for a call that never got an answer. */
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

export const DEFAULT_LLM_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/openai";
export const DEFAULT_LLM_MODEL = "gemini-3.5-flash-lite";
/**
 * The recommended director model — the plan + recap, one or two calls a date versus the actor's ~12, where a
 * stronger model is a big lever for little quota. It is NOT a default: on the stock free Google key the flash
 * (non-lite) models answer 429 (docs/date-quality.md availability table), so forcing it would just fail and fall
 * back to the rules plan. Put this in `LLM_DIRECTOR_MODEL` once a PAID key is configured to actually turn the
 * director upgrade on (docs/history/upgrade-cost.md). The free default leaves the director on the actor's flash-lite.
 */
export const DEFAULT_DIRECTOR_MODEL = "gemini-3.5-flash";
export const MODEL_TIMEOUT_MS = 25_000;

type UsageBody = {
  prompt_tokens?: unknown;
  completion_tokens?: unknown;
  total_tokens?: unknown;
  prompt_tokens_details?: { cached_tokens?: unknown };
  completion_tokens_details?: { reasoning_tokens?: unknown };
  /** OpenRouter's usage accounting: what the call cost, in USD. */
  cost?: unknown;
};
type CompletionResponse = { choices?: { message?: { content?: unknown }; finish_reason?: unknown }[]; usage?: UsageBody; model?: unknown; provider?: unknown };

const count = (n: unknown): number => (typeof n === "number" && Number.isFinite(n) && n > 0 ? n : 0);

/**
 * A call's usage from the response. Google doesn't document how its OpenAI-compatible endpoint reports thinking,
 * so this reads both conventions: OpenAI counts reasoning inside completion_tokens (with a breakdown); Gemini may
 * report it only in total_tokens. Billed output is whichever is larger, so the cost is right either way.
 */
export function usageFrom(body: UsageBody | undefined, model: string): Usage | null {
  if (!body || typeof body.prompt_tokens !== "number") return null;
  const input = count(body.prompt_tokens);
  const completion = count(body.completion_tokens);
  const output = Math.max(completion, count(body.total_tokens) - input);
  const reported = body.completion_tokens_details?.reasoning_tokens;
  const thinking = typeof reported === "number" ? count(reported) : Math.max(0, output - completion);
  const cost = typeof body.cost === "number" && Number.isFinite(body.cost) && body.cost >= 0 ? body.cost : undefined;
  return { model, input, cachedInput: count(body.prompt_tokens_details?.cached_tokens), output, thinking, ...(cost !== undefined ? { cost } : {}) };
}

/** Models that refused a thinking level (an endpoint or model without one): asked without it from then on. */
const noReasoning = new Set<string>();

/** Statuses that mean "slow down / try again shortly" (a free tier's per-minute quota, a busy upstream). */
const RETRYABLE_STATUS = new Set([429, 503]);
/**
 * Backoff before each retry of a retryable status. Bounded, so a generation job can't stall for long; the
 * last, longer wait is what rides out a free tier's per-minute window (a date makes ~14 calls in a row).
 */
export const RETRY_DELAYS_MS = [2_000, 5_000, 15_000];
/** The most we'll honour from the server's own retry hint (a Retry-After header, or Google's retryDelay). */
export const MAX_RETRY_AFTER_MS = 15_000;
const realSleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/**
 * After the provider refuses a call for good with a 429, later calls on the same client fail at once for this
 * long instead of each waiting out its own retries: a date is ~14 calls, and a spent quota won't come back
 * mid-date (each waited-out call would add ~20s to a date that fails anyway).
 */
export const RATE_LIMIT_TRIP_MS = 60_000;

type ErrorDetail = { retryDelay?: unknown; violations?: { quotaValue?: unknown; quotaId?: unknown }[] };
type ErrorBody = { error?: { message?: unknown; status?: unknown; details?: ErrorDetail[] } };

/** The error object of a refusal's JSON body (Google sometimes wraps it in an array), or null. */
async function refusal(res: Response): Promise<ErrorBody["error"] | null> {
  const body = (await res.json().catch(() => null)) as ErrorBody | ErrorBody[] | null;
  return (Array.isArray(body) ? body[0]?.error : body?.error) ?? null;
}

/**
 * How to handle a retryable refusal. Stop at once when waiting can't help: the model has no quota at all on
 * this key (Google answers 429 with "limit: 0" for a model outside the free tier), the day's quota is spent
 * (a "…PerDay…" quota), or the server asks for a longer wait than we're willing to spend. Otherwise wait the
 * server's hint (Retry-After, or Google's RetryInfo "17s"), else the backoff.
 */
async function retryPlan(res: Response, fallbackMs: number): Promise<{ stop: true } | { stop: false; waitMs: number }> {
  const err = await refusal(res.clone());
  const message = typeof err?.message === "string" ? err.message : "";
  const violations = (err?.details ?? []).flatMap((d) => d.violations ?? []);
  const noQuota = /limit:\s*0\b/.test(message) || violations.some((v) => String(v.quotaValue) === "0");
  const dailySpent = violations.some((v) => /PerDay/i.test(String(v.quotaId ?? "")));
  if (noQuota || dailySpent) return { stop: true };
  const header = Number(res.headers.get("retry-after"));
  const hinted = (err?.details ?? []).map((d) => (typeof d.retryDelay === "string" ? parseFloat(d.retryDelay) : NaN)).find(Number.isFinite);
  const seconds = Number.isFinite(header) && header > 0 ? header : hinted !== undefined && hinted > 0 ? hinted : null;
  if (seconds === null) return { stop: false, waitMs: fallbackMs };
  return seconds * 1000 > MAX_RETRY_AFTER_MS ? { stop: true } : { stop: false, waitMs: seconds * 1000 };
}

/**
 * The provider's own short reason for a refusal, for the logs: it tells a per-minute burst from a model with
 * no free-tier quota at all ("… limit: 0"). Trimmed, and scrubbed of anything shaped like a Google key.
 */
async function errorReason(res: Response): Promise<string> {
  const err = await refusal(res);
  const text = typeof err?.message === "string" ? err.message : typeof err?.status === "string" ? err.status : "";
  const clean = text.replace(/AIza[0-9A-Za-z_-]{10,}/g, "[key]").replace(/\s+/g, " ").trim().slice(0, 160);
  return clean ? ` (${clean})` : "";
}

/** A model's id for the record: its provider (from the endpoint's host) and model name, e.g. "google/gemini-3.5-flash-lite". */
export function modelId(baseUrl: string, model: string): string {
  let host = "";
  try {
    host = new URL(baseUrl).hostname;
  } catch {
    /* an unparseable base URL is just "custom" */
  }
  // The domain or a subdomain of it, never a host that merely ends in the same letters (notgoogleapis.com is not Google).
  const on = (domain: string) => host === domain || host.endsWith(`.${domain}`);
  const provider = on("googleapis.com") ? "google" : host === "api.openai.com" ? "openai" : on("openrouter.ai") ? "openrouter" : host || "custom";
  return `${provider}/${model}`;
}

export function openAICompatibleModel(opts: {
  baseUrl: string;
  apiKey: string;
  model: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  /** Backoff before each retry of a 429/503 (default RETRY_DELAYS_MS); [] disables retries. */
  retryDelaysMs?: number[];
  /** Injectable for tests, so a retry doesn't really wait. */
  sleep?: (ms: number) => Promise<void>;
  /** Injectable clock for tests (the rate-limit trip). */
  now?: () => number;
  /** The thinking level to ask for (omitted: the model's default). Dropped automatically if the model refuses it. */
  reasoning?: ReasoningEffort;
  /**
   * Extra fields for every request body, under the standard ones (After Dark asks OpenRouter for the call's cost with
   * `usage: { include: true }`, and pins its hosts with `provider`: lib/adult/mode.ts).
   */
  extraBody?: Record<string, unknown>;
}): Model {
  const url = `${opts.baseUrl.replace(/\/+$/, "")}/chat/completions`;
  const id = modelId(opts.baseUrl, opts.model);
  const doFetch = opts.fetchImpl ?? fetch;
  const delays = opts.retryDelaysMs ?? RETRY_DELAYS_MS;
  const sleep = opts.sleep ?? realSleep;
  const now = opts.now ?? Date.now;
  let trippedUntil = 0;
  let trippedBy = "";
  return {
    async complete(messages, options) {
      // BOTCHELOR_PAUSE (lib/compute.ts, SEC-5): every chat model stops here, whoever asked. No status: nothing cools off.
      if (generationPaused()) throw new ModelError(PAUSED_MESSAGE);
      if (now() < trippedUntil) throw new ModelError(trippedBy, 429);
      let useReasoning = opts.reasoning !== undefined && !noReasoning.has(opts.model);
      for (let pass = 0; ; pass++) {
        let res: Response;
        const body: Record<string, unknown> = { ...(opts.extraBody ?? {}), model: opts.model, messages, response_format: { type: "json_object" } };
        if (options?.temperature !== undefined) body.temperature = options.temperature;
        if (options?.frequencyPenalty !== undefined) body.frequency_penalty = options.frequencyPenalty;
        if (options?.presencePenalty !== undefined) body.presence_penalty = options.presencePenalty;
        if (options?.repetitionPenalty !== undefined) body.repetition_penalty = options.repetitionPenalty;
        if (options?.maxTokens !== undefined) body.max_tokens = options.maxTokens + (useReasoning ? THINKING_ROOM[opts.reasoning!] : 0);
        if (useReasoning) body.reasoning_effort = opts.reasoning;
        // A free tier answers 429 when a burst of calls (a date is ~13 in a row) crosses its per-minute quota;
        // a short, bounded backoff rides that out instead of losing the whole conversation to one refusal.
        for (let attempt = 0; ; attempt++) {
          try {
            res = await doFetch(url, {
              method: "POST",
              headers: { authorization: `Bearer ${opts.apiKey}`, "content-type": "application/json" },
              body: JSON.stringify(body),
              signal: AbortSignal.timeout(opts.timeoutMs ?? MODEL_TIMEOUT_MS),
            });
          } catch (err) {
            throw new ModelError(`model request failed (${err instanceof Error ? err.name : "unknown"})`);
          }
          if (!RETRYABLE_STATUS.has(res.status) || attempt >= delays.length) break;
          const plan = await retryPlan(res, delays[attempt]);
          if (plan.stop) break;
          await res.body?.cancel().catch(() => {}); // free the connection while we wait
          await sleep(plan.waitMs);
        }
        if (!res.ok) {
          const reason = await errorReason(res);
          // A model or endpoint that doesn't take a thinking level: drop it (for this model, from now on) and ask again.
          if (res.status === 400 && useReasoning && pass === 0 && /reason|think/i.test(reason)) {
            noReasoning.add(opts.model);
            useReasoning = false;
            continue;
          }
          const message = `model returned HTTP ${res.status}${reason}`;
          if (res.status === 429) {
            trippedUntil = now() + RATE_LIMIT_TRIP_MS;
            trippedBy = message;
          }
          throw new ModelError(message, res.status);
        }
        const data = (await res.json().catch(() => null)) as CompletionResponse | null;
        const content = data?.choices?.[0]?.message?.content;
        // Why there's nothing, when it says (2026-10-25: GLM-4.6's thinking can use a step's whole budget: "length").
        const finish = data?.choices?.[0]?.finish_reason;
        if (typeof content !== "string" || content.length === 0) throw new ModelError(`model returned no text${typeof finish === "string" && finish ? ` (finish_reason: ${finish.slice(0, 40)})` : ""}`);
        options?.onFinish?.(typeof finish === "string" && finish ? finish.slice(0, 40) : null);
        const usage = usageFrom(data?.usage, opts.model);
        if (usage) options?.onUsage?.(usage);
        options?.onModel?.(id);
        if (options?.onServed) {
          const said = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 120) : null);
          options.onServed({ model: said(data?.model), provider: said(data?.provider) });
        }
        return content;
      }
    },

    async *stream(messages, options) {
      if (generationPaused()) throw new ModelError(PAUSED_MESSAGE); // BOTCHELOR_PAUSE (SEC-5)
      if (now() < trippedUntil) throw new ModelError(trippedBy, 429);
      const body: Record<string, unknown> = { ...(opts.extraBody ?? {}), model: opts.model, messages, stream: true, stream_options: { include_usage: true } };
      if (options?.temperature !== undefined) body.temperature = options.temperature;
      if (options?.frequencyPenalty !== undefined) body.frequency_penalty = options.frequencyPenalty;
      if (options?.presencePenalty !== undefined) body.presence_penalty = options.presencePenalty;
      if (options?.repetitionPenalty !== undefined) body.repetition_penalty = options.repetitionPenalty;
      const useReasoning = opts.reasoning !== undefined && !noReasoning.has(opts.model);
      if (options?.maxTokens !== undefined) body.max_tokens = options.maxTokens + (useReasoning ? THINKING_ROOM[opts.reasoning!] : 0);
      if (useReasoning) body.reasoning_effort = opts.reasoning;
      // A live call can't wait out a retry: one try, and the caller falls back.
      const timeout = AbortSignal.timeout(opts.timeoutMs ?? MODEL_TIMEOUT_MS);
      const signal = options?.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
      let res: Response;
      try {
        res = await doFetch(url, {
          method: "POST",
          headers: { authorization: `Bearer ${opts.apiKey}`, "content-type": "application/json", accept: "text/event-stream" },
          body: JSON.stringify(body),
          signal,
        });
      } catch (err) {
        if (options?.signal?.aborted) return;
        throw new ModelError(`model request failed (${err instanceof Error ? err.name : "unknown"})`);
      }
      if (!res.ok || !res.body) {
        const message = `model returned HTTP ${res.status}${await errorReason(res)}`;
        if (res.status === 429) {
          trippedUntil = now() + RATE_LIMIT_TRIP_MS;
          trippedBy = message;
        }
        throw new ModelError(message, res.status);
      }
      options?.onModel?.(id);
      let usage: UsageBody | undefined;
      let served: { model: unknown; provider: unknown } | null = null;
      let any = false;
      try {
        for await (const data of sseData(res.body)) {
          if (data === "[DONE]") break;
          let chunk: { choices?: { delta?: { content?: unknown } }[]; usage?: UsageBody; model?: unknown; provider?: unknown } | null = null;
          try {
            chunk = JSON.parse(data);
          } catch {
            continue; // a keep-alive comment or a torn line
          }
          if (chunk?.usage) usage = chunk.usage;
          if (chunk && !served && (chunk.model || chunk.provider)) served = { model: chunk.model, provider: chunk.provider };
          const piece = chunk?.choices?.[0]?.delta?.content;
          if (typeof piece === "string" && piece) {
            any = true;
            yield piece;
          }
        }
      } catch (err) {
        if (options?.signal?.aborted) return;
        if (!any) throw new ModelError(`model stream failed (${err instanceof Error ? err.name : "unknown"})`);
        // Cut off part way: what came is kept, and the caller ends the reply there.
        return;
      }
      if (!any) throw new ModelError("model returned no text");
      const u = usageFrom(usage, opts.model);
      if (u) options?.onUsage?.(u);
      if (options?.onServed && served) {
        const said = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 120) : null);
        options.onServed({ model: said(served.model), provider: said(served.provider) });
      }
    },
  };
}

/**
 * The thinking level for a role. The actor speaks ~12 short lines a date, so it asks for the least thinking;
 * the director's plan and recap get a little. LLM_ACTOR_REASONING / LLM_DIRECTOR_REASONING override it
 * ("default" sends none, so the model's own default applies).
 */
export function roleReasoning(role: "actor" | "director", env: Record<string, string | undefined> = process.env): ReasoningEffort | undefined {
  // Actors used to think as little as possible ("minimal"); a touch more ("low") lets them actually follow the
  // grounded-first-date instructions instead of defaulting to flowery filler, for a small per-line cost.
  const raw = (role === "actor" ? env.LLM_ACTOR_REASONING : env.LLM_DIRECTOR_REASONING) || "low";
  return (REASONING_EFFORTS as readonly string[]).includes(raw) ? (raw as ReasoningEffort) : undefined;
}

export function modelFromEnv(
  env: Record<string, string | undefined> = process.env,
  fetchImpl?: typeof fetch,
  reasoning?: ReasoningEffort,
  /** A call's limit when it isn't the usual MODEL_TIMEOUT_MS (the plans written at night: nobody is waiting). */
  timeoutMs?: number,
): Model {
  const baseUrl = env.LLM_BASE_URL || DEFAULT_LLM_BASE_URL;
  // The Google key is only ever sent to Google's endpoint, never to a custom LLM_BASE_URL.
  const apiKey = env.LLM_API_KEY || (baseUrl === DEFAULT_LLM_BASE_URL ? env.GOOGLE_API_KEY : undefined);
  if (!apiKey) {
    return {
      async complete() {
        throw new ModelError("no model is configured (set GOOGLE_API_KEY, or LLM_BASE_URL and LLM_API_KEY)");
      },
    };
  }
  return openAICompatibleModel({ baseUrl, apiKey, model: env.LLM_MODEL || DEFAULT_LLM_MODEL, fetchImpl, reasoning, timeoutMs });
}

let testModel: Model | null = null;

/** Tests swap in a scripted model; production reads the environment on each call. */
export function setModelForTests(model: Model | null): void {
  testModel = model;
}

/**
 * Try `primary`; if it fails with a ModelError (the paid model is down, out of budget, rate-limited), fall
 * back to `fallback` for that call. This is what lets a paid default never break the show: a spent budget just
 * degrades the date to the free model instead of failing it. Any non-ModelError (a bug) still propagates.
 */
export function fallbackModel(primary: Model, fallback: Model): Model {
  return {
    async complete(messages, options) {
      try {
        return await primary.complete(messages, options);
      } catch (err) {
        if (err instanceof ModelError) return fallback.complete(messages, options);
        throw err;
      }
    },
    // Streamed from the primary; when it fails before a word came, from the fallback (a ModelError when it can't stream).
    ...(primary.stream
      ? {
          async *stream(messages: ChatMessage[], options?: ModelOptions & { signal?: AbortSignal }) {
            let any = false;
            try {
              for await (const piece of primary.stream!(messages, options)) {
                any = true;
                yield piece;
              }
              return;
            } catch (err) {
              if (any || !(err instanceof ModelError)) throw err;
              if (!fallback.stream) throw err;
            }
            yield* fallback.stream(messages, options);
          },
        }
      : {}),
  };
}

/**
 * Whether the paid (frontier) model is the DEFAULT for all generation. Off unless FRONTIER_DEFAULT=1 AND a
 * frontier model is configured — so the live show stays $0 until the owner turns it on with a configured,
 * provider-capped key (docs/frontier.md). When on, getModel/getDirectorModel run the paid model with the free
 * model as a fallback, so a spent monthly budget degrades the show to $0 rather than breaking it.
 */
export function paidDefaultOn(env: Record<string, string | undefined> = process.env): boolean {
  return env.FRONTIER_DEFAULT === "1" && frontierConfigured(env);
}

/**
 * The actor: speaks every line of the date and the morning-after texts. Paid-by-default (with free fallback) when
 * FRONTIER_DEFAULT is on and `allowPaid` (false once today's paid-date cap is spent: lib/limits.ts).
 */
export function getModel(reasoning: ReasoningEffort | undefined = roleReasoning("actor"), allowPaid = true, timeoutMs?: number): Model {
  if (testModel) return testModel;
  const free = modelFromEnv(process.env, undefined, reasoning, timeoutMs);
  const paid = allowPaid && paidDefaultOn() ? getFrontierModel() : null;
  return paid ? fallbackModel(paid, free) : free;
}

/**
 * The director: the model that plans the date and writes the recap (one or two calls a date), as opposed to
 * the actor that speaks every line. LLM_DIRECTOR_MODEL puts it on a stronger model at the same endpoint and
 * key — a better plan for almost no extra quota — and it falls back to the actor's model when unset.
 */
export function getDirectorModel(
  env: Record<string, string | undefined> = process.env,
  reasoning: ReasoningEffort | undefined = roleReasoning("director", env),
  allowPaid = true,
): Model {
  if (testModel) return testModel;
  const free = modelFromEnv({ ...env, LLM_MODEL: directorModelName(env) ?? env.LLM_MODEL }, undefined, reasoning);
  const paid = allowPaid && paidDefaultOn(env) ? getFrontierModel() : null;
  return paid ? fallbackModel(paid, free) : free;
}

/**
 * The model name the director should run on, or undefined to use whatever the actor uses. Only LLM_DIRECTOR_MODEL
 * sets it: on the stock free Google key the stronger Gemini models (`gemini-3.5-flash` and up) answer 429, so
 * defaulting to one would make every date fail that call and fall back to the rules plan for no gain (see the
 * free-tier availability table in docs/date-quality.md). DEFAULT_DIRECTOR_MODEL is the recommended value to put
 * in LLM_DIRECTOR_MODEL once a PAID key is configured — that's the real director upgrade (docs/history/upgrade-cost.md).
 */
export function directorModelName(env: Record<string, string | undefined> = process.env): string | undefined {
  return env.LLM_DIRECTOR_MODEL || undefined;
}

/** A model by name at the configured endpoint and key (the quality eval's A/B arms). */
export function namedModel(name: string, env: Record<string, string | undefined> = process.env, reasoning?: ReasoningEffort): Model {
  return modelFromEnv({ ...env, LLM_MODEL: name }, undefined, reasoning);
}

/* ------------------------------------------------------------------ *
 * Frontier model: a better, paid model, GATED behind an admin password (the owner's approval, 2026-10-13).
 *
 * Off by default: every normal request uses the free model above, so marginal cost stays $0. The frontier
 * model is used when FRONTIER_LLM_* is configured AND either the request carries the matching x-frontier-key
 * header (an authorized one-off A/B run) OR FRONTIER_DEFAULT=1 is set (the paid model as the default for the
 * whole show, with the free model as an automatic fallback — see paidDefaultOn / getModel, docs/frontier.md).
 * Keys come from the environment (keychain / Vercel), never from code, and the password is compared in
 * constant time. The spend cap lives at the provider; the app's floor is always the free model.
 * ------------------------------------------------------------------ */

export const frontierConfigured = (env: Record<string, string | undefined> = process.env): boolean =>
  Boolean(env.FRONTIER_LLM_BASE_URL && env.FRONTIER_LLM_API_KEY && env.FRONTIER_LLM_MODEL);

/**
 * `extraBody`: fields sent with every call on this instance (the endpoint's own, e.g. OpenRouter's
 * `reasoning: { effort: "none" }` for a call that must not spend its token allowance thinking).
 */
export function frontierModelFromEnv(env: Record<string, string | undefined> = process.env, fetchImpl?: typeof fetch, extraBody?: Record<string, unknown>): Model | null {
  if (!frontierConfigured(env)) return null;
  return openAICompatibleModel({ baseUrl: env.FRONTIER_LLM_BASE_URL!, apiKey: env.FRONTIER_LLM_API_KEY!, model: env.FRONTIER_LLM_MODEL!, fetchImpl, extraBody });
}

/**
 * True only when a frontier password is set and the request carries the matching x-frontier-key header, from an address
 * that isn't locked out for sending wrong ones (lib/admin-key.ts).
 */
export function frontierAuthorized(req: Request, env: Record<string, string | undefined> = process.env): boolean {
  const pw = env.FRONTIER_PASSWORD;
  if (!pw) return false;
  const given = req.headers.get("x-frontier-key") ?? "";
  return given.length > 0 && adminKeyAllowed(req, safeEqual(given, pw));
}

let testFrontierModel: Model | null = null;
export function setFrontierModelForTests(model: Model | null): void {
  testFrontierModel = model;
}
export function getFrontierModel(extraBody?: Record<string, unknown>): Model | null {
  return testFrontierModel ?? frontierModelFromEnv(process.env, undefined, extraBody);
}

/**
 * The model for one live episode: the frontier model only when the request is authorized (a valid
 * x-frontier-key, i.e. the owner's approval) AND a frontier model exists; otherwise the free model.
 * So every normal request stays on the free model and marginal cost is $0 — only the owner's authorized
 * requests spend on the frontier model. This is the same gate the admin tool uses, now in the live flow.
 */
export function episodeModel(req: Request, env: Record<string, string | undefined> = process.env): Model {
  if (frontierAuthorized(req, env)) {
    const frontier = getFrontierModel();
    if (frontier) return frontier;
  }
  return getModel();
}
