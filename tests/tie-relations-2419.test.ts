import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { setDbForTests } from "@/lib/db";
import { handleMcpMessage } from "@/lib/mcp";
import { kindFromWords, tieChoices, tieFromWords } from "@/lib/social/relations";
import { getTie } from "@/lib/social/ties";
import { startTestDb } from "./helpers";

// #2419 (run 2026-12-01-0610): propose_tie's "repair partner" was saved as a romantic partner (and proposed to another
// owner as one), "bell-and-stamp repair partners" was refused with "pick one from the list" and no list, the note said
// "on both their pages" for an only_you tie, and end_tie on a declined proposal said it was never there.

describe("a love relation is only ever the whole phrase", () => {
  it("an unknown word before partner, ex or crush isn't read as one", () => {
    for (const words of ["repair partner", "dance partner", "my sparring partner", "bell-and-stamp repair partners", "chess ex", "her secret crush"]) {
      expect(kindFromWords(words), words).toBeNull();
      expect(tieFromWords(words), words).toBeNull();
    }
  });

  it("the love words themselves, with their qualifiers, still are; and a tail that isn't love still reads", () => {
    expect(kindFromWords("partner")).toBe("partner");
    expect(kindFromWords("her partner")).toBe("partner");
    expect(kindFromWords("my ex")).toBe("ex");
    expect(kindFromWords("ex-wife")).toBe("ex");
    expect(kindFromWords("his late husband")).toBe("spouse");
    expect(kindFromWords("fake partner")).toBe("fake_couple");
    expect(kindFromWords("my old business partner")).toBe("business_partner");
    expect(kindFromWords("work best friend")).toBe("best_friend");
    expect(kindFromWords("band teammate")).toBe("teammate");
  });
});

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
  setDbForTests(null);
});
beforeEach(async () => {
  await t.reset();
  setDbForTests(t.db);
});
afterEach(() => {
  vi.unstubAllEnvs();
});

const AGENT = "0f0e0d0c-0b0a-4a09-8807-0605040302d1";
const OTHER = "1f1e1d1c-1b1a-4a19-8817-1615141312d2";
const [ADA, TOM, BO] = ["c2419-ada", "c2419-tom", "c2419-bo"];
async function character(id: string, owner: string, name: string) {
  await t.db.query(
    `insert into characters (id, owner_id, is_house, name, age, bio, traits, want, dealbreaker, visibility, created_via)
     values ($1, $2, false, $3, 31, 'Keeps a tide table in every coat.', '["wry"]'::jsonb, 'someone kind', 'liars', 'public', 'mcp')`,
    [id, owner, name],
  );
}
type Result = { isError?: boolean; structuredContent: Record<string, unknown>; content?: { text: string }[] };
const call = async (name: string, args: Record<string, unknown>): Promise<Result> =>
  ((await handleMcpMessage({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }, {})) as { result: Result }).result;
const text = (r: Result) => JSON.stringify(r.structuredContent ?? r.content);

describe("propose_tie and end_tie say what happened", () => {
  it("refuses a dance partner, listing the relations it takes, and never sends it to the other owner", async () => {
    await character(ADA, AGENT, "Ada Quill");
    await character(BO, OTHER, "Bo Lark");
    const r = await call("propose_tie", { character_id: ADA, with: BO, relation: "bell-and-stamp repair partners", agent_id: AGENT });
    expect(r.isError).toBe(true);
    // The warm ones, since Bo is someone else's: never a rivalry offered there.
    expect(text(r)).toContain(tieChoices("agent", { own: false }).map((c) => c.id).join(", "));
    expect(text(r)).not.toMatch(/\bnemesis\b/);
    expect((await t.db.query(`select 1 from social_ties where from_id = $1 or to_id = $1`, [ADA])).rows).toHaveLength(0);
    expect((await t.db.query(`select 1 from notifications where user_id = $1`, [OTHER])).rows).toHaveLength(0);
  });

  it("an only_you tie between two of yours is said to be yours alone to see; a public one, on both pages", async () => {
    await character(ADA, AGENT, "Ada Quill");
    await character(TOM, AGENT, "Tom Quill");
    const hidden = (await call("propose_tie", { character_id: ADA, with: TOM, relation: "teammate", visibility: "only_you", agent_id: AGENT })).structuredContent;
    expect(hidden).toMatchObject({ status: "active", kind: "teammate" });
    expect(hidden.note).toMatch(/only you see it/);
    expect(hidden.note).not.toMatch(/for anyone to see/);
    const open = (await call("propose_tie", { character_id: ADA, with: TOM, relation: "sibling", agent_id: AGENT })).structuredContent;
    expect(open.note).toBe("Live: it's on both their pages, for anyone to see.");
  });

  it("end_tie on a proposal its owner declined tells the asker so", async () => {
    await character(ADA, AGENT, "Ada Quill");
    await character(BO, OTHER, "Bo Lark");
    const asked = (await call("propose_tie", { character_id: ADA, with: BO, relation: "coworker", agent_id: AGENT })).structuredContent as { tie_id: string };
    expect((await call("answer_tie", { tie_id: asked.tie_id, answer: "no", agent_id: OTHER })).isError).toBeUndefined();
    expect((await getTie(t.db, asked.tie_id))?.status).toBe("declined");
    const r = await call("end_tie", { tie_id: asked.tie_id, agent_id: AGENT });
    expect(r.isError).toBe(true);
    expect(text(r)).toMatch(/declined/);
    expect(text(r)).toMatch(/their owner said no, or it lapsed/);
    // Someone with no end in it still hears nothing of it.
    expect(text(await call("end_tie", { tie_id: asked.tie_id, agent_id: "2f2e2d2c-2b2a-4a29-8827-2625242322d3" }))).toMatch(/No tie of theirs/);
  });
});
