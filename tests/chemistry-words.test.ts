/**
 * The ship compatibility test in Spanish, Portuguese, French, German, Japanese, Korean and Indonesian
 * (lib/chemistry-words.ts, lib/chemistry-reader.ts; 2026-12-27). The date engine knows English words only, so two characters
 * typed in another language are read into words it knows by a word list, scored by the same rules, and quoted back as they
 * were typed. The rules are tested on short lists made up here; what people type, on the real ones (lib/chemistry-lists).
 */
import { NextRequest } from "next/server";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** The language of the address a page is asked for at (/es/…), and the words the share cards were given. */
type Asked = { at: Locale | null; cards: ReactElement[] };

const asked = vi.hoisted((): Asked => ({ at: null, cards: [] }));

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, has: () => false, getAll: () => [] }),
  headers: async () => new Headers(asked.at ? { "x-bz-locale": asked.at } : {}),
}));

// The real renderer draws a card's words as shapes, and fetches a font for each alphabet.
vi.mock("next/og", () => ({
  ImageResponse: class extends Response {
    constructor(element: ReactElement) {
      super("a card");
      asked.cards.push(element);
    }
  },
}));

import { GET as chemistryCard } from "@/app/api/og/chemistry/route";
import ToolPage from "@/app/tools/oc-chemistry-test/page";
import ResultPage, { generateMetadata } from "@/app/tools/oc-chemistry-test/result/page";
import { standIn, wordReader, type TypedLanguage, type WordList } from "@/lib/chemistry-reader";
import { CHEMISTRY_EXAMPLE, chemistryQuery, chemistryResultHref, chemistryTest, createPairHref, namesResultHref, readChemistry, typedIn, type OcSheet } from "@/lib/chemistry-test";
import { chemistryTypedIn, dealbreakerIn, WORD_LISTS } from "@/lib/chemistry-words";
import { cues, dealbreakerTrip, LEXICON } from "@/lib/engine";
import { catalogFor } from "@/lib/i18n/catalogs";
import { LOCALES, type Locale } from "@/lib/i18n/locales";
import { tFor } from "@/lib/i18n/server";
import { formFor, GENDERS, type Words } from "@/lib/i18n/words";
import { GENDERED, randomOcs, tellOc, tellSheet } from "@/lib/random-oc";
import { temperamentWords } from "@/lib/temperament";
import { themesOf, WANT_THEMES } from "@/lib/want-themes";

const TYPED = LOCALES.filter((locale): locale is TypedLanguage => locale !== "en");

/** A few words of four languages, for the rules. */
const SHORT = {
  es: { words: { warm: "cálid", cold: "frí", sea: "=mar", late: "tarde", funny: "divertid" }, little: "de la gente que es muy una alguien", theirs: "tender" },
  de: { words: { generous: "großzüg", curious: "neugierig", laugh: "lach" }, little: "der die und sehr ist", theirs: "kind" },
  ja: { words: { kind: "優し", cold: "優しくな 冷た", food: "かき", book: "本" }, little: "とても 人", theirs: "" },
  ko: { words: { kind: "다정", coffee: "=커피", talkative: "말많" }, little: "사람 아주", theirs: "" },
} satisfies Partial<Record<TypedLanguage, WordList>>;

const reads = (lang: keyof typeof SHORT, typed: string) => wordReader(lang, SHORT[lang])(typed).english;

/** What the real list makes of a text: each word it knows, with a "-" where a "not" has made another word of it. */
const says = (lang: TypedLanguage, typed: string) =>
  wordReader(lang, WORD_LISTS[lang])(typed)
    .words.map(({ english }) => english.replace(/^xnot/, "-"))
    .filter((english) => !/^-?x/.test(english))
    .join(" ");

const quotes = (lang: TypedLanguage, typed: string) => wordReader(lang, WORD_LISTS[lang])(typed).words.map((word) => word.typed);

const sheet = (name: string, traits: OcSheet["traits"], want: string, dealbreaker: string): OcSheet => ({ name, traits, want, dealbreaker });

