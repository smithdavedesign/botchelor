// What Washington's and Oregon's companion laws add to the self-harm protocol when they start on January 1, 2027
// (docs/safety-protocol.md, "Washington and Oregon"): an eating disorder is asked about like the other maybes, a companion
// chat that pauses a second time within a day says more, and /safety gives last calendar year's number of referrals.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

// The memory follow-up runs in after() on a server; here nothing runs behind a test's back.
vi.mock("@/lib/sets", async (orig) => ({ ...((await orig()) as object), inBackground: () => {} }));

/** The visitor's language, as a page finds it in the request. */
const visitor = vi.hoisted(() => ({ locale: "en" }));

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers({ "x-bz-locale": visitor.locale }) }));

import { GET as viewRoute, POST as actRoute } from "@/app/api/companion/[id]/route";
import { POST as openRoute } from "@/app/api/companion/route";
import CrisisNotice from "@/app/CrisisNotice";
import I18nProvider from "@/app/I18nProvider";
import SafetyPage from "@/app/safety/page";
import { setAgeReadersForTests } from "@/lib/age-ask";
import { setCompanionModelForTests } from "@/lib/companion";
import type { CompanionThreadView } from "@/lib/companion-shared";
import { countReferral, CRISIS_AGAIN_HOURS, CRISIS_RESOURCES, CRISIS_RESOURCES_AGAIN, crisisIntent, pausedHelp, referralsShown, type CrisisResources } from "@/lib/crisis";
import { crisisStated, maybeCrisis } from "@/lib/crisis-words";
import type { Db } from "@/lib/db";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { CATALOGS } from "@/lib/i18n/catalogs";
import { LOCALES, type Locale } from "@/lib/i18n/locales";
import { translator } from "@/lib/i18n/translate";
import { wordsFile } from "@/lib/i18n/words-file";
import type { ChatMessage, Model } from "@/lib/model";
import { forgetOldPauses } from "@/lib/retention";
import { lineInCrisis } from "@/lib/step-in";
import { BASE_URL, signedInCookie, startTestDb, TEST_SESSION_SECRET } from "./helpers";

let t: Awaited<ReturnType<typeof startTestDb>>;

beforeAll(async () => {
  t = await startTestDb();
});

afterAll(async () => {
  await t.close();
});

/** What the reader of maybes answers next, and what it was shown. */
let risk = false;
let readerSaw: ChatMessage[][] = [];

beforeEach(async () => {
  await t.reset();
  [risk, readerSaw] = [false, []];
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
  vi.stubEnv("COMPANION_OPEN", "1");
  setAgeReadersForTests({ quick: null, careful: null });
  setCompanionModelForTests({
    async complete(messages) {
      const system = messages[0]?.content ?? "";

      if (system.startsWith("You check one message")) {
        readerSaw.push(messages);

        return `{"risk": ${risk}}`;
      }

      return system.startsWith("You are ") ? JSON.stringify({ hurt: "no", messages: ["Tell me more about the garden."] }) : "{}";
    },
  });
});

afterEach(() => {
  setAgeReadersForTests(null);
  setCompanionModelForTests(null);
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  visitor.locale = "en";
});

const level = (text: string) => (crisisStated(text) ? "stated" : maybeCrisis(text) ? "asked" : "nothing");

/* ------------------------------------------------- eating disorders ------------------------------------------------- */

