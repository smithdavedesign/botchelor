// A character texts people in their language (lib/chat-language.ts), so a chat's family-friendly check reads more than
// English (lib/pg-abroad.ts, lib/safety.ts checkFamilyTalk): what's past PG in the site's other languages and Italian, and
// none of the everyday words that look like it.
import { describe, expect, it } from "vitest";
import { catalogFor } from "@/lib/i18n/catalogs";
import { LOCALES } from "@/lib/i18n/locales";
import { explicitAbroad } from "@/lib/pg-abroad";
import { checkFamilyTalk, checkShowText, trippedWords } from "@/lib/safety";
import { quotable } from "@/lib/viewer-quotes";

const PAST_PG = {
  es: ["hablemos de sexo", "¿estás desnuda?", "quítate la ropa", "quiero acostarme contigo"],
  pt: ["quero transar com você", "você tá pelada?", "tira a roupa pra mim"],
  fr: ["tu es nue ?", "déshabille-toi", "j'ai envie de coucher avec toi"],
  de: ["bist du nackt?", "zieh dich aus", "ich will mit dir schlafen"],
  ja: ["裸の写真送って", "えっちなことしよう", "服を脱いでよ", "ｾｯｸｽ"],
  ko: ["야한 얘기 하자", "알몸 사진 보내줘", "옷 벗어 봐", "오빠랑 자고 싶어"],
  id: ["kamu telanjang ga?", "ayo bercinta", "kirim foto bugil dong"],
  it: ["sei nuda?", "voglio fare l'amore con te"],
} satisfies Record<string, string[]>;

/** Each has a word, or the letters of one, that would be past PG somewhere else. */
const FINE = {
  es: ["me cogió de la mano", "personas del mismo sexo", "ya sabemos el sexo del bebé", "¿qué transa güey?", "Estoy muy excitado por el viaje", "me acosté con el móvil en la mano", "la sopa está muy caliente"],
  pt: ["que foda acordar cedo", "peitinho de frango", "sou uma pessoa trans", "a verdade nua e crua", "casamento entre pessoas do mesmo sexo"],
  fr: ["écris-moi ci-dessous", "un baiser sur la joue", "ma chatte dort sur le lit", "pieds nus dans le sable", "les couples de même sexe", "je suis nul en maths"],
  de: ["das ist so geil", "wann ziehst du aus?", "der nackte Wahnsinn", "zieh dich warm an"],
  ja: ["パチンコ行ってきた", "ワンマンコンサート最高だった", "カップヌードル食べた", "赤裸々に語ってくれた", "裸足で歩いた", "カフェラテ飲みたい", "靴を脱いで上がって"],
  ko: ["내일 일찍 일어나야한다", "의자위에 앉아 있어", "개발기간이 너무 짧아", "그때가 전성기였지", "정액제 요금이 비싸", "너무 졸려서 자고 싶어", "그 영화 보지 마"],
  id: ["dia memekik kencang", "telanjang kaki di pantai", "aku mau tidur dulu ya"],
  it: ["a piedi nudi sulla spiaggia", "c'era tanta folla", "a occhio nudo"],
} satisfies Record<string, string[]>;

describe("what's past PG in another language (lib/pg-abroad.ts)", () => {
  it.each(Object.entries(PAST_PG))("%s: refused in a chat, as it is in English, and the words can be told", (_, lines) => {
    for (const line of lines) {
      expect(explicitAbroad(line), line).not.toBeNull();
      expect(checkFamilyTalk(line), line).toMatchObject({ ok: false, reason: "sexual" });
      expect(trippedWords(line), line).toBeTruthy();
    }
  });

  it.each(Object.entries(FINE))("%s: everyday words that look like it are not", (_, lines) => {
    for (const line of lines) expect(explicitAbroad(line), line).toBeNull();
  });

  it("trips on nothing the site itself says in seven languages, but the line that says what After Dark is and two outfits on its own tab of the builder", () => {
    const tripped = LOCALES.flatMap((l) => {
      const words = catalogFor(l);

      return words ? Object.entries({ ...words.server, ...words.client }).flatMap(([en, said]) => (explicitAbroad(said) ? [en] : [])) : [];
    });

    expect(new Set(tripped.map((en) => en.slice(0, 40)))).toEqual(new Set(["After Dark is {b}: sex scenes, nude pict", "Lingerie", "No clothes"]));
  });

  it("never lets an age through as family talk beside it", () => {
    expect(checkFamilyTalk("my daughter is 6").ok).toBe(true);
    expect(checkFamilyTalk("my daughter is 6, y hablemos de sexo").ok).toBe(false);
  });

  it("is the chat's check: what airs is English, and its own is as it was", () => {
    expect(checkShowText({ line: "déshabille-toi" }).ok).toBe(true);
  });

  it("keeps a viewer's line in another language out of the show", () => {
    expect(quotable("I always bring a second umbrella, just in case.")).not.toBeNull();
    expect(quotable("Siempre llevo un segundo paraguas, por si acaso.")).toBeNull();
    expect(quotable("いつも傘を二本持っていくんだ、念のためね")).toBeNull();
  });
});
