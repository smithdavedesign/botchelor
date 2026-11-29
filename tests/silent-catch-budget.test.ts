/**
 * Swallowing `.catch` handlers may not grow. A handler that never looks at its error and neither logs nor rethrows
 * (`.catch(() => null)`, `.catch((e) => [])`) drops the failure where nobody sees it: the page or route carries on with
 * its fallback and the run log has nothing. There were about 1,700 of them on 2026-11-28 across app/ and lib/. New code uses
 * `soft("<where>", fallback)` from lib/soft.ts (`logSoft` in a catch block), which keeps the fallback and writes
 * `[soft] <where>: <error>`; a scheduled job uses lib/job-meter.ts's `failures.soft`.
 *
 * The rule: the total stays at or under BUDGET (lower it when you convert some), and the paths where a silent failure
 * costs money or access have none, or no more than they had.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * 1,717 on 2026-11-28, plus 20 for pull requests already open when this landed (each passed CI against a main without
 * this test). Lower it toward the count when you convert handlers to soft(). Never raise it: use soft() for the new one.
 */
const BUDGET = 1737;

/** None at all: the scheduled jobs (tests/job-catches-ratchet.test.ts too), sign-in, the generation switch, Stripe, webhooks. */
const NONE = [/^app\/api\/jobs\//, /^lib\/auth/, /^lib\/compute/, /^lib\/stripe/, /^app\/api\/webhooks\//, /\/webhook\/route\.ts$/];

/** Money paths that still have a few: no more than these. */
const CAPS: Record<string, number> = { "lib/spend.ts": 5, "lib/webhooks.ts": 2, "lib/adult/billing.ts": 2 };

/** The swallowing handlers in one file's source (the same definition the 2026-11 counts used). */
function swallowingCatches(file: string, text: string): number[] {
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const lines: number[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === "catch") {
      const h = node.arguments[0];
      if (h && (ts.isArrowFunction(h) || ts.isFunctionExpression(h))) {
        const params = h.parameters.map((p) => p.name.getText(sf));
        const body = h.body.getText(sf);
        const usesErr = params.some((p) => new RegExp(`\\b${p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(body));
        if (!usesErr && !/console\.|log\(|report|throw\b/.test(body)) lines.push(sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return lines;
}

const FILES = execFileSync("git", ["ls-files", "app/*.ts", "app/*.tsx", "lib/*.ts", "lib/*.tsx", "middleware.ts", "proxy.ts", "instrumentation.ts", "instrumentation-client.ts"], {
  encoding: "utf8",
})
  .split("\n")
  .filter(Boolean);

describe("swallowing .catch handlers", () => {
  const found = new Map<string, number[]>();
  for (const f of FILES) {
    let text: string;
    try {
      text = readFileSync(f, "utf8");
    } catch {
      continue; // listed by git but deleted in the working tree
    }
    const hits = swallowingCatches(f, text);
    if (hits.length) found.set(f, hits);
  }
  const total = [...found.values()].reduce((s, l) => s + l.length, 0);

  it("reads the tree", () => {
    expect(FILES.length).toBeGreaterThan(1000);
    expect(total).toBeGreaterThan(0);
  });

  it(`the total stays at or under ${BUDGET}`, () => {
    const top = [...found].sort((a, b) => b[1].length - a[1].length).slice(0, 5).map(([f, l]) => `${f} (${l.length})`);
    expect(total, `${total} swallowing .catch handlers, over the budget of ${BUDGET}: use soft("<where>", fallback) from lib/soft.ts for a new one. Most: ${top.join(", ")}`).toBeLessThanOrEqual(BUDGET);
  });

  it("none on the paths that must not fail silently, and no more than their cap on the money paths", () => {
    const bad = [...found].filter(([f]) => NONE.some((re) => re.test(f)) && !(f in CAPS)).map(([f, l]) => `${f}:${l.join(",")}`);
    expect(bad, "use soft() (lib/soft.ts) or the job's failures.soft (lib/job-meter.ts)").toEqual([]);
    for (const [f, cap] of Object.entries(CAPS)) expect(found.get(f)?.length ?? 0, `${f}: ${found.get(f)?.join(",")}`).toBeLessThanOrEqual(cap);
  });

  it("the definition: an ignored error with no log is swallowed; a used error, a log or soft() is not", () => {
    const n = (src: string) => swallowingCatches("x.ts", src).length;
    expect(n("p.catch(() => null)")).toBe(1);
    expect(n("p.catch((e) => [])")).toBe(1);
    expect(n("p.catch(function () { return 0; })")).toBe(1);
    expect(n("p.catch((e) => { console.error(e); return null; })")).toBe(0);
    expect(n("p.catch((e) => fallback(e))")).toBe(0);
    expect(n("p.catch(() => { throw new Error('x'); })")).toBe(0);
    expect(n('p.catch(soft("where", null))')).toBe(0);
  });
});
