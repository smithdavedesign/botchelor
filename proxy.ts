import { NextRequest, NextResponse } from "next/server";
import { afterDarkElsewhere, afterDarkOnly, afterDarkOrigin, afterDarkPageMove } from "@/lib/after-dark-host";
import { ADULT_COOKIE } from "@/lib/age";
import { PLACE_COOKIE, PLACE_TRIED_COOKIE, placeCookieFresh } from "@/lib/jurisdiction";
import { track } from "@/lib/analytics";
import { detectBot } from "@/lib/bots";
import { isLocalizedPath, LOCALE_HEADER, splitLocalePath } from "@/lib/i18n/paths";
import type { Locale } from "@/lib/i18n/locales";
import { landingOf } from "@/lib/landing";
import { countLanding } from "@/lib/landing-counts";
import { EDGE_MARK_HEADER, EDGE_REQUEST_HEADER, EDGE_VARY, edgeCacheable } from "@/lib/edge-cache";
import { showcaseSideMove } from "@/lib/showcase-paths";
import { CSP_REPORT_SAMPLE, cspEnforced, NONCE_HEADER, newNonce, reportOnlyPolicy } from "@/lib/security-headers";
import { OLD_HOSTS, requestHost, siteUrl } from "@/lib/site";
import { closedInStoreApp, hasStoreAppCookie, NOT_IN_APP_PATH, openedByStoreApp, STORE_APP_COOKIE, STORE_APP_HEADER, STORE_APP_VALUE } from "@/lib/store-app";
import { NOTRACK_COOKIE } from "@/lib/tracking";

/*
 * The site's other addresses (lib/site OLD_HOSTS: the old one and www). Their pages move permanently to the canonical
 * domain (siteUrl: botchelor.com), so search and players end up on one host. Only pages: the matcher below already
 * skips /api (the Stripe webhook is registered here and Stripe doesn't follow redirects; MCP clients POST, and
 * directories like Glama refuse a redirect to another host) and files (the Search Console and Bing verification files
 * keep the old property verified; /.well-known/glama.json proves www is ours). That's why www isn't a domain-level
 * redirect on Vercel: that would move /api too. Preview deployments have other hosts and never move.
 */
/** The identity cookies (lib/http: USER_COOKIE, SESSION_COOKIE), named here so every request doesn't load lib/http. */
const IDENTITY_COOKIES = ["bz_sess", "bz_uid"];

/** A page visit on the old host: a cookieless visitor (or crawler) moves for good; a player carries their identity. */
function moveToCanonical(req: NextRequest): NextResponse | null {
  const host = requestHost(req);
  if (!OLD_HOSTS.has(host)) return null;
  const canonical = siteUrl();
  const target = new URL(canonical).host;
  if (target === host || target.endsWith(".vercel.app") || target.startsWith("localhost")) return null;
  const to = `${req.nextUrl.pathname}${req.nextUrl.search}`;
  if (IDENTITY_COOKIES.some((c) => req.cookies.has(c))) {
    // Cookies are per host: hand who they are to the new host first (app/api/auth/carry). Temporary, per browser.
    const url = req.nextUrl.clone();
    url.pathname = "/api/auth/carry";
    url.search = "";
    url.searchParams.set("to", to);
    return NextResponse.redirect(url, 307);
  }
  return NextResponse.redirect(`${canonical}${to}`, 308);
}

/** robots.txt on a copy of the site: nothing to crawl here. */
const ROBOTS_KEEP_OUT = "User-agent: *\nDisallow: /\n";

/**
 * The show's app answers on more than its domain (2026-11-22 audit): its own DigitalOcean address
 * (botchelor-show-….ondigitalocean.app) reaches it without Cloudflare and served an indexable copy of every page, and
 * staging.botchelor.com points at it too (docs/hosting.md, DNS). The DigitalOcean address's pages move for good to the
 * canonical domain, path and query kept; its /api stays, as www's does (the matcher skips it, and DigitalOcean's health
 * check asks /api/health there). On any host but the canonical one, robots.txt keeps crawlers out of the copy. www and
 * the old address move first (moveToCanonical); After Dark's app keeps its own rules (moveForAfterDark). A server whose
 * address is this machine's (dev, tests, the harness) is left alone.
 */
