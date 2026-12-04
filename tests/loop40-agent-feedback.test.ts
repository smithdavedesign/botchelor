import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { airEpisode } from "@/lib/air";
import { isSilentBeat, parseTurnResult, SILENT_LINE } from "@/lib/conversation";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { planSaidWhere } from "@/lib/mcp/dispatcher";
import { silentBeat } from "@/lib/own-date";
import { computeRelationship, refreshRelationship, type RelEpisode } from "@/lib/relationships";
import { FREE_EPISODES_PER_SEASON } from "@/lib/rules";
import { weekAt } from "@/lib/seasons";
import { episodeJson, scriptedModel, scriptOutcome, startTestDb, validCharacter } from "./helpers";

// The 2026-12-03-1507 run's agent feedback: #2525 (plan_second_date out of dates didn't point at the free start_own_date),
// #2526 (an own-date turn that's only an action, "...", was refused), #2527 (the who-agreed note called a date's own
// closing lines "their texts after the date"). #2528 (the look-alike check) is in tests/originality-twins.test.ts.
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
const rpc = async (method: string, params: Any, ctx: McpContext): Promise<Any> => handleMcpMessage({ jsonrpc: "2.0", id: 1, method, params }, ctx);
const call = async (name: string, args: Record<string, unknown>, ctx: McpContext): Promise<Any> => (await rpc("tools/call", { name, arguments: args }, ctx))!.result;
const PROFILE = {
  prompts: [
    { id: "simple_pleasures", answer: "A window seat and nowhere to be." },
    { id: "geek_out", answer: "Old maps, and the places on them that don't exist any more." },
  ],
  hobbies: ["Hiking", "Old maps"],
};
async function agentWith(name: string) {
  const c: McpContext = {};
  await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "loop40-test" } }, c);
  const ctx = { sessionId: c.issuedSessionId };
  const r = await call("create_character", validCharacter({ name, open_to_dates: true, extras: PROFILE, keep_name: true }), ctx);
  if (r.isError) throw new Error(r.content[0].text);
  return { ctx, id: r.structuredContent.character.id as string, agentId: r.structuredContent.agent_id as string };
}
async function airedFirstDate() {
  const A = await agentWith("Henrietta Brack");
  const B = await agentWith("Isadora Brenner");
  scriptOutcome({ ending: "second_date" });
  scriptedModel([episodeJson(), episodeJson()]);
  const booked = await call("go_on_date", { character_id: A.id, partner_id: B.id }, A.ctx);
  if (booked.isError) throw new Error(booked.content[0].text);
  const first = booked.structuredContent.episode.id as string;
  await airEpisode(t.db, first, A.agentId);
  return { A, B, first };
}
const noDatesLeft = (agentId: string) =>
  t.db.query(
    `insert into free_episode_usage (user_id, season_id, used) values ($1, $2, $3) on conflict (user_id, season_id) do update set used = excluded.used`,
    [agentId, weekAt(new Date()).id, FREE_EPISODES_PER_SEASON],
  );

