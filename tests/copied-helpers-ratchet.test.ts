/**
 * Small helpers copied from file to file instead of shared: a first-name helper, an inline first-word split, an Escape
 * listener written by hand instead of useOverlay (app/useOverlay.ts), a navigator.share handler instead of shareSheet
 * (app/shareSheet.ts), a client fetch read with .json() and no okJson (lib/ok-json.ts). Folding them into one copy each
 * is work for after the launch; until then these counts may only go down. A new copy fails here: use the shared one, or
 * fold one of the old ones in to make room. When a count drops, lower its number below so it can't creep back up.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(__dirname, "..");

/** The most each may count today (2026-11-28; sharing since 2026-12-29). Only ever lowered. */
const MAX = {
  firstNameHelpers: 36,
  inlineFirstWordSplits: 220,
  handRolledEscapeFiles: 24,
  navigatorShareFiles: 6,
  clientFetchJsonWithoutOkJson: 73,
};

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(f) ? [p] : [];
  });
}
const SOURCES = [...files(join(ROOT, "app")), ...files(join(ROOT, "lib"))].map((p) => ({ path: relative(ROOT, p).replace(/\\/g, "/"), src: readFileSync(p, "utf8") }));

/** A const or function whose name says first + name (firstNames, firstNameKind aside: those are lists and types). */
const FIRST_NAME_DEF = /(?:const|function)\s+(\w*[fF]irst\w*[nN]ame\w*)\s*(?:=\s*(?:\([^)]*\)|\w+)\s*(?::\s*\w+)?\s*=>|\()/g;
/** `.split(" ")[0]`, `.split(/\s+/)[0]` and the like. */
const INLINE_SPLIT = /\.split\((?:" "|' '|\/\\s\+\/|\/ \+\/)\)\[0\]/g;
const ESCAPE_KEY = /key\s*===?\s*["']Escape["']/;

function counts() {
  const firstNames = SOURCES.flatMap(({ path, src }) =>
    [...src.matchAll(FIRST_NAME_DEF)].map((m) => m[1]).filter((n) => !/^firstname(s|kind)/i.test(n)).map((n) => `${path}: ${n}`),
  );
  return {
    firstNameHelpers: firstNames,
    inlineFirstWordSplits: SOURCES.flatMap(({ path, src }) => (src.match(INLINE_SPLIT) ?? []).map(() => path)),
    handRolledEscapeFiles: SOURCES.filter(({ path, src }) => ESCAPE_KEY.test(src) && !src.includes("useOverlay") && !path.endsWith("useOverlay.ts")).map((f) => f.path),
    navigatorShareFiles: SOURCES.filter(({ src }) => src.includes("navigator.share")).map((f) => f.path),
    clientFetchJsonWithoutOkJson: SOURCES.filter(
      ({ path, src }) => path.startsWith("app/") && /^\s*["']use client/m.test(src) && src.includes("fetch(") && src.includes(".json()") && !src.includes("okJson"),
    ).map((f) => f.path),
  };
}

describe("copied helpers don't multiply", () => {
  const now = counts();
  it.each(Object.keys(MAX) as (keyof typeof MAX)[])("%s", (key) => {
    expect(now[key].length, `${key}: ${now[key].length} now, at most ${MAX[key]}. Use the shared helper instead of a new copy.\n${now[key].join("\n")}`).toBeLessThanOrEqual(MAX[key]);
  });

  it("the patterns find what they're for", () => {
    expect("const firstName = (n: string) => n.split(' ')[0];".match(FIRST_NAME_DEF)).toHaveLength(1);
    expect("function shortFirstName(x) {".match(FIRST_NAME_DEF)).toHaveLength(1);
    expect('name.split(" ")[0] + a.split(/\\s+/)[0]'.match(INLINE_SPLIT)).toHaveLength(2);
    expect(ESCAPE_KEY.test('if (e.key === "Escape") close();')).toBe(true);
  });
});
