/**
 * Limits for the paid calls to outside providers (Venice, fal, Hive, Sightengine, Simli). Node's fetch waits up to
 * 300 s for an answer while Cloudflare drops a silent response at 100 s, so without these a picture kept running (and
 * being paid for) after the visitor had gone. A timeout rejects the fetch with a TimeoutError, which each caller
 * already treats as a provider that didn't answer: a failed draw, a check that couldn't run.
 */

/** A picture or a clip being made: the slow fal and Venice models finish well inside this, under Cloudflare's 100 s. */
export const GENERATE_TIMEOUT_MS = 90_000;
/** A moderation or age check, or a queue's status: small replies, so a long wait means the provider is stuck. */
export const CHECK_TIMEOUT_MS = 20_000;
/** Downloading a file a provider has just made (a picture, a clip of up to MAX_BYTES). */
export const DOWNLOAD_TIMEOUT_MS = 30_000;

let testTimeoutMs: number | null = null;
/** Tests shorten every timeout here to a few milliseconds, to show a hung call is cut off. */
export function setFetchTimeoutsForTests(ms: number | null): void {
  testTimeoutMs = ms;
}

/** A fetch's deadline, per request (a retry or a poll gets a fresh one). */
export const timeoutSignal = (ms: number): AbortSignal => AbortSignal.timeout(testTimeoutMs ?? ms);

export class TooLargeError extends Error {
  constructor() {
    super("file too large");
    this.name = "TooLargeError";
  }
}

/**
 * A response's body, read as it streams in and refused once it passes `maxBytes`: a declared length over the cap is
 * refused before a byte is read, and the count catches a body longer than it said (or with no length at all), so no
 * more than the cap is ever held. Throws TooLargeError ("file too large").
 */
export async function readCapped(res: Response, maxBytes: number): Promise<Buffer> {
  const declared = Number(res.headers.get("content-length") ?? 0);
  if (Number.isFinite(declared) && declared > maxBytes) {
    void res.body?.cancel().catch(() => {});
    throw new TooLargeError();
  }
  if (!res.body) return Buffer.alloc(0);
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      void reader.cancel().catch(() => {});
      throw new TooLargeError();
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks, total);
}
