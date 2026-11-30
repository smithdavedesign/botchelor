#!/usr/bin/env node
/**
 * Refreshes tests/shard-times.json, the per-file times CI's four test shards are balanced by (tests/shards.mjs), from
 * the newest green CI runs on main (or the runs given): each shard's log lists every file it ran and how long it took.
 * Needs the GitHub CLI (`gh`, signed in). Worth running when the shards' file counts or the slow files have moved.
 *
 * One run's times aren't enough: GitHub's runners aren't all as fast as each other, and on the runs of 2026-11-29 a
 * shard on a slow one took about 1.5 times as long as the split said, while another on a fast one took 0.9 times. So
 * each shard's times are first scaled to the times already here (its files' total over what this file has for them),
 * which takes its runner's speed out, and each file gets the median of its scaled times over the runs.
 *
 *   node scripts/shard-times.mjs [run-id …]     default: the newest 5 green runs on main
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const REPO = "smithdavedesign/botchelor";
const RUNS = 5;
const gh = (...args) => execFileSync("gh", args, { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
const runs = process.argv.length > 2
  ? process.argv.slice(2)
  : JSON.parse(gh("run", "list", "--repo", REPO, "--workflow", "ci.yml", "--branch", "main", "--status", "success", "--limit", String(RUNS), "--json", "databaseId")).map((r) => String(r.databaseId));
if (runs.length === 0) throw new Error("no green CI run on main found");

const before = JSON.parse(readFileSync("tests/shard-times.json", "utf8"));
/** Every file's scaled times, one per run that ran it. */
const seen = {};
for (const run of runs) {
  const jobs = JSON.parse(gh("run", "view", run, "--repo", REPO, "--json", "jobs")).jobs.filter((j) => /^test \(\d\/\d\)$/.test(j.name));
  for (const job of jobs) {
    // A file's line: " ✓ tests/x.test.ts (12 tests) 3456ms" (colour codes come through as ^[[…m).
    // eslint-disable-next-line no-control-regex -- the colour codes' escape character is what it strips
    const log = gh("run", "view", run, "--repo", REPO, "--log", "--job", String(job.databaseId)).replace(/(\x1b|\^\[)\[[0-9;]*m/g, "");
    const times = {};
    for (const m of log.matchAll(/[✓❯×] (tests\/\S+\.test\.ts) \(\d+ tests?[^)]*\)(?: \d+ (?:failed|skipped))? *(\d+)ms/g)) times[m[1]] = Number(m[2]);
    const known = Object.keys(times).filter((f) => before[f] !== undefined);
    const ran = known.reduce((s, f) => s + times[f], 0);
    const had = known.reduce((s, f) => s + before[f], 0);
    const speed = ran > 0 && had > 0 ? ran / had : 1;
    for (const [f, ms] of Object.entries(times)) (seen[f] ??= []).push(ms / speed);
  }
}
const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};
const files = Object.keys(seen).filter((f) => existsSync(f)).sort();
if (files.length < 100) throw new Error(`only ${files.length} file times in runs ${runs.join(", ")}: not full CI runs?`);
writeFileSync("tests/shard-times.json", `${JSON.stringify(Object.fromEntries(files.map((f) => [f, Math.round(median(seen[f]))])), null, 1)}\n`);
console.log(`tests/shard-times.json: ${files.length} files from runs ${runs.join(", ")} (was ${Object.keys(before).length})`);
