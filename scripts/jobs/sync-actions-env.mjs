#!/usr/bin/env node
// Writes the GitHub secret SHOW_JOB_ENV, the show's settings for the daily job's runner on GitHub Actions
// (scripts/jobs/run-job.ts, .github/workflows/daily-job.yml, docs/hosting.md). Run it on the Mac, from the repo:
//
//   node scripts/jobs/sync-actions-env.mjs --dry-run   # the names it would send, and the ones it can't find; no values
//   node scripts/jobs/sync-actions-env.mjs             # sends them: gh secret set SHOW_JOB_ENV
//
// Again after changing a setting or rotating a key the daily job uses, since the runner reads only this copy.
//
// What goes in: only the settings the daily job's code reads (the names in the built runner, scripts/jobs/build.mjs),
// taken from the show's live app spec (DigitalOcean's API, so settings changed in its dashboard come along), plain
// values as they are, and each key from the keychain (vault/botchelor/<NAME>, as everywhere else). A name the keychain
// holds is a key even when the app has it unencrypted, so the runner masks it in the public log. Values never reach the
// screen, a file or an argument: they go to gh on its standard input.
import { execFileSync, spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";

const REPO = "smithdavedesign/botchelor";
const APP = "botchelor-show";
const dry = process.argv.includes("--dry-run");
// Made up per run by the runner, or for routes the job never takes (webhooks, sign-in).
const NEVER = new Set(["CRON_SECRET", "WATCH_ADMIN_TOKEN", "DIDIT_WEBHOOK_SECRET", "COMMIT_SHA", "JOB_RUNNER", "SHOW_JOB_ENV", "BZ_RUN_JOB", "NODE_ENV"]);
const PLACEHOLDER = /^(CHANGE_ME|EV\[.*\])$|\$\{/;

/** The env names the built runner reads: process.env.X, env.X and env["X"]. */
function usedNames() {
  execFileSync(process.execPath, ["scripts/jobs/build.mjs"], { stdio: ["ignore", "ignore", "inherit"] });
  const names = new Set();
  for (const f of readdirSync(".jobs")) {
    for (const m of readFileSync(`.jobs/${f}`, "utf8").matchAll(/\benv(?:\.([A-Z][A-Z0-9_]*)\b|\["([A-Z][A-Z0-9_]*)"\])/g)) names.add(m[1] ?? m[2]);
  }
  return names;
}

function keychain(name) {
  const r = spawnSync("security", ["find-generic-password", "-s", `vault/botchelor/${name}`, "-w"], { encoding: "utf8" });
  return r.status === 0 ? r.stdout.replace(/\n$/, "") : null;
}

/**
 * The live app's envs: [{ key, value, secret }] from the app level and the web service, the service's last. Read from
 * DigitalOcean's API with the keychain's DO_APPS_TOKEN; null when it can't be read.
 */
async function liveEnvs() {
  const token = keychain("DO_APPS_TOKEN");
  if (!token) return null;
  const res = await fetch("https://api.digitalocean.com/v2/apps?per_page=100", { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(30_000) }).catch(() => null);
  if (!res?.ok) return null;
  const spec = (await res.json()).apps?.find((a) => a.spec?.name === APP)?.spec;
  if (!spec) return null;
  const all = [...(spec.envs ?? []), ...(spec.services ?? []).flatMap((s) => s.envs ?? [])];
  return all.map((e) => ({ key: e.key, value: e.value ?? "", secret: e.type === "SECRET" }));
}

const used = usedNames();
const envs = await liveEnvs();
if (!envs) {
  // Never from the repo's .do/show.yaml instead: it has CHANGE_ME where the live app has a value, so a good secret
  // would be replaced by one with settings missing.
  console.error("Couldn't read botchelor-show's live settings (DigitalOcean's API, vault/botchelor/DO_APPS_TOKEN): nothing sent.");
  process.exit(1);
}
const out = { env: {}, secret: {} };
const missing = [];
for (const e of envs) {
  if (!used.has(e.key) || NEVER.has(e.key)) continue;
  const key = keychain(e.key);
  if (key) out.secret[e.key] = key;
  else if (e.secret) missing.push(e.key);
  else if (e.value && !PLACEHOLDER.test(e.value)) out.env[e.key] = e.value;
}
console.log(`Settings (${Object.keys(out.env).length}): ${Object.keys(out.env).sort().join(", ")}`);
console.log(`Keys from the keychain (${Object.keys(out.secret).length}): ${Object.keys(out.secret).sort().join(", ")}`);
if (missing.length) console.log(`Not in the keychain, so left out (add with ~/ai-stack/bin/secrets add botchelor <NAME>, then run again): ${missing.sort().join(", ")}`);
if (!out.secret.DATABASE_URL) {
  console.error("DATABASE_URL isn't in the keychain: nothing sent.");
  process.exit(1);
}
if (dry) {
  console.log("Dry run: nothing sent.");
  process.exit(0);
}
const r = spawnSync("gh", ["secret", "set", "SHOW_JOB_ENV", "--repo", REPO], { input: JSON.stringify(out), stdio: ["pipe", "inherit", "inherit"] });
if (r.status !== 0) process.exit(r.status ?? 1);
console.log(`SHOW_JOB_ENV set on ${REPO}. Try it: gh workflow run daily-job.yml --repo ${REPO} -f part=resume`);
