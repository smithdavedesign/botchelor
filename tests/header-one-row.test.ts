/**
 * Six doors on one row (2026-12-13, when Town joined the header). The spacing was measured in a browser, at every width
 * from 901 to 1600px, for every kind of viewer in every language. These hold the two things a later tidy-up could undo
 * without anything looking wrong at first. Source reads of the stylesheets, as the other layout tests do.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CATALOGS } from "@/lib/i18n/catalogs";

const read = (p: string) => readFileSync(join(__dirname, "..", p), "utf8");
const css = read("app/globals.css");
const chrome = read("app/ux/chrome.css");

/** The first block of this media query that holds `has`, to its closing brace at the start of a line. */
function media(sheet: string, query: string, has: string): string {
  for (let at = sheet.indexOf(`${query} {`); at >= 0; at = sheet.indexOf(`${query} {`, at + 1)) {
    const block = sheet.slice(at, sheet.indexOf("\n}", at));

    if (block.includes(has)) return block;
  }

  return "";
}

describe("the header's six doors on one row", () => {
  // The links' own padding and gaps are the desktop row's, so the phone's menu has to say its own: with one of these
  // gone, its rows would shrink to the row's numbers.
  it("stands closer above 900px only: the phone's menu keeps its own spacing", () => {
    const row = media(css, "@media (width > 900px)", ".site-header {");

    for (const rule of [".site-header {", ".site-header > .logo {", ".nav {", ".nav-tools {", ".nav a.nav-ad-link {", ".nav a.token-pill {"]) expect(row).toContain(`\n  ${rule}`);
    const phone = media(css, "@media (max-width: 900px)", ".nav-toggle {");
    expect(phone).toMatch(/\n {2}\.nav \{\s*gap: 0\.5rem;/);
    expect(phone).toMatch(/\n {2}\.nav-links \{[^}]*gap: 0\.15rem;/);
    expect(phone).toMatch(/\n {2}\.nav-links a \{\s*padding: 0\.7rem 0\.9rem;/);
    expect(media(chrome, "@media (max-width: 900px)", ".nav-lang {")).toMatch(/\.nav-lang \{[^}]*padding: 0\.7rem 0\.9rem;/);
  });

  // A link is 40px tall to press and painted at 36: a clear edge above and below, which `background` (the shorthand)
  // would paint again. Only a rule as specific as the hover and current-page ones, and after them, keeps it clear.
  it("makes a link 40px tall to press without painting it taller, high contrast included", () => {
    const link = /\n {2}\.nav \.nav-links > a \{([^}]*)\}/.exec(css);
    expect(link?.[1]).toContain("min-height: 2.5rem;");
    expect(link?.[1]).toContain("border-block: 0.15rem solid transparent;");
    expect(link?.[1]).toContain("background-clip: padding-box;");

    for (const paints of ["\n.nav a:hover {", '\n.nav a[aria-current="page"] {']) {
      expect(css.indexOf(paints), paints).toBeGreaterThan(0);
      expect(css.lastIndexOf(paints), paints).toBeLessThan(link?.index ?? 0);
    }

    expect(media(css, "@media (width > 900px) and (forced-colors: active)", ".nav .nav-links > a {")).toContain("border-block-color: Canvas;");
  });
});

describe("the header's one row on a phone", () => {
  // Linux draws the same words a few pixels wider than a phone does, and that alone put Indonesian on two rows.
  it("keeps the pill to the room the wordmark and the menu button leave it, whatever the font does", () => {
    const words = media(css, "@media (345px <= width <= 900px)", ".token-word {");
    expect(words).toMatch(/a\.token-pill--dates \{\s*max-width: calc\(100vw - 13\.5rem\);/);
    expect(words).toMatch(/\.token-word \{[^}]*min-width: 0;[^}]*text-overflow: ellipsis;/);
  });

  // Measured in a browser on 2026-12-28: at 360px, the commonest width, the words after the count have 100px beside the
  // wordmark and the menu button. A letter takes about 7.4 of them, a Japanese or Korean sign about 14.6.
  it.each(Object.entries(CATALOGS))("in %s the words after the count fit", (_, { client }) => {
    for (const key of ["free date", "free dates", "date left", "dates left"]) {
      const words = client[key];
      const wide = [...words].reduce((sum, sign) => sum + (/[\u3040-\uffef]/.test(sign) ? 14.6 : 7.4), 0);
      expect(wide, `"${words}" is too long for a phone's header`).toBeLessThanOrEqual(100);
    }
  });
});
