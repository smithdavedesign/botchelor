import { readFileSync } from "node:fs";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ensureBaseline } from "@/lib/adult/media";
import { ensurePortraitFace, PORTRAIT_PROVIDER } from "@/lib/adult/portrait-face";
import { loadCharacter } from "@/lib/character";
import { faceReferenceId, setFaceReference } from "@/lib/adult/steering";
import { newUserCookie, startTestDb, userIdOf } from "./helpers";

// David, 2026-11-29: "set the image they have as their base look … specifically their face". The show portrait itself,
// kept as each viewer's dressed PG baseline and picked as their face, so After Dark and the Studio draw from it.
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
  vi.stubEnv("ADULT_MODE", "1");
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const PNG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3]);
const dataUrl = (b: Buffer) => `data:image/png;base64,${b.toString("base64")}`;

async function character(owner: string, portrait: string | null = dataUrl(PNG), source = "generated"): Promise<string> {
  const id = crypto.randomUUID();
  await t.db.query(
    `insert into characters (id, owner_id, is_house, name, age, bio, traits, want, dealbreaker, created_via, visibility)
     values ($1, $2, false, 'Anthea Vesper', 39, 'Plays chess for money.', '["sharp","calm"]'::jsonb, 'Someone who keeps up', 'Cowardice', 'mcp', 'public')`,
    [id, owner],
  );
  if (portrait) await addPortrait(id, portrait, source);
  return id;
}
async function addPortrait(characterId: string, url: string, source = "generated", at = "now()"): Promise<string> {
  const id = `asset-${crypto.randomUUID()}`;
  await t.db.query(
    `insert into character_assets (id, character_id, kind, source_type, source_model, url, review_status, content_rating, created_at)
     values ($1, $2, 'portrait', $3, 'test-model', $4, 'approved', 'pg', ${at})`,
    [id, characterId, source, url],
  );
  return id;
}
async function baseline(owner: string, characterId: string): Promise<string> {
  const id = crypto.randomUUID();
  await t.db.query(
    `insert into adult_images (id, owner_id, character_id, kind, prompt, mime, data, provider) values ($1, $2, $3, 'baseline', 'A drawn face.', 'image/png', $4, 'venice')`,
    [id, owner, characterId, PNG],
  );
  return id;
}
const row = async (id: string) =>
  (await t.db.query<{ provider: string; attire: string; content_rating: string; data: Buffer; from_portrait: string; superseded_by: string | null }>(
    `select provider, attire, content_rating, data, from_portrait, superseded_by from adult_images where id = $1`,
    [id],
  )).rows[0];

describe("the show portrait as the face", () => {
  it("is the baseline a night needs: the portrait as is, nothing drawn (2026-12-01: a roleplay redrew two originals)", async () => {
    const viewer = userIdOf(newUserCookie());
    const id = await character(viewer);
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    expect(await ensureBaseline(t.db, viewer, (await loadCharacter(t.db, id))!)).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
    const rows = (await t.db.query<{ id: string; provider: string }>(`select id, provider from adult_images where character_id = $1`, [id])).rows;
    expect(rows).toEqual([{ id: expect.any(String), provider: PORTRAIT_PROVIDER }]);
    expect(await faceReferenceId(t.db, viewer, id)).toBe(rows[0].id);
    // Once kept, a later night finds it.
    expect(await ensureBaseline(t.db, viewer, (await loadCharacter(t.db, id))!)).toBeNull();
    expect((await t.db.query(`select 1 from adult_images where character_id = $1`, [id])).rows).toHaveLength(1);
  });

  it("keeps the portrait's own bytes as a dressed PG baseline and picks it as the face", async () => {
    const viewer = userIdOf(newUserCookie());
    const id = await character(viewer);
    const kept = await ensurePortraitFace(t.db, viewer, { id });
    expect(kept).toBeTruthy();
    const r = await row(kept!);
    expect(r.provider).toBe(PORTRAIT_PROVIDER);
    expect(r.attire).toBe("dressed");
    expect(r.content_rating).toBe("pg");
    expect(Buffer.from(r.data).subarray(0, PNG.length).equals(PNG)).toBe(true);
    expect(await faceReferenceId(t.db, viewer, id)).toBe(kept);
    const pick = (await t.db.query<{ image_id: string }>(`select image_id from adult_face_refs where owner_id = $1 and character_id = $2`, [viewer, id])).rows[0];
    expect(pick?.image_id).toBe(kept);
    // Once: the same portrait isn't copied again.
    expect(await ensurePortraitFace(t.db, viewer, { id })).toBe(kept);
    expect((await t.db.query(`select id from adult_images where character_id = $1`, [id])).rows).toHaveLength(1);
  });

  it("comes before an older drawn baseline, but a face they picked themselves stays", async () => {
    const viewer = userIdOf(newUserCookie());
    const id = await character(viewer);
    const drawn = await baseline(viewer, id);
    await setFaceReference(t.db, viewer, id, drawn);
    const kept = await ensurePortraitFace(t.db, viewer, { id });
    expect(await faceReferenceId(t.db, viewer, id)).toBe(drawn);
    // With the pick taken away, the portrait is the face, not the drawn one.
    await setFaceReference(t.db, viewer, id, null);
    expect(await faceReferenceId(t.db, viewer, id)).toBe(kept);
  });

  it("a newer portrait replaces the copy, and the face picked from it follows", async () => {
    const viewer = userIdOf(newUserCookie());
    const id = await character(viewer);
    await t.db.query(`update character_assets set created_at = now() - interval '1 day' where character_id = $1`, [id]);
    const first = await ensurePortraitFace(t.db, viewer, { id });
    const NEXT = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 9, 9, 9]);
    await addPortrait(id, dataUrl(NEXT));
    const second = await ensurePortraitFace(t.db, viewer, { id });
    expect(second).not.toBe(first);
    expect((await row(first!)).superseded_by).toBe(second);
    expect(await faceReferenceId(t.db, viewer, id)).toBe(second);
  });

  it("leaves out an uploaded portrait and a character with none", async () => {
    const viewer = userIdOf(newUserCookie());
    expect(await ensurePortraitFace(t.db, viewer, { id: await character(viewer, dataUrl(PNG), "uploaded") })).toBeNull();
    expect(await ensurePortraitFace(t.db, viewer, { id: await character(viewer, null) })).toBeNull();
  });

  it("a house character's face is their photograph before the house look, read from the committed file", async () => {
    const viewer = userIdOf(newUserCookie());
    const kept = await ensurePortraitFace(t.db, viewer, { id: "house-rafe" });
    expect(kept).toBeTruthy();
    const file = readFileSync("public/cast/house-rafe-v3.webp");
    const r = await row(kept!);
    expect(r.from_portrait).toBe("/cast/house-rafe-v3.webp");
    expect(Buffer.from(r.data).length).toBeGreaterThanOrEqual(file.length);
  });
});