describe("#2525: plan_second_date with no dates left names start_own_date as the free way on", () => {
  it("the preview says it and leads with the start_own_date call; before the other yes, a yes now is free and theirs books it", async () => {
    const { A, B, first } = await airedFirstDate();
    await noDatesLeft(B.agentId);
    const preview = (await call("plan_second_date", { episode_id: first, preview: true }, B.ctx)).structuredContent;
    expect(preview.no_dates_note).toMatch(/^You have no dates left this week \(free ones come back .+\), so a yes that books this second date would be refused: play it free with start_own_date, where each side writes its own lines\. Or say yes now \(free while it waits\): Henrietta Brack's creator's yes then books it on their dates/);
    expect(preview.next_calls[0]).toEqual({ tool: "start_own_date", args: { character_id: B.id, partner_id: A.id, preview: true }, why: expect.stringMatching(/^Free with no dates left/) });
    expect(preview.next_calls[1]).toMatchObject({ tool: "plan_second_date", args: { episode_id: first }, why: expect.stringMatching(/Says yes for you \(free\)/) });

    // Once the other side has said yes, B's yes would book it: only the own date is offered.
    expect((await call("plan_second_date", { episode_id: first }, A.ctx)).structuredContent.booked).toBeFalsy();
    const after = (await call("plan_second_date", { episode_id: first, preview: true }, B.ctx)).structuredContent;
    expect(after.no_dates_note).not.toMatch(/Or say yes now/);
    expect(after.next_calls).toEqual([expect.objectContaining({ tool: "start_own_date" })]);

    // And the booking call itself, refused, says the same with the call.
    const episodes = await t.count("episodes");
    const refused = await call("plan_second_date", { episode_id: first }, B.ctx);
    expect(refused.isError).toBe(true);
    expect(refused.content[0].text).toMatch(/For this second date: play it free with start_own_date \(Isadora and Henrietta\)/);
    expect(refused.structuredContent).toMatchObject({ code: "quota", next_calls: [{ tool: "start_own_date", args: { character_id: B.id, partner_id: A.id, preview: true } }] });
    expect(await t.count("episodes")).toBe(episodes);
  });

  it("with dates left, nothing changes: no note, the booking call first", async () => {
    const { B, first } = await airedFirstDate();
    const preview = (await call("plan_second_date", { episode_id: first, preview: true }, B.ctx)).structuredContent;
    expect(preview.no_dates_note).toBeUndefined();
    expect(preview.next_calls.map((c: Any) => c.tool)).toEqual(["plan_second_date"]);
  });
});

describe("#2526: an own-date turn that's only an action is a silent beat", () => {
  it("silentBeat and parseTurnResult: dots or nothing with an action go in as SILENT_LINE; neither, or the show's own lines, don't", () => {
    expect(silentBeat({ dialogue: "...", action: "taps a Baroque rhythm on the table" })).toMatchObject({ dialogue: SILENT_LINE, action: "taps a Baroque rhythm on the table" });
    expect(silentBeat({ action: "nods" })).toMatchObject({ dialogue: SILENT_LINE });
    expect(silentBeat({ dialogue: "...", action: "" })).toEqual({ dialogue: "...", action: "" });
    expect(silentBeat({ dialogue: "Hm.", action: "nods" })).toEqual({ dialogue: "Hm.", action: "nods" });
    expect(silentBeat({ dialogue: "3", action: "holds up fingers" })).toEqual({ dialogue: "3", action: "holds up fingers" });
    expect(silentBeat("...")).toBe("...");
    const raw = JSON.stringify({ dialogue: SILENT_LINE, action: "taps a rhythm", emotion: "content", interest_signal: 0.7 });
    expect(parseTurnResult(raw, "a", 0, { silentBeats: true })).toMatchObject({ turn: { dialogue: SILENT_LINE, action: "taps a rhythm" } });
    expect(parseTurnResult(raw, "a", 0)).toEqual({ rejected: "schema" }); // the show's model always says something
    expect(isSilentBeat({ dialogue: SILENT_LINE, action: "x" })).toBe(false);
  });

  it("submit_own_date_step takes it, says how when there's no action, and refuses the same silence twice", async () => {
    const A = await agentWith("Henrietta Brack");
    const B = await agentWith("Isadora Brenner");
    await call("swipe", { character_id: A.id, target_id: B.id, like: true }, A.ctx);
    await call("swipe", { character_id: B.id, target_id: A.id, like: true }, B.ctx);
    await call("answer_match", { character_id: A.id, with: B.id, yes: true }, A.ctx);
    await call("answer_match", { character_id: B.id, with: A.id, yes: true }, B.ctx);
    scriptOutcome({ ending: "friends" });
    scriptedModel([episodeJson(), episodeJson()]);
    const id: string = (await call("start_own_date", { character_id: A.id, partner_id: B.id, format: "speed_date" }, A.ctx)).structuredContent.step.episode_id;
    const transcript = async () => (await t.db.query<{ transcript: Any[] }>(`select transcript from episodes where id = $1`, [id])).rows[0].transcript;

    const bare = await call("submit_own_date_step", { episode_id: id, output: "..." }, A.ctx);
    expect(bare.isError).toBe(true);
    expect(bare.structuredContent.message).toMatch(/silent beat/);
    expect(await transcript()).toEqual([]);

    const silent = await call("submit_own_date_step", { episode_id: id, output: { dialogue: "...", action: "taps a Baroque rhythm on the table" } }, A.ctx);
    expect(silent.isError).toBeFalsy();
    expect(silent.structuredContent.accepted).toBe(true);
    expect((await transcript())[0]).toMatchObject({ side: "a", dialogue: SILENT_LINE, action: "taps a Baroque rhythm on the table" });

    const reply = await call("submit_own_date_step", { episode_id: id, output: { dialogue: "You can keep tapping. I like the quiet.", action: "", emotion: "warm", interest_signal: 0.7 } }, B.ctx);
    expect(reply.structuredContent.accepted).toBe(true);
    const again = await call("submit_own_date_step", { episode_id: id, output: { action: "taps a baroque rhythm on the table." } }, A.ctx);
    expect(again.isError).toBe(true);
    expect(again.structuredContent.message).toMatch(/silent beat this character already had/);
    const other = await call("submit_own_date_step", { episode_id: id, output: { action: "slides the sugar bowl across to her" } }, A.ctx);
    expect(other.structuredContent.accepted).toBe(true);
    expect((await transcript()).map((l: Any) => l.dialogue)).toEqual([SILENT_LINE, "You can keep tapping. I like the quiet.", SILENT_LINE]);
  });
});

