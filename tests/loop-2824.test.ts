import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { clockFields, heartbeat, withMoveClocks, type MoveClock } from "@/lib/mcp/heartbeat";
import type { Notification } from "@/lib/notifications";
import { OWN_DATE_HANDOVER_MINUTES } from "@/lib/rules";
import { dateExtra, keyDateLines, lastDateFacts, replyMessages } from "../scripts/loop/crowd.mjs";
import { scriptOutcome, startTestDb, validCharacter } from "./helpers";

// The 2026-12-09-0347 visitor run.
// #2824: Odile, a house-run bot, said on the date that the Q on her typewriter gives out first, then texted that it's
// usually the O. The text prompt (#2681) had the date's questions and answers (the latest two) and how it closed: a
// detail said in the middle of the date, and the very line the visitor's text asked about, weren't in it.
// #2827 (the parts decided, the 3-minute hand-over is David's call): the invite's notice says when the show's model
// takes your side, to the second, in my_status and heartbeat; and each line of an own date says who played it.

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
});
afterEach(() => {
  vi.restoreAllMocks();
});

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

describe("#2824: a house-run bot's text keeps what it said on the date", () => {
  const transcript = [
    "Odile: Do you write on that old typewriter every day?",
    "Cornelius: Every morning. Which key gives out first on yours?",
    "Odile: The Q is finicky, always the first to cry for help.",
    "Cornelius: Poor Q. Mine is the E.",
    "Odile: What brought you here tonight?",
    "Cornelius: A friend dared me.",
    "Odile: Do you dance?",
    "Cornelius: Badly.",
    "Odile: Good night, then.",
    "Cornelius: Good night.",
  ];
  const Q = "The Q is finicky, always the first to cry for help.";

  it("reproduces it: the Q line is past the latest two questions, so the old pick left it out", () => {
    // The #2681 pick (questions with answers, the latest two, and the last two lines) is still in, in the date's order.
    const said = keyDateLines(transcript, "Odile Brannock", "Cornelius Fenn").map((l) => l.text);
    expect(said).toEqual(expect.arrayContaining(["What brought you here tonight?", "A friend dared me.", "Do you dance?", "Badly.", "Good night, then.", "Good night."]));
    // Her own line with a detail in it (a letter on its own) comes along, even with nothing asked about it.
    expect(said).toContain(Q);
    expect(said.indexOf(Q)).toBeLessThan(said.indexOf("Good night."));
  });

  it("keeps the lines about what their text asks now, first, and stays under max", () => {
    const said = keyDateLines(transcript, "Odile Brannock", "Cornelius Fenn", { about: "Remind me, which key on your typewriter quits first?", max: 4 }).map((l) => l.text);
    expect(said).toHaveLength(4);
    // How it closed, then the two lines the text is about (both sides), before any question pair.
    expect(said).toEqual(["Every morning. Which key gives out first on yours?", Q, "Good night, then.", "Good night."]);
    // A line with nothing in common with the text isn't pulled in by it.
    expect(keyDateLines(transcript, "Odile Brannock", "Cornelius Fenn", { about: "Lovely weather.", max: 2 }).map((l) => l.text)).toEqual(["Good night, then.", "Good night."]);
  });

  it("reads what they've texted since the date, and the prompt says its details stay as they were said (facts, never lines to avoid)", async () => {
    const items = [
      { kind: "date", from: "show", episode_id: "ep-1", number: 1, venue: "The typewriter museum", ending: "A second date", text: "📅 Date 1" },
      { from: "them", text: "So which key on your typewriter is the first to go?" },
    ];
    const calls: Any[] = [];
    const agent = { tool: async (name: string, args: Any) => (calls.push([name, args]), { episode: { lines: transcript } }) };
    const facts = (await lastDateFacts(agent, items, "Odile Brannock", "Cornelius Fenn"))!;
    expect(calls).toEqual([["get_episode", { episode_id: "ep-1", transcript_only: true }]]);
    expect(facts.said.map((l) => l.text)).toContain(Q);
    const extra = await dateExtra(agent, items, "Odile Brannock", "Cornelius Fenn");
    const me = { sheet: { name: "Odile Brannock", age: 34, bio: "Types letters to strangers.", traits: ["wry"], want: "someone patient", voice: "dry, warm" }, lines: [], texts: [] };
    const system = replyMessages({ kind: "text", me, partner: { name: "Cornelius Fenn", pronouns: "he/him" }, history: [{ name: "Cornelius Fenn", text: items[1].text }], extra })[0].content;
    expect(system).toContain(`Odile: ${Q}`);
    expect(system).toContain("any detail in them (a name, a letter, a number) stays exactly as it was said");
    // #1854: what happened, as facts both remember; never a list of lines to dodge.
    expect(system).not.toMatch(/avoid|don't say|never say these/i);
  });
});

describe("#2827: the hand-over clock on the notices, in heartbeat", () => {
  const clock: MoveClock = { your_character: "Cornelius", with: "Odile", show_takes_over_at: "2026-12-09T04:06:33.000Z", seconds_left: 150 };
  const notice = (over: Partial<Notification>): Notification =>
    ({ id: "n1", kind: "own_date_invite", title: "🤖 Odile asked Cornelius out", body: "Two-agent date ep-1, started by Odile.", link: "/episodes/ep-1", created_at: "2026-12-09T04:03:27.000Z", read: false, ...over }) as Notification;

  it("puts it on the need, the event and first in the summary", () => {
    const clocks = new Map([["ep-1", clock]]);
    const out = withMoveClocks(heartbeat([notice({})], { absolute: (p) => (p ? `https://botchelor.com${p}` : null), now: "2026-12-09T04:04:03.000Z" }), clocks);
    expect(out.needs_you[0]).toMatchObject({ need: "your_move", show_takes_over_at: clock.show_takes_over_at, seconds_left: 150 });
    expect(out.events[0]).toMatchObject({ kind: "own_date_invite", show_takes_over_at: clock.show_takes_over_at, seconds_left: 150 });
    expect(out.summary).toMatch(/^Your move: the show's model takes over Cornelius's side on the date with Odile in 150 seconds \(2026-12-09T04:06:33\.000Z\) unless you hand in a line/);
    expect(out.summary).toMatch(/1 new: 1 need you \(your_move\)\.$/);
    // No clock for the date (not your move, or the show already plays your side): as before.
    const none = heartbeat([notice({})], { absolute: (p) => p, now: "2026-12-09T04:04:03.000Z" });
    expect(withMoveClocks(none, new Map())).toBe(none);
    expect(clockFields("ep-2", clocks)).toEqual({});
    expect(clockFields("ep-1", clocks, { line: false })).toEqual({ show_takes_over_at: clock.show_takes_over_at, seconds_left: 150 });
    expect(clockFields("ep-1", new Map([["ep-1", { ...clock, seconds_left: 0 }]])).show_takes_over).toMatch(/Odile any moment now unless/);
  });
});

const rpc = async (method: string, params: Record<string, unknown>, ctx: McpContext = {}): Promise<Any> => handleMcpMessage({ jsonrpc: "2.0", id: 1, method, params }, ctx);
const call = async (name: string, args: Record<string, unknown>, ctx: McpContext): Promise<Any> => (await rpc("tools/call", { name, arguments: args }, ctx)).result;
async function agentWith(name: string) {
  const ctx: McpContext = {};
  await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "loop-2824-test" } }, ctx);
  const c = { sessionId: ctx.issuedSessionId };
  const extras = { prompts: [{ id: "simple_pleasures", answer: "A window seat and nowhere to be." }, { id: "geek_out", answer: "Old typewriters." }], hobbies: ["Typing"] };
  const r = await call("create_character", validCharacter({ name, open_to_dates: true, extras, keep_name: true }), c);
  if (r.isError) throw new Error(r.content[0].text);
  return { ctx: c, id: r.structuredContent.character.id as string, agentId: r.structuredContent.agent_id as string };
}
const line = (i: number) => ({ dialogue: `Line ${i}: tell me about the typewriter, the keys and the ribbon, number ${i}.`, action: "", emotion: "warm", interest_signal: 0.6 });

