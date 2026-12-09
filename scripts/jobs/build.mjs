// Builds scripts/jobs/run-job.ts, and the job routes it imports, into one script, .jobs/run-job.mjs, that plain Node
// runs (the daily-job workflow, docs/hosting.md). Rolldown (vite's bundler, already in the lockfile) reads tsconfig's
// "@/" paths and the .tsx the routes reach; npm packages stay outside the bundle and load from node_modules as usual.
import { createRequire } from "node:module";
import { rolldown } from "rolldown";

const require = createRequire(import.meta.url);
const bare = (id) => !id.startsWith(".") && !id.startsWith("/") && !id.startsWith("@/") && !id.startsWith("\0");
/** "next/server" → "next/server.js": Node's ESM loader wants the file a package without an exports map names. */
const subpath = (id) => (id.startsWith("@") ? id.split("/").length > 2 : id.includes("/"));

const bundle = await rolldown({
  input: "./scripts/jobs/run-job.ts",
  platform: "node",
  tsconfig: "tsconfig.json",
  transform: { jsx: "react-jsx" },
  plugins: [
    {
      name: "externals",
      resolveId(id, importer) {
        if (!importer || !bare(id)) return null;
        if (subpath(id) && !/\.[cm]?js$/.test(id)) {
          try {
            const ext = require.resolve(id).match(/\.[cm]?js$/)?.[0];
            if (ext) return { id: `${id}${ext}`, external: true };
          } catch {
            /* not resolvable from here: left as written */
          }
        }
        return { id, external: true };
      },
    },
  ],
  // Lazy imports of modules the routes also import statically: harmless here, where everything ships together.
  onLog: (level, log, handler) => {
    if (log.code !== "INEFFECTIVE_DYNAMIC_IMPORT") handler(level, log);
  },
});
await bundle.write({ dir: ".jobs", format: "esm", entryFileNames: "run-job.mjs", chunkFileNames: "[name]-[hash].mjs" });
await bundle.close();
console.log("built .jobs/run-job.mjs");
