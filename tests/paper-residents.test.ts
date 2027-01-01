// Residents in the paper (lib/paper-residents.ts; docs/PRDs/heartsease-world.md, phase 5): somebody's own character with
// a public place in town gets a story in Pier Pressure, and their owner hears. Only what is public already, never an
// ending, nobody twice in a month. The clock is held at the moment each test starts, so a run across midnight reads one day.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { RESIDENT_REST_DAYS, RESIDENT_ROLES, RESIDENT_TEMPLATES, residentFact, residentStoriesOn, residentStory, tellResidentOwner, type ResidentFact } from "@/lib/paper-residents";
import { NEIGHBOURHOODS } from "@/lib/social/world";
import { buildIssue, ENDING_WORDS, ensureTabloidIssue, TABLOID_MAX_STORIES, tabloidFacts, tabloidIssue, type TabloidFacts } from "@/lib/tabloid";
import { venueName } from "@/lib/venues";
import { api, HOUSE_PARTNER_ID, newUserCookie, startTestDb, userIdOf, validCharacter } from "./helpers";

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  vi.useFakeTimers({ now: new Date(), toFake: ["Date"] });
  await t.reset();
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const DAY_MS = 24 * 60 * 60 * 1000;
const [VENUE, OTHER_VENUE] = NEIGHBOURHOODS[0].venues;
const OUT_OF_TOWN = "nowhere_on_any_street";

/** A person's own public character, and whose it is. */
async function own(name: string, extra: Record<string, unknown> = {}) {
  const cookie = newUserCookie();
  const made = await (await api.createCharacter(validCharacter({ name, ...extra }), cookie)).json();
  return { id: String(made.id), owner: userIdOf(cookie) };
}
const placeId = (venue: string) => `venue:${venue}`;
async function placeAt(venue: string) {
  await t.db.query(`insert into social_places (id, key, kind, name, venue_id, source) values ($1, $1, 'venue', $2, $3, 'house') on conflict (id) do nothing`, [placeId(venue), venueName(venue).slice(0, 60), venue]);
}
/** A membership of a venue's place: public and the owner's own unless told otherwise, `daysAgo` old. */
async function member(characterId: string, venue: string, role: string, o: { visibility?: string; daysAgo?: number; ended?: boolean } = {}) {
  await placeAt(venue);
  const at = new Date(Date.now() - (o.daysAgo ?? 0) * DAY_MS).toISOString();
  await t.db.query(
    `insert into social_place_members (place_id, character_id, role, source, visibility, ended_at, created_at, updated_at) values ($1, $2, $3, 'owner', $4, $5, $6, $6)
     on conflict (place_id, character_id, role) do update set visibility = excluded.visibility, ended_at = excluded.ended_at, updated_at = excluded.updated_at`,
    [placeId(venue), characterId, role, o.visibility ?? "public", o.ended ? at : null, at],
  );
}
const notices = async (owner: string) => (await t.db.query<{ kind: string; title: string; body: string | null; link: string | null }>(`select kind, title, body, link from notifications where user_id = $1 and kind = 'house_talk' order by created_at`, [owner])).rows;
const today = () => new Date().toISOString().slice(0, 10);

const FACT: ResidentFact = { id: "c-1", name: "Wren", venue: VENUE, role: "works", companion: false };
const BASE: TabloidFacts = { day: "2026-11-10", lead: null, aired: [], unfollows: [], blind: null, town: null, today: null, family: null, title: null, crossover: null, villa: null, throwback: null, resident: null, leak: null, reunion: null, anniversary: null, race: null };

