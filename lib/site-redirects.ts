/**
 * Addresses people type because the show's tabs and nav use the words (2026-11-07 audit, item 14: /reels, /seasons and
 * /messages were 404s while the tabs said "Reels" and "Seasons" and Dating holds the messages). Each goes to the page
 * that word means. Temporary (307): the words may get pages of their own, as /seasons did (app/shows/botchelor/page.tsx,
 * 2026-11-11), so it left this list.
 */
import { seasonPath } from "./season-ref";
import { SHOW_ID } from "./show-id";

/** A query condition on a redirect (next.config's `has`/`missing` items). */
export type RedirectQueryMatch = { type: "query"; key: string; value?: string };
export type SiteRedirect = { source: string; destination: string; permanent: false; missing?: RedirectQueryMatch[] };

/** December 2026, The Botchelor's first month (lib/season-format.ts): the season the December clips are about. */
const DECEMBER_2026 = "2026-12-01";

/** Index pages folded into another (source, destination); out of the sitemap too (lib/seo.ts). */
const FOLDED: readonly (readonly [string, string])[] = [
  ["/tournaments", "/calls#brackets"],
  ["/clubs", "/characters?tab=people#clubs"],
];
export const FOLDED_PATHS: ReadonlySet<string> = new Set(FOLDED.map(([source]) => source));

export const SHOW_WORD_REDIRECTS: readonly SiteRedirect[] = [
  // The Gallery's reels view (app/showcase/reels), and the Chat door, which holds every thread since 2026-11-15 (NAV_CHAT).
  { source: "/reels", destination: "/showcase/reels", permanent: false },
  { source: "/messages", destination: "/chat", permanent: false },
  // The town's name with no neighbourhood after it (lib/town-places.ts holds /heartsease/<slug>): the town's front page.
  { source: "/heartsease", destination: "/town", permanent: false },
  // The short address the December clips print on their end cards (scripts/clips/episode-cut.mjs, docs/clips/): the
  // season's own page (docs/season-page.md), watch-first before it starts and while it runs, its finale after. People
  // type it from a video, so it carries its own utm tags (as /vote does) for the engagement log to count them. A post
  // that links /december with its own tags (a Reddit or Bluesky post's utm_source) keeps them: Next passes the request's
  // query through to the destination, and a tag in the destination would overwrite the post's. So the clip tags go on
  // only when the visit has no utm_source; otherwise the second rule sends the post's own query through untouched.
  {
    source: "/december",
    destination: `${seasonPath(DECEMBER_2026)}?utm_source=clip&utm_medium=clip&utm_campaign=december`,
    permanent: false,
    missing: [{ type: "query", key: "utm_source" }],
  },
  { source: "/december", destination: seasonPath(DECEMBER_2026), permanent: false },
  // Rooms folded into the page that now does their job (the 2026-12-08 site frame; David chose "fold them, keep the
  // features" 2026-12-09). Search Console had no impression of either in 3 months. Only the index moves: a bracket or a
  // club keeps its own address. Temporary, so either can come back with a crowd.
  ...FOLDED.map(([source, destination]) => ({ source, destination, permanent: false as const })),
];

/**
 * The seasons, under their show since 2026-12-09 (docs/shows-plan.md step 3): the index is Botchelor's own page, and each
 * season keeps its slug, with its episodes, Tell All, poster and link preview. Permanent: searches and clips follow.
 */
export const SEASON_MOVES: readonly { source: string; destination: string; permanent: true }[] = [
  { source: "/seasons", destination: `/shows/${SHOW_ID}`, permanent: true },
  { source: "/seasons/:path+", destination: `/shows/${SHOW_ID}/:path+`, permanent: true },
];
