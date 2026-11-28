/**
 * Studio pictures to show off (the 2026-11-28 showcase pass, item 6): a strip of them on a character's page, and the
 * best ones on home. Only what anyone may see, the rule /studio's proof follows (lib/showcase.ts sameCharacterProof):
 * live, not held, rated pg, a picture from the PG Studio, a public character, a creator who isn't hidden. The best
 * first: the most liked, then the newest.
 */
import type { Db } from "./db";

export type StripPicture = { id: string; character_id: string; name: string; likes: number };

/** The tile-sized copy of a post's picture (lib/showcase.ts mediaHref, for a pg post). */
export const stripSrc = (postId: string): string => `/api/showcase/${encodeURIComponent(postId)}/media?size=tile`;

/** Where a tap on one goes: the reels, opened at it. */
export const stripHref = (postId: string): string => `/showcase/reels?start=${encodeURIComponent(postId)}`;

export async function studioStrip(db: Db, opts: { characterId?: string; limit?: number } = {}): Promise<StripPicture[]> {
  const limit = Math.max(1, Math.min(24, opts.limit ?? 8));
  const args: unknown[] = [limit];
  let one = "";
  if (opts.characterId) {
    args.push(opts.characterId);
    one = `and p.character_id = $2`;
  }
  // Away from a character's page, one picture per character comes first, so the strip is the cast, not one shoot.
  const { rows } = await db.query<StripPicture>(
    `select id, character_id, name, likes from (
       select p.id, p.character_id, c.name, p.published_at,
              (select count(*)::int from showcase_likes l where l.post_id = p.id) as likes
         from showcase_posts p
         join creator_profiles cp on cp.user_id = p.owner_id
         join characters c on c.id = p.character_id
        where p.status = 'live' and not p.held and p.rating = 'pg' and p.medium = 'picture' and p.source = 'pg'
          and not cp.hidden and c.visibility = 'public' ${one}) x
      order by ${opts.characterId ? "" : "row_number() over (partition by character_id order by likes desc, published_at desc nulls last, id), "}likes desc, published_at desc nulls last, id
      limit $1`,
    args,
  );
  return rows;
}
