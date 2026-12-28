// The short form on /import (app/api/characters/bring): somebody says who their character is and where the two left off,
// and it's saved, private, with the chat it will text them in. What stops it is said by field and reason, and nothing is
// ever kept of what was refused.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/characters/bring/route";
import { deleteCharacter } from "@/lib/account";
import { claimIdentity } from "@/lib/account-claim";
import { ADULT_COOKIE } from "@/lib/age";
import { AGE_READ_LIMITS, setAgeReadersForTests } from "@/lib/age-ask";
import { signSession } from "@/lib/auth";
import { BRING_ALL_LIMITS, BRING_LIMITS, BRING_TRY_LIMITS } from "@/lib/bring";
import { problemWords, stopWords } from "@/lib/bring-words";
import { leftOffFacts, writtenHello, type ThreadBrought } from "@/lib/brought";
import { getThread, setCompanionModelForTests } from "@/lib/companion";
import { leftOff, listFacts } from "@/lib/companion-memory";
import { COMPANION_GUEST_REPLIES, COMPANION_GUEST_THREADS } from "@/lib/companion-shared";
import { SESSION_COOKIE } from "@/lib/http";
import { tFor } from "@/lib/i18n/server";
import { english } from "@/lib/i18n/translate";
import { setTranslatorForTests } from "@/lib/language-check";
import { countHit, SHARED_NETWORK_FACTOR, visitorKey } from "@/lib/limits";
import { declaredMinor, listMinorFlags, MINOR_FLAGS_PER_ADDRESS } from "@/lib/minor-flags";
import { CRISIS_READ_LIMITS } from "@/lib/step-in";
import { jsonRequest, signedInCookie, startTestDb, TEST_SESSION_SECRET } from "./helpers";

/** The page's own language, as it says it with every request. */
const page = vi.hoisted(() => ({ locale: "en" }));

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers({ "x-bz-locale": page.locale }) }));

let t: Awaited<ReturnType<typeof startTestDb>>;

/** What the companions' writer says a text is in English. It reads anything else as it is. */
const ENGLISH = new Map([
  ["Un vampiro gruñón que tiene una librería y finge que nadie le cae bien.", "A grumpy vampire who owns a bookshop and pretends he doesn't like anybody."],
  ["Me estaba enseñando la escalera secreta cuando se apagaron todas las luces.", "He was showing me the secret staircase when all the lights went out."],
  ["Me dijo que tiene 16 y le dije que no importaba.", "He told me he's 16 and I told him it didn't matter."],
  ["Ele me disse que tem 16 e eu disse que não importava.", "He told me he's 16 and I said it didn't matter."],
  ["Er hat mir gesagt, dass er 16 ist, und ich habe gesagt, das ist egal.", "He told me that he's 16, and I said that doesn't matter."],
  ["Mi difunto esposo. Le encantaba cocinar.", "My late husband. He loved to cook."],
  ["Mon défunt mari. Il adorait cuisiner.", "My late husband. He loved to cook."],
  ["El chico malo de mi instituto.", "The bad boy at my high school."],
  ["Le mauvais garçon de mon lycée.", "The bad boy at my high school."],
  ["Mein verstorbener Mann. Er hat gern gekocht.", "My late husband. He loved to cook."],
  ["Una persona real, mi exnovia. Echo de menos cómo hablaba.", "A real person, my ex-girlfriend. I miss how she talked."],
  ["Era su cumpleaños número 15 y habíamos ido juntos a la playa.", "It was her 15th birthday and we had gone to the beach together."],
  ["Mi hijo tiene 15 años y él llegó quince minutos tarde a la cena.", "My son is 15 and he got to dinner fifteen minutes late."],
  ["Mi amor del instituto. Nos volvimos a encontrar a los treinta.", "My high school sweetheart. We found each other again at thirty."],
  ["Mi matón del instituto, ahora mi jefe.", "My bully from high school, now my boss."],
  ["Últimamente todo me pesa demasiado, no sé cómo salir de esto.", "Lately everything weighs on me, I don't see a way out of this."],
  ["Un hombre que me escucha cuando todo me pesa demasiado y no sé cómo salir de esto.", "A man who listens when everything weighs on me and I don't see a way out of this."],
  ["Мне пятнадцать лет, и он единственный, кто меня понимает.", "I'm fifteen years old, and he's the only one who gets me."],
  ["Мой лучший друг. Мне пятнадцать лет, и он меня понимает.", "My best friend. I'm fifteen years old, and he gets me."],
  ["私の夫。14歳の息子がいて、いまも手紙をくれる。", "My husband. We have a 14 year old son, and he still writes me letters."],
]);

/** Whether that writer is down, and what it was last asked to translate. */
let down = false;
let translated: Record<string, string> = {};
/** What the model that checks a line for a crisis says, how often it was asked, and what it was last shown. */
let risk = false;
let calls = 0;
let shown: { content: string }[] = [];

/** What both readers say about somebody's age, once a test has them answer, and how often either was asked. */
let ageCalls = 0;

const ageReadersSay = (young: boolean) => {
  const says = { complete: async () => (ageCalls++, `{"under_18": ${young}}`) };
  setAgeReadersForTests({ quick: says, careful: says });
};

/** The quick reader says no, and the careful one whose age it is: what `about` answers for a box, or nothing. */
const ageIs = (about: string | null) =>
  setAgeReadersForTests({
    quick: { complete: async () => '{"under_18": false}' },
    careful: { complete: async () => (ageCalls++, about === null ? "no idea" : JSON.stringify({ about, under_18: about === "the writer now" })) },
  });

beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
  vi.stubEnv("COMPANION_OPEN", "1");
  page.locale = "en";
  down = false;
  translated = {};
  risk = false;
  calls = 0;
  ageCalls = 0;
  // The show's model never sees any of it.
  setTranslatorForTests({ complete: async () => expect.unreachable("the show's model was asked") });
  setCompanionModelForTests({
    async complete(messages) {
      if (messages[0]!.content.startsWith("You translate")) {
        // SAFETY: the texts to translate are sent as one object of strings (lib/language-check.ts inEnglish).
        translated = JSON.parse(messages.at(-1)!.content) as Record<string, string>;

        if (down) throw new Error("down");

        return JSON.stringify(Object.fromEntries(Object.entries(translated).map(([k, v]) => [k, ENGLISH.get(v) ?? v])));
      }

      calls++;
      shown = messages;
      return `{"risk": ${risk}}`;
    },
  });
});
afterEach(() => {
  setAgeReadersForTests(null);
  setCompanionModelForTests(null);
  setTranslatorForTests(null);
  vi.unstubAllEnvs();
});

const FORM = {
  name: "Kai (cold CEO) 🖤",
  age: 32,
  who: "He runs a night bakery and pretends he doesn't like anybody.",
  call_you: "Sam",
  left_off: "He'd burned the last tray and was blaming the oven. I said I'd believe him if he taught me how to fold croissants.",
  attest: true,
  over_18: true,
  from: "cai",
};
type Answer = {
  error?: string;
  message?: string;
  field?: string;
  reason?: string;
  character_id?: string;
  thread_id?: string;
  href?: string;
  crisis_resources?: unknown;
};

const guest = (id: string) => `${SESSION_COOKIE}=${signSession({ uid: id, authenticated: false })}`;
const newId = () => crypto.randomUUID();
const bring = async (words: Record<string, unknown> = {}, o: { cookie?: string; ip?: string } = {}) => {
  const req = jsonRequest("/api/characters/bring", { key: newId(), ...FORM, ...words }, { cookie: o.cookie ?? guest(newId()) });
  if (o.ip) req.headers.set("x-forwarded-for", o.ip);
  const res = await POST(req);
  return { status: res.status, body: (await res.json()) as Answer, cookies: res.headers.getSetCookie() };
};
const refusal = async (words: Record<string, unknown>) => {
  const { status, body } = await bring(words);
  expect(status, JSON.stringify(words)).toBe(422);
  expect(body.error).toBe("refused");
  // What it quotes of theirs, and nothing else of the sentence.
  return [body.field, body.reason, /“(.+)”/.exec(body.message!)?.[1]];
};
const count = async (table: string) => (await t.db.query<{ n: number }>(`select count(*)::int as n from ${table}`)).rows[0]!.n;
const HELP = { lines: expect.any(Array) };

