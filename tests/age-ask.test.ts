/**
 * Whether somebody chatting says they're under 18 (lib/age-ask.ts): what's worth asking the model about, who decides when,
 * and what each reader is told. The readers are scripted here; `npm run sim:under-18` runs the real one on the same lines.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { calledMinor, lineSaysMinor, maySayMinor, whoseAge, type AgeReaders, type Said, type Whose } from "@/lib/age-ask";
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

  it("isn't waited for again when the model is down: somebody is waiting", async () => {
    const down = reader(new Error("model down"));

    expect(await lineSaysMinor(async () => ({ quick: reader(YES), careful: down }), "sou de menor", [], NOW)).toBe(true);
    expect(down.sent).toHaveLength(1);
  });
});

describe("whose age a box of the form has", () => {
  const whose = async (answer: string | Error | null) => {
    const careful = answer === null ? null : reader(answer);

    return { whose: await whoseAge(async () => ({ quick: reader(YES), careful }), "who", "My best friend. I'm 15.", "Kai", NOW), sent: careful?.sent ?? [] };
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
    for (const about of ["the character", "the writer now", "somebody else", "nobody under 18"]) expect((await whose(JSON.stringify({ words: "서른다섯 살", age: 35, about, under_18: false }))).whose, about).toBe("nobody");

    // "300 years old, looks 12", a school year, and what gives no number.
    for (const age of [12, 14, 17, null]) expect((await whose(JSON.stringify({ words: "…", age, about: "the character", under_18: false }))).whose, String(age)).toBe("character");

    // They turn 18 next month: the yes is the answer, whatever number stands beside it.
    expect((await whose('{"words": "18 next month", "age": 18, "about": "the writer now", "under_18": true}')).whose).toBe("writer");
  });

  it("is never the writer's on half an answer", async () => {
    // It says yes, and about the character.
    expect((await whose('{"about": "the character", "under_18": true}')).whose).toBe("character");

    for (const answer of [null, new Error("down"), "", "I'd rather not say", '{"about": "the writer now", "under_18": false}', '{"about": "hard to say", "under_18": false}']) expect((await whose(answer)).whose, String(answer)).toBeNull();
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
