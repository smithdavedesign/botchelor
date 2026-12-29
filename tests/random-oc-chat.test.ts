// "Have them text me" on the random OC generator (app/api/characters/bring/random-oc, docs/companions.md "Off the free
// tools' page"): the character on the page, whole, private and its person's alone, texts them first. The two have never
// met, so nothing in the chat says they go back; what it hides is for that chat alone.
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/characters/bring/random-oc/route";
import RandomOcPage from "@/app/tools/random-oc-generator/page";
import { ADULT_COOKIE } from "@/lib/age";
import { signSession } from "@/lib/auth";
import { BRING_LIMITS } from "@/lib/bring";
import { stopWords } from "@/lib/bring-words";
import { broughtCue, offShow, unsaidOf, writtenMeeting } from "@/lib/brought";
import { sayHello } from "@/lib/brought-hello";
import { ownSecrets, setOwnSecrets } from "@/lib/cast-secrets";
import { loadCharacter } from "@/lib/character";
import { getThread, sendMessage, setCompanionModelForTests } from "@/lib/companion";
import { companionMessages } from "@/lib/companion-prompt";
import { COMPANION_GUEST_THREADS, type CompanionThreadView } from "@/lib/companion-shared";
import { HIDING_CHARS, TEXT_DETAILS } from "@/lib/extras";
import { BIO_MAX } from "@/lib/field-limits";
import { SESSION_COOKIE } from "@/lib/http";
import { LOCALES } from "@/lib/i18n/locales";
import { tFor } from "@/lib/i18n/server";
import { english } from "@/lib/i18n/translate";
import { openSentence } from "@/lib/i18n/words";
import { countHit } from "@/lib/limits";
import { closeForMinor } from "@/lib/minor-flags";
import type { ChatMessage } from "@/lib/model";
import { shortName } from "@/lib/names";
import { RANDOM_OC_GENRE_INFO, RANDOM_OC_GENRES, RANDOM_OC_LIMITS, RANDOM_OCS_SHOWN, randomOcs, roleLine, tellOc } from "@/lib/random-oc";
import { api, jsonRequest, signedInCookie, startTestDb, TEST_SESSION_SECRET, validCharacter } from "./helpers";

/** The page's own language, as it says it with every request. */
const page = vi.hoisted(() => ({ locale: "en" }));

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers({ "x-bz-locale": page.locale }) }));
vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => ({ push: () => {}, refresh: () => {} }) }));

let t: Awaited<ReturnType<typeof startTestDb>>;
/** What the writer answers when it's asked to text first, and what it was asked. */
let first: () => string = () => "";
let asked: ChatMessage[][] = [];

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
  first = () => JSON.stringify({ side: "the kettle's on", messages: ["The kettle just whistled at me in C minor.", "Tea or trouble?"] });
  asked = [];
  setCompanionModelForTests({
    async complete(messages) {
      const system = messages[0]?.content ?? "";

      if (system.startsWith("You check one message")) return `{"risk": false}`;

      if (!system.startsWith("You are ")) return "{}";
      asked.push(messages);

      return messages.at(-1)!.content.includes("Text them first") ? first() : JSON.stringify({ messages: ["Trouble it is."] });
    },
  });
});

afterEach(() => {
  setCompanionModelForTests(null);
  vi.unstubAllEnvs();
});

const WHICH = { genre: "cozy", kind: "any", batch: 2, n: 3 } as const;
const OC = randomOcs(WHICH)[WHICH.n]!;
const guest = (id: string) => `${SESSION_COOKIE}=${signSession({ uid: id, authenticated: false })}`;
const grown = (cookie: string) => `${cookie}; ${ADULT_COOKIE}=1`;

type Answer = { error?: string; message?: string; character_id: string; thread_id: string };

/** Another character than WHICH, or an address no page has. */
type Which = Partial<Record<keyof typeof WHICH, string | number>>;

const press = async (cookie: string, which: Which = {}) => {
  const res = await POST(jsonRequest("/api/characters/bring/random-oc", { ...WHICH, ...which }, { cookie }));

  // SAFETY: the route's own two shapes: the ids, or why not.
  return { status: res.status, body: (await res.json()) as Answer };
};