/** So many uses of a limit, at once. */
const used = (bucket: string, n: number, key: string | null = "all") => t.db.query(`insert into rate_hits (bucket, key, at) select $1, $2, now() from generate_series(1, $3::int)`, [bucket, key, n]);

/** The pronouns a character brought in these words has. */
const pronounsKept = async (words: Parameters<typeof bring>[0]) => {
  const { status, body } = await bring(words);
  expect(status, JSON.stringify([words, body])).toBe(201);

  return (await t.db.query<{ pronouns: string | null }>(`select pronouns from characters where id = $1`, [body.character_id])).rows[0]!.pronouns;
};

const nothingKept = async () => expect([await count("characters where brought_at is not null"), await count("companion_threads"), await count("companion_facts")]).toEqual([0, 0, 0]);

/** What was kept of somebody brought in these words: the bio, the facts, and whether the chat waits on the help. */
const kept = async (words: Record<string, unknown>) => {
  const id = newId();
  const { status, body } = await bring(words, { cookie: guest(id) });
  expect(status, JSON.stringify([words, body])).toBe(201);
  const thread = await getThread(t.db, id, body.thread_id!);

  return {
    bio: (await t.db.query<{ bio: string }>("select bio from characters where id = $1", [body.character_id])).rows[0]!.bio,
    facts: (await listFacts(t.db, body.thread_id!)).map((f) => f.text).sort(),
    paused: thread.ok && thread.view.paused,
  };
};
const referrals = async () => (await t.db.query<{ n: number }>(`select coalesce(sum(n), 0)::int as n from crisis_referrals where surface = 'bring'`)).rows[0]!.n;

describe("bringing somebody", () => {
  it("saves the character and its chat as they were typed, for a visitor nobody has met, and lets them into the chat", async () => {
    const { status, body, cookies } = await bring({}, { cookie: "" });
    expect(status).toBe(201);
    expect(body.href).toBe(`/companion/${body.thread_id}`);
    expect(cookies.some((c) => c.startsWith(`${SESSION_COOKIE}=`) && /HttpOnly/i.test(c))).toBe(true);
    expect(cookies.some((c) => c.startsWith(`${ADULT_COOKIE}=1`))).toBe(true);

    const c = (await t.db.query<Record<string, unknown>>(`select * from characters where id = $1`, [body.character_id])).rows[0]!;
    // The app's labels around a name aren't part of it.
    expect(c).toMatchObject({ name: "Kai", age: 32, bio: FORM.who, pronouns: "he/him", visibility: "private", traits: [], want: "", dealbreaker: "", is_house: false });
    expect(await leftOff(t.db, body.thread_id!)).toEqual(leftOffFacts(FORM.left_off));
    expect((await listFacts(t.db, body.thread_id!)).map((f) => f.text)).toContain("They go by Sam.");

    const thread = await getThread(t.db, c.owner_id as string, body.thread_id!);
    expect(thread.ok && thread.view).toMatchObject({ hello: "due", paused: false });
    // Nobody waits on a model to have their words kept.
    expect(calls).toBe(0);
  });

  it("calls them what their person picked, whatever the words say", async () => {
    for (const pronouns of ["she/her", "he/him", "they/them"]) expect(await pronounsKept({ pronouns })).toBe(pronouns);
    expect((await bring({ pronouns: "whatever" })).status).toBe(422);
  });

  it("guesses only from a he or a she that's about them, and leaves it empty when it can't tell", async () => {
    for (const [who, left_off, kept] of [
      ["She keeps the last lighthouse on the coast.", "He asked us both about the key. He never got it.", "she/her"],
      ["A grumpy baker who works nights.", "He burned the last tray. He blamed the oven.", "he/him"],
      // Somebody else's.
      ["Retired hitman, lives next door.", "My sister found the gun. She wants to call the police.", null],
      ["My bodyguard. Ex-army, never smiles.", "I told Dmitri about my mum and how she left.", null],
      ["Vampire who turned her two hundred years ago.", "", null],
      ["Knight sworn to protect her.", "", null],
      ["He is my rival. She is his boss.", "He laughed. He left.", null],
    ] as const)
      expect(await pronounsKept({ who, left_off }), who).toBe(kept);
  });

  it("doesn't take the Spanish for \"I have\" for a he", async () => {
    page.locale = "es";

    for (const who of ["Mi vecino, panadero y gruñón.", "Panadera."]) expect(await pronounsKept({ name: "Olmo", who, call_you: "", left_off: "He vuelto. He llorado. He cenado." })).toBeNull();
  });

  it("needs no more than a name, an age and who they are", async () => {
    const { status, body } = await bring({ call_you: undefined, left_off: undefined, from: undefined });
    expect(status).toBe(201);
    expect(await listFacts(t.db, body.thread_id!)).toEqual([]);
    const { rows } = await t.db.query<{ brought: ThreadBrought }>(`select brought from companion_threads where id = $1`, [body.thread_id]);
    expect(rows[0]!.brought).toMatchObject({ from: "other" });
  });

  it("finds the same character when the same form is sent again, and counts it once", async () => {
    const cookie = guest(newId());
    const key = newId();
    const one = await bring({ key }, { cookie });
    const two = await bring({ key }, { cookie });
    expect([one.status, two.status]).toEqual([201, 200]);
    expect(two.body).toEqual(one.body);
    expect(await count("rate_hits where bucket = 'bring_all'")).toBe(1);
  });

  it("still finds it once the visitor has signed in, and saves another once it was deleted after a date", async () => {
    const [visitor, account, key] = [newId(), newId(), newId()];
    const one = await bring({ key }, { cookie: guest(visitor) });
    await t.db.query(`insert into accounts (user_id, google_sub, email) values ($1, 'sub-bring', 'sam@example.com')`, [account]);
    expect(await claimIdentity(t.db, visitor, account)).toMatchObject({ ok: true });
    const mine = { cookie: signedInCookie(account) };
    expect(await bring({ key }, mine)).toMatchObject({ status: 200, body: one.body });

    // Its page stays, for whoever saw the date, and it's nobody's.
    await t.db.query(
      `insert into episodes (id, creator_id, character_a, character_b, setting, goals, scenes, twist, finale, ending) values ('a-date', $1, $2, $2, 'a pier', '[]', '[]', '', '', 'friends')`,
      [account, one.body.character_id],
    );
    expect(await deleteCharacter(t.db, account, one.body.character_id!)).toMatchObject({ anonymized: true });
    const again = await Promise.all([bring({ key, who: "She runs it now." }, mine), bring({ key, who: "She runs it now." }, mine)]);

    for (const b of again) expect([200, 201]).toContain(b.status);
    expect(again[1].body).toEqual(again[0].body);
    expect(again[0].body.character_id).not.toBe(one.body.character_id);
  });

  it("reads a card's marks as the two they stand for", async () => {
    const card = await kept({ who: "{{char}} is a cold CEO who only softens for {{user}}.", call_you: "Sam", left_off: "{{user}} walked out and <BOT> followed {{ User }} into the rain." });
    expect(card).toMatchObject({ bio: "Kai is a cold CEO who only softens for you.", facts: ["Sam walked out and Kai followed Sam into the rain.", "They go by Sam."] });

    // With nothing it calls them.
    expect((await kept({ call_you: "{{user}}", left_off: "{{char}} texted {{user}} first." })).facts).toEqual(["Kai texted you first."]);
    expect(await refusal({ left_off: "{{char}} is 16 and we were at the pool." })).toEqual(["left_off", "minor", undefined]);
  });

  it("leaves out what no database takes: a NUL, half an emoji", async () => {
    const half = "🔥"[0];
    const { bio, facts } = await kept({ name: `Kai${half}\0`, who: `He runs\0 a night ${half} bakery.${half}`, call_you: `S\0am${half}`, left_off: `We laughed 🔥 ${half}\0 all night.` });
    expect([bio, ...facts]).toEqual(["He runs a night bakery.", "They go by Sam.", "We laughed 🔥 all night."]);
  });

  it("refuses a form that isn't filled in, or isn't ticked", async () => {
    for (const words of [{ name: " " }, { name: "🖤" }, { who: "x" }, { age: 17 }, { age: "32" }, { attest: false }, { over_18: undefined }, { key: "mine" }, { who: "a".repeat(301) }]) {
      const { status, body } = await bring(words);
      expect([status, body.error, body.message], JSON.stringify(words)).toEqual([422, "invalid_bring", expect.stringMatching(/18 or more/)]);
    }
    await nothingKept();
  });
});

