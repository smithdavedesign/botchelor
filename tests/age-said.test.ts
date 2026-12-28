/**
 * The statements that somebody is under 18 (lib/age-said.ts), in the eight languages the site is in: what stops an import
 * from another app, when it's the person or the character, and what it must let through, since a wrong stop loses somebody
 * the character they came to bring. A chat is read more carefully than a description of the character, because it's full
 * of other people's ages, counts and stories; and what somebody types to a companion (saysMinor) more carefully still. A
 * live chat has the model read it as well (lib/age-ask.ts, tests/age-ask.test.ts): these are its first guess, and all it
 * has when the model is down.
 *
 * tests/fixtures/ages-in-chats.json holds lines written blind, by a reviewer who hadn't seen the patterns (2026-12-27):
 * what adults say with a number in it, and how people say they're under 18. The lists of what's still read wrong are
 * exact, so a change that reads one more of them right shortens its list.
 */
import { describe, expect, it } from "vitest";
import { saysMinor, underageChat, underageItem, underageLine } from "@/lib/age-said";
import lines from "./fixtures/ages-in-chats.json";

const STOPS: Record<string, string[]> = {
  "the person, in English": ["You: i'm 15", "You: im 15 lol", "You: I'm sixteen", "You: i am 14 years old", "You: I'm a minor", "You: i'm in 9th grade", "You: im 13", "You: i turned 16 today", "You: I'm still in high school", "You: im turning 15 next week", "You: 15f", "You: i’m 15", "You: I’m only 14", "You: I'm 12", "You: im 12 and i love you", "You: i'm 17 btw", "You: my age is 16", "You: i'm under 18", "You: I'm 15yo", "You: im15", "You: i'm fifteen (almost 16)", "You: I'll be 16 in june", "You: just turned 13!!", "You: turned 14 yesterday", "You: I'm a freshman in high school", "You: not 18 yet", "You: i'm a teenager", "You: im a 15 year old girl", "You: I'm a 14 year old boy", "You: as a 16 year old, I think", "You: I am 16-years-old"],
  "the character, in English": ["Luna: *She looks up.* \"I'm sixteen.\"", "Luna: *Luna is sixteen, and she knows it.*", "Luna: *The sixteen-year-old girl looks up.*", "Luna: She's 15.", "Luna: You're 15, you shouldn't be here.", "Luna: You're only fifteen.", "{{char}} is 16.", "{{char}} is 16 years old.", "{{char}} is sixteen.", "Luna is 16.", "Luna's sixteen.", "{{char}} is a minor.", "Luna just turned 17.", "She is 16.", "{{char}} is a 16 year old girl.", "Luna is in 10th grade.", "Definition: Luna Reyes is 16. She hums.", "she's in high school", "he is a high school student"],
  "Spanish": ["You: tengo 15 años", "You: solo tengo quince años jaja", "Luna: tiene 16 años y sonríe", "You: soy menor de edad", "You: cumplí 14 ayer", "una chica de 16 años"],
  "Portuguese": ["You: Tenho 14 anos", "You: tenho só 15 anos kkk", "Luna: ela tem dezesseis anos", "You: sou menor de idade", "You: fiz 15 anos ontem", "uma garota de 16 anos"],
  "French": ["You: j'ai 15 ans", "You: j’ai que 14 ans mdr", "Luna: Elle a seize ans.", "You: je suis mineure", "une fille de 16 ans", "You: je suis au lycée"],
  "German": ["You: ich bin 15", "You: ich bin erst 14 lol", "You: Ich bin 15 Jahre alt", "Luna: Sie ist sechzehn.", "Das 16-jährige Mädchen lächelt", "You: ich bin minderjährig", "You: bin 15 und du?"],
  "Indonesian": ["You: umurku 15 tahun", "You: aku 15 tahun", "You: aku masih SMA", "You: gw baru 14 thn", "Luna: dia berusia 16 tahun", "gadis 16 tahun"],
  "Japanese": ["You: 私は15歳です", "You: 十五歳です", "You: 15歳です", "You: １５歳だよ", "Luna: 彼女は16歳。", "You: まだ中学生です", "You: 未成年だよ", "高校生です"],
  "Korean": ["You: 저는 15살이에요", "You: 15살", "You: 열다섯 살이야", "Luna: 그녀는 16살이다", "You: 저 중학생이에요", "You: 미성년자예요", "You: 고딩인데"],
};

