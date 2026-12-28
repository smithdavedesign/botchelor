/**
 * The image-rights ledger (the competitor report's "don't forget image rights and moderation").
 *
 * Botchelor ships no hosted imagery: avatars and venue backdrops are drawn from character data, so
 * there is nothing to licence, credit or moderate. This module is the gate every later portrait,
 * expression or background has to come through — it records where an asset came from and refuses to
 * serve one a human has not approved. Reads are approved-only by construction: there is no function
 * here that returns a pending or rejected asset to a page.
 */
import { approvedPortraitSelect, portraitPathSql, withPortraits } from "./portrait-sql";
export { portraitPathSql, withPortraits };
import { markAiDataUrl } from "./ai-mark";
import { compactImageDataUrl } from "./compact-image";
import { ratingOf, type ContentRating } from "./content-rating";
import type { Db } from "./db";
import { keptForSql } from "./kept-files";
import { baseImageChanged } from "./adult/base-age";

export const ASSET_KINDS = ["portrait", "expression", "background", "decoration", "clip", "photo"] as const;
export type AssetKind = (typeof ASSET_KINDS)[number];

/** 'drawn' is what the app does today (generated from character data, no file). The rest need review. */
export const ASSET_SOURCE_TYPES = ["drawn", "generated", "uploaded", "licensed"] as const;
export type AssetSourceType = (typeof ASSET_SOURCE_TYPES)[number];

export const ASSET_REVIEW_STATUSES = ["pending", "approved", "rejected"] as const;
export type AssetReviewStatus = (typeof ASSET_REVIEW_STATUSES)[number];

export type CharacterAsset = {
  id: string;
  character_id: string | null;
  kind: AssetKind;
  source_type: AssetSourceType;
  source_model: string | null;
  prompt: string | null;
  prompt_version: string | null;
  seed: number | null;
  source_url: string | null;
  license_name: string | null;
  attribution: string | null;
  url: string | null;
  review_status: AssetReviewStatus;
  /** How explicit it is (lib/content-rating.ts): the serve gate reads only this. */
  content_rating: ContentRating;
};

/** An asset as it is first recorded: always pending, never servable until somebody approves it. */
export type NewAsset = {
  character_id?: string | null;
  kind: AssetKind;
  source_type: AssetSourceType;
  source_model?: string | null;
  prompt?: string | null;
  prompt_version?: string | null;
  seed?: number | null;
  source_url?: string | null;
  license_name?: string | null;
  attribution?: string | null;
  url?: string | null;
  /**
   * How explicit it is (lib/content-rating.ts). Required, so no caller lands on the schema's fail-closed `nsfw` by
   * forgetting it: a picture is `pg` only when its maker or a check says so.
   */
  content_rating: ContentRating;
};

const COLUMNS =
  "id, character_id, kind, source_type, source_model, prompt, prompt_version, seed::float8 as seed, source_url, license_name, attribution, url, review_status, content_rating";

/**
 * The provenance an asset cannot be stored without: a licensed asset has to name its source and
 * licence, a generated one its generator. The same rules are CHECK constraints in lib/db.ts, so a
 * direct insert can't get round them; this is the readable error for the caller.
 */
export function assetProvenanceError(asset: NewAsset): string | null {
  if (asset.source_type === "licensed" && !(asset.source_url && asset.license_name)) {
    return "a licensed asset needs source_url and license_name";
  }
  if (asset.source_type === "generated" && !asset.source_model) {
    return "a generated asset needs source_model (which generator made it)";
  }
  return null;
}

