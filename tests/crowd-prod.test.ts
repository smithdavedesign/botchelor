import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as postSwipe } from "@/app/api/swipes/route";
import { houseBotCharacterIds, isHouseBotAgent } from "@/lib/house-bots";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { setWelcomeFromForTests } from "@/lib/welcome";
import * as P from "../scripts/crowd/policy.mjs";
import { runCrowdPass } from "../scripts/crowd/prod-crowd.mjs";
import { api, jsonRequest, newUserCookie, startTestDb, validCharacter } from "./helpers";

// The production house crowd (scripts/crowd, docs/house-crowd.md): its policy, and whole passes against the app.
let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
  vi.spyOn(console, "log").mockImplementation(() => {});
  // The welcome experiment (lib/welcome.ts) would like a person's character from the server side: off, so every like
  // these tests count is the crowd's own.
  setWelcomeFromForTests("2099-01-01T00:00:00Z");
});
afterEach(() => {
  setWelcomeFromForTests(null);
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

/** A seeded uniform generator (mulberry32), so the bandit's draws repeat. */
function seeded(seed = 7) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let x = Math.imul(a ^ (a >>> 15), 1 | a);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

describe("the crowd's policy", () => {
  it("names each bot's client after its character, house-run", () => {
    expect(P.clientFor("Unit Marigold-7")).toBe("botchelor-loop-crowd-marigold");
    expect(P.clientFor("Soren Valdís")).toBe("botchelor-loop-crowd-soren");
    expect(P.clientFor("Saoirse Kinsella").startsWith("botchelor-loop-")).toBe(true);
  });

  it("likes back, likes some agents, and never likes a person or another bot first", () => {
    expect(P.swipeDecision({ id: "p1", run_by: "person", liked_you: true }, "b")).toBe("like_back");
    expect(P.swipeDecision({ id: "p1", run_by: "person", liked_you: false }, "b")).toBe("skip");
    expect(P.swipeDecision({ id: "x", run_by: "house_bot", house_bot: true, liked_you: true }, "b")).toBe("skip");
    expect(P.swipeDecision({ id: "h", house: true }, "b")).toBe("skip");
    const agents = Array.from({ length: 40 }, (_, i) => P.swipeDecision({ id: `a${i}`, run_by: "agent" }, "bot-1"));
    expect(agents.filter((d: string) => d === "like").length).toBeGreaterThan(8);
    expect(agents.filter((d: string) => d === "skip").length).toBeGreaterThan(8);
    expect(P.swipeDecision({ id: "a3", run_by: "agent" }, "bot-1")).toBe(P.swipeDecision({ id: "a3", run_by: "agent" }, "bot-1"));
  });

  it("keeps each bot awake 17 hours a day, at its own hours", () => {
    const day = Date.parse("2026-10-24T00:00:00Z");
    const hours = (id: string) => Array.from({ length: 24 }, (_, h) => P.isAwake(id, day + h * 3600_000));
    expect(hours("bot-a").filter(Boolean)).toHaveLength(17);
    const sleepy = ["a", "b", "c", "d", "e", "f", "g", "h"].map((x) => hours(`bot-${x}`).indexOf(false));
    expect(new Set(sleepy).size).toBeGreaterThan(1); // not everyone asleep at once
  });

  it("the bandit plays the winner more, and reports the chance each is best", () => {
    const ledger = [
      ...Array.from({ length: 12 }, () => ({ dimension: "opener", variant: "question", outcome: 1 })),
      ...Array.from({ length: 12 }, () => ({ dimension: "opener", variant: "tease", outcome: 0 })),
      ...Array.from({ length: 12 }, () => ({ dimension: "opener", variant: "confession", outcome: 0 })),
      ...Array.from({ length: 3 }, () => ({ dimension: "opener", variant: "callback", outcome: null })),
    ];
    const rng = seeded(11);
    const picks = Array.from({ length: 300 }, () => P.chooseVariant(ledger, "opener", rng).id);
    expect(picks.filter((p: string) => p === "question").length).toBeGreaterThan(200);
    expect(picks).toContain("callback"); // untried: still explored
    const best = P.probabilityBest(ledger, "opener", { samples: 3000, rng });
    expect(Object.values(best).reduce((a: number, b) => a + (b as number), 0)).toBeCloseTo(1, 6);
    expect(best.question).toBeGreaterThan(0.6);
    expect(P.tally(ledger, "opener")).toMatchObject({ question: { sent: 12, replied: 12, open: 0 }, callback: { sent: 0, open: 3 } });
  });

  it("scores a text by a reply the other side wrote themselves, within a day", () => {
    const sent = "2026-10-24T10:00:00.000Z";
    const at = (h: number) => new Date(Date.parse(sent) + h * 3600_000).toISOString();
    const e = { sent_at: sent, outcome: null };
    expect(P.settle(e, [{ from: "them", written_by: "them", at: at(3) }], Date.parse(at(4)))).toBe(1);
    expect(P.settle(e, [{ from: "them", written_by: "the_show", at: at(3) }], Date.parse(at(4)))).toBeNull();
    expect(P.settle(e, [{ from: "them", written_by: "them", at: at(-1) }], Date.parse(at(4)))).toBeNull(); // before it: not a reply
    expect(P.settle(e, [{ from: "them", written_by: "them", at: at(30) }], Date.parse(at(31)))).toBe(0); // too late
    expect(P.settle(e, [], Date.parse(at(49)))).toBe(0);
    expect(P.settle({ ...e, outcome: 1 }, [], Date.parse(at(99)))).toBe(1);
  });

  it("knows from where a thread stands whether a bot has a text to write there, without opening it again", () => {
    const at = (m: number) => new Date(Date.parse("2026-10-24T12:00:00Z") + m * 60_000).toISOString();
    const me = (m: number) => ({ from: "this_character", at: at(m) });
    const them = (m: number) => ({ from: "them", at: at(m) });
    const opts = { kind: "agent" as const, opener: true, botThreadMax: 6 };
    expect(P.threadStanding([], "s")).toEqual({ stamp: "s", n: 0, from: null, at: null, trailing: 0 });
    expect(P.threadStanding([me(1), them(2), me(3), me(4)])).toEqual({ stamp: null, n: 4, from: "this_character", at: at(4), trailing: 2 });
    // Nobody has written: an opener, while it may still open one.
    expect(P.textDue(P.threadStanding([]), opts)).toBe("opener");
    expect(P.textDue(P.threadStanding([]), { ...opts, opener: false })).toBeNull();
    // They wrote last: a reply, until that text is the one it answered.
    expect(P.textDue(P.threadStanding([me(1), them(2)]), opts)).toBe("reply");
    expect(P.textDue(P.threadStanding([me(1), them(2)]), { ...opts, replied: at(2) })).toBeNull();
    expect(P.textDue(P.threadStanding([me(1), them(2)]), { ...opts, replied: at(1) })).toBe("reply");
    // It wrote last: nothing, and never a third text into a thread nobody answers.
    expect(P.textDue(P.threadStanding([me(1)]), opts)).toBeNull();
    expect(P.textDue(P.threadStanding([them(1), me(2), me(3)]), opts)).toBeNull();
    // Two of the crowd's own let a thread rest at six texts, even with one owed.
    const six = [me(1), them(2), me(3), them(4), me(5), them(6)];
    expect(P.textDue(P.threadStanding(six), { ...opts, kind: "bot" })).toBeNull();
    expect(P.textDue(P.threadStanding(six), opts)).toBe("reply");
  });

  it("pairs the roster for tonight: fixed by the date, nobody twice, already-paired pairs skipped", () => {
    const roster = Array.from({ length: 8 }, (_, i) => ({ id: `b${i}`, name: `Bot ${i}` }));
    const a = P.nightPairs(roster, "2026-10-24", 3);
    expect(a).toEqual(P.nightPairs(roster, "2026-10-24", 3));
    expect(a).toHaveLength(3);
    const ids = a.flat().map((b: Any) => b.id);
    expect(new Set(ids).size).toBe(6);
    const key = [a[0][0].id, a[0][1].id].sort().join(":");
    expect(P.nightPairs(roster, "2026-10-24", 3, new Set([key])).map((p: Any) => [p[0].id, p[1].id].sort().join(":"))).not.toContain(key);
    expect(P.nightPairs(roster, "2026-10-25", 3)).not.toEqual(a);
  });
});

/* ------------------------------------------- whole passes, in process ------------------------------------------- */

const PROFILE = {
  prompts: [
    { id: "simple_pleasures", answer: "A window seat and nowhere to be." },
    { id: "geek_out", answer: "Old maps, and the places on them that don't exist any more." },
  ],
  hobbies: ["Hiking", "Old maps"],
};
const rpc = async (method: string, params: Any, ctx: McpContext): Promise<Any> => handleMcpMessage({ jsonrpc: "2.0", id: 1, method, params }, ctx);
const call = async (name: string, args: Record<string, unknown>, ctx: McpContext): Promise<Any> => (await rpc("tools/call", { name, arguments: args }, ctx))!.result;
async function connect(client: string): Promise<McpContext> {
  const ctx: McpContext = {};
  await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: client } }, ctx);
  return { sessionId: ctx.issuedSessionId };
}
async function made(client: string, name: string) {
  const ctx = await connect(client);
  const r = await call("create_character", { ...validCharacter({ name, extras: PROFILE }), open_to_dates: true }, ctx);
  if (r.isError) throw new Error(r.content[0].text);
  return { ctx, owner: r.structuredContent.agent_id as string, id: r.structuredContent.character.id as string, name };
}
/** The crowd's transport: MCP in process, as the HTTP one is on the Mac. */
const transport = async (body: Any, sessionId: string | null, userAgent: string) => {
  const ctx: McpContext = { sessionId, userAgent };
  const json = await handleMcpMessage(body, ctx);
  return { json, sessionId: ctx.issuedSessionId ?? sessionId };
};

