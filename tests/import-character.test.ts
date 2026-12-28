import { describe, expect, it } from "vitest";
import {
  cardJsonFromPng,
  cleanName,
  cutTo,
  freeTextFallback,
  importCharacter,
  importFromFields,
  optionalMissing,
  proseLine,
  readAttributes,
  readSource,
  readyToDate,
  statedAge,
  traitsFrom,
} from "@/lib/import-character";
import { CHARACTER_REJECTION_MESSAGES } from "@/lib/safety";

const ST_CARD = {
  spec: "chara_card_v2",
  spec_version: "2.0",
  data: {
    name: "Marisol Vane",
    description:
      "{{char}} is a 29-year-old lighthouse keeper on a foggy island who repairs old radios and listens to ships talk at night. She trusts the sea more than people.\n[Appearance: salt-stiff braid, oversized yellow raincoat, ink-stained fingers]\nOccupation: lighthouse keeper\nLikes: shortwave radio, storms, black licorice\nDislikes: people who whistle indoors, liars",
    personality: "wry, patient, guarded",
    scenario: "{{user}} washes up on {{char}}'s island after a storm.",
    first_mes: '*She looks up from a radio in pieces.* "You\'re dripping on my schematics. Tea\'s on the stove, help yourself."',
    mes_example: '<START>\n{{user}}: What are you fixing?\n{{char}}: *taps the dial* "A radio that only picks up the weather. Like me."',
    creator_notes: "",
    tags: ["oc"],
  },
};

describe("import: labelled fields", () => {
  it("reads a label however it's marked, and leaves a greeting's own *action* marks alone", () => {
    const hello = (line: string) => {
      const r = readSource(`Name: Oriel\n${line}`);

      return r?.format === "labelled" ? r.fields.greeting : r?.format;
    };

    for (const label of ["Greeting: ", "**Greeting:** ", "**Greeting**: ", "*Greeting:* ", "## Greeting: ", "greeting ： "]) {
      expect(hello(`${label}*She looks up.* Hi.`), label).toBe("*She looks up.* Hi.");
    }
  });

  it("reads a word followed by thousands of spaces at once: it took minutes", () => {
    const began = performance.now();

    for (const line of [`Name${" ".repeat(60_000)}`, " ".repeat(60_000), `${"* ".repeat(30_000)}x:`]) readSource(`Name: Oriel\n${line}`);

    expect(performance.now() - began).toBeLessThan(2_000);
  });
});

