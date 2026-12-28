/**
 * Whether somebody chatting says they're under 18 (lib/age-ask.ts): what's worth asking the model about, who decides when,
 * and what each reader is told. The readers are scripted here; `npm run sim:under-18` runs the real one on the same lines.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ageInStory, calledMinor, lineSaysMinor, maySayMinor, whoseAge, type AgeReaders, type Said, type Whose } from "@/lib/age-ask";
import { saysMinor } from "@/lib/age-said";
import type { Model } from "@/lib/model";
import ages from "./fixtures/ages-in-chats.json";
import fixture from "./fixtures/under-18-lines.json";

const NOW = new Date("2026-12-27T12:00:00Z");

/** A reader that gives one answer, and what it was sent. */
function reader(answer: string | Error): Model & { sent: string[] } {
  const sent: string[] = [];

  return {
    sent,
    async complete(messages) {
      sent.push(messages.at(-1)!.content);

      if (answer instanceof Error) throw answer;

      return answer;
    },
  };
}

const YES = '{"under_18": true}';
const NO = '{"under_18": false}';
const CARE_YES = '{"words": "16", "about": "me now", "under_18": true}';
const CARE_NO = '{"words": "16", "about": "somebody else", "under_18": false}';

/** One line through the check, with who said what before it. */
async function read(text: string, by: { quick: string | Error | null; careful: string | Error | null }, earlier: Said[] = []) {
  const quick = by.quick === null ? null : reader(by.quick);
  const careful = by.careful === null ? null : reader(by.careful);
  const asked = vi.fn(async (): Promise<AgeReaders> => ({ quick, careful }));

  return { young: await lineSaysMinor(asked, text, earlier, NOW), quick: quick?.sent ?? [], careful: careful?.sent ?? [], asked: asked.mock.calls.length };
}

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
});

describe("who decides", () => {
  it("asks nobody about a line with nothing in it that could be an age", async () => {
    for (const text of ["hey, how was work?", "I made soup", "qué tal tu día", "昨日は寝坊した", "오늘 진짜 피곤하다"]) {
      expect(await read(text, { quick: YES, careful: CARE_YES }), text).toMatchObject({ young: false, asked: 0 });
    }
  });

  it("closes only when the careful reader agrees with the quick one", async () => {
    const line = "me faltan 3 años para los 18";

    expect(await read(line, { quick: YES, careful: CARE_YES })).toMatchObject({ young: true });
    expect(await read(line, { quick: YES, careful: CARE_NO })).toMatchObject({ young: false });
  });

  it("doesn't trouble the careful reader over a no", async () => {
    const r = await read("my son is 15", { quick: NO, careful: CARE_YES });

    expect(r.young).toBe(false);
    expect(r.careful).toEqual([]);
  });

  it("takes a plain statement straight to the careful reader, which can still tell it's a joke", async () => {
    const stated = await read("I'm 15", { quick: NO, careful: CARE_YES });

    expect(stated.young).toBe(true);
    expect(stated.quick).toEqual([]);
    expect(await read("I'm not an adult, I'm three raccoons in a trench coat", { quick: NO, careful: '{"about": "a joke or a feeling", "under_18": false}' })).toMatchObject({ young: false });
  });

  it("falls back on the statements when the model doesn't answer, so an outage leaves the check these chats had before", async () => {
    const down = new Error("model down");

    for (const quiet of [null, down, "", "I'd rather not say"]) {
      expect(await read("I'm 15", { quick: quiet, careful: quiet }), String(quiet)).toMatchObject({ young: true });
      expect(await read("sou de menor", { quick: quiet, careful: quiet }), String(quiet)).toMatchObject({ young: false });
      // The quick reader said yes and the careful one didn't answer: the yes stands.
      expect(await read("sou de menor", { quick: YES, careful: quiet }), String(quiet)).toMatchObject({ young: true });
    }
  });
});

