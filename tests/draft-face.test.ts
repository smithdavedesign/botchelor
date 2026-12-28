import { randomUUID } from "node:crypto";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as getAsset } from "@/app/api/assets/[id]/route";
import { POST as drawFace } from "@/app/api/characters/draft/face/route";
import { POST as createCharacter } from "@/app/api/characters/route";
import Appear from "@/app/create/Appear";
import { faceFor } from "@/app/create/useDraftFace";
import { HIVE_MODERATION, HIVE_VLM, setCheckFetchForTests } from "@/lib/adult/check";
import { saveAdultSettings } from "@/lib/adult/settings";
import { signSession } from "@/lib/auth";
import { portraitSweep, setDefaultPortraitsForTests } from "@/lib/default-portraits";
import { draftFaceOn, DRAFT_FACE_HOURS, sweepDraftFaces } from "@/lib/draft-face";
import { SESSION_COOKIE } from "@/lib/http";
import { setInlineGenerationForTests } from "@/lib/jobs";
import { DRAFT_FACE_ALL_LIMITS, DRAFT_FACE_IP_LIMITS, DRAFT_FACE_LIMITS } from "@/lib/limits";
import { LOOKS_PG_MODEL, setLooksFetchForTests } from "@/lib/looks-draw";
import { flagMinor } from "@/lib/minor-flags";
import { BASE_URL, jsonRequest, startTestDb, TEST_SESSION_SECRET, validCharacter } from "./helpers";

// A face for a character that isn't saved yet (lib/draft-face.ts): drawn free from the draft's picks while its person
// reads about it, adopted by the save, and gone after a day when nobody saved it. The picture Worker and Hive are faked.

let t: Awaited<ReturnType<typeof startTestDb>>;

beforeAll(async () => {
  t = await startTestDb();
});

afterAll(async () => {
  await t.close();
});

const WORKER = "https://images.worker.test";
const JPEG = Buffer.from([255, 216, 255, 224, 1, 2, 3]);
const CLEAN = { output: [{ classes: [{ class: "no_child_present", value: 0.99 }, { class: "yes_child_present", value: 0.01 }, { class: "general_nsfw", value: 0.01 }] }] };
const freePicture = () => Response.json({ image: JPEG.toString("base64"), model: "@cf/black-forest-labs/flux-2-klein-4b", neurons: 104, used: 104, limit: 9000 });

/** What was asked for a picture, in order: the free Worker's prompts, and any paid draw. */
let asked: { to: "worker" | "paid"; prompt: string }[] = [];
let worker: () => Response = freePicture;

beforeEach(async () => {
  await t.reset();
  asked = [];
  worker = freePicture;
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
  vi.stubEnv("WORKERS_AI_URL", WORKER);
  vi.stubEnv("WORKERS_AI_KEY", "a-test-gate-key-0123456789");
  await saveAdultSettings(t.db, { fal_key: "placeholder-fal", hive_key: "placeholder-hive", moderation: { pg_via: "hive" } });
  setLooksFetchForTests(async (input, init) => {
    const url = String(input);

    if (url === `${WORKER}/draw`) {
      asked.push({ to: "worker", prompt: String((init?.body as FormData | undefined)?.get("prompt")) });

      return worker();
    }

    if (url === `https://fal.run/${LOOKS_PG_MODEL}`) {
      asked.push({ to: "paid", prompt: JSON.parse(String(init?.body)).prompt });

      return Response.json({ images: [{ url: "https://cdn.fal.test/face.jpg" }], has_nsfw_concepts: [false] });
    }

    return new Response(JPEG, { headers: { "content-type": "image/jpeg" } });
  });
  setCheckFetchForTests(async (input) =>
    String(input) === HIVE_MODERATION ? Response.json(CLEAN) : String(input) === HIVE_VLM ? Response.json({ choices: [{ message: { content: "ADULTS" } }] }) : new Response("?", { status: 500 }),
  );
});

afterEach(() => {
  setLooksFetchForTests(null);
  setCheckFetchForTests(null);
  setDefaultPortraitsForTests(null);
  setInlineGenerationForTests(false);
  vi.unstubAllEnvs();
});

/** A visitor with no account. */
const guest = (uid = randomUUID()) => `${SESSION_COOKIE}=${signSession({ uid, authenticated: false })}`;
const LOOKS = { gender: "woman", style: "realistic", eyes: "green", hair_color: "red", hair_style: "curly", body: "average", outfit: "casual" };
const extras = { looks: LOOKS, occupation: "Baker" };

const face = (body: unknown = { age: 34, extras }, o: { cookie?: string; ip?: string } = {}) => {
  const req = jsonRequest("/api/characters/draft/face", body, { cookie: o.cookie ?? guest() });

  if (o.ip) req.headers.set("x-forwarded-for", o.ip);

  return drawFace(req);
};

