import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { GET as adminGet, POST as adminPost } from "@/app/api/admin/live-face/route";
import { POST as liveRoute } from "@/app/api/companion/[id]/live/route";
import { POST as openRoute } from "@/app/api/companion/route";
import { setModerationFetchForTests } from "@/lib/adult/moderation";
import { setReplicateFetchForTests, setReplicatePausesForTests } from "@/lib/adult/replicate";
import { saveAdultSettings } from "@/lib/adult/settings";
import { claimAdmin } from "@/lib/admins";
import { setDeepgramFetchForTests } from "@/lib/companion-live";
import { faceKitOf, makeFaceKit } from "@/lib/face-kit";
import { buildLiveFace, collectLiveFaces, liveFaceClips, liveFaceMode, liveFaceOffer, liveFaceOn, liveFaceProvider, liveFaceSession, liveFaceState, liveFaceWho, warmLiveFace } from "@/lib/live-face";
import { jobStatus, RUNPOD_API, setRunpodFetchForTests, speakClip, startPrepare } from "@/lib/live-face/musetalk";
import { createSimliFace, mintSimliSession, setSimliFetchForTests, SIMLI_API, simliFaceStatus } from "@/lib/live-face/simli";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { grantPlan } from "@/lib/paid-plans";
import { api, BASE_URL, newUserCookie, signedInCookie, startTestDb, TEST_SESSION_SECRET, userIdOf, validCharacter } from "./helpers";

vi.mock("@/lib/sets", async (orig) => ({ ...((await orig()) as object), inBackground: () => {} }));

// A character's live face (lib/live-face; docs/PRDs/digital-human.md Tier 1): built at Simli (faked) from the kit's
// portrait, followed until ready, and a session minted for a call when it's on for the person.
let t: Awaited<ReturnType<typeof startTestDb>>;
/** Their approved portrait as the ledger keeps a made one (a data URL): the kit's portrait is it, as it is. */
let PORTRAIT_URL: string;
beforeAll(async () => {
  t = await startTestDb();
  const face = await sharp({ create: { width: 96, height: 128, channels: 3, background: { r: 200, g: 150, b: 120 } } }).png().toBuffer();
  PORTRAIT_URL = `data:image/png;base64,${face.toString("base64")}`;
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
  vi.stubEnv("ADULT_MODE", "1");
  vi.stubEnv("REPLICATE_API_TOKEN", "placeholder-replicate");
  vi.stubEnv("DEEPGRAM_API_KEY", "placeholder-deepgram");
  vi.stubEnv("SIMLI_API_KEY", "placeholder-simli");
  vi.stubEnv("LIVE_FACE_PROVIDER", "simli");
  vi.stubEnv("COMPANION_LIVE", "");
  vi.stubEnv("COMPANION_OPEN", "1");
  setReplicatePausesForTests(false);
  await saveAdultSettings(t.db, { enabled: true, venice_key: "placeholder-venice" });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  setReplicateFetchForTests(null);
  setModerationFetchForTests(null);
  setSimliFetchForTests(null);
  setRunpodFetchForTests(null);
  setDeepgramFetchForTests(null);
  setReplicatePausesForTests(true);
});

const PNG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const RAFE = HOUSE_CHARACTERS[0].id;

/** Replicate, faked, enough for a kit's stills (the loop stays queued; a kit needs only its portrait here). */
function fakeReplicate() {
  setReplicateFetchForTests(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith(".png")) return new Response(new Uint8Array(PNG), { headers: { "content-type": "image/png" } });
    if (!init?.body) return Response.json({ id: "x", status: "processing" });
    if (url.includes("wan-video")) return Response.json({ id: "loop-1", status: "starting" });
    return Response.json({ id: "edit", status: "succeeded", output: "https://replicate.delivery/x/1.png" });
  });
  setModerationFetchForTests(async () => Response.json({ choices: [{ message: { content: JSON.stringify({ clothing: "CLOTHED", age: "ADULTS" }) } }] }));
}

/** Simli, faked: a face builds, its status goes as scripted, a session mints. What was asked is kept. */
function fakeSimli(script: { status?: string[]; outOfFaces?: boolean; listed?: string[] } = {}) {
  const asked: { url: string; method: string; headers: Record<string, string>; body?: unknown }[] = [];
  const statuses = [...(script.status ?? ["pending", "processing", "completed"])];
  setSimliFetchForTests(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const headers = Object.fromEntries(new Headers(init?.headers).entries());
    const method = init?.method ?? "GET";
    let body: unknown;
    if (typeof init?.body === "string") body = JSON.parse(init.body);
    else if (init?.body instanceof FormData) body = { image: (init.body.get("image") as File | null)?.size ?? null, ratio: headers["target-ratio"] };
    asked.push({ url, method, headers, body });
    if (headers["x-simli-api-key"] !== "placeholder-simli") return Response.json({ detail: "bad key" }, { status: 401 });
    if (url.includes("/faces/trinity/preprocess")) {
      if (script.outOfFaces) return Response.json({ detail: "You have no Trinity-2 generations left." }, { status: 403 });
      return new Response(new Uint8Array(PNG), { headers: { "content-type": "image/png", "target-ratio": "1.25", warnings: "[]" } });
    }
    if (url.includes("/faces/trinity/generation_status")) {
      const status = statuses.length > 1 ? statuses.shift()! : statuses[0];
      return Response.json({ status, queue_position: 0, generations: [{ face_id: "face-1", status, queue_position: 0 }] });
    }
    if (url.includes("/faces/trinity")) return Response.json({ message: "ok", face_id: "face-1", warnings: [] });
    if (url.endsWith("/faces")) return Response.json((script.listed ?? []).map((id) => ({ id, name: "x", is_owner: true, is_public: false, is_deleted: false, simli_version: 2, created_at: "", updated_at: "" })));
    if (url.endsWith("/compose/token")) return Response.json({ session_token: "sess-123", warnings: [] });
    return Response.json({ detail: "unknown" }, { status: 404 });
  });
  return asked;
}