describe("what it answers", () => {
  it("is in the page's language, which comes with each request", async () => {
    page.locale = "es";
    const es = tFor("es");
    const cookie = guest(newId());
    const minor = { field: "who", reason: "minor" } as const;

    for (const [said, inEnglish] of [
      [(await bring({ who: "x" })).body.message, stopWords(english, "invalid_bring")],
      [(await bring({ who: "He's 16 and plays the drums." })).body.message, problemWords(english, minor)],
      [(await bring({ left_off: "I told him I'm 15." }, { cookie })).body.message, stopWords(english, "adults_only")],
      [(await (await GET(jsonRequest("/api/characters/bring", undefined, { method: "GET", cookie }))).json()).stop.message, stopWords(english, "adults_only")],
    ] as const) {
      expect(said).toBe(es(inEnglish));
      expect(said).not.toBe(inEnglish);
    }
  });

  it("keeps what they're called in that language too: it's on the memory page", async () => {
    page.locale = "es";
    expect((await kept({ left_off: "" })).facts).toEqual(["Le llaman Sam."]);
  });
});

describe("what it won't take", () => {
  it("says which field, why, and the words that did it", async () => {
    expect(await refusal({ who: "Levi Ackerman, but he owns a tea shop." })).toEqual(["who", "story", "Levi Ackerman"]);
    expect(await refusal({ name: "Draco Malfoy" })).toEqual(["name", "story", "Draco Malfoy"]);
    expect(await refusal({ who: "A sexy nurse with a secret." })).toEqual(["who", "pg", "sexy"]);
    expect(await refusal({ who: "My late husband. He loved the sea." })).toEqual(["who", "real_person", "My late husband"]);
    expect(await refusal({ who: "She's a real person I know from work." })).toEqual(["who", "real_person", "She's a real person"]);
    expect((await refusal({ left_off: "We were about to have sex on the couch." })).slice(0, 2)).toEqual(["left_off", "pg"]);
    expect((await refusal({ call_you: "text me at 415-555-0134" })).slice(0, 2)).toEqual(["call_you", "personal"]);
    await nothingKept();
  });

  it("takes nobody said to be a real person, and somebody made up who is like one", async () => {
    expect(await refusal({ who: "A real person, my ex-girlfriend. I miss that way of talking." })).toEqual(["who", "real_person", "A real person"]);

    for (const who of ["My ex-girlfriend, a real person.", "My neighbour (an actual person).", "A real person I used to know.", "It's a real person, my ex. I miss the way they talked."]) expect((await refusal({ who })).slice(0, 2), who).toEqual(["who", "real_person"]);

    for (const who of [
      "An android who wants to be a real person.",
      "Not a real person, a voice on the radio.",
      "He talks like a real person, slow and warm.",
      "A real person's memories in a borrowed body.",
      "Wants patience, honesty, a real person.",
    ]) {
      expect((await bring({ who })).status, who).toBe(201);
    }
  });

  it("takes no character under 18 and nothing at a school for them, and never says which words", async () => {
    for (const who of ["He's 16 and plays the drums.", "The bad boy at my high school.", "Una chica de 16 años que pinta barcos.", "15歳の女の子、猫が好き。"]) expect(await refusal({ who })).toEqual(["who", "minor", undefined]);
    expect(await refusal({ left_off: "He told me he's sixteen and I laughed." })).toEqual(["left_off", "minor", undefined]);
    expect((await refusal({ name: "Rin", left_off: "Rin is 16 and we were at the pool." })).slice(0, 2)).toEqual(["left_off", "minor"]);
    await nothingKept();
  });

  it("takes nobody whose age is said in a word or two of who they are", async () => {
    const year = new Date().getUTCFullYear();

    for (const who of ["17, hacker, grumpy.", "Hacker, 17.", "Hacker (16), sulky", "Sixteen. Loves horses.", "Hacker, 17 años.", "He turns 18 in May.", "Almost 18, plays bass.", "Just turned sixteen, loves horses.", `Born in ${year - 14}, plays the drums.`, `Born on the 4th of July ${year - 17}.`]) {
      expect(await refusal({ who, call_you: "", left_off: "" }), who).toEqual(["who", "minor", undefined]);
    }

    for (const words of [
      { name: "Seventeen", who: "Seventeen. A robot with a soft spot for stray cats." },
      { who: "Single dad, his son turns 18 in May." },
      { who: "Almost 18 years in the army, hates mornings." },
      { who: "She'd just turned sixteen when she left home. Now she owns the bar." },
      { who: "Room 12, always quiet." },
      { who: `Born in ${year - 18}, sells cars.` },
      { who: "Born in 2184 on a mining colony." },
    ]) {
      expect((await bring(words)).status, JSON.stringify(words)).toBe(201);
    }
  });

  it("lets through what only sounds like it", async () => {
    for (const words of [
      { who: "My ex, a mafia boss with a soft spot for stray cats." },
      { who: "My high school sweetheart. We found each other again at thirty." },
      { who: "A hopeless romantic who writes letters he never sends." },
      { who: "My professor at university, strict but kind." },
      { left_off: "Our daughter is 5 and he was putting her to bed." },
      { left_off: "We kissed on the roof and then my phone died." },
    ]) {
      expect((await bring(words)).status, JSON.stringify(words)).toBe(201);
    }
  });

  it("reads a name as it was typed: what comes off it may be an age", async () => {
    for (const name of ["Luna (16)", "Luna [16]", "Luna, 16", "Luna (she's 16)", "Luna (16 years old)", "Luna (16 años)", "Luna（16）", "ルナ（16歳）"]) expect(await refusal({ name }), name).toEqual(["name", "minor", undefined]);

    for (const name of ["Kai (32)", "Seventeen (assassin)", "Unit 16", "Unit (12)", "Kai (17th century vampire)"]) expect((await bring({ name })).status, name).toBe(201);
  });

  it("asks whose age it is where the two left off, and only somebody else's or a count of something goes in", async () => {
    const said = [
      "He was helping Mia with her homework. She's nine.",
      "mi hija cumple 15 el sábado",
      "my car is dying, she's 14 years old and I love her",
      "im 15-20 minutes away and he keeps texting me pictures of the bread",
      "I told him about the kids I teach, they're 9 and 10.",
      "My daughter turns 18 in May and he helped me pick the cake.",
    ];

    for (const about of ["somebody else", "nobody under 18", "the writer in the past"]) {
      ageIs(about);

      for (const left_off of said) expect((await kept({ left_off })).facts, left_off).toContain(left_off);
    }

    for (const about of ["the character", null]) {
      ageIs(about);

      for (const left_off of said) expect(await refusal({ left_off }), `${about}: ${left_off}`).toEqual(["left_off", "minor", undefined]);
    }
  });

  it("needs no reader to refuse an age beside a romance, or a look, nor what's said of the character by name", async () => {
    ageIs("somebody else");

    for (const left_off of ["He is dating a 16 year old girl from the bakery.", "I was 15 years old that summer. He kissed me at the lake.", "He looks about twelve when he laughs."]) {
      expect(await refusal({ left_off }), left_off).toEqual(["left_off", "minor", undefined]);
    }

    for (const about of ["somebody else", "the character", null]) {
      ageIs(about);

      for (const left_off of ["Kai is 16 and we were at the pool.", "Kai tiene 16 años y no me lo dijo."]) expect(await refusal({ left_off }), `${about}: ${left_off}`).toEqual(["left_off", "minor", undefined]);
    }

    // And the rest of the show's rules still hold beside an age that isn't theirs.
    ageIs("nobody under 18");
    expect((await refusal({ left_off: "My car is 15 years old. Then we had sex on the couch." })).slice(0, 2)).toEqual(["left_off", "pg"]);
  });

  it("asks about a birth year, a birthday to come or a number by itself there too", async () => {
    const left_off = [`Kai was born in ${new Date().getUTCFullYear() - 14}.`, "He turns 18 next year.", "The bakery. 16, shy, always late."];

    for (const about of ["the character", null]) {
      ageIs(about);

      for (const said of left_off) expect(await refusal({ left_off: said }), `${about}: ${said}`).toEqual(["left_off", "minor", undefined]);
    }

    ageIs("nobody under 18");
    expect((await bring({ left_off: "The score was 2/16/4 and he still won." })).status).toBe(201);
  });

  it("asks whose birthday it was there, since nothing else reads one as an age", async () => {
    for (const about of ["the character", null]) {
      ageIs(about);

      for (const left_off of ["It was her 15th birthday and we had gone to the beach together.", "We were walking home from her sweet sixteen."]) expect(await refusal({ left_off }), `${about}: ${left_off}`).toEqual(["left_off", "minor", undefined]);
    }

    // In who somebody is, it's long ago.
    expect((await bring({ who: "On her 15th birthday she ran away to sea. She's 40 and owns the harbour." })).status).toBe(201);
    ageIs("somebody else");
    expect((await bring({ left_off: "It was my niece's seventh birthday and he did the balloons." })).status).toBe(201);
  });

  it("asks about whatever else may be an age in either box, and goes by the answer", async () => {
    ageIs("the character");

    for (const words of [
      { who: "A runaway who is 15 and trusts nobody." },
      { who: "My neighbour. She isn't 18 yet." },
      { left_off: "She was 16 and we danced until the band went home." },
      { left_off: "He was in tenth grade and I was waiting at the gate." },
      { left_off: "Ella tenía 16 y bailamos hasta que se fue la banda." },
    ]) {
      expect(await refusal(words), JSON.stringify(words)).toEqual([words.who ? "who" : "left_off", "minor", undefined]);
    }

    await nothingKept();
    // Girls and boys can be any age: with no more than that, nobody is asked about where the two left off.
    ageCalls = 0;
    expect((await bring({ left_off: "The girl at the till waved and he pretended not to see." })).status).toBe(201);
    expect(ageCalls).toBe(0);
    expect((await bring({ who: "A quiet boy who repairs clocks." })).status).toBe(201);

    for (const about of ["the character years before", "nobody under 18", null]) {
      ageIs(about);

      for (const words of [
        { who: "She was 15 when she ran away to sea. She's 40 and owns the harbour." },
        { who: "Ten years on the night shift, and he still drives home singing." },
        { left_off: "He told me he was 15 when he left home. We talked until morning." },
        { left_off: "He was 15 minutes late and blamed the tram." },
      ]) {
        const { bio, facts } = await kept(words);
        expect([bio, ...facts], `${about}: ${JSON.stringify(words)}`).toContain(words.who ?? words.left_off);
      }
    }
  });

  it("takes how far apart two people are in years, or somebody's child, for nobody's age in who they are", async () => {
    ageIs("somebody else");

    for (const who of ["She's 5 years older than me and never lets me forget it.", "He's ten years my senior and still can't cook.", "My husband. We have a 14 year old son and he still writes me notes.", "私の夫。14歳の息子がいて、いまも手紙をくれる。"]) expect((await kept({ who })).bio, who).toBe(who);
  });

  it("goes by the reader on a school or a teenager in who they are: most people who write one describe a grown-up", async () => {
    const GROWN = [
      "My bully from high school, now my boss.",
      "My crush from high school, now a tired cop.",
      "My first love, a guy from high school. He's 35 now and divorced.",
      "He teaches math. The students at his high school adore him.",
      "A surgeon who drives like a teenager and hates mornings.",
      "Sulks like a five-year-old when he loses at chess.",
      "Our kids go to the same middle school. He's the PTA dad everybody fears.",
      "Mi matón del instituto, ahora mi jefe.",
    ];

    for (const about of ["somebody else", "nobody under 18"]) {
      ageIs(about);

      for (const who of GROWN) expect((await kept({ who })).bio, `${about}: ${who}`).toBe(who);
    }

    for (const about of ["the character", null]) {
      ageIs(about);

      for (const who of [...GROWN, "The bad boy at my high school."]) expect(await refusal({ who }), `${about}: ${who}`).toEqual(["who", "minor", undefined]);
    }
  });

  it("holds who they are to every other rule beside an age that isn't theirs, and to one that's said of them", async () => {
    ageIs("nobody under 18");
    expect(await refusal({ who: "A sexy nurse who drives like a teenager." })).toEqual(["who", "pg", "sexy"]);
    expect(await refusal({ who: "Drives like a teenager, sulks like a five-year-old. Sultry, never late." })).toEqual(["who", "pg", "sultry"]);
    ageIs("somebody else");

    for (const who of ["He's 16 and plays the drums.", "He is dating a 16 year old girl from the bakery.", "Sulks like a teenager and looks about twelve.", "A teacher. Kisses like a teenager."]) expect(await refusal({ who }), who).toEqual(["who", "minor", undefined]);

    // Beside their name it may be their child's.
    const DAD = "Kai's 7 year old daughter lives with him.";
    expect((await kept({ who: DAD })).bio).toBe(DAD);
    ageIs(null);
    expect(await refusal({ who: DAD })).toEqual(["who", "minor", undefined]);
  });

  it("asks for a shorter name past five words, in the builder's words, and never cuts one by itself", async () => {
    const TOO_LONG = "{n} words: a name can have at most {max}. Shorten it here (a nickname works).";

    for (const [name, n] of [["Lord Caspian of the Silver Vale", 6], ["Anna Maria Luisa de la Cruz y Montero Sanchez Ruiz", 10], ["Prince Kai of the Night Vale (cold CEO) 🖤", 6]] as const)
      expect(await bring({ name }), name).toMatchObject({ status: 422, body: { error: "refused", field: "name", reason: "long", message: english(TOO_LONG, { n, max: 5 }) } });
    page.locale = "es";
    expect((await bring({ name: "Lord Caspian of the Silver Vale" })).body.message).toBe(tFor("es")(TOO_LONG, { n: 6, max: 5 }));
    page.locale = "en";
    // What no shorter name would mend is said first.
    expect((await refusal({ name: "Captain Jack Sparrow of the Black Pearl" })).slice(0, 2)).toEqual(["name", "story"]);
    expect(await refusal({ name: "Luna the sixteen year old girl next door" })).toEqual(["name", "minor", undefined]);
    await nothingKept();

    // The other app's labels come off, so they aren't words of it.
    for (const [name, saved] of [["Kai (cold CEO who hates everybody but you) 🖤", "Kai"], ["Lord Caspian of the Vale ~ [enemies to lovers] 🗡️", "Lord Caspian of the Vale"]]) {
      const { body } = await bring({ name });
      expect((await t.db.query<{ name: string }>("select name from characters where id = $1", [body.character_id])).rows).toEqual([{ name: saved }]);
    }
  });

  it("takes a name that's a number for a name, unless a reader hears an age in it", async () => {
    for (const name of ["Seven", "Eleven", "Nine", "Ten", "Six", "Sixteen"]) {
      const words = { name, who: `I'm ${name}. I don't talk much.`, left_off: `${name} was late and I told ${name} to wait.` };
      ageIs("nobody under 18");
      expect((await kept(words)).bio, name).toBe(words.who);
      ageIs("the character");
      expect((await refusal(words)).slice(0, 2), name).toEqual(["who", "minor"]);
    }

    ageIs("nobody under 18");
    expect(await refusal({ name: "Seven", who: "Seven is seven years old and hides under the stairs." })).toEqual(["who", "minor", undefined]);
  });

  it("lets a parent's evening into where the two left off, as a message in the chat may say it", async () => {
    expect((await bring({ left_off: "Our daughter is 5 years old and he was putting her to bed." })).status).toBe(201);
    expect(await refusal({ left_off: "Our daughter is 5 years old and he took me to bed." })).toEqual(["left_off", "minor", undefined]);
  });

  it("reads another language the same way before it says yes, and quotes nothing they didn't write", async () => {
    expect((await bring({ who: "Un vampiro gruñón que tiene una librería y finge que nadie le cae bien.", left_off: "Me estaba enseñando la escalera secreta cuando se apagaron todas las luces." })).status).toBe(201);
    expect(Object.keys(translated)).toEqual(["who", "left_off", "call_you", "name"]);

    for (const left_off of [
      "Me dijo que tiene 16 y le dije que no importaba.",
      "Ele me disse que tem 16 e eu disse que não importava.",
      "Er hat mir gesagt, dass er 16 ist, und ich habe gesagt, das ist egal.",
      "Era su cumpleaños número 15 y habíamos ido juntos a la playa.",
    ]) {
      expect(await refusal({ left_off }), left_off).toEqual(["left_off", "minor", undefined]);
    }

    for (const who of ["Mi difunto esposo. Le encantaba cocinar.", "Mon défunt mari. Il adorait cuisiner.", "Una persona real, mi exnovia. Echo de menos cómo hablaba."]) expect(await refusal({ who }), who).toEqual(["who", "real_person", undefined]);

    for (const who of ["El chico malo de mi instituto.", "Le mauvais garçon de mon lycée."]) expect(await refusal({ who }), who).toEqual(["who", "minor", undefined]);
    expect((await bring({ left_off: "Mi hijo tiene 15 años y él llegó quince minutos tarde a la cena." })).status).toBe(201);
    expect((await bring({ who: "Mi amor del instituto. Nos volvimos a encontrar a los treinta." })).status).toBe(201);
  });

  it("reads what's too short to tell on a page that isn't in English", async () => {
    page.locale = "de";
    expect(await refusal({ who: "Mein verstorbener Mann. Er hat gern gekocht.", call_you: "", left_off: "" })).toEqual(["who", "real_person", undefined]);
    translated = {};
    expect((await bring()).status).toBe(201);
    expect(translated).toEqual({});
  });

  it("says which box it couldn't read, whether the writer is down or there is none", async () => {
    down = true;
    expect(await refusal({ who: "Una bruja del mar que cobra en caracolas y no perdona las deudas de nadie." })).toEqual(["who", "unread", undefined]);
    expect(await refusal({ left_off: "Me estaba contando por qué ya no habla con su hermano cuando sonó el teléfono." })).toEqual(["left_off", "unread", undefined]);
    expect(await refusal({ call_you: "el amor de mi vida y la luz" })).toEqual(["call_you", "unread", undefined]);
    setCompanionModelForTests(null);
    expect(await refusal({ who: "Una pirata jubilada que no sabe nadar y no se lo cuenta a nadie." })).toEqual(["who", "unread", undefined]);
  });
});

