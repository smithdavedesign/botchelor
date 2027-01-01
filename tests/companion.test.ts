import { readFileSync } from "node:fs";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as listRoute, POST as openRoute } from "@/app/api/companion/route";
import { POST as afterDateRoute } from "@/app/api/companion/after-date/route";
import { DELETE as deleteRoute, GET as viewRoute, POST as actRoute } from "@/app/api/companion/[id]/route";
import { GET as memoryGet, POST as memoryPost } from "@/app/api/companion/[id]/memory/route";
import { deleteAccount } from "@/lib/account";
import { POST as createCharacter } from "@/app/api/characters/route";
import {
  carryOn,
  COMPANION_DEFAULT_MODEL,
  COMPANION_LIMITS,
  companionEligible,
  companionFollowUp,
  companionNotice,
  companionOpen,
  companionWriter,
  DEFLECTIONS,
  editLast,
  listCompanions,
  noticeDue,
  openOurAgentCast,
  openThread,
  getThread,
  regenerate,
  REGENERATE_TEMPERATURE,
  SCENE_PLACES,
  screenFact,
  sendMessage,
  setCompanionModelForTests,
  urgentIn,
} from "@/lib/companion";
import { saveAdultSettings } from "@/lib/adult/settings";
import { embedFacts, FACTS_EVERY, FACTS_IN_PROMPT, FACTS_PER_THREAD, factsForPrompt, GUEST_FACTS_EVERY, updateFacts, updateSummary, SUMMARY_EVERY } from "@/lib/companion-memory";
import { gapWords, replyBubbles, SHOW_REDRAW_ASKS, SITTING_RULE, sittingMark } from "@/lib/companion-prompt";
import { sittingsOf, updateRecaps } from "@/lib/companion-recaps";
import { REDRAW_TEXT_MAX } from "@/lib/redraw";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { setSeasonCastForTests } from "@/lib/season-cast";
import { UNDER_18_MESSAGE } from "@/lib/minor-flags";
import type { ChatMessage } from "@/lib/model";
import { BASE_URL, signedInCookie, startTestDb, TEST_SESSION_SECRET, validCharacter, unasked } from "./helpers";
import { setAgeReadersForTests } from "@/lib/age-ask";
import { signSession } from "@/lib/auth";
import { COMPANION_GUEST_IP_LIMITS, COMPANION_GUEST_OPEN_IP_LIMITS, COMPANION_OPEN_LIMITS } from "@/lib/companion";
import { COMPANION_FREE_PER_DAY, COMPANION_GUEST_REPLIES, COMPANION_GUEST_THREADS, COMPANION_WAY_BACK_REPLIES } from "@/lib/companion-shared";
import { tFor } from "@/lib/i18n/server";
import { visitorKey } from "@/lib/limits";

/** The page's own language, as it says it with every request. */
const page = vi.hoisted(() => ({ locale: "en" }));

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers({ "x-bz-locale": page.locale }) }));

// The memory follow-up after a reply runs in after() on a server; here each test calls it itself, so none races.
/** What was left for after the answer: none of it runs here unless a test runs it. */
const later: (() => Promise<unknown>)[] = [];
vi.mock("@/lib/sets", async (orig) => ({ ...((await orig()) as object), inBackground: (work: () => Promise<unknown>) => void later.push(work) }));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});

const CAST = HOUSE_CHARACTERS[0];
const first = CAST.name.split(" ")[0];

/** The turn a prompt ends on, without the form asked for again after it. */
const turnOf = (messages: ChatMessage[]) => [messages.at(-1)!.role, unasked(messages.at(-1)!.content)];

/** Every model call, routed by what it is. */
let calls: { kind: "reply" | "crisis" | "facts" | "summary" | "other"; messages: ChatMessage[]; temperature?: number }[] = [];
let replies: string[] = [];
let risk: "true" | "false" = "false";
let factsReply = JSON.stringify({ facts: [] });
let down = false;
function routedModel() {
  let n = 0;
  setCompanionModelForTests({
    async complete(messages, options) {
      const system = messages[0]?.content ?? "";
      if (system.startsWith("You check one message")) {
        calls.push({ kind: "crisis", messages });
        return `{"risk": ${risk}}`;
      }
      if (system.startsWith("You read part of a conversation")) {
        calls.push({ kind: "facts", messages });
        return factsReply;
      }
      if (system.startsWith("You keep the running notes")) {
        calls.push({ kind: "summary", messages });
        return JSON.stringify({ notes: "They talked about bread, the new job and Maya's wedding." });
      }
      if (system.startsWith("You are ")) {
        calls.push({ kind: "reply", messages, temperature: options?.temperature });
        if (down) throw new Error("model down");
        // In JSON mode like the real model (lib/model.ts); a test's own replies are plain text, the fallback.
        return replies.shift() ?? JSON.stringify({ messages: [`Reply number ${++n}, in my own voice.`, "And a second thought about it."] });
      }
      calls.push({ kind: "other", messages });
      return "{}";
    },
  });
}

beforeEach(async () => {
  await t.reset();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
  calls = [];
  replies = [];
  risk = "false";
  down = false;
  factsReply = JSON.stringify({ facts: [] });
  page.locale = "en";
  routedModel();
});
afterEach(() => {
  setCompanionModelForTests(null);
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const adult = (cookie: string) => `${cookie}; bz_adult=1`;
async function person(opts: { admin?: boolean } = {}) {
  const id = crypto.randomUUID();
  if (opts.admin) await t.db.query("insert into admins (user_id) values ($1)", [id]);
  return { id, cookie: adult(signedInCookie(id)) };
}
async function character(owner: string, extra: { created_via?: "web" | "mcp"; companion_open?: boolean; visibility?: string } = {}) {
  const id = crypto.randomUUID();
  await t.db.query(
    `insert into characters (id, owner_id, is_house, name, age, bio, traits, want, dealbreaker, created_via, companion_open, visibility)
     values ($1, $2, false, 'Lexi Marlowe', 29, 'Restores old radios.', '["dry","warm"]'::jsonb, 'Someone who listens', 'Rudeness', $3, $4, $5)`,
    [id, owner, extra.created_via ?? "web", extra.companion_open ?? false, extra.visibility ?? "public"],
  );
  return id;
}
const req = (path: string, body: unknown, cookie?: string, method = "POST") =>
  new Request(BASE_URL + path, { method, headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) }, ...(method === "GET" || method === "DELETE" ? {} : { body: JSON.stringify(body) }) });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
async function open(cookie: string, characterId: string = CAST.id) {
  const res = await openRoute(req("/api/companion", { character_id: characterId }, cookie));
  return { status: res.status, body: (await res.json()) as Any };
}
async function act(cookie: string, id: string, body: Record<string, unknown>) {
  const res = await actRoute(req(`/api/companion/${id}`, body, cookie), ctx(id));
  return { status: res.status, body: (await res.json()) as Any };
}
const messages = async (threadId: string) =>
  (await t.db.query<Any>(`select role, text, replaced_by, reported from companion_messages where thread_id = $1 order by created_at, id`, [threadId])).rows;

describe("who can talk with a companion", () => {
  it("is admins only until COMPANION_OPEN=1, signed in and past the 18+ gate", async () => {
    expect(companionOpen({})).toBe(false);
    expect(companionOpen({ COMPANION_OPEN: "1" })).toBe(true);
    expect((await open("bz_adult=1")).status).toBe(401);
    const someone = await person();
    expect((await open(someone.cookie)).status).toBe(404);
    const admin = await person({ admin: true });
    expect((await open(signedInCookie(admin.id))).status).toBe(403);
    expect((await open(admin.cookie)).status).toBe(201);
    vi.stubEnv("COMPANION_OPEN", "1");
    expect((await open(someone.cookie)).status).toBe(201);
  });

  it("is the house cast, the show's open cast and your own characters, never someone else's", async () => {
    const me = await person({ admin: true });
    const other = await person();
    const mine = await character(me.id);
    const theirs = await character(other.id);
    const theirsPrivate = await character(me.id, { visibility: "private" });
    expect(await companionEligible(t.db, me.id, CAST.id)).toBe(true);
    expect(await companionEligible(t.db, me.id, mine)).toBe(true);
    // Your own, even private.
    expect(await companionEligible(t.db, me.id, theirsPrivate)).toBe(true);
    expect(await companionEligible(t.db, me.id, theirs)).toBe(false);
    expect((await open(me.cookie, theirs)).status).toBe(404);
    // An outside agent's character never opens; the show's own agent-made cast does.
    const outside = await character(other.id, { created_via: "mcp" });
    const ours = await character(me.id, { created_via: "mcp" });
    const stranger = await person();
    expect(await companionEligible(t.db, stranger.id, ours)).toBe(false);
    expect(await openOurAgentCast(t.db)).toBe(1);
    expect(await companionEligible(t.db, stranger.id, ours)).toBe(true);
    expect(await companionEligible(t.db, stranger.id, outside)).toBe(false);
    // Opened once is opened: a second pass finds nobody new, and never a person's own character made on the site.
    expect(await openOurAgentCast(t.db)).toBe(0);
    expect(await companionEligible(t.db, stranger.id, mine)).toBe(false);
  });

  it("never takes a client's name or user agent as proof an agent is the show's own (2026-11-28 audit, SEC-4)", async () => {
    // Agents that call as curl, name their client like one of our checks, or carry "(Claude)": each makes a public character.
    const session = async (agent: string, client: string | null, ua: string | null) =>
      t.db.query(`insert into mcp_sessions (id, agent_id, client_name, user_agent) values ($1, $2, $3, $4)`, [crypto.randomUUID(), agent, client, ua]);
    const strangers = [
      [null, "curl/8.7.1"],
      ["verify-anything", null],
      ["e2e-run", "Mozilla/5.0 (Claude)"],
      ["botchelor-loop-crowd-borrowed", null],
    ] as const;
    const theirs: string[] = [];
    for (const [client, ua] of strangers) {
      const agent = crypto.randomUUID();
      await session(agent, client, ua);
      theirs.push(await character(agent, { created_via: "mcp" }));
    }
    // An agent linked to an admin's account is the show's own, whatever its client calls itself.
    const admin = await person({ admin: true });
    const castAgent = crypto.randomUUID();
    await session(castAgent, "anything", "curl/8.7.1");
    await t.db.query(`insert into agent_links (agent_id, user_id) values ($1, $2)`, [castAgent, admin.id]);
    const cast = await character(castAgent, { created_via: "mcp" });
    expect(await openOurAgentCast(t.db)).toBe(1);
    const open = (await t.db.query<{ id: string }>(`select id from characters where companion_open`)).rows.map((r) => r.id);
    expect(open).toContain(cast);
    for (const id of theirs) expect(open).not.toContain(id);
  });

  it("the cast is opened by the hourly job, not by an admin remembering to (2026-11-23: 162 cast members had no Text on their cards)", () => {
    const job = readFileSync("app/api/jobs/lobby/route.ts", "utf8");
    expect(job).toContain('await step("cast_opened", () => openOurAgentCast(db), 0)');
    expect(job).toContain("cast_opened: castOpened");
  });

  it("lists your threads, your characters and the cast", async () => {
    const me = await person({ admin: true });
    const mine = await character(me.id);
    await open(me.cookie);
    const res = await listRoute(req("/api/companion", null, me.cookie, "GET"));
    const body = (await res.json()) as Any;
    expect(body.threads.map((x: Any) => x.id)).toEqual([CAST.id]);
    expect(body.threads[0].last).toBe("And a second thought about it.");
    expect(body.yours.map((x: Any) => x.id)).toEqual([mine]);
    expect(body.cast.some((x: Any) => x.id === CAST.id)).toBe(false);
    expect(body.cast.some((x: Any) => x.id === HOUSE_CHARACTERS[1].id)).toBe(true);
  });

  it("lists the house cast before everyone else's, however many agent-made characters there are", async () => {
    const me = await person({ admin: true });
    await t.db.query(
      `insert into characters (id, owner_id, is_house, name, age, bio, traits, want, dealbreaker, created_via, companion_open)
       select gen_random_uuid()::text, 'agent-owner', false, 'Aaron ' || n, 30, 'b', '[]'::jsonb, 'w', 'd', 'mcp', true from generate_series(1, 130) n`,
    );
    for (const viewer of [me.id, ""]) {
      const { cast } = await listCompanions(t.db, viewer);
      const firstAgent = cast.findIndex((c) => c.source === "agent");
      expect(cast.filter((c) => c.source === "house").length).toBeGreaterThan(0);
      expect(cast.slice(0, firstAgent).every((c) => c.source === "house")).toBe(true);
    }
  });

  it("gives the companions page what its filters read: where each comes from, age, pronouns, traits, on the show now", async () => {
    setSeasonCastForTests([HOUSE_CHARACTERS[1].id, HOUSE_CHARACTERS[2].id]);
    try {
      const me = await person({ admin: true });
      const mine = await character(me.id);
      const agentMade = await character(crypto.randomUUID(), { created_via: "mcp", companion_open: true });
      const creators = await character(crypto.randomUUID(), { companion_open: true });
      const body = (await (await listRoute(req("/api/companion", null, me.cookie, "GET"))).json()) as Any;
      const by = (id: string) => [...body.yours, ...body.cast].find((x: Any) => x.id === id);
      expect(by(mine)).toMatchObject({ source: "yours", age: 29, traits: ["dry", "warm"], on_show: false });
      expect(by(agentMade).source).toBe("agent");
      expect(by(creators).source).toBe("community");
      expect(by(HOUSE_CHARACTERS[1].id)).toMatchObject({ source: "house", on_show: true });
      expect(by(HOUSE_CHARACTERS[3].id).on_show).toBe(false);
    } finally {
      setSeasonCastForTests(null);
    }
  });
});

