/**
 * Site engagement: every page view, click, scroll and conversion from the browser beacon (app/engagement.ts), stored in
 * `web_events` (lib/db.ts) so the admin page can read it (app/admin/analytics, the Engagement tab). David, 2026-10-31:
 * "track all engagements across the site, get us ready for first visitors and tracking".
 *
 * First-party and small: a random browser id, a per-visit session id, the path with its ids replaced, and props that
 * are enums, labels of our own buttons and counts. Never anything a person typed, never a full referrer URL (its host
 * becomes a source), never an IP. The browser sends nothing from automated browsers, the owner's own, previews, or when
 * analytics cookies are turned off (app/funnel.ts trackingAllowed); this file drops bots and malformed rows again.
 */
import { INVITE_PAGE, isInvitePath } from "./casting-invite-shared";
import { addDays, daysBetween } from "./chart";
import type { Db } from "./db";
import { eventName } from "./event-name";
import { MEET_ARRIVAL_PATTERN } from "./landing-counts";
import { loadOurIds } from "./our-traffic";

/** The most events one beacon may carry; the browser flushes every few seconds, so a real batch is far smaller. */
export const MAX_BATCH = 25;
/** Per browser per process: enough for a long, busy visit, not for a script. */
export const MAX_PER_WINDOW = 400;
const WINDOW_MS = 10 * 60_000;
const MAX_PROPS = 12;
const MAX_TEXT = 80;

const PROP_KEY = /^[a-z][a-z0-9_]{0,31}$/;
const ID = /^[A-Za-z0-9-]{8,64}$/;
const UTM = /^[A-Za-z0-9 _.+-]{1,60}$/;

/** One event as the browser sends it. */
export type BeaconEvent = { e: string; path: string; props?: Record<string, unknown>; t?: number };
/** Where this visit came from, the same on every event of the session. */
export type BeaconSource = { ref_host?: string | null; utm_source?: string | null; utm_medium?: string | null; utm_campaign?: string | null; utm_content?: string | null; ref?: string | null };
export type Beacon = { v: string; s: string; src?: BeaconSource; events: BeaconEvent[] };

