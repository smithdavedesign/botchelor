import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { moreToolsLookup, unwrapMoreTools } from "@/lib/mcp/dispatcher";
import { argValues } from "@/lib/mcp/guide";
import { toolProps } from "@/lib/mcp/args";
import { withLive } from "@/lib/mcp/heartbeat";
import { twoAgentHeadsUp } from "@/lib/mcp/heads-up";
import { doneCalls, minReply, statusTimeoutReply } from "@/lib/mcp/replies";
import { callArgs, callsTool } from "@/lib/mcp/tools/shared";
import { whenWords } from "@/lib/mcp/tools/texts";
import { resetRateLimitsForTests } from "@/lib/rate-limit";
import { startTestDb } from "./helpers";

// The 2026-12-10 issue sweep, part 1: MCP replies and tool wording (#2883, #2887, #2889, #2890, #2892, #2899, #2900,
// #2901, #2907, #2917, #2920, #2925, #2929, #2930, #2932, #2933, #2934, #2936, #2937, #2939).
type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const rpc = async (method: string, params: Any, ctx: McpContext = {}): Promise<Any> => handleMcpMessage({ jsonrpc: "2.0", id: 1, method, params }, ctx);
const call = async (name: string, args: Record<string, unknown>, ctx: McpContext = {}): Promise<Any> => (await rpc("tools/call", { name, arguments: args }, ctx))!.result;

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

describe("#2883: the cheat sheet says exactly three traits", () => {
  it("a list whose floor and ceiling meet reads as exactly N", () => {
    expect(argValues(toolProps("create_character").traits)).toMatch(/exactly 3 items/);
    expect(argValues(toolProps("create_character").traits)).not.toMatch(/≤3/);
  });
});

describe("#2887, #2934: more_tools", () => {
  it("a name alone runs a read-only tool that takes no arguments, and shows any other with not_run first", () => {
    expect(unwrapMoreTools({ name: "rate_limits" })).toMatchObject({ name: "rate_limits", arguments: {} });
    expect(unwrapMoreTools({ name: "feedback_board" })).toBeNull();
    const shown = moreToolsLookup({ name: "feedback_board" }).data as Any;
    expect(Object.keys(shown)[0]).toBe("not_run");
    expect(shown.not_run).toMatch(/^Not run: send arguments: \{\} to run feedback_board/);
  });

  it("everyday words for messaging find send_text", () => {
    const found = moreToolsLookup({ search: "tell the other agent something" }).data as Any;
    expect(found.in_your_list).toContain("send_text");
  });

  it("arguments as a JSON string are read as its object; anything else that isn't an object runs nothing", () => {
    const parsed = unwrapMoreTools({ name: "browse_episodes", arguments: '{"open": true}' });
    expect(parsed).toMatchObject({ name: "browse_episodes", arguments: { open: true } });
    expect(parsed!.read_as.join(" ")).toMatch(/JSON string/);
    for (const bad of ["open=true", "[]", "nonsense", 5, ["open"]]) {
      expect(unwrapMoreTools({ name: "go_on_date", arguments: bad })).toBeNull();
      const out = moreToolsLookup({ name: "go_on_date", arguments: bad });
      expect(out.code).toBe("invalid_argument");
      expect(out.error).toMatch(/^Not run: arguments must be an object/);
    }
    // null and "" stay "no arguments".
    expect(moreToolsLookup({ name: "go_on_date", arguments: null }).error).toBeUndefined();
  });

  it("through the server: a string of arguments runs with them, an unparsable one runs nothing", async () => {
    const ran = await call("more_tools", { name: "browse_episodes", arguments: '{"open": true}' });
    expect(ran.isError).toBeFalsy();
    const refused = await call("more_tools", { name: "go_on_date", arguments: "character_id=x" });
    expect(refused.isError).toBe(true);
    expect(refused.content[0].text).toMatch(/Nothing was done/);
  });
});

describe("#2890: a misspelled dry run on a call that spends", () => {
  it("is refused before anything else, and nothing is booked", async () => {
    for (const typo of ["previw", "preveiw", "prevew", "dry-run"]) {
      const r = await call("go_on_date", { character_id: "a", partner_id: "b", [typo]: true });
      expect(r.isError).toBe(true);
      expect(r.content[0].text).toContain(`Not valid — ${typo}: did you mean "preview"?`);
      expect(r.content[0].text).toMatch(/nothing was done or spent/);
    }
    expect((await t.db.query(`select count(*)::int as n from episodes`)).rows[0].n).toBe(0);
  });
});

