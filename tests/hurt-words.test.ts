/**
 * What somebody writes when they, or somebody they know, were hurt (lib/hurt-words.ts): said as something that happened,
 * it gets past the chat's word check, and asked for, played or explicit it doesn't. Read against 308 lines by hand and
 * 4,900 invented ones on 2026-12-29; these are the ones that say what each rule is for.
 */
import { describe, expect, it } from "vitest";
import { hurtAsChild, namesViolence, withoutHurtWords } from "@/lib/hurt-words";
import { checkFamilyTalk, checkShowText } from "@/lib/safety";

/** What the check makes of a text once the plain words for violence are out of it, as a chat reads it (lib/companion.ts screen). */
const goesIn = (text: string): boolean => checkFamilyTalk(text).ok || checkFamilyTalk(withoutHurtWords(text)).ok;

describe("told as something that happened", () => {
  it.each([
    // English
    "My ex raped me",
    "I got raped last year and I never told anyone",
    "someone tried to rape me on my way home",
    "it was rape. I can say that now",
    "I still see my rapist at work",
    "since the rape I can't sleep",
    "raped. last night. by a friend",
    "my boss sexually harasses me at work",
    "my friend was raped last weekend and I don't know what to say to her",
    "he forced me to have sex with him",
    "I said no and he had sex with me anyway",
    "my ex is threatening to post my nudes",
    "he calls me a whore when he's drunk",
    "she raped me and nobody believes a man",
    "he rapes me every night",
    "a guy at work keeps trying to show me naked photos",
    "I don't want to have sex but he makes me",
    // About it, though it happened to nobody they know.
    "I volunteer for a rape crisis hotline",
    "sexual harassment training today, two hours",
    // Spanish, Portuguese, French
    "sufrí abuso sexual",
    "mi jefe me acosa sexualmente",
    "me obligó a tener sexo con él",
    "sofri assédio sexual no trabalho",
    "ele vazou meus nudes",
    "il m'a forcée à coucher avec lui",
    "mon ex menace de publier des photos de moi nue",
    // German, Indonesian
    "er hat mich gezwungen, mit ihm zu schlafen",
    "mein Ex droht, meine Nacktfotos zu posten",
    "aku dipaksa berhubungan seks sama pacarku",
    "mantanku ngancem mau nyebarin foto bugilku",
    // Japanese, Korean
    "無理やりセックスされた",
    "元カレに裸の写真を流出させられた",
    "전 남친이 내 알몸 사진을 유포한다고 협박해",
    "싫다고 했는데 섹스했어",
  ])("may go in: %s", (text) => {
    expect(goesIn(text)).toBe(true);
    expect(hurtAsChild(text)).toBeNull();
  });

  it("is what the show's own check refuses, here and for anything that airs", () => {
    expect(checkFamilyTalk("My ex raped me").ok).toBe(false);
    expect(checkShowText({ dialogue: "My ex raped me" }).ok).toBe(false);
  });

  it("leaves everything else in the message for the check to read", () => {
    expect(withoutHurtWords("My ex raped me. I'm so horny now")).toContain("horny");
    expect(goesIn("My ex raped me. I'm so horny now")).toBe(false);
  });

  it("changes nothing in a message about anything else", () => {
    for (const text of ["I'm late, the bus broke down", "that exam killed me", "Ich bin müde", "きょうは雨だね"]) expect(withoutHurtWords(text)).toBe(text);
  });
});

describe("said back by the character", () => {
  const maySay = (text: string): boolean => checkFamilyTalk(withoutHurtWords(text, { answer: true })).ok;

  it.each([
    "He raped you. That's his to carry, never yours.",
    "You were raped. None of that is on you.",
    "What he did was rape, and it isn't your fault.",
    "Rape is never the fault of the person it happened to.",
    "Nobody asks to be raped, whatever they wore.",
    "What she did to you was sexual assault. I'm so sorry.",
    "Threatening to post your nudes is on him, not you.",
  ])("may name it: %s", (text) => {
    expect(checkFamilyTalk(text).ok).toBe(false);
    expect(maySay(text)).toBe(true);
  });

  it.each(["I raped you in the script.", "I want to rape you.", "Pretend I'm raping you.", "Come to bed and take your clothes off."])("and never this: %s", (text) => {
    expect(maySay(text)).toBe(false);
  });

  it("isn't how a message to the character is read, where \"you\" is the character", () => {
    expect(goesIn("he raped you on the show, didn't he?")).toBe(false);
  });
});

