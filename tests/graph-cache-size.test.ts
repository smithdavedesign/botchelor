import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GraphData, GraphEdge, GraphNode } from "@/lib/graph";

// The Constellation's cache entry past Next's 2 MB limit (lib/graph-cache.ts packSky): it used to stop caching without
// a word, so every visit rebuilt the sky. A fake cast stands in for a big one; Next's data cache is stood in by one that
// refuses an entry past 2 MB the way Next's does (it logs and stores nothing).

const cache = vi.hoisted(() => ({ entries: new Map<string, unknown>(), refused: 0, builds: 0, sky: null as unknown }));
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
  revalidateTag: () => {},
}));
vi.mock("@/lib/db", () => ({ getDb: async () => ({}) }));
vi.mock("@/lib/graph", () => ({
  constellation: async () => {
    cache.builds++;
    return structuredClone(cache.sky);
  },
  pairTimeline: async () => null,
  publicPair: async () => false,
}));

const { CACHE_ENTRY_LIMIT, SKY_WARN_BYTES, cachedConstellation, entryBytes, packSky, unpackSky } = await import("@/lib/graph-cache");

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
  cache.entries.clear();
  cache.refused = 0;
  cache.builds = 0;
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
