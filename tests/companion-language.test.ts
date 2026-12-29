// A character texts people in their language (docs/companions.md, "In your language"): the page's until they've written,
// then the one they text in. The first message, the lines that change the subject, what it remembers, the voice notes and
// the prompt itself; and for somebody writing English, the prompt as it always was.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

const page = vi.hoisted(() => ({ lang: null as string | null }));

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (name === "bz_lang" && page.lang ? { name, value: page.lang } : undefined), has: () => false, getAll: () => [] }),
  headers: async () => new Headers(),
}));

vi.mock("@/lib/sets", async (orig) => ({ ...((await orig()) as object), inBackground: () => {} }));

import { GET as viewRoute, POST as actRoute } from "@/app/api/companion/[id]/route";
import { POST as afterDateRoute } from "@/app/api/companion/after-date/route";
import { POST as openRoute } from "@/app/api/companion/route";
import type { Character } from "@/lib/character";
import { languageCue, languageRule } from "@/lib/chat-language";
import { DEFLECTIONS, postFromCharacter, setCompanionModelForTests } from "@/lib/companion";
import { updateFacts, updateSummary } from "@/lib/companion-memory";
import { companionMessages, repeatsEarlier, replyLanguage, tooCloseTo, type PromptTurn } from "@/lib/companion-prompt";
import { updateRecaps } from "@/lib/companion-recaps";
import type { CompanionThreadView } from "@/lib/companion-shared";
import { guardFallback } from "@/lib/character-guards";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { tFor } from "@/lib/i18n/server";
import type { ChatMessage, Model } from "@/lib/model";
import { api, BASE_URL, setupEpisode, signedInCookie, startTestDb, TEST_SESSION_SECRET } from "./helpers";

let t: Awaited<ReturnType<typeof startTestDb>>;

beforeAll(async () => {
  t = await startTestDb();
});

afterAll(async () => {
  await t.close();
});

/** The house character every setupEpisode date is with (tests/helpers.ts HOUSE_PARTNER_ID). */
const CAST = HOUSE_CHARACTERS[0];
const FIRST = CAST.name.split(" ")[0]!;

/** What the companions' writer was asked for a reply, and what it answers next. */
let prompts: ChatMessage[][] = [];
let say: () => string[] = () => ["Tell me more."];
/** What it answers when a text the app wrote is to be said again in another language. */

let again: () => string = () => "{}";

beforeEach(async () => {
  await t.reset();
  page.lang = null;
  prompts = [];
  say = () => ["Tell me more."];
  again = () => "{}";
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
  vi.stubEnv("COMPANION_OPEN", "1");
  setCompanionModelForTests({
    async complete(messages) {
      const system = messages[0]?.content ?? "";

      if (system.startsWith("You check one message")) return `{"risk": false}`;

      if (!system.startsWith("You are ")) return "{}";
      prompts.push(messages);

      return system.includes("You've written") ? again() : JSON.stringify({ messages: say() });
    },
  });
});