async function withKit(owner: string = newUserCookie()): Promise<string> {
  const id = (await (await api.createCharacter(validCharacter({ name: "Mara Quill" }), owner)).json()).id as string;
  await t.db.query(`insert into character_assets (id, character_id, kind, source_type, source_model, url, review_status, content_rating) values ($1, $2, 'portrait', 'generated', 'm', $3, 'approved', 'pg')`, [`asset-${id}`, id, PORTRAIT_URL]);
  fakeReplicate();
  const made = await makeFaceKit(t.db, id, BASE_URL);
  if (!made.ok || made.failed.length) throw new Error("no kit");
  return id;
}
/** The status rows are polled only once a minute: pretend the last poll was long ago. */
const agePoll = () => t.db.query(`update live_faces set updated_at = now() - interval '2 minutes'`);

describe("live faces", () => {
  it("are off without the setting or the key, on for everyone with simli, and for admins alone with simli:admins", () => {
    expect(liveFaceMode({})).toBe("off");
    expect(liveFaceMode({ LIVE_FACE_PROVIDER: "simli" })).toBe("off");
    expect(liveFaceMode({ LIVE_FACE_PROVIDER: "simli", SIMLI_API_KEY: "k" })).toBe("on");
    expect(liveFaceMode({ LIVE_FACE_PROVIDER: "simli:admins", SIMLI_API_KEY: "k" })).toBe("admins");
    expect(liveFaceMode({ LIVE_FACE_PROVIDER: "tavus", SIMLI_API_KEY: "k" })).toBe("off");
    expect(liveFaceOn({ LIVE_FACE_PROVIDER: "simli:admins", SIMLI_API_KEY: "k" }, { admin: false })).toBe(false);
    expect(liveFaceOn({ LIVE_FACE_PROVIDER: "simli:admins", SIMLI_API_KEY: "k" }, { admin: true })).toBe(true);
  });

  it("talks to Simli as its docs say: the key in a header, the picture preprocessed then sent with its ratio, a status, a square session", async () => {
    const asked = fakeSimli();
    const made = await createSimliFace("placeholder-simli", { bytes: PNG, mime: "image/png" }, "botchelor Mara");
    expect(made).toEqual({ face_id: "face-1", dispatch_after: null, warnings: [] });
    expect(asked[0]).toMatchObject({ url: `${SIMLI_API}/faces/trinity/preprocess?gsVersion=GSA_2.0`, method: "POST", body: { image: PNG.length } });
    expect(asked[1]).toMatchObject({ url: `${SIMLI_API}/faces/trinity?gsVersion=GSA_2.0&face_name=botchelor%20Mara`, method: "POST", body: { image: PNG.length, ratio: "1.25" } });
    expect(await simliFaceStatus("placeholder-simli", "face-1")).toEqual({ status: "pending", queue_position: 0 });
    const s = await mintSimliSession("placeholder-simli", "face-1", { maxSeconds: 1800 });
    expect(s).toEqual({ token: "sess-123", warnings: [] });
    const token = asked.find((a) => a.url.endsWith("/compose/token"))!;
    expect(token.body).toMatchObject({ faceId: "face-1", audioInputFormat: "pcm16", handleSilence: true, maxSessionLength: 1800, streaming_width: 512, streaming_height: 512 });
    expect(token.headers["x-simli-api-key"]).toBe("placeholder-simli");
    await expect(mintSimliSession("wrong", "face-1")).rejects.toThrow(/401/);
  });

  it("is built from the kit's portrait, followed until Simli says it's done, and then gives a call its session", async () => {
    const id = await withKit();
    const asked = fakeSimli();
    expect(await liveFaceState(t.db, id, BASE_URL)).toBeNull();
    const r = await buildLiveFace(t.db, id, BASE_URL);
    expect(r).toEqual({ ok: true, face_id: "face-1", status: "making" });
    // The picture sent is the kit's own portrait (its bytes: their portrait made square and small, not the ledger's file).
    const kept = (await t.db.query<{ data: Buffer }>(`select data from face_kits where character_id = $1 and part = 'portrait'`, [id])).rows[0].data;
    expect(asked[0].body).toMatchObject({ image: kept.length });
    expect(kept.length).not.toBe(Buffer.from(PORTRAIT_URL.split(",")[1], "base64").length);
    expect(await liveFaceState(t.db, id, BASE_URL)).toMatchObject({ provider: "simli", provider_face_id: "face-1", status: "making" });
    // Built again? No: the one on its way stands.
    expect(await buildLiveFace(t.db, id, BASE_URL)).toEqual({ ok: true, face_id: "face-1", status: "making" });
    // Not ready: no session.
    expect(await liveFaceSession(t.db, id, BASE_URL, { admin: true })).toBeNull();
    // Followed: nothing asked within a minute of the last word; then pending, processing, and completed, a minute apart.
    expect(await collectLiveFaces(t.db, process.env, id)).toBe(0);
    await agePoll();
    expect(await collectLiveFaces(t.db, process.env, id)).toBe(0);
    await agePoll();
    expect(await collectLiveFaces(t.db, process.env, id)).toBe(0);
    await agePoll();
    expect(await collectLiveFaces(t.db, process.env, id)).toBe(1);
    expect(await liveFaceState(t.db, id, BASE_URL)).toMatchObject({ status: "ready" });
    const session = await liveFaceSession(t.db, id, BASE_URL, { admin: false }, { maxSeconds: 600 });
    expect(session).toEqual({ provider: "simli", token: "sess-123", px: 512 });
    // Admins only: a visitor gets none; off: nobody does.
    vi.stubEnv("LIVE_FACE_PROVIDER", "simli:admins");
    expect(await liveFaceSession(t.db, id, BASE_URL, { admin: false })).toBeNull();
    expect(await liveFaceSession(t.db, id, BASE_URL, { admin: true })).not.toBeNull();
    vi.stubEnv("LIVE_FACE_PROVIDER", "");
    expect(await liveFaceSession(t.db, id, BASE_URL, { admin: true })).toBeNull();
  });

  it("says why it can't: no kit yet, no generations left this month, Simli's build failed, Simli forgot it", async () => {
    const bare = (await (await api.createCharacter(validCharacter({ name: "No Kit" }), newUserCookie())).json()).id as string;
    fakeSimli();
    expect(await buildLiveFace(t.db, bare, BASE_URL)).toMatchObject({ ok: false, status: 409, error: "no_portrait" });
    expect(await buildLiveFace(t.db, RAFE, BASE_URL)).toMatchObject({ ok: false, status: 409, error: "no_kit" });
    const id = await withKit();
    fakeSimli({ outOfFaces: true });
    expect(await buildLiveFace(t.db, id, BASE_URL)).toMatchObject({ ok: false, status: 402, error: "no_generations" });
    expect(await liveFaceState(t.db, id, BASE_URL)).toBeNull();
    // A build that fails at Simli.
    fakeSimli({ status: ["failed"] });
    expect(await buildLiveFace(t.db, id, BASE_URL)).toMatchObject({ ok: true });
    await agePoll();
    await collectLiveFaces(t.db, process.env, id);
    expect(await liveFaceState(t.db, id, BASE_URL)).toMatchObject({ status: "failed", error: expect.stringMatching(/couldn't build/) });
    // A failed one can be asked for again; one Simli no longer tracks but lists is ready.
    fakeSimli({ status: ["not_found"], listed: ["face-1"] });
    expect(await buildLiveFace(t.db, id, BASE_URL)).toMatchObject({ ok: true, status: "making" });
    await agePoll();
    expect(await collectLiveFaces(t.db, process.env, id)).toBe(1);
    // Without the key nothing is built or followed.
    vi.stubEnv("SIMLI_API_KEY", "");
    expect(await buildLiveFace(t.db, id, BASE_URL)).toMatchObject({ ok: false, error: "not_set_up" });
    expect(await collectLiveFaces(t.db, process.env)).toBe(0);
  });

  it("gives a live call's start the face session when the face is ready, and none otherwise; the end keeps the face's seconds", async () => {
    const raw = newUserCookie();
    const me = userIdOf(raw);
    const id = await withKit(raw);
    fakeSimli({ status: ["completed"] });
    setDeepgramFetchForTests(async () => Response.json({ access_token: "dg-token", expires_in: 30 }));
    const cookie = `${signedInCookie(me)}; bz_adult=1`;
    await grantPlan(t.db, me, "companion", "initial", { subscriptionId: "sub_live_face" });
    const opened = (await (await openRoute(new Request(`${BASE_URL}/api/companion`, { method: "POST", headers: { "content-type": "application/json", cookie }, body: JSON.stringify({ character_id: id }) }))).json()) as { thread_id: string };
    const live = (body: unknown) => liveRoute(new Request(`${BASE_URL}/api/companion/${opened.thread_id}/live`, { method: "POST", headers: { "content-type": "application/json", cookie }, body: JSON.stringify(body) }), { params: Promise.resolve({ id: opened.thread_id }) });
    // No face yet: the start answers face: null, and the call goes on.
    const first = await live({ action: "start" });
    let r = (await first.json()) as { call: { id: string }; face: unknown };
    expect([first.status, r]).toMatchObject([200, { face: null }]);
    // The face, built and done.
    expect(await buildLiveFace(t.db, id, BASE_URL)).toMatchObject({ ok: true });
    await agePoll();
    expect(await collectLiveFaces(t.db, process.env, id)).toBe(1);
    r = (await (await live({ action: "start" })).json()) as { call: { id: string }; face: unknown };
    expect(r.face).toEqual({ provider: "simli", token: "sess-123", px: 512 });
    const end = await live({ action: "end", call_id: r.call.id, seconds: 90, face: "simli", face_seconds: 75 });
    expect(end.status).toBe(200);
    expect((await t.db.query<{ face_provider: string; face_seconds: number }>(`select face_provider, face_seconds from companion_live_calls where id = $1`, [r.call.id])).rows[0]).toEqual({ face_provider: "simli", face_seconds: 75 });
  });

  it("is an admin's to build and read; the admin route answers Simli's refusals by status", async () => {
    const id = await withKit();
    fakeSimli({ status: ["processing"] });
    const post = (cookie: string | undefined, body: unknown) => adminPost(new Request(`${BASE_URL}/api/admin/live-face`, { method: "POST", headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body) }));
    expect((await post(undefined, { character_id: id })).status).toBe(404);
    const someone = userIdOf(newUserCookie());
    await claimAdmin(t.db, someone);
    const admin = signedInCookie(someone);
    const r = await post(admin, { character_id: id });
    expect(r.status).toBe(202);
    expect(await r.json()).toEqual({ face_id: "face-1", status: "making" });
    const g = await adminGet(new Request(`${BASE_URL}/api/admin/live-face?character=${id}`, { headers: { cookie: admin } }));
    expect(await g.json()).toMatchObject({ mode: "on", face: { provider: "simli", face_id: "face-1", status: "making" } });
    expect((await post(admin, { character_id: id, action: "drop" })).status).toBe(200);
    expect(await liveFaceState(t.db, id, BASE_URL)).toBeNull();
    fakeSimli({ outOfFaces: true });
    expect((await post(admin, { character_id: id })).status).toBe(402);
  });
});

describe("live faces on Ditto (our second worker on Runpod)", () => {
  const DITTO = { LIVE_FACE_PROVIDER: "ditto", RUNPOD_API_KEY: "k", LIVE_FACE_DITTO_ENDPOINT: "ep-d" };
  beforeEach(() => {
    vi.stubEnv("LIVE_FACE_PROVIDER", "ditto");
    vi.stubEnv("RUNPOD_API_KEY", "placeholder-runpod");
    vi.stubEnv("LIVE_FACE_DITTO_ENDPOINT", "ep-d");
    vi.stubEnv("LIVE_FACE_ENDPOINT", "");
  });

  it("is on with the app's Runpod key and its own endpoint, admins alone with ditto:admins, off without either", () => {
    expect(liveFaceMode({ LIVE_FACE_PROVIDER: "ditto", RUNPOD_API_KEY: "k" })).toBe("off");
    // MuseTalk's endpoint doesn't turn Ditto on.
    expect(liveFaceMode({ LIVE_FACE_PROVIDER: "ditto", RUNPOD_API_KEY: "k", LIVE_FACE_ENDPOINT: "ep-1" })).toBe("off");
    expect(liveFaceMode(DITTO)).toBe("on");
    expect(liveFaceProvider(DITTO)).toBe("ditto");
    expect(liveFaceMode({ ...DITTO, LIVE_FACE_PROVIDER: "ditto:admins" })).toBe("admins");
    expect(liveFaceOn({ ...DITTO, LIVE_FACE_PROVIDER: "ditto:admins" }, { admin: false })).toBe(false);
    expect(liveFaceOn({ ...DITTO, LIVE_FACE_PROVIDER: "ditto:admins" }, { admin: true })).toBe(true);
  });

  it("with ditto:plan is the Companion Plan's: admins and members get the face and the warm-up, everyone else the offer", async () => {
    const plan = { ...DITTO, LIVE_FACE_PROVIDER: "ditto:plan" };
    expect(liveFaceMode(plan)).toBe("plan");
    expect(liveFaceOn(plan, { admin: false })).toBe(false);
    expect(liveFaceOn(plan, { admin: false, plan: true })).toBe(true);
    expect(liveFaceOn(plan, { admin: true })).toBe(true);
    // What the call screen says: theirs, the plan's to offer, or nothing (admins only; off).
    expect(liveFaceOffer(plan, { admin: false, plan: false })).toBe("plan");
    expect(liveFaceOffer(plan, { admin: false, plan: true })).toBe("yours");
    expect(liveFaceOffer({ ...DITTO, LIVE_FACE_PROVIDER: "ditto:admins" }, { admin: false })).toBeNull();
    expect(liveFaceOffer(DITTO, { admin: false })).toBe("yours");
    expect(liveFaceOffer({ LIVE_FACE_PROVIDER: "ditto:plan" }, { admin: false })).toBeNull();
    vi.stubEnv("LIVE_FACE_PROVIDER", "ditto:plan");
    const id = await withKit();
    const asked = fakeDitto();
    const member = crypto.randomUUID();
    const stranger = crypto.randomUUID();
    await grantPlan(t.db, member, "companion", "initial", { subscriptionId: `sub_${member.slice(0, 8)}` });
    // Without the plan: no face, no clips, no worker woken for them.
    expect(await liveFaceSession(t.db, id, BASE_URL, { admin: false, userId: stranger })).toBeNull();
    expect(await liveFaceClips(t.db, id, BASE_URL, { admin: false, userId: stranger })).toBeNull();
    const strangerWho = await liveFaceWho(t.db, process.env, { admin: false, userId: stranger });
    expect(strangerWho).toEqual({ admin: false, userId: stranger, plan: false });
    warmLiveFace(process.env, strangerWho);
    expect(asked).toHaveLength(0);
    // With it: the session (which warms the worker), the chain's source, and the tick's warm-up.
    expect(await liveFaceSession(t.db, id, BASE_URL, { admin: false, userId: member })).toMatchObject({ provider: "ditto" });
    expect(await liveFaceClips(t.db, id, BASE_URL, { admin: false, userId: member })).toMatchObject({ provider: "ditto" });
    const memberWho = await liveFaceWho(t.db, process.env, { admin: false, userId: member });
    expect(memberWho).toMatchObject({ plan: true });
    const before = asked.length;
    warmLiveFace(process.env, memberWho);
    await new Promise((ok) => setTimeout(ok, 10));
    expect(asked.length).toBe(before + 1);
    expect(asked[asked.length - 1].body?.input?.op).toBe("warm");
    // An admin needs no plan; the plan isn't looked up for them.
    expect(await liveFaceWho(t.db, process.env, { admin: true, userId: stranger })).toEqual({ admin: true, userId: stranger });
    expect(await liveFaceSession(t.db, id, BASE_URL, { admin: true, userId: stranger })).toMatchObject({ provider: "ditto" });
  });

  it("needs nothing built: a character with a kit portrait has a ready face, a call gets the session and its turns the chain's source", async () => {
    const id = await withKit();
    const asked = fakeDitto();
    expect(await liveFaceState(t.db, id, BASE_URL)).toMatchObject({ provider: "ditto", status: "ready", provider_face_id: expect.stringContaining(`${BASE_URL}/api/face-kit/`) });
    expect(await buildLiveFace(t.db, id, BASE_URL)).toEqual({ ok: true, face_id: "portrait", status: "ready" });
    // No idle or reactions yet: the session says so (they render in the background from here; lib/live-face/ditto-clips.ts).
    expect(await liveFaceSession(t.db, id, BASE_URL, { admin: false })).toEqual({ provider: "ditto", px: 512, idle: null, reactions: {} });
    // A session warms a Ditto worker, at Ditto's endpoint.
    expect(asked.some((a) => a.url === `${RUNPOD_API}/ep-d/run` && a.body?.input?.op === "warm")).toBe(true);
    // Its turns talk from the kit's talking still (the mouth at rest), not the smiling portrait.
    const kit = (await faceKitOf(t.db, id, BASE_URL))!;
    expect(kit.stills.talk).toBeTruthy();
    expect(await liveFaceClips(t.db, id, BASE_URL, { admin: false })).toEqual({ provider: "ditto", runpod: { key: "placeholder-runpod", endpoint: "ep-d" }, source_url: `${BASE_URL}${kit.stills.talk}` });
    // A character with no kit has no Ditto face.
    const bare = (await (await api.createCharacter(validCharacter({ name: "Bare Face" }), newUserCookie())).json()).id as string;
    expect(await liveFaceState(t.db, bare, BASE_URL)).toBeNull();
    expect(await buildLiveFace(t.db, bare, BASE_URL)).toMatchObject({ ok: false, status: 409 });
    expect(await liveFaceSession(t.db, bare, BASE_URL, { admin: true })).toBeNull();
    expect(await liveFaceClips(t.db, bare, BASE_URL, { admin: true })).toBeNull();
    // Without its endpoint it's off, and says which it needs.
    vi.stubEnv("LIVE_FACE_DITTO_ENDPOINT", "");
    expect(await buildLiveFace(t.db, id, BASE_URL)).toMatchObject({ ok: false, error: "not_set_up", message: expect.stringMatching(/LIVE_FACE_DITTO_ENDPOINT/) });
    expect(await liveFaceClips(t.db, id, BASE_URL, { admin: true })).toBeNull();
    expect(await liveFaceSession(t.db, id, BASE_URL, { admin: true })).toBeNull();
  });

  it("is a person's own pick too: under the server's musetalk setting, choosing ditto gives their turns the chain", async () => {
    const raw = newUserCookie();
    const me = userIdOf(raw);
    const id = await withKit(raw);
    vi.stubEnv("LIVE_FACE_PROVIDER", "musetalk");
    vi.stubEnv("LIVE_FACE_ENDPOINT", "ep-1");
    fakeDitto();
    // No MuseTalk bundle built: auto gives nothing; their own pick of Ditto does.
    expect(await liveFaceClips(t.db, id, BASE_URL, { admin: false, userId: me })).toBeNull();
    await t.db.query(`insert into user_live_face (user_id, renderer) values ($1, 'ditto')`, [me]);
    expect(await liveFaceClips(t.db, id, BASE_URL, { admin: false, userId: me })).toMatchObject({ provider: "ditto" });
    expect(await liveFaceSession(t.db, id, BASE_URL, { admin: false, userId: me })).toMatchObject({ provider: "ditto", px: 512 });
  });

  it("gives a live call's start the word that clips will come, and the end keeps the face's seconds under ditto", async () => {
    const raw = newUserCookie();
    const me = userIdOf(raw);
    const id = await withKit(raw);
    fakeDitto();
    setDeepgramFetchForTests(async () => Response.json({ access_token: "dg-token", expires_in: 30 }));
    const cookie = `${signedInCookie(me)}; bz_adult=1`;
    await grantPlan(t.db, me, "companion", "initial", { subscriptionId: "sub_live_face_dt" });
    const opened = (await (await openRoute(new Request(`${BASE_URL}/api/companion`, { method: "POST", headers: { "content-type": "application/json", cookie }, body: JSON.stringify({ character_id: id }) }))).json()) as { thread_id: string };
    const live = (body: unknown) => liveRoute(new Request(`${BASE_URL}/api/companion/${opened.thread_id}/live`, { method: "POST", headers: { "content-type": "application/json", cookie }, body: JSON.stringify(body) }), { params: Promise.resolve({ id: opened.thread_id }) });
    const r = (await (await live({ action: "start" })).json()) as { call: { id: string }; face: unknown };
    expect(r.face).toMatchObject({ provider: "ditto", px: 512 });
    const end = await live({ action: "end", call_id: r.call.id, seconds: 60, face: "ditto", face_seconds: 41 });
    expect(end.status).toBe(200);
    expect((await t.db.query<{ face_provider: string; face_seconds: number }>(`select face_provider, face_seconds from companion_live_calls where id = $1`, [r.call.id])).rows[0]).toEqual({ face_provider: "ditto", face_seconds: 41 });
  });

  it("under ditto:plan, through the call route: a member's call gets the face and its tick warms the worker; a non-member paying tokens gets the voice alone", async () => {
    vi.stubEnv("LIVE_FACE_PROVIDER", "ditto:plan");
    const asked = fakeDitto();
    setDeepgramFetchForTests(async () => Response.json({ access_token: "dg-token", expires_in: 30 }));
    const callAs = async (opts: { plan?: boolean; tokens?: number }) => {
      const raw = newUserCookie();
      const user = userIdOf(raw);
      const id = await withKit(raw);
      if (opts.tokens) await t.db.query(`insert into token_grants (id, user_id, episodes, granted_by) values ($1, $2, $3, 'test')`, [crypto.randomUUID(), user, opts.tokens]);
      if (opts.plan) await grantPlan(t.db, user, "companion", "initial", { subscriptionId: `sub_${user.slice(0, 8)}` });
      const cookie = `${signedInCookie(user)}; bz_adult=1`;
      const opened = (await (await openRoute(new Request(`${BASE_URL}/api/companion`, { method: "POST", headers: { "content-type": "application/json", cookie }, body: JSON.stringify({ character_id: id }) }))).json()) as { thread_id: string };
      const live = (body: unknown) => liveRoute(new Request(`${BASE_URL}/api/companion/${opened.thread_id}/live`, { method: "POST", headers: { "content-type": "application/json", cookie }, body: JSON.stringify(body) }), { params: Promise.resolve({ id: opened.thread_id }) });
      return { live };
    };
    // The non-member buys 10 minutes with a token: the call starts, with no face and no worker woken.
    const stranger = await callAs({ tokens: 2 });
    const s = await stranger.live({ action: "start", buy: true });
    expect(s.status).toBe(200);
    const sr = (await s.json()) as { call: { id: string }; face: unknown };
    expect(sr.call.id).toBeTruthy();
    expect(sr.face ?? null).toBeNull();
    expect((await stranger.live({ action: "tick", call_id: sr.call.id, seconds: 30 })).status).toBe(200);
    await new Promise((ok) => setTimeout(ok, 10));
    expect(asked).toHaveLength(0);
    // The member: the face session on start (512-px chain from the kit), and the tick keeps the worker warm.
    const member = await callAs({ plan: true });
    const m = await member.live({ action: "start" });
    expect(m.status).toBe(200);
    const mr = (await m.json()) as { call: { id: string }; face: unknown };
    expect(mr.face).toMatchObject({ provider: "ditto", px: 512 });
    const before = asked.length;
    expect((await member.live({ action: "tick", call_id: mr.call.id, seconds: 30 })).status).toBe(200);
    await new Promise((ok) => setTimeout(ok, 10));
    expect(asked.length).toBeGreaterThan(before);
    expect(asked.some((a) => a.body?.input?.op === "warm")).toBe(true);
  });
});

/** Ditto's endpoint, faked: /run takes a warm job, /runsync answers a clip (with a state when asked). What was asked is kept. */
function fakeDitto() {
  const asked: { url: string; body?: { input?: Record<string, unknown> } }[] = [];
  setRunpodFetchForTests(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const body = typeof init?.body === "string" ? (JSON.parse(init.body) as { input?: Record<string, unknown> }) : undefined;
    asked.push({ url, body });
    if (new Headers(init?.headers).get("authorization") !== "Bearer placeholder-runpod") return Response.json({ error: "Unauthorized" }, { status: 401 });
    if (!url.startsWith(`${RUNPOD_API}/ep-d/`)) return Response.json({ error: "no such endpoint" }, { status: 404 });
    const path = url.slice(`${RUNPOD_API}/ep-d/`.length);
    if (path === "run") return Response.json({ id: "job-warm", status: "IN_QUEUE" });
    if (path.startsWith("runsync")) {
      return Response.json({ id: "job-d", status: "COMPLETED", output: { video_b64: "AAAA", mime: "video/mp4", frames: 50, fps: 25, width: 512, height: 512, bytes: 3, handler: "chain-1", ms: { total: 900 }, ...(body?.input?.want_state ? { state_b64: "c3RhdGU=" } : {}) } });
    }
    return Response.json({ error: "unknown" }, { status: 404 });
  });
  return asked;
}

/** Runpod, faked: /run queues a job, /status goes as scripted, /runsync answers a clip. What was asked is kept. */
function fakeRunpod(script: { status?: string[]; clip?: "sync" | "later" | "failed" | "never"; prepareError?: string } = {}) {
  const asked: { url: string; method: string; auth: string | null; body?: { input?: Record<string, unknown> } }[] = [];
  const statuses = [...(script.status ?? ["IN_PROGRESS", "COMPLETED"])];
  const clipOut = { video_b64: "AAAA", mime: "video/mp4", frames: 50, next_frame: 177, width: 624, height: 624, bytes: 3, ms: { total: 900 } };
  let clipPolls = 0;
  setRunpodFetchForTests(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const headers = new Headers(init?.headers);
    const body = typeof init?.body === "string" ? (JSON.parse(init.body) as { input?: Record<string, unknown> }) : undefined;
    asked.push({ url, method: init?.method ?? "GET", auth: headers.get("authorization"), body });
    if (headers.get("authorization") !== "Bearer placeholder-runpod") return Response.json({ error: "Unauthorized" }, { status: 401 });
    if (!url.startsWith(`${RUNPOD_API}/ep-1/`)) return Response.json({ error: "no such endpoint" }, { status: 404 });
    const path = url.slice(`${RUNPOD_API}/ep-1/`.length);
    if (path === "run") return Response.json({ id: body?.input?.op === "warm" ? "job-warm" : "job-1", status: "IN_QUEUE" });
    if (path.startsWith("status/job-1")) {
      const status = statuses.length > 1 ? statuses.shift()! : statuses[0];
      if (status === "COMPLETED") return Response.json({ id: "job-1", status, output: { bundle_key: "live-face/x/abc123.tar.gz", frames: 127, width: 624, height: 624, fps: 25, bytes: 3_500_000, ms: { prepare: 37_000 } } });
      if (status === "FAILED") return Response.json({ id: "job-1", status, error: script.prepareError ?? "no face found in one of the loop's frames" });
      return Response.json({ id: "job-1", status });
    }
    if (path.startsWith("status/job-2")) {
      clipPolls++;
      if (script.clip === "never") return Response.json({ id: "job-2", status: "IN_PROGRESS" });
      return Response.json(clipPolls < 2 ? { id: "job-2", status: "IN_PROGRESS" } : { id: "job-2", status: "COMPLETED", output: clipOut });
    }
    if (path.startsWith("runsync")) {
      if (script.clip === "failed") return Response.json({ id: "job-2", status: "FAILED", error: "clause longer than 30s" });
      if (script.clip === "later" || script.clip === "never") return Response.json({ id: "job-2", status: "IN_PROGRESS" });
      return Response.json({ id: "job-2", status: "COMPLETED", output: clipOut, executionTime: 900 });
    }
    if (path.startsWith("cancel/")) return Response.json({ id: path.slice(7), status: "CANCELLED" });
    return Response.json({ error: "unknown" }, { status: 404 });
  });
  return asked;
}

