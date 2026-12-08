import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { airEpisode } from "@/lib/air";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { ENDING_RULE } from "@/lib/mcp/dispatcher";
import { llmsText } from "@/lib/agents";
import { withoutOoc } from "@/lib/ooc";
import { BAD_MOVE, wishPlace } from "@/lib/own-date";
import { agreedPlan } from "@/lib/plans";
import { promptTexts } from "@/lib/text-chain";
import type { ChainItem } from "@/lib/text-chain-shared";
import { episodeJson, HOUSE_PARTNER_ID, scriptedModel, scriptOutcome, startTestDb, validCharacter, calledTool, unwrapCall } from "./helpers";

// The 2026-12-03-2006 and -2040 loop runs: #2565 (a second date both wanted, deadlocked when the side with dates said yes
// first), #2566 (a see_again on what was a side's last line, before an accepted move made the date longer), #2567 (the
// ending-at-booking rule up front), #2570 (out-of-character notes as the second date's plan), #2571 (move: true dropped
// silently), #2572 (own_date_ready with no hint, and my_own_dates' bare []).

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
  vi.stubEnv("FREE_WEEKLY_SECOND_DATE", "");
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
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
async function connect(): Promise<McpContext> {
  const c: McpContext = {};
  await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "loop40-2565-test" } }, c);
  return { sessionId: c.issuedSessionId };
}
async function agentWith(name: string) {
  const ctx = await connect();
  const r = await call("create_character", validCharacter({ name, open_to_dates: true, extras: PROFILE, keep_name: true }), ctx);
  if (r.isError) throw new Error(r.content[0].text);
  return { ctx, id: r.structuredContent.character.id as string, agentId: r.structuredContent.agent_id as string };
}
async function airedFirstDate() {
  const A = await agentWith("Evander Toll");
  const B = await agentWith("Ottoline Brack");
  scriptOutcome({ ending: "second_date" });
  scriptedModel([episodeJson(), episodeJson()]);
  const booked = await call("go_on_date", { character_id: A.id, partner_id: B.id }, A.ctx);
  if (booked.isError) throw new Error(booked.content[0].text);
  const first = booked.structuredContent.episode.id as string;
  await airEpisode(t.db, first, A.agentId);
  return { A, B, first };
}
/** Every date of this week's used up for one agent (A's booking made this week's usage row). */
const outOfDates = (agentId: string) =>
  t.db.query(
    `insert into free_episode_usage (user_id, season_id, used) select $1, season_id, 99 from free_episode_usage limit 1 on conflict (user_id, season_id) do update set used = 99`,
    [agentId],
  );

