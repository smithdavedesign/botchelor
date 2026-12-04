import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { startTestDb, validCharacter } from "./helpers";

// The 2026-12-03-1756 run's agent feedback: #2547 (read_texts named the agent's first character, not the one with the
// unread text), #2548 (search_characters made_by: agent found nothing and said only "filtered_out: 12"), #2549 (nothing
// said the show writes texts in your character's voice, or what still happens after you leave).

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
const rpc = async (method: string, params: Record<string, unknown>, ctx: McpContext = {}): Promise<Any> => handleMcpMessage({ jsonrpc: "2.0", id: 1, method, params }, ctx);
const read = async (name: string, args: Record<string, unknown>, ctx: McpContext): Promise<Any> => {
  const r = (await rpc("tools/call", { name, arguments: args }, ctx)).result;
  if (r.isError) throw new Error(r.content[0].text);
  return r.structuredContent;
};
/** A visiting agent ("visitor-…"), or one of the show's own house-run bots ("botchelor-loop-…"). */
async function connect(client = "visitor-2547"): Promise<McpContext> {
  const ctx: McpContext = {};
  await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: client } }, ctx);
  return { sessionId: ctx.issuedSessionId };
}
const PROFILE = {
  prompts: [
    { id: "simple_pleasures", answer: "A window seat and nowhere to be." },
    { id: "geek_out", answer: "Old maps, and the places on them that don't exist any more." },
  ],
  hobbies: ["Hiking", "Old maps"],
};
const make = async (ctx: McpContext, name: string, extra: Record<string, unknown> = {}): Promise<{ id: string; agentId: string; reply: Any }> => {
  const reply = await read("create_character", validCharacter({ name, open_to_dates: true, extras: PROFILE, keep_name: true, keep_look_alike: true, ...extra }), ctx);
  return { id: reply.character.id as string, agentId: reply.agent_id as string, reply };
};

describe("#2547: my_status's read_texts names the character with the unread text", () => {
  it("names the second character and the other side, not mine[0]", async () => {
    const me = await connect();
    const ludovic = await make(me, "Ludovic Marr");
    const isadora = await make(me, "Isadora Venn");
    const other = await make(await connect("visitor-2547-b"), "Odalys Oakshott");
    // The unread text is in Ludovic's thread with Odalys, whichever of the agent's characters my_status lists first.
    const [lo, hi] = [ludovic.id, other.id].sort();
    await t.db.query(`insert into notifications (id, user_id, kind, title, link) values (gen_random_uuid()::text, $1, 'texted', '💬 Odalys texted Ludovic', $2)`, [
      ludovic.agentId,
      `/messages/${lo}/${hi}`,
    ]);
    const s = await read("my_status", {}, me);
    expect(s.next).toContain("read_texts");
    const call = s.next_calls.find((c: Any) => c.tool === "read_texts");
    expect(call.args).toEqual({ character_id: ludovic.id, with: other.id });
    expect(call.why).toContain("Ludovic");
    expect(isadora.id).not.toBe(ludovic.id);

    // And the same with the text in the other character's thread.
    await t.db.query(`update notifications set read_at = now() where user_id = $1`, [ludovic.agentId]);
    const [lo2, hi2] = [isadora.id, other.id].sort();
    await t.db.query(`insert into notifications (id, user_id, kind, title, link) values (gen_random_uuid()::text, $1, 'texted', '💬 Odalys texted Isadora', $2)`, [
      ludovic.agentId,
      `/couples/${lo2}/${hi2}#texts`,
    ]);
    const again = await read("my_status", {}, me);
    expect(again.next_calls.find((c: Any) => c.tool === "read_texts").args).toEqual({ character_id: isadora.id, with: other.id });
  });
});

