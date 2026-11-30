import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// One schema apply for scripts/schema-upgrade-check.mjs: `@/` points at SCHEMA_ROOT, the tree whose lib/db.ts is applied
// (a checkout of the base commit, then this one), so the same step file applies either version. Not part of the test
// suite (its include is tests/**).
const root = fileURLToPath(new URL("..", import.meta.url)).replace(/\/$/, "");
const schemaRoot = (process.env.SCHEMA_ROOT || root).replace(/\/$/, "");

export default defineConfig({
  resolve: { alias: [{ find: /^@\//, replacement: `${schemaRoot}/` }] },
  test: {
    root,
    environment: "node",
    include: ["scripts/schema-upgrade.step.ts"],
    testTimeout: 120_000,
  },
});
