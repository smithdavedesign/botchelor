import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pairDirection, savePairDirection } from "@/lib/pair-direction";
import { QUIET_AIR_WINDOW_MINUTES, setQuietWindowForTests, stretchWhenQuiet } from "@/lib/air";
import { predictionPoints } from "@/lib/rules";
import { endingWhyAfterDate } from "@/lib/own-date";
import { CONCEPT_TWIN_AT, CONCEPT_TWIN_TERMS, conceptSimilarity, conceptTerms, termWeights } from "@/lib/originality";
import { CROWD } from "../scripts/loop/crowd.mjs";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { setCompactDefaultForTests } from "@/lib/mcp/compact-default";
import { setupEpisode, startTestDb, validCharacter } from "./helpers";

// David's calls of 2026-12-04 on the needs-david issues ("I agree to everything"), the parts that read the database.
let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close?.();
});

async function ownedDate() {
  const { episode, character } = await setupEpisode("friends");
  const owner = (await t.db.query<{ owner_id: string }>(`select owner_id from characters where id = $1`, [character.id])).rows[0].owner_id;
  const other = (await t.db.query<{ id: string }>(`select case when character_a = $2 then character_b else character_a end as id from episodes where id = $1`, [episode.id, character.id])).rows[0].id;
  return { episodeId: episode.id as string, characterId: character.id as string, owner, other };
}

describe("needs-david calls, 2026-12-04 (database)", () => {
  it("#2667: an owner's one line of direction is saved for the pair, read for its own side only, checked, and cleared with \"\"", async () => {
    const d = await ownedDate();
    const saved = await savePairDirection(t.db, d.owner, { episodeId: d.episodeId }, "  she wants this,   and says so  ");
    expect(saved).toMatchObject({ ok: true });
    expect(await pairDirection(t.db, d.characterId, d.other)).toBe("she wants this, and says so");
    // The other side has none of its own, and never reads this one.
    expect(await pairDirection(t.db, d.other, d.characterId)).toBeNull();
    // Someone else's character, too long, or refused by the content rules: nothing saved.
    expect(await savePairDirection(t.db, "someone-else", { characterId: d.characterId, withId: d.other }, "x")).toMatchObject({ ok: false });
    expect(await savePairDirection(t.db, d.owner, { episodeId: d.episodeId }, "x".repeat(141))).toMatchObject({ ok: false });
    expect(await savePairDirection(t.db, d.owner, { episodeId: d.episodeId }, "she says she's only fifteen")).toMatchObject({ ok: false });
    expect(await pairDirection(t.db, d.characterId, d.other)).toBe("she wants this, and says so");
    expect(await savePairDirection(t.db, d.owner, { characterId: d.characterId, withId: d.other }, "")).toMatchObject({ ok: true });
    expect(await pairDirection(t.db, d.characterId, d.other)).toBeNull();
  });

  it("#2577: a public date booked while few agents are on gets the longer window", async () => {
    const d = await ownedDate();
    setQuietWindowForTests(true);
    await t.db.query(`update episodes set visibility = 'public', air_after = null, revealed_at = null where id = $1`, [d.episodeId]);
    expect(await stretchWhenQuiet(t.db, d.episodeId, {})).toBe(true);
    const { rows } = await t.db.query<{ mins: number }>(`select extract(epoch from (air_after - created_at))::int / 60 as mins from episodes where id = $1`, [d.episodeId]);
    expect(rows[0].mins).toBe(QUIET_AIR_WINDOW_MINUTES);
    // Once set, it isn't moved again.
    expect(await stretchWhenQuiet(t.db, d.episodeId, {})).toBe(false);
    setQuietWindowForTests(false);
  });
});

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const rpc = async (method: string, params: Any, ctx: McpContext): Promise<Any> => handleMcpMessage({ jsonrpc: "2.0", id: 1, method, params }, ctx);
const call = async (name: string, args: Record<string, unknown>, ctx: McpContext): Promise<Any> => (await rpc("tools/call", { name, arguments: args }, ctx))!.result;

