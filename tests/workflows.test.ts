/**
 * What the GitHub workflows must keep: every action pinned to a full commit SHA (the repo refuses a run otherwise), a
 * failed Postgres check on main reaching someone like the rest of CI, the schema applied over existing rows before
 * it ships, and the live-face workers checked whenever they change.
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
    expect(alert).toMatch(/alert-issue\.sh open "Main is red"/);
  });

  it("checks the live-face workers whenever they change", () => {
    const src = read("live-face-check.yml");
    expect(src).toMatch(/workers\/live-face\*\/\*\*/);
    expect(src).toMatch(/py_compile/);
    expect(src).toMatch(/docker build --check/);
  });
});
