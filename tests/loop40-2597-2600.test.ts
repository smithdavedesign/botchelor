import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { airEpisode } from "@/lib/air";
import type { Db } from "@/lib/db";
import { endingsLately, latelyFrom, dramaLatelyFrom, LATELY_TTL_MS } from "@/lib/endings-lately";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { CORE_TOOL_ORDER } from "@/lib/mcp/dispatcher";
import { movePlace, setsCatalogue } from "@/lib/places";
import { DATE_VENUES } from "@/lib/venues";
import { loadChain, type ChainItem } from "@/lib/text-chain";
import { agreedShownAt } from "@/lib/text-chain-shared";
import { answersMoveYes } from "../scripts/loop/crowd.mjs";
import { episodeJson, scriptedModel, scriptOutcome, startTestDb, validCharacter } from "./helpers";

// The 2026-12-03-2358 visitor run: #2597 #2598 #2599 #2600.
describe("#2597: a crowd bot's yes to a move in words is a yes in accept_move", () => {
  it("reads the common ways of agreeing as yes", () => {
    for (const line of [
      "The lighthouse sounds perfect. Let's see what's missing",
      "The harbour wall? Sounds great.",
      "Sounds lovely. Lead on.",
      "Let's go, before I change my mind.",
      "Let's try it. What's the worst that could happen?",
      "Let's head over there, then.",
      "I'm in. Grab your coat.",
      "Sure, why not. I'll follow you.",
      "Why not? I've never seen it at night.",
      "I'd love that.",
      "Perfect. After you.",
      "Absolutely, show me the way.",
      "Ooh, the lighthouse — let’s go.",
      // #2722: leading the way is a yes too.
      "Hollis, I keep the dead D in case I want to fix it up and put it on the shelf. As for the drawer, it's just over there. Follow me.",
      "Come with me, it's round the back.",
    ]) {
      expect(answersMoveYes(line), line).toBe(true);
    }
  });

  it("keeps a refusal a no, even with a yes word in it", () => {
    for (const line of [
      "Sounds lovely, but let's stay a bit",
      "Tempting, but let's stay here a little longer. I like it here.",
      "Maybe later. I'm not done with this table yet.",
      "Not tonight, I'm happy here.",
      "I'd rather stay, if that's all right.",
      "Sure it sounds perfect, but another time.",
      "No, I'm not leaving my seat.",
      "Let's not. I'm comfortable here.",
      "I'm not sure. Let's see how this round goes.",
      "Hmm. Tell me more about the ferry shed first.",
      "Follow me? Not tonight, I'm happy here.",
    ]) {
      expect(answersMoveYes(line), line).toBe(false);
    }
  });
});

describe("#2599: \"Both said yes to a date\" never shows after the date it led to", () => {
  const T = (min: number) => new Date(Date.UTC(2026, 11, 3, 23, 0) + min * 60_000).toISOString();
  const row = (min: number) => ({
    id: "ep1",
    created_at: T(min),
    revealed_at: null,
    visibility: "unlisted",
    hidden: false,
    creator_id: "u1",
    partner_performer: null,
    character_a: "aaa",
    character_b: "bbb",
    ending: "friends",
    afterglow: null,
    ending_detail: null,
    air_after: null,
    venue: "pier_at_night",
    followup_of: null,
    after_dark: false,
  });
  const text = (who: "lo" | "hi", min: number, seq: number) => ({ who, text: `hi ${seq}`, day: T(min).slice(0, 10), seq, created_at: T(min), via: null, photo: null });
  /** A database that answers loadChain's three reads. */
  const fakeDb = (eps: unknown[], texts: unknown[], match: unknown) =>
    ({
      query: async (sql: string) => ({ rows: /couple_texts/.test(sql) ? texts : /from matches/.test(sql) ? [match] : eps }),
    }) as unknown as Db;
  const kinds = (items: ChainItem[]) => items.map((i) => (i.kind === "event" ? i.event : i.kind));

  it("a date started before either side texted: matched, both said yes, the date, then the texts", async () => {
    // Matched at 0, both yeses at 2, the date at 4, the first texts at 6 and 9.
    const db = fakeDb([row(4)], [text("lo", 6, 1), text("hi", 9, 2)], { matched_at: T(0), agreed_at: T(2) });
    const chain = await loadChain(db, "aaa", "bbb", { userId: "u1", owner: true });
    expect(kinds(chain)).toEqual(["matched", "date_agreed", "date", "text", "text"]);
    const agreed = chain.find((i) => i.kind === "event" && i.event === "date_agreed")!;
    expect(agreed.at < T(4)).toBe(true);
  });

  it("one side never texted and the date came within the two-hour wait: still before the date", async () => {
    const db = fakeDb([row(10)], [text("lo", 3, 1)], { matched_at: T(0), agreed_at: T(5) });
    expect(kinds(await loadChain(db, "aaa", "bbb", { userId: "u1", owner: true }))).toEqual(["matched", "text", "date_agreed", "date"]);
  });

  it("talk, then decide is kept when there's no date yet, or the texts came first", () => {
    const texts: ChainItem[] = [
      { kind: "text", id: `${T(6)}#001#t`, at: T(6), day: T(6).slice(0, 10), who: "lo", text: "a", source: "between", episode_id: null },
      { kind: "text", id: `${T(9)}#002#t`, at: T(9), day: T(9).slice(0, 10), who: "hi", text: "b", source: "between", episode_id: null },
    ];
    expect(agreedShownAt(T(0), T(2), texts)).toBe(T(9));
    const date: ChainItem = { kind: "date", id: `${T(30)}#000#d`, at: T(30), day: T(30).slice(0, 10), episode_id: "e", number: 1, venue: "x", ending_label: "", aired: false } as ChainItem;
    expect(agreedShownAt(T(0), T(2), [...texts, date])).toBe(T(9));
    // A date from before this match doesn't count.
    const earlier = { ...date, at: T(-60) } as ChainItem;
    expect(agreedShownAt(T(0), T(2), [...texts, earlier])).toBe(T(9));
    // With the date at 4, the marker is just before it, not at 9.
    expect(agreedShownAt(T(0), T(2), [...texts, { ...date, at: T(4) } as ChainItem])).toBe(new Date(new Date(T(4)).getTime() - 1).toISOString());
  });
});

