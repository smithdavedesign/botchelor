/**
 * The fence around tests/i18n-baseline.json (2026-12-09). The baseline only holds a page's count while nobody rewrites
 * it, and `npx tsx scripts/i18n-untranslated.ts --baseline` rewrites it from the code as it is: a change that added
 * English and then refreshed the baseline went through (the Dec 8 header and season pages did). So CI also compares
 * each changed page with itself before the change, with today's checks on both sides: a page may not gain untranslated
 * text, a new page has none, and a moved page keeps its old count. Nothing in the repo can raise that bar.
 *
 * Runs where `I18N_BASE` names the commit before the change (CI's typecheck job: HEAD~1 of the pull request's merge
 * commit; by hand: `I18N_BASE=origin/main npx vitest run tests/i18n-fence.test.ts`). Skipped without it.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { shownFiles, untranslated } from "../scripts/i18n-untranslated";

const ROOT = join(__dirname, "..");
const BASE = process.env.I18N_BASE;
const git = (...args: string[]) => execFileSync("git", args, { cwd: ROOT, encoding: "utf8", maxBuffer: 64 << 20 });

describe.skipIf(!BASE)("no change adds untranslated text (against the commit before it)", () => {
  it("each changed page has no more untranslated text than before", () => {
    const shown = new Set(shownFiles());
    const worse: string[] = [];
    for (const row of git("diff", "--name-status", "-M", BASE!, "--").split("\n").filter(Boolean)) {
      const [status, a, b] = row.split("\t");
      const now = status.startsWith("R") || status.startsWith("C") ? b : a;
      if (status === "D" || !shown.has(now)) continue;
      const before = status === "A" ? "" : status.startsWith("R") || status.startsWith("C") ? a : now;
      const old = before ? untranslated(before, git("show", `${BASE}:${before}`)) : [];
      const cur = untranslated(join(ROOT, now), readFileSync(join(ROOT, now), "utf8"));
      if (cur.length <= old.length) continue;
      const was = new Set(old.map((u) => u.text));
      const added = cur.filter((u) => !was.has(u.text)).map((u) => `  ${now}:${u.line}  ${u.text}`);
      worse.push(`${now}: ${cur.length} untranslated, ${old.length} before\n${added.join("\n")}`);
    }
    expect(worse, `Wrap each in t() (docs/i18n.md) and add it to the catalogs with \`npx tsx scripts/i18n-missing.ts\`.\n\n${worse.join("\n\n")}`).toEqual([]);
  });
});