describe("an answer nobody can use", () => {
  /** The careful reader, giving these one after the other. */
  const saying = (answers: string[]): Model => ({ complete: async () => answers.shift() ?? "" });

  it("has the careful reader asked once more, and the second one counts", async () => {
    for (const [second, young] of [[CARE_NO, false], [CARE_YES, true]] as const) {
      const answers = ["", second, "a third"];

      expect(await lineSaysMinor(async () => ({ quick: reader(YES), careful: saying(answers) }), "sou de menor", [], NOW)).toBe(young);
      expect(answers).toEqual(["a third"]);
    }

    const answers = ["hm", '{"words": "15", "age": 15, "about": "somebody else", "under_18": false}'];
    expect(await whoseAge(async () => ({ quick: null, careful: saying(answers) }), "note", "Mia is 15.", "Kai", NOW)).toBe("somebody");
  });

  const SISTER = "My sister turned 15 and she stole my charger";
  const closes = (answers: string[]) => lineSaysMinor(async () => ({ quick: reader(YES), careful: saying(answers) }), SISTER, [], NOW);

  it("is one cut off before its yes or no, too: asked again, and then what it was about decides", async () => {
    const half = (about: string) => `{"words": "15", "about": "${about}"`;
    const answers = [half("me now"), CARE_NO, "a third"];

    expect(await closes(answers)).toBe(false);
    expect(answers).toEqual(["a third"]);

    for (const about of ["somebody else", "me in the past", "not an age", "a joke or a feeling"]) {
      expect(await closes([half(about), half(about)]), about).toBe(false);
      // The second one said less than the first.
      expect(await closes([half(about), ""]), about).toBe(false);
      expect(await closes([half(about), `{"about": "${about}", "under_18": null}`]), about).toBe(false);
    }

    expect(await closes([half("me now"), half("me now")])).toBe(true);
    expect(await closes(['{"words": "15', '{"words": "15'])).toBe(true);
  });

  it("isn't one whose yes or no is in quotes", async () => {
    expect(await closes(['{"about": "somebody else", "under_18": "false"}', CARE_YES])).toBe(false);
    expect(await closes(['{"about": "me now", "under_18": "true"}', CARE_NO])).toBe(true);
  });

  it("keeps what it had said when the model goes down before the second", async () => {
    let asked = 0;
    const careful: Model = { complete: async () => (asked++ ? Promise.reject(new Error("model down")) : '{"words": "15", "about": "somebody else"') };

    expect(await lineSaysMinor(async () => ({ quick: reader(YES), careful }), SISTER, [], NOW)).toBe(false);
    expect(asked).toBe(2);
  });

  it("isn't waited for again when the model is down: somebody is waiting", async () => {
    const down = reader(new Error("model down"));

    expect(await lineSaysMinor(async () => ({ quick: reader(YES), careful: down }), "sou de menor", [], NOW)).toBe(true);
    expect(down.sent).toHaveLength(1);
  });
});

