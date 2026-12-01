import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as switchPost } from "@/app/api/admin/after-dark/switch/route";
import { claimAdmin } from "@/lib/admins";
import { eligibleIds, listSwitchable, setAdultSwitch } from "@/lib/adult/characters";
import { drawnStyleLine, pictureStyleOf, promptStyleOf, styledPrompt } from "@/lib/art-style";
import { setHouseLookInAfterDarkForTests } from "@/lib/house-portrait-ids";
import { afterDarkPortrait, characterPortrait } from "@/lib/portraits";
import { BASE_URL, passBaseAge, signedInCookie, startTestDb, TEST_SESSION_SECRET } from "./helpers";
import { setSwitchCheckModelForTests } from "@/lib/adult/switch-check";

// David, 2026-11-30: "I want any style to be open in after dark". Anime, 2.5D and every other drawn style switch on like
// a photographed character (they were kept out from 2026-11-13), the same age checks hold, and their pictures are drawn
// in their own style, never as a real-looking person.
let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
// The age check at switch-on (lib/adult/switch-check.ts) has its own tests; here every sheet reads as a grown-up.
beforeEach(() => setSwitchCheckModelForTests({ complete: async () => JSON.stringify({ adult: true, real_person: false, reason: "x" }) } as never));
afterEach(() => setSwitchCheckModelForTests(null));
beforeEach(async () => {
  await t.reset();
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
  vi.stubEnv("ADULT_MODE", "1");
});
afterEach(() => {
  vi.unstubAllEnvs();
});

async function character(owner: string, name: string, style?: string): Promise<string> {
  const id = randomUUID();
  await t.db.query(
    `insert into characters (id, owner_id, is_house, name, age, bio, traits, want, dealbreaker, extras) values ($1, $2, false, $3, 29, 'x', '["dry"]'::jsonb, 'x', 'x', $4::jsonb)`,
    [id, owner, name, JSON.stringify(style ? { looks: { style } } : {})],
  );
  return id;
}

