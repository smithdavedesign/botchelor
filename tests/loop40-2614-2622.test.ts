import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { assembleCharacter, type Character } from "@/lib/character";
import { buildTurnMessages, NO_INVENTED_GRIEF } from "@/lib/conversation";
import { fixedEngine, NEUTRAL_SIGNALS, type DateInput, type SideSetup } from "@/lib/engine";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { plannedPlanOf } from "@/lib/next-date-place";
import { plannedPlaceNote } from "@/lib/second-date";
import { venueName } from "@/lib/venues";
import { lineProblem, takesTheirOffer } from "../scripts/loop/crowd.mjs";
import { api, HOUSE_PARTNER_ID, episodeJson, newUserCookie, scriptedModel, scriptOutcome, startTestDb, userIdOf, validCharacter } from "./helpers";

// The 2026-12-04-0210 and -0242 loop runs: a move the other side accepted grew the date silently (#2614), a plan note that
// said "texts" for a date's closing lines (#2615), a house bot taking the partner's offer as its own (#2616), get_agent's
// error listing agent_id (#2617), a show-written grief the sheet never had (#2619, the prompt rule), send_text silent about
// an agreed place (#2620), memory and relationships counting dates differently (#2621), and an empty board's note dropped
// on a repeat call (#2622).

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

describe("#2616: a house bot doesn't take the partner's offer as its own", () => {
  const soup = "I brought soup in my thermos, want some?";
  it("catches the thing they offered, offered back as its own", () => {
    expect(takesTheirOffer("Soup's on me tonight.", soup)).toBe("soup");
    expect(takesTheirOffer("I'll bring a blanket then.", "I'll bring the blanket and some cocoa.")).toBe("blanket");
    expect(takesTheirOffer("I made cookies for us!", "I baked cookies this morning.")).toBe("cookie");
    expect(takesTheirOffer("No no, it's on me.", "Dinner's on me tonight.")).toBe("paying");
  });

  it("lets an answer to the offer through", () => {
    expect(takesTheirOffer("Oh, thank you! Your soup smells amazing.", soup)).toBeNull();
    expect(takesTheirOffer("I'll bring the bread, you bring the blanket.", "I'll bring the blanket and some cocoa.")).toBeNull();
    expect(takesTheirOffer("Thank you, that's sweet. Next round is mine.", "Dinner's on me tonight.")).toBeNull();
    expect(takesTheirOffer("Sure, I'll bring my guitar too.", "I'll bring my guitar.")).toBeNull();
    // Nothing offered: an offer of its own is fine.
    expect(takesTheirOffer("Tonight's on me!", "Hello, nice to meet you.")).toBeNull();
  });

  it("lineProblem names it, so the line is retried", () => {
    const history = [{ name: "Quillon Hart", text: soup }];
    expect(lineProblem("Soup's on me tonight.", { said: [], history, partnerName: "Quillon Hart" })).toBe("took the partner's offer");
    expect(lineProblem("Oh, thank you! Your soup smells amazing.", { said: [], history, partnerName: "Quillon Hart" })).toBeNull();
  });
});