export type CleanEvent = { event: string; path: string; props: Record<string, string | number | boolean>; at: Date };
export type CleanBeacon = {
  visitor: string;
  session: string;
  source: string;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  utm_content: string | null;
  events: CleanEvent[];
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A path as the dashboards count it: no query or hash, every id replaced by :id (so /characters/<uuid> is one page),
 * a ship-name page as /ship (its address holds the names someone typed), a casting invite as /casting/invite (its
 * address is a private code), at most 120 characters.
 */
export function normalizePath(raw: string): string {
  let path = String(raw ?? "").split(/[?#]/)[0] || "/";
  if (!path.startsWith("/")) path = `/${path}`;
  if (path === "/ship" || path.startsWith("/ship/")) return "/ship";
  if (isInvitePath(path)) return INVITE_PAGE;
  const parts = path.split("/").map((seg) => {
    if (!seg) return seg;
    let s = seg;
    try {
      s = decodeURIComponent(seg);
    } catch {
      /* keep as sent */
    }
    // A uuid, a number, a long token, or a slug ending in an id (name-<6+ hex/digits>) is an id.
    if (UUID.test(s) || /^\d+$/.test(s) || /^[A-Za-z0-9_-]{20,}$/.test(s) || /-[0-9a-f]{6,}$/i.test(s)) return ":id";
    return s.toLowerCase().replace(/[^a-z0-9._~-]/g, "").slice(0, 40) || ":id";
  });

  // From the first closing slash alone: 32 KB of them with a letter after took 2 s, on a route that needs no session (2026-12-27).
  const out = parts.join("/").replace(/(?<!\/)\/+$/, "") || "/";
  return out.slice(0, 120);
}

/** The props kept: up to 12, lowercase keys, strings cut to 80 characters, finite numbers, booleans. */
export function cleanProps(raw: unknown): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (Object.keys(out).length >= MAX_PROPS) break;
    if (!PROP_KEY.test(k)) continue;
    if (typeof v === "boolean") out[k] = v;
    else if (typeof v === "number" && Number.isFinite(v)) out[k] = Math.round(v * 100) / 100;
    else if (typeof v === "string") {
      const s = v.replace(/\s+/g, " ").trim().slice(0, MAX_TEXT);
      if (s) out[k] = k === "to" ? normalizePath(s) : s;
    }
  }
  return out;
}

/** Referrer hosts we name; anything else is "other", and no referrer is "direct". */
const SOURCES: [RegExp, string][] = [
  [/(^|\.)google\./, "google"],
  [/(^|\.)bing\.com$/, "bing"],
  [/(^|\.)duckduckgo\.com$/, "duckduckgo"],
  [/(^|\.)(yahoo|yandex|ecosia|brave)\./, "search_other"],
  [/(^|\.)reddit\.com$|^redd\.it$/, "reddit"],
  [/(^|\.)(x|twitter)\.com$|^t\.co$/, "x"],
  [/(^|\.)bsky\.(app|social)$/, "bluesky"],
  [/(^|\.)discord(app)?\.(com|gg)$/, "discord"],
  [/(^|\.)(facebook|fb)\.com$|^l\.facebook\.com$/, "facebook"],
  [/(^|\.)instagram\.com$/, "instagram"],
  [/(^|\.)tiktok\.com$/, "tiktok"],
  [/(^|\.)(youtube\.com|youtu\.be)$/, "youtube"],
  [/(^|\.)tumblr\.com$/, "tumblr"],
  [/(^|\.)(chatgpt\.com|openai\.com)$/, "chatgpt"],
  [/(^|\.)perplexity\.ai$/, "perplexity"],
  [/(^|\.)claude\.ai$/, "claude"],
  [/(^|\.)news\.ycombinator\.com$/, "hacker_news"],
  [/(^|\.)producthunt\.com$/, "product_hunt"],
  [/(^|\.)github\.com$/, "github"],
  // The directories and launch boards the show is listed on: each its own source, so a listing that sends people shows
  // up by name instead of in "other" (2026-11-28: every directory landed as "other").
  [/(^|\.)toolradar\.com$/, "toolradar"],
  [/(^|\.)launchnest\.io$/, "launchnest"],
  [/(^|\.)saascity\.io$/, "saascity"],
  [/(^|\.)serverdex\.io$/, "serverdex"],
  [/(^|\.)saashub\.com$/, "saashub"],
  [/(^|\.)uneed\.best$/, "uneed"],
  [/(^|\.)peerlist\.io$/, "peerlist"],
  [/(^|\.)devhunt\.org$/, "devhunt"],
  [/(^|\.)neuronfeed\.com$/, "neuronfeed"],
  [/(^|\.)insidr\.ai$/, "insidr"],
  [/(^|\.)futuretools\.io$/, "futuretools"],
  [/(^|\.)smithery\.ai$/, "smithery"],
  [/(^|\.)mcpmarket\.com$/, "mcpmarket"],
  [/(^|\.)mcp\.so$/, "mcp_so"],
  [/(^|\.)glama\.ai$/, "glama"],
  [/(^|\.)lobehub\.com$/, "lobehub"],
  [/(^|\.)pulsemcp\.com$/, "pulsemcp"],
  // Where people who make characters talk, and the networks a launch post goes out on.
  [/(^|\.)chub\.ai$/, "chub"],
  [/(^|\.)threads\.(net|com)$/, "threads"],
  [/(^|\.)linkedin\.com$|^lnkd\.in$/, "linkedin"],
];

/**
 * A link's ?ref tag (app/funnel.ts BEACON_REFS) as a source: which kind of share the visitor followed. A visit that
 * starts on a creator's casting invite (lib/casting-invites.ts) is the "invite" source: which invites became applicants.
 */
const REF_SOURCES: Readonly<Record<string, string>> = { share: "share_link", invite: "date_link", double: "double_link", owner: "owner_share", casting_invite: "invite", report: "report_share", next: "next_share", sides: "sides_share" };

/**
 * Tagged links spelled another way than the referrer's name for the same site, so one launch doesn't land in two
 * buckets (2026-11-28: PRODUCTHUNT.md tags `utm_source=producthunt` while Product Hunt's referrer reads `product_hunt`;
 * `hn` vs `hacker_news`; `chatgpt.com` vs `chatgpt`). Applied to the cleaned, lower-cased tag; anything else stays as
 * written.
 */
const UTM_ALIASES: Readonly<Record<string, string>> = {
  hn: "hacker_news", hackernews: "hacker_news", "hacker-news": "hacker_news", ycombinator: "hacker_news", "news.ycombinator.com": "hacker_news",
  producthunt: "product_hunt", "product-hunt": "product_hunt", ph: "product_hunt", "producthunt.com": "product_hunt",
  "chatgpt.com": "chatgpt", openai: "chatgpt",
  "reddit.com": "reddit", twitter: "x", "x.com": "x", "twitter.com": "x",
  bsky: "bluesky", "bsky.app": "bluesky",
};

/**
 * Where a visit came from, in one word: utm_source when the link was tagged, a share link's ref, our name for the
 * referring site, "other" for a site we don't name, "direct" for none. Our own hosts are never a source.
 */
export function sourceOf(src: BeaconSource | undefined): string {
  const utm = clean(src?.utm_source, UTM)?.toLowerCase();
  if (utm) {
    const tag = utm.replace(/\s+/g, "_").slice(0, 40);
    return Object.hasOwn(UTM_ALIASES, tag) ? UTM_ALIASES[tag] : tag;
  }
  if (src?.ref && Object.hasOwn(REF_SOURCES, src.ref)) return REF_SOURCES[src.ref];
  const host = String(src?.ref_host ?? "").toLowerCase().replace(/^www\./, "").slice(0, 100);
  if (!host || /(^|\.)botchelor\.com$/.test(host) || host === "localhost") return "direct";
  if (/(^|\.)google\./.test(host) && host.startsWith("gemini.")) return "gemini";
  for (const [re, name] of SOURCES) if (re.test(host)) return name;
  return "other";
}

const clean = (v: unknown, re: RegExp): string | null => (typeof v === "string" && re.test(v.trim()) ? v.trim() : null);

/** A beacon as stored, or null when it isn't one (no ids, no events). Bad events are dropped one by one. */
export function cleanBeacon(raw: unknown, now = new Date()): CleanBeacon | null {
  if (!raw || typeof raw !== "object") return null;
  const b = raw as Partial<Beacon>;
  const visitor = clean(b.v, ID);
  const session = clean(b.s, ID);
  if (!visitor || !session || !Array.isArray(b.events)) return null;
  const events: CleanEvent[] = [];
  for (const e of b.events.slice(0, MAX_BATCH)) {
    // A page loaded before 2026-11-16 still sends hyphenated names: stored the same way (lib/event-name.ts).
    const name = e && typeof e === "object" && typeof e.e === "string" ? eventName(e.e) : null;
    if (!name || typeof e.path !== "string") continue;
    // The browser's own clock, held to the last hour (a tab asleep for longer counts as now).
    const t = typeof e.t === "number" && Number.isFinite(e.t) ? e.t : now.getTime();
    const at = new Date(Math.min(now.getTime(), Math.max(now.getTime() - 3_600_000, t)));
    events.push({ event: name, path: normalizePath(e.path), props: cleanProps(e.props), at });
  }
  if (!events.length) return null;
  return {
    visitor,
    session,
    source: sourceOf(b.src),
    utm_source: clean(b.src?.utm_source, UTM),
    utm_medium: clean(b.src?.utm_medium, UTM),
    utm_campaign: clean(b.src?.utm_campaign, UTM),
    utm_content: clean(b.src?.utm_content, UTM),
    events,
  };
}

/** phone, tablet or desktop, from the user agent. */
export function deviceOf(userAgent: string | null | undefined): "phone" | "tablet" | "desktop" {
  const ua = userAgent ?? "";
  if (/iPad|Tablet|PlayBook|Silk|(Android(?!.*Mobile))/i.test(ua)) return "tablet";
  if (/Mobi|iPhone|iPod|Android|Windows Phone/i.test(ua)) return "phone";
  return "desktop";
}

const windows = new Map<string, { n: number; until: number }>();

/** Whether this browser has sent more than its share in the last ten minutes; counts these events when it hasn't. */
export function overBudget(visitor: string, n: number, now = Date.now()): boolean {
  const w = windows.get(visitor);
  if (!w || w.until <= now) {
    if (windows.size > 50_000) windows.clear();
    windows.set(visitor, { n, until: now + WINDOW_MS });
    return n > MAX_PER_WINDOW;
  }
  w.n += n;
  return w.n > MAX_PER_WINDOW;
}

/**
 * What one address (lib/limits visitorKey) may send in ten minutes: a few browsers' worth of events, under at most
 * MAX_VISITORS_PER_ADDRESS visitor ids. The id is the browser's own, so without this a script on one address could make
 * one up per batch and fake any number of visitors (2026-11-22 audit).
 */
export const MAX_PER_ADDRESS = 3 * MAX_PER_WINDOW;
export const MAX_VISITORS_PER_ADDRESS = 30;
const addresses = new Map<string, { n: number; until: number; visitors: Set<string> }>();

/** Whether this address is over its share (events, or new visitor ids); counts these events when it isn't. */
export function addressOverBudget(address: string, visitor: string, n: number, now = Date.now()): boolean {
  let w = addresses.get(address);
  if (!w || w.until <= now) {
    if (addresses.size > 50_000) addresses.clear();
    w = { n: 0, until: now + WINDOW_MS, visitors: new Set() };
    addresses.set(address, w);
  }
  if (!w.visitors.has(visitor)) {
    if (w.visitors.size >= MAX_VISITORS_PER_ADDRESS) return true;
    w.visitors.add(visitor);
  }
  w.n += n;
  return w.n > MAX_PER_ADDRESS;
}

export function resetBudgetsForTests(): void {
  windows.clear();
  addresses.clear();
}

/** EVENT_KEYS=0: an event's character and date are not kept (the two columns stay empty; "watched it end" keeps its date as a prop, as before). */
export function eventKeysOn(env: Record<string, string | undefined> = process.env): boolean {
  return env.EVENT_KEYS?.trim() !== "0";
}

/**
 * The character and the date an event is about (the connected model, stage 6): the browser sends them as the props
 * `character_id` and `episode_id` (app/engagement.ts addressKeys); here they are lifted into web_events' own columns
 * when they look like ids, and kept out of `props` either way, so "this character's views" is a key and not a match
 * inside JSON. Never for After Dark: an event from its host or one of its pages keeps neither. Pure.
 */
export function eventKeys(
  e: Pick<CleanEvent, "event" | "path" | "props">,
  o: { afterDark: boolean; on?: boolean },
): { props: CleanEvent["props"]; character_id: string | null; episode_id: string | null } {
  const { character_id, episode_id, ...props } = e.props;
  const id = (v: unknown): string | null => (typeof v === "string" && ID.test(v) ? v : null);
  if (o.afterDark || e.path === "/after-dark" || e.path.startsWith("/after-dark/")) return { props, character_id: null, episode_id: null };
  // Off: as it was before the columns. "Watched it end" named its date in props (lib/character-return.ts reads either).
  if (o.on === false) return { props: e.event === "date_watched" && id(episode_id) ? { ...props, episode_id: id(episode_id)! } : props, character_id: null, episode_id: null };
  return { props, character_id: id(character_id), episode_id: id(episode_id) };
}

/** Stores one cleaned beacon, all its events in one statement. */
export async function recordBeacon(
  db: Db,
  b: CleanBeacon,
  ctx: { userId: string | null; country: string | null; device: string; host: "show" | "after_dark" },
  env: Record<string, string | undefined> = process.env,
): Promise<number> {
  const on = eventKeysOn(env);
  const cols = b.events.map((e) => ({ ...e, ...eventKeys(e, { afterDark: ctx.host === "after_dark", on }) }));
  await db.query(
    `insert into web_events (at, visitor, session, user_id, event, path, props, source, utm_source, utm_medium, utm_campaign, utm_content, country, device, host, character_id, episode_id)
     select e.at, $1, $2, $3, e.event, e.path, e.props, $4, $5, $6, $7, $8, $9, $10, $11, e.character_id, e.episode_id
     from unnest($12::timestamptz[], $13::text[], $14::text[], $15::jsonb[], $16::text[], $17::text[]) as e(at, event, path, props, character_id, episode_id)`,
    [
      b.visitor,
      b.session,
      ctx.userId,
      b.source,
      b.utm_source,
      b.utm_medium,
      b.utm_campaign,
      b.utm_content,
      ctx.country,
      ctx.device,
      ctx.host,
      cols.map((e) => e.at.toISOString()),
      cols.map((e) => e.event),
      cols.map((e) => e.path),
      cols.map((e) => JSON.stringify(e.props)),
      cols.map((e) => e.character_id),
      cols.map((e) => e.episode_id),
    ],
  );
  return cols.length;
}

/* ------------------------------------------------------ the dashboard ------------------------------------------------------ */

/** One funnel step: the events that count, and (optionally) a page whose rows don't. */
export type FunnelStep = { key: string; label: string; events: readonly string[]; not_path?: string };

/**
 * The funnel a first visitor walks, each step a share of the visitors who began a session in the range. A step counts
 * a visitor who did it any time in the range, in any order (most visits are one sitting).
 */
export const ENGAGEMENT_FUNNEL = [
  { key: "visited", label: "Visited", events: ["page_view"] },
  // A page of the site itself, not just the 18+ gate (2026-11-14, Phase 0 of the core plan: the gate's loss was invisible,
  // and the gate is now in front of the dating, chat and money pages only, so this is the share that got past it).
  { key: "entered", label: "Past the 18+ gate", events: ["page_view"], not_path: "/gate" },
  { key: "engaged", label: "Clicked something", events: ["link_click", "button_click", "outbound_click"] },
  { key: "create_opened", label: "Opened Make your character", events: ["create_opened"] },
  // One-sentence create (lib/express-create.ts): tapped "Meet them" on the one box, and a draft came back (whole or
  // short). A draft that didn't come is express_failed, with its reason, in the events table.
  { key: "express_started", label: "Described them in a sentence", events: ["express_started"] },
  { key: "express_drafted", label: "Got a draft back", events: ["express_drafted"] },
  { key: "character_created", label: "Made a character", events: ["character_created"] },
  // Stepping into a date with a cast member (app/step-in) starts one too: the open way in, no account needed.
  { key: "date_started", label: "Started a date", events: ["date_started", "step_in_started"] },
  // The aha moment (the 2026-11-07 product review, item 5): the theater's replay reached the ending.
  { key: "date_watched", label: "Watched it end", events: ["date_watched"] },
  // The verdict card's "Hear from {first}" opened their own character's text about the date (app/episodes/[id]/VerdictCard.tsx).
  { key: "after_date_text", label: "Heard from their character", events: ["after_date_text_opened"] },
  // Turned on browser notifications (app/notifications/PushToggle.tsx): the one channel that brings a visitor back.
  { key: "push_opted", label: "Turned on texts", events: ["push_subscribed"] },
  { key: "sign_up", label: "Made an account", events: ["sign_up"] },
  { key: "begin_checkout", label: "Clicked Buy", events: ["begin_checkout"] },
  { key: "purchase", label: "Bought", events: ["purchase"] },
] as const satisfies readonly FunnelStep[];

/** Event names as a quoted SQL list. They are this file's own constants, never anything sent in. */
const quoted = (events: readonly string[]) => events.map((e) => `'${e}'`).join(", ");

/** The SQL filter for one step's visitors: its events, minus its excluded page when it has one. */
export function funnelStepFilter(s: FunnelStep): string {
  const events = quoted(s.events);
  return s.not_path ? `event in (${events}) and path <> '${s.not_path}'` : `event in (${events})`;
}

export type EngagementQuery = { from: string; to: string; includeOurs: boolean; host: "all" | "show" | "after_dark" };
export type CountRow = { key: string; count: number; visitors: number };
/** Landings counted before any consent (lib/landing-counts.ts): numbers only, so no visitors and no our-traffic filter. */
export type LandingRow = { source: string; path: string; landings: number };
export type PageRow = { path: string; views: number; visitors: number; avg_seconds: number | null; avg_scroll: number | null };
/** One source's visitors and how far they got: `started` a date, `watched` one end (the two steps that matter most). */
/** A part of the page (its data-track-area): visitors who had it on screen, and how many of those clicked inside it. */
export type SectionRow = { area: string; seen: number; clicked: number; rate: number | null };
export type SourceRow = { source: string; sessions: number; visitors: number; engaged: number; signups: number; created: number; started: number; watched: number };
export type Engagement = {
  query: EngagementQuery;
  generated_at: string;
  totals: {
    visitors: number;
    new_visitors: number;
    sessions: number;
    page_views: number;
    events: number;
    pages_per_session: number | null;
    avg_session_seconds: number | null;
    bounce_rate: number | null;
    /** Page loads never shown (prerender or scripts): left out of every other number. */
    unseen_visitors: number;
    /** Shown, but under 2 s in all with no scroll and no click (link-preview fetchers, mostly): left out too. */
    glance_visitors: number;
    /** Visitors who did anything beyond loading and leaving a page: the headline to read channels by. */
    engaged_visitors: number;
  };
  previous: { visitors: number; sessions: number; page_views: number };
  /** The range's new visitors who had a row on any later UTC day (the "came back" number, 2026-11-07 review). */
  returning: { new_visitors: number; returned: number; rate: number | null };
  days: string[];
  daily: { day: string; visitors: number; sessions: number; page_views: number }[];
  pages: PageRow[];
  landing: CountRow[];
  events: CountRow[];
  clicks: CountRow[];
  /** Seen → clicked per section (`section_seen`, from 2026-12-06): the click rate the raw click counts can't give. */
  sections: SectionRow[];
  outbound: CountRow[];
  sources: SourceRow[];
  campaigns: CountRow[];
  /** Every landing from a tagged link or another site, consent or not (landing_counts); the show's host only. */
  landings: LandingRow[];
  devices: CountRow[];
  countries: CountRow[];
  funnel: { key: string; label: string; visitors: number; of_first: number | null }[];
  /**
   * What was bought in the range by the payments themselves, not the browser's `purchase` (which needs consent and the
   * shop's return page): pack orders paid (refunded since included) and Companion Plans started, our own accounts left
   * out unless asked for. The host filter doesn't apply: a payment has no host.
   */
  paid: { orders: number; plans: number };
};

/** Rows from our own browsers and accounts: admins, reviewers and every visitor id ever seen with one of their accounts. */
/** Uses $3 for our ids (lib/our-traffic.ts loadOurIds); lib/metrics-digest.ts reads the same rows with it. */
export const OURS_FILTER = `not (coalesce(user_id, '') = any($3::text[]) or visitor in (select visitor from web_events where user_id = any($3::text[])))`;

/**
 * Visitors whose page was never on screen: every row they ever sent is a page_view (no page_leave, no click). That is
 * Chrome loading the page ahead of time (prerender) or a script with a browser's name loading it and quitting, and it
 * was a third of November's "visitors", all counted as bounces (2026-11-11 bounce review). They're left out; the
 * client also no longer records a prerendered page until it's shown (app/engagement.ts).
 */
/**
 * Rows that say a page or a part of it was on screen, not that anyone did anything: they never make a visit engaged,
 * end a bounce or break a glance. `section_seen` joined them 2026-12-06 (app/engagement.ts, sections seen).
 */
export const PASSIVE_EVENTS = ["page_view", "page_leave", "section_seen"] as const;
const PASSIVE_SQL = `(${quoted(PASSIVE_EVENTS)})`;

/**
 * Rows a page sends by itself, with no hand on it (2026-12-29): a page that opened (`create_opened`, `import_opened`,
 * the theater's `cold_open` card), a clip that came round or was left behind (`cut_ended`, `theater_left`), the next
 * date starting by itself. In the 30 days to 12-29, 44 of the 128 visitors counted as having done something had never
 * clicked or scrolled: the home clip had started by itself (`cut_play` with `auto`) for a script that ran the page.
 * They stay in the events table, where their counts are read; they are not somebody doing something.
 */
const SELF_SENT_EVENTS = ["create_opened", "import_opened", "cold_open", "cut_ended", "theater_left", "up_next_autoplay"] as const;

/**
 * A row somebody's hand sent: not passive, not self-sent, not a clip that started by itself (app/HomeClip.tsx sends
 * `auto`; the short version's player opens from a tap and sends none), and not a clip left by the tab going away
 * (`via` is `tap` or `close` when a hand did it). What makes a visit engaged, ends a bounce and breaks a glance.
 */
const BY_HAND_SQL = `(event not in (${quoted([...PASSIVE_EVENTS, ...SELF_SENT_EVENTS])})
  and not (event = 'cut_play' and coalesce(props->>'auto', '') = 'true')
  and not (event = 'cut_left' and coalesce(props->>'via', '') not in ('tap', 'close')))`;

const UNSEEN_SQL = `select visitor from web_events group by visitor having bool_and(event = 'page_view')`;
/**
 * And glances (2026-11-28): a visitor who only ever loaded pages, did nothing, spent under 2 seconds on them in all and
 * never scrolled. In the 14 days to 11-25, 27 of 107 "visitors" (all from facebook and threads, 0 clicks between them,
 * 0-4.8 s on average, a third placed where Meta runs data centres) were link-preview fetchers with a browser's name, and
 * channel choices were being made on them. Never-shown loads are glances too; `glance_visitors` counts the rest.
 */
const GLANCE_SQL = `select visitor from web_events group by visitor
  having not bool_or(${BY_HAND_SQL})
     and coalesce(sum((props->>'seconds')::float) filter (where event = 'page_leave'), 0) < 2
     and coalesce(max((props->>'scroll')::float) filter (where event = 'page_leave'), 0) = 0`;
export const SEEN_FILTER = `visitor not in (${GLANCE_SQL})`;

export async function loadEngagement(db: Db, q: EngagementQuery, now = new Date()): Promise<Engagement> {
  const ours = q.includeOurs ? [] : await loadOurIds(db);
  const start = `${q.from}T00:00:00.000Z`;
  const end = `${addDays(q.to, 1)}T00:00:00.000Z`;
  const span = daysBetween(q.from, q.to).length;
  const prevStart = `${addDays(q.from, -span)}T00:00:00.000Z`;
  const hostFilter = q.host === "all" ? "" : ` and host = '${q.host === "show" ? "show" : "after_dark"}'`;
  // Every query reads the same rows: the range, our own traffic out unless asked for, the host if one was picked.
  const scope = `at >= $1 and at < $2 and ${OURS_FILTER} and ${SEEN_FILTER}${hostFilter}`;
  const args = [start, end, ours];
  const rows = async <T,>(sql: string, extra: unknown[] = []) => (await db.query<T & Record<string, unknown>>(sql, [...args, ...extra])).rows as T[];
  const n = (v: unknown) => Number(v ?? 0);

  const [totals] = await rows<{ visitors: number; sessions: number; page_views: number; events: number }>(
    `select count(distinct visitor)::int as visitors, count(distinct session)::int as sessions,
            count(*) filter (where event = 'page_view')::int as page_views, count(*)::int as events
     from web_events where ${scope}`,
  );
  const [unseen] = await rows<{ n: number; glances: number }>(
    `select count(distinct visitor) filter (where visitor in (${UNSEEN_SQL}))::int as n,
            count(distinct visitor) filter (where visitor not in (${UNSEEN_SQL}))::int as glances
     from web_events where at >= $1 and at < $2 and ${OURS_FILTER}${hostFilter} and not (${SEEN_FILTER})`,
  );
  const [engagedRow] = await rows<{ n: number }>(
    `select count(distinct visitor)::int as n from web_events where ${scope} and ${BY_HAND_SQL}`,
  );
  const [prev] = (
    await db.query<{ visitors: number; sessions: number; page_views: number }>(
      `select count(distinct visitor)::int as visitors, count(distinct session)::int as sessions,
              count(*) filter (where event = 'page_view')::int as page_views
       from web_events where at >= $1 and at < $2 and ${OURS_FILTER} and ${SEEN_FILTER}${hostFilter}`,
      [prevStart, start, ours],
    )
  ).rows;
  // A visitor is new when their first row ever falls in the range; they "came back" when any later UTC day has a row
  // of theirs (the fourth of the four numbers that matter, 2026-11-07 product review).
  const [fresh] = await rows<{ n: number; returned: number }>(
    `select count(*)::int as n,
            count(*) filter (where exists (
              select 1 from web_events w where w.visitor = f.visitor and date_trunc('day', w.at) > date_trunc('day', f.first)
            ))::int as returned
     from (select visitor, min(at) as first from web_events where ${OURS_FILTER} and ${SEEN_FILTER}${hostFilter} group by visitor) f
     where f.first >= $1 and f.first < $2`,
  );
  // Per session: pages seen, seconds engaged (the page_leave beats), whether anything was clicked.
  const [sess] = await rows<{ pages: number | null; seconds: number | null; bounced: number | null }>(
    `select avg(pages)::float as pages, avg(seconds)::float as seconds,
            avg(case when pages <= 1 and clicks = 0 then 1 else 0 end)::float as bounced
     from (
       select session,
              count(*) filter (where event = 'page_view') as pages,
              coalesce(sum((props->>'seconds')::float) filter (where event = 'page_leave'), 0) as seconds,
              count(*) filter (where ${BY_HAND_SQL}) as clicks
       from web_events where ${scope} group by session
     ) s where pages > 0`,
  );
  const daily = await rows<{ day: string; visitors: number; sessions: number; page_views: number }>(
    `select to_char(at at time zone 'UTC', 'YYYY-MM-DD') as day, count(distinct visitor)::int as visitors,
            count(distinct session)::int as sessions, count(*) filter (where event = 'page_view')::int as page_views
     from web_events where ${scope} group by 1 order by 1`,
  );
  const pages = await rows<PageRow>(
    `select path, count(*) filter (where event = 'page_view')::int as views,
            count(distinct visitor) filter (where event = 'page_view')::int as visitors,
            -- A page sends its time in beats (each time the tab is hidden, then when it's left): add them up per view.
            round(coalesce(sum((props->>'seconds')::float) filter (where event = 'page_leave'), 0)
                  / nullif(count(*) filter (where event = 'page_view'), 0))::int as avg_seconds,
            round(avg((props->>'scroll')::float) filter (where event = 'page_leave'))::int as avg_scroll
     from web_events where ${scope} group by path having count(*) filter (where event = 'page_view') > 0
     order by views desc limit 50`,
  );
  const landing = await rows<CountRow>(
    `select path as key, count(*)::int as count, count(distinct visitor)::int as visitors from (
       select distinct on (session) session, visitor, path from web_events where ${scope} and event = 'page_view' order by session, at
     ) l group by path order by count desc limit 25`,
  );
  const events = await rows<CountRow>(
    `select event as key, count(*)::int as count, count(distinct visitor)::int as visitors
     from web_events where ${scope} and event not in ${PASSIVE_SQL} group by event order by count desc limit 60`,
  );
  // What was clicked: a named control's own name, else the link's page or the button's label, with where it sat.
  const clicks = await rows<CountRow>(
    `select concat_ws(' · ', coalesce(props->>'label', props->>'to', event), props->>'area') as key, count(*)::int as count,
            count(distinct visitor)::int as visitors
     from web_events where ${scope} and event in ('link_click', 'button_click') group by 1 order by count desc limit 60`,
  );
  // Of the visitors who had a section on screen, how many clicked anything inside it (same `area` on the click).
  const sectionRows = await rows<{ area: string; seen: number; clicked: number }>(
    `with s as (select distinct props->>'area' as area, visitor from web_events where ${scope} and event = 'section_seen' and props ? 'area'),
          c as (select distinct props->>'area' as area, visitor from web_events where ${scope} and event not in ${PASSIVE_SQL} and props ? 'area')
     select s.area, count(*)::int as seen, count(c.visitor)::int as clicked
     from s left join c on c.area = s.area and c.visitor = s.visitor group by s.area order by seen desc, s.area limit 40`,
  );
  const sections: SectionRow[] = sectionRows.map((r) => ({
    area: r.area,
    seen: n(r.seen),
    clicked: n(r.clicked),
    rate: n(r.seen) ? Math.round((n(r.clicked) / n(r.seen)) * 1000) / 10 : null,
  }));
  const outbound = await rows<CountRow>(
    `select coalesce(props->>'host', '?') as key, count(*)::int as count, count(distinct visitor)::int as visitors
     from web_events where ${scope} and event = 'outbound_click' group by 1 order by count desc limit 25`,
  );
  const sources = await rows<SourceRow>(
    `select coalesce(source, 'direct') as source, count(distinct session)::int as sessions, count(distinct visitor)::int as visitors,
            count(distinct visitor) filter (where event in ('link_click', 'button_click', 'outbound_click'))::int as engaged,
            count(distinct visitor) filter (where event = 'sign_up')::int as signups,
            count(distinct visitor) filter (where event = 'character_created')::int as created,
            count(distinct visitor) filter (where event in ('date_started', 'step_in_started'))::int as started,
            count(distinct visitor) filter (where event = 'date_watched')::int as watched
     from web_events where ${scope} group by 1 order by sessions desc limit 40`,
  );
  const campaigns = await rows<CountRow>(
    `select concat_ws(' / ', utm_source, utm_medium, utm_campaign, utm_content) as key, count(distinct session)::int as count, count(distinct visitor)::int as visitors
     from web_events where ${scope} and utm_source is not null group by 1 order by count desc limit 25`,
  );
  // Counted in the proxy before any consent (lib/landing-counts.ts), so the visitors who never allowed analytics are
  // here too. Only the show's host counts them, and with no ids our own visits can't be told apart. The /meet front
  // door's arrival rows are left out: the page each one was sent to counts its own landing, and the front-door block
  // (lib/front-door.ts) reads them.
  const landings =
    q.host === "after_dark"
      ? []
      : (
          await db.query<LandingRow>(
            `select source, path, sum(n)::int as landings from landing_counts where day >= $1 and day <= $2 and path !~ $3
             group by source, path order by landings desc, source, path limit 50`,
            [q.from, q.to, MEET_ARRIVAL_PATTERN],
          )
        ).rows.map((r) => ({ source: r.source, path: r.path, landings: n(r.landings) }));
  const devices = await rows<CountRow>(
    `select coalesce(device, '?') as key, count(distinct session)::int as count, count(distinct visitor)::int as visitors
     from web_events where ${scope} group by 1 order by count desc`,
  );
  const countries = await rows<CountRow>(
    `select coalesce(country, '?') as key, count(distinct session)::int as count, count(distinct visitor)::int as visitors
     from web_events where ${scope} group by 1 order by visitors desc limit 30`,
  );
  const stepCounts = await rows<Record<string, number>>(
    `select ${ENGAGEMENT_FUNNEL.map((s: FunnelStep) => `count(distinct visitor) filter (where ${funnelStepFilter(s)})::int as ${s.key}`).join(", ")}
     from web_events where ${scope}`,
  );
  // Bought, from the orders and the plans (the browser's purchase event misses anyone who declined analytics).
  const [paid] = await rows<{ orders: number; plans: number }>(
    `select (select count(*) from orders where status in ('paid', 'refunded') and paid_at >= $1 and paid_at < $2
               and not (user_id = any($3::text[])))::int as orders,
            (select count(*) from plan_entitlements where subscribed_at >= $1 and subscribed_at < $2
               and not (user_id = any($3::text[])))::int as plans`,
  );
  const first = n(stepCounts[0]?.visited);
  const days = daysBetween(q.from, q.to);
  const byDay = new Map(daily.map((d) => [d.day, d]));
  return {
    query: q,
    generated_at: now.toISOString(),
    totals: {
      visitors: n(totals?.visitors),
      new_visitors: n(fresh?.n),
      sessions: n(totals?.sessions),
      page_views: n(totals?.page_views),
      events: n(totals?.events),
      pages_per_session: sess?.pages == null ? null : Math.round(sess.pages * 10) / 10,
      avg_session_seconds: sess?.seconds == null ? null : Math.round(sess.seconds),
      bounce_rate: sess?.bounced == null ? null : Math.round(sess.bounced * 1000) / 10,
      unseen_visitors: n(unseen?.n),
      glance_visitors: n(unseen?.glances),
      engaged_visitors: n(engagedRow?.n),
    },
    previous: { visitors: n(prev?.visitors), sessions: n(prev?.sessions), page_views: n(prev?.page_views) },
    returning: {
      new_visitors: n(fresh?.n),
      returned: n(fresh?.returned),
      rate: n(fresh?.n) ? Math.round((n(fresh?.returned) / n(fresh?.n)) * 1000) / 10 : null,
    },
    days,
    daily: days.map((day) => ({ day, visitors: n(byDay.get(day)?.visitors), sessions: n(byDay.get(day)?.sessions), page_views: n(byDay.get(day)?.page_views) })),
    pages: pages.map((p) => ({ ...p, avg_seconds: p.avg_seconds ?? null, avg_scroll: p.avg_scroll ?? null })),
    landing,
    events,
    clicks,
    sections,
    outbound,
    sources,
    campaigns,
    landings,
    devices,
    countries,
    paid: { orders: n(paid?.orders), plans: n(paid?.plans) },
    funnel: ENGAGEMENT_FUNNEL.map((s) => {
      const visitors = n(stepCounts[0]?.[s.key]);
      return { key: s.key, label: s.label, visitors, of_first: first ? Math.round((visitors / first) * 1000) / 10 : null };
    }),
  };
}
