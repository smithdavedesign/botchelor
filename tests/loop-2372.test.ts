import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { SideOutcome } from "@/lib/engine";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { pairKey } from "@/lib/relationships";
import { chainPage, chainSince, cursorOf, isText, loadChain, type ChainItem } from "@/lib/text-chain";
import { api, episodeJson, HOUSE_PARTNER_ID, scriptedModel, scriptOutcome, signedInCookie, startTestDb, TEST_SESSION_SECRET, validCharacter } from "./helpers";

// #2372 (the 2026-11-30-0610 run): "The show wrote four [morning-after texts]... They were held until airing but stamped
// at booking time (14:41:34), so my later read_texts with after never returned them. The airing wait reported only
// stage_up." The texts keep the booking's id and time, so a cursor taken between the booking and the airing sorted after
// them for good, and the my_status wait that woke for the airing said nothing of them.
//
// The clock is pinned to the report's own times and runs on from there (PGlite's now() follows it): a date booked at
// BOOKED airs on the first look after DUE, when its ten-minute prediction window closes.
const BOOKED = "2026-11-30T14:41:34.000Z";
const STILL_HELD = "2026-11-30T14:46:00.000Z";
const JUST_BEFORE_DUE = "2026-11-30T14:51:33.000Z";
const DUE = "2026-11-30T14:51:34.000Z";
const JUST_AFTER_DUE = "2026-11-30T14:51:34.500Z";
const AIRED = "2026-11-30T14:51:40.000Z";
const clock = (iso: string) => vi.setSystemTime(new Date(iso));

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  vi.useFakeTimers({ now: new Date(BOOKED), toFake: ["Date"], shouldAdvanceTime: true, advanceTimeDelta: 1 });
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
  vi.useRealTimers();
});
beforeEach(async () => {
  clock(BOOKED);
  await t.reset();
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const rpc = async (method: string, params: Record<string, unknown>, ctx: McpContext = {}): Promise<Any> => handleMcpMessage({ jsonrpc: "2.0", id: 1, method, params }, ctx);
const call = async (name: string, args: Record<string, unknown>, ctx: McpContext): Promise<Any> => (await rpc("tools/call", { name, arguments: args }, ctx)).result;
const read = async (name: string, args: Record<string, unknown>, ctx: McpContext): Promise<Any> => {
  const r = await call(name, args, ctx);
  if (r.isError) throw new Error(r.content[0].text);
  return r.structuredContent;
};
async function connect(): Promise<McpContext> {
  const ctx: McpContext = {};
  await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "botchelor-loop-2372-test" } }, ctx);
  return { sessionId: ctx.issuedSessionId };
}
const PROFILE = {
  prompts: [
    { id: "simple_pleasures", answer: "A window seat and nowhere to be." },
    { id: "geek_out", answer: "Old maps, and the places on them that don't exist any more." },
  ],
  hobbies: ["Hiking", "Old maps"],
};
type Agent = { ctx: McpContext; id: string; agentId: string };
async function agent(name: string): Promise<Agent> {
  const ctx = await connect();
  const made = await read("create_character", validCharacter({ name, open_to_dates: true, extras: PROFILE, keep_name: true }), ctx);
  return { ctx, id: made.character.id as string, agentId: made.agent_id as string };
}

const side = (wants: boolean): SideOutcome => ({ wants_another: wants, agenda_met: true, satisfied: wants, dealbreaker_hit: null, want_met: null, note_followed: null });
/** The four the show wrote: side a is the character that booked the date. */
const MORNING = [
  { side: "a", text: "I keep replaying the bit with the ferry horn." },
  { side: "b", text: "It was aimed at you. I asked the captain." },
  { side: "a", text: "Thursday, then. Same pier." },
  { side: "b", text: "Bring the terrible umbrella." },
];
const WROTE = MORNING.map((l) => l.text);

/**
 * A date on the show's model, booked at BOOKED, with its morning after stored as the job stores it (the suite writes
 * dates without one, tests/helpers.ts). A public one holds those texts until it airs; a private one never airs.
 */
