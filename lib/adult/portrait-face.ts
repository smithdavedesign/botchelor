/**
 * The character's show portrait as their face in After Dark and the Studio (David, 2026-11-29: "we need to set the image
 * they have as their base look for all the characters we created … specifically their face").
 *
 * Before this, the face every picture kept (lib/adult/steering.ts faceReferenceId) was a baseline: one drawn from words
 * before #1158, a recast's, or an edit of the portrait that drifted from it. Now the portrait itself, the same pixels,
 * is kept as a dressed, PG baseline of theirs (provider `portrait`, `from_portrait` naming the portrait it is), and:
 *
 *  - it's the face a viewer keeps when they haven't picked one (it's picked for them as it's kept), and faceReferenceId's
 *    fallback puts it first, so a shoot's Picture 1, the face anchor, the identity pack and the nude baseline are all
 *    drawn from it;
 *  - a newer portrait replaces it: the old copy is superseded and the face picked from it moves to the new one.
 *
 * The portrait is the one showPortrait names (lib/adult/media.ts): a house character's photograph before the house look,
 * else their newest approved PG portrait a model drew, never an uploaded one (a real person's photo stays out). It is
 * already reviewed and dressed, so nothing is drawn and no tokens or monthly pictures are spent. Each viewer gets their
 * own copy, because After Dark's pictures are only ever shown to the viewer who owns them (lib/adult/media.ts viewableBy).
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Character } from "../character";
import type { Db } from "../db";
import { keepBytes } from "../object-store";
import { siteUrl } from "../site";
import { showPortrait } from "./media";
import { setFaceReference } from "./steering";

/** What a portrait copy is stored with: its provider, and the words its prompt says (read as dressed, lib/adult/attire.ts). */
export const PORTRAIT_PROVIDER = "portrait";
export const PORTRAIT_FACE_PROMPT = "Their show portrait, as it is: the face every picture of them keeps. Dressed, alone.";
/** A portrait bigger than this is not copied (the largest stored today are a few MB). */
const MAX_BYTES = 15 * 1024 * 1024;

type Bytes = { bytes: Buffer; mime: string };

function fromDataUrl(url: string): Bytes | null {
  const m = /^data:(image\/[a-z0-9.+-]+);base64,(.*)$/is.exec(url);
  return m ? { bytes: Buffer.from(m[2], "base64"), mime: m[1].toLowerCase() } : null;
}

async function fetched(url: string): Promise<Bytes | null> {
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) return null;
  const mime = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  if (!mime.startsWith("image/")) return null;
  return { bytes: Buffer.from(await res.arrayBuffer()), mime };
}

const CAST_FILE = /^\/cast\/[A-Za-z0-9_.-]+\.(webp|png|jpe?g)$/;
const MIME_OF: Record<string, string> = { webp: "image/webp", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg" };

/** The bytes of a portrait showPortrait named: `/api/assets/<id>` (the ledger row's own value) or a `/cast/` file. */
export async function portraitBytes(db: Db, portrait: string): Promise<Bytes | null> {
  if (CAST_FILE.test(portrait)) {
    const ext = portrait.split(".").pop()!.toLowerCase();
    const onDisk = await readFile(path.join(process.cwd(), "public", portrait)).catch(() => null);
    if (onDisk) return { bytes: onDisk, mime: MIME_OF[ext] };
    return fetched(new URL(portrait, siteUrl()).toString());
  }
  const id = /^\/api\/assets\/([^/?#]+)$/.exec(portrait)?.[1];
  if (!id) return null;
  const url = (await db.query<{ url: string | null }>(`select url from character_assets where id = $1`, [decodeURIComponent(id)])).rows[0]?.url;
  if (!url) return null;
  if (url.startsWith("data:")) return fromDataUrl(url);
  if (CAST_FILE.test(url)) return portraitBytes(db, url);
  if (/^https:\/\//i.test(url)) return fetched(url);
  return null;
}

/**
 * The viewer's copy of the character's show portrait, kept the first time it's needed (and again when the portrait
 * changes), and picked as their face when they have none picked. The copy's id, or null when the character has no
 * show portrait or it couldn't be read. Never throws for a missing portrait: the caller goes on as before.
 */
export async function ensurePortraitFace(db: Db, viewer: string, c: Pick<Character, "id">): Promise<string | null> {
  const portrait = await showPortrait(db, c as Character);
  if (!portrait) return null;
  const have = (
    await db.query<{ id: string }>(
      `select id from adult_images
        where owner_id = $1 and character_id = $2 and character_b is null and kind = 'baseline' and status = 'ready'
          and provider = $3 and from_portrait = $4 and superseded_by is null
        order by created_at desc limit 1`,
      [viewer, c.id, PORTRAIT_PROVIDER, portrait],
    )
  ).rows[0]?.id;
  if (have) {
    await pickIfNone(db, viewer, c.id, have);
    return have;
  }
  const file = await portraitBytes(db, portrait);
  if (!file || !file.bytes.length || file.bytes.length > MAX_BYTES) return null;
  const id = crypto.randomUUID();
  const kept = await keepBytes("after-dark", id, file.bytes, file.mime);
  await db.query(
    `insert into adult_images (id, owner_id, character_id, kind, prompt, mime, data, object_key, provider, fell_back, attire, content_rating, from_portrait)
     values ($1, $2, $3, 'baseline', $4, $5, $6, $7, $8, false, 'dressed', 'pg', $9)`,
    [id, viewer, c.id, PORTRAIT_FACE_PROMPT, file.mime, kept.data, kept.object_key, PORTRAIT_PROVIDER, portrait],
  );
  // An earlier portrait's copy: set aside for this one, and the face picked from it follows (the nude face goes with it,
  // as setFaceReference does for any new face: it was drawn from the old one).
  const old = (
    await db.query<{ id: string }>(
      `update adult_images set superseded_by = $3
        where owner_id = $1 and character_id = $2 and provider = $4 and kind = 'baseline' and id <> $3 and superseded_by is null
        returning id`,
      [viewer, c.id, id, PORTRAIT_PROVIDER],
    )
  ).rows.map((r) => r.id);
  if (old.length) {
    const moved = await db.query(`update adult_face_refs set image_id = $3, set_at = now() where owner_id = $1 and character_id = $2 and image_id = any($4) returning image_id`, [viewer, c.id, id, old]);
    if (moved.rows.length) await db.query(`delete from adult_nude_refs where owner_id = $1 and character_id = $2`, [viewer, c.id]);
  }
  await (await import("./media-tags")).tagNow(db, [id]);
  await pickIfNone(db, viewer, c.id, id);
  return id;
}

/** Picks the copy as the viewer's face when they haven't picked one (a face they picked themselves stays). */
async function pickIfNone(db: Db, viewer: string, characterId: string, id: string): Promise<void> {
  const picked = (
    await db.query<{ ok: boolean }>(
      `select true as ok from adult_face_refs f join adult_images i on i.id = f.image_id and i.status = 'ready' where f.owner_id = $1 and f.character_id = $2`,
      [viewer, characterId],
    )
  ).rows[0];
  if (!picked) await setFaceReference(db, viewer, characterId, id);
}
