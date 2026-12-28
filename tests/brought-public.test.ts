// Putting a character somebody brought from another app on the show (PATCH /api/characters/[id]): what has to be there
// first, the checks its whole sheet gets that day, and the jobs its save left for it. Until then its sheet is saved as it
// stands.
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { setMediaFetchForTests } from "@/lib/adult/media";
import { setModerationFetchForTests } from "@/lib/adult/moderation";
import { saveAdultSettings } from "@/lib/adult/settings";
import { saveBrought } from "@/lib/bring";
import { setOwnSecrets } from "@/lib/cast-secrets";
import { setDefaultPortraitsForTests } from "@/lib/default-portraits";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { setInlineGenerationForTests } from "@/lib/jobs";
import { setTranslatorForTests } from "@/lib/language-check";
import { handleMcpMessage } from "@/lib/mcp";
import { firstNameKind } from "@/lib/oc-name-pools";
import { membershipsOf, placeIdOf } from "@/lib/social/places";
import { setSocialDerivingForTests } from "@/lib/social/switch";
import { setWelcomeFromForTests } from "@/lib/welcome";
import { api, signedInCookie, startTestDb, TEST_SESSION_SECRET, validCharacter } from "./helpers";

type Someone = { id: string; cookie: string };

const NAME = "Quillon Thistlewood";

const SHEET = { traits: ["gentle", "dry", "nocturnal"], want: "Someone who hears the bells", dealbreaker: "Alarm clocks" };

const PROFILE = {
  prompts: [
    { id: "simple_pleasures", answer: "A window seat and nowhere to be." },
    { id: "geek_out", answer: "Old maps, and the places on them that don't exist any more." },
  ],
  hobbies: ["Hiking", "Old maps"],
  hometown: "Hull",
};

const PNG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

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
});