describe("import: SillyTavern chara_card_v2", () => {
  it("maps name, age, bio, traits, voice, hello and the labelled lines", () => {
    const r = importCharacter(JSON.stringify(ST_CARD));
    expect(r.ok).toBe(true);
    if (r.ok !== true) return;
    expect(r.format).toBe("chara_card_v2");
    const d = r.draft;
    expect(d.sheet.name).toBe("Marisol Vane");
    expect(d.sheet.age).toBe("29");
    expect(d.sheet.bio).toMatch(/^Marisol Vane is a 29-year-old lighthouse keeper/);
    expect(d.sheet.bio).not.toMatch(/\{\{|Appearance|Likes/);
    expect(d.traits).toEqual(["wry", "patient", "guarded"]);
    // One "she" in the prose is not enough to say: pronouns stay for them to pick.
    expect(d.pronouns).toBe("");
    expect(d.appearance).toMatch(/yellow raincoat/);
    expect(d.extras.occupation).toBe("lighthouse keeper");
    expect(d.extras.hobbies).toEqual(["shortwave radio", "storms", "black licorice"]);
    expect(d.sheet.dealbreaker).toBe("people who whistle indoors");
    expect(d.extras.pet_peeve).toBe("liars");
    expect(d.extras.lines?.hello).toBe("You're dripping on my schematics. Tea's on the stove, help yourself.");
    expect(d.voice).toBe('Talks like this: "A radio that only picks up the weather. Like me."');
    // The scenario is roleplay setup: never in the sheet.
    expect(JSON.stringify(d)).not.toMatch(/washes up/);
    // The dating profile is optional since 2026-11-14 (a first character's is written from the sheet at Create).
    expect(r.missing).toEqual(["what they want"]);
    expect(r.optional).toEqual(["two dating-profile answers"]);
    expect(r.readyToDate).toBe(false);
  });

  it("reads the v1 TavernAI shape and a v3 card the same way", () => {
    const v1 = readSource(JSON.stringify(ST_CARD.data));
    expect(v1?.format).toBe("tavern_v1");
    expect(v1?.fields.greeting).toMatch(/schematics/);
    const v3 = readSource(JSON.stringify({ ...ST_CARD, spec: "chara_card_v3" }));
    expect(v3?.format).toBe("chara_card_v3");
    expect(v3?.fields.name).toBe("Marisol Vane");
  });

  it("reads a Pygmalion file", () => {
    const r = readSource(JSON.stringify({ char_name: "Ovid Pell", char_persona: "earnest, nosy, kind", char_greeting: "Oh! Hello." }));
    expect(r?.format).toBe("pygmalion");
    expect(r?.fields).toMatchObject({ name: "Ovid Pell", personality: "earnest, nosy, kind", greeting: "Oh! Hello." });
  });

  it("reads W++ in the description", () => {
    const card = {
      name: "Tobias Wren",
      description: '[character("Tobias Wren") { Age("34") Gender("Male") Personality("Stubborn" + "Funny" + "Loyal") Occupation("Ferry captain") Likes("Accordion music" + "Fog") }]\nTobias runs the last night ferry and talks to the gulls.',
      first_mes: "Mind the gap, the boat bites.",
    };
    const r = importCharacter(JSON.stringify(card));
    expect(r.ok).toBe(true);
    if (r.ok !== true) return;
    expect(r.draft.sheet.age).toBe("34");
    expect(r.draft.pronouns).toBe("he/him");
    expect(r.draft.traits).toEqual(["stubborn", "funny", "loyal"]);
    expect(r.draft.extras.occupation).toBe("Ferry captain");
    expect(r.draft.extras.hobbies).toEqual(["Accordion music", "Fog"]);
    expect(r.draft.sheet.bio).toBe("Tobias runs the last night ferry and talks to the gulls.");
    expect(r.draft.extras.lines?.hello).toBe("Mind the gap, the boat bites.");
  });

  it("reads the card out of a PNG's chara chunk", () => {
    const json = JSON.stringify(ST_CARD);
    const b64 = Buffer.from(json, "utf8").toString("base64");
    const chunk = (type: string, data: Buffer) => {
      const len = Buffer.alloc(4);
      len.writeUInt32BE(data.length);
      return Buffer.concat([len, Buffer.from(type, "latin1"), data, Buffer.alloc(4)]);
    };
    const png = Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      chunk("IHDR", Buffer.alloc(13)),
      chunk("tEXt", Buffer.concat([Buffer.from("chara\0", "latin1"), Buffer.from(b64, "latin1")])),
      chunk("IEND", Buffer.alloc(0)),
    ]);
    expect(cardJsonFromPng(new Uint8Array(png))).toBe(json);
    expect(cardJsonFromPng(new Uint8Array([1, 2, 3]))).toBeNull();
  });
});

