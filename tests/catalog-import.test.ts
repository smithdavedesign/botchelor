import sharp from "sharp";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/admin/recast/route";
import { eligibleIds, setAdultSwitch } from "@/lib/adult/characters";
import { looksLikeImage } from "@/lib/catalog-import";
import { api, BASE_URL, newUserCookie, startTestDb, TEST_SESSION_SECRET, userIdOf, validCharacter, passBaseAge } from "./helpers";

// The GPU catalog's pictures as portraits (lib/catalog-import.ts; David, 2026-11-29): PG show only, held out of After Dark
// and Studio until the automated age check passes.

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
const PW = ["catalog", "pw", "tests"].join("-");
beforeEach(async () => {
  await t.reset();
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
  vi.stubEnv("FRONTIER_PASSWORD", PW);
});
afterEach(() => {
  vi.unstubAllEnvs();
});

const call = (body: unknown) =>
  POST(new Request(`${BASE_URL}/api/admin/recast`, { method: "POST", headers: { "content-type": "application/json", "x-frontier-key": PW }, body: JSON.stringify(body) }));

async function agentCharacter(name: string) {
  const cookie = newUserCookie();
  const id = (await (await api.createCharacter(validCharacter({ name }), cookie)).json()).id as string;
  await t.db.query(`update characters set created_via = 'mcp' where id = $1`, [id]);
  return { id, owner: userIdOf(cookie) };
}

const webp = async () =>
  (await sharp({ create: { width: 96, height: 128, channels: 3, background: { r: 200, g: 120, b: 90 } } }).webp().toBuffer()).toString("base64");

describe("catalog_portrait", () => {
  it("keeps the picture as an approved PG portrait and holds them out of After Dark", async () => {
    const c = await agentCharacter("Ines Calloway");
    const res = await call({ action: "catalog_portrait", character_id: c.id, image: await webp(), source: "T035-005.webp" });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ ok: true, held: true });
    const a = (await t.db.query(`select review_status, content_rating, source_model, url from character_assets where id = $1`, [body.asset_id])).rows[0];
    expect(a).toMatchObject({ review_status: "approved", content_rating: "pg", source_model: "runpod-catalog" });
    expect(String(a.url)).toMatch(/^data:image\/jpeg;base64,/);
    expect((await t.db.query(`select age_hold from characters where id = $1`, [c.id])).rows[0].age_hold).toBe(true);

    // Its owner can't switch it on, and even an open flag doesn't bring it in while it's held.
    expect(await setAdultSwitch(t.db, c.owner, c.id, true)).toBe(false);
    await t.db.query(`update characters set after_dark_open = true where id = $1`, [c.id]);
    expect((await eligibleIds(t.db, c.owner)).has(c.id)).toBe(false);
    // The age check's pass lifts the hold (lib/adult/agent-cast.ts checkPortraits sets both).
    await t.db.query(`update characters set after_dark_open = true, age_hold = false where id = $1`, [c.id]);
    await passBaseAge(t.db, c.id);
    expect((await eligibleIds(t.db, c.owner)).has(c.id)).toBe(true);
  });

  it("refuses a second portrait and anything that isn't a picture", async () => {
    const c = await agentCharacter("Odile Farrant");
    expect((await call({ action: "catalog_portrait", character_id: c.id, image: await webp(), source: "a.webp" })).status).toBe(200);
    expect((await call({ action: "catalog_portrait", character_id: c.id, image: await webp(), source: "b.webp" })).status).toBe(409);
    const d = await agentCharacter("Petra Lund");
    expect((await call({ action: "catalog_portrait", character_id: d.id, image: Buffer.from("not a picture at all").toString("base64"), source: "c.webp" })).status).toBe(415);
  });

  it("takes a picture past the default 256 KB body cap (most catalog pictures are 200-400 KB)", async () => {
    const c = await agentCharacter("Mirela Ostrova");
    const noise = Buffer.from(Array.from({ length: 640 * 853 * 3 }, () => Math.floor(Math.random() * 256)));
    const big = (await sharp(noise, { raw: { width: 640, height: 853, channels: 3 } }).webp({ quality: 95 }).toBuffer()).toString("base64");
    expect(big.length).toBeGreaterThan(300 * 1024);
    const body = JSON.stringify({ action: "catalog_portrait", character_id: c.id, image: big, source: "T273-003.webp" });
    const res = await POST(new Request(`${BASE_URL}/api/admin/recast`, { method: "POST", headers: { "content-type": "application/json", "content-length": String(body.length), "x-frontier-key": PW }, body }));
    expect(res.status).toBe(200);
  });

  it("only for the show's own agent-made characters", async () => {
    const cookie = newUserCookie();
    const id = (await (await api.createCharacter(validCharacter({ name: "Someone Else" }), cookie)).json()).id as string;
    expect((await call({ action: "catalog_portrait", character_id: id, image: await webp(), source: "d.webp" })).status).toBe(404);
  });
});

