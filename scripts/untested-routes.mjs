#!/usr/bin/env node
/**
 * The API routes no test touches: every app/** /route.ts that no file under tests/ imports (`@/app/…/route`, or a
 * relative path to it) or names by its URL (`/api/x/y`, with each `[param]` segment matching any one segment).
 * tests/untested-routes.test.ts holds the list to tests/untested-routes-baseline.json: it never grows, and it's lowered
 * when a route gets a test.
 *
 *   npm run routes:untested              print the untested routes
 *   npm run routes:untested -- --baseline  rewrite tests/untested-routes-baseline.json to the current list
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
export const BASELINE = join(ROOT, "tests/untested-routes-baseline.json");

function walk(dir, keep, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name.startsWith(".")) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, keep, out);
    else if (keep(name)) out.push(p);
  }
  return out;
}

const rel = (p) => relative(ROOT, p).split(sep).join("/");
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Every route file, as a repo-relative path (`app/api/x/route.ts`). */
export function routeFiles() {
  return walk(join(ROOT, "app"), (n) => /^route\.(ts|tsx|js)$/.test(n)).map(rel).sort();
}

/** The URL a route file serves: route groups `(x)` dropped, `[id]` / `[...rest]` kept as placeholders. */
export function urlOf(file) {
  const segs = file.replace(/^app\//, "").split("/").slice(0, -1).filter((s) => !/^\(.*\)$/.test(s) && !s.startsWith("@"));
  return "/" + segs.join("/");
}

/** A regex that finds the route named in a test's text: its import path or its URL. */
export function matcher(file) {
  const mod = file.replace(/\.(ts|tsx|js)$/, "");
  const imp = `${escape(mod)}["'\`]`; // `@/app/api/x/route"` or `../app/api/x/route"`
  const segs = urlOf(file).split("/").slice(1);
  if (!segs.length) return new RegExp(imp);
  const url = segs
    .map((s) => (/^\[\[?\.\.\./.test(s) ? "[^\\s\"'`?#]+" : /^\[.*\]$/.test(s) ? "[^/\\s\"'`?#]+" : escape(s)))
    .join("/");
  // The URL ends at a quote, a query, a hash or whitespace, so `/api/dates` doesn't count for `/api/dates/[id]`.
  return new RegExp(`${imp}|/${url}(?=["'\`?#\\s)]|$)`);
}

/** The route files no test imports or names. */
export function untestedRoutes(sources) {
  const texts = sources ?? walk(join(ROOT, "tests"), (n) => /\.(ts|tsx|mts|mjs|js|json)$/.test(n) && !n.startsWith("untested-routes")).map((p) => readFileSync(p, "utf8"));
  const all = texts.join("\n");
  return routeFiles().filter((f) => !matcher(f).test(all));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const list = untestedRoutes();
  if (process.argv.includes("--baseline")) {
    writeFileSync(BASELINE, JSON.stringify(list, null, 2) + "\n");
    console.log(`Wrote ${list.length} untested route(s) to ${rel(BASELINE)}`);
  } else {
    for (const f of list) console.log(`${f}  ${urlOf(f)}`);
    console.log(`\n${list.length} of ${routeFiles().length} route(s) named by no test.`);
  }
}
