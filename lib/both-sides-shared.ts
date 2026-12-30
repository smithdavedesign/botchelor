/**
 * Both sides of the date (lib/both-sides.ts): its addresses and its share tag, in a file with no imports, so the
 * browser's beacon (app/funnel.ts) and a client component can name them without shipping the show's text checks.
 */

/** The share tag on a both-sides link (app/funnel.ts BEACON_REFS, source sides_share in lib/engagement.ts). */
export const SIDES_REF = "sides";
export const bothSidesPath = (episodeId: string): string => `/episodes/${encodeURIComponent(episodeId)}/both-sides`;

/** What a share of it links to: the page, tagged so its visitors are told apart. */
export const sharedBothSidesPath = (episodeId: string): string => `${bothSidesPath(episodeId)}?ref=${SIDES_REF}`;

/**
 * Its share picture. `tag` names which tellings it draws (lib/both-sides.ts BothSides.tag): Cloudflare keeps a picture
 * for an hour whatever the app says, so when an owner keeps a side back the page links a new address at once.
 */
export const bothSidesImagePath = (episodeId: string, tag?: string): string => `/api/og/both-sides/${encodeURIComponent(episodeId)}${tag ? `?v=${encodeURIComponent(tag)}` : ""}`;

/** The date itself, from its both-sides page (the tag follows the visitor to the episode). */
export const episodeFromBothSides = (episodeId: string): string => `/episodes/${encodeURIComponent(episodeId)}?ref=${SIDES_REF}`;
