/**
 * The landing counts kept (lib/landing.ts counts a landing before any consent; the runtime log line it writes is gone at
 * the next deploy). Each process adds its landings up in memory, by UTC day, source and page, and writes the sums to
 * `landing_counts` (day, source, path, n) at most once a minute, or sooner once many different ones are waiting. A row
 * is a number and nothing else: no id, cookie, address, device or country, so it needs no consent (docs/analytics.md).
 *
 * Bounded so a stream of odd links can't grow it: the page is its route's shape (landingPath: "/alternatives/:slug",
 * "/episodes/:id"), and a day holds at most LANDING_KEYS_PER_DAY different (source, page) pairs; landings past that are
 * added to one (more) row for the day. The proxy counts (countLanding) and has no database; the app's own requests
 * write the sums (flushLandingsIfDue, from lib/db.ts getDb). The two are separate bundles, so the counts live on
 * globalThis and both copies of this module read the same ones.
 *
 * The /meet front door's arrivals are kept here too (countMeetArrival, from lib/meet-door.ts): the door each visit was
 * sent through, by channel, in a fixed set of pages ("/meet/town/new/teo", MEET_ARRIVAL_PATTERN) that the cap leaves
 * alone. Nothing here may import the town: the proxy bundles this file.
 */
import type { Db } from "./db";
import type { Landing } from "./landing";

/** The most different (source, page) pairs a day keeps; the rest are counted under OVERFLOW. */
export const LANDING_KEYS_PER_DAY = 500;
/** How often a process writes what it counted. */
export const LANDING_FLUSH_MS = 60_000;
/** Write sooner once this many different pairs are waiting. */
export const LANDING_FLUSH_KEYS = 100;
/** The row a day's landings past its cap go to. */
export const OVERFLOW = "(more)";

/**
 * The /meet front door's arrival pages (lib/meet-door.ts): /meet/town/new and /meet/text/new for a visit dealt that door
 * just now, .../again for one back with the door it was dealt, /meet/out for one kept out of the test (nobody the town
 * can find, or a read that failed) and /meet/off for one that came while the town was closed; from a /meet/<who>
 * address, then whose (lib/town-meet-split.ts meetWho). A string, as the flush's SQL tests it too. The proxy's own
 * landing on a /meet address is "/meet/:slug" (landingPath), which this never matches.
 */
export const MEET_ARRIVAL_PATTERN = "^/meet/(?:(?:town|text)/(?:new|again)|out|off)(?:/[a-z0-9-]{1,40})?$";
const MEET_ARRIVAL = new RegExp(MEET_ARRIVAL_PATTERN);
export type MeetArrival = { door: "town" | "text"; state: "new" | "again" } | { door: "out" | "off" };

/** An arrival's page (pure): "/meet/town/new/teo", "/meet/text/again", "/meet/out". */
export function meetArrivalPath(a: MeetArrival, who: string | null): string {
  return `/meet/${a.door}${"state" in a ? `/${a.state}` : ""}${who ? `/${who}` : ""}`;
}

type State = {
  /** Waiting to be written: "day\tsource\tpath" → landings. */
  pending: Map<string, number>;
  /** The pairs this process has seen on `day` (written or not), to hold the day to its cap. */
  day: string;
  seen: Set<string>;
  flushedAt: number;
  flushing: Promise<void> | null;
};

const KEY = Symbol.for("botchelor.landingCounts");
const state = ((globalThis as Record<symbol, unknown>)[KEY] ??= {
  pending: new Map(),
  day: "",
  seen: new Set(),
  flushedAt: Date.now(),
  flushing: null,
}) as State;

/**
 * A landing page as its route's shape, so the table can't grow with every slug: the first part as it is, then ":id"
 * for an id and ":slug" for anything else, at most three parts. "/alternatives/janitor-ai" is "/alternatives/:slug".
 */
export function landingPath(path: string): string {
  const parts = path.split("/").filter(Boolean).slice(0, 3);
  if (parts.length === 0) return "/";
  const [first, ...rest] = parts;
  return `/${[first.slice(0, 40), ...rest.map((p) => (p === ":id" ? ":id" : ":slug"))].join("/")}`;
}

const utcDay = (now: number) => new Date(now).toISOString().slice(0, 10);

