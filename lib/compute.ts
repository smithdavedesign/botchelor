/**
 * M10 — compute controls.
 *
 * PRD "Budget and autonomy": the backend (never the AI) enforces real spend — hard caps, and a way to
 * stop generation. This file is the global stop: a PAUSE kill switch read from the environment, so a
 * runaway or a cost spike can be halted without a deploy. Episodes then fail closed with a clear state,
 * exactly like no free model answering (PRD: "an episode fails closed").
 *
 * The per-date model-call count is already bounded (one narration + the capped conversation turns), and
 * the frontier model's hard MONEY cap lives at the provider, set with the key itself
 * (`~/ai-stack/bin/secrets add <scope> FRONTIER_LLM_API_KEY --cap "<limit>"`; see docs/frontier.md), so
 * even an authorized frontier run can't exceed the owner's limit. This switch is the on/off on top of that.
 */
import { clientMsg } from "./i18n/translate";

export const PAUSED_MESSAGE = clientMsg("Generation is paused right now. Nothing was saved; try again in a little while.");

/** True when generation is paused by the environment (BOTCHELOR_PAUSE=1/true/on). */
export function generationPaused(env: Record<string, string | undefined> = process.env): boolean {
  const v = (env.BOTCHELOR_PAUSE ?? "").trim().toLowerCase();
  return v === "1" || v === "true" || v === "on" || v === "yes";
}

/**
 * A paid call refused because generation is paused (2026-11-28 audit, SEC-5: the switch was read in ten places, so Step
 * in, companions, pictures, video, voice, drafts and After Dark kept spending through it). No HTTP status on purpose: a
 * provider fallback (lib/adult/fallback.ts limitOf) doesn't take it for the provider being down and cool it off.
 */
export class PausedError extends Error {
  override name = "PausedError";
  constructor() {
    super(PAUSED_MESSAGE);
  }
}

/**
 * Throws PausedError while generation is paused. Every call that starts paid or quota-bound generation runs it first:
 * every chat model (lib/model.ts openAICompatibleModel, so companions, Step in, After Dark scenes, drafts, imports and
 * translation), and each picture, video, voice and live-face provider's job start. Polls and downloads of a job already
 * started, cancels and moderation checks aren't stopped: they start no new spend.
 */
export function assertGenerating(env: Record<string, string | undefined> = process.env): void {
  if (generationPaused(env)) throw new PausedError();
}
