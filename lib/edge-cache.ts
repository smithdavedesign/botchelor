/**
 * Public show pages kept at Cloudflare's edge for a few minutes (2026-12-10, the Dec 9 site audit's item 6: "no edge
 * caching, one 1 vCPU instance"). Until now only files were cached there; every page was rendered by the one instance.
 *
 * What the app decides here, and Cloudflare's three rules carry out (docs/hosting.md "Rules at Cloudflare"):
 * - A page answer is marked `x-bz-edge: public` only when it is the same for everyone who would get it from the edge:
 *   a GET of a page on the PG show's list below, on the show's own host, with no query, no cookie of ours (signed in,
 *   a picked language or theme, the 18+ gate passed, a consent choice), not a bot, and not one of Next's own fetches.
 *   Cloudflare's Cache Response Rule caches a marked 200 for EDGE_SECONDS and leaves every other answer alone: Next
 *   says `private, no-store` on every page, so nothing unmarked is ever stored.
 * - What a marked page still depends on goes in `Vary` (added again after Next sets its own, lib/edge-vary.ts): the browser's languages (Accept-Language, which Cloudflare
 *   keys on after narrowing it to our eight) and where the visitor is (X-Bz-Place, the country and region Cloudflare's
 *   Request Header Transform Rule stamps on every request, read here from the same cf-ipcountry and cf-region-code the
 *   page reads). The place decides the consent banner (lib/consent.ts) and where After Dark isn't offered
 *   (lib/jurisdiction.ts), so a visitor in Texas never gets a copy made for California.
 * - The stamp is checked against those two headers: without the transform rule (or with a forged stamp) nothing is
 *   marked, so a missing rule caches nothing rather than the wrong thing.
 * - Cloudflare's Cache Rule makes only cookieless, query-less, non-bot page requests eligible (EDGE_RULE_EXPRESSION),
 *   so a signed-in visitor is never handed a stored copy even though the copy itself is anonymous.
 *
 * A cached hit never reaches this app, so the proxy's landing count (lib/landing.ts) can't see it: a marked page
 * carries EDGE_REQUEST_HEADER to the layout, which has the browser count the landing instead (app/EdgeLanding.tsx →
 * app/api/landing), and the proxy doesn't count those itself.
 */
import { splitLocalePath } from "./i18n/paths";

/** How long Cloudflare keeps a marked page (the Cache Response Rule's s-maxage). Five minutes: a date airs every ~10. */
export const EDGE_SECONDS = 300;

/** The response header Cloudflare's Cache Response Rule matches on. */
export const EDGE_MARK_HEADER = "x-bz-edge";
/**
 * The request header the proxy hands a marked page (never trusted from outside: the proxy drops it first). Not the
 * mark's own name: Next copies the proxy's response headers onto the request too, so "x-bz-edge" arrives as "public".
 */
export const EDGE_REQUEST_HEADER = "x-bz-edge-page";
/** The request header Cloudflare's Request Header Transform Rule sets: concat(ip.src.country, "-", ip.src.region_code). */
export const PLACE_HEADER = "x-bz-place";
/** What a marked page varies on, added to Next's own Vary. */
export const EDGE_VARY = "Accept-Language, X-Bz-Place";

/**
 * The pages that may be kept: the PG show's read-only pages that people land on. Every one is open without the 18+ gate
 * (proxy.ts isUngatedPath) and reads nothing of the visitor but the cookies, language and place handled above. A
 * prefix ending in "/" covers the pages under it, not itself. Pages with a form or a builder (create, step-in, tools,
 * import, vote, casting) and every After Dark, Companion, account or money page stay off this list.
 */
const EDGE_PAGES: ReadonlySet<string> = new Set([
  "/",
  "/watch",
  "/dates",
  "/characters",
  "/shows",
  "/seasons",
  "/reunion",
  "/house",
  "/hall-of-fame",
  "/calendar",
  "/faq",
  "/pricing",
  "/about",
  "/press",
  "/ai-dating-show",
  "/week",
]);
const EDGE_PREFIXES: readonly string[] = [
  "/characters/",
  "/episodes/",
  "/seasons/",
  "/shows/",
  "/couples/",
  "/creators/",
  "/guides/",
  "/alternatives/",
  "/ai-dating-show/",
  "/week/",
];

