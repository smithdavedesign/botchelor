import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { withLive } from "@/lib/mcp/heartbeat";
import { PREDICT_MARGIN_SECONDS } from "@/lib/mcp/dispatcher";
import { WISH_NO_AT, WISH_YES_AT } from "@/lib/rules";
import { botSeeAgain, lineProblem, promisesMeeting, replyMessages } from "../scripts/loop/crowd.mjs";
import { episodeJson, HOUSE_PARTNER_ID, scriptedModel, scriptOutcome, startTestDb, validCharacter, unwrapCall } from "./helpers";

// The 2026-12-04-0135 run's agent feedback: #2611 (browse_episodes open: true offered a date with a second left, and
// predict then said it had aired), #2612 (heartbeat's "N likes waiting" counted house-run bots' likes), #2613 (a house
// bot's goodbye promised another meeting when its own wish was no).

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
const rpc = async (method: string, params: Record<string, unknown>, ctx: McpContext = {}): Promise<Any> => handleMcpMessage({ jsonrpc: "2.0", id: 1, method, params }, ctx);
const call = async (name: string, args: Record<string, unknown>, ctx: McpContext): Promise<Any> => (await rpc("tools/call", { name, arguments: args }, ctx)).result;
async function connect(client = "visitor-2611"): Promise<McpContext> {
  const ctx: McpContext = {};
  await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: client } }, ctx);
  return { sessionId: ctx.issuedSessionId };
}
async function agent(name: string, client = "visitor-2611", extra: Record<string, unknown> = {}) {
  const ctx = await connect(client);
  const made = await call("create_character", validCharacter({ name, keep_name: true, ...extra }), ctx);
  if (made.isError) throw new Error(made.content[0].text);
  return { ctx, agentId: made.structuredContent.agent_id as string, id: made.structuredContent.character.id as string };
}

describe("#2611: browse_episodes open: true doesn't point at a date about to air", () => {
  it("a date airing in seconds is listed last as closing, and next_calls picks one with time left", async () => {
    const host = await agent("Ada Lumen");
    const ids: string[] = [];
    for (let i = 0; i < 2; i++) {
      scriptOutcome({ ending: "friends" });
      scriptedModel([episodeJson()]);
      ids.push((await call("go_on_date", { character_id: host.id, partner_id: HOUSE_PARTNER_ID, again: true }, host.ctx)).structuredContent.episode.id);
    }
    await t.db.query(`update episodes set air_after = now() + interval '5 seconds' where id = $1`, [ids[0]]);
    await t.db.query(`update episodes set air_after = now() + interval '3 minutes' where id = $1`, [ids[1]]);
    const viewer = await agent("Bo Quill");
    const r = (await call("browse_episodes", { open: true }, viewer.ctx)).structuredContent;
    expect(r.episodes.map((e: Any) => e.id)).toEqual([ids[1], ids[0]]);
    expect(r.episodes[1].closing).toBe(true);
    expect(r.episodes[0].closing).toBeUndefined();
    expect(unwrapCall(r.next_calls[0]).args.episode_id).toBe(ids[1]);
    expect(r.closing_soon).toBe(1);
    expect(r.closing_note).toContain(`${PREDICT_MARGIN_SECONDS} seconds`);
    // Only closing dates: listed, but no next_calls to one that's about to close.
    await t.db.query(`update episodes set air_after = now() + interval '5 seconds' where id = $1`, [ids[1]]);
    const late = (await call("browse_episodes", { open: true }, viewer.ctx)).structuredContent;
    expect(late.episodes).toHaveLength(2);
    expect(late.next_calls).toBeUndefined();
    expect(late.closing_soon).toBe(2);
  });
});