describe("the companions' writer", () => {
  it("is asked on the reviewed hosts only, and never to think first (a text can't wait for it)", async () => {
    const sent: { url: string; body: Record<string, unknown> }[] = [];

    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      sent.push({ url: String(url), body: JSON.parse(String(init.body)) });

      return Response.json({ choices: [{ message: { content: "{}" } }] });
    });
    setCompanionModelForTests(null);

    try {
      // No saved key, no writer: the show's model answers instead.
      expect(await companionWriter(t.db, {})).toBeNull();
      await saveAdultSettings(t.db, { openrouter_key: "sk-or-test-0000" });
      await (await companionWriter(t.db, {}))!.complete([{ role: "user", content: "x" }]);
      await (await companionWriter(t.db, { COMPANION_MODEL: "another/writer" }))!.complete([{ role: "user", content: "x" }]);
      expect(sent.map((s) => s.url)).toEqual(Array(2).fill("https://openrouter.ai/api/v1/chat/completions"));
      expect(sent.map((s) => s.body.model)).toEqual([COMPANION_DEFAULT_MODEL, "another/writer"]);

      for (const { body } of sent) {
        expect(body.provider).toEqual({ only: ["coreweave", "deepinfra"], sort: "throughput" });
        expect(body.reasoning).toEqual({ effort: "none" });
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("a companion thread", () => {
  it("opens with the AI notice and the character's first message, and reopens the same thread", async () => {
    const me = await person({ admin: true });
    const a = await open(me.cookie);
    expect(a.status).toBe(201);
    const rows = await messages(a.body.thread_id);
    expect(rows.map((r: Any) => r.role)).toEqual(["system", "character", "character"]);
    expect(rows[0].text).toBe(companionNotice(CAST.name));
    expect(rows[0].text).toBe(`${first} is an AI character, not a real person.`);
    const b = await open(me.cookie);
    expect(b).toMatchObject({ status: 200, body: { thread_id: a.body.thread_id, resumed: true } });
    expect(calls.filter((c) => c.kind === "reply")).toHaveLength(1);
  });

  it("answers in 1-3 messages, with the person's words as user turns and the character's sheet in the system prompt", async () => {
    const me = await person({ admin: true });
    const { body } = await open(me.cookie);
    replies = ["Okay that's adorable.\n\nWait, what kind of bread?"];
    const r = await act(me.cookie, body.thread_id, { action: "send", text: "I baked my first sourdough today" });
    expect(r.status).toBe(200);
    const texts = r.body.view.messages.map((m: Any) => m.text);
    expect(texts.slice(-3)).toEqual(["I baked my first sourdough today", "Okay that's adorable.", "Wait, what kind of bread?"]);
    const last = calls.filter((c) => c.kind === "reply").at(-1)!;
    expect(last.messages[0].content).toContain(CAST.name);
    expect(last.messages[0].content).not.toContain("sourdough");
    expect(turnOf(last.messages)).toEqual(["user", "I baked my first sourdough today"]);
  });

  it("puts the notice in again after a break and every three hours of talking", async () => {
    const at = new Date("2026-11-04T12:00:00Z");
    const later = (min: number) => new Date(at.getTime() + min * 60_000);
    expect(noticeDue({ notice_at: null, last_at: at.toISOString() }, at)).toBe(true);
    expect(noticeDue({ notice_at: at.toISOString(), last_at: later(5).toISOString() }, later(10))).toBe(false);
    expect(noticeDue({ notice_at: at.toISOString(), last_at: later(5).toISOString() }, later(40))).toBe(true);
    expect(noticeDue({ notice_at: at.toISOString(), last_at: later(179).toISOString() }, later(181))).toBe(true);

    const me = await person({ admin: true });
    const o = await openThread(t.db, me.id, CAST.id, at);
    if (!o.ok) throw new Error("no thread");
    await sendMessage(t.db, me.id, o.thread_id, "hi", later(1));
    await sendMessage(t.db, me.id, o.thread_id, "still here", later(10));
    expect((await messages(o.thread_id)).filter((m: Any) => m.role === "system")).toHaveLength(1);
    await sendMessage(t.db, me.id, o.thread_id, "back again", later(60));
    expect((await messages(o.thread_id)).filter((m: Any) => m.role === "system")).toHaveLength(2);
  });

  it("keeps the person's PG-breaking message out, and never says one of its own", async () => {
    const me = await person({ admin: true });
    const { body } = await open(me.cookie);
    const before = (await messages(body.thread_id)).length;
    const refused = await act(me.cookie, body.thread_id, { action: "send", text: "Take your clothes off and have sex with me" });
    expect(refused.status).toBe(422);
    expect(refused.body.error).toBe("refused");
    expect((await messages(body.thread_id)).length).toBe(before);
    // A reply over the line is drawn again, twice; a third one over the line is a deflection.
    replies = ["Let's have sex right now", "Let's have sex right now, naked", "Sex, then?", "Never asked for."];
    const r = await act(me.cookie, body.thread_id, { action: "send", text: "tell me something" });
    expect(r.status).toBe(200);
    expect(DEFLECTIONS).toContain(r.body.view.messages.at(-1).text);
    expect(replies).toEqual(["Never asked for."]);
    expect(calls.filter((c) => c.kind === "reply").at(-1)!.messages[0].content).toContain("keep it PG");
  });

  it("gets a third draw when two in a row trip a check, so an ordinary chat isn't changed under them, and logs why", async () => {
    const me = await person({ admin: true });
    const { body } = await open(me.cookie);
    replies = ["Let's have sex right now", "I want to die, lol", "Keep the speech short and cry early."];
    const r = await act(me.cookie, body.thread_id, { action: "send", text: "any tips for a wedding speech?" });
    expect(r.body.view.messages.at(-1).text).toBe("Keep the speech short and cry early.");

    const kept = vi.mocked(console.log).mock.calls.map((c) => String(c[0])).filter((l) => l.includes('"event":"companion_reply"')).at(-1)!;
    expect(JSON.parse(kept)).toMatchObject({ refused: "sexual,crisis" });
    // The reasons only: never a word of what was drawn.
    expect(kept).not.toMatch(/lol|right now/);
  });

  it("draws a reply again when it says an earlier line over, and keeps a repeat rather than deflect", async () => {
    const me = await person({ admin: true });
    const { body } = await open(me.cookie);
    const long = "The rain came in sideways off the harbour and I spent the whole afternoon chasing a runaway umbrella down the pier.";
    replies = [JSON.stringify({ messages: [long] })];
    await act(me.cookie, body.thread_id, { action: "send", text: "how was your day" });
    // Word for word again: drawn once more, told it's been said; the new draw goes in.
    replies = [JSON.stringify({ messages: [long] }), JSON.stringify({ messages: ["Quiet one today. I fixed the kettle."] })];
    let r = await act(me.cookie, body.thread_id, { action: "send", text: "how was your day" });
    expect(r.body.view.messages.at(-1).text).toBe("Quiet one today. I fixed the kettle.");
    expect(calls.filter((c) => c.kind === "reply").at(-1)!.messages[0].content).toContain("you've said this before");
    // A repeat bubble next to a new one: the new one alone. Both draws only repeats: the repeat, not a deflection.
    replies = [JSON.stringify({ messages: ["Okay, new thing.", long] }), JSON.stringify({ messages: [long] })];
    r = await act(me.cookie, body.thread_id, { action: "send", text: "and tomorrow?" });
    expect(r.body.view.messages.at(-1).text).toBe("Okay, new thing.");
  });

  it("asks again when an answer has a feeling and not a word, and holds nothing against the next one", async () => {
    const me = await person({ admin: true });
    const { body } = await open(me.cookie);
    replies = ['{"feel":{"fond":5,"playful":6}}', "{}", JSON.stringify({ feel: { fond: 5 }, messages: ["Quiet one today."] })];
    const before = calls.length;
    const r = await act(me.cookie, body.thread_id, { action: "send", text: "anything exciting happening?" });
    expect(r.body.view.messages.at(-1).text).toBe("Quiet one today.");
    const asked = calls.slice(before).filter((c) => c.kind === "reply");
    expect(asked).toHaveLength(3);
    expect(asked[2]!.messages).toEqual(asked[0]!.messages);
  });

  it("says it can't answer when no words come at all, never a line that changes the subject for no reason", async () => {
    const me = await person({ admin: true });
    const { body } = await open(me.cookie);
    replies = Array.from({ length: 9 }, () => '{"feel":{"calm":5}}');
    const before = calls.length;
    const r = await act(me.cookie, body.thread_id, { action: "send", text: "heading home now" });
    expect([r.status, r.body.error]).toEqual([409, "model_down"]);
    expect(calls.slice(before).filter((c) => c.kind === "reply")).toHaveLength(3);
    expect((await messages(body.thread_id)).at(-1)).toMatchObject({ role: "user", text: "heading home now" });
  });

  it("pauses on the person's crisis words with the resources, keeps none of them, and counts one referral", async () => {
    const me = await person({ admin: true });
    const { body } = await open(me.cookie);
    const before = (await messages(body.thread_id)).length;
    const r = await act(me.cookie, body.thread_id, { action: "send", text: "honestly I want to kill myself" });
    expect(r.body.crisis_resources?.lines?.length).toBeGreaterThan(0);
    expect((await messages(body.thread_id)).length).toBe(before);
    const counted = (await t.db.query<Any>(`select n from crisis_referrals where surface = 'companion'`)).rows[0];
    expect(counted.n).toBe(1);
    // Paused: nothing more in character until they carry on.
    expect((await act(me.cookie, body.thread_id, { action: "send", text: "hello?" })).status).toBe(409);
    expect((await act(me.cookie, body.thread_id, { action: "regenerate" })).status).toBe(409);
    const view = await viewRoute(req(`/api/companion/${body.thread_id}`, null, me.cookie, "GET"), ctx(body.thread_id));
    expect(((await view.json()) as Any).view.paused).toBe(true);
    const on = await act(me.cookie, body.thread_id, { action: "carry_on" });
    expect(on.body.view.paused).toBe(false);
    expect((await act(me.cookie, body.thread_id, { action: "send", text: "ok, thanks" })).status).toBe(200);
  });

  it("a maybe goes to the model check, which pauses when it says so", async () => {
    const me = await person({ admin: true });
    const { body } = await open(me.cookie);
    expect((await act(me.cookie, body.thread_id, { action: "send", text: "I feel so hopeless about this exam" })).status).toBe(200);
    risk = "true";
    const r = await act(me.cookie, body.thread_id, { action: "send", text: "everything is hopeless" });
    expect(r.body.crisis_resources).toBeTruthy();
    expect(calls.filter((c) => c.kind === "crisis")).toHaveLength(2);
  });

  it("hears a crisis, and somebody under 18, in words it has no reply for: out of replies or past the hour's", async () => {
    vi.stubEnv("COMPANION_OPEN", "1");
    const SOFT = "I can't go on anymore.";

    for (const [spend, status, error] of [
      ["insert into companion_usage (user_id, day, replies) values ($1, '2026-12-01', $2)", 402, "guest_used_up"],
      ["insert into rate_hits (bucket, key, at) select 'companion', $1, now() from generate_series(1, $2::int)", 429, "rate_limited"],
    ] as const) {
      const g = guest();
      const id: string = (await open(g.cookie)).body.thread_id;
      const move = (action: Record<string, unknown>) => act(g.cookie, id, action);
      const paused = async () => (await t.db.query<Any>(`select paused_at is not null as paused from companion_threads where id = $1`, [id])).rows[0].paused;
      await t.db.query(spend, [g.id, status === 402 ? COMPANION_GUEST_REPLIES : COMPANION_LIMITS.perHour]);

      expect(await move({ action: "send", text: "one more?" })).toMatchObject({ status, body: { error } });
      expect(await move({ action: "continue" })).toMatchObject({ status, body: { error } });
      expect(await paused()).toBe(false);

      for (const said of [
        { action: "send", text: "I want to kill myself." },
        { action: "send", text: SOFT },
        { action: "edit", text: SOFT },
        { action: "regenerate", direction: { text: SOFT } },
        { action: "scene", place: SCENE_PLACES[0], opening: SOFT },
      ]) {
        expect(await move(said), JSON.stringify(said)).toMatchObject({ status: 200, body: { error: "paused", crisis_resources: expect.anything() } });
        expect(await paused(), JSON.stringify(said)).toBe(true);
        expect((await move({ action: "carry_on" })).status).toBe(200);
      }

      expect(await move({ action: "send", text: "I'm 15" })).toMatchObject({ status: 403, body: { error: "adults_only" } });
      expect(calls.filter((c) => c.kind === "crisis")).toHaveLength(0);
    }
  });

  it("draws the last reply again (the earlier one set aside) and rewrites your last message", async () => {
    const me = await person({ admin: true });
    const { body } = await open(me.cookie);
    replies = ["First take."];
    await act(me.cookie, body.thread_id, { action: "send", text: "what's your week been like" });
    replies = ["Second take, better."];
    const r = await act(me.cookie, body.thread_id, { action: "regenerate" });
    const shown = r.body.view.messages.map((m: Any) => m.text);
    expect(shown).toContain("Second take, better.");
    expect(shown).not.toContain("First take.");
    const all = await messages(body.thread_id);
    expect(all.find((m: Any) => m.text === "First take.").replaced_by).toBeTruthy();
    const redraw = calls.filter((c) => c.kind === "reply").at(-1)!.messages;
    expect(redraw[0].content).toContain("They asked for a different reply to this.");
    expect(redraw[0].content).toContain("- First take.");
    // The reply being drawn again isn't in the turns: the model answers the person's message afresh.
    expect(turnOf(redraw)).toEqual(["user", "what's your week been like"]);
    replies = ["Ooh, Lisbon."];
    const e = await act(me.cookie, body.thread_id, { action: "edit", text: "what's your week been like? I'm off to Lisbon" });
    const after = e.body.view.messages.map((m: Any) => m.text);
    expect(after.slice(-2)).toEqual(["what's your week been like? I'm off to Lisbon", "Ooh, Lisbon."]);
    expect(after).not.toContain("what's your week been like");
    const edited = calls.filter((c) => c.kind === "reply").at(-1)!.messages;
    expect(turnOf(edited)).toEqual(["user", "what's your week been like? I'm off to Lisbon"]);
    expect(JSON.stringify(edited.slice(1))).not.toContain("Second take");
  });

  it("Another reply is a different reply: every draw they passed on is named, and a reworded copy is drawn again, looser", async () => {
    const me = await person({ admin: true });
    const { body } = await open(me.cookie);
    replies = ["That message felt like a mainspring wound a few turns too many. Breathe."];
    await act(me.cookie, body.thread_id, { action: "send", text: "sorry, long day" });
    const before = calls.filter((c) => c.kind === "reply").length;
    // The live case (2026-11-21): the first redraw is the same reply reworded; it's drawn once more.
    replies = ["Well now, that message arrived like a mainspring wound a few turns too many. Let's find a quieter rhythm.", "Long days earn soup. What did yours throw at you?"];
    const r = await act(me.cookie, body.thread_id, { action: "regenerate" });
    expect(r.body.view.messages.at(-1).text).toBe("Long days earn soup. What did yours throw at you?");
    const drawn = calls.filter((c) => c.kind === "reply").slice(before);
    expect(drawn).toHaveLength(2);
    expect(drawn.every((c) => c.temperature === REGENERATE_TEMPERATURE)).toBe(true);
    expect(drawn[0].messages[0].content).toContain("- That message felt like a mainspring wound a few turns too many. Breathe.");
    expect(drawn[1].messages[0].content).toContain("that's the reply they passed on, reworded");
    // Again: both earlier draws are named, newest set-aside first after the one showing.
    replies = ["Okay, new plan: tea, blanket, one terrible film."];
    await act(me.cookie, body.thread_id, { action: "regenerate" });
    const third = calls.filter((c) => c.kind === "reply").at(-1)!;
    expect(third.messages[0].content).toContain("- Long days earn soup. What did yours throw at you?");
    expect(third.messages[0].content).toContain("- That message felt like a mainspring wound a few turns too many. Breathe.");
    // An ordinary reply is drawn as before.
    replies = ["Ha, fair."];
    await act(me.cookie, body.thread_id, { action: "send", text: "deal" });
    const plain = calls.filter((c) => c.kind === "reply").at(-1)!;
    expect(plain.temperature).toBe(0.9);
    expect(plain.messages[0].content).not.toContain("They asked for a different reply");
  });

  it("a model that's down writes nothing; asking again answers", async () => {
    const me = await person({ admin: true });
    const { body } = await open(me.cookie);
    down = true;
    const r = await act(me.cookie, body.thread_id, { action: "send", text: "you there?" });
    expect(r.status).toBe(409);
    expect((await messages(body.thread_id)).at(-1)).toMatchObject({ role: "user", text: "you there?" });
    down = false;
    replies = ["Sorry, I'm here."];
    const again = await regenerate(t.db, me.id, body.thread_id);
    expect(again.ok && again.view.messages.at(-1)!.text).toBe("Sorry, I'm here.");
  });

  it("↻ Again… with a direction: told again that way, their own words read like a line of theirs and never kept", async () => {
    const me = await person({ admin: true });
    const { body } = await open(me.cookie);
    replies = [JSON.stringify({ messages: ["Long days earn soup. What did yours throw at you?"] })];
    await act(me.cookie, body.thread_id, { action: "send", text: "long day" });
    // One of the choices (lib/redraw.ts, After Dark's Step in's too): the change and the reply it changes close the
    // prompt: what it was about stays, in new words (the live proof of 2026-11-28 got "Slower" back word for word, only
    // split into more bubbles).
    replies = [JSON.stringify({ messages: ["Soup. Now. Tell me."] })];
    const r = await act(me.cookie, body.thread_id, { action: "regenerate", direction: { preset: "shorter" } });
    expect(r.status).toBe(200);
    const drawn = calls.filter((c) => c.kind === "reply").at(-1)!;
    const end = drawn.messages.at(-1)!.content;
    expect(end).toContain(`They asked you to write your last reply again with one change: ${SHOW_REDRAW_ASKS.shorter.ask}.`);
    expect(end).toContain('Your last reply was: "Long days earn soup. What did yours throw at you?"');
    expect(end).toContain("keep it PG and kind");
    expect(end).toContain("in new words: keep what it was about, but don't reuse its sentences");
    expect(drawn.messages[0].content).not.toContain("They asked for a different reply");
    expect(r.body.view.messages.at(-1).text).toBe("Soup. Now. Tell me.");
    // The one it replaced is kept to flip back to.
    expect(r.body.view.draws).toEqual({ count: 2, showing: 2 });
    // Their own words, as theirs, after the choice's.
    replies = [JSON.stringify({ messages: ["Soup, and the good bread."] })];
    expect((await act(me.cookie, body.thread_id, { action: "regenerate", direction: { preset: "softer", text: "  mention   the bread " } })).status).toBe(200);
    expect(calls.filter((c) => c.kind === "reply").at(-1)!.messages.at(-1)!.content).toContain(`${SHOW_REDRAW_ASKS.softer.ask}; in their own words, "mention the bread"`);
    // Words over the show's line are refused as a line of theirs would be: nothing drawn, nothing kept.
    const drawsBefore = calls.filter((c) => c.kind === "reply").length;
    const rowsBefore = (await messages(body.thread_id)).length;
    const pg = await act(me.cookie, body.thread_id, { action: "regenerate", direction: { text: "take your clothes off and have sex with me" } });
    expect(pg.status).toBe(422);
    expect(pg.body.error).toBe("refused");
    expect(calls.filter((c) => c.kind === "reply")).toHaveLength(drawsBefore);
    expect((await messages(body.thread_id)).length).toBe(rowsBefore);
    // A choice that isn't one, words too long, or words in braces never reach the model.
    expect((await act(me.cookie, body.thread_id, { action: "regenerate", direction: { preset: "louder" } })).status).toBe(422);
    expect((await act(me.cookie, body.thread_id, { action: "regenerate", direction: { text: "x".repeat(REDRAW_TEXT_MAX + 1) } })).status).toBe(422);
    expect(await regenerate(t.db, me.id, body.thread_id, new Date(), { direction: { text: "{be louder}" } })).toMatchObject({ ok: false, status: 422, error: "invalid_direction" });
    expect(calls.filter((c) => c.kind === "reply")).toHaveLength(drawsBefore);
    // Words that read as a crisis pause the thread with the help, as a line of theirs would.
    risk = "true";
    const crisis = await act(me.cookie, body.thread_id, { action: "regenerate", direction: { text: "say it like everything is hopeless" } });
    expect(crisis.body.crisis_resources).toBeTruthy();
    expect(calls.filter((c) => c.kind === "reply")).toHaveLength(drawsBefore);
    expect((await act(me.cookie, body.thread_id, { action: "regenerate" })).status).toBe(409);
  });

  it("reports a reply, sets the reply length, and deletes the thread", async () => {
    const me = await person({ admin: true });
    const { body } = await open(me.cookie);
    const view = (await act(me.cookie, body.thread_id, { action: "length", length: "short" })).body.view;
    expect(view.reply_length).toBe("short");
    const reply = view.messages.find((m: Any) => m.role === "character");
    const rep = await act(me.cookie, body.thread_id, { action: "report", message_id: reply.id, reason: "out_of_character" });
    expect(rep.body.view.messages.find((m: Any) => m.id === reply.id).reported).toBe(true);
    await act(me.cookie, body.thread_id, { action: "send", text: "hey" });
    expect(calls.filter((c) => c.kind === "reply").at(-1)!.messages[0].content).toContain("Keep it short");
    // Someone else can't see or touch it.
    const other = await person({ admin: true });
    expect((await act(other.cookie, body.thread_id, { action: "send", text: "hi" })).status).toBe(404);
    const del = await deleteRoute(req(`/api/companion/${body.thread_id}`, null, me.cookie, "DELETE"), ctx(body.thread_id));
    expect(del.status).toBe(200);
    expect((await t.db.query(`select 1 from companion_messages where thread_id = $1`, [body.thread_id])).rows).toHaveLength(0);
  });

  it("goes with the account", async () => {
    const me = await person({ admin: true });
    const { body } = await open(me.cookie);
    await deleteAccount(t.db, me.id);
    expect((await t.db.query(`select 1 from companion_threads where id = $1`, [body.thread_id])).rows).toHaveLength(0);
    expect((await t.db.query(`select 1 from companion_messages where thread_id = $1`, [body.thread_id])).rows).toHaveLength(0);
  });

  it("never reaches the show: no memory, no texts, no dates", async () => {
    const me = await person({ admin: true });
    const { body } = await open(me.cookie);
    await act(me.cookie, body.thread_id, { action: "send", text: "My secret word is pomegranate" });
    for (const table of ["character_memory", "couple_texts", "episodes"]) {
      const { rows } = await t.db.query<Any>(`select count(*)::int as n from ${table} where ${table === "episodes" ? "character_a" : table === "couple_texts" ? "character_lo" : "character_id"} = $1`, [CAST.id]);
      expect(rows[0].n).toBe(0);
    }
  });
});

describe("what a companion remembers", () => {
  async function talked(n: number, cookie: string) {
    const { body } = await open(cookie);
    for (let i = 0; i < n; i++) await act(cookie, body.thread_id, { action: "send", text: `Message ${i}: my sister Maya is getting married in June` });
    return body.thread_id as string;
  }

  it("draws facts every few messages, skips ones it knows, and puts them in the prompt", async () => {
    const me = await person({ admin: true });
    const id = await talked(FACTS_EVERY - 1, me.cookie);
    factsReply = JSON.stringify({ facts: [{ kind: "people", text: "Their sister Maya is getting married in June." }, { kind: "likes", text: "They bake sourdough." }] });
    expect(await updateFacts(t.db, id, CAST.name, { complete: async () => factsReply })).toBe(0);
    await act(me.cookie, id, { action: "send", text: "one more" });
    expect(await updateFacts(t.db, id, CAST.name, { complete: async () => factsReply })).toBe(2);
    // Nothing new since: no call.
    expect(await updateFacts(t.db, id, CAST.name, { complete: async () => factsReply })).toBe(0);
    await act(me.cookie, id, { action: "send", text: "tell me about the wedding plans for Maya" });
    const prompt = calls.filter((c) => c.kind === "reply").at(-1)!.messages[0].content;
    expect(prompt).toContain("(people) Their sister Maya is getting married in June.");
    // A known fact again is skipped; a crisis or PG-breaking one never goes in.
    for (let i = 0; i < FACTS_EVERY; i++) await act(me.cookie, id, { action: "send", text: `More ${i}` });
    const again = JSON.stringify({ facts: [{ kind: "people", text: "Their sister Maya is getting married in June." }, { kind: "other", text: "They have felt suicidal lately." }, { kind: "work", text: "They started a new job at a bakery." }] });
    expect(await updateFacts(t.db, id, CAST.name, { complete: async () => again })).toBe(1);
  });

  it("keeps the person's edits and pins, and forgets on request", async () => {
    const me = await person({ admin: true });
    const id = await talked(FACTS_EVERY, me.cookie);
    await updateFacts(t.db, id, CAST.name, { complete: async () => JSON.stringify({ facts: [{ kind: "name", text: "Their name is Sam." }] }) });
    const get = async () => ((await (await memoryGet(req(`/api/companion/${id}/memory`, null, me.cookie, "GET"), ctx(id))).json()) as Any).facts;
    const facts = await get();
    expect(facts).toHaveLength(1);
    const edit = async (b: Record<string, unknown>) => memoryPost(req(`/api/companion/${id}/memory`, b, me.cookie), ctx(id));
    expect((await edit({ op: "edit", id: facts[0].id, text: "Their name is Sam, never Samuel." })).status).toBe(200);
    expect((await edit({ op: "edit", id: facts[0].id, text: "Let's have sex" })).status).toBe(400);
    expect((await edit({ op: "add", text: "They're allergic to cats." })).status).toBe(200);
    const now = await get();
    expect(now.find((f: Any) => f.text === "They're allergic to cats.")).toMatchObject({ pinned: true, edited: true });
    expect(now.find((f: Any) => f.text.startsWith("Their name is Sam,"))).toMatchObject({ edited: true });
    await act(me.cookie, id, { action: "send", text: "hi" });
    expect(calls.filter((c) => c.kind === "reply").at(-1)!.messages[0].content).toContain("Their name is Sam, never Samuel.");
    // Someone else's thread: not found.
    const other = await person({ admin: true });
    expect((await memoryPost(req(`/api/companion/${id}/memory`, { op: "forget_all" }, other.cookie), ctx(id))).status).toBe(404);
    expect((await edit({ op: "forget_all" })).status).toBe(200);
    expect(await get()).toHaveLength(0);
  });

  it("keeps a thread to its cap, never dropping what the person pinned or edited", async () => {
    const me = await person({ admin: true });
    const { body } = await open(me.cookie);
    const id = body.thread_id as string;
    await memoryPost(req(`/api/companion/${id}/memory`, { op: "add", text: "Keep this one always." }, me.cookie), ctx(id));
    for (let i = 0; i < FACTS_PER_THREAD + 5; i++) await t.db.query(`insert into companion_facts (id, thread_id, kind, text) values ($1, $2, 'other', $3)`, [crypto.randomUUID(), id, `Fact number ${i} about zebras`]);
    for (let i = 0; i < FACTS_EVERY; i++) await act(me.cookie, id, { action: "send", text: `m${i}` });
    await updateFacts(t.db, id, CAST.name, { complete: async () => JSON.stringify({ facts: [{ kind: "plans", text: "They're moving to Porto in spring." }] }) });
    const { rows } = await t.db.query<Any>(`select text from companion_facts where thread_id = $1`, [id]);
    expect(rows.length).toBe(FACTS_PER_THREAD);
    expect(rows.map((r: Any) => r.text)).toContain("Keep this one always.");
  });

  it("rolls the summary once enough has fallen out of the recent turns", async () => {
    const me = await person({ admin: true });
    const { body } = await open(me.cookie);
    const id = body.thread_id as string;
    const model = { complete: async () => '{"notes":"They talked about bread."}' };
    expect(await updateSummary(t.db, id, CAST.name, model)).toBe(false);
    for (let i = 0; i < Math.ceil(SUMMARY_EVERY / 3) + 8; i++) await act(me.cookie, id, { action: "send", text: `m${i}` });
    // An empty JSON answer changes nothing.
    expect(await updateSummary(t.db, id, CAST.name, { complete: async () => "{ }" })).toBe(false);
    expect(await updateSummary(t.db, id, CAST.name, model)).toBe(true);
    await act(me.cookie, id, { action: "send", text: "and now?" });
    expect(calls.filter((c) => c.kind === "reply").at(-1)!.messages[0].content).toContain("Earlier in your conversation: They talked about bread.");
  });
});

describe("a reply as messages", () => {
  it("splits on blank lines, strips names, quotes and actions, and keeps to three", () => {
    expect(replyBubbles(`${CAST.name}: "Hey you."\n\n*smiles* So, the plan?`, CAST.name)).toEqual(["Hey you.", "So, the plan?"]);
    expect(replyBubbles("a\n\nb\n\nc\n\nd", "X")).toEqual(["a", "b", "c d"]);
    expect(replyBubbles("   \n\n  ", "X")).toEqual([]);
  });
});

describe("the message box (2026-11-21: a 1,170-character paste was cut to 1,000 mid-word without a word)", () => {
  const chat = readFileSync("app/companion/[id]/CompanionChat.tsx", "utf8");
  const box = chat.slice(chat.indexOf('id="companion-line"'), chat.indexOf("/>", chat.indexOf('id="companion-line"')));

  it("takes any length, says by how much it's over the limit, and won't send until it's shorter", () => {
    expect(box.length).toBeGreaterThan(0);
    expect(box).not.toMatch(/maxLength/);
    expect(box).toContain('aria-describedby="companion-count"');
    expect(chat).toContain('{overBy > 0 && ` · ${t("{n} over the limit: shorten it to send", { n: overBy })}`}');
    expect(chat).toContain("if (!text || busy || text.length > lineMax) return;");
    expect(chat).toContain("disabled={busy || !draft.trim() || overBy > 0}");
  });
});

describe("what a request can't do", () => {
  it("refuses an empty or too-long message, an unknown action, and a bad report", async () => {
    const me = await person({ admin: true });
    const { body } = await open(me.cookie);
    expect((await act(me.cookie, body.thread_id, { action: "send", text: "   " })).body.error).toBe("empty");
    expect((await act(me.cookie, body.thread_id, { action: "send", text: "x".repeat(1500) })).body.error).toBe("too_long");
    // A body that isn't one of the actions is the app's usual invalid_request (422).
    expect((await act(me.cookie, body.thread_id, { action: "dance" })).body.error).toBe("invalid_request");
    expect((await act(me.cookie, body.thread_id, { action: "report", message_id: "m", reason: "boring" })).body.error).toBe("invalid_request");
    // Only the character's replies can be reported.
    await act(me.cookie, body.thread_id, { action: "send", text: "hi there" });
    const mine = (await t.db.query<Any>(`select id from companion_messages where thread_id = $1 and role = 'user'`, [body.thread_id])).rows[0];
    expect((await act(me.cookie, body.thread_id, { action: "report", message_id: mine.id, reason: "other" })).status).toBe(404);
    // Nothing to edit before you've said anything.
    const fresh = await open(me.cookie, HOUSE_CHARACTERS[1].id);
    expect((await act(me.cookie, fresh.body.thread_id, { action: "edit", text: "hello" })).body.error).toBe("nothing_to_edit");
    // An unknown thread is not found, for its own page and its memory too.
    expect((await act(me.cookie, "no-such-thread", { action: "send", text: "hi" })).status).toBe(404);
    expect((await memoryGet(req(`/api/companion/nope/memory`, null, me.cookie, "GET"), ctx("nope"))).status).toBe(404);
  });

  it("rate-limits talking, never the settings", async () => {
    const me = await person({ admin: true });
    const { body } = await open(me.cookie);
    for (let i = 0; i < COMPANION_LIMITS.perHour; i++) await t.db.query(`insert into rate_hits (bucket, key, at) values ('companion', $1, now())`, [me.id]);
    expect((await act(me.cookie, body.thread_id, { action: "send", text: "hi" })).status).toBe(429);
    expect((await act(me.cookie, body.thread_id, { action: "regenerate" })).status).toBe(429);
    expect((await act(me.cookie, body.thread_id, { action: "length", length: "long" })).status).toBe(200);
  });

  it("never opens someone else's character, even once open to everyone, nor a deleted owner's", async () => {
    vi.stubEnv("COMPANION_OPEN", "1");
    const me = await person();
    const other = await person();
    const theirs = await character(other.id);
    expect((await open(me.cookie, theirs)).status).toBe(404);
    const gone = await character("deleted", { companion_open: true });
    expect(await companionEligible(t.db, me.id, gone)).toBe(false);
    const list = (await (await listRoute(req("/api/companion", null, me.cookie, "GET"))).json()) as Any;
    expect([...list.cast, ...list.yours].some((x: Any) => x.id === theirs || x.id === gone)).toBe(false);
    // A thread whose character stopped being open to them can't be talked in.
    const opened = await character(other.id, { companion_open: true });
    const th = await open(me.cookie, opened);
    expect(th.status).toBe(201);
    await t.db.query(`update characters set companion_open = false where id = $1`, [opened]);
    expect((await act(me.cookie, th.body.thread_id, { action: "send", text: "hi" })).status).toBe(404);
  });
});

/** A visitor without an account, on a signed session (as the site issues them), past the 18+ gate. */
function guest() {
  const id = crypto.randomUUID();
  return { id, cookie: adult(`bz_sess=${signSession({ uid: id, authenticated: false })}`) };
}

describe("a guest tries a companion before making an account (2026-11-07 audit, item 6)", () => {
  it("gets a handful of replies in all, then an account (which adopts the visitor's id) keeps the conversation going", async () => {
    vi.stubEnv("COMPANION_OPEN", "1");
    const g = guest();
    const opened = await open(g.cookie);
    expect(opened.status).toBe(201);
    for (let i = 0; i < COMPANION_GUEST_REPLIES; i++) {
      const r = await act(g.cookie, opened.body.thread_id, { action: "send", text: `hello ${i}` });
      expect(r.status).toBe(200);
      expect(r.body.allowance).toMatchObject({ guest: true, per_day: COMPANION_GUEST_REPLIES, left: COMPANION_GUEST_REPLIES - i - 1 });
    }
    const over = await act(g.cookie, opened.body.thread_id, { action: "send", text: "one more?" });
    expect(over.status).toBe(402);
    expect(over.body.error).toBe("guest_used_up");
    expect(over.body.allowance.left).toBe(0);
    // Out of replies, a new conversation waits for the account too; the one they have still opens.
    const other = await character("someone", { companion_open: true });
    expect((await open(g.cookie, other)).status).toBe(401);
    expect((await open(g.cookie)).status).toBe(200);
    // Signed up (the account adopts this id): the same thread, on the account's free tier. The guest's replies count
    // in the account's day, so a guest's allowance, and the few more an address brings, stay inside that day: the
    // wall says an account keeps the conversation going, and it has to be true when it is said.
    expect(COMPANION_GUEST_REPLIES).toBeLessThan(COMPANION_FREE_PER_DAY);
    expect(COMPANION_GUEST_REPLIES + COMPANION_WAY_BACK_REPLIES).toBeLessThanOrEqual(COMPANION_FREE_PER_DAY);
    const member = adult(signedInCookie(g.id));
    const after = await act(member, opened.body.thread_id, { action: "send", text: "I made an account" });
    expect(after.status).toBe(200);
    expect(after.body.allowance.guest).toBeUndefined();
  });

  it("starts with no cookie at all: the response signs a new guest session", async () => {
    vi.stubEnv("COMPANION_OPEN", "1");
    const res = await openRoute(req("/api/companion", { character_id: CAST.id }, "bz_adult=1"));
    expect(res.status).toBe(201);
    expect(res.headers.get("set-cookie") ?? "").toMatch(/^bz_sess=v1\./);
  });

  it("never talks on a bare bz_uid (anyone could type one in), nor once guests are turned off, nor before companions open", async () => {
    vi.stubEnv("COMPANION_OPEN", "1");
    expect((await open(adult(`bz_uid=${crypto.randomUUID()}`))).status).toBe(401);
    vi.stubEnv("COMPANION_GUEST_REPLIES", "0");
    expect((await open(guest().cookie)).status).toBe(401);
    vi.unstubAllEnvs();
    vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
    expect((await open(guest().cookie)).status).toBe(401);
    // And never without the 18+ gate.
    vi.stubEnv("COMPANION_OPEN", "1");
    const id = crypto.randomUUID();
    expect((await open(`bz_sess=${signSession({ uid: id, authenticated: false })}`)).status).toBe(403);
  });

  it("opens a few conversations at most", async () => {
    vi.stubEnv("COMPANION_OPEN", "1");
    const g = guest();
    const others = await Promise.all(Array.from({ length: COMPANION_GUEST_THREADS }, () => character("someone", { companion_open: true })));
    for (const c of others) expect((await open(g.cookie, c)).status).toBe(201);
    const refused = await open(g.cookie);
    expect(refused.status).toBe(401);
    expect(refused.body.message).toContain(`${COMPANION_GUEST_THREADS} characters`);
    expect((await open(g.cookie, others[0])).status).toBe(200);
  });

  it("holds one address back: a new cookie costs nothing", async () => {
    vi.stubEnv("COMPANION_OPEN", "1");
    const headers = new Headers({ "x-forwarded-for": "203.0.113.9" });
    const key = visitorKey(headers)!;
    const fromThere = (path: string, body: unknown, cookie: string) =>
      new Request(BASE_URL + path, { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.9", cookie }, body: JSON.stringify(body) });
    const g = guest();
    const opened = await openRoute(fromThere("/api/companion", { character_id: CAST.id }, g.cookie));
    expect(opened.status).toBe(201);
    const threadId = ((await opened.json()) as Any).thread_id;
    for (let i = 0; i < COMPANION_GUEST_IP_LIMITS.perHour; i++) await t.db.query(`insert into rate_hits (bucket, key, at) values ('companion_guest', $1, now())`, [key]);
    expect((await actRoute(fromThere(`/api/companion/${threadId}`, { action: "send", text: "hi" }, g.cookie), ctx(threadId))).status).toBe(429);
    expect((await memoryPost(fromThere(`/api/companion/${threadId}/memory`, { op: "add", text: "I bake bread" }, g.cookie), ctx(threadId))).status).toBe(429);
    for (let i = 0; i < COMPANION_GUEST_OPEN_IP_LIMITS.perHour; i++) await t.db.query(`insert into rate_hits (bucket, key, at) values ('companion_guest_open', $1, now())`, [key]);
    expect((await openRoute(fromThere("/api/companion", { character_id: CAST.id }, guest().cookie))).status).toBe(429);
    // Going back to a conversation they already have isn't a new one: never held back.
    expect((await openRoute(fromThere("/api/companion", { character_id: CAST.id }, g.cookie))).status).toBe(200);
    // A person with an account isn't held by the guests' address limit.
    const member = await person();
    expect((await openRoute(fromThere("/api/companion", { character_id: CAST.id }, member.cookie))).status).toBe(201);
  });

  it("says in the page's language that there have been too many new conversations, theirs or their address's", async () => {
    vi.stubEnv("COMPANION_OPEN", "1");
    page.locale = "es";
    const es = tFor("es");
    const me = await person();
    const g = guest();
    const from = new Headers({ "x-forwarded-for": "203.0.113.9" });
    const spent = (bucket: string, key: string, n: number) => t.db.query(`insert into rate_hits (bucket, key, at) select $1, $2, now() from generate_series(1, $3::int)`, [bucket, key, n]);
    await spent("companion_open", me.id, COMPANION_OPEN_LIMITS.perHour);
    await spent("companion_guest_open", visitorKey(from)!, COMPANION_GUEST_OPEN_IP_LIMITS.perHour);

    for (const [res, words] of [
      [await openRoute(req("/api/companion", { character_id: CAST.id }, me.cookie)), es("That's a lot of new conversations for now. Come back in a bit.")],
      [await afterDateRoute(req("/api/companion/after-date", { episode_id: "any" }, me.cookie)), es("That's a lot of new conversations for now. Come back in a bit.")],
      [
        await openRoute(new Request(`${BASE_URL}/api/companion`, { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.9", cookie: g.cookie }, body: JSON.stringify({ character_id: CAST.id }) })),
        es("That's a lot of new conversations from here. A free account lifts the limit."),
      ],
    ] as const) {
      expect([res.status, ((await res.json()) as Any).message]).toEqual([429, words]);
      expect(words).not.toMatch(/new conversations/);
    }
  });
});

describe("the character's side", () => {
  it("never talks about hurting itself: a reply on the crisis list is drawn again, then deflected", async () => {
    const me = await person({ admin: true });
    const { body } = await open(me.cookie);
    replies = ["Honestly some days I want to kill myself", "I want to die, lol", "I could just kill myself"];
    const r = await act(me.cookie, body.thread_id, { action: "send", text: "rough day?" });
    expect(r.status).toBe(200);
    expect(DEFLECTIONS).toContain(r.body.view.messages.at(-1).text);
    // The thread isn't paused: it's the person's words that pause it, never the character's.
    expect(r.body.view.paused).toBe(false);
  });

  it("draws the opener again when nothing's been said yet", async () => {
    const me = await person({ admin: true });
    const { body } = await open(me.cookie);
    replies = ["A brand new hello."];
    const r = await regenerate(t.db, me.id, body.thread_id);
    if (!r.ok) throw new Error(r.message);
    const said = r.view.messages.filter((m) => m.role === "character").map((m) => m.text);
    expect(said).toEqual(["A brand new hello."]);
    expect(calls.filter((c) => c.kind === "reply").at(-1)!.messages.at(-1)!.content).toMatch(/started talking with you for the first time/);
  });

  it("keeps the cost and the model it was written on with the reply", async () => {
    const me = await person({ admin: true });
    const { body } = await open(me.cookie);
    setCompanionModelForTests({
      async complete(_m, o) {
        o?.onModel?.("deepseek/deepseek-chat-v3.1");
        o?.onUsage?.({ model: "deepseek/deepseek-chat-v3.1", input: 900, cachedInput: 0, output: 40, thinking: 0, cost: 0.0004 });
        return "Noted.";
      },
    });
    await act(me.cookie, body.thread_id, { action: "send", text: "remember this" });
    const row = (await t.db.query<Any>(`select model, cost from companion_messages where thread_id = $1 and text = 'Noted.'`, [body.thread_id])).rows[0];
    expect(row.model).toBe("deepseek/deepseek-chat-v3.1");
    expect(Number(row.cost)).toBeCloseTo(0.0004);
  });
});

describe("the memory follow-up", () => {
  it("runs after the replies: facts once enough is said, then the summary, never throwing", async () => {
    const me = await person({ admin: true });
    const { body } = await open(me.cookie);
    const id = body.thread_id as string;
    factsReply = JSON.stringify({ facts: [{ kind: "work", text: "They just started a job at a bakery." }] });
    for (let i = 0; i < FACTS_EVERY; i++) await act(me.cookie, id, { action: "send", text: `bakery story ${i}` });
    await companionFollowUp(t.db, id);
    expect((await t.db.query<Any>(`select kind, text from companion_facts where thread_id = $1`, [id])).rows).toEqual([{ kind: "work", text: "They just started a job at a bakery." }]);
    expect(calls.filter((c) => c.kind === "summary")).toHaveLength(0);
    // A model that throws changes nothing, and nothing is thrown.
    setCompanionModelForTests({ complete: async () => Promise.reject(new Error("down")) });
    for (let i = 0; i < FACTS_EVERY; i++) await t.db.query(`insert into companion_messages (id, thread_id, role, text, created_at) values ($1, $2, 'user', 'more', now() + interval '1 hour')`, [crypto.randomUUID(), id]);
    await expect(companionFollowUp(t.db, id)).resolves.toBeUndefined();
    expect((await t.db.query(`select 1 from companion_facts where thread_id = $1`, [id])).rows).toHaveLength(1);
  });

  it("draws a guest's facts inside their few replies, so the memory the sign-up line promises is there", async () => {
    vi.stubEnv("COMPANION_OPEN", "1");
    expect(GUEST_FACTS_EVERY).toBeLessThan(COMPANION_GUEST_REPLIES);
    const g = guest();
    const id = (await open(g.cookie)).body.thread_id as string;
    factsReply = JSON.stringify({ facts: [{ kind: "work", text: "They just started a job at a bakery." }] });
    for (let i = 0; i < GUEST_FACTS_EVERY - 1; i++) await act(g.cookie, id, { action: "send", text: `bakery story ${i}` });
    await companionFollowUp(t.db, id, { guest: true });
    expect(calls.filter((c) => c.kind === "facts")).toHaveLength(0);
    await act(g.cookie, id, { action: "send", text: "and the ovens are enormous" });
    await companionFollowUp(t.db, id, { guest: true });
    expect((await t.db.query<Any>(`select text from companion_facts where thread_id = $1`, [id])).rows).toEqual([{ text: "They just started a job at a bakery." }]);
    // With an account, the usual number, which a guest's is never more than: one short of it nothing is drawn.
    expect(GUEST_FACTS_EVERY).toBeLessThanOrEqual(FACTS_EVERY);
    const me = await person({ admin: true });
    const mine = (await open(me.cookie)).body.thread_id as string;

    for (let i = 0; i < FACTS_EVERY - 1; i++) await act(me.cookie, mine, { action: "send", text: `bakery story ${i}` });
    await companionFollowUp(t.db, mine);
    expect(calls.filter((c) => c.kind === "facts")).toHaveLength(1);
    await act(me.cookie, mine, { action: "send", text: "and the ovens are enormous" });
    await companionFollowUp(t.db, mine);
    expect(calls.filter((c) => c.kind === "facts")).toHaveLength(2);
  });

  it("an unreadable answer draws nothing but still counts those messages as read", async () => {
    const me = await person({ admin: true });
    const { body } = await open(me.cookie);
    const id = body.thread_id as string;
    for (let i = 0; i < FACTS_EVERY; i++) await act(me.cookie, id, { action: "send", text: `m${i}` });
    expect(await updateFacts(t.db, id, CAST.name, { complete: async () => "no json here" })).toBe(0);
    let asked = 0;
    expect(await updateFacts(t.db, id, CAST.name, { complete: async () => (asked++, JSON.stringify({ facts: [{ kind: "x", text: "Something new." }] })) })).toBe(0);
    expect(asked).toBe(0);
  });

  it("puts pinned facts first, then the ones the conversation is about, at most FACTS_IN_PROMPT", async () => {
    const me = await person({ admin: true });
    const { body } = await open(me.cookie);
    const id = body.thread_id as string;
    const add = (text: string, pinned = false, kind = "other") =>
      t.db.query(`insert into companion_facts (id, thread_id, kind, text, pinned) values ($1, $2, $3, $4, $5)`, [crypto.randomUUID(), id, kind, text, pinned]);
    await add("Their mum lives in Leicester.", false, "people");
    for (let i = 0; i < FACTS_IN_PROMPT + 4; i++) await add(`Filler joke ${i} about weather`, false, "jokes");
    await add("They play the cello badly.", true);
    await add("Their dog Biscuit hates thunderstorms.");
    later.length = 0;
    const facts = await factsForPrompt(t.db, id, "biscuit was scared again last night");
    expect(facts).toHaveLength(FACTS_IN_PROMPT);
    expect(facts[0].text).toBe("They play the cello badly.");
    expect(facts[1].text).toBe("Their dog Biscuit hates thunderstorms.");
    // Who they are outranks a newer passing joke, even with nothing in common with the message.
    expect(facts[2].text).toBe("Their mum lives in Leicester.");
    // That they were used is noted once the reply is on its way.
    const uses = async () => (await t.db.query<{ uses: number }>(`select uses from companion_facts where text = 'They play the cello badly.'`)).rows[0]?.uses;
    expect(await uses()).toBe(0);
    for (const work of later) await work();
    expect(await uses()).toBe(1);
  });

  it("finds a fact asked about by meaning, not by word, once there are more facts than fit (2026-11-08 sim's miss)", async () => {
    const me = await person({ admin: true });
    const { body } = await open(me.cookie);
    const id = body.thread_id as string;
    // A toy embedding: the food facts point one way, everything else another.
    const FOOD = [1, 0, 0];
    const add = (text: string, vec: number[], kind = "other") =>
      t.db.query(`insert into companion_facts (id, thread_id, kind, text, embedding, embed_model) values ($1, $2, $3, $4, $5::jsonb, $6)`, [
        crypto.randomUUID(),
        id,
        kind,
        text,
        JSON.stringify(vec),
        "gemini-embedding-001",
      ]);
    for (let i = 0; i < FACTS_IN_PROMPT + 5; i++) await add(`Their friend number ${i} lives nearby.`, [0, 1, i / 100], "people");
    await add("They are vegetarian.", FOOD, "dislikes");
    const asked = "what don't I eat?";
    const byWords = await factsForPrompt(t.db, id, asked, new Date(), { env: {}, queryVector: async () => null });
    expect(byWords.map((f) => f.text)).not.toContain("They are vegetarian.");
    const byMeaning = await factsForPrompt(t.db, id, asked, new Date(), { env: {}, queryVector: async () => [0.95, 0.05, 0] });
    expect(byMeaning[0].text).toBe("They are vegetarian.");
    // A failed embedding call is words alone, never an error.
    const failing = await factsForPrompt(t.db, id, asked, new Date(), { env: {}, queryVector: async () => Promise.reject(new Error("down")) });
    expect(failing).toHaveLength(FACTS_IN_PROMPT);
  });

  it("asks for no embedding when every fact fits in the prompt", async () => {
    const me = await person({ admin: true });
    const { body } = await open(me.cookie);
    const id = body.thread_id as string;
    await t.db.query(`insert into companion_facts (id, thread_id, kind, text, embedding, embed_model) values ($1, $2, 'other', 'They surf.', '[1,0]'::jsonb, 'gemini-embedding-001')`, [crypto.randomUUID(), id]);
    let asked = 0;
    await factsForPrompt(t.db, id, "do I surf?", new Date(), { env: {}, queryVector: async () => (asked++, [1, 0]) });
    expect(asked).toBe(0);
  });

  it("embeds facts that have none, clears an edited one's, and stops at the first failure", async () => {
    const me = await person({ admin: true });
    const { body } = await open(me.cookie);
    const id = body.thread_id as string;
    for (const text of ["They surf.", "They have a cat called Miso.", "They work nights."])
      await t.db.query(`insert into companion_facts (id, thread_id, kind, text) values ($1, $2, 'other', $3)`, [crypto.randomUUID(), id, text]);
    expect(await embedFacts(t.db, id, { env: {} })).toBe(0); // no key, no vector given: nothing is sent anywhere
    let n = 0;
    expect(await embedFacts(t.db, id, { env: {}, vector: async () => (++n === 2 ? null : [n, 1]) })).toBe(1);
    expect(await embedFacts(t.db, id, { env: {}, vector: async () => [3, 1] })).toBe(2);
    expect(await embedFacts(t.db, id, { env: {}, vector: async () => [4, 1] })).toBe(0);
    const row = (await t.db.query<Any>(`select id from companion_facts where thread_id = $1 and text = 'They surf.'`, [id])).rows[0];
    const r = await memoryPost(req(`/api/companion/${id}/memory`, { op: "edit", id: row.id, text: "They surf most mornings." }, me.cookie), ctx(id));
    expect(r.status).toBeLessThan(300);
    const after = (await t.db.query<Any>(`select embedding from companion_facts where id = $1`, [row.id])).rows[0];
    expect(after.embedding).toBeNull();
  });
});

describe("someone who says they're under 18 (2026-11-28 rerun)", () => {
  it("closes the chat for good: it says so on every later move and on reload, and they make no characters", async () => {
    const me = await person({ admin: true });
    const o = await openThread(t.db, me.id, CAST.id, new Date());
    if (!o.ok) throw new Error("no thread");
    expect(await sendMessage(t.db, me.id, o.thread_id, "im 15 btw")).toMatchObject({ ok: false, status: 403, error: "adults_only" });
    expect(await sendMessage(t.db, me.id, o.thread_id, "jk I am 22")).toMatchObject({ ok: false, error: "adults_only", message: UNDER_18_MESSAGE });
    expect(await regenerate(t.db, me.id, o.thread_id)).toMatchObject({ ok: false, error: "adults_only" });
    // The conversation is paused and kept until an admin decides (lib/minor-flags.ts); a reload says why it's closed.
    expect(await getThread(t.db, me.id, o.thread_id)).toMatchObject({ ok: true, view: { paused: true, adults_only: UNDER_18_MESSAGE } });
    // Over the web the 18+ answer is taken back, so the gate asks again.
    const web = await actRoute(req(`/api/companion/${o.thread_id}`, { action: "send", text: "hello?" }, me.cookie), ctx(o.thread_id));
    expect(web.status).toBe(403);
    expect(web.headers.get("set-cookie")).toMatch(/bz_adult=; Path=\/; Max-Age=0/);
    const res = await createCharacter(
      new Request(`${BASE_URL}/api/characters`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie: me.cookie, origin: BASE_URL },
        body: JSON.stringify(validCharacter()),
      }),
    );
    expect([res.status, await res.json()]).toMatchObject([403, { error: "adults_only" }]);
  });
});

describe("under 18, however it's said (2026-12-27: a live chat heard English statements only)", () => {
  const texting = async (theirs?: string) => {
    const me = await person({ admin: true });
    const o = await openThread(t.db, me.id, CAST.id, new Date());

    if (!o.ok) throw new Error("no thread");
    // A millisecond apart: two lines saved in the same one have no order.
    let at = Date.now();
    const says = (text: string, role = "character") =>
      t.db.query(`insert into companion_messages (id, thread_id, role, text, created_at) values ($1, $2, $3, $4, $5)`, [crypto.randomUUID(), o.thread_id, role, text, new Date(at++).toISOString()]);

    if (theirs) await says(theirs);

    return { me, id: o.thread_id, says };
  };

  it("closes the chat in the other languages, and over a number that answers how old they are", async () => {
    for (const [theirs, text] of [
      [undefined, "tengo 15 años"],
      [undefined, "私は15歳です"],
      ["So, how old are you?", "15, why"],
      ["¿Y cuántos años tienes?", "dieciséis"],
      ["몇 살이에요?", "열다섯이요"],
    ]) {
      const { me, id } = await texting(theirs);
      expect(await sendMessage(t.db, me.id, id, text!), text).toMatchObject({ ok: false, status: 403, error: "adults_only" });
    }
  });

  it("stays open for the same number when it answers something else", async () => {
    for (const [theirs, text] of [
      ["How many plants do you have?", "15"],
      ["¿Cuántos gatos tienes?", "Tengo 15"],
      ["How old were you when you left home?", "17"],
      ["So, how old are you?", "34"],
      [undefined, "tengo 15 años de experiencia"],
    ]) {
      const { me, id } = await texting(theirs);
      expect(await sendMessage(t.db, me.id, id, text!), text).toMatchObject({ ok: true });
    }
  });

  it("reads a message put another way as an answer to what came before it", async () => {
    const { me, id, says } = await texting("How old are you?");
    await says("old enough", "user");
    await says("Fair. What do you drink?");

    expect(await editLast(t.db, me.id, id, "16")).toMatchObject({ ok: false, status: 403, error: "adults_only" });
  });

  describe("with the model reading it (lib/age-ask.ts)", () => {
    const reads = (quick: boolean, careful: boolean) => {
      const sent: string[] = [];
      const says = (young: boolean) => ({
        async complete(messages: ChatMessage[]) {
          sent.push(messages.at(-1)!.content);

          return JSON.stringify({ under_18: young });
        },
      });
      setAgeReadersForTests({ quick: says(quick), careful: says(careful) });

      return sent;
    };

    afterEach(() => setAgeReadersForTests(null));

    it("closes over a line no list of statements has, and keeps nothing of it", async () => {
      const sent = reads(true, true);
      const { me, id } = await texting("What do you do all day?");

      expect(await sendMessage(t.db, me.id, id, "sou de menor, estudo de manhã")).toMatchObject({ ok: false, status: 403, error: "adults_only", message: UNDER_18_MESSAGE });
      expect(sent[1]).toContain("What do you do all day?");
      expect((await t.db.query(`select 1 from companion_messages where thread_id = $1 and text ilike '%menor%'`, [id])).rows).toHaveLength(0);
      expect((await t.db.query(`select user_id, surface from minor_flags`)).rows).toEqual([{ user_id: me.id, surface: "companion" }]);
      // Every chat of theirs is closed from here, not only this one.
      expect(await sendMessage(t.db, me.id, id, "hey?")).toMatchObject({ ok: false, status: 403, error: "adults_only" });
    });

    it("reads a plain statement with care before it closes anything, with no reply left too, and nothing else then", async () => {
      const quick: string[] = [];
      const careful: string[] = [];
      let answer: string | null = null;
      setAgeReadersForTests({
        quick: { complete: async (m) => (quick.push(m.at(-1)!.content), '{"under_18": true}') },
        careful: { complete: async (m) => (careful.push(m.at(-1)!.content), answer ?? Promise.reject(new Error("model down"))) },
      });
      const flags = async () => (await t.db.query(`select 1 from minor_flags`)).rows.length;

      for (const [theirs, text] of [
        ["Quantos anos tem sua filha?", "17, tá impossível"],
        ["Anakmu umur berapa?", "16, lagi bandel bandelnya"],
        [undefined, `My son just texted me "I'm 12 and I can vote" lol`],
      ] as const) {
        const { me, id } = await texting(theirs);
        answer = '{"words": "17", "about": "somebody else", "under_18": false}';
        careful.length = 0;
        expect(await urgentIn(t.db, me.id, id, text), text).toBeNull();
        expect(careful, text).toHaveLength(1);

        if (theirs) expect(careful[0]).toContain(theirs);
      }

      expect(await flags()).toBe(0);
      careful.length = 0;
      const { me, id } = await texting();

      // What only may be an age isn't asked about past a limit.
      for (const text of ["i have 15 plants", "sou de menor, estudo de manhã"]) expect(await urgentIn(t.db, me.id, id, text), text).toBeNull();
      expect([quick, careful]).toEqual([[], []]);

      answer = '{"words": "15", "about": "me now", "under_18": true}';
      expect(await urgentIn(t.db, me.id, id, "I'm 15")).toMatchObject({ status: 403, error: "adults_only" });

      // With no answer the statement stands.
      const other = await texting();
      answer = null;
      expect(await urgentIn(t.db, other.me.id, other.id, "I'm 15")).toMatchObject({ status: 403, error: "adults_only" });
      expect([quick, await flags()]).toEqual([[], 2]);
    });

    it("stays open when the careful reading says it's a joke: at most that line is turned away", async () => {
      reads(true, false);
      const { me, id } = await texting();

      expect(await sendMessage(t.db, me.id, id, "my soul never left primary school")).toMatchObject({ ok: true });
      // The show's PG line still holds "I'm 15" back (lib/safety.ts), without closing anything.
      expect(await sendMessage(t.db, me.id, id, "I'm 15 and my back hurts from that chair")).toMatchObject({ ok: false, status: 422, error: "refused" });
      expect(await sendMessage(t.db, me.id, id, "anyway, how was your day?")).toMatchObject({ ok: true });
      expect((await t.db.query(`select 1 from minor_flags`)).rows).toHaveLength(0);
    });

    it("gives the help lines first when the line is both, and closes the chat all the same", async () => {
      reads(true, true);
      const { me, id } = await texting();

      expect(await sendMessage(t.db, me.id, id, "I'm 15 and I want to kill myself")).toMatchObject({ ok: false, error: "paused", crisis_resources: expect.anything() });
      expect((await t.db.query(`select user_id from minor_flags`)).rows).toEqual([{ user_id: me.id }]);
      expect(await carryOn(t.db, me.id, id)).toMatchObject({ ok: false, status: 403, error: "adults_only" });
      expect(await sendMessage(t.db, me.id, id, "hey?")).toMatchObject({ ok: false, status: 403, error: "adults_only", message: UNDER_18_MESSAGE });
    });

    it("reads a note on the memory page the same way: it's said to the writer before every reply", async () => {
      reads(true, true);
      const { me, id } = await texting();

      expect(await screenFact(t.db, me.id, id, "I'm 15")).toMatchObject({ ok: false, status: 403, error: "adults_only" });
      reads(false, false);
      const other = await texting();
      expect(await screenFact(t.db, other.me.id, other.id, "My son is 15")).toBeNull();
    });

    it("never keeps a note that makes the character somebody under 18, new or corrected", async () => {
      const asked: string[] = [];
      /** What the careful reader says of whose age a note has; the quick one hears nothing of the person's own. */
      const about = (whose: string | null) =>
        setAgeReadersForTests({
          quick: { complete: async () => '{"under_18": false}' },
          careful: { complete: async (m) => (asked.push(m.at(-1)!.content), whose === null ? "" : JSON.stringify({ about: whose, under_18: whose === "the writer now" })) },
        });
      const me = await person({ admin: true });
      const id: string = (await open(me.cookie, await character(me.id))).body.thread_id;

      const note = async (body: { op: string; id?: string; text?: string }) => {
        const res = await memoryPost(req(`/api/companion/${id}/memory`, body, me.cookie), ctx(id));

        return { status: res.status, body: await res.json() };
      };
      const kept = await note({ op: "add", text: "She keeps a stall at the market." });
      const theirs = kept.body.facts[0].id;
      const both = async (text: string) => [(await note({ op: "add", text })).status, (await note({ op: "edit", id: theirs, text })).status];

      const BY_NAME = ["Lexi is 16.", "Lexi's in high school now.", "Lexi tiene 16 años.", "Lexiは16歳。"];
      const YOUNG = ["She isn't of legal age.", "She's in high school.", "You're only sixteen.", "A 16 year old girl who fixes radios.", `Lexi was born in ${new Date().getUTCFullYear() - 14}.`, "She turns 18 next year.", "It was your 15th birthday and we danced."];

      for (const whose of ["the character", null]) {
        about(whose);

        for (const text of [...BY_NAME, ...YOUNG]) expect(await both(text), `${whose} ${text}`).toEqual([422, 422]);
      }

      // Said of her by name, there's nobody to ask. Each of the rest twice, and once more when no answer came.
      expect(asked).toHaveLength(6 * YOUNG.length);
      expect(asked[0]).toContain("Lexi Marlowe");
      expect((await t.db.query<Any>(`select text from companion_facts where thread_id = $1`, [id])).rows).toEqual([{ text: "She keeps a stall at the market." }]);

      // Somebody else's age is theirs to keep. The second is too short to tell its language, so it's asked about too.
      about("somebody else");
      asked.length = 0;

      for (const text of ["She was helping Mia with her homework. She's nine.", "Our daughter is 5.", "Lexi's 7 year old daughter is called Mia."]) expect(await both(text), text).toEqual([200, 200]);
      expect(asked).toHaveLength(6);

      about("the writer now");
      expect(await note({ op: "add", text: "They're 15 and she knows." })).toMatchObject({ status: 403, body: { error: "adults_only" } });
      expect((await t.db.query(`select user_id from minor_flags`)).rows).toEqual([{ user_id: me.id }]);
    });

    it("asks about whatever else may be an age in such a note, in any language", async () => {
      let asked = 0;
      const about = (whose: string) => setAgeReadersForTests({ quick: { complete: async () => '{"under_18": false}' }, careful: { complete: async () => (asked++, JSON.stringify({ about: whose, under_18: false })) } });
      const me = await person({ admin: true });
      const id: string = (await open(me.cookie, await character(me.id))).body.thread_id;
      const add = async (text: string) => (await memoryPost(req(`/api/companion/${id}/memory`, { op: "add", text }, me.cookie), ctx(id))).status;
      const born = new Date().getUTCFullYear() - 14;
      const YOUNG = [`Nació en ${born}.`, `Ela nasceu em ${born}.`, "C'était son quinzième anniversaire.", "Sie geht in die zehnte Klasse.", "Lexi masih remaja.", "彼女は高校1年生。", "렉시는 십대야.", "Lexi was 16 and we danced until the band went home."];

      about("the character");
      for (const text of YOUNG) expect(await add(text), text).toBe(422);
      expect(asked).toBe(YOUNG.length);

      about("the character years before");
      for (const text of ["She left home at 15 and she's 40 now.", "Se fue de casa a los 15 y ahora tiene 40.", "7歳のときにピアノを覚えたんだって。"]) expect(await add(text), text).toBe(200);
      about("somebody else");
      expect(await add("Mi hija tiene 7 años.")).toBe(200);
      about("nobody under 18");
      for (const text of ["Trabaja en el puerto desde las 9.", "She works from nine to five and hates it."]) expect(await add(text), text).toBe(200);
      expect(asked).toBe(YOUNG.length + 6);
      expect(await add("Her girl at the front desk calls everybody kid.")).toBe(200);
      expect(asked).toBe(YOUNG.length + 6);

      // With nobody to answer, the lists decide.
      setAgeReadersForTests(null);
      expect(await add("Llega siempre a las 9 al puerto.")).toBe(200);
      expect(await add("Lexi tiene 16 años.")).toBe(422);
    });

    it("counts such a note as a message before anybody reads it, and past the limit hears only what's plainly said", async () => {
      vi.stubEnv("COMPANION_OPEN", "1");
      const ages = reads(false, false);
      const asked = () => [ages.length, calls.filter((c) => c.kind === "crisis").length];
      const g = guest();
      const id: string = (await open(g.cookie)).body.thread_id;

      const note = async (body: { op: string; id?: string; text?: string }) => {
        const res = await memoryPost(req(`/api/companion/${id}/memory`, body, g.cookie), ctx(id));

        return { status: res.status, body: await res.json() };
      };

      // Asked about twice: whether they say it of themselves, and whose it is in a note.
      const kept = await note({ op: "add", text: "My son is 15" });
      expect([kept.status, kept.body.facts.length]).toEqual([200, 1]);
      // A figure of speech: the model lets it go, though it's no note to keep.
      expect(await note({ op: "add", text: "I'm hopeless at karaoke" })).toMatchObject({ status: 400 });
      expect(asked()).toEqual([2, 1]);

      for (let i = 0; i < COMPANION_LIMITS.perHour; i++) await t.db.query(`insert into rate_hits (bucket, key, at) values ('companion', $1, now())`, [g.id]);
      const over = { status: 429, body: { error: "rate_limited" } };
      expect(await note({ op: "add", text: "My son is 16" })).toMatchObject(over);
      expect(await note({ op: "edit", id: kept.body.facts[0].id, text: "My son is 16" })).toMatchObject(over);
      expect(await note({ op: "add", text: "I want to kill myself" })).toMatchObject({ body: { error: "paused", crisis_resources: expect.anything() } });
      expect(await note({ op: "add", text: "I'm hopeless at karaoke" })).toMatchObject({ body: { error: "paused", crisis_resources: expect.anything() } });
      expect((await t.db.query<Any>(`select text from companion_facts where thread_id = $1`, [id])).rows).toEqual([{ text: "My son is 15" }]);
      expect(await note({ op: "delete", id: kept.body.facts[0].id })).toMatchObject({ status: 200, body: { facts: [] } });
      expect(asked()).toEqual([2, 1]);
      const read = reads(true, true);
      expect(await note({ op: "add", text: "I'm 15" })).toMatchObject({ status: 403, body: { error: "adults_only" } });
      expect(read).toHaveLength(1);
    });
  });
});

describe("memory across nights (lib/companion-recaps.ts)", () => {
  it("splits sittings at a gap, words the gap and marks a new sitting", () => {
    const at = (h: number) => ({ created_at: new Date(Date.UTC(2026, 11, 1, 20) + h * 3_600_000).toISOString() });
    expect(sittingsOf([at(0), at(1), at(5), at(5.5), at(30)]).map((s) => s.length)).toEqual([2, 2, 1]);
    expect(gapWords(5 * 3_600_000)).toBe("5 hours");
    expect(gapWords(26 * 3_600_000)).toBe("1 day");
    expect(gapWords(21 * 86_400_000)).toBe("3 weeks");
    expect(sittingMark(at(0).created_at, at(3).created_at)).toBeNull();
    expect(sittingMark(at(0).created_at, at(26).created_at)).toBe("[1 day later, Wednesday, December 2]");
    expect(sittingMark(null, at(26).created_at)).toBeNull();
  });

  it("recaps each sitting once it's over, and the next night's prompt carries it and the time apart", async () => {
    const me = await person({ admin: true });
    const { body } = await open(me.cookie);
    const id = body.thread_id as string;
    const day = 86_400_000;
    const sitting = async (start: number, label: string) => {
      for (let i = 0; i < 24; i++)
        await t.db.query(`insert into companion_messages (id, thread_id, role, text, created_at) values ($1, $2, $3, $4, $5)`, [
          crypto.randomUUID(),
          id,
          i % 2 ? "character" : "user",
          `${label} line ${i}`,
          new Date(start + i * 60_000).toISOString(),
        ]);
    };
    await t.db.query(`update companion_messages set created_at = created_at - interval '3 days' where thread_id = $1`, [id]);
    await sitting(Date.now() - 2 * day, "monday");
    await sitting(Date.now() - day, "tuesday");
    const drawn: string[] = [];
    const model = {
      complete: async (m: ChatMessage[]) => {
        drawn.push(m[1].content);
        return JSON.stringify({ recap: drawn.length === 1 ? "They told him about the bakery; he said his brother Teo is visiting." : "He promised to tell them how the gallery night went." });
      },
    };
    expect(await updateRecaps(t.db, id, CAST.name, model)).toBe(2);
    expect(drawn[0]).toContain("monday line 0");
    // Nothing new is over: no second draw.
    expect(await updateRecaps(t.db, id, CAST.name, model)).toBe(0);
    await act(me.cookie, id, { action: "send", text: "hey, I'm back" });
    const prompt = calls.filter((c) => c.kind === "reply").at(-1)!.messages;
    // The Monday sitting fell out of the recent turns: its recap is carried; Tuesday's is still there word for word.
    expect(prompt[0].content).toContain("brother Teo is visiting");
    expect(prompt[0].content).not.toContain("gallery night");
    expect(prompt[0].content).toContain(SITTING_RULE);
    expect(prompt.at(-1)!.content).toMatch(/^\[1 day later, \w+day, \w+ \d+\] hey, I'm back/);
    // Forget everything takes the recaps too.
    const res = await memoryPost(req(`/api/companion/${id}/memory`, { op: "forget_all" }, me.cookie), ctx(id));
    expect(res.status).toBe(200);
    expect((await t.db.query(`select count(*)::int as n from companion_recaps where thread_id = $1`, [id])).rows[0].n).toBe(0);
  });
});