/** Whether a page's address (its /xx/ language version included) is one that may be kept at the edge. */
export function isEdgePage(pathname: string): boolean {
  const local = splitLocalePath(pathname);
  const path = local ? local.path : pathname;
  if (path.length > 1 && path.endsWith("/")) return false;
  return EDGE_PAGES.has(path) || EDGE_PREFIXES.some((p) => path.startsWith(p) && path.length > p.length);
}

/** Cookies that change a page: all of ours (bz_…) and the owner's do-not-count mark. Others (Google's _ga) don't. */
const PERSONAL_COOKIE = /(?:^|;\s*)(?:bz_[a-z_]*|repohq_notrack)=/;

/** Next's own requests for a page's data or a prefetch: never the page a visitor lands on. */
const NEXT_FETCH_HEADERS = ["rsc", "next-router-prefetch", "next-router-state-tree", "next-router-segment-prefetch", "next-action"];

/** The place stamp this request should carry, from the location headers the page itself reads; null without them. */
export function expectedPlace(headers: Headers): string | null {
  const country = headers.get("cf-ipcountry");
  if (!country) return null;
  return `${country}-${headers.get("cf-region-code") ?? ""}`;
}

export type EdgeRequest = {
  method: string;
  pathname: string;
  search: string;
  headers: Headers;
  /** The show's own host (not After Dark's, a preview or the platform address). */
  canonicalHost: boolean;
  /** lib/bots.ts detectBot found one. */
  bot: boolean;
};

/** Whether this page request's answer may be kept at the edge and handed to the next visitor like it. Pure. */
export function edgeCacheable(req: EdgeRequest): boolean {
  if (req.method !== "GET" || !req.canonicalHost || req.bot) return false;
  if (req.search !== "" && req.search !== "?") return false;
  if (!isEdgePage(req.pathname)) return false;
  const h = req.headers;
  if (PERSONAL_COOKIE.test(h.get("cookie") ?? "")) return false;
  if (h.has("authorization") || h.has("signature-agent")) return false;
  if (NEXT_FETCH_HEADERS.some((name) => h.has(name))) return false;
  if (/prefetch/i.test(h.get("sec-purpose") ?? h.get("purpose") ?? "")) return false;
  const place = expectedPlace(h);
  return place !== null && h.get(PLACE_HEADER) === place;
}

/**
 * Cloudflare's Cache Rule expression (Caching → Cache Rules, "Edit expression"), kept here so it's reviewed with the
 * code it relies on. It is wider than edgeCacheable (any page path): Cloudflare caches only what the app marks.
 * Bots are told apart by their user agent, as close to lib/bots.ts as Cloudflare's free rules allow; a bot it misses
 * gets the page a cookieless visitor gets.
 */
export const EDGE_RULE_EXPRESSION = [
  `(http.host eq "botchelor.com"`,
  `and http.request.method eq "GET"`,
  `and http.request.uri.query eq ""`,
  `and http.request.uri.path.extension eq ""`,
  `and not starts_with(http.request.uri.path, "/api/")`,
  `and not starts_with(http.request.uri.path, "/_next/")`,
  `and not starts_with(http.request.uri.path, "/after-dark")`,
  `and not http.cookie contains "bz_"`,
  `and not http.cookie contains "repohq_notrack"`,
  `and http.user_agent ne ""`,
  `and not lower(http.user_agent) contains "bot"`,
  `and not lower(http.user_agent) contains "crawl"`,
  `and not lower(http.user_agent) contains "spider"`,
  `and not lower(http.user_agent) contains "slurp"`,
  `and not lower(http.user_agent) contains "preview"`,
  `and not lower(http.user_agent) contains "facebookexternalhit"`,
  `and not lower(http.user_agent) contains "externalagent"`,
  `and not lower(http.user_agent) contains "whatsapp"`,
  `and not lower(http.user_agent) contains "headless"`,
  `and not lower(http.user_agent) contains "python"`,
  `and not lower(http.user_agent) contains "curl"`,
  `and not lower(http.user_agent) contains "wget"`,
  `and not lower(http.user_agent) contains "http"`,
  `and not lower(http.user_agent) contains "fetch"`,
  `and not lower(http.user_agent) contains "gpt"`,
  `and not lower(http.user_agent) contains "claude"`,
  `and not lower(http.user_agent) contains "anthropic"`,
  `and not lower(http.user_agent) contains "perplexity")`,
].join(" ");