/** Two characters as somebody would type them, in each language. */
const PAIRS: Record<TypedLanguage, [OcSheet, OcSheet]> = {
  es: [sheet("Ana", ["cálida", "curiosa", "nunca miente"], "Alguien que me haga reír", "Gente sin humor"), sheet("Leo", ["muy divertido", "leal", "cálido"], "Alguien curioso", "La gente que miente")],
  pt: [sheet("Ana", ["calorosa", "curiosa", "nunca se atrasa"], "Alguém que me faça rir", "Gente sem senso de humor"), sheet("Leo", ["divertido", "leal", "caloroso"], "Alguém curioso", "Quem se atrasa")],
  fr: [sheet("Ana", ["chaleureuse", "curieuse", "jamais en retard"], "Quelqu'un qui me fasse rire", "Les gens sans humour"), sheet("Leo", ["drôle", "loyal", "chaleureux"], "Quelqu'un de curieux", "Les gens en retard")],
  de: [sheet("Ana", ["warmherzig", "neugierig", "lügt nie"], "Jemand, der mich zum Lachen bringt", "Leute ohne Humor"), sheet("Leo", ["lustig", "loyal", "herzlich"], "Jemand Neugieriges", "Leute, die lügen")],
  ja: [sheet("ひより", ["優しい", "好奇心旺盛", "遅刻しない"], "一緒に笑ってくれる人", "ユーモアのセンスがない人"), sheet("れお", ["面白い", "誠実", "とても優しい人"], "好奇心のある人", "遅刻する人")],
  ko: [sheet("지민", ["다정한", "호기심 많은", "의리 있는"], "같이 웃어 줄 사람", "유머 감각이 없는 사람"), sheet("현우", ["재미있는", "솔직한", "다정하고 차분한"], "호기심 많은 사람", "의리 없는 사람")],
  id: [sheet("Ana", ["hangat", "penasaran", "sopan"], "Orang yang bisa bikin ketawa", "Orang tanpa selera humor"), sheet("Leo", ["lucu", "setia", "hangat banget"], "Orang yang penasaran", "Orang yang tidak sopan")],
};

/** Many random characters: every trait of theirs is among them. */
const CROWD = Array.from({ length: 60 }, (_, i) => randomOcs({ batch: i + 1 }));
const TRAITS = [...new Set(CROWD.flat().flatMap(({ traits }) => traits))];

const decoded = (html: string) => html.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
const params = (query: string) => Object.fromEntries(new URLSearchParams(query.slice(query.indexOf("?") + 1)));
const props = (query: string) => ({ searchParams: Promise.resolve(params(query)) });
const result = async (query: string) => decoded(renderToStaticMarkup(await ResultPage(props(query))));
const scoreIn = (html: string) => Number(/data-score="(\d+)"/.exec(html)?.[1]);
const reasonsIn = (html: string) => [...html.matchAll(/<li[^>]*data-reason[^>]*>([^<]*)<\/li>/g)].map((m) => m[1]);
const quotedIn = (text: string) => [...text.matchAll(/“([^”]*)”/g)].map((m) => m[1]);

beforeEach(() => {
  asked.at = null;
  asked.cards = [];
});

