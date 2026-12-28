// The files of a character off the show (lib/brought.ts): its pictures, clips, show shots, intro and moving face open for
// its owner alone, and for whoever its owner's own things send to fetch one, by a signed address (lib/kept-files.ts).
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/** What After Dark's checker was asked to look at. */
const looked = vi.hoisted((): string[] => []);

vi.mock("@/lib/adult/moderation", async (original) => ({
  ...(await original<typeof import("@/lib/adult/moderation")>()),
  checkMedia: async (_db: unknown, media: unknown) => {
    if (typeof media === "string") looked.push(media);

    return { ok: true };
  },
}));

import { GET as assetGet } from "@/app/api/assets/[id]/route";
import { GET as teaserGet } from "@/app/api/assets/[id]/teaser/route";
import { GET as videoGet } from "@/app/api/assets/[id]/video/route";
import { GET as introGet } from "@/app/api/cast-intro/[id]/[file]/route";
import { GET as episodeGet } from "@/app/api/episodes/[id]/route";
import { GET as snapshotGet } from "@/app/api/episodes/[id]/snapshot/route";
import { GET as kitGet } from "@/app/api/face-kit/[id]/route";
import { GET as clipGet } from "@/app/api/live-face/clip/[id]/route";
import { GET as tileGet } from "@/app/api/locked-picture/[id]/route";
import { GET as cardGet } from "@/app/api/og/episode/[id]/route";
import { GET as reportGet } from "@/app/api/og/report-card/[id]/route";
import { GET as shotGet } from "@/app/api/shots/[id]/route";
import boxScoreCard from "@/app/episodes/[id]/opengraph-image";
import { baseAgeWaiting } from "@/lib/adult/base-age";
import { ensureBaseline } from "@/lib/adult/media";
import { setReplicateFetchForTests, setReplicatePausesForTests } from "@/lib/adult/replicate";
import { saveAdultSettings } from "@/lib/adult/settings";
import { setSwitchCheckModelForTests, switchAgeCheck } from "@/lib/adult/switch-check";
import { loadCharacter } from "@/lib/character";
import { setDbForTests } from "@/lib/db";
import { makeFaceKit } from "@/lib/face-kit";
import { getEpisodeView, listMyEpisodeCards } from "@/lib/game";
import { handedOut } from "@/lib/kept-files";
import { dittoSource } from "@/lib/live-face/ditto-clips";
import { setObjectStoreForTests } from "@/lib/object-store";
import { DATE_VARIABLES } from "@/lib/rules";
import { characterDatePhotos, episodeDatePhotos } from "@/lib/studio/date-photos";
import { getRoomState } from "@/lib/watch";
import { BASE_URL, newUserCookie, signedInCookie, startTestDb, TEST_SESSION_SECRET } from "./helpers";

const [OWNER, OTHER] = [randomUUID(), randomUUID()];

/** Off the show; private but made here; on the show. */
const [ITS, HERS, ADA] = ["its-1", "hers-1", "ada-1"];
const HOUR = 60 * 60 * 1000;

let t: Awaited<ReturnType<typeof startTestDb>>;
let PNG: Buffer;

const put = (table: string, row: Record<string, unknown>) =>
  t.db.query(`insert into ${table} (${Object.keys(row).join(", ")}) values (${Object.keys(row).map((_, i) => `$${i + 1}`).join(", ")})`, Object.values(row));

const dataUrl = (mime: string, bytes: Buffer) => `data:${mime};base64,${bytes.toString("base64")}`;

/** One of every file a character has here, each named after it. */
async function files(character_id: string, name: string) {
  const asset = { character_id, source_type: "generated", source_model: "test-1", review_status: "approved", content_rating: "pg" };
  const file = { character_id, status: "ready", mime: "video/mp4", data: PNG };

  await put("character_assets", { ...asset, id: `${name}-face`, kind: "portrait", url: dataUrl("image/png", PNG) });
  await put("character_assets", { ...asset, id: `${name}-clip`, kind: "clip", url: dataUrl("video/mp4", PNG) });
  await put("show_shots", { ...file, id: `${name}-shot`, portrait_key: `${name}-face`, style: "realistic", shot: "glam", mime: "image/webp", same_checked: true });
  await put("character_intros", { ...file, id: `${name}-intro`, line: "Hello there.", voice: "a", renderer: "b", audio_data: PNG });
  await put("face_kits", { ...file, id: `${name}-kit`, source_id: `${name}-face`, part: "portrait", mime: "image/webp" });
  await put("live_face_clips", { ...file, id: `${name}-idle`, source_id: `${name}-face`, kind: "idle" });
}

