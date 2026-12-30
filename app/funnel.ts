/**
 * RepoHQ's funnel beacon: the owner's portfolio dashboard, whose growth loop reads it (idea-factory lib/growth.js).
 * `visit` once per browser session on any page, `activate` the first time this browser starts a date (the core
 * action, GROWTH.md), and `checkout` when someone clicks Buy, each with the page it happened on (beaconPath). A visit
 * from a shared episode link also carries its tag, `ref: "share"` (beaconRef).
 * Fire-and-forget POSTs with no cookies; RepoHQ keeps a keyed hash of the IP, never the address. Nothing is sent from
 * anything but the production build (isProductionBuild), from automated browsers, when localStorage "repohq:notrack" is
 * set (the owner's own browsers), or when the visitor declined analytics cookies.
 */
import { safeFrom } from "@/lib/age";
import { SIDES_REF } from "@/lib/both-sides-shared";
import { INVITE_PAGE, isInvitePath } from "@/lib/casting-invite-shared";
import { SHARE_REF } from "@/lib/episode-share";
import { REPORT_REF } from "@/lib/report-card";
import { SHARE_NEXT_REF } from "@/lib/share-next";

export const SIGNAL_URL = "https://idea-factory.1426davejobs.workers.dev/api/ideas/signal";
export const SLUG = "botchelor";
export type FunnelKind = "visit" | "activate" | "checkout";

export type FunnelContext = { production: boolean; webdriver: boolean; notrack: boolean; consentDenied: boolean };

/** The send-or-not decision, pure so it's tested on its own. */
export function shouldSend(ctx: FunnelContext): boolean {
  return ctx.production && !ctx.webdriver && !ctx.notrack && !ctx.consentDenied;
}

type BuildEnv = { NEXT_PUBLIC_DEPLOY_ENV?: string; NEXT_PUBLIC_VERCEL_ENV?: string };

/**
 * Whether this is the production build. The build says so first: NEXT_PUBLIC_DEPLOY_ENV (the Cloudflare build script
 * sets it to "production"), else Vercel's NEXT_PUBLIC_VERCEL_ENV. A build that sets neither (DigitalOcean's: lib/deploy.ts
 * reads its DEPLOY_ENV on the server) goes by what the server said, so the live site counts on any host.
 */
export function isProductionBuild(build: BuildEnv, serverSaysProduction: boolean): boolean {
  const declared = build.NEXT_PUBLIC_DEPLOY_ENV?.trim() || build.NEXT_PUBLIC_VERCEL_ENV?.trim();
  return declared ? declared === "production" : serverSaysProduction;
}

// Spelled out in full so Next inlines both into the browser bundle at build time.
const BUILD_ENV: BuildEnv = {
  NEXT_PUBLIC_DEPLOY_ENV: process.env.NEXT_PUBLIC_DEPLOY_ENV,
  NEXT_PUBLIC_VERCEL_ENV: process.env.NEXT_PUBLIC_VERCEL_ENV,
};

/** document.referrer only when it's another site (our own pages aren't a source), else null. */
export function externalReferrer(referrer: string, origin: string): string | null {
  if (!referrer) return null;
  try {
    return new URL(referrer).origin === origin ? null : referrer;
  } catch {
    return null;
  }
}

/**
 * The page an event counts for: this page, or on the 18+ gate the page the visitor was headed to (its `from`), so a
 * visitor from search who meets the gate first still counts for the page they came for. A ship name page counts as
 * /ship: its address holds the two names someone typed, and nothing typed goes to the beacon. A creator's casting
 * invite counts as /casting/invite: its address is a private code (lib/casting-invite-shared.ts).
 */
