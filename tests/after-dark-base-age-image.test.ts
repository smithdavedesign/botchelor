import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// The over-18 flag belongs to the image that passed (lib/adult/base-age.ts): a new portrait, however it comes, puts the
// flag back to null, switches the character out, and asks the age check again of the new one. And nothing comes into
// After Dark without a pass for the portrait they have now (eligibleIds, setAdultSwitch).
const hive = vi.hoisted(() => ({ verdicts: [] as unknown[], asked: [] as unknown[] }));
vi.mock("@/lib/adult/moderation", async (orig) => ({
  ...((await orig()) as object),
  checkMedia: async (_db: unknown, media: unknown) => {
    hive.asked.push(media);
    return hive.verdicts.shift() ?? { ok: true };
  },
}));
import { POST as switchPost } from "@/app/api/admin/after-dark/switch/route";
import { POST as baseAgePost } from "@/app/api/admin/after-dark/base-age/route";
import { claimAdmin } from "@/lib/admins";
import { checkPortraits } from "@/lib/adult/agent-cast";
import { baseAgeOf, recordBaseAge } from "@/lib/adult/base-age";
import { eligibleIds, setAdultSwitch } from "@/lib/adult/characters";
import { setSwitchCheckModelForTests } from "@/lib/adult/switch-check";
import { recordAsset, reviewAsset } from "@/lib/assets";
import { ensureSchema } from "@/lib/db";
import { HOUSE_CHARACTERS } from "@/lib/house";
import type { Model } from "@/lib/model";
import { usePicture } from "@/lib/studio/picture-choice";
import { BASE_URL, signedInCookie, startTestDb, TEST_SESSION_SECRET } from "./helpers";

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
  hive.verdicts = [];
  hive.asked = [];
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
  vi.stubEnv("FRONTIER_PASSWORD", PW);
  vi.stubEnv("ADULT_MODE", "1");
  vi.spyOn(console, "log").mockImplementation(() => {});
  setSwitchCheckModelForTests({ complete: async () => JSON.stringify({ adult: true, real_person: false, reason: "x" }) } as unknown as Model);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  setSwitchCheckModelForTests(null);
});

const PW = ["base", "age", "tests"].join("-");
const PNG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 9, 9, 9]);
const portraitUrl = `data:image/png;base64,${PNG.toString("base64")}`;

async function character(owner: string, name: string, o: { via?: "mcp" | "web" } = {}): Promise<string> {
  const id = randomUUID();
  await t.db.query(
    `insert into characters (id, owner_id, is_house, name, age, bio, traits, want, dealbreaker, created_via) values ($1, $2, false, $3, 29, 'Runs a night bakery.', '["dry"]'::jsonb, 'x', 'x', $4)`,
    [id, owner, name, o.via ?? "web"],
  );
  return id;
}
/** A new approved portrait, the way every portrait path keeps one (lib/assets.ts recordAsset, then reviewAsset). */
async function newPortrait(characterId: string): Promise<string> {
  const id = await recordAsset(t.db, { character_id: characterId, kind: "portrait", source_type: "generated", source_model: "test", url: portraitUrl, content_rating: "pg" });
  await reviewAsset(t.db, id, "approved", "test");
  return id;
}
const switchedIn = async (owner: string, id: string) =>
  (await t.db.query(`select 1 from adult_switches where owner_id = $1 and character_id = $2`, [owner, id])).rows.length > 0;

async function admin() {
  const owner = randomUUID();
  await claimAdmin(t.db, owner);
  const post = (character_id: string, on = true) =>
    switchPost(new Request(`${BASE_URL}/api/admin/after-dark/switch`, { method: "POST", headers: { cookie: signedInCookie(owner), "content-type": "application/json" }, body: JSON.stringify({ character_id, on }) }));
  return { owner, post };
}

