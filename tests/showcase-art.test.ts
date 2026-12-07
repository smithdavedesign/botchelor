import sharp from "sharp";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as listGet } from "@/app/api/showcase/route";
import { GET as mediaGet } from "@/app/api/showcase/[id]/media/route";
import { POST as artPost } from "@/app/api/admin/showcase/art/route";
import * as moderation from "@/lib/adult/moderation";
import { addArt, releaseArt } from "@/lib/showcase-art";
import { listShowcase, showcaseFacets } from "@/lib/showcase";
import { madeOf } from "@/lib/showcase-made";
import { decidePost, moderationQueue, reratePost } from "@/lib/showcase-moderation";
import { api, BASE_URL, newUserCookie, startTestDb, TEST_SESSION_SECRET, validCharacter } from "./helpers";

// Original art on the showcase (lib/showcase-art.ts; David, 2026-12-07): pictures of no character.

let t: Awaited<ReturnType<typeof startTestDb>>;
let check: ReturnType<typeof vi.spyOn>;
const anyone = { id: null, admin: false, ratings: ["pg" as const] };
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
  check = vi.spyOn(moderation, "checkRating").mockResolvedValue({ ok: true, rating: "pg", clothing: "CLOTHED", via: "test" });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});
const picture = () => sharp({ create: { width: 90, height: 120, channels: 3, background: { r: 20, g: 120, b: 90 } } }).webp().toBuffer();
const add = async (file: string, title = "Fox ninja") => addArt(t.db, { file, title, style: "anime", gender: "women", model: "test/model", bytes: await picture() });

describe("original art", () => {
  it("goes up with a title and no character, beside everyone's posts, and serves its picture to anyone", async () => {
    expect(await add("T1-1")).toEqual({ ok: true, id: "art-t1-1", added: true });
    expect((await listShowcase(t.db, anyone)).posts).toEqual([]);
    expect(await releaseArt(t.db)).toEqual({ posted: 1, waiting: 0 });
    const { posts } = (await (await listGet(new Request(`${BASE_URL}/api/showcase`))).json()) as { posts: { id: string }[] };
    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatchObject({ source: "art", character: null, partner: null, title: "Fox ninja", rating: "pg", medium: "picture", aspect: "3:4", remixable: false, creator: { handle: "botchelor" } });
    const res = await mediaGet(new Request(`${BASE_URL}/api/showcase/${posts[0].id}/media`), { params: Promise.resolve({ id: posts[0].id }) });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/jpeg");
    expect(await madeOf(t.db, anyone, posts[0].id)).toMatchObject({ characters: [], prompt: null, model: { id: "test/model" } });
    // The reels' mixed order takes it too.
    expect((await listShowcase(t.db, anyone, { sort: "trending" }, { mix: true })).posts).toHaveLength(1);
  });

  it("is found by its own filter, style, gender and title, and isn't anyone's character", async () => {
    await add("T1-1");
    await releaseArt(t.db);
    const n = async (f: Parameters<typeof listShowcase>[2]) => (await listShowcase(t.db, anyone, f)).posts.length;
    expect([await n({ whose: "art" }), await n({ style: "anime" }), await n({ gender: "women" }), await n({ q: "fox" })]).toEqual([1, 1, 1, 1]);
    expect([await n({ whose: "show" }), await n({ style: "realistic" }), await n({ gender: "others" }), await n({ from: "studio" }), await n({ q: "bear" })]).toEqual([0, 0, 0, 0, 0]);
    expect(await showcaseFacets(t.db, anyone)).toMatchObject({ whose: [["art", 1]], style: [["anime", 1]], gender: [["women", 1]], character: [], from: [] });
  });

  it("keeps only what the PG check rates pg", async () => {
    check.mockResolvedValueOnce({ ok: true, rating: "suggestive", clothing: "REVEALING", via: "test" });
    expect(await add("T1-1")).toMatchObject({ ok: false, status: 422 });
    check.mockResolvedValueOnce({ ok: false, reason: "the PG check: someone could be under 18", checked: true });
    expect(await add("T1-2")).toMatchObject({ ok: false, status: 422 });
    check.mockResolvedValueOnce({ ok: false, reason: "the PG check couldn't run", checked: false });
    expect(await add("T1-3")).toMatchObject({ ok: false, status: 503 });
    expect((await t.db.query(`select id from showcase_art`)).rows).toEqual([]);
  });

  it("keeps a picture once, and puts up no more than a day's however often the job runs", async () => {
    for (const f of ["T1-1", "T1-2", "T1-3"]) await add(f);
    expect(await add("T1-1")).toMatchObject({ ok: true, added: false });
    expect(check).toHaveBeenCalledTimes(3);
    expect(await releaseArt(t.db, 2)).toEqual({ posted: 2, waiting: 1 });
    expect(await releaseArt(t.db, 2)).toEqual({ posted: 0, waiting: 1 });
    await t.db.query(`update showcase_posts set created_at = now() - interval '1 day'`);
    expect(await releaseArt(t.db, 2)).toEqual({ posted: 1, waiting: 0 });
  });

  it("is never moved to After Dark, reaches the moderators when reported, and once taken down stays down", async () => {
    await add("T1-1");
    await releaseArt(t.db);
    const id = "post-art-t1-1";
    for (const to of ["after_dark", "check"] as const) expect(await reratePost(t.db, id, to)).toMatchObject({ ok: false, status: 422 });
    await t.db.query(`update showcase_posts set held = true`);
    expect(await moderationQueue(t.db)).toMatchObject([{ id, character: "Fox ninja", mime: "image/jpeg" }]);
    expect(await decidePost(t.db, "admin", id, "remove")).toBe(true);
    await t.db.query(`update showcase_posts set created_at = now() - interval '2 days'`);
    expect(await releaseArt(t.db)).toEqual({ posted: 0, waiting: 0 });
    expect((await listShowcase(t.db, anyone)).posts).toEqual([]);
  });

  it("is the only kind of post with no character, and only an admin adds it", async () => {
    await api.createCharacter(validCharacter(), newUserCookie());
    await expect(t.db.query(`insert into showcase_posts (id, owner_id, source, media_id, rating, medium) values ('x', 'u', 'pg', 'm', 'pg', 'picture')`)).rejects.toThrow();
    const res = await artPost(new Request(`${BASE_URL}/api/admin/showcase/art`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "release" }) }));
    expect(res.status).toBe(403);
  });
});