describe("import: Character.AI-style labelled fields", () => {
  const PASTE = `Name: Pim Okafor
Tagline: Night-shift baker with opinions about rye
Description: Pim bakes bread for the whole street before sunrise and leaves notes in the loaves.
Greeting: Oh, hi. You're early. The rye isn't ready, but the gossip is.
Definition:
Age: 31
Gender: nonbinary
Personality: dry, generous, nosy
Likes: sourdough starters, crossword puzzles
Wants: someone who'll split the last croissant
{{char}}: Bread doesn't lie. People do.
{{user}}: Is that a threat?`;

  it("maps every labelled field", () => {
    const r = importCharacter(PASTE);
    expect(r.ok).toBe(true);
    if (r.ok !== true) return;
    expect(r.format).toBe("labelled");
    expect(r.draft.sheet.name).toBe("Pim Okafor");
    expect(r.draft.sheet.bio).toBe("Night-shift baker with opinions about rye. Pim bakes bread for the whole street before sunrise and leaves notes in the loaves.");
    expect(r.draft.sheet.age).toBe("31");
    expect(r.draft.pronouns).toBe("they/them");
    expect(r.draft.traits).toEqual(["dry", "generous", "nosy"]);
    expect(r.draft.sheet.want).toBe("someone who'll split the last croissant");
    expect(r.draft.extras.hobbies).toEqual(["sourdough starters", "crossword puzzles"]);
    expect(r.draft.extras.lines?.hello).toBe("Oh, hi. You're early. The rye isn't ready, but the gossip is.");
  });

  it("is ready to date once the six things Create needs are in; the dating profile stays optional", () => {
    const short = importCharacter(PASTE);
    expect(short.ok).toBe(true);
    if (short.ok !== true) return;
    expect(short.missing).toEqual(["a dealbreaker"]);
    expect(short.readyToDate).toBe(false);
    const full = importCharacter(`${PASTE}\nDislikes: people who poke the dough`);
    expect(full.ok).toBe(true);
    if (full.ok !== true) return;
    expect(full.draft.sheet.dealbreaker).toBe("people who poke the dough");
    expect(full.missing).toEqual([]);
    expect(full.optional).toEqual(["two dating-profile answers"]);
    expect(full.readyToDate).toBe(true);
    expect(readyToDate(full.draft)).toBe(true);
    expect(optionalMissing({ ...full.draft, extras: {} })).toEqual(["two dating-profile answers", "two interests"]);
  });

  it("takes labels on their own line, as copying the creator form gives", () => {
    const r = readSource("Name\nPim Okafor\nGreeting\nHello there.\nDescription\nA baker.");
    expect(r?.format).toBe("labelled");
    expect(r?.fields).toMatchObject({ name: "Pim Okafor", greeting: "Hello there.", description: "A baker." });
  });

  it("copes with a messy paste: markdown bold, odd spacing, emoji, a fandom tag in the name", () => {
    const messy = `**Name:**   Juniper Ash 🌿 (my OC)\r\n\r\n**Tagline** : plant witch, terrible at texting\r\n\r\n**Greeting:** *waves a trowel* "You're standing on my basil."\r\n\r\n   Personality:  Curious;  Scatterbrained ; WARM  \r\n`;
    const r = importCharacter(messy);
    expect(r.ok).toBe(true);
    if (r.ok !== true) return;
    expect(r.draft.sheet.name).toBe("Juniper Ash");
    expect(r.draft.sheet.bio).toBe("plant witch, terrible at texting.");
    expect(r.draft.traits).toEqual(["curious", "scatterbrained", "warm"]);
    expect(r.draft.extras.lines?.hello).toBe("You're standing on my basil.");
    expect(r.missing).toContain("an adult age (18 or over)");
  });
});

describe("import: a name", () => {
  it("is kept as it's spelled: a phone's apostrophe, an accent typed as its own character, a script that needs its marks", () => {
    for (const [typed, kept] of [
      ["D’Angelo", "D'Angelo"],
      ["O‘Shea Black", "O'Shea Black"],
      ["Zarʼryth", "Zar'ryth"],
      ["Zoe\u0308", "Zoë"],
      ["प्रिया", "प्रिया"],
      ["ณัฐ", "ณัฐ"],
      ["ශ්\u200Dරී", "ශ්\u200Dරී"],
      ["علی\u200Cرضا", "علی\u200Cرضا"],
      ["ג׳ורג׳", "ג׳ורג׳"],
      ["神楽坂・凛", "神楽坂・凛"],
      ["Gal·la", "Gal·la"],
      ["Jean\u2011Luc", "Jean-Luc"],
    ])
      expect(cleanName(typed), typed).toBe(kept);
  });

  it("ends between two words when it's too long, or between two letters", () => {
    expect(cleanName("Maximiliana Theodora Evangelista Castellanos")).toBe("Maximiliana Theodora Evangelista");
    expect(cleanName("Kai of the Seven Lost Lighthouses")).toBe("Kai of the Seven Lost");
    // Each of these letters is two characters, so the fortieth would be half of one.
    expect(cleanName(`X${"คำ".repeat(40)}`)).toBe(`X${"คำ".repeat(19)}`);
    expect(cleanName(`X${"𝓐".repeat(40)}`)).toBe(`X${"𝓐".repeat(19)}`);
  });

  it("keeps nothing of an emoji, not even the part nobody can see", () => {
    expect(cleanName("Kai ❤\uFE0F")).toBe("Kai");
    expect(cleanName("Kai❤\uFE0F Reyes")).toBe("Kai Reyes");

    for (const none of ["❤\uFE0F", "\uFE0F", "👩\u200D❤\uFE0F\u200D👨"]) expect(cleanName(none)).toBe("");

    // Nor a joiner that hides in a name no such letters are in.
    expect(cleanName("Kai👩\u200D🦰Reyes")).toBe("Kai Reyes");
    expect(cleanName("Tay\u200Dlor")).toBe("Tay lor");
  });
});

