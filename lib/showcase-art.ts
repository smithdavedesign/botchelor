/**
 * Original art on the showcase (David, 2026-12-07: "Can we add them to the showcase? Not as characters? But just original
 * assets"). The GPU catalog (lib/catalog-import.ts) had 850 pictures; 350 became characters, and ~490 were used up when
 * the drafts written for them read too much like someone already on the show. The pictures were fine: they go up here
 * as pictures of nobody in the cast, under the show's own handle (@botchelor), each with a short title from its tags.
 *
 *  - **In:** an admin upload from the Mac (POST /api/admin/showcase-art `add`), one picture at a time. Each is resized
 *    and asked the show's PG question (lib/adult/moderation.ts checkMedia "pg_image": no nudity, everyone clearly 18 or
 *    older). A refusal is kept as `refused` so the same file isn't asked about twice; a check that couldn't run keeps
 *    nothing, to be sent again. Its title is held to the show's own words (no franchise, nothing the PG lines refuse).
 *  - **Waiting:** the admin page (app/admin/showcase/art) shows what's waiting, to strike any before they go up.
 *  - **Up:** ART_PER_DAY a day on the daily job (or an admin's `post_now`), oldest first, so a few hundred at once
 *    don't bury people's newest posts. A post of one has no character (showcase_posts.character_id null, source 'art'):
 *    the feed shows its title where a name would be and nothing that leads to a profile, a date or a Studio.
 *  - **Down:** a strike takes a waiting one out, or a posted one off the showcase (as a moderator's removal).
 *  - **Made theirs** (David, 2026-12-08: "Make them yours"): someone opens /create?art=<id> from a posted picture and
 *    the character they save gets it as their approved PG portrait (claimArt), once: the first save wins, a later one
 *    gets a portrait drawn as usual. The post then shows that character, with their profile and a date.
 */
import sharp from "sharp";
import { checkMedia } from "./adult/moderation";
import { recordAsset, reviewAsset } from "./assets";
import { looksLikeImage, PORTRAIT_MAX_BYTES } from "./catalog-import";
import type { Db } from "./db";
import { franchiseHits, franchiseRefusal } from "./franchises";
import { keepBytes, readBytes } from "./object-store";
import { checkPgPictureText } from "./safety";
import { clearSharedCache } from "./shared-cache";
import { ensureShowCreator, shapeOf } from "./showcase-originals";
import { SHOW_CREATOR } from "./showcase-loops";

/** How many go up a day: about three weeks for the ~490 leftovers. */
export const ART_PER_DAY = 25;
/** A title's longest. */
export const ART_TITLE_MAX = 60;
/** The kinds of tag a picture may carry (the catalog's: its style, theme, setting, mood). */
export const ART_TAG_KINDS = ["style", "theme", "setting", "mood"] as const;
/** The served picture's longest side. */
const MAX_SIDE = 1280;

export type ArtTag = { kind: (typeof ART_TAG_KINDS)[number]; value: string };
type Fail = { ok: false; status: number; error: string; message: string };
const no = (status: number, error: string, message: string): Fail => ({ ok: false, status, error, message });

/** A title as it's kept: one line, trimmed, at most ART_TITLE_MAX. Pure. */
export function cleanTitle(title: string): string {
  return title.replace(/\s+/g, " ").trim().slice(0, ART_TITLE_MAX);
}

/**
 * Keeps one picture for the showcase, waiting for its day, if it passes the show's PG question. `source` is the catalog
 * file's name, so a picture is only ever kept once.
 */
