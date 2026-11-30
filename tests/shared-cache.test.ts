import { afterEach, describe, expect, it } from "vitest";
import { clearSharedCache, forViewer, setSharedCacheForTests, shared, SHARED_TTL_MS, sharedStale, sharedWhen } from "@/lib/shared-cache";

// David, 2026-11-02: "other performance benefits". The main pages took 0.7–1.1 s, one database round trip after
// another; someone signed out now gets what everyone sees from a few seconds' shared copy.

afterEach(() => setSharedCacheForTests(null));

describe("the signed-out pages' shared copy", () => {
  it("loads once for everyone inside the window, then again after it", async () => {
    setSharedCacheForTests(true);
    let loads = 0;
    const load = async () => ({ n: ++loads, at: new Date(0) });
    const t0 = 1_000_000;
    expect((await shared("k", load, t0)).n).toBe(1);
    expect((await shared("k", load, t0 + SHARED_TTL_MS)).n).toBe(1);
    expect((await shared("k", load, t0 + SHARED_TTL_MS + 1)).n).toBe(2);
    // A different key is its own.
    expect((await shared("other", load, t0)).n).toBe(3);
  });

  it("gives each caller its own copy, Dates and all, so one page can't change the next one's", async () => {
    setSharedCacheForTests(true);
    const first = await shared("list", async () => ({ items: [3, 1, 2], at: new Date(5) }));
    first.items.sort();
    first.items.push(9);
    const second = await shared("list", async () => ({ items: [], at: new Date(0) }));
    expect(second.items).toEqual([3, 1, 2]);
    expect(second.at).toBeInstanceOf(Date);
    expect(second.at.getTime()).toBe(5);
  });

  it("runs one load at a time per key, and doesn't keep a failed one", async () => {
    setSharedCacheForTests(true);
    let loads = 0;
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const slow = async () => {
      loads++;
      await gate;
      return loads;
    };
    const both = Promise.all([shared("slow", slow), shared("slow", slow)]);
    release();
    expect(await both).toEqual([1, 1]);
    await expect(shared("bad", async () => Promise.reject(new Error("db down")))).rejects.toThrow("db down");
    expect(await shared("bad", async () => "fine")).toBe("fine");
  });

  it("is only for someone signed out, and is dropped on demand", async () => {
    setSharedCacheForTests(true);
    let loads = 0;
    const load = async () => ++loads;
    expect(await forViewer(null, "page", load)).toBe(1);
    expect(await forViewer(null, "page", load)).toBe(1);
    // A signed-in viewer always reads live.
    expect(await forViewer("user-1", "page", load)).toBe(2);
    clearSharedCache({ hard: true });
    expect(await forViewer(null, "page", load)).toBe(3);
  });

  it("hands over what it can't copy as it is, and doesn't keep it", async () => {
    setSharedCacheForTests(true);
    let loads = 0;
    const load = async () => ({ n: ++loads, fn: () => 1 });
    expect((await shared("fn", load)).n).toBe(1);
    expect((await shared("fn", load)).n).toBe(2);
  });

  it("is off in tests and scripts unless turned on", async () => {
    let loads = 0;
    const load = async () => ++loads;
    expect(await shared("off", load)).toBe(1);
    expect(await shared("off", load)).toBe(2);
  });
});

// 2026-11-28 (the episode page before the Product Hunt launch): a page only some of whose subjects are everyone's alike.
describe("sharedWhen: shared only when the value says it may be", () => {
  const shareable = (v: { open: boolean }) => v.open;

  it("keeps and shares a value it may share, as shared does", async () => {
    setSharedCacheForTests(true);
    let loads = 0;
    const load = async () => ({ open: true, n: ++loads });
    const t0 = 2_000_000;
    expect((await sharedWhen("w", load, shareable, t0)).n).toBe(1);
    expect((await sharedWhen("w", load, shareable, t0 + SHARED_TTL_MS)).n).toBe(1);
    expect((await sharedWhen("w", load, shareable, t0 + SHARED_TTL_MS + 1)).n).toBe(2);
  });

  it("never keeps one it may not, nor hands it to anyone else, even a caller asking at the same moment", async () => {
    setSharedCacheForTests(true);
    let loads = 0;
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const load = async () => {
      const n = ++loads;
      if (n === 1) await gate;
      return { open: false, n };
    };
    const both = Promise.all([sharedWhen("closed", load, shareable), sharedWhen("closed", load, shareable)]);
    release();
    // The second caller waited on the first load, then, it being not to share, read its own.
    expect((await both).map((v) => v.n)).toEqual([1, 2]);
    expect((await sharedWhen("closed", load, shareable)).n).toBe(3);
  });

  it("stops sharing once the value may no longer be shared", async () => {
    setSharedCacheForTests(true);
    let open = true;
    let loads = 0;
    const load = async () => ({ open, n: ++loads });
    const t0 = 3_000_000;
    expect((await sharedWhen("flip", load, shareable, t0)).n).toBe(1);
    open = false;
    expect((await sharedWhen("flip", load, shareable, t0 + SHARED_TTL_MS + 1)).n).toBe(2);
    expect((await sharedWhen("flip", load, shareable, t0 + SHARED_TTL_MS + 2)).n).toBe(3);
  });

  it("keeps out a load a clear came after (a visibility change or a report while it was on its way)", async () => {
    setSharedCacheForTests(true);
    let loads = 0;
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const load = async () => {
      const n = ++loads;
      if (n === 1) await gate;
      return { open: true, n };
    };
    const first = sharedWhen("cleared", load, shareable);
    clearSharedCache();
    release();
    expect((await first).n).toBe(1);
    expect((await sharedWhen("cleared", load, shareable)).n).toBe(2);
    expect((await sharedWhen("cleared", load, shareable)).n).toBe(2);
  });

  it("doesn't keep a failed load, and is off in tests unless turned on", async () => {
    setSharedCacheForTests(true);
    await expect(sharedWhen("bad", async () => Promise.reject(new Error("db down")), () => true)).rejects.toThrow("db down");
    expect(await sharedWhen("bad", async () => "fine", () => true)).toBe("fine");
    setSharedCacheForTests(null);
    let loads = 0;
    const load = async () => ({ open: true, n: ++loads });
    expect((await sharedWhen("off", load, shareable)).n).toBe(1);
    expect((await sharedWhen("off", load, shareable)).n).toBe(2);
  });
});