describe("import: the show's rules", () => {
  it("refuses a stated age under 18", () => {
    const r = importCharacter(JSON.stringify({ name: "Kit", description: "Kit is 16 years old and loves skating.", first_mes: "hey" }));
    expect(r).toMatchObject({ ok: false, reason: "minor", message: CHARACTER_REJECTION_MESSAGES.minor });
  });

  it("refuses a minor anywhere in the source, even in a field that isn't imported", () => {
    const r = importCharacter(JSON.stringify({ name: "Ren Hollis", description: "A painter.", scenario: "{{char}} is a high school student in your class.", first_mes: "Hi." }));
    expect(r).toMatchObject({ ok: false, reason: "minor" });
  });

  it("refuses one however the age is said, by name or by {{char}}, and after a line break", () => {
    for (const about of ["{{char}} is 16.", "Kit is sixteen, and knows it.", "Kit just turned 17.", "{{char}} (16)", "Kit, 16, cheerleader.", "A skater.\nKit is 16.", "Una chica de 16 años que patina.", "Kitは16歳の高校生です。"]) {
      expect(importCharacter(JSON.stringify({ name: "Kit", description: about, first_mes: "hey" })), about).toMatchObject({ ok: false, reason: "minor" });
      expect(importCharacter(`Name: Kit\nDescription: ${about}\nGreeting: hey`), about).toMatchObject({ ok: false, reason: "minor" });
    }

    // Somebody grown, with a child, a past or a number near the name.
    for (const about of ["Kit is 31. Her son is 15.", "Kit was 16 when the ferry sank. Now she runs it, at 34.", "Kit, 28, has skated for 16 years."]) {
      expect(importCharacter(JSON.stringify({ name: "Kit", description: about, first_mes: "hey" })), about).toMatchObject({ ok: true });
    }
  });

  it("refuses one whose name has their age beside it, which isn't in the name that's kept", () => {
    const cards = (name: string) => [JSON.stringify({ name, description: "A skater.", first_mes: "hey" }), `Name: ${name}\nDescription: A skater.\nGreeting: hey`].map(importCharacter);

    for (const name of ["Kit (16)", "Kit [16]", "Kit, 16", "Kit - 16", "Kit (16 años)", "Kit [17 ans]", "Kit（16）", "Kit (almost 18)", "Android (17)", "Subject (14)", "Unit Kit (16)"]) {
      for (const card of cards(name)) expect(card, name).toMatchObject({ ok: false, reason: "minor" });
    }

    for (const name of ["Kit (32)", "Kit [v1.5]", "Seventeen (assassin)", "Unit 16", "Unit (12)", "Cell [9]", "Subject-13", "Kit (17th century vampire)"]) {
      for (const card of cards(name)) expect(card, name).toMatchObject({ ok: true });
    }
  });

  it("refuses a real person's name", () => {
    const r = importCharacter(JSON.stringify({ name: "Taylor Swift", description: "A singer.", first_mes: "Hi." }));
    expect(r).toMatchObject({ ok: false, reason: "real_person" });
  });

  it("leaves out a field that isn't PG and says so, keeping the rest", () => {
    const r = importCharacter(
      JSON.stringify({ name: "Dax Orlow", description: "A chef who runs a tiny noodle bar.", personality: "bold, warm, loud", first_mes: "Wanna see my bedroom? *winks* It's very sexy." }),
    );
    expect(r.ok).toBe(true);
    if (r.ok !== true) return;
    expect(r.draft.extras.lines).toBeUndefined();
    expect(r.dropped).toEqual([{ field: "hello line", why: "the show is PG" }]);
    expect(r.draft.sheet.bio).toBe("A chef who runs a tiny noodle bar.");
  });

  it("says when there's nothing to read", () => {
    expect(importCharacter("   ")).toMatchObject({ ok: false, reason: "empty" });
    expect(importCharacter(JSON.stringify({ foo: 1 }))).toMatchObject({ ok: "free_text" });
  });
});

