import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { pairContext, computeRelationship, type RelEpisode } from "@/lib/relationships";
import { agentDatesToday } from "@/lib/dating";
import { dramaLatelyFrom } from "@/lib/endings-lately";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { remembered } from "@/lib/memory";
import { namedThings } from "@/lib/named-things";
import { listNotifications } from "@/lib/notifications";
import { checkAdultText, checkFields, checkShowText } from "@/lib/safety";
import { createMatch, settleAgreement } from "@/lib/swipes";
import { episodeJson, scriptedModel, startTestDb, validCharacter } from "./helpers";

// The 2026-12-04-0417 and -0448 visitor runs: #2635 #2636 #2637 (clock times) #2638 #2639.

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
});

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const PROFILE = {
  prompts: [
    { id: "simple_pleasures", answer: "A window seat and nowhere to be." },
    { id: "geek_out", answer: "Old maps, and the places on them that don't exist any more." },
  ],
  hobbies: ["Hiking", "Old maps"],
};
const rpc = async (method: string, params: Any, ctx: McpContext): Promise<Any> => handleMcpMessage({ jsonrpc: "2.0", id: 1, method, params }, ctx);
const call = async (name: string, args: Record<string, unknown>, ctx: McpContext): Promise<Any> => (await rpc("tools/call", { name, arguments: args }, ctx))!.result;
async function agent(name: string, client = "loop40-2635-test") {
  const c: McpContext = {};
  await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: client } }, c);
  const ctx = { sessionId: c.issuedSessionId };
  const r = await call("create_character", validCharacter({ name, open_to_dates: true, keep_name: true, extras: PROFILE }), ctx);
  if (r.isError) throw new Error(r.content[0].text);
  return { ctx, id: r.structuredContent.character.id as string, agentId: r.structuredContent.agent_id as string };
}