/** A new visitor past the 18+ question, with this one of the page's characters. */
const taken = async (which: Which = {}) => {
  const id = crypto.randomUUID();
  const { status, body } = await press(grown(guest(id)), which);
  expect(status, JSON.stringify(body)).toBe(201);

  return { id, ...body };
};

const view = async (id: string, threadId: string): Promise<CompanionThreadView> => {
  const r = await getThread(t.db, id, threadId);

  if (!r.ok) throw new Error(r.message);

  return r.view;
};

const count = async (what: string) => (await t.db.query<{ n: number }>(`select count(*)::int as n from ${what}`)).rows[0]!.n;

describe("having one text you", () => {
  it("saves the character on the page as it stands, for its person alone", async () => {
    const { id, character_id, thread_id } = await taken();
    const c = (await t.db.query<Parameters<typeof unsaidOf>[0] & Parameters<typeof offShow>[0]>(`select * from characters where id = $1`, [character_id])).rows[0]!;

    expect(c).toMatchObject({
      owner_id: id,
      name: OC.name,
      age: OC.age,
      pronouns: OC.pronouns,
      bio: `${openSentence(roleLine(OC))}.`,
      traits: OC.traits,
      want: OC.want,
      dealbreaker: OC.dealbreaker,
      visibility: "private",
      open_to_dates: false,
      is_house: false,
      extras: { world: "Cozy: bakers, cottage witches and small towns." },
    });
    // All a date needs is there, and it's still off the show until its person puts it on.
    expect([unsaidOf(c), offShow(c)]).toEqual([[], true]);
    expect((await ownSecrets(t.db, character_id)).map((s) => s.secret)).toEqual([openSentence(OC.secret)]);
    expect(await view(id, thread_id)).toMatchObject({ hello: "due", brought: "new", facts: 0 });
  });

  it("is the same chat when it's pressed again, and another person's own when they press it", async () => {
    const { id, character_id, thread_id } = await taken();
    const again = await Promise.all([press(grown(guest(id))), press(grown(guest(id)))]);

    for (const { status, body } of again) expect([status, body]).toEqual([200, { character_id, thread_id }]);
    const other = await taken();
    expect([other.character_id === character_id, other.thread_id === thread_id]).toEqual([false, false]);
    expect((await taken({ n: 4 })).character_id).not.toBe(character_id);
    expect(await count("characters where brought_at is not null")).toBe(3);
  });

  it("asks for the 18+ answer first, as any chat does, and keeps nothing until it's given", async () => {
    const id = crypto.randomUUID();
    const { status, body } = await press(guest(id));
    expect([status, body.error]).toEqual([403, "age_gate"]);
    expect(await count("characters where brought_at is not null")).toBe(0);
    expect((await press(grown(guest(id)))).status).toBe(201);
  });

  it("is told in the page's language, and texts in it", async () => {
    page.locale = "es";
    const es = { t: tFor("es"), locale: "es" } as const;
    const { character_id } = await taken();
    const told = tellOc(OC, es);
    const c = (await t.db.query(`select * from characters where id = $1`, [character_id])).rows[0]!;

    expect(c).toMatchObject({ name: OC.name, pronouns: OC.pronouns, traits: told.traits, want: told.want, dealbreaker: told.dealbreaker, extras: { language: "es" } });
    expect(told.want).not.toBe(OC.want);
    expect((await ownSecrets(t.db, character_id)).map((s) => s.secret)).toEqual([openSentence(told.secret)]);
  });

  it("has no world of its own when it's one you could meet today", async () => {
    const { character_id } = await taken({ genre: "modern" });
    expect((await t.db.query(`select extras from characters where id = $1`, [character_id])).rows[0]).toEqual({ extras: {} });
  });

  it("takes only a character that's on a page", async () => {
    for (const which of [{ n: RANDOM_OCS_SHOWN }, { n: -1 }, { batch: 0 }, { batch: 1000 }, { genre: "western" }, { kind: undefined }]) expect((await press(grown(guest(crypto.randomUUID())), which)).status, JSON.stringify(which)).toBe(422);
    expect(await count("characters where brought_at is not null")).toBe(0);
  });

  it("asks somebody for an account once they have as many as a guest may, and never for one they have", async () => {
    const cookie = grown(guest(crypto.randomUUID()));

    for (let n = 0; n < COMPANION_GUEST_THREADS; n++) expect((await press(cookie, { n })).status).toBe(201);
    const { status, body } = await press(cookie, { n: COMPANION_GUEST_THREADS });
    expect([status, body.error, body.message]).toEqual([401, "sign_in", stopWords(english, "characters")]);
    expect((await press(cookie, { n: 0 })).status).toBe(200);
    // Everything that's been used up is only counted for those that were saved.
    expect(await count("rate_hits where bucket = 'bring_all'")).toBe(COMPANION_GUEST_THREADS);
  });

  it("stops at so many an hour, and says so in words that fit", async () => {
    const id = crypto.randomUUID();

    for (let i = 0; i < BRING_LIMITS.perHour; i++) await countHit(t.db, "bring", id);
    const { status, body } = await press(grown(signedInCookie(id)));
    expect([status, body.error, body.message]).toEqual([429, "rate_limited", "That's a lot of new conversations for now. Come back in a bit."]);
  });

  it("is closed to somebody who said they're under 18, and with the switch off", async () => {
    const id = crypto.randomUUID();
    await closeForMinor(t.db, id, "bring", new Date(), null);
    expect(await press(grown(guest(id)))).toMatchObject({ status: 403, body: { error: "adults_only" } });
    vi.stubEnv("IMPORT_DOOR", "0");
    expect(await press(grown(guest(crypto.randomUUID())))).toMatchObject({ status: 404, body: { error: "closed" } });
    expect(await count("characters where brought_at is not null")).toBe(0);
  });

  it("fits the sheet's own limits in every language", () => {
    for (const locale of LOCALES) {
      const words = { t: tFor(locale), locale };

      for (const genre of RANDOM_OC_GENRES) {
        const { label, world } = RANDOM_OC_GENRE_INFO[genre];
        expect(words.t("{label}: {world}.", { label: words.t(label), world: words.t(world) }).length, `${locale} ${genre}`).toBeLessThanOrEqual(TEXT_DETAILS.world.max);

        for (let batch = 1; batch <= 12; batch++)
          for (const oc of randomOcs({ genre, batch })) {
            const told = tellOc(oc, words);
            const where = `${locale} ${told.name}`;

            for (const trait of told.traits) expect(trait.length, where).toBeLessThanOrEqual(RANDOM_OC_LIMITS.trait);
            expect(told.want.length, where).toBeLessThanOrEqual(RANDOM_OC_LIMITS.want);
            expect(told.dealbreaker.length, where).toBeLessThanOrEqual(RANDOM_OC_LIMITS.dealbreaker);
            expect(openSentence(told.secret).length, where).toBeLessThanOrEqual(HIDING_CHARS);
            expect(roleLine(told, words).length + 1, where).toBeLessThanOrEqual(BIO_MAX);
          }
      }
    }
  });
});

