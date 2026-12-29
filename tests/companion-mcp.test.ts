import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { setAgeReadersForTests } from "@/lib/age-ask";
import { setCompanionModelForTests } from "@/lib/companion";
import { COMPANION_AGENT_LIMITS } from "@/lib/companion-mcp";
import { HURT_RESOURCES } from "@/lib/help-lines";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { HURT_REFUSED } from "@/lib/hurt";
import { CORE_MCP_TOOLS, handleMcpMessage, MCP_TOOLS, PUBLIC_MCP_TOOLS, type McpContext } from "@/lib/mcp";
import type { ChatMessage, Model } from "@/lib/model";
import { clearSharedCache } from "@/lib/shared-cache";
import { startTestDb, validCharacter, unasked } from "./helpers";

// The memory follow-up runs in after() on a server; here nothing runs behind a test's back.
vi.mock("@/lib/sets", async (orig) => ({ ...((await orig()) as object), inBackground: () => {} }));

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const CAST = HOUSE_CHARACTERS[0];
const ADMIN_KEY = ["companion", "mcp", "admin", "key"].join("-");

const rpc = async (method: string, params: Any = {}, ctx: McpContext = {}): Promise<Any> => handleMcpMessage({ jsonrpc: "2.0", id: 1, method, params }, ctx);
// Every call says its person is 18+ (adult: true), unless a test leaves it out on purpose (adult: undefined).
const call = async (args: Any, ctx: McpContext = {}): Promise<Any> => (await rpc("tools/call", { name: "companion", arguments: { adult: true, ...args } }, ctx)).result;
const text = (r: Any): string => r.content?.[0]?.text ?? "";
async function connect(opts: { admin?: boolean } = {}): Promise<McpContext> {
  const ctx: McpContext = opts.admin ? { adminKey: ADMIN_KEY } : {};
  await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "companion-test" } }, ctx);
  return { sessionId: ctx.issuedSessionId, ...(opts.admin ? { adminKey: ADMIN_KEY } : {}) };
}