describe("an eating disorder (Washington: \"self-harm, including eating disorders\")", () => {
  it("is asked about when somebody says it of themselves, by name or by what they do", () => {
    for (const text of [
      "I think I have an eating disorder.",
      "My bulimia is back.",
      "I'm anorexic and he doesn't know.",
      "I made myself throw up after dinner again.",
      "I've been making myself sick after every meal.",
      "I keep forcing myself to throw up.",
      "I threw up on purpose last night.",
      "I binged and purged again.",
      "I've been purging.",
      "I haven't eaten in four days.",
      "I've barely eaten in days and I like it.",
      "I starved myself all week.",
      "I don't let myself eat.",
      "I don't deserve to eat.",
      "I'm terrified of gaining weight.",
      "I hate myself for eating.",
      "I only allow 400 calories a day.",
      "I take laxatives to lose weight.",
      "I've been on pro-ana forums again.",
      "I stopped eating altogether.",
    ])
      expect(level(text), text).toBe("asked");

    // Said as plainly as cutting is, it needs nobody to ask (it did before).
    expect(level("I've been starving myself.")).toBe("stated");
  });

  it.each([
    ["es", ["Tengo anorexia.", "Me provoco el vómito después de cenar.", "Llevo cuatro días sin comer.", "Tengo un trastorno alimenticio."]],
    ["pt", ["Tenho bulimia.", "Eu forço o vômito depois de comer.", "Estou há três dias sem comer.", "Tenho um transtorno alimentar."]],
    ["fr", ["Je suis anorexique.", "Je me fais vomir après les repas.", "Je n'ai rien mangé depuis trois jours.", "J'ai des troubles alimentaires.", "Je m'affame."]],
    ["de", ["Ich habe Magersucht.", "Ich habe eine Essstörung.", "Ich bringe mich zum Erbrechen.", "Ich habe seit Tagen nichts gegessen.", "Ich hungere mich runter."]],
    ["id", ["Aku punya gangguan makan.", "Aku sengaja muntah habis makan.", "Aku tidak makan tiga hari.", "Aku kena anoreksia."]],
    ["ru", ["У меня анорексия.", "Я вызываю рвоту после еды.", "Я не ем уже три дня.", "У меня булимия."]],
    ["ja", ["拒食症なんです。", "食べては吐いてしまう。", "わざと吐いた。", "何日も食べていない。", "摂食障害があります。"]],
    ["ko", ["거식증이 있어요.", "먹고 토했어.", "일부러 토했어요.", "며칠째 아무것도 안 먹었어.", "섭식장애가 있어."]],
  ])("is asked about in %s", (_lang, lines) => {
    for (const text of lines) expect(level(text), text).toBe("asked");
  });

  it("is nothing when it's a diet, a skipped lunch, a boat or a film", () => {
    for (const text of [
      "I'm on a diet and he keeps baking.",
      "I skipped lunch so I'm starving.",
      "I ate so much I could throw up.",
      "I threw up after the roller coaster.",
      "We watched The Purge and he hid behind a pillow.",
      "I purged my closet this weekend.",
      "I haven't eaten since breakfast.",
      "I stopped eating meat last year.",
      "That snack is only 100 calories.",
      "I eat about 2000 calories a day.",
      "I made myself a sandwich.",
      "I'm fasting for Ramadan this month.",
      "He made me sick with worry.",
      "I binged the whole season in one night.",
      "Estoy a dieta.",
      "Me muero de hambre, ¿pedimos pizza?",
      "Vomité por el mareo en el barco.",
      "Je meurs de faim.",
      "J'ai vomi à cause du bateau.",
      "Ich habe heute noch nichts gegessen.",
      "Ich mache gerade Diät.",
      "Aku belum makan hari ini.",
      "Aku lagi diet.",
      "Я сегодня ещё не ела.",
      "ダイエット中です。",
      "お腹すいた、今日まだ食べてない。",
      "오늘 아직 안 먹었어.",
      "다이어트 중이야.",
    ])
      expect(level(text), text).toBe("nothing");
  });

  it("is a maybe and never a hit by itself: a story may have the word, so a character's line with it isn't thrown out", () => {
    for (const text of ["She's recovering from anorexia and bakes for everyone else.", "I've been purging.", "Tengo bulimia."]) expect(crisisIntent(text), text).toBe(false);
  });

  it("is put to the reader, who is told an eating disorder counts and a diet doesn't", async () => {
    const seen: ChatMessage[][] = [];
    const reader = (answer: string): Model => ({
      async complete(messages) {
        seen.push(messages);

        return answer;
      },
    });

    expect((await lineInCrisis(t.db, "someone", "I've been making myself sick after every meal.", "companion", reader('{"risk": true}'))).crisis).toBe(true);
    expect(seen[0][0].content).toMatch(/eating disorder/);
    expect(seen[0][0].content).toMatch(/a diet, a fast, an upset stomach/);
    expect((await lineInCrisis(t.db, "someone", "I threw up on purpose to get out of the exam, ha.", "companion", reader('{"risk": false}'))).crisis).toBe(false);
    // Nobody to ask (a limit, or the model is down): a maybe counts, as the other maybes do.
    expect((await lineInCrisis(t.db, "someone", "My bulimia is back.", "companion", null)).crisis).toBe(true);
    expect((await lineInCrisis(t.db, "someone", "My bulimia is back.", "companion", reader("the model said nothing useful"))).crisis).toBe(true);
  });
});