const FILES = [
  "/api/assets/its-face",
  "/api/assets/its-face.webp?w=96",
  "/api/assets/its-clip/video",
  "/api/shots/its-shot.webp",
  "/api/cast-intro/its-intro/intro-1.mp4",
  "/api/cast-intro/its-intro/audio.wav",
  "/api/face-kit/its-kit",
  "/api/live-face/clip/its-idle",
];

type Get = (req: Request, ctx: { params: Promise<{ id: string; file: string }> }) => Promise<Response>;

const ROUTES: [RegExp, Get][] = [
  [/^\/api\/assets\/([^/]+)$/, assetGet],
  [/^\/api\/assets\/([^/]+)\/teaser$/, teaserGet],
  [/^\/api\/assets\/([^/]+)\/video$/, videoGet],
  [/^\/api\/shots\/([^/]+)$/, shotGet],
  [/^\/api\/cast-intro\/([^/]+)\/([^/]+)$/, introGet],
  [/^\/api\/face-kit\/([^/]+)$/, kitGet],
  [/^\/api\/live-face\/clip\/([^/]+)$/, clipGet],
  [/^\/api\/episodes\/([^/]+)$/, episodeGet],
  [/^\/api\/episodes\/([^/]+)\/snapshot$/, snapshotGet],
  [/^\/api\/locked-picture\/([^/]+)$/, tileGet],
  [/^\/api\/og\/episode\/([^/]+)$/, cardGet],
  [/^\/api\/og\/report-card\/([^/]+)$/, reportGet],
  [/^\/episodes\/([^/]+)\/opengraph-image$/, (_req, ctx) => boxScoreCard(ctx)],
];

async function open(address: string, cookie?: string, headers: Record<string, string> = {}): Promise<Response> {
  const url = new URL(address, BASE_URL);

  for (const [path, get] of ROUTES) {
    const [found, id, file] = path.exec(url.pathname) ?? [];

    if (found) return get(new Request(url, { headers: cookie ? { ...headers, cookie } : headers }), { params: Promise.resolve({ id, file }) });
  }

  throw new Error(`nothing serves ${address}`);
}

const whole = async (res: Response) => ({ status: res.status, headers: Object.fromEntries(res.headers), body: await res.text() });
const seen = (res: Response) => ({ status: res.status, cache: res.headers.get("cache-control") });

const onTheShow = () => t.db.query(`update characters set visibility = 'public' where id = $1`, [ITS]);

beforeAll(async () => {
  t = await startTestDb();
  PNG = await sharp({ create: { width: 512, height: 512, channels: 3, background: "#c36" } }).png().toBuffer();
});

afterAll(async () => {
  await t.close();
});

beforeEach(async () => {
  await t.reset();
  looked.length = 0;
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
  vi.stubEnv("ADULT_MODE", "1");

  for (const [id, owner, name, visibility, brought] of [[ITS, OWNER, "Quillon Thistlewood", "private", new Date()], [HERS, OWNER, "Hera Finch", "private", null], [ADA, OTHER, "Ada Lumen", "public", null]] as const) {
    await put("characters", { id, owner_id: owner, is_house: false, name, age: 41, bio: "Runs a night bakery.", traits: '["bold","warm","odd"]', want: "love", dealbreaker: "rudeness", visibility, open_to_dates: false, created_via: "web", brought_at: brought });
  }

  await files(ITS, "its");
});