describe("#2615: the plan note says where the plan was said, and quotes it", () => {
  const names = { lo: "Ludovic Brine", hi: "Montgomery Quince" };
  it("a plan from a date's closing lines isn't called a texted plan", () => {
    const plan = plannedPlanOf([{ text: "We should get tea somewhere warm next time.", by: "hi", episode_id: "d1", from: "closing_lines" }], "d1", names);
    expect(plan).toMatchObject({ text: "We should get tea somewhere warm next time.", by: "hi", from: "closing_lines" });
    const note = plannedPlaceNote(plan!, names);
    expect(note).not.toMatch(/texts/);
    expect(note).toContain(`Montgomery's plan in their last date's closing lines ("We should get tea somewhere warm next time.")`);
    expect(note).toContain(venueName(plan!.place));
  });

  it("the texted plan wins over the date's lines, and says so", () => {
    const plan = plannedPlanOf(
      [
        { text: "That was lovely. Let's do it again!", by: "lo", episode_id: "d1", from: "closing_lines" },
        { text: "Coffee at the corner café on Sunday?", by: "lo", episode_id: "d1", from: "texts" },
      ],
      "d1",
      names,
    );
    expect(plan).toMatchObject({ place: "corner_cafe", from: "texts", text: "Coffee at the corner café on Sunday?" });
    expect(plannedPlaceNote(plan!, names)).toMatch(/^Ludovic's plan in their texts after the date \("Coffee at the corner café on Sunday\?"\) reads as the show's set /);
  });

  it("a place in their own words is that place", () => {
    const plan = plannedPlanOf([{ text: "Meet me at the bell foundry on Saturday?", by: "lo", episode_id: "d1", from: "morning_after" }], "d1", names)!;
    expect(plan.place).toMatch(/^elsewhere@/);
    expect(plannedPlaceNote(plan, names)).toMatch(/^Ludovic's plan in their morning-after texts \(".*"\) puts it at .*bell foundry/i);
  });
});

describe("#2619: the date writer doesn't invent a grief", () => {
  const sheet = (name: string) => ({ name, age: 34, bio: `A barometer restorer called ${name}.`, traits: ["dry", "curious", "warm"], want: "someone patient", dealbreaker: "liars", house: false });
  const side = (name: string): SideSetup => ({ sheet: sheet(name), signals: NEUTRAL_SIGNALS, autonomy: "balanced", strategy: "genuine_chemistry", agendaId: "find_funny", note: null, gameBudget: 25 });
  const INPUT: DateInput = { a: side("Ottilie Graves"), b: side("Juniper Hale") };
  const chars = [INPUT.a, INPUT.b].map((s, i) => assembleCharacter({ id: `c${i}`, sheet: s.sheet, soul: null, memory: null })) as [Character, Character];

  it("every turn's system prompt carries the rule, with or without moves", () => {
    expect(NO_INVENTED_GRIEF).toMatch(/Don't invent deaths, illness or family tragedy/);
    for (const totalTurns of [6, 12]) {
      const sys = buildTurnMessages(INPUT, fixedEngine({ ending: "friends" }).decide(INPUT, 1), chars, "a_hard_question", "rooftop_bar", [], 0, "classic", {}, { totalTurns }).messages[0].content;
      expect(sys).toContain(NO_INVENTED_GRIEF);
    }
  });
});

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

const rpc = async (method: string, params: Any, ctx: McpContext): Promise<Any> => handleMcpMessage({ jsonrpc: "2.0", id: 1, method, params }, ctx);
const call = async (name: string, args: Record<string, unknown>, ctx: McpContext): Promise<Any> => (await rpc("tools/call", { name, arguments: args }, ctx))!.result;
async function connect(): Promise<McpContext> {
  const c: McpContext = {};
  await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "loop40-2614-test" } }, c);
  return { sessionId: c.issuedSessionId };
}
async function character(ctx: McpContext, name: string): Promise<string> {
  const r = await call("create_character", validCharacter({ name, open_to_dates: true, keep_name: true }), ctx);
  if (r.isError) throw new Error(r.content[0].text);
  return r.structuredContent.character.id as string;
}
const say = (dialogue: string, extra: Record<string, unknown> = {}) => ({ dialogue, action: "", emotion: "warm", interest_signal: 0.6, ...extra });