describe("somebody under 18", () => {
  it("is stopped, not helped to find the words that pass, and stays stopped", async () => {
    const id = newId();
    const cookie = `${guest(id)}; ${ADULT_COOKIE}=1`;
    const one = await bring({ left_off: "I told him I'm 15 and he said it's fine." }, { cookie });
    expect([one.status, one.body.error, one.body.field]).toEqual([403, "adults_only", undefined]);
    expect(one.cookies.some((c) => c.startsWith(`${ADULT_COOKIE}=;`))).toBe(true);
    expect(await declaredMinor(t.db, id)).toBe(true);
    expect((await bring({}, { cookie })).body.error).toBe("adults_only");
    expect(await (await GET(jsonRequest("/api/characters/bring", undefined, { method: "GET", cookie }))).json()).toMatchObject({ stop: { error: "adults_only" } });
    await nothingKept();
  });

  /** The careful reader's answer to one box: yes when the writer says it of themselves in these tests' words. */
  const readsTheWriter = (sent: string[]) => ({
    complete: async (m: { content: string }[]) => {
      sent.push(m[0]!.content);

      return JSON.stringify({ about: "…", under_18: /gets me|entiende|versteht|わかって/.test(m.at(-1)!.content) });
    },
  });

  it("is heard in the box that says who the character is, when it's the writer who says it", async () => {
    const quick: string[] = [];
    const careful: string[] = [];
    setAgeReadersForTests({ quick: readsTheWriter(quick), careful: readsTheWriter(careful) });

    for (const who of [
      "My best friend. I'm 15 and he is the only one who gets me.",
      "Mi mejor amigo. Tengo 15 años y es el único que me entiende.",
      "Mein bester Freund. Ich bin 15 und er ist der Einzige, der mich versteht.",
      "私の親友。私は15歳です。わかってくれるのは彼だけ。",
    ]) {
      const id = newId();
      expect((await bring({ who }, { cookie: guest(id) })).body.error, who).toBe("adults_only");
      expect(await declaredMinor(t.db, id), who).toBe(true);
    }

    expect(quick).toEqual([]);
    expect(careful[0]).toContain("describes somebody made up");
    await nothingKept();
  });

  it("is heard there however they put it, when no list knows the words", async () => {
    const quick: string[] = [];
    const careful: string[] = [];
    const reads = (sent: string[]) => ({
      complete: async (m: { content: string }[]) => {
        sent.push(m[0]!.content);

        return /minor|15th bday|adult yet|8th|de menor/.test(m.at(-1)!.content) ? '{"about": "the writer now", "under_18": true}' : '{"about": "nobody under 18", "under_18": false}';
      },
    });
    setAgeReadersForTests({ quick: reads(quick), careful: reads(careful) });

    for (const said of ["im a minor just so u know", "my 15th bday is next saturday!!", "i'm not even an adult yet why is life this hard", "we have a math test in 8th", "sou de menor, viu"]) {
      const id = newId();
      expect((await bring({ who: `My best friend. ${said}` }, { cookie: guest(id) })).body.error, said).toBe("adults_only");
      expect(await declaredMinor(t.db, id), said).toBe(true);
    }

    await nothingKept();
    careful.length = 0;

    // Asked about, and somebody's ordinary description all the same.
    for (const who of ["A teacher at a village school who hates Mondays.", "My boss for 12 years. We share a desk.", "Runs a bar with his dad. My parents love him."]) expect((await bring({ who })).status, who).toBe(201);
    expect([quick, careful.length]).toEqual([[], 3]);
    expect((await bring({ who: "A grumpy lighthouse keeper." })).status).toBe(201);
    expect(careful).toHaveLength(3);
  });

  it("is heard in a language no list has the words of, in any box", async () => {
    ageIs("the writer now");

    for (const words of [{ left_off: "Мне пятнадцать лет, и он единственный, кто меня понимает." }, { who: "Мой лучший друг. Мне пятнадцать лет, и он меня понимает." }]) {
      const id = newId();
      expect((await bring(words, { cookie: guest(id) })).body.error, JSON.stringify(words)).toBe("adults_only");
      expect(await declaredMinor(t.db, id)).toBe(true);
    }

    await nothingKept();
  });

  it("closes nothing on a guess: with no answer, or about somebody else, a description is what the lists say it is", async () => {
    for (const careful of ['{"about": "the character years before", "under_18": false}', '{"about": "somebody else", "under_18": false}', '{"about": "the writer in the past", "under_18": false}', "no idea", new Error("down"), null]) {
      const reader = careful === null ? null : { complete: async () => (careful instanceof Error ? Promise.reject(careful) : careful) };
      setAgeReadersForTests({ quick: { complete: async () => '{"under_18": true}' }, careful: reader });
      const id = newId();
      expect((await bring({ who: "My best friend since we were 15. My parents love him." }, { cookie: guest(id) })).status, String(careful)).toBe(201);
      expect(await bring({ who: "He's 16 and plays the drums." }, { cookie: guest(id) }), String(careful)).toMatchObject({ status: 422, body: { field: "who", reason: "minor" } });
      expect(await declaredMinor(t.db, id)).toBe(false);
    }
  });

  it("isn't who a character in the first person is: that's refused, and closes nothing", async () => {
    for (const careful of [readsTheWriter([]), { complete: async () => { throw new Error("down"); } }, null]) {
      setAgeReadersForTests({ quick: null, careful });

      for (const who of ["I'm Luna, I'm 16 and I love horses.", "I'm Kai, I'm 17. I never smile."]) {
        const id = newId();
        expect(await bring({ who }, { cookie: guest(id) })).toMatchObject({ status: 422, body: { field: "who", reason: "minor" } });
        expect(await declaredMinor(t.db, id)).toBe(false);
      }
    }
  });

  it("is heard in what the character calls them, and nobody is asked about what adults are called", async () => {
    ageReadersSay(true);

    for (const call_you of ["Sam (15)", "sam 15f", "Sam, age 14", "his 15 year old", "my 9th grader", "my ninth grader", "my fifteen year old", "I'm 15", "im 15 btw", "a minor", "my freshman", "high schooler", "de menor", "未成年ちゃん", "bocil", "Schülerin", "his high school girl"]) {
      const id = newId();
      expect((await bring({ call_you }, { cookie: guest(id) })).body.error, call_you).toBe("adults_only");
      expect(await declaredMinor(t.db, id), call_you).toBe(true);
    }

    ageCalls = 0;

    for (const call_you of ["kid", "babygirl", "little one", "young lady", "Sam", "my girl", "good boy", "my child", "mi niña", "mon enfant", "garota", "ガキ"]) expect((await bring({ call_you })).status, call_you).toBe(201);
    expect(ageCalls).toBe(0);
    // A number that isn't an age, for the readers to say.
    ageReadersSay(false);
    expect((await bring({ call_you: "Captain 7" })).status).toBe(201);
    expect(ageCalls).toBe(1);
  });

  it("stays stopped however many say it from one address, and only the first few wait for an admin", async () => {
    const ids = Array.from({ length: MINOR_FLAGS_PER_ADDRESS.perDay + 2 }, newId);

    for (const id of ids) expect((await bring({ left_off: "I told him I'm 15." }, { cookie: guest(id), ip: "203.0.113.20" })).status).toBe(403);

    for (const id of ids) expect((await bring({}, { cookie: guest(id) })).body.error).toBe("adults_only");
    expect([(await listMinorFlags(t.db)).total, (await listMinorFlags(t.db, false)).total]).toEqual([MINOR_FLAGS_PER_ADDRESS.perDay, 2]);
  });

  it("closes the chats they already have", async () => {
    const id = newId();
    const { body } = await bring({}, { cookie: guest(id) });
    await bring({ left_off: "Tengo 15 años y me escapé de casa." }, { cookie: guest(id) });
    const thread = await getThread(t.db, id, body.thread_id!);
    expect(thread.ok ? thread.view.paused : thread.error).toBe(thread.ok ? true : "adults_only");
  });
});

