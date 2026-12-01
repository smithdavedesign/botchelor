import { readFileSync } from "node:fs";
import { relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import { BaseSequencer, type TestSpecification } from "vitest/node";
import { balanceShards } from "./tests/shards.mjs";

const root = fileURLToPath(new URL(".", import.meta.url)).replace(/\/$/, "");

/** `--shard=i/4` (CI): each shard takes its part of a split balanced by CI's file times (tests/shards.mjs). */
class TimedShards extends BaseSequencer {
  async shard(files: TestSpecification[]): Promise<TestSpecification[]> {
    const { index, count } = this.ctx.config.shard!;
    const times = JSON.parse(readFileSync(`${root}/tests/shard-times.json`, "utf8")) as Record<string, number>;
    const path = (f: TestSpecification) => relative(root, f.moduleId).split(sep).join("/");
    const mine = balanceShards(files.map(path), times, count)[index - 1];
    return files.filter((f) => mine.has(path(f)));
  }
}

export default defineConfig({
  resolve: {
    alias: [
      { find: /^@\//, replacement: `${root}/` },
      // Next's font loaders only exist inside its compiler (app/fonts.ts): a stub under test.
      { find: /^next\/font\/google$/, replacement: `${root}/tests/stubs/next-font-google.ts` },
    ],
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    // Every test starts with the picture checkers' alternatives stubbed to refuse (tests/setup-no-live-checks.ts).
    // CLOCK_AHEAD_DAYS=<n> moves the wall clock n days ahead, CLOCK_AT=<ISO instant> to that moment (tests/setup-clock-ahead.ts,
    // the weekly clock-ahead workflow). First, before the other setup files load any module that keeps a reference to Date.now.
    setupFiles: [...(process.env.CLOCK_AHEAD_DAYS || process.env.CLOCK_AT ? ["tests/setup-clock-ahead.ts"] : []), "tests/setup-no-live-checks.ts", "tests/setup-legacy-ids.ts"],
    sequence: { sequencer: TimedShards },
    // `npm run coverage` only (never the gate or CI): how much of lib/ and app/ the suite runs, as a text summary on the
    // terminal and the full per-file table in coverage/coverage.txt (gitignored). `npm run coverage -- tests/x.test.ts`
    // measures some files' tests alone.
    coverage: {
      provider: "v8",
      include: ["lib/**/*.{ts,tsx}", "app/**/*.{ts,tsx}"],
      reporter: ["text-summary", ["text", { file: "coverage.txt" }]],
      reportsDirectory: "coverage",
    },
    // PGlite (WASM Postgres) boots in about a second; leave headroom on slow CI.
    testTimeout: 20_000,
    hookTimeout: 30_000,
  },
});