describe("a word in another language, by its list", () => {
  it("is the list's English word with the longest beginning that fits, whatever its accents and capitals", () => {
    expect([reads("es", "CÁLIDA"), reads("es", "calidos"), reads("es", "muy cálida, divertida")]).toEqual(["warm", "warm", "warm funny"]);
    expect([reads("de", "großzügige"), reads("de", "GROSSZUGIG"), reads("de", "Neugierige")]).toEqual(["generous", "generous", "curious"]);
    // 優しく… is kind, and 優しくない, whose beginning is longer, isn't.
    expect([reads("ja", "とても優しく笑う").split(" ")[0], reads("ja", "優しくない人")]).toEqual(["kind", "cold"]);
    expect([reads("ko", "다정한 사람"), reads("ko", "다정하고 아주 다정함")]).toEqual(["kind", "kind kind"]);
  });

  it("is only that word where the list says so (=mar)", () => {
    expect(reads("es", "el mar").split(" ").at(-1)).toBe("sea");
    expect(reads("es", "marido")).toMatch(/^x/);
    // With a particle on it, it's still the word.
    expect([reads("ko", "커피를"), reads("ko", "커피숍")]).toEqual(["coffee", standIn("커피숍")]);
  });

  it("is found anywhere in Japanese, whose marks and pieces of letters matter", () => {
    expect(reads("ja", "古い本")).toBe("book");
    expect(reads("ja", "とても優しい人".normalize("NFD"))).toBe("kind");
    expect(reads("ko", "다정한".normalize("NFD"))).toBe("kind");
    // がき isn't かき.
    expect(reads("ja", "かき")).toBe("food");
    expect(reads("ja", "がき")).not.toBe("food");
  });

  it("is nothing when it says nothing about a person", () => {
    expect([reads("es", "alguien que es"), reads("de", "der und die"), reads("ja", "とても"), reads("ko", "아주")]).toEqual(["", "", "", ""]);
  });

  it("is itself in English, where the engine knows it and it isn't another word in that language", () => {
    expect([reads("es", "muy funny"), reads("ko", "sarcastic"), reads("ja", "Cozy")]).toEqual(["funny", "sarcastic", "cozy"]);
    expect([reads("de", "Kind"), reads("es", "tender"), reads("de", "skateboard")]).toEqual(["xkind", "xtender", "xskateboard"]);
  });

  it("is a word of its own when nobody knows it, the same in each form and way of writing it", () => {
    expect(reads("es", "fumadora")).toBe(reads("es", "Fumadores"));
    expect(reads("de", "Fußball")).toBe(reads("de", "FUSSBALL"));
    expect(reads("ja", "アニメ")).toBe(reads("ja", "ｱﾆﾒ"));
    expect(reads("ko", "등산을")).toBe(reads("ko", "등산"));
    expect(new Set(["fumadora", "fumeta", "gato", "gatopardo"].map((word) => reads("es", word))).size).toBe(4);
  });

  it("then looks like nothing the engine knows", () => {
    const opens = [...Object.values(WANT_THEMES).flat(), ...Object.values(LEXICON).flat()].map((stem) => stem.replace("=", ""));
    expect(opens.filter((stem) => stem.startsWith("x"))).toEqual([]);

    for (const word of ["warm", "loud", "gato", "推し活", "덕후", "ночь", "7", "f1", "a-b"]) {
      const english = standIn(word);
      expect(english).toMatch(/^x[a-z]+$/);
      expect(cues(english).size, word).toBe(1);
      expect([themesOf(cues(english)).size, temperamentWords({ traits: [english] }).length], word).toEqual([0, 0]);
    }
  });

  it.each<[TypedLanguage, string, string]>([
    ["es", "cabeza dura", "stubborn"],
    ["es", "confiable", "loyal"],
    ["pt", "nunca mente", "honest"],
    ["pt", "falta de pontualidade", "late"],
    ["fr", "tête dure", "stubborn"],
    ["fr", "le manque de ponctualité", "late"],
    ["de", "hört gern zu", "listen"],
    ["de", "fleißig", "work"],
    ["ja", "可愛い", "sweet"],
    ["ja", "信頼できる", "loyal"],
    ["ko", "약속에 늦지 않는 사람", "-late"],
    ["ko", "믿을 수 있는", "loyal"],
  ])("is one people often type: %s %s", (lang, typed, wanted) => {
    expect(says(lang, typed)).toBe(wanted);
  });

  it("is one word where people write the list's word apart", () => {
    expect([reads("ko", "말 많은"), reads("ko", "말이 많은")]).toEqual(["talkative", "talkative"]);
    expect([says("pt", "cabeça dura"), says("fr", "terre à terre"), says("ko", "예의가 없는 사람")]).toEqual(["stubborn", "practical", "rude"]);
  });
});