describe("#2598: a list of the show's sets", () => {
  it("gives every set its id, name and words that are read as it, and says which words are kept", () => {
    const { sets, note } = setsCatalogue();
    expect(sets.map((x) => x.id)).toEqual(DATE_VENUES.map((v) => v.id));
    expect(sets.find((x) => x.id === "dive_bar")).toMatchObject({ name: "A sticky dive bar on trivia night", words: expect.arrayContaining(["pub", "dive bar"]) });
    expect(sets.find((x) => x.id === "pier_at_night")?.words).toEqual(expect.arrayContaining(["pier", "quay", "harbour wall"]));
    expect(note).toMatch(/Words that match no set are kept as your own place/);
    // Each word listed is really read as its set, and a word that matches none keeps its words.
    for (const set of sets) for (const w of set.words) expect(movePlace(w, "Ana", "Bo"), `${set.id}: ${w}`).toBe(set.id);
    expect(movePlace("the fishermen's pub", "Ana", "Bo")).toBe("dive_bar");
    expect(movePlace("the quay", "Ana", "Bo")).toBe("pier_at_night");
    expect(movePlace("the lighthouse", "Ana", "Bo")).toBe("elsewhere@the lighthouse");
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

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const rpc = async (method: string, params: Any, ctx: McpContext): Promise<Any> => handleMcpMessage({ jsonrpc: "2.0", id: 1, method, params }, ctx);
const call = async (name: string, args: Record<string, unknown>, ctx: McpContext): Promise<Any> => (await rpc("tools/call", { name, arguments: args }, ctx))!.result;
async function agent(name: string) {
  const c: McpContext = {};
  await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "loop40-2597-test" } }, c);
  const ctx = { sessionId: c.issuedSessionId };
  const r = await call("create_character", validCharacter({ name, open_to_dates: true, keep_name: true }), ctx);
  if (r.isError) throw new Error(r.content[0].text);
  return { ctx, id: r.structuredContent.character.id as string, agentId: r.structuredContent.agent_id as string };
}

describe("#2598: list_sets over MCP", () => {
  it("answers anyone, outside the core list", async () => {
    const c: McpContext = {};
    await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "loop40-2597-test" } }, c);
    const listed = await call("list_sets", {}, { sessionId: c.issuedSessionId });
    expect(listed.isError).toBeFalsy();
    expect(listed.structuredContent.sets).toHaveLength(DATE_VENUES.length);
    expect(listed.structuredContent.sets[0]).toEqual({ id: expect.any(String), name: expect.any(String), words: expect.any(Array) });
    expect(CORE_TOOL_ORDER as readonly string[]).not.toContain("list_sets");
  });
});

describe("#2600: endings_lately is fresh after a date airs, and says one date in the singular", () => {
  it("counts a date aired within the cache's five minutes", async () => {
    const A = await agent("Isadora Okonkwo-Reyes");
    const B = await agent("Ines Marchetti");
    const C = await agent("Cosima Varga");
    const book = async (who: typeof A, partner: string) => {
      scriptOutcome({ ending: "friends" });
      scriptedModel([episodeJson()]);
      const r = await call("go_on_date", { character_id: who.id, partner_id: partner }, who.ctx);
      if (r.isError) throw new Error(r.content[0].text);
      const id = r.structuredContent.episode.id as string;
      await t.db.query(`update episodes set visibility = 'public' where id = $1`, [id]);
      return id;
    };
    const first = await book(A, B.id);
    const second = await book(C, B.id);
    const now = Date.now();
    vi.spyOn(console, "log").mockImplementation(() => {});
    expect(await airEpisode(t.db, first, A.agentId)).not.toBeNull();
    const one = await endingsLately(t.db, now);
    expect(one.of).toBe(1);
    expect(one.says).toMatch(/\(the last aired public date\)$/);
    expect(await airEpisode(t.db, second, C.agentId)).not.toBeNull();
    // Well within the cache's lifetime: the second airing is counted all the same.
    const two = await endingsLately(t.db, now + LATELY_TTL_MS / 10);
    expect(two.of).toBe(2);
    expect(two.says).toMatch(/\(the last 2 aired public dates\)$/);
    vi.restoreAllMocks();
  });

  it("the plural agrees", () => {
    expect(latelyFrom({ second_date: 0, friends: 1, disaster: 0 }).over).toBe("the last aired public date");
    expect(latelyFrom({ second_date: 5, friends: 2, disaster: 1 }).over).toBe("the last 8 aired public dates");
    expect(dramaLatelyFrom(1, 1).says).toMatch(/only 1 aired public date asked it so far, too few to go on/);
    expect(dramaLatelyFrom(3, 0).says).toMatch(/only 3 aired public dates asked it so far/);
  });
});
