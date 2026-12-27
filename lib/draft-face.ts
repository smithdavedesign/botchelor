/**
 * A face for a character that isn't saved yet (2026-12-27): one-sentence create starts drawing it the moment the draft
 * lands, so the person meets somebody and not two initials. Of the 14 people whose sentence came back as a whole
 * character in the 60 days before, 6 made them.
 *
 * It's the portrait a save draws from the same picks (lib/looks-draw.ts), on the free allowance only: a draft never costs
 * money, and with none left, or nobody picked, there's no face and the save draws one as before.
 *
 * It waits in the asset ledger as an approved portrait with no character. Its id is the only key to it and goes to
 * nobody but the person who asked. The save adopts it when it was drawn from exactly the look being saved (the same
 * prompt), and one nobody adopted goes after a day with the hourly portrait sweep. DRAFT_FACE=0 turns it off.
 */
import { baseImageChanged } from "./adult/base-age";
import type { Db } from "./db";
import { drawPortrait, LOOKS_PORTRAIT_VERSION, portraitPromptOf, type PortraitResult, type PortraitSheet } from "./looks-draw";

/** How long a face waits for its character to be saved. */
export const DRAFT_FACE_HOURS = 24;

/** A face nobody has adopted yet. */
const WAITING = `character_id is null and kind = 'portrait' and prompt_version = '${LOOKS_PORTRAIT_VERSION}'`;

export const draftFaceOn = (env: Record<string, string | undefined> = process.env): boolean => env.DRAFT_FACE?.trim() !== "0";

export async function drawDraftFace(db: Db, sheet: PortraitSheet): Promise<PortraitResult> {
  const prompt = portraitPromptOf(sheet);

  return prompt ? drawPortrait(db, prompt, null) : { ok: false, status: 422, error: "no_looks", message: "Pick their looks first." };
}

/** Makes a waiting face the new character's portrait; false when it was drawn from another look, or is gone or taken. */
export async function adoptDraftFace(db: Db, characterId: string, faceId: string): Promise<boolean> {
  const prompt = portraitPromptOf((await db.query<PortraitSheet>(`select age, extras from characters where id = $1`, [characterId])).rows[0]);

  if (!prompt) return false;
  const { rows } = await db.query(`update character_assets set character_id = $1 where id = $2 and prompt = $3 and review_status = 'approved' and ${WAITING} returning id`, [characterId, faceId, prompt]);

  if (!rows.length) return false;
  await baseImageChanged(db, characterId);

  return true;
}

/** Drops the faces nobody saved a character for. */
export async function sweepDraftFaces(db: Db): Promise<number> {
  return (await db.query(`delete from character_assets where ${WAITING} and created_at < now() - make_interval(hours => $1) returning id`, [DRAFT_FACE_HOURS])).rows.length;
}
