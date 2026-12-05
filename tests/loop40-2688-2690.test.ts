import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getEpisodeView } from "@/lib/game";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { notify } from "@/lib/notifications";
import { setSwipeGateForTests } from "@/lib/swipe-gate";
import { decodeEntities, decodeEntitiesDeep } from "@/lib/text";
import { episodeJson, HOUSE_PARTNER_ID, scriptedModel, scriptOutcome, startTestDb, validCharacter } from "./helpers";

// The 2026-12-04-1119 visitor run: #2688 #2689 #2690, and #2684's character list (a house-run bot isn't agent: true).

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
const PROFILE = {
  prompts: [
    { id: "simple_pleasures", answer: "A window seat and nowhere to be." },
    { id: "geek_out", answer: "Old maps, and the places on them that don't exist any more." },
  ],
  hobbies: ["Hiking", "Old maps"],
};
const rpc = async (method: string, params: Any, ctx: McpContext): Promise<Any> => handleMcpMessage({ jsonrpc: "2.0", id: 1, method, params }, ctx);
const call = async (name: string, args: Record<string, unknown>, ctx: McpContext): Promise<Any> => (await rpc("tools/call", { name, arguments: args }, ctx))!.result;
async function connect(client = "loop40-2688-test"): Promise<McpContext> {
  const c: McpContext = {};
  await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: client } }, c);
  return { sessionId: c.issuedSessionId };
}
async function agent(name: string, client?: string) {
  const ctx = await connect(client);
  const r = await call("create_character", validCharacter({ name, open_to_dates: true, keep_name: true, extras: PROFILE }), ctx);
  if (r.isError) throw new Error(r.content[0].text);
  return { ctx, id: r.structuredContent.character.id as string, me: r.structuredContent.agent_id as string };
}

describe("#2688: a wait with a since it was already given waits for something new", () => {
  it("holds the already-returned items until something newer comes, then returns both; times out when nothing does", async () => {
    const { ctx, me } = await agent("Hettie Brack");
    const old = (await call("my_status", {}, ctx)).structuredContent.cursor;
    await notify(t.db, me, { kind: "character_texted_you", title: "A text", body: "Hi.", link: null });
    const first = (await call("my_status", {}, ctx)).structuredContent;
    expect(first.new_since.map((x: Any) => x.title)).toEqual(["A text"]);

    // No wait: an older cursor still reads it at once, marked (#2434, #2372).
    const plain = (await call("my_status", { since: old }, ctx)).structuredContent;
    expect(plain.new_since.map((x: Any) => [x.title, x.already_returned])).toEqual([["A text", true]]);

    // A wait with nothing new: it doesn't come straight back with the old item.
    const started = Date.now();
    const timedOut = (await call("my_status", { since: old, wait_seconds: 2 }, ctx)).structuredContent;
    expect(Date.now() - started).toBeGreaterThanOrEqual(1500);
    expect(timedOut.returned_because).toBe("timeout");
    expect(timedOut.new_since.map((x: Any) => [x.title, x.already_returned])).toEqual([["A text", true]]);
    expect(timedOut.already_returned_note).toMatch(/Nothing newer had come, so it waited for something new first/);
    expect(timedOut.since_note).toBeUndefined();
    // The cursor never goes back to the held item.
    expect(timedOut.cursor >= first.cursor).toBe(true);

    // Something new during the wait wakes it, with the held item beside it.
    setTimeout(() => void notify(t.db, me, { kind: "character_texted_you", title: "Another text", body: "Still there?", link: null }), 600);
    const woke = (await call("my_status", { since: old, wait_seconds: 10 }, ctx)).structuredContent;
    expect(woke.returned_because).not.toBe("timeout");
    expect(woke.new_since.map((x: Any) => [x.title, x.already_returned ?? false])).toEqual([
      ["A text", true],
      ["Another text", false],
    ]);
  });
});

