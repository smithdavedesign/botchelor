import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/characters/draft/route";
import { POST as createCharacter } from "@/app/api/characters/route";
import { ENGAGEMENT_FUNNEL } from "@/lib/engagement";
import {
  adultAge,
  castFor,
  draftFromReading,
  expressCreateOn,
  expressDraftedEvent,
  expressFailedEvent,
  expressFailureLine,
  expressMessages,
  expressStartedEvent,
  EXPRESS_AGAIN,
  EXPRESS_EXAMPLES,
  EXPRESS_PROMPT,
  EXPRESS_TEXT_MAX,
  fieldsFromReply,
  saidFromReply,
  saidMessages,
  screenExpressText,
  suggestLooks,
} from "@/lib/express-create";
import { profileComplete } from "@/lib/extras";
import type { ImportedDraft } from "@/lib/import-character";
import { EXPRESS_DRAFT_ALL_LIMITS, EXPRESS_DRAFT_IP_LIMITS, EXPRESS_DRAFT_LIMITS } from "@/lib/limits";
import { LOOK_STEPS, LooksInput, looksPortraitPrompt, normaliseLooks, optionsFor } from "@/lib/looks";
import { setFrontierModelForTests, setModelForTests } from "@/lib/model";
import { fillProfile } from "@/lib/profile-fill";
import { CHARACTER_REJECTION_MESSAGES } from "@/lib/safety";
import { jsonRequest, newUserCookie, scriptedModel, startTestDb, validCharacter } from "./helpers";

vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => ({ refresh() {}, push() {}, replace() {}, back() {}, prefetch() {} }),
  useSearchParams: () => new URLSearchParams(),
}));

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
});
afterEach(() => {
  setModelForTests(null);
  setFrontierModelForTests(null);
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const SENTENCE = "A lighthouse keeper who repairs old radios and listens to ships talk at night.";
/** What the stub model answers: the reader's labelled fields, as the prompt asks. */
const READING = JSON.stringify({
  name: "Maren Vane",
  age: 34,
  gender: "woman",
  description: "A lighthouse keeper who repairs old radios and listens to ships talk at night.",
  personality: "wry, patient, guarded",
  wants: "someone who stays up for the late shipping forecast",
  dislikes: "people who whistle indoors",
  occupation: "lighthouse keeper",
  likes: "shortwave radio, storms",
});

/** The show's model for these drafts. Each is two asks: what the words say (nothing readable here, so the model casts them), then the character. */
const drafts = (...readings: (string | Error)[]) => scriptedModel(readings.flatMap((r) => ["null", r]));

type Reply = { draft: ImportedDraft; ready: boolean; missing: string[]; invented: { name: boolean; age: boolean }; name_taken?: boolean; free_names?: string[]; reason?: string; message?: string };
const draft = (body: Record<string, unknown>, opts: { cookie?: string; ip?: string } = {}) => {
  const req = jsonRequest("/api/characters/draft", body, { cookie: opts.cookie ?? newUserCookie() });
  if (opts.ip) req.headers.set("x-forwarded-for", opts.ip);
  return POST(req);
};

describe("one-sentence create: the draft (lib/express-create.ts)", () => {
  it("turns the reader's answer into everything Create needs, with a look already picked", () => {
    const r = draftFromReading(fieldsFromReply(READING)!, SENTENCE);
    if (!r.ok) throw new Error(r.message);
    expect(r.ready).toBe(true);
    expect(r.missing).toEqual([]);
    expect(r.draft.sheet).toEqual({
      name: "Maren Vane",
      age: "34",
      bio: "A lighthouse keeper who repairs old radios and listens to ships talk at night.",
      want: "someone who stays up for the late shipping forecast",
      dealbreaker: "people who whistle indoors",
    });
    expect(r.draft.traits).toEqual(["wry", "patient", "guarded"]);
    expect(r.draft.pronouns).toBe("she/her");
    expect(r.draft.extras.occupation).toBe("lighthouse keeper");
    expect(r.draft.extras.hobbies).toEqual(["shortwave radio", "storms"]);
    expect(r.invented).toEqual({ name: true, age: true });
    // The suggestion is a real look: the builder's own schema takes it, and a portrait can be drawn from it.
    const looks = r.draft.extras.looks!;
    expect(looks.gender).toBe("woman");
    expect(LooksInput.parse(looks)).toEqual(looks);
    expect(normaliseLooks(looks)).toEqual(looks);
    expect(looksPortraitPrompt(looks, 34)).toBeTruthy();
    // The dating profile is written from the sheet at Create (lib/profile-fill.ts): the draft is enough for it.
    const filled = fillProfile(r.draft.extras, { traits: r.draft.traits, want: r.draft.sheet.want });
    expect(profileComplete(filled)).toBe(true);
    expect(filled.hobbies).toEqual(["shortwave radio", "storms"]);
  });

  it("keeps the name they typed over the model's, and their words when the model loses the bio", () => {
    const r = draftFromReading({ name: "Someone Else", age: "40", personality: "calm, dry, kind", wants: "quiet", dislikes: "noise" }, SENTENCE, "Juno Vex");
    if (!r.ok) throw new Error(r.message);
    expect(r.draft.sheet.name).toBe("Juno Vex");
    expect(r.invented.name).toBe(false);
    expect(r.draft.sheet.bio).toBe(SENTENCE);
    expect(r.ready).toBe(true);
  });

  it("a draft that comes back short says what the form still has to ask", () => {
    const r = draftFromReading({ name: "Ada Lane", description: "A baker." }, "A baker who hums.");
    if (!r.ok) throw new Error(r.message);
    expect(r.ready).toBe(false);
    expect(r.missing).toEqual(["three traits", "what they want", "a dealbreaker"]);
    // No woman-or-man in the words: no look is guessed.
    expect(r.draft.extras.looks).toBeUndefined();
  });

  it("the look follows what the words say, stays inside the builder's options, and is never guessed without a gender", () => {
    const him = suggestLooks({ pronouns: "he/him", words: "A red-haired chef with green eyes and a big beard", occupation: "chef" })!;
    expect(him).toMatchObject({ gender: "man", style: "realistic", hair_color: "red", eyes: "green", facial_hair: "full_beard", outfit: "work" });
    expect(LooksInput.parse(him)).toEqual(him);
    const her = suggestLooks({ pronouns: "she/her", words: "A goth violinist with curly black hair" })!;
    expect(her).toMatchObject({ gender: "woman", hair_style: "curly", hair_color: "black", outfit: "gothic" });
    expect(her.facial_hair).toBeUndefined();
    expect(normaliseLooks(her)).toEqual(her);
    // The same words, the same look; other words, their own.
    expect(suggestLooks({ pronouns: "she/her", words: "A goth violinist with curly black hair" })).toEqual(her);
    expect(suggestLooks({ pronouns: "they/them", words: "A poet" })).toBeUndefined();
    expect(suggestLooks({ pronouns: "", words: "A poet" })).toBeUndefined();
    // Nobody said one, so the look names none, and neither do the picture's words.
    expect(him.ethnicity).toBeUndefined();
    expect(looksPortraitPrompt(him, 30)).not.toMatch(/caucasian|white|(?:fair|brown|dark) skin/i);
  });

  it("their ethnicity goes with their family, and brings colouring that fits where the words give none", () => {
    const words = "A poet who fixes bicycles";
    for (const [says, tile] of [["South Asian", "south_asian"], ["Indian", "south_asian"], ["asian", "asian"], ["East Asian", "asian"], ["Black", "black"], ["latino", "latina"], ["Middle Eastern", "arab"], ["white", "caucasian"]]) {
      expect(suggestLooks({ pronouns: "she/her", words, ethnicity: says })?.ethnicity).toBe(tile);
    }
    for (let take = 0; take < 20; take++) {
      const l = suggestLooks({ pronouns: "he/him", words, ethnicity: "south_asian", take })!;
      expect(["brown", "hazel"]).toContain(l.eyes);
      expect(["black", "brunette"]).toContain(l.hair_color);
    }
    expect(looksPortraitPrompt(suggestLooks({ pronouns: "he/him", words, ethnicity: "south_asian" })!, 30)).toMatch(/South Asian man/);
    // What the words say still wins, and an ethnicity the tiles don't have stays open.
    expect(suggestLooks({ pronouns: "she/her", words: "A poet with red hair and green eyes", ethnicity: "black" })).toMatchObject({ ethnicity: "black", hair_color: "red", eyes: "green" });
    expect(suggestLooks({ pronouns: "she/her", words, ethnicity: "Pacific Islander" })).not.toHaveProperty("ethnicity");
  });
});

describe("one-sentence create: who they are where the words don't say", () => {
  const said = (reply: Record<string, string>, text: string, name?: string) => saidFromReply(JSON.stringify(reply), text, name);
  const TEACHER = "A karate teacher who bakes bread at night.";

  it("takes from the first ask only what stands behind words that are there", () => {
    expect(said({ name: "Omar", gender: "He: man", family: "from Cairo: Egyptian", look: "big beard: big beard", language: "English" }, "Omar is from Cairo. He has a big beard and mends clocks.")).toEqual({
      name: "Omar",
      gender: "man",
      family: "Egyptian",
      look: "big beard",
    });
    // A name shows both on its own, in the words or typed beside them.
    expect(said({ name: "Priya", gender: "Priya: woman", family: "Priya: Indian" }, "Priya runs a night pharmacy.")).toEqual({ name: "Priya", gender: "woman", family: "Indian" });
    expect(said({ name: "Priya Nair", gender: "Priya: woman", family: "Priya: Indian" }, "Runs a night pharmacy.", "Priya Nair")).toEqual({ name: "Priya Nair", gender: "woman", family: "Indian" });
    // One typed beside them is theirs, even when the first ask leaves it out.
    expect(said({ name: "", gender: "Nair: woman" }, "Runs a night pharmacy.", "Priya Nair")).toEqual({ name: "Priya Nair", gender: "woman" });
    // The model's own idea of a karate teacher isn't in the words, and "he" isn't in "the" or "teacher".
    expect(said({ name: "Kenji", gender: "his: man", family: "Osaka: Japanese", look: "black belt: black belt" }, TEACHER)).toEqual({});
    expect(said({ gender: "he: man" }, "The karate teacher bakes.")).toEqual({});
    expect(said({ gender: "man", family: "Japanese" }, TEACHER)).toEqual({});
    expect(saidFromReply("They sound lovely!", TEACHER)).toBeNull();
    expect(saidMessages(TEACHER)[1].content).toBe(TEACHER);
    expect(saidMessages(TEACHER, "Priya Nair")[1].content).toBe(`${TEACHER}\n\nTheir name: Priya Nair`);
  });

  it("reads nonbinary only from a word for it, and no family from the word that showed a gender", () => {
    expect(said({ gender: "nonbinary: nonbinary" }, "Runs a night market stall, nonbinary, never sleeps.")).toEqual({ gender: "nonbinary" });
    expect(said({ gender: "nurse: nonbinary" }, "A nurse who collects shopping lists.")).toEqual({});
    expect(said({ name: "Sam", gender: "Sam: nonbinary" }, "Sam fixes old radios.")).toEqual({ name: "Sam" });
    expect(said({ gender: "actress: woman", family: "actress: British" }, "An actress who only gets cast as trees.")).toEqual({ gender: "woman" });
    expect(said({ gender: "Frenchman: man", family: "Frenchman: French" }, "A Frenchman who can't cook.")).toEqual({ gender: "man", family: "French" });
    expect(said({ gender: "irishman: man", family: "irish: Irish" }, "an irishman who's allergic to rain")).toEqual({ gender: "man", family: "Irish" });
    expect(said({ name: "Omar", family: "Omar: undefined" }, "Omar mends clocks.")).toEqual({ name: "Omar" });
  });

  it("reads other languages, whose speakers are from where it's spoken when nothing says more", () => {
    expect(said({ gender: "그녀: woman", language: "Korean" }, "그녀는 밤마다 낡은 라디오를 고치는 등대지기예요.")).toEqual({ gender: "woman", family: "Korean" });
    expect(said({ gender: "Geigerin: woman", look: "rothaarige... grünen Augen: red hair, green eyes", language: "German" }, "Eine rothaarige Geigerin mit grünen Augen, die nur nachts spielt.")).toEqual({
      gender: "woman",
      family: "German",
      look: "red hair, green eyes",
    });
    // English is spoken everywhere: it says nothing about anybody.
    expect(said({ language: "English" }, TEACHER)).toEqual({});
    expect(said({ language: "French" }, "A baker who lives by the sea and has never once been in it.")).toEqual({});
  });

  it("casts the rest blind: as many women as men, families from everywhere, each with a look the builder can draw", () => {
    const picks = Array.from({ length: 56 }, (_, i) => castFor((i + 0.5) / 56, {}));
    const count = (of: (c: (typeof picks)[number]) => string | undefined) => picks.reduce<Record<string, number>>((n, c) => ({ ...n, [String(of(c))]: (n[String(of(c))] ?? 0) + 1 }), {});
    expect(count((c) => c.who)).toEqual({ woman: 28, man: 28 });
    expect(count((c) => c.ethnicity)).toEqual({ black: 8, asian: 8, south_asian: 8, latina: 8, arab: 8, caucasian: 16 });
    expect(new Set(picks.map((c) => c.family)).size).toBe(28);
    const tiles = LOOK_STEPS.find((s) => s.id === "ethnicity")!;
    for (const c of picks) expect(optionsFor(tiles, c.who as "woman" | "man").map((o) => o.id)).toContain(c.ethnicity);
    // What the words say is never picked again.
    for (const at of [0, 0.5, 0.999]) {
      expect(castFor(at, { gender: "nonbinary", family: "Welsh" })).toEqual({ who: "nonbinary", family: "Welsh" });
      expect(castFor(at, { gender: "man" }).who).toBe("man");
      expect(castFor(at, { family: "Welsh", look: "freckled" })).toMatchObject({ family: "Welsh", look: "freckled" });
      // A name leaves nothing open: what the first ask missed is the model's to read from it, never the pick's.
      expect(castFor(at, { name: "Rhys" })).toEqual({ name: "Rhys", who: undefined });
    }
    expect(expressMessages(TEACHER, castFor(0.5, { name: "Rhys" }))[1].content).toBe(`${TEACHER}\n\nName: Rhys.`);
  });

  it("the draft follows the casting, whatever the model makes of the words", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    const { calls } = scriptedModel([JSON.stringify({ name: "", gender: "", family: "", look: "", language: "English" }), READING]);
    const body = (await (await draft({ text: SENTENCE })).json()) as Reply;
    expect(calls).toHaveLength(2);
    expect(calls[0]).toEqual(saidMessages(SENTENCE));
    expect(calls[1]).toEqual(expressMessages(SENTENCE, castFor(0.99, {})));
    expect(calls[1][1].content).toBe(`${SENTENCE}\n\nCasting: man. Family: Ukrainian. Name: Ukrainian too, a first name and a surname.`);
    // READING says woman: the pick stands.
    expect(body.draft.pronouns).toBe("he/him");
    expect(body.draft.extras.looks).toMatchObject({ gender: "man", ethnicity: "caucasian" });
    // The casting line is the show's note to its writer, never their bio.
    expect(JSON.stringify(body.draft)).not.toMatch(/casting|ukrainian/i);
  });

  it("their own words are the casting where they say who it is", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    const text = "Omar is from Cairo and mends clocks nobody else will touch.";
    const { calls } = scriptedModel([
      JSON.stringify({ name: "Omar", gender: "Omar: man", family: "from Cairo: Egyptian", look: "", language: "English" }),
      JSON.stringify({ ...JSON.parse(READING), name: "Omar Fahmy", ethnicity: "arab" }),
    ]);
    const body = (await (await draft({ text })).json()) as Reply;
    expect(calls[1][1].content).toBe(`${text}\n\nCasting: man. Family: Egyptian. Name: Omar.`);
    expect(body.draft.sheet.name).toBe("Omar Fahmy");
    expect(body.invented.name).toBe(false);
    expect(body.draft.extras.looks).toMatchObject({ gender: "man", ethnicity: "arab" });
  });

  it("what the words say about their looks picks the look in any language, and no look is ever made up in words", async () => {
    const text = "Eine rothaarige Geigerin mit grünen Augen, die nur nachts spielt.";
    scriptedModel([
      JSON.stringify({ name: "", gender: "Geigerin: woman", family: "", look: "rothaarige, grünen Augen: red hair, green eyes", language: "German" }),
      // " dislikes": the free model writes a key like that now and then. `appearance` nobody asked for.
      JSON.stringify({ ...JSON.parse(READING), dislikes: undefined, " dislikes": "Menschen mit lauten Handys", name: "Greta Weber", ethnicity: "caucasian", appearance: "tall, with blue eyes" }),
    ]);
    const body = (await (await draft({ text })).json()) as Reply;
    expect(body.draft.extras.looks).toMatchObject({ gender: "woman", ethnicity: "caucasian", hair_color: "red", eyes: "green" });
    expect(body.draft.appearance).toBe("");
    expect(body.draft.sheet.dealbreaker).toBe("Menschen mit lauten Handys");
    expect(body.ready).toBe(true);
  });
});