const drawnFace = async (cookie: string, body?: unknown) => (await (await face(body, { cookie })).json()) as { face_id: string; portrait_path: string };
const answer = async (res: Response): Promise<[number, unknown]> => [res.status, await res.json()];
const save = (cookie: string, o: Record<string, unknown>) => createCharacter(jsonRequest("/api/characters", validCharacter({ age: 34, extras, ...o }), { cookie }));
const saved = async (cookie: string, o: Record<string, unknown>) => (await (await save(cookie, o)).json()) as { id: string; portrait_path?: string | null };

const ledger = async () =>
  (await t.db.query<{ id: string; character_id: string | null }>(`select id, character_id from character_assets where kind = 'portrait' order by created_at`)).rows;

describe("a face before the save (POST /api/characters/draft/face)", () => {
  it("draws the draft's look free, screens it and keeps it with no character", async () => {
    const res = await face();
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.portrait_path).toBe(`/api/assets/${body.face_id}`);
    expect(asked.map((a) => a.to)).toEqual(["worker"]);
    expect(asked[0].prompt).toMatch(/34-year-old/);
    expect((await t.db.query(`select character_id, review_status, content_rating, source_model from character_assets where id = $1`, [body.face_id])).rows).toEqual([
      { character_id: null, review_status: "approved", content_rating: "pg", source_model: "workers-ai:flux-2-klein-4b" },
    ]);
    const shown = await getAsset(new Request(`${BASE_URL}${body.portrait_path}`), { params: Promise.resolve({ id: body.face_id }) });
    expect(shown.status).toBe(200);
  });

  it("never pays for one: with the day's free pictures used up there's no face, and nothing is kept", async () => {
    worker = () => Response.json({ error: "budget" }, { status: 429 });
    expect(await answer(await face())).toEqual([200, { face_id: null, why: "portrait_failed" }]);
    expect(asked.map((a) => a.to)).toEqual(["worker"]);
    expect(await ledger()).toEqual([]);
  });

  it("asks nobody for a look with nobody picked, or for somebody under 18", async () => {
    expect(await answer(await face({ age: 34, extras: { looks: {} } }))).toEqual([200, { face_id: null, why: "no_looks" }]);
    expect((await face({ age: 17, extras })).status).toBe(422);
    expect(asked).toEqual([]);
  });

  it("is off with DRAFT_FACE=0, and for a visitor who has said they're under 18", async () => {
    const uid = randomUUID();
    await flagMinor(t.db, uid, "companion");
    const refused = await face(undefined, { cookie: guest(uid) });
    expect([refused.status, (await refused.json()).error]).toEqual([403, "adults_only"]);
    expect([draftFaceOn({}), draftFaceOn({ DRAFT_FACE: "0" })]).toEqual([true, false]);
    vi.stubEnv("DRAFT_FACE", "0");
    expect(await answer(await face())).toEqual([200, { face_id: null, why: "off" }]);
    expect(asked).toEqual([]);
  });

  it("is held to a few an hour for a visitor, and to a share of the day's pictures for everybody", async () => {
    const cookie = guest();

    for (let i = 0; i < DRAFT_FACE_LIMITS.perHour; i++) expect((await face(undefined, { cookie, ip: `10.0.1.${i}` })).status).toBe(200);
    expect(await answer(await face(undefined, { cookie, ip: "10.0.1.99" }))).toEqual([200, { face_id: null, why: "limited" }]);
    expect([DRAFT_FACE_LIMITS, DRAFT_FACE_IP_LIMITS, DRAFT_FACE_ALL_LIMITS]).toEqual([
      { perHour: 6, perDay: 12 },
      { perHour: 48, perDay: 96 },
      { perHour: 20, perDay: 40 },
    ]);
  });
});

describe("the save takes the face", () => {
  it("makes it their portrait, and draws no second one", async () => {
    setDefaultPortraitsForTests(true);
    setInlineGenerationForTests(true);
    const cookie = guest();
    const { face_id, portrait_path } = await drawnFace(cookie);
    const made = await saved(cookie, { name: "Tamsin Okonedo", face_id });
    expect(made.portrait_path).toBe(portrait_path);
    expect(await ledger()).toEqual([{ id: face_id, character_id: made.id }]);
    expect(asked).toHaveLength(1);
  });

  it("not when their look changed after it was drawn: the new look is drawn", async () => {
    setDefaultPortraitsForTests(true);
    setInlineGenerationForTests(true);
    const cookie = guest();
    const { face_id } = await drawnFace(cookie);
    const made = await saved(cookie, { name: "Tamsin Okonedo", face_id, extras: { ...extras, looks: { ...LOOKS, hair_color: "black" } } });
    const kept = await ledger();
    expect(kept.find((a) => a.id === face_id)?.character_id).toBeNull();
    expect(kept.filter((a) => a.character_id === made.id)).toHaveLength(1);
    expect(asked).toHaveLength(2);
  });

  it("one face goes to one character, and nobody's own portrait can be taken", async () => {
    const cookie = guest();
    const { face_id } = await drawnFace(cookie);
    const first = await saved(cookie, { name: "Tamsin Okonedo", face_id });
    const second = await saved(guest(), { name: "Odette Marlowe", bio: "She runs the last night bakery on the harbour and names every loaf.", face_id });
    expect(second.id).toBeTruthy();
    expect(await ledger()).toEqual([{ id: face_id, character_id: first.id }]);
  });
});

