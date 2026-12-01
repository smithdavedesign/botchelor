/**
 * Whether a picture is a blur and not a picture (2026-11-30: David, reviewing over-18 approvals, saw faces that were
 * "blurry or missing"). Venice's safe mode answers a prompt it reads as unsafe with the picture blurred past
 * recognition, and the PG check rates a brown blur as PG, so 53 of the show's own portraits were kept as blurs. Venice
 * says so in a header (lib/adult/media.ts venicePicture); this is the check on the bytes themselves, for pictures from
 * before that and for any provider that blurs without saying.
 *
 * A blur's edges are gone: sharp's sharpness reading (the mean of a Laplacian over the picture) was 0.04 to 0.08 on
 * every safe-mode blur in the ledger, and 0.5 to 4.3 on a sample of 25 real portraits from every model the show uses.
 * BLUR_SHARPNESS sits well between them. A picture that can't be read, or is too small to judge, is never called blurred.
 */
import sharp from "sharp";
import { soft } from "./soft";

/** Below this, a picture is a blur (real portraits read 0.5 and up, safe-mode blurs under 0.1). */
export const BLUR_SHARPNESS = 0.2;
/** Smaller than this on either side is a thumbnail or a placeholder: not judged. */
const MIN_SIDE = 128;

export async function looksBlurred(bytes: Buffer): Promise<boolean> {
  const meta = await sharp(bytes, { failOn: "error" })
    .metadata()
    .catch(soft("picture-blur: metadata", null));
  if (!meta?.width || !meta.height || meta.width < MIN_SIDE || meta.height < MIN_SIDE) return false;
  const stats = await sharp(bytes, { failOn: "error" })
    .stats()
    .catch(soft("picture-blur: stats", null));
  return stats !== null && stats.sharpness < BLUR_SHARPNESS;
}

/** The same check on a stored data URL (character_assets.url); anything else is never called blurred. */
export async function dataUrlLooksBlurred(url: string | null): Promise<boolean> {
  const m = url ? /^data:image\/[\w.+-]+;base64,/.exec(url) : null;
  if (!m || !url) return false;
  return looksBlurred(Buffer.from(url.slice(m[0].length), "base64"));
}
