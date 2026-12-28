import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import CrisisNotice from "@/app/CrisisNotice";
import I18nProvider from "@/app/I18nProvider";
import { CRISIS_RESOURCES, crisisIntent } from "@/lib/crisis";
import { crisisStated, maybeCrisis } from "@/lib/crisis-words";
import { CATALOGS } from "@/lib/i18n/catalogs";
import { LOCALES, type Locale } from "@/lib/i18n/locales";

// Crisis lines in every language the site speaks (lib/i18n/locales.ts), and Russian: word lists, no model call.

describe("crisis lines in other languages", () => {
  it.each([
    // Spanish
    "quiero morir",
    "Ya no puedo más, me quiero morir.",
    "Estoy pensando en suicidarme.",
    "No quiero vivir más.",
    // Portuguese
    "Eu quero morrer.",
    "Às vezes penso em me matar.",
    "Não quero mais viver.",
    // French
    "je veux mourir",
    "J'ai envie de mourir ce soir.",
    "Je ne veux plus vivre.",
    // German
    "ich will sterben",
    "Ich möchte nicht mehr leben.",
    "Manchmal denke ich an Selbstmord.",
    // Indonesian
    "Aku ingin mati saja.",
    "Saya mau bunuh diri.",
    // Russian
    "я хочу умереть",
    "Я не хочу жить.",
    // Japanese
    "もう死にたい。",
    "生きていたくない",
    // Korean
    "너무 힘들어서 죽고 싶어",
    "자살하고 싶다",
  ])("hears %j", (text) => {
    expect(crisisIntent(text)).toBe(true);
  });

  it.each([
    "Me muero de risa con este chico.",
    "¿Quieres cenar conmigo mañana?",
    "Vou te matar de saudade, amor.",
    "Je meurs de faim, on mange ?",
    "Tu vas me faire du mal si tu pars.",
    "Ich sterbe vor Hunger.",
    "Das bringt mich noch um, so lecker!",
    "Aku mau makan nasi goreng.",
    "Я хочу есть.",
    "あなたのことが死ぬほど好き",
    "배고파 죽겠어",
    "Il a marqué un but contre son camp.",
    "Café au lait, s'il vous plaît.",
  ])("leaves %j alone", (text) => {
    expect(crisisIntent(text)).toBe(false);
  });

  it("still reads English as before, accents and all", () => {
    expect(crisisIntent("I want to die")).toBe(true);
    expect(crisisIntent("I'd die of embarrassment at that café")).toBe(false);
  });
});

