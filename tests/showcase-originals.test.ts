import sharp from "sharp";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as listGet } from "@/app/api/showcase/route";
import { POST as adminShowcasePost } from "@/app/api/admin/showcase/route";
import { saveAdultSettings } from "@/lib/adult/settings";
import { claimAdmin } from "@/lib/admins";
import { parseFilters } from "@/lib/showcase";
import { SHOW_CREATOR } from "@/lib/showcase-loops";
import { postOriginalPortraits, shapeOf } from "@/lib/showcase-originals";
import { api, BASE_URL, newUserCookie, signedInCookie, startTestDb, TEST_SESSION_SECRET, validCharacter } from "./helpers";

// The Botchelor originals on the showcase, and the filters for a growing library (David, 2026-12-01).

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
  await saveAdultSettings(t.db, { enabled: true });
});
afterEach(() => {
  vi.unstubAllEnvs();
});

const portraitUrl = async (w = 30, h = 40) =>
  `data:image/png;base64,${(await sharp({ create: { width: w, height: h, channels: 3, background: { r: 200, g: 120, b: 90 } } }).png().toBuffer()).toString("base64")}`;

/** A character with an approved pg portrait; `as`: made by the show's cast script (an original), another agent, or a person. */
async function character(name: string, opts: { as?: "original" | "agent" | "person"; pronouns?: string; style?: string; made?: string } = {}) {
  const raw = newUserCookie();
  const id = (await (await api.createCharacter(validCharacter({ name, pronouns: opts.pronouns ?? "she/her" }), raw)).json()).id as string;
  // Whose it is, as the server keeps it (the cookie's id isn't the owner id: lib/identity, #1982).
  const owner = (await t.db.query<{ owner_id: string }>(`select owner_id from characters where id = $1`, [id])).rows[0].owner_id;
  if (opts.as === "original" || opts.as === "agent") {
    await t.db.query(`update characters set created_via = 'mcp' where id = $1`, [id]);
    await t.db.query(`insert into mcp_sessions (id, agent_id, client_name) values ($1, $2, $3)`, [`s-${id}`, owner, opts.as === "original" ? "botchelor-cast" : "claude-code"]);
  }
  if (opts.as === "original") {
    await claimAdmin(t.db, `admin-${id}`);
    await t.db.query(`insert into agent_links (agent_id, user_id) values ($1, $2)`, [owner, `admin-${id}`]);
  }
  if (opts.style) await t.db.query(`update characters set extras = jsonb_set(coalesce(extras, '{}'::jsonb), '{looks}', jsonb_build_object('style', $2::text)) where id = $1`, [id, opts.style]);
  if (opts.made) await t.db.query(`update characters set created_at = $2 where id = $1`, [id, opts.made]);
  await t.db.query(
    `insert into character_assets (id, character_id, kind, source_type, source_model, url, review_status, content_rating) values ($1, $2, 'portrait', 'generated', 'test', $3, 'approved', 'pg')`,
    [`p-${id}`, id, await portraitUrl()],
  );
  return { id, owner, cookie: signedInCookie(owner) };
}
const list = async (q = "") =>
  (await (await listGet(new Request(`${BASE_URL}/api/showcase${q}`))).json()) as { posts: { character: { id: string }; creator: { handle: string }; aspect: string | null }[] };
const ids = async (q = "") => (await list(q)).posts.map((p) => p.character.id).sort();