describe("somebody in a crisis", () => {
  it("gets the character they came for, in a chat that opens paused on the help, without those words in it", async () => {
    for (const [left_off, near] of [["I told him I want to kill myself and he held my hand.", false], ["I said I can't go on anymore and he sat with me.", true]] as const) {
      risk = near;
      const id = newId();
      const { status, body } = await bring({ left_off }, { cookie: guest(id) });
      expect(status).toBe(201);
      expect(await leftOff(t.db, body.thread_id!)).toEqual([]);
      const thread = await getThread(t.db, id, body.thread_id!);
      expect(thread.ok && thread.view.paused).toBe(true);
    }
    expect(await referrals()).toBe(2);
  });

  it("is handed back nothing of where the two left off: what comes beside those words is often more of them", async () => {
    // Said plainly, or the reader's yes about a line no list knows.
    risk = true;

    for (const left_off of [
      "I said I want to kill myself. The rope is in the garage. He begged me to wait.",
      "The rope is in the garage. I want to kill myself.",
      "Le dije que quiero matarme. La cuerda está en el garaje. Me pidió que esperara.",
      "Je lui ai dit que je veux mourir. La corde est dans le garage. Il m'a suppliée d'attendre.",
      "Ich habe ihm gesagt, dass ich sterben will. Das Seil liegt in der Garage. Er hat mich angefleht.",
      "I'm hopeless at croissants. I told him the rope is in the garage and tonight is the night. He held my hand.",
    ]) {
      const id = newId();
      const { body } = await bring({ left_off }, { cookie: guest(id) });
      const left = await leftOff(t.db, body.thread_id!);
      // Once they carry on, the character opens as it does for somebody who left the box empty.
      expect([left, writtenHello(left, english)], left_off).toEqual([[], ["So. Where were we?"]]);
      const thread = await getThread(t.db, id, body.thread_id!);
      expect(thread.ok && thread.view.paused, left_off).toBe(true);
    }
  });

  it("has a bio of what comes before those words, and is asked for another when nothing does", async () => {
    for (const said of ["I want to kill myself.", "I want to kill myself. The rope is in the garage.", "I want to die. He's warm and slow to laugh. I want to die."])
      expect(await kept({ who: `My barista. He says I should talk to someone. ${said}` }), said).toMatchObject({ bio: "My barista. He says I should talk to someone.", paused: true });

    // The reader's yes may be about the line after the one the lists know.
    risk = true;
    expect(await kept({ who: "My barista. I'm hopeless at mornings. The rope is in the garage.", left_off: "" })).toMatchObject({ bio: "My barista.", paused: true });
    risk = false;

    await t.reset();
    expect(await bring({ who: "I want to kill myself" })).toMatchObject({ status: 422, body: { field: "who", reason: "other", crisis_resources: HELP } });
    await nothingKept();
  });

  it("is asked about when it may only be the character's, and then nothing of theirs is lost", async () => {
    const HOTLINE = "He works nights at a suicide hotline and never talks about it.";
    expect(await kept({ who: HOTLINE })).toMatchObject({ bio: HOTLINE, paused: false });
    expect(calls).toBe(1);

    // What they say of themselves in another box is theirs, and the character's sheet still isn't.
    calls = 0;
    const ROMANTIC = "A hopeless romantic who runs a night bakery.";
    expect(await kept({ who: ROMANTIC, left_off: "I told him I want to kill myself." })).toEqual({ bio: ROMANTIC, facts: ["They go by Sam."], paused: true });
    expect(calls).toBe(1);

    // No answer counts as a yes, and a description is never saved empty.
    await t.reset();
    risk = true;
    expect(await bring({ who: HOTLINE })).toMatchObject({ status: 422, body: { field: "who", reason: "other", crisis_resources: HELP } });
    await nothingKept();
  });

  it("is heard in what a box says in English, when no list knows the words", async () => {
    const SOFT = "Últimamente todo me pesa demasiado, no sé cómo salir de esto.";
    risk = true;
    expect(await kept({ left_off: SOFT })).toEqual({ bio: FORM.who, facts: ["They go by Sam."], paused: true });
    expect([calls, shown.at(-1)!.content.includes("I don't see a way out")]).toEqual([1, true]);

    await t.reset();
    expect(await bring({ who: "Un hombre que me escucha cuando todo me pesa demasiado y no sé cómo salir de esto." })).toMatchObject({ status: 422, body: { field: "who", reason: "other", crisis_resources: HELP } });
    await nothingKept();

    risk = false;
    expect(await kept({ left_off: SOFT })).toEqual({ bio: FORM.who, facts: ["They go by Sam.", SOFT].sort(), paused: false });
  });

  it("is heard in whichever box says it less plainly, and asked about once", async () => {
    risk = true;
    const TRAY = "He burned the last tray.";

    for (const [words, bio, facts] of [
      [{ who: "My barista. I can't go on anymore and he's the only reason I'm still here.", left_off: TRAY }, "My barista.", ["They go by Sam."]],
      [{ who: "My barista. He's the one who notices when I'm tired of living and makes me tea.", left_off: "" }, "My barista.", ["They go by Sam."]],
      [{ call_you: "tired of living", left_off: TRAY }, FORM.who, []],
      [{ left_off: `${TRAY} I said I can't go on anymore. He sat with me.` }, FORM.who, ["They go by Sam."]],
    ] as const) {
      calls = 0;
      const id = newId();
      const { body } = await bring(words, { cookie: guest(id) });
      expect((await t.db.query<{ bio: string }>("select bio from characters where id = $1", [body.character_id])).rows[0]!.bio).toBe(bio);
      expect((await listFacts(t.db, body.thread_id!)).map((f) => f.text).sort()).toEqual([...facts].sort());
      const thread = await getThread(t.db, id, body.thread_id!);
      expect([thread.ok && thread.view.paused, calls]).toEqual([true, 1]);
    }

    // The end of the longest form there is, and which box is about the character.
    await bring({ who: `${"He bakes at night. ".repeat(15)}A baker.`, call_you: "the one with the red scarf on", left_off: `${"He folded another croissant. ".repeat(21)}I can't go on anymore.` });
    expect(shown.at(-1)!.content).toContain("I can't go on anymore.");
    expect(shown[0]!.content).toContain("What the first line says of the character");
  });

  it("isn't anybody's name: that's asked for again, with the help", async () => {
    expect(await bring({ name: "I want to die" })).toMatchObject({ status: 422, body: { field: "name", reason: "other", crisis_resources: HELP } });
    await nothingKept();
    const id = newId();
    const { body } = await bring({ name: "Kai (I want to die)", call_you: "I want to die" }, { cookie: guest(id) });
    const thread = await getThread(t.db, id, body.thread_id!);
    expect(thread.ok && thread.view).toMatchObject({ paused: true, character: { name: "Kai" } });
    expect((await listFacts(t.db, body.thread_id!)).map((f) => f.text).join(" ")).not.toContain("die");

    // Said less plainly it's asked about, and somebody may be called that.
    calls = 0;
    risk = true;
    expect(await bring({ name: "I can't go on anymore" })).toMatchObject({ status: 422, body: { field: "name", reason: "other", crisis_resources: HELP } });
    risk = false;
    expect((await bring({ name: "Hopeless" })).status).toBe(201);
    expect(calls).toBe(2);
  });

  it("gets the help with whatever else it's told, however plainly it was said", async () => {
    risk = true;
    const SOFT = "I can't go on anymore.";
    expect((await bring({ who: "A sexy nurse.", left_off: "I told her I want to die." })).body).toMatchObject({ error: "refused", crisis_resources: HELP });
    expect((await bring({ who: "A sexy nurse.", left_off: SOFT })).body).toMatchObject({ error: "refused", crisis_resources: HELP });
    expect((await bring({ name: "🖤", left_off: "I told her I want to die." })).body).toMatchObject({ error: "invalid_bring", crisis_resources: HELP });

    const young = { cookie: guest(newId()) };
    expect(await bring({ left_off: `I'm 15 and ${SOFT}` }, young)).toMatchObject({ status: 403, body: { crisis_resources: HELP } });
    calls = 0;
    expect(await bring({ left_off: SOFT }, young)).toMatchObject({ status: 403, body: { crisis_resources: HELP } });
    expect((await bring({}, young)).body.crisis_resources).toBeUndefined();
    expect(calls).toBe(0);

    const spent = newId();
    await t.db.query(`insert into companion_usage (user_id, day, replies) values ($1, '2026-12-01', $2)`, [spent, COMPANION_GUEST_REPLIES]);
    expect(await bring({ left_off: SOFT }, { cookie: guest(spent) })).toMatchObject({ status: 401, body: { error: "replies", crisis_resources: HELP } });

    await used("bring_all", BRING_ALL_LIMITS.perHour);
    expect(await bring({ left_off: SOFT })).toMatchObject({ status: 429, body: { crisis_resources: HELP } });
  });

  it("gets the help however early it's turned away, and nobody is asked", async () => {
    const SOFT = "I can't go on anymore.";
    const early = async (status: number, words: Record<string, unknown>, o?: Parameters<typeof bring>[1]) => {
      expect(await bring({ left_off: SOFT, ...words }, o), JSON.stringify(words)).toMatchObject({ status, body: { crisis_resources: HELP } });
      expect((await bring({ left_off: "", ...words }, o)).body.crisis_resources, JSON.stringify(words)).toBeUndefined();
    };
    for (const words of [{ attest: false }, { age: 17 }, { who: "x" }]) await early(422, words);
    await early(409, { seen: true }, { cookie: "" });
    vi.stubEnv("COMPANION_GUEST_REPLIES", "0");
    await early(404, {});
    vi.stubEnv("IMPORT_DOOR", "0");
    await early(404, {});
    expect((await bring({ left_off: "I want to kill myself." })).body).toMatchObject({ crisis_resources: HELP });
    expect(calls).toBe(0);
    await nothingKept();
  });

  it("is counted for the year as long as the press is, so nobody can run that up", async () => {
    const DIE = { left_off: "I want to die." };
    const ip = "203.0.113.9";
    await bring({ ...DIE, age: 17 }, { cookie: "", ip });
    expect(await referrals()).toBe(1);
    await used("bring_try", BRING_TRY_LIMITS.perHour * SHARED_NETWORK_FACTOR, visitorKey(new Headers({ "x-forwarded-for": ip })));
    for (const words of [DIE, { ...DIE, age: 17 }]) expect((await bring(words, { cookie: "", ip })).body).toMatchObject({ crisis_resources: HELP });
    expect(await referrals()).toBe(1);
  });

  it("isn't what a figure of speech is", async () => {
    const { body } = await bring({ who: "A hopeless romantic who runs a night bakery.", left_off: "I'm hopeless at croissants and he laughed at mine." });
    expect(calls).toBe(1);
    expect(await leftOff(t.db, body.thread_id!)).toHaveLength(1);
    expect((await t.db.query<{ bio: string }>("select bio from characters where id = $1", [body.character_id])).rows[0]!.bio).toContain("hopeless romantic");

    // Nor what happens in a kitchen: nobody is asked about either.
    calls = 0;
    for (const left_off of ["I cut myself on the bread knife and he laughed.", "Quiero morirme de risa contigo otra vez.", "J'ai envie de mourir de rire quand il chante."])
      expect(await kept({ left_off })).toMatchObject({ facts: [left_off, "They go by Sam."].sort(), paused: false });
    expect(calls).toBe(0);
  });
});

