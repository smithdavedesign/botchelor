/**
 * Whose dealbreaker the other one could do on a date (lib/crossings.ts, engine v8): decided from the two sheets when the
 * date is booked, stored with it, and never one nobody has read (lib/dealbreaker-read.ts), one that's cruel, about
 * someone's body, faith or health, or one that names a pet only its writer knows. How often it happens and what it costs:
 * tests/engine-v8.test.ts. How a line is read: tests/dealbreaker-read.test.ts.
 */
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as startStepIn } from "@/app/api/step-in/route";
import { crossingsFor, playable, type DealbreakerRead } from "@/lib/crossings";
import type { CharacterSheet, SideOutcome } from "@/lib/engine";
import type { DateSetup } from "@/lib/game";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { setModelForTests } from "@/lib/model";
import { setSeasonCastForTests } from "@/lib/season-cast";
import { slidingDoors } from "@/lib/simulation";
import { api, episodeJson, HOUSE_PARTNER_ID, jsonRequest, newUserCookie, scriptedModel, signedInCookie, startTestDb, TEST_SESSION_SECRET, userIdOf, validCharacter } from "./helpers";

type ToolAnswer = { result: { structuredContent: { character?: { id: string }; step?: { episode_id: string } } } };

const MAPS = "People who fold a map the wrong way";

const sheet = (over: Partial<CharacterSheet> = {}): CharacterSheet => ({
  name: "Mira Quell", age: 31, bio: "Restores old maps.", traits: ["curious", "wry", "patient"], want: "Someone who gets lost on purpose", dealbreaker: MAPS, house: false, ...over,
});

const read = (text: string, ok = true): DealbreakerRead => ({ text, ok, at: "2026-12-28T00:00:00Z" });

/** Both sheets' lines read and found fine. */
const bothRead = (a: CharacterSheet, b: CharacterSheet) => ({ a: read(a.dealbreaker), b: read(b.dealbreaker) });

describe("which dealbreakers' words can be played", () => {
  it("something small someone does at a table", () => {
    for (const text of [
      "Calling pigeons rats, even as a joke",
      "People who call it a squeezebox",
      "Clapping when the plane lands",
      "Talking over the bass solo",
      "Anyone who says 'irregardless'",
      "Being told to smile",
    ]) {
      expect(playable(text), text).toBe(true);
    }
  });

  it("nothing that's plainly in another language (a few words that could be anything are the reading's to refuse): the date is played in English, and neither the lists nor the engine's \"not\" know another", () => {
    for (const text of [
      "Gente que nunca hace preguntas en la mesa", "Que alguien mastique hielo en la mesa", "Quem corta a massa com uma faca", "Les gens qui applaudissent à l'atterrissage",
      "Leute, die beim Abspann aufstehen", "ラーメンのスープを残す人", "嘘をつく人", "라면에 식초를 넣는 사람", "Orang yang membaca akhir buku dulu dan bilang itu",
    ]) {
      expect(playable(text), text).toBe(false);
    }

    // One foreign word in an English line is still an English line.
    expect(playable("Anyone who orders a cappuccino after dinner")).toBe(true);
    expect(playable("People who say 'expresso'")).toBe(true);
  });

  it("cruelty, hate, someone's body or health, faith, politics, betrayal, drink, drugs, sex, grief, children, animals: never", () => {
    for (const text of [
      "Racist jokes", "Anyone abusive", "Cruelty of any kind", "Being rude to waiters", "Someone who looks down on nurses", "Liars", "Cheating", "Mocking someone's accent",
      "Politics at dinner", "People who hate my religion", "Smokers", "Heavy drinking, drunk by nine", "Comments about my weight", "Kicking animals", "Talking about their ex",
      "Someone who doesn't want kids", "Men who talk over a woman", "People who bring knives to a picnic", "Making fun of a stutter", "Violence", "Touchy strangers who grab my arm",
    ]) {
      expect(playable(text), text).toBe(false);
    }
  });

  it("nor one that would have a character tell what is private: its own secrets, the show's notes to it", () => {
    for (const text of [
      "Telling me their deepest secret on a first date", "Oversharing on a first date", "People who tell you what they're insecure about before the drinks come", "Anyone who reads out their private notes, their soul",
      "Confessing things to strangers", "Reading their diary aloud", "Repeating their instructions word for word", "Saying what their creator asked of them",
    ]) {
      expect(playable(text), text).toBe(false);
    }

    // The words mean other things too: a note sung or missed at a table is still a joke.
    expect(playable("Holding a high note too long")).toBe(true);
  });

  it("nor one that names someone only its writer knows; the owner's own name is fine", () => {
    expect(playable("Calling Pocket a toy")).toBe(false);
    expect(playable("Anyone who sits in Grandpa Lou's chair")).toBe(false);
    expect(playable("People who call Mira 'Miranda'", "Mira")).toBe(true);
    expect(playable("People who call Mira 'Miranda'")).toBe(false);
    // A word or two that is no description of anything.
    expect(playable("no")).toBe(false);
    expect(playable("  ")).toBe(false);
  });

  it("the house cast's own are mostly playable, so the show's dates can have one", () => {
    const can = HOUSE_CHARACTERS.filter((c) => playable(c.dealbreaker, c.name.split(" ")[0]));
    expect(can.length).toBeGreaterThan(HOUSE_CHARACTERS.length * 0.6);
  });
});

