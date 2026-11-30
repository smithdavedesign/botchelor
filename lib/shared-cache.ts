/**
 * What every signed-out visitor sees alike (the home page's boards, the watch lobby, the cast directory, the showcase's
 * first pages), kept in this server's memory for a few seconds, so a page for someone new doesn't wait on the database
 * (David, 2026-11-02: "other performance benefits": the main pages took 0.7–1.1 s, nearly all of it one database round
 * trip after another, each across the country: the database is in Oregon, the app in New York).
 *
 * - Only for no one in particular: a signed-in viewer's call goes to the database as before (`forViewer`).
 * - An entry lives SHARED_TTL_MS at most and is never served older; one load runs at a time per key (callers asking
 *   while it's on its way wait on that one), and a failed one isn't kept, so the next caller tries again.
 * - Each caller gets its own copy (structuredClone), so a page that sorts or trims what it got can't change the next one's.
 *   Something that can't be copied (a function, a class instance) is handed over as it is and never kept, so a page
 *   can't fail on the cache.
 * - Two ways to drop what's kept (`clearSharedCache`). A plain clear (something was added or put back: a date aired, a
 *   post released) marks every entry stale: the next caller starts one refresh and everyone gets the kept copy while it
 *   runs, so a clear never sends every visitor to the database at once. A hard clear ({ hard: true }: a report, a
 *   removal, a date or character made private, a deleted account) forgets everything at once: nothing kept from before
 *   it is served again, and a load that was on its way when it came isn't kept. lib/graph-cache.ts invalidateGraph
 *   clears hard unless told otherwise.
 * - Off outside production (tests and scripts read the database every time), unless a test turns it on.
 */

export const SHARED_TTL_MS = 30_000;
/** At most this many entries (pages and filters make keys); the oldest go first. */
const MAX_ENTRIES = 300;

/**
 * One key's load. `done` once it landed; `cleared` after a plain clear (refreshed by the next caller); `fallback` the
 * copy a plain clear left, served while this load (its refresh) is on its way.
 */
type Entry = { at: number; value: Promise<unknown>; done?: { value: unknown }; cleared?: boolean; fallback?: { value: unknown } };
const entries = new Map<string, Entry>();
let forced: boolean | null = null;
/** sharedWhen's loads on their way, by key; `generation` moves on at each clear, so a load from before one isn't kept. */
const pending = new Map<string, Promise<unknown>>();
let generation = 0;
/** Hard clears only: a sharedStale load from before one is never kept or shared. */
let hardGeneration = 0;
/** Plain clears: a sharedStale refresh that started before one lands already stale, so the next caller refreshes again. */
let plainClears = 0;

const on = () => forced ?? (process.env.NODE_ENV === "production" && !process.env.VITEST);

/** Tests: switch the cache on or off regardless of the environment (null: back to the default), emptied either way. */
export function setSharedCacheForTests(enabled: boolean | null): void {
  forced = enabled;
  clearSharedCache({ hard: true });
}

/**
 * Drop what's kept. Plain: every entry goes stale, and the next caller of each refreshes it once while the others get
 * the kept copy. `hard`: forget everything now, for anything that takes something off the public pages (a report, a
 * removal, a visibility change to private, a deletion): no copy from before it is served again.
 */
export function clearSharedCache({ hard = false }: { hard?: boolean } = {}): void {
  // The episode page's entries (sharedWhen) never serve a stale copy: its subjects can go private.
  pending.clear();
  generation++;
  if (hard) {
    entries.clear();
    staleEntries.clear();
    staleLoads.clear();
    hardGeneration++;
    return;
  }
  for (const e of entries.values()) e.cleared = true;
  for (const e of staleEntries.values()) e.at = -Infinity;
  plainClears++;
}

type StaleEntry = { at: number; value: unknown; refreshing: boolean };
const staleEntries = new Map<string, StaleEntry>();
/** sharedStale's first loads on their way, by key, so callers at the same moment wait on one. */
const staleLoads = new Map<string, { hard: number; flight: Promise<unknown> }>();

const cloned = <T>(value: T): T => {
  try {
    return structuredClone(value);
  } catch {
    return value;
  }
};

/**
 * Like `shared`, for numbers that may be a few minutes old and are slow to count (/agents' stats: one count(distinct)
 * over every MCP call, about a second; 2026-11-07 audit, item 22): once loaded, every caller gets the kept copy at
 * once, and a copy older than `ttlMs` is refreshed in the background for the next one. Only the first callers after a
 * restart wait, on one load between them. A failed refresh keeps the old copy; a failed first load isn't kept.
 */