describe("one-sentence create: always an adult", () => {
  it("takes the age their words state, else the model's adult age, else an adult age of its own", () => {
    expect(adultAge("A 41 year old sailor", "29")).toEqual({ age: 41, invented: false });
    expect(adultAge("A sailor", "29")).toEqual({ age: 29, invented: true });
    // The model never gets to make a minor: 15, 0, nonsense and nothing all become an adult age.
    for (const model of ["15", "17", "0", "young", "", undefined]) {
      const a = adultAge("A sailor who collects knots", model)!;
      expect(a.invented).toBe(true);
      expect(a.age).toBeGreaterThanOrEqual(24);
      expect(a.age).toBeLessThan(40);
    }
    // Stable: the same words, the same age.
    expect(adultAge("A sailor who collects knots", undefined)).toEqual(adultAge("A sailor who collects knots", "12"));
  });

  it("a model's minor never reaches the draft, and a minor in the words refuses it whole", () => {
    const fromModel = draftFromReading({ name: "Ada Lane", age: "16", description: "A sailor who collects knots.", personality: "calm, dry, kind", wants: "quiet", dislikes: "noise" }, "A sailor who collects knots");
    if (!fromModel.ok) throw new Error(fromModel.message);
    expect(Number(fromModel.draft.sheet.age)).toBeGreaterThanOrEqual(18);
    expect(fromModel.invented.age).toBe(true);

    const stated = draftFromReading({ name: "Ada Lane", age: "25", personality: "calm, dry, kind" }, "A 16 year old sailor");
    expect(stated).toMatchObject({ ok: false, reason: "minor", message: CHARACTER_REJECTION_MESSAGES.minor });
    // The model writing a minor into the bio is caught by the reader's own screen.
    const inBio = draftFromReading({ name: "Ada Lane", age: "25", description: "A schoolgirl who sails.", personality: "calm, dry, kind" }, "A sailor");
    expect(inBio).toMatchObject({ ok: false, reason: "minor" });
  });

  it("their words are held to the sheet's own check before any model reads them", () => {
    expect(screenExpressText(SENTENCE, "")).toEqual({ ok: true });
    expect(screenExpressText("a shy 15 year old who loves cats", "")).toMatchObject({ ok: false, reason: "minor" });
    expect(screenExpressText("A 17-year-old poet", "")).toMatchObject({ ok: false, reason: "minor" });
    expect(screenExpressText("A baker who loves exploring in the bedroom", "")).toMatchObject({ ok: false, reason: "unsafe", message: CHARACTER_REJECTION_MESSAGES.innuendo });
    expect(screenExpressText("A singer", "Taylor Swift")).toMatchObject({ ok: false, reason: "real_person" });
  });
});

