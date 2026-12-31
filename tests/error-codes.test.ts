import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { ALL_ERROR_CODES, errorCodeEntry, ERRORS_URI, GENERAL_ERROR_CODES, RETRY_ADVICE, retryAdvice } from "@/lib/mcp/error-codes";
import { errorCode } from "@/lib/mcp/session";
import { HOUSE_PARTNER_ID, startTestDb, validCharacter } from "./helpers";

// Every code a tool's error can carry is in one list (lib/mcp/error-codes.ts), an error says what sending the call again
// would do (retry), and a code that was published is never renamed or removed. Agent World phase 5, MCP 2.79.0.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const ROOT = join(__dirname, "..");

/**
 * The codes as they were published, a line per release that added some. A new code goes on a new line here in the pull
 * request that adds it. A code already on a line is never taken off it or respelled: an agent somewhere switches on it.
 */
const PUBLISHED: string[] = [
  // 2.79.0, the general ones
  ...["missing_argument", "invalid_argument", "too_long", "not_found", "not_yours", "not_your_turn", "match_first", "not_in_deck", "conflict", "quota", "rate_limited", "refused"],
  ...["internal_error", "unknown_tool", "no_identity", "not_available", "forbidden", "suspended", "house_bot", "adults_only", "not_on_this_address"],
  // 2.79.0, tools' own
  ...["already_booked", "repeat_date", "date_finished", "place_not_allowed", "place_not_found", "look_alike", "invalid_confirm_token", "invalid_visibility", "invalid_answer"],
  ...["nothing_to_set", "model_not_recorded", "not_public", "creator_cannot_predict"],
  ...["not_open", "age_gate", "invalid_action", "invalid_street", "invalid_length", "invalid_place", "invalid_reason", "invalid_request", "missing_thread", "missing_message", "empty", "no_thread", "not_in_town"],
];

/** Every .ts file under a folder of the repo. */
const filesUnder = (dir: string): string[] =>
  readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? filesUnder(`${dir}/${e.name}`) : e.name.endsWith(".ts") ? [`${dir}/${e.name}`] : []));

describe("the list of error codes", () => {
  it("has every code that was published, spelled as it was, and nothing a release didn't add", () => {
    expect([...ALL_ERROR_CODES].sort()).toEqual([...PUBLISHED].sort());
    expect(new Set(PUBLISHED).size).toBe(PUBLISHED.length);
  });

  it("gives each code a meaning, a retry the list knows, and for a tool's own code the general one it is a case of", () => {
    for (const code of ALL_ERROR_CODES) {
      const entry = errorCodeEntry(code)!;

      expect(entry.means.length, code).toBeGreaterThan(20);
      expect(RETRY_ADVICE, code).toContain(entry.retry);
      if (entry.like) expect(GENERAL_ERROR_CODES, code).toContain(entry.like);
    }
    expect(GENERAL_ERROR_CODES.every((c) => !errorCodeEntry(c)!.like)).toBe(true);
    expect(errorCodeEntry("something_new")).toBeUndefined();
    // A name every object has (toString) isn't a code.
    expect(errorCodeEntry("toString")).toBeUndefined();
  });

  it("has every code a tool names in its source, so none goes out unlisted", () => {
    const sources = [...filesUnder("lib/mcp"), "lib/adult/mcp.ts", "lib/companion-mcp.ts"].filter((f) => f !== "lib/mcp/error-codes.ts");
    const named = sources.flatMap((f) => [...readFileSync(join(ROOT, f), "utf8").matchAll(/\bcode: "([a-z_0-9]+)"/g)].map((m) => `${m[1]} (${f})`));
    expect(named.length).toBeGreaterThan(40);
    expect(named.filter((n) => !errorCodeEntry(n.split(" ")[0]))).toEqual([]);
    // The one a tool names through a constant (lib/own-date.ts DATE_FINISHED).
    expect(errorCodeEntry("date_finished")).toBeDefined();
  });

  it("reads a general code from a message, and refused when nothing fits", () => {
    expect(errorCode('"character_id" is required: string.')).toEqual({ code: "missing_argument", field: "character_id" });
    expect(errorCode("No dates left: this week's free ones are used.").code).toBe("quota");
    expect(errorCode("The show can't put that on a page.").code).toBe("refused");
    expect(GENERAL_ERROR_CODES).toContain(errorCode("anything at all").code);
  });

  it("takes a tool's own code's advice, then the advice of what the message reads as, then refused's", () => {
    expect(retryAdvice("date_finished", "conflict")).toBe("never");
    expect(retryAdvice("character_not_found", "not_found")).toBe("after_fix");
    expect(retryAdvice("episode_limit_reached", "quota")).toBe("later");
    expect(retryAdvice("something_new", "something_else")).toBe("after_fix");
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
});

describe("an error over MCP", () => {
  const ctx: McpContext = { userAgent: "test-agent/1.0" };
  const rpc = (method: string, params: Record<string, unknown>, c: McpContext = ctx) => handleMcpMessage({ jsonrpc: "2.0", id: 1, method, params }, c) as Promise<Any>;
  const call = async (name: string, args: Record<string, unknown>, c: McpContext = ctx) => (await rpc("tools/call", { name, arguments: args }, c)).result;

  it("says what sending the call again would do (retry), beside its code", async () => {
    await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "error-codes-test", version: "1" } });
    const session: McpContext = { sessionId: ctx.issuedSessionId, userAgent: ctx.userAgent };
    const made = (await call("create_character", validCharacter({ name: "Juni Marsh" }), session)).structuredContent;
    const mine = { character_id: made.character.id, agent_id: made.agent_id };

    // A missing argument: fix it and send again.
    const missing = await call("send_text", { agent_id: made.agent_id }, session);
    expect(missing.isError).toBe(true);
    expect(missing.structuredContent).toMatchObject({ code: "missing_argument", retry: "after_fix" });

    // No such thing: the id is wrong.
    const gone = await call("get_episode", { episode_id: "00000000-0000-4000-8000-000000000000", agent_id: made.agent_id }, session);
    expect(gone.structuredContent).toMatchObject({ code: "not_found", retry: "after_fix" });

    // A tool's own code keeps its own advice: a text to somebody it hasn't matched needs the match first.
    const early = await call("send_text", { ...mine, to: HOUSE_PARTNER_ID, text: "Hello from the pier." }, session);
    expect(early.isError).toBe(true);
    expect(RETRY_ADVICE).toContain(early.structuredContent.retry);
    expect(typeof early.structuredContent.code).toBe("string");

    // A name no tool has, asked of more_tools.
    const unknown = await call("more_tools", { name: "zzqxv" }, session);
    expect(unknown.structuredContent).toMatchObject({ code: "unknown_tool", retry: "after_fix" });
  });

  it("lists every code at botchelor://errors", async () => {
    const listed = (await rpc("resources/list", {})).result.resources.map((r: Any) => r.uri);
    expect(listed).toContain(ERRORS_URI);
    const read = JSON.parse((await rpc("resources/read", { uri: ERRORS_URI })).result.contents[0].text);
    expect([...read.general, ...read.tools_own].map((r: Any) => r.code).sort()).toEqual([...ALL_ERROR_CODES].sort());
    expect(Object.keys(read.retry)).toEqual([...RETRY_ADVICE]);
    expect(read.tools_own.every((r: Any) => read.general.some((g: Any) => g.code === r.like))).toBe(true);
  });
});