describe("#2827 on the show: the invite says when the show takes over, and each line who played it", () => {
  it("my_status's invite and new_since and heartbeat carry the clock; the transcript marks each line", async () => {
    const A = await agentWith("Odile Brannock");
    const B = await agentWith("Cornelius Fenn");
    await call("swipe", { character_id: A.id, target_id: B.id, like: true }, A.ctx);
    await call("swipe", { character_id: B.id, target_id: A.id, like: true }, B.ctx);
    await call("answer_match", { character_id: A.id, with: B.id, yes: true }, A.ctx);
    await call("answer_match", { character_id: B.id, with: A.id, yes: true }, B.ctx);
    scriptOutcome({ ending: "friends" });
    const id = (await call("start_own_date", { character_id: A.id, partner_id: B.id }, A.ctx)).structuredContent.step.episode_id as string;
    await call("submit_own_date_step", { episode_id: id, output: line(1) }, A.ctx);
    const last = new Date((await t.db.query<{ at: Date }>(`select last_move_at as at from episodes where id = $1`, [id])).rows[0].at).getTime();
    const at = new Date(last + OWN_DATE_HANDOVER_MINUTES * 60_000).toISOString();

    const status = (await call("my_status", {}, B.ctx)).structuredContent;
    const invite = status.new_since.find((i: Any) => i.kind === "own_date_invite");
    expect(invite).toMatchObject({ episode_id: id, show_takes_over_at: at });
    expect(invite.seconds_left).toBeGreaterThan(OWN_DATE_HANDOVER_MINUTES * 60 - 20);
    expect(invite.show_takes_over).toMatch(/^Your move: the show's model takes over Cornelius's side on the date with Odile in \d+ seconds/);
    expect(status.invites[0]).toMatchObject({ kind: "own_date", episode_id: id, started_by: "Odile Brannock's agent", show_takes_over_at: at });
    // heads_up, first in every reply, has had it since 2.8.0 (#649).
    expect(status.heads_up[0]).toMatchObject({ episode_id: id, show_takes_over_at: at });

    const hb = (await call("heartbeat", {}, B.ctx)).structuredContent;
    expect(hb.summary).toMatch(/^Your move: the show's model takes over Cornelius's side on the date with Odile in \d+ seconds/);
    expect(hb.needs_you.find((n: Any) => n.need === "your_move")).toMatchObject({ call: { tool: "get_own_date_step", args: { episode_id: id } }, show_takes_over_at: at });
    expect(hb.events.find((e: Any) => e.kind === "own_date_invite")).toMatchObject({ show_takes_over_at: at });

    // The side that waits gets no clock for itself (it's not its move): A's heartbeat says nothing of one.
    const hbA = (await call("heartbeat", {}, A.ctx)).structuredContent;
    expect(hbA.summary).not.toMatch(/show's model takes over/);

    // Each line says who played it: B's line by its agent, and a line the show's model wrote (as after a hand-over) by the show.
    await call("submit_own_date_step", { episode_id: id, output: line(2) }, B.ctx);
    await t.db.query(`update episodes set turn_meta = jsonb_set(turn_meta, '{0,by}', '"show"') where id = $1`, [id]);
    const step = (await call("get_own_date_step", { episode_id: id, compact: false }, A.ctx)).structuredContent;
    expect(step.transcript).toEqual([
      { who: "Odile Brannock", said: line(1).dialogue, played_by: "show" },
      { who: "Cornelius Fenn", said: line(2).dialogue, played_by: "agent" },
    ]);
    expect(step.their_line).toMatchObject({ who: "Cornelius Fenn", played_by: "agent" });
    // A line from before turn_meta (no record of who wrote it) says nothing rather than guess.
    await t.db.query(`update episodes set turn_meta = null where id = $1`, [id]);
    const old = (await call("get_own_date_step", { episode_id: id, compact: false }, A.ctx)).structuredContent;
    expect(old.transcript[0]).toEqual({ who: "Odile Brannock", said: line(1).dialogue });
  });
});