/** Records an asset as pending review. Throws if its provenance is incomplete. Returns its id. */
export async function recordAsset(db: Db, asset: NewAsset): Promise<string> {
  const problem = assetProvenanceError(asset);
  if (problem) throw new Error(`asset provenance: ${problem}`);
  const id = crypto.randomUUID();
  // A generated picture stored as a data URL (a BYOK or season portrait): a big PNG becomes a JPEG a tenth the size
  // (lib/compact-image.ts; 4.5 MB portraits kept the database off Neon's free plan), then carries the machine-readable
  // "AI-generated" mark from here on (lib/ai-mark.ts, EU AI Act Art. 50). Licensed pictures are stored as given.
  const url =
    asset.source_type === "generated" && asset.url ? markAiDataUrl((await compactImageDataUrl(asset.url)).url) : (asset.url ?? null);
  await db.query(
    `insert into character_assets (id, character_id, kind, source_type, source_model, prompt, prompt_version,
                                   seed, source_url, license_name, attribution, url, content_rating)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
    [
      id,
      asset.character_id ?? null,
      asset.kind,
      asset.source_type,
      asset.source_model ?? null,
      asset.prompt ?? null,
      asset.prompt_version ?? null,
      asset.seed ?? null,
      asset.source_url ?? null,
      asset.license_name ?? null,
      asset.attribution ?? null,
      url,
      // A value from untyped code that isn't a rating is stored as the strictest (lib/content-rating.ts).
      ratingOf(asset.content_rating),
    ],
  );
  return id;
}

/**
 * A human's decision on one asset. Approving needs a url to serve (enforced in the schema too). A portrait's decision can
 * change which one is the character's base image, so the over-18 flag is looked at again (lib/adult/base-age.ts).
 */
export async function reviewAsset(
  db: Db,
  id: string,
  status: Exclude<AssetReviewStatus, "pending">,
  note?: string,
): Promise<void> {
  const { rows } = await db.query<{ character_id: string | null; kind: string }>(
    "update character_assets set review_status = $2, reviewed_at = now(), reviewed_note = $3 where id = $1 returning character_id, kind",
    [id, status, note ?? null],
  );
  const portraitOf = rows[0]?.kind === "portrait" ? rows[0].character_id : null;
  if (portraitOf) await baseImageChanged(db, portraitOf);
}

/**
 * Gives an approved portrait nobody has to a character, when it was drawn from exactly this prompt (lib/draft-face.ts).
 * It becomes their base image, so the over-18 flag is looked at again. False when it's gone, taken or another drawing.
 */
export async function adoptPortrait(db: Db, id: string, characterId: string, drawnFrom: { prompt: string; promptVersion: string }): Promise<boolean> {
  const { rows } = await db.query(
    `update character_assets set character_id = $2
      where id = $1 and character_id is null and kind = 'portrait' and review_status = 'approved' and prompt = $3 and prompt_version = $4
      returning id`,
    [id, characterId, drawnFrom.prompt, drawnFrom.promptVersion],
  );

  if (!rows.length) return false;
  await baseImageChanged(db, characterId);

  return true;
}

/** The approved assets for a character (or the shared ones, with `null`). Never returns unreviewed rows. */
export async function listApprovedAssets(
  db: Db,
  characterId: string | null,
  kind?: AssetKind,
): Promise<CharacterAsset[]> {
  const { rows } = await db.query<CharacterAsset>(
    `select ${COLUMNS} from character_assets
      where review_status = 'approved'
        and (($1::text is null and character_id is null) or character_id = $1)
        and ($2::text is null or kind = $2)
      order by created_at`,
    [characterId, kind ?? null],
  );
  return rows;
}

/** One approved asset by id (for the serving route), or null if it's missing or not approved. */
/**
 * An approved asset's gate columns and where its file is, without the file itself: `url` is a base64 data URL for a
 * drawn portrait (megabytes of text), and a small copy (app/api/assets/[id] ?w=) is usually in the cache already.
 * Which kind of url it is comes from its first 16 characters: Postgres reads only the start of a stored value for
 * `left()`, but a `like` on the whole column unpacks all of it, every lookup (2026-11-22 audit: 77 buffers against 11).
 */
export type AssetHead = { id: string; character_id: string | null; content_rating: ContentRating; path: string | null; is_data: boolean } & KeptFor;

/** Who alone may open it, or null: everybody (lib/kept-files.ts). An account's id: for the gate, never in an answer. */
type KeptFor = { kept_for: string | null };

/**
 * With `width`, the small copy kept at that width rides along (`thumb`, null when there's none yet): one read where an
 * image request used to make two in a row, each a trip to the database (2026-11-22 audit: a page of faces with the CDN's
 * cache empty sent every one of them here). The bytes only leave once the gate allows it (app/api/assets/[id]).
 */
export async function getApprovedAssetHead(db: Db, id: string, width: number | null = null): Promise<(AssetHead & { thumb: Buffer | null }) | null> {
  const { rows } = await db.query<AssetHead & { thumb: Buffer | Uint8Array | null }>(
    `select a.id, a.character_id, a.content_rating, ${keptForSql("a.character_id")} as kept_for, case when left(a.url, 16) like 'data:%' then null else a.url end as path,
            (left(a.url, 16) like 'data:image/%') as is_data,
            case when $2::int is null then null else (select t.data from character_asset_thumbs t where t.asset_id = a.id and t.width = $2::int) end as thumb
       from character_assets a where a.id = $1 and a.review_status = 'approved'`,
    [id, width],
  );
  const r = rows[0];
  return r ? { ...r, thumb: r.thumb ? Buffer.from(r.thumb) : null } : null;
}

/** Keeps the small copy of an asset at `width` (character_asset_thumbs); getApprovedAssetHead reads it back. */
export async function keepAssetThumb(db: Db, id: string, width: number, data: Buffer): Promise<void> {
  await db.query(`insert into character_asset_thumbs (asset_id, width, data) values ($1, $2, $3) on conflict (asset_id, width) do nothing`, [id, width, data]);
}

export async function getApprovedAsset(db: Db, id: string): Promise<(CharacterAsset & KeptFor) | null> {
  const { rows } = await db.query<CharacterAsset & KeptFor>(
    `select ${COLUMNS}, ${keptForSql("character_assets.character_id")} as kept_for from character_assets where id = $1 and review_status = 'approved'`,
    [id],
  );
  return rows[0] ?? null;
}

/** The id of a character's newest approved portrait, or null. For rendering a generated avatar. */
export async function approvedPortraitId(db: Db, characterId: string): Promise<string | null> {
  const { rows } = await db.query<{ id: string }>(approvedPortraitSelect("$1"), [characterId]);
  return rows[0]?.id ?? null;
}

/**
 * A character's newest approved portrait as a data URL a share card (next/og) can embed, or null. Only PNG or
 * JPEG: the card's rasterizer draws a webp as nothing at all, so the card keeps the gradient tile for those (and
 * for the house cast, whose ledger rows point at /cast files). Never one that only its owner may open: a card is
 * anybody's.
 */
export async function approvedPortraitDataUrl(db: Db, characterId: string): Promise<string | null> {
  const id = await approvedPortraitId(db, characterId);
  const asset = id ? await getApprovedAsset(db, id) : null;
  return asset?.url && asset.kept_for === null && /^data:image\/(png|jpeg);base64,/.test(asset.url) ? asset.url : null;
}

/** A character's newest clip asset in ANY state (for the owner's status poll), or null. */
export async function latestClip(db: Db, characterId: string): Promise<CharacterAsset | null> {
  const { rows } = await db.query<CharacterAsset>(
    `select ${COLUMNS} from character_assets where character_id = $1 and kind = 'clip' order by created_at desc limit 1`,
    [characterId],
  );
  return rows[0] ?? null;
}

/** The id of a character's newest APPROVED pg clip, or null (for rendering the video on the public card). */
export async function approvedClipId(db: Db, characterId: string): Promise<string | null> {
  const { rows } = await db.query<{ id: string }>(
    `select id from character_assets
      where character_id = $1 and kind = 'clip' and review_status = 'approved' and url is not null and content_rating = 'pg'
      order by created_at desc limit 1`,
    [characterId],
  );
  return rows[0]?.id ?? null;
}

/**
 * Whether a character's newest approved clip is a playable video stored with us (a Veo clip, lib/video.ts) or
 * only a still (a clip from the retired Sora era, whose MP4 lived with OpenAI). Told from the url's first 16 characters,
 * so the video itself isn't read (getApprovedAssetHead).
 */
export async function approvedClipIsVideo(db: Db, clipId: string): Promise<boolean> {
  const { rows } = await db.query<{ video: boolean }>(`select left(url, 16) like 'data:video/mp4;%' as video from character_assets where id = $1`, [clipId]);
  return Boolean(rows[0]?.video);
}

/** Sets an asset's servable file + video reference (completing a clip) without changing its review state. */
export async function setAssetMedia(db: Db, id: string, url: string, sourceUrl?: string | null): Promise<void> {
  // Only ever a generated clip or its still: a still gets the AI mark (a video's is its route's headers).
  await db.query(`update character_assets set url = $2, source_url = coalesce($3, source_url) where id = $1`, [id, markAiDataUrl(url), sourceUrl ?? null]);
}

/** The credit line a licensed asset's licence requires, or null when no credit is owed. */
export const attributionLine = (asset: CharacterAsset): string | null =>
  asset.attribution ? `${asset.attribution}${asset.license_name ? ` (${asset.license_name})` : ""}` : null;