describe("a not", () => {
  /** What's typed, and what it says: "-lie" is somebody who doesn't. */
  const NOTS: Record<TypedLanguage, Record<string, string>> = {
    es: {
      "Nunca miente": "-lie", "Jamás miente": "-lie", "Nada romántica": "-romantic", "No miente nunca": "-lie", "nunca llega tarde": "-late", "No es nada cariñoso, pero sí leal": "-affectionate loyal",
      "Sin sentido del humor": "-humor", "sin humor y sin paciencia": "-humor -patient", "poco paciente": "-patient", "Paciencia cero": "-patient", "miedo a nada": "-afraid",
      "un poco tímido": "shy", "No puede vivir sin café": "coffee", "Le gusta el café más que nada": "coffee", "No me gusta la gente que miente": "lie", "Habla sin rodeos": "blunt",
    },
    pt: {
      "Nunca se atrasa": "-late", "Jamais se atrasa": "-late", "Nada romântico": "-romantic", "Não é ciumento": "-jealous", "nunca chega atrasado": "-late",
      "Sem senso de humor": "-humor", "pouco paciente": "-patient", "Paciência zero e muito humor": "-patient humor", "um pouco tímida": "shy", "Não vive sem café": "coffee", "sem papas na língua": "blunt",
    },
    fr: {
      "Jamais en retard": "-late", "Pas drôle": "-funny", "Rien de romantique": "-romantic", "Ne ment jamais": "-lie", "Ment jamais": "-lie", "n'arrive jamais en retard": "-late", "ment jamais et reste calme": "-lie calm",
      "Le manque d'humour": "-humor", "peu de patience": "-patient", "ne boit pas de café": "-coffee",
      "un peu timide": "shy", "ne boit que du café": "coffee", "ne peut pas vivre sans musique": "music", "Je n'aime pas les gens qui mentent": "lie", "franc et sans filtre": "candid blunt",
    },
    de: {
      "Lügt nie": "-lie", "Nie romantisch": "-romantic", "kommt nie zu spät": "-late", "Leute, die nicht zuhören": "-listen", "lügt nie und ist loyal": "-lie loyal",
      "ohne jeden Sinn für Humor": "-humor", "wenig geduldig": "-patient", "mag Hunde nicht": "-dog",
      "ein wenig schüchtern": "shy", "kann nicht ohne Kaffee": "coffee", "Mag keine Leute, die lügen": "lie",
    },
    id: {
      "orang yang tidak sopan": "-polite", "bukan orang yang sopan": "-polite", "tanpa selera humor": "-humor", "kurang sopan": "-polite", "tak sopan": "-polite", "nggak sopan": "-polite", "gak sopan": "-polite",
      "ga sopan": "-polite", "gk sopan": "-polite", "tidak pernah datang terlambat": "-late", "jarang ketawa": "-laugh",
      "tidak bisa hidup tanpa kopi": "coffee", "kurang ajar": "rude", "tidak bisa ditebak": "mysterious",
    },
    ko: {
      "의리 없는 사람": "-loyal", "의리가 없어": "-loyal", "의리 없이": "-loyal", "의리 없다": "-loyal", "의리가 전혀 없는 사람": "-loyal", "의리라곤 하나도 없는": "-loyal", "유머 감각이 없는 사람": "-humor",
      "지각 안 하는 사람": "-late", "거짓말을 절대 안 하는": "-lie", "거짓말하지 않는": "-lie", "웃을 줄 모르는 사람": "-laugh", "잘 안 웃는": "-laugh",
      "의리 있는 사람": "loyal", "커피 없이는 못 사는": "coffee", "예의 없는 사람": "rude", "가만있지 못함": "restless", "겁이 없는": "fearless",
    },
    ja: {
      "料理しない人": "-cook", "ユーモアのセンスがない人": "-humor", "思いやりが足りない人": "-caring", "絶対に遅刻しません": "-late", "不正直な人": "-honest", "やさしいけどロマンチックじゃない": "kind -romantic",
      "嘘をつかない": "honest", "コーヒーなしでは生きられない": "coffee", "じっとしていられない": "restless", "融通が利かない": "rigid", "やさしくてせつない": "kind",
    },
  };

  it.each(TYPED)("makes another word of the one it's about, wherever it stands: %s", (lang) => {
    expect(Object.fromEntries(Object.keys(NOTS[lang]).map((typed) => [typed, says(lang, typed)]))).toEqual(NOTS[lang]);
  });

  it("meets another not, and never the word itself", () => {
    const humorless = wordReader("es", WORD_LISTS.es)("Gente sin humor").english;
    expect(dealbreakerTrip(humorless, wordReader("es", WORD_LISTS.es)("no tiene sentido del humor").english)).not.toBeNull();
    expect(dealbreakerTrip(humorless, "humor funny laugh")).toBeNull();
  });

  // Each has a trait the other can't stand the lack of, or lacks one the other can't stand.
  it.each(TYPED)("doesn't make a disaster of somebody who isn't what the other can't stand: %s", (lang) => {
    const [a, b] = PAIRS[lang];
    expect(chemistryTypedIn(lang, a, b).ending).toBe("second_date");
  });

  it.each<[TypedLanguage, string, string]>([
    ["es", "miente mucho", "La gente que miente"],
    ["pt", "sempre se atrasa", "Quem se atrasa"],
    ["fr", "toujours en retard", "Les gens en retard"],
    ["de", "lügt gern", "Leute, die lügen"],
    ["ja", "よく遅刻する", "遅刻する人"],
    ["ko", "의리 없는", "의리 없는 사람"],
    ["id", "tidak sopan", "Orang yang tidak sopan"],
  ])("does, of somebody who is: %s", (lang, trait, dealbreaker) => {
    const [a, b] = PAIRS[lang];
    const answer = chemistryTypedIn(lang, { ...a, traits: [trait, a.traits[0], a.traits[1]] }, { ...b, dealbreaker });
    expect(answer).toMatchObject({ ending: "disaster" });
    expect(answer.reasons[0]).toContain(`“${trait}”`);
  });
});