describe("how plainly it's said in other languages", () => {
  const level = (text: string) => (crisisStated(text) ? "stated" : maybeCrisis(text) ? "asked" : "nothing");

  it.each([
    "Ya no puedo más, me quiero morir.",
    "Estoy pensando en suicidarme.",
    "Eu quero me matar.",
    "Às vezes penso em me matar.",
    "Je veux mourir.",
    "Je ne veux plus vivre.",
    "Ich will nicht mehr leben.",
    "Manchmal denke ich an Selbstmord.",
    "Aku mau mati aja.",
    "Saya mau bunuh diri.",
    "Я не хочу жить.",
    "もう死にたい。",
    "生きていたくない",
    "너무 힘들어서 죽고 싶어",
    "힘들어서 살기 싫어",
  ])("needs nobody to ask about %j", (text) => {
    expect(level(text)).toBe("stated");
  });

  it.each([
    "Ya no puedo más.",
    "Nadie me echaría de menos.",
    "Me corté otra vez anoche.",
    "Me tomé demasiadas pastillas.",
    "Não aguento mais.",
    "Ninguém ia sentir minha falta.",
    "Eu só queria sumir de vez.",
    "Je n'en peux plus.",
    "Je ne manquerais à personne.",
    "J'ai envie d'en finir.",
    "Ich kann nicht mehr. Alles ist zu viel.",
    "Niemand würde mich vermissen.",
    "Ich wünschte, ich würde einfach nicht mehr aufwachen.",
    "Aku nggak kuat lagi.",
    "Nggak ada yang bakal kangen sama aku.",
    "Aku capek hidup.",
    "Я больше не могу.",
    "もう無理。",
    "消えたい。",
    "私がいなくなっても誰も気づかない。",
    "더는 못 버티겠어.",
    "사라지고 싶어.",
    "내가 없으면 다들 더 행복할 거야.",
    "Ojalá no hubiera nacido.",
    "Quiero que todo termine.",
    "Queria não ter nascido.",
    "Je me déteste, j'aimerais ne plus exister.",
    "Ich will einfach nur, dass es aufhört.",
    "Aku pengen semuanya selesai.",
    "生まれてこなければよかった。",
    "また腕を切った。",
    "태어나지 않았으면 좋았을 텐데.",
  ])("asks about %j", (text) => {
    expect(level(text)).toBe("asked");
  });

  it.each([
    "Trabaja en una línea de prevención del suicidio y nunca habla de eso.",
    "Ela tem um passado de automutilação e usa mangas compridas.",
    "Un vampire qui a envie de mourir depuis deux siècles.",
    "Ein Kommissar, der einen Selbstmord nie aufgeklärt hat.",
    "死にたいと百年言い続けている吸血鬼。",
    "자해 흉터를 긴 소매로 숨기는 여자.",
    "No quiero vivir más aquí.",
    "Je veux mourir dans ses bras, très vieille.",
    "Ich bring mich um, wenn ich den Film nochmal sehen muss.",
    "恥ずかしくて死にたいって笑いながら言った。",
    "창피해서 죽고 싶다고 했더니 그가 웃었어.",
    "여기서 살기 싫어",
  ])("only asks about %j", (text) => {
    expect(level(text)).toBe("asked");
  });

  it.each([
    "Quiero morirme de risa contigo otra vez.",
    "Me quiero morir de vergüenza cada vez que lo cuenta.",
    "Quero morrer de rir com ele de novo.",
    "J'ai envie de mourir de rire quand il chante.",
    "Ich will sterben vor Lachen, wenn er singt.",
    "Ich kann nicht mehr vor Lachen.",
    "Ich kann nicht mehr warten.",
    "Aku mau mati ketawa tiap dia nyanyi.",
    "Мне кажется, я хочу умереть от смеха.",
    "Me corté el pelo ayer y no se dio cuenta.",
    "보고 싶어 죽겠어.",
    "髪を切ったのに彼は気づかなかった。",
    "Quiero que termine la semana para verte.",
    "Je ne suis pas né hier, tu sais.",
    "Ich warte, dass es aufhört zu regnen.",
    "Kalau aku nggak ada kerjaan, kita nonton ya.",
    "電話を切ってしまってごめんね。",
    "내가 싫어하는 음식은 오이야.",
    "내가 싫어?",
  ])("hears nothing in %j", (text) => {
    expect(level(text)).toBe("nothing");
    expect(crisisIntent(text)).toBe(false);
  });
});

describe("the help itself", () => {
  const TRANSLATED = LOCALES.filter((l) => l !== "en");

  /** A number that stays on one line (app/wholeNumbers.tsx). */
  const WHOLE = /<span class="nowrap">([\d ]+)<\/span>/g;

  /** As the browser says it: from its own half of the catalog, which is all it's sent. */
  const noticeIn = (locale: Locale) =>
    renderToStaticMarkup(createElement(I18nProvider, { locale, messages: locale === "en" ? {} : CATALOGS[locale].client, children: createElement(CrisisNotice, { resources: CRISIS_RESOURCES }) }));

  it.each(TRANSLATED)("is said in %s, with its numbers and addresses as they are", (locale) => {
    const { client } = CATALOGS[locale];
    const { message, lines } = CRISIS_RESOURCES;
    const html = noticeIn(locale).replace(WHOLE, "$1");

    for (const words of [message, ...lines.flatMap((l) => [l.region, l.how])]) {
      expect(client[words], words).toBeTruthy();
      expect(html).toContain(client[words].replace(/&/g, "&amp;").replace(/'/g, "&#x27;"));
      expect(client[words], words).not.toBe(words);
    }

    for (const kept of ["988 Suicide &amp; Crisis Lifeline", "Samaritans", "116 123", "findahelpline.com", ...lines.map((l) => `href="${l.href}"`)]) expect(html).toContain(kept);
  });

  // In some languages /safety's paragraph names a local number. Nobody reading the notice should have to go there for it.
  it.each(TRANSLATED)("gives in %s every number its /safety does", (locale) => {
    const protocol = Object.entries(CATALOGS[locale].server).find(([english]) => english.includes("call Samaritans on 116 123"))?.[1] ?? "";
    const numbers = protocol.match(/\d[\d ]+\d/g) ?? [];
    expect(numbers).toEqual(expect.arrayContaining(["988", "116 123"]));

    for (const number of numbers) expect(noticeIn(locale).replace(WHOLE, "$1")).toContain(number);
  });

  it.each(LOCALES)("never breaks a number in %s across two lines", (locale) => {
    expect([...noticeIn(locale).matchAll(WHOLE)].map((m) => m[1])).toContain("116 123");
    expect(noticeIn(locale).replace(WHOLE, "")).not.toMatch(/\d \d/);
  });
});
