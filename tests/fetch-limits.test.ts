// Paid outside calls get timeouts, and a provider's file is read with a size cap (lib/fetch-limits.ts).
import { afterEach, describe, expect, it } from "vitest";
import { readCapped, setFetchTimeoutsForTests, TooLargeError } from "@/lib/fetch-limits";
import { probeHive, setCheckFetchForTests, setCheckSleepForTests } from "@/lib/adult/check";
import { setSimliFetchForTests, simliFaceStatus } from "@/lib/live-face/simli";

/** A body sent in `chunks` pieces of `size` bytes, with whatever content-length the headers claim. */
function streamed(chunks: number, size: number, headers: Record<string, string> = {}): { res: Response; pulled: () => number } {
  let sent = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(c) {
      if (sent >= chunks) return c.close();
      sent++;
      c.enqueue(new Uint8Array(size).fill(7));
    },
  });
  return { res: new Response(body, { headers }), pulled: () => sent };
}

/** A fetch that never answers, only giving up when its signal aborts (as Node's own does). */
const hung = (seen: { signal: AbortSignal | undefined }) =>
  ((_input: unknown, init?: RequestInit) =>
    new Promise<Response>((_resolve, reject) => {
      seen.signal = init?.signal ?? undefined;
      init?.signal?.addEventListener("abort", () => reject(init.signal!.reason));
    })) as typeof fetch;

afterEach(() => {
  setFetchTimeoutsForTests(null);
  setCheckFetchForTests(null);
  setCheckSleepForTests(null);
  setSimliFetchForTests(null);
});

describe("readCapped", () => {
  it("reads a body under the cap whole", async () => {
    const { res } = streamed(3, 10);
    expect((await readCapped(res, 100)).length).toBe(30);
  });

  it("refuses a body with no length once the count passes the cap, without reading the rest", async () => {
    const { res, pulled } = streamed(1000, 10);
    await expect(readCapped(res, 50)).rejects.toBeInstanceOf(TooLargeError);
    expect(pulled()).toBeLessThan(20);
  });

  it("refuses a declared length over the cap before reading anything", async () => {
    const { res, pulled } = streamed(10, 10, { "content-length": "100" });
    await expect(readCapped(res, 50)).rejects.toThrow("file too large");
    expect(pulled()).toBeLessThanOrEqual(1);
  });

  it("catches a content-length that lies by counting", async () => {
    const { res } = streamed(10, 10, { "content-length": "10" });
    await expect(readCapped(res, 50)).rejects.toBeInstanceOf(TooLargeError);
  });
});

describe("a hung provider is cut off", () => {
  it("the Hive probe reports Hive down instead of waiting", async () => {
    setFetchTimeoutsForTests(20);
    const seen = { signal: undefined as AbortSignal | undefined };
    setCheckFetchForTests(hung(seen));
    const started = Date.now();
    const r = await probeHive("key");
    expect(r.result).toBe("down");
    expect(seen.signal?.aborted).toBe(true);
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it("a Simli call rejects with a timeout instead of waiting", async () => {
    setFetchTimeoutsForTests(20);
    const seen = { signal: undefined as AbortSignal | undefined };
    setSimliFetchForTests(hung(seen));
    await expect(simliFaceStatus("key", "face")).rejects.toMatchObject({ name: "TimeoutError" });
    expect(seen.signal?.aborted).toBe(true);
  });
});
