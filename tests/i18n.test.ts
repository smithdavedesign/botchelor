/**
 * The site's translations (docs/i18n.md). Every string the code translates (`t("…")`, `tr("…")` or `msg("…")` in a
 * file that uses lib/i18n) is in every language's catalog, in the right half: a client component's strings in `client`
 * (the half the browser gets). No catalog keeps a string nothing uses, and every translation keeps its `{placeholders}`.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CAST_TRAITS } from "@/lib/cast-words";
import { CATALOGS } from "@/lib/i18n/catalogs";
import { localeFromAcceptLanguage, newCharacterLanguage, pickLocale } from "@/lib/i18n/locales";
import { translator } from "@/lib/i18n/translate";
import { GENDERS } from "@/lib/i18n/words";
import { GENDERED } from "@/lib/random-oc";
import { RELATIONS } from "@/lib/social/relations";
import { usedStrings } from "../scripts/i18n-keys";
import FRENCH_TU from "./french-tu.json";

const ROOT = join(__dirname, "..");

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe("the catalogs", () => {
  const used = usedStrings();
  const clientKeys = new Set(used.filter((u) => u.client).flatMap((u) => u.keys));
  const allKeys = new Set(used.flatMap((u) => u.keys));
  // The words said with one of their three forms picked (lib/i18n/words.ts formFor) are marked in these files. One
  // that another page says too ("Jealousy" is a dealbreaker and a trope) is said there as it stands, so it has one form.
  const PICKED = ["app/create/DeckPreview.tsx", "app/create/FactsStep.tsx", "lib/cast-words.ts", "lib/random-oc.ts", "lib/samples.ts", "lib/social/relations.ts"];
  const saidAsIs = new Set(used.filter(({ file }) => !PICKED.includes(file)).flatMap(({ keys }) => keys));

  it("finds the site's translated strings", () => {
    expect(allKeys.size).toBeGreaterThan(40);
    expect(clientKeys.has("Make your character")).toBe(true);
  });

  it("counts what a client component shows from another file as the browser's", () => {
    // app/episodes/[id]/EpisodeShare.tsx has no "use client" of its own, and lib/companion-shared.ts is a library.
    for (const text of ["Share this date", "{name} is an AI character, not a real person.", "Matches & dates"]) expect(clientKeys.has(text), text).toBe(true);
  });

  it("knows who says each list a library marks with msg() while the browser runs it: a page or a route, never a component", () => {
    // A component that shows one needs clientMsg("…"), or it says it in English. Add a file here only when none does.
    const saidByThePage = ["lib/activity.ts", "lib/deck-filters.ts", "lib/life.ts", "lib/origin.ts", "lib/redraw.ts", "lib/roleplay-check.ts", "lib/show-shots-shared.ts"];

    expect(used.filter((u) => u.browser && !u.client && u.keys.some((key) => !clientKeys.has(key))).map((u) => u.file).sort()).toEqual(saidByThePage);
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
      it("gives three forms (feminine | masculine | neutral), none empty, only to a word of a random character's or the cast's, or for a relation, that has one picked everywhere", () => {
        for (const [k, v] of [...Object.entries(catalog.client), ...Object.entries(catalog.server)]) {
          if (!v.includes("|")) continue;
          expect((GENDERED.has(k) || CAST_TRAITS.has(k) || RELATIONS.has(k)) && !saidAsIs.has(k), `${lang}: ${k}`).toBe(true);
          const forms = v.split(" | ").filter((form) => form.trim() && !form.includes("|"));
          expect(forms, `${lang}: ${k}`).toHaveLength(GENDERS.length);
          expect(v, `${lang}: ${k}`).toBe(forms.join(" | "));
        }
      });
    });
  }
});

describe("a sentence about a character by name", () => {
  const about = (lang: "es" | "pt" | "fr" | "id", key: string): string => {
    const { client, server } = CATALOGS[lang];

    return client[key] ?? server[key];
  };

  const PARTNER = "{name} is with someone and only wants one partner. To open them to dates, change “{setting}” in Settings first.";

  // "Si haces privado a Luna", "Luna, tiré de votre export": right for a man and wrong for every woman.
  it.each([
    ["es", /(?<!en )privado|[aei]rlo\b/],
    ["pt", /(?<!modo )privado|dele\b|-lo\b/],
    ["fr", /(?<!en )privé|tiré/],
  ] as const)("needs no gender in %s: nobody's is known", (lang, his) => {
    for (const key of [
      "If you make {name} private, their dates come off the show too, and don't come back by themselves.",
      "{name}, from your export, reads as somebody under 18. Every character here is an adult, so we can't bring them in.",
      PARTNER,
    ])
      expect(about(lang, key)).not.toMatch(his);
  });

  it("calls the switch it's about by its name", () => {
    expect(about("id", PARTNER).toLowerCase()).toContain(about("id", "Open to dates").toLowerCase());
  });
});

it("has one word for a character card in Portuguese, where a cartão alone is a bank's", () => {
  const { client, server } = CATALOGS.pt;
  const cards = Object.entries({ ...client, ...server }).filter(([key]) => /character card|card's (?:JSON|own)|[Pp]aste a card|card file/.test(key));

  expect(cards.length).toBeGreaterThan(8);
  expect(cards.filter(([, words]) => /cartão/.test(words))).toEqual([]);
});

describe("one word for each thing (docs/i18n.md)", () => {
  it.each([
    // Most who read the site in Spanish are in Latin America: ustedes, and the words both sides of the ocean share.
    ["es", /(?<!\p{L})(vosotr[oa]s|vuestr[oa]s?|os|sois|\p{L}+[áé]is|\p{L}+steis|en directo|vídeos?|móvil|reparto|acompañantes?(?! para la boda))(?!\p{L})/iu],
    // In Brazil an "acompanhante" is an escort.
    ["pt", /acompanhante|notas? de voz/i],
    ["fr", /notes? vocales?/i],
    ["ja", /ボイスメモ/],
    ["ko", /음성 메모/],
    ["id", /voice notes?/i],
  ] as const)("%s keeps to the words it chose", (lang, givenUp) => {
    const { client, server } = CATALOGS[lang];

    expect(Object.values({ ...client, ...server }).filter((words) => givenUp.test(words))).toEqual([]);
  });

  it("fr says vous, and tu only where somebody in the show is talking", () => {
    // "Le ton" is a tone. A new line of a character's that says tu goes on the list; the site's own words say vous.
    const saysTu = /(?<![\p{L}-])(tu|toi|(?<!(?:le|un|du|son|même) )ton|ta|tes|te)(?!\p{L})|(?<!\p{L})t['’](?=\p{L})|-toi(?!\p{L})/iu;
    const { client, server } = CATALOGS.fr;

    const said = Object.entries({ ...client, ...server }).flatMap(([english, words]) => (saysTu.test(words) ? [english] : []));

    expect(said.sort()).toEqual(FRENCH_TU);
  });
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
