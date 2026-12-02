import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { forgetStepIn, NIGHT_FACTS_SOURCE, recallAdult, rememberStepIn, runningNight, STEP_IN_SOURCE, syncNights } from "@/lib/adult/episodes";
import { recallSfw } from "@/lib/character-memories";
import { stepInMessages, STEP_IN_NIGHTS } from "@/lib/adult/step-in-prompt";
import { NO_LIMITS } from "@/lib/adult/limits";
import { sceneCharacter } from "@/lib/adult/voice";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { startTestDb } from "./helpers";

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});

const [A, B] = HOUSE_CHARACTERS.slice(0, 2);
const a = { id: A.id, name: A.name };
const b = { id: B.id, name: B.name };
const first = (n: string) => n.split(" ")[0];
let at = Date.parse("2026-11-01T20:00:00Z");
async function file(owner: string, chapter: number, recap: string): Promise<string> {
  const id = `night-${owner}-${at}`;
  at += 3_600_000;
  await t.db.query(`insert into adult_nights (id, owner_id, character_a, character_b, lines, chapter, recap, created_at) values ($1, $2, $3, $4, '[]'::jsonb, $5, $6, $7)`, [
    id,
    owner,
    a.id,
    b.id,
    chapter,
    recap,
    new Date(at).toISOString(),
  ]);
  return id;
}

describe("After Dark's room of the shared memory (lib/adult/episodes.ts)", () => {
  it("keeps one row per side and night, the night's running recap, for the viewer who ran it alone", async () => {
    const n1 = await file("viewer-1", 1, `${first(A.name)} and ${first(B.name)} met at the bar and talked until close.`);
    await syncNights(t.db, "viewer-1", a, b);
    await file("viewer-1", 2, `${first(A.name)} and ${first(B.name)} met at the bar, talked until close, then walked home in the rain.`);
    await syncNights(t.db, "viewer-1", a, b);
    const mine = await recallAdult(t.db, a.id, "viewer-1");
    // One row for the night, as of its latest chapter.
    expect(mine).toEqual([`A night with ${b.name}: ${first(A.name)} and ${first(B.name)} met at the bar, talked until close, then walked home in the rain.`]);
    expect((await recallAdult(t.db, b.id, "viewer-1"))[0]).toContain(`A night with ${a.name}`);
    // Nobody else's, and never the show's.
    expect(await recallAdult(t.db, a.id, "viewer-2")).toEqual([]);
    expect((await recallSfw(t.db, a.id, { may: "maker", limit: 50 })).some((m) => m.includes("walked home in the rain"))).toBe(false);
    // Left out where a prompt carries that night its own way.
    expect(await recallAdult(t.db, a.id, "viewer-1", { skipNights: [n1] })).toEqual([]);
  });

  it("says which night the scene is on while it runs on, and none once it has ended", async () => {
    await t.db.query(`insert into adult_scenes (id, owner_id, character_a, character_b, chapter) values ('scene-v1', 'viewer-1', $1, $2, 3)`, [a.id, b.id]);
    const n1 = (await t.db.query<{ id: string }>(`select id from adult_nights where owner_id = 'viewer-1' and chapter = 1`)).rows[0].id;
    expect(await runningNight(t.db, "viewer-1", a.id, b.id)).toBe(n1);
    await t.db.query(`update adult_scenes set chapter = 1 where id = 'scene-v1'`);
    expect(await runningNight(t.db, "viewer-1", a.id, b.id)).toBeNull();
  });

  it("takes a rewound chapter's words back, and a rewound first chapter's whole row", async () => {
    const n3 = await file("viewer-3", 1, "They shared a cab after the gallery opening and kept talking.");
    const n3b = await file("viewer-3", 2, "They shared a cab after the gallery opening, kept talking, and stayed up till dawn.");
    await syncNights(t.db, "viewer-3", a, b);
    expect((await recallAdult(t.db, a.id, "viewer-3"))[0]).toContain("till dawn");
    await t.db.query(`delete from adult_nights where id = $1`, [n3b]);
    await syncNights(t.db, "viewer-3", a, b);
    expect((await recallAdult(t.db, a.id, "viewer-3"))[0]).not.toContain("till dawn");
    await t.db.query(`delete from adult_nights where id = $1`, [n3]);
    await syncNights(t.db, "viewer-3", a, b);
    expect(await recallAdult(t.db, a.id, "viewer-3")).toEqual([]);
  });

  it("keeps the facts a viewer's nights left as one row per pair, in step with the facts", async () => {
    await t.db.query(`insert into adult_facts (id, owner_id, character_id, other_id, kind, fact) values ('f-1', 'viewer-4', $1, $2, 'pet_name', 'Calls them "trouble".'), ('f-2', 'viewer-4', $1, $2, 'like', 'Loves the rooftop at night.')`, [a.id, b.id]);
    await file("viewer-4", 1, "They climbed to the rooftop and watched the city lights for hours.");
    await syncNights(t.db, "viewer-4", a, b);
    const known = await recallAdult(t.db, a.id, "viewer-4", { sources: [NIGHT_FACTS_SOURCE] });
    expect(known).toHaveLength(1);
    expect(known[0]).toContain(`What you know from your nights with ${b.name}:`);
    expect(known[0]).toContain("Loves the rooftop at night.");
    expect(await recallAdult(t.db, a.id, "viewer-5", { sources: [NIGHT_FACTS_SOURCE] })).toEqual([]);
    // A night's reader still gets nights only.
    expect((await recallAdult(t.db, a.id, "viewer-4")).every((m) => m.startsWith("A night with"))).toBe(true);
    await t.db.query(`delete from adult_facts where owner_id = 'viewer-4'`);
    await syncNights(t.db, "viewer-4", a, b);
    expect(await recallAdult(t.db, a.id, "viewer-4", { sources: [NIGHT_FACTS_SOURCE] })).toEqual([]);
  });

  it("keeps a Step in scene's line for its viewer, and takes it back with the scene", async () => {
    await rememberStepIn(t.db, "viewer-6", a.id, "sis-1", "The night you two cooked pasta and burned the garlic.");
    expect(await recallAdult(t.db, a.id, "viewer-6", { sources: [STEP_IN_SOURCE] })).toEqual(["A scene of your own with them: The night you two cooked pasta and burned the garlic."]);
    expect(await recallAdult(t.db, a.id, "viewer-7", { sources: [STEP_IN_SOURCE] })).toEqual([]);
    expect(await recallAdult(t.db, a.id, "viewer-6")).toEqual([]);
    await forgetStepIn(t.db, "viewer-6", "sis-1");
    expect(await recallAdult(t.db, a.id, "viewer-6", { sources: [STEP_IN_SOURCE] })).toEqual([]);
  });

  it("goes into Step in's prompt as nights the viewer set up, when there are any", async () => {
    const character = (await sceneCharacter(t.db, a.id))!;
    const args = { character, place: { label: "a quiet bar", situation: null, public: false }, roleplay: null, persona: null, limits: NO_LIMITS, turns: [{ role: "viewer" as const, text: "I sit down." }] };
    const withNights = stepInMessages({ ...args, nights: ["A night with Bo: they walked home in the rain."] })[0].content;
    expect(withNights).toContain(STEP_IN_NIGHTS);
    expect(withNights).toContain("- A night with Bo: they walked home in the rain.");
    expect(stepInMessages(args)[0].content).not.toContain(STEP_IN_NIGHTS);
  });
});