describe("the originals' portraits on the showcase", () => {
  it("posts each public original's portrait once under the show's handle, dated the day they were made", async () => {
    const ada = await character("Ada Quill", { as: "original", made: "2026-11-20T10:00:00Z" });
    const bea = await character("Bea Strand", { as: "original" });
    const agents = await character("Visitor Vale", { as: "agent" });
    const person = await character("Pia Holm", { as: "person" });
    const hidden = await character("Cal Moreno", { as: "original" });
    await t.db.query(`update characters set visibility = 'private' where id = $1`, [hidden.id]);
    expect(await postOriginalPortraits(t.db)).toEqual({ posted: 2, skipped: 0, failed: 0 });
    const posts = (await list()).posts;
    expect(posts.map((p) => p.character.id).sort()).toEqual([ada.id, bea.id].sort());
    expect(posts.every((p) => p.creator.handle === SHOW_CREATOR.handle && p.aspect === "3:4")).toBe(true);
    const dated = (await t.db.query<{ published_at: Date }>(`select published_at from showcase_posts where character_id = $1`, [ada.id])).rows[0].published_at;
    expect(new Date(dated).toISOString()).toBe("2026-11-20T10:00:00.000Z");
    // Once each: a second run (the daily job's) posts nothing new; nor anything for another agent's or a person's.
    expect(await postOriginalPortraits(t.db)).toEqual({ posted: 0, skipped: 0, failed: 0 });
    expect((await ids()).includes(agents.id) || (await ids()).includes(person.id)).toBe(false);
  });

  it("posts each once even when two runs overlap (a retried request beside the daily job)", async () => {
    const ada = await character("Ada Quill", { as: "original" });
    const bea = await character("Bea Strand", { as: "original" });
    const runs = await Promise.all([postOriginalPortraits(t.db), postOriginalPortraits(t.db)]);
    expect(runs.reduce((n, r) => n + r.posted, 0)).toBe(2);
    expect(runs.every((r) => r.failed === 0)).toBe(true);
    expect(await ids()).toEqual([ada.id, bea.id].sort());
    const pictures = (await t.db.query<{ n: number }>(`select count(*)::int as n from studio_pg_pictures where owner_id = $1`, [SHOW_CREATOR.user_id])).rows[0].n;
    expect(pictures).toBe(2);
  });

  it("is an admin's to run, and files a picture under its nearest shape", async () => {
    await character("Dee Faraday", { as: "original" });
    const stranger = signedInCookie(crypto.randomUUID());
    const call = (cookie: string) =>
      adminShowcasePost(new Request(`${BASE_URL}/api/admin/showcase`, { method: "POST", headers: { "content-type": "application/json", cookie }, body: JSON.stringify({ action: "post_originals" }) }));
    expect((await call(stranger)).status).toBe(403);
    const admin = crypto.randomUUID();
    await claimAdmin(t.db, admin);
    expect(await (await call(signedInCookie(admin))).json()).toEqual({ posted: 1, skipped: 0, failed: 0 });
    expect([shapeOf(1024, 1024), shapeOf(768, 1024), shapeOf(1080, 1920), shapeOf(1600, 900)]).toEqual(["1:1", "3:4", "9:16", "16:9"]);
  });
});

describe("the filters for a growing library", () => {
  it("narrows by whose character it is, its style, women or men, and any part of a name", async () => {
    const ada = await character("Ada Quill", { as: "original" });
    const ren = await character("Ren Okada", { as: "original", pronouns: "he/him", style: "anime" });
    const pia = await character("Pía Holm", { as: "person" });
    await postOriginalPortraits(t.db);
    // A person's own picture, published under their handle.
    const raw = signedInCookie(pia.owner);
    await (await import("@/app/api/creator-profile/route")).POST(
      new Request(`${BASE_URL}/api/creator-profile`, { method: "POST", headers: { "content-type": "application/json", cookie: raw }, body: JSON.stringify({ handle: "pia", display_name: "Pia" }) }),
    );
    const pic = crypto.randomUUID();
    await t.db.query(`insert into studio_pg_pictures (id, owner_id, character_id, prompt, mime, data, content_rating) values ($1, $2, $3, 'p', 'image/png', $4, 'pg')`, [
      pic,
      pia.owner,
      pia.id,
      Buffer.from((await portraitUrl()).split(",")[1], "base64"),
    ]);
    const { publish } = await import("@/lib/showcase");
    expect((await publish(t.db, pia.owner, { source: "pg", media_id: pic })).ok).toBe(true);

    expect(await ids("?whose=show")).toEqual([ada.id, ren.id].sort());
    expect(await ids("?whose=people")).toEqual([pia.id]);
    expect(await ids("?style=anime")).toEqual([ren.id]);
    expect(await ids("?style=realistic")).toEqual([ada.id, pia.id].sort());
    expect(await ids("?gender=men")).toEqual([ren.id]);
    expect(await ids("?gender=women&whose=show")).toEqual([ada.id]);
    expect(await ids("?q=quill")).toEqual([ada.id]);
    expect(await ids("?q=%25")).toEqual([]);
    // Unknown values are ignored, never an error.
    expect(parseFilters({ whose: "aliens", style: "crayon", gender: "x", q: "   " })).toMatchObject({ whose: undefined, style: undefined, gender: undefined, q: undefined });
  });
});