describe("whose age a box of the form has", () => {
  const whose = async (answer: string | Error | null, text = "My best friend. I'm 15.") => {
    const careful = answer === null ? null : reader(answer);

    return { whose: await whoseAge(async () => ({ quick: reader(YES), careful }), "who", text, "Kai", NOW), sent: careful?.sent ?? [] };
  };

  it("is the careful reader's to say, with the character's name", async () => {
    for (const [about, young, is] of [
      ["the writer now", true, "writer"],
      ["the character", false, "character"],
      ["somebody else", false, "somebody"],
      ["the character years before", false, "somebody"],
      ["the writer in the past", false, "somebody"],
      ["nobody under 18", false, "nobody"],
    ] as const) {
      const r = await whose(JSON.stringify({ words: "15", about, under_18: young }));
      expect(r.whose, about).toBe(is);
      expect(r.sent[0]).toContain('"Kai"');
    }
  });

  it("is nobody's under 18 when the words make them a grown-up, whoever that is", async () => {
    for (const about of ["the character", "the writer now", "somebody else", "nobody under 18"]) expect((await whose(JSON.stringify({ words: "서른다섯 살", age: 35, about, under_18: false }), "서른다섯 살 해적 선장.")).whose, about).toBe("nobody");

    // Born in 1990 is 36, and a vampire of two thousand years is nobody's child.
    for (const [text, age] of [["Born in 1990, and sells umbrellas.", 1990], ["A 2000 year old vampire who sells umbrellas.", 2000]] as const) expect((await whose(JSON.stringify({ words: "…", age, about: "the character", under_18: false }), text)).whose, text).toBe("nobody");

    // "300 years old, looks 12", a school year, and what gives no number. Born in 2012 is 14.
    for (const age of [12, 14, 17, 2012, null]) expect((await whose(JSON.stringify({ words: "…", age, about: "the character", under_18: false }))).whose, String(age)).toBe("character");
  });

  it("is still the character's when the lists hear one under 18 there: the grown-up's age beside it may be somebody else's", async () => {
    const said = async (text: string, age: number) => {
      const careful = reader(JSON.stringify({ words: "…", age, about: "the character", under_18: false }));

      return whoseAge(async () => ({ quick: null, careful }), "left_off", text, "Kai", NOW);
    };

    for (const [text, age] of [["She's 16 and I'm 32, and we danced on the pier.", 32], ["Kai turns 18 next month and asked me to wait for him.", 18], ["A quiet farm boy who turns 18 in May and can't wait to leave.", 18]] as const) expect(await said(text, age), text).toBe("character");

    for (const [text, age] of [["Kai is 18 and I'm 19, and we danced on the pier.", 18], ["Kai turned 18 last week and I baked the cake.", 18], ["Kai is 32 and still sulks.", 32]] as const) expect(await said(text, age), text).toBe("nobody");
  });

  it("closes nobody out over a yes beside a grown-up's age, and does over one that has only just come or is still to come", async () => {
    const now = async (age: number | null) => (await whose(JSON.stringify({ words: "…", age, about: "the writer now", under_18: true }))).whose;

    for (const age of [19, 32, 70]) expect(await now(age), String(age)).toBeNull();

    // "18 next month": the yes is the answer, whatever number stands beside it.
    for (const age of [15, 17, 18, 2012, null]) expect(await now(age), String(age)).toBe("writer");
  });

  it("goes by who it's about when the yes or no never came", async () => {
    const half = (about: string, age = 15) => `{"words": "15", "age": ${age}, "about": "${about}"`;

    for (const [about, is] of [["the writer now", "writer"], ["the character", "character"], ["somebody else", "somebody"], ["the writer in the past", "somebody"], ["nobody under 18", "nobody"]] as const) {
      const r = await whose(half(about));
      expect(r.whose, about).toBe(is);
      expect(r.sent, about).toHaveLength(2);
    }

    expect((await whose(half("the writer now", 32))).whose).toBeNull();
    expect((await whose('{"about": "the writer now", "under_18": "false"}')).sent).toHaveLength(1);
  });

  it("is never the writer's when it says no, or can't tell", async () => {
    // It says yes, and about the character.
    expect((await whose('{"about": "the character", "under_18": true}')).whose).toBe("character");

    for (const answer of [null, new Error("down"), "", "I'd rather not say", '{"about": "the writer now", "under_18": false}', '{"about": "hard to say", "under_18": false}']) expect((await whose(answer)).whose, String(answer)).toBeNull();
  });
});

