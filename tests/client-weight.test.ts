// The content filter's word lists (lib/safety.ts: the terms, the real people it refuses) are the server's. A page's code in
// the browser loads them only where it runs the check as someone types: the builder (/create), the importer (/import) and
// the Create library. 2026-11-22 audit: they rode along on the home page, /prompts, every character page and the roleplay
// pickers, through modules that needed a number, a type or a picker helper from beside a check
// (lib/express-text.ts, lib/opening-choice.ts, lib/import-paths.ts, lib/studio/library-limits.ts, lib/safety-reasons.ts
// and the checks in lib/roleplay-check.ts and lib/scene-card-check.ts are the splits).
//
// This walks the imports the way the bundler does: from a page (server code) into its client components ("use client")
// and everything they import, skipping type-only imports, which never reach the browser.
//
// Node's own modules never go either (2026-12-27): the bundler doesn't refuse one, it sends a stand-in. For
// `node:crypto` that's 450 KB, and it tries eval, which the Content-Security-Policy blocks. /import carried it for a month
// because one link took its address from a module that, four imports on, reached lib/stripe.ts.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { builtinModules } from "node:module";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { files, imports, ROOT, source, specs } from "./import-graph";

const LISTS = join(ROOT, "lib/safety.ts");

const isClient = (file: string) => /^\s*["']use client["']/.test(source(file));

/** How the browser's code for `entry` reaches `target` (each file on the way), or null when it doesn't. */
function clientPath(entry: string, target: string): string[] | null {
  const start = join(ROOT, entry);
  const key = (f: string, client: boolean) => `${client ? "c" : "s"}:${f}`;
  const from = new Map<string, string | null>([[key(start, isClient(start)), null]]);
  const queue: [string, boolean][] = [[start, isClient(start)]];
  while (queue.length) {
    const [file, client] = queue.shift()!;
    if (client && file === target) {
      const path: string[] = [];
      for (let k: string | null = key(file, client); k; k = from.get(k) ?? null) path.unshift(relative(ROOT, k.slice(2)));
      return path;
    }
    for (const next of imports(file)) {
      const c = client || isClient(next);
      const k = key(next, c);
      if (!from.has(k)) {
        from.set(k, key(file, client));
        queue.push([next, c]);
      }
    }
  }
  return null;
}

describe("the content filter's word lists stay on the server", () => {
  it.each([
    "app/layout.tsx",
    "app/page.tsx",
    "app/characters/[id]/page.tsx",
    "app/prompts/page.tsx",
    "app/companion/[id]/page.tsx",
    "app/couples/[a]/[b]/page.tsx",
    "app/watch/page.tsx",
    "app/swipe/page.tsx",
    "app/matches/page.tsx",
    "app/showcase/page.tsx",
    "app/after-dark/[a]/[b]/page.tsx",
    "app/after-dark/step-in/page.tsx",
  ])("%s doesn't send them to the browser", (entry) => {
    expect(clientPath(entry, LISTS)).toBeNull();
  });

  it("the builder still does, for its check as you type (and so the walk above is seen to find a path)", () => {
    expect(clientPath("app/create/page.tsx", LISTS)).toEqual(expect.arrayContaining(["app/create/CreateWizard.tsx", "lib/safety.ts"]));
  });
});

describe("the compatibility test's word lists stay on the server", () => {
  // Seven languages of them, and every catalog with them (lib/chemistry-words.ts, 2026-12-27).
  it.each([
    "app/tools/oc-chemistry-test/page.tsx",
    "app/tools/oc-chemistry-test/result/page.tsx",
    "app/tools/random-oc-generator/page.tsx",
    "app/tools/random-ship-generator/page.tsx",
    "app/create/page.tsx",
  ])("%s doesn't send them to the browser", (entry) => {
    for (const file of ["lib/chemistry-words.ts", "lib/chemistry-reader.ts"]) expect(clientPath(entry, join(ROOT, file)), file).toBeNull();
  });
});

/** Every use of one of Node's own modules in the browser's code, with the files on the way to it. */
function nodeInTheBrowser(entries: readonly string[]): string[] {
  const from = new Map<string, string | null>(entries.map((f) => [f, null]));
  const found: string[] = [];
  // Breadth first, so each is said by its shortest way in; `from` grows as this goes.
  for (const file of from.keys()) {
    const named = [...specs(file), ...[...source(file).matchAll(/\bimport\(\s*["']([^"']+)["']\s*\)/g)].map((m) => m[1])];
    const node = named.filter((spec) => spec.startsWith("node:") || builtinModules.includes(spec));
    if (node.length) {
      const path: string[] = [];
      for (let f: string | null = file; f; f = from.get(f) ?? null) path.unshift(relative(ROOT, f));
      found.push([...path, ...node].join(" > "));
    }
    for (const next of files(file, named)) if (!from.has(next)) from.set(next, file);
  }
  return found;
}

describe("Node's own modules stay on the server", () => {
  const tracked = execFileSync("git", ["ls-files", "app/*.ts", "app/*.tsx"], { cwd: ROOT, encoding: "utf8" }).split("\n").filter(Boolean).map((f) => join(ROOT, f));

  it("no client component reaches one", () => {
    const clients = tracked.filter((f) => existsSync(f) && isClient(f));
    expect(clients.length).toBeGreaterThan(300);
    expect(nodeInTheBrowser([...clients, join(ROOT, "instrumentation-client.ts")])).toEqual([]);
  });

  it("the walk finds one when it's there", () => {
    expect(nodeInTheBrowser([join(ROOT, "lib/catalog.ts")])).toContain("lib/catalog.ts > lib/stripe.ts > node:crypto");
  });
});
