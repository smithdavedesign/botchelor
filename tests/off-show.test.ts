// A character somebody brought here goes back off the show (lib/off-show.ts): what the show printed about it comes down,
// nothing of anybody else's does, a namesake's included, and what it won is hidden until it's back.
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/** What a request leaves for after its answer. */
const later = vi.hoisted((): (() => Promise<void>)[] => []);

vi.mock("@/lib/sets", async (original) => ({ ...(await original<typeof import("@/lib/sets")>()), inBackground: (work: () => Promise<void>) => void later.push(work) }));

vi.mock("@/lib/graph-cache", async (original) => {
  const real = await original<typeof import("@/lib/graph-cache")>();

  return { ...real, invalidateGraph: vi.fn(real.invalidateGraph) };
});

import { exportAccount } from "@/lib/account";
import { notifyOwnersAired } from "@/lib/air";
import { auditionSeasonId, castingBoard, voteAudition } from "@/lib/auditions";
import { boothLines } from "@/lib/booth";
import { ceremonyBoard, ceremonyResult, ceremonySummary, finalRoseAward, resultHeadline, runCeremony } from "@/lib/ceremony";
import { ceremonyShotList } from "@/lib/ceremony-film";
import { revealSteps } from "@/lib/ceremony-night";
import { recallSfw, rememberSfw } from "@/lib/character-memories";
import { threadDates } from "@/lib/chat-date-links";
import { listConfessionals } from "@/lib/confessionals";
import { DARES, dareBoard } from "@/lib/dares";
import { datePhotoFacts } from "@/lib/date-photo";
import type { Db } from "@/lib/db";
import { draftFantasy, fantasyBoard } from "@/lib/fantasy";
import { getEpisodeView, listMyEpisodeCards } from "@/lib/game";
import { invalidateGraph } from "@/lib/graph-cache";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { latestHouseScene, listHouseScenes } from "@/lib/house-scenes";
import { lastDateOf } from "@/lib/last-date";
import { loadLifeAll } from "@/lib/life-record";
import { handleMcpMessage } from "@/lib/mcp";
import { getDealbreakerQuiz } from "@/lib/mechanics";
import { ensureIssue } from "@/lib/newsletter-issue";
import { ENDED_MATCH_BODY, listNotifications } from "@/lib/notifications";
import { takeOffShow } from "@/lib/off-show";
import { postcardsFor } from "@/lib/postcard";
import { examplesForTag } from "@/lib/prompt-examples";
import { AGENDA_IDS, PRODUCER_IDS } from "@/lib/rules";
import { seasonEpisode } from "@/lib/season-episode";
import { seasonFormat } from "@/lib/season-format";
import { setSeasonFormatForTests } from "@/lib/season-format-store";
import { heldNights } from "@/lib/season-nights";
import { getSeasonRecap } from "@/lib/season-recap";
import { seasonPreviously } from "@/lib/season-story";
import { seasonStorylines } from "@/lib/season-storyline";
import { showRows } from "@/lib/show-rows";
import { openShowSeason } from "@/lib/show-run";
import { cachedContentSitemap } from "@/lib/seo";
import { nextPremiere, runSundayPremiere } from "@/lib/sunday-premiere";
import { runDueTellAll, tellAllBoard } from "@/lib/tell-all";
import { characterDatePhotos } from "@/lib/studio/date-photos";
import { getRoomState } from "@/lib/watch";
import { startTestDb } from "./helpers";

const BOTCHELOR = seasonFormat("botchelor");
const SEASON = "2026-11-01";
const LEAD = HOUSE_CHARACTERS[0].id;
const [ITS, ADA, BEA, CATO, NAMESAKE] = ["quillon-1", "ada-1", "bea-1", "cato-1", "quillon-2"];
const NOV = (day: number, hour = 12, min = 0) => new Date(Date.UTC(2026, 10, day, hour, min));
/** The one off the show, however it's told: by its id, or by its first name. */
const TELLS = /quillon-1|Quillon/;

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
  setSeasonFormatForTests("botchelor");
  for (const [id, name, brought] of [[ITS, "Quillon Thistlewood", true], [ADA, "Ada Lumen", false], [BEA, "Bea Orchard", false], [CATO, "Cato Finch", false], [NAMESAKE, "Quillon Marsh", false]] as const) {
    await t.db.query(
      `insert into characters (id, owner_id, is_house, name, age, bio, traits, want, dealbreaker, visibility, open_to_dates, created_via, brought_at)
       values ($1, $2, false, $3, 41, 'Somebody with a story.', '["bold","warm","odd"]'::jsonb, 'love', 'rudeness', 'public', true, 'web', $4)`,
      [id, `owner-of-${id}`, name, brought ? NOV(1).toISOString() : null],
    );
  }
});