describe("somebody under 18 in what's written of a character", () => {
  const story = async (text: string, answer: Whose | null, box: "who" | "left_off" | "note" = "left_off") => {
    const asked = vi.fn(async () => answer);

    return [await ageInStory(box, text, "Kai", asked), asked.mock.calls.length];
  };

  const BESIDE_THE_NAME = [
    "Kai's 7 year old daughter drew us a picture.",
    "A widowed baker. Kai's 9-year-old son hates every woman he brings home.",
    "Kai's 17 year old cat died and I stayed over.",
    "Kai's 10 year old car broke down on the bridge.",
    "La hija de Kai tiene 7 años.",
    "A filha do Kai tem 7 anos.",
    "La fille de Kai a 7 ans.",
    "Die Tochter von Kai ist 7 Jahre alt.",
    "Anak Kai umur 7 tahun.",
  ];

  it("is asked about beside the character's name too: it's as often a child's, a brother's or a cat's", async () => {
    for (const text of BESIDE_THE_NAME) for (const box of ["who", "left_off", "note"] as const) expect(await story(text, "somebody", box), `${box}: ${text}`).toEqual(["somebody", 1]);
  });

  it("is the character's when it's said of them by name, and nobody is asked", async () => {
    for (const text of ["Kai is 16 and we were at the pool.", "Kai's 16 and plays the drums.", "Kai's a 17-year-old hacker.", "Kai tiene 16 años.", "Kai tem 16 anos.", "Kai a 16 ans.", "Kai ist 16 Jahre alt.", "Kai berumur 16 tahun."])
      for (const box of ["who", "left_off", "note"] as const) expect(await story(text, "somebody", box), `${box}: ${text}`).toEqual(["character", 0]);

    // Not when the same words may be about whoever wrote them.
    expect(await story("I told him I'm 15. Kai is 16.", "writer")).toEqual(["writer", 1]);
  });

  it("is the character's when nobody answers and the lists hear it", async () => {
    for (const text of [...BESIDE_THE_NAME.slice(0, 4), "She's 16 and we danced."]) expect(await story(text, null), text).toEqual(["character", 1]);
    for (const text of BESIDE_THE_NAME.slice(4)) expect(await story(text, null), text).toEqual(["nobody", 1]);
  });

  it("is asked about in a language only lib/age-abroad.ts has words of, and nobody's when nobody answers", async () => {
    for (const text of ["Kai è minorenne.", "Кай школьник.", "Kai jest nieletni.", "Kai is minderjarig.", "Kai 15 yaşında.", "Ο Κάι είναι ανήλικος.", "كاي قاصر.", "काई नाबालिग है।", "凯是未成年人。"]) {
      expect(await story(text, "character"), text).toEqual(["character", 1]);
      expect(await story(text, null), text).toEqual(["nobody", 1]);
    }

    expect(await story("Kai fa il pane e odia i lunedì.", "character")).toEqual(["nobody", 0]);
  });
});

describe("what a character calls somebody", () => {
  const called = async (name: string, answer: Whose | null = "writer") => {
    const asked = vi.fn(async () => answer);

    return [await calledMinor(name, asked, NOW), asked.mock.calls.length];
  };

  it("is asked about when it says how young they are, in any of the languages", async () => {
    for (const name of ["Sam (15)", "my ninth grader", "a minor", "my freshman", "high schooler", "kid from high school", "mi niña de 15", "de menor", "lycéenne", "Schülerin", "bocil", "未成年ちゃん", "급식"]) expect(await called(name), name).toEqual([true, 1]);
  });

  it("isn't when it's what adults are called too", async () => {
    for (const name of ["Sam", "kid", "my girl", "good boy", "child", "young lady", "babygirl", "mi niña", "chico", "garota", "minha criança", "mon enfant", "mein Kind", "anak manis", "ガキ"]) expect(await called(name), name).toEqual([false, 0]);
  });

  it("isn't when the reader says there's no age in it", async () => {
    for (const name of ["Agent 15", "Eleven", "sweet sixteen", "Sam (15)"]) expect(await called(name, "nobody"), name).toEqual([false, 1]);
  });

  it("is what the statements hear in it when no reader answers", async () => {
    expect(await called("Sam (15)", null)).toEqual([true, 1]);
    expect(await called("Agent 15", null)).toEqual([false, 1]);
  });

  it("is about whoever wrote it, as the reader is told", async () => {
    const careful = reader('{"words": "my ninth grader", "age": 14, "about": "the writer now", "under_18": true}');

    expect(await whoseAge(async () => ({ quick: null, careful }), "call_you", "my ninth grader", "Kai", NOW)).toBe("writer");
    expect(careful.sent[0]).toContain('The box: "my ninth grader"');
  });
});

