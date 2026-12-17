#!/usr/bin/env node
/**
 * npm run gate: the quick local check before pushing a PR (a few minutes, one vitest worker for the 16 GB Mac).
 *
 *   1. tsc --noEmit over the whole project (about a minute)
 *   2. oxlint over the changed files, as CI's typecheck job does (`npm run lint` checks the whole project)
 *   3. the test files this branch changed against origin/main (committed or not), the tests that import a changed
 *      module directly, the tests whose source names a changed file's path or its folder, and the ratchets (ALWAYS
 *      below) every time
 *
 * The full suite, the typecheck and the lint run on GitHub's free runners for every PR and every push to main
 * (.github/workflows/ci.yml, sharded), so this script doesn't repeat them. Merge once every PR check is green.
 *
 *   BASE=<ref> npm run gate   compare against another ref (default origin/main)
 */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";

const BASE = process.env.BASE || "origin/main";
const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
const lines = (s) => s.split("\n").map((l) => l.trim()).filter(Boolean);

const mergeBase = git("merge-base", "HEAD", BASE);
const changed = [
  ...new Set([
    ...lines(git("diff", "--name-only", mergeBase)),
    ...lines(git("ls-files", "--others", "--exclude-standard")),
  ]),
].filter((f) => existsSync(f));

// The tests to run: changed test files, plus every test that imports a changed module directly (`@/lib/x`, `@/app/…`).
// Not `vitest related`: it follows imports transitively, and a shared module (lib/db.ts, lib/media-tools/ffmpeg.ts)
// pulls in most of the suite, which is CI's job. Plus the CSS checks when CSS changed (CSS has no importers).
const testFiles = readdirSync("tests").filter((f) => f.endsWith(".test.ts")).map((f) => `tests/${f}`);
const sources = new Map(testFiles.map((f) => [f, readFileSync(f, "utf8")]));
const modules = changed.filter((f) => /\.(ts|tsx)$/.test(f) && !f.startsWith("tests/") && !f.startsWith("scripts/"));
const picked = new Set(changed.filter((f) => sources.has(f)));
for (const m of modules) {
  const spec = `@/${m.replace(/\.(ts|tsx)$/, "").replace(/\/index$/, "")}`;
  const re = new RegExp(`["']${spec.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["']`);
  for (const [f, src] of sources) if (re.test(src)) picked.add(f);
}
// Tests that read a file as text (a ratchet pinning app/layout.tsx, a doc check reading docs/switches.md) name its path
// rather than import it: run those too. A test of everything in a folder names the folder instead of its files, at least
// two names deep and with two stars: "scripts/town-art/**" (tests/town-art.test.ts) or "app/api/jobs/**".
const FOLDER = /[\w.-]+(?:\/[\w.-]+)+\/(?=\*\*)/g;
const folders = new Map([...sources].map(([t, src]) => [t, src.match(FOLDER) ?? []]));
for (const f of changed) for (const [t, src] of sources) if (src.includes(f) || folders.get(t).some((dir) => f.startsWith(dir))) picked.add(t);
// The ratchets that read the whole tree as text: no import names the change, so the rules above never pick them, and
// they caused 15 of 40 failed CI jobs in three days (2026-11-25 → 11-28): a dead export, an undocumented switch, a copied
// helper, each found 10+ minutes later on CI. Together they take seconds. tests/gate-always.test.ts checks each exists,
// and that every tests/*-ratchet.test.ts and *-budget.test.ts is here.
const ALWAYS = [
  "tests/dead-exports.test.ts",
  "tests/switches-doc.test.ts",
  "tests/text.test.ts",
  "tests/adult-imports.test.ts",
  "tests/person-columns.test.ts",
  "tests/legacy-bare-ids.test.ts",
  "tests/css-tokens.test.ts",
  "tests/css-balance.test.ts",
  "tests/followups-okjson-icons.test.ts",
  "tests/silent-catch-budget.test.ts",
  "tests/clock-pins.test.ts",
  "tests/untested-routes.test.ts",
  // 7 of 24 failed CI runs on 11-28 → 11-30 were these two; with the rest of the ratchets and budgets, each 6–35 ms.
  "tests/i18n-coverage.test.ts",
  "tests/copied-helpers-ratchet.test.ts",
  "tests/accent-text-ratchet.test.ts",
  "tests/job-catches-ratchet.test.ts",
  "tests/summary-shape-init-budget.test.ts",
  "tests/translate-budget.test.ts",
  "tests/pause-everything.test.ts",
];
if (changed.length) ALWAYS.forEach((f) => picked.add(f));
const targets = [...picked].sort();

function step(name, cmd, args) {
  const t = Date.now();
  console.log(`\n▶ ${name}`);
  const r = spawnSync(cmd, args, { stdio: "inherit" });
  const secs = Math.round((Date.now() - t) / 1000);
  if (r.status !== 0) {
    console.error(`✗ ${name} failed (${secs}s)`);
    process.exit(r.status ?? 1);
  }
  console.log(`✓ ${name} (${secs}s)`);
}

console.log(`${changed.length} changed file(s) against ${BASE}`);
step("typecheck", "npx", ["tsc", "--noEmit", "-p", "."]);
const lintable = changed.filter((f) => /\.(ts|tsx|mts|mjs|js|cjs)$/.test(f));
if (lintable.length) step("lint", "npx", ["oxlint", "--report-unused-disable-directives-severity=error", "--no-error-on-unmatched-pattern", ...lintable]);
if (targets.length) {
  step(`${targets.length} test file(s) touching the change`, "npx", ["vitest", "run", "--maxWorkers=1", ...targets]);
} else {
  console.log("\nNo test imports the change directly: CI's full suite covers it.");
}
// New proof screenshots not committed yet: drawn again a third the size, looking the same (scripts/shrink-screenshots.mjs).
// One already committed keeps its first copy in the history, so the script leaves those alone.
if (changed.some((f) => f.startsWith("docs/screenshots/") && f.endsWith(".png"))) {
  step("shrink new screenshots", "node", ["scripts/shrink-screenshots.mjs"]);
}
console.log("\nGate passed. Push, open the PR; CI runs the full suite on GitHub.");