describe("every art style in After Dark", () => {
  it("switches an anime and a 2.5D character on like a photographed one", async () => {
    const owner = randomUUID();
    await claimAdmin(t.db, owner);
    const anime = await character(owner, "Tsukiha Aoi", "anime");
    const painted = await character(owner, "Odessa Lark", "semi_real");
    const real = await character(owner, "Mara Quill", "photoreal");
    // Their base images passed the over-18 check (lib/adult/base-age.ts): no portrait here, so set as an admin would.
    await t.db.query(`update characters set base_age_ok = true where id = any($1)`, [[anime, painted, real]]);

    const post = (character_id: string, on: boolean) =>
      switchPost(new Request(`${BASE_URL}/api/admin/after-dark/switch`, { method: "POST", headers: { cookie: signedInCookie(owner), "content-type": "application/json" }, body: JSON.stringify({ character_id, on }) }));
    for (const id of [anime, painted, real]) expect((await post(id, true)).status).toBe(200);

    const list = await listSwitchable(t.db, owner);
    expect(list.find((c) => c.id === anime)).toMatchObject({ on: true, drawn: "anime" });
    expect(list.find((c) => c.id === painted)).toMatchObject({ on: true, drawn: "semi_real" });
    expect(list.find((c) => c.id === real)).toMatchObject({ on: true, drawn: null });
    const eligible = await eligibleIds(t.db, owner);
    for (const id of [anime, painted, real]) expect(eligible.has(id)).toBe(true);
    expect(await setAdultSwitch(t.db, owner, anime, false)).toBe(true);
  });

  it("keeps an opened agent-cast anime character in, and still keeps out one whose base image failed the age check", async () => {
    const opened = await character(randomUUID(), "Kaede Ren", "anime");
    await t.db.query(`update characters set after_dark_open = true where id = $1`, [opened]);
    // Opened by the agent cast's checks, which pass the over-18 check too.
    await passBaseAge(t.db, opened);
    expect((await eligibleIds(t.db, randomUUID())).has(opened)).toBe(true);
    await t.db.query(`update characters set base_age_ok = false where id = $1`, [opened]);
    expect((await eligibleIds(t.db, randomUUID())).has(opened)).toBe(false);
  });

  it("draws a drawn character in their own style, with grown-adult words, and leaves a photograph's prompt alone", () => {
    expect(drawnStyleLine([{ extras: { looks: { style: "anime" } } }])).toMatch(/anime illustration.*mature adult proportions.*not photographic/);
    expect(drawnStyleLine([{ extras: {} }, { extras: { looks: { style: "semi_real" } } }])).toMatch(/2\.5D/);
    expect(drawnStyleLine([{ extras: {} }, null])).toBe("");
  });
  it("turns an After Dark prompt's photograph words into the style's, once, and leaves a photographed person's alone", () => {
    const anime = { extras: { looks: { style: "anime" } } };
    const p = "Make one photograph of the woman from Picture 1, a 29-year-old adult. Alone, waist-up, natural light, photorealistic. Everyone shown is an adult.";
    const out = styledPrompt(p, [anime]);
    expect(out).toMatch(/^Style: clean modern anime illustration, drawn exactly like their reference picture.* Make one anime illustration of the woman from Picture 1/);
    expect(out).not.toMatch(/photoreal|\bphotograph\b/i);
    expect(out).toContain("natural light. Everyone shown is an adult.");
    expect(out).toMatch(/not photographic, never a real-looking person\.$/);
    expect(styledPrompt(out, [anime])).toBe(out);
    expect(styledPrompt("Uncensored adult photograph. Uncensored, photorealistic. Everyone shown is an adult.", [anime])).toMatch(/ Uncensored adult anime illustration\. Uncensored\. Everyone/);
    expect(styledPrompt(p, [{ extras: {} }])).toBe(p);
  });
  it("reads a picture's own style from its prompt, and a fix or a variation keeps it (David, 2026-11-30)", () => {
    const photo = "Make one photograph of the woman from Picture 1. Photorealistic. Everyone shown is an adult.";
    const drawn = styledPrompt(photo, [{ extras: { looks: { style: "semi_real" } } }]);
    expect(pictureStyleOf(photo)).toBe("realistic");
    expect(pictureStyleOf(drawn)).toBe("semi_real");
    expect(pictureStyleOf(styledPrompt(photo, [{ extras: { looks: { style: "pixel" } } }]))).toBe("pixel");
    expect(pictureStyleOf("on the sofa by the window")).toBeNull();
    // The GPU catalog's looks (2026-12-01): a detailed anime picture isn't read as plain anime, nor plain anime as detailed.
    for (const style of ["anime_detailed", "anime", "watercolor", "flat", "ink"] as const) {
      expect(pictureStyleOf(styledPrompt(photo, [{ extras: { looks: { style } } }])), style).toBe(style);
    }
    expect(pictureStyleOf(null)).toBeNull();
    // A photograph of the house cast stays one, though they're drawn 2.5D now; a drawn picture stays drawn.
    setHouseLookInAfterDarkForTests(true);
    const house = [{ id: "house-ines", extras: {} }];
    expect(styledPrompt(photo, house, "realistic")).toBe(photo);
    expect(styledPrompt(photo, [{ extras: {} }], "anime")).toMatch(/^Style: clean modern anime illustration.* Make one anime illustration/);
    // Not known: their own style, as before.
    expect(styledPrompt(photo, house, null)).toMatch(/^Style: semi-realistic painterly 2\.5d/);
  });
  it("draws the house cast in their 2.5D house look, from the show's own portrait (David, 2026-11-30)", () => {
    setHouseLookInAfterDarkForTests(true);
    expect(afterDarkPortrait("house-ines")).toBe(characterPortrait("house-ines"));
    expect(promptStyleOf({ id: "house-ines", extras: {} })).toBe("semi_real");
    expect(styledPrompt("Make one photograph of the woman from Picture 1. Photorealistic. An adult.", [{ id: "house-ines", extras: {} }])).toMatch(/^Style: semi-realistic painterly 2\.5d digital illustration.* Make one 2\.5D illustration of the woman/);
    expect(promptStyleOf({ id: "someone", extras: {} })).toBe("realistic");
    setHouseLookInAfterDarkForTests(false);
    expect(afterDarkPortrait("house-ines")).toMatch(/house-ines-v3\.webp$/);
    expect(promptStyleOf({ id: "house-ines", extras: {} })).toBe("realistic");
  });
});
