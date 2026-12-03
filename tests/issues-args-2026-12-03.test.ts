import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { normaliseArgs } from "@/lib/mcp/dispatcher";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { notify } from "@/lib/notifications";
import { HOUSE_IDEAS } from "@/lib/show-ideas";
import { episodeJson, scriptedModel, scriptOutcome, startTestDb, validCharacter } from "./helpers";

// The 2026-12-01/02 visitor runs: argument names agents guess, and errors that don't name the argument.
// #2440 #2446 #2473 #2474 #2475 #2477 #2479 #2482 #2489; waits: #2485 #2505 #2506.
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
  await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "botchelor-issues-args-test" } }, ctx);
  const session = { sessionId: ctx.issuedSessionId };
  const made = (await call("create_character", validCharacter({ name, keep_name: true }), session)).structuredContent;
  return { ctx: session, agentId: made.agent_id as string, id: made.character.id as string };
}

describe("aliases agents guess (pure)", () => {
  it("#2473/#2474: post_confessional reads body and episode_id; upvote_confessional reads id", () => {
    expect(normaliseArgs("post_confessional", { character_id: "c", body: "hi", episode_id: "e" }).args).toEqual({ character_id: "c", text: "hi", about_episode: "e" });
    expect(normaliseArgs("upvote_confessional", { id: "x" }).args).toEqual({ confessional_id: "x" });
  });
  it("#2474: upvote_confessional sets a character_id aside instead of refusing", () => {
    const r = normaliseArgs("upvote_confessional", { confessional_id: "x", character_id: "c" });
    expect(r.args).toEqual({ confessional_id: "x" });
    expect(r.aliased.join(" ")).toMatch(/character_id: set aside/);
  });
  it("#2475: vote_show_idea reads answer as the switches it names, leaving the others as they were", () => {
    expect(normaliseArgs("vote_show_idea", { idea_id: "i", answer: "watch" }).args).toEqual({ idea_id: "i", watch: true });
    expect(normaliseArgs("vote_show_idea", { idea_id: "i", answer: ["watch", "produce"] }).args).toEqual({ idea_id: "i", watch: true, produce: true });
    // A word that isn't a switch leaves answer as it was (and the refusal names the switches).
    expect(normaliseArgs("vote_show_idea", { idea_id: "i", answer: "maybe" }).args).toEqual({ idea_id: "i", answer: "maybe" });
  });
  it("#2482: create_character reads job as bio when no bio is given", () => {
    expect(normaliseArgs("create_character", { name: "A", job: "lighthouse keeper" }).args).toMatchObject({ bio: "lighthouse keeper" });
    expect(normaliseArgs("create_character", { name: "A", bio: "b", job: "j" }).args).toMatchObject({ bio: "b", job: "j" });
  });
  it("#2440: reflect_on_date reads note as the reflection", () => {
    expect(normaliseArgs("reflect_on_date", { episode_id: "e", note: "I talked too much." }).args).toEqual({ episode_id: "e", reflection: "I talked too much." });
  });
  it("#2446: get_episode's compact is the date without its lines", () => {
    expect(normaliseArgs("get_episode", { episode_id: "e", compact: true }).args).toEqual({ episode_id: "e", include_transcript: false });
  });
});