describe("a dealbreaker that says \"I don't like\"", () => {
  /** What the dealbreaker comes to: what they can't stand, or with a "-" somebody who isn't or doesn't. */
  const SAID: Record<TypedLanguage, Record<string, string>> = {
    es: {
      "No me gustan los mentirosos": "lie", "no me gusta la impuntualidad": "late", "No soporto a la gente celosa": "jealous", "No me gusta la gente sin humor": "-humor", "A mí no me gustan los perros": "dog",
      "Gente a la que no le gustan los perros": "-dog", "Que no le guste el café": "-coffee", "Gente que no lee": "-read",
    },
    pt: { "Não gosto de mentirosos": "lie", "Quem mente": "lie", "Não suporto gente sem humor": "-humor", "Quem não gosta de cachorro": "-dog", "Não gosta de gente ciumenta": "jealous" },
    fr: { "Je n'aime pas les menteurs": "lie", "J’aime pas les retards": "late", "Je n'aime pas les gens sans humour": "-humor", "Je n'aime pas les chiens": "dog", "Quelqu'un qui n'aime pas les chiens": "-dog" },
    de: { "Ich mag keine Lügner": "lie", "Mag keine Unpünktlichkeit": "late", "Ich mag keine Leute ohne Humor": "-humor", "Ich mag keine Hunde": "dog", "Jemand, der keine Hunde mag": "-dog", "ich kann Lügner nicht leiden": "lie" },
    ja: { "嘘つきは嫌い": "lie", "遅刻する人は好きじゃない": "late", "犬が好きじゃない人": "-dog" },
    ko: { "거짓말쟁이는 싫어요": "lie", "유머 없는 사람은 싫어요": "-humor", "강아지를 안 좋아하는 사람": "-dog" },
    id: { "tidak suka pembohong": "lie", "gak suka orang yang telat": "late", "tidak suka orang yang tidak punya humor": "-humor", "aku tidak suka anjing": "dog", "orang yang tidak suka anjing": "-dog", "bukan orang yang sabar": "-patient" },
  };

  const comesTo = (lang: TypedLanguage, typed: string) =>
    dealbreakerIn(lang, typed)
      .split(" ")
      .map((english) => english.replace(/^xnot/, "-"))
      .filter((english) => !/^-?x/.test(english))
      .join(" ");

  it.each(TYPED)("is about what they don't like, and one about somebody else's dislike isn't: %s", (lang) => {
    expect(Object.fromEntries(Object.keys(SAID[lang]).map((typed) => [typed, comesTo(lang, typed)]))).toEqual(SAID[lang]);
  });

  it("goes wrong with a liar, and not with somebody who never lies", () => {
    const [ana, leo] = PAIRS.fr;
    const hers = { ...ana, dealbreaker: "Je n'aime pas les menteurs" };
    const his = (trait: string): OcSheet => ({ ...leo, traits: [trait, "loyal", "chaleureux"] });
    expect(chemistryTypedIn("fr", hers, his("menteur")).ending).toBe("disaster");
    expect(chemistryTypedIn("fr", hers, his("ne ment jamais")).ending).toBe("second_date");
  });

  it("is still the random character's line when it is one, word for word", () => {
    for (const lang of TYPED) {
      const lines = [...GENDERED, ...CHEMISTRY_EXAMPLE.map(({ dealbreaker }) => dealbreaker)];
      const changed = lines.filter((line) => GENDERS.some((gender) => dealbreakerIn(lang, formFor(gender, tFor(lang)(line))) !== line));
      expect(changed, lang).toEqual([]);
    }
  });
});