describe("the over-18 flag follows the image that passed", () => {
  it("a new portrait puts the flag back, switches them out, and the next switch-in asks the age check of the new one", async () => {
    const { owner, post } = await admin();
    const c = await character(owner, "Ivo Lark");
    const first = await newPortrait(c);
    expect((await post(c)).status).toBe(200);
    expect(await baseAgeOf(t.db, c)).toMatchObject({ ok: true, by: "hive", asset: first });
    expect((await eligibleIds(t.db, owner)).has(c)).toBe(true);
    expect(hive.asked).toEqual([`http://localhost:3000/api/assets/${first}`]);

    const second = await newPortrait(c);
    expect(await baseAgeOf(t.db, c)).toMatchObject({ ok: null, asset: null });
    expect(await switchedIn(owner, c)).toBe(false);
    expect((await eligibleIds(t.db, owner)).has(c)).toBe(false);
    // Switched in again: Hive is asked about the new portrait, and its pass is recorded for it.
    expect((await post(c)).status).toBe(200);
    expect(hive.asked[1]).toBe(`http://localhost:3000/api/assets/${second}`);
    expect(await baseAgeOf(t.db, c)).toMatchObject({ ok: true, asset: second });
    expect((await eligibleIds(t.db, owner)).has(c)).toBe(true);
  });

  it("an earlier portrait chosen again in the Studio is a new base image too", async () => {
    const { owner, post } = await admin();
    const c = await character(owner, "Rhea Moss");
    const old = await newPortrait(c);
    await newPortrait(c);
    expect((await post(c)).status).toBe(200);
    expect(await usePicture(t.db, owner, c, { source: "portrait", id: old, as: "portrait" })).toMatchObject({ ok: true });
    expect(await baseAgeOf(t.db, c)).toMatchObject({ ok: null });
    expect(await switchedIn(owner, c)).toBe(false);
  });

  it("a flag for another image is never a pass, even when the new portrait skipped the ledger's review", async () => {
    const { owner } = await admin();
    const c = await character(owner, "Una Vell");
    const first = await newPortrait(c);
    await recordBaseAge(t.db, c, true, "hive", first);
    await t.db.query(`insert into adult_switches (owner_id, character_id) values ($1, $2)`, [owner, c]);
    expect((await eligibleIds(t.db, owner)).has(c)).toBe(true);
    await t.db.query(
      `insert into character_assets (id, character_id, kind, source_type, source_model, url, review_status, content_rating, created_at)
       values ('raw-newer', $1, 'portrait', 'generated', 'test', $2, 'approved', 'pg', now() + interval '1 minute')`,
      [c, portraitUrl],
    );
    expect((await eligibleIds(t.db, owner)).has(c)).toBe(false);
    expect(await setAdultSwitch(t.db, owner, c, true)).toBe(false);
  });

  it("an admin's acceptance is for the portrait they saw; their refusal stays whatever the portrait", async () => {
    const { owner } = await admin();
    const accept = (character_id: string, ok: boolean) =>
      baseAgePost(new Request(`${BASE_URL}/api/admin/after-dark/base-age`, { method: "POST", headers: { "x-frontier-key": PW, "content-type": "application/json" }, body: JSON.stringify({ character_id, accept: ok }) }));
    const c = await character(owner, "Tam Ochre");
    const seen = await newPortrait(c);
    expect((await accept(c, true)).status).toBe(200);
    expect(await baseAgeOf(t.db, c)).toMatchObject({ ok: true, by: "admin:password", asset: seen });
    expect(await setAdultSwitch(t.db, owner, c, true)).toBe(true);
    expect((await eligibleIds(t.db, owner)).has(c)).toBe(true);
    await newPortrait(c);
    expect(await baseAgeOf(t.db, c)).toMatchObject({ ok: null });
    expect((await eligibleIds(t.db, owner)).has(c)).toBe(false);

    const refused = await character(owner, "Ash Brae");
    await newPortrait(refused);
    expect((await accept(refused, false)).status).toBe(200);
    await newPortrait(refused);
    expect(await baseAgeOf(t.db, refused)).toMatchObject({ ok: false, by: "admin:password" });
  });

  it("the agent cast: a new portrait takes them out and back into the portrait check, which opens them on the new one", async () => {
    const ours = randomUUID();
    await t.db.query("insert into admins (user_id) values ($1)", [ours]);
    const c = await character(ours, "Captain Ines Varga", { via: "mcp" });
    const first = await newPortrait(c);
    await t.db.query(`insert into adult_cast_checks (character_id, sheet_ok, sheet_reason, sheet_checked_at) values ($1, true, 'ok', now())`, [c]);
    expect(await checkPortraits(t.db)).toMatchObject({ opened: 1 });
    expect(await baseAgeOf(t.db, c)).toMatchObject({ ok: true, asset: first });
    const viewer = randomUUID();
    expect((await eligibleIds(t.db, viewer)).has(c)).toBe(true);

    const second = await newPortrait(c);
    expect((await eligibleIds(t.db, viewer)).has(c)).toBe(false);
    expect((await t.db.query(`select portrait_checked_at from adult_cast_checks where character_id = $1`, [c])).rows[0].portrait_checked_at).toBeNull();
    expect(await checkPortraits(t.db)).toMatchObject({ opened: 1 });
    expect(hive.asked[1]).toBe(`http://localhost:3000/api/assets/${second}`);
    expect(await baseAgeOf(t.db, c)).toMatchObject({ ok: true, asset: second });
    expect((await eligibleIds(t.db, viewer)).has(c)).toBe(true);
  });

  it("a Studio picture becomes their After Dark face only once it passes After Dark's age check", async () => {
    const { owner, post } = await admin();
    const c = await character(owner, "Ona Reyes");
    await newPortrait(c);
    expect((await post(c)).status).toBe(200);
    await t.db.query(`insert into studio_pg_pictures (id, owner_id, character_id, mime, data, content_rating) values ('pic-1', $1, $2, 'image/png', $3, 'pg')`, [owner, c, PNG]);
    hive.verdicts = [{ ok: false, reason: "age check: MINOR" }];
    expect(await usePicture(t.db, owner, c, { source: "studio", id: "pic-1", as: "face" })).toMatchObject({ ok: false, status: 422 });
    expect((await t.db.query(`select 1 from adult_images where owner_id = $1 and character_id = $2`, [owner, c])).rows).toHaveLength(0);
    hive.verdicts = [{ ok: false, reason: "Hive is out", unavailable: "daily" }];
    expect(await usePicture(t.db, owner, c, { source: "studio", id: "pic-1", as: "face" })).toMatchObject({ ok: false, status: 503 });
    expect(await usePicture(t.db, owner, c, { source: "studio", id: "pic-1", as: "face" })).toMatchObject({ ok: true });
  });
});

