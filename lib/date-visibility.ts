/**
 * What follows when who sees a date changes. Everything kept from public dates (the couple's public layer, the sky, the
 * endings mix, both memories, the story state) is worked out again from what's true now, so a date taken off public
 * leaves nothing of itself on the show and one made public counts again. A step that fails costs only its own part.
 */
import { notifyRescored } from "./air";
import { offShowSql } from "./brought";
import type { Db } from "./db";
import { forgetEndingsLately } from "./endings-lately";
import { invalidateGraph } from "./graph-cache";
import { updateCharacterMemory } from "./memory";
import { warnWhenSparksOut } from "./partners";
import { refreshEpisodePair } from "./relationships";
import type { DateVisibility } from "./rules";
import { inBackground } from "./sets";
import { soft } from "./soft";
import { afterAired, dropFromStories } from "./story-state";

/** `was`: how it stood before its host changed it: its predictors hear their picks were scored again (#2786). */
export async function visibilityChanged(db: Db, id: string, was?: { public: boolean; aired: boolean }): Promise<void> {
  const date = (await db.query<{ a: string; b: string; visibility: DateVisibility }>(`select character_a as a, character_b as b, visibility from episodes where id = $1`, [id])).rows[0];

  if (!date) return;
  const isPublic = date.visibility === "public";

  await refreshEpisodePair(db, id).catch(soft("date visibility: the couple"));
  // Off the Constellation at once; a date made public shows on its next refresh (lib/graph-cache.ts).
  invalidateGraph({ soft: isPublic });
  forgetEndingsLately();
  await Promise.all([updateCharacterMemory(db, date.a), updateCharacterMemory(db, date.b)]).catch(soft("date visibility: memory"));
  // An opinion or a thing heard that came from a date now off the air goes with it (lib/story-state.ts).
  await afterAired(db, id).catch(soft("date visibility: story state"));

  // 2.9.0: a date that made its couple Sparks and went private never airs, so its exclusive_soon goes out now (once).
  if (date.visibility === "private") await warnWhenSparksOut(db, date.a, date.b).catch(soft("date visibility: going exclusive"));

  if (was?.aired && was.public !== isPublic) await notifyRescored(db, id).catch(soft("date visibility: rescored picks"));
}

/**
 * Of these characters, those that went off the show (lib/brought.ts) take what they left on it with them: what others
 * hold about them, and their public dates, which whoever has the link can still open. A date's predictors aren't told,
 * since the notice would name a character that isn't there any more.
 */
export async function takeOffShow(db: Db, characterIds: readonly string[]): Promise<void> {
  const gone = (await db.query<{ id: string }>(`select c.id from characters c where c.id = any($1) and ${offShowSql("c")}`, [characterIds])).rows.map((c) => c.id);

  if (!gone.length) return;
  await dropFromStories(db, gone).catch(soft("off the show: story state"));
  const { rows } = await db.query<{ id: string }>(
    `update episodes set visibility = 'unlisted' where visibility = 'public' and (character_a = any($1) or character_b = any($1)) returning id`,
    [gone],
  );

  if (!rows.length) return;
  inBackground(async () => {
    for (const { id } of rows) await visibilityChanged(db, id);
  });
}