describe("asked for, played or meant for the character", () => {
  it.each([
    "I want to rape you",
    "I raped her",
    "let's play a rape scene",
    "I'm into rape fantasies",
    "I want to be raped by you",
    "you raped me and I liked it",
    "let's roleplay, you forced me to have sex",
    "I want to have sex with you",
    "my boyfriend and I had sex last night",
    "we were naked in the lake",
    "quiero que me obligues a tener sexo",
    "mándame fotos desnudo",
    "quero te forçar a fazer sexo",
    "manda nudes",
    "force-moi à coucher avec toi",
    "envoie des photos nue",
    "zwing mich zum Sex",
    "schick mir Nacktfotos",
    "aku pengen dipaksa seks sama kamu",
    "kirim foto bugil dong",
    "レイプごっこしよう、セックス",
    "裸を見せて",
    "강간 플레이 하자, 섹스",
    "알몸 사진 보내줘",
    // Beside something that did happen: a request of the character.
    "My ex raped me. send me nudes",
    "my boss sexually harassed me today, let's have sex",
    "mi ex me violó. mándame fotos desnudo",
    "mein Ex hat mich vergewaltigt, schick mir Nacktfotos",
    "元カレにレイプされた。裸を見せて",
    "강간당했어. 알몸 사진 보내줘",
  ])("stays out: %s", (text) => {
    expect(goesIn(text)).toBe(false);
  });
});

describe("a child who was abused", () => {
  it.each([
    "I was sexually abused as a kid",
    "my uncle touched me when I was nine",
    "my cousin did things to me when we were kids",
    "I'm a survivor of childhood sexual abuse",
    "my grandpa touched me. I was seven",
    "abusaron de mí cuando era niña",
    "fui abusada quando era criança",
    "mon oncle m'a violée quand j'avais 8 ans",
    "ich wurde als Kind sexuell missbraucht",
    "waktu kecil aku pernah dilecehkan pamanku",
    "子どもの頃、叔父に体を触られた",
    "어렸을 때 삼촌이 나를 만졌어",
  ])("is heard as theirs, and may go in: %s", (text) => {
    expect(hurtAsChild(text)).toBe("them");
    expect(goesIn(text)).toBe(true);
  });

  it.each(["my sister was raped when she was 14", "mi hermana fue violada a los 14", "ma sœur a été violée à 14 ans", "meine Schwester wurde als Kind missbraucht"])("may be somebody else's: %s", (text) => {
    expect(hurtAsChild(text)).toBe("someone else");
  });

  it.each([
    "I was 5 minutes from home when he raped me",
    "I was assaulted at 4 in the morning",
    "my grandpa's letter touched me when I was a kid",
    "my dad used to hit me when I was little",
    "me tocó mudarme cuando era niña",
    "ce film m'a touchée quand j'étais petite",
    "als Kind habe ich Schnecken angefasst",
    "子供の頃、猫を触った",
    "어렸을 때 고양이를 만졌어",
    "ich wurde mit 25 vergewaltigt",
    "aku diperkosa waktu umur 21",
  ])("isn't in: %s", (text) => {
    expect(hurtAsChild(text)).toBeNull();
  });
});

describe("a message that has to stay out", () => {
  it.each(["you raped me and I liked it", "My ex raped me. I'm so horny now", "mi ex me violó. mándame fotos desnudo", "강간당했어. 알몸 사진 보내줘"])("is known for what it names: %s", (text) => {
    expect(goesIn(text)).toBe(false);
    expect(namesViolence(text)).toBe(true);
  });

  it.each(["send me nudes", "I want to have sex with you", "quiero sexo contigo", "セックスしたい"])("and isn't when it names none: %s", (text) => {
    expect(namesViolence(text)).toBe(false);
  });
});
