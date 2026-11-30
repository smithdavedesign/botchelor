// A provider's file is read with a size cap and a deadline (lib/fetch-limits.ts readCapped): Replicate's outputs
// (lib/adult/replicate.ts downloadOutput) used to be read whole whenever no content-length said otherwise, and with no
// deadline at all.
import { afterEach, describe, expect, it } from "vitest";
import { setFetchTimeoutsForTests } from "@/lib/fetch-limits";
import { downloadOutput, setReplicateFetchForTests } from "@/lib/adult/replicate";

/** A body sent in `chunks` pieces of `size` bytes, with no content-length, counting how many were pulled. */
function streamed(chunks: number, size: number): { res: Response; pulled: () => number } {
  let sent = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(c) {
      if (sent >= chunks) return c.close();
      sent++;
      c.enqueue(new Uint8Array(size).fill(7));
    },
  });
  return { res: new Response(body, { headers: { "content-type": "video/mp4" } }), pulled: () => sent };
}

afterEach(() => {
  setReplicateFetchForTests(null);
  setFetchTimeoutsForTests(null);
});

describe("Replicate's outputs", () => {
  it("stop at the cap when the file says no length, without reading the rest", async () => {
    const { res, pulled } = streamed(10_000, 1000);
    setReplicateFetchForTests(async () => res);
    await expect(downloadOutput("https://replicate.delivery/x/out.mp4", "r8_test", 5000)).rejects.toThrow(/too large/);
    expect(pulled()).toBeLessThan(20);
  });

  it("still read a file under the cap whole", async () => {
    const { res } = streamed(4, 1000);
    setReplicateFetchForTests(async () => res);
    expect((await downloadOutput("https://replicate.delivery/x/out.mp4", "r8_test", 5000)).bytes.length).toBe(4000);
  });

  it("are given up when the host never answers", async () => {
    setFetchTimeoutsForTests(20);
    let signal: AbortSignal | undefined;
    setReplicateFetchForTests(((_input: unknown, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        signal = init?.signal ?? undefined;
        init?.signal?.addEventListener("abort", () => reject(init.signal!.reason));
      })) as typeof fetch);
    await expect(downloadOutput("https://replicate.delivery/x/out.mp4", "r8_test", 5000)).rejects.toMatchObject({ name: "TimeoutError" });
    expect(signal?.aborted).toBe(true);
  });
});
