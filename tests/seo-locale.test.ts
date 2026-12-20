import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { HTML_LANG, LOCALES, OG_LOCALE } from "@/lib/i18n/locales";
import { METADATA_LOCALE, ogLocale, pageMetadata } from "@/lib/seo";

// og:locale names the language a page's share tags are written in: English, except a page with an address per language,
// whose /es/… version is written in Spanish and says so (urlMetaT; tests/language-addresses.test.ts). hreflang alternates are named in one place only, lib/seo.ts pageMetadata, for
// the pages with an address per language (lib/i18n/paths.ts; tests/language-addresses.test.ts).

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(f) ? [p] : [];
  });

describe("og:locale", () => {
  it("every language has one, language_TERRITORY, the same language as <html lang>", () => {
    for (const l of LOCALES) {
      expect(OG_LOCALE[l]).toMatch(/^[a-z]{2}_[A-Z]{2}$/);
      expect(OG_LOCALE[l].slice(0, 2)).toBe(HTML_LANG[l].slice(0, 2));
    }
    expect(OG_LOCALE.pt).toBe("pt_BR");
  });

  it("a page's share tags say English, the language their words are in, unless the page says it translated them", () => {
    expect(METADATA_LOCALE).toBe("en");
    expect(ogLocale()).toBe("en_US");
    const page = pageMetadata({ title: "Watch · Botchelor", description: "Blind dates nobody steers.", path: "/watch" });
    expect(page.openGraph).toMatchObject({ locale: "en_US" });
    expect(pageMetadata({ title: "Ver", description: "Citas a ciegas.", path: "/watch", locale: "es" }).openGraph).toMatchObject({ locale: "es_ES" });
  });

  it("a page with one address names no hreflang alternates, no page writes its own, and none hard-codes og:locale", () => {
    expect(pageMetadata({ title: "t", description: "d", path: "/terms" }).alternates).toEqual({ canonical: "/terms" });
    for (const f of files("app")) {
      const src = readFileSync(f, "utf8");
      expect(src, f).not.toMatch(/locale:\s*"[a-z]{2}_[A-Z]{2}"/);
      expect(src, f).not.toMatch(/languages:\s*\{/);
    }
  });
});
