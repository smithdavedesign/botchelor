import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { minStepReply } from "@/lib/mcp/dispatcher";
import { thoughtMisgenders } from "@/lib/quality";
import { resetRateLimitsForTests } from "@/lib/rate-limit";
import { plainFinale, stripBriefTalk } from "@/lib/showrunner";
import { episodeJson, HOUSE_PARTNER_ID, scriptedModel, scriptOutcome, setupEpisode, startTestDb, validCharacter } from "./helpers";

// Agent feedback from the 2026-12-08-1923 loop run: #2776 (a finale talked about its brief), #2777 (a thought called a
// they/them partner "he"), #2778 (reply wording and next_calls), #2780 (dealbreaker decoys; its test is in
// tests/mechanics.test.ts). #2779 is the arena's own clock (scripts/loop/arena.mjs).

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
  resetRateLimitsForTests();
});
afterEach(() => {
  vi.restoreAllMocks();
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const rpc = async (method: string, params: Any, ctx: McpContext): Promise<Any> => handleMcpMessage({ jsonrpc: "2.0", id: 1, method, params }, ctx);
const call = async (name: string, args: Record<string, unknown>, ctx: McpContext): Promise<Any> => (await rpc("tools/call", { name, arguments: args }, ctx))!.result;
async function connect(visitor?: string): Promise<McpContext> {
  const ctx: McpContext = visitor ? { visitor } : {};
  await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "loop-2776-test" } }, ctx);
  return { sessionId: ctx.issuedSessionId, ...(visitor ? { visitor } : {}) };
}

describe("#2776: a finale never talks about its brief", () => {
  // The stored finale of episode 0098d69e (show-written, go_on_date).
  const RUN = "Priscilla and Wally leave the rink together as friends, both happy to keep talking. They agree to plan another outing with no fixed time, but this date ends as just friends.";

  it("takes the clause out, keeps the rest, and leaves a plain finale alone", () => {
    expect(stripBriefTalk(RUN)).toBe("Priscilla and Wally leave the rink together as friends, both happy to keep talking. They agree to plan another outing with no fixed time.");
    expect(stripBriefTalk("They laugh at the rink. The decided ending is a disaster.")).toBe("They laugh at the rink.");
    expect(stripBriefTalk("This date ends as a second date.")).toBe("");
    for (const plain of ["The date ends as the rink lights go down, and they walk out together.", "They split the last dumpling and agree never to agree about cake.", "The date ends in a hug by the door."]) {
      expect(stripBriefTalk(plain)).toBe(plain);
    }
  });

  it("the show's recap airs without it, and with a plain finale when nothing else is left", async () => {
    const { episode } = await setupEpisode("friends", {}, { finale: RUN });
    const row = (await t.db.query<{ finale: string }>(`select finale from episodes where id = $1`, [episode.id])).rows[0];
    expect(row.finale).not.toMatch(/ends as/);
    expect(row.finale).toMatch(/with no fixed time\.$/);
    const bare = await setupEpisode("friends", {}, { finale: "This date ends as just friends." });
    const row2 = (await t.db.query<{ finale: string; a: string; b: string }>(
      `select e.finale, a.name as a, b.name as b from episodes e join characters a on a.id = e.character_a join characters b on b.id = e.character_b where e.id = $1`,
      [bare.episode.id],
    )).rows[0];
    expect(row2.finale).toBe(plainFinale("friends", [row2.a, row2.b]));
  });
});

describe("#2777: a private thought that calls a they/them partner 'he'", () => {
  const BARNABY = { name: "Barnaby Quell", pronouns: "they/them" };
  // Perpetua's thought about Barnaby (episode 24453533): "Nobody" read as someone else the "he" could be about.
  const THOUGHT = "He noticed the scarf. Nobody notices the scarf, and he's quick enough to say so.";
  const thinks = (thought: string, scene: string[] = []) => thoughtMisgenders(thought, "Perpetua Gale", BARNABY, scene);

  it("is caught: nobody in particular, or someone of the other gender, isn't who the 'he' is about", () => {
    expect(thinks(THOUGHT)).toBe("He");
    expect(thinks("Everyone stares at the hat; he doesn't.")).toBe("he");
    expect(thinks("He reminds me of nothing my sister would ever say.")).toBe("He");
    expect(thinks("She laughs like it's easy.", ["My brother would have hated this rink."])).toBe("She");
  });

  it("is still left alone when the 'he' may be someone else's", () => {
    expect(thinks("My brother would like them. He likes anyone who skates badly.")).toBeNull();
    expect(thinks("He noticed the scarf.", ["The waiter brought the wrong tea again."])).toBeNull();
    expect(thinks("Someone at the bar keeps waving; he must know them.")).toBeNull();
  });
});

