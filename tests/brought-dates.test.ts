// Dates with a character somebody brought here from another app (lib/brought.ts). Who sees a date when nobody says, which
// goes for every private character (lib/rules.ts dateVisibility); that nothing with one off the show is ever public, and
// it meets nobody else's; and that no way to a date opens until its sheet is finished (lib/brought-gate.ts).
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as bookForOwner } from "@/app/api/admin/book-date/route";
import { POST as takePrize } from "@/app/api/cast-date/route";
import { POST as inThread } from "@/app/api/companion/[id]/route";
import { POST as roleplayTogether } from "@/app/api/couples/[a]/[b]/roleplay/route";
import { POST as propose } from "@/app/api/couples/[a]/[b]/proposal/route";
import { POST as takeDateLink } from "@/app/api/date-links/[code]/route";
import { POST as takeDouble } from "@/app/api/double-links/[code]/route";
import { POST as answerDouble } from "@/app/api/doubles/[id]/route";
import { POST as double } from "@/app/api/doubles/route";
import { POST as secondDate } from "@/app/api/episodes/[id]/second-date/route";
import { POST as mixer } from "@/app/api/mixer/route";
import { POST as stepInMove } from "@/app/api/step-in/[id]/route";
import { POST as stepIn } from "@/app/api/step-in/route";
import { GET as deck, POST as swipe } from "@/app/api/swipes/route";
import { saveBrought } from "@/lib/bring";
import { openThread } from "@/lib/companion";
import { ensureDateLink } from "@/lib/date-invites";
import { setDbForTests } from "@/lib/db";
import { ensureDoubleLink } from "@/lib/double-links";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { handleMcpMessage } from "@/lib/mcp";
import { setModelForTests } from "@/lib/model";
import { dateVisibility } from "@/lib/rules";
import { runDueScheduledDates, scheduleDate } from "@/lib/scheduled-dates";
import { setSeasonCastForTests } from "@/lib/season-cast";
import { createTemplateParty } from "@/lib/watch";
import { api, BASE_URL, episodeJson, jsonRequest, scriptedModel, scriptOutcome, signedInCookie, startTestDb, TEST_SESSION_SECRET, validCharacter } from "./helpers";

type Someone = { id: string; cookie: string };

type Said = { status: number; body: Record<string, unknown> };

const [HOUSE, HOUSE_2, HOUSE_3] = HOUSE_CHARACTERS.map((c) => c.id);
const NAME = "Quillon Thistlewood";
const SHEET = { traits: ["patient", "dry", "nocturnal"], want: "Someone who hears the bells", dealbreaker: "Alarm clocks" };
const PASSWORD = ["pw", "for", "brought", "dates"].join("-");

let t: Awaited<ReturnType<typeof startTestDb>>;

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
  vi.stubEnv("FRONTIER_PASSWORD", PASSWORD);

  for (const level of ["log", "info", "warn", "error"] as const) vi.spyOn(console, level).mockImplementation(() => {});
  setSeasonCastForTests([HOUSE, HOUSE_2, HOUSE_3]);
  scriptOutcome({ ending: "second_date" });
  scriptedModel(Array.from({ length: 8 }, () => episodeJson()));
});