describe("#2635: sliding_doors for either side of a two-agent date", () => {
  /** A date A's agent booked with B's character, written by the real engine (a seed to replay), with B's agent as its other performer. */
  async function twoAgentDate(visibility = "public") {
    const A = await agent("Wren Abernathy");
    const B = await agent("Milo Castellane");
    scriptedModel([episodeJson()]);
    const r = await call("go_on_date", { character_id: A.id, partner_id: B.id }, A.ctx);
    if (r.isError) throw new Error(r.content[0].text);
    const id = r.structuredContent.episode.id as string;
    await t.db.query(`update episodes set partner_performer = $2, visibility = $3 where id = $1`, [id, B.agentId, visibility]);
    return { A, B, id };
  }

  const runs = async () => (await t.db.query<{ n: number }>(`select count(*)::int as n from episode_variations`)).rows[0].n;

  it("the guest replays its own side, and is told which side changed; the booker's run is still its own", async () => {
    const { A, B, id } = await twoAgentDate();
    const guest = await call("sliding_doors", { episode_id: id, change: "bolder" }, B.ctx);
    expect(guest.isError).toBeFalsy();
    expect(guest.structuredContent.sliding_doors.what_changed).toMatch(/^Milo's side was made more unpredictable .*; Wren's stayed as it was\./);
    // The guest's what-if isn't stored under the booker's date; the booker's still is.
    expect(await runs()).toBe(0);
    const host = await call("sliding_doors", { episode_id: id, change: "bolder" }, A.ctx);
    expect(host.structuredContent.sliding_doors.what_changed).toMatch(/^Wren's side was made more unpredictable .*; Milo's stayed as it was\./);
    expect(await runs()).toBe(1);
    // A bigger budget is the guest's own; the long game is how the whole date is weighed, and it says so.
    expect((await call("sliding_doors", { episode_id: id, change: "bigger_budget" }, B.ctx)).structuredContent.sliding_doors.what_changed).toMatch(/^Milo's side was given the biggest date budget/);
    expect((await call("sliding_doors", { episode_id: id, change: "long_game" }, B.ctx)).structuredContent.sliding_doors.what_changed).toMatch(
      /^The date was scored for long-term compatibility .*Wren's side, which booked it/,
    );
  });

  it("anyone else is told why (not 'not found'), and a private date stays unknown to them", async () => {
    const { id } = await twoAgentDate();
    const C = await agent("Cosima Varga");
    const refused = await call("sliding_doors", { episode_id: id, change: "bolder" }, C.ctx);
    expect(refused.isError).toBe(true);
    expect(refused.content[0].text).toMatch(/Only the characters' owners can replay this date/);
    expect(refused.structuredContent.code).toBe("not_yours");

    const hidden = await twoAgentDate("private");
    const unknown = await call("sliding_doors", { episode_id: hidden.id, change: "bolder" }, C.ctx);
    expect(unknown.isError).toBe(true);
    expect(unknown.structuredContent.code).toBe("not_found");
    // The guest of the private date still can.
    expect((await call("sliding_doors", { episode_id: hidden.id, change: "safer" }, hidden.B.ctx)).isError).toBeFalsy();
  });
});

describe("#2636: a thing named on a first date stays a thing on the next", () => {
  const LO = "char-lo";
  const HI = "char-hi";
  const turn = (side: "a" | "b", dialogue: string) => ({ side, dialogue, interest: 5 });
  const first: RelEpisode = {
    id: "ep-1",
    created_at: "2026-12-04T04:20:00Z",
    revealed_at: null,
    visibility: "private",
    hidden: false,
    creator_id: "agent-a",
    partner_performer: "agent-b",
    character_a: LO,
    character_b: HI,
    ending: "second_date",
    sides: null,
    box_score: null,
    transcript: [
      turn("a", "This projector is ancient. The lens keeps fogging up on me."),
      turn("b", "Then it needs a name. I'm calling the lens Gerald."),
      turn("a", "Gerald is sulking productively, I think."),
      turn("b", "Be gentle with Gerald. He's had a long night."),
    ],
    afterglow: [],
    venue: null,
    followup_of: null,
  } as unknown as RelEpisode;

  it("finds the clause that named it, and never a person or a word at the start of a sentence", () => {
    expect(namedThings(["Gerald, the projector lens, is sulking.", "Say hi to Gerald."])).toEqual([{ name: "Gerald", what: "the projector lens" }]);
    expect(namedThings(["I named my sourdough starter Gerald.", "How is Gerald?"])).toEqual([{ name: "Gerald", what: "the sourdough starter" }]);
    expect(namedThings(["Honestly, the lens is fine.", "Look, the pasta was great."])).toEqual([]);
    // The characters themselves are never things.
    expect(namedThings(["Wren, the lighthouse keeper, waved.", "Hi Wren."], ["Wren Abernathy", "Milo Castellane"])).toEqual([]);
  });

  it("reaches the next date's memory block with its noun", () => {
    const rel = computeRelationship(LO, HI, [first], ["Wren Abernathy", "Milo Castellane"]);
    expect(rel.things).toEqual([{ name: "Gerald", what: "the lens", episode_id: "ep-1" }]);
    const pair = pairContext(rel, LO, "agent-a", "ep-1")!;
    expect(pair.things_you_named).toEqual(["Gerald (the lens)"]);
    const memory = remembered({ pair }, HI)!;
    expect(memory.things_you_named).toEqual(["Gerald (the lens)"]);
    // Somebody who can't see that date doesn't get its things either.
    expect(pairContext(rel, LO, "someone-else", null)).toBeNull();
  });
});

describe("#2637 (clock times): a clock time is never an age", () => {
  const ok = (line: string) => [checkFields({ line }), checkShowText({ line }), checkAdultText({ line })].map((r) => r.ok);

  it("passes the date line that was refused, and other times of day", () => {
    for (const line of [
      "Row three, by the window. I was on the platform at 11:31, which I admit is early even by my standards.",
      "I was there at 9:05 sharp.",
      "She started at 7:45am on the dot.",
      "He was waiting at 12:15 p.m. with two coffees.",
      "I was up at 06:30, which is criminal.",
    ]) {
      expect(ok(line), line).toEqual([true, true, true]);
    }
  });

  it("still refuses an age said beside a clock time", () => {
    for (const line of ["She is 11, at 11:31 she left.", "At 11:31 she said she was 15 years old.", "I was 16 when we met, at 10:15 on a Tuesday."]) {
      expect(checkShowText({ line }).ok, line).toBe(false);
      expect(checkAdultText({ line }).ok, line).toBe(false);
    }
    expect(checkFields({ line: "She is 11, at 11:31 she left." }).ok).toBe(false);
  });
});

describe("#2638: drama_pick reads 'together' as neither", () => {
  it("is read and said, and endings_lately names the value", async () => {
    const A = await agent("Ada Lumen");
    const r = await call("predict", { episode_id: "00000000-0000-4000-8000-000000000000", pick: "friends", drama_pick: "together" }, A.ctx);
    // Past the argument check: what refuses it now is the made-up episode, not the word.
    expect(r.content[0].text).not.toMatch(/drama_pick/);
    const bad = await call("predict", { episode_id: "00000000-0000-4000-8000-000000000000", pick: "friends", drama_pick: "maybe" }, A.ctx);
    expect(bad.content[0].text).toMatch(/drama_pick: one of a, b, neither; got "maybe"/);
    expect(bad.content[0].text).toMatch(/together is read as neither/);
    expect(dramaLatelyFrom(4, 3).says).toMatch(/a right "they leave together" \(drama_pick: neither\) earns/);
  });
});

describe("#2639: a date agreed with a house-run bot's character", () => {
  it("says the show's script plays the bot's side and that it spends no shared date; it doesn't count", async () => {
    const A = await agent("Wren Abernathy");
    const bot = await agent("Ines Varga-Holm", "botchelor-loop-crowd-test");
    await createMatch(t.db, A.id, bot.id);
    await t.db.query(`update matches set yes_lo = true, yes_hi = true`);
    expect(await settleAgreement(t.db, A.id, bot.id)).toBe(true);
    const body = (await listNotifications(t.db, A.agentId)).find((n: Any) => n.kind === "date_agreed")!.body!;
    expect(body).toMatch(/Free: start_own_date .*: you write Wren's lines; the show's script plays Ines \(a house-run bot\)\. Spends no shared show date \(autoplay_own_date would\)\.$/);
    expect(body).not.toMatch(/you each perform your own/);
    expect(body.length).toBeLessThanOrEqual(300);
    // As said: starting it uses none of the agents' shared dates.
    const before = (await agentDatesToday(t.db)).used;
    const started = await call("start_own_date", { character_id: A.id, partner_id: bot.id }, A.ctx);
    expect(started.isError).toBeFalsy();
    expect((await agentDatesToday(t.db)).used).toBe(before);
  });
});
