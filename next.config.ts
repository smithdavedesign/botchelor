import type { NextConfig } from "next";
import { AI_HEADERS, aiTextPageHeaders } from "./lib/ai-mark";
import { SECURITY_HEADERS } from "./lib/security-headers";
import { afterDarkNextConfig } from "./lib/after-dark-host";
import { siteUrl } from "./lib/site";
import { SEASON_MOVES, SHOW_WORD_REDIRECTS } from "./lib/site-redirects";

/** ffmpeg-static's binary and what Node needs to load the package (lib/media-tools/ffmpeg.ts). */
const FFMPEG = ["./node_modules/ffmpeg-static/ffmpeg", "./node_modules/ffmpeg-static/index.js", "./node_modules/ffmpeg-static/package.json"];
// The share cards' fonts (assets/fonts, read by lib/og-type.tsx): Fraunces and Inter as TTF, which next/og needs.
const OG_FONTS = ["./assets/fonts/*.ttf"];

const afterDark = afterDarkNextConfig(process.env, siteUrl(process.env));

/**
 * The cast's files (public/cast) are named for what they show (house-juniper-v5.webp, a loop's -a): a redrawn face gets
 * a new name, so a browser and the CDN keep each for a week. Next's default for public/ is max-age=0, which had every
 * page's faces checked again with the server (the 2026-11-22 audit: kept 4 hours, by Cloudflare's own default).
 */
const CAST_CACHE = "public, max-age=604800, stale-while-revalidate=86400";

/**
 * sitemap.xml: an hour in a browser and at the edge. Next sends a metadata route out with max-age=0, so Cloudflare expired
 * it at once and every crawler's fetch rebuilt about 130 KB on the server. The characters and dates in it are kept an
 * hour on the server already (lib/seo.ts cachedContentSitemap), so an hour more at the edge loses nothing worth having.
 * A Cache-Control set here is the one that goes out: Next leaves a route's own alone when one is already set.
 */
const SITEMAP_CACHE = "public, max-age=3600, s-maxage=3600";

/**
 * /making-of's share picture, kept like the site's own card (app/share-card.png/route.tsx): a day in a browser, a week at
 * the edge. Next's default for public/ is max-age=0, which sent every link preview of the page to the server. A new
 * picture needs a new name (or a purge) to show at once.
 */
const SHARE_PICTURE_CACHE = "public, max-age=86400, s-maxage=604800";

/**
 * The walkable town's baked art (public/town/art, written by `npm run town:art`): each file's name carries a hash of
 * its own pixels (scripts/town-art/bake.mjs), so new art is a new address and an old address never changes. A year, and
 * never asked for again. The version is in the name, not a query: the CDN skips its cache for any address with one.
 */
const TOWN_ART_CACHE = "public, max-age=31536000, immutable";

const nextConfig: NextConfig = {
  // PGlite (local fallback database) ships WASM files and must be loaded by Node, not bundled. ffmpeg-static is a path to
  // a binary (lib/media-tools/ffmpeg.ts), loaded by Node too.
  serverExternalPackages: ["@electric-sql/pglite", "ffmpeg-static"],
  // The ffmpeg binary (~75 MB) goes with the routes that run it: the moments route (lib/adult/moments.ts: a clip's
  // moments, the frame a clip keeps going from) and After Dark's exports (lib/media-tools/export.ts re-encodes clips).
  // lib/media-tools/ffmpeg.ts loads the package by a name made at run time, so the file tracer doesn't follow it into
  // every route (2026-10-26: it was in 236, and production's deploy ran out of disk).
  // public/ is served by the CDN, never read by a function; lib/media-tools/ffmpeg.ts's temp-folder reads made the
  // tracer copy all of it (about 3 MB) into every route that can reach ffmpeg (19, about 60 MB a deploy).
  outputFileTracingExcludes: { "/**": ["./public/**/*"] },
  outputFileTracingIncludes: {
    "/api/admin/after-dark/moments": FFMPEG,
    "/api/admin/after-dark/export": FFMPEG,
    // Publishing an episode joins the night's shots into one film (lib/adult/shorts.ts nightFilm → moments.ts joinClips).
    "/api/admin/after-dark/shorts": FFMPEG,
    // Living portraits (lib/showcase-loops.ts): three frames of each clip, cut for the PG check.
    "/api/admin/showcase/animate": FFMPEG,
    // The PG check on After Dark posts still rated explicit (lib/showcase-check.ts): three frames of each clip.
    "/api/jobs/showcase-check": FFMPEG,
    // A face kit's loop (lib/face-kit.ts collectFaceKits): three frames of it, cut for the PG check, as the page polls.
    "/api/face-kit": FFMPEG,
    // An audition tape as it lands (lib/audition-tape.ts collectTape): three frames of it for the PG check, and the banner
    // laid over it. The owner's panel asks here until the tape is kept, so this is the route that collects.
    "/api/characters/[id]/tape": FFMPEG,
    // The share cards' fonts (lib/og-type.tsx reads assets/fonts at run time): only the routes that draw a card.
    "/opengraph-image": OG_FONTS,
    "/share-card.png": OG_FONTS,
    "/**/opengraph-image": OG_FONTS,
    "/characters/[id]/moment.png": OG_FONTS,
    "/shows/botchelor/[slug]/poster.png": OG_FONTS,
    "/api/og/**": OG_FONTS,
  },
  // The house cast's portraits and the venue backdrops in public/cast were drawn by a model: they carry the XMP mark
  // (scripts/stamp-ai-marks.mjs) and go out with the same "AI-generated" headers as every other generated file
  // (lib/ai-mark.ts, EU AI Act Art. 50).
  // Every response carries the security headers (lib/security-headers.ts).
  headers: async () => [
    { source: "/:path*", headers: [...SECURITY_HEADERS] },
    // Pages that show generated text say so to programs too (lib/ai-mark.ts AI_TEXT_PAGES; /content-policy#ai).
    ...aiTextPageHeaders(),
    { source: "/cast/:file*", headers: [...Object.entries(AI_HEADERS).map(([key, value]) => ({ key, value })), { key: "Cache-Control", value: CAST_CACHE }] },
    // Drawn by code, not by a model, so no "AI-generated" headers here: only the long cache.
    { source: "/town/art/:file*", headers: [{ key: "Cache-Control", value: TOWN_ART_CACHE }] },
    { source: "/sitemap.xml", headers: [{ key: "Cache-Control", value: SITEMAP_CACHE }] },
    { source: "/making-of/share.jpg", headers: [{ key: "Cache-Control", value: SHARE_PICTURE_CACHE }] },
  ],
  // No "X-Powered-By: Next.js": it tells a scanner what to try and tells a visitor nothing.
  poweredByHeader: false,
  // Next's own image optimizer (/_next/image) loads sharp's CommonJS build on its first request, and loading it resets
  // libvips's cache to the default: these put back the limits the server starts with (lib/sharp-limits.ts).
  // globalNotFound: an address no route matches gets app/global-not-found.tsx, a page built once, instead of the site's
  // whole layout rendered for every scanner's guess (2026-11-22 load audit).
  experimental: { imgOptConcurrency: 1, imgOptOperationCache: false, globalNotFound: true },
  // After Dark on a host of its own (lib/after-dark-host.ts): adds nothing unless AFTER_DARK_ORIGIN is set at build time.
  ...afterDark,
  // The show's words as addresses (lib/site-redirects.ts), before After Dark's own moves.
  redirects: async () => [...SEASON_MOVES, ...SHOW_WORD_REDIRECTS, ...((await afterDark.redirects?.()) ?? [])],
};

export default nextConfig;
