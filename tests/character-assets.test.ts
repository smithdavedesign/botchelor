import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as baseAgePost } from "@/app/api/admin/after-dark/base-age/route";
import { baseAgeOf, baseAgeWaiting } from "@/lib/adult/base-age";
import { setMediaFetchForTests } from "@/lib/adult/media";
import { setModerationFetchForTests } from "@/lib/adult/moderation";
import { saveAdultSettings } from "@/lib/adult/settings";
import { claimAdmin } from "@/lib/admins";
import { lookFor, plainPortraitPrompt, portraitTargets } from "@/lib/agent-portraits";
import { recordAsset, reviewAsset } from "@/lib/assets";
import { ensurePortrait, setDefaultPortraitsForTests } from "@/lib/default-portraits";
import { draftFromReading } from "@/lib/express-create";
import { setInlineGenerationForTests } from "@/lib/jobs";
import { personLikeName } from "@/lib/names";
import { looksBlurred } from "@/lib/picture-blur";
import { api, BASE_URL, newUserCookie, signedInCookie, startTestDb, TEST_SESSION_SECRET, validCharacter } from "./helpers";

// Every character has a real picture (2026-11-30, David: "we should never create a character with no asset", and on the
// over-18 approvals page "the asset is blury or missing"). Venice's safe mode blurred pictures it read as unsafe and the
// PG check passed the blur, a rejected portrait counted as having one, and a refused first picture was the last try.
// Venice and the PG check are faked; the pictures are made here with sharp.

let t: Awaited<ReturnType<typeof startTestDb>>;
let sharpPng: Buffer;
let blurPng: Buffer;
beforeAll(async () => {
  t = await startTestDb();
  // A picture with detail everywhere, and the same picture blurred past recognition (what Venice's safe mode sends).
  sharpPng = await sharp({ create: { width: 256, height: 320, channels: 3, background: "#808080", noise: { type: "gaussian", mean: 128, sigma: 40 } } })
    .png()
    .toBuffer();
  blurPng = await sharp(sharpPng).blur(40).png().toBuffer();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
  vi.stubEnv("ADULT_MODE", "1");
  await saveAdultSettings(t.db, { enabled: true, venice_key: "placeholder-venice" });
});
afterEach(() => {
  vi.unstubAllEnvs();
  setDefaultPortraitsForTests(null);
  setInlineGenerationForTests(false);
  setMediaFetchForTests(null);
  setModerationFetchForTests(null);
});

/**
 * Venice answers each draw with the next of `pictures` (the last one again after that), `blurredHeader` saying it blurred
 * them; the PG check answers with the next of `clothing`. What each draw was asked is kept.
 */
function fakes(o: { pictures?: Buffer[]; blurredHeader?: boolean; clothing?: string[]; age?: string } = {}) {
  const asked: string[] = [];
  const pictures = o.pictures ?? [sharpPng];
  const clothing = o.clothing ?? ["CLOTHED"];
  let drawn = 0;
  let checked = 0;
  setMediaFetchForTests(async (_input: RequestInfo | URL, init?: RequestInit) => {
    asked.push(String(JSON.parse(String(init?.body ?? "{}")).prompt ?? ""));
    const pic = pictures[Math.min(drawn++, pictures.length - 1)];
    return Response.json({ images: [pic.toString("base64")] }, { headers: o.blurredHeader ? { "x-venice-is-blurred": "true" } : {} });
  });
  setModerationFetchForTests(async () => {
    const c = clothing[Math.min(checked++, clothing.length - 1)];
    return Response.json({ choices: [{ message: { content: JSON.stringify({ clothing: c, age: o.age ?? "ADULTS" }) } }] });
  });
  return asked;
}

const make = async (o: Record<string, unknown> = {}) => (await (await api.createCharacter(validCharacter(o), newUserCookie())).json()).id as string;
const portraits = async (id: string) =>
  (await t.db.query<{ review_status: string }>(`select review_status from character_assets where character_id = $1 and kind = 'portrait' order by created_at`, [id])).rows.map((r) => r.review_status);
const triedNote = async (id: string) => (await t.db.query<{ note: string }>(`select note from show_portrait_tries where character_id = $1`, [id])).rows[0]?.note ?? null;

describe("a blur is not a picture", () => {
  it("is told from a real picture by its edges; anything unreadable or tiny is never called blurred", async () => {
    expect(await looksBlurred(sharpPng)).toBe(false);
    expect(await looksBlurred(blurPng)).toBe(true);
    expect(await looksBlurred(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))).toBe(false);
    expect(await looksBlurred(await sharp(blurPng).resize(64, 64).png().toBuffer())).toBe(false);
  });

  it("Venice's blurred one is never kept: recorded as suggestive, so the stricter try comes next", async () => {
    const id = await make();
    setDefaultPortraitsForTests(true);
    const asked = fakes({ pictures: [blurPng, sharpPng], blurredHeader: true });
    // Every try blurred (the header on each): nothing kept, down the whole ladder.
    expect(await ensurePortrait(t.db, id)).toEqual({ failed: "Venice's safe mode blurred the picture as suggestive" });
    expect(asked).toHaveLength(3);
    expect(await portraits(id)).toEqual([]);
    expect(await triedNote(id)).toMatch(/^plain try: /);
  });

  it("nor a blur Venice didn't own up to; the stricter try that comes back sharp is kept", async () => {
    const id = await make();
    setDefaultPortraitsForTests(true);
    const asked = fakes({ pictures: [blurPng, sharpPng] });
    expect(await ensurePortrait(t.db, id)).toBe("show");
    expect(asked).toHaveLength(2);
    expect(asked[1]).toMatch(/^Head-and-shoulders portrait photograph/);
    expect(await portraits(id)).toEqual(["approved"]);
  });
});

