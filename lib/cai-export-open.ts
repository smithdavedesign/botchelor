/**
 * A Character.AI export, from the file a person picked to its chats (lib/cai-export.ts), without leaving the device: the
 * ZIP as it was downloaded, locked or not (lib/zip-open.ts), or one of the .json files out of it.
 */
import { exportReader, type CaiExport } from "./cai-export";
import { intoText, isZip, readZipJson, ZIP_UNPACKED_MAX, ZipError, type ZipProblem } from "./zip-open";

/** "empty": it is an export's kind of file, and there was no chat or character in it. */
export type ExportProblem = ZipProblem | "empty";

export async function openExport(
  file: Blob & { name?: string },
  password = "",
  progress: (share: number) => void = () => {},
): Promise<{ read: CaiExport } | { problem: ExportProblem }> {
  // The password is the account's email in small letters; a phone's keyboard likes to start one with a capital.
  const tries = [...new Set([password, password.trim(), password.trim().toLowerCase()])];
  let problem: ExportProblem = "unreadable";
  for (const p of tries) {
    const reader = exportReader();
    try {
      if (isZip(new Uint8Array(await file.slice(0, 4).arrayBuffer()))) {
        await readZipJson(file, p || undefined, reader.file, progress);
      } else {
        if (file.size > ZIP_UNPACKED_MAX) return { problem: "too_big" };

        // A photo, a download that stopped at nothing, the web page behind a link that ran out: no export at all.
        if (!/^\s*[[{]/.test(await file.slice(0, 1024).text())) return { problem: "unreadable" };

        let done = 0;
        await file.stream().pipeTo(intoText(reader.file(file.name ?? "export.json"), (n) => progress((done += n) / Math.max(1, file.size))));
      }
      const read = reader.done();
      return read ? { read } : { problem: "empty" };
    } catch (err) {
      problem = err instanceof ZipError ? err.problem : "unreadable";
      if (problem !== "wrong_password") return { problem };
    }
  }
  return { problem };
}