afterEach(() => {
  setSeasonFormatForTests(null);
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function dated(id: string, a: string, b: string, day: number, more: { ending?: string; visibility?: string; confessionals?: [string, string] } = {}) {
  await t.db.query(
    `insert into episodes (id, creator_id, character_a, character_b, setting, goals, scenes, twist, finale, ending, seed, status, visibility, revealed_at, transcript, sides, setup, confessionals, confessionals_shared)
     values ($1, 'u-show', $2, $3, $4, '[]'::jsonb, '[]'::jsonb, 'a twist', 'a finale', $5, 1, 'ready', $6, $7, '[]'::jsonb, '[{"wants_another":true},{"wants_another":true}]'::jsonb, '{"venue":"jazz_bar"}'::jsonb, $8::jsonb, true)`,
    [id, a, b, `A table for ${id}`, more.ending ?? "friends", more.visibility ?? "public", NOV(day).toISOString(), more.confessionals ? JSON.stringify(more.confessionals) : null],
  );
}

type Sheet = { name: string; pronouns: string; dealbreaker: string };

/** What a date keeps of the day it was filmed: its two as they were, and what its page says was dealt. */
const filmedWith = (id: string, sheet_a: Sheet, sheet_b: Sheet) =>
  t.db.query(`update episodes set setup = setup || $2::jsonb where id = $1`, [id, JSON.stringify({ sheet_a, sheet_b, agenda_a: AGENDA_IDS[0], agenda_b: AGENDA_IDS[1], producer: PRODUCER_IDS[0] })]);

const becomes = (id: string, { name, pronouns, dealbreaker }: Sheet) =>
  t.db.query(`update characters set name = $2, pronouns = $3, dealbreaker = $4 where id = $1`, [id, name, pronouns, dealbreaker]);

const THEN: Sheet = { name: "Quillon Thistlewood", pronouns: "he/him", dealbreaker: "Alarm clocks" };
const SINCE: Sheet = { name: "Bramwell Ockenden", pronouns: "they/them", dealbreaker: "Moths in the kitchen" };
const ADAS: Sheet = { name: "Ada Lumen", pronouns: "she/her", dealbreaker: "Loud chewing" };

async function cast(...suitors: string[]) {
  for (const [slot, id] of [LEAD, ...suitors].entries()) {
    await t.db.query(`insert into season_casts (season_id, character_id, slot, source) values ($1, $2, $3, $4)`, [SEASON, id, slot, slot ? "suitor" : "lead"]);
  }
}

const put = (table: string, row: Record<string, unknown>) =>
  t.db.query(`insert into ${table} (${Object.keys(row).join(", ")}) values (${Object.keys(row).map((_, i) => `$${i + 1}`).join(", ")})`, Object.values(row).map((v) => (v !== null && typeof v === "object" && !(v instanceof Date) ? JSON.stringify(v) : v)));

const column = async <T>(sql: string): Promise<T[]> => (await t.db.query<{ x: T }>(sql)).rows.map((r) => r.x);

async function goesOff(id = ITS, db: Db = t.db) {
  later.length = 0;
  await t.db.query(`update characters set visibility = 'private' where id = $1`, [id]);
  await takeOffShow(db, [id]);
}

/** What it leaves for after the answer. */
async function thenSettles() {
  for (const work of later.splice(0)) await work();
}

const story = (headline: string, character_ids: string[], href = "/house") => ({ kind: "town", headline, body: "The house has noticed.", image: null, character_ids, action: { kind: "watch", href } });

const said = (character_id: string, text: string) => ({ character_id, text });

describe("what the show printed about it", () => {
  beforeEach(async () => {
    await cast(ITS, ADA, BEA);
    await dated("with-ada", ITS, ADA, 5);
    await dated("beas", BEA, LEAD, 6);
  });

  it("the tabloid: a story with it, one that links its date, and one that names it in its season", async () => {
    const [town, elsewhere] = [story("Seen in the harbour: Bea", [BEA]), story("Quillon leads Best Smile", [NAMESAKE])];
    await put("tabloid_issues", { day: "2026-11-06", source: "template", stories: [story("SPOTTED: Ada and Quillon", [ADA, ITS]), story("Ada, to camera: “Never again”", [ADA], "/episodes/with-ada"), story("Bea, to camera: “It's Quillon or me”", [BEA]), town] });
    await put("tabloid_issues", { day: "2026-10-06", source: "template", stories: [elsewhere] });
    await goesOff();

    expect(await column(`select stories as x from tabloid_issues order by day`)).toEqual([[elsewhere], [town]]);
  });

  it("a chat about the day its date aired, or the night it was voted on; no other day's", async () => {
    const [snacks, another] = [said(BEA, "Same time tomorrow. Bring snacks."), said(BEA, "Quillon Marsh has no dates today.")];
    await put("cast_chats", { day: "2026-11-05", source: "model", lines: [said(BEA, "Ada and Quillon. I called it."), snacks] });
    await put("cast_chats", { day: "2026-11-12", source: "model", lines: [said(BEA, "Nobody slept, least of all Ada × Quillon."), snacks] });
    await put("cast_chats", { day: "2026-11-20", source: "model", lines: [another] });
    await put("show_chats", { show_id: "bot-island", day: "2026-11-05", source: "model", lines: [said(BEA, "Quillon would hate it here."), snacks] });
    await put("recoupling_nights", { season_id: SEASON, night_at: "2026-11-12", question: "couple_in_trouble", choices: [{ id: `${ADA}|${ITS}`, label: "Ada × Quillon", a: ADA, b: ITS }, { id: `${ADA}|${BEA}`, label: "Ada × Bea", a: ADA, b: BEA }], winner: `${ADA}|${ITS}` });
    await goesOff();

    expect(await column(`select lines as x from cast_chats order by day`)).toEqual([[snacks], [snacks], [another]]);
    expect(await column(`select lines as x from show_chats`)).toEqual([[snacks]]);
    expect(await column(`select choices as x from recoupling_nights`)).toEqual([[{ id: `${ADA}|${BEA}`, label: "Ada × Bea", a: ADA, b: BEA }]]);
  });

  it("under the name it had then, too, when it was renamed before it went", async () => {
    const snacks = said(BEA, "Same time tomorrow. Bring snacks.");
    await filmedWith("with-ada", THEN, ADAS);
    await put("cast_chats", { day: "2026-11-05", source: "model", lines: [said(BEA, "Quillon winds every clock but his own."), said(ADA, "Bramwell now, is it? Same clocks."), snacks] });
    await put("character_lessons", { character_id: ADA, week: "2026-W45", lines: ["I talk too much around Quillon.", "Ask before ordering."], episodes: ["with-ada"], source: "model" });
    await becomes(ITS, SINCE);
    await goesOff();

    expect(await column(`select lines as x from cast_chats`)).toEqual([[snacks]]);
    expect(await column(`select lines as x from character_lessons`)).toEqual([["Ask before ordering."]]);
  });

  it("a scene in the house keeps its other lines, under their own numbers; another season's isn't touched", async () => {
    const scene = (day: string, season_id: string, about: string | null, lines: string[]) =>
      put("house_scenes", { id: `${day}-confrontation`, day, season_id, kind: "confrontation", place: "kitchen", cast_ids: [ADA, BEA], lines: lines.map((text, i) => said([ADA, BEA][i % 2], text)), tension: { kind: "rivals", a: ADA, b: BEA, about }, source: "model", written_at: `${day}T19:00:00Z` });

    await scene("2026-10-09", "2026-10-01", NAMESAKE, ["Quillon asked me first.", "He asked everyone first."]);
    await scene("2026-11-09", SEASON, ITS, ["You knew.", "About Quillon? The whole house knew.", "I didn't.", "Now you do."]);
    expect((await latestHouseScene(t.db, NOV(9, 20)))?.lines).toHaveLength(4);
    await goesOff();

    expect((await listHouseScenes(t.db)).scenes.map((s) => s.lines.map((l) => `${l.n} ${l.text}`))).toEqual([
      ["1 You knew.", "3 I didn't.", "4 Now you do."],
      ["1 Quillon asked me first.", "2 He asked everyone first."],
    ]);
    expect(JSON.stringify(await latestHouseScene(t.db, NOV(9, 20)))).not.toMatch(TELLS);
  });

  it("its place on a ballot, a ceremony's words, its film, and what the Tell All was going to ask from", async () => {
    await put("bombshells", { season_id: SEASON, opens_at: NOV(5), closes_at: NOV(8), choices: [{ id: ITS, name: "Quillon Thistlewood" }, { id: CATO, name: "Cato Finch" }] });
    await put("ceremonies", { season_id: SEASON, held_on: "2026-11-04", week: 1, lead_id: LEAD, choices: [], held_at: NOV(4), lines: ["The audience saved Quillon: 5 of 9 votes.", "Cato goes home."] });
    await put("ceremonies", { season_id: "2026-10-01", held_on: "2026-10-04", week: 1, lead_id: LEAD, choices: [], held_at: NOV(-27), lines: ["The audience saved Quillon."] });
    for (const [slot, line] of [["rose", "This is the last rose of the night. Quillon, will you accept it?"], ["open", "I'm holding 2 roses tonight."]]) {
      await put("ceremony_film", { id: slot, season_id: SEASON, held_on: "2026-11-04", kind: "clip", slot, status: "ready", who: [LEAD], line });
    }
    const [take, own] = [{ id: "take_back", kind: "take_back" }, "In the limo they said: I never got a date."];
    await put("tell_alls", {
      season_id: SEASON, opens_at: NOV(25), closes_at: NOV(28),
      seats: [{ id: ITS, name: "Quillon Thistlewood", lead: false, week: 1, questions: [take], facts: [] }, { id: ADA, name: "Ada Lumen", lead: false, week: 2, questions: [take], facts: [own, "On the show: Ada and Quillon fell out."] }],
      answers: [{ seat: ITS, question: "take_back", text: "Ask me in the car park.", comeback: null }, { seat: ADA, question: "take_back", text: "Quillon knows what he did.", comeback: null }, { seat: BEA, question: "take_back", text: "Never.", comeback: null }],
    });
    await goesOff();

    expect(await column(`select choices as x from bombshells`)).toEqual([[{ id: CATO, name: "Cato Finch" }]]);
    expect(await column(`select lines as x from ceremonies order by held_on`)).toEqual([["The audience saved Quillon."], ["Cato goes home."]]);
    expect(await column(`select id || ' ' || status as x from ceremony_film order by id`)).toEqual(["open ready", "rose refused"]);
    expect(await column(`select seats as x from tell_alls`)).toEqual([[{ id: ADA, name: "Ada Lumen", lead: false, week: 2, questions: [take], facts: [own] }]]);
    expect(await column(`select answers as x from tell_alls`)).toEqual([[{ seat: BEA, question: "take_back", text: "Never.", comeback: null }]]);
  });

  it("a day's storyline with it, and the night the audience made of one", async () => {
    const beat = (day: string, who: string[], logline: string) => put("story_beats", { day, season_id: SEASON, kind: "feud", status: "played", who, logline });
    await beat("2026-11-06", [ADA, ITS], "Ada and Quillon fell out.");
    await beat("2026-11-07", [ADA, BEA], "Ada and Bea fell out.");
    for (const [day, title] of [["2026-11-06", "Quillon's apology party"], ["2026-11-07", "The rematch"]]) {
      await put("situation_nights", { day, a_id: ADA, b_id: BEA, pick: "p", votes: 1, total: 1, party_id: `party-${day}`, title });
    }
    await goesOff();

    expect(await column(`select day as x from story_beats`)).toEqual(["2026-11-07"]);
    expect(await column(`select party_id as x from situation_nights order by day`)).toEqual([null, "party-2026-11-07"]);
  });

  it("last night's dare, whichever of the two was dared: the card shows the one before", async () => {
    await dated("with-bea", BEA, ITS, 8);

    for (const [day, character_id, episode_id] of [["2026-11-06", BEA, "beas"], ["2026-11-07", ITS, "with-ada"], ["2026-11-08", BEA, "with-bea"]]) {
      await put("dare_nights", { day, character_id, dare_id: DARES[0].id, votes: 1, total: 1, party_id: `party-${day}`, episode_id });
    }

    const last = async () => (await dareBoard(t.db, null, NOV(9)))?.last?.episode_path;
    expect(await last()).toBe("/episodes/with-bea");
    await goesOff();
    expect(await last()).toBe("/episodes/beas");
  });

  it("the podcast that says its name is a draft again: its season's, or one about its date", async () => {
    const pod = (week: string, from: Date, to: Date, episodes: string[], text: string) =>
      put("pod_episodes", { week, week_from: from, week_to: to, title: "The week", summary: "What aired.", script: [{ host: "gossip", text }], episodes, published_at: to });
    await pod("2026-W45", NOV(2), NOV(9), ["beas"], "And Quillon? Quillon was robbed.");
    await pod("2026-W46", NOV(9), NOV(16), ["beas"], "Bea was robbed.");
    await pod("2026-W40", NOV(-33), NOV(-26), [], "Quillon Marsh, everybody.");
    await pod("2026-W41", NOV(-26), NOV(-19), ["with-ada"], "Quillon and Ada, at last.");
    await goesOff();

    expect(await column(`select week as x from pod_episodes where published_at is not null order by week`)).toEqual(["2026-W40", "2026-W46"]);
  });

  it("the Sunday letter still going out is written again without it; one sent long ago stays, and a namesake leaves both alone", async () => {
    vi.useFakeTimers({ now: NOV(8, 20), toFake: ["Date"] });
    const issues = () => column(`select id as x from newsletter_issues order by id`);
    await put("newsletter_issues", { id: "2026-W41", week_id: "2026-10-11", subject: "The Sunday letter", html: "", text: "Quillon Marsh × Bea Orchard", built_at: NOV(-20) });
    const letter = await ensureIssue(t.db, NOV(8, 20));
    expect(letter?.text).toContain("Quillon Thistlewood × Ada Lumen");
    await t.db.query(`update characters set brought_at = now() where id = $1`, [NAMESAKE]);
    await goesOff(NAMESAKE);
    expect(await issues()).toEqual(["2026-W41", "2026-W45"]);

    await goesOff();
    expect(await issues()).toEqual(["2026-W41"]);
    const again = await ensureIssue(t.db, NOV(8, 21));
    expect(again?.id).toBe(letter?.id);
    expect(again?.text).toContain("Bea Orchard ×");
    expect(again?.text).not.toMatch(TELLS);
  });

  it("what the others took from their dates with it: a lesson, a memory and the chapter it went into", async () => {
    const lesson = (character_id: string, episodes: string[]) => put("character_lessons", { character_id, week: "2026-W45", lines: ["I talk too much around Quillon.", "Ask before ordering."], trying_next: "Let Quillon finish.", episodes, source: "model" });
    await lesson(ADA, ["with-ada", "beas"]);
    await lesson(BEA, ["beas"]);
    const memory = (id: string, character_id: string, source: string, source_ref: string, more: Record<string, unknown> = {}) =>
      put("character_episodes", { id, character_id, room: "sfw", source, source_ref, visibility: "self", text: `What ${id} is about`, ...more });
    await memory("m-1", ADA, "reflection", "with-ada", { folded_into: "chapter" });
    await memory("m-2", ADA, "reflection", "beas", { folded_into: "chapter" });
    await memory("chapter", ADA, "chapter", "1", { folded_from: ["m-1", "m-2"] });
    await memory("own", ITS, "reflection", "with-ada");
    await goesOff();

    expect(await column(`select lines as x from character_lessons order by character_id`)).toEqual([["Ask before ordering."], ["I talk too much around Quillon.", "Ask before ordering."]]);
    expect(await column(`select trying_next as x from character_lessons order by character_id`)).toEqual([null, "Let Quillon finish."]);
    expect(await column(`select id || coalesce(' in ' || folded_into, '') as x from character_episodes order by id`)).toEqual(["m-2", "own"]);
  });

  it("a day in the life of whoever dated it, with the memory of it; not a day from before it aired, or anybody else's", async () => {
    const had = async (character_id: string, on: number, text: string) => {
      const day = `2026-11-0${on}`;
      await put("character_days", { character_id, day, text, created_at: NOV(on, 18) });
      await rememberSfw(t.db, { characterId: character_id, source: "life_event", sourceRef: `day:${day}`, text, visibility: "public", at: NOV(on, 18) });
    };

    await had(ADA, 2, "Quillon from the bakery saved me a loaf.");
    await had(ADA, 6, "Practised saying Quillon's name out loud. The neighbours clapped.");
    await had(ADA, 9, "Repotted the fern. It took an hour.");
    await had(CATO, 6, "Lent Quillon a ladder. Never again.");
    await goesOff();

    const kept = { [ADA]: ["Repotted the fern. It took an hour.", "Quillon from the bakery saved me a loaf."], [CATO]: ["Lent Quillon a ladder. Never again."] };

    for (const [id, days] of Object.entries(kept)) {
      expect((await loadLifeAll(t.db, id)).days.map((d) => d.text)).toEqual(days);
      expect(await recallSfw(t.db, id, { may: "public", now: NOV(10) })).toEqual(days);
    }

    expect(await column(`select day as x from character_days where character_id = '${ADA}' order by day`)).toEqual(["2026-11-02", "2026-11-06", "2026-11-09"]);
  });

  it("nothing at all when the character isn't off the show", async () => {
    await put("tabloid_issues", { day: "2026-11-06", source: "template", stories: [story("SPOTTED: Ada and Bea", [ADA, BEA])] });
    await takeOffShow(t.db, [ITS]);
    // An ordinary private character: listed by its name, as ever.
    await goesOff(ADA);

    expect(await column(`select jsonb_array_length(stories) as x from tabloid_issues`)).toEqual([1]);
    expect(await column(`select id || ' ' || visibility as x from episodes order by id`)).toEqual(["beas public", "with-ada public"]);
  });
});

describe("a date it was filmed on, once its owner has changed it", () => {
  const read = async (viewer: string | null) => ({
    date: await getEpisodeView(t.db, "with-ada", viewer),
    room: await getRoomState(t.db, "room-1", viewer, NOV(5)),
    quiz: await getDealbreakerQuiz(t.db, "with-ada", viewer),
    photos: await characterDatePhotos(t.db, ADA, viewer),
    theirs: viewer ? { dates: await listMyEpisodeCards(t.db, viewer), kept: await exportAccount(t.db, viewer) } : null,
  });

  beforeEach(async () => {
    await becomes(ITS, THEN);
    await becomes(ADA, ADAS);
    await dated("with-ada", ITS, ADA, 5);
    await filmedWith("with-ada", THEN, ADAS);
    await put("watch_parties", { id: "room-1", episode_id: "with-ada", kind: "template", created_at: NOV(5) });
    await put("companion_threads", { id: "chat-1", user_id: "a-chatter", character_id: ITS });
    await put("character_assets", { id: "photo-1", character_id: ADA, kind: "photo", source_type: "uploaded", url: "data:image/png;base64,AA==", review_status: "approved", content_rating: "pg" });
    await put("date_photos", { asset_id: "photo-1", episode_id: "with-ada", owner_id: `owner-of-${ADA}`, style: "booth" });
    await goesOff();
    await becomes(ITS, SINCE);
  });

  it.each([
    ["a visitor", null],
    ["somebody who texted with it", "a-chatter"],
    ["the other one's person", `owner-of-${ADA}`],
  ])("is with who it was then, for %s", async (_, viewer) => {
    const said = await read(viewer);

    expect(JSON.stringify(said)).not.toMatch(/Bramwell|they\/them|Moths/);
    expect(said.date?.characters[0]).toMatchObject({ id: ITS, name: THEN.name, pronouns: THEN.pronouns });
    expect(said.date?.characters[0]).not.toHaveProperty("filmed_as");
    expect(JSON.stringify(said.room)).toContain(THEN.name);
    expect(said.quiz?.options).toContain(THEN.dealbreaker);
    expect(said.photos.map((p) => p.with_name)).toEqual(viewer === `owner-of-${ADA}` ? [THEN.name] : []);
  });

  it("is with who it is now for its owner, and says who it was", async () => {
    const said = await read(`owner-of-${ITS}`);

    expect(said.date?.characters[0]).toMatchObject({ name: SINCE.name, pronouns: SINCE.pronouns, filmed_as: { name: THEN.name, pronouns: THEN.pronouns } });
    expect(JSON.stringify(said.room)).toContain(SINCE.name);
    expect(JSON.stringify(said.theirs?.dates)).toContain(SINCE.name);
    expect(said.photos.map((p) => p.with_name)).toEqual([SINCE.name]);
    expect(said.quiz?.options).toContain(SINCE.dealbreaker);

    // Left blank since, there's nothing to ask them; anybody else is still asked what it was.
    await becomes(ITS, { ...SINCE, dealbreaker: "" });
    expect((await read(`owner-of-${ITS}`)).quiz).toBeNull();
    expect((await read(null)).quiz?.options).toContain(THEN.dealbreaker);
  });

  it("is with who it was then in what reaches the other one's person unasked: the notice, the snapshot, the postcard, their texts and what theirs thinks back on", async () => {
    const hers = `owner-of-${ADA}`;
    await put("companion_threads", { id: "chat-2", user_id: hers, character_id: ADA });
    await put("companion_messages", { id: "text-1", thread_id: "chat-2", role: "character", text: "Well. That happened.", episode_id: "with-ada" });
    await notifyOwnersAired(t.db, "with-ada", [`owner-of-${ITS}`]);

    const reached = {
      notice: await listNotifications(t.db, hers, 5, 0, { kinds: ["date_aired"] }),
      snapshot: await datePhotoFacts(t.db, "with-ada", hers),
      postcard: [...(await postcardsFor(t.db, hers, ["with-ada"])).values()],
      texts: [...(await threadDates(t.db, { threadId: "chat-2", characterId: ADA, viewer: hers })).values()],
      last: await lastDateOf(t.db, ADA),
    };

    for (const [where, said] of Object.entries(reached)) {
      expect(JSON.stringify(said), where).toContain("Quillon");
      expect(JSON.stringify(said), where).not.toContain("Bramwell");
    }

    // Its own person reads who it is now there too.
    const its = `owner-of-${ITS}`;
    expect((await datePhotoFacts(t.db, "with-ada", its))?.sides[0].name).toBe(SINCE.name);
    expect(JSON.stringify([...(await postcardsFor(t.db, its, ["with-ada"])).values()])).toContain("Bramwell");
    expect((await lastDateOf(t.db, ITS))?.names).toEqual([SINCE.name, ADAS.name]);
  });

  it("is with who it was then in what an agent is told of it, waiting to air and aired", async () => {
    vi.stubEnv("LEGACY_BARE_UID", "1");
    const [hers, stranger] = [randomUUID(), randomUUID()];
    await t.db.query(`update characters set owner_id = $2 where id = $1`, [ADA, hers]);
    const told = async (name: string, agent_id: string, args: Record<string, unknown> = {}) =>
      JSON.stringify(await handleMcpMessage({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: { ...args, agent_id } } }, {}));

    const aired = { get_episode: await told("get_episode", hers, { episode_id: "with-ada" }), reveal: await told("my_status", hers) };
    await t.db.query(`update episodes set revealed_at = null, performed_by = 'agent', creator_id = $1, created_at = now() where id = 'with-ada'`, [hers]);
    const waiting = {
      guess_dealbreaker: await told("guess_dealbreaker", stranger, { episode_id: "with-ada" }),
      my_status: await told("my_status", hers),
      heartbeat: await told("heartbeat", hers),
      my_own_dates: await told("my_own_dates", hers),
    };

    for (const [tool, said] of Object.entries({ ...aired, ...waiting })) expect(said, tool).not.toMatch(/Bramwell|Moths/);
    for (const [tool, said] of Object.entries({ get_episode: aired.get_episode, ...waiting })) expect(said, tool).toContain("Quillon");
    vi.unstubAllEnvs();
  });

  it("the other one is on the show, so it's who they are now for everybody; and so is it, once it's back", async () => {
    await becomes(ADA, { ...ADAS, name: "Ada Fenn", dealbreaker: "Loud music" });
    expect((await read(null)).date?.characters[1]).toMatchObject({ name: "Ada Fenn", filmed_as: { name: "Ada Lumen" } });

    await t.db.query(`update characters set visibility = 'public' where id = $1`, [ITS]);
    const said = await read(null);
    expect(said.date?.characters[0]).toMatchObject({ name: SINCE.name, filmed_as: { name: THEN.name } });
    expect(said.quiz?.options).toContain(SINCE.dealbreaker);
  });
});

describe("what it won, and where it was cast", () => {
  it("is nobody's by name wherever a ceremony is told, and its own again once it's back", async () => {
    await cast(ITS, ADA, BEA, CATO);
    await dated("leads", LEAD, ITS, 2, { ending: "second_date" });
    await dated("adas", LEAD, ADA, 3, { ending: "friends", confessionals: ["He's early.", "Quillon will never win, and I hate him for it!"] });
    await runCeremony(t.db, BOTCHELOR, "2026-11-08", NOV(8, 23, 20));
    await runCeremony(t.db, BOTCHELOR, "2026-11-29", NOV(29, 23, 20));
    const told = async () => ({
      board: await ceremonyBoard(t.db, null, NOV(30)),
      result: await ceremonyResult(t.db, "2026-11-08"),
      finale: resultHeadline((await ceremonyResult(t.db, "2026-11-29"))!),
      summary: await ceremonySummary(t.db, SEASON),
      award: await finalRoseAward(t.db, SEASON),
      weeks: [await seasonEpisode(t.db, SEASON, 1), await seasonEpisode(t.db, SEASON, 4)],
      previously: await seasonPreviously(t.db, SEASON, NOV(30)),
      lineup: await seasonStorylines(t.db, NOV(30)),
      couch: await tellAllBoard(t.db, SEASON, null),
    });
    expect(await runDueTellAll(t.db, NOV(30))).toEqual({ opened: SEASON });
    const before = await told();
    expect(before.finale).toBe("Quillon got the final rose");
    expect(before.lineup?.cast.find((c) => c.id === ADA)?.messiest_line).toContain("Quillon");

    await goesOff();
    await runDueTellAll(t.db, NOV(32, 1));
    const since = await told();
    expect(JSON.stringify(since)).not.toMatch(TELLS);
    expect(since.finale).toBe("A suitor got the final rose");
    expect(since.board?.suitors.map((s) => s.id)).toEqual(before.board?.suitors.map((s) => s.id).filter((id) => id !== ITS));
    expect(since.previously?.[0]).toBe("The finale: a suitor took the final rose.");
    expect(since.award).toBeNull();
    expect(since.lineup?.cast.map((c) => c.id)).toEqual([ADA, BEA, CATO]);
    expect(since.couch).toMatchObject({ state: "aired", couple: null });

    // The night still adds up: nobody else gets its lines, and nobody is asked by a name that isn't there.
    const [week] = await heldNights(t.db, SEASON);
    const safe = revealSteps(week.reveal).filter((s) => s.kind === "safe");
    expect(safe).toEqual([{ kind: "safe", line: null, face: { id: "", name: "A suitor", hue: null, portrait: null, house: false } }]);
    expect(ceremonyShotList(week.lead, { ...week.reveal, lead_out: week.reveal.voted_out ?? week.reveal.lead_out, kept: [safe[0].face], saved: null, date_rose: null }).clips.map((c) => c.slot)).not.toContain("rose");

    await t.db.query(`update characters set visibility = 'public' where id = $1`, [ITS]);
    const back = await told();
    expect(back.finale).toBe("Quillon got the final rose");
    expect(back.board?.suitors.map((s) => s.id)).toEqual(before.board?.suitors.map((s) => s.id));
    expect(back.award).toEqual(before.award);
  });

  it("isn't Sunday's premiere on any page, and nobody is told to come and watch it, until it's back", async () => {
    await cast(ITS, ADA, BEA);
    await put("premieres", { held_on: "2026-11-08", season_id: SEASON, kind: "weekly", lead_id: LEAD, suitor_id: ITS, starts_at: NOV(8, 23), party_id: "room-1", episode_id: "leads", built_at: NOV(8, 22, 20) });
    const next = () => nextPremiere(t.db, NOV(8, 22, 30), {});
    expect(await next()).toMatchObject({ sunday: "2026-11-08", suitor: { id: ITS }, room_path: "/watch/room-1" });

    await goesOff();
    expect(await next()).toMatchObject({ sunday: "2026-11-15", suitor: null, room_path: null, episode_id: null });
    expect(await runSundayPremiere(t.db, NOV(8, 22, 21), {})).toMatchObject({ built: true, notified: 0 });

    await t.db.query(`update characters set visibility = 'public' where id = $1`, [ITS]);
    expect(await next()).toMatchObject({ sunday: "2026-11-08", suitor: { id: ITS } });
  });

  it("isn't in the room another show's row opens: the one before it is", async () => {
    await openShowSeason(t.db, { show: "bot-island", title: "Bot Island", format: "island", starts: NOV(1), ends: NOV(28) }, NOV(1));

    for (const [n, a] of [[1, ADA], [2, ITS]] as const) {
      await dated(`island-${n}`, a, CATO, n);
      await put("watch_parties", { id: `room-${n}`, episode_id: `island-${n}`, kind: "template", created_at: NOV(n) });
    }

    await t.db.query(`update episodes set made_for = 'bot-island'`);
    const room = async () => (await showRows(t.db, NOV(3), { BOT_ISLAND: "1" }))[0]?.room;
    expect(await room()).toBe("/watch/room-2");
    await goesOff();

    expect(await room()).toBe("/watch/room-1");
  });

  it("isn't on the date somebody's confessional links, in the feed or on that character's page, until it's back", async () => {
    await dated("with-ada", ITS, ADA, 5);
    await dated("beas", BEA, CATO, 6);

    for (const [id, character_id, about_episode, day] of [["c-1", ADA, "with-ada", 7], ["c-2", BEA, "beas", 8]] as const) {
      await put("confessionals", { id, character_id, owner_id: `owner-of-${character_id}`, body: "Honestly? I'd go again.", about_episode, created_at: NOV(day) });
    }

    const links = async () => [(await listConfessionals(t.db)).map((c) => c.about_episode), (await boothLines(t.db, ADA)).map((l) => l.episode_id)];
    const before = await links();
    expect(before).toEqual([["beas", "with-ada"], ["with-ada"]]);
    await goesOff();
    expect(await links()).toEqual([["beas", null], [null]]);

    await t.db.query(`update characters set visibility = 'public' where id = $1`, [ITS]);
    expect(await links()).toEqual(before);
  });

  it("isn't on a stranger's draft any more", async () => {
    await cast(ITS, ADA, BEA);
    await draftFantasy(t.db, "a-fan", [ITS, ADA, BEA], NOV(1, 1));
    await goesOff();

    expect((await fantasyBoard(t.db, "a-fan", NOV(1, 2)))?.mine?.picks).toEqual([ADA, BEA]);
  });

  it("leaves a finished season's recap without it, and everybody else's part as it was", async () => {
    await cast(ITS, ADA, BEA);
    await dated("leads", LEAD, ITS, 2, { ending: "second_date" });
    await dated("theirs", LEAD, ITS, 4, { ending: "second_date" });
    await dated("adas", ADA, BEA, 5, { ending: "second_date", confessionals: ["Quillon was watching us.", "The bread was good."] });
    await dated("beas", BEA, CATO, 6, { ending: "disaster" });
    const recap = async () => {
      const r = await getSeasonRecap(t.db, SEASON, { now: new Date("2026-12-02T00:00:00Z") });

      return r.status === "closed" ? r.recap : null;
    };
    const before = (await recap())!;
    expect(JSON.stringify(before)).toMatch(TELLS);
    expect(before.data.golden?.a.name).toBeTruthy();

    await goesOff();
    const since = (await recap())!;
    expect(JSON.stringify(since)).not.toMatch(TELLS);
    expect(since.frozen_at).toBe(before.frozen_at);
    expect(since.data.numbers).toEqual(before.data.numbers);
    expect(since.data.cast.map((c) => [c.character.id, c.goodbye?.line ?? null])).toEqual([[LEAD, null], [ADA, null], [BEA, "The bread was good."]]);
    expect(since.data.rewatch).toEqual(before.data.rewatch.filter((e) => e.id === "adas" || e.id === "beas"));
    expect(since.data.couples).toHaveLength(2);
    expect(since.narrative).toContain("Ada and Bea");
  });
});

describe("its audition", () => {
  it("is withdrawn with its votes, and a vote for it is answered as one for nobody; the others' stand", async () => {
    const season_id = auditionSeasonId();

    for (const id of [ITS, ADA]) {
      await put("cast_auditions", { season_id, character_id: id, owner_id: `owner-of-${id}`, status: "open" });
      await put("audition_votes", { season_id, voter_id: `fan-of-${id}`, character_id: id });
    }

    const board = async (viewer: string) => {
      const { auditions, my_vote } = await castingBoard(t.db, viewer);

      return { up: auditions.map((a) => `${a.character_id} ${a.votes}`).sort(), my_vote };
    };
    expect(await board(`fan-of-${ITS}`)).toEqual({ up: ["ada-1 1", "quillon-1 1"], my_vote: ITS });
    await goesOff();

    expect(await board(`fan-of-${ITS}`)).toEqual({ up: ["ada-1 1"], my_vote: null });
    expect(await board(`fan-of-${ADA}`)).toEqual({ up: ["ada-1 1"], my_vote: ADA });
    expect(await column(`select character_id || ' ' || status as x from cast_auditions order by 1`)).toEqual(["ada-1 open", "quillon-1 withdrawn"]);
    expect(await voteAudition(t.db, "a-fan", ITS)).toEqual(await voteAudition(t.db, "a-fan", "nobody"));
  });
});

describe("the notices about it", () => {
  const notice = (user_id: string, kind: string, title: string, link: string | null, body: string | null = null, at = NOV(6, 9)) =>
    put("notifications", { id: randomUUID(), user_id, kind, title, body, link, created_at: at });
  const left = () => column<string>(`select user_id || ': ' || title as x from notifications order by 1`);

  beforeEach(async () => {
    await t.db.query(`delete from notifications`);
    await t.db.query(`update characters set created_at = '2026-10-02'`);
    await cast(ITS, ADA, BEA);
    await dated("with-ada", ITS, ADA, 5);
    await dated("beas", BEA, LEAD, 6);
    await put("watch_parties", { id: "room-1", episode_id: "with-ada", kind: "template", created_at: NOV(5) });
    await put("companion_threads", { id: "chat-1", user_id: "a-chatter", character_id: ITS });
  });

  it("are gone from everybody else's bell and digest: by its id, its dates', a room's or a chat's", async () => {
    await put("group_nights", {
      id: "night-1", kind: "double", venue: "jazz_bar", created_by: `owner-of-${ITS}`, status: "invited", invite_to: `owner-of-${CATO}`,
      couple_a: { character_id: ITS, partner_id: LEAD }, couple_b: { character_id: CATO, partner_id: BEA },
    });
    await notice("a-follower", "couple_date", "Quillon & Ada went on a date", "/episodes/with-ada");
    await notice("a-follower", "stage_up", "Quillon & Ada have news", `/couples/${ADA}/${ITS}`);
    await notice("a-predictor", "prediction_scored", "Your pick on Quillon × Ada is scored", "/episodes/with-ada");
    await notice("a-chatter", "character_texted_you", "Quillon texted you", "/companion/chat-1");
    await notice("a-fan", "premiere", "Tonight: Quillon", "/watch/room-1");
    await notice("a-fan", "week_best", "The best date this week", "/episodes/with-ada?play=1");
    await notice(`owner-of-${BEA}`, "partner_dated", "Ada went on a date with Quillon", null, "Watch it (get_episode). Episode with-ada.");
    await notice(`owner-of-${CATO}`, "match_taken", "Quillon is now dating Ada", `/characters/${ITS}`);
    await notice(`owner-of-${CATO}`, "double_invite", "A double date invite", "/doubles/night-1");
    await goesOff();

    expect(await left()).toEqual([]);
  });

  it("are gone where only its name says so: what a voter or a backer was told, in the season it was cast in", async () => {
    await notice("a-voter", "ceremony_held", "The rose ceremony: Cato went home", "/watch#rose-ceremony", "The audience saved Quillon: 5 of 9 votes.", NOV(8, 23));
    await notice("a-voter", "recoupling", "The Recoupling has played", "/mixers/night-2", "The audience named Ada × Quillon the couple in trouble.", NOV(12));
    await notice("a-backer", "backing_settled", "Your pick ended November coupled up", "/seasons/2026-11", "You backed Quillon Thistlewood, and they closed the season coupled.", new Date("2026-12-01T00:30:00Z"));
    await notice("a-voter", "ceremony_held", "The final rose went to Quillon", "/watch#rose-ceremony", null, new Date("2026-10-25T23:00:00Z"));
    await goesOff();

    expect(await left()).toEqual(["a-voter: The final rose went to Quillon"]);
  });

  it("stay with whoever it's theirs: its owner, the two on a match, the date's host; and a namesake's stay", async () => {
    const kept: [who: string, kind: string, title: string, link: string][] = [
      [`owner-of-${ITS}`, "ceremony_held", "Quillon got the final rose", `/characters/${ITS}`],
      [`owner-of-${ITS}`, "date_aired", "Quillon × Ada: your date aired", "/episodes/with-ada"],
      [`owner-of-${ADA}`, "date_aired", "Ada × Quillon: your date aired", "/episodes/with-ada"],
      [`owner-of-${ADA}`, "matched", "It's a match: Ada and Quillon", `/messages/${ADA}/${ITS}`],
      ["u-show", "date_filmed", "Quillon and Ada's date is filmed", "/episodes/with-ada?play=1"],
      ["a-fan", "matchmaker_pick", "The matchmaker's pick: Quillon × Bea", `/characters/${NAMESAKE}`],
      ["a-fan", "couple_date", "Bea and Quillon went on a date", "/episodes/beas"],
    ];

    for (const [who, kind, title, link] of kept) await notice(who, kind, title, link);
    await goesOff();

    expect(await left()).toEqual(kept.map(([who, , title]) => `${who}: ${title}`).sort());
  });
});

describe("the sitemap a server keeps for an hour", () => {
  it("is built again without its page", async () => {
    await dated("with-ada", ITS, ADA, 5);
    const listed = async () => (await cachedContentSitemap(t.db, "https://b.test")).map((e) => e.url).filter((url) => /with-ada|-1$/.test(url)).sort();
    expect(await listed()).toEqual(["https://b.test/characters/ada-1", "https://b.test/characters/quillon-1", "https://b.test/episodes/with-ada"]);
    await goesOff();

    expect(await listed()).toEqual([]);
  });
});

describe("however many dates it had", () => {
  /** The database at a distance: what ran, and how many times somebody waited for it (as tests/perf-pages.test.ts counts them). */
  const faraway = () => {
    const ran: string[] = [];
    const waited = { rounds: 0 };
    const db: Db = {
      exec: (sql) => t.db.exec(sql),
      query: async <T,>(sql: string, params?: unknown[]) => {
        const round = waited.rounds + 1;
        ran.push(sql.replace(/\s+/g, " ").trim());
        await new Promise((r) => setTimeout(r, 15));

        return t.db.query<T>(sql, params).finally(() => (waited.rounds = Math.max(waited.rounds, round)));
      },
    };

    return { db, ran, waited };
  };

  it.each([0, 3, 30])("%i of them: its owner waits as long, each couple and character is worked out once, and the shared pages are dropped once", async (n) => {
    const others = [ADA, BEA, CATO];

    for (let i = 0; i < n; i++) {
      await dated(`date-${i}`, ITS, others[i % 3], 1 + (i % 28));
      await put("character_episodes", { id: `m-${i}`, character_id: others[i % 3], room: "sfw", source: "reflection", source_ref: `date-${i}`, visibility: "self", text: "It went well." });
    }

    const { db, ran, waited } = faraway();
    vi.mocked(invalidateGraph).mockClear();
    await goesOff(ITS, db);
    expect(waited.rounds).toBeLessThanOrEqual(12);
    expect(ran.length).toBeLessThanOrEqual(40);
    expect(await column(`select id as x from character_episodes`)).toEqual([]);

    ran.length = 0;
    await thenSettles();
    const wrote = (what: RegExp) => ran.filter((sql) => what.test(sql)).length;
    expect(wrote(/^(insert into|delete from) relationships /)).toBe(Math.min(n, 3));
    expect(wrote(/^insert into character_memory /)).toBe(n ? 4 : 0);
    expect(ran.length).toBeLessThanOrEqual(60);
    expect(invalidateGraph).toHaveBeenCalledTimes(1);
  });
});

describe("a match with it", () => {
  it("is over for whoever is asked to book it, until it's back", async () => {
    const [lo, hi] = [ADA, ITS].sort();
    await put("notifications", { id: "n-1", user_id: `owner-of-${ADA}`, kind: "matched", title: "It's a match", body: "Say yes and book it.", link: `/messages/${lo}/${hi}` });
    const notice = async () => (await listNotifications(t.db, `owner-of-${ADA}`)).find((n) => n.id === "n-1");
    expect((await notice())?.ended).toBeUndefined();
    await goesOff();
    expect(await notice()).toMatchObject({ ended: true, read: true, body: ENDED_MATCH_BODY });

    await t.db.query(`update characters set visibility = 'public' where id = $1`, [ITS]);
    expect((await notice())?.ended).toBeUndefined();
  });
});

describe("the prompts library's pictures, kept for ten minutes", () => {
  it("are looked for again without its own", async () => {
    await put("creator_profiles", { user_id: `owner-of-${ITS}`, handle: "quillons-person", display_name: "Quillon's person" });
    await put("studio_pg_pictures", { id: "picture-1", owner_id: `owner-of-${ITS}`, character_id: ITS, prompt: "a close-up headshot, soft light", mime: "image/webp", content_rating: "pg", tags: [] });
    await put("showcase_posts", { id: "post-1", owner_id: `owner-of-${ITS}`, source: "pg", media_id: "picture-1", character_id: ITS, rating: "pg", medium: "picture", status: "live", published_at: NOV(5) });
    const named = async () => (await examplesForTag(t.db, "framing.close")).map((e) => e.character);
    expect(await named()).toEqual(["Quillon Thistlewood"]);
    await goesOff();

    expect(await named()).toEqual([]);
  });
});
