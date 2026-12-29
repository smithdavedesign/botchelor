// Companions on Discord (lib/discord-app.ts, docs/discord-app.md): off without its settings, the trip to Discord's page
// and back, a line typed there as a message in the same thread under the site's own rules, the same replies a day with
// or without the plan, texts a character starts, what a restart missed, and the way out.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

vi.mock("@/lib/sets", async (orig) => ({ ...((await orig()) as object), inBackground: (work: () => Promise<unknown>) => void work().catch(() => undefined) }));

import { GET as stateRoute, POST as linkRoute } from "@/app/api/companion/discord/route";
import { GET as callback } from "@/app/api/companion/discord/callback/route";
import { POST as openRoute } from "@/app/api/companion/route";
import { DELETE as deleteMe } from "@/app/api/me/route";
import { exportAccount } from "@/lib/account";
import { postFromCharacter, setCompanionModelForTests } from "@/lib/companion";
import { COMPANION_FREE_PER_DAY } from "@/lib/companion-plan";
import { companionNotice } from "@/lib/companion-shared";
import { DISCORD_LINK_MINUTES, DISCORD_TEXT_MAX, discordAppOn, discordLinkEnd, discordLinkState, discordTextFromCharacter, finishDiscordLink, handleDiscordEvent, startDiscordApp, startDiscordLink, stopDiscordApp } from "@/lib/discord-app";
import { setDiscordFetchForTests, type DiscordRequest, type Json } from "@/lib/discord-api";
import { HURT_RESOURCES } from "@/lib/help-lines";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { FACE_LINK_MS, wasHandedOut } from "@/lib/kept-files";
import { UNDER_18_MESSAGE } from "@/lib/minor-flags";
import { characterPortrait, portraitAt } from "@/lib/portraits";
import { botToken, DISCORD_COMMANDS, DISCORD_REDIRECT_PATH, missing, setupCalls } from "@/scripts/discord-app/setup.mjs";
import { BASE_URL, signedInCookie, startTestDb, TEST_SESSION_SECRET } from "./helpers";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

let t: Awaited<ReturnType<typeof startTestDb>>;

beforeAll(async () => {
  t = await startTestDb();
});

afterAll(async () => {
  await t.close();
});

const TOKEN = "test-bot-token-not-a-real-one";
const SECRET = "test-client-secret-not-a-real-one";
const APP_ID = "1400000000000000001";
const [CAST, OTHER] = HOUSE_CHARACTERS;
const EPOCH = 1_420_070_400_000;

/** A Discord id made at a moment: what orders messages there. */
const idAt = (ms: number, n = 0) => ((BigInt(ms - EPOCH) << BigInt(22)) + BigInt(n)).toString();

type Answer = { status: number; data: Json };
type Call = { method: string; path: string; auth: string | null; body: Any };

let calls: Call[];

/** Answers in place of Discord's usual ones, by "METHOD /path". */
let answers: Record<string, Answer>;

/** Whose Discord account the next trip back is for. */
let discordUser: string;

const bodyOf = (init: DiscordRequest): Any => {
  if (!init.body) return null;

  return init.headers.get("content-type") === "application/json" ? JSON.parse(init.body) : Object.fromEntries(new URLSearchParams(init.body));
};

function usual(call: Call): Answer {
  if (call.path === "/applications/@me") return { status: 200, data: { id: APP_ID } };

  if (call.path === "/oauth2/token") return call.body.code === "good" ? { status: 200, data: { access_token: "a-short-lived-token" } } : { status: 400, data: { error: "invalid_grant" } };

  if (call.path === "/users/@me") return { status: 200, data: { id: discordUser } };

  if (call.path === "/users/@me/channels") return { status: 200, data: { id: `9${call.body.recipient_id.slice(1)}` } };

  if (call.path === "/gateway/bot") return { status: 200, data: { url: "wss://gateway.discord.gg" } };

  if (call.path.endsWith("/typing") || call.path.endsWith("/callback")) return { status: 204, data: null };

  if (call.method === "GET") return { status: 200, data: [] };

  return { status: 200, data: { id: idAt(Date.now()) } };
}