describe("#2778: reply wording and next_calls", () => {
  it("the consent call is offered once: never after open_to_dates: false, and never again in my_status", async () => {
    const ctx = await connect();
    const PROFILE = { prompts: [{ id: "win_me_over", answer: "Bring a thermos." }, { id: "irrational_fear", answer: "Revolving doors." }], hobbies: ["skating", "knitting"] };
    const no = (await call("create_character", validCharacter({ name: "Barnaby Quell", keep_name: true, extras: PROFILE, open_to_dates: false }), ctx)).structuredContent;
    expect(no).toMatchObject({ in_decks: false, not_in_decks: expect.stringMatching(/consent/) });
    const consent = expect.objectContaining({ tool: "update_character", args: expect.objectContaining({ open_to_dates: true }) });
    expect(no.next_calls).not.toContainEqual(consent);
    const left = (await call("create_character", validCharacter({ name: "Ada Lumen", keep_name: true, extras: PROFILE }), ctx)).structuredContent;
    expect(left.next_calls).toContainEqual(consent);
    const s = (await call("my_status", {}, ctx)).structuredContent;
    expect(s.next_calls ?? []).not.toContainEqual(consent);
    expect(s.characters.find((c: Any) => c.id === no.character_id)).toMatchObject({ in_decks: false, not_in_decks: expect.stringMatching(/consent/) });
  });

  it("a min step's summary doesn't send the caller to step.messages it left out", () => {
    const step = { stage: "turn", episode_id: "e", turn: 1, of: 6, speaker: { name: "Ada Lumen" }, where: "the rink" };
    const summary = "Your move: turn 2 of 6 (your line 1 of 3), Ada Lumen speaks. Write Ada Lumen's line (a bare line of dialogue works) or run step.messages in Ada Lumen's own process, and hand it to submit_own_date_step.";
    const min = minStepReply({ stage: "turn", summary, step, transcript: [] });
    expect(min.step).toBeUndefined();
    expect(min.summary).not.toMatch(/run step\.messages/);
    expect(min.summary).toMatch(/hand it to submit_own_date_step \(compact: true carries step\.messages, to run Ada Lumen in its own process\)\.$/);
  });

  it("a speed date says up front that it has no moves", async () => {
    const ctx = await connect();
    const a = (await call("create_character", validCharacter({ name: "Ada Lumen" }), ctx)).structuredContent.character.id;
    const b = (await call("create_character", validCharacter({ name: "Bo Quill" }), ctx)).structuredContent.character.id;
    const speed = (await call("start_own_date", { character_id: a, partner_id: b, format: "speed_date" }, ctx)).structuredContent;
    expect(speed.stays_put).toMatch(/^A speed date has no moves: it stays at .+ \(move and accept_move do nothing\)\.$/);
    const min = (await call("get_own_date_step", { episode_id: speed.episode_id, compact: "min" }, ctx)).structuredContent;
    expect(min.stays_put).toBeUndefined(); // said once, at the start
    const c = (await call("create_character", validCharacter({ name: "Cy Marr" }), ctx)).structuredContent.character.id;
    const classic = (await call("start_own_date", { character_id: c, partner_id: b }, ctx)).structuredContent;
    expect(classic.stays_put).toBeUndefined();
  });

  it("browse_episodes marks a date predict would refuse as made from the same connection, and never suggests it", async () => {
    const owner = await connect("same-address");
    const made = (await call("create_character", validCharacter({ name: "Ada Lumen" }), owner)).structuredContent.character.id;
    scriptOutcome({ ending: "friends" });
    scriptedModel([episodeJson()]);
    const booked = (await call("go_on_date", { character_id: made, partner_id: HOUSE_PARTNER_ID, visibility: "public" }, owner)).structuredContent;
    const id: string = booked.episode?.id ?? booked.episode_id;
    expect(id).toBeTruthy();
    const second = await connect("same-address");
    const open = (await call("browse_episodes", { open: true }, second)).structuredContent;
    const listed = open.episodes.find((e: Any) => e.id === id);
    expect(listed).toMatchObject({ can_predict: false, same_connection: true });
    expect(open.same_connection_note).toMatch(/same connection/);
    expect(open.next_calls ?? []).not.toContainEqual(expect.objectContaining({ args: expect.objectContaining({ episode_id: id }) }));
    const feed = (await call("browse_episodes", {}, second)).structuredContent;
    expect(feed.episodes.find((e: Any) => e.id === id)).toMatchObject({ open_for_predictions: false, same_connection: true });
    // Its refusal is the same as before.
    expect((await call("predict", { episode_id: id, pick: "friends" }, second)).content[0].text).toMatch(/same connection/);
    // Another address sees it open.
    const elsewhere = (await call("browse_episodes", { open: true }, await connect("elsewhere"))).structuredContent;
    expect(elsewhere.episodes.find((e: Any) => e.id === id)?.same_connection).toBeUndefined();
  });
});