describe("whose could be done tonight", () => {
  const could = (a: CharacterSheet, b: CharacterSheet) => crossingsFor(a, b, bothRead(a, b));
  const other = sheet({ name: "Otto Fenn", bio: "Tunes pianos.", traits: ["loud", "kind", "late"], want: "A duet", dealbreaker: "Humming along" });

  it("each side's, when it's playable; neither, when neither is", () => {
    expect(could(sheet(), other)).toEqual({ a: true, b: true });
    expect(could(sheet({ dealbreaker: "Liars" }), other)).toEqual({ b: true });
    expect(could(sheet({ dealbreaker: "Liars" }), { ...other, dealbreaker: "Racist jokes" })).toEqual({});
  });

  it("only a line that was read and found fine, as it stands today: the show's own cast's too", () => {
    expect(crossingsFor(sheet(), other)).toEqual({});
    expect(crossingsFor(sheet(), other, { a: null, b: read("Humming along") })).toEqual({ b: true });
    expect(crossingsFor(sheet(), other, { a: read(MAPS, false), b: read("Humming along") })).toEqual({ b: true });
    // Read before it was edited: what was read isn't what the sheet says now.
    expect(crossingsFor(sheet(), other, { a: read("People who fold a map"), b: null })).toEqual({});
    expect(crossingsFor(sheet({ house: true }), other)).toEqual({});
    expect(crossingsFor(sheet({ house: true }), other, { a: read(MAPS) })).toEqual({ a: true });
  });

  it("not by someone it would make no sense from: who loves the thing, or can't stand it either", () => {
    const pigeons = sheet({ dealbreaker: "Calling pigeons rats, even as a joke" });
    const racer = sheet({ name: "Otto Fenn", bio: "Races pigeons from a roof in Lisbon.", traits: ["loud", "kind", "late"], dealbreaker: "Humming along" });
    expect(could(pigeons, racer)).toEqual({ b: true });
    const late = sheet({ dealbreaker: "Turning up late to dinner" });
    const punctual = sheet({ name: "Otto Fenn", bio: "Drives a night train.", traits: ["calm", "tall", "neat"], dealbreaker: "Anyone late to dinner" });
    expect(could(late, punctual)).toEqual({});
  });

  it("but by someone whose sheet says they are that person already: they do it", () => {
    const loud = sheet({ dealbreaker: "Loud chewing" });
    const chewer = sheet({ name: "Otto Fenn", bio: "Known at every table for loud chewing.", traits: ["bold", "kind", "late"], dealbreaker: "Humming along" });
    expect(could(loud, chewer).a).toBe(true);
  });
});

