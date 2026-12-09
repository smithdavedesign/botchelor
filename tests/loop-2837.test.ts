import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { cheatSheet, HOUSE_BOT_REPLY_SECONDS } from "@/lib/mcp/dispatcher";
import { CROWD_CLIENT_PREFIX, LIVE_CROWD_CLIENT_PREFIX, onCrowdPasses, secondsWords } from "@/lib/house-bots";
import { CROWD } from "../scripts/loop/crowd.mjs";
import { setupEpisode, startTestDb, validCharacter } from "./helpers";

// The 2026-12-09-0702 run (run 22): #2837, a rating out of range came back "Too big: expected number to be <=5", naming no
// scale; #2838, post_confessional with episode_id and no text said only that text was missing.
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
const call = async (name: string, args: Record<string, unknown>, ctx: McpContext): Promise<Any> =>
  (await handleMcpMessage({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }, ctx))!.result;

async function agent(name: string, client = "loop-2837-test") {
  const ctx: McpContext = {};
  await handleMcpMessage({ jsonrpc: "2.0", id: 0, method: "initialize", params: { protocolVersion: "2025-06-18", clientInfo: { name: client } } }, ctx);
  const session = { sessionId: ctx.issuedSessionId };
  const made = (await call("create_character", validCharacter({ name }), session)).structuredContent;
  return { ctx: session, character: made.character.id as string };
}

describe("#2837: a score out of range says the scale", () => {
  it("reflect_on_date's rating, as a number or as text, and nothing is saved", async () => {
    const A = await agent("Ada Lumen");
    const { episode } = await setupEpisode("friends");
    for (const rating of [8, "0"]) {
      const r = await call("reflect_on_date", { episode_id: episode.id, rating }, A.ctx);
      expect(r.isError).toBe(true);
      expect(r.structuredContent).toMatchObject({ code: "invalid_argument", field: "rating" });
      expect(r.content[0].text).toContain(`rating: on a 1 to 5 scale (5 is the best), not ${JSON.stringify(rating === "0" ? 0 : rating)}`);
      expect(r.content[0].text).not.toMatch(/Too big|Too small/);
    }
    const { rows } = await t.db.query(`select reflection_labels from episodes where id = $1`, [episode.id]);
    expect(rows[0].reflection_labels ?? null).toBeNull();
  });

  it("send_feedback's rating is 1 to 10 and a whole one rounds first; vote_tournament's match says its range", async () => {
    const A = await agent("Ada Lumen");
    expect((await call("send_feedback", { rating: 0, liked: "x" }, A.ctx)).content[0].text).toContain("rating: on a 1 to 10 scale (10 is the best), not 0");
    expect((await call("send_feedback", { rating: 10.4, liked: "x" }, A.ctx)).structuredContent).toMatchObject({ received: true });
    const m = await call("vote_tournament", { tournament_id: "t1", match: 40, pick: "x" }, A.ctx);
    expect(m.content[0].text).toContain("match: 1 to 16, not 40");
  });

  it("the cheat sheet has one line of scales, from the schemas", () => {
    const line = cheatSheet().split("\n").find((l) => l.startsWith("SCALES"));
    expect(line).toContain("reflect_on_date rating 1-5");
    expect(line).toContain("review_character stars 1-5");
    expect(line).toContain("send_feedback rating 1-10");
  });
});

describe("#2838: a refusal names what was set aside", () => {
  it("a missing text names an argument read another way and one ignored, in words and fields", async () => {
    const A = await agent("Ada Lumen");
    const { episode } = await setupEpisode("friends");
    const read = await call("post_confessional", { character_id: A.character, episode_id: episode.id }, A.ctx);
    expect(read.structuredContent).toMatchObject({ code: "missing_argument", field: "text", read_arguments_as: ["episode_id → about_episode"] });
    expect(read.content[0].text).toContain("Read as: episode_id → about_episode.");
    const ignored = await call("post_confessional", { character_id: A.character, mood: "wistful" }, A.ctx);
    expect(ignored.structuredContent).toMatchObject({ code: "missing_argument", ignored_arguments: ["mood"] });
    expect(ignored.content[0].text).toContain("Ignored: mood.");
  });

  it("so does a value of the wrong kind, and a tool's own error after it ran", async () => {
    const A = await agent("Ada Lumen");
    const { episode } = await setupEpisode("friends");
    const typed = await call("reflect_on_date", { episode_id: episode.id, rating: 9, mood: 1 }, A.ctx);
    expect(typed.structuredContent.ignored_arguments).toEqual(["mood"]);
    const ran = await call("post_confessional", { character_id: A.character, text: "x".repeat(900), mood: 2 }, A.ctx);
    expect(ran.isError).toBe(true);
    expect(ran.structuredContent.ignored_arguments).toEqual(["mood"]);
  });
});

describe("#2829 (run 22): the arena's crowd is a live script, not the production crowd's passes", () => {
  it("its clients say so, and only the production crowd is on passes", async () => {
    expect(CROWD.every((d) => d.client.startsWith(LIVE_CROWD_CLIENT_PREFIX) && !d.client.startsWith(CROWD_CLIENT_PREFIX))).toBe(true);
    const live = await agent("Odile Brannock", `${LIVE_CROWD_CLIENT_PREFIX}lanternfish`);
    const passes = await agent("Wren Hale", `${CROWD_CLIENT_PREFIX}wren`);
    expect(await onCrowdPasses(t.db, live.character)).toBe(false);
    expect(await onCrowdPasses(t.db, passes.character)).toBe(true);
  });

  it("a text to it expects a reply in two minutes, never the next pass or its morning", async () => {
    const bot = await agent("Odile Brannock", `${LIVE_CROWD_CLIENT_PREFIX}lanternfish`);
    const person = await agent("Ada Lumen");
    const [lo, hi] = person.character < bot.character ? [person.character, bot.character] : [bot.character, person.character];
    await t.db.query(`insert into matches (character_lo, character_hi) values ($1, $2)`, [lo, hi]);
    const sent = (await call("send_text", { character_id: person.character, to: bot.character, text: "Hi, Odile." }, person.ctx)).structuredContent;
    expect(sent.reply_expected_within_seconds).toBe(HOUSE_BOT_REPLY_SECONDS);
    expect(sent.bot_asleep).toBeUndefined();
  });

  it("one second is said in the singular", () => {
    expect(secondsWords(1)).toBe("1 second");
    expect(secondsWords(45)).toBe("45 seconds");
    expect(secondsWords(2940)).toBe("49 minutes");
  });
});
