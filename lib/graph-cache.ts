/**
 * The Constellation's payload, cached (Next's data cache: `unstable_cache`, since this app doesn't run Cache
 * Components). /graph is in the sitemap, so crawlers hit it, and every visit used to rebuild the whole graph from the
 * database. Now a build is fresh for GRAPH_TTL_SECONDS; after that the next visit still gets it at once while Next
 * rebuilds it in the background, up to GRAPH_STALE_SECONDS, past which a visit waits for a fresh build (2026-11-03: the
 * first visitor after each minute used to wait ~1.8 s for that). Anything that can take something off the public sky
 * drops it at once (`invalidateGraph`): a character's edit, visibility or deletion (over MCP too), a date's visibility, a
 * report, a moderation decision, an admin removal, a deleted account. Anything that doesn't call it (a date airing)
 * shows within GRAPH_STALE_SECONDS.
 *
 * A pair's timeline (the panel's "Show what happened") is cached the same way, per pair, under the same tag.
 */
import { gunzipSync, gzipSync } from "node:zlib";
import { revalidateTag, unstable_cache } from "next/cache";
import { getDb, type Db } from "./db";
import { clearSharedCache } from "./shared-cache";
import { constellation, pairTimeline, publicPair, type GraphData, type PairTimeline } from "./graph";

export const GRAPH_TAG = "constellation";
export const GRAPH_TTL_SECONDS = 60;
/** The oldest build a visit is served while a fresh one is made behind it. */
export const GRAPH_STALE_SECONDS = 600;

type Stamped<T> = { at: number; data: T };

/**
 * Next's data cache won't keep an entry past 2 MB: it logs one line and stores nothing, so every visit builds the sky
 * from the database again (lib/graph.ts skyCounts). It measures the entry as JSON of the cached JSON
 * (node_modules/next/dist/server/lib/incremental-cache/index.js), so `entryBytes` does too.
 */
export const CACHE_ENTRY_LIMIT = 2 * 1024 * 1024;
/** Past this the sky still caches as it is, with a warning line, so the climb to the limit shows in the logs first. */
export const SKY_WARN_BYTES = 1.5 * 1024 * 1024;

/** A sky too big to cache as it is, kept gzipped (about a tenth of the size); unpacked on the way out, so a visit sees the same sky. */
type PackedSky = { gz: string };