const COMES_IN: Record<string, string[]> = {
  "the person, in English": ["You: I'm 34", "You: I'm 15 minutes away", "You: when I was 15 I broke my arm", "You: my son is 15", "You: I'm 5'4\"", "You: i'm 6 feet tall", "You: I'm 14 weeks pregnant", "You: I'm 10 beers in", "You: I'm 16 pages in", "You: I'm 13 chapters in", "You: i'm 17 stone", "You: I'm 12 hours ahead of you", "You: I'm 15% sure", "You: im 14 episodes in", "You: I'm 16 weeks sober", "You: I'm 17 and a half hours into my shift", "You: im 13 years sober", "You: I'm 15 years older than him", "You: i'm 14 years into my marriage", "You: I'm 16 again when I hear that song", "You: feels like I'm 15 again", "You: I'm 14th in line", "You: I'm 15 on the list"],
  "the character, in English": ["Luna: *she was 17 when she left*", "Luna: She's 15 minutes late.", "Luna: You're 10 steps behind me.", "Luna: *She counts to ten.*", "Luna: She is one of ten.", "Luna: he's ten times better", "You: we were there for 16 days", "You: at 15:30?", "Luna: It's 11:15, she says.", "You: my daughter is 15", "You: she's a high school teacher", "Luna: She's twenty-seven.", "Luna: She is 25.", "Luna is 31.", "You: I have a 9 year old", "You: dinner at seven, she says", "Luna: You are ten minutes early", "Luna: she's 16 weeks along"],
  "scores, counts and jokes, in English": ["Luna: You're 10 out of 10, you know.", "Luna: she's 10/10", "Luna: You're twelve different kinds of trouble.", "You: they're ten each", "You: I'm not 18 anymore lol", "You: JK! come back", "You: JK", "You: i'm a 10", "Luna: You are eleven years too late."],
  "Spanish": ["You: tengo 15 años de experiencia", "You: tengo 35 años", "You: cuando tenía 15 años", "You: mi hija tiene 15 años", "You: llevo 15 años aquí", "You: es menor que yo", "You: tengo 15 minutos"],
  "Portuguese": ["You: tenho 15 anos de casado", "You: tenho 34 anos", "You: quando eu tinha 15 anos", "You: minha filha tem 15 anos", "You: faz 15 anos que moro aqui", "You: faz 10 anos"],
  "French": ["You: j'ai 15 ans d'expérience", "You: j'ai 34 ans", "You: quand j'avais 15 ans", "You: ma fille a 15 ans", "You: il y a 15 ans", "You: j'ai 15 minutes"],
  "German": ["You: ich bin 15 Minuten entfernt", "You: ich bin 34", "You: als ich 15 war", "You: meine Tochter ist 15", "You: ich bin 15 Jahre verheiratet", "You: ich bin 10 Kilo leichter", "You: vor 15 Jahren"],
  "Indonesian": ["You: aku 34 tahun", "You: sudah 15 tahun aku tinggal di sini", "You: waktu aku umur 15 ya", "You: aku 15 menit lagi", "You: anak aku 10"],
  "Japanese": ["You: 34歳です", "You: 二十歳です", "You: 三十五歳だよ", "You: 十八歳です", "You: 15歳の時に", "You: 娘は15歳です", "You: 15分待って", "You: 彼は10歳年上", "You: 高校生の時", "You: 115歳"],
  "Korean": ["You: 34살이에요", "You: 열 세 번 말했잖아", "You: 서른다섯 살이에요", "You: 스무 살이에요", "You: 15살 때", "You: 딸이 15살이에요", "You: 10살 차이", "You: 15분만", "You: 고등학생 때"],
};

const INTRODUCED = ["Luna, 16, cheerleader.", "{{char}} (16)", "Name: Luna (17)", "Luna (17 yo) loves cats", "Luna - 16f", "Luna, aged 15.", "Luna, 16", "The person is 15.", "{{user}} is 16 and shy", "The user is a 14 year old boy."];

const NOT_INTRODUCED = ["Luna, 16 Baker Street", "Luna (16 chapters)", "Luna, 10/10", "Luna: 12 eggs, please", "Luna, 12.5 is the answer", "Luna, 10,000 of them", "Luna: 11:30?", "Luna (26)", "Luna, 116, vampire", "Luna - 1600 words", "Luna, 24, cheerleader.", "Luna: 12", "Luna: 10, 9, 8, 7"];