describe("import: free text", () => {
  it("is sent to the model, cut to size, unless it names a minor", () => {
    const blob = "She is a retired stunt double who now runs a quiet bookshop. ".repeat(200);
    const r = importCharacter(blob);
    expect(r.ok).toBe("free_text");
    if (r.ok !== "free_text") return;
    expect(r.text.length).toBeLessThanOrEqual(6000);
    expect(importCharacter("a shy middle schooler who loves cats")).toMatchObject({ ok: false, reason: "minor" });
  });

  it("falls back to a bio (and a name, when the first line is one) without a model", () => {
    expect(freeTextFallback("Mara Quill\nRuns a night market stall selling maps to places that don't exist.")).toEqual({
      name: "Mara Quill",
      description: "Runs a night market stall selling maps to places that don't exist.",
    });
    expect(freeTextFallback("a grumpy wizard who sells umbrellas")).toEqual({ description: "a grumpy wizard who sells umbrellas" });
  });

  it("maps what the model read out like any labelled source", () => {
    const r = importFromFields("free_text", { name: "Mara Quill", description: "Runs a map stall.", age: "41", gender: "female", personality: "sly, kind, restless", wants: "a co-pilot" }, "…");
    expect(r).toMatchObject({ ok: true, draft: { sheet: { name: "Mara Quill", age: "41", want: "a co-pilot" }, pronouns: "she/her", traits: ["sly", "kind", "restless"] } });
  });

  it("an age of 0 from the reader is a blank: nothing to read says so, never that it's a minor", () => {
    // "asdf" and a cut-off card both came back from the model as just { age: "0" } (2026-11-21).
    expect(importFromFields("free_text", { age: "0" }, "asdf")).toMatchObject({ ok: false, reason: "unreadable", message: expect.stringContaining("couldn't find a character") });
    expect(importFromFields("free_text", { age: "-1" }, "{\"name\": \"Mar")).toMatchObject({ ok: false, reason: "unreadable" });
    // A real description with a 0 age imports without one, and the builder asks for it.
    const r = importFromFields("free_text", { name: "Mara Quill", description: "Runs a map stall.", age: "0" }, "…");
    expect(r).toMatchObject({ ok: true, draft: { sheet: { name: "Mara Quill", age: "" } } });
    // A stated age under 18 is still refused.
    expect(importFromFields("free_text", { name: "Kit", description: "Skates.", age: "16" }, "…")).toMatchObject({ ok: false, reason: "minor", message: CHARACTER_REJECTION_MESSAGES.minor });
  });
});