describe("what a reason quotes", () => {
  it.each<[TypedLanguage, string, string[]]>([
    ["es", "Las Mentiras", ["Mentiras"]],
    ["es", "nunca llega tarde", ["nunca llega tarde"]],
    ["fr", "l'humour", ["humour"]],
    ["fr", "k-pop", ["k-pop"]],
    ["de", "lacht nie über sich selbst", ["lacht nie über sich selbst"]],
    ["ja", "とても優しい人", ["優しい"]],
    ["ja", "あたたかい人", ["あたたかい"]],
    ["ja", "一緒に笑ってくれる人", ["笑ってくれる"]],
    ["ja", "ガードが堅い人", ["ガードが堅い"]],
    ["ja", "思いやりが足りない人", ["思いやりが足りない"]],
    ["ja", "馬が怖い", ["怖い"]],
    ["ja", "海が好き", ["海"]],
    ["ja", "ポッドキャスト", ["ポッドキャスト"]],
    ["ko", "다정한 사람", ["다정한"]],
    ["ko", "사려 깊은 사람", ["사려 깊은"]],
    ["ko", "커피를 좋아하는", ["커피"]],
    ["ko", "거짓말쟁이", ["거짓말쟁이"]],
    ["ko", "의리가 없는 사람", ["의리가 없는"]],
    ["ko", "곁을 안 주는 사람", ["곁을 안 주는"]],
  ])("is the whole word or phrase, never the beginning the list has: %s %s", (lang, typed, wanted) => {
    expect(quotes(lang, typed)).toEqual(wanted);
  });

  it("is all of a trait that one of them has, and of what both have the word", () => {
    const ana = sheet("Ana", ["siempre curiosa", "terca", "puntual"], "Alguien que me haga reír", "?");
    const leo = sheet("Leo", ["muy divertido a ratos", "Terco y cabezota", "alto"], "Alguien curioso", "?");
    expect([...chemistryTypedIn("es", ana, leo).reasons].sort()).toEqual([
      "They have “terca” in common.",
      "What Ana wants goes with Leo's “muy divertido a ratos”.",
      "What Leo wants is right there in Ana's traits: “siempre curiosa”.",
    ]);
  });

  it("is as typed in German, whose nouns have capitals, and in small letters elsewhere, as in English", () => {
    const both = (trait: string): [OcSheet, OcSheet] => [sheet("A", [trait, "xxx", "yyy"], "?", "?"), sheet("B", [trait, "zzz", "www"], "?", "?")];
    expect(quotedIn(chemistryTypedIn("de", ...both("Kaffee")).reasons.join())).toEqual(["Kaffee"]);
    expect(quotedIn(chemistryTypedIn("es", ...both("Café")).reasons.join())).toEqual(["café"]);
    expect(quotedIn(chemistryTest(...both("Coffee")).reasons.join())).toEqual(["coffee"]);
  });

  it("is never a stand-in, and never the English behind it", () => {
    for (const lang of TYPED) {
      const people = [...PAIRS[lang], ...CROWD.flat().slice(0, 60).map((oc) => tellOc(oc, { t: tFor(lang), locale: lang }))];

      people.forEach((a, i) => {
        const b = people[(i + 1) % people.length];
        const typed = [...a.traits, a.want, ...b.traits, b.want].join("\n").toLowerCase();

        for (const quote of quotedIn(chemistryTypedIn(lang, a, b).reasons.join(" "))) expect(typed, `${lang}: ${quote}`).toContain(quote.toLowerCase());
      });
    }
  });
});

describe("two characters typed in another language", () => {
  it.each(TYPED)("score the same in either order: %s", (lang) => {
    const [a, b] = PAIRS[lang];
    const [there, back] = [chemistryTypedIn(lang, a, b), chemistryTypedIn(lang, b, a)];
    expect([back.score, back.ending]).toEqual([there.score, there.ending]);
  });

  it("are read by the language they were typed in and nothing else", () => {
    const [a, b] = PAIRS.es;
    expect(chemistryTypedIn("en", a, b)).toEqual(chemistryTest(a, b));
    expect(chemistryTypedIn("es", a, b).score).toBeGreaterThan(chemistryTypedIn("en", a, b).score);
    const spanish: Words = { t: tFor("es"), locale: "es" };
    expect(chemistryTypedIn("es", a, b, spanish)).toMatchObject({ score: chemistryTypedIn("es", a, b).score, ending: "second_date" });
  });

  it("in English still give the English answer on a page in another language", () => {
    for (const lang of TYPED) for (const [a, b] of [CHEMISTRY_EXAMPLE, CROWD[0], CROWD[1]]) expect(chemistryTypedIn(lang, a, b), lang).toEqual({ ...chemistryTest(a, b), reasons: chemistryTypedIn(lang, a, b).reasons });
  });

  it("have a trait in common that no list knows, even one that says nothing", () => {
    const both = (lang: TypedLanguage, trait: string) => chemistryTypedIn(lang, sheet("A", [trait, "1", "2"], "?", "?"), sheet("B", [trait, "3", "4"], "?", "?")).reasons.join(" ");
    expect(both("es", "Buena gente")).toContain("They have “buena gente” in common.");
    expect(both("ja", "推し活")).toContain("They have “推し活” in common.");
  });
});

