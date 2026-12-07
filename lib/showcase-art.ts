/**
 * Original art on the showcase (David, 2026-12-07: "Can we add them to the showcase? Not as characters? But just original
 * assets"): the GPU catalog's pictures whose written characters were too like someone on the show to be made
 * (lib/catalog-import.ts). Each is a post under @botchelor with a title and no character (showcase_posts.source 'art').
 *
 *  - **In:** an admin's upload, one picture at a time (POST /api/admin/showcase/art), after David has looked through them.
 *    Each goes through the PG check here, its age question included, and only one rated pg is kept: never suggestive, never
 *    one the check couldn't read. The same file twice is kept once.
 *  - **Out:** ART_PER_DAY a day, by the daily job (growth), so they don't bury creators' own posts.
 *  - **PG show only:** never moved to After Dark (lib/showcase-moderation.ts reratePost); one taken down stays down.
 */
import sharp from "sharp";
import { checkRating } from "./adult/moderation";
import { ART_STYLES, type ArtStyle } from "./art-style";
import { looksLikeImage, PORTRAIT_MAX_BYTES } from "./catalog-import";
import type { Db } from "./db";
import { franchiseHits } from "./franchises";
import { keepBytes } from "./object-store";
import { checkPgPictureText } from "./safety";
import { clearSharedCache } from "./shared-cache";
import type { Gender } from "./showcase";
import { SHOW_CREATOR } from "./showcase-loops";
import { ensureShowCreator, shapeOf } from "./showcase-originals";

/** How many go up a day. */
export const ART_PER_DAY = 25;
export const ART_MAX_BYTES = PORTRAIT_MAX_BYTES;
export const ART_STYLE_IDS: readonly ArtStyle[] = ART_STYLES;
/** The served picture's longest side. */
const MAX_SIDE = 1152;

export type ArtInput = { file: string; title: string; style: ArtStyle; gender: Gender; model?: string | null; bytes: Buffer };
export type ArtResult = { ok: true; id: string; added: boolean } | { ok: false; status: number; error: string; message: string };

/** Keeps one picture, waiting to go up, if the PG check passes it. */
export async function addArt(db: Db, input: ArtInput): Promise<ArtResult> {
  const no = (status: number, error: string, message: string): ArtResult => ({ ok: false, status, error, message });
  const id = `art-${input.file.toLowerCase()}`;
  if ((await db.query(`select 1 from showcase_art where id = $1`, [id])).rows.length) return { ok: true, id, added: false };
  if (!checkPgPictureText({ title: input.title }).ok || franchiseHits({ title: input.title }).length) return no(422, "bad_title", "That title can't be on a public page.");
  if (input.bytes.length > ART_MAX_BYTES) return no(413, "too_big", `The picture is over ${ART_MAX_BYTES / 1024 / 1024} MB.`);
  if (!looksLikeImage(input.bytes)) return no(415, "not_an_image", "Send a WebP, PNG or JPEG.");
  let jpeg: { data: Buffer; info: { width: number; height: number } };
  try {
    jpeg = await sharp(input.bytes, { failOn: "error" }).rotate().resize(MAX_SIDE, MAX_SIDE, { fit: "inside", withoutEnlargement: true }).removeAlpha().jpeg({ quality: 86, mozjpeg: true }).toBuffer({ resolveWithObject: true });
  } catch {
    return no(415, "unreadable", "The picture couldn't be read.");
  }
  const v = await checkRating(db, { base64: jpeg.data.toString("base64"), mime: "image/jpeg" });
  if (!v.ok) return v.checked ? no(422, "not_pg", v.reason) : no(503, "check_failed", v.reason);
  if (v.rating !== "pg") return no(422, "not_pg", "the PG check: suggestive");
  const kept = await keepBytes("showcase-art", id, jpeg.data, "image/jpeg");
  const { rows } = await db.query(
    `insert into showcase_art (id, title, mime, data, object_key, content_rating, style, gender, model, aspect)
     values ($1, $2, 'image/jpeg', $3, $4, 'pg', $5, $6, $7, $8) on conflict (id) do nothing returning id`,
    [id, input.title, kept.data, kept.object_key, input.style, input.gender, input.model ?? null, shapeOf(jpeg.info.width, jpeg.info.height)],
  );
  return { ok: true, id, added: rows.length > 0 };
}

/**
 * Puts up the day's art: ART_PER_DAY less what went up in the last 20 hours (so the job run again the same day posts no
 * more), in an order that mixes the catalog's look-alike neighbours. `waiting`: how many are left.
 */
export async function releaseArt(db: Db, perDay = ART_PER_DAY): Promise<{ posted: number; waiting: number }> {
  const QUEUED = `from showcase_art a where not exists (select 1 from showcase_posts p where p.source = 'art' and p.media_id = a.id)`;
  const count = async (sql: string) => (await db.query<{ n: number }>(sql)).rows[0].n;
  const waiting = await count(`select count(*)::int as n ${QUEUED}`);
  if (!waiting) return { posted: 0, waiting: 0 };
  const today = await count(`select count(*)::int as n from showcase_posts where source = 'art' and created_at > now() - interval '20 hours'`);
  const room = Math.max(0, perDay - today);
  if (!room) return { posted: 0, waiting };
  await ensureShowCreator(db);
  const { rows } = await db.query(
    `insert into showcase_posts (id, owner_id, source, media_id, character_id, rating, medium, aspect, status, published_at, show_prompt)
     select 'post-' || a.id, $1, 'art', a.id, null, 'pg', 'picture', a.aspect, 'live', now(), false ${QUEUED} order by md5(a.id) limit $2
     on conflict (source, media_id) do nothing returning id`,
    [SHOW_CREATOR.user_id, room],
  );
  if (rows.length) clearSharedCache();
  return { posted: rows.length, waiting: waiting - rows.length };
}