function moveFromOtherHost(req: NextRequest): NextResponse | null {
  if (afterDarkOnly()) return null;
  const canonical = siteUrl();
  const target = new URL(canonical).host;
  const host = requestHost(req);
  if (host === target || /^(localhost|127\.0\.0\.1)(:|$)/.test(target)) return null;
  if (req.nextUrl.pathname === "/robots.txt") return new NextResponse(ROBOTS_KEEP_OUT, { headers: { "content-type": "text/plain; charset=utf-8" } });
  if (!host.endsWith(".ondigitalocean.app")) return null;
  return NextResponse.redirect(`${canonical}${req.nextUrl.pathname}${req.nextUrl.search}`, 308);
}

/**
 * After Dark on a host of its own (lib/after-dark-host.ts), off unless AFTER_DARK_ORIGIN is set. The show sends After
 * Dark's pages there (through its sign-in hop when there's an identity to bring); After Dark's host sends the show's
 * pages back and keeps crawlers out. Temporary redirects, so unsetting it is the whole way back.
 */
function moveForAfterDark(req: NextRequest): NextResponse | null {
  if (!afterDarkOrigin()) return null;
  const { pathname, search } = req.nextUrl;
  const move = afterDarkPageMove(pathname, search, {
    identity: IDENTITY_COOKIES.some((c) => req.cookies.has(c)),
    adult: req.cookies.get(ADULT_COOKIE)?.value === "1",
    bot: detectBot(req.headers.get("user-agent"), req.headers.get("signature-agent")) !== null,
    show: siteUrl(),
  });
  if (!move) return null;
  if ("robots" in move) return new NextResponse(move.robots, { headers: { "content-type": "text/plain; charset=utf-8" } });
  // A link's client-side fetch (RSC: its prefetch, or the navigation itself) can't follow a redirect to the other host:
  // the browser blocks it (CORS; David's console on ad.botchelor.com, 2026-10-31, for every Nav link). A plain answer
  // on this host instead: Next loads the page in full for anything that isn't its own kind of response, and that load
  // gets the redirect. Never cached, so a real page load still does. Next takes its `rsc` header off before middleware
  // sees it (#1037 missed that), so it's told by the browser's own: a fetch is `sec-fetch-dest: empty`, a page load
  // `document`.
  return fetchAnswer(req) ?? NextResponse.redirect(move.redirect, 307);
}

/**
 * The showcase's After Dark side lives on After Dark's own pages (lib/showcase-paths.ts; David, 2026-11-18: "consolidate
 * the after dark showcase in ad.botchelor"). An address that asks for it the old way (/showcase, its reels or a creator's
 * page with `?side=after_dark`: a shared reel, a bookmark, the reels' own side tabs and "See all") goes there, on either
 * host: from the show by After Dark's own move (its sign-in hop when there's an identity to bring), else on this host,
 * where Next follows a redirect within it in a link's fetch too. A 307 here rather than in the page: /showcase has a
 * loading screen, and a redirect from a page that's already streaming can only happen in the browser.
 */
function moveShowcaseSide(req: NextRequest): NextResponse | null {
  const to = showcaseSideMove(req.nextUrl.pathname, req.nextUrl.search);
  if (!to) return null;
  if (afterDarkElsewhere()) {
    const move = afterDarkPageMove(to.pathname, to.search, {
      identity: IDENTITY_COOKIES.some((c) => req.cookies.has(c)),
      adult: req.cookies.get(ADULT_COOKIE)?.value === "1",
      bot: detectBot(req.headers.get("user-agent"), req.headers.get("signature-agent")) !== null,
      show: siteUrl(),
    });
    if (move && "redirect" in move) return fetchAnswer(req) ?? NextResponse.redirect(move.redirect, 307);
  }
  const url = req.nextUrl.clone();
  url.pathname = to.pathname;
  url.search = to.search;
  return NextResponse.redirect(url, 307);
}

/**
 * A link's client-side fetch (RSC: its prefetch, or the navigation itself) can't follow a redirect to the other host:
 * the browser blocks it (CORS). A plain answer on this host instead: Next loads the page in full for anything that
 * isn't its own kind of response, and that load gets the redirect. Never cached, so a real page load still does.
 */