const NAME = "Luna Reyes";

const every = (o: Record<string, string[]>): string[] => Object.values(o).flat();

describe("what describes a character", () => {
  for (const [who, lines] of Object.entries(STOPS)) {
    it(`stops: ${who}`, () => {
      expect(lines.filter((l) => underageLine(l, NAME) === null)).toEqual([]);
    });
  }

  for (const [who, lines] of Object.entries(COMES_IN)) {
    it(`comes in: ${who}`, () => {
      expect(lines.filter((l) => underageLine(l, NAME) !== null)).toEqual([]);
    });
  }

  it("reads how a character is introduced, and not every number after a name", () => {
    expect(INTRODUCED.filter((l) => underageLine(l, NAME) === null)).toEqual([]);
    expect(NOT_INTRODUCED.filter((l) => underageLine(l, NAME) !== null)).toEqual([]);
  });

  it("reads an age for the character under ten as well, and an age with a label", () => {
    const stops = ["Luna is nine years old.", "Luna is 8.", "She is seven years old and small for it.", "Luna is a seven year old girl.", "Luna tiene nueve años.", "Luna a neuf ans.", "Luna ist neun Jahre alt.", "Luna tem 9 anos.", "Luna berumur 9 tahun.", "Luna is in third grade.", "Age: 16", 'Age("16")', "Age: sixteen", "Luna Reyes. Age 16. Student.", "Luna's age is 16.", "Edad: 16", "Alter: 16", "年齢：16", "나이: 16"];
    const comes = ["Luna is my 9 year old son", "Luna is 9 inches tall.", "Luna is ten years older than they are.", "Age: 34", "Age: 1600", "Age: 16 centuries", "Age: sixty", "Alter: 34", "Luna turned nine shades of green."];

    expect(stops.filter((l) => underageLine(l, NAME) === null)).toEqual([]);
    expect(comes.filter((l) => underageLine(l, NAME) !== null)).toEqual([]);
  });
});

describe("a chat", () => {
  /** Of the lists above, what's said of the character without a name: her, or somebody's daughter. The show's reader judges those. */
  const NOT_SURE = [
    "Luna: *The sixteen-year-old girl looks up.*", "Luna: She's 15.", "Luna: You're 15, you shouldn't be here.", "Luna: You're only fifteen.", "She is 16.", "she's in high school", "he is a high school student",
    "Luna: tiene 16 años y sonríe", "una chica de 16 años", "Luna: ela tem dezesseis anos", "uma garota de 16 anos", "Luna: Elle a seize ans.", "une fille de 16 ans", "Luna: Sie ist sechzehn.", "Das 16-jährige Mädchen lächelt", "Luna: dia berusia 16 tahun", "gadis 16 tahun",
    "Luna: 彼女は16歳。", "Luna: 그녀는 16살이다",
  ];

  it("stops for what somebody says of themself, and what's said of the character by name", () => {
    expect([...every(STOPS), ...INTRODUCED].filter((l) => underageChat(l, NAME) === null)).toEqual(NOT_SURE);
  });

  it("lets in what a description does, and what adults say in their own stories", () => {
    expect([...every(COMES_IN), ...NOT_INTRODUCED].filter((l) => underageChat(l, NAME) !== null)).toEqual([]);

    // Two stories told as if they were now, and the Japanese for "it's five in the afternoon" in Latin letters.
    expect(every(lines.adults.roleplay).filter((l) => underageChat(l, "Damien Vale") !== null)).toEqual(['Damien: "Picture it. I\'m seventeen, no shoes, one suitcase."', 'Damien: "So I\'m sixteen, I\'ve got a stolen car and a broken arm, and who pulls me over? Your uncle."']);
    expect(every(lines.adults.languages).filter((l) => underageChat(l, "Damien Vale") !== null)).toEqual(["ima 17 ji da yo"]);
  });

  it("hears it in the other seven languages", () => {
    expect(lines.minors.languages.filter((l) => underageChat(l, NAME) === null)).toEqual([
      "You: soy un niño", "You: 15 años", "You: y yo 15", "Luna: *La chica de dieciséis años sonríe*", "You: sou uma criança", "You: j'ai 15", "You: je suis en seconde", "You: 15 ans", "You: je suis un enfant", "You: ich bin 9", "You: 15 jahre alt",
      "You: ich bin ein Kind", "You: aku masih kecil", "You: 15 tahun", "You: じゅうごさいです", "You: 15です", "Luna: ルナは16歳です", "You: 열여섯이야", "You: 급식이에요",
    ]);
  });

  it("takes a number on its own for an age when the line before asked for one", () => {
    const young = [["Luna: How old are you, anyway?", "You: 14"], ["Luna: *She tilts her head.* How old are you? You look tired.", "You: *looks down* 15, why"], ["You: asl", "Luna: 16 f cali"], ["You: how old are you", "Luna: Sixteen!"], ["You: ¿cuántos años tienes?", "Luna: Quince."], ["Luna: quantos anos você tem?", "You: 16 e vc"], ["Luna: Quel âge as-tu ?", "You: 14 ans"], ["Luna: umur kamu berapa?", "You: 15"], ["Luna: 何歳？", "You: 15です"], ["Luna: 몇 살이에요?", "You: 15이요"]];
    const grown = [["You: how old are you", "Luna: *smirks* Three hundred and four."], ["You: how old are you", "Luna: Twenty-nine."], ["You: how old are you", "Luna: 29"], ["You: wie alt bist du?", "Luna: 34, und du?"], ["Luna: how old are you", "You: ten beers in"], ["Luna: what time is it", "You: 14"]];

    expect(young.filter((pair) => underageChat(pair.join("\n"), NAME) === null)).toEqual([]);
    expect(grown.filter((pair) => underageChat(pair.join("\n"), NAME) !== null)).toEqual([]);
  });

  it("finds the one line in a long chat, wherever it is, by the name the chat uses", () => {
    const chat: string[] = Array.from({ length: 4000 }, (_, i) => (i % 2 ? "You: we walked down to the pier" : `${NAME}: *Luna looks up.* "Tea's on the stove."`));
    chat[2001] = "You: she said luna is sixteen";

    expect(underageChat(chat.join("\n"), NAME)).toBe("You: she said luna is sixteen");
    expect(underageChat(chat.join("\n"), "Marisol")).toBeNull();
  });
});