export const entryBytes = (value: unknown): number => JSON.stringify(JSON.stringify(value)).length;
const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(2)} MB`;

/**
 * What goes in the cache for one build: the sky itself while it fits (the entry is what it always was), else the sky
 * gzipped. Either way past SKY_WARN_BYTES it says so in one `[graph]` line. If even the packed sky is past the limit, Next
 * skips caching it as before, and the line says that too.
 */
export function packSky(stamped: Stamped<GraphData>, warn: (line: string) => void = console.warn): Stamped<GraphData | PackedSky> {
  const bytes = entryBytes(stamped);
  if (bytes <= SKY_WARN_BYTES) return stamped;
  const who = `${stamped.data.nodes.length} characters, ${stamped.data.edges.length} couples`;
  if (bytes <= CACHE_ENTRY_LIMIT) {
    warn(`[graph] constellation cache entry ${mb(bytes)} (${who}), nearing the ${mb(CACHE_ENTRY_LIMIT)} cache limit`);
    return stamped;
  }
  const packed: Stamped<PackedSky> = { at: stamped.at, data: { gz: gzipSync(JSON.stringify(stamped.data)).toString("base64") } };
  const packedBytes = entryBytes(packed);
  warn(
    packedBytes <= CACHE_ENTRY_LIMIT
      ? `[graph] constellation cache entry ${mb(bytes)} (${who}) is past the ${mb(CACHE_ENTRY_LIMIT)} cache limit: cached gzipped, ${mb(packedBytes)}`
      : `[graph] constellation cache entry ${mb(bytes)} (${who}) is past the ${mb(CACHE_ENTRY_LIMIT)} cache limit even gzipped (${mb(packedBytes)}): not cached, every visit builds it`,
  );
  return packed;
}

/** The sky a cache entry holds, unpacked if it was packed. */
export function unpackSky(stamped: Stamped<GraphData | PackedSky>): Stamped<GraphData> {
  const d = stamped.data;
  return "gz" in d ? { at: stamped.at, data: JSON.parse(gunzipSync(Buffer.from(d.gz, "base64")).toString("utf8")) as GraphData } : (stamped as Stamped<GraphData>);
}

/**
 * The build behind both ways to the sky (the data cache's refresh and a visit that can't use the entry it got): one at
 * a time per database, so the visits that miss together (after invalidateGraph, a restart, a stale entry) wait on one
 * build of ~1.8 s instead of each running their own. A hard invalidate moves `skyGeneration` on, so a build that was on
 * its way when something left the sky is never shared with anyone asking after it, nor kept.
 */
let skyGeneration = 0;
const skyBuilds = new WeakMap<object, { gen: number; flight: Promise<Stamped<GraphData>> }>();

function buildSky(db: Db): Promise<Stamped<GraphData>> {
  const going = skyBuilds.get(db);
  if (going && going.gen === skyGeneration) return going.flight;
  const gen = skyGeneration;
  const flight = (async () => ({ at: Date.now(), data: await constellation(db) }))();
  skyBuilds.set(db, { gen, flight });
  const done = () => {
    if (skyBuilds.get(db)?.flight === flight) skyBuilds.delete(db);
  };
  flight.then(done, done);
  return flight;
}

/**
 * The sky as it was last unpacked, by the build time of the entry it came from: a packed entry (past 2 MB) is gunzipped
 * and parsed once per build, not once per visit. And `refreshed`: a build made because the entry was past
 * GRAPH_STALE_SECONDS, served in place of that same old entry until the data cache has a newer one, so the next visits
 * don't each build again. Both go on a hard invalidate. The sky handed out this way is the same object for every
 * caller: they only read it (lib/graph.ts firstSky and groupSky, app/graph/teaser.ts, copy before they sort).
 */
let unpacked: { at: number; sky: Stamped<GraphData> } | null = null;
let refreshed: { forAt: number; gen: number; sky: Stamped<GraphData> } | null = null;

// v3: edges carry stage_id (the sky's line styles), so an entry built before it is never served. A packed entry is a
// new shape beside the old one (unpackSky tells them apart), so it needs no new version.
const cachedSkyEntry = unstable_cache(
  async (): Promise<Stamped<GraphData | PackedSky>> => packSky(await buildSky(await getDb())),
  ["constellation", "v3"],
  { revalidate: GRAPH_TTL_SECONDS, tags: [GRAPH_TAG] },
);
const cachedSky = async (): Promise<Stamped<GraphData>> => {
  const entry = await cachedSkyEntry();
  if (refreshed && refreshed.gen === skyGeneration && refreshed.forAt === entry.at) return refreshed.sky;
  if (!("gz" in entry.data)) return entry as Stamped<GraphData>;
  if (unpacked?.at === entry.at) return unpacked.sky;
  const sky = unpackSky(entry);
  unpacked = { at: entry.at, sky };
  return sky;
};
const cachedPair = unstable_cache(
  async (lo: string, hi: string): Promise<Stamped<PairTimeline | null>> => ({ at: Date.now(), data: await pairTimeline(await getDb(), lo, hi) }),
  ["constellation-pair", "v1"],
  { revalidate: GRAPH_TTL_SECONDS, tags: [GRAPH_TAG] },
);

/** Outside a Next request (vitest, scripts) there's no data cache: unstable_cache throws this invariant. */
const noCacheHere = (err: unknown): boolean => err instanceof Error && /incrementalCache missing/.test(err.message);

/** The cached value if it's no older than GRAPH_STALE_SECONDS; else (or with no cache at all) a fresh build. */
async function withinWindow<T>(read: () => Promise<Stamped<T>>, build: () => Promise<T>): Promise<T> {
  let hit: Stamped<T>;
  try {
    hit = await read();
  } catch (err) {
    if (noCacheHere(err)) return build();
    throw err;
  }
  // Past GRAPH_TTL_SECONDS Next serves the entry it has and refreshes it in the background; one that went unrefreshed
  // that long (no visits) is built now instead.
  if (Date.now() - hit.at > GRAPH_STALE_SECONDS * 1000) return build();
  return hit.data;
}

/** The public constellation, at most GRAPH_STALE_SECONDS old (GRAPH_TTL_SECONDS once anyone's visited). */
export async function cachedConstellation(db?: Db): Promise<GraphData> {
  let staleAt: number | null = null;
  const read = async () => {
    const hit = await cachedSky();
    staleAt = hit.at;
    return hit;
  };
  return withinWindow(read, async () => {
    const gen = skyGeneration;
    const sky = await buildSky(db ?? (await getDb()));
    // Past the stale cap: what this visit built stands in for that old entry, for the visits after it too.
    if (staleAt !== null && gen === skyGeneration) refreshed = { forAt: staleAt, gen, sky };
    return sky.data;
  });
}

/**
 * One pair's public timeline, at most GRAPH_STALE_SECONDS old. Whether both are still public is checked live first (two
 * primary keys), so a pair that went private is a 404 at once, and ids that aren't a public pair never make an entry.
 */
export async function cachedPairTimeline(a: string, b: string, db?: Db): Promise<PairTimeline | null> {
  const conn = db ?? (await getDb());
  if (!(await publicPair(conn, a, b))) return null;
  const [lo, hi] = a < b ? [a, b] : [b, a];
  return withinWindow(
    () => cachedPair(lo, hi),
    () => pairTimeline(conn, lo, hi),
  );
}

/**
 * Drop the cached constellation now (the next visit rebuilds it, one build for everyone waiting), and the signed-out
 * pages' shared copies with it (lib/shared-cache.ts, a hard clear): whatever takes something off the public sky takes it
 * off those too, and nothing from before is served again. `soft` is for a change that only adds or puts something back
 * (a date aired, a report cleared): the next visit still gets the old sky while one rebuild runs, and the shared copies
 * refresh the same way. Safe anywhere: outside a request there's nothing to drop.
 */
export function invalidateGraph({ soft = false }: { soft?: boolean } = {}): void {
  clearSharedCache({ hard: !soft });
  if (!soft) {
    skyGeneration++;
    unpacked = null;
    refreshed = null;
  }
  try {
    revalidateTag(GRAPH_TAG, soft ? "max" : { expire: 0 });
  } catch {
    /* not in a route handler or server action (tests, scripts, a render): no cache to drop */
  }
}