function fetchAnswer(req: NextRequest): NextResponse | null {
  if (req.headers.get("sec-fetch-dest") !== "empty" && req.headers.get("rsc") !== "1") return null;
  return new NextResponse("Moved to another host.", { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store", vary: "rsc, sec-fetch-dest" } });
}

/**
 * The agent-facing docs (and the crawler essentials). They're files, so the gate never applies to them, but
 * they're matched here so every fetch is counted: middleware runs before the CDN cache, so a cached hit still
 * counts. Track-only: these always pass straight through.
 */
const AGENT_DOCS: Record<string, string> = {
  "/llms.txt": "llms.txt",
  "/llm.txt": "llm.txt",
  "/llms-full.txt": "llms-full.txt",
  "/.well-known/mcp.json": "mcp.json",
  "/character.schema.json": "character.schema.json",
  "/skill.md": "skill.md",
  "/heartbeat.md": "heartbeat.md",
  "/skill.json": "skill.json",
  "/.well-known/agent-card.json": "agent-card.json",
  "/robots.txt": "robots.txt",
  "/sitemap.xml": "sitemap.xml",
};
const DOC_SOURCES = new Set(["llms.txt", "llms-full.txt", "mcp.json", "agents"]);
/**
 * The policy pages: no adult content, and a person reporting or cancelling shouldn't have to pass the 18+ gate first. The
 * company pages (2026-11-10) too: a journalist, a card processor's reviewer or a security researcher reads them without
 * ticking a box, and they hold nothing adult. How it's built (/about) and what it costs (/costs) with them: the press
 * kit and the footer's Company group link to both, and like the privacy notice they name After Dark's suppliers in
 * words only.
 */
/**
 * The PG show, open without the gate (David, 2026-11-14, reversing the 2026-10-16 "whole site gated" call): the pages a
 * spectator reads or a creator builds on hold no chat, no dating and no money. First the search landings (David,
 * 2026-11-11: the ship-name generator and the chemistry test, the ship pages they make, /alternatives), then the show
 * itself: aired dates, seasons, couples, characters and creators, the agents' pages, and the builder; and a creator's
 * casting invite (/casting/invite/<code>, lib/casting-invites.ts), opened like /casting. A prefix ending in "/" covers
 * the page itself and everything under it.
 *
 * What still meets the gate is every page that isn't on this list (an address that is no page goes to the not-found
 * page instead: APP_SECTIONS): the swipe deck, matches, messages and companions
 * (dating and chat), a step-in date once it's started, the shop, accounts, notifications, mixers, the double-date links, and every After Dark
 * page (/after-dark/, /admin/after-dark/, lib/after-dark-host.ts: the same rule on its own host). A link from an open
 * page into one of those still meets the gate. A creator attests in the builder instead: saving a character with its
 * 18+ box ticked sets this same cookie (app/api/characters/route.ts), so the gate never asks them again; stepping into
 * a date works the same way (app/api/step-in/route.ts: the start screen's box).
 */
// "/showcase/" since 2026-11-16 (David: the Gallery opens like the rest of the PG show). A visitor who hasn't signed in
// sees PG posts only there (lib/showcase.ts showcaseViewer), and nothing of After Dark's is on the show's side.
// "/graph/world/" since 2026-11-20: "X's world" (app/graph/world/[id]), a character's public ties, opens like /graph
// and the character page it hangs off, so a shared link isn't met by the gate.
export const UNGATED_PREFIXES: readonly string[] = [
  "/tools/",
  "/ship/",
  "/alternatives/",
  "/episodes/",
  "/seasons/",
  "/couples/",
  "/characters/",
  "/creators/",
  "/agents/",
  "/casting/invite/",
  "/showcase/",
  "/shows/",
  "/graph/world/",
  // How-to guides (2026-11-23: saving your Character.AI characters and chats), search landings like /alternatives.
  "/guides/",
  // The AI dating show landing and its numbers (2026-12-09): /ai-dating-show and /ai-dating-show/numbers.
  "/ai-dating-show/",
  // The Sunday recaps (lib/week-recap.ts): /week and /week/<id>, a cut of public PG dates the sitemap lists.
  "/week/",
  // The show's boards (2026-11-27): brackets of public characters voted on like /vote, and clubs of public characters
  // racing on their public dates. Their pages and each one's own page, all PG.
  "/tournaments/",
  "/clubs/",
  // The daily short's "Text Teo" address (2026-12-08, app/text/[who]/route.ts): a redirect to a character's page, which
  // is open above, so the gate doesn't stand between a clip's viewer and the page.
  "/text/",
  // "What's your type?" (2026-12-11, lib/type-quiz.ts): the quiz and its result, PG words about the PG house cast.
  "/quiz/",
  // Pawchelor (2026-12-11, lib/pawchelor.ts): a pet playdate with the house cast's pets, PG by construction.
  "/pawchelor/",
  // Practise a language with a companion (2026-12-11, lib/companion-practice.ts): the page that explains it, PG.
  "/language-practice/",
  // Dear Botchelor (2026-12-11, lib/advice.ts): the advice column and each published question, PG and hand-picked.
  "/dear-botchelor/",
  // The Botchelor Pod (2026-12-11, lib/pod.ts): the weekly recap podcast's pages and its feed, which podcast apps and
  // directories read with no cookie at all. PG words about dates that already aired.
  "/pod/",
  // The season novellas (2026-12-11, lib/novella.ts): PG books about the house cast.
  "/novella/",
  // Heartsease-on-Sea (2026-12-12, docs/PRDs/heartsease-world.md): the Awards, Swoon and the Pier Pressure tabloid, PG
  // words and pictures about dates that already aired (never an ending).
  "/awards/",
  "/swoon/",
  "/pier-pressure/",
  // The walkable town (2026-12-13, docs/PRDs/walkable-heartsease.md): the streets and who is out on them, PG words and
  // the show's own pictures, and /meet, which only redirects. Talking to someone asks for the 18+ answer (the Companion's own rule).
  "/town/",
  "/meet/",
  // A page for each neighbourhood (2026-12-31, lib/town-places.ts): who lives there, its landmarks and the dates held
  // there, PG words about the PG cast and never an ending.
  "/heartsease/",
  // The films of dates somebody bought (2026-12-31, lib/bought-films.ts): a shared one is a cut of a public PG date, and
  // the list is its reader's own.
  "/films/",
];

const UNGATED_PAGES: ReadonlySet<string> = new Set([
  // The PG show (2026-11-14): the front door, the feed and its tabs, the cast, the reunion, the house, casting, the vote, calls,
  // the import and the builder (the builder's own 18+ box is the attestation).
  "/",
  "/watch",
  // Everyone else's dates and the mixers: they were Watch's until 2026-12-08, as open as it is.
  "/dates",
  "/characters",
  "/reunion",
  "/shows",
  // My studio (app/studio/page.tsx): the Studio door. PG words for a visitor (the way in), an owner's own PG Studio otherwise.
  "/studio",
  "/house",
  // The Constellation (the House tab's map) and the reviews: show pages the footer and /house link to, missed when the
  // PG show opened (found 2026-11-17).
  "/graph",
  "/reviews",
  "/casting",
  "/vote",
  "/calls",
  "/import",
  "/create",
  "/agents",
  // Step into the date's cast picker and start screen (2026-11-15), opened as the builder was: its own "I'm 18 or
  // over" box is the answer, and starting a date sets this cookie. The date itself (/step-in/<id>) stays behind it.
  "/step-in",
  // The policy and company pages.
  "/terms",
  "/privacy",
  "/legal",
  "/content-policy",
  // How a crisis is handled: the open step-in start screen links here, so it opens like the other policy pages.
  "/safety",
  "/2257",
  "/report",
  "/cancel",
  // How to delete an account (app/delete-account/page.tsx): asked by someone who may not be able to sign in.
  "/delete-account",
  "/contact",
  "/press",
  "/faq",
  "/pricing",
  "/security",
  "/accessibility",
  "/about",
  "/costs",
  // Marketing in the open (2026-11-15): every channel and post and what it brought, like /costs.
  "/marketing",
  // The making of Botchelor (app/making-of, 2026-11-23): the site growing day by day, every picture from the PG show.
  "/making-of",
  // Everything on Botchelor (app/everything/page.tsx): the footer's old links in one list, nothing adult.
  "/everything",
  // The Sunday letter's own page, which the footer's sign-up links to ("What's in it"); its confirm and unsubscribe
  // links under /newsletter/ were already open.
  "/newsletter",
  // The show's all-time records and its schedule (lib/hall-of-fame.ts, lib/events-calendar.ts): public PG dates and
  // the PG show's nights only, never After Dark. The market stays behind the gate: it's money.
  "/hall-of-fame",
  "/calendar",
  // Guest spots (2026-12-11, lib/guest-requests.ts): the pitch to creators and its ask, PG and for people who have never been here.
  "/guest",
  // Where a page that sells something lands in the Google Play app (lib/store-app.ts).
  "/not-in-app",
]);

/**
 * The first part of the address of every page the app has (the folders under app/, but app/api): an address outside them
 * is no page at all, so it goes on to the not-found page instead of the 18+ gate (2026-11-30: a guessed link like
 * /how-its-built asked "Are you 18 or older?" before saying there's no such page). Every real page meets the gate as it
 * did. tests/gate-unknown-paths.test.ts holds this list to the app folder, so a new section can't be left off it.
 */
export const APP_SECTIONS: ReadonlySet<string> = new Set([
  ".well-known", "2257", "about", "accessibility", "account", "admin", "after-dark", "agents", "ai-dating-show", "alternatives",
  "calendar", "calendar.ics", "calls", "cancel", "cast", "casting", "character.schema.json", "characters", "chat",
  "clubs", "companion", "confessionals", "contact", "content-policy", "costs", "couples", "create", "creators",
  "date", "dates", "delete-account", "double", "doubles", "earnings", "email", "episodes", "everything", "faq", "feed", "feed.xml", "films", "gate",
  "graph", "guest", "guides", "hall-of-fame", "heartbeat.md", "house", "i18n", "import", "indexnow-key.txt", "invites", "leagues",
  "legal", "letters", "link", "llm.txt", "llms-full.txt", "llms.txt", "making-of", "market", "marketing", "matches",
  "messages", "mixers", "motion", "newsletter", "not-in-app", "notifications", "press", "pricing", "privacy", "prompts", "report",
  "reunion", "reviews", "safety", "seasons", "security", "share-card.png", "ship", "shop", "showcase", "shows",
  "skill.json", "skill.md", "stage", "step-in", "studio", "swipe", "terms", "tools", "tournaments", "ux", "vote",
  "quiz", "text", "watch", "week", "dear-botchelor", "pod", "your-season", "language-practice", "pawchelor", "novella",
  "awards", "swoon", "pier-pressure", "town", "meet", "heartsease",
]);

/**
 * Whether an address falls under one of the app's sections (APP_SECTIONS), the home page included. Read loosely, so a
 * real page is never let past the gate by its spelling: the section is %-decoded and lower-cased first, and one that
 * can't be decoded counts as the app's.
 */
export function isAppPath(pathname: string): boolean {
  const first = pathname.split("/")[1] ?? "";
  if (!first) return true;
  try {
    return APP_SECTIONS.has(decodeURIComponent(first).toLowerCase());
  } catch {
    return true;
  }
}

/**
 * A page anyone may open without the 18+ gate: the gate itself, the email and newsletter links, and the PG show (the
 * lists above). The sitemap lists only pages this lets through (lib/site.ts PUBLIC_PATHS, tests/seo-plumbing.test.ts).
 */
export function isUngatedPath(pathname: string): boolean {
  // A page's other languages (/es/watch, lib/i18n/paths.ts) open the same as the page itself.
  const local = splitLocalePath(pathname);
  if (local) return isUngatedPath(local.path);
  return (
    pathname === "/gate" ||
    pathname.startsWith("/email/") ||
    pathname.startsWith("/newsletter/") ||
    UNGATED_PAGES.has(pathname) ||
    UNGATED_PREFIXES.some((p) => pathname === p.slice(0, -1) || pathname.startsWith(p))
  );
}

/**
 * Botchelor is a fictional 18+ show. Its PG pages (the lists above) open to anyone; every other page redirects
 * to /gate until the visitor confirms they're 18 or older, and the choice is remembered for a year (lib/age.ts).
 * API routes, Next internals, static files (anything with a dot) and the link-preview image routes are never
 * gated, so agents and social unfurls always work; the agent docs above are matched only to be counted.
 *
 * Crawlers and AI agents (lib/bots.ts) go straight through: they can't tick a box, and the gate exists for
 * people. Each pass is logged as a `bot_visit` so we can see who's reading the show.
 */
/**
 * After Dark's own host has no location header it can trust, so it keeps the show's signed word for where the visitor
 * is (lib/place.ts), an hour at a time: a page visit without a fresh one goes through the sign-in hop, which brings it.
 * Bots never need one; a hop that just ran and couldn't bring one (bz_place_tried) isn't repeated, so it never loops.
 */
function renewPlace(req: NextRequest): NextResponse | null {
  if (!afterDarkOnly() || !req.nextUrl.pathname.startsWith("/after-dark")) return null;
  if (req.cookies.get(ADULT_COOKIE)?.value !== "1") return null; // the 18+ gate comes first
  if (placeCookieFresh(req.cookies.get(PLACE_COOKIE)?.value) || req.cookies.has(PLACE_TRIED_COOKIE)) return null;
  if (detectBot(req.headers.get("user-agent"), req.headers.get("signature-agent"))) return null;
  // The hop goes by the show's host, so a link's fetch gets the full load instead (2026-11-03: David's console, CORS on
  // every link in After Dark once the hour's place cookie had run out).
  const fetched = fetchAnswer(req);
  if (fetched) return fetched;
  const url = req.nextUrl.clone();
  url.pathname = "/api/auth/carry";
  url.search = "";
  url.searchParams.set("to", `${req.nextUrl.pathname}${req.nextUrl.search}`);
  return NextResponse.redirect(url, 307);
}

/**
 * A path whose %-escapes don't decode (one cut short, "%E0%A4%A") is a bad request, said here: past this point Next
 * decodes it to match a dynamic route, fails, and answers 500 (2026-11-22 audit). The matcher sends /api paths that
 * hold a "%" here for this check alone.
 */
export function badlyEncoded(pathname: string): boolean {
  if (!pathname.includes("%")) return false;
  try {
    decodeURIComponent(pathname);
    return false;
  } catch {
    return true;
  }
}

/** Whether this page request's answer may be kept at Cloudflare's edge (lib/edge-cache.ts edgeCacheable). */
function isEdgeRequest(req: NextRequest): boolean {
  if (afterDarkOnly() || fromStoreApp(req)) return false;
  return edgeCacheable({
    method: req.method,
    pathname: req.nextUrl.pathname,
    search: req.nextUrl.search,
    headers: req.headers,
    canonicalHost: requestHost(req) === new URL(siteUrl()).host,
    bot: detectBot(req.headers.get("user-agent"), req.headers.get("signature-agent")) !== null,
  });
}

/** Whether this page request is from the Google Play app (lib/store-app.ts): just opened by it, or known by its cookie. */
function fromStoreApp(req: NextRequest): boolean {
  return !afterDarkOnly() && (hasStoreAppCookie(req.headers.get("cookie")) || openedByStoreApp(req.nextUrl.searchParams, req.headers.get("referer")));
}

/** In the app, a page that sells something or leads to After Dark is closed: its address says so instead. */
function closeInStoreApp(req: NextRequest): NextResponse | null {
  if (!fromStoreApp(req)) return null;
  const { pathname } = req.nextUrl;
  if (!closedInStoreApp(splitLocalePath(pathname)?.path ?? pathname) && !showcaseSideMove(pathname, req.nextUrl.search)) return null;
  const url = req.nextUrl.clone();
  url.pathname = NOT_IN_APP_PATH;
  url.search = "";
  return NextResponse.redirect(url, 307);
}

export function proxy(req: NextRequest): NextResponse {
  const res = answer(req);
  // For the rest of the visit: a session cookie a script can read, since the same phone's Chrome takes it back
  // (lib/store-app.ts storeAppScript).
  if (!req.nextUrl.pathname.startsWith("/api/") && fromStoreApp(req) && !hasStoreAppCookie(req.headers.get("cookie"))) {
    res.cookies.set(STORE_APP_COOKIE, STORE_APP_VALUE, { path: "/", sameSite: "lax", secure: req.nextUrl.protocol === "https:" || req.headers.get("x-forwarded-proto") === "https" });
  }
  return res;
}

function answer(req: NextRequest): NextResponse {
  if (badlyEncoded(req.nextUrl.pathname)) {
    return new NextResponse("Bad request: that address isn't encoded properly.", { status: 400, headers: { "content-type": "text/plain; charset=utf-8" } });
  }
  // An /api path comes here only for that check (the matcher's "/api/(.*%.*)"): nothing below is for it.
  if (req.nextUrl.pathname.startsWith("/api/")) return NextResponse.next();
  const moved = moveToCanonical(req) ?? moveFromOtherHost(req) ?? closeInStoreApp(req) ?? moveShowcaseSide(req) ?? moveForAfterDark(req) ?? renewPlace(req);
  if (moved) return moved; // the query (?repohq-notrack=1 included) travels with it and is handled on arrival
  // Where the visit came from, counted with no cookie or id before any consent (lib/landing.ts); bots aren't visits, and
  // After Dark's own host isn't counted.
  // A page that may be kept at Cloudflare's edge (lib/edge-cache.ts): a cached hit never comes here, so its landing is
  // counted by the browser instead (app/EdgeLanding.tsx), on every load alike.
  const edge = isEdgeRequest(req);
  const landed = afterDarkOnly() || edge ? null : landingOf({ pathname: req.nextUrl.pathname, search: req.nextUrl.searchParams, headers: req.headers, host: requestHost(req) });
  if (landed && !detectBot(req.headers.get("user-agent"), req.headers.get("signature-agent"))) {
    track("landing", landed);
    countLanding(landed); // and kept, as numbers only (lib/landing-counts.ts)
  }
  const res = byLanguage(req, edge) ?? route(req, undefined, edge);
  // After Dark's own host stays out of search (lib/after-dark-host.ts); its robots.txt says so too.
  if (afterDarkOnly()) res.headers.set("x-robots-tag", "noindex, nofollow");
  // ?repohq-notrack=1 marks the owner's browser for RepoHQ's funnel (app/funnel.ts). Set on whatever goes out, the
  // 18+ gate's redirect included, so it sticks even before the gate is passed. 400 days: the most a browser keeps.
  if (req.nextUrl.searchParams.get("repohq-notrack") === "1") {
    res.cookies.set(NOTRACK_COOKIE, "1", { path: "/", maxAge: 60 * 60 * 24 * 400, sameSite: "lax", secure: true });
  }
  return res;
}

/**
 * A pair's page (a couple, their texts) at its one address, the lower id first, as a real 308 before anything renders:
 * those pages have a loading screen (loading.tsx), and a redirect from a page that's already streaming it can only
 * happen in the browser (2026-11-04 performance audit). The pages' own permanentRedirect stays as a fallback.
 */
export function canonicalPairPath(pathname: string): string | null {
  const m = /^\/(couples|messages)\/([^/]+)\/([^/]+)$/.exec(pathname);
  if (!m) return null;
  let a: string, b: string;
  try {
    [a, b] = [decodeURIComponent(m[2]), decodeURIComponent(m[3])];
  } catch {
    return null;
  }
  return a > b ? `/${m[1]}/${m[3]}/${m[2]}` : null;
}

/**
 * A page goes on with a nonce of its own and the policy built on it (lib/security-headers.ts): Report-Only, or enforced
 * when CSP_ENFORCE=1 (cspEnforced). Next reads the nonce from the policy on the request and puts it on its own scripts;
 * the layout puts it on its inline ones (NONCE_HEADER); the browser gets the same policy. Any policy the request came
 * with is dropped first: Next would read an enforced one before this.
 */
function onward(req: NextRequest, lang?: Locale, edge = false): NextResponse {
  const nonce = newNonce();
  const policy = reportOnlyPolicy(nonce, { report: Math.random() * CSP_REPORT_SAMPLE < 1 });
  const name = cspEnforced() ? "Content-Security-Policy" : "Content-Security-Policy-Report-Only";
  const headers = new Headers(req.headers);
  headers.delete("content-security-policy");
  headers.delete("content-security-policy-report-only");
  headers.set(name.toLowerCase(), policy);
  headers.set(NONCE_HEADER, nonce);
  // The address's language is the proxy's to say (byLanguage), never the request's.
  headers.delete(LOCALE_HEADER);
  if (lang) headers.set(LOCALE_HEADER, lang);
  // Whether this page may be kept at the edge is the proxy's to say (lib/edge-cache.ts), never the request's.
  headers.delete(EDGE_REQUEST_HEADER);
  if (edge) headers.set(EDGE_REQUEST_HEADER, "1");
  // Whether it's the Google Play app is the proxy's to say too (lib/store-app.ts).
  headers.delete(STORE_APP_HEADER);
  if (fromStoreApp(req)) headers.set(STORE_APP_HEADER, STORE_APP_VALUE);
  const res = lang ? NextResponse.rewrite(req.nextUrl, { request: { headers } }) : NextResponse.next({ request: { headers } });
  res.headers.set(name, policy);
  if (edge) {
    // Cloudflare's Cache Response Rule keeps a 200 carrying this mark. Next replaces this Vary with its own when it
    // renders the page; lib/edge-vary.ts adds EDGE_VARY back.
    res.headers.set(EDGE_MARK_HEADER, "public");
    res.headers.set("vary", EDGE_VARY);
  }
  return res;
}

/**
 * A page at its language's address (lib/i18n/paths.ts): /es/watch is /watch, read in Spanish. It goes through the same
 * route as the plain address (the gate, the bot count), then is served from that page with its language on the request.
 * /en/… and a page without an address per language move to the plain address (308), as does any of them on After Dark's
 * own host, which is English only. Null for every other path.
 */
function byLanguage(req: NextRequest, edge = false): NextResponse | null {
  const hit = splitLocalePath(req.nextUrl.pathname);
  if (!hit) return null;
  const plain = req.nextUrl.clone();
  plain.pathname = hit.path;
  if (hit.locale === "en" || !isLocalizedPath(hit.path) || afterDarkOnly()) return NextResponse.redirect(plain, 308);
  return route(new NextRequest(plain, { headers: req.headers, method: req.method }), hit.locale, edge);
}

function route(req: NextRequest, lang?: Locale, edge = false): NextResponse {
  const { pathname, search } = req.nextUrl;

  const pair = canonicalPairPath(pathname);
  if (pair) {
    const url = req.nextUrl.clone();
    url.pathname = pair;
    return NextResponse.redirect(url, 308);
  }

  const doc = AGENT_DOCS[pathname];
  if (doc) {
    const bot = detectBot(req.headers.get("user-agent"), req.headers.get("signature-agent"));
    const kind = bot?.kind ?? "unclassified";
    track("agent_doc_fetch", { doc, bot: bot?.name ?? null, kind });
    return NextResponse.next();
  }

  // A visit that began with an agent reading one of our docs (lib/tracking.ts agentLink): count it once,
  // on landing, before the gate, so the agent → visit step of the funnel is measurable.
  if (req.nextUrl.searchParams.get("utm_medium") === "ai_agent") {
    const raw = req.nextUrl.searchParams.get("utm_source") ?? "";
    const source = DOC_SOURCES.has(raw) ? raw : "other";
    track("agent_referral_visit", { source, path: pathname });
  }

  // The gate itself, unsubscribing from email (lib/email.ts), the Sunday letter's confirm and unsubscribe links
  // (lib/newsletter.ts), the PG show and the policy pages (UNGATED_PAGES, UNGATED_PREFIXES): watching, reading the
  // rules, leaving or complaining never takes a hurdle, and none of them holds anything adult.
  const open = isUngatedPath(pathname);
  const adult = req.cookies.get(ADULT_COOKIE)?.value === "1";

  // A crawler or agent carries no cookie: it passes everywhere, and each page it reads is counted (the agent funnel in
  // app/admin/analytics reads these), open pages included now that the show's are open.
  if (!adult) {
    const bot = detectBot(req.headers.get("user-agent"), req.headers.get("signature-agent"));
    if (bot) {
      track("bot_visit", { bot: bot.name, kind: bot.kind, path: pathname });
      return onward(req, lang);
    }
  }
  // No such page (outside every section the app has): straight on to the not-found page, never the gate first.
  if (open || adult || !isAppPath(pathname)) return onward(req, lang, edge && open);

  const url = req.nextUrl.clone();
  url.pathname = "/gate";
  url.search = "";
  // Remember where they were headed so confirming drops them back there, not just on the home page.
  url.searchParams.set("from", `${pathname}${search}`);
  return NextResponse.redirect(url);
}

export const config = {
  // Run on pages only: skip /api, Next internals, files with an extension, and the metadata image routes.
  // Plus the agent docs and crawler files, matched by exact path so they can be counted (never gated). The prompt
  // library's tag pages are named too: tag ids like "light.golden" have a dot, which the first rule takes for a file,
  // so those pages skipped the 18+ gate and the bot count (2026-11-22 audit).
  matcher: [
    "/((?!api|_next/static|_next/image|favicon.ico|.*\\..*|.*opengraph-image|.*icon|apple-icon).*)",
    "/prompts/tag/:path*",
    // An /api path with a %-escape in it, for the bad-encoding check only (badlyEncoded).
    "/api/(.*%.*)",
    "/llms.txt",
    "/llm.txt",
    "/llms-full.txt",
    "/.well-known/mcp.json",
    "/character.schema.json",
    "/skill.md",
    "/heartbeat.md",
    "/skill.json",
    "/.well-known/agent-card.json",
    "/robots.txt",
    "/sitemap.xml",
  ],
};