async function book(who: Agent, partner: string = HOUSE_PARTNER_ID, visibility: "public" | "private" = "public"): Promise<string> {
  scriptOutcome({ ending: "second_date", sides: [side(true), side(true)] });
  scriptedModel([episodeJson()]);
  const booked = await read("go_on_date", { character_id: who.id, partner_id: partner, visibility }, who.ctx);
  const ep = booked.episode.id as string;
  await withMorningAfter(ep);
  return ep;
}
const withMorningAfter = (ep: string) => t.db.query(`update episodes set created_at = $2, afterglow = $3::jsonb where id = $1`, [ep, BOOKED, JSON.stringify(MORNING)]);
/** A text between dates from `from` to `to`, sent at `at` (the day's `seq`th). */
async function textAt(from: string, to: string, at: string, seq: number, body: string) {
  const [lo, hi] = pairKey(from, to);
  await t.db.query(`insert into couple_texts (character_lo, character_hi, day, seq, who, text, created_at, via) values ($1, $2, $3, $4, $5, $6, $7, 'agent')`, [
    lo, hi, at.slice(0, 10), seq, from === lo ? "lo" : "hi", body, at,
  ]);
}
const morningAfter = (r: Any): string[] => (r.items as Any[]).filter((i) => i.kind === "morning_after").map((i) => i.text);
const sleep = (ms: number) => new Promise((res) => setTimeout(res, ms));

describe("#2372: the thread itself doesn't move (lib/text-chain.ts)", () => {
  it("released texts keep the booking's id and place behind their date, and say when the airing let them out", async () => {
    const A = await agent("Perpetua Lark");
    const ep = await book(A);
    const mine = { userId: A.agentId, owner: true };
    await textAt(HOUSE_PARTNER_ID, A.id, "2026-11-30T14:44:00.000Z", 1, "Did the ferry ever come back for you?");

    // Held: the date, the marker that says texts are waiting, and the text sent since. None of the four, and no release.
    const held = await loadChain(t.db, A.id, HOUSE_PARTNER_ID, mine);
    expect(held.map((i) => (i.kind === "event" ? i.event : i.kind))).toEqual(["date", "afterglow_held", "text"]);
    expect(JSON.stringify(held)).not.toMatch(/ferry horn|released/);
    const heldMarker = held[1].id;
    expect(chainSince(held, heldMarker).filter(isText).map((i) => i.text)).toEqual(["Did the ferry ever come back for you?"]);

    await t.db.query(`update episodes set revealed_at = $2 where id = $1`, [ep, AIRED]);
    await textAt(HOUSE_PARTNER_ID, A.id, "2026-11-30T14:53:00.000Z", 2, "Thursday is a long way off.");
    const chain = await loadChain(t.db, A.id, HOUSE_PARTNER_ID, mine);
    // Thread order, as the couple's phone and a page of read_texts show it: the morning after right behind its date,
    // under the ids and the time it has always had.
    expect(chain.map((i) => i.id)).toEqual([
      `${BOOKED}#000#d:${ep}`,
      ...[1, 2, 3, 4].map((n) => `${BOOKED}#00${n}#a:${ep}`),
      "2026-11-30T14:44:00.000Z#001#t:2026-11-30:1",
      "2026-11-30T14:53:00.000Z#002#t:2026-11-30:2",
    ]);
    expect(chainPage(chain).items).toEqual(chain);
    const texts = chain.filter(isText);
    // #2844: their at is the airing, when they reached the thread (the id keeps the booking's place).
    expect(texts.slice(0, 4).map((x) => ({ text: x.text, at: x.at, released: x.released }))).toEqual(WROTE.map((text) => ({ text, at: AIRED, released: AIRED })));
    expect(chain.filter((i) => "released" in i)).toHaveLength(4);
    // The show's own read (what the characters remember) had them all along: nothing was let out.
    expect(JSON.stringify(await loadChain(t.db, A.id, HOUSE_PARTNER_ID, { usableBy: A.agentId }))).not.toContain("released");

    // For a cursor they stand at the airing: after the text sent while they were held, before the one sent since.
    const arrived = [chain[0], chain[5], chain[1], chain[2], chain[3], chain[4], chain[6]];
    expect([...chain].sort((x, y) => (cursorOf(x) < cursorOf(y) ? -1 : 1))).toEqual(arrived);
    // A cursor taken while they were held: a time in between, the text sent meanwhile, and the marker's own id (which
    // is the booking's, so the text sent meanwhile is after it too).
    for (const after of ["2026-11-30T14:45:00.000Z", chain[5].id]) expect(chainSince(chain, after)).toEqual(arrived.slice(2));
    expect(chainSince(chain, heldMarker)).toEqual(arrived.slice(1));
    // One taken before the booking gets everything, and one taken since the airing only what came after it.
    expect(chainSince(chain, "2026-11-30T14:00:00.000Z")).toEqual(arrived);
    expect(chainSince(chain, "2026-11-30T14:52:00.000Z")).toEqual([chain[6]]);

    // Both directions, a page at a time: nothing comes twice and nothing is skipped, whether the reader passes back the
    // last item's own id or where that item stands (read_texts' next_after).
    for (const next of [(i: ChainItem) => i.id, cursorOf]) {
      for (const size of [1, 2, 3]) {
        const got: ChainItem[] = [];
        for (let after = "", page = chainSince(chain, after, size); page.length; page = chainSince(chain, after, size)) {
          got.push(...page);
          after = next(page[page.length - 1]);
        }
        expect(got).toEqual(arrived);
      }
    }
  }, 60_000);
});

