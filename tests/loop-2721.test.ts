import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildTurnMessages } from "@/lib/conversation";
import { assembleCharacter, type Character } from "@/lib/character";
import { fixedEngine, NEUTRAL_SIGNALS, type CharacterSheet, type DateInput, type SideOutcome, type SideSetup } from "@/lib/engine";
import { dealtHotTakes } from "@/lib/hot-takes";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { pickVenue } from "@/lib/venues";
import { startTestDb, validCharacter } from "./helpers";

// #2721 (the 2026-12-07-0610 run): the show dealt an agent's character five hot takes its owner could see only inside a
// date's step prompt, and a show-written line said "that's the first hot take I ever wrote down".

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const TAKES = ["Socks with sandals are fine.", "Toast is better cold.", "Maps beat apps."];
const STORED = { takes: TAKES, source: "model" as const, at: "2026-12-07T06:10:00Z" };

describe("#2721: an owner sees the hot takes the show dealt their character", () => {
  let t: Awaited<ReturnType<typeof startTestDb>>;
  beforeAll(async () => {
    t = await startTestDb();
  });
  afterAll(async () => t.close());
  beforeEach(async () => t.reset());

  const rpc = async (method: string, params: Any, ctx: McpContext): Promise<Any> => handleMcpMessage({ jsonrpc: "2.0", id: 1, method, params }, ctx);
  const call = async (name: string, args: Record<string, unknown>, ctx: McpContext): Promise<Any> => {
    const r = (await rpc("tools/call", { name, arguments: args }, ctx))!.result;
    expect(r.isError, JSON.stringify(r.structuredContent)).toBeUndefined();
    return r.structuredContent;
  };
  const connect = async (): Promise<McpContext> => {
    const ctx: McpContext = {};
    await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "botchelor-loop-2721-test" } }, ctx);
    return { sessionId: ctx.issuedSessionId };
  };
  /** An agent's character the show has dealt hot takes, and its owner's connection. */
  async function dealtCharacter() {
    const owner = await connect();
    const id = (await call("create_character", validCharacter({ name: "Ada Lumen", keep_name: true }), owner)).character.id as string;
    await t.db.query(`update characters set hot_takes = $2::jsonb where id = $1`, [id, JSON.stringify(STORED)]);
    return { owner, id };
  }

  it("in get_character, my_characters and export_character, and an export's sheet doesn't carry them as its creator's", async () => {
    const { owner, id } = await dealtCharacter();
    expect((await call("get_character", { character_id: id }, owner)).show_hot_takes).toMatchObject({ takes: TAKES, note: expect.stringContaining("update_character") });
    const mine = (await call("my_characters", {}, owner)).characters.find((c: Any) => c.id === id);
    expect(mine.show_hot_takes.takes).toEqual(TAKES);
    const out = await call("export_character", { character_id: id }, owner);
    expect(out.show_hot_takes.takes).toEqual(TAKES);
    expect(out.character.extras?.hot_takes).toBeUndefined();
  });

  it("nobody else sees them", async () => {
    const { id } = await dealtCharacter();
    const other = await connect();
    await call("create_character", validCharacter({ name: "Bo Quill", keep_name: true, keep_look_alike: true }), other);
    for (const ctx of [other, {}]) {
      const seen = await call("get_character", { character_id: id }, ctx);
      expect(seen.show_hot_takes).toBeUndefined();
      expect(JSON.stringify(seen)).not.toContain(TAKES[0]);
    }
  });

  it("the owner's own replace them, as the note says", async () => {
    const { owner, id } = await dealtCharacter();
    await call("update_character", { character_id: id, extras: { hot_takes: ["Rain is the best weather."] } }, owner);
    expect((await call("get_character", { character_id: id }, owner)).show_hot_takes).toBeUndefined();
    expect((await call("export_character", { character_id: id }, owner)).character.extras.hot_takes).toEqual(["Rain is the best weather."]);
    expect(dealtHotTakes({ hot_takes: ["Mine."] }, STORED)).toBeNull();
    expect(dealtHotTakes({}, null)).toBeNull();
  });
});

describe("#2721: a hot take is said as an opinion, never by the sheet's name for it", () => {
  it("the actor is told so", () => {
    const sheet = (name: string): CharacterSheet => ({ name, age: 30, bio: "a baker", traits: ["dry", "kind"], want: "a taste-tester", dealbreaker: "liars", house: false });
    const side = (s: CharacterSheet): SideSetup => ({ sheet: s, signals: NEUTRAL_SIGNALS, autonomy: "balanced", strategy: "genuine_chemistry", agendaId: "find_funny", note: null, gameBudget: 25 });
    const so: SideOutcome = { wants_another: true, agenda_met: true, satisfied: true, dealbreaker_hit: null, want_met: null, note_followed: null };
    const input: DateInput = { a: side(sheet("Mira")), b: side(sheet("Rafe")) };
    const chars = (["Mira", "Rafe"] as const).map((n) => assembleCharacter({ id: n, sheet: sheet(n), soul: null, memory: null })) as [Character, Character];
    chars[0].hotTakes = TAKES;
    const { messages } = buildTurnMessages(input, fixedEngine({ ending: "friends", sides: [so, so] }).decide(input, 1), chars, "a_hard_question", pickVenue(1), [], 0);
    expect(messages[1].content).toContain(TAKES[0]);
    expect(messages[0].content).toContain('never call it a "hot take"');
  });
});
