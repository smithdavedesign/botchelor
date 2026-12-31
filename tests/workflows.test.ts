/**
 * What the GitHub workflows must keep: every action pinned to a full commit SHA (the repo refuses a run otherwise), a
 * failed Postgres check on main reaching someone like the rest of CI, the schema applied over existing rows before
 * it ships, the live-face workers checked whenever they change, and a clone that hangs tried again.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const DIR = join(__dirname, "..", ".github", "workflows");
const read = (name: string) => readFileSync(join(DIR, name), "utf8");
const workflows = readdirSync(DIR).filter((f) => /\.ya?ml$/.test(f));

describe("GitHub workflows", () => {
  it("pin every action to a full commit SHA", () => {
    const loose: string[] = [];
    for (const f of workflows)
      for (const m of read(f).matchAll(/^\s*-?\s*uses:\s*(\S+)/gm))
        if (!m[1].startsWith("./") && !/@[0-9a-f]{40}$/.test(m[1])) loose.push(`${f}: ${m[1]}`);
    expect(loose).toEqual([]);
  });

  it("pg-races applies the schema over seeded rows, then alerts on a red main", () => {
    const src = read("pg-races.yml");
    expect(src).toMatch(/node scripts\/schema-upgrade-check\.mjs/);
    expect(src).toMatch(/fetch-depth: 2/);
    const alert = src.slice(src.indexOf("needs: [pg-races]"));
    expect(alert).toMatch(/if: failure\(\) && github\.event_name == 'push' && github\.ref == 'refs\/heads\/main'/);
    expect(alert).toMatch(/issues: write/);
    expect(alert).toMatch(/alert-issue\.sh open "Main is red \(PG races\)"/);
  });

  // An open "Main is red" holds every merge, and nothing closed it: #3128 held them for a day after main had passed
  // (2026-12-31). Each workflow closes the title it opens and no other, so a pass of one can't hide the other's failure.
  it("close the red-main issue they opened once main passes, on everything the alarm watches", () => {
    const job = (src: string, name: string) => src.split(new RegExp(`^  ${name}:\\n`, "m"))[1]?.split(/^ {2}\S/m)[0] ?? "";
    const title = (body: string, mode: string) => body.match(new RegExp(`alert-issue\\.sh ${mode} "([^"]+)"`))?.[1];
    const needs = (body: string) => body.match(/needs: (.+)/)?.[1];
    const titles: (string | undefined)[] = [];

    for (const [f, red, green] of [
      ["ci.yml", "main-red", "main-green"],
      ["pg-races.yml", "pg-races-red", "pg-races-green"],
    ]) {
      const opens = job(read(f), red);
      const closes = job(read(f), green);

      expect(closes, f).toMatch(/if: success\(\) && github\.event_name == 'push' && github\.ref == 'refs\/heads\/main'/);
      expect(closes, f).toMatch(/issues: write/);
      expect(needs(closes), f).toBe(needs(opens));
      expect(title(opens, "open"), f).toMatch(/^Main is red/); // the merge helper holds on titles that say so
      expect(title(closes, "close"), f).toBe(title(opens, "open"));
      titles.push(title(opens, "open"));
    }

    expect(new Set(titles).size).toBe(2);
  });

  // Three jobs in two days (2026-12-27 and 28) sat in a clone that had stopped and ran into their time limit there.
  it("stop a clone that hangs in what main requires, and start a fresh one", () => {
    const step = (indent: string, lines: string) => new RegExp(`^${indent}- ${lines}`, "gm");
    const uses = String.raw`uses: actions\/checkout@\S+ # v\S+\n`;

    for (const f of ["ci.yml", "pg-races.yml"]) {
      const src = read(f);
      const all = src.match(/uses: actions\/checkout@/g)?.length ?? 0;
      const first = src.match(step("      ", String.raw`${uses}        id: clone\n        timeout-minutes: \d+\n        continue-on-error: true\n`))?.length ?? 0;
      const again = src.match(step("      ", String.raw`if: steps\.clone\.outcome != 'success'\n        ${uses}        timeout-minutes: \d+\n`))?.length ?? 0;

      expect(first, f).toBeGreaterThan(0);
      expect([first, again], `${f}: every clone has a limit and a second step (copy a neighbouring job's two)`).toEqual([all / 2, all / 2]);
    }
  });

  it("checks the live-face workers whenever they change", () => {
    const src = read("live-face-check.yml");
    expect(src).toMatch(/workers\/live-face\*\/\*\*/);
    expect(src).toMatch(/py_compile/);
    expect(src).toMatch(/docker build --check/);
  });
});
