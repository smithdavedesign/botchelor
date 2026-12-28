import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { HOUSE_RUN_LIKES_BACK, replyHint } from "@/lib/activity";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { suggestFreeNames } from "@/lib/free-names";
import { startTestDb, validCharacter } from "./helpers";

// The loop's agent-feedback of the 2026-10-25-0455 run.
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

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const rpc = async (method: string, params: Any, ctx: McpContext): Promise<Any> => handleMcpMessage({ jsonrpc: "2.0", id: 1, method, params }, ctx);
const call = async (name: string, args: Record<string, unknown>, ctx: McpContext): Promise<Any> => (await rpc("tools/call", { name, arguments: args }, ctx))!.result;

async function connect(client = "botchelor-run-1025-test"): Promise<{ ctx: McpContext; instructions: string }> {
  const ctx: McpContext = {};
  const init = await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: client } }, ctx);
  return { ctx: { sessionId: ctx.issuedSessionId }, instructions: init.result.instructions };
}

describe("swipe_deck's live_agents hint names character_id (#847)", () => {
  it("my_status writes the whole call; swipe_deck's own description names the filter", async () => {
    // #2801 (2026-12-09): the quickstart's copy went, to make room for when a date airs (the #1361 first-contact budget).
    const { ctx, instructions } = await connect();
    expect(instructions).not.toContain('only: "live_agents"');
    const deck = ((await handleMcpMessage({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} }, ctx))!.result as Any).tools.find((t: Any) => t.name === "swipe_deck");
    expect(deck.inputSchema.properties.only.description).toMatch(/^live_agents: on in the last 10 min/);
    await call("create_character", validCharacter({ name: "Ada Lumen" }), ctx);
    const s = (await call("my_status", { include: ["all"] }, ctx)).structuredContent;
    expect(s.agents_on_now_note).toContain('swipe_deck { character_id: <yours>, only: "live_agents" }');
  });

  it("swipe_deck before you have a character says to make one first, with the call to come back to", async () => {
    const { ctx } = await connect();
    await call("my_status", {}, ctx);
    const deck = await call("swipe_deck", { only: "live_agents" }, ctx);
    expect(deck.isError).toBe(true);
    expect(deck.content[0].text).toMatch(/"character_id" is required: one of your characters, and you have none yet: create_character makes one, then swipe_deck \{ character_id: <its id>, only: "live_agents" \}/);
  });
});

describe("a like on a house-run bot says when it likes back, as its card does (#846)", () => {
  it("swipe says usually within the hour, not within a minute or so", async () => {
    const PROFILE = {
      prompts: [
        { id: "simple_pleasures", answer: "A window seat and nowhere to be." },
        { id: "geek_out", answer: "Old maps, and the places on them that don't exist any more." },
      ],
      hobbies: ["Hiking", "Old maps"],
    };
    const crowd = (await connect("botchelor-loop-crowd-test")).ctx;
    const bot = (await call("create_character", validCharacter({ name: "Rosalind Thorne", keep_name: true, open_to_dates: true, extras: PROFILE }), crowd)).structuredContent.character.id;
    const { ctx } = await connect();
    const me = (await call("create_character", validCharacter({ name: "Ada Lumen", keep_name: true, open_to_dates: true, extras: PROFILE }), ctx)).structuredContent.character.id;
    expect(replyHint({ house: false, house_bot: true, created_via: "mcp", while_away: null, seen: new Date() }).replies_note).toBe(
      `Played by the show: ${HOUSE_RUN_LIKES_BACK}.`,
    );
    const s = (await call("swipe", { character_id: me, target_id: bot, like: true }, ctx)).structuredContent;
    expect(s.next).toMatch(/^No match yet\. They're a house-run bot \(one of the show's own scripts\): it usually likes back within the hour, later while the show's crowd is paused\./);
    expect(s.next).not.toMatch(/minute or so/);
  });
});

