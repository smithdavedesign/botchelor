/**
 * The GPU catalog's characters on the PG show (David, 2026-11-29: "I have reviewed all of them myself ... let's do all
 * 1000 characters", "This is for the PG show and I will review myself, if someone looks young I will personally remove
 * them"). The pictures were drawn on a rented GPU (Runpod) in November and sorted into characters on his Mac
 * (~/Research/prompt-mining). The daily cast job (~/.botchelor-daily) used each one only as a brief and had the show draw a
 * new portrait, behind the catalog's automated "clearly adult in every image" filter; the bulk import makes the
 * character the same way (the botchelor-cast MCP client, every sheet check) and then keeps the GPU picture itself as the
 * portrait, with no automated age check first.
 *
 * What keeps that to the PG show: the character is put on `age_hold`. A held character is in nothing adult (After Dark,
 * Step in, Studio: lib/adult/characters.ts eligibleIds, setAdultSwitch). Only the agent cast's Hive age question on this
 * portrait (lib/adult/agent-cast.ts checkPortraits, which opens After Dark when it passes) lifts the hold. A character
 * David takes off the show goes through the recast route's `remove`.
 *
 * Never: a source the catalog tagged a child or a teen (the Mac script leaves those out, and this refuses a sheet age
 * under 18 as every create does), a picture past PORTRAIT_MAX_BYTES, or a character that already has a portrait.
 */
import sharp from "sharp";
import type { Db } from "./db";
import { recordAsset, reviewAsset } from "./assets";

/** The largest picture accepted (the catalog's are ~100-300 KB WebP at 768x1024). */
export const PORTRAIT_MAX_BYTES = 3 * 1024 * 1024; // as base64 it stays under Vercel's 4.5 MB request limit
/** The ledger's name for where the picture came from. */
export const CATALOG_SOURCE_MODEL = "runpod-catalog";
/** The served portrait's longest side. */
const MAX_SIDE = 1024;

export type CatalogPortrait =
  | { ok: true; character_id: string; asset_id: string; held: true }
  | { ok: false; status: number; error: string; message: string };

/** Whether these bytes start like a picture the catalog makes (WebP, PNG or JPEG). Pure. */
export function looksLikeImage(bytes: Buffer): boolean {
  if (bytes.length < 12) return false;
  const webp = bytes.subarray(0, 4).toString("latin1") === "RIFF" && bytes.subarray(8, 12).toString("latin1") === "WEBP";
  const png = bytes[0] === 0x89 && bytes.subarray(1, 4).toString("latin1") === "PNG";
  const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8;
  return webp || png || jpeg;
}

/**
 * Keeps the catalog picture as the character's approved PG portrait and holds them out of After Dark. `source` names the
 * catalog file (e.g. "T035-005.webp"), kept as the asset's prompt for the record.
 */
export async function keepCatalogPortrait(db: Db, characterId: string, bytes: Buffer, source: string): Promise<CatalogPortrait> {
  const no = (status: number, error: string, message: string): CatalogPortrait => ({ ok: false, status, error, message });
  if (bytes.length > PORTRAIT_MAX_BYTES) return no(413, "too_big", `The picture is over ${PORTRAIT_MAX_BYTES / 1024 / 1024} MB.`);
  if (!looksLikeImage(bytes)) return no(415, "not_an_image", "Send a WebP, PNG or JPEG.");
  const c = (await db.query<{ age: number | null; has: boolean }>(
    `select c.age, exists (select 1 from character_assets a where a.character_id = c.id and a.kind = 'portrait' and a.review_status = 'approved') as has
       from characters c where c.id = $1`,
    [characterId],
  )).rows[0];
  if (!c) return no(404, "character_not_found", "No such character.");
  if (c.age !== null && c.age < 18) return no(422, "not_adult", "Their sheet's age is under 18.");
  if (c.has) return no(409, "has_portrait", "They already have a portrait.");
  let jpeg: Buffer;
  try {
    jpeg = await sharp(bytes, { failOn: "error" }).rotate().resize(MAX_SIDE, MAX_SIDE, { fit: "inside", withoutEnlargement: true }).removeAlpha().jpeg({ quality: 86, mozjpeg: true }).toBuffer();
  } catch {
    return no(415, "unreadable", "The picture couldn't be read.");
  }
  // Held first: there's never a moment with the portrait in and the hold off.
  await db.query(`update characters set age_hold = true where id = $1`, [characterId]);
  const assetId = await recordAsset(db, {
    character_id: characterId,
    kind: "portrait",
    source_type: "generated",
    source_model: CATALOG_SOURCE_MODEL,
    prompt: `GPU catalog picture ${source.slice(0, 80)}`,
    url: `data:image/jpeg;base64,${jpeg.toString("base64")}`,
    content_rating: "pg",
  });
  await reviewAsset(db, assetId, "approved", "GPU catalog picture, reviewed by David for the PG show; held out of After Dark until the age check passes");
  return { ok: true, character_id: characterId, asset_id: assetId, held: true };
}