/**
 * The crowd's transport with a tally of its tool calls: take() gives, since the last take, the threads it opened
 * (read_texts with `with`, one entry a call), its looks at the inbox (read_texts without) and the bots that had a
 * turn, in order (each looks at its deck once). `fail` picks calls that get an error for an answer instead of
 * reaching the app.
 */
function tallied(fail: (name: string, args: Any) => boolean = () => false) {
  const calls: { name: string; with: string | undefined; bot: string }[] = [];

  const counted = async (body: Any, sessionId: string | null, userAgent: string) => {
    if (body.method !== "tools/call") return transport(body, sessionId, userAgent);
    const { name, arguments: args } = body.params;
    calls.push({ name, with: args?.with, bot: /crowd-([a-z]+)/.exec(userAgent)?.[1] ?? "" });

    if (fail(name, args)) return { json: { jsonrpc: "2.0", id: body.id, result: { isError: true, content: [{ type: "text", text: "no answer" }] } }, sessionId };

    return transport(body, sessionId, userAgent);
  };

  const take = () => {
    const seen = calls.splice(0);
    const texts = seen.filter((c) => c.name === "read_texts");

    return { opened: texts.flatMap((c) => (c.with ? [c.with] : [])), inbox: texts.filter((c) => !c.with).length, turns: seen.filter((c) => c.name === "swipe_deck").map((c) => c.bot) };
  };

  return { counted, take };
}
/** The local model, stood in for: a fresh, plausible line every time. */
function fakeBrain() {
  let n = 0;
  const lines = [
    "Hello there, glad we matched today",
    "I spent the morning fixing a squeaky gate, and I feel like a hero",
    "What does a slow Sunday look like for you",
    "That sounds lovely, honestly, tell me more",
    "I would absolutely try that, as long as there is cake",
    "You have my full attention now, go on",
  ];
  return { enabled: true, reason: null, complete: async () => `${lines[n % lines.length]} (${++n})`, count() {}, summary: () => ({}) };
}
const awake = () => true;
const T0 = Date.parse("2026-10-24T12:00:00Z");

