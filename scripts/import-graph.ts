// The imports a file runs, read the way the bundler and the test runner follow them: from a file into everything it
// imports, skipping type-only imports, which load nothing. Shared by the tests that hold what a page sends to the
// browser (tests/client-weight.test.ts) and what every test starts with (tests/setup-imports.test.ts), and by the list
// of texts the browser needs (scripts/i18n-keys.ts).
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";

export const ROOT = join(__dirname, "..");

const sources = new Map<string, string>();

export const source = (file: string): string => {
  let s = sources.get(file);

  if (s === undefined) sources.set(file, (s = readFileSync(file, "utf8")));

  return s;
};

function resolve(from: string, spec: string): string | null {
  const base = spec.startsWith("@/") ? join(ROOT, spec.slice(2)) : spec.startsWith(".") ? join(dirname(from), spec) : null;

  if (!base) return null; // a package

  for (const ext of ["", ".ts", ".tsx", "/index.ts", "/index.tsx"]) {
    const p = base + ext;

    if (existsSync(p) && statSync(p).isFile()) return p;
  }

  return null;
}

/** What a file names in the imports and re-exports it runs, less the type-only ones. */
export function specs(file: string): string[] {
  const s = source(file);
  const out: string[] = [];

  for (const m of s.matchAll(/(?:^|\n)\s*(?:import|export)\s+(type\s+)?([^;]*?)\s+from\s+["']([^"']+)["']/g)) {
    if (m[1]) continue;
    const clause = m[2].trim();
    const names = /^\{([^}]*)\}$/.exec(clause)?.[1].split(",").map((n) => n.trim()).filter(Boolean);

    if (names?.length && names.every((n) => n.startsWith("type "))) continue;
    out.push(m[3]);
  }

  for (const m of s.matchAll(/(?:^|\n)\s*import\s+["']([^"']+)["']/g)) out.push(m[1]);

  return out;
}

/** What it asks for later, with `import("…")`. */
export const specsLater = (file: string): string[] => [...source(file).matchAll(/\bimport\(\s*["']([^"']+)["']\s*\)/g)].map((m) => m[1]);

export const isClient = (file: string): boolean => /^\s*["']use client["']/.test(source(file));

export const files = (from: string, named: readonly string[]): string[] => named.flatMap((spec) => resolve(from, spec) ?? []);

/** The modules a file loads at run time. */
export const imports = (file: string): string[] => files(file, specs(file));

/** Every file `entry` loads when it's imported, itself included, each with the file that brought it in (null: the entry). */
export function loadedBy(entry: string): Map<string, string | null> {
  const from = new Map<string, string | null>([[join(ROOT, entry), null]]);

  // Breadth first, so each is reached by its shortest way in; `from` grows as this goes.
  for (const file of from.keys()) for (const next of imports(file)) if (!from.has(next)) from.set(next, file);

  return from;
}

/** The files on the way from an entry to `file`, as loadedBy found it. */
export function wayTo(from: ReadonlyMap<string, string | null>, file: string): string[] {
  const path: string[] = [];

  for (let f: string | null = file; f; f = from.get(f) ?? null) path.unshift(relative(ROOT, f));

  return path;
}