/** Adds one to a (source, page) pair's count for the day; `capped`: held to the day's cap (the front door's aren't). */
function add(source: string, path: string, now: number, capped: boolean): void {
  const day = utcDay(now);
  if (state.day !== day) {
    state.day = day;
    state.seen = new Set();
  }
  let pair = `${source.slice(0, 60)}\t${path}`;
  if (capped && !state.seen.has(pair)) {
    if (state.seen.size >= LANDING_KEYS_PER_DAY) pair = `${OVERFLOW}\t${OVERFLOW}`;
    state.seen.add(pair);
  }
  const key = `${day}\t${pair}`;
  state.pending.set(key, (state.pending.get(key) ?? 0) + 1);
}

/** Adds one landing to this process's counts. Never throws: counting must not break a request. */
export function countLanding(landing: Landing, now = Date.now()): void {
  try {
    add(landing.source, landingPath(landing.path), now, true);
  } catch {
    /* ignore */
  }
}

/**
 * Adds one /meet front-door arrival (lib/meet-door.ts): the channel as the source, the page from meetArrivalPath. Not
 * held to the day's cap (its pages are a fixed few, so a busy day of odd links can't push them into the (more) row);
 * any other page isn't counted. Never throws.
 */
export function countMeetArrival(source: string, path: string, now = Date.now()): void {
  try {
    if (MEET_ARRIVAL.test(path)) add(source, path, now, false);
  } catch {
    /* ignore */
  }
}

/** Whether it's time to write: a minute since the last write, or many pairs waiting. */
export function landingsDue(now = Date.now()): boolean {
  return state.pending.size > 0 && (now - state.flushedAt >= LANDING_FLUSH_MS || state.pending.size >= LANDING_FLUSH_KEYS);
}

/**
 * Writes what this process counted, in one statement. A pair new to the day is kept only while the day has fewer than
 * LANDING_KEYS_PER_DAY rows (other processes write to it too); past that its landings go to the day's (more) row. The
 * front door's arrival rows are neither held to the cap nor counted toward it. A failed write puts the counts back for
 * the next one.
 */
export async function flushLandings(db: Db, now = Date.now()): Promise<void> {
  if (state.flushing) return state.flushing;
  if (state.pending.size === 0) return;
  const batch = state.pending;
  state.pending = new Map();
  state.flushedAt = now;
  const days: string[] = [];
  const sources: string[] = [];
  const paths: string[] = [];
  const counts: number[] = [];
  for (const [key, n] of batch) {
    const [day, source, path] = key.split("\t");
    days.push(day);
    sources.push(source);
    paths.push(path);
    counts.push(n);
  }
  state.flushing = (async () => {
    try {
      await db.query(
        `with batch as (
           select * from unnest($1::text[], $2::text[], $3::text[], $4::int[]) as b(day, source, path, n)
         ), placed as (
           select b.day,
                  case when b.source = $5 or b.path ~ $7 or exists (select 1 from landing_counts c where c.day = b.day and c.source = b.source and c.path = b.path)
                         or (select count(*) from landing_counts c where c.day = b.day and c.path !~ $7) < $6
                       then b.source else $5 end as source,
                  case when b.source = $5 or b.path ~ $7 or exists (select 1 from landing_counts c where c.day = b.day and c.source = b.source and c.path = b.path)
                         or (select count(*) from landing_counts c where c.day = b.day and c.path !~ $7) < $6
                       then b.path else $5 end as path,
                  b.n
             from batch b
         )
         insert into landing_counts as l (day, source, path, n)
         select day, source, path, sum(n)::int from placed group by day, source, path
         on conflict (day, source, path) do update set n = l.n + excluded.n`,
        [days, sources, paths, counts, OVERFLOW, LANDING_KEYS_PER_DAY, MEET_ARRIVAL_PATTERN],
      );
    } catch (err) {
      for (const [key, n] of batch) state.pending.set(key, (state.pending.get(key) ?? 0) + n);
      console.error("[landings] could not write the counts:", err instanceof Error ? err.message : "unknown");
    } finally {
      state.flushing = null;
    }
  })();
  return state.flushing;
}

/** Writes the counts behind the request when it's time (lib/db.ts getDb). Never waits, never throws. */
export function flushLandingsIfDue(db: Db, now = Date.now()): void {
  if (landingsDue(now)) void flushLandings(db, now);
}

/** For tests: forget everything counted. */
export function resetLandingCountsForTests(now = Date.now()): void {
  state.pending = new Map();
  state.day = "";
  state.seen = new Set();
  state.flushedAt = now;
  state.flushing = null;
}

/** The counts waiting in this process (tests). */
export const pendingLandings = (): number => state.pending.size;
