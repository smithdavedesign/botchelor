/**
 * The words client components show, as a file a browser keeps (lib/i18n/words-file.ts, app/i18n/[file]/route.ts): they were
 * in every page of the site, some 90 KB on the wire each time, in all seven languages.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import I18nProvider, { useLocale, useT } from "@/app/I18nProvider";
import { GET } from "@/app/i18n/[file]/route";
import { catalogFor } from "@/lib/i18n/catalogs";
import { LOCALES } from "@/lib/i18n/locales";
import { wordsFile } from "@/lib/i18n/words-file";
import { wordsAt } from "@/lib/i18n/words-kept";

const get = (file: string) => GET(new Request(`https://botchelor.com/i18n/${file}`), { params: Promise.resolve({ file }) });
const nameOf = (path: string) => path.replace("/i18n/", "");

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("a language's words, as a file", () => {
  it("has each language's own, kept for a year, and English none", async () => {
    expect(wordsFile("en")).toBeNull();
    const paths = new Set<string>();

    for (const locale of LOCALES.filter((l) => l !== "en")) {
      const { path } = wordsFile(locale)!;
      const res = await get(nameOf(path));

      expect(path).toMatch(new RegExp(`^/i18n/${locale}-[0-9a-f]{12}\\.json$`));
      expect(res.status).toBe(200);
      expect(res.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
      expect(await res.json()).toEqual(catalogFor(locale)!.client);
      paths.add(path);
    }

    expect(paths.size).toBe(LOCALES.length - 1);
  });

  it("sends a page from before the last deploy on to today's words", async () => {
    const res = await get("de-0123456789ab.json");

    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(wordsFile("de")!.path);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("has nothing else", async () => {
    for (const file of ["en-0123456789ab.json", "xx-0123456789ab.json", "de.json", "de-0123456789ab.js", "../de-0123456789ab.json"]) expect((await get(file)).status, file).toBe(404);
  });
});

describe("a client component's words", () => {
  const Says = () => createElement("p", { lang: useLocale() }, useT()("Watch"));
  const drawn = (words: string | null) => renderToStaticMarkup(createElement(I18nProvider, { locale: "de", words, children: createElement(Says) }));

  it("are the page's language as the server draws it, with nothing to wait for", () => {
    const asks = vi.fn();
    vi.stubGlobal("fetch", asks);

    expect(drawn(wordsFile("de")!.path)).toBe(`<p lang="de">${catalogFor("de")!.client.Watch}</p>`);
    expect(asks).not.toHaveBeenCalled();
  });

  it("are asked for once, however many ask", async () => {
    const asks = vi.fn(async (_path: string) => Response.json({ Watch: "Ansehen" }));
    vi.stubGlobal("fetch", asks);

    expect(await Promise.all([wordsAt("/i18n/once.json"), wordsAt("/i18n/once.json")])).toEqual([{ Watch: "Ansehen" }, { Watch: "Ansehen" }]);
    expect(asks.mock.calls.map(([path]) => path)).toEqual(["/i18n/once.json"]);
  });

  it("are asked for again when the first answer never came", async () => {
    vi.useFakeTimers();
    const answers = [() => Promise.reject(new TypeError("Load failed")), async () => new Response("", { status: 503 }), async () => Response.json({ Watch: "Ansehen" })];
    vi.stubGlobal("fetch", () => answers.shift()!());
    const words = wordsAt("/i18n/again.json");
    await vi.runAllTimersAsync();

    expect(await words).toEqual({ Watch: "Ansehen" });
  });

  it("are English when they can't be had, so the page still answers", async () => {
    vi.useFakeTimers();
    const asks = vi.fn(() => Promise.reject(new TypeError("Load failed")));
    vi.stubGlobal("fetch", asks);
    const words = wordsAt("/i18n/never.json");
    await vi.runAllTimersAsync();

    expect(await words).toEqual({});
    expect(asks).toHaveBeenCalledTimes(3);
  });

  it("are given up on when an answer never comes, or stops half way", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const cut = (signal: AbortSignal) => new Promise<never>((_, no) => signal.addEventListener("abort", () => no(signal.reason)));
    const began = Date.now();
    const never = vi.fn((_path: string, { signal }: { signal: AbortSignal }) => cut(signal));
    vi.stubGlobal("fetch", never);
    const silent = wordsAt("/i18n/silent.json");
    await vi.runAllTimersAsync();

    expect(await silent).toEqual({});
    expect(never).toHaveBeenCalledTimes(3);
    expect(Date.now() - began).toBeLessThan(25_000);

    const answers = [(signal: AbortSignal) => ({ ok: true, json: () => cut(signal) }), () => ({ ok: true, json: async () => ({ Watch: "Ansehen" }) })];
    vi.stubGlobal("fetch", async (_path: string, { signal }: { signal: AbortSignal }) => answers.shift()!(signal));
    const half = wordsAt("/i18n/half.json");
    await vi.runAllTimersAsync();

    expect(await half).toEqual({ Watch: "Ansehen" });
  });
});
