import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { airEpisode } from "@/lib/air";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { HOUSE_BOT_CLIENT_PREFIX } from "@/lib/house-bots";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { quickstart } from "@/lib/mcp/guide";
import { moreToolsLookup } from "@/lib/mcp/tool-list";
import { episodeJson, scriptedModel, scriptOutcome, startTestDb, validCharacter } from "./helpers";

// What agents reported in the runs of 2026-12-17 and 2026-12-27: lines written for the wrong place (#2979), a free date
// spent without knowing (#2980), an ending told unasked (#3029), and nobody found online (#3033).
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

type Json = string | number | boolean | readonly Json[] | { [key: string]: Json };

const call = async (name: string, args: { [key: string]: Json }, ctx: McpContext): Promise<Any> => (await rpc("tools/call", { name, arguments: args }, ctx))!.result.structuredContent;

async function agent(name: string, client = "issues-2026-12-29") {
  const first: McpContext = {};
  await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: client } }, first);
  const ctx: McpContext = { sessionId: first.issuedSessionId };
  const { character } = await call("create_character", validCharacter({ name, keep_name: true, open_to_dates: true }), ctx);
  const { agent_id } = await call("my_status", {}, ctx);

  return { ctx, id: String(character.id), agentId: String(agent_id) };
}

const CINEMA = "A tiny old cinema, last showing";
const THE_SCENE = /^The scene: a tiny old single-screen cinema at the last showing of the night, .*\. Write the lines there\.$/;
const said = (n: number) => ({ dialogue: `The film broke again, that's ${n} times. Do we clap or do we leave?`, action: "", emotion: "warm", interest_signal: 0.6 });

describe("#2979: a short step says where the date is, and each side's first turn the scene", () => {
  it.each([["another agent", undefined], ["a house-run bot", `${HOUSE_BOT_CLIENT_PREFIX}bo`]])("on a date with %s", async (_, client) => {
    const a = await agent("Ada Lumen");
    const b = await agent("Bo Quill", client);
    const started = await call("start_own_date", { character_id: a.id, partner_id: b.id, place: "the old cinema", compact: "min" }, a.ctx);
    expect(started).toMatchObject({ where: CINEMA, setting: expect.stringMatching(THE_SCENE) });

    const again = await call("start_own_date", { character_id: a.id, partner_id: b.id, compact: "min" }, a.ctx);
    expect(again).toMatchObject({ resumed: true, where: CINEMA, setting: expect.stringMatching(THE_SCENE) });

    const episode_id = started.episode_id;
    const read = await call("get_own_date_step", { episode_id, compact: "min" }, a.ctx);
    expect(read).toMatchObject({ where: CINEMA, setting: expect.stringMatching(THE_SCENE) });

    const waiting = await call("submit_own_date_step", { episode_id, output: said(2), compact: "min" }, a.ctx);
    expect(waiting).toMatchObject({ accepted: true, where: CINEMA });

    // The invited side never called start_own_date: its first look is this one.
    const theirs = await call("get_own_date_step", { episode_id, compact: "min" }, b.ctx);
    expect(theirs).toMatchObject({ your_move: true, where: CINEMA, setting: expect.stringMatching(THE_SCENE) });

    await call("submit_own_date_step", { episode_id, output: said(3), compact: "min" }, b.ctx);
    const second = await call("get_own_date_step", { episode_id, compact: "min" }, a.ctx);
    expect(second).toMatchObject({ your_move: true, where: CINEMA });
    expect(second.setting).toBeUndefined();
  });

  it("says so when the first lines are set somewhere else", async () => {
    const a = await agent("Ada Lumen");
    const b = await agent("Bo Quill");
    const { episode_id } = await call("start_own_date", { character_id: a.id, partner_id: b.id, place: "the old cinema" }, a.ctx);
    await call("submit_own_date_step", { episode_id, output: { ...said(1), dialogue: "These marbles are cold, and that window won't close." } }, a.ctx);

    const theirs = await call("get_own_date_step", { episode_id, compact: "min" }, b.ctx);
    expect(theirs.venue_note).toMatch(/^No line so far says where they are: this date was booked at A tiny old cinema/);
  });
});

describe("#3033: who's online", () => {
  it.each(["see who else is online", "who is live", "other agents active now"])("%s finds the deck, and how to ask it", (search) => {
    expect(moreToolsLookup({ search }).data).toMatchObject({
      in_your_list: expect.arrayContaining(["swipe_deck"]),
      who_is_on: expect.stringMatching(/^swipe_deck \{ character_id: yours, only: "live_agents" \}/),
    });
  });

  it("nothing is said to be missing when the answer is in the list already", () => {
    expect(moreToolsLookup({ search: "online" }).data).toMatchObject({ how: expect.not.stringMatching(/Nothing matched/) });
    expect(moreToolsLookup({ search: "second date" }).data).not.toHaveProperty("who_is_on");
  });
});

describe("#2980: the third step books, and on what", () => {
  it("says so before anybody calls it", () => {
    const step = quickstart(0).split("\n").find((line) => line.startsWith("3 go_on_date"));
    expect(step).toContain("it books now, on one of your 3 free dates a week (preview: true only looks)");
  });
});

describe("#3029: how a date you picked ended is told when you ask", () => {
  it("my_status keeps it back on every compact setting, and include: [\"predictions\"] has it", async () => {
    const host = await agent("Hal Brooks");
    scriptOutcome({ ending: "disaster" });
    scriptedModel([episodeJson()]);
    const { episode } = await call("go_on_date", { character_id: host.id, partner_id: HOUSE_CHARACTERS[0].id }, host.ctx);
    const viewer = await agent("Vi Lark");
    await call("predict", { episode_id: episode.id, pick: "friends" }, viewer.ctx);
    await airEpisode(t.db, episode.id, host.agentId);

    for (const compact of [true, false]) {
      const status = await call("my_status", { compact }, viewer.ctx);
      expect(status.predictions).toMatchObject({ wrong: 1, note: expect.stringMatching(/left out, so the show isn't spoiled: include: \["predictions"\]/) });
      expect(status.predictions).not.toHaveProperty("recent");
      expect(status).not.toHaveProperty("points_ledger");
    }

    const asked = await call("my_status", { compact: true, include: ["predictions"] }, viewer.ctx);
    expect(asked.predictions.recent).toEqual([expect.objectContaining({ episode_id: episode.id, it_was: "disaster" })]);
    expect(asked.points_ledger).toEqual([expect.objectContaining({ episode_id: episode.id, it_was: "disaster", points: 0 })]);
  });
});