describe("a portrait always lands", () => {
  it("goes down the ladder at once on creation: first, stricter, then plain from their age and pronouns", async () => {
    setDefaultPortraitsForTests(true);
    setInlineGenerationForTests(true);
    const asked = fakes({ clothing: ["REVEALING", "REVEALING", "CLOTHED"] });
    const id = await make({ name: "Juno Pell", pronouns: "she/her", bio: "Lifeguard on a cold northern beach." });
    expect(asked).toHaveLength(3);
    expect(asked[0]).toMatch(/lifeguard/i);
    expect(asked[2]).toBe(plainPortraitPrompt({ age: validCharacter().age as number, pronouns: "she/her" }));
    expect(asked[2]).not.toMatch(/lifeguard/i);
    expect(await portraits(id)).toEqual(["approved"]);
  });

  it("a rejected portrait is no face: they're drawn another, and the sweep finds them", async () => {
    const id = await make();
    const old = await recordAsset(t.db, { character_id: id, kind: "portrait", source_type: "generated", source_model: "test", url: `data:image/png;base64,${blurPng.toString("base64")}`, content_rating: "pg" });
    await reviewAsset(t.db, old, "rejected", "a blur");
    expect(await portraitTargets(t.db, 1000, { all: true })).toContain(id);
    setDefaultPortraitsForTests(true);
    fakes();
    expect(await ensurePortrait(t.db, id)).toBe("show");
    expect(await portraits(id)).toEqual(["rejected", "approved"]);
    expect(await portraitTargets(t.db, 1000, { all: true })).not.toContain(id);
  });

  it("stops at a picture that may show someone under 18: that's for an admin, not another draw", async () => {
    const id = await make();
    setDefaultPortraitsForTests(true);
    const asked = fakes({ age: "MINOR" });
    const r = await ensurePortrait(t.db, id);
    expect(typeof r).toBe("object");
    expect(asked).toHaveLength(1);
    expect(await triedNote(id)).toMatch(/under 18/);
    expect(await portraitTargets(t.db, 1000, { all: true })).not.toContain(id);
  });

  it("never draws the builder's colour line as if it were how they look", () => {
    const base = { id: "x", age: 22, pronouns: "they/them", bio: "A retired airport scanner robot.", look: { appearance: "a cool steel-blue palette, clean and bright", hue: 195, portrait: null } };
    expect(lookFor(base)).toBe("a person of 22, a retired airport scanner robot, in everyday clothes that suit it");
    expect(lookFor({ ...base, look: { ...base.look, appearance: "tall, freckled, short red hair" } })).toBe("tall, freckled, short red hair");
  });
});

describe("a quick-create name reads like a person's", () => {
  it("knows a name from a label", () => {
    for (const ok of ["Orrin Gately", "Anouk van der Berg", "Zoë O'Hara", "Mary-Kate Lin", "小婷婷", "Hosmund"]) expect(personLikeName(ok), ok).toBe(true);
    for (const no of ["Unit 9", "Unit Nine", "R2-D2", "Model 7X", "", "Subject Zero", "A B C D E"]) expect(personLikeName(no), no).toBe(false);
  });

  it("drops the model's invented label so the route picks a free name; a name their own words gave stays", () => {
    const reading = { name: "Unit 9", age: "30", description: "A retired airport scanner robot.", personality: "formal, literal, kind", wants: "honesty", dislikes: "secrets" };
    const invented = draftFromReading(reading, "a retired airport scanner robot");
    expect(invented.ok && invented.draft.sheet.name).toBe("");
    const theirs = draftFromReading(reading, "a retired airport scanner robot called Unit 9");
    expect(theirs.ok && theirs.draft.sheet.name).toBe("Unit 9");
  });

  it("the route gives a robot a name a person could have", async () => {
    const { POST } = await import("@/app/api/characters/draft/route");
    const { setModelForTests } = await import("@/lib/model");
    setModelForTests({
      complete: async () => JSON.stringify({ name: "Unit 9", age: "30", description: "A retired airport scanner robot.", personality: "formal, literal, kind", wants: "honesty", dislikes: "secrets" }),
    } as never);
    try {
      const res = await POST(new Request(`${BASE_URL}/api/characters/draft`, { method: "POST", headers: { cookie: newUserCookie(), "content-type": "application/json" }, body: JSON.stringify({ text: "a retired airport scanner robot" }) }));
      const body = (await res.json()) as { draft: { sheet: { name: string } } };
      expect(res.status).toBe(200);
      expect(body.draft.sheet.name).not.toMatch(/unit/i);
      expect(personLikeName(body.draft.sheet.name)).toBe(true);
    } finally {
      setModelForTests(null);
    }
  });
});