beforeEach(async () => {
  await t.reset();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
  vi.stubEnv("COMPANION_OPEN", "1");
  vi.stubEnv("DISCORD_APP_TOKEN", TOKEN);
  vi.stubEnv("DISCORD_APP_SECRET", SECRET);
  [calls, answers] = [[], {}];
  setDiscordFetchForTests(async (url, init) => {
    expect(url.startsWith("https://discord.com/api/v10/")).toBe(true);
    expect(init.headers.get("user-agent")).toMatch(/^DiscordBot \(/);
    const call = { method: init.method, path: url.slice("https://discord.com/api/v10".length), auth: init.headers.get("authorization"), body: bodyOf(init) };
    calls.push(call);
    const { status, data } = answers[`${call.method} ${call.path}`] ?? usual(call);

    return { ok: status < 300, status, text: async () => (data === null ? "" : JSON.stringify(data)) };
  });
  setCompanionModelForTests({
    async complete(messages) {
      const system = String(messages[0]?.content ?? "");

      if (system.startsWith("You check one message")) return `{"risk": false}`;

      if (system.startsWith("You are ")) return JSON.stringify({ messages: ["Tell me ~more."] });

      return "{}";
    },
  });
});

afterEach(() => {
  stopDiscordApp();
  setCompanionModelForTests(null);
  setDiscordFetchForTests(null);
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const person = () => {
  const id = crypto.randomUUID();

  return { id, cookie: `${signedInCookie(id)}; bz_adult=1` };
};

const req = (path: string, body?: unknown, cookie?: string) =>
  new Request(BASE_URL + path, { method: body === undefined ? "GET" : "POST", headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });

async function openThread(cookie: string, characterId = CAST.id) {
  const res = await openRoute(req("/api/companion", { character_id: characterId }, cookie));

  return (await read(res)).thread_id as string;
}

let people = 0;

/** An answer's JSON, unchecked: the assertions are the check. */
const read = (res: Response): Promise<Any> => res.json();
const newDiscord = () => `1${String(Date.now()).slice(-9)}${String(++people).padStart(8, "0")}`;
const channelOf = (discordId: string) => `9${discordId.slice(1)}`;
let messageNo = 0;

/** A message in the private messages with the app, as the Gateway sends it. */
const typed = (from: string, content: string, at = Date.now()) => ({ id: idAt(at, ++messageNo), channel_id: channelOf(from), type: 0, content, author: { id: from } });
const hear = (m: Json, now?: Date) => handleDiscordEvent("MESSAGE_CREATE", m, { now });
const said = (): Any[] => calls.filter((c) => c.method === "POST" && c.path.endsWith("/messages")).map((c) => ({ channel: c.path.split("/")[2], ...c.body }));
/** What a message says: the app's own words, or the character's on their card. */
const wordsOf = (m: Any): string => m.content || m.embeds[0].description;
const buttonOf = (m: Any) => m.components[0]?.components[0];
const messages = async (threadId: string) => (await t.db.query<{ role: string; text: string }>(`select role, text from companion_messages where thread_id = $1 order by created_at, id`, [threadId])).rows;
const used = async (userId: string) => (await t.db.query<{ n: number }>(`select coalesce(sum(replies), 0)::int as n from companion_usage where user_id = $1`, [userId])).rows[0].n;
const stateOf = (url: string) => new URL(url).searchParams.get("state")!;

/** Starts a link that has to go to Discord's page, and gives that page's address. */
async function trip(...args: Parameters<typeof startDiscordLink>): Promise<{ url: string }> {
  const start = await startDiscordLink(...args);

  if (!start.ok || start.linked) throw new Error("expected a trip to Discord");

  return start;
}

const linkedRows = async (userId: string) => (await t.db.query(`select 1 from discord_links where user_id = $1 and discord_id is not null`, [userId])).rows.length;

/** A person with a thread, linked to a Discord account of their own. */
async function linked(characterId = CAST.id) {
  const me = person();
  const threadId = await openThread(me.cookie, characterId);
  const start = await trip(t.db, me.id, threadId);
  const discordId = (discordUser = newDiscord());
  // Linked a minute ago: what's typed next is newer than the link.
  expect(await finishDiscordLink(t.db, me.id, { state: stateOf(start.url), code: "good" }, { now: new Date(Date.now() - 60_000) })).toEqual({ end: "linked", threadId });
  calls = [];

  return { ...me, threadId, discordId };
}

describe("off until the app has both settings", () => {
  it("offers nothing, hears nothing and connects to nothing", async () => {
    const me = person();
    const threadId = await openThread(me.cookie);

    for (const [name, value] of [["DISCORD_APP_SECRET", ""], ["DISCORD_APP_SECRET", "CHANGE_ME"], ["DISCORD_APP_TOKEN", ""]] as const) {
      vi.stubEnv("DISCORD_APP_TOKEN", TOKEN);
      vi.stubEnv("DISCORD_APP_SECRET", SECRET);
      vi.stubEnv(name, value);
      expect(discordAppOn()).toBe(false);
    }

    expect((await stateRoute(req(`/api/companion/discord?thread=${threadId}`, undefined, me.cookie))).status).toBe(404);
    expect((await linkRoute(req("/api/companion/discord", { action: "link", thread_id: threadId }, me.cookie))).status).toBe(404);
    expect((await callback(req("/api/companion/discord/callback?state=x&code=good", undefined, me.cookie))).status).toBe(404);
    expect(await discordLinkState(t.db, me.id, threadId)).toMatchObject({ on: false, linked: false });
    expect(await discordTextFromCharacter(t.db, { userId: me.id, threadId, name: CAST.name, lines: ["hi"], notice: false, photo: false, kind: "day" })).toBe(false);
    await hear(typed(newDiscord(), "hello?"));
    startDiscordApp(process.env, () => {
      throw new Error("connected while off");
    });
    expect(calls).toEqual([]);
  });

  it("is never on After Dark's own host", () => {
    expect(discordAppOn({ DISCORD_APP_TOKEN: TOKEN, DISCORD_APP_SECRET: SECRET })).toBe(true);
    expect(discordAppOn({ DISCORD_APP_TOKEN: TOKEN, DISCORD_APP_SECRET: SECRET, AFTER_DARK_ONLY: "1", AFTER_DARK_ORIGIN: "https://ad.example.com" })).toBe(false);
  });
});

describe("linking", () => {
  it("is for accounts past the 18+ gate, from a thread of their own", async () => {
    const me = person();
    const threadId = await openThread(me.cookie);
    const ask = (cookie?: string, id = threadId) => linkRoute(req("/api/companion/discord", { action: "link", thread_id: id }, cookie));
    expect((await ask("bz_adult=1")).status).toBe(401);
    expect((await ask(me.cookie.replace("; bz_adult=1", ""))).status).toBe(403);
    expect((await ask(person().cookie)).status).toBe(404);
    expect((await ask(me.cookie, "no-such-thread")).status).toBe(404);
    expect((await linkRoute(req("/api/companion/discord", { action: "nonsense" }, me.cookie))).status).toBe(422);
    expect(calls).toEqual([]);
  });

  it("goes to Discord's page and back, says who they're talking with and that it's an AI, and keeps no token", async () => {
    const me = person();
    const threadId = await openThread(me.cookie);
    const res = await linkRoute(req("/api/companion/discord", { action: "link", thread_id: threadId }, me.cookie));
    const body = await read(res);
    expect(body.state).toEqual({ on: true, linked: false, here: false, open: null, per_day: COMPANION_FREE_PER_DAY });
    const url = new URL(body.url);
    expect(url.origin + url.pathname).toBe("https://discord.com/oauth2/authorize");
    expect(Object.fromEntries(url.searchParams)).toMatchObject({ client_id: APP_ID, response_type: "code", integration_type: "1", scope: "identify applications.commands", redirect_uri: `${BASE_URL}${DISCORD_REDIRECT_PATH}` });
    // The code is kept hashed, never as sent.
    expect((await t.db.query<Any>(`select code_hash from discord_links where user_id = $1`, [me.id])).rows[0].code_hash).not.toContain(stateOf(body.url));

    discordUser = newDiscord();
    const back = `/api/companion/discord/callback?code=good&state=${stateOf(body.url)}`;
    const done = await callback(req(back, undefined, me.cookie));
    expect([done.status, done.headers.get("location")]).toEqual([302, `/companion/${threadId}?discord=linked`]);
    const trade = calls.find((c) => c.path === "/oauth2/token")!;
    expect(trade).toMatchObject({ auth: null, body: { client_id: APP_ID, client_secret: SECRET, grant_type: "authorization_code", code: "good", redirect_uri: `${BASE_URL}${DISCORD_REDIRECT_PATH}` } });
    expect(calls.find((c) => c.path === "/users/@me")!.auth).toBe("Bearer a-short-lived-token");
    expect(said()).toHaveLength(1);
    expect(said()[0]).toMatchObject({ channel: channelOf(discordUser), allowed_mentions: { parse: [] } });
    expect(said()[0].content).toContain(`You're talking with ${CAST.name} here`);
    expect(said()[0].content).toContain("Everyone on Botchelor is an AI character");
    const kept = (await t.db.query<{ row: string }>(`select d::text as row from discord_links d where user_id = $1`, [me.id])).rows[0].row;
    expect(kept).not.toContain("a-short-lived-token");
    const state = await (await stateRoute(req(`/api/companion/discord?thread=${threadId}`, undefined, me.cookie))).json();
    expect(state).toEqual({ on: true, linked: true, here: true, open: `https://discord.com/channels/@me/${channelOf(discordUser)}`, per_day: COMPANION_FREE_PER_DAY });

    // Loaded again, it says the same and trades nothing.
    calls = [];
    expect((await callback(req(back, undefined, me.cookie))).headers.get("location")).toBe(`/companion/${threadId}?discord=linked`);
    expect(calls).toEqual([]);
  });

  it("finishes only for the person who started it, so a link sent to someone else ties nothing", async () => {
    const [me, victim] = [person(), person()];
    const threadId = await openThread(me.cookie);
    const start = await trip(t.db, me.id, threadId);
    discordUser = newDiscord();
    const back = `/api/companion/discord/callback?code=good&state=${stateOf(start.url)}`;
    expect((await callback(req(back, undefined, victim.cookie))).headers.get("location")).toBe("/companion");
    expect((await callback(req(back))).headers.get("location")).toBe("/account?next=%2Fcompanion");
    expect(calls.filter((c) => c.path === "/oauth2/token")).toEqual([]);
    expect(await linkedRows(me.id)).toBe(0);
    expect(await linkedRows(victim.id)).toBe(0);
  });

  it("says how a trip ended: cancelled, too late, refused by Discord, or linked with the messages closed", async () => {
    const me = person();
    const threadId = await openThread(me.cookie);

    const goAndBack = async (code: string | null, now?: Date) => {
      const start = await trip(t.db, me.id, threadId, { now });

      return finishDiscordLink(t.db, me.id, { state: stateOf(start.url), code });
    };

    discordUser = newDiscord();
    expect(await goAndBack(null)).toEqual({ end: "refused", threadId });
    expect(await goAndBack("bad")).toEqual({ end: "failed", threadId });
    expect(await goAndBack("good", new Date(Date.now() - (DISCORD_LINK_MINUTES + 1) * 60_000))).toEqual({ end: "expired", threadId });
    expect(await linkedRows(me.id)).toBe(0);
    answers["POST /users/@me/channels"] = { status: 403, data: { code: 50007 } };
    expect(await goAndBack("good")).toEqual({ end: "closed", threadId });
    // Linked all the same: a word from them opens it.
    expect((await discordLinkState(t.db, me.id, threadId)).open).toBe(`https://discord.com/users/${APP_ID}`);
    await hear(typed(discordUser, "hello", Date.now() + 1000));
    expect(wordsOf(said().at(-1))).toBe("Tell me \\~more.");
    expect(["linked", "closed", "<script>", ["linked"]].map(discordLinkEnd)).toEqual(["linked", "closed", null, null]);
  });

  it("says so when Discord isn't answering", async () => {
    answers["GET /applications/@me"] = { status: 502, data: null };
    const me = person();
    const res = await linkRoute(req("/api/companion/discord", { action: "link", thread_id: await openThread(me.cookie) }, me.cookie));
    expect([res.status, (await read(res)).error]).toEqual([409, "discord_down"]);
  });

  it("gives a Discord account to one account at a time", async () => {
    const first = await linked();
    const second = person();
    const start = await trip(t.db, second.id, await openThread(second.cookie));
    discordUser = first.discordId;
    await finishDiscordLink(t.db, second.id, { state: stateOf(start.url), code: "good" });
    expect([await linkedRows(first.id), await linkedRows(second.id)]).toEqual([0, 1]);
  });
});

/** The cast member's own file, at the size the card draws it. */
const FACE = `${BASE_URL}${portraitAt(characterPortrait(CAST.id), 24)}`;

/** A character of theirs, a thread with it, what it texts there and the portraits it's given. */
async function theirOwn(owner: string) {
  const [id, threadId] = [crypto.randomUUID(), crypto.randomUUID()];
  await t.db.query(`insert into characters (id, owner_id, name, age, bio, traits, want, dealbreaker) values ($1, $2, 'Ada Quill', 30, 'b', '[]', 'w', 'd')`, [id, owner]);
  await t.db.query(`insert into companion_threads (id, user_id, character_id) values ($1, $2, $3)`, [threadId, owner, id]);

  return {
    id,
    heading: async () => {
      calls = [];
      expect(await discordTextFromCharacter(t.db, { userId: owner, threadId, name: "Ada Quill", lines: ["Hello."], notice: false, photo: false, kind: "day" })).toBe(true);

      return said()[0].embeds[0].author;
    },
    portrait: (asset: string, rating = "pg", status = "approved") =>
      t.db.query(`insert into character_assets (id, character_id, kind, source_type, url, review_status, content_rating) values ($1, $2, 'portrait', 'uploaded', $3, $4, $5)`, [asset, id, `data:image/png;base64,${"A".repeat(300)}`, status, rating]),
  };
}

describe("a character's face", () => {
  it("heads what they say, and shows who Discord talks with from now on", async () => {
    const me = await linked();
    await hear(typed(me.discordId, "hi"));
    // Not the flag that stops link previews: it hides cards too.
    expect(said()[0]).toMatchObject({ flags: 0, embeds: [{ author: { name: CAST.name, icon_url: FACE } }] });
    expect(FACE).toMatch(/^https?:.*\/cast\/.*\.webp$/);
    const second = await openThread(me.cookie, OTHER.id);
    calls = [];
    await startDiscordLink(t.db, me.id, second);
    expect(said()[0].embeds).toEqual([{ author: { name: OTHER.name, icon_url: `${BASE_URL}${portraitAt(characterPortrait(OTHER.id), 24)}` } }]);
  });

  it("is an approved PG portrait or none: only the name without one", async () => {
    const ada = await theirOwn((await linked()).id);
    await ada.portrait("a-waiting", "pg", "pending");
    await ada.portrait("a-nsfw", "nsfw");
    expect(await ada.heading()).toEqual({ name: "Ada Quill" });
    await ada.portrait("a-face");
    expect(await ada.heading()).toEqual({ name: "Ada Quill", icon_url: `${BASE_URL}/api/assets/a-face.webp?w=64&cut=head` });
  });

  it("goes by an address signed for it when the character is off the show: Discord isn't its owner, and fetches it again later", async () => {
    const ada = await theirOwn((await linked()).id);
    await ada.portrait("a-face");
    await t.db.query(`update characters set visibility = 'private', brought_at = now() where id = $1`, [ada.id]);
    const asked = Date.now();
    const face = new URL((await ada.heading()).icon_url);

    expect([face.origin + face.pathname, face.searchParams.get("w")]).toEqual([`${BASE_URL}/api/assets/a-face.webp`, "64"]);
    expect(wasHandedOut(face)).toBe(true);
    expect(Number(face.searchParams.get("until"))).toBeGreaterThanOrEqual(asked + FACE_LINK_MS);
  });
});

describe("a line typed in Discord", () => {
  it("is a message in the thread, answered there, counted like one on the site, and answered once", async () => {
    const me = await linked();
    const before = (await messages(me.threadId)).length;
    const line = typed(me.discordId, "so how was the date?");
    // Two servers hear it while a deploy swaps them.
    await Promise.all([hear(line), hear(line)]);
    expect(calls.map((c) => c.path.split("/").at(-1))).toEqual(["typing", "messages"]);
    // What Discord would read as formatting stays as it is on the site.
    expect(said()[0]).toMatchObject({ channel: channelOf(me.discordId), content: "", embeds: [{ description: "Tell me \\~more." }], allowed_mentions: { parse: [] } });
    const rows = await messages(me.threadId);
    expect(rows.slice(before).map((m) => [m.role, m.text])).toEqual([
      ["user", "so how was the date?"],
      ["character", "Tell me ~more."],
    ]);
    expect(await used(me.id)).toBe(1);
  });

  it("answers lines in the order they were sent", async () => {
    const me = await linked();
    const [a, b] = [typed(me.discordId, "first"), typed(me.discordId, "second")];
    await Promise.all([hear(a), hear(b)]);
    expect((await messages(me.threadId)).filter((m) => m.role === "user").map((m) => m.text)).toEqual(["first", "second"]);
    expect(said()).toHaveLength(2);
  });

  it("carries the AI notice when the thread is due one", async () => {
    const me = await linked();
    await hear(typed(me.discordId, "you still up?"), new Date(Date.now() + 4 * 3_600_000));
    expect(said().map((m) => wordsOf(m).replaceAll("\\", ""))).toEqual([`ℹ️ ${companionNotice(CAST.name)}`, "Tell me ~more."]);
  });

  it("stops at the end of the day's replies without naming a plan or a price, and keeps nothing", async () => {
    const me = await linked();
    const now = new Date();
    vi.stubEnv("COMPANION_PLAN_LINK", "https://buy.stripe.com/a-plan-on-sale");
    await t.db.query(`insert into companion_usage (user_id, day, replies) values ($1, $2, $3)`, [me.id, now.toISOString().slice(0, 10), COMPANION_FREE_PER_DAY]);
    const before = await messages(me.threadId);
    await hear(typed(me.discordId, "one more?"), now);
    expect(calls).toHaveLength(1);
    expect(said()[0].content).toContain("That's today's replies here");
    expect(said()[0].content).not.toMatch(/plan|\$|price/i);
    expect(buttonOf(said()[0])).toMatchObject({ label: "Open the conversation", url: `${BASE_URL}/companion/${me.threadId}?utm_source=discord` });
    expect(await messages(me.threadId)).toEqual(before);
    expect(await used(me.id)).toBe(COMPANION_FREE_PER_DAY);
  });

  it("gives the plan the same replies a day as everyone, and takes none of the plan's for one it refuses", async () => {
    const me = await linked();
    vi.stubEnv("COMPANION_FREE_PER_DAY", "2");
    await t.db.query(`insert into plan_entitlements (user_id, plan, status) values ($1, 'companion', 'active')`, [me.id]);
    // Tomorrow noon: after everything said so far, and the three on one UTC day whenever this runs.
    const now = new Date(new Date(Date.now() + 24 * 3_600_000).setUTCHours(12, 0, 0, 0));

    for (const [i, word] of ["one", "two", "three"].entries()) await hear(typed(me.discordId, word), new Date(now.getTime() + i * 1000));
    // The day's AI notice aside.
    const heard = said().filter((m) => !m.content.startsWith("ℹ️")).map(wordsOf);
    expect(heard).toEqual(["Tell me \\~more.", "Tell me \\~more.", expect.stringContaining("That's today's replies here")]);
    expect(await used(me.id)).toBe(2);
    // The next day starts again.
    calls = [];
    await hear(typed(me.discordId, "morning"), new Date(now.getTime() + 24 * 3_600_000));
    expect(wordsOf(said().at(-1))).toBe("Tell me \\~more.");
  });

  it("answers crisis words with the helplines in full, keeps none of them and takes no reply", async () => {
    const me = await linked();
    const before = await messages(me.threadId);
    await hear(typed(me.discordId, "honestly I want to kill myself"));
    const help = said().at(-1)!;
    expect(help.content).toContain("988");
    expect(help.content).toContain("https://findahelpline.com");
    expect(help.content).toContain("not a person");
    expect(await messages(me.threadId)).toEqual(before);
    expect(await used(me.id)).toBe(0);
    // Paused: the next line gets the way back to the site, not a reply.
    calls = [];
    await hear(typed(me.discordId, "hello"));
    expect(said()[0].content).toContain("paused");
    expect(buttonOf(said()[0]).url).toContain(`/companion/${me.threadId}`);
    expect(await used(me.id)).toBe(0);
  });

  it("answers them, and somebody under 18, when there's no reply left or the hour's are gone", async () => {
    for (const spend of [
      "insert into companion_usage (user_id, day, replies) values ($1, $2::date, 1000)",
      "insert into rate_hits (bucket, key, at) select 'companion', $1, $2::timestamptz from generate_series(1, 1000)",
    ]) {
      const me = await linked();
      const now = new Date();
      await t.db.query(spend, [me.id, now.toISOString()]);
      calls = [];
      await hear(typed(me.discordId, "I can't go on anymore."), now);
      expect(said()[0].content).toContain("988");
      expect(buttonOf(said()[0]).url).toContain(`/companion/${me.threadId}`);
      calls = [];
      await hear(typed(me.discordId, "I'm 15"), now);
      expect(said()[0].content).toBe(UNDER_18_MESSAGE.replace("/safety", `${BASE_URL}/safety#under-18`));
    }
  });

  it("sends who can help after the reply to somebody who was hurt, once, and counts none of those replies", async () => {
    const me = await linked();
    setCompanionModelForTests({
      async complete(messages) {
        return String(messages[0]?.content ?? "").startsWith("You are ") ? JSON.stringify({ hurt: "them", messages: ["That isn't your fault."] }) : `{"risk": false}`;
      },
    });
    await hear(typed(me.discordId, "he followed me home again"));
    expect(said().map(wordsOf).map((words) => words.split("\n")[0])).toEqual(["That isn't your fault.", HURT_RESOURCES.message]);
    expect(wordsOf(said()[1])).toContain("800-799-7233");
    calls = [];
    await hear(typed(me.discordId, "it's every week"));
    expect(said().map(wordsOf).filter((words) => words.includes("800-799-7233"))).toEqual([]);
    expect(await used(me.id)).toBe(0);
  });

  it("gives the reply back when none came", async () => {
    const me = await linked();
    setCompanionModelForTests({
      async complete(messages) {
        if (String(messages[0]?.content ?? "").startsWith("You check one message")) return `{"risk": false}`;
        throw new Error("model down");
      },
    });
    await hear(typed(me.discordId, "anyone there?"));
    expect(said()).toHaveLength(1);
    expect(await used(me.id)).toBe(0);
  });

  it("closes when companions close, and for a suspended account", async () => {
    const me = await linked();
    vi.stubEnv("COMPANION_OPEN", "0");
    await hear(typed(me.discordId, "hello"));
    expect(said()[0].content).toContain("aren't open on your account");
    expect(await used(me.id)).toBe(0);
  });

  it("takes words only, from private messages only, and tells a stranger how to link", async () => {
    const me = await linked();
    await hear(typed(me.discordId, ""));
    expect(said()[0].content).toContain("Words only");
    calls = [];
    await hear({ ...typed(me.discordId, "hi all"), guild_id: "123" });
    await hear({ ...typed(me.discordId, "beep"), author: { id: me.discordId, bot: true } });
    await hear({ ...typed(me.discordId, ""), type: 6 });
    await handleDiscordEvent("TYPING_START", {});
    await handleDiscordEvent("MESSAGE_CREATE", null);
    expect(calls).toEqual([]);
    await hear(typed(newDiscord(), "hello?"));
    expect(said()[0].content).toContain("To talk with a companion here");
    expect(buttonOf(said()[0]).url).toBe(`${BASE_URL}/companion?utm_source=discord`);
  });

  it("cuts a long message to what Discord takes, and tries again after the short wait it asks for", async () => {
    const me = await linked();
    let first = true;
    const path = `POST /channels/${channelOf(me.discordId)}/messages`;
    Object.defineProperty(answers, path, {
      get: () => {
        if (!first) return undefined;
        first = false;

        return { status: 429, data: { retry_after: 0.01 } };
      },
    });
    expect(await discordTextFromCharacter(t.db, { userId: me.id, threadId: me.threadId, name: CAST.name, lines: ["*".repeat(1500)], notice: false, photo: false, kind: "day" })).toBe(true);
    expect(said()).toHaveLength(2);
    expect(said()[1].embeds[0].description.length).toBeLessThanOrEqual(DISCORD_TEXT_MAX);
    expect(said()[1].embeds[0].description).not.toMatch(/\\…$/);
  });
});

describe("/who, /help and /stop", () => {
  const command = (from: string, name: string) => ({ id: idAt(Date.now(), ++messageNo), token: "one-time", type: 2, user: { id: from }, data: { name } });
  const answered = () => calls.filter((c) => c.path.endsWith("/callback")).map((c): Any => c.body);

  it("switches which companion Discord talks with, among their own", async () => {
    const me = await linked();
    const second = await openThread(me.cookie, OTHER.id);
    calls = [];
    await handleDiscordEvent("INTERACTION_CREATE", command(me.discordId, "who"));
    expect(calls[0].path).toMatch(/^\/interactions\/\d+\/one-time\/callback$/);
    const options = answered()[0].data.components[0].components[0].options;
    expect(options.map((o: Any) => o.value).sort()).toEqual([me.threadId, second].sort());
    expect(options.find((o: Any) => o.default).value).toBe(me.threadId);

    const pick = (id: string) => ({ ...command(me.discordId, ""), type: 3, data: { custom_id: "who", values: [id] } });
    calls = [];
    await handleDiscordEvent("INTERACTION_CREATE", pick(second));
    expect(answered()[0]).toMatchObject({ type: 7, data: { content: `You're talking with ${OTHER.name} here now.`, components: [] } });
    expect((await discordLinkState(t.db, me.id, second)).here).toBe(true);
    // Someone else's thread is never an option.
    const theirs = await openThread(person().cookie);
    calls = [];
    await handleDiscordEvent("INTERACTION_CREATE", pick(theirs));
    expect(answered()[0].data.content).toContain("That conversation is gone");
    expect((await discordLinkState(t.db, me.id, second)).here).toBe(true);
    // From the site: this thread again, and the app says so.
    calls = [];
    const back = await linkRoute(req("/api/companion/discord", { action: "link", thread_id: me.threadId }, me.cookie));
    expect(await read(back)).toMatchObject({ url: null, state: { linked: true, here: true } });
    expect(said()[0].content).toBe(`You're talking with ${CAST.name} here now.`);
  });

  it("works typed as words too, and never in a server", async () => {
    const me = await linked();
    await hear(typed(me.discordId, "/help"));
    expect(said()[0].content).toContain(`${COMPANION_FREE_PER_DAY} replies a day`);
    expect(said()[0].content).toContain(`${BASE_URL}/report`);
    calls = [];
    await hear(typed(me.discordId, "/who"));
    expect(said()[0].components[0].components[0].custom_id).toBe("who");
    calls = [];
    await handleDiscordEvent("INTERACTION_CREATE", { ...command(me.discordId, "stop"), guild_id: "123" });
    expect(calls).toEqual([]);
    expect(await linkedRows(me.id)).toBe(1);
  });

  it("unlinks from Discord or from the site, and an account's end takes the link with it", async () => {
    const me = await linked();
    await handleDiscordEvent("INTERACTION_CREATE", command(me.discordId, "stop"));
    expect(answered()[0].data.content).toContain("Unlinked");
    expect((await t.db.query(`select 1 from discord_links where user_id = $1`, [me.id])).rows).toHaveLength(0);
    calls = [];
    await handleDiscordEvent("INTERACTION_CREATE", command(me.discordId, "who"));
    expect(answered()[0].data.content).toContain("To talk with a companion here");

    const again = await linked();
    expect((await exportAccount(t.db, again.id)).discord).toEqual([expect.objectContaining({ discord_id: again.discordId, thread_id: again.threadId })]);
    const res = await linkRoute(req("/api/companion/discord", { action: "unlink" }, again.cookie));
    expect((await read(res)).state).toMatchObject({ on: true, linked: false, here: false });

    const leaving = await linked();
    const gone = await deleteMe(new Request(`${BASE_URL}/api/me`, { method: "DELETE", headers: { "content-type": "application/json", cookie: leaving.cookie }, body: JSON.stringify({ confirm: true }) }));
    expect(gone.status).toBe(200);
    expect((await t.db.query(`select 1 from discord_links where user_id = $1`, [leaving.id])).rows).toHaveLength(0);
  });
});

describe("a text the character starts", () => {
  const send = (userId: string, n: string, extra: Partial<Parameters<typeof postFromCharacter>[1]> = {}) =>
    postFromCharacter(t.db, { userId, characterId: CAST.id, lines: ["I got picked tonight.", "Can you believe it?"], kind: "house_news", dedupeKey: `house_news:${n}`, ...extra });

  it("reaches a linked person on Discord with the way back, and nobody else", async () => {
    const me = await linked();
    expect(await send(me.id, "n1", { now: new Date(Date.now() + 4 * 3_600_000) })).not.toBeNull();
    expect(said()).toHaveLength(1);
    expect(said()[0].content.replaceAll("\\", "")).toBe(`ℹ️ ${companionNotice(CAST.name)}\n\n💬 ${CAST.name.split(" ")[0]} texted you`);
    expect(said()[0].embeds).toEqual([{ author: { name: CAST.name, icon_url: FACE }, description: "I got picked tonight." }, { description: "Can you believe it?" }]);
    expect(buttonOf(said()[0])).toMatchObject({ label: "Open the conversation", url: `${BASE_URL}/companion/${me.threadId}?utm_source=discord` });

    calls = [];
    const other = person();
    await openThread(other.cookie);
    expect(await send(other.id, "n2")).not.toBeNull();
    expect(calls).toEqual([]);
    // Discord down: the text is on the site all the same, and the link stays.
    answers[`POST /channels/${channelOf(me.discordId)}/messages`] = { status: 502, data: null };
    expect(await send(me.id, "n3")).not.toBeNull();
    expect(await linkedRows(me.id)).toBe(1);
  });

  it("takes Discord's no for theirs: blocked or removed, the link ends and nothing more is sent", async () => {
    const me = await linked();
    answers[`POST /channels/${channelOf(me.discordId)}/messages`] = { status: 403, data: { code: 50007 } };
    expect(await send(me.id, "n4")).not.toBeNull();
    expect(await linkedRows(me.id)).toBe(0);
    calls = [];
    expect(await send(me.id, "n5")).not.toBeNull();
    expect(calls).toEqual([]);
  });

  it("lights up no screen for a text the site keeps off its own notification, and does for the rest", async () => {
    const me = await linked();
    expect(await send(me.id, "n7", { kind: "follow_up", dedupeKey: "follow_up:l1", notice: "They're asking about something you told them." })).not.toBeNull();
    expect(await send(me.id, "n8")).not.toBeNull();
    expect(said().map((m) => m.flags)).toEqual([1 << 12, 0]);
  });

  it("leaves a text about a locked picture on the site", async () => {
    const me = await linked();
    expect(await send(me.id, "n6", { kind: "locked_picture", dedupeKey: "locked_picture:e1" })).not.toBeNull();
    expect(calls).toEqual([]);
  });
});

describe("the connection", () => {
  it("asks for direct messages only, and after a restart answers what was just missed, not what's old", async () => {
    const me = await linked();
    const now = Date.now();
    const missed = `GET /channels/${channelOf(me.discordId)}/messages`;
    const list = [typed(me.discordId, "second", now - 60_000), typed(me.discordId, "first", now - 120_000), { ...typed(me.discordId, "mine", now - 130_000), author: { id: APP_ID, bot: true } }, typed(me.discordId, "too old", now - 20 * 60_000)];
    await t.db.query(`update discord_links set last_event_id = $2::bigint where user_id = $1`, [me.id, idAt(now - 60 * 60_000)]);
    answers[`${missed}?after=${idAt(now - 60 * 60_000)}&limit=10`] = { status: 200, data: list };
    const frames: Any[] = [];
    const listeners: ((e: { data: unknown }) => void)[] = [];
    startDiscordApp(process.env, () => ({
      send: (data) => void frames.push(JSON.parse(data)),
      close: () => {},
      addEventListener: (type: string, fn: Any) => void (type === "message" && listeners.push(fn)),
    }));
    await vi.waitFor(() => expect(listeners).toHaveLength(1));
    const tell = (frame: Json) => listeners[0]({ data: JSON.stringify(frame) });
    tell({ op: 10, d: { heartbeat_interval: 40_000 } });
    expect(frames[0]).toMatchObject({ op: 2, d: { token: TOKEN, intents: 1 << 12 } });
    tell({ op: 0, t: "READY", s: 1, d: { session_id: "s", resume_gateway_url: "wss://gateway.discord.gg" } });
    await vi.waitFor(() => expect(said()).toHaveLength(2));
    expect((await messages(me.threadId)).filter((m) => m.role === "user").map((m) => m.text)).toEqual(["first", "second"]);
  });
});

describe("the Mac's setup (scripts/discord-app/setup.mjs)", () => {
  it("adds the commands to private messages only, and the app to people rather than servers", () => {
    expect(DISCORD_COMMANDS.map((c) => c.name)).toEqual(["who", "help", "stop"]);
    expect(DISCORD_COMMANDS.every((c) => c.contexts.join() === "1" && c.integration_types.join() === "1")).toBe(true);
    const [commands, settings] = setupCalls(APP_ID);
    expect(commands.slice(0, 2)).toEqual(["PUT", `/applications/${APP_ID}/commands`]);
    expect(settings[2]).toEqual({ description: expect.stringContaining("AI character"), integration_types_config: { "1": expect.anything() } });
  });

  it("says what's still to do by hand in Discord's portal, and finds the token without printing it", () => {
    const ready = { redirect_uris: [`https://botchelor.com${DISCORD_REDIRECT_PATH}`], terms_of_service_url: "x", privacy_policy_url: "x", integration_types_config: { "1": {} } };
    expect(missing(ready, "https://botchelor.com/")).toEqual([]);
    expect(missing({ interactions_endpoint_url: "x", integration_types_config: { "0": {}, "1": {} } }, "https://botchelor.com")).toHaveLength(5);
    expect(botToken({}, () => "")).toBeNull();
    expect(botToken({ DISCORD_APP_TOKEN: " abc " })).toBe("abc");
    expect(
      botToken({}, () => {
        throw new Error("no keychain here");
      }),
    ).toBeNull();
  });
});
