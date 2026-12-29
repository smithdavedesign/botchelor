// The free tools in eight languages (docs/i18n.md; 2026-12-27): each page has an address per language, answers there in
// that language with its own title and links that stay in it, and a random character's words fit whoever they're about.
//
// The languages here are made up, a letter each: every string the code marks for translation comes out as that letter,
// word by word, its {placeholders} kept. So an English word still on a page is one that never went through t(), wherever
// it was put together. The real translations are held by tests/i18n.test.ts.
import type { Metadata } from "next";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const LETTERS = { en: "", es: "б", pt: "в", fr: "г", de: "д", ja: "ж", ko: "з", id: "и" } satisfies Record<Locale, string>;

/** What's asked for, by the address (/es/…) or by the browser, and each made-up language's catalog. */
type Asked = { address: Locale | null; browser: Locale | null; catalogs: Partial<Record<Locale, Messages>> };

const state = vi.hoisted((): Asked => ({ address: null, browser: null, catalogs: {} }));

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, has: () => false, getAll: () => [] }),
  headers: async () => {
    const sent = new Headers();

    if (state.address) sent.set("x-bz-locale", state.address);

    if (state.browser) sent.set("accept-language", state.browser);

    return sent;
  },
}));

vi.mock("@/lib/i18n/catalogs", () => ({
  catalogFor: (locale: Locale) => (state.catalogs[locale] ? { client: {}, server: state.catalogs[locale] } : null),
}));

// The pages that read the show's cast do without it, as they do when the database is down.
vi.mock("@/lib/db", async (original) => ({
  ...(await original<typeof import("@/lib/db")>()),
  getDb: async () => {
    throw new Error("no database in this test");
  },
}));

import I18nProvider from "@/app/I18nProvider";
import * as Ship from "@/app/ship/[a]/[b]/page";
import CaiExportPage from "@/app/tools/character-ai-export/page";
import { useBring } from "@/app/tools/character-ai-export/useBring";
import * as Hub from "@/app/tools/page";
import * as Chemistry from "@/app/tools/oc-chemistry-test/page";
import * as ChemistryResult from "@/app/tools/oc-chemistry-test/result/page";
import * as Names from "@/app/tools/oc-name-generator/page";
import * as NameStyle from "@/app/tools/oc-name-generator/[style]/page";
import * as Questions from "@/app/tools/oc-questions/page";
import * as RandomOcs from "@/app/tools/random-oc-generator/page";
import * as RandomShips from "@/app/tools/random-ship-generator/page";
import * as Chart from "@/app/tools/relationship-chart/page";
import * as Tropes from "@/app/tools/relationship-trope-generator/page";
import * as TropeMoodPage from "@/app/tools/relationship-trope-generator/[mood]/page";
import * as ShipNames from "@/app/tools/ship-name-generator/page";
import { CHEMISTRY_EXAMPLE, CHEMISTRY_RESULT_PATH, chemistryResultHref, namesResultHref } from "@/lib/chemistry-test";
import { EXPRESS_TEXT_MAX } from "@/lib/express-create";
import { LOCALES, type Locale } from "@/lib/i18n/locales";
import { isLocalizedPath, languageAlternates, localizedPath } from "@/lib/i18n/paths";
import { tFor } from "@/lib/i18n/server";
import { translator, type Messages } from "@/lib/i18n/translate";
import { formFor, GENDERS, type Words } from "@/lib/i18n/words";
import { keepWords } from "@/lib/i18n/words-kept";
import { OC_NAME_STYLES, ocNamesHref } from "@/lib/oc-names";
import { OC_QUESTION_THEMES, OC_QUESTIONS } from "@/lib/oc-questions";
import { PLACE_NAMES_PATH, placeNamesHref } from "@/lib/place-names";
import { createFromOc, GENDERED, ocSentence, RANDOM_OC_GENRES, randomOcs, tellOc } from "@/lib/random-oc";
import { randomShip, type ShipCastMember } from "@/lib/random-ship";
import { TROPE_MOODS, TROPES, tropesHref } from "@/lib/relationship-tropes";
import { ogLocale, staticSitemap } from "@/lib/seo";
import { CHEMISTRY_TEST_PATH, LOCALIZED_TOOL_PATHS, OC_NAMES_PATH, OC_QUESTIONS_PATH, RANDOM_OC_PATH, RANDOM_SHIP_PATH, RELATIONSHIP_CHART_PATH, SHIP_TOOL_PATH, TOOLS_PATH, TROPES_PATH } from "@/lib/tool-paths";
import { FREE_TOOLS } from "@/lib/tools";
import { keySets } from "../scripts/i18n-keys";
import { aBrowser, inUse } from "./in-use";

