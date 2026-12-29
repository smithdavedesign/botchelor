// How long somebody waits for a companion's answer, in the database's round trips (docs/companions.md "How long a reply
// takes"): the ones before a model is asked, and the ones after it answered. A model takes about a second of its own,
// and each round trip in a row adds ~25 ms on prod: at 31 of them, before December 2026, half the wait was ours.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { POST as openRoute } from "@/app/api/companion/route";
import { GET as viewRoute, POST as actRoute } from "@/app/api/companion/[id]/route";
import { setAgeReadersForTests } from "@/lib/age-ask";
import { signSession } from "@/lib/auth";
import { setCompanionModelForTests } from "@/lib/companion";
import { setDbForTests, type Db } from "@/lib/db";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { BASE_URL, setupEpisode, signedInCookie, startTestDb, TEST_SESSION_SECRET } from "./helpers";
import { farAway } from "./round-trips";

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, has: () => false, getAll: () => [] }), headers: async () => new Headers() }));
// What a reply leaves for after the answer is sent (its notes, its scene's sheet) keeps nobody waiting: not counted here.
vi.mock("@/lib/sets", async (original) => ({ ...(await original<typeof import("@/lib/sets")>()), inBackground: () => {} }));

/**
 * The most round trips in a row before the model is asked, and after it answered. A typed message waits for 7 and 2
 * (2026-12-29): the limits beside the chat, the character, the count, their line kept, then all the reply knows, ten
 * reads at a time (the pool), its notes last since they wait for the lines. After: the reply kept, then the chat as it
 * stands. A guest has the address's limit too, and "Again" sets the old one aside.
 */
const BUDGET = { before: 9, after: 3 };

let t: Awaited<ReturnType<typeof startTestDb>>;
let far: ReturnType<typeof farAway>;
let askedAt: number[] = [];
let failing: string | null = null;

/** Refuses the statements that hold `failing`, as a database that went away does. */
const breakable = (db: Db): Db => ({
  query: async (sql, params) => {
    if (failing && sql.includes(failing)) throw new Error("the database went away");

    return db.query(sql, params);
  },
  exec: (sql) => db.exec(sql),
});

beforeAll(async () => {
  t = await startTestDb();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
  vi.stubEnv("COMPANION_OPEN", "1");
  setAgeReadersForTests({ quick: null, careful: null });
  far = farAway(breakable(t.db));
}, 120_000);
afterEach(() => {
  failing = null;
  setDbForTests(t.db);
});
afterAll(async () => {
  setCompanionModelForTests(null);
  await t.close();
});

const LINES = ["Tell me more about that.", "I burnt the soup again, so it's toast tonight.", "You'd like the harbour in this weather.", "Somebody left a violin in the hall. No note.", "What did you do with the afternoon?"];
let said = 0;

/** A model that answers at once, in three bubbles, and remembers how deep the request was when it was asked. */
const answers = () =>
  setCompanionModelForTests({
    async complete() {
      askedAt.push(far.depth());
      said++;

      return JSON.stringify({ messages: [LINES[said % LINES.length], `That was number ${said}, if anybody counts.`, `And ${said + 1} is on its way.`] });
    },
  });

const signedIn = (id: string) => `${signedInCookie(id)}; bz_adult=1`;
const guest = (id: string) => `bz_sess=${signSession({ uid: id, authenticated: false })}; bz_adult=1`;
const post = (cookie: string, path: string, body: object) => new Request(BASE_URL + path, { method: "POST", headers: { "content-type": "application/json", cookie }, body: JSON.stringify(body) });

async function open(cookie: string, characterId: string): Promise<string> {
  const opened: { thread_id: string } = await (await openRoute(post(cookie, "/api/companion", { character_id: characterId }))).json();

  return opened.thread_id;
}

const move = (cookie: string, id: string, body: object) => actRoute(post(cookie, `/api/companion/${id}`, body), { params: Promise.resolve({ id }) });
const say = (text: string) => ({ action: "send", text });

/** One of the makers' own characters after a date that went somewhere, which is told more than anybody else's. */
async function ownCharacter() {
  const { creator, character } = await setupEpisode("second_date");

  return { cookie: `${creator}; bz_adult=1`, character: character.id };
}