describe("looksLikeImage", () => {
  it("knows WebP, PNG and JPEG", async () => {
    expect(looksLikeImage(Buffer.from(await webp(), "base64"))).toBe(true);
    expect(looksLikeImage(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0]))).toBe(true);
    expect(looksLikeImage(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]))).toBe(true);
    expect(looksLikeImage(Buffer.from("hello there, world"))).toBe(false);
  });
});

describe("the base image's over-18 flag", () => {
  it("a refused base image keeps them out of After Dark, until an admin accepts them, who and when on record", async () => {
    const { GET, POST: accept } = await import("@/app/api/admin/after-dark/base-age/route");
    const c = await agentCharacter("Wren Hollis");
    await t.db.query(`update characters set after_dark_open = true, base_age_ok = false, base_age_source = 'hive' where id = $1`, [c.id]);
    expect((await eligibleIds(t.db, c.owner)).has(c.id)).toBe(false);
    const req = (method: string, body?: unknown) =>
      new Request(`${BASE_URL}/api/admin/after-dark/base-age`, { method, headers: { "content-type": "application/json", "x-frontier-key": PW }, body: body ? JSON.stringify(body) : undefined });
    const list = await (await GET(req("GET"))).json();
    expect(list.waiting.map((w: { id: string }) => w.id)).toContain(c.id);
    const res = await accept(req("POST", { character_id: c.id, accept: true }));
    expect(res.status).toBe(200);
    expect((await res.json()).base_age).toMatchObject({ ok: true, by: "admin:password" });
    expect((await eligibleIds(t.db, c.owner)).has(c.id)).toBe(true);
    // Hive never overrides an admin's call.
    const { recordBaseAge } = await import("@/lib/adult/base-age");
    await recordBaseAge(t.db, c.id, false, "hive");
    expect((await t.db.query(`select base_age_ok from characters where id = $1`, [c.id])).rows[0].base_age_ok).toBe(true);
    // Accepting lifts the GPU catalog's hold too.
    const d = await agentCharacter("Ash Pemberton");
    await call({ action: "catalog_portrait", character_id: d.id, image: await webp(), source: "e.webp" });
    await accept(req("POST", { character_id: d.id, accept: true }));
    expect((await t.db.query(`select age_hold, base_age_ok from characters where id = $1`, [d.id])).rows[0]).toEqual({ age_hold: false, base_age_ok: true });
    expect((await GET(new Request(`${BASE_URL}/api/admin/after-dark/base-age`))).status).toBe(403);

    // The card's picture is the PG portrait anyone can load, not a newer adult one (the asset route sends that to the
    // show's host, where the 18+ session isn't, so it came up blank).
    const e = await agentCharacter("Lior Caddick");
    const shown = (await call({ action: "catalog_portrait", character_id: e.id, image: await webp(), source: "f.webp" }).then((r) => r.json())).asset_id;
    await t.db.query(
      `insert into character_assets (id, character_id, kind, source_type, source_model, review_status, content_rating, url, created_at)
       values (gen_random_uuid(), $1, 'portrait', 'generated', 'test', 'approved', 'nsfw', 'data:image/jpeg;base64,AAAA', now() + interval '1 minute')`,
      [e.id],
    );
    const card = (await (await GET(req("GET"))).json()).waiting.find((w: { id: string }) => w.id === e.id);
    expect(card).toMatchObject({ portrait: shown, name: "Lior Caddick" });
  });
});