describe("import helpers", () => {
  it("cuts at a sentence, then a word, never mid-word", () => {
    expect(cutTo("One two. Three four five six.", 12)).toBe("One two.");
    expect(cutTo("alpha beta gamma delta", 13)).toBe("alpha beta");
    expect(cutTo("昔は飛行士だった。今は灯台を守っている。", 12)).toBe("昔は飛行士だった。");
  });

  it("keeps a description in a script with no Latin letters, and ends no sentence twice", () => {
    for (const description of ["北の岬で灯台を守っている34歳の男性。昔は飛行士だった。", "북쪽 곶에서 등대를 지키는 서른네 살 남자예요. 예전에는 비행사였어요.", "Он держит маяк на севере. Раньше был лётчиком."]) {
      const r = importCharacter(JSON.stringify({ name: "Kit", description, first_mes: "…" }));
      expect(r.ok === true && r.draft.sheet.bio, description).toBe(description);
    }

    expect(importFromFields("free_text", { name: "Kit", tagline: "灯台守。", description: "昔は飛行士だった" }, "…")).toMatchObject({ draft: { sheet: { bio: "灯台守。 昔は飛行士だった." } } });
  });

  it("reads traits only from a list, not prose", () => {
    expect(traitsFrom("Shy. Kind. Curious.")).toEqual(["shy", "kind", "curious"]);
    expect(traitsFrom("She is the kind of person who always helps her neighbours with their shopping")).toEqual([]);
  });

  it("finds an age in prose or a label", () => {
    expect(statedAge(undefined, "a 45 year old pilot")).toBe(45);
    expect(statedAge("Age: around 30", "")).toBe(30);
    expect(statedAge(undefined, "an ageless spirit")).toBeNull();
    expect(statedAge("0", "")).toBeNull();
    expect(statedAge("-5", "")).toBeNull();
    expect(statedAge("0", "a 45 year old pilot")).toBe(45);
    expect(statedAge(undefined, "0 years old")).toBeNull();
    expect(statedAge("17", "")).toBe(17);
  });

  it("takes labelled lines out of the prose", () => {
    const { attrs, prose } = readAttributes("Likes: tea\nShe repairs clocks for a living.\n- Hates: rain");
    expect(attrs).toEqual({ likes: "tea", dislikes: "rain" });
    expect(prose).toBe("She repairs clocks for a living.");
  });
});

// 2026-11-22: two patterns in readAttributes backtracked on hostile pastes (CodeQL js/redos). Each case below took from
// seconds to hours before; the bounds are loose on purpose, since the old times grew exponentially or cubically.
describe("import: hostile text finishes quickly", () => {
  const within = (ms: number, f: () => void) => {
    const t = performance.now();
    f();
    expect(performance.now() - t).toBeLessThan(ms);
  };

  it("many W++ values with no closing bracket (was doubling per value)", () => {
    within(500, () => readAttributes(`Key(${'"a" '.repeat(60)}`));
    within(500, () => readAttributes(`Key(${'"a" + '.repeat(60)}`));
    within(500, () => readAttributes(`Key("a"${" ".repeat(6000)}`));
  });

  it("a long line with no space (the prose test was cubic)", () => {
    within(500, () => readAttributes("a".repeat(6000)));
    within(500, () => readAttributes(`${"ab ".repeat(10)}${"a".repeat(6000)}`));
  });

  it("still reads W++ values joined by +, by spaces, or with : or = before the bracket", () => {
    expect(readAttributes('Likes("tea" + "fog")').attrs.likes).toBe("tea, fog");
    expect(readAttributes('Likes : ("tea"  "fog")').attrs.likes).toBe("tea, fog");
    expect(readAttributes('Likes=("tea"+"fog" +)').attrs.likes).toBe("tea, fog");
  });

  it("proseLine says what the old regex said", () => {
    const old = (l: string) => /[a-z]{3,}.*\s.*[a-z]{2,}/i.test(l);
    const lines = ["She repairs clocks.", "abc de", "abc d", "ab cde", "abcde", " abc  xy ", "x abc yz", "abc\tyz", "ABC Yz",
      "abc 1 2 yz", "12 abc", "abc ", "a bc def", "Ünïcode wörds here", "abc-def gh", "abc,de"];
    let seed = 7;
    const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    const alphabet = "abAB 1-\t.é";
    for (let i = 0; i < 2000; i++) lines.push(Array.from({ length: 1 + Math.floor(rand() * 12) }, () => alphabet[Math.floor(rand() * alphabet.length)]).join(""));
    for (const l of lines) expect(proseLine(l), JSON.stringify(l)).toBe(old(l));
  });
});

describe("simulation rerun gaps (2026-11-28)", () => {
  it("reads an inline Age: line in the prose", () => {
    const r = importCharacter(JSON.stringify({ name: "Lily", description: "A shy florist who loves rain. Age: 22", personality: "shy" }));
    expect(r).toMatchObject({ ok: true, draft: { sheet: { age: "22" } } });
  });

  it("refuses another story's character up front, saying so", () => {
    const r = importCharacter("Name: Hermione Granger\nDescription: Bookish witch who loves rules.");
    expect(r).toMatchObject({ ok: false, reason: "real_person" });
    expect((r as { message: string }).message).toMatch(/original characters/);
  });
});
