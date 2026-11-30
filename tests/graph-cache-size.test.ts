import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GraphData, GraphEdge, GraphNode } from "@/lib/graph";

// The Constellation's cache entry past Next's 2 MB limit (lib/graph-cache.ts packSky): it used to stop caching without
// a word, so every visit rebuilt the sky. A fake cast stands in for a big one; Next's data cache is stood in by one that
// refuses an entry past 2 MB the way Next's does (it logs and stores nothing).

const cache = vi.hoisted(() => ({ entries: new Map<string, unknown>(), refused: 0, builds: 0, sky: null as unknown, gate: null as Promise<void> | null, db: {} }));
vi.mock("next/cache", () => ({
  unstable_cache:
    (fn: (...args: unknown[]) => Promise<unknown>, keys: string[]) =>
    async (...args: unknown[]) => {
      const key = `${keys.join(",")}-${JSON.stringify(args)}`;
      if (cache.entries.has(key)) return structuredClone(cache.entries.get(key));
      const value = await fn(...args);
      // Next measures the stored body, which is the value's JSON, as JSON again.
      if (JSON.stringify(JSON.stringify(value)).length > 2 * 1024 * 1024) cache.refused++;
      else cache.entries.set(key, structuredClone(value));
      return value;
    },
  // Like Next's for { expire: 0 }: the entry is gone (this file's stand-in keeps one key).
  revalidateTag: () => cache.entries.clear(),
}));
vi.mock("@/lib/db", () => ({ getDb: async () => cache.db }));
vi.mock("@/lib/graph", () => ({
  constellation: async () => {
    cache.builds++;
    const sky = structuredClone(cache.sky);
    if (cache.gate) await cache.gate;
    return sky;
  },
  pairTimeline: async () => null,
  publicPair: async () => false,
}));

const { setSharedCacheForTests, shared } = await import("@/lib/shared-cache");
const { CACHE_ENTRY_LIMIT, GRAPH_STALE_SECONDS, SKY_WARN_BYTES, cachedConstellation, entryBytes, invalidateGraph, packSky, unpackSky } = await import("@/lib/graph-cache");

/** A cast of `n` characters, each with a public date or two, about 1 KB of sky apiece like the live one (610 KB, 598). */
function fakeSky(n: number): GraphData {
  const nodes: GraphNode[] = Array.from({ length: n }, (_, i) => ({
    id: `char-${i.toString(36)}-${(i * 7919).toString(36)}`,
    name: `Character ${i} ${["Vale", "Rook", "Wren", "Ash", "Moss"][i % 5]}`,
    hue: (i * 37) % 360,
    origin: "person",
    portrait: `/api/assets/portrait-${i.toString(16).padStart(8, "0")}.webp`,
    private: i % 11 === 0,
    degree: 2,
    kind: null,
    kind_label: null,
    community: i % 17,
  })) as GraphNode[];
  const edges: GraphEdge[] = nodes.slice(1).map((b, i) => ({
    a_id: nodes[i].id,
    b_id: b.id,
    masked: false,
    dates: 1 + (i % 4),
    second_dates: i % 2,
    stage: "Just met",
    stage_id: "just_met",
    last_at: new Date(Date.UTC(2026, 10, 1 + (i % 28), i % 24)).toISOString(),
    weight: Math.round(((i * 13) % 100) / 100 * 1000) / 1000,
    first_at: new Date(Date.UTC(2026, 9, 1 + (i % 28))).toISOString(),
    turned_down: { a: i % 2, b: (i + 1) % 2 },
    left_first: { a: i % 3, b: 0, together: 0 },
    met_via: i % 3 ? "blind" : null,
  })) as GraphEdge[];
  const stats = { characters: n, couples: edges.length, dates: n, singles: 0, most_connected: null, deepest: null, cross_kind: 0, triangles: 0, communities: 17, kind_coverage: null };
  return { nodes, edges, stats, kinds: [] };
}

/** The smallest fake cast whose entry is past `bytes`. */
function skyPast(bytes: number): GraphData {
  let n = 500;
  while (entryBytes({ at: 0, data: fakeSky(n) }) <= bytes) n += 250;
  return fakeSky(n);
}

beforeEach(() => {
  invalidateGraph(); // and this file's stand-in cache with it
  cache.entries.clear();
  cache.refused = 0;
  cache.builds = 0;
  cache.gate = null;
});
afterEach(() => vi.restoreAllMocks());

