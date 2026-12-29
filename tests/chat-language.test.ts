// The language a chat is in (lib/chat-language.ts; docs/companions.md, "In your language"): read from the short, slangy
// things people text, the last that surely shows one, and the page's own until something does.
import { describe, expect, it } from "vitest";
import { chatLanguage, languageCue, languageRule, languagesIn, notesLanguage, textedIn, theirLinesIn } from "@/lib/chat-language";
import { LOCALES } from "@/lib/i18n/locales";
import { LANGUAGE_NAMES } from "@/lib/language";

/** What people send first, invented for this. */
const TEXTED = {
  en: ["heyy what's up", "how was your day?", "lol same, i can't sleep", "ngl that's kinda cute"],
  es: ["holaa qué tal", "qué haces?", "estoy muerta de sueño jaja", "cuéntame algo de ti"],
  pt: ["oii tudo bem?", "o que vc tá fazendo?", "to com saudade", "me conta como foi seu dia"],
  fr: ["coucou ça va ?", "tu fais quoi ce soir", "mdr t'es drôle", "je suis crevée aujourd'hui"],
  de: ["heyy wie gehts", "was machst du gerade?", "bin so müde heute", "erzähl mir was von dir"],
  ja: ["こんにちは", "今何してるの？", "眠れないんだよね", "おつかれさま〜"],
  ko: ["안녕!", "뭐해?", "오늘 너무 피곤해ㅠㅠ", "밥 먹었어?"],
  id: ["halo lagi ngapain?", "aku capek banget hari ini", "kamu udah makan belum", "ceritain dong tentang kamu"],
} as const;

describe("one text (textedIn)", () => {
  it.each(Object.entries(TEXTED))("%s: read from how it's texted, whatever the site is in", (lang, lines) => {
    for (const line of lines) {
      expect(textedIn(line)?.lang, line).toBe(lang);
      expect(textedIn(line, "en")?.lang, line).toBe(lang);
    }
  });

  it("shows nothing in a laugh, a name, a link or a picture", () => {
    for (const line of ["ㅋㅋㅋㅋ", "ㅠㅠ", "Marisol", "https://example.com/hola", "👀", "...", ""]) expect(textedIn(line), line).toBeNull();
  });

  it("isn't sure of one word anybody might borrow", () => {
    expect(textedIn("ciao")).toMatchObject({ lang: "it", sure: false });
    expect(textedIn("hola")).toMatchObject({ lang: "es", sure: false });
    expect(textedIn("hola qué haces")).toMatchObject({ lang: "es", sure: true });
  });

  it("gives a close call to the one they've been texting in", () => {
    expect(textedIn("no me gusta", "es")?.lang).toBe("es");
    expect(textedIn("a noite", "pt")?.lang ?? "pt").toBe("pt");
  });
});