afterEach(() => {
  setObjectStoreForTests(undefined);
  setReplicateFetchForTests(null);
  setReplicatePausesForTests(true);
  setSwitchCheckModelForTests(null);
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("a file of a character off the show", () => {
  it.each(FILES)("%s: its owner's alone, and everybody's again once it's back on", async (file) => {
    const never = await whole(await open(file.replace("its-", "never-")));

    expect(never.status).toBe(404);

    for (const who of [undefined, newUserCookie(), signedInCookie(OTHER)]) expect(await whole(await open(file, who))).toEqual(never);

    expect(seen(await open(file, signedInCookie(OWNER)))).toEqual({ status: 200, cache: expect.stringMatching(/^private/) });
    await onTheShow();
    expect(seen(await open(file))).toEqual({ status: 200, cache: expect.stringMatching(/^public/) });
  });

  it.each(FILES)("%s of an ordinary private character is everybody's, as before", async (file) => {
    await files(HERS, "hers");

    expect(seen(await open(file.replace("its-", "hers-")))).toEqual({ status: 200, cache: expect.stringMatching(/^public/) });
  });

  it("a part of a clip is kept the same way", async () => {
    const part = { range: "bytes=0-9" };

    for (const clip of ["/api/assets/its-clip/video", "/api/cast-intro/its-intro/intro-1.mp4"]) {
      expect(seen(await open(clip, signedInCookie(OTHER), part))).toEqual({ status: 404, cache: "no-store" });
      expect(seen(await open(clip, signedInCookie(OWNER), part))).toEqual({ status: 206, cache: expect.stringMatching(/^private/) });
    }
  });

  it("the blurred copy too, which anybody signed in gets of another's", async () => {
    expect((await open("/api/assets/its-face/teaser", signedInCookie(OTHER))).status).toBe(404);
    expect((await open("/api/assets/its-face/teaser", signedInCookie(OWNER))).status).toBe(200);
    await onTheShow();
    expect((await open("/api/assets/its-face/teaser", signedInCookie(OTHER))).status).toBe(200);
  });

  it("an intro on the CDN: no link there for anybody else, and nothing kept for them of its owner's", async () => {
    for (const [name, value] of Object.entries({ ZONE: "zone", KEY: "not-real", REGION: "ny", CDN_HOST: "https://media.example", TOKEN_KEY: "not-real" })) vi.stubEnv(`MEDIA_BUNNY_${name}`, value);
    await t.db.query(`update character_intros set object_key = 'intros/its-intro.mp4', data = null`);
    const intro = "/api/cast-intro/its-intro/intro-1.mp4";

    expect(seen(await open(intro, signedInCookie(OTHER)))).toEqual({ status: 404, cache: "no-store" });
    expect(seen(await open(intro, signedInCookie(OWNER)))).toEqual({ status: 302, cache: expect.stringMatching(/^private/) });
    await onTheShow();
    expect(seen(await open(intro))).toEqual({ status: 302, cache: expect.stringMatching(/^public/) });
  });

  it("is refused before its bytes are read, and a picture is still one read", async () => {
    const stored = vi.fn(async () => PNG);
    setObjectStoreForTests({ put: async () => {}, get: stored, remove: async () => {}, presign: async (key) => ({ url: `https://media.example/${key}`, maxAge: 60 }) });
    await t.db.query(`update character_intros set object_key = 'companion/intro.mp4', audio_key = 'companion/intro.wav'`);

    for (const table of ["show_shots", "face_kits", "live_face_clips"]) await t.db.query(`update ${table} set object_key = 'companion/' || id`);

    for (const file of FILES) expect((await open(file, signedInCookie(OTHER))).status, file).toBe(404);

    expect(stored).not.toHaveBeenCalled();

    const small = "/api/assets/its-face.webp?w=96";
    expect((await open(small, signedInCookie(OWNER))).status).toBe(200);
    const reads: string[] = [];

    setDbForTests({ query: (sql, params) => (reads.push(sql), t.db.query(sql, params)), exec: (sql) => t.db.exec(sql) });
    try {
      expect((await open(small, signedInCookie(OWNER))).status).toBe(200);
      expect((await open(small, signedInCookie(OTHER))).status).toBe(404);
    } finally {
      setDbForTests(t.db);
    }
    expect(reads).toHaveLength(2);
  });
});

describe("an address handed out to fetch one with", () => {
  it.each(FILES)("%s: opens that file for whoever holds it, and is never kept for others", async (file) => {
    expect(seen(await open(handedOut(file, true)))).toEqual({ status: 200, cache: expect.stringMatching(/^private/) });
  });

  it("opens no other file, and no longer once its time is up", async () => {
    const given = handedOut("/api/assets/its-face", true);

    for (const other of ["/api/assets/its-clip", "/api/assets/its-face.webp", "/api/face-kit/its-kit"]) expect((await open(given.replace("/api/assets/its-face", other))).status, other).toBe(404);
    expect((await open(`${given}x`)).status).toBe(404);
    expect((await open(handedOut("/api/assets/its-face", true, HOUR, Date.now() - 3 * HOUR))).status).toBe(404);
    expect((await open(given.replace(/until=\d+/, `until=${Date.now() + HOUR}`))).status).toBe(404);
  });

  it("is the same address for an hour, good for another after it: a worker keeps what it fetched by address", async () => {
    const start = Math.floor(Date.now() / HOUR) * HOUR;
    const at = (ms: number) => handedOut("/api/face-kit/its-kit", true, HOUR, start + ms);

    expect(at(HOUR - 1)).toBe(at(0));
    expect(at(HOUR)).not.toBe(at(0));
    expect(Number(new URL(at(0), BASE_URL).searchParams.get("until"))).toBe(start + 2 * HOUR);
  });

  it("is the plain one for everybody else's files", () => {
    expect(handedOut("/api/assets/its-face.webp?w=48", false)).toBe("/api/assets/its-face.webp?w=48");
  });

  it("never opens more than the picture's own rating does", async () => {
    await t.db.query(`update character_assets set content_rating = 'nsfw' where id = 'its-face'`);

    expect((await open(handedOut("/api/assets/its-face", true))).status).toBe(404);
    expect((await open(handedOut("/api/assets/its-face/teaser", true))).status).toBe(404);
  });
});

describe("who its owner's things send for its face", () => {
  const opens = async (address: string) => {
    expect(new URL(address).searchParams.get("sig"), address).toBeTruthy();
    expect((await open(address)).status, address).toBe(200);
  };

  it("After Dark's checks and its first picture there", async () => {
    setSwitchCheckModelForTests({ complete: async () => JSON.stringify({ adult: true, real_person: false, reason: "x" }) });
    await switchAgeCheck(t.db, OWNER, ITS);
    expect(looked).toHaveLength(1);
    await opens(looked[0]);

    await saveAdultSettings(t.db, { enabled: true, hive_key: "placeholder-hive" });
    const edit = vi.fn(async (_prompt: string, _url: string) => ({ bytes: PNG, mime: "image/png", provider: "venice" as const, fell_back: false, model: "m" }));
    await ensureBaseline(t.db, OWNER, (await loadCharacter(t.db, ITS))!, edit);
    expect(edit).toHaveBeenCalledTimes(1);
    await opens(edit.mock.calls[0][1]);
  });

  it("the admin who decides on it", async () => {
    await t.db.query(`update characters set base_age_ok = false where id = any($1)`, [[ITS, ADA]]);
    await files(ADA, "ada");
    const faces = Object.fromEntries((await baseAgeWaiting(t.db)).map((w) => [w.id, w.face]));

    expect(faces[ADA]).toBe("/api/assets/ada-face");
    await opens(new URL(faces[ITS]!, BASE_URL).toString());
  });

  it("the face on a call: what draws its loop, and what makes it talk", async () => {
    vi.stubEnv("REPLICATE_API_TOKEN", "placeholder-replicate");
    vi.stubEnv("LIVE_FACE_PROVIDER", "");
    setReplicatePausesForTests(false);
    await saveAdultSettings(t.db, { enabled: true });
    const asked: string[] = [];
    setReplicateFetchForTests(async (_input, init) => {
      asked.push((JSON.parse(String(init?.body)) as { input: { image: string } }).input.image);

      return Response.json({ id: "loop-1", status: "starting" });
    });
    await opens((await dittoSource(t.db, ITS, BASE_URL))!.url);
    await makeFaceKit(t.db, ITS, BASE_URL, { redo: true });
    expect(asked).toHaveLength(1);
    await opens(asked[0]);
  });
});

describe("where somebody else on its date still sees the date", () => {
  const A_DATE = { creator_id: OTHER, setting: "The jazz bar", goals: "[]", scenes: "[]", twist: "a twist", finale: "a finale", ending: "friends", seed: 1, status: "ready", transcript: "[]", visibility: "unlisted", revealed_at: new Date() };

  beforeEach(async () => {
    await files(ADA, "ada");
    await put("episodes", { ...A_DATE, id: "with-ada", character_a: ITS, character_b: ADA });
    await put("watch_parties", { id: "room-1", episode_id: "with-ada", kind: "template" });
  });

  const ITS_FILE = /its-(face|shot|clip)/;
  const VIEWS: [string, (viewer: string) => Promise<unknown>][] = [
    ["its page", (viewer) => getEpisodeView(t.db, "with-ada", viewer)],
    ["its answer for scripts", async (viewer) => (await open("/api/episodes/with-ada", signedInCookie(viewer))).json()],
    ["the room", (viewer) => getRoomState(t.db, "room-1", viewer)],
  ];

  it.each(VIEWS)("%s has no address of its pictures for them, and the other one's", async (_what, view) => {
    const theirs = JSON.stringify(await view(OTHER));

    expect(theirs).not.toMatch(ITS_FILE);
    expect(theirs).toContain("/api/assets/ada-face");
    expect(theirs).toContain("/api/shots/ada-shot.webp");
    const its = JSON.stringify(await view(OWNER));
    expect(its).toContain("/api/assets/its-face");
    expect(its).toContain("/api/shots/its-shot.webp");
  });

  it("nor their list of dates", async () => {
    const faces = async (viewer: string) => (await listMyEpisodeCards(t.db, viewer)).episodes.map((e) => [e.a.portrait, e.b.portrait]);

    expect(await faces(OTHER)).toEqual([[null, "/api/assets/ada-face"]]);
    expect(await faces(OWNER)).toEqual([["/api/assets/its-face", "/api/assets/ada-face"]]);
  });

  it.each(["/api/og/episode/with-ada", "/api/og/report-card/with-ada", "/episodes/with-ada/opengraph-image"])("%s, which draws them for whoever asks, leaves its face out", async (card) => {
    const box = { start: 50, final: 60, delta: 10, peak: 1 };
    await t.db.query(`update episodes set box_score = $1`, [JSON.stringify(Object.fromEntries(DATE_VARIABLES.map((v) => [v, box])))]);
    await t.db.query(`delete from character_assets where character_id = $1`, [ADA]);
    // A card with a face in it is marked as AI-generated.
    const drawn = async () => ((res) => [res.status, res.headers.get("x-ai-generated")])(await open(card));

    expect(await drawn()).toEqual([200, null]);
    await onTheShow();
    expect(await drawn()).toEqual([200, "true"]);
  });

  it("its owner's own photo of the date and locked tile keep its face", async () => {
    const picture = async (address: string, viewer = OWNER) => Buffer.from(await (await open(address, signedInCookie(viewer))).arrayBuffer()).toString("base64");
    const [photo, tile] = ["/api/episodes/with-ada/snapshot", `/api/locked-picture/${ITS}`];
    const [itsPhoto, itsTile] = [await picture(photo), await picture(tile)];
    const theirs = await picture(photo, OTHER);

    await t.db.query(`delete from character_assets where character_id = $1`, [ITS]);
    expect(await picture(photo)).not.toBe(itsPhoto);
    expect(await picture(photo)).toBe(theirs);
    expect(await picture(tile)).not.toBe(itsTile);
  });

  it("a photo from the date that its owner made is its owner's; one the other's owner made is both of theirs", async () => {
    const photo = { kind: "photo", source_type: "generated", source_model: "test-1", review_status: "approved", content_rating: "pg", url: dataUrl("image/png", PNG) };

    for (const [id, character_id, owner_id] of [["its-photo", ITS, OWNER], ["ada-photo", ADA, OTHER]]) {
      await put("character_assets", { ...photo, id, character_id });
      await put("date_photos", { asset_id: id, episode_id: "with-ada", owner_id, style: "selfie" });
    }
    const shown = async (viewer: string) => [await episodeDatePhotos(t.db, "with-ada", viewer), await characterDatePhotos(t.db, ADA, viewer)].map((photos) => photos.map((p) => p.asset_id).sort());

    expect(await shown(OTHER)).toEqual([["ada-photo"], ["ada-photo"]]);
    expect(await shown(OWNER)).toEqual([["ada-photo", "its-photo"], ["ada-photo", "its-photo"]]);
  });
});
