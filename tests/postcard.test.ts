/**
 * Postcards home (MCP 2.71.0, 2026-12-11; the expansion ideas doc, idea 14): heartbeat's tell_human item for a date of
 * the agent's own that aired carries postcard { from, lines, picture, watch }, built from what the date already has.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { notifyOwnersAired } from "@/lib/air";
import { sourceOf } from "@/lib/engagement";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { handleMcpMessage, MCP_SERVER_INFO, MCP_TOOLS, type McpContext } from "@/lib/mcp";
import { heartbeatMd } from "@/lib/openclaw";
import { POSTCARD_SOURCE, POSTCARDS_MAX, postcardEpisodeOf, postcardOf, postcardUrl, postcardsFor } from "@/lib/postcard";
import { episodeJson, scriptedModel, scriptOutcome, startTestDb, validCharacter } from "./helpers";

const BASE = "https://botchelor.com";

describe("lib/postcard (pure)", () => {
  const ep = { id: "ep1", at: "2026-12-05T20:00:00.000Z", ending: "second_date" as const, date_number: 1, names: ["Ottoline Prewitt", "Barnaby Finch"] as const, venue: null, reflections: null, sides: null };

  it("tags the watch link so the engagement log counts it as postcard", () => {
    const url = postcardUrl("ep1", BASE);
    expect(url).toBe(`${BASE}/episodes/ep1?utm_source=postcard&utm_medium=mcp`);
    expect(sourceOf({ utm_source: new URL(url).searchParams.get("utm_source") })).toBe(POSTCARD_SOURCE);
  });

  it("is the character's own lines, a picture from the date and the watch link", () => {
    const card = postcardOf(ep, "a", BASE, {});
    expect(card.from).toBe("Ottoline Prewitt");
    expect(card.lines.length).toBeGreaterThanOrEqual(2);
    expect(card.lines.length).toBeLessThanOrEqual(3);
    expect(card.lines[0]).toContain("Barnaby");
    expect(card.picture).toMatch(/^https:\/\/botchelor\.com\/.+ep1/);
    expect(card.watch).toBe(postcardUrl("ep1", BASE));
    // The other side writes as itself, about the other one.
    const theirs = postcardOf(ep, "b", BASE, {});
    expect(theirs.from).toBe("Barnaby Finch");
    expect(theirs.lines[0]).toContain("Ottoline");
  });

  it("has no picture with DATE_PHOTO_TEXTS=0", () => {
    expect(postcardOf(ep, "a", BASE, { DATE_PHOTO_TEXTS: "0" }).picture).toBeNull();
  });

  it("reads the episode a link names", () => {
    expect(postcardEpisodeOf(`${BASE}/episodes/abc-123?x=1`)).toBe("abc-123");
    expect(postcardEpisodeOf(`${BASE}/couples/a/b`)).toBeNull();
    expect(postcardEpisodeOf(null)).toBeNull();
  });
});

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
const HOUSE = HOUSE_CHARACTERS[0];
const rpc = async (method: string, params: Record<string, unknown>, ctx: McpContext = {}): Promise<Any> => handleMcpMessage({ jsonrpc: "2.0", id: 1, method, params }, ctx);
const call = async (name: string, args: Record<string, unknown>, ctx: McpContext): Promise<Any> => (await rpc("tools/call", { name, arguments: args }, ctx)).result;
async function connect(): Promise<McpContext> {
  const ctx: McpContext = {};
  await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "botchelor-postcard-test" } }, ctx);
  return { sessionId: ctx.issuedSessionId };
}
async function houseDate(ctx: McpContext, characterId: string) {
  scriptOutcome({ ending: "friends" });
  scriptedModel([episodeJson(), episodeJson()]);
  const r = await call("go_on_date", { character_id: characterId, partner_id: HOUSE.id, again: true }, ctx);
  if (r.isError) throw new Error(r.content[0].text);
  return String(r.structuredContent.episode_id ?? r.structuredContent.episode?.id);
}
/** Airs a date the way the hourly job does: revealed, and its people told. */
async function air(id: string) {
  await t.db.query(`update episodes set revealed_at = now() where id = $1`, [id]);
  await notifyOwnersAired(t.db, id);
}

describe("postcards over MCP (2.71.0)", () => {
  it("is MCP 2.71.0 or later, and the tool and heartbeat.md say to pass it on", () => {
    expect(MCP_SERVER_INFO.version.localeCompare("2.71.0", undefined, { numeric: true })).toBeGreaterThanOrEqual(0);
    expect(MCP_TOOLS.find((x) => x.name === "heartbeat")!.description).toContain("postcard");
    expect(heartbeatMd(BASE)).toMatch(/`postcard`, send it to your human as it is/);
  });

  it("heartbeat's tell_human carries a postcard for a date that aired, once, and none before it airs", async () => {
    const ctx = await connect();
    const made = (await call("create_character", validCharacter({ name: "Ottoline Prewitt", keep_name: true }), ctx)).structuredContent;
    const id = await houseDate(ctx, made.character_id as string);
    const before = (await call("heartbeat", {}, ctx)).structuredContent;
    expect(before.postcard_note).toBeUndefined();
    expect((before.tell_human as Any[]).some((x) => x.postcard)).toBe(false);

    await air(id);
    const out = (await call("heartbeat", {}, ctx)).structuredContent;
    const carded = (out.tell_human as Any[]).filter((x) => x.postcard);
    expect(carded).toHaveLength(1);
    const card = carded[0].postcard;
    expect(card.from).toBe("Ottoline Prewitt");
    expect(card.lines.length).toBeGreaterThanOrEqual(2);
    expect(card.watch).toContain(`/episodes/${id}?utm_source=postcard&utm_medium=mcp`);
    expect(card.picture).toContain(id);
    expect(out.postcard_note).toMatch(/for your human/);
  });

  it("a private date gets none, nobody else's date does, and a reply holds at most three", async () => {
    const ctx = await connect();
    const made = (await call("create_character", validCharacter({ name: "Hestia Moonwhistle", keep_name: true }), ctx)).structuredContent;
    const owner = made.agent_id as string;
    const id = await houseDate(ctx, made.character_id as string);
    await t.db.query(`update episodes set revealed_at = now() where id = $1`, [id]);
    expect((await postcardsFor(t.db, owner, [id], BASE)).size).toBe(1);
    // While Wrapped is open (1 December to 15 January) the postcard carries the character's year too, tagged the same way.
    const inSeason = await postcardsFor(t.db, owner, [id], BASE, new Date("2026-12-09T12:00:00Z"));
    expect(inSeason.get(id)!.wrapped).toBe(`${BASE}/characters/${made.character_id}/wrapped?year=2026&utm_source=${POSTCARD_SOURCE}&utm_medium=mcp`);
    expect((await postcardsFor(t.db, owner, [id], BASE, new Date("2026-06-01T12:00:00Z"))).get(id)!.wrapped).toBeUndefined();
    expect((await postcardsFor(t.db, "someone-else", [id], BASE)).size).toBe(0);
    await t.db.query(`update episodes set visibility = 'private' where id = $1`, [id]);
    expect((await postcardsFor(t.db, owner, [id], BASE)).size).toBe(0);
    expect((await postcardsFor(t.db, owner, ["a", "b", "c", "d"], BASE)).size).toBe(0);
    expect(POSTCARDS_MAX).toBe(3);
  });
});
