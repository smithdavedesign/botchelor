// A private character's own record stays its owner's: its life (goals, days, diary) and its call face answer 404 to
// anyone else, as its photos already did (2026-11-29). So do its reviews and ratings, on the web and over MCP.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as lifeGet } from "@/app/api/characters/[id]/life/route";
import { GET as kitGet } from "@/app/api/face-kit/route";
import { GET as reviewsGet, POST as reviewsPost } from "@/app/api/characters/[id]/reviews/route";
import { POST as ratingsPost } from "@/app/api/characters/[id]/ratings/route";
import { rateCharacter } from "@/lib/ratings";
import { reviewCharacter } from "@/lib/reviews";
import { hiddenCharacter } from "@/lib/souls";
import { randomUUID } from "node:crypto";
import { api, BASE_URL, signedInCookie, startTestDb, TEST_SESSION_SECRET, validCharacter } from "./helpers";

vi.mock("@/lib/sets", async (orig) => ({ ...((await orig()) as object), inBackground: () => {} }));

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const life = (id: string, cookie?: string) =>
  lifeGet(new Request(`${BASE_URL}/api/characters/${id}/life`, { headers: cookie ? { cookie } : {} }), { params: Promise.resolve({ id }) });
const reviews = (id: string, cookie?: string) =>
  reviewsGet(new Request(`${BASE_URL}/api/characters/${id}/reviews`, { headers: cookie ? { cookie } : {} }), { params: Promise.resolve({ id }) });
const post = (path: string, id: string, body: unknown, cookie?: string) =>
  new Request(`${BASE_URL}/api/characters/${id}/${path}`, { method: "POST", headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body) });
const review = (id: string, cookie?: string) => reviewsPost(post("reviews", id, { stars: 4, body: "Lovely." }, cookie), { params: Promise.resolve({ id }) });
const rate = (id: string, cookie?: string) => ratingsPost(post("ratings", id, { category: "likable" }, cookie), { params: Promise.resolve({ id }) });
const kit = (id: string, cookie?: string) => kitGet(new Request(`${BASE_URL}/api/face-kit?character=${id}`, { headers: cookie ? { cookie } : {} }));

describe("a private character's own record", () => {
  it("answers 404 to everyone but its owner, and opens again when it's public", async () => {
    const owner = signedInCookie(randomUUID());
    const id = (await (await api.createCharacter(validCharacter({ name: "Wren Halloway" }), owner)).json()).id as string;
    await t.db.query(`update characters set visibility = 'private' where id = $1`, [id]);

    expect(await hiddenCharacter(t.db, id, null)).toBe(true);
    for (const viewer of [undefined, signedInCookie(randomUUID())]) {
      expect((await life(id, viewer)).status).toBe(404);
      expect((await kit(id, viewer)).status).toBe(404);
    }
    expect((await life(id, owner)).status).toBe(200);
    expect((await kit(id, owner)).status).toBe(200);

    await t.db.query(`update characters set visibility = 'public' where id = $1`, [id]);
    expect(await hiddenCharacter(t.db, id, null)).toBe(false);
    expect((await life(id)).status).toBe(200);
    expect((await kit(id)).status).toBe(200);
  });

  it("keeps its reviews and ratings from anyone but its owner, on the web and over MCP", async () => {
    const ownerId = randomUUID();
    const owner = signedInCookie(ownerId);
    const id = (await (await api.createCharacter(validCharacter({ name: "Wren Halloway" }), owner)).json()).id as string;
    const fan = randomUUID();
    // A review from while it was public stays in the table.
    expect((await review(id, signedInCookie(fan))).status).toBe(200);
    await t.db.query(`update characters set visibility = 'private' where id = $1`, [id]);

    for (const viewer of [undefined, signedInCookie(randomUUID()), signedInCookie(fan)]) {
      const r = await reviews(id, viewer);
      expect(r.status).toBe(404);
      expect(JSON.stringify(await r.json())).not.toContain("Lovely");
      expect((await review(id, viewer)).status).toBe(404);
      expect((await rate(id, viewer)).status).toBe(404);
    }
    const agent = randomUUID();
    expect(await reviewCharacter(t.db, agent, id, { stars: 5 }, "mcp")).toMatchObject({ ok: false, status: 404 });
    expect(await rateCharacter(t.db, agent, id, "likable")).toBeNull();
    const kept = await t.db.query(`select reviewer_id from character_reviews where character_id = $1`, [id]);
    expect(kept.rows.map((r) => r.reviewer_id)).toEqual([fan]);
    expect((await t.db.query(`select 1 from character_ratings where character_id = $1`, [id])).rows).toHaveLength(0);

    // Its owner still reads them.
    const mine = await reviews(id, owner);
    expect(mine.status).toBe(200);
    expect((await mine.json()).reviews.count).toBe(1);

    await t.db.query(`update characters set visibility = 'public' where id = $1`, [id]);
    expect((await reviews(id)).status).toBe(200);
    expect((await review(id, signedInCookie(randomUUID()))).status).toBe(200);
    expect((await rate(id, signedInCookie(randomUUID()))).status).toBe(200);
  });
});