describe("nothing comes into After Dark without a pass", () => {
  it("a switch or an opening for a character never checked lets nobody in, and the switch refuses them; the house cast stays in", async () => {
    const owner = randomUUID();
    const c = await character(owner, "Kit Morrow");
    await newPortrait(c);
    expect(await baseAgeOf(t.db, c)).toMatchObject({ ok: null });
    expect(await setAdultSwitch(t.db, owner, c, true)).toBe(false);
    await t.db.query(`insert into adult_switches (owner_id, character_id) values ($1, $2)`, [owner, c]);
    expect((await eligibleIds(t.db, owner)).has(c)).toBe(false);
    await t.db.query(`update characters set after_dark_open = true where id = $1`, [c]);
    expect((await eligibleIds(t.db, randomUUID())).has(c)).toBe(false);
    // Off is always allowed.
    expect(await setAdultSwitch(t.db, owner, c, false)).toBe(true);
    const house = HOUSE_CHARACTERS[0].id;
    expect(await setAdultSwitch(t.db, owner, house, true)).toBe(true);
    expect((await eligibleIds(t.db, owner)).has(house)).toBe(true);
  });
});

describe("the column's first boot", () => {
  it("records everyone's verdict so far against the portrait they have now, once", async () => {
    const owner = randomUUID();
    const c = await character(owner, "Bo Linden");
    const now = await newPortrait(c);
    const unchecked = await character(owner, "Cy Linden");
    await newPortrait(unchecked);
    await t.db.query(`alter table characters drop column base_age_asset_id`);
    await t.db.query(`update characters set base_age_ok = true, base_age_source = 'backfill' where id = $1`, [c]);
    await ensureSchema(t.db);
    expect(await baseAgeOf(t.db, c)).toMatchObject({ ok: true, asset: now });
    expect(await baseAgeOf(t.db, unchecked)).toMatchObject({ ok: null, asset: null });
    await t.db.query(`insert into adult_switches (owner_id, character_id) values ($1, $2)`, [owner, c]);
    expect((await eligibleIds(t.db, owner)).has(c)).toBe(true);
    // Later boots leave it alone: a newer portrait that skipped the review isn't stamped as the checked one.
    await t.db.query(
      `insert into character_assets (id, character_id, kind, source_type, source_model, url, review_status, content_rating, created_at)
       values ('raw-later', $1, 'portrait', 'generated', 'test', $2, 'approved', 'pg', now() + interval '1 minute')`,
      [c, portraitUrl],
    );
    await ensureSchema(t.db);
    expect(await baseAgeOf(t.db, c)).toMatchObject({ asset: now });
    expect((await eligibleIds(t.db, owner)).has(c)).toBe(false);
  });
});
