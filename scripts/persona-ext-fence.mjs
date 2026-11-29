#!/usr/bin/env node
/**
 * The CI path fence for character requests (docs/persona-ext.md). The self-improving loop's fixer builds a feature a
 * character asked for as a persona extension; such a change may touch only an extension's own folder, the registry and
 * its tests. The contract (types.ts) and everything else stay out of its reach.
 *
 * Which PRs it applies to: a branch named `loop/ext-<issue>-<slug>`, and any PR, whatever its branch, whose title, body
 * or head commit names an issue labelled `character-request`. Such a PR also fails unless each of those issues carries
 * David's `david-approved` label (scripts/loop/fix-queue.mjs).
 *
 * Run by CI's typecheck job: `HEAD_REF=<branch> PR_TEXT=<title and body> GH_TOKEN=… node scripts/persona-ext-fence.mjs`
 * lists the changed files from `git diff HEAD^1 HEAD` (the PR's merge commit against its base), reads the named issues'
 * labels from GitHub, and fails on any path outside the fence or a request David hasn't approved.
 */
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export const EXT_BRANCH = /^loop\/ext-/;
export const CHARACTER_REQUEST_LABEL = "character-request";
export const APPROVED_LABEL = "david-approved";

const insideFence = (p) =>
  /^lib\/persona-ext\/[a-z][a-z0-9_]{2,31}\/[^/]+(\/[^/]+)*\.ts$/.test(p) || p === "lib/persona-ext/index.ts" || /^tests\/persona-ext\/[a-z][a-z0-9_]{2,31}\.test\.ts$/.test(p);

/**
 * The changed paths a PR may not change: none unless it's a character-request branch or (`characterRequest`) it names
 * a character-request issue.
 */
export function fencePaths(branch, paths, characterRequest = false) {
  if (!EXT_BRANCH.test(branch ?? "") && !characterRequest) return [];
  return paths.filter((p) => !insideFence(p));
}

/** The issue numbers a PR names: `#123`, an issues/123 link, and the number in a `loop/ext-123-…` branch. */
export function referencedIssues(branch, text) {
  const out = new Set();
  const b = /^loop\/ext-(\d+)/.exec(branch ?? "");
  if (b) out.add(Number(b[1]));
  for (const m of String(text ?? "").matchAll(/(?:^|[^\w&])#(\d{1,7})\b|\/issues\/(\d{1,7})\b/g)) out.add(Number(m[1] ?? m[2]));
  return [...out].filter((n) => n > 0);
}

/**
 * The fence's verdict on one PR. `issues` are the named issues with their labels. `outside`: paths outside the fence;
 * `unapproved`: character requests it names that David hasn't approved.
 */
export function fenceVerdict({ branch, paths, issues }) {
  const requests = issues.filter((i) => i.labels.includes(CHARACTER_REQUEST_LABEL));
  const applies = EXT_BRANCH.test(branch ?? "") || requests.length > 0;
  return {
    applies,
    outside: fencePaths(branch, paths, requests.length > 0),
    unapproved: requests.filter((i) => !i.labels.includes(APPROVED_LABEL)).map((i) => i.number),
  };
}

/**
 * Every issue labelled character-request, open or closed, with its labels: one paged call (two tries), not one per number
 * a PR names (PR bodies here name dozens of PRs, and the typecheck job is a required check). Throws when GitHub can't be read.
 */
function characterRequests(repo) {
  let last = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const out = execFileSync(
        "gh",
        ["api", "--paginate", `repos/${repo}/issues?labels=${CHARACTER_REQUEST_LABEL}&state=all&per_page=100`, "--jq", ".[] | {number, labels: [.labels[].name]}"],
        { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
      );
      return new Map(out.split("\n").filter(Boolean).map((line) => { const i = JSON.parse(line); return [i.number, i.labels]; }));
    } catch (err) {
      last = `${err?.stderr ?? ""}${err?.message ?? ""}`.split("\n")[0].slice(0, 200);
    }
  }
  throw new Error(`couldn't read the character-request issues: ${last}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const branch = process.env.HEAD_REF ?? "";
  if (!branch) process.exit(0); // a push to main: the PR it came from was fenced
  const git = (args) => {
    try {
      return execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    } catch {
      return "";
    }
  };
  const text = `${process.env.PR_TEXT ?? ""}\n${git(["log", "-1", "--format=%B", "HEAD^2"])}`;
  const numbers = referencedIssues(branch, text);
  const repo = process.env.GITHUB_REPOSITORY ?? "";
  let issues = [];
  if (numbers.length && repo) {
    try {
      const requests = characterRequests(repo);
      issues = numbers.map((number) => ({ number, labels: requests.get(number) ?? [] }));
    } catch (err) {
      console.error(`persona-ext fence: ${err instanceof Error ? err.message : err}. Re-run the check.`);
      process.exit(1);
    }
  }
  const paths = execFileSync("git", ["diff", "--name-only", "HEAD^1", "HEAD"], { encoding: "utf8" }).split("\n").filter(Boolean);
  const v = fenceVerdict({ branch, paths, issues });
  if (!v.applies) process.exit(0);
  let failed = false;
  if (v.outside.length) {
    console.error(`A character request's PR (${branch}) may change only lib/persona-ext/<slug>/, lib/persona-ext/index.ts and tests/persona-ext/<slug>.test.ts. Outside the fence:\n${v.outside.map((p) => `  ${p}`).join("\n")}`);
    failed = true;
  }
  if (v.unapproved.length) {
    console.error(`Character request${v.unapproved.length === 1 ? "" : "s"} ${v.unapproved.map((n) => `#${n}`).join(", ")} ${v.unapproved.length === 1 ? "isn't" : "aren't"} labelled ${APPROVED_LABEL}: the loop builds one only once David approves it.`);
    failed = true;
  }
  if (failed) process.exit(1);
  console.log(`persona-ext fence: ${paths.length} files, all inside.`);
}