describe("lib/graph-cache: a sky past the cache limit", () => {
  it("below the warning line it's cached as it always was, without a word", () => {
    const warn = vi.fn();
    const stamped = { at: 1, data: fakeSky(598) };
    expect(entryBytes(stamped)).toBeLessThan(SKY_WARN_BYTES);
    expect(packSky(stamped, warn)).toBe(stamped);
    expect(warn).not.toHaveBeenCalled();
  });

  it("between the warning line and the limit it's cached as it is, with a [graph] line", () => {
    const warn = vi.fn();
    const stamped = { at: 1, data: skyPast(SKY_WARN_BYTES) };
    expect(entryBytes(stamped)).toBeLessThanOrEqual(CACHE_ENTRY_LIMIT);
    expect(packSky(stamped, warn)).toBe(stamped);
    expect(warn).toHaveBeenCalledOnce();
    expect(warn.mock.calls[0][0]).toMatch(/^\[graph\] constellation cache entry 1\.\d\d MB \(\d+ characters, \d+ couples\), nearing/);
  });

  it("past the limit it's packed under it, says so, and unpacks to the same sky", () => {
    const warn = vi.fn();
    const stamped = { at: 7, data: skyPast(CACHE_ENTRY_LIMIT) };
    const packed = packSky(stamped, warn);
    expect("gz" in packed.data).toBe(true);
    expect(entryBytes(packed)).toBeLessThan(CACHE_ENTRY_LIMIT / 4);
    expect(warn.mock.calls[0][0]).toMatch(/past the 2\.00 MB cache limit: cached gzipped/);
    expect(unpackSky(packed)).toEqual(stamped);
  });

  it("a big cast is built once and served from the cache after, the same sky every visit", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    cache.sky = skyPast(CACHE_ENTRY_LIMIT);
    const first = await cachedConstellation();
    const second = await cachedConstellation();
    expect(cache.refused).toBe(0);
    expect(cache.builds).toBe(1);
    expect(first).toEqual(cache.sky);
    expect(second).toEqual(cache.sky);
  });

  it("a small cast's entry is the sky itself, unchanged", async () => {
    cache.sky = fakeSky(40);
    expect(await cachedConstellation()).toEqual(cache.sky);
    expect([...cache.entries.values()][0]).toMatchObject({ data: cache.sky });
  });
});

describe("lib/graph-cache: one build and one unpack, however many visit at once", () => {
  const hold = () => {
    let release!: () => void;
    cache.gate = new Promise<void>((r) => (release = r));
    return () => {
      cache.gate = null;
      release();
    };
  };
  const named = (sky: { nodes: { name: string }[] }) => sky.nodes[0].name;

  it("a big sky is unpacked once per build, not once per visit", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    cache.sky = skyPast(CACHE_ENTRY_LIMIT);
    const parse = vi.spyOn(JSON, "parse");
    const first = await cachedConstellation();
    const parsesAfterFirst = parse.mock.calls.length;
    const again = await Promise.all(Array.from({ length: 5 }, () => cachedConstellation()));
    expect(again.every((sky) => sky === again[0])).toBe(true);
    expect(again[0]).toEqual(first);
    // The cache's stand-in parses nothing (structuredClone); five visits, at most the one unpack after the first build.
    expect(parse.mock.calls.length - parsesAfterFirst).toBeLessThanOrEqual(1);
    expect(cache.builds).toBe(1);
  });

  it("20 visits on a cold sky (a restart, an invalidate) wait on one build", async () => {
    cache.sky = fakeSky(40);
    const release = hold();
    const many = Promise.all(Array.from({ length: 20 }, () => cachedConstellation()));
    await new Promise((r) => setTimeout(r, 0));
    release();
    const got = await many;
    expect(cache.builds).toBe(1);
    expect(got.every((sky) => named(sky) === named(cache.sky as never))).toBe(true);
  });

  it("past the stale cap one build serves every visit at once, and the visits after it too", async () => {
    cache.sky = fakeSky(40);
    const start = Date.now();
    await cachedConstellation();
    expect(cache.builds).toBe(1);
    // Ten minutes on with no visit: the entry the cache hands back is too old to serve.
    vi.spyOn(Date, "now").mockReturnValue(start + (GRAPH_STALE_SECONDS + 1) * 1000);
    (cache.sky as { nodes: { name: string }[] }).nodes[0].name = "Renamed";
    const release = hold();
    const many = Promise.all(Array.from({ length: 20 }, () => cachedConstellation()));
    await new Promise((r) => setTimeout(r, 0));
    release();
    expect((await many).every((sky) => named(sky) === "Renamed")).toBe(true);
    expect(cache.builds).toBe(2);
    // The cache still holds the old entry; the build made for it stands in, so the next visit doesn't build again.
    expect(named(await cachedConstellation())).toBe("Renamed");
    expect(cache.builds).toBe(2);
  });

  it("after a hard invalidate no one gets the old sky, nor a build that was on its way before it", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    cache.sky = skyPast(CACHE_ENTRY_LIMIT);
    expect(named(await cachedConstellation())).toBe("Character 0 Vale");
    // A build from before the change is on its way (a past-the-cap visit) when the character leaves the sky.
    vi.spyOn(Date, "now").mockReturnValue(Date.now() + (GRAPH_STALE_SECONDS + 1) * 1000);
    const release = hold();
    const before = cachedConstellation();
    await new Promise((r) => setTimeout(r, 0));
    (cache.sky as { nodes: { name: string }[] }).nodes[0].name = "Gone";
    invalidateGraph();
    const after = cachedConstellation();
    await new Promise((r) => setTimeout(r, 0));
    release();
    expect(named(await before)).toBe("Character 0 Vale"); // the visit that asked before the change
    expect(named(await after)).toBe("Gone");
    expect(named(await cachedConstellation())).toBe("Gone");
  });

  it("invalidateGraph clears the signed-out pages' copies hard; soft (something only added) serves them while one refresh runs", async () => {
    setSharedCacheForTests(true);
    try {
      expect(await shared("board", async () => "old")).toBe("old");
      invalidateGraph({ soft: true });
      expect(await shared("board", async () => "new")).toBe("old");
      await new Promise((r) => setTimeout(r, 0));
      expect(await shared("board", async () => "newer")).toBe("new");
      invalidateGraph();
      expect(await shared("board", async () => "after removal")).toBe("after removal");
    } finally {
      setSharedCacheForTests(null);
    }
  });
});
