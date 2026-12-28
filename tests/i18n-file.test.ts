import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CATALOGS } from "@/lib/i18n/catalogs";
import { catalogFile, withNew } from "@/scripts/i18n-file";

const german = readFileSync("lib/i18n/messages/de.ts", "utf8");

/** The German file as a branch that added these strings to the page's half would write it. */
function adding(...keys: string[]): string {
  const { client, server } = CATALOGS.de;
  const words = { ...server, ...Object.fromEntries(keys.map((k) => [k, `DE ${k}`])) };

  return catalogFile(german, { client, server: withNew(Object.keys(server), Object.keys(words), words) });
}

describe("the catalogs' files (scripts/i18n-file.ts)", () => {
  it("are as the script writes them, so adding a string changes only its own line", () => {
    for (const [lang, catalog] of Object.entries(CATALOGS)) {
      const file = readFileSync(`lib/i18n/messages/${lang}.ts`, "utf8");
      expect(catalogFile(file, catalog) === file, `${lang}.ts: run \`npx tsx scripts/i18n-missing.ts --apply <file>\` (docs/i18n.md)`).toBe(true);
    }
  });

  it("a new string goes in beside its nearest in the alphabet, and what was there keeps its place", () => {
    const words = { Watch: "1", Apple: "2", Moon: "3", Aardvark: "4", Mooncake: "5", Moonlight: "6", Zebra: "7" };
    expect(Object.keys(withNew(["Watch", "Apple", "Moon"], Object.keys(words), words))).toEqual(["Aardvark", "Watch", "Zebra", "Apple", "Moon", "Mooncake", "Moonlight"]);
  });

  it("two branches that each add strings merge without a conflict", () => {
    const dir = mkdtempSync(join(tmpdir(), "i18n-file-"));

    try {
      const [ours, base, theirs] = Object.entries({ ours: adding("Where should it reach you?", "Nobody has texted yet."), base: german, theirs: adding("Open your chat?", "The tide is out.") }).map(([name, text]) => {
        const path = join(dir, name);
        writeFileSync(path, text);

        return path;
      });

      // Its exit code is the number of conflicts: anything but 0 throws here.
      const merged = execFileSync("git", ["merge-file", "-p", ours, base, theirs], { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
      expect(merged === adding("Where should it reach you?", "Nobody has texted yet.", "Open your chat?", "The tide is out.")).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
