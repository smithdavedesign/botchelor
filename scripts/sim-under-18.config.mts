import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// npm run sim:under-18: whether the real model hears somebody say they're under 18, and lets adults talk
// (scripts/sim-under-18.sim.ts). Not part of the test suite (its include is tests/**).
const root = fileURLToPath(new URL("..", import.meta.url)).replace(/\/$/, "");

export default defineConfig({
  resolve: { alias: [{ find: /^@\//, replacement: `${root}/` }] },
  test: {
    root,
    environment: "node",
    include: ["scripts/sim-under-18.sim.ts"],
    testTimeout: 60 * 60_000,
  },
});