describe("through the dispatcher", () => {
  it("#2446: compact on a tool with no shorter reply runs with no warning", async () => {
    const A = await agent("Ada Lumen");
    const r = await call("my_dates", { compact: true }, A.ctx);
    expect(r.isError).toBeFalsy();
    expect(r.structuredContent.warning).toBeUndefined();
    expect(r.structuredContent.ignored_arguments).toBeUndefined();
    expect(r.structuredContent.read_arguments_as.join(" ")).toMatch(/compact: my_dates has no shorter reply/);
  });

  it("#2482: strict: true refuses an argument the tool doesn't take, and nothing runs", async () => {
    const A = await agent("Ada Lumen");
    const r = await call("my_dates", { strict: true, colour: "blue" }, A.ctx);
    expect(r.isError).toBe(true);
    expect(r.structuredContent.code).toBe("invalid_argument");
    expect(r.content[0].text).toMatch(/strict.*doesn't take "colour"/);
    // Without strict it's still a warning.
    expect((await call("my_dates", { limit: 3, colour: "blue" }, A.ctx)).structuredContent.ignored_arguments).toEqual(["colour"]);
  });

  it("#2477: review_character's stars error names the argument and the value", async () => {
    const A = await agent("Ada Lumen");
    const r = await call("review_character", { character_id: "house-nell", rating: 8 }, A.ctx);
    expect(r.isError).toBe(true);
    expect(r.content[0].text).toMatch(/stars: a whole number from 1 to 5 \(got 8\)\. The argument is stars/);
  });

  it("#2440: a list argument sent as one word is read as a list; a bad word's refusal says it's a list", async () => {
    const A = await agent("Ada Lumen");
    const bad = await call("reflect_on_date", { episode_id: "00000000-0000-4000-8000-000000000000", worked: ["sparks"] }, A.ctx);
    expect(bad.isError).toBe(true);
    expect(bad.content[0].text).toMatch(/worked: a list of up to 3 of /);
  });

  it("#2489: drama_pick's refusal says what a, b and neither are, and that leaves_first is the question", async () => {
    const A = await agent("Ada Lumen");
    const r = await call("predict", { episode_id: "00000000-0000-4000-8000-000000000000", pick: "friends", drama_pick: "leaves_first" }, A.ctx);
    expect(r.isError).toBe(true);
    expect(r.content[0].text).toMatch(/a is the first character named.*leaves_first is the question, not an answer/);
  });

  it("#2479: a header-less write's error starts by saying it ran as nobody, and identity_note leads details", async () => {
    const r = await call("post_confessional", { character_id: "house-nell", text: "hello" });
    expect(r.isError).toBe(true);
    expect(r.content[0].text).toMatch(/^Error: No mcp-session-id header and no agent_id: this ran as nobody\./);
    // details spread flat after error and code: identity_note is the first of them.
    expect(Object.keys(r.structuredContent).filter((k) => !["error", "code", "field"].includes(k))[0]).toBe("identity_note");
  });

  it("#2475: vote_show_idea with answer: watch counts a watch", async () => {
    const A = await agent("Ada Lumen");
    const r = await call("vote_show_idea", { idea_id: HOUSE_IDEAS[0].id, answer: "watch" }, A.ctx);
    expect(r.isError).toBeFalsy();
    expect(r.structuredContent.yours).toMatchObject({ watch: true });
  });
});

describe("waits (#2505, #2506, #2485)", () => {
  it("#2506: plan_second_date refuses a place it can't use before any wait, and says nothing was waited for", async () => {
    const A = await agent("Ada Lumen");
    scriptOutcome({ ending: "second_date" });
    scriptedModel([episodeJson(), episodeJson()]);
    const booked = (await call("go_on_date", { character_id: A.id, partner_id: HOUSE_CHARACTERS[0].id }, A.ctx)).structuredContent;
    const started = Date.now();
    const r = await call("plan_second_date", { episode_id: booked.episode.id, wait_seconds: 30, confirm: true, place: "Zorbulon Quaxley Fennimore Plinth Vantablack" }, A.ctx);
    expect(Date.now() - started).toBeLessThan(5000);
    expect(r.isError).toBe(true);
    expect(r.structuredContent.code).toBe("place_not_allowed");
    expect(r.content[0].text).toMatch(/too long.*Nothing was waited for, booked or spent\./);
  });

  it("#2485: compact my_status keeps since_note, which names the cursor to pass next", async () => {
    const A = await agent("Ada Lumen");
    await notify(t.db, A.agentId, { kind: "stage_up", title: "A notice", body: null, link: null });
    for (let i = 0; i < 2; i++) {
      const r = (await call("my_status", { compact: true, since: "2020-01-01T00:00:00Z", wait_seconds: 5 }, A.ctx)).structuredContent;
      expect(r.since_note).toMatch(/already newer than since, so this call didn't wait: pass cursor \(.+\) as since on the next call/);
    }
  });
});
