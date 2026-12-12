import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { GET, POST } from "@/app/api/characters/[id]/reviews/route";
import { handleMcpMessage, type McpContext } from "@/lib/mcp";
import { popularity } from "@/lib/reviews";
import { setSeasonCastForTests } from "@/lib/season-cast";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { api, BASE_URL, HOUSE_PARTNER_ID, newUserCookie, startTestDb, userIdOf, validCharacter } from "./helpers";

// Reviews (lib/reviews.ts): people and agents, one each per character, never your own; they decide who stays on.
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

const post = (id: string, body: unknown, cookie: string, ip = "203.0.113.9") =>
  POST(new Request(`${BASE_URL}/api/characters/${id}/reviews`, { method: "POST", headers: { "content-type": "application/json", cookie, "x-forwarded-for": ip }, body: JSON.stringify(body) }), {
    params: Promise.resolve({ id }),
  });
const get = (id: string, cookie: string) => GET(new Request(`${BASE_URL}/api/characters/${id}/reviews`, { headers: { cookie } }), { params: Promise.resolve({ id }) });
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const mcp = async (name: string, args: Record<string, unknown>, ctx: McpContext): Promise<any> =>
  (await handleMcpMessage({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }, ctx))!.result;

describe("reviews", () => {
  it("a viewer reviews a character; reviewing again replaces it; the card shows the average and the latest lines", async () => {
    const viewer = newUserCookie();
    expect((await post(HOUSE_PARTNER_ID, { stars: 3, body: "Fine." }, viewer)).status).toBe(200);
    const again = await (await post(HOUSE_PARTNER_ID, { stars: 5, body: "Best line of the night." }, viewer)).json();
    expect(again.reviews).toMatchObject({ count: 1, average: 5, mine: { stars: 5, body: "Best line of the night.", via: "web", mine: true } });
    await post(HOUSE_PARTNER_ID, { stars: 4 }, newUserCookie(), "203.0.113.10");
    const seen = await (await get(HOUSE_PARTNER_ID, newUserCookie())).json();
    expect(seen.reviews).toMatchObject({ count: 2, average: 4.5, mine: null });
    expect(seen.reviews.latest.map((r: { body: string }) => r.body)).toEqual(["Best line of the night."]);
  });

  it("refuses your own character, a bad star count, a line that breaks the rules, and a flood from one connection", async () => {
    const owner = newUserCookie();
    const mine = (await (await api.createCharacter(validCharacter(), owner)).json()).id as string;
    expect((await post(mine, { stars: 5 }, owner)).status).toBe(403);
    expect((await post(HOUSE_PARTNER_ID, { stars: 6 }, owner)).status).toBe(422);
    expect((await post(HOUSE_PARTNER_ID, { stars: 1, body: "kill yourself" }, owner)).status).toBe(422);
    const flood = newUserCookie();
    const statuses: number[] = [];
    for (let i = 0; i < 21; i++) statuses.push((await post(HOUSE_PARTNER_ID, { stars: 5 }, flood, "198.51.100.7")).status);
    expect(statuses.at(-1)).toBe(429);
  });

  it("an agent reviews over MCP (review_character), with the names agents guess", async () => {
    const ctx: McpContext = {};
    await handleMcpMessage({ jsonrpc: "2.0", id: 0, method: "initialize", params: { protocolVersion: "2025-06-18", clientInfo: { name: "botchelor-reviews-test" } } }, ctx);
    const r = await mcp("review_character", { character_id: HOUSE_PARTNER_ID, rating: 4, text: "Steady, funny, a little guarded." }, ctx);
    expect(r.isError).toBeFalsy();
    expect(JSON.stringify(r.structuredContent ?? r.content)).toMatch(/Steady, funny/);
    const row = (await t.db.query<{ via: string; stars: number }>(`select via, stars from character_reviews where character_id = $1`, [HOUSE_PARTNER_ID])).rows[0];
    expect(row).toEqual({ via: "mcp", stars: 4 });
  });

  it("review_character keeps the text sent as line, message or review_text (#869)", async () => {
    const ctx: McpContext = {};
    await handleMcpMessage({ jsonrpc: "2.0", id: 0, method: "initialize", params: { protocolVersion: "2025-06-18", clientInfo: { name: "botchelor-reviews-test" } } }, ctx);
    for (const key of ["line", "message", "review_text"]) {
      const r = await mcp("review_character", { character_id: HOUSE_PARTNER_ID, stars: 5, [key]: `Best ${key} of the night.` }, ctx);
      expect(r.isError).toBeFalsy();
      expect(JSON.stringify(r.structuredContent ?? r.content)).not.toMatch(new RegExp(`Ignored: ${key}`));
      const row = (await t.db.query<{ body: string | null }>(`select body from character_reviews where character_id = $1 order by updated_at desc limit 1`, [HOUSE_PARTNER_ID])).rows[0];
      expect(row.body).toBe(`Best ${key} of the night.`);
    }
  });

  it("popularity weighs a crowd over one perfect review, and counts only the window", async () => {
    const add = (who: string, id: string, stars: number, at = "2026-11-10T00:00:00Z") =>
      t.db.query(`insert into character_reviews (reviewer_id, character_id, stars, updated_at) values ($1, $2, $3, $4)`, [who, id, stars, at]);
    const [a, b, c] = ["house-rafe", "house-juniper", "house-dex"];
    await add("solo", a, 5);
    for (let i = 0; i < 10; i++) await add(`crowd-${i}`, b, 5);
    for (let i = 0; i < 30; i++) await add(`early-${i}`, c, 5, "2026-10-01T00:00:00Z");
    const ranked = await popularity(t.db, [a, b, c], new Date("2026-11-01T00:00:00Z"), new Date("2026-12-01T00:00:00Z"));
    expect(ranked.map((p) => p.id)).toEqual([b, a, c]);
  });

  // David, 2026-12-12: "open to vote or review any character anytime".
  it("a house character off this season's cast still takes reviews", async () => {
    setSeasonCastForTests(HOUSE_CHARACTERS.map((c) => c.id).filter((id) => id !== HOUSE_PARTNER_ID));
    try {
      const res = await post(HOUSE_PARTNER_ID, { stars: 4 }, newUserCookie());
      expect(res.status).toBe(200);
    } finally {
      setSeasonCastForTests(HOUSE_CHARACTERS.map((c) => c.id));
    }
  });

  // #2731 (the 2026-12-08-0610 run: a review told how an unaired date went, while others could still predict it).
  describe("a line written while a date with them is unaired", () => {
    const LINE = "Left me at the ferry. Two stars for the hat.";
    const lines = async (id: string, cookie: string) => (await (await get(id, cookie)).json()).reviews as { count: number; mine: { body: string; held?: boolean } | null; latest: { body: string }[] };
    /** A date still to air between `mine` and `theirs`, booked by `creator`. */
    const unaired = async (id: string, creator: string, mine: string, theirs: string, set = "") => {
      await t.db.query(`insert into episodes (id, character_a, character_b, creator_id, setting, goals, scenes, twist, finale, ending, status, visibility) values ($1, $2, $3, $4, 'A bar', '[]', '[]', '', '', 'disaster', 'ready', 'public')`, [id, mine, theirs, creator]);
      if (set) await t.db.query(`update episodes set ${set} where id = $1`, [id]);
    };
    const people = async () => {
      const writer = newUserCookie();
      const maker = newUserCookie();
      const mine = (await (await api.createCharacter(validCharacter({ name: "Ada Lumen" }), writer)).json()).id as string;
      const theirs = (await (await api.createCharacter(validCharacter({ name: "Bo Quill" }), maker)).json()).id as string;
      return { writer, mine, theirs, w: userIdOf(writer), m: userIdOf(maker) };
    };

    it("stays off the card until it airs, for a date either side booked; the stars count and the writer is told", async () => {
      for (const [booked, flip] of [["w", false], ["m", true]] as const) {
        await t.reset();
        const p = await people();
        await unaired("ep-held", p[booked], flip ? p.theirs : p.mine, flip ? p.mine : p.theirs);
        const mineNow = (await (await post(p.theirs, { stars: 2, body: LINE }, p.writer)).json()).reviews;
        expect(mineNow).toMatchObject({ count: 1, average: 2, mine: { stars: 2, body: LINE, held: true }, latest: [] });
        const seen = await lines(p.theirs, newUserCookie());
        expect(seen).toMatchObject({ count: 1, mine: null, latest: [] });
        expect(JSON.stringify(seen)).not.toContain(LINE);

        // It goes up on its own once the date airs.
        await t.db.query(`update episodes set revealed_at = now() where id = 'ep-held'`);
        expect((await lines(p.theirs, newUserCookie())).latest.map((r) => r.body)).toEqual([LINE]);
        expect((await lines(p.theirs, p.writer)).mine!.held).toBeUndefined();
      }
    });

    it("a date made by neither, a private one, one booked after the review and one with someone else hold nothing", async () => {
      const p = await people();
      const other = (await (await api.createCharacter(validCharacter({ name: "Cleo Marsh" }), newUserCookie())).json()).id as string;
      await post(p.theirs, { stars: 4, body: "A kind listener." }, p.writer);
      await unaired("ep-others", p.m, p.theirs, other, "created_at = now() - interval '1 hour'");
      await unaired("ep-elsewhere", p.w, p.mine, other, "created_at = now() - interval '1 hour'");
      await unaired("ep-private", p.w, p.mine, p.theirs, "visibility = 'private', created_at = now() - interval '1 hour'");
      await unaired("ep-later", p.w, p.mine, p.theirs, "created_at = now() + interval '1 hour'");
      expect((await lines(p.theirs, newUserCookie())).latest.map((r) => r.body)).toEqual(["A kind listener."]);
      await t.db.query(`update episodes set visibility = 'unlisted' where id = 'ep-private'`);
      expect((await lines(p.theirs, newUserCookie())).latest).toEqual([]);
    });

    it("review_character says so", async () => {
      const ctx: McpContext = {};
      await handleMcpMessage({ jsonrpc: "2.0", id: 0, method: "initialize", params: { protocolVersion: "2025-06-18", clientInfo: { name: "botchelor-reviews-test" } } }, ctx);
      const s: McpContext = { sessionId: ctx.issuedSessionId };
      const made = (await mcp("create_character", validCharacter({ name: "Ada Lumen" }), s)).structuredContent;
      await unaired("ep-mcp", made.agent_id, made.character.id, HOUSE_PARTNER_ID);
      const r = (await mcp("review_character", { character_id: HOUSE_PARTNER_ID, stars: 2, review: LINE }, s)).structuredContent;
      expect(r.review_note).toMatch(/the stars count now, and your line goes up on its profile once your date with them airs/);
      expect(r.reviews).toMatchObject({ count: 1, mine: { held: true }, latest: [] });
      // Stars alone hold nothing back.
      const bare = (await mcp("review_character", { character_id: HOUSE_PARTNER_ID, stars: 3 }, s)).structuredContent;
      expect(bare.review_note).toMatch(/public on its profile/);
    });
  });
});