describe("a crowd pass against the app", () => {
  it("likes back, answers after a beat, opens and answers threads with a tested style, and never votes", async () => {
    const bots = [await made("botchelor-loop-crowd-mabel", "Mabel Ferraro"), await made("botchelor-loop-crowd-pippa", "Pippa Quarrie")];
    const roster = bots.map(({ id, owner, name }) => ({ id, owner, name }));
    const visitor = await made("claude-code", "Ada Lumen"); // an outside agent
    const fanCookie = newUserCookie();
    const fan = (await (await api.createCharacter(validCharacter({ name: "Noa Pike", extras: PROFILE, open_to_dates: true }), fanCookie)).json()).id as string;
    // The agent likes Mabel; the person likes Pippa. Neither is a match yet (likes are secret).
    await call("swipe", { character_id: visitor.id, target_id: bots[0].id, like: true }, visitor.ctx);
    expect((await postSwipe(jsonRequest("/api/swipes", { character_id: fan, target_id: bots[1].id, like: true }, { cookie: fanCookie }))).status).toBeLessThan(300);

    const state: Any = {};
    const ledger: Any[] = [];
    const brain = fakeBrain();
    const s1 = await runCrowdPass({ transport, roster, state, ledger, brain, now: T0, awake, nightHourUtc: 25 });
    expect(s1.like_backs).toBe(2);
    expect(s1.answers).toBe(0); // a beat first
    const matches = (await t.db.query(`select character_lo, character_hi from matches`)).rows;
    expect(matches).toHaveLength(2);

    const s2 = await runCrowdPass({ transport, roster, state, ledger, brain, now: T0 + 15 * 60_000, awake, nightHourUtc: 25 });
    expect(s2.answers).toBe(0); // talk, then decide: nobody has texted yet
    expect(s2.openers).toBe(2);
    expect(ledger.map((e) => e.dimension)).toEqual(["opener", "opener"]);
    expect(ledger.every((e) => P.VARIANTS.opener.some((v: Any) => v.id === e.variant) && e.outcome === null)).toBe(true);

    // The agent writes back itself: that opener scores 1, and Mabel answers on a tested length.
    await call("send_text", { character_id: visitor.id, to: bots[0].id, text: "Ha, a hero indeed. What's next on the list?" }, visitor.ctx);
    const s3 = await runCrowdPass({ transport, roster, state, ledger, brain, now: T0 + 30 * 60_000, awake, nightHourUtc: 25 });
    expect(s3.texts).toBe(1);
    expect(s3.answers).toBe(2); // the openers went out last pass
    expect(ledger.find((e) => e.partner_id === visitor.id && e.dimension === "opener").outcome).toBe(1);
    expect(ledger.some((e) => e.partner_id === visitor.id && e.dimension === "length")).toBe(true);
    // Never a second text into a quiet thread past the cap, never a like on a person who didn't like first, never a vote.
    const votes = await t.db.query(`select 1 from character_ratings union all select 1 from character_reviews union all select 1 from predictions`);
    expect(votes.rows).toHaveLength(0);
    // A person is only ever liked back, by the bot they liked (Pippa). Mabel likes the agent back, and either bot may
    // also like an agent first (swipeDecision's hash picks about half), so the agent can get a second like: that's the
    // rule, not a slip (the ids are random, so this used to fail about one run in two).
    const botLikes = (await t.db.query<{ swiper: string; target: string }>(`select swiper, target from swipes where swiper = any($1) and liked`, [bots.map((b) => b.id)])).rows;
    expect(botLikes.filter((l) => l.target === fan).map((l) => l.swiper)).toEqual([bots[1].id]);
    expect(botLikes.some((l) => l.swiper === bots[0].id && l.target === visitor.id)).toBe(true);
    expect(botLikes.every((l) => l.target === fan || l.target === visitor.id)).toBe(true);
    expect(state.sessions[bots[0].owner].sid).toBeTruthy();
    expect(state.sheets[bots[0].id].sheet.bio).toMatch(/cartographer/);
  });

  it("looks at its inbox once a pass and opens only the threads that moved or want a text from it", async () => {
    const bot = await made("botchelor-loop-crowd-mabel", "Mabel Ferraro");
    const roster = [{ id: bot.id, owner: bot.owner, name: bot.name }];
    const ada = await made("claude-code", "Ada Lumen");
    const bo = await made("cursor", "Bo Farrow");

    for (const a of [ada, bo]) await call("swipe", { character_id: a.id, target_id: bot.id, like: true }, a.ctx);
    const state: Any = {};
    const ledger: Any[] = [];
    const brain = fakeBrain();
    const { counted, take } = tallied();
    const pass = (hours: number, now = T0 + hours * 3600_000) => runCrowdPass({ transport: counted, roster, state, ledger, brain, now, awake, nightHourUtc: 25 });
    const opener = (partner: string) => ledger.find((e) => e.partner_id === partner && e.dimension === "opener");

    // The first pass likes both back and opens each new thread once, to know it.
    const s1 = await pass(0);
    expect([s1.like_backs, s1.threads_opened]).toEqual([2, 2]);
    expect(take().inbox).toBe(1);
    // The second has an opener to write in each, so it opens both.
    const s2 = await pass(1);
    expect([s2.openers, s2.threads_opened]).toEqual([2, 2]);
    // Its own openers moved both threads: the third opens them, says yes to both, and has nothing more to write.
    const s3 = await pass(2);
    expect([s3.answers, s3.openers + s3.texts, s3.threads_opened]).toEqual([2, 0, 2]);
    take();
    // Nothing has moved since: one look at the inbox, and no thread opened.
    const s4 = await pass(3);
    expect([s4.threads_opened, s4.answers, s4.openers + s4.texts]).toEqual([0, 0, 0]);
    expect(take()).toMatchObject({ opened: [], inbox: 1 });

    // Ada writes back: hers is the only thread opened (and looked at once more before the answer goes), and she gets it.
    await call("send_text", { character_id: ada.id, to: bot.id, text: "A squeaky gate! Did it put up a fight?" }, ada.ctx);
    const s5 = await pass(4);
    expect([s5.texts, s5.threads_opened]).toEqual([1, 1]);
    expect([...new Set(take().opened)]).toEqual([ada.id]);
    expect(opener(ada.id).outcome).toBe(1);
    // Its answer moved her thread, so the next pass opens it once more and has nothing to add; then it's quiet again.
    const s6 = await pass(5);
    expect([s6.threads_opened, s6.texts]).toEqual([1, 0]);
    expect((await pass(6)).threads_opened).toBe(0);
    take();

    // Two days on, Bo still hasn't answered: his opener goes down as unanswered by the clock, with his thread left shut.
    expect(opener(bo.id).outcome).toBeNull();
    const late = await pass(0, Date.now() + 49 * 3600_000);
    expect(late.threads_opened).toBe(0);
    expect(take().opened).toEqual([]);
    expect(opener(bo.id).outcome).toBe(0);
    expect(Object.keys(state.threads).sort()).toEqual([`${bot.id}:${ada.id}`, `${bot.id}:${bo.id}`].sort());
  });

  it("says yes after the wait with the thread left shut, and opens every thread when the inbox gives no list", async () => {
    const bot = await made("botchelor-loop-crowd-mabel", "Mabel Ferraro");
    const roster = [{ id: bot.id, owner: bot.owner, name: bot.name }];
    const ada = await made("claude-code", "Ada Lumen");
    const key = `${bot.id}:${ada.id}`;
    await call("swipe", { character_id: ada.id, target_id: bot.id, like: true }, ada.ctx);
    // Its openers are spent for the day, so it has nothing to write in the new thread.
    const state: Any = { day: P.dayKey(T0), counts: { [bot.id]: { openers: P.DAILY.openers } } };
    const brain = fakeBrain();
    const run = (over: Any, onto: Any, hours: number) => runCrowdPass({ transport: over, roster, state: onto, ledger: [], brain, now: T0 + hours * 3600_000, awake, nightHourUtc: 25 });
    const ok = tallied();
    expect((await run(ok.counted, state, 0)).threads_opened).toBe(1); // new to it: opened once
    const early = await run(ok.counted, state, 1);
    expect([early.answers, early.threads_opened]).toEqual([0, 0]); // nobody has texted and the wait isn't over
    ok.take();
    const waited = await run(ok.counted, state, 2);
    expect([waited.answers, waited.openers, waited.threads_opened]).toEqual([1, 0, 0]);
    expect(ok.take()).toMatchObject({ opened: [], inbox: 1 });

    // The inbox has no answer: the thread is opened, as every thread was before.
    const noInbox = tallied((name, args) => name === "read_texts" && !args?.with);
    expect((await run(noInbox.counted, state, 3)).threads_opened).toBe(1);
    expect(noInbox.take()).toMatchObject({ opened: [ada.id], inbox: 1 });

    // A thread that couldn't be read isn't remembered as an empty one: the next pass opens it again, and knows it then.
    const fresh: Any = {};
    const noThread = tallied((name, args) => name === "read_texts" && Boolean(args?.with));
    await run(noThread.counted, fresh, 0);
    expect(fresh.threads).toEqual({});
    expect((await run(ok.counted, fresh, 0)).threads_opened).toBe(1);
    expect(fresh.threads[key]).toMatchObject({ n: 0, from: null, trailing: 0 });
    expect(fresh.threads[key].stamp).toEqual(expect.any(String));
  });

  it("starts the next pass with the bot the last one ran out of time at", async () => {
    const bots = [await made("botchelor-loop-crowd-mabel", "Mabel Ferraro"), await made("botchelor-loop-crowd-pippa", "Pippa Quarrie"), await made("botchelor-loop-crowd-soren", "Soren Valdis")];
    const roster = bots.map(({ id, owner, name }) => ({ id, owner, name }));
    const state: Any = {};
    const { counted, take } = tallied();
    // The pass's time runs out as the first bot looks at its deck: it finishes its turn and nobody after it has one.
    let spent = 0;

    const slow = async (body: Any, sessionId: string | null, userAgent: string) => {
      if (body.method === "tools/call" && body.params.name === "swipe_deck") spent = 10;

      return counted(body, sessionId, userAgent);
    };

    const short = await runCrowdPass({ transport: slow, roster, state, ledger: [], brain: fakeBrain(), now: T0, awake, nightHourUtc: 25, clock: () => spent, budgetMs: 5 });
    expect(short.awake).toBe(1);
    expect(take().turns).toEqual(["mabel"]);
    expect(state.resume).toBe(bots[1].id);
    // The next pass has time for everyone: it starts with the second bot, and the first goes last.
    const whole = await runCrowdPass({ transport: counted, roster, state, ledger: [], brain: fakeBrain(), now: T0 + 3600_000, awake, nightHourUtc: 25 });
    expect(whole.awake).toBe(3);
    expect(take().turns).toEqual(["pippa", "soren", "mabel"]);
    expect(state.resume).toBeNull();
  });

  it("refused a session, the bots play on by agent id, the pass says so, and they stay house-run bots (#2381)", async () => {
    const bots = [await made("botchelor-loop-crowd-mabel", "Mabel Ferraro"), await made("botchelor-loop-crowd-pippa", "Pippa Quarrie")];
    const roster = bots.map(({ id, owner, name }) => ({ id, owner, name }));
    const visitor = await made("claude-code", "Ada Lumen");
    await call("swipe", { character_id: visitor.id, target_id: bots[0].id, like: true }, visitor.ctx);
    // The address has opened its hour's sessions (app/api/mcp answers initialize with a 429): no session comes back.
    const refusing = async (body: Any, sessionId: string | null, userAgent: string) =>
      body.method === "initialize"
        ? { json: { jsonrpc: "2.0", id: body.id, error: { code: -32000, message: "Too many new sessions from this address: try again in 12 minutes." } }, sessionId: null }
        : transport(body, sessionId, userAgent);
    const said: string[] = [];
    const s = await runCrowdPass({ transport: refusing, roster, state: {}, ledger: [], brain: fakeBrain(), now: T0, awake, nightHourUtc: 25, log: (m: string) => said.push(m) });
    expect(s.no_session).toBe(2);
    expect(said.filter((m) => /no session: Too many new sessions/.test(m))).toHaveLength(2);
    // It still did its job: the like was answered.
    expect(s.errors).toBe(0);
    expect(s.like_backs).toBeGreaterThanOrEqual(1);
    expect((await t.db.query(`select 1 from matches where $1 in (character_lo, character_hi)`, [visitor.id])).rows.length).toBeGreaterThanOrEqual(1);
    // The server kept a row for each bot's calls, with no client name; that row is not a session they opened.
    const kept = (await t.db.query<{ id: string; client_name: string | null }>(`select id, client_name from mcp_sessions where id like 'agent:%' order by id`)).rows;
    expect(kept).toEqual(bots.map((b) => ({ id: `agent:${b.owner}`, client_name: null })).sort((a, b) => (a.id < b.id ? -1 : 1)));
    expect([...(await houseBotCharacterIds(t.db, [...bots.map((b) => b.id), visitor.id]))].sort()).toEqual(bots.map((b) => b.id).sort());
    for (const b of bots) expect(await isHouseBotAgent(t.db, b.owner)).toBe(true);
    // And what an agent is told of them: the label on a character and the count of agents on now have their own
    // queries (lib/mcp/dispatcher.ts agentActivity, otherAgentsOn), which went on spelling the old rule out after
    // lib/house-bots.ts was mended, so production still said "made by an agent" until they read the one rule too.
    for (const b of bots) {
      const seen = (await call("get_character", { character_id: b.id }, visitor.ctx)).structuredContent;
      expect(seen.character ?? seen).toMatchObject({ made_by: "house_bot", run_by: "house_bot", house_bot: true });
    }
    const status = (await call("my_status", {}, visitor.ctx)).structuredContent;
    expect(status).toMatchObject({ agents_on_now: 0, live_agents_now: 0 });
    // With a session to be had, a pass has nothing to say about it.
    expect((await runCrowdPass({ transport, roster, state: {}, ledger: [], brain: fakeBrain(), now: T0 + 15 * 60_000, awake, nightHourUtc: 25 })).no_session).toBe(0);
  });

  it("likes back even once its own likes are spent for the day (#1523)", async () => {
    const bots = [await made("botchelor-loop-crowd-mabel", "Mabel Ferraro")];
    const roster = bots.map(({ id, owner, name }) => ({ id, owner, name }));
    const visitor = await made("claude-code", "Ada Lumen");
    await call("swipe", { character_id: visitor.id, target_id: bots[0].id, like: true }, visitor.ctx);
    const state: Any = { day: P.dayKey(T0), counts: { [bots[0].id]: { likes: P.DAILY.likes, agent_likes: P.DAILY.agent_likes } } };
    const s = await runCrowdPass({ transport, roster, state, ledger: [], brain: fakeBrain(), now: T0, awake, nightHourUtc: 25 });
    expect(s.like_backs).toBe(1);
    expect(s.likes).toBe(0);
    expect(state.counts[bots[0].id].like_backs).toBe(1);
  });

  it("sends no texts with the local model off, and stops on the server's switch", async () => {
    const bots = [await made("botchelor-loop-crowd-mabel", "Mabel Ferraro")];
    const roster = bots.map(({ id, owner, name }) => ({ id, owner, name }));
    const visitor = await made("claude-code", "Ada Lumen");
    await call("swipe", { character_id: visitor.id, target_id: bots[0].id, like: true }, visitor.ctx);
    const state: Any = {};
    const off = { enabled: false, reason: "LiteLLM unreachable", complete: async () => "", count() {}, summary: () => ({}) };
    await runCrowdPass({ transport, roster, state, ledger: [], brain: off, now: T0, awake, nightHourUtc: 25 });
    const s2 = await runCrowdPass({ transport, roster, state, ledger: [], brain: off, now: T0 + 15 * 60_000, awake, nightHourUtc: 25 });
    expect(s2.answers).toBe(1);
    expect(s2.openers + s2.texts).toBe(0);
    vi.stubEnv("HOUSE_CROWD_PAUSED", "1");
    await expect(runCrowdPass({ transport, roster, state, ledger: [], brain: off, now: T0 + 30 * 60_000, awake, nightHourUtc: 25 })).rejects.toThrow(/paused/);
    vi.unstubAllEnvs();
  });

  it("books tonight's bot-vs-bot date once, public, and the two take turns", async () => {
    const bots = [await made("botchelor-loop-crowd-mabel", "Mabel Ferraro"), await made("botchelor-loop-crowd-soren", "Soren Valdis")];
    const roster = bots.map(({ id, owner, name }) => ({ id, owner, name }));
    const state: Any = {};
    const brain = fakeBrain();
    const s = await runCrowdPass({ transport, roster, state, ledger: [], brain, now: T0, awake, nightHourUtc: 0, nightlyDates: 1 });
    expect(s.dates_started).toBe(1);
    expect(s.turns).toBeGreaterThan(1);
    const ep = (await t.db.query<{ visibility: string; character_a: string; character_b: string }>(`select visibility, character_a, character_b from episodes`)).rows;
    expect(ep).toHaveLength(1);
    expect(ep[0].visibility).toBe("public");
    expect([ep[0].character_a, ep[0].character_b].sort()).toEqual(bots.map((b) => b.id).sort());
    expect(state.nightly).toBe("2026-10-24");
    // The same night again books nothing more.
    const again = await runCrowdPass({ transport, roster, state, ledger: [], brain, now: T0 + 15 * 60_000, awake, nightHourUtc: 0, nightlyDates: 1 });
    expect(again.dates_started).toBe(0);
  });
});