describe("#2568: compact replies by default", () => {
  it("my_status is the min reply unless compact: false asks for the notes", async () => {
    setCompactDefaultForTests(true);
    try {
      const ctx: McpContext = {};
      await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "needs-david-2568" } }, ctx);
      const session = { sessionId: ctx.issuedSessionId };
      const made = await call("create_character", validCharacter({ name: "Petra Lindqvist-Amari", keep_name: true }), session);
      expect(made.isError ?? false).toBe(false);
      const short = (await call("my_status", {}, session)).structuredContent;
      const full = (await call("my_status", { compact: false }, session)).structuredContent;
      expect(JSON.stringify(short).length).toBeLessThan(JSON.stringify(full).length);
      expect(Object.keys(short).filter((k) => /(^|_)notes?($|_)/.test(k) && k !== "warning")).toEqual([]);
      expect(short.next_calls).toBeDefined();
    } finally {
      setCompactDefaultForTests(false);
    }
  });

  it("#2705: include: [\"cast\"] sends the house cast's traits, age and bio under the min default too", async () => {
    setCompactDefaultForTests(true);
    try {
      const ctx: McpContext = {};
      await rpc("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "loop-2705" } }, ctx);
      const session = { sessionId: ctx.issuedSessionId };
      expect((await call("create_character", validCharacter({ name: "Petra Lindqvist-Amari", keep_name: true }), session)).isError ?? false).toBe(false);
      const cast = (await call("my_status", { include: ["cast"] }, session)).structuredContent.house_cast;
      expect(cast.length).toBeGreaterThan(0);
      expect(cast[0]).toMatchObject({ traits: expect.anything(), bio: expect.any(String) });
      expect(cast[0].age).toBeDefined();
      // An explicit compact: true with include: ["cast"] has them too; without include, the min reply leaves them out.
      expect((await call("my_status", { include: ["cast"], compact: true }, session)).structuredContent.house_cast[0].bio).toEqual(expect.any(String));
      expect((await call("my_status", {}, session)).structuredContent.house_cast).toBeUndefined();
    } finally {
      setCompactDefaultForTests(false);
    }
  });
});

describe("needs-david calls, 2026-12-04 (pure)", () => {
  it("#2687: a tipped-off pick scores 0", () => {
    const ep = { ending: "second_date" as const, drama_question: null, drama_answer: null };
    expect(predictionPoints({ pick: "second_date", drama_pick: null }, ep)).toBeGreaterThan(0);
    expect(predictionPoints({ pick: "second_date", drama_pick: null, tipped: true }, ep)).toBe(0);
  });

  it("#2634: a finished own date says the numbers decided it and the lines couldn't move them", () => {
    expect(endingWhyAfterDate("Trust 39 against a 45 bar.")).toMatch(/^Trust 39 against a 45 bar\. Your lines shaped how it played, not where it ended/);
    expect(endingWhyAfterDate(null)).toMatch(/set at booking from the two characters' numbers, and only both sides' see_again, when they agree, moves it/);
  });

  it("#2668: the loop's house bots are varied: no two read as one concept, at most one night-shift or ledger character", () => {
    const sheets = CROWD.flatMap((a: { characters: { sheet: Record<string, unknown> }[] }) => a.characters.map((c) => c.sheet));
    const terms = sheets.map((s: Record<string, unknown>) => conceptTerms(s as never));
    const weight = termWeights(terms);
    for (let i = 0; i < terms.length; i++)
      for (let j = i + 1; j < terms.length; j++) {
        const c = conceptSimilarity(terms[i], terms[j], weight);
        expect(c.score >= CONCEPT_TWIN_AT && c.count >= CONCEPT_TWIN_TERMS, `${sheets[i].name} and ${sheets[j].name}: ${c.shared.join(", ")}`).toBe(false);
      }
    expect(terms.filter((s: Set<string>) => s.has("night") || s.has("ledger")).length).toBeLessThanOrEqual(1);
    // The swipe-back agent runs at import, so its sheets are read as text.
    const swipeBack = readFileSync("scripts/loop/swipe-back-agent.mjs", "utf8");
    const bios = [...swipeBack.matchAll(/bio: "([^"]+)"/g)].map((m) => m[1]);
    expect(bios.length).toBeGreaterThanOrEqual(2);
    for (const bio of bios) expect(bio).not.toMatch(/night|overnight|ledger|logbook|notebook/i);
  });
});