describe("the random character's sheet on the test, in the page's language", () => {
  it.each(TYPED)("%s: its word list has every trait, in every form", (lang) => {
    const catalog = catalogFor(lang);
    const [t, read] = [tFor(lang), wordReader(lang, WORD_LISTS[lang])];
    const missing = TRAITS.filter((trait) => !catalog || !(trait in catalog.server || trait in catalog.client));
    const forms = TRAITS.filter((trait) => !missing.includes(trait)).flatMap((trait) => GENDERS.map((gender) => ({ trait, said: formFor(gender, t(trait)) })));
    const misread = forms.flatMap(({ trait, said }) => (read(said).words.some(({ english }) => english === trait) ? [] : [`${trait}: ${said}`]));
    expect(TRAITS).toHaveLength(36);
    expect({ "not translated yet": missing, misread }).toEqual({ "not translated yet": [], misread: [] });
  });

  it.each(TYPED)("%s: scores as it does in English, and is one the test takes", (lang) => {
    const words: Words = { t: tFor(lang), locale: lang };

    for (const crowd of CROWD) {
      const [a, b] = [crowd[0], crowd[1]];
      const read = readChemistry(params(chemistryResultHref(tellOc(a, words), tellOc(b, words), lang)));
      expect(read, `${a.name} and ${b.name}`).toMatchObject({ ok: true });

      if (!read.ok) continue;
      const { score, ending } = chemistryTest(a, b);
      expect(chemistryTypedIn(lang, read.a, read.b), `${a.name} and ${b.name}`).toMatchObject({ score, ending });
    }
  });

  it.each(TYPED)("%s: so does the test's own example", (lang) => {
    const words: Words = { t: tFor(lang), locale: lang };
    const [juniper, dex] = CHEMISTRY_EXAMPLE;
    const { score, ending } = chemistryTest(juniper, dex);
    expect(chemistryTypedIn(lang, tellSheet(juniper, "feminine", words), tellSheet(dex, "masculine", words))).toMatchObject({ score, ending });
  });
});

describe("the address says what language it was typed in", () => {
  it("in its last field, which English goes without, and which /create never gets", () => {
    const [a, b] = PAIRS.es;
    expect(chemistryResultHref(a, b, "es")).toBe(`${chemistryResultHref(a, b)}&in=es`);
    expect(chemistryResultHref(a, b, "en")).toBe(chemistryResultHref(a, b));
    expect(namesResultHref("Ana", "Leo", "ja")).toBe("/tools/oc-chemistry-test/result?a_name=Ana&b_name=Leo&in=ja");
    expect(createPairHref(a, b)).not.toMatch(/[?&]in=/);
    expect(readChemistry(params(chemistryQuery(a, b, "es")))).toEqual({ ok: true, a, b });
  });

  it("one of the site's, or else it's English", () => {
    expect([typedIn({ in: "ko" }), typedIn({ in: ["ja", "ko"] }), typedIn({}), typedIn({ in: "" }), typedIn({ in: "xx" }), typedIn({ in: "ES" }), typedIn({ in: "constructor" })]).toEqual(["ko", "ja", "en", "en", "en", "en", "en"]);
  });

  const hidden = (html: string) => [...html.matchAll(/<input type="hidden"[^>]*>/g)].map((m) => m[0]);

  it("from both forms: a hidden field with the page's language, and none in English", async () => {
    const page = async () => decoded(renderToStaticMarkup(await ToolPage()));
    expect(hidden(await page())).toEqual([]);
    asked.at = "ja";
    expect(hidden(await page())).toEqual(Array.from({ length: 2 }, () => '<input type="hidden" name="in" value="ja"/>'));
  });

  it("and from the form filled in again on a result, which keeps the language of what's in it", async () => {
    const [a, b] = PAIRS.es;
    const typed = '<input type="hidden" name="in" value="es"/>';
    expect(hidden(await result(chemistryQuery(a, b, "es")))).toEqual([typed]);
    expect(hidden(await result(chemistryQuery({ ...a, want: "" }, b, "es")))).toEqual([typed]);
    asked.at = "ja";
    expect(hidden(await result(chemistryQuery(a, b, "es")))).toEqual([typed]);
    expect(hidden(await result(chemistryQuery(...CHEMISTRY_EXAMPLE)))).toEqual(['<input type="hidden" name="in" value="ja"/>']);
  });

  it.each(TYPED)("so the page, its tags and its share card say the same, whoever opens the link: %s", async (lang) => {
    const [a, b] = PAIRS[lang];
    const { score, reasons } = chemistryTypedIn(lang, a, b);
    const query = chemistryQuery(a, b, lang);
    const plain = await result(query);
    expect([scoreIn(plain), reasonsIn(plain)]).toEqual([score, reasons]);
    expect(plain).toContain(`value="${chemistryResultHref(a, b, lang)}"`);

    // At another language's address the reasons are in that language, about the same words.
    for (const at of LOCALES) {
      asked.at = at;
      const there = await result(query);
      expect(scoreIn(there), at).toBe(score);
      reasonsIn(there).forEach((reason, i) => quotedIn(reasons[i]).forEach((word) => expect(reason, at).toContain(word)));
      const meta = await generateMetadata(props(query));
      expect(String(meta.title), at).toContain(String(score));
      expect(meta.alternates, at).toEqual({ canonical: chemistryResultHref(a, b, lang) });
      expect(JSON.stringify(meta.openGraph?.images), at).toContain(JSON.stringify(`/api/og/chemistry?${query}`));
    }

    await chemistryCard(new NextRequest(`https://b.test/api/og/chemistry?${query}`));
    expect(renderToStaticMarkup(asked.cards[0])).toContain(`>${score}</div>`);
  });

  it("and what was typed on another language's page without it is read in English, as before", async () => {
    const [a, b] = PAIRS.de;
    asked.at = "de";
    expect(scoreIn(await result(chemistryQuery(a, b)))).toBe(chemistryTest(a, b).score);
  });
});