describe("the story (pure)", () => {
  it("names the resident and the place, for each way of belonging to it, and is the same for the same day", () => {
    for (const role of RESIDENT_ROLES) {
      const story = residentStory({ ...FACT, role }, "2026-11-10");
      expect(story.kind).toBe("resident");
      expect(story.headline).toContain("Wren");
      expect(story.headline).not.toMatch(/\{name\}|\{place\}/);
      expect(story.headline.charAt(0)).toBe(story.headline.charAt(0).toUpperCase());
      expect(story.character_ids).toEqual(["c-1"]);
      expect(story.image).toBeNull();
      expect(residentStory({ ...FACT, role }, "2026-11-10")).toEqual(story);
    }
  });

  it("ends on one action: a text when they're open as a companion, else a title to give", () => {
    expect(residentStory({ ...FACT, companion: true }, "2026-11-10").action).toEqual({ kind: "text", href: "/characters/c-1?text=1" });
    expect(residentStory(FACT, "2026-11-10").action).toEqual({ kind: "vote", href: "/characters/c-1" });
  });

  it("never says how a date ended, and never names a gender", () => {
    for (const line of RESIDENT_TEMPLATES) {
      expect(line, line).not.toMatch(ENDING_WORDS);
      expect(line, line).not.toMatch(/\b(he|she|him|her|his|hers)\b/i);
    }
  });

  it("is front-page news, ahead of the show's own race, so a full paper's cut keeps it", () => {
    const aired = [1, 2].map((n) => ({ episode_id: `e${n}`, a: "a", b: "b", a_name: "Ada Quill", b_name: "Bo Marsh", venue: VENUE }));
    const full: TabloidFacts = {
      ...BASE,
      aired,
      today: { sky: "sea fog", happening: null, source: { name: "Marge", role: "who runs the tea hut", quote: "Fog." }, witness: { id: "w", name: "Teo" } },
      villa: { date: null, watcher: { id: "v", name: "Nell" } },
      race: { danger: { id: "d", name: "Dee", dates: 1 }, rivals: { a: "r1", a_name: "Ray", b: "r2", b_name: "Rue" }, quote: { id: "q", name: "Quin", line: "Never again", episode_id: "e9" } },
      resident: FACT,
      unfollows: [{ from: "u1", from_name: "Una", to: "u2", to_name: "Uri", state: "unfollowed" }],
      blind: null,
      title: { id: "t", name: "Tam", label: "Messiest", count: 3 },
    };
    // Eight front-page stories and two for the back: the back pages keep their two slots (lib/tabloid.ts layOut), and
    // it is the race's last two stories that give way, never the resident.
    expect(buildIssue(full).stories.map((s) => s.kind)).toEqual(["spotted", "spotted", "town-day", "villa", "resident", "danger", "unfollow", "title"]);
    expect(buildIssue(full).stories).toHaveLength(TABLOID_MAX_STORIES);
    expect(buildIssue(BASE).stories).toEqual([]);
  });
});

