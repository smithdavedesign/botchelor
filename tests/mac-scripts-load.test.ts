// The scripts this show runs on the owner's Mac (scripts/crowd/run.sh: the daily clip, the crowd, the Pod) start in plain
// Node, not through Next or Vitest. Node strips types from a `.ts` file but doesn't guess an extension, so a library one
// of them reads breaks it the day that library imports "./something". On 2026-12-29 lib/show-shots-shared.ts did, and
// there was no daily clip for two days: every test passed, since Vitest resolves such an import. So each is loaded here
// as launchd loads it. None starts its work when it's only imported (they check process.argv[1]).
import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "..");
const DIRS = ["scripts/clips", "scripts/crowd", "scripts/pod"];

const LOAD = `
const failed = [];
for (const file of JSON.parse(process.argv[1])) {
  try { await import(file.url); } catch (err) { failed.push(file.name + ": " + String(err?.message ?? err).split("\\n")[0]); }
}
console.log(JSON.stringify(failed));
process.exit(0);
`;

it("every script the Mac runs loads in plain Node", () => {
  const files = DIRS.flatMap((dir) =>
    readdirSync(join(ROOT, dir))
      .filter((f) => f.endsWith(".mjs"))
      .map((f) => ({ name: `${dir}/${f}`, url: pathToFileURL(join(ROOT, dir, f)).href })),
  );

  expect(files.map((f) => f.name)).toContain("scripts/clips/short-film.mjs");

  const out = execFileSync(process.execPath, ["--input-type=module", "-e", LOAD, JSON.stringify(files)], { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 60_000 });

  expect(JSON.parse(out.trim().split("\n").at(-1) ?? "null")).toEqual([]);
}, 60_000);
