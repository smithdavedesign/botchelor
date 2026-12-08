import type { Db } from "./db";
import { leadVerdicts, verdictsSince } from "./ceremony";
import { leadAndSuitors } from "./season-cast";
import { nextCeremonySunday } from "./season-format";
import { seasonFormatNow } from "./season-format-store";
import { seasonIdOf } from "./season-window";
import type { Tension } from "./story-state";

/*
 * The cocktail party (2026-12-08, Dave "do all 6"): on television the roses come after a party where the suitors in
 * danger fight for a minute with the lead. Here, a lead season's ceremony Sunday stages the day's house scene
 * (lib/house-scenes.ts ensureHouseScene, before the ceremony's hour) at the cocktail party, seating the two suitors the
 * lead's week ranks lowest (the same verdicts the ceremony reads). Who speaks changes; what they may say doesn't: the
 * scene's own rules (aired dates only, every line checked) hold, and nothing here touches a date or the ceremony.
 */

/** The two suitors in the most danger (pure): the verdicts' first two, worst first. Null with fewer than two. */
export function inDanger(verdicts: readonly { suitor: string }[]): [string, string] | null {
  return verdicts.length >= 2 ? [verdicts[0].suitor, verdicts[1].suitor] : null;
}

/** Today's cocktail party, or null: not a lead season, not its ceremony day (the finale too), or fewer than three suitors. */
export async function cocktailParty(db: Db, now: Date = new Date()): Promise<{ beat: Pick<Tension, "kind" | "a" | "b" | "about"> } | null> {
  const def = await seasonFormatNow(db, now);
  const cast = leadAndSuitors(now);
  if (!def?.lead || !cast || cast.suitors.length < 3) return null;
  const day = now.toISOString().slice(0, 10);
  if (nextCeremonySunday(def, now) !== day) return null;
  const since = await verdictsSince(db, seasonIdOf(now), day, false, now);
  const pair = inDanger(await leadVerdicts(db, cast.lead, cast.suitors, since, now));
  return pair ? { beat: { kind: "rivals", a: pair[0], b: pair[1], about: cast.lead } } : null;
}
