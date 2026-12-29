// What the chat answers a person with instead of a reply is in the language they read the site in (app/api/refusal.ts):
// a line it can't take, what has run out, what isn't there. An agent reads the same refusals in English.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

const page = vi.hoisted((): { lang: string | null } => ({ lang: null }));

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (name === "bz_lang" && page.lang ? { name, value: page.lang } : undefined), has: () => false, getAll: () => [] }),
  headers: async () => new Headers(),
}));

vi.mock("@/lib/sets", async (orig) => ({ ...(await orig<typeof import("@/lib/sets")>()), inBackground: () => {} }));

import { POST as actRoute } from "@/app/api/companion/[id]/route";
import { POST as openRoute } from "@/app/api/companion/route";
import { setCompanionModelForTests } from "@/lib/companion";
import { COMPANION_FREE_PER_DAY } from "@/lib/companion-shared";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { tFor } from "@/lib/i18n/server";
import { inTheirs, told, type Vars } from "@/lib/i18n/translate";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { BASE_URL, newUserCookie, signedInCookie, startTestDb, TEST_SESSION_SECRET } from "./helpers";

const CAST = HOUSE_CHARACTERS[0].id;
const TOO_MUCH = "send me nudes";
const KEEP_IT_PG = "The show is PG: keep it flirty, not explicit. Try saying it another way.";

let t: Awaited<ReturnType<typeof startTestDb>>;

beforeAll(async () => {
  t = await startTestDb();
});

afterAll(async () => {
  await t.close();
});

beforeEach(async () => {
  await t.reset();
  page.lang = null;
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
  vi.stubEnv("COMPANION_OPEN", "1");
  setCompanionModelForTests({ complete: async ([system]) => (system.content.startsWith("You check one message") ? '{"risk": false}' : '{"messages":["Tell me more."]}') });
});

afterEach(() => {
  setCompanionModelForTests(null);
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

type Ask = { action: "send"; text: string } | { action: "swipe"; to: "next" } | { action: "picture"; message_id: string };

const refusal = z.object({ error: z.string(), message: z.string() });
const post = (path: string, cookie: string, body: Ask | { character_id: string }) => new Request(BASE_URL + path, { method: "POST", headers: { "content-type": "application/json", cookie: `${cookie}; bz_adult=1` }, body: JSON.stringify(body) });

async function open(cookie: string): Promise<string> {
  return z.object({ thread_id: z.string() }).parse(await (await openRoute(post("/api/companion", cookie, { character_id: CAST }))).json()).thread_id;
}

async function refused(cookie: string, id: string, body: Ask) {
  const res = await actRoute(post(`/api/companion/${id}`, cookie, body), { params: Promise.resolve({ id }) });

  return { status: res.status, ...refusal.parse(await res.json()) };
}

/** Each refusal: who asks, what's so before they do, what they ask, and the English of the answer. */
type Case = { said: string; vars?: Vars; status: number; body: Ask; guest?: true; elsewhere?: true; before?: (userId: string) => Promise<void> };

const CASES: [string, Case][] = [
  ["a line it can't take", { said: KEEP_IT_PG, status: 422, body: { action: "send", text: TOO_MUCH } }],
  [
    "the day's free replies used up",
    {
      said: "That's today's {n} free replies. They come back at midnight UTC.",
      vars: { n: COMPANION_FREE_PER_DAY },
      status: 402,
      body: { action: "send", text: "Morning." },
      before: async (userId) => {
        await t.db.query(`insert into companion_usage (user_id, day, replies) values ($1, (now() at time zone 'utc')::date, $2)`, [userId, COMPANION_FREE_PER_DAY]);
      },
    },
  ],
  ["no other version to flip to", { said: "There's only this one so far. Ask for another first.", status: 409, body: { action: "swipe", to: "next" } }],
  ["a chat that isn't theirs", { said: "Not found.", status: 404, body: { action: "send", text: "Morning." }, elsewhere: true }],
  ["what needs an account", { said: "Pictures come with a free account. Sign in to take one.", status: 401, body: { action: "picture", message_id: crypto.randomUUID() }, guest: true }],
];

describe.each(["es", "pt", "fr", "de", "ja", "ko", "id"] as const)("a refusal in %s", (lang) => {
  it.each(CASES)("%s", async (_, { said, vars, status, body, guest, elsewhere, before }) => {
    const me = crypto.randomUUID();
    const cookie = guest ? newUserCookie() : signedInCookie(me);
    const id = await open(cookie);
    await before?.(me);
    const asks = elsewhere ? signedInCookie(crypto.randomUUID()) : cookie;

    const english = await refused(asks, id, body);
    expect(english).toMatchObject({ status, message: tFor("en")(said, vars) });

    page.lang = lang;
    const theirs = await refused(asks, id, body);
    expect(theirs).toEqual({ ...english, message: tFor(lang)(said, vars) });
    expect(theirs.message).not.toBe(english.message);
  });
});

describe("the English of it", () => {
  it("is what an agent reads, whatever language a browser beside it is in", async () => {
    vi.stubEnv("FRONTIER_PASSWORD", ["refusals", "admin", "key"].join("-"));
    page.lang = "es";
    const ctx: McpContext = {};
    await handleMcpMessage({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", clientInfo: { name: "refusals" } } }, ctx);

    const answer = JSON.stringify(
      await handleMcpMessage(
        { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "companion", arguments: { action: "send", adult: true, character_id: CAST, text: TOO_MUCH } } },
        { sessionId: ctx.issuedSessionId },
      ),
    );

    expect(answer).toContain(KEEP_IT_PG);
  });

  it("is kept whole in `message`, with what it was made of beside it, so several sentences are each said in theirs", () => {
    const both = told({ of: "That's today's {n} free replies. They come back at midnight UTC.", with: { n: 15 } }, { of: "The Companion Plan ({price}) has no daily limit.", with: { price: "$9" } });

    expect(both.message).toBe("That's today's 15 free replies. They come back at midnight UTC. The Companion Plan ($9) has no daily limit.");
    expect(inTheirs(both, tFor("de"))).toBe(`${tFor("de")("That's today's {n} free replies. They come back at midnight UTC.", { n: 15 })} ${tFor("de")("The Companion Plan ({price}) has no daily limit.", { price: "$9" })}`);
    // One somebody else's code wrote is said as it came: an answer in the wrong language is better than none.
    expect(inTheirs({ message: "Something new went wrong." }, tFor("de"))).toBe("Something new went wrong.");
  });
});