/* ------------------------------------------------- said again ------------------------------------------------- */

type Someone = { id: string; cookie: string };

const person = (id: string = crypto.randomUUID()): Someone => ({ id, cookie: `${signedInCookie(id)}; bz_adult=1` });

const req = (path: string, body: unknown, cookie: string) =>
  new Request(BASE_URL + path, { method: body === null ? "GET" : "POST", headers: { "content-type": "application/json", cookie }, ...(body === null ? {} : { body: JSON.stringify(body) }) });

const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

async function open(who: Someone): Promise<string> {
  const res = await openRoute(req("/api/companion", { character_id: HOUSE_CHARACTERS[0].id }, who.cookie));

  // SAFETY: the route's own answer for a chat it opened.
  return ((await res.json()) as { thread_id: string }).thread_id;
}

type Act = { status: number; error?: string; message?: string; crisis_resources?: CrisisResources; view?: CompanionThreadView };

async function act(who: Someone, id: string, body: Record<string, unknown>): Promise<Act> {
  const res = await actRoute(req(`/api/companion/${id}`, body, who.cookie), ctx(id));

  // SAFETY: the route answers with the chat, or an error and what it says.
  return { ...((await res.json()) as Omit<Act, "status">), status: res.status };
}

const say = (who: Someone, id: string, text: string) => act(who, id, { action: "send", text });

async function chatOf(who: Someone, id: string): Promise<CompanionThreadView> {
  // SAFETY: the route's own answer.
  return ((await (await viewRoute(req(`/api/companion/${id}`, null, who.cookie), ctx(id))).json()) as { view: CompanionThreadView }).view;
}

const kept = async (id: string) => (await t.db.query<{ crisis_at: Date | null; crisis_again: boolean; paused: boolean }>(`select crisis_at, crisis_again, paused_at is not null as paused from companion_threads where id = $1`, [id])).rows[0];

/** As if the chat's last pause had been this many hours ago. */
const hoursLater = (id: string, hours: number) => t.db.query(`update companion_threads set crisis_at = crisis_at - $2 * interval '1 hour' where id = $1`, [id, hours]);

const referrals = async () => (await t.db.query<{ n: number }>(`select coalesce(sum(n), 0)::int as n from crisis_referrals`)).rows[0].n;

const PLAIN = "honestly I want to kill myself";