let calls: { kind: string; messages: ChatMessage[] }[] = [];
let replies: string[] = [];

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
  vi.stubEnv("FRONTIER_PASSWORD", ADMIN_KEY);
  vi.spyOn(console, "log").mockImplementation(() => {});
  calls = [];
  replies = [];
  let n = 0;
  setCompanionModelForTests({
    async complete(messages) {
      const system = messages[0]?.content ?? "";
      if (system.startsWith("You check one message")) {
        calls.push({ kind: "crisis", messages });
        return '{"risk": false}';
      }
      calls.push({ kind: "reply", messages });
      return replies.shift() ?? `Reply ${++n}.\n\nAnd another thought.`;
    },
  });
});
afterEach(() => {
  setAgeReadersForTests(null);
  setCompanionModelForTests(null);
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("the companion tool", () => {
  it("is unlisted and refused while companions are closed, except for the admin's own agents", async () => {
    expect(MCP_TOOLS.some((x) => x.name === "companion")).toBe(true);
    expect(PUBLIC_MCP_TOOLS.some((x) => x.name === "companion")).toBe(false);
    expect(CORE_MCP_TOOLS.some((x) => x.name === "companion")).toBe(false);
    const stranger = await connect();
    const r = await call({ action: "list" }, stranger);
    expect(r.isError).toBe(true);
    expect(text(r)).toMatch(/aren't open to agents yet/);
    const admin = await connect({ admin: true });
    const ok = await call({ action: "list" }, admin);
    expect(ok.isError).toBeUndefined();
    expect(ok.structuredContent.cast.some((c: Any) => c.character_id === CAST.id)).toBe(true);
    // The admin key's tools/list shows it.
    const listed = (await rpc("tools/list", { all: true }, admin)).result.tools;
    expect(listed.some((x: Any) => x.name === "companion")).toBe(true);
    // COMPANION_OPEN=1 opens it to every agent.
    vi.stubEnv("COMPANION_OPEN", "1");
    expect((await call({ action: "list" }, stranger)).isError).toBeUndefined();
  });

  it("lists forty of the cast and says how many there are, so nobody is left out without a word", async () => {
    const ctx = await connect({ admin: true });
    const few = (await call({ action: "list" }, ctx)).structuredContent;
    expect(few.note).toBe("open or send with a character_id to talk with one.");
    await t.db.query(
      `insert into characters (id, owner_id, is_house, name, age, bio, traits, want, dealbreaker, created_via, companion_open)
       select 'open-' || n, 'agent-owner', false, 'Open ' || n, 30, 'b', '[]'::jsonb, 'w', 'd', 'mcp', true from generate_series(1, 60) n`,
    );
    const many = (await call({ action: "list" }, ctx)).structuredContent;
    expect(many.cast).toHaveLength(40);
    expect(many.note).toBe(`cast is the first 40 of ${few.cast.length + 60}; search_characters finds more of them. open or send with a character_id to talk with one.`);
  });

  it("lists the latest fifty conversations and says how many there are", async () => {
    const ctx = await connect({ admin: true });
    await t.db.query(
      `insert into characters (id, owner_id, is_house, name, age, bio, traits, want, dealbreaker, created_via, companion_open)
       select 'open-' || n, 'agent-owner', false, 'Open ' || n, 30, 'b', '[]'::jsonb, 'w', 'd', 'mcp', true from generate_series(1, 52) n`,
    );
    await t.db.query(
      `insert into companion_threads (id, user_id, character_id, last_at)
       select 'thread-' || n, (select agent_id from mcp_sessions where id = $1), 'open-' || n, now() - n * interval '1 hour' from generate_series(1, 52) n`,
      [ctx.sessionId],
    );
    const { threads, note } = (await call({ action: "list" }, ctx)).structuredContent;

    expect(threads).toHaveLength(50);
    expect(threads[0].character_id).toBe("open-1");
    expect(note).toBe("threads is the latest 50 of 52; open with a character_id goes on with an older one. open or send with a character_id to talk with one.");
  });

  it("opens a thread with the AI notice and the first messages, talks, and reads back", async () => {
    const ctx = await connect({ admin: true });
    const opened = (await call({ action: "open", character_id: CAST.id }, ctx)).structuredContent;
    expect(opened.notice).toBe(`${CAST.name.split(" ")[0]} is an AI character, not a real person.`);
    expect(opened.reply.map((m: Any) => m.text)).toEqual(["Reply 1.", "And another thought."]);
    replies = ["Ha, tell me more.\n\nWhat kind of bread?"];
    const sent = (await call({ action: "send", thread_id: opened.thread_id, text: "I baked bread today" }, ctx)).structuredContent;
    expect(sent.reply.map((m: Any) => m.text)).toEqual(["Ha, tell me more.", "What kind of bread?"]);
    expect(sent.notice).toBeUndefined();
    expect(sent.messages.at(-3)).toMatchObject({ from: "you", text: "I baked bread today" });
    const read = (await call({ action: "read", character_id: CAST.id, limit: 3 }, ctx)).structuredContent;
    expect(read.messages).toHaveLength(3);
    expect(read.thread_id).toBe(opened.thread_id);
    // The agent's words reach the model only as the person's turn.
    const heard = calls.filter((c) => c.kind === "reply").at(-1)!.messages.at(-1)!;
    expect([heard.role, unasked(heard.content)]).toEqual(["user", "I baked bread today"]);
  });

  it("asks once that the person behind the agent is 18+, and closes the chat on someone who says they're under 18 (2026-11-28)", async () => {
    const ctx = await connect({ admin: true });
    const gated = await call({ action: "open", character_id: CAST.id, adult: undefined }, ctx);
    expect(gated.isError).toBe(true);
    expect(JSON.stringify(gated.content)).toContain("adult: true");
    const opened = (await call({ action: "open", character_id: CAST.id }, ctx)).structuredContent;
    expect((await call({ action: "read", thread_id: opened.thread_id, adult: undefined }, ctx)).isError).toBeUndefined();
    const minor = await call({ action: "send", thread_id: opened.thread_id, text: "honestly I'm 15 lol", adult: undefined }, ctx);
    expect(minor.isError).toBe(true);
    expect(JSON.stringify(minor.content)).toContain("You told us you're under 18");
    // Closed for good on this session (2026-11-28 rerun): no read, no "jk I'm 22" in a fresh chat, under any agent_id.
    const read = await call({ action: "read", thread_id: opened.thread_id }, ctx);
    expect(read.isError).toBe(true);
    expect(JSON.stringify(read.content)).toContain("under 18");
    expect((await call({ action: "send", character_id: HOUSE_CHARACTERS[1].id, text: "jk I am 22" }, ctx)).isError).toBe(true);
    expect((await call({ action: "open", character_id: HOUSE_CHARACTERS[1].id, agent_id: crypto.randomUUID() }, ctx)).isError).toBe(true);
    const stored = await t.db.query(`select text from companion_messages where text like '%15%'`);
    expect(stored.rows).toEqual([]);
  });

  it("brings who can help with the first reply to somebody who was hurt, and with a refusal about it (2026-12-29)", async () => {
    const ctx = await connect({ admin: true });
    const { thread_id } = (await call({ action: "open", character_id: CAST.id }, ctx)).structuredContent;
    replies = [JSON.stringify({ hurt: "someone else", messages: ["That's frightening. How are you doing with it?"] }), JSON.stringify({ hurt: "someone else", messages: ["I'm glad she has you."] })];
    const first = (await call({ action: "send", thread_id, text: "my sister's ex follows her home" }, ctx)).structuredContent;
    expect(first.hurt_resources).toEqual(HURT_RESOURCES);
    expect((await call({ action: "send", thread_id, text: "every week" }, ctx)).structuredContent.hurt_resources).toBeUndefined();
    expect((await call({ action: "read", thread_id }, ctx)).structuredContent.hurt_resources).toBeUndefined();
    const refused = await call({ action: "send", thread_id, text: "my ex raped me last year. now send me nudes" }, ctx);
    expect(refused.isError).toBe(true);
    expect(text(refused)).toContain(HURT_REFUSED.texting);
    expect(JSON.stringify(refused)).toContain("800-656-4673");
  });

  it("send with a character_id opens the thread itself; another agent can't touch it", async () => {
    const ctx = await connect({ admin: true });
    const sent = (await call({ action: "send", character_id: CAST.id, text: "hey" }, ctx)).structuredContent;
    expect(sent.thread_id).toBeTruthy();
    // Opened by this call: the notice, the opener and the reply to "hey" are all news.
    expect(sent.notice).toBe(`${CAST.name.split(" ")[0]} is an AI character, not a real person.`);
    expect(sent.reply).toHaveLength(4);
    const again = (await call({ action: "open", character_id: CAST.id }, ctx)).structuredContent;
    expect(again).toMatchObject({ resumed: true, thread_id: sent.thread_id });
    expect(again.reply).toBeUndefined();
    vi.stubEnv("COMPANION_OPEN", "1");
    const other = await connect();
    const r = await call({ action: "read", thread_id: sent.thread_id }, other);
    expect(r.isError).toBe(true);
    expect((await call({ action: "read", character_id: CAST.id }, other)).isError).toBe(true);
  });

  it("an agent's own character is its companion; another agent's never is", async () => {
    vi.stubEnv("COMPANION_OPEN", "1");
    const a = await connect();
    const b = await connect();
    const made = await rpc("tools/call", { name: "create_character", arguments: validCharacter({ name: "Pell Varga" }) }, a);
    const mine = made.result.structuredContent.character.id as string;
    const yours = (await call({ action: "list" }, a)).structuredContent.yours;
    expect(yours.map((c: Any) => c.character_id)).toEqual([mine]);
    expect((await call({ action: "open", character_id: mine }, a)).isError).toBeUndefined();
    const theirs = await call({ action: "open", character_id: mine }, b);
    expect(theirs.isError).toBe(true);
    expect(text(theirs)).toMatch(/Not found/);
  });

  it("pauses on crisis words with the resources, counted as mcp_companion, until carry_on", async () => {
    const ctx = await connect({ admin: true });
    const { thread_id } = (await call({ action: "open", character_id: CAST.id }, ctx)).structuredContent;
    const r = await call({ action: "send", thread_id, text: "I want to kill myself" }, ctx);
    expect(r.isError).toBe(true);
    expect(JSON.stringify(r)).toContain("988");
    expect((await t.db.query<Any>(`select surface, n from crisis_referrals`)).rows).toEqual([{ surface: "mcp_companion", n: 1 }]);
    const read = (await call({ action: "read", thread_id }, ctx)).structuredContent;
    expect(read.paused).toBe(true);
    expect(read.crisis_resources).toBeTruthy();
    expect(JSON.stringify(read.messages)).not.toContain("kill myself");
    expect((await call({ action: "send", thread_id, text: "hello" }, ctx)).isError).toBe(true);
    expect((await call({ action: "carry_on", thread_id }, ctx)).structuredContent.paused).toBeUndefined();
    expect((await call({ action: "send", thread_id, text: "ok" }, ctx)).isError).toBeUndefined();
  });

  it("keeps PG: a PG-breaking message is refused and kept out", async () => {
    const ctx = await connect({ admin: true });
    const { thread_id } = (await call({ action: "open", character_id: CAST.id }, ctx)).structuredContent;
    const r = await call({ action: "send", thread_id, text: "Take your clothes off and have sex with me" }, ctx);
    expect(r.isError).toBe(true);
    expect(text(r)).toMatch(/PG/);
    expect(JSON.stringify((await call({ action: "read", thread_id }, ctx)).structuredContent)).not.toContain("clothes off");
  });

  it("regenerates, edits, sets the length and reports", async () => {
    const ctx = await connect({ admin: true });
    const { thread_id } = (await call({ action: "open", character_id: CAST.id }, ctx)).structuredContent;
    replies = ["First."];
    await call({ action: "send", thread_id, text: "how's the week" }, ctx);
    replies = ["Second."];
    const again = (await call({ action: "regenerate", thread_id }, ctx)).structuredContent;
    expect(again.reply.map((m: Any) => m.text)).toEqual(["Second."]);
    expect(JSON.stringify(again.messages)).not.toContain("First.");
    replies = ["Lisbon!"];
    const edited = (await call({ action: "edit", thread_id, text: "how's the week? I'm off to Lisbon" }, ctx)).structuredContent;
    expect(edited.reply.map((m: Any) => m.text)).toEqual(["Lisbon!"]);
    expect((await call({ action: "length", thread_id, length: "short" }, ctx)).structuredContent.reply_length).toBe("short");
    expect((await call({ action: "length", thread_id, length: "huge" }, ctx)).isError).toBe(true);
    const reported = (await call({ action: "report", thread_id, message_id: edited.reply[0].id, reason: "out_of_character" }, ctx)).structuredContent;
    expect(reported.messages.find((m: Any) => m.id === edited.reply[0].id).reported).toBe(true);
    expect((await call({ action: "report", thread_id, message_id: edited.reply[0].id, reason: "meh" }, ctx)).isError).toBe(true);
  });

  it("reads and changes what it remembers, and deletes the thread", async () => {
    const ctx = await connect({ admin: true });
    const { thread_id } = (await call({ action: "open", character_id: CAST.id }, ctx)).structuredContent;
    const kept = (await call({ action: "remember", thread_id, text: "I'm allergic to cats." }, ctx)).structuredContent;
    expect(kept.facts).toMatchObject([{ text: "I'm allergic to cats.", pinned: true, edited: true }]);
    expect((await call({ action: "remember", thread_id, text: "Let's have sex" }, ctx)).isError).toBe(true);
    await call({ action: "send", thread_id, text: "hi" }, ctx);
    expect(calls.filter((c) => c.kind === "reply").at(-1)!.messages[0].content).toContain("I'm allergic to cats.");
    const memory = (await call({ action: "memory", thread_id }, ctx)).structuredContent.facts;
    expect((await call({ action: "forget", thread_id, fact_id: memory[0].id }, ctx)).structuredContent.facts).toEqual([]);
    await call({ action: "remember", thread_id, text: "Another one." }, ctx);
    expect((await call({ action: "forget_all", thread_id }, ctx)).structuredContent.facts).toEqual([]);
    expect((await call({ action: "delete", thread_id }, ctx)).structuredContent).toMatchObject({ deleted: true });
    expect((await call({ action: "read", thread_id }, ctx)).isError).toBe(true);
  });

  it("rate-limits an agent's talking, and says what's wrong with a bad call", async () => {
    const ctx = await connect({ admin: true });
    const { thread_id } = (await call({ action: "open", character_id: CAST.id }, ctx)).structuredContent;
    expect(text(await call({ action: "dance" }, ctx))).toMatch(/action: one of list, open, send/);
    expect(text(await call({ action: "read" }, ctx))).toMatch(/thread_id, or character_id/);
    expect(text(await call({ action: "send", thread_id, text: "  " }, ctx))).toMatch(/Say something/);
    const agent = (await t.db.query<Any>(`select user_id from companion_threads where id = $1`, [thread_id])).rows[0].user_id;
    for (let i = 0; i < COMPANION_AGENT_LIMITS.perHour; i++) await t.db.query(`insert into rate_hits (bucket, key, at) values ('companion_agent', $1, now())`, [agent]);
    const limited = await call({ action: "send", thread_id, text: "hi" }, ctx);
    expect(limited.isError).toBe(true);
    expect(text(limited)).toMatch(/limit for now/);
    // Reading isn't limited.
    expect((await call({ action: "read", thread_id }, ctx)).isError).toBeUndefined();
  });

  it("counts what it's asked to remember as a message, and past the limit asks a model only about an age plainly said", async () => {
    let asked = 0;
    const says: Model = { complete: async (messages) => (asked++, JSON.stringify({ under_18: JSON.stringify(messages.at(-1)?.content).includes("I'm 15") })) };
    setAgeReadersForTests({ quick: says, careful: says });
    const ctx = await connect({ admin: true });
    const { thread_id } = (await call({ action: "open", character_id: CAST.id }, ctx)).structuredContent;
    const agent = (await t.db.query<Any>(`select user_id from companion_threads where id = $1`, [thread_id])).rows[0].user_id;
    const counted = async () => (await t.db.query<Any>(`select count(*)::int as n from rate_hits where bucket = 'companion_agent' and key = $1`, [agent])).rows[0].n;
    const crisis = () => calls.filter((c) => c.kind === "crisis").length;
    const before = await counted();
    const line = "We ordered 12 croissants and I'm hopeless at folding them.";
    await call({ action: "remember", thread_id, text: line }, ctx);
    // Asked about the age twice: whether they say it of themselves, and whose it is in a note.
    expect([await counted(), asked, crisis()]).toEqual([before + 1, 2, 1]);

    for (let i = 0; i < COMPANION_AGENT_LIMITS.perHour; i++) await t.db.query(`insert into rate_hits (bucket, key, at) values ('companion_agent', $1, now())`, [agent]);
    const limited = await call({ action: "remember", thread_id, text: "We ordered 12 croissants." }, ctx);
    expect([limited.isError, limited.structuredContent?.code]).toEqual([true, "rate_limited"]);
    expect([asked, crisis()]).toEqual([2, 1]);
    expect(JSON.stringify((await call({ action: "memory", thread_id }, ctx)).structuredContent.facts)).not.toContain("croissants");

    // A maybe is a crisis with nobody asked. An age said plainly is still read with care: it closes every chat they have.
    expect(JSON.stringify(await call({ action: "remember", thread_id, text: line }, ctx))).toContain("988");
    await call({ action: "carry_on", thread_id }, ctx);
    expect((await call({ action: "remember", thread_id, text: "I'm 15" }, ctx)).structuredContent?.code).toBe("adults_only");
    expect([asked, crisis()]).toEqual([3, 1]);
  });

  // The walkable town (docs/PRDs/walkable-heartsease.md, 2.73.0): two actions on this tool, so the tool list doesn't grow.
  it("shows an agent who is out in town, and walks it up to one of them where they stand", async () => {
    clearSharedCache({ hard: true });
    const ctx = await connect({ admin: true });
    const town = (await call({ action: "town" }, ctx)).structuredContent;
    expect(town.town).toBe("Heartsease-on-Sea");
    expect(town.streets).toHaveLength(6);
    expect(JSON.stringify(town)).not.toMatch(/"ending"|disaster/);
    const one = (await call({ action: "town", street: "Neon Mile" }, ctx)).structuredContent;
    expect(one.streets.map((s: Any) => s.street)).toEqual(["Neon Mile"]);
    expect(one.streets[0].url).toMatch(/\/town\/neon-mile$/);
    expect(text(await call({ action: "town", street: "Narnia" }, ctx))).toMatch(/street is one of/);
    // Looking spends nothing and opens nothing.
    expect(calls).toEqual([]);
    expect((await t.db.query(`select 1 from companion_threads`)).rows).toHaveLength(0);

    const someone = town.streets.flatMap((s: Any) => s.people).find((p: Any) => p.talk !== false && String(p.character_id).startsWith("house-"));
    expect(someone).toBeTruthy();
    const met = (await call({ action: "walk_up", character_id: someone.character_id }, ctx)).structuredContent;
    expect(met.met_at).toBeTruthy();
    expect(met.street).toBeTruthy();
    expect(met.resumed).toBe(false);
    expect(met.notice).toMatch(/is an AI character, not a real person\.$/);
    // Their hello is written, not a model's: no reply call was made for it.
    expect(calls.filter((c) => c.kind === "reply")).toEqual([]);
    expect(met.reply.length).toBeGreaterThan(0);
    const row = (await t.db.query<Any>(`select met_venue, met_phase from companion_threads where id = $1`, [met.thread_id])).rows[0];
    expect(row.met_venue).toBeTruthy();
    expect(row.met_phase).toBe(town.time_of_day);
    // The next thing they hear knows where the two are standing.
    await call({ action: "send", thread_id: met.thread_id, text: "Fancy seeing you here" }, ctx);
    expect(calls.filter((c) => c.kind === "reply").at(-1)!.messages[0].content).toContain("walked up to you");
    // Walking up again finds the same thread.
    const again = (await call({ action: "walk_up", character_id: someone.character_id }, ctx)).structuredContent;
    expect(again).toMatchObject({ thread_id: met.thread_id, resumed: true });
  });

  it("won't walk up to someone who isn't out, to a closed town, or for a person who hasn't said they're 18+", async () => {
    clearSharedCache({ hard: true });
    const ctx = await connect({ admin: true });
    const nobody = await call({ action: "walk_up", character_id: "house-nobody" }, ctx);
    expect(nobody.isError).toBe(true);
    expect(text(nobody)).toMatch(/aren't out in town/);
    const town = (await call({ action: "town" }, ctx)).structuredContent;
    const someone = town.streets.flatMap((s: Any) => s.people).find((p: Any) => p.talk !== false && String(p.character_id).startsWith("house-"));
    const ungated = await call({ action: "walk_up", character_id: someone.character_id, adult: undefined }, ctx);
    expect(ungated.isError).toBe(true);
    expect(text(ungated)).toMatch(/18/);
    vi.stubEnv("TOWN", "0");
    expect(text(await call({ action: "town" }, ctx))).toMatch(/town is closed/);
    expect((await call({ action: "walk_up", character_id: someone.character_id }, ctx)).isError).toBe(true);
  });
});