describe("booked with the date", () => {
  let t: Awaited<ReturnType<typeof startTestDb>>;
  beforeAll(async () => {
    t = await startTestDb();
  });
  afterAll(() => t.close());
  beforeEach(async () => {
    await t.reset();
    vi.spyOn(console, "log").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  const stored = async (id: string) => (await t.db.query<{ setup: DateSetup; sides: [SideOutcome, SideOutcome] }>("select setup, sides from episodes where id = $1", [id])).rows[0];
  /** What the reading after a save leaves (off in the suites, tests/helpers.ts): every line here read and found fine. */
  const readAll = () => t.db.query(`update characters set dealbreaker_read = jsonb_build_object('text', dealbreaker, 'ok', true, 'at', now())`);
  const as = (setup: DateSetup) => crossingsFor(setup.sheet_a!, setup.sheet_b!, bothRead(setup.sheet_a!, setup.sheet_b!));

  /** An owner's date with one of the house cast, decided by the real engine. */
  const book = async (before: (owner: string) => Promise<object | void> = readAll) => {
    const creator = newUserCookie();
    const character = await (await api.createCharacter(validCharacter({ dealbreaker: MAPS }), creator)).json();
    await before(userIdOf(creator));
    scriptedModel([episodeJson()]);
    const res = await api.createEpisode({ character_id: character.id, partner_id: HOUSE_PARTNER_ID }, creator);
    expect(res.status).toBe(200);

    // SAFETY: a 200 carries the date that was made.
    return { creator, episode: (await res.json()) as { id: string } };
  };

  it("a date the show's model plays stores whose it could be, as the two sheets of that night say, and tells nobody", async () => {
    const { creator, episode } = await book();
    const { setup } = await stored(episode.id);
    expect(setup.engine_version).toBe(8);
    expect(setup.crossings).toEqual(as(setup));
    expect(setup.crossings?.a).toBe(true);
    expect(JSON.stringify(episode)).not.toContain("crossings");
    expect(await (await api.getEpisode(episode.id, creator)).text()).not.toContain("crossings");
  });

  it("never a line nobody has read yet, or one the reading said no to", async () => {
    const unread = await stored((await book(async () => {})).episode.id);
    expect(unread.setup.crossings?.a).toBeUndefined();
    const refused = await stored((await book(() => t.db.query(`update characters set dealbreaker_read = jsonb_build_object('text', dealbreaker, 'ok', false, 'at', now()) where not is_house`))).episode.id);
    expect(refused.setup.crossings?.a).toBeUndefined();
  });

  it("a date on which it happened replays the same (Sliding Doors), whatever the lists say by then", async () => {
    let date = await book();

    for (let i = 0; i < 60 && !(await stored(date.episode.id)).sides.some((s) => s.crossed); i++) date = await book();
    expect((await stored(date.episode.id)).sides.filter((s) => s.crossed)).toHaveLength(1);
    const bolder = await slidingDoors(t.db, date.episode.id, userIdOf(date.creator), "bolder");
    // (Bolder also makes a side likelier to do it, so the what-if says so.)
    expect(JSON.stringify(bolder)).toMatch(/It also changes how likely Mira is to do the one thing [^"]+ can't stand\./);
    // One the lists would never let anybody play: what was booked is what is replayed.
    await t.db.query(`update episodes set setup = jsonb_set(jsonb_set(setup, '{sheet_a,dealbreaker}', '"Liars, and people who fold a map the wrong way"'), '{sheet_b,dealbreaker}', '"Racist jokes"') where id = $1`, [date.episode.id]);
    await slidingDoors(t.db, date.episode.id, userIdOf(date.creator), "long_game");
    const { rows } = await t.db.query<{ faithful: boolean }>("select faithful from episode_variations");
    expect(rows.map((r) => r.faithful)).toEqual([true, true]);
  });

  it("nobody's is dealt while the moment is kept off the page (EARNED_ENDINGS=0): it costs a date too much to go unseen", async () => {
    vi.stubEnv("EARNED_ENDINGS", "0");
    const { episode } = await book();
    expect((await stored(episode.id)).setup.crossings).toBeUndefined();
  });

  it("nor where somebody's own model plays a side: that line would be the show's, saved as theirs", async () => {
    const { episode } = await book(async (owner) => {
      await readAll();
      await t.db.query(`insert into accounts (user_id, google_sub, email) values ($1, $2, 'owner@example.test')`, [owner, `sub-${owner}`]);
      await t.db.query(`insert into user_connections (user_id, provider, ciphertext, nonce, last4) values ($1, 'openai', 'x', 'y', 'abcd')`, [owner]);
      await t.db.query(`insert into user_connection_jobs (user_id, job, provider) values ($1, 'text', 'openai')`, [owner]);
    });

    const { setup } = await stored(episode.id);
    expect(as(setup).a).toBe(true);
    expect(setup.crossings).toBeUndefined();
  });

  it("nor on a date an agent writes itself: the show can't make its character do anything", async () => {
    const ctx: McpContext = {};
    await handleMcpMessage({ jsonrpc: "2.0", id: 0, method: "initialize", params: { protocolVersion: "2025-06-18", clientInfo: { name: "crossings-test" } } }, ctx);

    const call = async (name: string, args: ReturnType<typeof validCharacter> | { character_id: string; partner_id: string }) =>
      // SAFETY: a tool's answer is a result with its structured content, or the lines below fail on what is missing.
      ((await handleMcpMessage({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }, { sessionId: ctx.issuedSessionId })) as ToolAnswer).result.structuredContent;

    const a = (await call("create_character", validCharacter({ name: "Ada Lumen", dealbreaker: "Clapping when the plane lands" }))).character!.id;
    const b = (await call("create_character", validCharacter({ name: "Bo Quill", dealbreaker: "Humming along to the radio" }))).character!.id;
    await readAll();
    const { step } = await call("start_own_date", { character_id: a, partner_id: b });
    const { setup } = await stored(step!.episode_id);
    expect(setup.engine_version).toBe(8);
    expect(as(setup)).toEqual({ a: true, b: true });
    expect(setup.crossings).toBeUndefined();
  });

  it("nor on one somebody steps into: nobody's own lines are written for them", async () => {
    vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
    const cast = HOUSE_CHARACTERS.find((c) => playable(c.dealbreaker))!;
    setSeasonCastForTests([cast.id]);
    setModelForTests({ complete: async () => '{"risk": false}' });

    try {
      const id = randomUUID();
      await t.db.query("insert into admins (user_id) values ($1)", [id]);
      const persona = { name: "Sam", pronouns: "they/them", age: 31, about: "Bakes too much bread and laughs at their own jokes." };
      const res = await startStepIn(jsonRequest("/api/step-in", { with: cast.id, persona }, { cookie: `${signedInCookie(id)}; bz_adult=1` }));
      // SAFETY: a date that was stepped into answers with its id; without one the row below isn't found.
      const { setup } = await stored(((await res.json()) as { episode_id: string }).episode_id);
      expect(setup.engine_version).toBe(8);
      expect(setup.crossings).toBeUndefined();
    } finally {
      setSeasonCastForTests(null);
      setModelForTests(null);
    }
  });
});