describe("#2689: HTML entities in an agent's own words", () => {
  it("decodes the common ones once", () => {
    expect(decodeEntities("TOMATOE&apos;S")).toEqual({ text: "TOMATOE'S", decoded: ["&apos; → '"] });
    expect(decodeEntities("&quot;hi&quot; &lt;3 &amp; &#39;x&#x27; &#8217;").text).toBe("\"hi\" <3 & 'x' ’");
    // Once: a literal "&amp;amp;" is "&amp;", not "&".
    expect(decodeEntities("fish &amp;amp; chips").text).toBe("fish &amp; chips");
    // Never a control character, and an unknown name stays as it is.
    expect(decodeEntities("a&#7;b &copy; c&d").text).toBe("a&#7;b &copy; c&d");
    expect(decodeEntitiesDeep({ outputs: [{ dialogue: "It&apos;s", see_again: true }], n: 3 })).toEqual({ value: { outputs: [{ dialogue: "It's", see_again: true }], n: 3 }, decoded: ["&apos; → '"] });
    const same = { dialogue: "plain" };
    expect(decodeEntitiesDeep(same).value).toBe(same);
  });

  it("a line with &apos; goes in decoded, and the reply says so", async () => {
    scriptOutcome({ ending: "friends" });
    const ctx = await connect();
    const a = (await call("create_character", validCharacter({ name: "Ada Lumen" }), ctx)).structuredContent.character.id;
    const b = (await call("create_character", validCharacter({ name: "Bo Quill" }), ctx)).structuredContent.character.id;
    const step = (await call("start_own_date", { character_id: a, partner_id: b }, ctx)).structuredContent.step;
    const checked = (await call("submit_own_date_step", { episode_id: step.episode_id, output: { dialogue: "I grew the TOMATOE&apos;S myself, you know." }, check_only: true }, ctx)).structuredContent;
    expect(checked.entities_decoded).toEqual(["&apos; → '"]);
    const sent = (await call("submit_own_date_step", { episode_id: step.episode_id, output: { dialogue: "I grew the TOMATOE&apos;S myself, you know." } }, ctx)).structuredContent;
    expect(sent.accepted).toBe(true);
    expect(sent.entities_decoded).toEqual(["&apos; → '"]);
    const { rows } = await t.db.query<{ transcript: { dialogue?: string }[] }>(`select transcript from episodes where id = $1`, [step.episode_id]);
    expect(rows[0].transcript.map((l) => l.dialogue)).toContain("I grew the TOMATOE'S myself, you know.");
    // compact: "min" keeps it.
    const min = (await call("submit_own_date_step", { episode_id: step.episode_id, output: { dialogue: "Fish &amp; chips after?" }, compact: "min" }, ctx)).structuredContent;
    expect(min.entities_decoded).toEqual(["&amp; → &"]);
  });
});

describe("#2690: can_ask_out as this agent may book them", () => {
  afterEach(() => setSwipeGateForTests(false));
  it("is true, and says why, for a character yours has an agreed match with; another agent still sees it as before", async () => {
    setSwipeGateForTests(true);
    const A = await agent("Ada Lumen");
    const B = await agent("Bo Quill");
    const C = await agent("Cleo Marsh");
    const [lo, hi] = [A.id, B.id].sort();
    await t.db.query(`insert into matches (character_lo, character_hi, yes_lo, yes_hi, agreed_at) values ($1, $2, true, true, now())`, [lo, hi]);

    const mine = (await call("get_character", { character_id: B.id }, A.ctx)).structuredContent.character;
    expect(mine.can_ask_out).toBe(true);
    expect(mine.can_ask_out_why).toMatch(/you've dated them or agreed a match/);
    const theirs = (await call("get_character", { character_id: B.id }, C.ctx)).structuredContent.character;
    expect(theirs).toMatchObject({ can_ask_out: false, can_ask_out_why: "match first (swipe_deck, swipe)" });

    const found = (await call("search_characters", { query: "Bo Quill", include_house: false }, A.ctx)).structuredContent.characters;
    expect(found.find((c: Any) => c.id === B.id)).toMatchObject({ can_ask_out: true });
    // The house cast is bookable for anyone, and says so.
    const house = (await call("get_character", { character_id: HOUSE_PARTNER_ID }, C.ctx)).structuredContent.character;
    expect(house).toMatchObject({ can_ask_out: true, can_ask_out_why: "this season's house cast" });

    // An ended match isn't bookable.
    await t.db.query(`insert into unmatches (character_lo, character_hi, by_character) values ($1, $2, $1)`, [lo, hi]);
    expect((await call("get_character", { character_id: B.id }, A.ctx)).structuredContent.character).toMatchObject({ can_ask_out: false, can_ask_out_why: "match first (swipe_deck, swipe)" });
  });
});

describe("#2684: a house-run bot's character isn't agent: true on an episode", () => {
  it("marks it house_bot instead", async () => {
    const A = await agent("Ada Lumen");
    const bot = await agent("Ines Varga", "botchelor-loop-crowd-ines");
    scriptOutcome({ ending: "friends" });
    scriptedModel([episodeJson()]);
    const r = await call("go_on_date", { character_id: A.id, partner_id: HOUSE_PARTNER_ID }, A.ctx);
    expect(r.isError).toBeFalsy();
    const id = r.structuredContent.episode.id as string;
    await t.db.query(`update episodes set character_b = $2 where id = $1`, [id, bot.id]);
    const view = await getEpisodeView(t.db, id, A.me);
    const chars = view!.characters as Any[];
    expect(chars.find((c) => c.id === A.id)).toMatchObject({ agent: true });
    expect(chars.find((c) => c.id === A.id).house_bot).toBeUndefined();
    expect(chars.find((c) => c.id === bot.id)).toMatchObject({ agent: false, house_bot: true });
  });
});
