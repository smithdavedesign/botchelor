/**
 * Opens a ZIP in the browser, locked or not, and hands its JSON files on as they unpack. Character.AI's data export comes
 * locked with a password, which some computers' own unzip refuses to open at all; zip.js reads both kinds of lock. It is
 * loaded apart (loadZipReader), so no page carries it. Nothing leaves the device: neither the file nor the password is
 * ever sent.
 */

/** "not_loaded": the part that reads ZIPs didn't arrive (no connection), which says nothing about the file. */
export type ZipProblem = "locked" | "wrong_password" | "unreadable" | "too_big" | "not_loaded";
/** Where a file's text goes: in pieces, then the end. */
export type TextSink = { push(text: string): void; end(): void };
export class ZipError extends Error {
  constructor(readonly problem: ZipProblem) {
    super(problem);
    this.name = "ZipError";
  }
}

/** A tab that unpacks more than this dies on a phone; no account's text comes near it. */
export const ZIP_UNPACKED_MAX = 400 * 1024 * 1024;
const JSON_FILES_MAX = 5_000;
/** The page is given a moment to draw (its "Reading… 40%") each time this much work has gone by, in milliseconds. */
const BREATH_MS = 50;

/** The part that reads ZIPs. The page asks for it as it opens, so somebody who goes offline before picking a file still can. */
export const loadZipReader = () => import("@zip.js/zip.js/lib/zip-core-native.js");

export const isZip = (bytes: Uint8Array): boolean => bytes[0] === 0x50 && bytes[1] === 0x4b && (bytes[2] === 3 || bytes[2] === 5);

/** The bytes of a text file into a sink as they arrive, so none of it is held whole; `seen` hears how many came. */
export function intoText(out: TextSink, seen: (bytes: number) => void = () => {}): WritableStream<Uint8Array> {
  const decoder = new TextDecoder();
  let rested = performance.now();

  return new WritableStream<Uint8Array>({
    async write(chunk) {
      out.push(decoder.decode(chunk, { stream: true }));
      seen(chunk.byteLength);

      if (performance.now() - rested < BREATH_MS) return;

      await new Promise((r) => setTimeout(r));
      rested = performance.now();
    },
    close() {
      out.push(decoder.decode());
      out.end();
    },
  });
}

/**
 * Reads every .json file of a ZIP through `sink`, one for each; `progress` hears the share unpacked, 0 to 1. Throws
 * ZipError: "locked" when it wants a password and none was given, "wrong_password" when the one given doesn't open it.
 */
export async function readZipJson(
  file: Blob,
  password: string | undefined,
  sink: (name: string) => TextSink,
  progress: (share: number) => void = () => {},
): Promise<number> {
  const { BlobReader, ZipReader, ERR_INVALID_PASSWORD } = await loadZipReader().catch(() => {
    throw new ZipError("not_loaded");
  });
  // No workers: they'd load from an address the build doesn't serve, and the browser unpacks by itself (an old one in
  // script). Any folder name will do ("./maren_v/…", ".maren/…"): nothing here is written to a disk.
  const zip = new ZipReader(new BlobReader(file), { useWebWorkers: false, filenameValidation: "tolerant" });
  let oldLock = false;
  try {
    const entries = (await zip.getEntries()).filter((e) => !e.directory && /\.json$/i.test(e.filename) && !/(?:^|\/)(?:__MACOSX\/|\.[^/]*$)/.test(e.filename)).slice(0, JSON_FILES_MAX);
    if (!entries.length) throw new ZipError("unreadable");
    const total = entries.reduce((n, e) => n + e.uncompressedSize, 0);
    if (total > ZIP_UNPACKED_MAX) throw new ZipError("too_big");
    if (entries.some((e) => e.encrypted) && !password) throw new ZipError("locked");
    oldLock = entries.some((e) => e.zipCrypto);
    let done = 0;
    for (const e of entries) {
      if (e.directory) continue;
      const into = intoText(sink(e.filename), (n) => progress(Math.min(1, (done += n) / Math.max(1, total))));
      await e.getData(into, e.encrypted ? { password } : {});
    }
    return entries.length;
  } catch (err) {
    if (err instanceof ZipError) throw err;
    // The older lock checks one byte: one wrong password in 256 gets past it and unpacks to nonsense instead. The newer
    // one checks properly, so a file that opens and then won't unpack is damaged, not wrongly unlocked.
    const refused = err instanceof Error && err.message === ERR_INVALID_PASSWORD;
    throw new ZipError(refused || oldLock ? "wrong_password" : "unreadable");
  }
}
