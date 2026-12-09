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
// taken from the show's live app spec (doctl, so settings changed in DigitalOcean's dashboard come along; the repo's
// .do/show.yaml when doctl isn't there), plain values as they are, and each key from the keychain
// (vault/botchelor/<NAME>, as everywhere else). Values never reach the screen, a file or an argument: they go to gh on
// its standard input.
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

/** The show's envs: [{ key, value, secret }] from the app level and the web service, the service's last. */
function specEnvs() {
  let spec = null;
  let from = "the live app (doctl)";
  try {
    const apps = JSON.parse(execFileSync("doctl", ["apps", "list", "-o", "json"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }));
    spec = apps.find((a) => a.spec?.name === APP)?.spec ?? null;
  } catch {
    /* no doctl, or not signed in */
  }
  if (!spec) {
    from = "the repo's .do/show.yaml (doctl not available: settings changed only in DigitalOcean's dashboard are missed)";
    spec = yamlEnvs(readFileSync(".do/show.yaml", "utf8"));
  }
  const all = [...(spec.envs ?? []), ...(spec.services ?? []).flatMap((s) => s.envs ?? [])];
  return { from, envs: all.map((e) => ({ key: e.key, value: e.value ?? "", secret: e.type === "SECRET" })) };
}

/** The envs of .do/show.yaml without a YAML parser: each "- key:" with its value: and type: lines. */
function yamlEnvs(text) {
  const envs = [];
  let cur = null;
  for (const line of text.split("\n")) {
    const k = /^\s*- key: ([A-Z0-9_]+)\s*(?:#.*)?$/.exec(line);
    if (k) envs.push((cur = { key: k[1] }));
    else if (cur && /^\s*value: /.test(line)) cur.value = line.replace(/^\s*value: /, "").replace(/^"(.*)"$/, "$1").trim();
    else if (cur && /^\s*type: SECRET/.test(line)) cur.type = "SECRET";
  }
  return { envs };
}

function keychain(name) {
  const r = spawnSync("security", ["find-generic-password", "-s", `vault/botchelor/${name}`, "-w"], { encoding: "utf8" });
  return r.status === 0 ? r.stdout.replace(/\n$/, "") : null;
}

const used = usedNames();
const { from, envs } = specEnvs();
const out = { env: {}, secret: {} };
const missing = [];
for (const e of envs) {
  if (!used.has(e.key) || NEVER.has(e.key)) continue;
  if (e.secret) {
    const v = keychain(e.key);
    if (v) out.secret[e.key] = v;
    else missing.push(e.key);
  } else if (e.value && !PLACEHOLDER.test(e.value)) out.env[e.key] = e.value;
}
console.log(`From ${from}.`);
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