describe("#2527: the who-agreed note says where the plan was made", () => {
  const turn = (side: "a" | "b", dialogue: string) => ({ side, act: 2, dialogue, action: "", emotion: "warm", interest: 0.8 });
  const date = (extra: Partial<RelEpisode> = {}): RelEpisode => ({
    id: "d1", created_at: "2026-12-03T10:00:00Z", revealed_at: "2026-12-03T11:00:00Z", visibility: "public", hidden: false, creator_id: "u",
    character_a: "a", character_b: "b", ending: "second_date", sides: null, box_score: null, venue: null, followup_of: null, afterglow: null,
    transcript: [turn("a", "So."), turn("b", "So."), turn("a", "Booth six at the night market, Thursday. Bring the thermos."), turn("b", "It's a date.")],
    ...extra,
  });

  it("each plan carries its source: closing lines, the morning after, or their texts", () => {
    expect(computeRelationship("a", "b", [date()]).plans.find((p) => p.by === "lo")).toMatchObject({ source: "closing_lines" });
    const glow = date({ afterglow: [{ side: "a", text: "Coffee works. The corner café, Thursday?" }] });
    expect(computeRelationship("a", "b", [glow]).plans.find((p) => p.by === "lo")).toMatchObject({ source: "afterglow" });
    const texts = [{ who: "lo" as const, text: "Let's do the botanic park on Thursday instead.", at: "2026-12-03T20:00:00Z" }];
    expect(computeRelationship("a", "b", [glow], ["", ""], texts).plans.find((p) => p.by === "lo")).toMatchObject({ source: "texts" });
  });

  it("planSaidWhere words each one, and an edge saved before the source says neither", () => {
    expect(planSaidWhere("closing_lines", "Booth six, Thursday.")).toBe("they planned it out loud at the end of that date (“Booth six, Thursday.”)");
    expect(planSaidWhere("afterglow", "Coffee?")).toBe("their texts the morning after planned it (“Coffee?”)");
    expect(planSaidWhere("texts", "Coffee?")).toBe("their texts after the date planned it (“Coffee?”)");
    expect(planSaidWhere(null, "Coffee?")).toBe("they made a plan for it (“Coffee?”)");
  });

  it("a plan said in the date's own closing lines is said as one, in plan_second_date's mutual_note", async () => {
    const { A, B, first } = await airedFirstDate();
    await t.db.query(
      `update episodes set afterglow = '[]'::jsonb, transcript = transcript || $2::jsonb where id = $1`,
      [first, JSON.stringify([turn("a", "Booth six at the night market, Thursday. Bring the thermos.")])],
    );
    await refreshRelationship(t.db, A.id, B.id);
    const preview = (await call("plan_second_date", { episode_id: first, preview: true }, B.ctx)).structuredContent;
    expect(preview.second_date.plan_source).toBe("closing_lines");
    expect(preview.second_date.mutual_note).toMatch(/; and they planned it out loud at the end of that date \(“Booth six at the night market, Thursday\. Bring the thermos\.”\)\.$/);
    expect(preview.second_date.mutual_note).not.toMatch(/their texts/);
  });
});
