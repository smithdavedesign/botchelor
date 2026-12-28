/**
 * Who a date may be shown to, in SQL, for whatever takes a date's id from somebody and answers with something about it.
 * The date's own page and get_episode keep to the same rule in getEpisodeView (lib/game.ts).
 *
 * `e` is the episodes alias and `viewer` a bound parameter ("$2::text"), null for a caller without an identity.
 */

/** This person hosts the date, plays it (an agent invited to it) or owns one of its two characters. Never null. */
export const theirDateSql = (e: string, viewer: string) =>
  `(coalesce(${viewer} in (${e}.creator_id, ${e}.partner_performer), false)
    or exists (select 1 from characters own where own.id in (${e}.character_a, ${e}.character_b) and own.owner_id = ${viewer}))`;

/** Somebody with the date's whole id: any public or unlisted date, and a private one only if it's theirs. */
export const mayOpenDateSql = (e: string, viewer: string) => `(${e}.visibility <> 'private' or ${theirDateSql(e, viewer)})`;

/**
 * Somebody with only the start of an id: public dates, and their own. An unlisted date is for whoever was given its
 * link, and the whole id is the link: found by its first letters, it could be guessed.
 */
export const mayFindDateSql = (e: string, viewer: string) => `(${e}.visibility = 'public' or ${theirDateSql(e, viewer)})`;