// Many visitors at once on a cold or just-cleared key: one load between them, never one each (a 10-connection pool).
describe("one load for everyone who asks at once", () => {
  const gated = <T,>(value: (n: number) => T) => {
    let loads = 0;
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const load = async () => {
      const n = ++loads;
      await gate;
      return value(n);
    };
    return { load, release, loads: () => loads };
  };
  const settle = () => new Promise((r) => setTimeout(r, 0));

  it("20 callers on a cold key run the load once, shared and minutes-stale alike", async () => {
    setSharedCacheForTests(true);
    const a = gated((n) => ({ n }));
    const many = Promise.all(Array.from({ length: 20 }, () => shared("cold", a.load)));
    a.release();
    expect((await many).map((v) => v.n)).toEqual(Array(20).fill(1));
    expect(a.loads()).toBe(1);

    const b = gated((n) => ({ n }));
    const stale = Promise.all(Array.from({ length: 20 }, () => sharedStale("cold-stale", b.load, 60_000)));
    b.release();
    const got = await stale;
    expect(got.map((v) => v.n)).toEqual(Array(20).fill(1));
    expect(b.loads()).toBe(1);
    // Each its own copy, so one caller's change can't reach another's.
    got[0].n = 99;
    expect((await sharedStale("cold-stale", b.load, 60_000)).n).toBe(1);
  });

  it("a failed load isn't kept: everyone waiting on it gets the error, and the next caller tries again", async () => {
    setSharedCacheForTests(true);
    let loads = 0;
    let fail!: (e: Error) => void;
    const failing = () => {
      loads++;
      return new Promise<number>((_, reject) => (fail = reject));
    };
    const many = Promise.allSettled(Array.from({ length: 20 }, () => sharedStale("flaky", failing, 60_000)));
    fail(new Error("db down"));
    expect((await many).every((r) => r.status === "rejected")).toBe(true);
    expect(loads).toBe(1);
    expect(await sharedStale("flaky", async () => 7, 60_000)).toBe(7);
    expect(await sharedStale("flaky", async () => 8, 60_000)).toBe(7);
  });

  it("a plain clear serves the kept copy while one refresh runs, then the refreshed one", async () => {
    setSharedCacheForTests(true);
    expect((await shared("board", async () => ({ n: 1 }))).n).toBe(1);
    expect(await sharedStale("stats", async () => 1, 60_000)).toBe(1);
    clearSharedCache();
    const board = gated((n) => ({ n: n + 1 }));
    const boards = await Promise.all(Array.from({ length: 20 }, () => shared("board", board.load)));
    expect(boards.map((v) => v.n)).toEqual(Array(20).fill(1)); // no one waited
    expect(board.loads()).toBe(1);
    board.release();
    await settle();
    expect((await shared("board", board.load)).n).toBe(2);
    expect(board.loads()).toBe(1);

    let statLoads = 0;
    const stat = async () => 1 + ++statLoads;
    const stats = await Promise.all(Array.from({ length: 20 }, () => sharedStale("stats", stat, 60_000)));
    expect(stats).toEqual(Array(20).fill(1));
    await settle();
    expect(statLoads).toBe(1);
    expect(await sharedStale("stats", stat, 60_000)).toBe(2);
    expect(statLoads).toBe(1);
  });

  it("a hard clear serves nothing kept from before it, and keeps out a refresh that was on its way", async () => {
    setSharedCacheForTests(true);
    expect((await shared("board", async () => ({ who: "old" }))).who).toBe("old");
    expect(await sharedStale("stats", async () => "old", 1000, 0)).toBe("old");
    // A refresh starts behind a caller (the copy is old), then the hard clear comes while it's on its way.
    const late = gated(() => "before the clear");
    expect(await sharedStale("stats", late.load, 1000, 5000)).toBe("old");
    clearSharedCache({ hard: true });
    late.release();
    await settle();
    const fresh = gated(() => "new");
    const after = Promise.all(Array.from({ length: 20 }, () => sharedStale("stats", fresh.load, 1000)));
    fresh.release();
    expect(await after).toEqual(Array(20).fill("new"));
    expect(fresh.loads()).toBe(1);
    expect((await shared("board", async () => ({ who: "new" }))).who).toBe("new");
    // And a first load that was on its way when it came isn't joined by anyone after it.
    const before = gated(() => "before");
    const first = sharedStale("cold2", before.load, 60_000);
    clearSharedCache({ hard: true });
    expect(await sharedStale("cold2", async () => "after", 60_000)).toBe("after");
    before.release();
    expect(await first).toBe("before");
    expect(await sharedStale("cold2", async () => "later", 60_000)).toBe("after");
  });

  it("the episode page's entries are never served stale after any clear", async () => {
    setSharedCacheForTests(true);
    let n = 0;
    const load = async () => ({ open: true, n: ++n });
    expect((await sharedWhen("ep", load, (v) => v.open)).n).toBe(1);
    clearSharedCache();
    expect((await sharedWhen("ep", load, (v) => v.open)).n).toBe(2);
  });
});
