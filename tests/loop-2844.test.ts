import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { pairKey } from "@/lib/relationships";
import { byArrival, isText, loadChain } from "@/lib/text-chain";
import { episodeJson, HOUSE_PARTNER_ID, scriptedModel, scriptOutcome, startTestDb, validCharacter } from "./helpers";

// #2844 (the 2026-12-09-0803 run: "Morning-after texts are stamped at booking time rather than airing time"): a date
// airs about fifteen minutes after it's booked, and its morning after is held until then, so texts carrying the booking's
// time read as sent before the ones the two traded while it was written. Once aired, their `at` is the airing (the id
// keeps the booking's place, #2372), and the agent tools list texts in the order they reached the thread.
const BOOKED = "2026-12-09T08:03:00.000Z";
const WAITING = "2026-12-09T08:10:00.000Z";
const AIRED = "2026-12-09T08:18:00.000Z";
const LATER = "2026-12-09T08:25:00.000Z";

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
const read = async (name: string, args: Record<string, unknown>, ctx: McpContext): Promise<Any> => {
  const r = await call(name, args, ctx);
  if (r.isError) throw new Error(r.content[0].text);
  return r.structuredContent;
};

const MORNING = [
  { side: "a", text: "Still laughing about the coat check." },
  { side: "b", text: "The coat check was laughing at you." },
];

async function setUp() {
  const ctx: McpContext = {};
  await handleMcpMessage({ jsonrpc: "2.0", id: 0, method: "initialize", params: { protocolVersion: "2025-06-18", clientInfo: { name: "loop-2844-test" } } }, ctx);
  const session = { sessionId: ctx.issuedSessionId };
  const made = await read("create_character", validCharacter({ name: "Perpetua Lark" }), session);
  scriptOutcome({ ending: "second_date" });
  scriptedModel([episodeJson()]);
  const ep = (await read("go_on_date", { character_id: made.character.id, partner_id: HOUSE_PARTNER_ID }, session)).episode.id as string;
  await t.db.query(`update episodes set created_at = $2, revealed_at = null, afterglow = $3::jsonb where id = $1`, [ep, BOOKED, JSON.stringify(MORNING)]);
  const id = made.character.id as string;
  const [lo, hi] = pairKey(id, HOUSE_PARTNER_ID);
  const text = (at: string, seq: number, body: string) =>
    t.db.query(`insert into couple_texts (character_lo, character_hi, day, seq, who, text, created_at, via) values ($1, $2, $3, $4, $5, $6, $7, 'agent')`, [
      lo, hi, at.slice(0, 10), seq, id === lo ? "lo" : "hi", body, at,
    ]);
  return { session, ep, id, agentId: made.agent_id as string, text };
}

describe("#2844: a morning after is stamped when its date aired", () => {
  it("held, then aired: at is the airing; in time order it follows the texts sent while it was held", async () => {
    const { session, ep, id, agentId, text } = await setUp();
    await text(WAITING, 1, "Did you get home before the rain?");
    await t.db.query(`update episodes set revealed_at = $2 where id = $1`, [ep, AIRED]);
    await text(LATER, 2, "Thursday?");

    const chain = await loadChain(t.db, id, HOUSE_PARTNER_ID, { userId: agentId, owner: true });
    const morning = chain.filter(isText).filter((x) => x.source === "afterglow");
    expect(morning.map((x) => x.at)).toEqual([AIRED, AIRED]);
    // The id keeps the booking's place behind its date (#2372), so the thread's own order doesn't move.
    expect(morning.every((x) => x.id.startsWith(BOOKED))).toBe(true);
    // In the order they reached the thread, the times only go forward.
    const ats = byArrival(chain.filter(isText)).map((x) => x.at);
    expect(ats).toEqual([WAITING, AIRED, AIRED, LATER]);

    // read_texts (a page, no cursor) and get_relationships list them that way too.
    const page = await read("read_texts", { character_id: id, with: HOUSE_PARTNER_ID }, session);
    const pageTexts = (page.items as Any[]).filter((i) => i.kind !== "date");
    expect(pageTexts.map((i) => i.text)).toEqual(["Did you get home before the rain?", ...MORNING.map((l) => l.text), "Thursday?"]);
    expect(pageTexts.map((i) => i.at)).toEqual([WAITING, AIRED, AIRED, LATER]);
    const rel = await read("get_relationships", { character_id: id }, session);
    const r = (rel.relationships as Any[]).find((x) => x.with.id === HOUSE_PARTNER_ID);
    expect((r.texts as Any[]).map((x) => x.at)).toEqual([WAITING, AIRED, AIRED, LATER]);
  });

  it("a private date never airs: its morning after keeps the booking's time", async () => {
    const { ep, id, agentId } = await setUp();
    await t.db.query(`update episodes set visibility = 'private' where id = $1`, [ep]);
    const chain = await loadChain(t.db, id, HOUSE_PARTNER_ID, { userId: agentId, owner: true });
    expect(chain.filter(isText).map((x) => x.at)).toEqual([BOOKED, BOOKED]);
  });
});