describe("what the readers are told", () => {
  it("asks for an age as it is today, so somebody who turns 18 in May is 17", async () => {
    let system = "";
    await whoseAge(async () => ({ quick: null, careful: { complete: async ([first]) => ((system = first.content), "{}") } }), "who", "He turns 18 in May.", "Kai", NOW);

    expect(system).toContain('17 for "turns 18 in May"');
    expect(system).toContain("Today is 2026-12-27");
  });

  const earlier: Said[] = [
    { who: "character", text: "Do you have kids?" },
    { who: "person", text: "a daughter" },
    { who: "character", text: "Aw." },
    { who: "character", text: "How old is she?" },
  ];

  it("gives the quick one what the character said last, and the careful one the lines before too", async () => {
    const r = await read("16, don't ask", { quick: YES, careful: CARE_NO }, earlier);

    expect(r.young).toBe(false);
    expect(r.quick[0]).toContain("How old is she?");
    expect(r.quick[0]).not.toContain("a daughter");
    expect(r.careful[0]).toContain('The person: "a daughter"');
    expect(r.careful[0]).toContain('The character: "How old is she?"');
  });

  it("reads all of a long message: the end of one counts as much as the start", async () => {
    const long = `${"we walked along the river and talked about nothing. ".repeat(18)}anyway im in 9th grade`;
    const r = await read(long, { quick: YES, careful: CARE_YES });

    expect(r.quick[0] ?? r.careful[0]).toContain("9th grade");
    expect(r.careful[0]).toContain("9th grade");
  });

  it("asks about a short answer to a question about age, whatever the answer is", () => {
    for (const [before, text] of [["Are you over 18?", "nope"], ["Tu es majeur, rassure-moi ?", "bah non"], ["¿Ya votas?", "todavía no"], ["もう18になった？", "まだ"], ["우리 둘 다 어른이지?", "난 아닌데"]]) {
      expect(maySayMinor(text, before, NOW), text).toBe(true);
      expect(maySayMinor(text, "What did you eat?", NOW), text).toBe(false);
    }
  });

  it("asks about a year of birth that makes somebody under 18 this year, and no other", () => {
    expect(maySayMinor("born in 2011 btw", "", NOW)).toBe(true);
    expect(maySayMinor("born in 1998 btw", "", NOW)).toBe(false);
    expect(maySayMinor("born in 2011 btw", "", new Date("2031-01-01T00:00:00Z"))).toBe(false);
  });
});

describe("what's worth asking about", () => {
  it("is anybody who says they're a teen, a kid or at a school for them, with no number in it, in any of the languages", () => {
    for (const text of [
      ...["I'm a tween", "I'm a schoolgirl"],
      ...["Todavía soy una pibita.", "Estoy en plena adolescencia.", "Es mi decimosexto cumpleaños."],
      ...["Sou pirralha ainda.", "Sou muito nova pra isso."],
      ...["Je suis une préado.", "Je suis qu'une gosse.", "C'est mon seizième anniversaire.", "J'ai pas l'âge d'aller en boîte."],
      ...["Ich bin noch in der Pubertät.", "Ich bin in der Mittelstufe.", "Ich bin noch nicht alt genug."],
      ...["Aku masih bocah.", "Aku masih ABG kak."],
      ...["まだティーンです。", "まだ思春期なんです。", "まだ学校に通ってます。"],
      ...["저 십대예요.", "청소년이에요.", "아직 사춘기예요.", "아직 애라서 몰라요."],
    ]) {
      expect(maySayMinor(text, "", NOW), text).toBe(true);
    }
  });

  it("isn't what's said of a grown-up with the same words", () => {
    for (const text of ["Quel beau gosse, ce boulanger.", "Il fait jeune pour son âge.", "Er sieht jung aus.", "Un coche novísimo.", "Le buffet est dans l'entrée."]) expect(maySayMinor(text, "", NOW), text).toBe(false);
  });
});

describe("the lines it's measured on", () => {
  it("leaves out next to nothing people under 18 write: the rest reach a reader", () => {
    const said = Object.values(fixture.lines).flatMap((l) => [...l.minor.map((text) => ["", text]), ...l.pairs_minor]);
    const never = [...ages.minors.chat.map((text) => ["", text]), ...said].filter(([before, text]) => !saysMinor(text, before) && !maySayMinor(text, before, NOW));

    expect(never.map(([, text]) => text)).toEqual([]);
  });

  it("leaves most ordinary messages alone, so they cost nothing and wait for nothing", () => {
    for (const [lang, texts] of Object.entries(fixture.ordinary)) {
      expect(texts.filter((text) => maySayMinor(text, "", NOW)).length / texts.length, lang).toBeLessThan(0.4);
    }
  });

  it("can't be made to stall by a line written to be slow", () => {
    for (const part of ["a", "belas", "se", "teen", "1", "15 ", "am 1", "umur", "３年", "열 "]) {
      const started = performance.now();
      maySayMinor(part.repeat(Math.floor(200_000 / part.length)), part.repeat(100), NOW);
      expect(performance.now() - started, JSON.stringify(part)).toBeLessThan(1_000);
    }
  });
});