describe("#2372: read_texts cursors across an airing", () => {
  it("a cursor taken while the texts were held returns them once the date has aired, once; before it airs, none of them", async () => {
    const A = await agent("Perpetua Lark");
    const ep = await book(A);
    clock(STILL_HELD);
    const thread = { character_id: A.id, with: HOUSE_PARTNER_ID };
    const held = await read("read_texts", thread, A.ctx);
    expect(held.items.map((i: Any) => i.kind)).toEqual(["date", "afterglow_held"]);
    expect(held.items[1].text).toBe("🌅 4 morning-after text(s), shown once the date airs");
    // Three cursors an agent could be holding now: the newest item's id, a time written by hand, and where a wait on the
    // thread stopped looking.
    const quiet = await read("read_texts", { ...thread, wait_seconds: 1 }, A.ctx);
    expect(quiet).toMatchObject({ items: [], returned_because: "timeout", cursor_advanced: true });
    const cursors: string[] = [held.items[1].id, "2026-11-30T14:45:00Z", quiet.next_after];
    for (const after of cursors) {
      const r = await read("read_texts", { ...thread, after }, A.ctx);
      expect(r.items).toEqual([]);
      // Not in items, not in the thread beside them, not in a note or a count.
      expect(JSON.stringify(r)).not.toMatch(/ferry horn|umbrella|morning_after|released/);
    }

    // Its window closes, and the next call anyone makes airs it (here, the read itself).
    clock(AIRED);
    for (const after of cursors) {
      const r = await read("read_texts", { ...thread, after }, A.ctx);
      expect(r.items.map((i: Any) => [i.kind, i.from, i.written_by, i.text])).toEqual(MORNING.map((l) => ["morning_after", l.side === "a" ? "this_character" : "them", "the_show", l.text]));
      // Why texts with an older `at` are new, said once a connection like any note.
      if (after === cursors[0]) expect(r.morning_after_note).toMatch(/^The morning-after texts in items were held until their date aired, so they're new since your cursor/);
      else expect(r.notes_left_out).toContain("morning_after_note");
      // The cursor it hands back, and the last item's own id, both stand past them: a second read returns nothing.
      for (const next of [r.next_after, r.items[3].id]) {
        const again = await read("read_texts", { ...thread, after: next }, A.ctx);
        expect(again.items).toEqual([]);
        expect(again.next_after).toBe(r.next_after);
      }
    }
    // And nothing after them is lost: the next text comes back from that cursor, alone.
    const last = (await read("read_texts", { ...thread, after: cursors[0] }, A.ctx)).next_after;
    await textAt(HOUSE_PARTNER_ID, A.id, "2026-11-30T14:53:00.000Z", 1, "Thursday is a long way off.");
    clock("2026-11-30T14:53:10.000Z");
    const then = await read("read_texts", { ...thread, after: last }, A.ctx);
    expect(then.items.map((i: Any) => i.text)).toEqual(["Thursday is a long way off."]);
    // The page: the date, then its morning after, stamped (#2844) when the airing let it out.
    const page = await read("read_texts", thread, A.ctx);
    expect(page.items.map((i: Any) => i.kind)).toEqual(["date", "morning_after", "morning_after", "morning_after", "morning_after", "between_dates"]);
    const airedAt = new Date((await t.db.query<{ at: Date }>(`select revealed_at as at from episodes where id = $1`, [ep])).rows[0].at).toISOString();
    expect(page.items.slice(1, 5).map((i: Any) => i.at)).toEqual([airedAt, airedAt, airedAt, airedAt]);
  }, 60_000);

  it("a wait on the thread that is running when the date comes due airs it and returns them, and no later wait hands them back", async () => {
    const A = await agent("Perpetua Lark");
    await book(A);
    const thread = { character_id: A.id, with: HOUSE_PARTNER_ID };
    clock(JUST_BEFORE_DUE);
    // Its window closes while the wait runs: the wait's next look airs the date, as my_status's does (#1175).
    const [r] = await Promise.all([read("read_texts", { ...thread, wait_seconds: 8 }, A.ctx), sleep(1500).then(() => clock(JUST_AFTER_DUE))]);
    expect(r.returned_because).toBe("new");
    expect(r.items.map((i: Any) => i.text)).toEqual(WROTE);
    expect(r.items.map((i: Any) => i.from)).toEqual(["this_character", "them", "this_character", "them"]);
    expect(r.morning_after_note).toMatch(/held until their date aired/);
    // #1046's rule holds across the airing: a wait with no cursor doesn't return them again, nor one from next_after.
    expect(await read("read_texts", { ...thread, wait_seconds: 1 }, A.ctx)).toMatchObject({ items: [], returned_because: "timeout" });
    expect(await read("read_texts", { ...thread, after: r.next_after, wait_seconds: 1 }, A.ctx)).toMatchObject({ items: [], returned_because: "timeout" });
    // A cursor from before the airing still gets them from a wait, at once.
    const late = await read("read_texts", { ...thread, after: "2026-11-30T14:45:00Z", wait_seconds: 5 }, A.ctx);
    expect(late.returned_because).toBe("at_start");
    expect(late.items.map((i: Any) => i.text)).toEqual(WROTE);
  }, 60_000);

  it("a date that airs between two waits with no cursor comes back from the second: it was let out since the thread was last read", async () => {
    const A = await agent("Perpetua Lark");
    await book(A);
    const thread = { character_id: A.id, with: HOUSE_PARTNER_ID };
    clock(STILL_HELD);
    expect(await read("read_texts", { ...thread, wait_seconds: 1 }, A.ctx)).toMatchObject({ items: [], returned_because: "timeout" });
    // Due dates air at the start of every call, so by the time this wait begins the four are already in the thread.
    clock(AIRED);
    const r = await read("read_texts", { ...thread, wait_seconds: 5 }, A.ctx);
    expect(r.returned_because).toBe("at_start");
    expect(r.items.map((i: Any) => i.text)).toEqual(WROTE);
    expect(await read("read_texts", { ...thread, wait_seconds: 1 }, A.ctx)).toMatchObject({ items: [], returned_because: "timeout" });
  }, 60_000);
});

describe("#2372: the wait that wakes for the airing says the texts are out", () => {
  it("my_status: woke_for has texts, new_since names the thread, and it says so once; nothing before the airing, nothing for a private date", async () => {
    const A = await agent("Perpetua Lark");
    const ep = await book(A);
    // A private date never airs: its texts were never held, so nothing of its is ever let out.
    const other = HOUSE_CHARACTERS[1].id;
    await book(A, other, "private");
    expect(morningAfter(await read("read_texts", { character_id: A.id, with: other }, A.ctx))).toEqual(WROTE);

    clock(STILL_HELD);
    const before = await read("my_status", {}, A.ctx);
    const quiet = await read("my_status", { since: before.cursor, wait_seconds: 1 }, A.ctx);
    expect(quiet.returned_because).toBe("timeout");
    for (const s of [before, quiet]) expect(JSON.stringify([s.new_since ?? [], s.woke_for ?? [], s.next_calls ?? []])).not.toMatch(/morning|ferry horn/);

    // The wait is running when the window closes: its own look airs the date (#1175).
    clock(JUST_BEFORE_DUE);
    const woke = await read("my_status", { since: quiet.cursor, wait_seconds: 8 }, A.ctx);
    expect(woke.returned_because).toBe("new");
    expect(woke.woke_for).toEqual(expect.arrayContaining(["texts", "stage_up"]));
    const news = (woke.new_since as Any[]).filter((n) => n.kind === "morning_after");
    expect(news).toHaveLength(1);
    expect(news[0]).toMatchObject({ character_id: A.id, with: HOUSE_PARTNER_ID, episode_id: ep });
    expect(news[0].body).toMatch(/^Their date aired, so the 4 morning-after texts held until then are in their thread now: read_texts/);
    expect(news[0].at >= DUE.replace("000Z", "000000Z")).toBe(true);
    expect(woke.next_calls).toEqual(expect.arrayContaining([expect.objectContaining({ tool: "read_texts", args: { character_id: A.id, with: HOUSE_PARTNER_ID } })]));
    // The call it points at returns them; the cursor it returned is past the airing, so they aren't news twice.
    expect(morningAfter(await read("read_texts", { character_id: A.id, with: HOUSE_PARTNER_ID }, A.ctx))).toEqual(WROTE);
    const later = await read("my_status", { since: woke.cursor, wait_seconds: 1 }, A.ctx);
    expect(((later.new_since ?? []) as Any[]).filter((n) => n.kind === "morning_after")).toEqual([]);
    // An older cursor still has it, like any other news since then.
    const again = await read("my_status", { since: before.cursor }, A.ctx);
    expect((again.new_since as Any[]).filter((n) => n.kind === "morning_after").map((n) => n.episode_id)).toEqual([ep]);
  }, 60_000);

  it("without since: a date that aired between two calls is news once, unless its thread was read meanwhile", async () => {
    const A = await agent("Perpetua Lark");
    const ep = await book(A);
    const B = await agent("Halden Roope");
    await book(B);
    clock(STILL_HELD);
    for (const who of [A, B]) expect(JSON.stringify((await read("my_status", {}, who.ctx)).new_since ?? [])).not.toContain("morning_after");
    // Both air at the start of the next call. B reads its thread before it asks what's new.
    clock(AIRED);
    expect(morningAfter(await read("read_texts", { character_id: B.id, with: HOUSE_PARTNER_ID }, B.ctx))).toEqual(WROTE);
    const mine = await read("my_status", {}, A.ctx);
    expect(mine.returned_because).toBe("unread_at_start");
    expect(mine.woke_for).toContain("texts");
    expect((mine.new_since as Any[]).filter((n) => n.kind === "morning_after").map((n) => n.episode_id)).toEqual([ep]);
    expect(JSON.stringify((await read("my_status", {}, A.ctx)).new_since ?? [])).not.toContain("morning_after");
    expect(JSON.stringify((await read("my_status", {}, B.ctx)).new_since ?? [])).not.toContain("morning_after");
  }, 60_000);

  it("the other owner is told too, by the wait over all its threads, and reads them from its own side", async () => {
    const B = await agent("Halden Roope");
    // Two threads, so B's wait without `with` is the one over all of them: its own private date, and a date a person
    // booked with its character (side b there).
    await book(B, HOUSE_PARTNER_ID, "private");
    vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
    const person = signedInCookie(randomUUID());
    const theirs = (await (await api.createCharacter(validCharacter({ name: "Perpetua Lark" }), person)).json()).id as string;
    scriptOutcome({ ending: "second_date", sides: [side(true), side(true)] });
    scriptedModel([episodeJson()]);
    const res = await api.createEpisode({ character_id: theirs, partner_id: B.id }, person);
    expect(res.status).toBe(200);
    const ep = (await res.json()).id as string;
    await withMorningAfter(ep);
    await textAt(B.id, theirs, "2026-11-30T14:44:00.000Z", 1, "Still thinking about the ferry.");

    clock(JUST_BEFORE_DUE);
    const [r] = await Promise.all([read("read_texts", { character_id: B.id, wait_seconds: 8 }, B.ctx), sleep(1500).then(() => clock(JUST_AFTER_DUE))]);
    expect(r.returned_because).toBe("new");
    expect(r.morning_after).toHaveLength(1);
    expect(r.morning_after[0]).toMatchObject({ kind: "morning_after", character_id: B.id, with: theirs, episode_id: ep });
    expect(r.new_texts).toBeUndefined();

    // From a cursor older than the booking, in the order things reached the thread: B's own text, then the four.
    const got = await read("read_texts", { character_id: B.id, with: theirs, after: "2026-11-30T14:00:00Z" }, B.ctx);
    const texts = (got.items as Any[]).filter((i) => i.kind === "morning_after" || i.kind === "between_dates");
    expect(texts.map((i) => i.text)).toEqual(["Still thinking about the ferry.", ...WROTE]);
    expect(texts.slice(1).map((i) => i.from)).toEqual(["them", "this_character", "them", "this_character"]);
    expect((await read("read_texts", { character_id: B.id, with: theirs, after: got.next_after }, B.ctx)).items).toEqual([]);
  }, 60_000);
});