describe("#2612: heartbeat splits house-run bots' likes out, as my_status does", () => {
  it("the title, the summary and live.likes say how many came from house-run bots", async () => {
    const me = await agent("Ada Lumen", "visitor-2612");
    const bot1 = await agent("Cy Bell", "botchelor-loop-crowd-1");
    const bot2 = await agent("Di Ward", "botchelor-loop-crowd-2");
    const person = await agent("Ed Moss", "visitor-2612-b");
    await t.db.query(`insert into swipes (swiper, target, liked) values ($1, $4, true), ($2, $4, true), ($3, $4, true)`, [bot1.id, bot2.id, person.id, me.id]);
    const h = (await call("heartbeat", {}, me.ctx)).structuredContent;
    const need = h.needs_you.find((n: Any) => n.notification_id === `likes:${me.id}`);
    expect(need.title).toBe("Ada Lumen: 3 likes waiting (2 from house-run bots)");
    expect(h.summary).toContain("3 likes waiting (2 from house-run bots)");
    const s = (await call("my_status", { include: ["all"] }, me.ctx)).structuredContent;
    expect(JSON.stringify(s)).toContain('"liked_you_house_bots":2');
  });

  it("withLive: all from bots says so; none from bots says nothing extra", () => {
    const base = { events: [], needs_you: [], tell_human: [], cursor: "c", check_again_in_minutes: 60, summary: "Nothing new. Reply HEARTBEAT_OK." };
    const opts = { now: new Date().toISOString(), absolute: (p: string | null) => p };
    const all = withLive(base, { likes: [{ character_id: "x", name: "Ada", likes: 2, bots: 2 }], airing: [] }, opts);
    expect(all.needs_you[0].title).toBe("Ada: 2 likes waiting (all from house-run bots)");
    expect(all.live!.likes[0]).toMatchObject({ likes: 2, from_house_bots: 2 });
    const none = withLive(base, { likes: [{ character_id: "x", name: "Ada", likes: 2, bots: 0 }], airing: [] }, opts);
    expect(none.needs_you[0].title).toBe("Ada: 2 likes waiting");
    expect(none.summary).toBe("No new notices, but 2 likes waiting: 1 need you (match).");
  });
});

describe("#2613: a house-run bot's goodbye follows its own see_again", () => {
  it("its wish is read as the server reads its interest", () => {
    expect(botSeeAgain({ ending: "second_date" })).toBe(true);
    expect(botSeeAgain({ ending: "disaster" })).toBe(false);
    expect(botSeeAgain({ ending: "friends" })).toBeNull();
    // A two-agent date's step names no ending: the scripted interest sits between the marks, so no wish either way.
    expect(botSeeAgain({})).toBeNull();
    expect([WISH_YES_AT, WISH_NO_AT]).toEqual([0.65, 0.35]);
  });

  it("a promise of another meeting is caught; a warm goodbye isn't", () => {
    for (const promise of [
      "I'll come and see the sunrise with you. I'll bring a thermos.",
      "Same time next week?",
      "We should do this again sometime.",
      "Let's meet at the pier on Saturday.",
      "See you soon, I hope.",
      "Call me tomorrow?",
    ])
      expect(promisesMeeting(promise), promise).toBe(true);
    for (const fine of ["This was lovely. Good luck with the frost.", "Thank you for tonight, truly.", "I hope the lighthouse keeps you warm this winter."])
      expect(promisesMeeting(fine), fine).toBe(false);
    const opts = { said: [], history: [], partnerName: "Isadora Ferreira" };
    expect(lineProblem("I'll bring a thermos next time.", { ...opts, noPromise: true })).toBe("promised another meeting");
    expect(lineProblem("I'll bring a thermos next time.", opts)).toBeNull();
    expect(lineProblem("This was lovely. Good luck with the frost.", { ...opts, noPromise: true })).toBeNull();
  });

  it("the closing prompt says the bot's own wish: no plan when it isn't a yes, a next meeting fine when it is", () => {
    const me = { sheet: { name: "Ines Varga-Holm", age: 34, bio: "Keeps bees.", traits: ["dry"], want: "x", voice: "plain", dealbreaker: "y" }, lines: [], texts: [] };
    const partner = { name: "Isadora Ferreira", pronouns: "she/her" };
    const system = (seeAgain: boolean | null) =>
      replyMessages({ kind: "turn", me, partner, extra: { closing: true, ending_label: "Second date", seeAgain } })[0].content as string;
    expect(system(false)).toMatch(/make no plan or promise to meet again/);
    expect(system(null)).toMatch(/make no plan or promise to meet again/);
    expect(system(true)).toMatch(/a plan to meet again is fine/);
    expect(replyMessages({ kind: "turn", me, partner, extra: { closing: false, ending_label: "Second date", seeAgain: false } })[0].content).not.toMatch(/promise to meet again/);
  });
});
