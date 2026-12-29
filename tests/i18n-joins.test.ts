/** The words beside a name agree with it in Spanish, French, German and Korean (lib/i18n/joins.ts), and French punctuation. */
import { createElement, Fragment } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { fillNodes } from "@/app/fillNodes";
import { CATALOGS } from "@/lib/i18n/catalogs";
import { koreanEnding } from "@/lib/i18n/joins";
import { tFor } from "@/lib/i18n/server";
import { translator } from "@/lib/i18n/translate";

/** One sentence in a language, filled. */
const say = (locale: "es" | "fr" | "de" | "ko" | "pt", sentence: string, name: string | number) => translator({ x: sentence }, locale)("x", { name });

describe("the words beside a name", () => {
  it.each([
    ["Teo y {name}", "Inés", "Teo e Inés"],
    ["Teo y {name}", "Hilda", "Teo e Hilda"],
    ["Teo y {name}", "Marisol", "Teo y Marisol"],
    ["Agua y {name}", "hielo", "Agua y hielo"],
    ["Teo y {name}", "Yolanda", "Teo y Yolanda"],
    ["Teo y “{name}”", "Inés", "Teo e “Inés”"],
    ["¿Y {name}?", "Inés", "¿Y Inés?"],
    ["Marta o {name}", "Óscar", "Marta u Óscar"],
    ["Marta o {name}", "Inés", "Marta o Inés"],
    ["7 o {name}", 8, "7 u 8"],
    ["10 o {name}", 11, "10 u 11"],
    ["10 o {name}", 110, "10 o 110"],
  ])("Spanish: %s, %s", (sentence, name, said) => expect(say("es", sentence, name)).toBe(said));

  it.each([
    ["Le rendez-vous de {name}", "Inés", "Le rendez-vous d'Inés"],
    ["Le rendez-vous de {name}", "Élodie", "Le rendez-vous d'Élodie"],
    ["Le rendez-vous de {name}", "Teo", "Le rendez-vous de Teo"],
    ["Le rendez-vous de {name}", "Hana", "Le rendez-vous de Hana"],
    ["Le rendez-vous de {name}", "Yuki", "Le rendez-vous de Yuki"],
    ["Le rendez-vous de {name}", "Yves", "Le rendez-vous d'Yves"],
    ["Le rendez-vous de {name}", "hier", "Le rendez-vous d'hier"],
    ["La saison de {name}", "octobre", "La saison d'octobre"],
    ["La saison de {name}", "décembre", "La saison de décembre"],
    ["Plus de {name}", 8, "Plus de 8"],
    ["De {name} à Teo", "Inés", "D'Inés à Teo"],
    ["Ce que {name} pense", "Inés", "Ce qu'Inés pense"],
    ["Lorsque {name} arrive", "Inés", "Lorsqu'Inés arrive"],
    ["Chaque {name}", "épisode", "Chaque épisode"],
  ])("French: %s, %s", (sentence, name, said) => expect(say("fr", sentence, name)).toBe(said));

  it.each([
    ["{name}s Date", "Teo", "Teos Date"],
    ["{name}s Date", "Inés", "Inés' Date"],
    ["{name}s Date", "Max", "Max' Date"],
    ["{name}s Date", "Moritz", "Moritz' Date"],
    ["{name}s Date", "Alice", "Alice' Date"],
    ["{name} sagt ja", "Inés", "Inés sagt ja"],
    ["{name}s", 30, "30s"],
  ])("German: %s, %s", (sentence, name, said) => expect(say("de", sentence, name)).toBe(said));

  it.each([
    ["{name}이(가) 왔어요", "지민", "지민이 왔어요"],
    ["{name}이(가) 왔어요", "수아", "수아가 왔어요"],
    ["{name}와(과) 데이트", "지민", "지민과 데이트"],
    ["{name}와(과) 데이트", "수아", "수아와 데이트"],
    ["{name}은(는) 좋아해요", "Teo", "Teo는 좋아해요"],
    ["{name}을(를) 만나요", "Marisol", "Marisol을 만나요"],
    ["“{name}”와(과) 잘 맞아요", "다정한", "“다정한”과 잘 맞아요"],
    ["{name}(으)로 보내기", "서울", "서울로 보내기"],
    ["{name}(으)로 보내기", "부산", "부산으로 보내기"],
    ["{name}(으)로 보내기", "제주", "제주로 보내기"],
    ["{name}(이)라고 해요", "지민", "지민이라고 해요"],
    ["{name}(이)라고 해요", "수아", "수아라고 해요"],
    // It can't tell how a sign is read, so both stay.
    ["{name}이(가) 왔어요", "★", "★이(가) 왔어요"],
  ])("Korean: %s, %s", (sentence, name, said) => expect(say("ko", sentence, name)).toBe(said));

  it("Portuguese keeps its words", () => expect(say("pt", "O date de {name}", "Inés")).toBe("O date de Inés"));

  it("a sentence nobody has translated yet is English, whatever the page's language", () => {
    expect(translator({}, "fr")("Notes de {name}", { name: "Inés" })).toBe("Notes de Inés");
  });
});