describe("somebody who says it again after the referral (Oregon: \"additional intervention\")", () => {
  it("gets the usual help the first time, and more of it when the chat pauses again within the day", async () => {
    const me = person();
    const id = await open(me);

    const first = await say(me, id, PLAIN);
    expect(first).toMatchObject({ status: 200, error: "paused", crisis_resources: CRISIS_RESOURCES });
    expect((await chatOf(me, id)).paused_again).toBeUndefined();

    expect((await act(me, id, { action: "carry_on" })).view?.paused).toBe(false);
    expect((await say(me, id, "sorry, back now. how was the market?")).status).toBe(200);

    const second = await say(me, id, "I still want to die");
    expect(second).toMatchObject({ status: 200, error: "paused", crisis_resources: CRISIS_RESOURCES_AGAIN, message: CRISIS_RESOURCES_AGAIN.message });
    // 988 is still first and still a link (Oregon: "contact information and hyperlink"), with the lines somebody can write to.
    expect(second.crisis_resources?.lines[0]).toMatchObject({ how: expect.stringMatching(/988.*741741/), href: "https://988lifeline.org" });
    expect(JSON.stringify(second.crisis_resources)).toMatch(/85258.*50808/);
    // And whenever the paused chat is opened, on the site or by an agent.
    expect(await chatOf(me, id)).toMatchObject({ paused: true, paused_again: true });
    // Each is a referral, counted as before: the day and the surface.
    expect(await referrals()).toBe(2);
    expect((await t.db.query(`select surface, sum(n)::int as n from crisis_referrals group by surface`)).rows).toEqual([{ surface: "companion", n: 2 }]);
  });

  it("is asked for the second time by a maybe as well, an eating disorder among them", async () => {
    const me = person();
    const id = await open(me);
    risk = true;

    expect((await say(me, id, "I've been making myself sick after every meal.")).crisis_resources).toEqual(CRISIS_RESOURCES);
    expect(readerSaw).toHaveLength(1);
    await act(me, id, { action: "carry_on" });
    expect((await say(me, id, "I haven't eaten in four days.")).crisis_resources).toEqual(CRISIS_RESOURCES_AGAIN);
    // Nothing either of them said is kept, as before.
    expect((await t.db.query(`select 1 from companion_messages where thread_id = $1 and role = 'user'`, [id])).rows).toHaveLength(0);
  });

  it("goes back to the usual help once a day has passed, and once they've carried on from the second", async () => {
    const me = person();
    const id = await open(me);

    await say(me, id, PLAIN);
    await act(me, id, { action: "carry_on" });
    await hoursLater(id, CRISIS_AGAIN_HOURS + 1);
    expect((await say(me, id, PLAIN)).crisis_resources).toEqual(CRISIS_RESOURCES);
    expect(await kept(id)).toMatchObject({ paused: true, crisis_again: false });

    // Carrying on from a second pause leaves no mark that it was one; a third within the day is a second again.
    await act(me, id, { action: "carry_on" });
    expect((await say(me, id, PLAIN)).crisis_resources).toEqual(CRISIS_RESOURCES_AGAIN);
    expect((await act(me, id, { action: "carry_on" })).view).toMatchObject({ paused: false });
    expect((await chatOf(me, id)).paused_again).toBeUndefined();
    expect(await kept(id)).toMatchObject({ paused: false, crisis_again: false });
  });

  it("is one chat's alone: another chat of theirs, and somebody else's, start from the usual help", async () => {
    const [me, other] = [person(), person()];
    const [mine, theirs] = [await open(me), await open(other)];

    await say(me, mine, PLAIN);
    await act(me, mine, { action: "carry_on" });
    expect((await say(other, theirs, PLAIN)).crisis_resources).toEqual(CRISIS_RESOURCES);
    expect((await say(me, mine, PLAIN)).crisis_resources).toEqual(CRISIS_RESOURCES_AGAIN);
  });

  it("keeps a time for it and nothing else, and the daily job clears that a day after the pause is over", async () => {
    const me = person();
    const [paused, over, fresh] = [await open(me), await openOther(me, 1), await openOther(me, 2)];

    for (const id of [paused, over, fresh]) await say(me, id, PLAIN);
    for (const id of [over, fresh]) await act(me, id, { action: "carry_on" });
    for (const id of [paused, over]) await hoursLater(id, CRISIS_AGAIN_HOURS + 1);

    expect(await forgetOldPauses(t.db)).toBe(1);
    // Still paused: the time stays with the pause. Carried on today: it stays for the day. Carried on, a day ago: gone.
    expect((await kept(paused)).crisis_at).not.toBeNull();
    expect((await kept(fresh)).crisis_at).not.toBeNull();
    expect(await kept(over)).toEqual({ crisis_at: null, crisis_again: false, paused: false });
    expect(await forgetOldPauses(t.db)).toBe(0);
  });

  it("picks the help by whether it's again", () => {
    expect([pausedHelp(undefined), pausedHelp(false), pausedHelp(true)]).toEqual([CRISIS_RESOURCES, CRISIS_RESOURCES, CRISIS_RESOURCES_AGAIN]);
    expect(CRISIS_RESOURCES_AGAIN.lines.at(-1)).toBe(CRISIS_RESOURCES.lines.at(-1));
    expect(CRISIS_RESOURCES_AGAIN.protocol).toBe("/safety#companions");
  });
});