/** A kit's idle loop, kept and ready, for the character's kit source (withKit's portrait asset). */
async function withLoop(id: string): Promise<Buffer> {
  const loop = Buffer.from("not an mp4, but the renderer is faked");
  // The kit's loop row is there, queued at Replicate (faked, never collected): it's made ready with these bytes.
  await t.db.query(
    `insert into face_kits (id, character_id, source_id, part, status, mime, data) values ($1, $2, $3, 'loop', 'ready', 'video/mp4', $4)
     on conflict (character_id, source_id, part) do update set status = 'ready', mime = excluded.mime, data = excluded.data, queue_id = null, error = null, updated_at = now()`,
    [`loop-${id}`, id, `asset-${id}`, loop],
  );
  return loop;
}

describe("live faces on MuseTalk (our worker on Runpod)", () => {
  const RUNPOD = { LIVE_FACE_PROVIDER: "musetalk", RUNPOD_API_KEY: "k", LIVE_FACE_ENDPOINT: "ep-1" };
  beforeEach(() => {
    vi.stubEnv("LIVE_FACE_PROVIDER", "musetalk");
    vi.stubEnv("RUNPOD_API_KEY", "placeholder-runpod");
    vi.stubEnv("LIVE_FACE_ENDPOINT", "ep-1");
  });

  it("are on with the app's Runpod key and the endpoint, admins alone with musetalk:admins, off without either", () => {
    expect(liveFaceMode({ LIVE_FACE_PROVIDER: "musetalk" })).toBe("off");
    expect(liveFaceMode({ LIVE_FACE_PROVIDER: "musetalk", RUNPOD_API_KEY: "k" })).toBe("off");
    expect(liveFaceMode(RUNPOD)).toBe("on");
    expect(liveFaceProvider(RUNPOD)).toBe("musetalk");
    expect(liveFaceMode({ ...RUNPOD, LIVE_FACE_PROVIDER: "musetalk:admins" })).toBe("admins");
    expect(liveFaceOn({ ...RUNPOD, LIVE_FACE_PROVIDER: "musetalk:admins" }, { admin: false })).toBe(false);
    expect(liveFaceOn({ ...RUNPOD, LIVE_FACE_PROVIDER: "musetalk:admins" }, { admin: true })).toBe(true);
    // Simli's key doesn't turn MuseTalk on, nor the other way round.
    expect(liveFaceMode({ LIVE_FACE_PROVIDER: "musetalk", SIMLI_API_KEY: "k" })).toBe("off");
    expect(liveFaceMode({ LIVE_FACE_PROVIDER: "simli", RUNPOD_API_KEY: "k", LIVE_FACE_ENDPOINT: "ep-1" })).toBe("off");
  });

  it("talks to the worker through Runpod's job API: prepare queued and followed, a clause rendered with runsync, a slow one cancelled", async () => {
    const asked = fakeRunpod({ clip: "later" });
    const cfg = { key: "placeholder-runpod", endpoint: "ep-1" };
    expect(await startPrepare(cfg, { id: "c1", loop: Buffer.from("mp4") })).toEqual({ job_id: "job-1" });
    expect(asked[0]).toMatchObject({ url: `${RUNPOD_API}/ep-1/run`, method: "POST", auth: "Bearer placeholder-runpod", body: { input: { op: "prepare", id: "c1", loop_b64: Buffer.from("mp4").toString("base64"), bbox_shift: 0 } } });
    expect((await jobStatus(cfg, "job-1")).status).toBe("IN_PROGRESS");
    expect((await jobStatus(cfg, "job-1")).status).toBe("COMPLETED");
    // A clause: runsync says it's still going, the status is polled until the clip is there.
    const clip = await speakClip(cfg, { bundle_key: "live-face/x/abc123.tar.gz", pcm: Buffer.alloc(4800), rate: 24_000, start_frame: 127 });
    expect(clip).toMatchObject({ video_b64: "AAAA", frames: 50, next_frame: 177 });
    const sync = asked.find((a) => a.url.includes("/runsync"))!;
    expect(sync.body?.input).toMatchObject({ op: "speak", bundle_key: "live-face/x/abc123.tar.gz", audio_format: "pcm16", rate: 24_000, start_frame: 127, fps: 25 });
    expect(asked.filter((a) => a.url.includes("/status/job-2")).length).toBe(2);
    // The worker's own failure, and a clip that never comes (cancelled at the deadline).
    fakeRunpod({ clip: "failed" });
    await expect(speakClip(cfg, { bundle_key: "k", pcm: Buffer.alloc(2), rate: 24_000 })).rejects.toThrow(/clause longer/);
    const slow = fakeRunpod({ clip: "never" });
    await expect(speakClip(cfg, { bundle_key: "k", pcm: Buffer.alloc(2), rate: 24_000 }, { timeoutMs: 5 })).rejects.toThrow(/no clip within/);
    expect(slow.some((a) => a.url.includes("/cancel/job-2"))).toBe(true);
    await expect(startPrepare({ key: "wrong", endpoint: "ep-1" }, { id: "c1", loop: Buffer.from("x") })).rejects.toThrow(/401/);
  });

  it("is built from the kit's idle loop, followed until the bundle is there, and then tells a call clips will come", async () => {
    const id = await withKit();
    fakeRunpod();
    // No loop yet: nothing to build from.
    expect(await buildLiveFace(t.db, id, BASE_URL)).toMatchObject({ ok: false, status: 409, error: "no_kit" });
    const loop = await withLoop(id);
    const asked = fakeRunpod();
    expect(await buildLiveFace(t.db, id, BASE_URL)).toEqual({ ok: true, face_id: "job-1", status: "making" });
    expect(asked[0].body?.input).toMatchObject({ op: "prepare", id, loop_b64: loop.toString("base64") });
    expect(await liveFaceState(t.db, id, BASE_URL)).toMatchObject({ provider: "musetalk", provider_face_id: "job:job-1", status: "making" });
    expect(await buildLiveFace(t.db, id, BASE_URL)).toEqual({ ok: true, face_id: "job:job-1", status: "making" });
    expect(await liveFaceSession(t.db, id, BASE_URL, { admin: true })).toBeNull();
    expect(await liveFaceClips(t.db, id, BASE_URL, { admin: true })).toBeNull();
    // Followed: in progress, then done, and the bundle's key takes the job's place.
    expect(await collectLiveFaces(t.db, process.env, id)).toBe(0);
    await agePoll();
    expect(await collectLiveFaces(t.db, process.env, id)).toBe(0);
    await agePoll();
    expect(await collectLiveFaces(t.db, process.env, id)).toBe(1);
    expect(await liveFaceState(t.db, id, BASE_URL)).toMatchObject({ status: "ready", provider_face_id: "live-face/x/abc123.tar.gz" });
    const before = asked.length;
    expect(await liveFaceSession(t.db, id, BASE_URL, { admin: false })).toEqual({ provider: "musetalk", px: 624 });
    // A session warms a worker up, and a turn gets what it needs to ask for clips.
    expect(asked.slice(before).some((a) => a.body?.input?.op === "warm")).toBe(true);
    expect(await liveFaceClips(t.db, id, BASE_URL, { admin: false })).toEqual({ provider: "musetalk", runpod: { key: "placeholder-runpod", endpoint: "ep-1" }, bundle_key: "live-face/x/abc123.tar.gz" });
    vi.stubEnv("LIVE_FACE_PROVIDER", "musetalk:admins");
    expect(await liveFaceClips(t.db, id, BASE_URL, { admin: false })).toBeNull();
    expect(await liveFaceClips(t.db, id, BASE_URL, { admin: true })).not.toBeNull();
    // Simli's face for the same character is another row: switching the provider back shows none built there.
    vi.stubEnv("LIVE_FACE_PROVIDER", "simli");
    expect(await liveFaceState(t.db, id, BASE_URL)).toBeNull();
  });

  it("says why it can't: the worker found no face, or the setting lacks its key or endpoint", async () => {
    const id = await withKit();
    await withLoop(id);
    fakeRunpod({ status: ["FAILED"] });
    expect(await buildLiveFace(t.db, id, BASE_URL)).toMatchObject({ ok: true, status: "making" });
    await agePoll();
    expect(await collectLiveFaces(t.db, process.env, id)).toBe(0);
    expect(await liveFaceState(t.db, id, BASE_URL)).toMatchObject({ status: "failed", error: expect.stringMatching(/couldn't build it: no face found/) });
    // A failed one can be asked for again.
    fakeRunpod();
    expect(await buildLiveFace(t.db, id, BASE_URL)).toMatchObject({ ok: true, status: "making" });
    vi.stubEnv("LIVE_FACE_ENDPOINT", "");
    expect(await buildLiveFace(t.db, id, BASE_URL)).toMatchObject({ ok: false, status: 409, error: "not_set_up", message: expect.stringMatching(/RUNPOD_API_KEY and LIVE_FACE_ENDPOINT/) });
    expect(await collectLiveFaces(t.db, process.env)).toBe(0);
  });

  it("gives a live call's start the word that clips will come, and the end keeps the face's seconds under musetalk", async () => {
    const raw = newUserCookie();
    const me = userIdOf(raw);
    const id = await withKit(raw);
    await withLoop(id);
    fakeRunpod({ status: ["COMPLETED"] });
    setDeepgramFetchForTests(async () => Response.json({ access_token: "dg-token", expires_in: 30 }));
    const cookie = `${signedInCookie(me)}; bz_adult=1`;
    await grantPlan(t.db, me, "companion", "initial", { subscriptionId: "sub_live_face_mt" });
    const opened = (await (await openRoute(new Request(`${BASE_URL}/api/companion`, { method: "POST", headers: { "content-type": "application/json", cookie }, body: JSON.stringify({ character_id: id }) }))).json()) as { thread_id: string };
    const live = (body: unknown) => liveRoute(new Request(`${BASE_URL}/api/companion/${opened.thread_id}/live`, { method: "POST", headers: { "content-type": "application/json", cookie }, body: JSON.stringify(body) }), { params: Promise.resolve({ id: opened.thread_id }) });
    expect(await buildLiveFace(t.db, id, BASE_URL)).toMatchObject({ ok: true });
    await agePoll();
    expect(await collectLiveFaces(t.db, process.env, id)).toBe(1);
    const r = (await (await live({ action: "start" })).json()) as { call: { id: string }; face: unknown };
    expect(r.face).toEqual({ provider: "musetalk", px: 624 });
    const end = await live({ action: "end", call_id: r.call.id, seconds: 60, face: "musetalk", face_seconds: 41 });
    expect(end.status).toBe(200);
    expect((await t.db.query<{ face_provider: string; face_seconds: number }>(`select face_provider, face_seconds from companion_live_calls where id = $1`, [r.call.id])).rows[0]).toEqual({ face_provider: "musetalk", face_seconds: 41 });
  });
});
