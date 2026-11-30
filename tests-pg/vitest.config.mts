import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const root = fileURLToPath(new URL("..", import.meta.url)).replace(/\/$/, "");

/**
 * The race suite (tests-pg/): the concurrency-sensitive caps run against a real Postgres over a pg Pool, several
 * connections at once. PGlite, which the main suite uses, has one connection, so a race test there passes whether or not
 * the code is safe. Runs only with PG_RACE_URL set (.github/workflows/pg-races.yml); the main run's include is tests/ only.
 *
 *   PG_RACE_URL=postgres://postgres@localhost:5432/postgres npm run test:pg
 */
export default defineConfig({
  root,
  resolve: { alias: [{ find: /^@\//, replacement: `${root}/` }] },
  test: {
    environment: "node",
    include: ["tests-pg/**/*.test.ts"],
    setupFiles: ["tests/setup-no-live-checks.ts", "tests/setup-legacy-ids.ts"],
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 120_000,
  },
});