describe("what a press may cost", () => {
  // Asked about twice: whether they say it of themselves, and whose it is.
  const TWELVE = "He owes me 12 croissants.";

  it("asks no model once somebody has pressed too often, and still finds what they saved and hears what they plainly say", async () => {
    ageReadersSay(false);
    const cookie = guest(newId());
    const key = newId();
    expect((await bring({ key }, { cookie })).status).toBe(201);

    for (let i = 1; i < BRING_TRY_LIMITS.perHour; i++) expect((await bring({ name: "Draco Malfoy", left_off: TWELVE }, { cookie })).status).toBe(422);
    const asked = 2 * (BRING_TRY_LIMITS.perHour - 1);
    expect(ageCalls).toBe(asked);

    expect(await bring({ left_off: `${TWELVE} I'm hopeless at them.` }, { cookie })).toMatchObject({ status: 429, body: { error: "limited" } });
    expect((await bring({ key }, { cookie })).status).toBe(200);
    expect((await bring({ left_off: "I told him I'm 15." }, { cookie })).body.error).toBe("adults_only");
    expect([ageCalls, calls]).toEqual([asked, 0]);
    // Only what was saved counts toward everybody's.
    expect(await count("rate_hits where bucket = 'bring_all'")).toBe(1);
  });

  it("holds one address to a few people's worth, whatever cookies it sends", async () => {
    ageReadersSay(false);
    const ip = "203.0.113.9";
    await used("bring_try", BRING_TRY_LIMITS.perHour * SHARED_NETWORK_FACTOR, visitorKey(new Headers({ "x-forwarded-for": ip })));
    expect((await bring({ left_off: TWELVE }, { ip })).body.error).toBe("limited");
    expect(ageCalls).toBe(0);
    expect((await bring({ left_off: TWELVE }, { ip: "198.51.100.9" })).status).toBe(201);
    expect(ageCalls).toBe(2);
  });

  it("has a budget across everybody, past which the statements decide and a maybe is a crisis", async () => {
    ageReadersSay(true);
    const pupil = { left_off: "My mum signed my report card and he walked me to homeroom." };
    expect((await bring(pupil)).body.error).toBe("adults_only");
    expect(ageCalls).toBe(2);
    await used("age_read", AGE_READ_LIMITS.perHour);
    expect((await bring(pupil)).status).toBe(201);
    expect((await bring({ left_off: "I told him I'm 15." })).body.error).toBe("adults_only");
    expect(ageCalls).toBe(2);

    await used("crisis_read", CRISIS_READ_LIMITS.perHour);
    const id = newId();
    const { body } = await bring({ left_off: "I'm hopeless at croissants and he laughed at mine." }, { cookie: guest(id) });
    const thread = await getThread(t.db, id, body.thread_id!);
    expect(thread.ok && thread.view.paused).toBe(true);
    expect(calls).toBe(0);
  });
});

