import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as publishPost } from "@/app/api/showcase/posts/route";
import { POST as profilePost } from "@/app/api/creator-profile/route";
import { galleryCounts } from "@/lib/adult/gallery";
import { characterMedia, ownMedia } from "@/lib/adult/media";
import { nightHow, pickerData } from "@/lib/adult/pair-pick";
import { ownReels } from "@/lib/adult/reels";
import { eligiblePair, listCastPairs, pairCovers } from "@/lib/adult/scenes";
import { saveAdultSettings } from "@/lib/adult/settings";
import { claimAdmin } from "@/lib/admins";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { pairKey } from "@/lib/relationships";
import { setSeasonCastForTests } from "@/lib/season-cast";
import { bestOf, listShowcase, publishBest } from "@/lib/showcase";
import { api, BASE_URL, newUserCookie, passBaseAge, signedInCookie, startTestDb, TEST_SESSION_SECRET, userIdOf, validCharacter } from "./helpers";

// A pair where neither character is the maker's (David, 2026-12-01: "If I choose to match two original/agent characters
// It doesnt show in my reels, or my overview, I can't publish the assets either"): Botchelor's originals and agents'
// characters (created_via 'mcp', owned by another account) are the maker's work, everywhere "yours" is listed, and the
// maker publishes it at once. Someone else's personal character still waits for its owner's OK.

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-01T12:00:00Z"));
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
  vi.stubEnv("ADULT_MODE", "1");
  vi.stubEnv("VERCEL", "");
  vi.stubEnv("VERCEL_ENV", "");
  setSeasonCastForTests([HOUSE_CHARACTERS[0].id, HOUSE_CHARACTERS[1].id]);
  await saveAdultSettings(t.db, { enabled: true, openrouter_key: "placeholder-text-ABCD", venice_key: "placeholder-venice", hive_key: "placeholder-hive" });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  setSeasonCastForTests(null);
});

const PNG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const req = (path: string, init: RequestInit & { cookie?: string } = {}) =>
  new Request(`${BASE_URL}${path}`, { ...init, headers: { "content-type": "application/json", ...(init.cookie ? { cookie: init.cookie } : {}) } });

/** Two characters made over MCP by another account (an agent's, or the house admin's: Botchelor's originals), open to After Dark. */
async function agentPair() {
  const agentRaw = newUserCookie();
  const agent = userIdOf(agentRaw);
  const make = async (name: string) => (await (await api.createCharacter(validCharacter({ name }), agentRaw)).json()).id as string;
  const x = await make("Dani Vosk");
  const y = await make("Kenta Morioka");
  await t.db.query(`update characters set created_via = 'mcp', after_dark_open = true where id = any($1::text[])`, [[x, y]]);
  await passBaseAge(t.db, x, y);
  const [a, b] = pairKey(x, y);
  return { agent, a, b };
}

/** Someone After Dark is open to, with a creator handle, who has none of these characters. */
async function maker(opts: { admin?: boolean } = {}) {
  const raw = newUserCookie();
  const id = userIdOf(raw);
  await t.db.query(`insert into adult_entitlements (user_id, subscription_status, age_verified_at) values ($1, 'active', now())`, [id]);
  if (opts.admin) await claimAdmin(t.db, id);
  const cookie = signedInCookie(id);
  await profilePost(req("/api/creator-profile", { method: "POST", cookie, body: JSON.stringify({ handle: `maker${id.slice(0, 5)}`.toLowerCase(), display_name: "The maker" }) }));
  return { id, cookie };
}

const media = async (owner: string, a: string, b: string | null, kind = "scene") => {
  const id = crypto.randomUUID();
  await t.db.query(
    `insert into adult_images (id, owner_id, character_id, character_b, kind, prompt, mime, data, status, content_rating) values ($1, $2, $3, $4, $5, 'p', $6, $7, 'ready', 'nsfw')`,
    [id, owner, a, b, kind, kind === "video" ? "video/mp4" : "image/png", PNG],
  );
  return id;
};

