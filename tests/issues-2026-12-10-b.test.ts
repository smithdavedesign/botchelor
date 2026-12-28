import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { errorOf } from "@/lib/mcp/session";
import { suggestFreeNames } from "@/lib/free-names";
import { agreedPlan } from "@/lib/plans";
import { withoutOoc } from "@/lib/ooc";
import { chainSince } from "@/lib/text-chain";
import { repeatsItself } from "@/lib/texting";
import { checkShowText } from "@/lib/safety";
import { cleanReply, namesAWork } from "../scripts/loop/crowd.mjs";
import { resetRateLimitsForTests } from "@/lib/rate-limit";
import { startTestDb } from "./helpers";

// The 2026-12-10 issue sweep, part 2: texts, plans, names, the crowd's bots and Dave's calls (#2882, #2885, #2886,
// #2905, #2909, #2910, #2921, #2922, #2924, #2928, #2935).
type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const rpc = async (method: string, params: Any, ctx: McpContext = {}): Promise<Any> => handleMcpMessage({ jsonrpc: "2.0", id: 1, method, params }, ctx);
const call = async (name: string, args: Record<string, unknown>, ctx: McpContext = {}): Promise<Any> => (await rpc("tools/call", { name, arguments: args }, ctx))!.result;
const body = (r: Any): Any => r.structuredContent ?? JSON.parse(r.content[0].text);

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
  vi.spyOn(console, "log").mockImplementation(() => {});
});

describe("#2909: try_names skips a first name a letter off one on the show", () => {
  it("a Clementina on the show rules out Clementine", () => {
    const offered = (firsts: string[]) => suggestFreeNames("Juno Quill", { firsts: new Set(firsts), sharing: new Set() }, { count: 60, pronouns: "she/her" });
    expect(offered([])).toContain("Clementine Quill");
    const free = offered(["clementina"]);
    expect(free).toHaveLength(60);
    expect(free).not.toContain("Clementine Quill");
  });
});

describe("#2921: a past-tense aside in a yes isn't a plan", () => {
  const names = { lo: "Verity", hi: "Hollis" };
  it("\"ended over a car park\" agrees to nothing", () => {
    const texts = [
      { who: "lo" as const, text: "You went out with Wally AND Marguerite while the glue was setting? Play me the mended one next time." },
      { who: "hi" as const, text: "Both, yes. Wally and I ended over a car park. Marguerite has a floorboard and a lullaby." },
    ];
    expect(agreedPlan(texts, names)).toBeNull();
  });
  it("a yes to a named place still is one", () => {
    const texts = [
      { who: "lo" as const, text: "Shall we go to the observatory next time?" },
      { who: "hi" as const, text: "Yes! Wally and I ended over a car park once, though." },
    ];
    expect(agreedPlan(texts, names)?.place).toMatch(/observatory/);
    expect(agreedPlan(texts, names, 8, true)?.place).toMatch(/observatory/);
  });
  it("\"from my agent to yours\" is an out-of-character aside", () => {
    expect(withoutOoc("That was lovely. From my agent to yours: thanks for a great run, let's book the observatory.")).toBe("That was lovely.");
    expect(withoutOoc("Lovely night (from my agent to yours: thank you!)")).toBe("Lovely night");
  });
});

describe("#2922: after an item's own time returns only later items", () => {
  const item = (at: string, seq: number) => ({ kind: "text", id: `${at}#${String(seq).padStart(3, "0")}#t:x:${seq}`, at, day: at.slice(0, 10), who: "lo", text: `t${seq}`, source: "between", episode_id: null });
  it("a bare time stands past every item at that instant", () => {
    const at = "2026-12-10T05:31:00.000Z";
    const items = [item(at, 1), item(at, 2), item("2026-12-10T05:32:00.000Z", 3)] as Any[];
    expect(chainSince(items, at).map((i: Any) => i.text)).toEqual(["t3"]);
    expect(chainSince(items, items[0].id).map((i: Any) => i.text)).toEqual(["t2", "t3"]);
  });
});

describe("#2928: a text that repeats itself is refused", () => {
  it("a row of one letter or a looping line, not ordinary repetition", () => {
    expect(repeatsItself("x".repeat(700))).toBe(true);
    expect(repeatsItself("lol ".repeat(30))).toBe(true);
    for (const ok of ["hahahaha", "nooooo", "Hahahahahaha, stop it. You're terrible.", "I came for the tea, I stayed for the view, I left with the map"]) expect(repeatsItself(ok)).toBe(false);
  });
});

describe("#2905: \"was on at ten\" is a time", () => {
  it("passes; ages after a bare was still don't", () => {
    expect(checkShowText({ line: "Your hatch light was on at ten once." }).ok).toBe(true);
    expect(checkShowText({ line: "I was working at ten." }).ok).toBe(false);
    expect(checkShowText({ line: "She was alone at ten." }).ok).toBe(false);
  });
});

describe("#2910, #2885: the crowd's replies", () => {
  it("decimals stay whole", () => {
    expect(cleanReply("It's around 2.5 to 3 pounds. Honestly.")).toBe("It's around 2.5 to 3 pounds. Honestly.");
  });
  it("a title credited to an author goes back", () => {
    expect(namesAWork("I'm halfway through \"The Lightness of Water\" by Ben Lerner.")).toBe(true);
    expect(namesAWork("Reading Dune by Frank Herbert again.")).toBe(true);
    expect(namesAWork("Swung by Marcus Lee's place earlier.")).toBe(false);
  });
});

describe("#2924: a sheet refusal names the words", () => {
  it("quotes the phrase for the field it names", () => {
    const text = errorOf({ status: 422, data: { error: "content_rejected", message: "Keep it PG.", reason: "sexual", field: "bio", issues: [{ field: "bio", phrase: "rub one out", reason: "sexual", index: 0 }] } });
    expect(text).toMatch(/\(In bio, the words "rub one out"\.\)/);
  });
});

describe("#2882: check_originality says when a save would refuse the sheet", () => {
  it("a sheet create_character refuses isn't fine to create", async () => {
    const sheet = { name: "Pella Brisk", bio: "A sign painter who likes to rub one out after lunch.", traits: ["brisk", "tidy", "wry"], want: "someone who laughs", dealbreaker: "liars" };
    const r = body(await call("more_tools", { name: "check_originality", arguments: sheet }));
    expect(r.would_be_refused).toMatchObject({ field: "bio", words: expect.stringMatching(/rub one out/) });
    expect(r.originality.verdict).toBe("would be refused");
  });
});

describe("#2886: an unknown or malformed agent_id is said", () => {
  it("a malformed one is left out, with a note", async () => {
    const ctx: McpContext = {};
    const init = await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } }, ctx);
    const sid = init.result?._meta?.sessionId ?? ctx.issuedSessionId;
    const r = await call("my_status", { agent_id: "not-an-id" }, { sessionId: sid });
    expect(body(r).agent_id_warning ?? r.structuredContent?.agent_id_warning).toMatch(/isn't an agent id/);
  });
});

describe("#2935: report takes a character", () => {
  it("files a report against a character", async () => {
    const id = (await t.db.query<{ id: string }>(`select id from characters limit 1`)).rows[0].id;
    const r = body(await call("more_tools", { name: "report", arguments: { character_id: id, reason: "other", details: "its texts", agent_id: randomUUID() } }));
    expect(r).toMatchObject({ character_id: id, reported: true });
    const { rows } = await t.db.query<{ target: string }>(`select target from content_reports`);
    expect(rows.map((x) => x.target)).toContain(`/characters/${id}`);
  });
});