describe("its first text", () => {
  it("is one stranger's to another, from the middle of its own day", async () => {
    const { id, thread_id } = await taken();
    const said = await sayHello(t.db, id, thread_id, { t: english });
    expect(said.ok && said.view.messages.filter((m) => m.role === "character").map((m) => m.text)).toEqual(["The kettle just whistled at me in C minor.", "Tea or trouble?"]);

    const [system, cue] = [asked[0]![0]!.content, asked[0]!.at(-1)!.content];
    expect(cue).toBe(broughtCue({ left: [], strangers: true }));
    expect(system).toContain("the two of you began as strangers");
    expect(system).toContain(`What you've told nobody. It shows in what you dodge or joke away. Let it out only when they've earned it, a piece at a time, and never in your first few texts:\n- ${openSentence(OC.secret)}`);

    // They've no past here or anywhere, nobody wrote its sheet that it knows of, and it isn't on the show.
    for (const never of ["another app", "go back", "wrote your sheet", "made you", "left off", "they send you on your dates"]) expect(`${system} ${cue}`, never).not.toContain(never);
  });

  it("is a plain hi when no writer answers, in the page's language", async () => {
    const { id, thread_id } = await taken();
    first = () => {
      throw new Error("down");
    };

    const said = await sayHello(t.db, id, thread_id, { t: tFor("es") });
    const lines = writtenMeeting(shortName(OC.name), tFor("es"));
    expect(said.ok && said.view.messages.filter((m) => m.role === "character").map((m) => m.text)).toEqual(lines);
    expect(lines[0]).toContain(shortName(OC.name));
    expect(lines).not.toEqual(writtenMeeting(shortName(OC.name), english));
  });

  it("goes on as strangers getting to know each other, with the level two of those have", async () => {
    const { id, thread_id } = await taken();
    await sayHello(t.db, id, thread_id, { t: english });
    const r = await sendMessage(t.db, id, thread_id, "Trouble, please.");
    expect(r.ok && r.view).toMatchObject({ brought: "new", bond: { level: 2 } });
    const system = asked.at(-1)![0]!.content;
    expect(system).toContain("the two of you began as strangers");
    expect(system).not.toContain("You and the person texting you go back further than what's written here");
  });
});

