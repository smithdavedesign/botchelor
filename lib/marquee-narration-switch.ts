/**
 * Narration on the show's marquee dates, and the companion's taste of it: the switches (lib/watch.ts createTemplateParty
 * `marquee` and lib/narrated-taste.ts have the rest). A leaf, so anything may ask without loading the narrator.
 */
type Env = Record<string, string | undefined>;

/** WRITING_STYLES=0 (lib/writing-style.ts stylesAudience) stops every new narration, these included. */
const stylesOff = (env: Env): boolean => ["0", "off"].includes((env.WRITING_STYLES ?? "").trim().toLowerCase());

/**
 * The Sunday premiere's dates (pilot, weekly, finale) are narrated for everyone who watches them, on by default from the
 * 2026-12-06 premiere. MARQUEE_NARRATION=0 airs them as script lines again, without a deploy.
 */
export const marqueeNarrationOn = (env: Env = process.env): boolean => env.MARQUEE_NARRATION?.trim() !== "0" && !stylesOff(env);

/**
 * Every other date the show makes itself (lib/watch.ts createTemplateParty: the daily season dates, the second show's,
 * the overnight house, situations, reveals) narrated for everyone who watches, on the free director model, from
 * 2026-12-10 (David: "Why is our main show not have narrator text?"). SHOW_NARRATION=0 airs them as script lines again.
 */
export const showNarrationOn = (env: Env = process.env): boolean => env.SHOW_NARRATION?.trim() !== "0" && !stylesOff(env);

/** Narrated replies a day a companion's scene gives someone without the Companion Plan, by default. */
export const NARRATED_TASTE_PER_DAY = 3;

/**
 * How many narrated scene replies a day someone without the plan gets (COMPANION_NARRATED_TASTE, a whole number; 0 gives
 * none). Never while WRITING_STYLES is off.
 */
export function narratedTastePerDay(env: Env = process.env): number {
  if (stylesOff(env)) return 0;
  const raw = env.COMPANION_NARRATED_TASTE?.trim();
  if (!raw) return NARRATED_TASTE_PER_DAY;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n >= 0 ? Math.min(n, 50) : NARRATED_TASTE_PER_DAY;
}
