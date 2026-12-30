// The show extras (Dave, 2026-12-08): the rose ceremony on film within its Sunday's dollar, the week's episode, and the
// Suitors Tell All.
import sharp from "sharp";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as fileGet } from "@/app/api/ceremony-film/[id]/[file]/route";
import { POST as tellAllPost } from "@/app/api/tell-all/route";
import EpisodePlayer from "@/app/shows/botchelor/[slug]/week/[n]/EpisodePlayer";
import TellAll from "@/app/shows/botchelor/[slug]/tell-all/TellAll";
import { HIVE_MODERATION, HIVE_VLM, setCheckFetchForTests } from "@/lib/adult/check";
import { setReplicateFetchForTests, setReplicatePausesForTests } from "@/lib/adult/replicate";
import { saveAdultSettings } from "@/lib/adult/settings";
import { setDeepgramFetchForTests } from "@/lib/companion-live";
import { runCeremony } from "@/lib/ceremony";
import { ceremonyFilmOn, ceremonyShotList, filmCeremonyDue } from "@/lib/ceremony-film";
import { ceremonyFilm } from "@/lib/ceremony-film-read";
import { wavOf } from "@/lib/date-film-wav";
import { CEREMONY_USD, ceremonyFilmUsd, filmSpent, holdFilmBudget } from "@/lib/date-film";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { setObjectStoreForTests } from "@/lib/object-store";
import { setSeasonCastForTests } from "@/lib/season-cast";
import { episodeWeeks, seasonEpisode } from "@/lib/season-episode";
import { seasonFormat, thisWeekOn } from "@/lib/season-format";
import { setSeasonFormatForTests } from "@/lib/season-format-store";
import { heldNights } from "@/lib/season-nights";
import { hasTellAll, runDueTellAll, tellAllBoard, tellAllClosesAt, voteTellAll } from "@/lib/tell-all";
import { BASE_URL, jsonRequest, startTestDb, TEST_SESSION_SECRET } from "./helpers";

vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => ({ refresh() {}, push() {}, replace() {}, back() {}, prefetch() {} }),
}));

const BOTCHELOR = seasonFormat("botchelor");
const SEASON = "2026-12-01";
const LEAD = HOUSE_CHARACTERS[0].id;
const SITE = "https://botchelor.test";
const WORKER = "https://images.worker.test";
const DEC = (day: number, hour = 12, min = 0) => new Date(Date.UTC(2026, 11, day, hour, min));

