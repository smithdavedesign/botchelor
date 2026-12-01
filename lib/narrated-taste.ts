/**
 * A taste of the Narrated style in a companion's scenes (David, 2026-11-30: "the SFW companion gets only a free taste"):
 * someone without the Companion Plan gets their first few scene replies a UTC day told as prose (story mode,
 * lib/narration.ts), COMPANION_NARRATED_TASTE of them (NARRATED_TASTE_PER_DAY by default); then the scene goes on as
 * script lines until tomorrow, and the plan has it in every scene.
 *
 * It's the show's own story mode, word for word: the PG prompt, the show's line checks and the narrator's PG guard
 * (lib/companion.ts speak). Nothing of After Dark's is read here. It adds no model call: a told reply is the one call
 * a script reply would have been, a few hundred tokens longer.
 *
 * Who: anyone in a companion's scene (a guest too) the style isn't open to, while it's open to the plan's members
 * (WRITING_STYLES unset or "members"). A plan member or an admin has the real thing and picks it (lib/writing-style.ts);
 * one who picked script stays on script.
 */
import type { Db } from "./db";
import { narratedTastePerDay } from "./marquee-narration-switch";
import { storedStyles, stylesAudience, stylesOpen } from "./writing-style";

type Env = Record<string, string | undefined>;

/** What's left of today's taste, and how many a day there are. */
export type NarratedTaste = { left: number; per_day: number };

const dayStart = (now: Date): string => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString();

/** Their told scene replies since the UTC day began, in every thread of theirs (one drawn again counts too). */
export async function toldToday(db: Db, userId: string, now: Date = new Date()): Promise<number> {
  const { rows } = await db.query<{ n: number }>(
    `select count(*)::int as n from companion_messages m join companion_threads t on t.id = m.thread_id
      where t.user_id = $1 and m.role = 'character' and m.form = 'story' and m.created_at >= $2`,
    [userId, dayStart(now)],
  );
  return rows[0]?.n ?? 0;
}

/** Their taste today, or null when there's none for them: the style is theirs already, it's closed, or the taste is 0. */
export async function narratedTaste(db: Db, userId: string | null | undefined, now: Date = new Date(), env: Env = process.env): Promise<NarratedTaste | null> {
  const perDay = narratedTastePerDay(env);
  if (!userId || perDay <= 0 || stylesAudience(env) !== "members") return null;
  if (await stylesOpen(db, userId, "show", { env })) return null;
  return tasteOf(db, userId, perDay, now);
}

const tasteOf = async (db: Db, userId: string, perDay: number, now: Date): Promise<NarratedTaste> => ({
  left: Math.max(0, perDay - (await toldToday(db, userId, now))),
  per_day: perDay,
});

/**
 * Whether their next scene reply is told as prose: their own Narrated pick while it's open to them, else the taste while
 * some is left today.
 */
export async function sceneTold(db: Db, userId: string, now: Date = new Date(), env: Env = process.env): Promise<boolean> {
  const audience = stylesAudience(env);
  if (audience === "off") return false;
  if (await stylesOpen(db, userId, "show", { env })) return (await storedStyles(db, userId)).show === "narrated";
  const perDay = narratedTastePerDay(env);
  if (audience !== "members" || perDay <= 0) return false;
  return (await tasteOf(db, userId, perDay, now)).left > 0;
}
