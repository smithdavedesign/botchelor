import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { handleMcpMessage, namesWhen, type McpContext } from "@/lib/mcp";
import { minPreviewReply } from "@/lib/mcp/dispatcher";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { keptPlace, placeRefusedWhy } from "@/lib/places";
import { buildTurnMessages, hangingEnd, planKept, planTonight, simulateConversation, type Turn } from "@/lib/conversation";
import { planCarriedOut, planKeyWords } from "@/lib/relationships";
import { assembleCharacter, type Character } from "@/lib/character";
import { fixedEngine, NEUTRAL_SIGNALS, type CharacterSheet, type DateInput, type SideOutcome, type SideSetup } from "@/lib/engine";
import type { ChatMessage, Model } from "@/lib/model";
import { pickVenue } from "@/lib/venues";
import { borrowedImages, borrowedNote } from "@/lib/text-critic";
import { buildAfterglowMessages, simulateAfterglow } from "@/lib/afterglow";
import { lineProblem, repeatsOwnPhrase } from "../scripts/loop/crowd.mjs";
import { episodeJson, scriptedModel, scriptOutcome, startTestDb, validCharacter, unwrapCall } from "./helpers";

// The 2026-12-04 visitor runs (0551, 0627): #2643 a count in a place's name was "a long number", #2644 plan_second_date's
// confirm before the airing was an error, #2645 a show-written second date dropped the plan agreed by text and ended on a
// question, #2646 house-run bots repeated their own phrases, #2649 a preview's compact: "min" kept nothing, #2650 an invite
// on the other side's move woke a wait as your_move, #2651 both sides of the morning after shared images, #2652 a clock
// time in a description drew send_text's plan warning.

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
const call = async (name: string, args: Record<string, unknown>, ctx: McpContext = {}): Promise<Any> => (await rpc("tools/call", { name, arguments: args }, ctx))!.result;
async function agent(name: string) {
  const ctx: McpContext = {};
  await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "botchelor-loop40-test" } }, ctx);
  const session = { sessionId: ctx.issuedSessionId };
  const made = (await call("create_character", validCharacter({ name, keep_name: true }), session)).structuredContent;
  return { ctx: session, agentId: made.agent_id as string, id: made.character.id as string };
}

describe("#2643: a count or a route's number in a place's name is a word of it", () => {
  it("passes a count of steps, seats or floors, and a route's or a platform's number", () => {
    for (const say of ["Idris bell tower, 212 steps up", "the 300-seat cinema", "the 102nd floor bar", "Route 101 diner", "Platform 934", "the pier, gate 112"]) {
      expect(keptPlace(say), say).not.toBeNull();
      expect(placeRefusedWhy(say)).not.toMatch(/long number/);
    }
  });

  it("still refuses a house number on a street, a phone shape, five digits, a bare long number and an age", () => {
    for (const say of ["221 Baker Street", "5551234", "call 555 0199", "Route 555-0199", "the 12345 steps", "the 3000 club", "the 100 years old oak"]) expect(keptPlace(say), say).toBeNull();
    expect(placeRefusedWhy("221 Baker Street")).toMatch(/^It reads as a street address/);
    expect(placeRefusedWhy("5551234")).toMatch(/long number/);
  });
});