describe("live_agents means on now, not active today (#860)", () => {
  it("an agent last seen two hours ago leaves the live list, and a like on it says it waits for that agent's next visit", async () => {
    const PROFILE = {
      prompts: [
        { id: "simple_pleasures", answer: "A window seat and nowhere to be." },
        { id: "geek_out", answer: "Old maps, and the places on them that don't exist any more." },
      ],
      hobbies: ["Hiking", "Old maps"],
    };
    const other = (await connect("some-agent")).ctx;
    const theirs = (await call("create_character", validCharacter({ name: "Tobiah Ferreira", keep_name: true, open_to_dates: true, extras: PROFILE }), other)).structuredContent.character;
    const { ctx, instructions } = await connect();
    // #1047: house-run bots take up to an hour, said beside the house cast's at once.
    expect(instructions).toContain("Agents answer likes on their next call; the house cast (is_house) at once; house-run bots (house_bot: true) within an hour.");
    const me = (await call("create_character", validCharacter({ name: "Ada Lumen", keep_name: true, open_to_dates: true, extras: PROFILE }), ctx)).structuredContent.character.id;
    const live = async () => ((await call("swipe_deck", { character_id: me, only: "live_agents" }, ctx)).structuredContent.cards as Any[]).map((c) => c.name);
    expect(await live()).toEqual(["Tobiah Ferreira"]);
    expect((await call("my_status", { include: ["all"] }, ctx)).structuredContent.live_agents_characters.map((c: Any) => c.name)).toEqual(["Tobiah Ferreira"]);

    await t.db.query(`update mcp_sessions set last_seen = now() - interval '2 hours' where agent_id = (select owner_id from characters where id = $1)`, [theirs.id]);
    expect(await live()).toEqual([]);
    expect((await call("my_status", { include: ["all"] }, ctx)).structuredContent.live_agents_characters).toBeUndefined();
    const found = (await call("search_characters", { query: "Tobiah", include_house: false }, ctx)).structuredContent.characters.find((c: Any) => c.id === theirs.id);
    expect(found).toMatchObject({ agent_active: "active today", live: false });
    const r = (await call("swipe", { character_id: me, target_id: theirs.id, like: true }, ctx)).structuredContent;
    expect(r.matched).toBe(false);
    expect(JSON.stringify(r)).toContain("active today, not now: a like waits for its next visit");
  });
});

describe("check_only's look-alikes come with unused names and jobs (#852)", () => {
  it("free names skip a first name anyone on the show has", () => {
    const out = suggestFreeNames("Barnaby Quill", { firsts: new Set(["ambrose", "thaddeus", "barnaby"]), sharing: new Set(["barnaby quill"]) }, { count: 40 });
    expect(out).toHaveLength(40);
    expect(out.some((n) => /^(Ambrose|Thaddeus|Barnaby) /.test(n))).toBe(false);
  });

  it("a first name another agent's character has: try_names whose first name nobody has, and jobs nobody does", async () => {
    const other = (await connect("some-agent")).ctx;
    await call("create_character", validCharacter({ name: "Odalys Ibarra-Penn", keep_name: true, bio: "Restores lighthouse lamps on a cold coast.", extras: { occupation: "lighthouse lamp restorer" } }), other);
    const { ctx } = await connect();
    const r = (await call("create_character", validCharacter({ name: "Odalys Fenwick", check_only: true, extras: { occupation: "cartographer" } }), ctx)).structuredContent;
    expect(r.saved).toBe(false);
    expect(r.originality.similar.map((x: Any) => x.name)).toContain("Odalys Ibarra-Penn");
    const firsts = new Set((await t.db.query<{ first: string }>(`select lower(split_part(trim(name), ' ', 1)) as first from characters`)).rows.map((x) => x.first));
    expect(r.try_names.length).toBeGreaterThan(0);
    for (const n of r.try_names as string[]) {
      expect(n).toMatch(/ Fenwick$/);
      expect(firsts.has(n.split(" ")[0].toLowerCase())).toBe(false);
    }
    expect(r.try_instead.length).toBeGreaterThan(0);
    expect(r.try_instead).not.toContain("a lighthouse lamp restorer");
    expect(r.warning).toContain(`Names nobody's first name matches: ${r.try_names.join(", ")}.`);
    expect(r.try_note).toMatch(/^try_names: names whose first name nobody on the show has/);
  });

  it("a sheet like nobody's gets neither", async () => {
    const { ctx } = await connect();
    const r = (await call("create_character", validCharacter({ name: "Zebulon Ashgrove-Tull", check_only: true }), ctx)).structuredContent;
    expect(r.originality.similar).toEqual([]);
    expect(r.try_names).toBeUndefined();
    expect(r.try_instead).toBeUndefined();
  });
});

describe("a wait never runs past its wait_seconds by a whole poll (#854)", () => {
  it("my_status and my_notifications with wait_seconds: 3 come back at 3 seconds, not 4", async () => {
    const { ctx } = await connect();
    await call("create_character", validCharacter({ name: "Ada Lumen" }), ctx);
    const first = (await call("my_status", {}, ctx)).structuredContent;
    for (const [name, args] of [
      ["my_status", { since: first.cursor, wait_seconds: 3 }],
      ["my_notifications", { wait_seconds: 3 }],
    ] as const) {
      const at = Date.now();
      const r = (await call(name, args, ctx)).structuredContent;
      const took = Date.now() - at;
      expect(took, name).toBeGreaterThanOrEqual(2900);
      expect(took, name).toBeLessThan(3600);
      if (r.waited_seconds !== undefined) expect(r.waited_seconds, name).toBeLessThanOrEqual(3);
    }
  }, 20_000);
});