describe("French punctuation stays on its line", () => {
  it.each([
    ["Quel genre ? (jusqu'à 4 : c'est par là)", "Quel genre\u00a0? (jusqu'à 4\u00a0: c'est par là)"],
    ["Bravo ! {name} est là ; ouvrez.", "Bravo\u00a0! Teo est là\u00a0; ouvrez."],
    ["Trop sexuel : « {name} ».", "Trop sexuel\u00a0: «\u00a0Teo\u00a0»."],
  ])("%s", (sentence, said) => expect(say("fr", sentence, "Teo")).toBe(said));

  it("with the spaces somebody typed left alone", () => {
    expect(say("fr", "« {name} »", "Qui : moi ?")).toBe("«\u00a0Qui : moi ?\u00a0»");
  });

  it("and only in French", () => expect(say("es", "Hola : {name} ?", "Teo")).toBe("Hola : Teo ?"));
});

describe("how Korean hears the end of a name in other letters", () => {
  // Each as it's usually written in Korean: 애덤, 제인, 잭 … on the left end on a consonant, 테오, 루크, 데이비드 … don't.
  const closed = "Adam Ben John Jane Jack Nick Eric Jacob Rob Scott Matt Violet Juliet Charlotte Philip Sterling Megan Brook Simone Wilhelm Elliot Harriet Halloran Pine";
  const l = "Marisol Nell Paul Nicole Google Belle Kyle";
  const open = "Inés Teo Luke Mike David Grace Alice Max Josh Keith Robert Mark Clark Juniper Dex Blake Scout Frank Zoe Daphne Penelope Duke Calloway Brandt Renée Hugh";

  it.each([
    ["closed", closed],
    ["l", l],
    ["open", open],
  ])("%s", (end, names) => expect(names.split(" ").filter((name) => koreanEnding(name) !== end)).toEqual([]));

  it("reads figures and letters said one by one", () => {
    expect(["3", "10", "7", "2", "AI", "DM", "URL", "んだ", "れん"].map(koreanEnding)).toEqual(["closed", "closed", "l", "open", "open", "closed", "l", "open", "closed"]);
  });
});

describe("a sentence with links in it", () => {
  const link = (text: string) => createElement("a", { href: "/x" }, text);

  const shown = (locale: "fr" | "ko" | "es", sentence: string, nodes: Record<string, ReturnType<typeof link>>) =>
    renderToStaticMarkup(createElement(Fragment, null, fillNodes(translator({ x: sentence }, locale)("x"), nodes)));

  it("agrees with the words inside each", () => {
    expect(shown("fr", "Page de {name}", { name: link("Inés") })).toBe("Page d&#x27;<a href=\"/x\">Inés</a>");
    expect(shown("fr", "Page de {name} : ici", { name: link("Inés") })).toBe("Page d&#x27;<a href=\"/x\">Inés</a>\u00a0: ici");
    expect(shown("es", "{a} y {b}", { a: link("Teo"), b: link("Inés") })).toBe('<a href="/x">Teo</a> e <a href="/x">Inés</a>');
    expect(shown("ko", "{a}와(과) {b}이(가)", { a: link("Teo"), b: link("지민") })).toBe('<a href="/x">Teo</a>와 <a href="/x">지민</a>이');
  });

  it("leaves a slot with nothing in it as it's written", () => {
    expect(shown("fr", "Page de {name} et {other}", { name: link("Teo") })).toBe('Page de <a href="/x">Teo</a> et {other}');
  });
});

describe("the catalogs", () => {
  /** Every sentence of a language with `name` in each of its slots. */
  const everyone = (locale: "es" | "fr" | "de" | "ko", name: string): string[] => {
    const t = tFor(locale);
    const catalog = { ...CATALOGS[locale].server, ...CATALOGS[locale].client };

    return Object.entries(catalog).flatMap(([key, said]) => {
      const slots = [...said.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);

      return slots.length ? [t(key, Object.fromEntries(slots.map((slot) => [slot, name])))] : [];
    });
  };

  it.each([
    ["es", "Inés", /(?<!\p{L})y ["“«]?Inés/u],
    ["fr", "Inés", /(?<!\p{L})(?:[dD]e|(?:jus|lors|puis)?[qQ]ue) Inés/u],
    ["de", "Inés", /Inéss(?!\p{L})/u],
    ["ko", "지민", /지민["'”’»」』)]*(?:[가-힣]\([가-힣]\)|\([가-힣]\))/u],
  ] as const)("in %s no sentence clashes with %s", (locale, name, clash) => {
    const sentences = everyone(locale, name);
    expect(sentences.length).toBeGreaterThan(1000);
    expect(sentences.filter((sentence) => clash.test(sentence))).toEqual([]);
  });
});