describe("a face nobody saved", () => {
  it("goes after a day with the hourly sweep; a newer one and a character's own stay", async () => {
    const cookie = guest();
    const adopted = await drawnFace(cookie);
    const made = await saved(cookie, { name: "Tamsin Okonedo", face_id: adopted.face_id });
    const old = await drawnFace(cookie);
    const fresh = await drawnFace(cookie);
    await t.db.query(`update character_assets set created_at = now() - make_interval(hours => $2) where id = any($1)`, [[adopted.face_id, old.face_id], DRAFT_FACE_HOURS + 1]);
    await portraitSweep(t.db);
    expect(new Set(await ledger())).toEqual(new Set([{ id: adopted.face_id, character_id: made.id }, { id: fresh.face_id, character_id: null }]));
    expect(await sweepDraftFaces(t.db)).toBe(0);
  });
});

describe("the screen they appear on (app/create/Appear.tsx)", () => {
  const who = { name: "Tamsin Okonedo", age: "34", pronouns: "she/her", job: "Baker", traits: ["warm", "stubborn"], bio: "A baker who talks to her sourdough.", want: "someone awake at four", dealbreaker: "throwing out the crusts", hue: 20 };
  const nothing = () => {};

  const html = (o: Partial<Parameters<typeof Appear>[0]> = {}) =>
    renderToStaticMarkup(
      createElement(Appear, {
        who,
        say: "a baker who talks to her sourdough",
        drafting: false,
        face: null,
        drawing: false,
        onFaceGone: nothing,
        taken: null,
        nameOk: true,
        onName: nothing,
        attest: false,
        onAttest: nothing,
        dateNext: true,
        creating: false,
        onCreate: nothing,
        onAgain: nothing,
        onChange: nothing,
        before: null,
        onBefore: nothing,
        terms: null,
        ...o,
      }),
    );

  it("shows all of them, one tick and one button", () => {
    const page = html();

    for (const words of ["Meet Tamsin Okonedo", "34 · she/her · Baker", "warm", "stubborn", who.bio, who.want, who.dealbreaker, "Create Tamsin", "Next, Tamsin goes on a first date.", "Another take", "Change something"]) expect(page).toContain(words);
    expect(page.match(/type="checkbox"/g)).toHaveLength(1);
    expect(page.match(/type="submit"/g)).toHaveLength(1);
    // What the review's boxes said is still said.
    expect(page).toContain("People and AI agents can swipe on Tamsin");
    expect(page).not.toContain("Go back to");
    expect(html({ before: "Odette" })).toContain("Go back to Odette");
  });

  it("while they're written, the stage and the person's own words", () => {
    const page = html({ drafting: true, face: "/api/assets/a-1" });
    expect(page).toContain('aria-busy="true"');
    expect(page).toContain("<q>a baker who talks to her sourdough</q>");
    expect(page).not.toContain("<img");
    expect(page).not.toContain("Tamsin");
  });

  it("a name somebody has asks for another, with free ones to tap", () => {
    expect(html()).not.toContain('name="name"');
    const page = html({ taken: { name: "Tamsin Okonedo", free: ["Tamsin Vale", "Tamsin Reyes"] }, nameOk: false });
    expect(page).toContain("Tamsin Okonedo is already on the show.");
    expect(page).toContain("Tamsin Vale");
    expect(/<input[^>]*name="name"[^>]*>/.exec(page)?.[0]).toContain('aria-invalid="true"');
  });

  it("asks for a face once for a look, and for nobody it can't draw", () => {
    const look = faceFor(34, { looks: LOOKS, occupation: "Baker", hobbies: ["Baking"] } as never);
    expect(JSON.parse(look!)).toEqual({ age: 34, extras: { looks: expect.objectContaining({ gender: "woman" }), occupation: "Baker" } });
    // What isn't drawn doesn't change it, so a new hobby draws no new face.
    expect(faceFor(34, { looks: LOOKS, occupation: "Baker", hobbies: ["Chess"] } as never)).toBe(look);
    expect(faceFor(34, {})).toBeNull();
    expect(faceFor(17, { looks: LOOKS } as never)).toBeNull();
  });
});