describe("over-18 approvals: an admin sees a real face", () => {
  const PW = ["assets", "review", "tests"].join("-");
  async function waitingCharacter(name: string, picture: Buffer | null) {
    const owner = randomUUID();
    const id = randomUUID();
    await t.db.query(
      `insert into characters (id, owner_id, is_house, name, age, bio, traits, want, dealbreaker, base_age_ok, base_age_source) values ($1, $2, false, $3, 29, 'Runs a night bakery.', '["dry"]'::jsonb, 'x', 'x', false, 'hive')`,
      [id, owner, name],
    );
    if (picture) {
      const a = await recordAsset(t.db, { character_id: id, kind: "portrait", source_type: "generated", source_model: "venice", url: `data:image/png;base64,${picture.toString("base64")}`, content_rating: "pg" });
      await reviewAsset(t.db, a, "approved", "test");
    }
    // reviewAsset puts a flag for another image back: this one was refused by the check.
    await t.db.query(`update characters set base_age_ok = false, base_age_source = 'hive' where id = $1`, [id]);
    return id;
  }
  async function admin() {
    const owner = randomUUID();
    await claimAdmin(t.db, owner);
    return (body: Record<string, unknown>) =>
      baseAgePost(new Request(`${BASE_URL}/api/admin/after-dark/base-age`, { method: "POST", headers: { cookie: signedInCookie(owner), "content-type": "application/json" }, body: JSON.stringify(body) }));
  }

  it("says which face is a blur, leaves out those taken off the show, and won't take an Accept on a blur", async () => {
    vi.stubEnv("FRONTIER_PASSWORD", PW);
    const clear = await waitingCharacter("Ada Clear", sharpPng);
    const blur = await waitingCharacter("Bea Blur", blurPng);
    const gone = await waitingCharacter("Cy Gone", null);
    await t.db.query(`update characters set owner_id = 'deleted' where id = $1`, [gone]);
    const waiting = await baseAgeWaiting(t.db);
    expect(waiting.map((w) => [w.name, w.blurred]).sort()).toEqual([
      ["Ada Clear", false],
      ["Bea Blur", true],
    ]);
    const post = await admin();
    const refused = await post({ character_id: blur, accept: true });
    expect([refused.status, ((await refused.json()) as { error: string }).error]).toEqual([409, "portrait_blurred"]);
    expect((await baseAgeOf(t.db, blur))?.ok).toBe(false);
    expect((await post({ character_id: clear, accept: true })).status).toBe(200);
  });

  it("steps out of After Dark's discreet blur: the faces are there to be judged, not tapped one by one", async () => {
    const { BLURRED_MEDIA_SELECTORS, OWN_VEIL_ATTR } = await import("@/lib/adult/discreet");
    const decide = readFileSync(join(process.cwd(), "app", "admin", "after-dark", "base-age", "Decide.tsx"), "utf8");
    expect(decide).toMatch(/<ul className="base-age-grid" \{\.\.\.\{ \[OWN_VEIL_ATTR\]: "review" \}\}/);
    // No face, no Accept: a card without a portrait, or with a blur, offers only Refuse (or Redraw).
    expect(decide).toContain("{!w.portrait ? null : w.blurred ? (");
    // Every blurred selector spares what sits under that attribute.
    for (const selector of BLURRED_MEDIA_SELECTORS) expect(selector).toContain(`:not([${OWN_VEIL_ATTR}] *)`);
  });

  it("Redraw takes the blur down and draws a real one; a real picture is never taken down", async () => {
    vi.stubEnv("FRONTIER_PASSWORD", PW);
    setDefaultPortraitsForTests(true);
    setInlineGenerationForTests(true);
    const clear = await waitingCharacter("Ada Clear", sharpPng);
    const blur = await waitingCharacter("Bea Blur", blurPng);
    const asked = fakes();
    const post = await admin();
    const r = await post({ character_id: blur, redraw: true });
    expect(await r.json()).toMatchObject({ retired: 1, drawing: true });
    expect(asked).toHaveLength(1);
    expect(await portraits(blur)).toEqual(["rejected", "approved"]);
    // A new face: its over-18 flag starts again, and it's no blur.
    expect((await baseAgeWaiting(t.db)).some((w) => w.id === blur && w.blurred)).toBe(false);
    expect((await baseAgeOf(t.db, blur))?.ok).toBeNull();
    expect(await (await post({ character_id: clear, redraw: true })).json()).toMatchObject({ retired: 0, drawing: false });
    expect(await portraits(clear)).toEqual(["approved"]);
  });
});
