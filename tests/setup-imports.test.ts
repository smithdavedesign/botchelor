// What every test file starts with (vitest.config.mts `setupFiles`) is loaded before the test can stand in for a
// module (vi.mock is put above the test's own imports, not above the setup's). Whatever a setup file loads, however
// deep, is the real thing for that whole file. On 2026-12-29 lib/email.ts took the translator at its top; the setup
// reaches lib/email.ts in four imports, so every test started with the real next/headers and the real catalogs behind
// it, and the tests that stand in for those read the real ones (the tools' pages came out in Spanish, 60 failures).
//
// So the setup loads no translator, no catalog and nothing that reads the request. Library code that needs words in a
// language asks for the translator when it writes them (`await import("./i18n/t-for")`), or is handed a `t`.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadedBy, ROOT, specs, wayTo } from "../scripts/import-graph";

/** The files vitest runs before each test file, as its config names them. */
const SETUP = [...readFileSync(join(ROOT, "vitest.config.mts"), "utf8").matchAll(/"(tests\/setup-[\w-]+\.ts)"/g)].map((m) => m[1]);

/** The translator, the catalogs behind it and the module that reads the request's language. */
const WORDS = ["lib/i18n/catalogs.ts", "lib/i18n/t-for.ts", "lib/i18n/server.ts"];

describe("what every test starts with", () => {
  it("is the setup files the config names", () => {
    expect(SETUP).toEqual(expect.arrayContaining(["tests/setup-no-live-checks.ts", "tests/setup-legacy-ids.ts"]));
  });

  it.each(SETUP)("%s loads no translator and no catalog", (setup) => {
    const loaded = loadedBy(setup);

    for (const file of WORDS) expect(loaded.has(join(ROOT, file)) ? wayTo(loaded, join(ROOT, file)) : null, file).toBeNull();
  });

  it.each(SETUP)("%s loads nothing that reads the request", (setup) => {
    const loaded = loadedBy(setup);
    const readers = [...loaded.keys()].flatMap((file) => (specs(file).includes("next/headers") ? [wayTo(loaded, file).join(" > ")] : []));
    expect(readers).toEqual([]);
  });

  it("and the walk is seen to find a way: the address a guest gives writes its email in their language", () => {
    const loaded = loadedBy("lib/way-back.ts");
    expect(wayTo(loaded, join(ROOT, "lib/i18n/catalogs.ts"))).toEqual(["lib/way-back.ts", "lib/i18n/t-for.ts", "lib/i18n/catalogs.ts"]);
  });
});