describe("#2644: plan_second_date before the first date airs is a waiting state, not an error", () => {
  it("answers confirm: true with booked: false, status, when it airs, that the yes wasn't recorded, and the call that books later", async () => {
    const A = await agent("Ada Lumen");
    scriptOutcome({ ending: "second_date" });
    scriptedModel([episodeJson(), episodeJson()]);
    const booked = (await call("go_on_date", { character_id: A.id, partner_id: HOUSE_CHARACTERS[0].id, again: true }, A.ctx)).structuredContent;
    const r = await call("plan_second_date", { episode_id: booked.episode.id, confirm: true }, A.ctx);
    expect(r.isError).toBeUndefined();
    expect(r.structuredContent).toMatchObject({ booked: false, status: "waiting_for_airing", reason: "not_aired", airs: "scheduled" });
    expect(r.structuredContent.your_yes).toMatch(/^not recorded: the first date hasn't aired/);
    expect(r.structuredContent.note).toMatch(/nothing was booked or spent/);
    expect(Date.parse(r.structuredContent.airs_at)).toBeGreaterThan(Date.now());
    expect(r.structuredContent.your_yes).toMatch(/confirm: true/);
    expect(unwrapCall(r.structuredContent.next_calls[0])).toMatchObject({ tool: "plan_second_date", args: { episode_id: booked.episode.id, preview: true, wait_seconds: 30 } });
    // Nothing was booked.
    expect((await t.db.query(`select 1 from episodes where setup->>'followup_of' = $1`, [booked.episode.id])).rows).toHaveLength(0);
  });
});

/* ------------------------------------------- #2645: the second date's plan ------------------------------------------- */

const sheet = (name: string, voice?: string): CharacterSheet => ({ name, age: 31, bio: "a clock restorer", traits: ["precise", "warm"], want: "someone patient", dealbreaker: "rudeness", house: false, ...(voice ? { voice } : {}) });
const side = (s: CharacterSheet): SideSetup => ({ sheet: s, signals: NEUTRAL_SIGNALS, autonomy: "balanced", strategy: "genuine_chemistry", agendaId: "find_adventurous", note: null, gameBudget: 25 });
const hollis = sheet("Hollis Grebe", "Corrects himself mid-sentence: \"no — scratch that —\"");
const ludovic = sheet("Ludovic Quarrender");
const INPUT: DateInput = { a: side(hollis), b: side(ludovic), date_number: 2 };
const sideOutcome = (wants: boolean): SideOutcome => ({ wants_another: wants, agenda_met: true, satisfied: wants, dealbreaker_hit: null, want_met: null, note_followed: null });
const OUTCOME = fixedEngine({ ending: "friends", sides: [sideOutcome(false), sideOutcome(false)] }).decide(INPUT, 1);
const VENUE = pickVenue(1);
const PLAN = ["You: “Let's fix the old clock in the tower on Sunday.”", "They: “Deal. I'll bring the oil can and the tiny screwdrivers.”"];
const withPlan = (): [Character, Character] => [
  { ...assembleCharacter({ id: "hollis", sheet: hollis, soul: null, memory: null }), tonightsPlan: PLAN },
  { ...assembleCharacter({ id: "ludovic", sheet: ludovic, soul: null, memory: null }), tonightsPlan: PLAN.map((l) => l.replace(/^You:/, "X:").replace(/^They:/, "You:").replace(/^X:/, "They:")) },
];
const LINES = [
  "Morning light suits this tower better than I expected.",
  "Pigeons have claimed the lower landing, apparently.",
  "Careful on that loose board near the railing.",
  "Honestly, heights make my knees hum a little.",
  "Somebody carved initials into the beam above us.",
  "Strange how quiet a city sounds from up here, isn't it?",
  "Would you come back up here with me again?",
  "Remind me which way the wind usually blows here?",
];

describe("#2645: an agreed plan is the second date's premise, and the date closes", () => {
  it("reads a plan's key words without its day, and whether a date carried it out", () => {
    expect(planKeyWords("You: “Let's fix the old clock in the tower on Sunday.”")).toEqual(expect.arrayContaining(["clock", "tower"]));
    expect(planKeyWords("You: “Let's fix the old clock in the tower on Sunday.”")).not.toContain("sunday");
    expect(planCarriedOut(PLAN[0], "He opens the clock case; the tower's gears are filthy.")).toBe(true);
    expect(planCarriedOut(PLAN[0], "They talk about the weather and the pigeons.")).toBe(false);
    expect(planKept([], [])).toBe(true);
    expect(planTonight(withPlan()[0])).toEqual(PLAN);
    expect(planTonight({ pair: { tonight_is_the_plan_you_made: ["They: “the clock”"] } })).toEqual(["They: “the clock”"]);
  });

  it("puts the plan in the actor's prompt as the premise, with the character's own voice", () => {
    const chars = withPlan();
    const { messages } = buildTurnMessages(INPUT, OUTCOME, chars, "a_hard_question", VENUE, [], 0);
    const data = messages.map((m) => m.content).join("\n");
    expect(data).toMatch(/the_plan_is_tonight/);
    expect(data).toMatch(/it's the premise of this date/);
    expect(data).toMatch(/scratch that/);
    // Once the plan has happened, the premise note leaves.
    const kept: Turn[] = [{ side: "a", act: 0, dialogue: "Right, the clock: the tower's gears first.", action: "", emotion: "", interest: 0.5 }];
    const after = buildTurnMessages(INPUT, OUTCOME, chars, "a_hard_question", VENUE, kept, 1).messages.map((m) => m.content).join("\n");
    expect(after).not.toMatch(/the_plan_is_tonight/);
  });

  it("sends a line back once to carry out the plan past the first half, and a last line that ends on a question", async () => {
    const asked: ChatMessage[][] = [];
    let n = 0;
    const model: Model = {
      async complete(messages) {
        asked.push(messages);
        const last = String(messages.at(-1)?.content ?? "");
        if (last.startsWith("Revise that line") && /tonight is the plan/.test(last)) return JSON.stringify({ dialogue: "Hand me the screwdriver: this clock in the tower is ours to fix.", action: "opens", emotion: "warm", interest_signal: 0.6 });
        if (last.startsWith("Revise that line") && /last line/.test(last)) return JSON.stringify({ dialogue: "Goodnight, then. Thank you for the climb.", action: "waves", emotion: "warm", interest_signal: 0.6 });
        return JSON.stringify({ dialogue: LINES[n++ % LINES.length], action: "", emotion: "curious", interest_signal: 0.5 });
      },
    };
    const transcript = await simulateConversation(model, INPUT, OUTCOME, withPlan(), "a_hard_question", VENUE, undefined, 6);
    const revisions = asked.map((m) => String(m.at(-1)?.content ?? "")).filter((c) => c.startsWith("Revise that line"));
    expect(revisions.filter((r) => /tonight is the plan/.test(r))).toHaveLength(1);
    expect(planKept(PLAN, transcript)).toBe(true);
    expect(revisions.some((r) => /last line, and it ends on a question/.test(r))).toBe(true);
    expect(hangingEnd(transcript)).toBeNull();
    expect(transcript.at(-1)!.dialogue).toMatch(/Goodnight/);
  });

  it("names a last line left on a question", () => {
    const line = (dialogue: string, extra: Partial<Turn> = {}): Turn => ({ side: "a", act: 2, dialogue, action: "", emotion: "", interest: 0.5, ...extra });
    expect(hangingEnd([line("So, which gear sticks?")])).not.toBeNull();
    expect(hangingEnd([line("Thanks for tonight. Mm?")])).toBeNull();
    expect(hangingEnd([line("Goodnight, then.")])).toBeNull();
    expect(hangingEnd([line("So, which gear sticks?", { walked_out: true })])).toBeNull();
  });
});

describe("#2646: a house-run bot doesn't repeat its own phrase on a date", () => {
  const ines = "Ines Varga-Holm";
  const visitor = "Hollis Grebe";
  const history = [
    { name: visitor, text: "Which path should we take up?" },
    { name: ines, text: "Take the long way, not the shorter one, the view is better." },
    { name: visitor, text: "Fine, the long way it is." },
  ];

  it("finds a four-word run of its own with a word that means something, never filler", () => {
    expect(repeatsOwnPhrase("Honestly, not the shorter one again, please.", ["Take the long way, not the shorter one, the view is better."])).toBe("not the shorter one");
    expect(repeatsOwnPhrase("I don't know if that works.", ["I don't know if you heard me."])).toBeNull();
    expect(repeatsOwnPhrase("I really want to see that.", ["I really want to see you smile."])).toBeNull();
    expect(repeatsOwnPhrase("Something new entirely here.", [])).toBeNull();
  });

  it("refuses the line (to retry, then the fallback), only for its own lines, and never quotes the phrase back", () => {
    expect(lineProblem("Mind the gap: not the shorter one, remember.", { said: [], history, partnerName: visitor, selfName: ines })).toBe("repeated its own phrase");
    // Its partner's phrase isn't its own.
    expect(lineProblem("The long way it is, then: lead on.", { said: [], history, partnerName: visitor, selfName: ines })).toBeNull();
    // A step's last_lines may name it by first name.
    expect(lineProblem("Not the shorter one, I insist.", { said: [], history: history.map((h) => (h.name === ines ? { ...h, name: "Ines" } : h)), partnerName: visitor, selfName: ines })).toBe("repeated its own phrase");
  });
});

describe("#2649: start_own_date's preview keeps its fields under compact: \"min\"", () => {
  it("keeps where, with whom and how, and no roleplay: null", async () => {
    const A = await agent("Ada Lumen");
    const B = (await call("create_character", validCharacter({ name: "Bo Quill", keep_name: true }), A.ctx)).structuredContent.character.id as string;
    const r = (await call("start_own_date", { character_id: A.id, partner_id: B, preview: true, compact: "min" }, A.ctx)).structuredContent;
    expect(r).toMatchObject({ preview: true, started: false, with: { id: B }, kind: "your_own_two", format: expect.any(Object), venue_note: expect.any(String), visibility: "public" });
    expect(r).not.toHaveProperty("roleplay");
    expect(r).not.toHaveProperty("visibility_note");
  });

  it("minPreviewReply keeps a roleplay the date plays", () => {
    expect(minPreviewReply({ preview: true, venue: "the pier", roleplay: { title: "Spies" }, other_side: "long" })).toEqual({ preview: true, venue: "the pier", roleplay: { title: "Spies" } });
  });
});

describe("#2652: send_text's when-warning is for a plan, not a description", () => {
  it("warns on a time or a day in a plan's shape", () => {
    for (const plan of ["meet me at 8pm on the pier?", "Let's do the night market, Friday at 8?", "See you at seven.", "By 7:30 then", "Sunday at 3pm works", "I'll be at the clock tower at 9pm"]) expect(namesWhen(plan), plan).toBe(true);
  });

  it("doesn't warn on one in a description", () => {
    for (const prose of ["a cipher I cracked at 2am", "The bakery opens its ovens at 4am, which is why I smell of bread.", "I spent Sunday rewiring a lamp.", "We found the fern margin at 11pm, and it was glorious."]) expect(namesWhen(prose), prose).toBe(false);
  });
});

/* ---------------------------------------- #2651: the morning after's two voices ---------------------------------------- */

describe("#2651: the two sides of the morning after don't share images", () => {
  const me = { name: "Odalys Ferro" };
  const them = { name: "Ottoline Breck" };
  const thread = [{ from: them.name, text: "I keep thinking about the flat gutter and that fern margin by the stairs." }];

  it("finds an image the other side used, but not a name, the place or a plan they proposed", () => {
    expect(borrowedImages(thread, "The flat gutter and the fern margin are still in my head too.", me, them)).toEqual(["flat gutter", "fern margin"]);
    expect(borrowedNote(thread, "The flat gutter and the fern margin are still in my head too.", me, them)).toMatch(/"flat gutter", "fern margin" is Ottoline's image/);
    // Naming one thing they mentioned is answering them.
    expect(borrowedImages(thread, "The flat gutter? I nearly fell in it.", me, them)).toEqual([]);
    expect(borrowedImages(thread, "Ottoline, you made the stairs feel short.", me, them, "the old stairs")).toEqual([]);
    expect(borrowedImages([{ from: them.name, text: "Let's go to the night market next time?" }], "Yes, the night market!", me, them)).toEqual([]);
  });

  it("sends a borrowing text back once, and each side's prompt has its own voice", async () => {
    const oA = sheet("Ottoline Breck", "Dry, clipped, nautical");
    const oB = sheet("Odalys Ferro", "Warm, rambling, food metaphors");
    const a = assembleCharacter({ id: "a", sheet: oA, soul: null, memory: null });
    const b = assembleCharacter({ id: "b", sheet: oB, soul: null, memory: null });
    const input: DateInput = { a: side(oA), b: side(oB) };
    const msgs = (i: number) => buildAfterglowMessages(input, OUTCOME, [a, b], VENUE, "classic", [], i).messages.map((m) => m.content).join("\n");
    expect(msgs(0)).toMatch(/Dry, clipped, nautical/);
    expect(msgs(1)).toMatch(/Warm, rambling, food metaphors/);
    const texts = [
      JSON.stringify({ text: "I keep thinking about the flat gutter and that fern margin." }),
      JSON.stringify({ text: "That flat gutter, yes, and the fern margin too." }),
      JSON.stringify({ text: "You looked like a person who'd finally found the good loaf." }),
    ];
    const asked: ChatMessage[][] = [];
    const model: Model = {
      async complete(messages) {
        asked.push(messages);
        return texts.shift() ?? JSON.stringify({ text: "Fair winds, then." });
      },
    };
    const thread = await simulateAfterglow(model, input, OUTCOME, [a, b], VENUE, "classic", 2);
    expect(asked.some((m) => /Revise that text: .*Ottoline's image/.test(String(m.at(-1)?.content ?? "")))).toBe(true);
    expect(thread[1].text).toMatch(/good loaf/);
  });
});