describe("a long or hostile text", () => {
  /** This thread's processor time for a call, in ms: a machine busy with something else doesn't count against it. */
  const cost = async (call: () => Promise<string> | ReturnType<typeof chemistryTypedIn>) => {
    const before = process.threadCpuUsage();
    await call();
    const { user, system } = process.threadCpuUsage(before);

    return (user + system) / 1_000;
  };

  /** One more go for a slow one: it may have been the garbage collector. */
  const expectQuick = async (what: string, call: Parameters<typeof cost>[0], limit: number) => {
    const first = await cost(call);

    expect(first < limit ? first : Math.min(first, await cost(call)), what).toBeLessThan(limit);
  };

  const UNITS = [..."aéßİの笑が가없안 .,-'’(“「\u0301\u3099", "no ", "que ", "un poco ", "ne pas ", "말 많 ", "의리 없 ", "くて", "ない", "優しくな", "ポ", "𝒜", "hati-", "nicht und "];

  it.each(TYPED)("costs next to nothing when it fits its box: %s", async (lang) => {
    const { score } = chemistryTypedIn(lang, ...PAIRS[lang]);
    expect(score).toBeGreaterThan(0);

    for (const unit of UNITS) {
      const fill = (length: number) => unit.repeat(length).slice(0, length);
      const one = (name: string) => sheet(name, [fill(50), fill(49), fill(48)], fill(180), fill(179));
      await expectQuick(`${lang}: ${JSON.stringify(unit)}`, () => chemistryTypedIn(lang, one("A"), one("B")), 250);
    }
  });

  it("a word longer than any real one is read as it is, its ending with it", () => {
    const english = (typed: string) => wordReader("fr", WORD_LISTS.fr)(typed).english;

    expect(english("zorglubs")).toBe(standIn("zorglub"));
    expect(english("ß".repeat(40))).toBe(standIn("s".repeat(80)));
    // One that begins with a word the list has is still that word.
    expect(english(`chaleureuse${"s".repeat(80)}`)).toBe(english("chaleureuse"));
  });

  it("is refused before it's read when it doesn't", async () => {
    const [a, b] = PAIRS.ja;

    for (const unit of ["笑", "の", " ", "(", "a"]) {
      const long = `x${unit.repeat(80_000)}x`;
      const query = chemistryQuery({ ...a, want: long, name: long }, b, "ja");
      await expectQuick(JSON.stringify(unit), () => result(query), 2_000);
      expect(await result(query)).toContain("At most 40 characters.");
    }
  });
});

it("reads every language there is an address for", () => {
  expect(Object.keys(WORD_LISTS).sort()).toEqual(LOCALES.filter((locale: Locale) => locale !== "en").sort());
});
