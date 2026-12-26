/**
 * The landing count: one `landing` line in the server's log for a page visit that arrived from somewhere, counted in
 * proxy.ts before any page or cookie banner. The engagement log (app/engagement.ts) waits for analytics consent, so a
 * visitor in the EEA, the UK or Switzerland who never clicks Allow is never in it, and a launch's readout ("Hacker News
 * brought N") undercounts by an unknown factor. This counts them without asking for anything: no cookie, no id, no
 * address, no device, no country, only where the visit came from and the page it landed on.
 *
 * A visit counts when its link is tagged (utm_source, or a share link's ?ref) or another site sent it (the Referer's
 * host). A page reached from one of our own pages, a link's prefetch, and the 18+ gate's hop (whose landing was counted
 * on the page it came for) don't. Read it from the runtime log: `"event":"landing"`, by `source` and `path`.
 */
import { normalizePath, sourceOf } from "./engagement";

/** The ?ref tags a share link carries (app/funnel.ts BEACON_REFS), the only ones counted. */
const REFS = new Set(["share", "invite", "double", "owner", "report", "next"]);
const UTM = /^[A-Za-z0-9 _.+-]{1,60}$/;

export type Landing = { source: string; path: string };

/** The referring site's host when it's another site's, else null (ours, a preview, localhost, or none). */
function outsideHost(referer: string | null, host: string): string | null {
  if (!referer) return null;
  let h: string;
  try {
    h = new URL(referer).hostname.toLowerCase();
  } catch {
    return null;
  }
  if (!h || h === host.toLowerCase().split(":")[0] || h === "localhost" || /(^|\.)botchelor\.com$/.test(h)) return null;
  return h;
}

/**
 * A link's prefetch or the router's own fetch: not a visit, as the page load it leads to is (or was) counted. Also how
 * the /meet front door (lib/meet-door.ts) knows not to deal one a door.
 */
export function prefetchOnly(h: Headers): boolean {
  return h.get("rsc") === "1" || Boolean(h.get("next-router-prefetch")) || /prefetch/i.test(h.get("sec-purpose") ?? h.get("purpose") ?? "");
}

/** The landing line for this page request, or null when it isn't one we count. Pure. */
export function landingOf(req: { pathname: string; search: URLSearchParams; headers: Headers; host: string }): Landing | null {
  const h = req.headers;
  if (prefetchOnly(h)) return null;
  if (req.pathname === "/gate" && req.search.has("from")) return null;
  const utm = req.search.get("utm_source")?.trim();
  const ref = req.search.get("ref");
  const refHost = outsideHost(h.get("referer"), req.host);
  const tagged = utm && UTM.test(utm) ? utm : null;
  const shared = ref && REFS.has(ref) ? ref : null;
  if (!tagged && !shared && !refHost) return null;
  return { source: sourceOf({ utm_source: tagged, ref: shared, ref_host: refHost }), path: normalizePath(req.pathname) };
}
