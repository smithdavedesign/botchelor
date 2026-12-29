/**
 * The site's translations (docs/i18n.md). Every string the code translates (`t("…")`, `tr("…")` or `msg("…")` in a
 * file that uses lib/i18n) is in every language's catalog, in the right half: a client component's strings in `client`
 * (the half the browser gets). No catalog keeps a string nothing uses, and every translation keeps its `{placeholders}`.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CATALOGS } from "@/lib/i18n/catalogs";
import { localeFromAcceptLanguage, newCharacterLanguage, pickLocale } from "@/lib/i18n/locales";
import { translator } from "@/lib/i18n/translate";
import { GENDERS } from "@/lib/i18n/words";
import { GENDERED } from "@/lib/random-oc";
import { usedStrings } from "../scripts/i18n-keys";

const ROOT = join(__dirname, "..");

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe("the catalogs", () => {
  const used = usedStrings();
  const clientKeys = new Set(used.filter((u) => u.client).flatMap((u) => u.keys));
  const allKeys = new Set(used.flatMap((u) => u.keys));
  // The words said with one of their three forms picked (lib/i18n/words.ts formFor) are marked in these files. One
  // that another page says too ("Jealousy" is a dealbreaker and a trope) is said there as it stands, so it has one form.
  const PICKED = ["app/create/DeckPreview.tsx", "app/create/FactsStep.tsx", "lib/house-deck.ts", "lib/random-oc.ts", "lib/samples.ts"];
  const saidAsIs = new Set(used.filter(({ file }) => !PICKED.includes(file)).flatMap(({ keys }) => keys));

  it("finds the site's translated strings", () => {
    expect(allKeys.size).toBeGreaterThan(40);
    expect(clientKeys.has("Make your character")).toBe(true);
  });

  for (const [lang, catalog] of Object.entries(CATALOGS)) {
    describe(lang, () => {
      it("has every string the browser shows in its client half", () => {
        expect([...clientKeys].filter((k) => !(k in catalog.client))).toEqual([]);
      });
      it("has every other string in one half or the other", () => {
        expect([...allKeys].filter((k) => !(k in catalog.client) && !(k in catalog.server))).toEqual([]);
      });
      it("keeps no string twice, nor one in the browser's half that only the server shows", () => {
        expect(Object.keys(catalog.client).filter((k) => k in catalog.server)).toEqual([]);
        expect(Object.keys(catalog.client).filter((k) => !clientKeys.has(k))).toEqual([]);
      });
      it("keeps no string the code doesn't use", () => {
        expect([...Object.keys(catalog.client), ...Object.keys(catalog.server)].filter((k) => !allKeys.has(k))).toEqual([]);
      });
      it("keeps every placeholder and translates every string", () => {
        for (const [k, v] of [...Object.entries(catalog.client), ...Object.entries(catalog.server)]) {
          expect(placeholders(v), `${lang}: ${k}`).toEqual(placeholders(k));
          expect(v.trim(), `${lang}: ${k}`).not.toBe("");
        }
      });
      it("gives three forms (feminine | masculine | neutral), none empty, only to a word of a random character's that has one picked everywhere", () => {
        for (const [k, v] of [...Object.entries(catalog.client), ...Object.entries(catalog.server)]) {
          if (!v.includes("|")) continue;
          expect(GENDERED.has(k) && !saidAsIs.has(k), `${lang}: ${k}`).toBe(true);
          const forms = v.split(" | ").filter((form) => form.trim() && !form.includes("|"));
          expect(forms, `${lang}: ${k}`).toHaveLength(GENDERS.length);
          expect(v, `${lang}: ${k}`).toBe(forms.join(" | "));
        }
      });
    });
  }
});

describe("picking the language", () => {
  it("follows the browser's weights, ignoring regions", () => {
    expect(localeFromAcceptLanguage("pt-BR,pt;q=0.9,en;q=0.8")).toBe("pt");
    expect(localeFromAcceptLanguage("es-MX")).toBe("es");
    expect(localeFromAcceptLanguage("nl;q=0.9,de;q=0.5,en;q=0.7")).toBe("en");
    expect(localeFromAcceptLanguage("in-ID")).toBe("id");
    expect(localeFromAcceptLanguage("zh-CN,zh;q=0.9")).toBeNull();
    expect(localeFromAcceptLanguage("ja;q=0,en")).toBe("en");
    expect(localeFromAcceptLanguage(null)).toBeNull();
  });
  it("puts the nav's pick first, then the browser, then English", () => {
    expect(pickLocale("ko", "fr")).toBe("ko");
    expect(pickLocale("en", "fr")).toBe("en");
    expect(pickLocale("xx", "fr")).toBe("fr");
    expect(pickLocale(undefined, undefined)).toBe("en");
  });
  it("falls back to the English and fills placeholders", () => {
    const t = translator({ "{n} unread": "{n} sin leer" });
    expect(t("{n} unread", { n: 3 })).toBe("3 sin leer");
    expect(t("Not translated yet")).toBe("Not translated yet");
  });
});

describe("a new character's language", () => {
  it("is the site's, and unset in English (the sheet's own language, as before)", () => {
    expect(newCharacterLanguage("es")).toBe("es");
    expect(newCharacterLanguage("ja")).toBe("ja");
    expect(newCharacterLanguage("en")).toBeNull();
  });
  it("is applied by the builder to a new character only, never over a pick", () => {
    const src = readFileSync(join(ROOT, "app/create/CreateWizard.tsx"), "utf8");
    expect(src).toContain("return edit || !language || e.language ? e : { ...e, language };");
    expect(src).toContain("useState<CharacterExtras>(() => init?.extras ?? withSiteLanguage(");
  });
});