/** Their night of the pair: lines in its scene, a picture, two shots filmed and joined as the night's video. */
async function night(owner: string, a: string, b: string) {
  await t.db.query(`insert into adult_scenes (id, owner_id, character_a, character_b, lines) values ($1, $2, $3, $4, $5::jsonb)`, [
    crypto.randomUUID(), owner, a, b, JSON.stringify([{ who: "a", text: "Hello." }, { who: "b", text: "Hi." }]),
  ]);
  const picture = await media(owner, a, b);
  const shots = [await media(owner, a, b, "video"), await media(owner, a, b, "video")];
  const reel = crypto.randomUUID();
  await t.db.query(`insert into adult_reels (id, owner_id, character_a, character_b, status, shots) values ($1, $2, $3, $4, 'ready', $5::jsonb)`, [
    reel, owner, a, b, JSON.stringify(shots.map((m, i) => ({ line: i, who: "a", text: "", motion: "", status: "ready", media_id: m }))),
  ]);
  return { picture, shots, reel };
}

const publish = async (cookie: string, media_id: string) =>
  (await (await publishPost(req("/api/showcase/posts", { method: "POST", cookie, body: JSON.stringify({ source: "after_dark", media_id }) }))).json()) as { status?: string; post_id?: string; error?: string };

describe("a pair of two originals or agents' characters is the maker's work", () => {
  it("is in their Gallery, Reels, hub and character pages, as a pair of their own would be", async () => {
    const { a, b } = await agentPair();
    const me = await maker();
    expect(await eligiblePair(t.db, me.id, a, b)).toEqual([a, b]);
    const { picture, shots, reel } = await night(me.id, a, b);
    // The Gallery's Yours tab (app/after-dark/gallery): every picture and clip, and the night's video.
    expect((await ownMedia(t.db, me.id)).map((m) => m.id).sort()).toEqual([picture, ...shots].sort());
    expect(await galleryCounts(t.db, me.id)).toMatchObject({ pictures: 1 });
    expect((await ownReels(t.db, me.id)).map((r) => r.id)).toEqual([reel]);
    // The hub: the night under way, with its cover.
    const { nights } = pickerData(await listCastPairs(t.db, me.id));
    expect(nights.map((p) => [p.a.id, p.b.id])).toEqual([[a, b]]);
    expect((await pairCovers(t.db, me.id, [[a, b]])).size).toBe(1);
    // Each one's page on After Dark (app/after-dark/characters/[id]): what they made of them.
    expect((await characterMedia(t.db, a, me.id)).map((m) => m.id)).toContain(picture);
    // Nobody else's: the agent who made the two characters sees none of it.
    const other = await maker();
    expect(await ownMedia(t.db, other.id)).toEqual([]);
  });

  it("stays on the hub once started over: the saved nights keep it theirs", async () => {
    const { a, b } = await agentPair();
    const me = await maker();
    await night(me.id, a, b);
    // Start over (lib/adult/scenes.ts resetScene): the night saved, the scene empty again at chapter 1.
    await t.db.query(`insert into adult_nights (id, owner_id, character_a, character_b, lines, chapter) values ($1, $2, $3, $4, '[]'::jsonb, 1)`, [crypto.randomUUID(), me.id, a, b]);
    await t.db.query(`update adult_scenes set lines = '[]'::jsonb, chapter = 1 where owner_id = $1`, [me.id]);
    const { nights } = pickerData(await listCastPairs(t.db, me.id));
    expect(nights.map((p) => [p.a.id, p.b.id, p.saved])).toEqual([[a, b, 1]]);
    expect(nightHow(nights[0])).toBe("1 night saved");
    // Someone with no night of them has nothing under way.
    expect(pickerData(await listCastPairs(t.db, (await maker()).id)).nights).toEqual([]);
  });

  it("publishes at once under the maker's handle, by hand and with Publish my best work, keeping who was in it", async () => {
    const { agent, a, b } = await agentPair();
    const me = await maker({ admin: true });
    const { picture, shots } = await night(me.id, a, b);
    // By hand: live at once, nobody asked.
    const posted = await publish(me.cookie, shots[0]);
    expect(posted).toMatchObject({ status: "live" });
    expect((await t.db.query(`select 1 from showcase_consents`)).rows).toHaveLength(0);
    // The record of who made what with which characters: the maker, and both of the pair.
    expect((await t.db.query(`select owner_id, character_id, character_b from showcase_posts where id = $1`, [posted.post_id])).rows).toEqual([{ owner_id: me.id, character_id: a, character_b: b }]);
    // On the showcase (the Reels tab) for them, under After Dark's side.
    const v = { id: me.id, admin: true, ratings: ["pg", "suggestive", "nsfw"] as ("pg" | "suggestive" | "nsfw")[] };
    expect((await listShowcase(t.db, v, { side: "after_dark" })).posts.map((p) => p.id)).toEqual([posted.post_id]);
    // Their best work counts it, as a pair with the house cast is counted.
    await t.db.query(`insert into adult_media_thumbs (owner_id, media_id, rating) values ($1, $2, 1)`, [me.id, picture]);
    expect((await bestOf(t.db, me.id)).after_dark).toContain(picture);
    expect(await publishBest(t.db, me.id)).toMatchObject({ ok: true, published: 1, failed: 0 });
    expect((await t.db.query(`select status from showcase_posts where media_id = $1`, [picture])).rows).toEqual([{ status: "live" }]);
    // The agent who made the characters doesn't own the posts.
    expect((await t.db.query(`select count(*)::int as n from showcase_posts where owner_id = $1`, [agent])).rows[0].n).toBe(0);
  });

  it("one left waiting from before goes up when published again, and nobody is asked any more", async () => {
    const { agent, a, b } = await agentPair();
    const me = await maker({ admin: true });
    const pic = await media(me.id, a, b);
    // As #2407 found it: pending, the agent asked.
    await t.db.query(
      `insert into showcase_posts (id, owner_id, source, media_id, character_id, character_b, rating, medium, status) values ('old', $1, 'after_dark', $2, $3, $4, 'nsfw', 'picture', 'pending')`,
      [me.id, pic, a, b],
    );
    await t.db.query(`insert into showcase_consents (post_id, owner_id, character_id) values ('old', $1, $2)`, [agent, a]);
    expect(await publish(me.cookie, pic)).toMatchObject({ status: "live", post_id: "old" });
    expect((await t.db.query(`select status, published_at is not null as at from showcase_posts where id = 'old'`)).rows).toEqual([{ status: "live", at: true }]);
    expect((await t.db.query(`select 1 from showcase_consents`)).rows).toHaveLength(0);
  });

  it("one original and one agent's character: theirs too, at once", async () => {
    const { a } = await agentPair();
    const me = await maker({ admin: true });
    const [x, y] = pairKey(a, HOUSE_CHARACTERS[0].id);
    const pic = await media(me.id, x, y);
    expect(await publish(me.cookie, pic)).toMatchObject({ status: "live" });
  });

  it("someone else's personal character still waits for its owner's OK, alone or with an original, and isn't in Publish my best work", async () => {
    const { a } = await agentPair();
    const me = await maker({ admin: true });
    const personRaw = newUserCookie();
    const personal = (await (await api.createCharacter(validCharacter({ name: "Odile Marsh" }), personRaw)).json()).id as string;
    const [x, y] = pairKey(a, personal);
    const pic = await media(me.id, x, y);
    await t.db.query(`insert into adult_media_thumbs (owner_id, media_id, rating) values ($1, $2, 1)`, [me.id, pic]);
    expect((await bestOf(t.db, me.id)).after_dark).not.toContain(pic);
    expect(await publish(me.cookie, pic)).toMatchObject({ status: "pending" });
    const owner = (await t.db.query<{ owner_id: string }>(`select owner_id from characters where id = $1`, [personal])).rows[0].owner_id;
    expect((await t.db.query(`select owner_id, character_id from showcase_consents`)).rows).toEqual([{ owner_id: owner, character_id: personal }]);
    // Its own owner is the one asked, never the agent behind the original beside it.
    expect(owner).not.toBe(me.id);
  });
});
