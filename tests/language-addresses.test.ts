// An address per language for the translated pages (lib/i18n/paths.ts; 2026-12-08, the site audit's last SEO item):
// /es/watch is /watch in Spanish, each version names the others, and the sitemap lists them all.
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LOCALES } from "@/lib/i18n/locales";
import { isLocalizedPath, languageAlternates, LOCALE_HEADER, localizedPath, splitLocalePath } from "@/lib/i18n/paths";
import { tFor } from "@/lib/i18n/server";
import { pageMetadata, SITE_DESCRIPTION, SITE_TITLE, staticSitemap } from "@/lib/seo";
import { proxy } from "@/proxy";

const CHROME = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36";
const page = (url: string, headers: Record<string, string> = {}) => proxy(new NextRequest(url, { headers: { "user-agent": CHROME, ...headers } }));

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("the addresses (lib/i18n/paths.ts)", () => {
  it("puts the language first, keeps English plain, and reads it back", () => {
    expect(localizedPath("es", "/watch")).toBe("/es/watch");
    expect(localizedPath("es", "/")).toBe("/es");
    expect(localizedPath("pt", "/watch?page=2")).toBe("/pt/watch?page=2");
    expect(localizedPath("en", "/watch")).toBe("/watch");
    expect(splitLocalePath("/es/watch")).toEqual({ locale: "es", path: "/watch" });
    expect(splitLocalePath("/ja")).toEqual({ locale: "ja", path: "/" });
    expect(splitLocalePath("/en/watch")).toEqual({ locale: "en", path: "/watch" });
    // Not a language of ours, or not a whole segment.
    expect(splitLocalePath("/zh/watch")).toBeNull();
    expect(splitLocalePath("/espanol")).toBeNull();
    expect(splitLocalePath("/watch")).toBeNull();
  });

  it("gives only the translated pages their other addresses", () => {
    expect(isLocalizedPath("/watch?page=3")).toBe(true);
    expect(isLocalizedPath("/terms")).toBe(false);
    expect(languageAlternates("/terms")).toEqual({});
    expect(languageAlternates("/watch")).toEqual({
      en: "/watch",
      es: "/es/watch",
      "pt-BR": "/pt/watch",
      fr: "/fr/watch",
      de: "/de/watch",
      ja: "/ja/watch",
      ko: "/ko/watch",
      id: "/id/watch",
      "x-default": "/watch",
    });
  });
});

describe("a page's canonical and hreflang (lib/seo.ts pageMetadata)", () => {
  it("names the version asked for as canonical, and every version as an alternate", () => {
    const es = pageMetadata({ title: "Watch · Botchelor", description: "d", path: "/watch", lang: "es" });
    expect(es.alternates?.canonical).toBe("/es/watch");
    expect(es.openGraph?.url).toBe("/es/watch");
    expect(es.alternates?.languages).toEqual(languageAlternates("/watch"));
    const en = pageMetadata({ title: "Watch · Botchelor", description: "d", path: "/watch" });
    expect(en.alternates?.canonical).toBe("/watch");
    expect(en.alternates?.languages).toEqual(es.alternates?.languages);
    // A page with one address keeps it, whatever the request's language.
    expect(pageMetadata({ title: "t", description: "d", path: "/terms", lang: "es" }).alternates).toEqual({ canonical: "/terms" });
  });
});

describe("the sitemap", () => {
  it("lists every version of a translated page, each naming all of them, and one address for the rest", () => {
    const base = "https://botchelor.com";
    const entries = staticSitemap(base);
    const watch = entries.filter((e) => /\/watch$/.test(e.url));
    expect(watch.map((e) => e.url)).toEqual(Object.values(languageAlternates("/watch", base)).filter((u, i, all) => all.indexOf(u) === i));
    for (const e of watch) expect(e.alternates?.languages).toEqual(languageAlternates("/watch", base));
    expect(entries.filter((e) => e.url.endsWith("/terms"))).toHaveLength(1);
    expect(entries.find((e) => e.url === `${base}/es`)).toBeDefined();
  });
});