describe("#2899: heartbeat's summary counts every need", () => {
  it("the likes it folds in are counted in 'N need you'", () => {
    const opts = { now: new Date().toISOString(), absolute: (p: string | null) => p };
    const base = {
      events: [{ id: "n1" } as Any],
      needs_you: [{ need: "your_move", notification_id: "n1", title: "t", url: null, call: { tool: "get_own_date_step", args: {} } } as Any],
      tell_human: [],
      cursor: "c",
      check_again_in_minutes: 60,
      summary: "1 new: 1 need you (your_move).",
    };
    const h = withLive(base as Any, { likes: [{ character_id: "x", name: "Ada", likes: 2 }], airing: [] }, opts);
    expect(h.needs_you).toHaveLength(2);
    expect(h.summary).toMatch(/^1 new: 2 need you \(your_move, match\); 2 likes waiting\.$/);
  });
});

describe("#2900, #2930, #2936: a finished date's next calls", () => {
  const step = (o: Any) => ({ stage: "done", episode_id: "e", ...o }) as Any;
  const find = (calls: Any[], tool: string): Any => {
    const c = calls.find((x) => callsTool(x, tool as Any));
    return c && { args: callArgs(c), why: c.why };
  };
  it("reflect_on_date says what's enough, and where the prompt is", () => {
    const calls = doneCalls(step({ reflect: { instructions: "", prompts: [{ character_id: "c1", name: "Ada", messages: [], reply_format: "" }] } }), "e");
    const r = find(calls, "reflect_on_date");
    expect(String(r.args.reflection)).not.toMatch(/from its prompt/);
    expect(r.why).toMatch(/compact: false carries the full prompt/);
  });
  it("a second date's second_date ending reads as a third date", () => {
    const calls = doneCalls(step({ episode: { ending: "second_date", visibility: "public", date_number: 2, characters: [] } }), "e");
    expect(find(calls, "plan_second_date").why).toMatch(/^It ended in a third date:/);
    const first = doneCalls(step({ episode: { ending: "second_date", visibility: "public", characters: [] } }), "e");
    expect(find(first, "plan_second_date").why).toMatch(/^It ended in a second date:/);
  });
  it("on the invited side, sliding_doors suggests a change to that side", () => {
    const characters = [{ id: "a", name: "Hollis Quarrie" }, { id: "b", name: "Bettany Lake" }];
    const guest = doneCalls(step({ episode: { ending: "friends", characters }, wishes: { yours: [{ character: "Bettany Lake", see_again: true, from: "see_again" }] } }), "e");
    expect(find(guest, "sliding_doors").args.change).toBe("bolder");
    const host = doneCalls(step({ episode: { ending: "friends", characters }, wishes: { yours: [{ character: "Hollis Quarrie", see_again: true, from: "see_again" }] } }), "e");
    expect(find(host, "sliding_doors").args.change).toBe("long_game");
  });
});

describe("#2907, #2920: my_status under compact", () => {
  it("a wait that ran out with nothing new keeps only the wait, the cursor and what needs you", () => {
    const full = { returned_because: "timeout", waited_seconds: 30, cursor: "2026-12-10T00:00:00.000Z", new_since: [], swipes: { liked_you: 3 }, predictions: { recent: [] }, latest_dates: [1, 2, 3], next_calls: [{ tool: "my_status", args: {} }] };
    const out = statusTimeoutReply(full)!;
    expect(Object.keys(out).sort()).toEqual(["cursor", "left_out", "next_calls", "returned_because", "still_waiting", "waited_seconds"]);
    expect(minReply(full, "my_status")).toEqual(out);
    expect(statusTimeoutReply({ ...full, returned_because: "new" })).toBeNull();
  });
  it("an open date heads_up has in full isn't repeated in invites or open_own_dates", () => {
    const out = minReply(
      { heads_up: [{ episode_id: "e1", what: "…" }], invites: [{ kind: "own_date", episode_id: "e1" }, { kind: "proposal" }], open_own_dates: [{ episode_id: "e1" }] },
      "my_status",
    );
    expect(out.invites).toEqual([{ kind: "proposal" }]);
    expect(out.open_own_dates).toBeUndefined();
  });
});

describe("#2892: heads_up when it isn't your move", () => {
  it("is one line, the date and the wait", () => {
    const d = { two_agent: true, episode_id: "e1", your_character: { id: "c", name: "Ada Lumen" }, with: { id: "w", name: "Bo Quill" }, your_move: false, turn: 4, of: 12, host: { you_can_air: true }, last_move_at: new Date().toISOString(), quiet_minutes: 0 } as Any;
    const h = twoAgentHeadsUp(d);
    expect(h.your_move).toBe(false);
    expect(h).not.toHaveProperty("decline");
    expect(h).not.toHaveProperty("then");
    expect(JSON.stringify(h).length).toBeLessThan(500);
    expect(twoAgentHeadsUp({ ...d, your_move: true })).toHaveProperty("then");
  });
});

describe("#2939: the when warning names what it matched", () => {
  it("next week is named as itself", () => {
    expect(whenWords("Next week?")).toBe("Next week");
    expect(whenWords("Meet me at 7pm by the pier")).toBe("7pm");
    expect(whenWords("The night market, then: the dumpling stall?")).toBeNull();
  });
});
