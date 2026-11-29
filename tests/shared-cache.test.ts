import { afterEach, describe, expect, it } from "vitest";
import { clearSharedCache, forViewer, setSharedCacheForTests, shared, SHARED_TTL_MS, sharedWhen } from "@/lib/shared-cache";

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
    clearSharedCache();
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