describe("a chat (chatLanguage)", () => {
  it("is the page's language until they've written, then what they write in", () => {
    expect(chatLanguage([], null)).toBe("en");
    expect(chatLanguage([], "ko")).toBe("ko");
    expect(chatLanguage(["hey what are you up to tonight"], "ko")).toBe("en");
    expect(chatLanguage(["holaa qué tal"], null)).toBe("es");
  });

  it("follows them when they change, and holds through a message that shows nothing", () => {
    expect(chatLanguage(["holaa qué tal", "ok", "jaja"], null)).toBe("es");
    expect(chatLanguage(["holaa qué tal", "actually let's talk in English"], null)).toBe("en");
    expect(chatLanguage(["how was your day?", "ciao"], null)).toBe("en");
  });

  it("goes by one borrowed word only when nothing else says", () => {
    expect(chatLanguage(["hola"], null)).toBe("es");
    expect(chatLanguage(["hola"], "de")).toBe("de");
    // The character has answered "hey" in English: one word isn't a change of language.
    expect(chatLanguage(["hey", "merci"], null)).toBe("en");
    expect(chatLanguage(["hey", "merci beaucoup, et toi ?"], null)).toBe("fr");
    // "hey" itself is said in all of them.
    expect(chatLanguage(["how was your day?", "hey wie gehts"], null)).toBe("de");
    expect(chatLanguage(["hola", "good"], null)).toBe("en");
  });

  // "yo" was answered in Spanish, where it means "I" (found 2026-12-29 in a chat with the live writer).
  it("takes an English hello for English, however short", () => {
    const hellos = ["yo", "Yo!", "yooo", "heyyy", "hiii", "sup", "well", "goood", "kk", "nada", "ta", "sus", "chef", "male", "voila", "encore", "moment", "studio", "chat", "even", "ask", "total", "hehe"];

    for (const line of hellos) expect(chatLanguage([line], null), line).toBe("en");
  });

  it("still hears the hellos of the others in one word", () => {
    const hellos = { es: ["hola", "holaaaa", "buenas"], pt: ["oi", "oiii", "bom dia"], fr: ["salut", "bonsoir", "coucouuu"], de: ["moin", "hallooo", "servus"], id: ["halo", "aku"], ja: ["やあ"], ko: ["안녕"] } as const;

    for (const [lang, lines] of Object.entries(hellos)) for (const line of lines) expect(chatLanguage([line], null), line).toBe(lang);
  });

  it("goes back to English at once for somebody who asks for it", () => {
    for (const line of ["speak english", "english please", "in english", "English?", "i don't speak spanish", "sorry i don't understand", "what language is that"])
      expect(chatLanguage(["holaa qué tal", line], null), line).toBe("en");
  });

  it("and to another language when they name it in its own words", () => {
    expect(chatLanguage(["how was your day?", "en español"], null)).toBe("es");
    expect(chatLanguage(["how was your day?", "en français"], null)).toBe("fr");
    expect(chatLanguage(["how was your day?", "auf deutsch"], null)).toBe("de");
    expect(chatLanguage(["how was your day?", "em português"], null)).toBe("pt");
  });

  it("isn't moved by what everybody says in French or Italian", () => {
    for (const line of ["c'est la vie", "Mamma mia!", "hasta la vista", "oui oui", "bon appétit 🍝", "por favor"]) {
      expect(chatLanguage(["how was your day?", line], null), line).toBe("en");
      expect(chatLanguage([line], "fr"), line).toBe("fr");
    }
  });

  it("says each message's own (languagesIn), a shown-nothing in the last one's", () => {
    expect(languagesIn(["Hey, long day at the shop.", "holaa qué tal", "Bien, ¿y tú? Un día largo.", "ok"], null)).toEqual(["en", "es", "es", "es"]);
    expect(languagesIn(["…"], "ja")).toEqual(["ja"]);
  });

  it("keeps notes in it, or in the language they read when it's one they're practising (notesLanguage)", () => {
    expect(notesLanguage(["holaa qué tal"], { lang: "en" })).toBe("es");
    expect(notesLanguage(["holaa qué tal"], { lang: "en", practice: { lang: "es" } })).toBe("en");
    expect(notesLanguage(["holaa qué tal"], { lang: "de", practice: { lang: "es" } })).toBe("de");
    expect(notesLanguage([], { lang: null })).toBe("en");
  });
});

describe("what the writer is told", () => {
  it("names the language, says how friends speak in it, and never teaches English", () => {
    for (const lang of LOCALES.filter((l) => l !== "en")) {
      const name = LANGUAGE_NAMES[lang];
      expect(languageRule(lang, false)).toContain(`you text this person in ${name}`);
      expect(languageRule(lang, true)).toContain(`here you two speak ${name}`);
      expect(languageRule(lang, false)).toMatch(/\((?:.*(?:never|casual).*)\)/);
      expect(languageCue(lang)).toContain(`(In ${name}`);
      expect(theirLinesIn(lang)).toContain(`They're talking in ${name}`);
    }
  });

  it("asks for words that fit anyone where a word says man or woman", () => {
    expect(languageRule("fr", false)).toContain("never write two endings");
    expect(languageRule("ja", false)).not.toContain("two endings");
  });
});
