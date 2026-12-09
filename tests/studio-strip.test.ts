// Studio pictures to show off (lib/studio-strip.ts, the 2026-11-28 showcase pass): only what anyone may see, the best
// first, and on home one per character before a second of anyone.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { studioStrip, stripHref, stripSrc } from "@/lib/studio-strip";
import { waveBars } from "@/app/companion/plan/VoiceNote";
import { seasonIdOf } from "@/lib/season-window";
import { setupEpisode, startTestDb } from "./helpers";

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

const post = async (id: string, character: string, over: Partial<{ rating: string; medium: string; status: string; held: boolean; at: string }> = {}) => {
  await t.db.query(
    `insert into studio_pg_pictures (id, owner_id, character_id, prompt, mime, data, content_rating) values ($1, 'maker', $2, 'p', 'image/png', '\\x00'::bytea, 'pg')`,
    [id, character],
  );
  await t.db.query(
    `insert into showcase_posts (id, owner_id, source, media_id, character_id, rating, medium, status, held, published_at, tags)
     values ($1, 'maker', 'pg', $1, $2, $3, $4, $5, $6, $7::timestamptz, '[]'::jsonb)`,
    [id, character, over.rating ?? "pg", over.medium ?? "picture", over.status ?? "live", over.held ?? false, over.at ?? "2026-11-20T10:00:00Z"],
  );
};
// setupEpisode's characters carry our own test names (lib/our-traffic.ts OUR_TEST_NAMES), which home leaves out: a
// person's own character for home's strip.
const theirs = async () => {
  const e = await setupEpisode();
  await t.db.query(`update characters set name = $2 where id = $1`, [e.character.id, `Pell Ardent ${e.character.id.slice(0, 4)}`]);
  return e;
};
const like = (postId: string, user: string) => t.db.query(`insert into showcase_likes (post_id, user_id) values ($1, $2)`, [postId, user]);

describe("the Studio strip", () => {
  it("shows a public character's safe pictures, the most liked first, and nothing a visitor may not see", async () => {
    const a = await setupEpisode();
    await t.db.query(`insert into creator_profiles (user_id, handle, display_name) values ('maker', 'maker', 'Maker')`);
    await post("a1", a.character.id, { at: "2026-11-20T10:00:00Z" });
    await post("a2", a.character.id, { at: "2026-11-21T10:00:00Z" });
    await post("a3", a.character.id, { rating: "suggestive" });
    await post("a4", a.character.id, { medium: "clip" });
    await post("a5", a.character.id, { status: "pending" });
    await post("a6", a.character.id, { held: true });
    await like("a1", "u1");
    const mine = await studioStrip(t.db, { characterId: a.character.id });
    expect(mine.map((p) => p.id)).toEqual(["a1", "a2"]);
    expect(mine[0]).toMatchObject({ character_id: a.character.id, likes: 1 });
    await t.db.query(`update characters set visibility = 'private' where id = $1`, [a.character.id]);
    expect(await studioStrip(t.db, { characterId: a.character.id })).toEqual([]);
    await t.db.query(`update characters set visibility = 'public' where id = $1`, [a.character.id]);
    await t.db.query(`update creator_profiles set hidden = true where user_id = 'maker'`);
    expect(await studioStrip(t.db)).toEqual([]);
  });

  it("on home, puts one picture per character before a second of anyone", async () => {
    const a = await theirs();
    const b = await theirs();
    await t.db.query(`insert into creator_profiles (user_id, handle, display_name) values ('maker', 'maker', 'Maker')`);
    for (const id of ["a1", "a2", "a3"]) await post(id, a.character.id);
    await post("b1", b.character.id);
    for (const u of ["u1", "u2"]) {
      await like("a1", u);
      await like("a2", u);
    }
    const strip = await studioStrip(t.db, { limit: 2 });
    expect(strip.map((p) => p.id).sort()).toEqual(["a1", "b1"]);
  });

  it("on home, leaves out our own characters unless they're the house's or this season's cast", async () => {
    const a = await theirs();
    const b = await theirs();
    await t.db.query(`insert into creator_profiles (user_id, handle, display_name) values ('maker', 'maker', 'Maker')`);
    for (const id of ["a1", "a2"]) await post(id, a.character.id);
    for (const id of ["b1", "b2"]) await post(id, b.character.id);
    const owner = (await t.db.query<{ owner_id: string }>(`select owner_id from characters where id = $1`, [a.character.id])).rows[0].owner_id;
    await t.db.query(`insert into admins (user_id) values ($1)`, [owner]);
    expect((await studioStrip(t.db)).map((p) => p.character_id)).not.toContain(a.character.id);
    // Its own page still shows it.
    expect((await studioStrip(t.db, { characterId: a.character.id })).map((p) => p.id).sort()).toEqual(["a1", "a2"]);
    // On this season's cast, it's the show's, so home has it again.
    await t.db.query(`insert into season_casts (season_id, character_id, slot, source) values ($1, $2, 1, 'suitor')`, [seasonIdOf(new Date()), a.character.id]);
    expect((await studioStrip(t.db)).map((p) => p.character_id)).toContain(a.character.id);
  });

  it("links each picture to its tile and to the reels at it", () => {
    expect(stripSrc("p 1")).toBe("/api/showcase/p%201/media?size=strip");
    expect(stripHref("p1")).toBe("/showcase/reels?start=p1");
  });
});

describe("the voice note's waveform", () => {
  it("is the same for the same words, and inside the bubble", () => {
    const bars = waveBars("Hey, I'm Nell.");
    expect(bars).toEqual(waveBars("Hey, I'm Nell."));
    expect(bars).toHaveLength(28);
    expect(Math.min(...bars)).toBeGreaterThanOrEqual(10);
    expect(Math.max(...bars)).toBeLessThanOrEqual(100);
  });
});