let t: Awaited<ReturnType<typeof startTestDb>>;
let PICTURE: Buffer;
beforeAll(async () => {
  t = await startTestDb();
  PICTURE = await sharp({ create: { width: 64, height: 80, channels: 3, background: { r: 90, g: 60, b: 140 } } }).png().toBuffer();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  setSeasonFormatForTests("botchelor");
});
afterEach(() => {
  vi.useRealTimers();
  setSeasonCastForTests(null);
  setSeasonFormatForTests(null);
  setCheckFetchForTests(null);
  setReplicateFetchForTests(null);
  setReplicatePausesForTests(true);
  setDeepgramFetchForTests(null);
  setObjectStoreForTests(undefined);
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

async function house(n: number) {
  await t.db.query(`insert into season_casts (season_id, character_id, slot, source) values ($1, $2, 0, 'lead')`, [SEASON, LEAD]);
  for (let i = 1; i <= n; i++) {
    await t.db.query(
      `insert into characters (id, owner_id, is_house, name, age, bio, traits, want, dealbreaker, visibility, open_to_dates, created_via)
       values ($1, $2, false, $3, 30, 'A suitor with a story.', '["bold","warm","odd"]'::jsonb, 'love', 'rudeness', 'public', true, 'web')`,
      [`suitor-${i}`, `owner-${i}`, ["Ansel", "Bea", "Cato", "Dex", "Elin"][i - 1]],
    );
    await t.db.query(`insert into season_casts (season_id, character_id, slot, source) values ($1, $2, $3, 'suitor')`, [SEASON, `suitor-${i}`, i]);
  }
}
async function dated(id: string, suitor: string, day: number, ending: string) {
  await t.db.query(
    `insert into episodes (id, creator_id, character_a, character_b, setting, goals, scenes, twist, finale, ending, seed, status, visibility, revealed_at, transcript, sides, setup)
     values ($1, 'u-show', $2, $3, $6, '[]'::jsonb, '[]'::jsonb, 'a twist', 'a finale', $4, 1, 'ready', 'public', $5, '[]'::jsonb, '[{"wants_another":true},{"wants_another":true}]'::jsonb, '{"venue":"jazz_bar"}'::jsonb)`,
    [id, LEAD, suitor, ending, DEC(day).toISOString(), `A table for ${id}`],
  );
}
/** Week 1 held: Ansel's second date is safe, Dex's disaster and one of the rest go home. */
async function weekOne() {
  await house(5);
  await dated("d1", "suitor-1", 2, "second_date");
  await dated("d4", "suitor-4", 4, "disaster");
  await runCeremony(t.db, BOTCHELOR, "2026-12-06", DEC(6, 23, 20));
  return (await heldNights(t.db, SEASON))[0];
}
async function finale() {
  await house(3);
  await dated("d1", "suitor-1", 2, "second_date");
  await dated("d2", "suitor-2", 3, "friends");
  await runCeremony(t.db, BOTCHELOR, "2026-12-06", DEC(6, 23, 20));
  await runCeremony(t.db, BOTCHELOR, "2026-12-27", DEC(27, 23, 20));
}

/** Every provider the ceremony's film uses, faked; what was drawn and filmed. */
async function studio() {
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
  vi.stubEnv("DEEPGRAM_API_KEY", "placeholder-deepgram");
  vi.stubEnv("WORKERS_AI_URL", WORKER);
  vi.stubEnv("WORKERS_AI_KEY", "a-test-gate-key-0123456789");
  vi.stubEnv("SITE_URL", SITE);
  setObjectStoreForTests(null);
  setReplicatePausesForTests(false);
  await saveAdultSettings(t.db, { hive_key: "placeholder-hive", replicate_key: "placeholder-replicate", fal_key: "placeholder-fal", venice_key: "placeholder-venice", moderation: { pg_via: "hive" } });
  // Everyone has a face to draw from.
  await t.db.query(`insert into character_assets (id, character_id, kind, source_type, source_model, url, review_status, content_rating) select 'p-' || id, id, 'portrait', 'generated', 'm', '/api/assets/p-' || id, 'approved', 'pg' from characters where id like 'suitor-%'`);
  const seen = { draws: [] as string[], takes: 0 };
  setCheckFetchForTests(async (u: RequestInfo | URL) =>
    String(u) === HIVE_MODERATION
      ? Response.json({ output: [{ classes: [{ class: "no_child_present", value: 0.99 }, { class: "yes_child_present", value: 0.01 }, { class: "general_nsfw", value: 0.01 }] }] })
      : String(u) === HIVE_VLM
        ? Response.json({ choices: [{ message: { content: "ADULTS" } }] })
        : new Response("?", { status: 500 }),
  );
  setDeepgramFetchForTests(async () => new Response(new Uint8Array(wavOf(Buffer.alloc(24000 * 2 * 5), 24000)), { headers: { "content-type": "audio/wav" } }));
  setReplicateFetchForTests(async (u: RequestInfo | URL, init?: RequestInit) => {
    if (String(u).endsWith(".mp4")) return new Response(new Uint8Array(Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypisom"), Buffer.alloc(400, 7)])), { headers: { "content-type": "video/mp4" } });
    if (init?.body) seen.takes++;
    return Response.json({ id: `t${seen.takes}`, status: "succeeded", output: `https://replicate.delivery/x/t${seen.takes}.mp4` });
  });
  const fetchImpl = (async (u: RequestInfo | URL, init?: RequestInit) => {
    if (String(u) === `${WORKER}/draw`) {
      seen.draws.push(String((init!.body as FormData).get("prompt")));
      return Response.json({ image: PICTURE.toString("base64"), model: "m", neurons: 172, used: 172, limit: 9000 });
    }
    if (String(u) === `${WORKER}/budget`) return Response.json({ day: "2026-12-06", used: 0, limit: 9000, left: 9000 });
    return new Response(new Uint8Array(PICTURE), { headers: { "content-type": "image/png" } });
  }) as typeof fetch;
  return { seen, fetchImpl };
}

describe("the ceremony on film", () => {
  it("has its own dollar, off with either switch, and the daily cap is untouched", async () => {
    expect(CEREMONY_USD).toBe(1);
    expect(ceremonyFilmUsd({})).toBe(1);
    expect(ceremonyFilmUsd({ CEREMONY_FILM: "0" })).toBe(0);
    expect(ceremonyFilmUsd({ DATE_FILM: "0" })).toBe(0);
    expect(ceremonyFilmUsd({ DATE_FILM_DAY_USD: "0" })).toBe(0);
    expect(ceremonyFilmOn({ CEREMONY_FILM: "0" })).toBe(false);
    for (let i = 0; i < 6; i++) expect(await holdFilmBudget(t.db, 0.16, DEC(6), {}, { dayCap: 1 })).not.toBeNull();
    expect(await holdFilmBudget(t.db, 0.16, DEC(6), {}, { dayCap: 1 })).toBeNull();
    expect(await holdFilmBudget(t.db, 0.16, DEC(6), {})).toBeNull();
    // The month still holds, and what it keeps back for ceremonies comes off the daily dates.
    expect(await holdFilmBudget(t.db, 0.16, DEC(7), {}, { reserve: 7 })).toBeNull();
    expect(await holdFilmBudget(t.db, 0.16, DEC(7), {}, { reserve: 3 })).not.toBeNull();
  });

  it("asks for the goodbyes first, from the held row", async () => {
    const n = await weekOne();
    const list = ceremonyShotList(n.lead, n.reveal);
    const gone = [n.reveal.voted_out!.id, n.reveal.lead_out!.id];
    expect(list.scenes.map((s) => s.slot)).toEqual(["open", ...gone.map((g) => `limo:${g}`), "last_two", "rose"]);
    expect(list.clips.map((c) => c.slot)).toEqual([...gone.map((g) => `limo:${g}`), "rose", "open"]);
  });

  it("films the last ceremony once, on its own Sunday's money even after midnight, and serves it while all are public", async () => {
    const n = await weekOne();
    const { seen, fetchImpl } = await studio();
    const run = await filmCeremonyDue(t.db, { now: DEC(7, 0, 20), baseUrl: SITE, fetchImpl });
    expect(run).toMatchObject({ held_on: "2026-12-06", scenes: 5, clips: 4, failed: 0 });
    expect(seen.takes).toBe(4);
    expect((await filmSpent(t.db, DEC(6))).today).toBeGreaterThan(0.4);
    expect((await filmSpent(t.db, DEC(6))).today).toBeLessThanOrEqual(1);
    expect((await filmSpent(t.db, DEC(7))).today).toBe(0);
    // Again: nothing to do, nothing spent.
    expect(await filmCeremonyDue(t.db, { now: DEC(7, 1, 20), baseUrl: SITE, fetchImpl })).toMatchObject({ scenes: 0, clips: 0, spent_usd: 0 });
    expect(seen.takes).toBe(4);
    // Long over: left alone.
    expect(await filmCeremonyDue(t.db, { now: DEC(9), baseUrl: SITE, fetchImpl })).toBeNull();

    const slot = `limo:${n.reveal.lead_out!.id}`;
    const clip = (await ceremonyFilm(t.db, "2026-12-06"))[slot].clip!;
    const id = clip.split("/")[3];
    const serve = (file: string, headers = {}) => fileGet(new Request(`${BASE_URL}${clip}`, { headers }), { params: Promise.resolve({ id, file }) });
    expect((await serve("clip.mp4")).headers.get("content-type")).toBe("video/mp4");
    expect((await serve("clip.mp4", { range: "bytes=0-9" })).status).toBe(206);
    expect((await serve("scene.webp")).status).toBe(404);
    await t.db.query(`update characters set visibility = 'private' where id = $1`, [n.reveal.lead_out!.id]);
    expect((await serve("clip.mp4")).status).toBe(404);
    expect((await ceremonyFilm(t.db, "2026-12-06"))[slot]).toBeUndefined();
  });

  it("stops at the ceiling: the pictures still come, the clips that don't fit aren't made", async () => {
    await weekOne();
    const { seen, fetchImpl } = await studio();
    vi.stubEnv("CEREMONY_FILM_USD", "0.2");
    expect(await filmCeremonyDue(t.db, { now: DEC(6, 23, 30), baseUrl: SITE, fetchImpl })).toMatchObject({ scenes: 5, clips: 1 });
    expect(seen.takes).toBe(1);
  });
});

describe("the week's episode", () => {
  it("plays the week's dates and then the ceremony, with nothing of the result before play", async () => {
    const n = await weekOne();
    await dated("late", "suitor-1", 8, "friends");
    expect(await episodeWeeks(t.db, SEASON)).toEqual([{ week: 1, finale: false }]);
    expect(await seasonEpisode(t.db, SEASON, 2)).toBeNull();
    const ep = (await seasonEpisode(t.db, SEASON, 1))!;
    const said = ep.beats.map((b) => b.lines.join(" ")).join("\n");
    expect(ep.beats[0].href).toBe("/episodes/d1?play=1");
    expect(said).toContain("A table for d4");
    expect(said).not.toContain("A table for late");
    expect(ep.beats.some((b) => b.kicker.startsWith("In the limo"))).toBe(true);
    const html = renderToStaticMarkup(createElement(EpisodePlayer, { beats: ep.beats, faces: [ep.lead], after: { href: "/x", label: "x" } }));
    expect(html).toContain("Play the episode");
    expect(html).not.toContain(n.reveal.lead_out!.name);
    // A date taken down leaves it.
    await t.db.query(`update episodes set visibility = 'private' where id = 'd4'`);
    expect(JSON.stringify(await seasonEpisode(t.db, SEASON, 1))).not.toContain("A table for d4");
  });
});

describe("the Suitors Tell All", () => {
  it("opens after the finale, takes a changeable vote a seat, then airs on the winner and stays", async () => {
    await house(3);
    expect(await runDueTellAll(t.db, DEC(7))).toBeNull();
    await t.reset();
    await finale();
    expect(await runDueTellAll(t.db, DEC(28, 0, 20))).toEqual({ opened: SEASON });
    expect(tellAllClosesAt("2026-12-27").toISOString()).toBe("2026-12-30T00:00:00.000Z");
    const open = (await tellAllBoard(t.db, SEASON, "fan"))!;
    expect(open).toMatchObject({ state: "open", couple: null });
    expect(open.seats.map((s) => s.face.id)).toEqual([LEAD, "suitor-2", "suitor-3"]);

    const vote = (pick: string, user = "fan") => voteTellAll(t.db, user, { season: SEASON, seat: "suitor-3", pick }, DEC(28));
    expect(await vote("saw_coming")).toEqual({ ok: true });
    expect(await vote("take_back")).toEqual({ ok: true });
    expect(await vote("nonsense")).toMatchObject({ ok: false, status: 400 });
    expect((await tellAllBoard(t.db, SEASON, "fan"))!.seats[2].my_pick).toBe("take_back");
    expect((await t.db.query(`select count(*)::int as n from tell_all_votes`)).rows[0]).toEqual({ n: 1 });

    expect(await runDueTellAll(t.db, DEC(29, 23))).toBeNull();
    // Airs even if the first pass after the vote is in the next season.
    expect(await runDueTellAll(t.db, new Date("2027-01-01T00:20:00Z"))).toEqual({ aired: SEASON, by: "template" });
    expect(await runDueTellAll(t.db, new Date("2027-01-01T01:20:00Z"))).toBeNull();
    const aired = (await tellAllBoard(t.db, SEASON, null))!;
    expect(aired.state).toBe("aired");
    expect(aired.seats[2].answer!.question.id).toBe("take_back");
    expect(aired.seats.every((s) => s.answer!.text.length > 10)).toBe(true);
    expect(aired.couple!.faces.map((f) => f.id)).toEqual([LEAD, "suitor-1"]);
    expect(await vote("saw_coming")).toMatchObject({ ok: false, status: 404 });
    // Who is on the couch is the ending: nothing before the button.
    const html = renderToStaticMarkup(createElement(TellAll, { board: aired }));
    for (const name of ["Ansel", "Bea", "Cato"]) expect(html).not.toContain(name);
    // Gone private: off the couch.
    await t.db.query(`update characters set visibility = 'private' where id = 'suitor-3'`);
    expect((await tellAllBoard(t.db, SEASON, null))!.seats.map((s) => s.face.id)).toEqual([LEAD, "suitor-2"]);
    vi.stubEnv("TELL_ALL", "0");
    expect(await hasTellAll(t.db, SEASON)).toBe(false);
  });

  it("uses the model's lines that pass the checks, and the template for the ones that don't", async () => {
    await finale();
    await runDueTellAll(t.db, DEC(28));
    const complete = vi.fn(async () => JSON.stringify({ answers: [{ seat: "suitor-2", text: "I packed for a month and I got one. That stings." }, { seat: "suitor-3", text: "no" }] }));
    expect(await runDueTellAll(t.db, DEC(30), { model: { complete } as never })).toEqual({ aired: SEASON, by: "model" });
    expect(complete).toHaveBeenCalledTimes(1);
    const seats = (await tellAllBoard(t.db, SEASON, null))!.seats;
    expect(seats[1].answer!.text).toBe("I packed for a month and I got one. That stings.");
    expect(seats[2].answer!.text).not.toBe("no");
  });

  it("asks two rivals about each other, and the other answers back", async () => {
    await finale();
    await t.db.query(`insert into story_beats (day, season_id, kind, status, who, logline) values ('2026-12-05', $1, 'feud', 'played', '["suitor-2","suitor-3"]'::jsonb, 'Bea and Cato fell out over the last seat.')`, [SEASON]);
    await runDueTellAll(t.db, DEC(28));
    for (const seat of ["suitor-2", "suitor-3"]) await voteTellAll(t.db, "fan", { season: SEASON, seat, pick: "rivalry" }, DEC(28));
    await runDueTellAll(t.db, DEC(30));
    expect((await tellAllBoard(t.db, SEASON, null))!.seats[1].answer).toMatchObject({ question: { other_name: "Cato" }, comeback: { name: "Cato" } });
  });

  it("votes over the API, and 404s with none open", async () => {
    const post = () => tellAllPost(jsonRequest("/api/tell-all", { season: SEASON, seat: "suitor-2", pick: "take_back" }));
    expect((await post()).status).toBe(404);
    expect((await tellAllPost(jsonRequest("/api/tell-all", { season: "x" }))).status).toBe(422);
    await finale();
    await runDueTellAll(t.db, DEC(28));
    vi.useFakeTimers({ now: DEC(28), toFake: ["Date"] });
    expect((await post()).status).toBe(201);
  });

  it("is what the last days are about, instead of the final two", () => {
    expect(thisWeekOn(BOTCHELOR, DEC(28)).label).toBe("The Suitors Tell All");
    expect(thisWeekOn(BOTCHELOR, DEC(27)).label).not.toBe("The Suitors Tell All");
  });
});
