/**
 * "↻ Again…": the newest reply drawn again, just as it was asked for or with one change. The same choices, in the same
 * order and words, under the newest reply in the show's companion and in After Dark's Step in (David, 2026-11-24: "the
 * products should feel the same so it isn't a jarring change from sfw to the after dark"). Step in had it first
 * (2026-11-23: '"Another reply, but slower / more teasing": a direction on a redraw', after Kindroid's "Suggest" and
 * SpicyChat's /cmd).
 *
 * One list for both: each choice's id, its label and their order, the cap on a person's own words, and a direction's
 * shape. What each choice tells the writer is each product's own, since a direction changes how a reply is told, never
 * how far it goes, and how far things go differs: the show's in lib/companion-prompt.ts (SHOW_REDRAW_ASKS, PG),
 * After Dark's in lib/adult/step-in-shared.ts (REDRAW_PRESETS).
 *
 * Neutral and client-safe: the show imports it, and After Dark builds on it (the show never imports After Dark's code:
 * tests/adult-imports.test.ts). The controls that offer it are app/stage/Again.tsx's. The labels are translated where
 * they're shown (clientMsg: docs/i18n.md).
 */
import { clientMsg, msg, told, type Told } from "./i18n/translate";

/** The changes on offer, in the order they're shown. */
export const REDRAW_CHOICES = [
  { id: "slower", label: clientMsg("Slower") },
  { id: "teasing", label: clientMsg("More teasing") },
  { id: "bolder", label: clientMsg("Bolder") },
  { id: "softer", label: clientMsg("Softer") },
  { id: "shorter", label: clientMsg("Shorter") },
  { id: "talk", label: clientMsg("More talk") },
] as const;
export type RedrawChoice = (typeof REDRAW_CHOICES)[number];
export type RedrawPresetId = RedrawChoice["id"];
export const REDRAW_PRESET_IDS = REDRAW_CHOICES.map((p) => p.id) as [RedrawPresetId, ...RedrawPresetId[]];

/** The person's own words for a redraw, at most this long: a direction, not a line of the conversation. */
export const REDRAW_TEXT_MAX = 120;

/** What a redraw is asked to change: a choice, the person's own few words, or both. */
export type RedrawDirection = { preset?: RedrawPresetId; text?: string };

/** What a choice tells the writer: for a reply that's told (`ask`), and for one said out loud (`spoken`: a call's). */
export type RedrawAsk = { ask: string; spoken: string };

/**
 * The choices a reply offers. "More talk" trades narration for talk, so it's offered only where a reply has narration to
 * trade: not on a text, and not on a reply that was said out loud.
 */
export const redrawChoicesFor = (o: { talk: boolean }): RedrawChoice[] => REDRAW_CHOICES.filter((c) => o.talk || c.id !== "talk");

/** A person's own words for a direction, on one line ("" when there are none). */
export const redrawWords = (text: string | null | undefined): string => (text ?? "").replace(/\s+/g, " ").trim();

/** Why a person's own words can't be a direction, said to them; null when they can. Both products' servers ask it. */
export function redrawWordsProblem(words: string): Told | null {
  if (words.length > REDRAW_TEXT_MAX) return told({ of: msg("Keep the direction under {n} characters."), with: { n: REDRAW_TEXT_MAX } });
  if (/[{}]/.test(words)) return told({ of: msg("Write the direction in plain words, without braces.") });
  return null;
}

/**
 * The change asked of a reply, as its writer is told it: the choice's own sentence (its spoken one for a reply said out
 * loud), then the person's words as theirs. Empty when nothing was asked.
 */
export function redrawAsk(asks: Readonly<Record<RedrawPresetId, RedrawAsk>>, o: { preset?: RedrawPresetId | null; words?: string; spoken?: boolean }): string {
  const choice = o.preset ? asks[o.preset] : null;
  const words = redrawWords(o.words);
  return [...(choice ? [o.spoken ? choice.spoken : choice.ask] : []), ...(words ? [`in their own words, "${words.replace(/["“”]/g, "'")}"`] : [])].join("; ");
}