const OTHERS = LOCALES.filter((locale) => locale !== "en");
const KEYS = keySets().all;

const TROPE_NAMES = new Set(TROPES.map(({ name }) => name));

/**
 * A string in a made-up language: each English word a letter, and three forms where a random character's word may have
 * them ("Jealousy" may not: it's a trope's name too, and tests/i18n.test.ts holds the real languages to that).
 */
function lettered(key: string, letter: string): string {
  const text = key.replace(/\{\w+\}|[A-Za-z]+(?:'[a-z]+)*/g, (word) => (word.startsWith("{") ? word : letter));

  return GENDERED.has(key) && !TROPE_NAMES.has(key) ? ["♀", "♂", "⚥"].map((sign) => `${text}${sign}`).join(" | ") : text;
}

for (const locale of OTHERS) state.catalogs[locale] = Object.fromEntries([...KEYS].map((key) => [key, lettered(key, LETTERS[locale])]));

type Props = { params: Promise<{ style: string; mood: string; a: string; b: string }>; searchParams: Promise<Record<string, string>> };

type Page = { default: (props: Props) => Promise<ReactNode>; generateMetadata: (props: Props) => Promise<Metadata> };

/** The page at each address that has one per language. */
const PAGES = new Map<string, Page>([
  [TOOLS_PATH, Hub],
  [RANDOM_OC_PATH, RandomOcs],
  [OC_NAMES_PATH, Names],
  ...OC_NAME_STYLES.map((style): [string, Page] => [ocNamesHref(style), NameStyle]),
  [OC_QUESTIONS_PATH, Questions],
  [SHIP_TOOL_PATH, ShipNames],
  [RANDOM_SHIP_PATH, RandomShips],
  [TROPES_PATH, Tropes],
  ...TROPE_MOODS.map((mood): [string, Page] => [tropesHref(mood), TropeMoodPage]),
  [RELATIONSHIP_CHART_PATH, Chart],
  [CHEMISTRY_TEST_PATH, Chemistry],
]);

/** Those, and the two results. */
function pageAt(pathname: string): Page {
  const page = pathname.startsWith("/ship/") ? Ship : pathname === CHEMISTRY_RESULT_PATH ? ChemistryResult : PAGES.get(pathname);

  if (!page) throw new Error(`no page at ${pathname}`);

  return page;
}

/** An address's page and its tags, as it's asked for: at the address of a language, or by a browser in one. */
async function read(address: string, from: { address?: Locale; browser?: Locale }): Promise<{ html: string; meta: Metadata }> {
  state.address = from.address && from.address !== "en" ? from.address : null;
  state.browser = from.browser ?? null;
  const locale = from.address ?? from.browser ?? "en";
  const { pathname, searchParams } = new URL(address, "https://b.test");
  const page = pageAt(pathname);
  const [a, b] = pathname.split("/").slice(-2);
  const props = (): Props => ({ params: Promise.resolve({ style: b, mood: b, a, b }), searchParams: Promise.resolve(Object.fromEntries(searchParams)) });

  // With the words client components show, as the root layout names them for the page (app/layout.tsx).
  const words = `/i18n/${locale}-test.json`;
  keepWords(words, state.catalogs[locale] ?? {});
  const html = renderToStaticMarkup(createElement(I18nProvider, { locale, words, children: await page.default(props()) }));

  return { html, meta: await page.generateMetadata(props()) };
}

const decoded = (html: string) => html.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const structured = (html: string) => [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)].map((m) => m[1]);

/**
 * What a person reads or hears of a page: its text and the attributes that hold words, and what its structured data says
 * in words. Not the pieces a ship name is made of ("Junip" and "ex"), nor an address of ours written out.
 */
function said(html: string): string {
  const text = html
    .replace(/<script.*?<\/script>/gs, "")
    .replace(/<span class="ship-(?:how|keep-b)".*?<\/span>/g, "")
    .replace(/botchelor\.com\/[\w/-]+/g, " ")
    .replace(/<[^>]+>/g, " ");

  const attributes = [...html.matchAll(/ (?:aria-label|placeholder|alt|title)="([^"]*)"/g)].map((m) => m[1]);
  const data = structured(html).flatMap((json) => [...json.matchAll(/"(?:name|description|text)":"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]));

  return decoded([text, ...attributes, ...data].join("\n"));
}

/** The English words in a text, names aside: anything that starts with a small letter. */
const english = (text: string) => text.match(/(?<![\p{L}\p{N}])[a-z]{2,}(?![\p{L}\p{N}])/gu) ?? [];

/** The addresses a page points at, in its links, its forms and its structured data. */
const pointsAt = (html: string) =>
  [...decoded(html).matchAll(/(?:href|action)="(\/[^"]*)"/g), ...structured(html).join("\n").matchAll(/"(?:url|item)":"https?:\/\/[^/"]+(\/[^"]*)?"/g)].map((m) => m[1] ?? "/");

beforeEach(() => {
  state.address = null;
  state.browser = null;
});

afterEach(() => vi.unstubAllGlobals());

describe("an address per language (lib/tool-paths.ts, lib/i18n/paths.ts)", () => {
  it("covers the hub, every tool, style and mood; the place names stay in English and a ship's names keep their one address", () => {
    expect([...PAGES.keys()].sort()).toEqual([...LOCALIZED_TOOL_PATHS].sort());

    for (const { path } of FREE_TOOLS) expect(isLocalizedPath(path), path).toBe(path !== PLACE_NAMES_PATH);

    for (const path of [placeNamesHref("cozy"), "/ship/juniper/dex"]) expect(isLocalizedPath(path), path).toBe(false);
  });

  it("covers the chemistry test's result too, which no search engine is told of", () => {
    expect(isLocalizedPath(chemistryResultHref(...CHEMISTRY_EXAMPLE))).toBe(true);
    expect(languageAlternates(CHEMISTRY_RESULT_PATH)).toEqual({});
    expect(staticSitemap("https://botchelor.com").filter(({ url }) => url.includes(CHEMISTRY_RESULT_PATH))).toEqual([]);
  });

  it.each([...LOCALIZED_TOOL_PATHS])("%s has its own title, canonical and hreflang lines in every language", async (path) => {
    for (const locale of LOCALES) {
      const { meta } = await read(path, { address: locale });
      const words = [meta.title, meta.description, meta.openGraph?.title, meta.openGraph?.description, meta.twitter?.title, meta.twitter?.description].map(String);

      for (const text of words) {
        expect(text, locale).toMatch(locale === "en" ? /[a-z]{2,}/ : new RegExp(LETTERS[locale]));

        if (locale !== "en") expect(english(text), `${locale}: ${text}`).toEqual([]);
      }

      expect(meta.alternates, locale).toEqual({ canonical: localizedPath(locale, path), languages: languageAlternates(path) });
      expect(meta.openGraph, locale).toMatchObject({ url: localizedPath(locale, path), locale: ogLocale(locale) });
      // Listed in the sitemap, so never kept out of search.
      expect(meta.robots, locale).toBeUndefined();
    }
  });

  it("puts every version in the sitemap, each naming the others", () => {
    const base = "https://botchelor.com";
    const entries = new Map(staticSitemap(base).map((entry) => [entry.url, entry]));

    for (const path of LOCALIZED_TOOL_PATHS) {
      for (const locale of LOCALES) expect(entries.get(`${base}${localizedPath(locale, path)}`)?.alternates?.languages, `${locale} ${path}`).toEqual(languageAlternates(path, base));
    }

    expect(entries.has(`${base}${PLACE_NAMES_PATH}`)).toBe(true);
    expect([...entries.keys()].filter((url) => /\/[a-z]{2}\/tools\/place-name-generator/.test(url))).toEqual([]);
  });

  it("titles each page as nothing else is titled", async () => {
    const titles = [];

    for (const path of LOCALIZED_TOOL_PATHS) titles.push(String((await read(path, {})).meta.title));
    expect(new Set(titles).size).toBe(LOCALIZED_TOOL_PATHS.length);
  });
});

describe("a page in another language", () => {
  // Another batch, a kind and two names too: the words that show only then, and links that carry them.
  const VISITS = [
    ...LOCALIZED_TOOL_PATHS,
    `${OC_NAMES_PATH}?kind=feminine&batch=2`,
    `${ocNamesHref("scifi")}?kind=neutral`,
    `${OC_QUESTIONS_PATH}?q=${OC_QUESTIONS[40].id}`,
    `${RANDOM_OC_PATH}?genre=gothic&kind=neutral&batch=3`,
    `${RANDOM_SHIP_PATH}?pair=2`,
    `${TROPES_PATH}?a=Juniper&b=Dex&batch=2`,
    `${tropesHref("funny")}?a=Juniper`,
  ];

  it.each(VISITS)("%s says nothing in English, and every link, form and address on it stays in the language", async (address) => {
    const { html } = await read(address, { address: "es" });
    expect(english(said(html))).toEqual([]);
    // No word in its three forms at once.
    expect(html).not.toContain(" | ");
    expect(pointsAt(html).filter(isLocalizedPath)).toEqual([]);
    expect(pointsAt(html)).toContain("/es/create");
    expect(html).toContain('href="/es/tools');
  });

  it("the hub puts the place names last and says their places are in English; in English it does neither", async () => {
    const order = (html: string) => FREE_TOOLS.map(({ path }) => ({ path, at: html.search(new RegExp(`href="(/es)?${path}"`)) })).sort((x, y) => x.at - y.at).map(({ path }) => path);
    const note = "Its places are in English.";
    const { html } = await read(TOOLS_PATH, { address: "es" });
    expect(order(html)).toEqual([...FREE_TOOLS.map(({ path }) => path).filter((path) => path !== PLACE_NAMES_PATH), PLACE_NAMES_PATH]);
    expect(html).toContain(lettered(note, LETTERS.es));
    expect(html).toContain(`href="${PLACE_NAMES_PATH}"`);
    const plain = await read(TOOLS_PATH, {});
    expect(order(plain.html)).toEqual(FREE_TOOLS.map(({ path }) => path));
    expect(plain.html).not.toContain(note);
  });

  it("a plain address read in Spanish is in Spanish, with English tags and plain links", async () => {
    const { html, meta } = await read(CHEMISTRY_TEST_PATH, { browser: "es" });
    expect(english(said(html))).toEqual([]);
    expect(pointsAt(html)).toContain("/create");
    expect(pointsAt(html).filter((href) => href.startsWith("/es"))).toEqual([]);
    expect(String(meta.title)).toMatch(/^Ship compatibility test/);
  });
});

describe("a result, at the address people share", () => {
  const [juniper, dex] = CHEMISTRY_EXAMPLE;

  const RESULTS: [string, string, boolean][] = [
    ["a pair's ship names", "/ship/juniper/dex", true],
    ["ship names nobody may have", "/ship/taylor/swift", false],
    ["two names on the love calculator", namesResultHref("Juniper", "Dex"), false],
    ["a name left out", namesResultHref("Juniper", ""), false],
    ["two characters", chemistryResultHref(juniper, dex), false],
    ["one's dealbreaker in the other", chemistryResultHref({ ...juniper, dealbreaker: "Funny people" }, dex), false],
    ["a field too long", chemistryResultHref({ ...juniper, want: "x".repeat(300) }, dex), false],
    ["a character refused", chemistryResultHref(juniper, { ...dex, name: "Taylor Swift" }), false],
  ];

  it.each(RESULTS)("%s: in the reader's language, English for a crawler, and as open to search as it was", async (_what, address, indexed) => {
    const { html, meta } = await read(address, { browser: "es" });
    // What the two are, as typed, stands between quotes.
    expect(english(said(html).replace(/“[^”]*”/g, ""))).toEqual([]);
    expect(english([meta.title, meta.description, meta.openGraph?.title].join(" ").replace(/“[^”]*”/g, ""))).toEqual([]);
    expect(pointsAt(html).filter((href) => href.startsWith("/es"))).toEqual([]);

    if (indexed) expect(meta.robots).toBeUndefined();
    else expect(meta.robots).toMatchObject({ index: false });
    const plain = await read(address, {});
    expect(said(plain.html)).toMatch(/[a-z]{2,}/);
    expect(plain.meta.robots).toEqual(meta.robots);
  });
});

describe("the chemistry test's result, at the address of the language it was asked in", () => {
  const [juniper, dex] = CHEMISTRY_EXAMPLE;

  const ASKED: [string, string][] = [
    ["two names", namesResultHref("Juniper", "Dex", "es")],
    ["a name it can't spell", namesResultHref("桜", "Dex", "es")],
    ["two characters", chemistryResultHref(juniper, dex, "es")],
    ["a field left out", chemistryResultHref({ ...juniper, want: "" }, dex, "es")],
    ["a character refused", chemistryResultHref(juniper, { ...dex, name: "Taylor Swift" }, "es")],
  ];

  it.each(ASKED)("%s: answers in that language whatever the browser says, and stays in it", async (_what, address) => {
    const { html, meta } = await read(address, { address: "es", browser: "de" });
    expect(english(said(html).replace(/“[^”]*”/g, ""))).toEqual([]);
    expect(pointsAt(html).filter(isLocalizedPath)).toEqual([]);
    expect(pointsAt(html)).toContain(`/es${CHEMISTRY_RESULT_PATH}`);
    expect(meta.robots).toMatchObject({ index: false });
  });

  it("is shared at the plain address, for a friend to read in their own", async () => {
    for (const address of [namesResultHref("Juniper", "Dex", "es"), chemistryResultHref(juniper, dex, "es")]) {
      const { html, meta } = await read(address, { address: "es" });
      expect(meta.alternates).toEqual({ canonical: address });
      expect(meta.openGraph).toMatchObject({ url: address });
      expect(decoded(html)).toContain(`value="${address}"`);
    }
  });

  it("sends nothing typed back to the test in that language", async () => {
    await expect(read(CHEMISTRY_RESULT_PATH, { address: "es" })).rejects.toMatchObject({ digest: expect.stringContaining(`;/es${CHEMISTRY_TEST_PATH};`) });
  });

  it("is what the random character's link and the random pair's open, with the two as the page tells them", async () => {
    for (const address of [RANDOM_OC_PATH, `${RANDOM_SHIP_PATH}?pair=2`]) {
      const { html } = await read(address, { address: "es" });
      const [href] = pointsAt(html).filter((to) => to.startsWith(`/es${CHEMISTRY_RESULT_PATH}?`));
      const sent = new URL(href, "https://b.test").searchParams;
      expect(sent.get("in"), address).toBe("es");
      expect(sent.get("a_trait1"), address).toContain(LETTERS.es);
    }
  });
});

describe("the lists behind the tools", () => {
  it("are marked for translation where they're written, every entry", () => {
    const written = [
      ...OC_QUESTIONS.map((question) => question.text),
      ...OC_QUESTION_THEMES.flatMap(({ title, blurb }) => [title, blurb]),
      ...TROPES.flatMap(({ name, how, scene }) => [name, how, scene]),
      ...GENDERED,
    ];

    expect(written.filter((text) => !KEYS.has(text))).toEqual([]);
  });
});

describe("a random character's words fit whoever they're about (lib/i18n/words.ts formFor)", () => {
  const SIGNS = { feminine: "♀", masculine: "♂", neutral: "⚥" } as const;
  /** English with a sign for each form, so every piece can be told from the next. */
  const signed: Words = { locale: "es", t: translator(Object.fromEntries([...GENDERED].map((key) => [key, GENDERS.map((gender) => `${key}${SIGNS[gender]}`).join(" | ")]))) };
  const everyone = RANDOM_OC_GENRES.flatMap((genre) => GENDERS.flatMap((kind) => [1, 2, 3, 40].flatMap((batch) => randomOcs({ genre, kind, batch }))));
  const signsIn = (text: string) => new Set(text.match(/[♀♂⚥]/gu));

  it("takes the form of three that fits, and a text without three as it is", () => {
    expect(GENDERS.map((gender) => formFor(gender, "leal | leal | con lealtad"))).toEqual(["leal", "leal", "con lealtad"]);
    expect(formFor("masculine", "curiosa")).toBe("curiosa");
    expect(formFor("masculine", "ella | él")).toBe("ella | él");
  });

  it("says every piece of a character in the form of their kind, and so does the sentence for /create", () => {
    for (const oc of everyone) {
      const told = tellOc(oc, signed);
      const sign = SIGNS[oc.kind];

      for (const piece of [told.role, told.quirk, ...told.traits, told.want, told.dealbreaker, told.secret]) expect(piece.endsWith(sign), piece).toBe(true);
      expect(signsIn(ocSentence(oc, signed)), oc.name).toEqual(new Set([sign]));
      expect(new URL(createFromOc(oc, signed), "https://b.test").searchParams.get("say")).toBe(ocSentence(oc, signed));
    }
  });

  it("shows no other form on the page", async () => {
    for (const kind of GENDERS) {
      const { html } = await read(`${RANDOM_OC_PATH}?kind=${kind}`, { address: "es" });
      expect(signsIn(decodeURIComponent(html)), kind).toEqual(new Set([SIGNS[kind]]));
    }
  });

  it("fits every character whole in the box on /create, their secret included, in every language", () => {
    for (const locale of LOCALES) {
      const words: Words = { locale, t: tFor(locale) };

      for (const oc of everyone) expect(ocSentence(oc, words).endsWith(words.t("Secret: {secret}.", { secret: tellOc(oc, words).secret })), `${locale} ${oc.name}`).toBe(true);
    }
  });

  it("keeps the sentence for /create inside its limit when a language runs long, and says who they are first", () => {
    for (const times of [1, 2, 3, 6]) {
      const longer: Words = { locale: "de", t: translator(Object.fromEntries([...GENDERED].map((key) => [key, Array(3).fill(Array(times).fill(key).join(" ")).join(" | ")]))) };

      for (const oc of everyone) {
        const sentence = ocSentence(oc, longer);
        expect(sentence.length, sentence).toBeLessThanOrEqual(EXPRESS_TEXT_MAX);
        expect(sentence.startsWith(`${oc.name} (${oc.pronouns}), ${oc.age}, `), sentence).toBe(true);
      }
    }
  });

  it("quotes them in a pair's chemistry as the page says them, and a show character as they wrote it", () => {
    const cast: ShipCastMember[] = [
      { id: "c-wren", name: "Wren Hale", traits: ["loyal", "curious", "dry"], want: "Someone who listens", house: false, portrait: null },
      { id: "c-teo", name: "Teo Marsh", traits: ["stubborn", "gentle", "warm"], want: "Someone who laughs at bad jokes", house: false, portrait: null },
    ];

    const small = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);
    let quoted = 0;

    for (let n = 1; n <= 300; n++) {
      const pair = randomShip(n, n % 2 ? [] : cast, signed);
      const kinds = new Set([pair.a, pair.b].flatMap((side) => (side.kind === "oc" ? [side.oc.kind] : [])));

      for (const reason of pair.chemistry.reasons) {
        // What a woman and a man share is said in the form for neither.
        const shared = kinds.size > 1 && /in common|the same thing/.test(reason);

        const theirs = [pair.a, pair.b].flatMap((side) => {
          if (side.kind === "cast") return [...side.cast.traits, ...`${side.cast.traits.join(" ")} ${side.cast.want}`.toLowerCase().split(" ")];
          const { traits, want } = tellOc(shared ? { ...side.oc, kind: "neutral" } : side.oc, signed);

          return [...traits, small(want)];
        });

        for (const [, words] of reason.matchAll(/“([^”]*)”/g)) {
          quoted++;
          expect(theirs, `pair ${n}: ${reason}`).toContain(words);
        }
      }
    }

    expect(quoted).toBeGreaterThan(50);
  });
});

describe("on from the Character.AI export reader (/tools/character-ai-export)", () => {
  it.each([
    ["es", "/es/tools/character-ai-export", "/es/import?from=cai"],
    [null, "/tools/character-ai-export", "/import?from=cai"],
  ] as const)("the import page is in the language of the address (%s), by the link and with somebody from the export", async (locale, pathname, to) => {
    state.address = locale;
    state.browser = "de";
    expect(pointsAt(renderToStaticMarkup(await CaiExportPage())).filter((path) => path.includes("/import"))).toEqual([to]);

    aBrowser();
    vi.stubGlobal("location", { pathname });
    const sentTo: string[] = [];
    const none = () => {};
    const router = { push: (address: string) => void sentTo.push(address), replace: none, refresh: none, back: none, forward: none, prefetch: none, bfcacheId: "1" };
    const oriel = { name: "Captain Oriel", title: "", description: "He used to fly.", greeting: "", definition: "" };

    function Bring() {
      const { bring } = useBring();

      return createElement("button", { onClick: () => bring(null, oriel) });
    }

    const page = inUse(createElement(AppRouterContext.Provider, { value: router, children: createElement(Bring) }));
    page.fire(page.find((el) => el.tag === "button")!, "onClick");
    await page.until(() => expect(sentTo).toEqual([to]));
  });
});