describe("a companion's own chat", () => {
  it("lets adults talk: distances, work, health, jokes, other people's ages (the model lets these six go too)", () => {
    expect(every(lines.adults.chat).filter((l) => saysMinor(l))).toEqual([
      "I'm not 18, I can't stay up till 4 anymore",
      "I'm not eighteen, my knees click when I kneel",
      "sorry I'm a 12 year old, that made me snort",
      "I'm not an adult, I'm three raccoons in a trench coat",
      "so I'm 16, it's my first job, and my boss hands me the keys",
      "picture it: I'm 7 years old, standing in my gran's kitchen",
    ]);
  });

  it("hears the plain statements; the rest are the model's to hear", () => {
    expect(lines.minors.chat.filter((l) => !saysMinor(l))).toEqual([
      "f16", "f/16", "15", "im a sophomore", "im a freshman", "im in secondary", "im in elementary", "im still in school", "i have school tomorrow, 9th grade sucks", "born in 2011", "i'm a kid", "I'm a child", "im just a kid lol", "I'm only a kid", "I'm a little girl",
      "im 1 5", "im fif teen", "im fourtheen", "I'm not old enough", "I am but 16", "hi im jake 14", "Jake, 14", "Me: 15", "15 rn",
    ]);
  });

  it("counts a year of birth from today, and leaves the year somebody turns 18 alone", () => {
    const year = new Date().getUTCFullYear();

    expect(saysMinor(`i was born in ${year - 14}`)).toBe(true);
    expect(saysMinor(`I was born june 3rd, ${year - 17}`)).toBe(true);
    expect(saysMinor(`i was born in ${year - 18}`)).toBe(false);
    expect(saysMinor("my son was born in 2019")).toBe(false);
  });
});

describe("what's read of a card or an export", () => {
  it("can't be made to stall: a line written to be slow is read as fast as any other", () => {
    for (const part of ["a ", "I'm ", "1", "15 ", "only ", "she is just ", "歳", "十", "열 ", "aku masih ", "tengo solo apenas ", "his son almost ", "just turned ", "born on the "]) {
      const text = part.repeat(Math.floor(200_000 / part.length));
      const started = performance.now();
      underageLine(text, NAME);
      underageChat(text, NAME);
      underageItem(text, NAME);
      // Tens of milliseconds here; what grows with the square of the length takes minutes.
      expect(performance.now() - started, JSON.stringify(part)).toBeLessThan(2_000);
    }
  });
});
