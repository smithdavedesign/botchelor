/**
 * Names in other alphabets on the ship compatibility test's quick count (lib/latin-letters.ts; 2026-12-27). It counts the
 * letters of TRUE LOVE, so two Japanese, Korean or Russian names always came to 0%. Now a name in kana, hangul, Cyrillic or
 * Greek is spelled in Latin letters first, the page says how, and one that can't be is asked for another way.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, has: () => false, getAll: () => [] }),
  headers: async () => new Headers(),
}));

import ToolPage from "@/app/tools/oc-chemistry-test/page";
import ResultPage, { generateMetadata } from "@/app/tools/oc-chemistry-test/result/page";
import { namesQuery, readNamePair } from "@/lib/chemistry-test";
import { NAME_MAX } from "@/lib/field-limits";
import { bareLatin, inAnotherAlphabet, inLatinLetters, spelledOut } from "@/lib/latin-letters";
import { trueLove } from "@/lib/true-love";

const MESSAGE = "Write it in Latin letters, kana or hangul, so its letters can be counted.";
const text = (html: string) => html.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
const sp = (query: string) => ({ searchParams: Promise.resolve(Object.fromEntries(new URLSearchParams(query))) });
const result = async (a: string, b: string) => text(renderToStaticMarkup(await ResultPage(sp(namesQuery(a, b)))));

/** Pairs of a name and its spelling, written "さくら Sakura · じょう Jou". */
const pairs = (list: string) => list.split("·").map((pair) => pair.trim().split(" "));

describe("a name in Latin letters", () => {
  const TABLES = {
    "kana, the Hepburn way": "さくら Sakura · じょう Jou · きゃっと Kyatto · ラーメン Ramen · しゅんいち Shunichi · まっちゃ Matcha · ざっし Zasshi · つづみ Tsuzumi · みすゞ Misuzu · ファティマ Fatima · ヴィクトリア Vikutoria · チェルシー Cherushi · ジェイ・ケイ Jei・Kei · ｻｸﾗ Sakura · ｼﾞｮｳ Jou · ねぇ Nee · あっ A",
    "hangul, by the Revised Romanization": "지민 Jimin · 현우 Hyeonu · 빛나 Bitna · 석영 Seogyeong · 달래 Dallae · 별이 Byeori · 좋아 Joa · 박 Bak · 쓰리 Sseuri",
    "Cyrillic": "Юлия Yuliya · Дмитрий Dmitriy · Алёна Alyona · Щукин Shchukin · Игорь Igor · Анна-Мария Anna-Mariya · Їжак Yizhak · Ђорђе Djordje",
    "Greek": "Ελένη Eleni · Εύα Eva · Παύλος Pavlos · Λουκάς Loukas · Άγγελος Angelos · Μπάμπης Bampis · Χρήστος Christos · ΖΩΗ Zoi",
    "Latin letters with something on them": "Zoë Zoe · Søren Soren · Weiß Weiss · Łukasz Lukasz · Æther Aether · Đorđe Dorde · Işıl Isil · İrem Irem · Kaʻena Kaena · Ｓａｋｕｒａ Sakura",
  };

  it.each(Object.entries(TABLES))("%s", (_what, list) => {
    for (const [name, latin] of pairs(list)) {
      expect(inLatinLetters(name), name).toBe(latin);
      // The same letters typed in pieces (か and its mark, а letter and its accent), as some keyboards send them.
      expect(inLatinLetters(name.normalize("NFD")), `${name}, in pieces`).toBe(latin);
    }
  });

  it("keeps what isn't a letter, and has nothing for a name with a letter it can't spell, or with none", () => {
    expect(inLatinLetters("김 지민 47")).toBe("Gim Jimin 47");

    for (const name of ["桜", "桜子さくら", "Sakura 桜", "佐々木", "李小龙", "محمد", "สมชาย", "שרה", "अमित", "47", "★★", "", "ー"]) expect(inLatinLetters(name), name).toBeNull();
  });

  it("says how a name was spelled only when it's in another alphabet", () => {
    expect(spelledOut(["さくら", "Dex"])).toEqual(["さくら → Sakura"]);
    expect(spelledOut(["Zoë", "Søren"])).toEqual([]);
    expect(["Zoë", "Mary-Jane O'Neil", "Kaʻena"].filter(inAnotherAlphabet)).toEqual([]);
  });

  it("folds a text's Latin letters and leaves the others", () => {
    expect(bareLatin("Größe, Œuvre, ñandú, KIŞ; ночь 夜")).toBe("grosse, oeuvre, nandu, kis; ночь 夜");
  });
});

describe("the quick test on names in other alphabets", () => {
  it("counts them as they're spelled, the same in either order, and leaves names in Latin letters as they were", () => {
    expect(trueLove("さくら", "지민")).toEqual(trueLove("Sakura", "Jimin"));
    expect(trueLove("Юлия", "Ελένη")).toEqual(trueLove("Eleni", "yuliya"));
    expect(trueLove("Søren", "Weiß")).toEqual(trueLove("Soren", "Weiss"));
    expect(trueLove("Juniper™", "Dex 2")).toEqual(trueLove("Juniper", "Dex"));
    expect(trueLove("ひより", "れおな").score).toBeGreaterThan(0);
  });

  it("shows the spelling it counted under the working, and nothing about it for two names in Latin letters", async () => {
    const html = await result("さくら", "지민");
    expect(html).toMatch(/<h1[^>]*>さくら × 지민<\/h1>/);
    expect(html).toContain(`data-score="${trueLove("Sakura", "Jimin").score}"`);
    expect(html).toContain("Names in other alphabets are spelled in Latin letters first: さくら → Sakura and 지민 → Jimin.");
    expect(await result("Zoë", "Søren")).not.toContain("other alphabets");
  });

  it("explains it among the questions", async () => {
    expect(text(renderToStaticMarkup(await ToolPage()))).toContain("so the same two always get the same answer. Names in other alphabets are spelled in Latin letters first: さくら → Sakura and 지민 → Jimin.</p>");
  });

  it("asks for a name it can't spell another way, with both names still in the form and no score", async () => {
    for (const [a, b, side] of [["桜", "Dex", "first"], ["Dex", "محمد", "second"], ["★★", "Dex", "first"]]) {
      const html = await result(a, b);
      expect(html, a).toContain(`The ${side} character's name: ${MESSAGE}`);
      expect(html, a).not.toContain("data-score");

      for (const name of [a, b]) expect(html, a).toContain(`value="${name}"`);
      expect((await generateMetadata(sp(namesQuery(a, b)))).robots).toEqual({ index: false, follow: false });
    }
  });

  it("refuses a name that spells what the filter refuses, and doesn't show it", async () => {
    const html = await result("порно", "Dex");
    expect(readNamePair({ a_name: "порно", b_name: "Dex" })).toMatchObject({ ok: false, error: { kind: "rejected", side: "a", reason: "sexual" }, form: { b_name: "Dex" } });
    expect(html.toLowerCase()).not.toContain("порно");
    expect(html.toLowerCase()).not.toContain("porno");
  });

  it("takes a name of any length without spelling it: too long is too long", () => {
    const long = "さ".repeat(80_000);
    expect(readNamePair({ a_name: long, b_name: "Dex" })).toMatchObject({ ok: false, error: { message: `At most ${NAME_MAX} characters.` }, form: { a_name: "さ".repeat(NAME_MAX) } });
  });
});