describe("the proxy", () => {
  it("serves /es/watch from /watch with the language on the request, and its own policy", () => {
    const res = page("https://botchelor.com/es/watch?page=2");
    expect(new URL(res.headers.get("x-middleware-rewrite")!).pathname).toBe("/watch");
    expect(new URL(res.headers.get("x-middleware-rewrite")!).search).toBe("?page=2");
    expect(res.headers.get(`x-middleware-request-${LOCALE_HEADER}`)).toBe("es");
    expect(res.headers.get("content-security-policy-report-only")).toContain("'nonce-");
    expect(page("https://botchelor.com/ko").headers.get("x-middleware-rewrite")).toMatch(/^https:\/\/botchelor\.com\/?$/);
    // A free tool's style has a page of its own, and so an address per language.
    const style = page("https://botchelor.com/ja/tools/oc-name-generator/fantasy?kind=feminine");
    expect(style.headers.get("x-middleware-rewrite")).toBe("https://botchelor.com/tools/oc-name-generator/fantasy?kind=feminine");
    expect(style.headers.get(`x-middleware-request-${LOCALE_HEADER}`)).toBe("ja");
    // So has what the compatibility test's form opens, which isn't a page to find but answers in the language it was asked in.
    const result = page("https://botchelor.com/es/tools/oc-chemistry-test/result?a_name=Ana&b_name=Leo&in=es");
    expect(result.headers.get("x-middleware-rewrite")).toBe("https://botchelor.com/tools/oc-chemistry-test/result?a_name=Ana&b_name=Leo&in=es");
    expect(result.headers.get(`x-middleware-request-${LOCALE_HEADER}`)).toBe("es");
  });

  it("never takes the language from the request itself", () => {
    const res = page("https://botchelor.com/watch", { [LOCALE_HEADER]: "fr" });
    expect(res.headers.get(`x-middleware-request-${LOCALE_HEADER}`)).toBeNull();
    expect((res.headers.get("x-middleware-override-headers") ?? "").split(",")).not.toContain(LOCALE_HEADER);
  });

  it("moves /en/… and a page with one address to the plain address", () => {
    for (const [from, to] of [
      ["https://botchelor.com/en/watch", "https://botchelor.com/watch"],
      ["https://botchelor.com/es/terms", "https://botchelor.com/terms"],
      ["https://botchelor.com/de/characters/abc?x=1", "https://botchelor.com/characters/abc?x=1"],
      // The places' names are English words, and a ship keeps the one address people share.
      ["https://botchelor.com/es/tools/place-name-generator/cozy?batch=2", "https://botchelor.com/tools/place-name-generator/cozy?batch=2"],
      ["https://botchelor.com/es/ship/juniper/dex", "https://botchelor.com/ship/juniper/dex"],
    ]) {
      const res = page(from);
      expect([res.status, res.headers.get("location")], from).toEqual([308, to]);
    }
  });
});

describe("each version's title and description (urlMetaT, the 2026-12-20 SEO audit)", () => {
  it("are in the address's language, so /es is a Spanish result and not an English copy", () => {
    for (const l of LOCALES.filter((x) => x !== "en")) {
      const t = tFor(l);
      expect(t(SITE_TITLE), l).not.toBe(SITE_TITLE);
      expect(t(SITE_DESCRIPTION), l).not.toBe(SITE_DESCRIPTION);
      // /watch?page=2 cuts the brand off the translated title to put the page number before it.
      expect(t("Watch AI blind dates: live rooms, episodes and leagues · Botchelor"), l).toMatch(/ · Botchelor$/);
    }
  });

  it("say the language they're in, for each version's share tags", () => {
    expect(pageMetadata({ title: "Ver", description: "Citas.", path: "/watch", lang: "es", locale: "es" }).openGraph).toMatchObject({ locale: "es_ES", url: "/es/watch" });
  });
});