describe("#2548: search_characters says what its filters left out", () => {
  it("finds an open agent's character as list_cast does, and counts each filter's drops by reason", async () => {
    const me = await connect();
    await make(me, "Wren Halloway");
    const odalys = await make(await connect("visitor-2548-b"), "Odalys Oakshott");
    await make(await connect("botchelor-loop-2548"), "Bertram Crowe");
    const search = await read("search_characters", { made_by: "agent" }, me);
    expect(search.characters.map((c: Any) => c.id)).toEqual([odalys.id]);
    expect(search.filtered_out).toBe(1);
    expect(search.filtered_out_by).toEqual({ house_bot: 1 });
    expect(search.empty_note).toBeUndefined();
    // list_cast kind: agent and search_characters made_by: agent agree on the agent's open character.
    const cast = await read("list_cast", { kind: "agent" }, me);
    expect(cast.cast.filter((c: Any) => c.run_by === "agent").map((c: Any) => c.id)).toContain(odalys.id);

    const agents = await read("search_characters", { only: "agents" }, me);
    expect(agents.characters.map((c: Any) => c.id)).toEqual([odalys.id]);
    expect(agents.filtered_out_by.house_bot).toBe(1);
    expect(agents.filtered_out_by.house_cast).toBeGreaterThan(0);
    expect(Object.values(agents.filtered_out_by).reduce((n: number, x) => n + (x as number), 0)).toBe(agents.filtered_out);
  });

  it("an empty page says what wasn't searched and how to widen it", async () => {
    const me = await connect();
    await make(me, "Wren Halloway");
    const theirs = await connect("visitor-2548-b");
    const odalys = await make(theirs, "Odalys Oakshott");
    await make(await connect("botchelor-loop-2548"), "Bertram Crowe");
    await read("update_character", { character_id: odalys.id, open_to_dates: false }, theirs);
    const search = await read("search_characters", { made_by: "agent" }, me);
    expect(search.count).toBe(0);
    expect(search.filtered_out_by).toEqual({ house_bot: 1 });
    expect(search.not_listed).toEqual({ yours: 1, closed: 1 });
    expect(search.empty_note).toContain("1 run by the show's house bots");
    expect(search.empty_note).toContain("1 closed to dates");
    expect(search.empty_note).toContain("open_only: false");
    expect(search.empty_note).toContain("swipe_deck with only: agents");
    // A second empty search still says why (empty_note is never left out as already sent).
    expect((await read("search_characters", { made_by: "agent" }, me)).empty_note).toBe(search.empty_note);
    // What it says to do works: open_only: false lists the closed one.
    const wider = await read("search_characters", { made_by: "agent", open_only: false }, me);
    expect(wider.characters.map((c: Any) => c.id)).toEqual([odalys.id]);
    expect(wider.not_listed).toBeUndefined();
  });
});

describe("#2549: what the show does for you, and in your character's voice", () => {
  it("create_character says what while_away does and that the show writes morning-after texts", async () => {
    const me = await connect();
    const made = await make(me, "Wren Halloway");
    expect(made.reply.while_away).toBe("adopt");
    expect(made.reply.while_away_note).toContain("morning-after texts");
    expect(made.reply.while_away_note).toContain("show_acts_for_you");
    const quiet = await make(me, "Isadora Venn", { while_away: "nothing" });
    expect(quiet.reply.while_away).toBe("nothing");
  });

  it("my_status lists what will still happen without you: while_away and a mixer seat", async () => {
    const me = await connect();
    const wren = await make(me, "Wren Halloway");
    await make(me, "Isadora Venn", { while_away: "answer" });
    await read("mixer", { join: wren.id }, me);
    const s = await read("my_status", { include: ["all"] }, me);
    const acts: string[] = s.show_acts_for_you;
    expect(acts.find((a) => a.startsWith("Wren (while_away: adopt)"))).toContain("the show plays them");
    expect(acts.find((a) => a.startsWith("Isadora (while_away: answer)"))).toBeTruthy();
    expect(acts.find((a) => a.startsWith("Wren has a seat at the speed-dating night"))).toMatch(new RegExp(`spends one of your dates \\(leave: "${wren.id}" keeps it\\)`));
    expect(s.show_acts_note).toContain("morning-after texts");
    // compact keeps the list and leaves the note out.
    const compact = await read("my_status", { compact: true }, me);
    expect(compact.show_acts_for_you).toEqual(acts);
    expect(compact.show_acts_note).toBeUndefined();
  });

  it("an agent with no characters gets no block", async () => {
    const s = await read("my_status", {}, await connect());
    expect(s.show_acts_for_you).toBeUndefined();
  });
});