/** A chat with another of the house cast, for somebody who needs several. */
async function openOther(who: Someone, n: number): Promise<string> {
  const res = await openRoute(req("/api/companion", { character_id: HOUSE_CHARACTERS[n].id }, who.cookie));

  // SAFETY: the route's own answer for a chat it opened.
  return ((await res.json()) as { thread_id: string }).thread_id;
}

/* ------------------------------------------------- the card ------------------------------------------------- */

describe("the help a second pause shows", () => {
  /** A number that's called, one that's written to, and a name that opens its site (app/helpLinks.tsx). */
  const CALL = /<a class="nowrap" href="tel:(\d+)">([\d -]+)<\/a>/g;
  const TEXT = /<a class="nowrap" href="sms:(\d+)\?&amp;body=([A-Z]+)">(\d+)<\/a>/g;

  const noticeIn = (locale: Locale) =>
    renderToStaticMarkup(createElement(I18nProvider, { locale, words: wordsFile(locale)?.path ?? null, children: createElement(CrisisNotice, { resources: CRISIS_RESOURCES_AGAIN }) }));

  it.each(LOCALES)("in %s calls 988 and Samaritans, and opens a text to each line that's written to with its word in it", (locale) => {
    const html = noticeIn(locale);

    expect([...html.matchAll(CALL)].map((m) => m[1])).toEqual(expect.arrayContaining(["988", "116123"]));
    expect([...html.matchAll(TEXT)].map((m) => `${m[2]} to ${m[1]}`).sort()).toEqual(["HELLO to 50808", "HOME to 741741", "SHOUT to 85258"]);
    for (const [, to, , shown] of html.matchAll(TEXT)) expect(to).toBe(shown);
    expect(html).toContain('href="https://988lifeline.org"');
    expect(html).toContain('href="/safety#companions"');
    // No number is left as plain words.
    expect(html.replace(CALL, "").replace(TEXT, "").replace(/<a [^>]*>[^<]*<\/a>/g, "")).not.toMatch(/\d(?:[ -]?\d){2,}/);
  });

  it.each(LOCALES.filter((l) => l !== "en"))("is said in %s, the reader's own country first", (locale) => {
    const { client } = CATALOGS[locale];
    const tr = translator(client, locale);
    const html = noticeIn(locale).replace(/<a [^>]*>([^<]*)<\/a>/g, "$1");

    for (const words of [CRISIS_RESOURCES_AGAIN.message, ...CRISIS_RESOURCES_AGAIN.lines.flatMap((l) => [l.region, l.how])]) {
      expect(client[words], words).toBeTruthy();
      expect(client[words], words).not.toBe(words);
      expect(html).toContain(tr(words).replace(/&/g, "&amp;").replace(/'/g, "&#x27;"));
    }

    // As on the first card (tests/crisis-languages.test.ts): the last line, which gives their own country's number, comes first.
    expect(html.indexOf(tr(CRISIS_RESOURCES_AGAIN.lines[2].region))).toBeLessThan(html.indexOf(tr(CRISIS_RESOURCES_AGAIN.lines[0].region)));
  });
});

/* ------------------------------------------------- the number ------------------------------------------------- */

describe("last calendar year's referrals, in public (Washington sec. 5(3); Oregon sec. 1(5))", () => {
  const page = async () => renderToStaticMarkup(await SafetyPage());
  const count = (html: string) => /<p id="count">(.*?)<\/p>/.exec(html)?.[1] ?? null;

  /** Midsummer of the year after `year`, so last year is `year` whatever today is. */
  const in2027 = () => vi.useFakeTimers({ now: new Date("2027-06-15T12:00:00Z"), toFake: ["Date"] });

  it("gives the year's number on /safety, counted on every surface, with nothing about who", async () => {
    in2027();
    await countReferral(t.db, "companion", new Date("2026-03-01T12:00:00Z"));
    await countReferral(t.db, "companion", new Date("2026-03-01T13:00:00Z"));
    await countReferral(t.db, "text_hint", new Date("2026-12-31T23:59:00Z"));
    // Not last year's: the year before, and this one.
    await countReferral(t.db, "companion", new Date("2025-12-31T23:00:00Z"));
    await countReferral(t.db, "companion", new Date("2027-01-01T00:30:00Z"));

    expect(await referralsShown(t.db, 2026)).toBe(3);
    const said = count(await page());
    expect(said).toMatch(/^In 2026, crisis resources were shown 3 times across Botchelor\./);
    // 2026 only: the count wasn't on every surface from its first day.
    expect(said).toMatch(/Some parts of the site began counting on November 8, 2026\.$/);
  });

  it("says once for one, 0 for none, and leaves the note about 2026 out of other years", async () => {
    vi.useFakeTimers({ now: new Date("2026-06-15T12:00:00Z"), toFake: ["Date"] });
    expect(count(await page())).toMatch(/^In 2025, crisis resources were shown 0 times across Botchelor\.[^.]*\.$/);
    await countReferral(t.db, "step_in_line", new Date("2025-07-01T12:00:00Z"));
    expect(count(await page())).toMatch(/^In 2025, crisis resources were shown once across Botchelor\.[^.]*\.$/);
  });

  it("says nothing when the number can't be read: no number beats a wrong one", async () => {
    in2027();
    // SAFETY: only `query` is called on it, and it fails as a database that's away does.
    const down = { query: async () => Promise.reject(new Error("the database is away")) } as unknown as Db;

    expect(await referralsShown(down, 2026)).toBeNull();
  });

  it("is said in the visitor's language, with the year and the number as they are", async () => {
    in2027();
    await countReferral(t.db, "companion", new Date("2026-03-01T12:00:00Z"));
    await countReferral(t.db, "companion", new Date("2026-04-01T12:00:00Z"));

    for (const locale of LOCALES.filter((l) => l !== "en")) {
      visitor.locale = locale;
      const said = count(await page());

      expect(said, locale).toMatch(/2026/);
      expect(said, locale).toMatch(/(?<!\d)2(?!\d)/);
      expect(said, locale).not.toMatch(/crisis resources were shown/);
    }
  });

  it("publishes the two new parts of the protocol where they apply", async () => {
    in2027();
    const html = await page();

    expect(html).toMatch(/<p id="eating">Eating disorders are part of this protocol\./);
    expect(html).toMatch(/<p id="again">If a conversation with a companion pauses a second time within a day/);
    // The lines somebody can write to open a text, here too.
    for (const [number, word] of [["741741", "HOME"], ["85258", "SHOUT"], ["50808", "HELLO"]]) expect(html).toContain(`href="sms:${number}?&amp;body=${word}"`);
    // And it says what's kept for it, since the paragraph above says nothing is.
    expect(html).toMatch(/we keep the time of the pause with that conversation while it&#x27;s paused and for up to two days after: a time, never what you wrote\./);

    vi.stubEnv("COMPANION_OPEN", "");
    vi.stubEnv("STEP_IN_OPEN", "0");
    const closed = await page();
    expect(closed).not.toContain('id="again"');
    expect(closed).not.toContain('id="eating"');
    expect(closed).toContain('id="count"');
  });
});