export async function sharedStale<T>(key: string, load: () => Promise<T>, ttlMs: number, now = Date.now()): Promise<T> {
  if (!on()) return load();
  const hit = staleEntries.get(key);
  if (hit) {
    if (now - hit.at > ttlMs && !hit.refreshing) {
      hit.refreshing = true;
      const [hard, plain] = [hardGeneration, plainClears];
      load().then(
        (value) => {
          if (hard !== hardGeneration || staleEntries.get(key) !== hit) return;
          staleEntries.set(key, { at: plain === plainClears ? Date.now() : -Infinity, value, refreshing: false });
        },
        () => {
          hit.refreshing = false;
        },
      );
    }
    return cloned(hit.value) as T;
  }
  let going = staleLoads.get(key);
  if (!going || going.hard !== hardGeneration) {
    const [hard, plain] = [hardGeneration, plainClears];
    const flight = load();
    const mine = { hard, flight: flight as Promise<unknown> };
    going = mine;
    staleLoads.set(key, mine);
    flight.then(
      (value) => {
        if (staleLoads.get(key) === mine) staleLoads.delete(key);
        if (hard !== hardGeneration) return;
        staleEntries.set(key, { at: plain === plainClears ? now : -Infinity, value, refreshing: false });
        while (staleEntries.size > MAX_ENTRIES) staleEntries.delete(staleEntries.keys().next().value!);
      },
      () => {
        if (staleLoads.get(key) === mine) staleLoads.delete(key);
      },
    );
  }
  return cloned((await going.flight) as T);
}

/** `load()`'s result, at most SHARED_TTL_MS old, shared by every caller asking under `key`. */
export async function shared<T>(key: string, load: () => Promise<T>, now = Date.now()): Promise<T> {
  if (!on()) return load();
  const hit = entries.get(key);
  const inWindow = hit !== undefined && now - hit.at <= SHARED_TTL_MS;
  if (hit && inWindow && !hit.cleared) return served<T>(key, hit);
  // Stale after a plain clear but still inside its window: what it held is served while this one refresh runs.
  const fallback = hit && inWindow ? (hit.done ?? hit.fallback) : undefined;
  const value = load();
  const entry: Entry = { at: now, value, fallback };
  entries.delete(key);
  entries.set(key, entry);
  while (entries.size > MAX_ENTRIES) entries.delete(entries.keys().next().value!);
  value.then(
    (v) => {
      entry.done = { value: v };
      entry.fallback = undefined;
    },
    () => {
      if (entries.get(key) === entry) entries.delete(key);
    },
  );
  if (fallback) return copy(key, fallback.value as T);
  return copy(key, await value);
}

async function served<T>(key: string, e: Entry): Promise<T> {
  const kept = e.done ?? e.fallback;
  return copy(key, (kept ? kept.value : await e.value) as T);
}

/**
 * Like `shared`, for a page only some of whose subjects are everyone's alike (an episode: an aired public date is, a
 * private, unlisted or unaired one isn't): `keep(value)` says whether what `load()` gave may be shared. What it may
 * not is never kept and never handed to anyone else: only this caller gets it. Callers asking at the same moment wait
 * on one load, and get its result only if it may be shared (else they load their own). Any clear while a load is on
 * its way (a visibility change, a report) keeps that load out, and a cleared entry is never served.
 */
export async function sharedWhen<T>(key: string, load: () => Promise<T>, keep: (value: T) => boolean, now = Date.now()): Promise<T> {
  if (!on()) return load();
  const hit = entries.get(key);
  if (hit && !hit.cleared && now - hit.at <= SHARED_TTL_MS) return copy(key, (await hit.value) as T);
  const going = pending.get(key) as Promise<T> | undefined;
  if (going) {
    const value = await going;
    return keep(value) ? copy(key, value) : load();
  }
  const started = generation;
  const flight = load();
  pending.set(key, flight);
  let value: T;
  try {
    value = await flight;
  } finally {
    if (pending.get(key) === flight) pending.delete(key);
  }
  if (!keep(value)) return value;
  if (started === generation) {
    entries.delete(key);
    entries.set(key, { at: now, value: Promise.resolve(value), done: { value } });
    while (entries.size > MAX_ENTRIES) entries.delete(entries.keys().next().value!);
  }
  return copy(key, value);
}

/** Its own copy for this caller; anything that can't be copied isn't kept. */
function copy<T>(key: string, value: T): T {
  try {
    return structuredClone(value);
  } catch {
    entries.delete(key);
    return value;
  }
}

/** For a page's viewer: the shared copy when they're no one in particular (signed out), else straight from `load()`. */
export function forViewer<T>(viewerId: string | null | undefined, key: string, load: () => Promise<T>): Promise<T> {
  return viewerId ? load() : shared(key, load);
}

const flights = new WeakMap<object, Map<string, Promise<unknown>>>();

/**
 * One read for everyone asking the same thing at the same moment: while `load()` for `key` is on its way, a second
 * caller waits on that one instead of sending its own. Nothing is kept once it lands, so nothing is ever served stale;
 * unlike `shared` this is on everywhere. For small reads a page asks several times over from different corners (the
 * season's format, the day's beat): each copy took a connection of the pool and pushed the page's other reads back
 * (tests/perf-pages.test.ts, home after the 2026-11-15 drama wave). `scope` is the database the read goes to, so two
 * databases (tests) never share. Hand out only what callers won't change (a string, rows they map afresh).
 */
export function inFlight<T>(scope: object, key: string, load: () => Promise<T>): Promise<T> {
  let mine = flights.get(scope);
  if (!mine) flights.set(scope, (mine = new Map()));
  const going = mine.get(key);
  if (going) return going as Promise<T>;
  const flight = load().finally(() => {
    if (mine.get(key) === flight) mine.delete(key);
  });
  mine.set(key, flight);
  return flight;
}
