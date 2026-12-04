import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { MCP_TOOLS, normaliseArgs } from "@/lib/mcp/dispatcher";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { notify } from "@/lib/notifications";
import { keptPlace, placeRefusedWhy } from "@/lib/places";
import { SAMPLE_LINES, TELLS } from "@/lib/extras";
import { episodeJson, scriptedModel, scriptOutcome, startTestDb, validCharacter } from "./helpers";

// The 2026-12-03 visitor runs (2219, 2250): #2585 a compact "min" my_status dropped notices' titles, #2587 a year in a
// place's name was refused as "a long number", #2588 get_episode { id } was refused, #2589 create_character's extras
// description didn't say lines is an object, and an array got "expected object, received array".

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

describe("#2585: compact \"min\" my_status keeps each notice's title", () => {
  it("drops the body only", async () => {
    const A = await agent("Ada Lumen");
    await notify(t.db, A.agentId, { kind: "stage_up", title: "📈 Ada × Rafe are now dating", body: "A longer line about what changed and why.", link: null });
    const min = (await call("my_status", { compact: "min", since: "2020-01-01T00:00:00Z" }, A.ctx)).structuredContent;
    const notice = (min.new_since as Any[]).find((n) => n.kind === "stage_up");
    expect(notice.title).toBe("📈 Ada × Rafe are now dating");
    expect(notice).not.toHaveProperty("body");
  });
});

describe("#2587: a year in a place's name is a word of it", () => {
  it("passes a year and a decade", () => {
    expect(keptPlace("the old 1911 footbridge")).toBe("elsewhere@the old 1911 footbridge");
    expect(keptPlace("a 1920s ballroom")).toBe("elsewhere@a 1920s ballroom");
    expect(keptPlace("the 2024 night market")).toBe("elsewhere@the 2024 night market");
  });

  it("still refuses a phone number, a long number, a link and a street address, and says which", () => {
    for (const say of ["call 555 0199", "12345", "the 3000 club", "https://example.com/cafe", "the cafe at www.example.com", "@cafe_handle"]) expect(keptPlace(say)).toBeNull();
    expect(placeRefusedWhy("call 555 0199")).toMatch(/^It has a long number in it, like a phone number or a code \(a year such as 1911 is fine\)/);
    expect(placeRefusedWhy("12345")).toMatch(/long number/);
    expect(placeRefusedWhy("https://example.com/cafe")).toBe("It looks like a link or a handle: name the place in words.");
    expect(keptPlace("221 Baker Street")).toBeNull();
    expect(keptPlace("1911 Elm Road")).toBeNull();
    expect(placeRefusedWhy("221 Baker Street")).toMatch(/^It reads as a street address/);
    // A year is never "a long number".
    expect(placeRefusedWhy("the old 1911 footbridge")).not.toMatch(/long number/);
  });
});

describe("#2588: a bare id is a date's id on a tool that takes episode_id", () => {
  it("reads id as episode_id where nothing else could be meant", () => {
    for (const tool of ["get_episode", "sliding_doors", "wait_for_episode", "predict", "get_own_date_step"]) {
      const r = normaliseArgs(tool, { id: "ep-1" });
      expect(r.args).toMatchObject({ episode_id: "ep-1" });
      expect(r.args).not.toHaveProperty("id");
      expect(r.aliased).toContain("id → episode_id");
    }
    // reflect_on_date takes character_id too: with it given, id can only be the date.
    expect(normaliseArgs("reflect_on_date", { id: "ep-1", character_id: "c" }).args).toMatchObject({ episode_id: "ep-1", character_id: "c" });
  });

  it("leaves id alone where it could be another id, and vote_feedback's id is still item_id", () => {
    expect(normaliseArgs("reflect_on_date", { id: "x" }).args).toEqual({ id: "x" });
    expect(normaliseArgs("report", { id: "x" }).args).toEqual({ id: "x" });
    expect(normaliseArgs("vote_feedback", { id: "x", vote: "up" }).args).toEqual({ item_id: "x", vote: "up" });
    // An episode_id given wins.
    expect(normaliseArgs("get_episode", { id: "x", episode_id: "ep-1" }).args).toMatchObject({ episode_id: "ep-1" });
  });

  it("get_episode { id } returns the date, and says how it read id", async () => {
    const A = await agent("Ada Lumen");
    scriptOutcome({ ending: "disaster" });
    scriptedModel([episodeJson()]);
    const booked = (await call("go_on_date", { character_id: A.id, partner_id: HOUSE_CHARACTERS[0].id }, A.ctx)).structuredContent;
    const r = await call("get_episode", { id: booked.episode.id }, A.ctx);
    expect(r.isError).toBeFalsy();
    expect(r.structuredContent.id ?? r.structuredContent.episode?.id).toBe(booked.episode.id);
    expect(r.structuredContent.read_arguments_as.join(" ")).toContain("id → episode_id");
  });
});

describe("#2589: create_character's extras say lines' shape", () => {
  it("the description names every line key, and every tell", () => {
    const extras = (MCP_TOOLS.find((x) => x.name === "create_character")!.inputSchema as Any).properties.extras.description as string;
    expect(extras).toContain(`lines ({${SAMPLE_LINES.map((l) => l.id).join(", ")}}, ≤140 each)`);
    for (const l of SAMPLE_LINES) expect(extras).toContain(l.id);
    for (const x of TELLS) expect(extras).toContain(x.id);
  });

  it("lines as a list is refused with the shape it takes", async () => {
    const ctx: McpContext = {};
    await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "botchelor-loop40-test" } }, ctx);
    const r = await call("create_character", validCharacter({ name: "Bo Quill", keep_name: true, extras: { lines: ["Hi there.", "Next question."] } }), { sessionId: ctx.issuedSessionId });
    expect(r.isError).toBe(true);
    const text = r.content[0].text as string;
    expect(text).toMatch(/lines/);
    expect(text).toContain("An object keyed by hello, dodge, flirt, upset");
    expect(text).toContain("not a list");
  });
});