describe("POST /api/characters/draft", () => {
  it("drafts a whole sheet from one sentence on the show's free model, and the save takes it", async () => {
    const { calls } = drafts(`\`\`\`json\n${READING}\n\`\`\``);
    const cookie = newUserCookie();
    const res = await draft({ text: SENTENCE }, { cookie });
    expect(res.status).toBe(200);
    const body = (await res.json()) as Reply;
    expect(body.ready).toBe(true);
    expect(body.draft.sheet.name).toBe("Maren Vane");
    expect(Number(body.draft.sheet.age)).toBeGreaterThanOrEqual(18);
    expect(body.draft.extras.looks?.gender).toBe("woman");
    expect(calls).toHaveLength(2);
    // What the words say couldn't be read, so nothing is cast: the model decides who they are.
    expect(calls[1][0].content).toBe(EXPRESS_PROMPT);
    expect(calls[1][0].content).toMatch(/never under 18/);
    expect(calls[1][1].content).toBe(SENTENCE);

    // The sheet's own rules stay the judge: the draft, with the box ticked, is a character the save accepts.
    const d = body.draft;
    const extras = fillProfile(d.extras, { traits: d.traits, want: d.sheet.want });
    const saved = await createCharacter(
      jsonRequest("/api/characters", { name: d.sheet.name, age: Number(d.sheet.age), bio: d.sheet.bio, traits: d.traits, want: d.sheet.want, dealbreaker: d.sheet.dealbreaker, pronouns: d.pronouns, extras, attest: true }, { cookie }),
    );
    expect(saved.status).toBe(201);
  });

  it("invents a name nobody on the show has", async () => {
    const owner = newUserCookie();
    expect((await createCharacter(jsonRequest("/api/characters", validCharacter({ name: "Maren Vane" }), { cookie: owner }))).status).toBe(201);
    drafts(READING, JSON.stringify({ ...JSON.parse(READING), name: "" }));
    const taken = (await (await draft({ text: SENTENCE })).json()) as Reply;
    expect(taken.ready).toBe(true);
    expect(taken.invented.name).toBe(true);
    // The first name the model picked for them stays; the surname is a free one.
    expect(taken.draft.sheet.name).toMatch(/^Maren (?!Vane$)\S+$/);
    expect(await t.count("characters", `lower(name) = lower('${taken.draft.sheet.name}')`)).toBe(0);
    // The model gave no name at all: a whole new one.
    const none = (await (await draft({ text: SENTENCE })).json()) as Reply;
    expect(none.ready).toBe(true);
    expect(none.draft.sheet.name).toMatch(/^\S+ \S+$/);
    expect(none.invented.name).toBe(true);
  });

  it("never invents a house cast member's first name, and tidies the model's casing (2026-11-22 audit)", async () => {
    // "Marisol" is the house cast's Marisol Pine: an invented "Marisol Quill" would sit beside her on the show.
    drafts(
      JSON.stringify({ ...JSON.parse(READING), name: "Marisol Quill", description: "Marisol keeps a lighthouse and repairs old radios." }),
      JSON.stringify({ ...JSON.parse(READING), name: "Storm vandenBosch" }),
    );
    const house = (await (await draft({ text: SENTENCE })).json()) as Reply;
    expect(house.draft.sheet.name.split(" ")[0]).not.toBe("Marisol");
    expect(house.draft.sheet.name).toMatch(/ Quill$/);
    expect(house.invented.name).toBe(true);
    // The bio the model wrote under the old name goes along.
    expect(house.draft.sheet.bio).toBe(`${house.draft.sheet.name.split(" ")[0]} keeps a lighthouse and repairs old radios.`);
    const glued = (await (await draft({ text: SENTENCE })).json()) as Reply;
    expect(glued.draft.sheet.name).toBe("Storm van den Bosch");
  });

  it("a first name in their own words stays, whoever on the show has it", async () => {
    drafts(...["Marisol Quill", "Marisol"].map((name) => JSON.stringify({ ...JSON.parse(READING), name })));
    const words = "Marisol, a lighthouse keeper who repairs old radios.";
    const mine = (await (await draft({ text: words })).json()) as Reply;
    expect(mine.draft.sheet.name).toBe("Marisol Quill");
    expect(mine.invented.name).toBe(false);
    // Taken whole, it gets another surname.
    expect((await createCharacter(jsonRequest("/api/characters", validCharacter({ name: "Marisol" }), { cookie: newUserCookie() }))).status).toBe(201);
    const next = (await (await draft({ text: words })).json()) as Reply;
    expect(next.draft.sheet.name).toMatch(/^Marisol \S+$/);
    expect(next.invented.name).toBe(true);
  });

  it("keeps a typed name that's taken, says so, and leaves the choice to the form", async () => {
    expect((await createCharacter(jsonRequest("/api/characters", validCharacter({ name: "Juno Vex" }), { cookie: newUserCookie() }))).status).toBe(201);
    drafts(READING);
    const body = (await (await draft({ text: SENTENCE, name: "Juno Vex" })).json()) as Reply;
    expect(body.draft.sheet.name).toBe("Juno Vex");
    expect(body.name_taken).toBe(true);
    expect(body.free_names!.length).toBeGreaterThan(0);
    expect(body.ready).toBe(false);
    expect(body.invented.name).toBe(false);
  });

  it("the fallback: a model that fails, or answers something unreadable, says why in one sentence and saves nothing", async () => {
    // Down for the first ask, down for the second, and an answer that's no character.
    scriptedModel([new Error("quota"), "null", new Error("quota"), "null", "I'd be happy to help!", "Here is a character."]);
    for (const reason of ["model", "model", "model"]) {
      const res = await draft({ text: SENTENCE });
      expect(res.status).toBe(409);
      const body = (await res.json()) as Reply;
      expect(body.reason).toBe(reason);
      expect(body.message).toBe("The show's writer couldn't draft them just now, so here's the form with your words in the bio.");
    }
    expect(await t.count("characters", "not is_house")).toBe(0);
  });

  it("asks once more when a reply comes cut off or short, and takes a list of one (2026-12-27: 4 drafts in 12 were cut)", async () => {
    const { calls } = scriptedModel(["null", READING.slice(0, 90), `[${READING}]`]);
    const res = await draft({ text: SENTENCE });
    expect(res.status).toBe(200);
    expect(((await res.json()) as Reply).draft.sheet.name).toBe("Maren Vane");
    expect(calls).toHaveLength(3);
    expect(calls[2]).toEqual(calls[1]);
    // The same for one with a field missing ("wats", as the model wrote it once), and what came is kept when the second is no better.
    const typo = JSON.stringify({ ...JSON.parse(READING), wants: undefined, wats: "a long talk" });
    scriptedModel(["null", typo, READING]);
    expect(((await (await draft({ text: SENTENCE })).json()) as Reply).ready).toBe(true);
    scriptedModel(["null", typo, "Sorry!"]);
    expect((await (await draft({ text: SENTENCE })).json()) as Reply).toMatchObject({ ready: false, missing: ["what they want"], draft: { sheet: { name: "Maren Vane" } } });
  });

  it("asks for the least thinking: a person is waiting, and any more came out of the reply's room", async () => {
    vi.stubEnv("GOOGLE_API_KEY", "test-key");
    const bodies: Record<string, unknown>[] = [];
    vi.stubGlobal("fetch", async (_url: unknown, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)));
      return new Response(JSON.stringify({ choices: [{ message: { content: READING }, finish_reason: "stop" }] }));
    });
    try {
      expect((await draft({ text: SENTENCE })).status).toBe(200);
    } finally {
      vi.unstubAllGlobals();
    }
    expect(bodies).toEqual([200, 700].map((max_tokens) => expect.objectContaining({ reasoning_effort: "minimal", max_tokens })));
  });

  it("the fallback: a model that takes too long", async () => {
    vi.useFakeTimers();
    try {
      setModelForTests({ complete: () => new Promise<string>(() => {}) });
      const pending = draft({ text: SENTENCE });
      await vi.advanceTimersByTimeAsync(13_000);
      const res = await pending;
      expect(res.status).toBe(409);
      expect(await res.json()).toMatchObject({ reason: "timeout", message: "The draft took too long, so here's the form with your words in the bio." });
    } finally {
      vi.useRealTimers();
    }
  });

  it("refuses words the show's rules refuse before any model reads them, with the save's own sentence", async () => {
    const { calls } = scriptedModel([]);
    const minor = await draft({ text: "a shy 15 year old who loves cats" });
    expect(minor.status).toBe(422);
    expect(await minor.json()).toMatchObject({ reason: "minor", message: CHARACTER_REJECTION_MESSAGES.minor });
    const person = await draft({ text: "A singer who loves cats", name: "Taylor Swift" });
    expect(person.status).toBe(422);
    expect(await person.json()).toMatchObject({ reason: "real_person", message: CHARACTER_REJECTION_MESSAGES.real_person });
    expect(calls).toHaveLength(0);
  });

  it("refuses a draft whose model wrote a minor", async () => {
    drafts(JSON.stringify({ ...JSON.parse(READING), description: "A schoolgirl who keeps a lighthouse." }));
    const res = await draft({ text: SENTENCE });
    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ reason: "minor" });
  });

  it("is capped per visitor, guests included", async () => {
    drafts(...Array.from({ length: EXPRESS_DRAFT_LIMITS.perHour }, () => READING));
    const cookie = newUserCookie();
    for (let i = 0; i < EXPRESS_DRAFT_LIMITS.perHour; i++) expect((await draft({ text: `${SENTENCE} ${i}` }, { cookie, ip: `10.0.0.${i}` })).status).toBe(200);
    const over = await draft({ text: SENTENCE }, { cookie, ip: "10.0.0.99" });
    expect(over.status).toBe(429);
    expect(await over.json()).toMatchObject({ reason: "limited", message: "That's a lot of drafts from here for one day, so here's the form with your words in the bio." });
  });

  it("is capped per address across cookies, and across everyone", async () => {
    drafts(...Array.from({ length: EXPRESS_DRAFT_IP_LIMITS.perHour }, () => READING));
    for (let i = 0; i < EXPRESS_DRAFT_IP_LIMITS.perHour; i++) expect((await draft({ text: SENTENCE }, { ip: "203.0.113.7" })).status).toBe(200);
    expect((await draft({ text: SENTENCE }, { ip: "203.0.113.7" })).status).toBe(429);
    // Another address still drafts…
    drafts(READING);
    expect((await draft({ text: SENTENCE }, { ip: "203.0.113.8" })).status).toBe(200);
    // …until the whole show's cap is spent, however many cookies and addresses there are.
    const now = new Date().toISOString();
    for (let i = 0; i < EXPRESS_DRAFT_ALL_LIMITS.perHour; i++) await t.db.query("insert into rate_hits (bucket, key, at) values ('express_draft_all', 'all', $1)", [now]);
    const { calls } = scriptedModel([READING]);
    expect((await draft({ text: SENTENCE }, { ip: "203.0.113.9" })).status).toBe(429);
    expect(calls).toHaveLength(0);
    // The numbers the PR states.
    expect(EXPRESS_DRAFT_LIMITS).toEqual({ perHour: 5, perDay: 10 });
    expect(EXPRESS_DRAFT_IP_LIMITS).toEqual({ perHour: 40, perDay: 120 });
    expect(EXPRESS_DRAFT_ALL_LIMITS).toEqual({ perHour: 60, perDay: 300 });
  });

  it("never uses the paid model, even when it's the show's default", async () => {
    vi.stubEnv("FRONTIER_DEFAULT", "1");
    vi.stubEnv("FRONTIER_LLM_BASE_URL", "https://example.invalid/v1");
    vi.stubEnv("FRONTIER_LLM_API_KEY", "test-frontier");
    vi.stubEnv("FRONTIER_LLM_MODEL", "paid-model");
    vi.stubEnv("LLM_API_KEY", "");
    vi.stubEnv("GOOGLE_API_KEY", "");
    const paid = vi.fn(async () => READING);
    setFrontierModelForTests({ complete: paid });
    expect((await draft({ text: SENTENCE })).status).toBe(409);
    expect(paid).not.toHaveBeenCalled();
  });

  it("another take on the same words asks for somebody else, and gives them another look", async () => {
    const { calls } = drafts(READING, READING, READING);
    const one = (await (await draft({ text: SENTENCE })).json()) as Reply;
    const two = (await (await draft({ text: SENTENCE, take: 1 })).json()) as Reply;
    const three = (await (await draft({ text: SENTENCE, take: 2 })).json()) as Reply;
    const asked = calls.map((messages) => String(messages[0].content));
    expect(asked.map((words) => words.includes(EXPRESS_AGAIN))).toEqual([false, false, false, true, false, true]);
    expect(new Set([one, two, three].map((d) => JSON.stringify(d.draft.extras.looks))).size).toBe(3);
    // What the words settle stays: she's a woman, dressed for nothing the builder has an outfit for.
    for (const d of [one, two, three]) expect(d.draft.extras.looks!.gender).toBe("woman");
    expect((await draft({ text: SENTENCE, take: 100 })).status).toBe(422);
  });

  it("takes a sentence or two, not a card", async () => {
    scriptedModel([]);
    expect((await draft({ text: "hi" })).status).toBe(422);
    expect((await draft({ text: "x".repeat(EXPRESS_TEXT_MAX + 1) })).status).toBe(422);
  });

  it("EXPRESS_CREATE=0 turns it off", async () => {
    expect(expressCreateOn({})).toBe(true);
    expect(expressCreateOn({ EXPRESS_CREATE: "1" })).toBe(true);
    expect(expressCreateOn({ EXPRESS_CREATE: "0" })).toBe(false);
    vi.stubEnv("EXPRESS_CREATE", "0");
    const { calls } = scriptedModel([READING]);
    const res = await draft({ text: SENTENCE });
    expect(res.status).toBe(404);
    expect(calls).toHaveLength(0);
  });
});