export async function addArt(
  db: Db,
  input: { source: string; title: string; tags?: ArtTag[]; image: Buffer },
): Promise<{ ok: true; id: string; status: "waiting" | "refused"; reason?: string } | Fail> {
  const title = cleanTitle(input.title);
  if (!title) return no(422, "no_title", "Give it a title.");
  const tags = (input.tags ?? []).map((t) => ({ kind: t.kind, value: t.value.trim().slice(0, 40) })).filter((t) => t.value);
  const words = { title, tags: tags.map((t) => t.value) };
  if (!checkPgPictureText(words).ok) return no(422, "not_allowed", "That title or a tag crosses the show's lines.");
  const copy = franchiseRefusal(franchiseHits(words));
  if (copy) return no(422, "franchise", copy);
  if (input.image.length > PORTRAIT_MAX_BYTES) return no(413, "too_big", `The picture is over ${PORTRAIT_MAX_BYTES / 1024 / 1024} MB.`);
  if (!looksLikeImage(input.image)) return no(415, "not_an_image", "Send a WebP, PNG or JPEG.");
  const had = (await db.query<{ id: string; status: string }>(`select id, status from original_art where source = $1`, [input.source])).rows[0];
  if (had) return no(409, "already", `That picture is here already (${had.status}).`);
  let jpeg: Buffer;
  let aspect: string;
  try {
    const img = sharp(input.image, { failOn: "error" }).rotate().resize(MAX_SIDE, MAX_SIDE, { fit: "inside", withoutEnlargement: true }).removeAlpha();
    jpeg = await img.jpeg({ quality: 86, mozjpeg: true }).toBuffer();
    const meta = await sharp(jpeg).metadata();
    aspect = meta.width && meta.height ? shapeOf(meta.width, meta.height) : "3:4";
  } catch {
    return no(415, "unreadable", "The picture couldn't be read.");
  }
  // The show's PG question: no nudity, and anyone in it clearly an adult. A check that couldn't run keeps nothing.
  const v = await checkMedia(db, { base64: jpeg.toString("base64"), mime: "image/jpeg" }, "pg_image");
  if (!v.ok && (v.unavailable || v.paused)) return no(503, "check_unavailable", `The picture check couldn't run: ${v.reason}`);
  const id = crypto.randomUUID();
  if (!v.ok) {
    // Kept as refused, without its bytes: the same file isn't sent to the check again.
    await db.query(`insert into original_art (id, source, title, tags, mime, aspect, status, reason) values ($1, $2, $3, $4::jsonb, 'image/jpeg', $5, 'refused', $6) on conflict (source) do nothing`, [
      id, input.source, title, JSON.stringify(tags), aspect, v.reason.slice(0, 300),
    ]);
    return { ok: true, id, status: "refused", reason: v.reason };
  }
  const store = await keepBytes("studio-pg", id, jpeg, "image/jpeg");
  await db.query(
    `insert into original_art (id, source, title, tags, mime, data, object_key, aspect, content_rating, status)
     values ($1, $2, $3, $4::jsonb, 'image/jpeg', $5, $6, $7, 'pg', 'waiting') on conflict (source) do nothing`,
    [id, input.source, title, JSON.stringify(tags), store.data, store.object_key, aspect],
  );
  return { ok: true, id, status: "waiting" };
}

/**
 * Puts the next `limit` waiting pictures on the showcase, oldest kept first. Each is claimed before it's posted, so two
 * runs at once never post one twice.
 */
export async function postArt(db: Db, opts: { limit?: number } = {}): Promise<{ posted: number; left: number }> {
  await ensureShowCreator(db);
  const { rows } = await db.query<{ id: string; title: string; tags: ArtTag[]; aspect: string | null; content_rating: string }>(
    `update original_art a set status = 'posted'
      where a.id in (select id from original_art where status = 'waiting' order by created_at, id limit $1 for update skip locked)
      returning a.id, a.title, a.tags, a.aspect, a.content_rating`,
    [opts.limit ?? ART_PER_DAY],
  );
  for (const r of rows) {
    const postId = crypto.randomUUID();
    const tags = (r.tags ?? []).map((t) => ({ kind: t.kind, value: t.value }));
    const took = await db.query<{ id: string }>(
      `insert into showcase_posts (id, owner_id, source, media_id, character_id, character_b, rating, medium, aspect, title, tags, status, published_at, show_prompt)
       values ($1, $2, 'art', $3, null, null, $4, 'picture', $5, $6, $7::jsonb, 'live', now(), false)
       on conflict (source, media_id) do nothing returning id`,
      [postId, SHOW_CREATOR.user_id, r.id, r.content_rating, r.aspect, r.title, JSON.stringify(tags)],
    );
    if (took.rows.length) await db.query(`update original_art set post_id = $2 where id = $1`, [r.id, postId]);
  }
  if (rows.length) clearSharedCache();
  const left = (await db.query<{ n: number }>(`select count(*)::int as n from original_art where status = 'waiting'`)).rows[0].n;
  return { posted: rows.length, left };
}