afterEach(() => {
  setCompanionModelForTests(null);
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

type Act = { status: number; error?: string; message?: string; view?: CompanionThreadView };

const me = (id: string = crypto.randomUUID()) => `${signedInCookie(id)}; bz_adult=1`;

const req = (path: string, body: unknown, cookie: string) =>
  new Request(BASE_URL + path, { method: body === null ? "GET" : "POST", headers: { "content-type": "application/json", cookie }, ...(body === null ? {} : { body: JSON.stringify(body) }) });

const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

async function open(cookie: string): Promise<string> {
  const res = await openRoute(req("/api/companion", { character_id: CAST.id }, cookie));

  // SAFETY: the route's own answer for a chat it opened.
  return ((await res.json()) as { thread_id: string }).thread_id;
}

async function act(cookie: string, id: string, body: Record<string, unknown>): Promise<Act> {
  const res = await actRoute(req(`/api/companion/${id}`, body, cookie), ctx(id));

  // SAFETY: the route answers with the chat, or an error and its message.
  return { ...((await res.json()) as Omit<Act, "status">), status: res.status };
}

const send = (cookie: string, id: string, text: string) => act(cookie, id, { action: "send", text });

async function view(cookie: string, id: string): Promise<CompanionThreadView> {
  // SAFETY: the route's own answer.
  return ((await (await viewRoute(req(`/api/companion/${id}`, null, cookie), ctx(id))).json()) as { view: CompanionThreadView }).view;
}

const langOf = async (id: string) => (await t.db.query<{ lang: string | null }>(`select lang from companion_threads where id = $1`, [id])).rows[0]!.lang;
/** The whole of the last prompt, and the last thing it says. */

const asked = () => prompts.at(-1)!.map((m) => m.content).join("\n");
const lastWord = () => prompts.at(-1)!.at(-1)!.content;

/** A date of the cast member's that aired. */
async function airedDate(): Promise<void> {
  const made = await setupEpisode("friends");
  expect((await api.reveal(made.episode.id, made.creator)).status).toBeLessThan(300);
  await t.db.query(`update episodes set reflections = $2::jsonb where id = $1`, [made.episode.id, JSON.stringify({ b: "I laughed more than I meant to." })]);
}

/* ------------------------------------------------- English, unchanged ------------------------------------------------- */

const NELL = {
  id: "c1", name: "Nell Okafor", age: 31, bio: "A ferry pilot who collects bad postcards.", house: true, ownerId: null,
  look: { appearance: null, hue: null, portrait: null }, persona: { traits: ["dry", "warm"], want: "Someone who laughs first" }, pronouns: "she/her",
  voice: "Short sentences, deadpan.", dealbreaker: "Rudeness to waiters", soul: null, memory: null, extras: {}, thisWeek: null,
} as unknown as Character; // only what the prompt reads

const base = { character: NELL, facts: [], summary: null, length: "normal" as const, avoid: [], now: new Date("2026-11-04T12:00:00Z") };
const theySaid = (...texts: string[]): PromptTurn[] => texts.map((text) => ({ role: "user" as const, text }));

describe("somebody writing English", () => {
  it("gets the prompt as it always was, with nothing about languages, whatever page they're on", () => {
    const turns = theySaid("hey, how was the ferry today?");
    const plain = companionMessages({ ...base, turns });
    expect(companionMessages({ ...base, turns, reads: null })).toEqual(plain);
    expect(companionMessages({ ...base, turns, reads: "es" })).toEqual(plain);
    expect(JSON.stringify(plain)).not.toContain("as at home in");
    expect(JSON.stringify(plain)).not.toContain("The JSON's keys");
  });
});

describe("the language of a reply (replyLanguage)", () => {
  const of = (over: Partial<Parameters<typeof replyLanguage>[0]>) => replyLanguage({ character: NELL, turns: theySaid("holaa qué tal"), ...over });

  it("is theirs, unless the character has its own, they're practising one, or it's a call", () => {
    expect(of({})).toBe("es");
    expect(of({ character: { ...NELL, extras: { language: "fr" } } })).toBe("fr");
    expect(of({ practice: { lang: "de", level: "new", from: "en" } })).toBe("de");
    expect(of({ call: true })).toBe("en");
    // A scene isn't practice, and it isn't a call.
    expect(of({ practice: { lang: "de", level: "new", from: "en" }, scene: { name: "the pier", prompt: "a wooden pier at dusk" } })).toBe("es");
  });

  it("goes by what they write, never by what the character said", () => {
    expect(of({ turns: [{ role: "character", text: "Hola, ¿cómo estás? Me gusta mucho la playa." }, { role: "user", text: "hey! not bad, you?" }] })).toBe("en");
  });

  it("is said in the prompt with how to text it, and once more at the very end", () => {
    const texting = companionMessages({ ...base, turns: theySaid("holaa qué tal") });
    expect(texting[0]!.content).toContain(languageRule("es", false));
    expect(texting.at(-1)!.content.endsWith(languageCue("es"))).toBe(true);
    const scene = companionMessages({ ...base, turns: theySaid("holaa qué tal"), scene: { name: "the pier", prompt: "a wooden pier at dusk" } });
    expect(scene[0]!.content).toContain(languageRule("es", true));
  });

  it("isn't said twice to a character whose own sheet has it, nor while they practise", () => {
    const own = companionMessages({ ...base, character: { ...NELL, extras: { language: "es" } }, turns: theySaid("holaa qué tal") });
    expect(JSON.stringify(own)).not.toContain("as at home in");
    const practice = companionMessages({ ...base, turns: theySaid("holaa qué tal"), practice: { lang: "es", level: "new", from: "en" } });
    expect(JSON.stringify(practice)).not.toContain("as at home in");
  });
});

describe("a reply too close to an earlier one", () => {
  it("is caught in any alphabet", () => {
    const es = "Me quedé en la tienda hasta tarde porque llovía muchísimo y no tenía paraguas.";
    expect(repeatsEarlier(es, [es.replace("paraguas", "abrigo")])).toBe(true);
    expect(repeatsEarlier(es, ["Hoy he cerrado pronto y me he ido a pasear con mi hermana por el puerto."])).toBe(false);
    const ja = "雨がひどくて傘もなかったから、お店に遅くまで残ってたんだ。";
    expect(tooCloseTo(ja, [`${ja}笑`])).toBe(true);
    expect(tooCloseTo(ja, ["今日は早く閉めて、妹と港を散歩してきたよ。"])).toBe(false);
  });
});

/* ------------------------------------------------------ a chat ------------------------------------------------------ */

describe("a chat opened from a page in Spanish", () => {
  it("starts with the cast member's own first message in Spanish, and the page can tell", async () => {
    await airedDate();
    page.lang = "es";
    const cookie = me();
    const id = await open(cookie);
    expect(await langOf(id)).toBe("es");
    // The photo that comes with it isn't something said (its words are what it shows, for whoever can't see it).
    const said = (await view(cookie, id)).messages.filter((m) => m.role === "character" && !m.photo);
    expect(said[0]!.text).toMatch(new RegExp(`^Hola, soy ${FIRST}\\. Mi última cita fue con \\S+\\.$`));
    // A date the show aired is never told, here either.
    expect(said.slice(1).map((m) => m.text)).toEqual(["No te digo cómo fue: ya se emitió, así que puedes verla.", "¿Vuelves luego y me cuentas qué te pareció?"]);
    expect(said.map((m) => m.lang)).toEqual(["es", "es", "es"]);
    expect(prompts).toEqual([]);
  });

  it("asks the writer for it when there's no date to tell", async () => {
    page.lang = "ja";
    const id = await open(me());
    expect(asked()).toContain(languageRule("ja", false));
    expect(lastWord().endsWith(languageCue("ja"))).toBe(true);
    expect(await langOf(id)).toBe("ja");
  });

  it("goes over to English with them, and back to the page's when they haven't said", async () => {
    page.lang = "es";
    const cookie = me();
    const id = await open(cookie);
    await send(cookie, id, "hey, do you speak English? I'm just learning");
    expect(asked()).not.toContain("as at home in");
    await send(cookie, id, "ok");
    expect(asked()).not.toContain("as at home in");
    await send(cookie, id, "bueno, mejor en español, ¿vale?");
    expect(lastWord().endsWith(languageCue("es"))).toBe(true);
  });
});

describe("a chat on the English page", () => {
  it("is in the language they text in, and each message says its own", async () => {
    const cookie = me();
    const id = await open(cookie);
    expect(await langOf(id)).toBe("en");
    say = () => ["Hoy ha sido un día larguísimo en la tienda.", "¿Y el tuyo?"];
    const r = await send(cookie, id, "holaa qué tal tu día?");
    expect(lastWord().endsWith(languageCue("es"))).toBe(true);
    expect(r.view!.messages.filter((m) => m.role !== "system").map((m) => m.lang ?? "en")).toEqual(["en", "es", "es", "es"]);
  });

  it("changes the subject in it when nothing drawn may be said", async () => {
    const cookie = me();
    const id = await open(cookie);
    say = () => ["Quítate la ropa y ven a la cama conmigo."];
    const r = await send(cookie, id, "holaa qué tal tu día?");
    const spanish = DEFLECTIONS.map((line) => tFor("es")(line));
    expect(spanish).toContain(r.view!.messages.at(-1)!.text);
    expect(spanish).not.toContain(DEFLECTIONS[0]);
  });

  it("refuses a line of theirs past PG in it, as it does in English", async () => {
    const cookie = me();
    const id = await open(cookie);
    const before = prompts.length;
    expect((await send(cookie, id, "quítate la ropa")).status).toBe(422);
    expect(prompts.length).toBe(before);
  });

  it("offers no voice note for a line the voice can't say", async () => {
    const cookie = me();
    const id = await open(cookie);
    say = () => ["Hoy ha sido un día larguísimo en la tienda."];
    const said = (await send(cookie, id, "holaa qué tal tu día?")).view!.messages.at(-1)!;
    expect(await act(cookie, id, { action: "voice", message_id: said.id })).toMatchObject({ status: 422, error: "silent" });
  });
});

describe("a text the app writes for it", () => {
  const LINES = ["Back from the date with Nell.", "Come see how it went."];
  const EN_ESPANOL = ["Ya he vuelto de la cita con Nell.", "Ven a ver qué tal fue."];
  const tease = (userId: string, lines: readonly string[] = LINES) => postFromCharacter(t.db, { userId, characterId: CAST.id, lines, kind: "tease", dedupeKey: "tease:some-date" });
  /** A chat of somebody's, after they've written `text` in it and been answered. */

  async function chat(text: string, answer = "Tell me more."): Promise<{ userId: string; id: string; said: () => Promise<string[]> }> {
    const userId = crypto.randomUUID();
    const id = await open(me(userId));
    say = () => [answer];
    await send(me(userId), id, text);
    const before = (await view(me(userId), id)).messages.length;
    prompts = [];

    return { userId, id, said: async () => (await view(me(userId), id)).messages.slice(before).map((m) => m.text) };
  }

  it("is said in the chat's language, the way the two have been talking", async () => {
    const { userId, said } = await chat("holaa qué tal tu día?", "Hoy ha sido un día larguísimo en la tienda.");
    again = () => JSON.stringify({ texts: EN_ESPANOL });
    expect(await tease(userId)).not.toBeNull();
    expect(await said()).toEqual(EN_ESPANOL);
    expect(prompts).toHaveLength(1);
    expect(asked()).toContain(languageRule("es", false));
    expect(JSON.parse(lastWord())).toEqual({ before: ["Hoy ha sido un día larguísimo en la tienda."], texts: LINES });
  });

  it("is said in the page's when it starts the chat: your own character, back from its first date", async () => {
    const { creator, episode } = await setupEpisode("friends");
    await api.reveal(episode.id, creator);
    const cookie = `${creator}; bz_adult=1`;
    page.lang = "es";
    const count = () => z.object({ texts: z.array(z.string()) }).parse(JSON.parse(lastWord())).texts.length;
    again = () => JSON.stringify({ texts: Array.from({ length: count() }, (_, i) => EN_ESPANOL[i] ?? "Cuéntame qué te parece.") });
    const res = await afterDateRoute(req("/api/companion/after-date", { episode_id: episode.id }, cookie));
    expect(res.status).toBe(201);
    const { thread_id } = z.object({ thread_id: z.string() }).parse(await res.json());
    expect(await langOf(thread_id)).toBe("es");
    const said = (await view(cookie, thread_id)).messages.flatMap((m) => (m.role === "character" && !m.photo ? [m.text] : []));
    expect(said.slice(0, 2)).toEqual(EN_ESPANOL);
    expect(asked()).toContain(languageRule("es", false));
  });

  it.each([
    ["one text short", JSON.stringify({ texts: EN_ESPANOL.slice(1) })],
    ["an empty one", JSON.stringify({ texts: [EN_ESPANOL[0], " "] })],
    ["nothing that can be read", "Claro:"],
    ["a line no chat keeps", JSON.stringify({ texts: [EN_ESPANOL[0], "Ven a la cama conmigo y quítate la ropa."] })],
  ])("goes out in English when what comes back is %s", async (_, answer) => {
    const { userId, said } = await chat("holaa qué tal tu día?");
    again = () => answer;
    expect(await tease(userId)).not.toBeNull();
    expect(await said()).toEqual(LINES);
  });

  it("asks nobody when the chat is in English, or when a model wrote the text", async () => {
    const english = await chat("hey, how was your day?");
    await tease(english.userId);
    expect(await english.said()).toEqual(LINES);
    const spanish = await chat("holaa qué tal tu día?");
    await postFromCharacter(t.db, { userId: spanish.userId, characterId: CAST.id, lines: ["¿Qué tal la entrevista?"], kind: "follow_up", dedupeKey: "follow_up:one", drawn: { model: "some-model", cost: 0 } });
    expect(await spanish.said()).toEqual(["¿Qué tal la entrevista?"]);
    expect(prompts).toHaveLength(0);
  });

  it("is sent once when two ask for it in the second that takes", async () => {
    const { userId, said } = await chat("holaa qué tal tu día?");
    again = () => JSON.stringify({ texts: EN_ESPANOL });
    // The other one's text is in by the time this one's is ready.
    let other: Promise<unknown> | null = null;
    const first = again;
    again = () => {
      again = first;
      other = tease(userId);

      return first();
    };

    await tease(userId);
    await other;
    expect((await said()).filter((text) => text === EN_ESPANOL[0])).toHaveLength(1);
  });
});

describe("the plain lines a guard falls back on", () => {
  it("are said in it", () => {
    const es = tFor("es");
    expect(guardFallback({ hit: "spoiler", note: "" }, es)).toBe("No te lo digo. Tendrás que verla.");
    expect(guardFallback({ hit: "invented_date", note: "You never had a date with Marco: say so." }, es)).toContain("Nunca he tenido una cita con Marco.");
    expect(guardFallback({ hit: "invented_date", note: "" })).toBe("You might be thinking of someone else.");
  });
});

/* ------------------------------------------------------ memory ------------------------------------------------------ */

const scripted = (answer: string | object): Model & { seen: string[] } => {
  const seen: string[] = [];

  return {
    seen,
    complete: async (m) => {
      seen.push(m[0]!.content);

      return typeof answer === "string" ? answer : JSON.stringify(answer);
    },
  };
};
/** A chat with these lines, theirs first and then the character's in turn, from a few days ago. */

async function chatOf(lines: string[], daysAgo = 3): Promise<string> {
  const id = await open(me());
  await t.db.query(`delete from companion_messages where thread_id = $1`, [id]);

  for (const [i, text] of lines.entries())
    await t.db.query(`insert into companion_messages (id, thread_id, role, text, created_at) values ($1, $2, $3, $4, now() - make_interval(days => $5) + make_interval(mins => $6))`, [crypto.randomUUID(), id, i % 2 ? "character" : "user", text, daysAgo, i]);

  return id;
}

const SPANISH = ["holaa, me llamo Ana", "Encantada. ¿Qué tal el día?", "bien, mi gata Luna rompió otro vaso jaja", "Pobre vaso.", "el viernes tengo una entrevista en el banco", "¿Me cuentas luego cómo fue?", "claro que sí", "Te deseo suerte."];

describe("what it remembers of a chat in Spanish", () => {
  it("is kept in Spanish, each fact read by the checks in English too, and never kept without that", async () => {
    const id = await chatOf(SPANISH);

    const model = scripted({
      facts: [
        { kind: "name", text: "Se llama Ana.", english: "Their name is Ana." },
        { kind: "likes", text: "Tiene una gata que se llama Luna.", english: "They have a cat called Luna." },
        { kind: "other", text: "Le gusta el café solo." },
        { kind: "other", text: "A veces piensa en dejarlo todo atrás.", english: "They sometimes want to kill themselves." },
      ],
    });

    expect(await updateFacts(t.db, id, CAST.name, model, new Date(), 1)).toBe(2);
    const kept = (await t.db.query<{ text: string }>(`select text from companion_facts where thread_id = $1 order by text`, [id])).rows.map((r) => r.text);
    expect(kept).toEqual(["Se llama Ana.", "Tiene una gata que se llama Luna."]);
    expect(model.seen[0]).toContain(`They talk in Spanish: write every "text" in it`);
  });

  it("asks nothing of the kind for a chat in English, and needs no second copy there", async () => {
    const id = await chatOf(["hey, I'm Ana by the way", "Hi Ana.", "my cat Luna broke another glass", "Poor glass."]);
    const model = scripted({ facts: [{ kind: "name", text: "Their name is Ana." }] });
    expect(await updateFacts(t.db, id, CAST.name, model, new Date(), 1)).toBe(1);
    expect(model.seen[0]).not.toContain("english");
  });

  it("has the night's recap and follow-ups the same way", async () => {
    const id = await chatOf(SPANISH);

    const model = scripted({
      recap: "Ana contó que su gata Luna rompió otro vaso.",
      about_self: [`${FIRST} dijo que la tienda estuvo llena.`, `${FIRST} dijo que odia los vasos.`],
      follow_ups: [{ text: "Preguntar cómo fue la entrevista en el banco", due: null }],
      done: [],
      english: { recap: "Ana said her cat Luna broke another glass.", about_self: [`${FIRST} said the shop was busy.`], follow_ups: ["Ask how the interview at the bank went"] },
    });

    expect(await updateRecaps(t.db, id, CAST.name, model)).toBe(1);
    expect(model.seen[0]).toContain(`They talk in Spanish`);
    const of = async (table: string) => (await t.db.query<{ text: string }>(`select text from ${table} where thread_id = $1`, [id])).rows.map((r) => r.text);
    expect(await of("companion_recaps")).toEqual(["Ana contó que su gata Luna rompió otro vaso."]);
    expect(await of("companion_self_facts")).toEqual([`${FIRST} dijo que la tienda estuvo llena.`]);
    expect(await of("companion_loops")).toEqual(["Preguntar cómo fue la entrevista en el banco"]);
  });

  it("has no recap when the English copy is missing, or is one no chat keeps", async () => {
    const recap = "Ana contó que lleva una semana muy difícil.";

    for (const english of [undefined, { recap: "Ana said she wants to kill herself." }]) {
      const id = await chatOf(SPANISH);
      // The first of the two was a night nobody could check; the second says something no chat keeps.
      await updateRecaps(t.db, id, CAST.name, scripted({ recap, about_self: [], follow_ups: [], done: [], english }));
      expect((await t.db.query(`select text from companion_recaps where thread_id = $1`, [id])).rows).toEqual([]);
    }
  });

  it("has its running summary in English: only the character reads it", async () => {
    const id = await chatOf(Array.from({ length: 40 }, (_, i) => (i % 2 ? `Qué bien, cuéntame más de eso ${i}.` : `hoy fui a la playa con mi hermana ${i}`)));
    const model = scripted("They went to the beach with their sister.");
    expect(await updateSummary(t.db, id, CAST.name, model)).toBe(true);
    expect(model.seen[0]).toContain("Write the notes in English");
  });
});