describe("the generator's page", () => {
  const html = async (q: Record<string, string> = {}) => renderToStaticMarkup(await RandomOcPage({ searchParams: Promise.resolve(q) }));

  it("offers it under each character, quietly, beside making it", async () => {
    const shown = await html();
    expect(shown.match(/<button type="button" class="button secondary" data-track="random-oc-text">Have them text me<\/button>/g)).toHaveLength(RANDOM_OCS_SHOWN);
    expect(shown.match(/<a [^>]*data-track="random-oc-make"/g)).toHaveLength(RANDOM_OCS_SHOWN);
    expect(shown).toContain("AI writes their side");
    // One filled button in the list's card, as before.
    expect(shown.split("Making a random character your own")[0]!.match(/class="button"/g)).toHaveLength(1);
  });

  it("leaves it out where nobody can have a chat without an account", async () => {
    vi.stubEnv("COMPANION_OPEN", "");
    const shown = await html();
    expect(shown).not.toContain("Have them text me");
    expect(shown).not.toContain("AI writes their side");
  });
});

describe("what a character knows of itself in a chat", () => {
  const FACTS = [
    { label: "Allergic to", value: "coriander" },
    { label: "A fear", value: "the sea at night", private: true as const },
  ];

  const prompt = async (id: string, yours: boolean) => {
    const character = await loadCharacter(t.db, id);

    return companionMessages({ character: character!, yours, turns: [], facts: [], summary: null, length: "normal", avoid: [] })[0]!.content;
  };

  it("has the facts its creator wrote, and tells only its creator what's private", async () => {
    const { id } = await (await api.createCharacter(validCharacter({ extras: { facts: FACTS } }))).json();
    await setOwnSecrets(t.db, id, ["Still writes to an old flame."]);

    const mine = await prompt(id, true);
    expect(mine).toContain("More that's true of you (in your own words, when it fits, never as a list):\n- Allergic to: coriander");
    expect(mine).toContain("What you keep to yourself. The person texting you wrote it, so with them you can own up to it when they bring it up; otherwise it shows in what you dodge:\n- A fear: the sea at night\n- Still writes to an old flame.");

    const theirs = await prompt(id, false);
    expect(theirs).toContain("- Allergic to: coriander");

    for (const hidden of ["the sea at night", "old flame", "What you keep to yourself", "What you've told nobody"]) expect(theirs, hidden).not.toContain(hidden);
  });

  it("no longer hides what has slipped out on a date", async () => {
    const { id } = await (await api.createCharacter(validCharacter())).json();
    await setOwnSecrets(t.db, id, ["Still writes to an old flame.", "Can't swim."]);
    await t.db.query(`update cast_secrets set revealed_episode = 'a-date' where character_id = $1 and secret = 'Can''t swim.'`, [id]);
    expect((await loadCharacter(t.db, id))!.hiding).toEqual(["Still writes to an old flame."]);
  });
});
