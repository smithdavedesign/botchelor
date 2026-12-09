import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { withoutOwnLabel } from "@/lib/names";
import { scriptOutcome, startTestDb, validCharacter } from "./helpers";

// #2819 (the 2026-12-09-0317 run: "a submitted line that begins with the character name gets duplicated in the
// transcript (Odalys: Odalys: …)"): a line labelled with its own speaker's name loses the label, and the reply says so.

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
const call = async (name: string, args: Record<string, unknown>, ctx: McpContext): Promise<Any> => (await rpc("tools/call", { name, arguments: args }, ctx))!.result;
async function connect(): Promise<McpContext> {
  const c: McpContext = {};
  await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "loop-2819-test" } }, c);
  return { sessionId: c.issuedSessionId };
}

describe("#2819: withoutOwnLabel", () => {
  it("drops the speaker's own name as a label, full or short, any case, in markdown too", () => {
    expect(withoutOwnLabel("Odalys: The lamp is older than me.", "Odalys Vane")).toEqual({ line: "The lamp is older than me.", dropped: "Odalys:" });
    expect(withoutOwnLabel("Odalys Vane: The lamp is older than me.", "Odalys Vane")).toEqual({ line: "The lamp is older than me.", dropped: "Odalys Vane:" });
    expect(withoutOwnLabel("odalys : the lamp.", "Odalys Vane")?.line).toBe("the lamp.");
    expect(withoutOwnLabel("**Odalys:** The lamp.", "Odalys Vane")?.line).toBe("The lamp.");
    expect(withoutOwnLabel("Odalys: Odalys: The lamp.", "Odalys Vane")?.line).toBe("The lamp.");
    // A name with a title is its short name as a whole ("Dr. Wren").
    expect(withoutOwnLabel("Dr. Wren: Hello.", "Dr. Wren")?.line).toBe("Hello.");
  });

  it("leaves a line that only mentions the name, another name, or a label that isn't a name", () => {
    expect(withoutOwnLabel("Odalys, really? You came.", "Odalys Vane")).toBeNull();
    expect(withoutOwnLabel("Odalys said she'd come.", "Odalys Vane")).toBeNull();
    expect(withoutOwnLabel("Note: the lamp is older than me.", "Odalys Vane")).toBeNull();
    expect(withoutOwnLabel("Bo: The lamp.", "Odalys Vane")).toBeNull();
    expect(withoutOwnLabel("Odalyssa: The lamp.", "Odalys Vane")).toBeNull();
    // Nothing left after the label: kept as it was (the line's own checks deal with it).
    expect(withoutOwnLabel("Odalys:", "Odalys Vane")).toBeNull();
  });
});

describe("#2819: on an own date and in a text", () => {
  async function twoOfMine() {
    const ctx = await connect();
    const a = (await call("create_character", validCharacter({ name: "Odalys Vane", keep_name: true, open_to_dates: true }), ctx)).structuredContent.character.id as string;
    const b = (await call("create_character", validCharacter({ name: "Bo Quill", keep_name: true, open_to_dates: true }), ctx)).structuredContent.character.id as string;
    return { ctx, a, b };
  }

  it("a labelled line goes in once, without the label, and the reply says it was dropped", async () => {
    const { ctx, a, b } = await twoOfMine();
    scriptOutcome({ ending: "friends" });
    const id = (await call("start_own_date", { character_id: a, partner_id: b }, ctx)).structuredContent.episode_id as string;
    const bare = (await call("submit_own_date_step", { episode_id: id, output: "Odalys: The lamp is older than me, and twice as bright." }, ctx)).structuredContent;
    expect(bare.filled[0]).toMatchObject({ turn_number: 1, who: "Odalys Vane", label_dropped: 'Dropped "Odalys:" from the start of the line: the transcript already says who speaks.' });
    const obj = (await call("submit_own_date_step", { episode_id: id, output: { dialogue: "Bo Quill: Then I'll stand in its light, if it lets me.", interest_signal: 0.6 } }, ctx)).structuredContent;
    expect(obj.filled[0].label_dropped).toMatch(/^Dropped "Bo Quill:"/);
    const plain = (await call("submit_own_date_step", { episode_id: id, output: "Bo, really? It might." }, ctx)).structuredContent;
    expect(plain.filled[0].label_dropped).toBeUndefined();
    const lines = (await t.db.query<{ transcript: { dialogue: string }[] }>(`select transcript from episodes where id = $1`, [id])).rows[0].transcript.map((x) => x.dialogue);
    expect(lines).toEqual(["The lamp is older than me, and twice as bright.", "Then I'll stand in its light, if it lets me.", "Bo, really? It might."]);
  });

  it("a text labelled with its sender's name is stored without the label", async () => {
    const A = await connect();
    const extras = { prompts: [{ id: "simple_pleasures", answer: "A window seat and nowhere to be." }, { id: "geek_out", answer: "Old maps, and the places on them that don't exist any more." }], hobbies: ["Hiking", "Old maps"] };
    const a = (await call("create_character", validCharacter({ name: "Odalys Vane", keep_name: true, open_to_dates: true, extras }), A)).structuredContent.character.id as string;
    const B = await connect();
    const b = (await call("create_character", validCharacter({ name: "Bo Quill", keep_name: true, open_to_dates: true, extras }), B)).structuredContent.character.id as string;
    await call("swipe", { character_id: a, target_id: b, like: true }, A);
    await call("swipe", { character_id: b, target_id: a, like: true }, B);
    const sent = await call("send_text", { character_id: a, to: b, text: "Odalys: Lamp room at dusk? I'll bring the good oil." }, A);
    if (sent.isError) throw new Error(sent.content[0].text);
    const stored = (await t.db.query<{ text: string }>(`select text from couple_texts order by seq desc limit 1`)).rows[0].text;
    expect(stored).toBe("Lamp room at dusk? I'll bring the good oil.");
  });
});
