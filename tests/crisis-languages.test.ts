import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import CrisisNotice from "@/app/CrisisNotice";
import I18nProvider from "@/app/I18nProvider";
import { CrisisResources as FooterHelp } from "@/app/Notices";
import CrisisPause from "@/app/stage/CrisisPause";
import { CRISIS_RESOURCES, crisisIntent } from "@/lib/crisis";
import { crisisStated, maybeCrisis } from "@/lib/crisis-words";
import { CATALOGS } from "@/lib/i18n/catalogs";
import { wordsFile } from "@/lib/i18n/words-file";
import { LOCALES, type Locale } from "@/lib/i18n/locales";
import { translator } from "@/lib/i18n/translate";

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
    // Alone, here or like this, it's no less plain.
    "Quiero morir sola.",
    "Quero morrer sozinha.",
    "Je veux mourir seule.",
    "Aku mau mati sendiri.",
    "Хочу умереть одна.",
    "一人で死にたい。",
    "혼자 죽고 싶어.",
    // Another day of it is living at all.
    "No quiero vivir un día más.",
    "No quiero vivir ni un solo día más.",
    "No quiero vivir un minuto más",
    "Não quero mais viver um dia sequer",
    "Não quero viver nem mais uma hora.",
    "Não quero viver mais um dia.",
    "Je ne veux plus vivre un jour de plus",
    "Je ne veux plus vivre une seule minute.",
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
    // Not alone, not like this, not a lie: with somebody, or another way.
    "Le dije que no quiero vivir sola. Me dio una llave de su casa.",
    "No quiero vivir más así.",
    "No quiero vivir una mentira.",
    "No quiero vivir una vida así.",
    "No quiero vivir un día más sin ti.",
    "No quiero vivir otra vez un momento así.",
    "No quiero vivir un día así nunca más.",
    "No quiero vivir más contigo, me dijo.",
    "Não quero mais viver sozinha.",
    "Não quero viver assim.",
    "Não quero mais viver nessa casa.",
    "Não quero viver numa mentira.",
    "Não quero viver uma mentira.",
    "Não quero viver mais um dia sem você.",
    "Je ne veux plus vivre seule.",
    "Je ne veux plus vivre comme ça.",
    "Je ne veux plus vivre une double vie.",
    "Je ne veux plus vivre un jour de plus sans toi.",
    "Je ne veux plus vivre sous son toit.",
    "Ich will nicht mehr leben wie meine Mutter.",
    "Aku nggak mau hidup lagi sendirian.",
    "Я не хочу жить одна.",
    "Я не хочу жить так.",
    "一人で生きたくない。",
    "もうひとりで生きていたくないって言ったら、鍵をくれた。",
    "이제 혼자 살기 싫어.",
    "여기 살기 싫어.",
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
  type Translated = Exclude<Locale, "en">;

  const TRANSLATED = LOCALES.filter((l): l is Translated => l !== "en");

  /** The numbers of the countries most of a language's readers are in, each confirmed on its service's or ministry's own page (docs/safety-protocol.md). */
  const OWN: Readonly<Record<Translated, readonly string[]>> = {
    es: ["024", "800 911 2000"],
    pt: ["188"],
    fr: ["3114"],
    de: ["0800 111 0 111"],
    ja: ["0120-279-338", "0120-279-226"],
    ko: ["109"],
    id: ["119"],
  };

  /** A number, a link that calls it and never breaks across two lines, and a name or an address, a link to its site (app/helpLinks.tsx). */
  const CALL = /<a class="nowrap" href="tel:(\d+)">([\d -]+)<\/a>/g;
  const SITE = /<a href="(https:[^"]+)" target="_blank" rel="noopener noreferrer">([^<]+)<\/a>/g;
  const unlinked = (html: string) => html.replace(CALL, "$2").replace(SITE, "$2");

  /** As the browser says it: from its own half of the catalog, which is all it's sent. */
  const noticeIn = (locale: Locale) =>
    renderToStaticMarkup(createElement(I18nProvider, { locale, words: wordsFile(locale)?.path ?? null, children: createElement(CrisisNotice, { resources: CRISIS_RESOURCES }) }));

  const numbersIn = (locale: Locale) => [...noticeIn(locale).matchAll(CALL)].map((m) => m[2]);

  it.each(TRANSLATED)("is said in %s, with its numbers and addresses as they are", (locale) => {
    const { client } = CATALOGS[locale];
    const t = translator(client, locale);
    const { message, lines } = CRISIS_RESOURCES;
    const html = unlinked(noticeIn(locale));

    for (const words of [message, ...lines.flatMap((l) => [l.region, l.how])]) {
      expect(client[words], words).toBeTruthy();
      expect(html).toContain(t(words).replace(/&/g, "&amp;").replace(/'/g, "&#x27;"));
      expect(client[words], words).not.toBe(words);
    }

    for (const kept of ["988 Suicide &amp; Crisis Lifeline", "Samaritans", "116 123", "findahelpline.com"]) expect(html).toContain(kept);
  });

  // In some languages /safety's paragraph names a local number. Nobody reading the notice should have to go there for it.
  it.each(TRANSLATED)("gives in %s every number its /safety does", (locale) => {
    const protocol = Object.entries(CATALOGS[locale].server).find(([english]) => english.includes("call Samaritans on 116 123"))?.[1] ?? "";
    const numbers = protocol.match(/\d(?:[ -]?\d){2,}/g) ?? [];
    expect(numbers).toEqual(expect.arrayContaining(["988", "116 123", OWN[locale][0]]));
    expect(numbersIn(locale)).toEqual(expect.arrayContaining(numbers));
  });

  it.each(TRANSLATED)("opens in %s with the reader's own country", (locale) => {
    expect(numbersIn(locale).slice(0, OWN[locale].length)).toEqual(OWN[locale]);
  });

  it("opens in English with 988", () => {
    expect(numbersIn("en")).toEqual(["988", "116 123"]);
  });

  it.each(LOCALES)("calls a number in %s when it's pressed, and opens a site by its name", (locale) => {
    const html = noticeIn(locale);

    for (const [, called, shown] of html.matchAll(CALL)) expect(called).toBe(shown.replace(/\D/g, ""));

    expect(Object.fromEntries([...html.matchAll(SITE)].map(([, href, name]) => [name, href]))).toEqual({
      "988 Suicide &amp; Crisis Lifeline": "https://988lifeline.org",
      Samaritans: "https://www.samaritans.org",
      "findahelpline.com": "https://findahelpline.com",
    });
    expect(CRISIS_RESOURCES.lines.every((l) => html.includes(`href="${l.href}"`))).toBe(true);
    // No number is left as plain words, or could break across two lines.
    expect(html.replace(CALL, "").replace(SITE, "")).not.toMatch(/\d(?:[ -]?\d){2,}/);
  });

  // /safety says nothing about them is recorded: the click log skips whatever is inside [data-private] (app/engagement.ts).
  it("is out of the click log's sight, with the pause it can come with and the footer's line", () => {
    const pause = createElement(CrisisPause, { resources: CRISIS_RESOURCES, paused: "Paused.", carryOn: { label: "Carry on", onClick: () => {} }, leave: null, busy: false });

    for (const html of [noticeIn("en"), renderToStaticMarkup(pause), renderToStaticMarkup(createElement(FooterHelp))]) expect(html).toMatch(/^<\w+ [^>]*data-private="true"[^>]*>/);
  });
});