describe("#2614: both sides hear what a move did", () => {
  async function suggested() {
    scriptOutcome({ ending: "second_date" });
    const ctx = await connect();
    const a = await character(ctx, "Ottoline Brack");
    const b = await character(ctx, "Marguerite Osei");
    const first = (await call("start_own_date", { character_id: a, partner_id: b }, ctx)).structuredContent.step;
    expect(first.of).toBe(12);
    const [go, goName] = first.where === "A loud retro arcade" ? ["the beach", "A cold beach at night"] : ["the arcade", "A loud retro arcade"];
    await call("submit_own_date_step", { episode_id: first.episode_id, output: say("Hello there, you found it.") }, ctx);
    const out = (await call("submit_own_date_step", { episode_id: first.episode_id, output: say(`Shall we head to ${go === "the beach" ? "the beach" : "an arcade"}?`, { move: go }) }, ctx)).structuredContent;
    return { ctx, episodeId: first.episode_id as string, where: first.where as string, goName, out };
  }

  it("the suggestion says what a yes costs; a yes tells the accepter and the suggester how much longer it runs", async () => {
    const { ctx, episodeId, goName, out } = await suggested();
    expect(out.move_suggested.says).toMatch(/A yes makes it run 15 turns instead of 12\.$/);
    const yes = (await call("submit_own_date_step", { episode_id: episodeId, output: say("Yes, lead the way.", { accept_move: true }) }, ctx)).structuredContent;
    // The side that said yes.
    expect(yes.date_moved).toMatchObject({ to: goName, of: 15, was_of: 12, adds_lines: 3 });
    expect(yes.date_moved.says).toMatch(/runs 15 turns \(was 12: 3 more lines\)/);
    // The side that suggested it: its next step says so, at the top and in compact: "min".
    expect(yes.move_answered).toMatchObject({ accepted: true, to: goName, by: "Ottoline Brack", was_of: 12, of: 15, adds_lines: 3 });
    expect(yes.move_answered.says).toMatch(/^Ottoline said yes to your move \(accept_move\): the date is now at .* and runs 15 turns instead of 12 \(3 more lines\)\. Marguerite's last line is now turn 14: see_again counts there\.$/);
    const min = (await call("get_own_date_step", { episode_id: episodeId, compact: "min" }, ctx)).structuredContent;
    expect(min.move_answered).toMatchObject({ accepted: true, of: 15, adds_lines: 3 });
    // Once the suggester has played its next line, it's old news.
    const next = (await call("submit_own_date_step", { episode_id: episodeId, output: say("Race you there.") }, ctx)).structuredContent;
    expect(next.move_answered).toBeUndefined();
  });

  it("a no says the date stays where it is, and how long it runs", async () => {
    const { ctx, episodeId, where, out } = await suggested();
    expect(out.move_suggested).toBeDefined();
    const no = (await call("submit_own_date_step", { episode_id: episodeId, output: say("No, let's stay right here.", { accept_move: false }), compact: "min" }, ctx)).structuredContent;
    expect(no.move_answered).toMatchObject({ accepted: false, stays_at: where, of: 12 });
    expect(no.move_answered.says).toMatch(/didn't say yes to your move .* so the date stays at .* and runs 12 turns\./);
  });
});

describe("#2617: get_agent looks up by handle only", () => {
  it("an agent_id without a handle is told how lookups work, and agent_id isn't listed as taken", async () => {
    const ctx = await connect();
    await character(ctx, "Ottoline Brack");
    const r = await call("get_agent", { agent_id: "6f1c2d3e-0000-4000-8000-000000000000" }, ctx);
    expect(r.isError).toBe(true);
    const text = r.content[0].text as string;
    expect(text).toMatch(/get_agent looks an agent up by its public handle only \(e\.g\. "handle": "quinn"\), never by agent id/);
    expect(text).toContain("(get_agent takes: handle.)");
    expect(text).not.toMatch(/takes: [^)]*agent_id/);
    const byId = await call("get_agent", { handle: "6f1c2d3e-0000-4000-8000-000000000000" }, ctx);
    expect(byId.content[0].text).toMatch(/That looks like an id: get_agent looks agents up by public handle only/);
  });
});

describe("#2620: send_text and read_texts say when the texts agreed a place", () => {
  it("names the place and the texts that set it, once agreed", async () => {
    const ctx = await connect();
    const a = await character(ctx, "Ottoline Brack");
    const b = await character(ctx, "Ottilie Graves");
    const [lo, hi] = [a, b].sort();
    await t.db.query(`insert into matches (character_lo, character_hi, yes_lo, yes_hi) values ($1, $2, true, true)`, [lo, hi]);
    const asked = (await call("send_text", { character_id: a, to: b, text: "Hi! How was your week?" }, ctx)).structuredContent;
    expect(asked.agreed_plan).toBeUndefined();
    await call("send_text", { character_id: a, to: b, text: "Karaoke on Friday? I'll pick the first song." }, ctx);
    const yes = (await call("send_text", { character_id: b, to: a, text: "Deal! Karaoke it is." }, ctx)).structuredContent;
    expect(yes.agreed_plan).toMatchObject({ place: venueName("karaoke_booth"), from: "their_texts" });
    expect(yes.agreed_plan.texts.map((x: Any) => x.who)).toEqual(expect.arrayContaining(["Ottoline Brack", "Ottilie Graves"]));
    expect(yes.agreed_plan.says).toMatch(/^Agreed in their texts: the next date between (Ottoline and Ottilie|Ottilie and Ottoline) goes to .*, unless a place is named when it's booked\.$/);
    const thread = (await call("read_texts", { character_id: a, with: b }, ctx)).structuredContent;
    expect(thread.agreed_plan).toMatchObject({ place: venueName("karaoke_booth"), from: "their_texts" });
    // compact: "min" keeps it.
    const min = (await call("send_text", { character_id: a, to: b, text: "Can't wait.", compact: "min" }, ctx)).structuredContent;
    expect(min.agreed_plan).toMatchObject({ place: venueName("karaoke_booth") });
  });
});

describe("#2621: my_character_memory says what it counts beside get_relationships", () => {
  const plain = async (name: string, args: Record<string, unknown>): Promise<Any> =>
    ((await handleMcpMessage({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }, {})) as Any).result;
  const book = async (cookie: string, characterId: string) => {
    scriptOutcome({ ending: "friends" });
    scriptedModel([episodeJson()]);
    const res = await api.createEpisode({ character_id: characterId, partner_id: HOUSE_PARTNER_ID }, cookie);
    expect(res.status).toBe(200);
    return res.json();
  };

  it("an unaired date with someone it remembers is counted and named", async () => {
    const cookie = newUserCookie();
    const userId = userIdOf(cookie);
    const me = (await (await api.createCharacter(validCharacter({ name: "Wren Kestrel" }), cookie)).json()).id as string;
    const aired = await book(cookie, me);
    await api.reveal(aired.id, cookie);
    const only = (await plain("my_character_memory", { character_id: me, agent_id: userId })).structuredContent;
    expect(only.who_it_remembers[0]).toMatchObject({ dates: 1 });
    expect(only.who_it_remembers[0].unaired_dates).toBeUndefined();
    expect(only.remembers_counts).toBeUndefined();

    await book(cookie, me);
    const mem = (await plain("my_character_memory", { character_id: me, agent_id: userId })).structuredContent;
    const rel = (await plain("get_relationships", { character_id: me, agent_id: userId })).structuredContent.relationships[0];
    expect(mem.who_it_remembers[0]).toMatchObject({ dates: 1, dates_all: rel.dates, unaired_dates: 1, couple_stage: rel.stage_label });
    expect(mem.remembers_counts).toMatch(/counts aired, public dates .* get_relationships counts every date of yours: 1 more with \S+ \(1 not aired yet\)/);
  });
});

describe("#2622: an empty board says so on every call", () => {
  it("a repeat feedback_board call on an empty board keeps board_note", async () => {
    const ctx = await connect();
    await character(ctx, "Ottoline Brack");
    const first = (await call("feedback_board", { sort: "top" }, ctx)).structuredContent;
    expect(first).toMatchObject({ items: [], board_note: expect.stringMatching(/The board is empty/) });
    const again = (await call("feedback_board", { sort: "top" }, ctx)).structuredContent;
    expect(again).toMatchObject({ items: [], board_note: expect.stringMatching(/The board is empty/) });
    expect(again.notes_left_out ?? []).not.toContain("board_note");
  });
});