describe("the builder's first screen", () => {
  const render = async (props: Record<string, unknown>) => {
    const { default: CreateWizard } = await import("@/app/create/CreateWizard");
    return renderToStaticMarkup(createElement(CreateWizard, props));
  };

  it("is one box for a first character: a sentence, three examples, an optional name, Make them", async () => {
    const html = await render({ express: true });
    expect(html).toContain("Describe them in a sentence or two");
    expect(html).toContain(`maxLength="${EXPRESS_TEXT_MAX}"`);
    expect(EXPRESS_EXAMPLES).toHaveLength(3);
    for (const ex of EXPRESS_EXAMPLES) {
      expect(html).toContain(ex.label);
      expect(ex.text.length).toBeLessThanOrEqual(EXPRESS_TEXT_MAX);
      expect(screenExpressText(ex.text, "")).toEqual({ ok: true });
    }
    expect(html).toContain('name="express_name"');
    // Grey and saying why until there's a sentence; "Make them" once there is (the next test).
    expect(html).toMatch(/<button type="submit"[^>]*>Type a sentence to make them<\/button>/);
    // The ways out are one tap away, and the same three steps are on the rail.
    expect(html).toContain("Fill it in myself");
    expect(html).toContain("Use a sample character");
    expect(html).toContain("Step 1 of 3 · Identity");
    // Not the eight fields.
    expect(html).not.toContain('name="dealbreaker"');
    expect(html).not.toContain('name="trait1"');
  });

  it("says why Make them is grey, in the button, and that it's free, in the intro, in a visitor's words (2026-11-22 audit)", async () => {
    const html = await render({ express: true });
    const button = /<button type="submit"[^>]*>Type a sentence to make them<\/button>/.exec(html)?.[0] ?? "";
    expect(button).toContain('disabled=""');
    expect(button).toContain('data-track="express-meet"');
    // Once there's a sentence the same button is "Make them"; pressed, the stage they appear on takes the box's place.
    const wizard = readFileSync(join(__dirname, "..", "app/create/CreateWizard.tsx"), "utf8");
    expect(wizard).toContain('{expressText.trim().length < EXPRESS_TEXT_MIN ? tr("Type a sentence to make them") : tr("Make them")}');
    // No line under it: on a phone the bar is stuck to the bottom of the screen, and taller it covers the examples.
    expect(html).not.toContain("express-note");
    expect(html).toContain('<p class="muted wizard-intro">An original fictional adult, from a sentence. It&#x27;s free, and you can change anything after.</p>');
    expect(html).toContain("Import one from another app");
    expect(html).not.toContain("bring one from another app");
    // The ways out sit under the button at every width, so they don't jump a row when the label shortens.
    const css = readFileSync(join(__dirname, "..", "app/ux/create.css"), "utf8");
    expect(css).toMatch(/\n\.wizard \.express-actions \.express-alt \{\s*flex: 1 0 100%;\s*margin: 0;\s*\}/);
  });

  it("stays today's form with the switch off, for a second character, and for anyone who arrives with something in hand", async () => {
    for (const props of [
      {},
      { express: false },
      { express: true, myCharacters: [{ id: "c-1", name: "Mira Quell" }] },
      { express: true, startImported: true },
      { express: true, startName: "Juniper" },
      { express: true, startSample: true },
    ]) {
      const html = await render(props);
      expect(html).not.toContain("Describe them in a sentence or two");
      expect(html).toContain('name="dealbreaker"');
    }
  });

  it("an edit never shows it", async () => {
    const html = await render({
      express: true,
      edit: { id: "c-1", initial: { name: "Mira Quell", age: 27, bio: "A cartographer.", traits: ["a", "b", "c"], want: "w", dealbreaker: "d", pronouns: null, voice: null, appearance: null, hue: null, soul: null, openToDates: true, extras: {}, imageTrained: false, portrait: null } },
    });
    expect(html).not.toContain("Describe them in a sentence or two");
    expect(html).toContain("Edit Mira Quell");
  });
});