afterEach(() => {
  setInlineGenerationForTests(false);
  setDefaultPortraitsForTests(null);
  setMediaFetchForTests(null);
  setModerationFetchForTests(null);
  setSocialDerivingForTests(false);
  setTranslatorForTests(null);
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const someone = (): Someone => {
  const id = randomUUID();

  return { id, cookie: signedInCookie(id) };
};

/** As the short form saves it, with `sheet` written over it. */
async function brought(whose: Someone, sheet: Record<string, unknown> = {}): Promise<string> {
  const { characterId } = await saveBrought(t.db, { userId: whose.id, key: randomUUID(), name: NAME, age: 41, who: "He mends clocks.", pronouns: "he/him", from: "cai", left: ["We were in the tower."], about: [] });

  for (const [column, value] of Object.entries(sheet)) {
    await t.db.query(`update characters set ${column} = $2 where id = $1`, [characterId, typeof value === "object" ? JSON.stringify(value) : value]);
  }

  return characterId;
}

async function edit(id: string, body: Record<string, unknown>, whose: Someone) {
  const res = await api.editCharacter(id, body, whose.cookie);

  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

const saved = async (id: string) =>
  (await t.db.query<{ name: string; bio: string; traits: string[]; want: string; dealbreaker: string; visibility: string; open_to_dates: boolean; brought_at: string | null; originality_score: number | null }>(
    `select name, bio, traits, want, dealbreaker, visibility, open_to_dates, brought_at, originality_score from characters where id = $1`,
    [id],
  )).rows[0];

describe("what has to be there first", () => {
  it.each([[{ visibility: "public" }], [{ open_to_dates: true }]])("%o waits for all a date is played from, and changes nothing", async (ask) => {
    const me = someone();
    const id = await brought(me);
    const before = await saved(id);

    expect(await edit(id, { ...ask, bio: "He mends clocks, and winds them at night." }, me)).toEqual({
      status: 409,
      body: { error: "unfinished", message: "Give Quillon three traits, something they want and a dealbreaker first.", missing: ["traits", "want", "dealbreaker"], href: `/characters/${id}/edit`, link: "Finish Quillon's profile" },
    });
    expect(await saved(id)).toEqual(before);
    expect((await edit(id, { ...ask, ...SHEET }, me)).status).toBe(200);
    expect(await saved(id)).toMatchObject({ ...SHEET, ...ask });
  });

  it("counts what the same save gives, and what it takes away", async () => {
    const me = someone();
    const half = await brought(me, { traits: SHEET.traits });
    const whole = await brought(me, SHEET);

    expect((await edit(half, { visibility: "public", want: SHEET.want }, me)).body).toMatchObject({ error: "unfinished", message: "Give Quillon a dealbreaker first." });
    expect((await edit(whole, { visibility: "public", want: "" }, me)).body).toMatchObject({ error: "unfinished", missing: ["want"] });
  });

  it.each([[{ visibility: "public" }], [{ open_to_dates: true }]])("%o waits for a bio too, when their words about it weren't kept", async (ask) => {
    const me = someone();
    const id = await brought(me, { ...SHEET, bio: "" });

    expect(await edit(id, ask, me)).toMatchObject({ status: 409, body: { error: "unfinished", message: "Give Quillon a bio first.", missing: ["bio"] } });
    expect((await edit(id, { ...ask, bio: "He mends clocks." }, me)).status).toBe(200);
  });

  it("an agent is told the same", async () => {
    vi.stubEnv("LEGACY_BARE_UID", "1");
    const me = someone();
    const id = await brought(me);
    const said = await handleMcpMessage({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "set_open_to_dates", arguments: { character_id: id, open: true, agent_id: me.id } } }, {});

    expect(said?.result).toMatchObject({ isError: true, content: [{ text: expect.stringContaining("Give Quillon three traits, something they want and a dealbreaker first.") }] });
  });
});

describe("the day it goes on", () => {
  it.each([
    ["its bio", { bio: "He mends clocks, and spends his nights exploring in the bedroom." }, "innuendo", "bio"],
    ["its profile", { extras: { ...PROFILE, prompts: [{ id: "geek_out", answer: "Exploring in the bedroom." }, PROFILE.prompts[0]] } }, "innuendo", "prompts"],
    ["somebody else's character", { bio: "He's Harry Potter, the wizard from Hogwarts." }, "real_person", "bio"],
  ])("everything saved is read, not only what's sent: %s", async (_, sheet, reason, field) => {
    const me = someone();
    const id = await brought(me, { ...SHEET, ...sheet });

    // What stays off the show is nobody else's to read.
    expect((await edit(id, { want: "Someone who hears the bells at night" }, me)).status).toBe(200);
    const said = await edit(id, { visibility: "public" }, me);
    expect(said.status).toBe(422);
    expect(said.body).toMatchObject({ error: "content_rejected", reason, field, issues: [{ reason }] });
    expect(await saved(id)).toMatchObject({ visibility: "private" });
  });

  it("reads what it's hiding too, and a sheet in another language in English", async () => {
    const me = someone();
    const hiding = await brought(me, SHEET);
    await setOwnSecrets(t.db, hiding, ["He'd rather be exploring in the bedroom."]);
    expect((await edit(hiding, { visibility: "public" }, me)).body).toMatchObject({ error: "content_rejected", field: "hiding" });

    const bio = "Un relojero que todavía va al instituto y tiene dieciséis años.";
    const spanish = await brought(me, { ...SHEET, bio });
    setTranslatorForTests({
      complete: async (messages) => JSON.stringify(Object.fromEntries(Object.entries(JSON.parse(messages[1].content) as Record<string, string>).map(([k, v]) => [k, v === bio ? "A sixteen-year-old clockmaker who still goes to high school." : v]))),
    });
    expect((await edit(spanish, { visibility: "public" }, me)).body).toMatchObject({ error: "content_rejected", reason: "minor", field: "bio" });
  });

  it("a name somebody has is asked about then, and not before", async () => {
    const me = someone();
    const id = await brought(me, SHEET);
    await api.createCharacter(validCharacter({ name: NAME }), someone().cookie);

    expect((await edit(id, { name: NAME, bio: "He mends clocks, and winds them at night." }, me)).status).toBe(200);
    const said = await edit(id, { visibility: "public" }, me);
    expect(said).toMatchObject({ status: 409, body: { error: "name_taken", message: expect.stringMatching(/^There's already a Quillon Thistlewood on the show\. Pick another name/), free_names: expect.any(Array) } });
    expect(await saved(id)).toMatchObject({ visibility: "private" });
    expect((await edit(id, { visibility: "public", keep_name: true }, me)).status).toBe(200);

    const other = await brought(me, SHEET);
    expect((await edit(other, { visibility: "public", name: "Quillon Underhay" }, me)).status).toBe(200);
  });

  it("its person's other one, still off the show, doesn't have the name", async () => {
    const me = someone();
    const [one, two] = [await brought(me, SHEET), await brought(me, SHEET)];

    expect((await edit(one, { visibility: "public" }, me)).status).toBe(200);
    expect((await edit(two, { visibility: "public" }, me)).body).toMatchObject({ error: "name_taken" });
  });

  it.each([
    ["she/her", "feminine"],
    ["he/him", "masculine"],
  ])("a free name with another first name goes with the pronouns it was saved with: %s", async (pronouns, kind) => {
    const me = someone();
    const id = await brought(me, { ...SHEET, pronouns });
    await api.createCharacter(validCharacter({ name: NAME }), someone().cookie);

    const said = await edit(id, { visibility: "public" }, me);
    const [first, last] = String([said.body.free_names].flat().at(-1)).split(" ");
    expect(last).toBe("Thistlewood");
    expect(firstNameKind(first)).toBe(kind);
  });

  it("it gets what its save left for that day: tags, its score, its meaning, its hometown, the welcome and a portrait", async () => {
    setInlineGenerationForTests(true);
    setSocialDerivingForTests(true);
    setDefaultPortraitsForTests(true);
    setWelcomeFromForTests("2026-01-01T00:00:00Z");
    vi.stubEnv("ORIGINALITY_CONCEPT", "1");
    vi.stubEnv("EMBED_API_KEY", "test-embed-key");
    const read: string[] = [];
    vi.stubGlobal("fetch", async (_: string, init: RequestInit) => {
      read.push(String(init.body));

      return Response.json({ embedding: { values: [1, 0, 0] } });
    });
    await saveAdultSettings(t.db, { enabled: true, venice_key: "placeholder-venice" });

    let drawn = 0;
    setMediaFetchForTests(async () => {
      drawn++;

      return Response.json({ images: [PNG.toString("base64")] });
    });
    setModerationFetchForTests(async () => Response.json({ choices: [{ message: { content: JSON.stringify({ clothing: "CLOTHED", age: "ADULTS" }) } }] }));

    const count = async (from: string, id: string) => (await t.db.query(`select 1 from ${from} = $1`, [id])).rows.length;

    const given = async (id: string) => ({
      tags: (await count("character_tags where character_id", id)) > 0,
      scored: (await saved(id)).originality_score !== null,
      meaning: await count("character_embeddings where character_id", id),
      from: (await membershipsOf(t.db, id)).map((m) => m.place_id),
      welcome: await count("analytics_events where event = 'welcome_assigned' and props->>'character_id'", id),
      portraits: await count("character_assets where kind = 'portrait' and character_id", id),
    });

    const me = someone();
    const id = await brought(me);
    expect((await edit(id, { ...SHEET, extras: PROFILE, bio: "He mends clocks, and winds them at night." }, me)).status).toBe(200);
    expect(await given(id)).toEqual({ tags: false, scored: false, meaning: 0, from: [], welcome: 0, portraits: 0 });
    expect([drawn, read]).toEqual([0, []]);

    expect((await edit(id, { visibility: "public" }, me)).status).toBe(200);
    expect(await given(id)).toEqual({ tags: true, scored: true, meaning: 1, from: [placeIdOf("hometown:hull")], welcome: 1, portraits: 1 });

    // The face it already has is its own.
    await edit(id, { visibility: "private" }, me);
    await edit(id, { visibility: "public" }, me);
    expect([drawn, (await given(id)).portraits]).toEqual([1, 1]);
  });

  it("it's a character like any other then: it came from somewhere else, and its sheet stays whole", async () => {
    const me = someone();
    const id = await brought(me, SHEET);
    await edit(id, { visibility: "public" }, me);
    expect(await saved(id)).toMatchObject({ visibility: "public", brought_at: expect.anything() });

    for (const blank of [{ want: "" }, { dealbreaker: "" }, { traits: [] }]) expect(await edit(id, blank, me)).toMatchObject({ status: 422, body: { error: "invalid_character" } });
    await api.createCharacter(validCharacter({ name: "Ada Fenwick" }), someone().cookie);
    expect((await edit(id, { name: "Ada Fenwick" }, me)).body).toMatchObject({ error: "name_taken" });
  });

  it("going back takes its dates off the show with it", async () => {
    const me = someone();
    const id = await brought(me, SHEET);
    await edit(id, { visibility: "public" }, me);
    const date = await (await api.createEpisode({ character_id: id, partner_id: HOUSE_CHARACTERS[0].id }, me.cookie)).json();
    const seenBy = async () => (await t.db.query<{ visibility: string }>(`select visibility from episodes where id = $1`, [date.id])).rows[0].visibility;

    expect(await seenBy()).toBe("public");
    expect((await edit(id, { visibility: "private" }, me)).status).toBe(200);
    expect(await seenBy()).toBe("unlisted");

    // On it again, they stay off, as its owner is told beside the switch (app/characters/[id]/OwnerControls.tsx).
    expect((await edit(id, { visibility: "public" }, me)).status).toBe(200);
    expect(await seenBy()).toBe("unlisted");
  });
});

describe("while it's off the show", () => {
  it("the edit page saves what's there, blanks and all, and can clear a line again", async () => {
    const me = someone();
    const id = await brought(me);
    const form = { name: NAME, age: 41, bio: "He mends clocks, and winds them at night.", traits: [], want: "", dealbreaker: "", open_to_dates: false };

    expect((await edit(id, form, me)).status).toBe(200);
    expect(await saved(id)).toMatchObject({ bio: form.bio, traits: [], want: "", dealbreaker: "" });
    expect((await edit(id, { ...form, traits: ["dry"], want: SHEET.want }, me)).status).toBe(200);
    expect((await edit(id, form, me)).status).toBe(200);
    expect(await saved(id)).toMatchObject({ traits: [], want: "" });
  });

  it("one that comes back off it is closed to dates, so a line can be cleared again; any other private one stays open", async () => {
    const me = someone();
    const id = await brought(me, SHEET);
    expect((await edit(id, { visibility: "public", open_to_dates: true }, me)).status).toBe(200);
    expect((await edit(id, { visibility: "private" }, me)).status).toBe(200);
    expect(await saved(id)).toMatchObject({ visibility: "private", open_to_dates: false });
    expect((await edit(id, { traits: [], want: "", dealbreaker: "" }, me)).status).toBe(200);

    const { id: other } = await (await api.createCharacter(validCharacter({ name: "Ada Fenwick", open_to_dates: true }), me.cookie)).json();
    expect((await edit(other, { visibility: "private" }, me)).status).toBe(200);
    expect(await saved(other)).toMatchObject({ visibility: "private", open_to_dates: true });
  });

  it("one that's open to dates keeps what a date is played from", async () => {
    const me = someone();
    const id = await brought(me, SHEET);
    expect((await edit(id, { open_to_dates: true }, me)).status).toBe(200);

    expect((await edit(id, { want: "" }, me)).body).toMatchObject({ error: "unfinished", missing: ["want"] });
    expect((await edit(id, { want: "", open_to_dates: false }, me)).status).toBe(200);
  });
});

it("any other private character goes public as it always has", async () => {
  const me = someone();
  const { id } = await (await api.createCharacter(validCharacter({ name: "Ada Fenwick" }), me.cookie)).json();
  await edit(id, { visibility: "private" }, me);

  expect(await edit(id, { want: "" }, me)).toMatchObject({ status: 422, body: { error: "invalid_character" } });
  // Every save of it was read, and its name was asked about when it was made.
  await t.db.query(`update characters set bio = 'He spends his nights exploring in the bedroom.' where id = $1`, [id]);
  await api.createCharacter(validCharacter({ name: "Ada Fenwick" }), someone().cookie);
  expect((await edit(id, { visibility: "public" }, me)).status).toBe(200);
});