describe("a companion's reply", () => {
  it.each([
    ["to somebody signed in", async () => ({ cookie: signedIn(crypto.randomUUID()), character: HOUSE_CHARACTERS[0].id }), say("What are you up to tonight?")],
    ["to a guest", async () => ({ cookie: guest(crypto.randomUUID()), character: HOUSE_CHARACTERS[1].id }), say("What are you up to tonight?")],
    ["from a character of their own", ownCharacter, say("How was that date?")],
    ["drawn again", async () => ({ cookie: signedIn(crypto.randomUUID()), character: HOUSE_CHARACTERS[2].id }), { action: "regenerate" }],
  ])("%s waits for a handful of round trips, not thirty", async (kind, who, what) => {
    answers();
    const { cookie, character } = await who();
    const id = await open(cookie, character);

    expect((await move(cookie, id, say("Morning. How did you sleep?"))).status).toBe(200);
    setDbForTests(far.db);
    far.start();
    askedAt = [];
    const r = await move(cookie, id, what);
    const [before, all] = [askedAt[0] ?? Infinity, far.depth()];
    // PERF_TRACE=1: each query of every kind, by the round trip it starts in, and where it came from.
    if (process.env.PERF_TRACE) console.info(`\n${kind}: ${before} + ${all - before}\n${far.asked().map((q) => `  ${String(q.at).padStart(3)}  ${q.from.padEnd(76)} ${q.sql.slice(0, 70)}`).join("\n")}`);

    expect(r.status).toBe(200);
    expect(askedAt).toHaveLength(1);
    expect(before, `round trips before the model was asked: ${before}`).toBeLessThanOrEqual(BUDGET.before);
    expect(all - before, `round trips after it answered: ${all - before}`).toBeLessThanOrEqual(BUDGET.after);
  }, 60_000);

  it("keeps what somebody said, and what they're answered, in one statement each", async () => {
    answers();
    const cookie = signedIn(crypto.randomUUID());
    const id = await open(cookie, HOUSE_CHARACTERS[3].id);
    setDbForTests(far.db);
    far.start();
    const r = await move(cookie, id, say("I finally cleaned the kitchen."));
    const { view }: { view: { messages: { role: string; text: string; at: string }[] } } = await r.json();
    const writes = far.asked().filter((q) => q.sql.includes("insert into companion_messages") || q.sql.includes("update companion_threads"));
    const theirs = view.messages.findIndex((m) => m.role === "user");
    const bubbles = view.messages.slice(theirs + 1);

    expect(writes).toHaveLength(2);
    expect(view.messages[theirs].text).toBe("I finally cleaned the kitchen.");
    expect(bubbles.map((m) => m.text)).toEqual([LINES[said % LINES.length], `That was number ${said}, if anybody counts.`, `And ${said + 1} is on its way.`]);
    expect(bubbles.map((m) => m.at)).toEqual([...bubbles.map((m) => m.at)].sort());
  }, 60_000);

  it.each([
    ["their line can't be kept", "insert into companion_messages"],
    ["what the character knows can't be read", "from companion_facts where thread_id = $1 and kind <> $2"],
  ])("answers with an error when %s, and nothing it had begun is left unheard", async (_, statement) => {
    answers();
    const cookie = signedIn(crypto.randomUUID());
    const id = await open(cookie, HOUSE_CHARACTERS[4].id);
    setDbForTests(breakable(t.db));
    failing = statement;
    vi.spyOn(console, "error").mockImplementation(() => {});

    // A promise that fails with nobody listening ends this run (vitest: "Unhandled Rejection"), and the server on prod.
    expect((await move(cookie, id, say("Are you there?"))).ok).toBe(false);
    failing = null;
    expect((await move(cookie, id, say("Are you there now?"))).status).toBe(200);
  });
});

describe("opening a chat", () => {
  it("reads it, the replies left and the extras side by side", async () => {
    answers();
    const cookie = signedIn(crypto.randomUUID());
    const id = await open(cookie, HOUSE_CHARACTERS[0].id);
    setDbForTests(far.db);
    far.start();
    const r = await viewRoute(new Request(`${BASE_URL}/api/companion/${id}`, { headers: { cookie } }), { params: Promise.resolve({ id }) });

    expect(r.status).toBe(200);
    expect(far.depth(), `round trips: ${far.depth()}`).toBeLessThanOrEqual(3);
  }, 60_000);
});