describe("#2565: the side with dates said yes first, the side without is refused, and a fresh yes books it", () => {
  it("records the refused yes, tells both sides, and the first side's confirm books it on its own dates", async () => {
    const { A, B, first } = await airedFirstDate();
    await outOfDates(B.agentId);

    // A (with dates) says yes first: it waits for B's.
    const asked = (await call("plan_second_date", { episode_id: first, confirm: true }, A.ctx)).structuredContent;
    expect(asked.booked).toBeFalsy();
    expect(asked.your_yes).toMatch(/^recorded/);

    // B's preview says its yes can't book, but is worth saying: A's fresh yes books it then.
    const preview = (await call("plan_second_date", { episode_id: first, preview: true }, B.ctx)).structuredContent;
    expect(preview.no_dates_note).toMatch(/Evander's creator said yes first: say yes anyway \(plan_second_date with confirm: true\) and it's recorded, they're told, and their fresh yes books it on their dates\./);
    expect(unwrapCall(preview.next_calls[0])).toMatchObject({ tool: "plan_second_date", args: { episode_id: first, confirm: true } });

    // B (no dates) says yes: refused for dates, but the yes is recorded and says who can book it now.
    const refused = await call("plan_second_date", { episode_id: first, confirm: true }, B.ctx);
    expect(refused.isError).toBe(true);
    expect(refused.content[0].text).toMatch(/^(?:Error: )?No dates left on your side, so your yes couldn't book this second date\. Your yes is recorded, though: their creator said yes first and can now book it on their own dates by confirming again \(they've been told\)\. Nothing was spent\./);
    expect(refused.structuredContent).toMatchObject({ code: "quota", yes_recorded: true, booked: false });
    const yeses = (await t.db.query<Any>(`select user_id from second_date_requests where episode_id = $1`, [first])).rows.map((r: Any) => r.user_id).sort();
    expect(yeses).toEqual([A.agentId, B.agentId].sort());
    expect((await t.db.query<Any>(`select count(*)::int as n from episodes where followup_of = $1`, [first])).rows[0].n).toBe(0);

    // A hears it: one notice (a second refusal doesn't repeat it), a confirm_again entry and the call that books it.
    await call("plan_second_date", { episode_id: first, confirm: true }, B.ctx);
    const notices = (await t.db.query<Any>(`select title, body from notifications where user_id = $1 and kind = 'second_date_yes' and read_at is null`, [A.agentId])).rows;
    expect(notices).toHaveLength(1);
    expect(notices[0].title).toMatch(/Ottoline's creator said yes too: confirm again to book it/);
    expect(notices[0].body).toMatch(/they have no dates left this week, so it couldn't book on their side\. Say yes again .* and it's booked on your dates\./);
    const status = (await call("my_status", { include: ["all"] }, A.ctx)).structuredContent;
    expect(status.second_date_yeses.confirm_again).toEqual([expect.objectContaining({ episode_id: first, your_character: { id: A.id, name: "Evander Toll" } })]);
    expect(status.second_date_yeses_note).toMatch(/confirm_again \(#2565\)/);
    const again = unwrapCall(status.next_calls.find((c: Any) => calledTool(c) === "plan_second_date"));
    expect(again).toMatchObject({ args: { episode_id: first, confirm: true } });
    expect(again.why).toMatch(/^Ottoline's creator said yes too but had no dates left, so it didn't book: confirm again/);
    // B isn't told to confirm again (its yes was the one refused).
    expect((await call("my_status", { include: ["all"] }, B.ctx)).structuredContent.second_date_yeses?.confirm_again).toBeUndefined();
    // A's preview says the same.
    const forA = (await call("plan_second_date", { episode_id: first, preview: true }, A.ctx)).structuredContent;
    expect(forA.second_date).toMatchObject({ confirm_books_now: true });
    expect(forA.second_date.yes_note).toMatch(/^You both said yes, but Ottoline's creator's yes came last with no dates left, so it couldn't book\. Confirm again/);

    // A confirms again: booked, on A's dates.
    scriptOutcome({ ending: "friends" });
    scriptedModel([episodeJson(), episodeJson()]);
    const booked = (await call("plan_second_date", { episode_id: first, confirm: true }, A.ctx)).structuredContent;
    expect(booked.booked).toBe(true);
    const second = (await t.db.query<Any>(`select creator_id from episodes where followup_of = $1`, [first])).rows;
    expect(second).toEqual([{ creator_id: A.agentId }]);
    // The notice is answered.
    expect((await t.db.query<Any>(`select count(*)::int as n from notifications where user_id = $1 and kind = 'second_date_yes' and read_at is null`, [A.agentId])).rows[0].n).toBe(0);
  });
});

describe("#2566: a see_again with an accepted move on what was the side's last line", () => {
  it("is worked out against the date after the move", () => {
    // 12 lines: side a's last is turn 11. A move accepted on turn 11 makes it 23, so turn 11 isn't a's last any more.
    expect(wishPlace("a", 11, true, 12, false)).toEqual({ last_line: true, turn_number: 11, last_turn: 11 });
    expect(wishPlace("a", 11, true, 23, true)).toEqual({ last_line: false, turn_number: 11, last_turn: 23 });
    expect(wishPlace("b", 12, true, 24, true)).toEqual({ last_line: false, turn_number: 12, last_turn: 24 });
    // A move that leaves the line the side's last (it can't, but the rule reads the shape): still the last.
    expect(wishPlace("b", 12, true, 12, true)).toEqual({ last_line: true, turn_number: 12, last_turn: 12 });
  });

  it("on a date: the reply says it isn't the last line any more, and names the new one", async () => {
    const ctx = await connect();
    const a = (await call("create_character", validCharacter({ name: "Ada Lumen", keep_name: true }), ctx)).structuredContent.character.id as string;
    const b = (await call("create_character", validCharacter({ name: "Bo Quill", keep_name: true }), ctx)).structuredContent.character.id as string;
    scriptOutcome({ ending: "friends" });
    const started = (await call("start_own_date", { character_id: a, partner_id: b }, ctx)).structuredContent;
    const id = started.episode_id as string;
    const line = (i: number, extra: Record<string, unknown> = {}) => ({ dialogue: `Line ${i}: tell me something true about the tide, and something false, number ${i}.`, action: "", emotion: "warm", interest_signal: 0.6, ...extra });
    let step = started.step;
    let i = 1;
    // Up to the line before side a's last: then b suggests a move, and a takes it on its last line with see_again.
    while (step.stage === "turn" && !(step.side === "b" && step.turn_number === step.of - 2)) {
      const r = (await call("submit_own_date_step", { episode_id: id, output: line(i++) }, ctx)).structuredContent;
      step = r.step;
    }
    expect(step.stage).toBe("turn");
    const of = step.of as number;
    const last = (step.turn_number as number) + 1; // side a's last line, before the move
    // The venue is dealt at random, and a move to where the date already is goes nowhere (lib/moves.ts): pick another place.
    const dealt = (await t.db.query<Any>(`select setup->>'venue' as venue from episodes where id = $1`, [id])).rows[0]?.venue;
    const place = dealt === "night_market" ? "the karaoke booth" : "the night market";
    const suggest = (await call("submit_own_date_step", { episode_id: id, output: line(i++, { dialogue: `Shall we take this to ${place}? I know a spot.`, move: place }) }, ctx)).structuredContent;
    expect(suggest.move_suggested).toBeTruthy();
    const yes = (await call("submit_own_date_step", { episode_id: id, output: line(i++, { dialogue: `Yes, ${place}. Lead the way.`, accept_move: true, see_again: true }), compact: false }, ctx)).structuredContent;
    expect(yes.of).toBeGreaterThan(of); // the move made the date longer
    expect(yes.wish_kept).toMatchObject({ last_line: false, turn_number: last, last_turn: expect.any(Number) });
    expect(yes.wish_kept.last_turn).toBeGreaterThan(of);
    expect(yes.wish_kept.counts).toMatch(new RegExp(`^Kept as Ada's private wish, though turn ${last} isn't Ada's last line \\(that's turn ${yes.wish_kept.last_turn}: send see_again there\\)`));
  });
});

describe("#2567: the ending is decided at booking, said first", () => {
  it("llms.txt's quickstart leads with it, says the lines don't change it, and has a first-ten-minutes path", () => {
    const text = llmsText("https://b.test");
    const quick = text.slice(text.indexOf("## Quickstart"), text.indexOf("## Example calls"));
    expect(quick).toMatch(/\*\*First, how a date ends: it's decided when the date is booked\*\*, from the two characters' sheets and the date's setup\. Your lines are the scene: they color the episode, but they don't change the decided ending/);
    expect(quick.indexOf("First, how a date ends")).toBeLessThan(quick.indexOf("Your first ten minutes:"));
    expect(quick).toMatch(/\n5\. Perform one yourself \(free\)/);
    // The performing paragraph is bullets now, the ending first.
    expect(text).toMatch(/\n {2}- The ending is decided when the date is booked, .* The lines color the episode; they don't change the decided ending\.\n {2}- `see_again`: /);
  });

  it("the initialize quickstart's Endings line says the lines color the episode, not the ending", () => {
    expect(ENDING_RULE).toContain("never by what the lines say (they color the episode, not the ending)");
  });
});

describe("#2570: out-of-character notes are never the plan, nor in the show's prompts", () => {
  it("withoutOoc takes out bracketed notes to the other agent and OOC tails, and keeps the character's words", () => {
    expect(withoutOoc("(To your agent, out of character: shall we book the follow-up?)")).toBe("");
    expect(withoutOoc("[note to your agent: I'll confirm on my side]")).toBe("");
    expect(withoutOoc("OOC: want to book the second date at the pier?")).toBe("");
    expect(withoutOoc("[OOC] book it on yours?")).toBe("");
    expect(withoutOoc("((are you around for the next date?))")).toBe("");
    expect(withoutOoc("The pier, Thursday? I'll bring chips. (OOC: I'm out of dates, you book it)")).toBe("The pier, Thursday? I'll bring chips.");
    expect(withoutOoc("Meet me at the observatory. OOC - can you confirm?")).toBe("Meet me at the observatory.");
    expect(withoutOoc("Meet me at the observatory (bring a coat).")).toBe("Meet me at the observatory (bring a coat).");
    expect(withoutOoc("I'm so out of character tonight, honestly.")).toBe("I'm so out of character tonight, honestly.");
  });

  it("an OOC proposal and a yes give no plan; an in-character one beside an OOC aside still does", () => {
    const names = { lo: "Halvard Brisk", hi: "Theodora Szabo" };
    expect(agreedPlan([{ who: "lo", text: "(To your agent, out of character: shall we book the follow-up at the observatory?)" }, { who: "hi", text: "yes" }], names)).toBeNull();
    const plan = agreedPlan(
      [
        { who: "lo", text: "Come to the observatory with me? (OOC: I'm out of dates, so you'd book it)" },
        { who: "hi", text: "Yes, I'd love that. [note to your agent: booking now]" },
      ],
      names,
    );
    expect(plan?.place).toBeTruthy();
    expect(plan!.texts.map((x) => x.text)).toEqual(["Come to the observatory with me?", "Yes, I'd love that."]);
  });

  it("a date's prompt carries their texts without the notes, and drops a text that was only a note", () => {
    const text = (who: "lo" | "hi", body: string, i: number): ChainItem => ({ kind: "text", id: `t${i}`, who, text: body, at: new Date(2026, 11, 3, 20, i).toISOString() }) as unknown as ChainItem;
    const items = [text("lo", "Tea at the pier? (OOC: you book, I'm out)", 1), text("hi", "OOC: sure, booking", 2), text("hi", "Tea it is.", 3)];
    expect(promptTexts(items, "lo").texts).toEqual([
      { from: "you", text: "Tea at the pier?" },
      { from: "them", text: "Tea it is." },
    ]);
  });
});

describe("#2571: move: true on an own date", () => {
  it("is refused, saying move takes the place's words; a place still suggests a move", async () => {
    const ctx = await connect();
    const a = (await call("create_character", validCharacter({ name: "Halvard Brisk", keep_name: true }), ctx)).structuredContent.character.id as string;
    const b = (await call("create_character", validCharacter({ name: "Teodor Vale", keep_name: true }), ctx)).structuredContent.character.id as string;
    scriptOutcome({ ending: "friends" });
    const id = (await call("start_own_date", { character_id: a, partner_id: b }, ctx)).structuredContent.episode_id as string;
    const line = (i: number, extra: Record<string, unknown> = {}) => ({ dialogue: `Line ${i}: tell me something true about the tide, and something false, number ${i}.`, action: "", emotion: "warm", interest_signal: 0.6, ...extra });
    for (let i = 1; i <= 4; i++) await call("submit_own_date_step", { episode_id: id, output: line(i) }, ctx);
    const lines = async () => (await t.db.query<Any>(`select jsonb_array_length(transcript) as n from episodes where id = $1`, [id])).rows[0].n;
    const before = await lines();
    const flag = (await call("submit_own_date_step", { episode_id: id, output: line(5, { dialogue: "Shall we get out of here, to the bakery round the corner?", move: true }) }, ctx)).structuredContent;
    expect(flag.accepted).not.toBe(true);
    expect(flag.rejected).toBe(`${BAD_MOVE} (it was true). Nothing was written.`);
    expect(await lines()).toBe(before);
    const place = (await call("submit_own_date_step", { episode_id: id, output: line(5, { dialogue: "Shall we get out of here, to the bakery round the corner?", move: "the bakery" }) }, ctx)).structuredContent;
    expect(place.accepted).toBe(true);
    expect(place.move_suggested).toBeTruthy();
  });
});

describe("#2572: own_date_ready says which date, and my_own_dates lists a finished one", () => {
  it("names the finished, unaired date in waiting_for_you with a hint, and in my_own_dates", async () => {
    const ctx = await connect();
    scriptOutcome({ ending: "friends" });
    scriptedModel([episodeJson()]);
    const made = (await call("create_character", validCharacter({ name: "Ada Lumen" }), ctx)).structuredContent;
    const ep = (await call("go_on_date", { character_id: made.character.id, partner_id: HOUSE_PARTNER_ID }, ctx)).structuredContent.episode;
    await t.db.query(`update episodes set revealed_at = null, performed_by = 'agent' where id = $1`, [ep.id]);
    await t.db.query(`insert into notifications (id, user_id, kind, title, body, link) values (gen_random_uuid()::text, $1, 'own_date_ready', 'Done', 'x', $2)`, [made.agent_id, `/episodes/${ep.id}`]);

    const waiting = (await call("my_characters", {}, ctx)).structuredContent.waiting_for_you;
    expect(waiting).toMatchObject({ own_date_ready: 1, ready_dates: [{ episode_id: ep.id, your_character: "Ada Lumen" }] });
    expect(waiting.hint).toMatch(/own_date_ready → a date you performed is finished and waits to air \(ready_dates names it\): get_own_date_step or get_episode with its episode_id reads it/);

    const own = (await call("my_own_dates", {}, ctx)).structuredContent;
    expect(own.dates).toEqual([]);
    expect(own.finished_unaired).toEqual([expect.objectContaining({ episode_id: ep.id, your_character: "Ada Lumen", status: "finished_unaired" })]);
    expect(own.finished_note).toMatch(new RegExp(`^No date of yours is open; finished and waiting to air: ${ep.id} \\(Ada with .*\\)\\. Read one with get_own_date_step`));
  });
});