/** Takes one out: a waiting one never goes up; a posted one comes off the showcase for good. */
export async function strikeArt(db: Db, id: string): Promise<boolean> {
  const r = (await db.query<{ post_id: string | null }>(`update original_art set status = 'struck' where id = $1 and status in ('waiting', 'posted') returning post_id`, [id])).rows[0];
  if (!r) return false;
  if (r.post_id) {
    await db.query(`update showcase_posts set status = 'removed' where id = $1`, [r.post_id]);
    clearSharedCache({ hard: true });
  }
  return true;
}

export type ArtRow = { id: string; source: string; title: string; status: string; reason: string | null; post_id: string | null; created_at: string };

/** What's here, for the admin page: the waiting first (in the order they'll go up), then the rest, newest first. */
export async function listArt(db: Db, limit = 600): Promise<{ rows: ArtRow[]; counts: Record<string, number> }> {
  const { rows } = await db.query<ArtRow & { created_at: Date }>(
    `select id, source, title, status, reason, post_id, created_at from original_art
      order by (status = 'waiting') desc, case when status = 'waiting' then created_at end asc, created_at desc, id limit $1`,
    [limit],
  );
  const counts = Object.fromEntries(
    (await db.query<{ status: string; n: number }>(`select status, count(*)::int as n from original_art group by 1`)).rows.map((r) => [r.status, r.n]),
  );
  return { rows: rows.map((r) => ({ ...r, created_at: new Date(r.created_at).toISOString() })), counts };
}

/** A waiting or refused picture's bytes, for the admin page only (a posted one is served by the showcase's own route). */
export async function artBytes(db: Db, id: string): Promise<{ mime: string; data: Buffer | Uint8Array | null; object_key: string | null } | null> {
  return (await db.query<{ mime: string; data: Buffer | Uint8Array | null; object_key: string | null }>(`select mime, data, object_key from original_art where id = $1`, [id])).rows[0] ?? null;
}

/** The model a claimed picture's portrait is recorded with: the GPU catalog's, like the imported characters'. */
export const ART_PORTRAIT_MODEL = "runpod-catalog";

/** A posted picture that's still free to make theirs, for the builder (/create?art=): its title and post. Null otherwise. */
export async function claimableArt(db: Db, id: string): Promise<{ id: string; title: string; post_id: string } | null> {
  return (
    (await db.query<{ id: string; title: string; post_id: string }>(
      `select a.id, a.title, a.post_id from original_art a join showcase_posts p on p.id = a.post_id
        where a.id = $1 and a.status = 'posted' and a.claimed_character is null and p.status = 'live' and not p.held`,
      [id],
    )).rows[0] ?? null
  );
}

/**
 * Makes a posted picture this new character's portrait (approved, PG), if it's still free: claimed first, so two saves
 * at once never both get it. Its post then shows the character. `taken`: someone got there first (or it's gone).
 */
export async function claimArt(db: Db, artId: string, characterId: string, ownerId: string): Promise<"claimed" | "taken"> {
  const row = (
    await db.query<{ post_id: string | null; title: string; mime: string; data: Buffer | Uint8Array | null; object_key: string | null }>(
      `update original_art a set claimed_by = $3, claimed_character = $2, claimed_at = now()
        where a.id = $1 and a.status = 'posted' and a.claimed_character is null
          and exists (select 1 from showcase_posts p where p.id = a.post_id and p.status = 'live' and not p.held)
        returning a.post_id, a.title, a.mime, a.data, a.object_key`,
      [artId, characterId, ownerId],
    )
  ).rows[0];
  if (!row) return "taken";
  const bytes = await readBytes(row);
  if (!bytes) {
    await db.query(`update original_art set claimed_by = null, claimed_character = null, claimed_at = null where id = $1`, [artId]);
    return "taken";
  }
  const assetId = await recordAsset(db, {
    character_id: characterId,
    kind: "portrait",
    source_type: "generated",
    source_model: ART_PORTRAIT_MODEL,
    prompt: `Original art "${row.title}", made theirs from the showcase`,
    url: `data:${row.mime};base64,${Buffer.from(bytes).toString("base64")}`,
    content_rating: "pg",
  });
  await reviewAsset(db, assetId, "approved", "Original art that passed the show's PG check, made theirs from the showcase");
  if (row.post_id) await db.query(`update showcase_posts set character_id = $2 where id = $1`, [row.post_id, characterId]);
  clearSharedCache();
  return "claimed";
}