describe("the events and the funnel", () => {
  it("are built as data, never with the words", () => {
    expect(expressStartedEvent({ length: 81, named: false, example: true })).toEqual({ name: "express_started", props: { length: 81, named: false, example: true } });
    expect(expressDraftedEvent({ ready: true, invented_name: true, look: true })).toEqual({ name: "express_drafted", props: { ready: true, invented_name: true, look: true } });
    expect(expressFailedEvent("limited")).toEqual({ name: "express_failed", props: { reason: "limited" } });
  });

  it("the funnel lists the two steps between opening the builder and making a character", () => {
    const keys = ENGAGEMENT_FUNNEL.map((s) => s.key);
    expect(keys.slice(keys.indexOf("create_opened"), keys.indexOf("character_created") + 1)).toEqual(["create_opened", "express_started", "express_drafted", "character_created"]);
    expect([...ENGAGEMENT_FUNNEL.find((s) => s.key === "express_drafted")!.events]).toEqual(["express_drafted"]);
  });

  it("every failure has one plain sentence", () => {
    for (const reason of ["minor", "real_person", "unsafe", "limited", "model", "timeout", "network", "unreadable", "off"] as const) {
      const line = expressFailureLine(reason);
      expect(line.length).toBeGreaterThan(20);
      expect(line.split(/[.!?]\s/).length).toBe(1);
    }
    expect(expressFailureLine("unsafe", CHARACTER_REJECTION_MESSAGES.sexual)).toBe(CHARACTER_REJECTION_MESSAGES.sexual);
  });
});