afterEach(() => {
  setSeasonCastForTests(null);
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const someone = (): Someone => {
  const id = randomUUID();

  return { id, cookie: signedInCookie(id) };
};

/** Made in the builder, and kept private when `visibility` says so. */
async function made(whose: Someone, { visibility, ...sheet }: Record<string, unknown> = {}): Promise<string> {
  const { id } = await (await api.createCharacter(validCharacter(sheet), whose.cookie)).json();

  if (visibility) expect((await api.editCharacter(id, { visibility }, whose.cookie)).status).toBe(200);

  return id;
}

/** As the short form saves it: a name, an age, who he is, and nothing a date is played from. */
const brought = async (whose: Someone): Promise<string> =>
  (await saveBrought(t.db, { userId: whose.id, key: randomUUID(), name: NAME, age: 41, who: "He mends clocks.", pronouns: "he/him", from: "cai", left: ["We were in the tower."], about: [] })).characterId;

async function finished(whose: Someone): Promise<string> {
  const id = await brought(whose);
  expect((await api.editCharacter(id, SHEET, whose.cookie)).status).toBe(200);

  return id;
}

type Route = (req: Request, ctx: { params: Promise<never> }) => Promise<Response>;

/** One request, as `whose`, to a route with those parts in its address. */
async function post(route: unknown, whose: Someone, body: unknown, params: Record<string, string> = {}, headers: Record<string, string> = {}): Promise<Said> {
  const req = jsonRequest("/api/here", body, { cookie: `${whose.cookie}; bz_adult=1` });

  for (const [name, value] of Object.entries(headers)) req.headers.set(name, value);
  const res = await (route as Route)(req, { params: Promise.resolve(params as never) });

  return { status: res.status, body: await res.json() };
}

/** The same over MCP, where a person's id and an agent's are one only while bare ids count: a refusal has the route's words and details. */
async function tool(name: string, whose: Someone, args: Record<string, unknown>): Promise<Said> {
  vi.stubEnv("LEGACY_BARE_UID", "1");

  const said = (await handleMcpMessage({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: { ...args, agent_id: whose.id } } }, {}))!.result as {
    isError?: boolean;
    content: { text: string }[];
    structuredContent?: Record<string, unknown>;
  };

  const { code, ...rest } = said.structuredContent ?? {};

  return { status: said.isError ? 409 : 200, body: said.isError ? { ...rest, error: code, message: said.content[0].text.replace(/^Error: /, "") } : rest };
}

const seenBy = async (episodeId: string): Promise<string> => (await t.db.query<{ visibility: string }>(`select visibility from episodes where id = $1`, [episodeId])).rows[0].visibility;
const newest = async () => (await t.db.query<{ id: string; character_a: string; character_b: string; visibility: string }>(`select id, character_a, character_b, visibility from episodes order by created_at desc, id limit 1`)).rows[0];

/** A date of theirs that's over and that both want another of, written straight in: a pair's history, without a week's dates spent on it. */
async function dated(a: string, b: string, visibility = "public"): Promise<string> {
  const id = randomUUID();
  const side = JSON.stringify({ wants_another: true, agenda_met: true, satisfied: true, dealbreaker_hit: null, want_met: null, note_followed: null });
  await t.db.query(
    `insert into episodes (id, creator_id, character_a, character_b, setting, goals, scenes, twist, finale, ending, seed, status, visibility, revealed_at, transcript, sides, setup)
     select $1, owner_id, $2, $3, 'a table', '[]', '[]', 'a twist', 'a finale', 'second_date', 1, 'ready', $4, now(), '[]', $5::jsonb, '{"venue":"jazz_bar"}' from characters where id = $2`,
    [id, a, b, visibility, `[${side},${side}]`],
  );

  return id;
}

/** The text about a date with its chips, in its person's thread with it. */
async function chips(whose: Someone, id: string, episodeId: string): Promise<{ thread: string; message: string }> {
  const opened = await openThread(t.db, whose.id, id, new Date(), { opener: false });

  if (!opened.ok) throw new Error("no thread");
  const message = randomUUID();
  await t.db.query(`insert into companion_messages (id, thread_id, role, text, via, offers) values ($1, $2, 'character', 'So. That happened.', 'text', $3::jsonb)`, [
    message, opened.thread_id, JSON.stringify({ episode_id: episodeId, partner_id: HOUSE, partner: "Rafe", kinds: ["someone_new", "second_date", "advice"] }),
  ]);

  return { thread: opened.thread_id, message };
}

const prize = (whose: Someone) => t.db.query(`insert into cast_date_weeks (week_id, user_id, granted_at, expires_at) values ($1, $2, now(), now() + interval '9 days')`, [randomUUID(), whose.id]);
const scheduled = async (whose: Someone, id: string) => scheduleDate(t.db, whose.id, { character_id: id, partner_id: HOUSE, at: new Date(Date.now() + 60 * 60_000).toISOString() });

describe("who sees a date when nobody says", () => {
  it("everyone, unless a person's character on it is private; never everyone while one is off the show", () => {
    const [cast, shown, hidden, off] = [{ is_house: true }, { is_house: false, visibility: "public" }, { is_house: false, visibility: "private" }, { is_house: false, visibility: "private", brought_at: "2026-12-27" }];
    expect(dateVisibility(undefined, [shown, cast])).toBe("public");
    expect(dateVisibility(undefined, [hidden, cast])).toBe("unlisted");
    expect(dateVisibility(undefined, [shown, hidden])).toBe("unlisted");
    expect(dateVisibility("public", [hidden, cast])).toBe("public");
    expect(dateVisibility(undefined, [off, cast])).toBe("unlisted");
    expect(dateVisibility("public", [off, cast])).toBe("unlisted");
    expect(dateVisibility("private", [off, cast])).toBe("private");
    // Brought here and put on the show since: like any other.
    expect(dateVisibility(undefined, [{ ...off, visibility: "public" }, cast])).toBe("public");
  });

  /** Every way a person's character is sent on a date without a word about who sees it. */
  const BOOKED: [way: string, book: (me: Someone, id: string) => Promise<unknown>][] = [
    ["by name", (me, id) => api.createEpisode({ character_id: id, partner_id: HOUSE }, me.cookie)],
    ["a blind date", (me, id) => api.createEpisode({ character_id: id, blind: true }, me.cookie)],
    ["from the thread, someone new", async (me, id) => {
      const { thread, message } = await chips(me, id, await dated(id, HOUSE));

      return post(inThread, me, { action: "offer", offer: "someone_new", message_id: message }, { id: thread });
    }],
    ["a second date after a public first", async (me, id) => post(secondDate, me, {}, { id: await dated(id, HOUSE) })],
    ["the week's prize", async (me, id) => {
      await prize(me);

      return post(takePrize, me, { character_id: id, cast_id: HOUSE });
    }],
    ["one the producers book for them", (me, id) => post(bookForOwner, me, { character_id: id, partner_id: HOUSE }, {}, { "x-frontier-key": PASSWORD })],
    ["one set for later", async (me, id) => {
      expect((await scheduled(me, id)).ok).toBe(true);

      return runDueScheduledDates(t.db, new Date(Date.now() + 2 * 60 * 60_000));
    }],
    ["one their agent books", (me, id) => tool("go_on_date", me, { character_id: id, partner_id: HOUSE })],
    ["one their agent plays", async (me, id) => tool("start_own_date", me, { character_id: id, partner_id: await made(me, { name: "Wren Halloway" }) })],
  ];

  it.each(BOOKED)("%s", async (_, book) => {
    for (const [visibility, seen] of [["public", "public"], ["private", "unlisted"]]) {
      const me = someone();
      const id = await made(me, { name: `Mira ${visibility}`, visibility });
      const before = await t.count("episodes");
      await book(me, id);
      expect(await t.count("episodes")).toBeGreaterThan(before);
      const { character_a: a, character_b: b, visibility: is } = await newest();
      expect([a, b]).toContain(id);
      expect(is, visibility).toBe(seen);
    }
  });

  it("an agent is told which it was, and its preview says so before", async () => {
    const me = someone();
    const id = await made(me, { visibility: "private" });
    expect((await tool("go_on_date", me, { character_id: id, partner_id: HOUSE, preview: true })).body).toMatchObject({ can_book: true, visibility: "unlisted" });
    expect((await tool("go_on_date", me, { character_id: id, partner_id: HOUSE })).body).toMatchObject({ visibility: "unlisted" });
  });

  it("what its person asks for stands", async () => {
    const me = someone();
    const id = await made(me, { visibility: "private" });

    for (const visibility of ["public", "private"]) {
      const { id: date } = await (await api.createEpisode({ character_id: id, partner_id: visibility === "public" ? HOUSE : HOUSE_2, visibility }, me.cookie)).json();
      expect(await seenBy(date)).toBe(visibility);
    }
  });
});

describe("a date with a character that's off the show", () => {
  it("is never public, whatever was asked and whoever asks", async () => {
    const me = someone();
    const its = await finished(me);
    const { id } = await (await api.createEpisode({ character_id: its, partner_id: HOUSE, visibility: "public" }, me.cookie)).json();
    expect(await seenBy(id)).toBe("unlisted");
    expect((await tool("go_on_date", me, { character_id: its, partner_id: HOUSE_2, visibility: "public", preview: true })).body).toMatchObject({ can_book: true, visibility: "unlisted" });
    const wren = await made(me, { name: "Wren Halloway" });
    expect((await tool("start_own_date", me, { character_id: its, partner_id: wren, visibility: "public", preview: true })).body).toMatchObject({ visibility: "unlisted" });
    expect((await tool("start_own_date", me, { character_id: wren, partner_id: its, visibility: "public" })).status).toBe(200);
    expect(await newest()).toMatchObject({ character_a: wren, character_b: its, visibility: "unlisted" });
  });

  it("can't be made public later: its person is told which button puts them on the show", async () => {
    const me = someone();
    const its = await finished(me);
    const { id } = await (await api.createEpisode({ character_id: its, partner_id: HOUSE }, me.cookie)).json();
    const refused = await api.setVisibility(id, "public", me.cookie);
    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({ error: "off_show", message: "Only you can see Quillon. Press “Make public” on their page first.", href: `/characters/${its}#manage`, link: "Quillon's page" });
    expect(await seenBy(id)).toBe("unlisted");
    expect((await api.setVisibility(id, "private", me.cookie)).status).toBe(200);
    // Played by its person themselves, and theirs to air: the same.
    await t.db.query(`update episodes set performed_by = 'agent', setup = setup || '{"met_via":"step_in"}' where id = $1`, [id]);
    expect(await post(stepInMove, me, { action: "air" }, { id })).toMatchObject({ status: 409, body: { error: "off_show" } });
    expect(await seenBy(id)).toBe("private");
  });

  it("isn't named to the other one's person, whose date it was too", async () => {
    const [me, them] = [someone(), someone()];
    const its = await finished(me);
    const ada = await made(them, { name: "Ada Lumen", open_to_dates: true });
    const id = await dated(ada, its, "unlisted");
    const refused = await api.setVisibility(id, "public", them.cookie);
    expect(refused.status).toBe(409);
    const said = await refused.text();
    expect(said).toContain("One of the two isn't on the show any more");
    expect(said).not.toMatch(new RegExp(`Quillon|${its}`));
  });

  it("is unlisted when it's taken off while somebody else's booking is on its way in", async () => {
    const [me, them] = [someone(), someone()];
    const its = await finished(me);
    expect((await api.editCharacter(its, { visibility: "public", open_to_dates: true }, me.cookie)).status).toBe(200);
    const ada = await made(them, { name: "Ada Lumen" });
    let taken = 0;

    // Everything the booking asks first still found it on the show.
    const last: typeof t.db.query = async (sql, params) => {
      if (sql.includes("insert into episodes") && !taken++) await api.editCharacter(its, { visibility: "private" }, me.cookie);

      return t.db.query(sql, params);
    };

    setDbForTests(Object.create(t.db, { query: { value: last } }));
    const booked = await api.createEpisode({ character_id: ada, partner_id: its, visibility: "public" }, them.cookie);
    setDbForTests(t.db);

    expect([booked.status, taken]).toEqual([200, 1]);
    expect(await seenBy((await booked.json()).id)).toBe("unlisted");
  });

  it("is unlisted when it's taken off while the show writes a date of its own with it", async () => {
    const me = someone();
    const its = await finished(me);
    const goes = async (visibility: string) => expect((await api.editCharacter(its, { visibility }, me.cookie)).status).toBe(200);
    await goes("public");

    for (const [leaves, seen] of [[false, "public"], [true, "unlisted"]] as const) {
      setModelForTests({
        async complete() {
          if (leaves) await goes("private");

          return episodeJson();
        },
      });
      expect(await createTemplateParty(t.db, its, HOUSE)).toMatchObject({ ok: true });
      expect(await newest()).toMatchObject({ character_a: its, visibility: seen });
    }
  });

  it("goes off with it when its person deletes it", async () => {
    const me = someone();
    const its = await finished(me);
    await t.db.query(`update characters set visibility = 'public' where id = $1`, [its]);
    const id = await dated(its, HOUSE);
    await t.db.query(`update characters set visibility = 'private' where id = $1`, [its]);
    expect((await api.deleteCharacter(its, me.cookie)).status).toBe(200);
    expect(await seenBy(id)).toBe("unlisted");
  });

  it("a blind date is with the cast, and nobody else's is with it", async () => {
    const [me, them] = [someone(), someone()];
    const its = await finished(me);
    expect((await api.editCharacter(its, { open_to_dates: true }, me.cookie)).status).toBe(200);
    // Nobody but these two is around: a stranger's blind date had only it to meet.
    const ada = await made(them, { name: "Ada Lumen", open_to_dates: true });
    await api.createEpisode({ character_id: ada, blind: true }, them.cookie);
    expect(await newest()).toMatchObject({ character_a: ada, character_b: expect.stringMatching(new RegExp(`${HOUSE}|${HOUSE_2}|${HOUSE_3}`)) });
    await api.createEpisode({ character_id: its, blind: true }, me.cookie);
    expect(await newest()).toMatchObject({ character_a: its, character_b: expect.stringMatching(new RegExp(`${HOUSE}|${HOUSE_2}|${HOUSE_3}`)), visibility: "unlisted" });
  });
});

describe("the gate", () => {
  let me: Someone;
  let them: Someone;

  /** Its person's other character, and somebody else's, open to dates. */
  let wren = "";
  let ada = "";

  /** A date it had with Ada while it was on the show, the text about it, and what waits for it from her side. */
  let was = "";
  let thread = "";
  let message = "";
  let dateLink = "";
  let doubleLink = "";
  let invited = "";

  /**
   * Every way to a date, to a swipe and to a night with other people, asked for `its`: with the cast and its person's own
   * ("own"), or with anybody else's ("theirs"). One added later belongs here.
   */
  const WAYS: [way: string, meets: "own" | "theirs", ask: (its: string) => Promise<Said>][] = [
    ["a date with one of the cast", "own", async (its) => said(await api.createEpisode({ character_id: its, partner_id: HOUSE }, me.cookie))],
    ["a blind date", "own", async (its) => said(await api.createEpisode({ character_id: its, blind: true }, me.cookie))],
    ["the thread's someone new", "own", () => post(inThread, me, { action: "offer", offer: "someone_new", message_id: message }, { id: thread })],
    ["the week's prize", "own", (its) => post(takePrize, me, { character_id: its, cast_id: HOUSE })],
    ["one set for later", "own", (its) => tool("schedule_date", me, { character_id: its, partner_id: HOUSE, at: new Date(Date.now() + 60 * 60_000).toISOString() })],
    ["one its agent books", "own", (its) => tool("go_on_date", me, { character_id: its, partner_id: HOUSE })],
    ["one its agent plays", "own", (its) => tool("start_own_date", me, { character_id: its, partner_id: wren })],
    ["one its agent plays as its person's other character", "own", (its) => tool("start_own_date", me, { character_id: wren, partner_id: its })],
    ["one its person plays", "own", (its) => post(stepIn, me, { with: HOUSE, character_id: its })],
    ["a date with somebody else's", "theirs", async (its) => said(await api.createEpisode({ character_id: its, partner_id: ada }, me.cookie))],
    ["a second date", "theirs", () => post(secondDate, me, {}, { id: was })],
    ["the thread's second date", "theirs", () => post(inThread, me, { action: "offer", offer: "second_date", message_id: message }, { id: thread })],
    ["a date proposed", "theirs", (its) => post(propose, me, { character_id: its }, { a: its, b: ada })],
    ["a roleplay proposed", "theirs", (its) => post(roleplayTogether, me, { character_id: its, roleplay_id: "fake_exes" }, { a: its, b: ada })],
    ["a date link taken", "theirs", (its) => post(takeDateLink, me, { character_id: its }, { code: dateLink })],
    ["a double-date link taken", "theirs", (its) => post(takeDouble, me, { character_id: its }, { code: doubleLink })],
    ["a double date", "theirs", (its) => post(double, me, { character_id: its, partner_id: HOUSE, with_character: wren, with_partner: HOUSE_2 })],
    ["a double date's invite", "theirs", () => post(answerDouble, me, { action: "accept" }, { id: invited })],
    ["a mixer", "theirs", (its) => post(mixer, me, { action: "join", character_id: its })],
    ["its deck", "theirs", async (its) => said(await (deck as unknown as Route)(new Request(`${BASE_URL}/api/swipes?character_id=${its}`, { headers: { cookie: me.cookie } }), { params: Promise.resolve({} as never) }))],
    ["a swipe", "theirs", (its) => post(swipe, me, { character_id: its, target_id: ada, like: true })],
    ["its agent's deck", "theirs", (its) => tool("swipe_deck", me, { character_id: its })],
    ["its agent's swipe", "theirs", (its) => tool("swipe", me, { character_id: its, target_id: ada, like: true })],
    ["its agent's text", "theirs", (its) => tool("send_text", me, { character_id: its, to: ada, text: "Was that the tower bell?" })],
  ];

  const said = async (res: Response): Promise<Said> => ({ status: res.status, body: await res.json() });

  /** All a refusal must leave as it was: nothing booked, kept, spent or sent. */
  const written = async () =>
    (await t.db.query(`select
      (select count(*) from episodes) as dates, (select count(*) from swipes) as swipes, (select count(*) from matches) as matches,
      (select count(*) from date_proposals) as proposals, (select count(*) from date_roleplays) as roleplays,
      (select count(*) from second_date_requests) as yeses, (select count(*) from scheduled_dates) as scheduled,
      (select count(*) from group_nights) as nights, (select count(*) from group_night_seats) as seats,
      (select count(*) from cast_date_weeks where redeemed_at is not null) as prizes, (select count(*) from notifications) as notices`)).rows[0];

  beforeEach(async () => {
    me = someone();
    them = someone();
    wren = await made(me, { name: "Wren Halloway" });
    ada = await made(them, { name: "Ada Lumen", open_to_dates: true });
    await prize(me);
  });

  /** A page gets the sentence, the code and the link; a tool that asks a route for an agent passes on the sentence. */
  const expectRefused = (answer: Said, body: { error: string; message: string; href: string }) =>
    expect(answer).toMatchObject({ status: 409, body: answer.body.error === "refused" ? { message: body.message } : body });

  /** What waits for it on somebody else's side: links to take, a table to sit at, and a date they both want again. */
  async function beside(its: string): Promise<void> {
    was = await dated(its, ada, "unlisted");
    ({ thread, message } = await chips(me, its, was));
    const link = await ensureDateLink(t.db, them.id, ada);
    await dated(ada, HOUSE_3);
    const friends = await ensureDoubleLink(t.db, them.id, ada, HOUSE_3);

    if (!link.ok || !friends.ok) throw new Error("no links");
    [dateLink, doubleLink] = [link.code, friends.code];
    invited = await doubled(them, [ada, HOUSE_3], me, [its, HOUSE]);
  }

  it.each(WAYS)("%s waits for a finished sheet, and says what's missing and where", async (_, __, ask) => {
    const its = await brought(me);
    await beside(its);
    const before = await written();
    expectRefused(await ask(its), { error: "unfinished", message: "Give Quillon three traits, something to want and a dealbreaker first.", href: `/characters/${its}/edit` });
    expect(await written()).toEqual(before);
  });

  it.each(WAYS.filter(([, meets]) => meets === "theirs"))("%s waits until it's on the show", async (_, __, ask) => {
    const its = await finished(me);
    await beside(its);
    const before = await written();
    expectRefused(await ask(its), { error: "off_show", message: "Only you can see Quillon. Press “Make public” on their page first.", href: `/characters/${its}#manage` });
    expect(await written()).toEqual(before);
  });

  it("names only what's still missing", async () => {
    const its = await brought(me);
    expect((await api.editCharacter(its, { traits: SHEET.traits, want: SHEET.want }, me.cookie)).status).toBe(200);
    expect((await said(await api.createEpisode({ character_id: its, partner_id: HOUSE }, me.cookie))).body).toMatchObject({ message: "Give Quillon a dealbreaker first.", missing: ["dealbreaker"], link: "Finish Quillon's profile" });
    // An agent's preview says it before it asks.
    expect((await tool("go_on_date", me, { character_id: its, partner_id: HOUSE, preview: true })).body).toMatchObject({ can_book: false, problems: ["Give Quillon a dealbreaker first."] });
  });

  it("an agent's preview of a second date says it too, before it asks", async () => {
    const its = await finished(me);
    const id = await dated(its, HOUSE, "unlisted");
    const preview = async () => (await tool("plan_second_date", me, { episode_id: id, preview: true })).body;
    expect(await preview()).toMatchObject({ second_date: { can_plan: true }, next_calls: [{ args: { name: "plan_second_date" } }] });

    await t.db.query(`update characters set dealbreaker = '' where id = $1`, [its]);
    const missing = "Give Quillon a dealbreaker first.";
    expect(await preview()).toMatchObject({ second_date: { can_plan: false, reason: "unfinished", note: missing } });
    expect(await preview()).not.toHaveProperty("next_calls");
    expect(await tool("plan_second_date", me, { episode_id: id })).toMatchObject({ status: 409, body: { message: missing } });
  });

  it("gives the prize back when it refuses", async () => {
    const its = await brought(me);
    expect((await post(takePrize, me, { character_id: its, cast_id: HOUSE })).status).toBe(409);
    expect(await post(takePrize, me, { character_id: wren, cast_id: HOUSE })).toMatchObject({ status: 201 });
  });

  /** A double date it was asked to, or asks for, while it was on the show: its own couple's `created_by`, the other's `invite_to`. */
  async function doubled(by: Someone, couple: [string, string], to: Someone, other: [string, string]): Promise<string> {
    const id = randomUUID();
    const [a, b] = [couple, other].map(([character_id, partner_id]) => JSON.stringify({ character_id, partner_id }));
    await t.db.query(`insert into group_nights (id, kind, venue, created_by, status, invite_to, couple_a, couple_b) values ($1, 'double', 'double_date', $2, 'invited', $3, $4::jsonb, $5::jsonb)`, [id, by.id, to.id, a, b]);

    return id;
  }

  it.each([
    ["on the site", (id: string) => post(answerDouble, them, { action: "accept" }, { id })],
    ["over MCP", (id: string) => tool("double_date", them, { accept: id })],
  ])("a double date it asked for, accepted once it's gone, is off without a word of who's gone: %s", async (_, accept) => {
    const its = await finished(me);
    const bea = await made(someone(), { name: "Bea Orchard", open_to_dates: true });
    const invites = [await doubled(me, [its, HOUSE], them, [ada, HOUSE_3]), await doubled(me, [wren, HOUSE], them, [ada, its]), await doubled(me, [its, bea], them, [ada, HOUSE_3])];
    // Its own person's refusal would say what it lacks, by name.
    await t.db.query(`update characters set dealbreaker = '' where id = $1`, [its]);

    for (const id of invites) {
      const answer = await accept(id);
      expect(answer.status).toBeGreaterThanOrEqual(400);
      expect(answer.body.message).toBe("This double date is cancelled, so its tables can't be booked. Nothing was booked, and nothing was spent.");
      expect(JSON.stringify(answer.body)).not.toMatch(new RegExp(`Quillon|${its}`));
    }

    expect((await t.db.query(`select 1 from episodes`)).rows).toEqual([]);
  });

  it("what an agent has waiting with it is in no list of theirs, takes none of their places, and is there again once it's back", async () => {
    const its = await finished(me);
    await t.db.query(`update characters set visibility = 'public', open_to_dates = true where id = $1`, [its]);
    const later = (partner_id: string, minutes: number) => tool("schedule_date", them, { character_id: ada, partner_id, at: new Date(Date.now() + minutes * 60_000).toISOString() });

    for (const [partner, minutes] of [[its, 60], [its, 70], [HOUSE, 80]] as const) expect((await later(partner, minutes)).status).toBe(200);
    const [{ id: booking }] = (await t.db.query<{ id: string }>(`select id from scheduled_dates where partner_id = $1`, [its])).rows;
    await doubled(them, [ada, HOUSE], me, [its, HOUSE_2]);
    const other = await doubled(them, [ada, HOUSE], me, [wren, HOUSE_2]);

    const lists = async () => {
      const said = [await tool("schedule_date", them, { list: true }), await tool("double_date", them, { list: true }), await tool("my_status", them, { compact: false })];

      return { ...said[0].body, ...said[1].body, names_it: JSON.stringify(said).includes(its) };
    };

    expect(await lists()).toMatchObject({ scheduled: { length: 3 }, nights: { length: 2 }, names_it: true });
    expect((await later(HOUSE, 90)).status).toBe(409);

    expect((await api.editCharacter(its, { visibility: "private" }, me.cookie)).status).toBe(200);
    expect(await lists()).toMatchObject({ scheduled: { length: 1 }, nights: [{ id: other }], names_it: false });
    expect(await tool("schedule_date", them, { cancel: booking })).toEqual(await tool("schedule_date", them, { cancel: randomUUID() }));
    expect((await later(HOUSE, 90)).status).toBe(200);

    expect((await api.editCharacter(its, { visibility: "public", open_to_dates: true }, me.cookie)).status).toBe(200);
    expect(await lists()).toMatchObject({ scheduled: { length: 4 }, nights: { length: 2 }, names_it: true });
  });

  it("the other one's person can't plan a second date with it either, and isn't told why by name", async () => {
    const its = await finished(me);
    await beside(its);
    const before = await written();
    const refused = await post(secondDate, them, {}, { id: was });
    expect(refused).toMatchObject({ status: 409, body: { error: "blocked", message: "That match is no longer available." } });
    expect(await written()).toEqual(before);
  });
});
