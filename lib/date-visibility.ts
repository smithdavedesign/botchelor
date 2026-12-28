/**
 * What follows when who sees a date changes. Everything kept from public dates (the couple's public layer, the sky, the
 * endings mix, both memories, the story state) is worked out again from what's true now, so a date taken off public
 * leaves nothing of itself on the show and one made public counts again. A step that fails costs only its own part.
 */
import { notifyRescored } from "./air";
import type { Db } from "./db";
import { forgetEndingsLately } from "./endings-lately";
import { invalidateGraph } from "./graph-cache";
import { updateCharacterMemory } from "./memory";
import { warnWhenSparksOut } from "./partners";
import { pairKey, refreshEpisodePair, refreshRelationship } from "./relationships";
import type { DateVisibility } from "./rules";
import { socialHook } from "./social/hook";
import { soft } from "./soft";
import { afterAired, forgetAired } from "./story-state";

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
 * The same for characters that went off the show, whose public dates all came off the air at once (lib/off-show.ts): each
 * couple and each character is worked out once, however many of the dates are theirs, and the shared pages are dropped
 * once, when there's nothing left to find on them.
 */
export async function leftTheAir(db: Db, characterIds: readonly string[], dates: readonly { id: string; a: string; b: string }[]): Promise<void> {
  const couples = new Map(dates.map(({ a, b }) => [pairKey(a, b).join("|"), [a, b] as const]));

  for (const [a, b] of couples.values()) await refreshRelationship(db, a, b).catch(soft("date visibility: the couple"));

  for (const id of new Set(dates.flatMap(({ a, b }) => [a, b]))) await updateCharacterMemory(db, id).catch(soft("date visibility: memory"));

  await forgetAired(db, dates.map((d) => d.id)).catch(soft("date visibility: story state"));

  // Their ties, venues, nights and house, and what their dates gave the others (lib/social/derive.ts).
  for (const id of characterIds) await socialHook("character", (d, deadline) => d.onCharacter(db, id, { deadline, visibility: true }), { key: `character:${id}:visibility` });
  forgetEndingsLately();
  invalidateGraph();
}
