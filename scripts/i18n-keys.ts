/**
 * The strings the code translates (docs/i18n.md): `t("…")`, `tr("…")` or `msg("…")` in a file that uses lib/i18n, and
 * `clientMsg("…")`, by file and whether a client component shows them. Shared by tests/i18n.test.ts (every catalog has
 * them all) and scripts/i18n-missing.ts (which lists and fills what a catalog lacks).
 */
import { readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { castStrings } from "../lib/cast-words";
import { offTheShowStrings } from "../lib/off-the-show";
import { relationStrings } from "../lib/social/relations";
import { files, isClient, ROOT, source, specs, specsLater } from "./import-graph";

export { ROOT };

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name.startsWith(".")) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(name) && !p.includes(`${join("lib", "i18n")}`)) out.push(p);
  }
  return out;
}

/**
 * Every file whose code the browser runs: each client component, and whatever one of them imports. A share button without
 * its own "use client", or a sentence made by a function in a library, is the browser's as much as the page's.
 */
function inTheBrowser(all: readonly string[]): Set<string> {
  const reached = new Set(all.filter(isClient));

  // `reached` grows as this goes, so what an import brings in is followed too.
  for (const file of reached) for (const next of files(file, [...specs(file), ...specsLater(file)])) reached.add(next);

  return reached;
}

/** The texts written straight after one of these calls: `t("…")`. */
const textsIn = (src: string, call: string): string[] => [...src.matchAll(new RegExp(`\\b(?:${call})\\(\\s*("(?:[^"\\\\]|\\\\.)*")`, "g"))].map((m) => String(JSON.parse(m[1])));

/**
 * Strings marked for translation, by file: whether the browser runs the file, and whether they go in the browser's half
 * of a catalog (`client`). What a file says itself, `t("…")`, does when the browser runs it. What it only marks, `msg("…")`,
 * is said by whoever reads the list: in a library that's taken to be the server, and `clientMsg("…")` says it isn't.
 */
export function usedStrings(): { file: string; browser: boolean; client: boolean; keys: string[] }[] {
  const all = [...walk(join(ROOT, "app")), ...walk(join(ROOT, "lib"))];
  const browser = inTheBrowser(all);
  const found: ReturnType<typeof usedStrings> = [];

  for (const f of all) {
    const src = source(f);
    if (!/from "(@\/lib\/i18n\/[\w-]+|\.\/i18n\/[\w-]+|\.\.\/i18n\/[\w-]+|@\/app\/I18nProvider|\.\/I18nProvider)"/.test(src)) continue;
    const from = { file: relative(ROOT, f), browser: browser.has(f) };

    found.push({ ...from, client: from.browser, keys: textsIn(src, "t|tr") });
    found.push({ ...from, client: isClient(f), keys: textsIn(src, "msg") });
    found.push({ ...from, client: true, keys: textsIn(src, "clientMsg") });
  }

  // The show's own cast say theirs in lib/house.ts, which can't mark it, and in files the prompts read.
  found.push({ file: "lib/cast-words.ts", browser: false, client: false, keys: castStrings() });
  found.push({ file: "lib/off-the-show.ts", browser: false, client: false, keys: offTheShowStrings() });

  // What two people are to each other is in lib/social/kinds.ts, which imports nothing.
  const { forms, page } = relationStrings();
  found.push({ file: "lib/social/relations.ts", browser: true, client: true, keys: forms });
  found.push({ file: "lib/social/relations.ts", browser: false, client: false, keys: page });

  return found;
}

/** Every key, and the ones the browser needs (a catalog's `client` half). */
export function keySets(): { all: Set<string>; client: Set<string> } {
  const used = usedStrings();
  return { all: new Set(used.flatMap((u) => u.keys)), client: new Set(used.filter((u) => u.client).flatMap((u) => u.keys)) };
}