describe("who the paper may write about", () => {
  it("is somebody's own public character with a public place on one of the town's streets, the newest first", async () => {
    expect(await residentFact(t.db)).toBeNull();
    const wren = await own("Wren Halloway");
    const ivo = await own("Ivo Brandt");
    await member(wren.id, VENUE, "works", { daysAgo: 3 });
    await member(ivo.id, OTHER_VENUE, "regular", { daysAgo: 1 });
    expect(await residentFact(t.db)).toEqual({ id: ivo.id, name: "Ivo", venue: OTHER_VENUE, role: "regular", companion: false });
  });

  it("is never a place kept private, one that ended, one out of town, or the house's own cast", async () => {
    const wren = await own("Wren Halloway");
    await member(wren.id, VENUE, "works", { visibility: "private" });
    expect(await residentFact(t.db)).toBeNull();
    await member(wren.id, VENUE, "works", { visibility: "owner" });
    expect(await residentFact(t.db)).toBeNull();
    await member(wren.id, VENUE, "works", { ended: true });
    expect(await residentFact(t.db)).toBeNull();
    await member(wren.id, OUT_OF_TOWN, "lives");
    await member(wren.id, VENUE, "visited");
    await member(HOUSE_PARTNER_ID, VENUE, "works");
    expect(await residentFact(t.db)).toBeNull();
    await member(wren.id, VENUE, "lives");
    expect(await residentFact(t.db)).toMatchObject({ id: wren.id, role: "lives" });
  });

  it("is never a character gone private since", async () => {
    const wren = await own("Wren Halloway");
    await member(wren.id, VENUE, "works");
    await t.db.query(`update characters set visibility = 'private' where id = $1`, [wren.id]);
    expect(await residentFact(t.db)).toBeNull();
  });

  it("gives the same resident a month's rest, and the next one their turn", async () => {
    const wren = await own("Wren Halloway");
    const ivo = await own("Ivo Brandt");
    await member(wren.id, VENUE, "works");
    await member(ivo.id, OTHER_VENUE, "regular", { daysAgo: 5 });
    const printed = (id: string, daysAgo: number) =>
      t.db.query(`insert into tabloid_issues (day, stories, source, written_at) values ($1, $2::jsonb, 'template', now())`, [new Date(Date.now() - daysAgo * DAY_MS).toISOString().slice(0, 10), JSON.stringify([residentStory({ ...FACT, id }, "x")])]);
    await printed(wren.id, 2);
    expect(await residentFact(t.db)).toMatchObject({ id: ivo.id });
    await printed(ivo.id, 1);
    expect(await residentFact(t.db)).toBeNull();
    // A story about somebody else's date that names them is not a resident story: no rest for it.
    await t.db.query(`update tabloid_issues set stories = jsonb_set(stories, '{0,kind}', '"spotted"') where stories->0->'character_ids' ? $1`, [ivo.id]);
    expect(await residentFact(t.db)).toMatchObject({ id: ivo.id });
    // And past the rest, the first one is news again.
    await t.db.query(`delete from tabloid_issues`);
    await printed(wren.id, RESIDENT_REST_DAYS + 1);
    expect(await residentFact(t.db)).toMatchObject({ id: wren.id });
  });

  it("reads nobody with RESIDENT_STORIES=0", async () => {
    const wren = await own("Wren Halloway");
    await member(wren.id, VENUE, "works");
    expect(residentStoriesOn({})).toBe(true);
    expect(residentStoriesOn({ RESIDENT_STORIES: "0" })).toBe(false);
    expect(await residentFact(t.db, new Date(), { RESIDENT_STORIES: "0" })).toBeNull();
    expect((await tabloidFacts(t.db)).resident).toMatchObject({ id: wren.id });
  });
});

describe("the issue, and the owner hearing of it", () => {
  it("prints the resident and tells their owner once, with the issue to open", async () => {
    const wren = await own("Wren Halloway");
    await member(wren.id, VENUE, "works");
    expect(await ensureTabloidIssue(t.db)).toMatchObject({ day: today() });
    const story = (await tabloidIssue(t.db, today()))!.stories.find((s) => s.kind === "resident")!;
    expect(story.headline).toContain("Wren");
    expect(story.character_ids).toEqual([wren.id]);
    expect(await notices(wren.owner)).toEqual([{ kind: "house_talk", title: "📰 Pier Pressure wrote about Wren", body: story.headline, link: `/pier-pressure?day=${today()}` }]);
    // The issue is written once a day, and a second telling of the same issue says nothing twice.
    expect(await ensureTabloidIssue(t.db)).toEqual({ day: today(), skipped: "already" });
    expect(await tellResidentOwner(t.db, today(), story)).toBe(false);
    expect(await notices(wren.owner)).toHaveLength(1);
  });

  it("tells nobody when the character went private between the facts and the print", async () => {
    const wren = await own("Wren Halloway");
    await t.db.query(`update characters set visibility = 'private' where id = $1`, [wren.id]);
    expect(await tellResidentOwner(t.db, today(), residentStory({ ...FACT, id: wren.id }, today()))).toBe(false);
    expect(await notices(wren.owner)).toEqual([]);
  });

  it("prints no resident story when nobody lives in town", async () => {
    await ensureTabloidIssue(t.db);
    expect(((await tabloidIssue(t.db, today()))?.stories ?? []).some((s) => s.kind === "resident")).toBe(false);
  });
});
