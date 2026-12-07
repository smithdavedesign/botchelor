/**
 * The Botchelor originals on the showcase (David, 2026-12-01: "can we add all of them to the showcase?"): each public
 * original's portrait, the safe picture the show drew for them, posted as a picture under the show's own handle
 * (@botchelor, lib/showcase-loops.ts SHOW_CREATOR), never a person's: the show promoting its own characters, as it does
 * the house cast's living portraits. None of the ~500 originals had a post; the living portraits (a paid clip each) last
 * ran on 2026-11-04.
 *
 *  - **What's posted:** their newest approved pg portrait, as it is: no model, no cost. It's copied into the PG Studio's
 *    pictures (owner the show) so the showcase serves, sizes and filters it like any other picture.
 *  - **When:** dated the day the character was made, so ~500 at once don't bury everyone else's newest; a new original
 *    goes up on the daily job (app/api/jobs/daily, growth) after its day, or an admin's run (POST /api/admin/showcase
 *    `post_originals`).
 *  - **Once each:** an original whose portrait is posted isn't again (a newer portrait doesn't replace it). One taken
 *    down by moderators stays down (lib/showcase.ts publish).
 */
import sharp from "sharp";
import type { Db } from "./db";
import { keepBytes } from "./object-store";
import { publish } from "./showcase";
import { SHOW_CREATOR } from "./showcase-loops";
import { logSoft } from "./soft";
import { pgShowsOwnSql } from "./studio/pg";

/** What a posted portrait's picture says it is (studio_pg_pictures.model): which asset it came from. */
export const PORTRAIT_MODEL_PREFIX = "portrait:";
/** How many a run posts: a copy and an insert each, no model call. */
export const ORIGINALS_PER_RUN = 120;

/** The shapes the showcase files pictures under (its Shape filter), nearest first by width over height. */
const SHAPES: [string, number][] = [["1:1", 1], ["4:5", 0.8], ["3:4", 0.75], ["2:3", 2 / 3], ["9:16", 9 / 16], ["4:3", 4 / 3], ["16:9", 16 / 9]];
export function shapeOf(width: number, height: number): string {
  const r = width / height;
  return SHAPES.reduce((best, s) => (Math.abs(s[1] - r) < Math.abs(best[1] - r) ? s : best))[0];
}

/** A data: URL's bytes and type, or null when it isn't one. */
function fromDataUrl(url: string): { bytes: Buffer; mime: string } | null {
  const m = /^data:(image\/[a-z+.-]+);base64,(.+)$/i.exec(url);
  return m ? { mime: m[1].toLowerCase(), bytes: Buffer.from(m[2], "base64") } : null;
}

/** The show's creator page, there before its first post. */
export async function ensureShowCreator(db: Db): Promise<void> {
  await db.query(`insert into creator_profiles (user_id, handle, display_name, bio) values ($1, $2, $3, $4) on conflict (user_id) do nothing`, [
    SHOW_CREATOR.user_id,
    SHOW_CREATOR.handle,
    SHOW_CREATOR.display_name,
    SHOW_CREATOR.bio,
  ]);
}

/**
 * Posts the portraits of the public originals that have none on the showcase yet, oldest made first, `limit` at most.
 * `skipped`: no portrait the show can copy (none approved and pg, or one kept somewhere other than the database).
 */
export async function postOriginalPortraits(db: Db, opts: { limit?: number } = {}): Promise<{ posted: number; skipped: number; failed: number }> {
  await ensureShowCreator(db);
  const { rows } = await db.query<{ id: string; name: string; created_at: Date; asset_id: string | null; url: string | null }>(
    `select c.id, c.name, c.created_at, a.id as asset_id, a.url
       from characters c
       left join lateral (
         select a.id, a.url from character_assets a
          where a.character_id = c.id and a.kind = 'portrait' and a.review_status = 'approved' and a.content_rating = 'pg' and a.url is not null
          order by a.created_at desc limit 1) a on true
      where not c.is_house and ${pgShowsOwnSql("c")}
        and not exists (select 1 from studio_pg_pictures g where g.owner_id = $1 and g.character_id = c.id and g.model like '${PORTRAIT_MODEL_PREFIX}%')
      order by c.created_at, c.id limit $2`,
    [SHOW_CREATOR.user_id, opts.limit ?? ORIGINALS_PER_RUN],
  );
  let posted = 0;
  let skipped = 0;
  let failed = 0;
  for (const r of rows) {
    const file = r.url ? fromDataUrl(r.url) : null;
    if (!file || !r.asset_id) {
      skipped++;
      continue;
    }
    try {
      const meta = await sharp(file.bytes, { failOn: "none" }).metadata();
      const aspect = meta.width && meta.height ? shapeOf(meta.width, meta.height) : "3:4";
      const pid = crypto.randomUUID();
      const store = await keepBytes("studio-pg", pid, file.bytes, file.mime);
      // Taken only if no other run got there first: a run outlives Cloudflare's 100 s, so a retried request or the daily
      // job can overlap one (2026-12-01: two overlapping admin runs posted 168 originals twice).
      const took = await db.query(
        `insert into studio_pg_pictures (id, owner_id, character_id, shoot_id, prompt, mime, data, object_key, content_rating, clothing, model, aspect, tags)
         select $1, $2, $3, null, $4, $5, $6, $7, 'pg', null, $8, $9, '[]'::jsonb
          where not exists (select 1 from studio_pg_pictures g where g.owner_id = $2 and g.character_id = $3 and g.model like '${PORTRAIT_MODEL_PREFIX}%')
         returning id`,
        [pid, SHOW_CREATOR.user_id, r.id, `${r.name}'s portrait`, file.mime, store.data, store.object_key, `${PORTRAIT_MODEL_PREFIX}${r.asset_id}`, aspect],
      );
      if (!took.rows.length) {
        skipped++;
        continue;
      }
      const out = await publish(db, SHOW_CREATOR.user_id, { source: "pg", media_id: pid, show_prompt: false });
      if (!out.ok) {
        failed++;
        continue;
      }
      // Dated the day they were made, among everyone's work from then (see the header).
      await db.query(`update showcase_posts set published_at = $2 where id = $1`, [out.post_id, r.created_at]);
      posted++;
    } catch (err) {
      logSoft(`showcase-originals: ${r.id}`, err);
      failed++;
    }
  }
  return { posted, skipped, failed };
}