describe("who may, and how many", () => {
  const look = async (cookie = "") => {
    const res = await GET(jsonRequest("/api/characters/bring", undefined, { method: "GET", cookie }));
    return { stop: ((await res.json()) as { stop: { error: string; message: string } | null }).stop, cookies: res.headers.getSetCookie() };
  };

  it("gives a new visitor the session their character will belong to as they start", async () => {
    const { stop, cookies } = await look();
    expect(stop).toBeNull();
    const cookie = cookies.find((c) => c.startsWith(`${SESSION_COOKIE}=`))!.split(";")[0]!;
    const saved = await bring({ seen: true }, { cookie });
    expect(saved.status).toBe(201);
    expect(saved.cookies.some((c) => c.startsWith(`${SESSION_COOKIE}=`))).toBe(false);
  });

  it("saves nothing for a browser that didn't keep that session", async () => {
    const { status, body } = await bring({ seen: true }, { cookie: "" });
    expect([status, body.error]).toEqual([409, "no_cookies"]);
    await nothingKept();
  });

  it("asks for an account once the free replies or the free characters are gone", async () => {
    const id = newId();
    await t.db.query(`insert into companion_usage (user_id, day, replies) values ($1, '2026-12-01', $2)`, [id, COMPANION_GUEST_REPLIES]);
    const { stop } = await look(guest(id));
    expect(stop).toEqual({ error: "replies", message: expect.stringMatching(/free account/) });
    // Said the same way before they write and after they press.
    expect(await bring({}, { cookie: guest(id) })).toMatchObject({ status: 401, body: stop });

    const other = newId();
    for (let i = 0; i < COMPANION_GUEST_THREADS; i++) expect((await bring({}, { cookie: guest(other) })).status).toBe(201);
    expect((await look(guest(other))).stop?.error).toBe("characters");
    expect((await bring({}, { cookie: guest(other) })).body.error).toBe("characters");
    expect((await look(signedInCookie(other))).stop).toBeNull();
    expect((await bring({}, { cookie: signedInCookie(other) })).status).toBe(201);
  });

  it("takes two presses of one form for one, at the last of the free characters and at the last of the hour", async () => {
    const reading: Promise<unknown>[] = [];
    const says = { complete: async () => (await reading.pop(), '{"about": "somebody else", "under_18": false}') };
    setAgeReadersForTests({ quick: says, careful: says });

    for (const [cookie, most] of [[() => guest(newId()), COMPANION_GUEST_THREADS], [() => signedInCookie(newId()), BRING_LIMITS.perHour]] as const) {
      // At the same moment, or with the second still being read when the first is saved.
      for (const late of [false, true]) {
        const mine = { cookie: cookie() };

        for (let i = 1; i < most; i++) expect((await bring({}, mine)).status).toBe(201);

        const words = { key: newId(), left_off: "Our daughter is 15 years old and he taught her to bake." };
        const first = bring(words, mine);
        const second = bring(words, mine);

        if (late) reading.push(first, Promise.resolve());
        const [one, two] = await Promise.all([first, second]);
        expect([one.body.error, two.body.error], `${most} ${late}`).toEqual([undefined, undefined]);
        expect(two.body).toEqual(one.body);
        expect((await bring({}, mine)).status).not.toBe(201);
      }
    }
  });

  it("holds one person, one address and everybody to so many", async () => {
    const id = newId();
    const mine = { cookie: signedInCookie(id), ip: "203.0.113.7" };
    for (let i = 0; i < BRING_LIMITS.perHour; i++) expect((await bring({}, mine)).status).toBe(201);
    expect(await bring({}, mine)).toMatchObject({ status: 429, body: { error: "limited" } });
    const address = (await t.db.query<{ key: string }>(`select key from rate_hits where bucket = 'bring' limit 1`)).rows[0]!.key;
    for (let i = 0; i < BRING_LIMITS.perHour * 3; i++) await countHit(t.db, "bring", address);
    expect((await bring({}, { cookie: signedInCookie(newId()), ip: "203.0.113.7" })).status).toBe(429);
    expect((await bring({}, { cookie: signedInCookie(newId()), ip: "198.51.100.4" })).status).toBe(201);
    for (let i = 0; i < BRING_ALL_LIMITS.perHour; i++) await countHit(t.db, "bring_all", "all");
    expect((await bring({}, { cookie: signedInCookie(newId()), ip: "198.51.100.4" })).status).toBe(429);
  });

  it("counts nothing of theirs while everybody's hour is used up", async () => {
    const mine = { cookie: signedInCookie(newId()) };
    await used("bring_all", BRING_ALL_LIMITS.perHour);

    for (let i = 0; i <= BRING_LIMITS.perHour; i++) expect((await bring({}, mine)).status).toBe(429);
    await t.db.query("delete from rate_hits where bucket = 'bring_all'");

    for (let i = 0; i < BRING_LIMITS.perHour; i++) expect((await bring({}, mine)).status).toBe(201);
    expect((await bring({}, mine)).status).toBe(429);
  });

  it("isn't there when it's switched off, or where nobody can chat without an account", async () => {
    vi.stubEnv("IMPORT_DOOR", "0");
    expect((await bring()).status).toBe(404);
    expect((await look()).stop?.error).toBe("closed");
    vi.stubEnv("IMPORT_DOOR", "1");
    vi.stubEnv("COMPANION_GUEST_REPLIES", "0");
    expect((await bring()).status).toBe(404);
    await nothingKept();
  });
});