export function beaconPath(pathname: string, search = ""): string {
  let path = pathname;
  const from = pathname === "/gate" ? new URLSearchParams(search).get("from") : null;
  if (from) path = safeFrom(from).split(/[?#]/)[0] || "/";
  if (isInvitePath(path)) return INVITE_PAGE;
  return path === "/ship" || path.startsWith("/ship/") ? "/ship" : path;
}

/** A visit that starts on a creator's casting invite (lib/casting-invites.ts): its link carries no tag, the page is the tag. */
export const CASTING_INVITE_REF = "casting_invite";

/**
 * The tags a link may carry (?ref=…) and the only ones sent: an episode's share links (lib/episode-share.ts), a
 * creator's date link (`invite`, lib/date-invites.ts), a bring-a-friend double link (`double`, lib/double-links.ts) and
 * an owner's share of a date that went well (`owner`, lib/episode-share.ts), a date's report card (`report`,
 * lib/report-card.ts), an owner's "who should go next?" share of an aired date (`next`, lib/share-next.ts), a date's two sides (`sides`,
 * lib/both-sides.ts); and a casting invite's page, which tags
 * itself (`casting_invite`). Each becomes its own source (lib/engagement.ts sourceOf), so the weekly report can say
 * which kind of share brings people.
 */
export const BEACON_REFS: readonly string[] = [SHARE_REF, "invite", "double", "owner", CASTING_INVITE_REF, REPORT_REF, SHARE_NEXT_REF, SIDES_REF];

/**
 * The tag a visit came with: this page's ?ref, or on the 18+ gate the ?ref of the page the visitor was headed to (the
 * gate keeps it in `from`). Only a known tag, so nothing typed into an address reaches the beacon; otherwise a casting
 * invite's page tags itself, and anything else is null.
 */
export function beaconRef(pathname: string, search = ""): string | null {
  let query = search;
  let path = pathname;
  if (pathname === "/gate") {
    const from = new URLSearchParams(search).get("from");
    const target = from ? safeFrom(from).split("#")[0] : "";
    path = target.split("?")[0];
    query = target.split("?")[1] ?? "";
  }
  const ref = new URLSearchParams(query).get("ref");
  if (ref && BEACON_REFS.includes(ref)) return ref;
  return isInvitePath(path) ? CASTING_INVITE_REF : null;
}

/** Set by <FunnelBeacon> from the server: whether this is production, and this visitor's consent default. */
export type FunnelConfig = { production: boolean; consentDefault: boolean };
type FunnelWindow = Window & { __bzFunnel?: FunnelConfig };

export const NOTRACK_KEY = "repohq:notrack";

function context(): FunnelContext | null {
  const cfg = (window as FunnelWindow).__bzFunnel;
  if (!cfg) return null;
  // The owner's browser: the cookie middleware sets for ?repohq-notrack=1, or the older localStorage mark.
  let notrack = /(?:^|;\s*)repohq_notrack=1(?:;|$)/.test(document.cookie);
  try {
    notrack ||= Boolean(localStorage.getItem(NOTRACK_KEY));
  } catch {
    /* storage blocked: the cookie still counts */
  }
  // A choice made on the banner or the privacy page (lib/consent.ts) wins over the region's default.
  const stored = /(?:^|;\s*)bz_consent=(granted|denied)/.exec(document.cookie)?.[1];
  const granted = stored ? stored === "granted" : cfg.consentDefault;
  return { production: isProductionBuild(BUILD_ENV, cfg.production), webdriver: Boolean(navigator.webdriver), notrack, consentDenied: !granted };
}

/** Whether this browser may send analytics at all: the same rule as the beacon (app/engagement.ts uses it too). */
export function trackingAllowed(): boolean {
  try {
    const ctx = context();
    return Boolean(ctx && shouldSend(ctx));
  } catch {
    return false;
  }
}

export function configureFunnel(cfg: FunnelConfig): void {
  (window as FunnelWindow).__bzFunnel = cfg;
}

/** visit: once per browser session; activate: once per browser; checkout: every Buy click. */
const ONCE: Partial<Record<FunnelKind, "session" | "local">> = { visit: "session", activate: "local" };

export function sendFunnel(kind: FunnelKind): void {
  try {
    const ctx = context();
    if (!ctx || !shouldSend(ctx)) return;
    const once = ONCE[kind];
    const store = once === "session" ? sessionStorage : once === "local" ? localStorage : null;
    if (store) {
      if (store.getItem(`repohq:${kind}`)) return;
      store.setItem(`repohq:${kind}`, "1");
    }
    // Where a visit came from; a date started or a Buy click is counted as before.
    const ref = kind === "visit" ? beaconRef(location.pathname, location.search) : null;
    // text/plain keeps it a "simple" cross-origin request (no preflight), which keepalive needs in every browser;
    // RepoHQ parses the body as JSON either way.
    void fetch(SIGNAL_URL, {
      method: "POST",
      headers: { "content-type": "text/plain" },
      body: JSON.stringify({
        slug: SLUG,
        kind,
        path: beaconPath(location.pathname, location.search),
        referrer: externalReferrer(document.referrer, location.origin),
        ...(ref ? { ref } : {}),
      }),
      keepalive: true,
      credentials: "omit",
    }).catch(() => {});
  } catch {
    /* the beacon must never break the page */
  }
}

/** A hand on the page: a tap or a click, or a key. A scroll is not one: a script scrolls a page it never shows anyone. */
const HAND = ["pointerdown", "keydown"] as const;

/** How long a page has to be on screen before its visit counts (lib/engagement.ts calls anything shorter a glance). */
export const SEEN_MS = 2000;

/**
 * Whether a page that is going away was really looked at (pure): on screen for SEEN_MS in all, or scrolled. The test
 * our own analytics puts to a visitor's page_leave rows (lib/engagement.ts GLANCE_SQL).
 */
export function visitSeen(s: { visibleMs: number; scrolled: boolean }): boolean {
  return s.scrolled || s.visibleMs >= SEEN_MS;
}

/**
 * Sends this session's `visit` when our own analytics would count the visitor (lib/engagement.ts SEEN_FILTER), and at
 * no other time: at once for a hand on the page (HAND), else when the page is hidden or left having been on screen for
 * SEEN_MS or scrolled (visitSeen). Never on a timer.
 *
 * A load alone also comes from Chrome prerendering a page nobody opens, a link-preview fetcher with a browser's name
 * and a script that loads the page and quits. Our own analytics leaves those out as glances; RepoHQ's beacon counted
 * them, and on 2026-12-09 it showed 1,734 visitors for a week in which /admin/analytics had 54 new ones. From
 * 2026-12-21 the visit waited for two seconds on screen, which a script that loads a page and waits passes as a reader
 * does: RepoHQ still had 729 for the week to 12-23, 717 of them with no referrer, while the daily numbers for those
 * seven days added up to 51. What a script doesn't do is touch the page or tell us the page was left, and that is the
 * proof both counts now ask for. Returns the cleanup.
 */
export function sendVisitWhenSeen(): () => void {
  const doc = document as Document & { prerendering?: boolean };
  let visibleMs = 0;
  let since: number | null = null;
  let scrolled = false;
  let done = false;

  const onScreen = () => !doc.prerendering && document.visibilityState === "visible";

  const cleanup = () => {
    document.removeEventListener("visibilitychange", onVisibility);
    document.removeEventListener("prerenderingchange", onVisibility);
    document.removeEventListener("scroll", onScroll, true);
    window.removeEventListener("pagehide", onLeave);
    window.removeEventListener("pageshow", onVisibility);

    for (const e of HAND) document.removeEventListener(e, onHand, true);
  };

  const finish = () => {
    if (done) return;

    done = true;
    cleanup();
    sendFunnel("visit");
  };

  function onLeave() {
    if (since !== null) {
      visibleMs += Date.now() - since;
      since = null;
    }

    if (visitSeen({ visibleMs, scrolled })) finish();
  }

  function onVisibility() {
    if (!onScreen()) onLeave();
    else if (since === null) since = Date.now();
  }

  function onHand(e: Event) {
    if (e.isTrusted && onScreen()) finish();
  }

  function onScroll() {
    if (onScreen()) scrolled = true;
  }

  document.addEventListener("visibilitychange", onVisibility);
  document.addEventListener("prerenderingchange", onVisibility);
  document.addEventListener("scroll", onScroll, { capture: true, passive: true });
  // A tab closed while it is on screen says so here; one brought back from the back/forward cache starts its clock again.
  window.addEventListener("pagehide", onLeave);
  window.addEventListener("pageshow", onVisibility);

  for (const e of HAND) document.addEventListener(e, onHand, { capture: true, passive: true });

  onVisibility();

  return cleanup;
}
