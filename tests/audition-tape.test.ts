import { readFileSync } from "node:fs";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as tapeFileGet } from "@/app/api/audition-tape/[id]/[file]/route";
import { GET as statusGet } from "@/app/api/admin/audition-tapes/route";
import { GET as panelGet, POST as panelPost } from "@/app/api/characters/[id]/tape/route";
import { setModerationFetchForTests } from "@/lib/adult/moderation";
import { saveAdultSettings } from "@/lib/adult/settings";
import { claimAdmin } from "@/lib/admins";
import { recordAsset, reviewAsset } from "@/lib/assets";
import { collectTape, holdTapeBudget, settleTapeBudget, startTape, TAPE_MODEL, TAPE_TIMEOUT_MS, tapeInput, tapeParts, tapePrompt, type TapeTools } from "@/lib/audition-tape";
import { newestTape, tapeCaption, tapeCost, tapeLineFor, tapeSpent, tapeState, tapeWords, tapesOpenTo } from "@/lib/audition-tape-read";
import { tapeBannerPng } from "@/lib/audition-tape-banner";
import { TAPE_MAX_CHARS, TAPE_TOKENS, tapePrice } from "@/lib/audition-tape-shared";
import { loadCharacter } from "@/lib/character";
import { setDeepgramFetchForTests } from "@/lib/companion-live";
import { LIVE_AUDIO_RATE } from "@/lib/companion-live-shared";
import { wavOf } from "@/lib/date-film-wav";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { english } from "@/lib/i18n/translate";
import { FAL_QUEUE, falCheck, setRendererFetchForTests } from "@/lib/live-face/renderers";
import { overlayVideo, runFfmpeg, videoInfo } from "@/lib/media-tools/ffmpeg";
import { api, BASE_URL, signedInCookie, startTestDb, TEST_SESSION_SECRET, validCharacter } from "./helpers";

vi.mock("@/lib/sets", async (orig) => ({ ...((await orig()) as object), inBackground: () => {} }));

// Audition tapes (lib/audition-tape.ts): a talking clip of a person's own character, queued at a video model (faked),
// collected by whoever asks next, checked, branded and kept; a first one free, the rest for tokens, under dollar ceilings.
let t: Awaited<ReturnType<typeof startTestDb>>;
/** A real two-second clip with sound, for the tests that run ffmpeg itself. */
let REAL_MP4: Buffer;
beforeAll(async () => {
  t = await startTestDb();
  const { files } = await runFfmpeg({
    args: ["-f", "lavfi", "-i", "testsrc2=duration=2:size=240x426:rate=12", "-f", "lavfi", "-i", "sine=frequency=440:duration=2", "-shortest", "-pix_fmt", "yuv420p", "-c:v", "libx264", "-c:a", "aac", "-y", "clip.mp4"],
    inputs: {},
    outputs: ["clip.mp4"],
  });
  REAL_MP4 = files["clip.mp4"];
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
  vi.stubEnv("DEEPGRAM_API_KEY", "placeholder-deepgram");
  await saveAdultSettings(t.db, { fal_key: "placeholder-fal", venice_key: "placeholder-venice" });
  setDeepgramFetchForTests(async () => new Response(new Uint8Array(wavOf(Buffer.alloc(LIVE_AUDIO_RATE * 2 * 3), LIVE_AUDIO_RATE))));
  checkSays("CLOTHED");
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  setRendererFetchForTests(null);
  setDeepgramFetchForTests(null);
  setModerationFetchForTests(null);
});

const PNG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4]);
const MP4 = Buffer.from("ftypisom-not-really-an-mp4");
const TOOLS: TapeTools = { frames: async () => [PNG, PNG, PNG], brand: async (mp4) => Buffer.concat([mp4, Buffer.from("+banner")]) };

/** What the show's picture check answers for every frame from now on. */
function checkSays(clothing: string, opts: { age?: string; down?: boolean } = {}) {
  setModerationFetchForTests(async () => (opts.down ? new Response("down", { status: 503 }) : Response.json({ choices: [{ message: { content: JSON.stringify({ clothing, age: opts.age ?? "ADULTS" }) } }] })));
}

/** A stand-in for fal's queue: what was asked of it, and a job that is done (or failed) when the test says so. */
function fal(opts: { mp4?: Buffer } = {}) {
  const job = { done: false, error: null as string | null, submitted: [] as Record<string, unknown>[], cancelled: 0, statusAsks: 0 };
  const status = `${FAL_QUEUE}/alibaba/wan-3.0/requests/job-1/status`;
  const response = `${FAL_QUEUE}/alibaba/wan-3.0/requests/job-1`;
  setRendererFetchForTests(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url === `${FAL_QUEUE}/${TAPE_MODEL}` && init?.method === "POST") {
      job.submitted.push(JSON.parse(String(init.body)));
      return Response.json({ request_id: "job-1", status_url: status, response_url: response });
    }
    if (url === status) {
      job.statusAsks += 1;
      return Response.json({ status: job.done ? "COMPLETED" : "IN_PROGRESS" });
    }
    if (url === `${response}/cancel`) {
      job.cancelled += 1;
      return Response.json({});
    }
    if (url === response) return job.error ? new Response(JSON.stringify({ detail: job.error }), { status: 422 }) : Response.json({ video: { url: "https://fal.media/files/tape.mp4" }, seed: 1, duration: 10 });
    if (url === "https://fal.media/files/tape.mp4") return new Response(new Uint8Array(opts.mp4 ?? MP4), { headers: { "content-type": "video/mp4" } });
    return new Response("not found", { status: 404 });
  });
  return job;
}

const tokens = (uid: string, n: number) => t.db.query(`insert into token_grants (id, user_id, episodes, granted_by) values ($1, $2, $3, 'test')`, [crypto.randomUUID(), uid, n]);
const tokensUsed = async (uid: string) => Number((await t.db.query<{ used: number }>(`select used from pack_episode_usage where user_id = $1`, [uid])).rows[0]?.used ?? 0);

/** A person and their character, with an approved portrait or not. */
async function creator(face = true, sheet: Record<string, unknown> = {}) {
  const uid = crypto.randomUUID();
  const cookie = signedInCookie(uid);
  const res = await api.createCharacter(validCharacter({ name: `Pia ${uid.slice(0, 6)}`, ...sheet }), cookie);
  const id = (await res.json()).id as string;
  if (face) {
    const a = await recordAsset(t.db, { character_id: id, kind: "portrait", source_type: "generated", source_model: "test", url: `data:image/png;base64,${PNG.toString("base64")}`, content_rating: "pg" });
    await reviewAsset(t.db, a, "approved");
  }
  return { uid, cookie, id };
}

const start = (me: { uid: string; id: string }, input: { seconds: 10 | 20; words?: string } = { seconds: 10 }, env: Record<string, string | undefined> = process.env) => startTape(t.db, { userId: me.uid }, me.id, input, BASE_URL, env);
const rowOf = async (id: string) => (await t.db.query<Record<string, unknown>>(`select * from audition_tapes where id = $1`, [id])).rows[0];

describe("what a tape says", () => {
  const sheet = (traits: string[], want: string, name = "Teo Brandt") => ({ name, persona: { traits, want } });

  it("is their name, three words for themselves and what they want, and never the dealbreaker", () => {
    const line = tapeLineFor(sheet(["Charming", "vain.", "quick"], "a partner who leads back"), 20);
    expect(line).toBe("Hi, I'm Teo. Three words for me: charming, vain, quick. What I want? A partner who leads back. So, who's taking me on a date?");
    expect(tapeLineFor(sheet(["charming", "vain", "quick"], "a partner who leads back"), 10)).toBe("Hi, I'm Teo. Three words for me: charming, vain, quick. What I want? A partner who leads back.");
  });

  it("always fits the take, down to their name alone", () => {
    const long = "someone who will read every single footnote of every book I have ever loved and then argue with me about them for hours on end";
    for (const seconds of [10, 20] as const) {
      const line = tapeLineFor(sheet(["bookish", "stubborn", "kind"], long), seconds);
      expect(line.length).toBeLessThanOrEqual(TAPE_MAX_CHARS[seconds]);
      expect(line.startsWith("Hi, I'm Teo.")).toBe(true);
    }
    expect(tapeLineFor(sheet([], ""), 10)).toBe("Hi, I'm Teo. So, who's taking me on a date?");
  });

  it("skips a version the PG check turns down", () => {
    const line = tapeLineFor(sheet(["sweet", "funny", "calm"], "someone good in bed"), 10);
    expect(line).not.toContain("in bed");
    expect(line).toContain("Three words for me");
  });

  it("takes an owner's own words when they fit and are PG", () => {
    expect(tapeWords("  Hello,   \"friends\" of the show!  ", 10)).toEqual({ ok: true, line: "Hello, 'friends' of the show!" });
    expect(tapeWords("Hi.", 10).ok).toBe(false);
    expect(tapeWords("x".repeat(TAPE_MAX_CHARS[10] + 1), 10).ok).toBe(false);
    expect(tapeWords("x ".repeat(100).trim(), 20).ok).toBe(true);
    expect(tapeWords("I am very good in bed, ask anyone.", 10).ok).toBe(false);
  });

  it("cuts the line across the shots at sentence ends", () => {
    expect(tapeParts("One. Two. Three. Four.", 2)).toEqual(["One. Two.", "Three. Four."]);
    expect(tapeParts("Just the one sentence here", 2)).toEqual(["Just the one sentence here", ""]);
    const four = tapeParts("Hi, I'm Teo. Three words for me: charming, vain, quick. What I want? A partner who leads back. So, who's taking me on a date?", 4);
    expect(four).toHaveLength(4);
    expect(four.join(" ")).toBe("Hi, I'm Teo. Three words for me: charming, vain, quick. What I want? A partner who leads back. So, who's taking me on a date?");
    expect(four.every(Boolean)).toBe(true);
  });
});

describe("what the model is told", () => {
  it("is the casting studio, the portrait kept, a shot every five seconds and the line in quotes", async () => {
    const c = (await loadCharacter(t.db, HOUSE_CHARACTERS[0].id))!;
    const prompt = tapePrompt(c, "Hello there. Vote for me.", 10, true);
    expect(prompt).toContain("casting tape for a dating show");
    expect(prompt).toContain("exactly as in Image 1");
    expect(prompt).toContain('Shot 1 [0-5s]');
    expect(prompt).toContain('Shot 2 [5-10s]');
    expect(prompt).toContain('They say: "Hello there." Voice timbre reference Audio 1.');
    expect(prompt).toContain('They say: "Vote for me."');
    expect(prompt).toContain("No subtitles");
    expect(tapePrompt(c, "Hello there.", 20, false)).not.toContain("Audio 1");
    expect(tapePrompt(c, "Hello there.", 20, false)).toContain("Shot 4 [15-20s]");
    // The dealbreaker is the quiz's answer: it never reaches a public clip's prompt.
    expect(prompt).not.toContain(c.dealbreaker);
  });

  it("goes as a 9:16 480p clip of the take's length, the prompt left as written", () => {
    expect(tapeInput({ prompt: "p", face: "data:image/png;base64,AA", voice: "data:audio/wav;base64,BB", seconds: 20 })).toEqual({
      prompt: "p",
      reference_image_urls: ["data:image/png;base64,AA"],
      reference_audio_urls: ["data:audio/wav;base64,BB"],
      resolution: "480p",
      aspect_ratio: "9:16",
      duration: 20,
      audio: true,
      enable_prompt_expansion: false,
    });
    expect(tapeInput({ prompt: "p", face: "f", voice: null, seconds: 10 })).not.toHaveProperty("reference_audio_urls");
  });

  it("says where to vote, that it's a contest entry and that it's AI-made", () => {
    expect(tapeCaption("Pia", { NEXT_PUBLIC_SITE_URL: "https://botchelor.com" })).toContain("#contest");
    expect(tapeCaption("Pia")).toMatch(/Vote at .+\/casting #BotchelorCasting #contest #AImade$/);
  });
});

describe("the ceilings", () => {
  it("hold a pool's day and month, and settle to what was spent", async () => {
    // Fixed days, so the clock is pinned to the first of them (tests/clock-pins.test.ts).
    vi.useFakeTimers({ now: new Date("2026-12-03T10:00:00Z"), toFake: ["Date"] });
    const now = new Date();
    const env = { AUDITION_TAPE_FREE_DAY_USD: "1", AUDITION_TAPE_FREE_MONTH_USD: "1.5" };
    const a = await holdTapeBudget(t.db, "free", 0.5, now, env);
    const b = await holdTapeBudget(t.db, "free", 0.5, now, env);
    expect(a && b).toBeTruthy();
    // The day is full.
    expect(await holdTapeBudget(t.db, "free", 0.5, now, env)).toBeNull();
    // The paid pool has its own.
    expect(await holdTapeBudget(t.db, "paid", 1, now, env)).toBeTruthy();
    // A take that was never made gives its hold back.
    await settleTapeBudget(t.db, b!, 0);
    expect((await tapeSpent(t.db, now)).free).toEqual({ today: 0.5, month: 0.5, items: 1 });
    // The month: another day has room for one more, not two.
    const next = new Date("2026-12-04T10:00:00Z");
    expect(await holdTapeBudget(t.db, "free", 0.5, next, env)).toBeTruthy();
    expect(await holdTapeBudget(t.db, "free", 0.5, next, env)).toBeTruthy();
    expect(await holdTapeBudget(t.db, "free", 0.5, new Date("2026-12-05T10:00:00Z"), env)).toBeNull();
    // Nothing fits a pool turned off.
    expect(await holdTapeBudget(t.db, "free", 0.5, new Date("2027-01-02T10:00:00Z"), { AUDITION_TAPE_FREE_DAY_USD: "0" })).toBeNull();
  });

  it("read the switch", () => {
    expect(tapesOpenTo({})).toBe("everyone");
    expect(tapesOpenTo({ AUDITION_TAPES: "0" })).toBe("nobody");
    expect(tapesOpenTo({ AUDITION_TAPES: "admins" })).toBe("admins");
  });
});

describe("filming a tape", () => {
  it("is free the first time: queued with the portrait and a voice sample, then collected, checked, branded and kept", async () => {
    const me = await creator();
    const job = fal();
    const r = await start(me);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.tape).toMatchObject({ status: "making", seconds: 10, free: true, tokens: 0, url: null });
    expect(job.submitted).toHaveLength(1);
    expect(job.submitted[0]).toMatchObject({ resolution: "480p", aspect_ratio: "9:16", duration: 10, audio: true });
    expect((job.submitted[0].reference_image_urls as string[])[0]).toMatch(/^data:image\//);
    expect((job.submitted[0].reference_audio_urls as string[])[0]).toMatch(/^data:audio\/wav;base64,/);
    expect(String(job.submitted[0].prompt)).toContain(`They say: "Hi, I'm Pia.`);
    expect((await tapeSpent(t.db)).free).toMatchObject({ today: 0.5, items: 1 });

    // Not done yet: still in the making, and the row is free for the next ask.
    expect((await collectTape(t.db, r.tape.id, process.env, new Date(), TOOLS))?.status).toBe("making");
    job.done = true;
    const done = await collectTape(t.db, r.tape.id, process.env, new Date(), TOOLS);
    expect(done).toMatchObject({ status: "ready", url: `/api/audition-tape/${r.tape.id}/tape.mp4` });
    const row = await rowOf(r.tape.id);
    expect(row.cost_usd).toBe(0.5);
    expect(Buffer.from(row.data as Buffer).includes(Buffer.from("+banner"))).toBe(true);
    expect((await tapeSpent(t.db)).free).toMatchObject({ today: 0.5, items: 1 });
    // Their owner hears, once.
    const notes = (await t.db.query<{ title: string; link: string }>(`select title, link from notifications where user_id = $1`, [me.uid])).rows;
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ link: `/characters/${me.id}#tape` });
    expect(notes[0].title).toContain("audition tape is ready");
    expect(await newestTape(t.db, me.id)).toMatchObject({ id: r.tape.id, seconds: 10 });
    // Collecting again changes nothing.
    await collectTape(t.db, r.tape.id, process.env, new Date(), TOOLS);
    expect((await t.db.query(`select 1 from notifications where user_id = $1`, [me.uid])).rows).toHaveLength(1);
  });

  it("costs tokens after the free one, and gives them back when the model fails", async () => {
    const me = await creator();
    const job = fal();
    const first = await start(me);
    job.done = true;
    if (first.ok) await collectTape(t.db, first.tape.id, process.env, new Date(), TOOLS);
    // No tokens: refused, and nothing held.
    const broke = await start(me, { seconds: 20 });
    expect(broke).toMatchObject({ ok: false, status: 402, error: "needs_tokens" });
    expect((await tapeSpent(t.db)).paid).toMatchObject({ today: 0, items: 0 });
    await tokens(me.uid, 5);
    job.done = false;
    const second = await start(me, { seconds: 20, words: "I have practised this in the mirror for a week. Please clap." });
    expect(second.ok && second.tape).toMatchObject({ status: "making", seconds: 20, free: false, tokens: TAPE_TOKENS[20], own_words: true });
    expect(await tokensUsed(me.uid)).toBe(TAPE_TOKENS[20]);
    expect((await tapeSpent(t.db)).paid).toMatchObject({ today: 1, items: 1 });
    expect(String(job.submitted[1].prompt)).toContain("I have practised this in the mirror for a week.");
    // The job fails at the model: the take ends, the tokens and the ceiling come back.
    job.done = true;
    job.error = "The combined duration of reference audio must not exceed 15 seconds.";
    const ended = second.ok ? await collectTape(t.db, second.tape.id, process.env, new Date(), TOOLS) : null;
    expect(ended).toMatchObject({ status: "failed" });
    expect(ended?.problem).toContain("Your tokens are back");
    expect(await tokensUsed(me.uid)).toBe(0);
    expect((await tapeSpent(t.db)).paid).toMatchObject({ today: 0, items: 0 });
  });

  it("is one at a time a character, and only its owner's to film", async () => {
    const me = await creator();
    fal();
    expect((await start(me)).ok).toBe(true);
    expect(await start(me)).toMatchObject({ ok: false, status: 409, error: "tape_in_progress" });
    const other = { uid: crypto.randomUUID(), id: me.id };
    expect(await start(other)).toMatchObject({ ok: false, status: 404 });
    expect(await tapeState(t.db, other.uid, me.id)).toBeNull();
  });

  it("needs an approved portrait, a PG sheet and words that fit the show", async () => {
    fal();
    const faceless = await creator(false);
    expect(await start(faceless)).toMatchObject({ ok: false, status: 409, error: "no_portrait" });
    expect((await tapeState(t.db, faceless.uid, faceless.id))?.blocked).toContain("portrait");
    const me = await creator();
    expect(await start(me, { seconds: 10, words: "I am very good in bed, ask anyone." })).toMatchObject({ ok: false, status: 422, error: "words_refused" });
    expect(await start(me, { seconds: 10, words: "x".repeat(200) })).toMatchObject({ ok: false, status: 422 });
    // Nothing was held or queued for any of them.
    expect((await tapeSpent(t.db)).free.items).toBe(0);
  });

  it("is refused by the picture check without being kept, and that uses the free one", async () => {
    const me = await creator();
    const job = fal();
    const r = await start(me);
    job.done = true;
    checkSays("NUDITY");
    const ended = r.ok ? await collectTape(t.db, r.tape.id, process.env, new Date(), TOOLS) : null;
    expect(ended).toMatchObject({ status: "refused", url: null });
    const row = r.ok ? await rowOf(r.tape.id) : {};
    expect(row.data).toBeNull();
    expect(row.object_key).toBeNull();
    // The model was paid, so the day's ceiling keeps it; the next take is tokens.
    expect((await tapeSpent(t.db)).free).toMatchObject({ today: 0.5 });
    const state = await tapeState(t.db, me.uid, me.id);
    expect(state?.free).toBe(false);
    expect(tapePrice(state!, 10)).toBe(TAPE_TOKENS[10]);
    expect(state?.tapes[0]).toMatchObject({ status: "refused" });
  });

  it("keeps nothing while the check can't run, and gives up once the take is too old", async () => {
    const me = await creator();
    const job = fal();
    const r = await start(me);
    if (!r.ok) throw new Error("not started");
    job.done = true;
    checkSays("CLOTHED", { down: true });
    expect((await collectTape(t.db, r.tape.id, process.env, new Date(), TOOLS))?.status).toBe("making");
    const late = new Date(Date.now() + TAPE_TIMEOUT_MS + 60_000);
    expect((await collectTape(t.db, r.tape.id, process.env, late, TOOLS))?.status).toBe("failed");
    expect((await rowOf(r.tape.id)).data).toBeNull();
    // A failed take doesn't use up the free one.
    expect((await tapeState(t.db, me.uid, me.id))?.free).toBe(true);
  });

  it("isn't filmed while the picture check can't answer: nothing is queued, held or charged", async () => {
    const me = await creator();
    const job = fal();
    await tokens(me.uid, 5);
    checkSays("CLOTHED", { down: true });
    for (const seconds of [10, 20] as const) {
      const r = await start(me, { seconds });
      // A 409, not a 503: the hosting swaps a 503 for its own 504 page, and the words above never arrive (2026-11-30).
      expect(r).toMatchObject({ ok: false, status: 409, error: "check_down" });
      expect(!r.ok && r.message).toContain("Nothing was charged");
    }
    expect(job.submitted).toHaveLength(0);
    expect((await t.db.query(`select 1 from audition_tapes`)).rows).toHaveLength(0);
    const spent = await tapeSpent(t.db);
    expect(spent.free).toMatchObject({ today: 0, items: 0 });
    expect(spent.paid).toMatchObject({ today: 0, items: 0 });
    expect(await tokensUsed(me.uid)).toBe(0);
    expect((await tapeState(t.db, me.uid, me.id))?.free).toBe(true);
    // Nor does it count against the connection's free takes: that limit isn't even asked.
    let asked = 0;
    const limited = { userId: me.uid, overFreeLimit: async () => (asked += 1) > 0 };
    expect(await startTape(t.db, limited, me.id, { seconds: 10 }, BASE_URL)).toMatchObject({ ok: false, error: "check_down" });
    expect(asked).toBe(0);
    // The check is back: it films.
    checkSays("CLOTHED");
    expect((await start(me)).ok).toBe(true);
    expect(job.submitted).toHaveLength(1);
  });

  it("says no in a status that arrives: the paid ceiling is a 429 and a model that won't take the job a 409, never a 5xx", async () => {
    // The hosting swaps an app's 502, 503 or 504 for its own page (docs/hosting.md), so those words would never be read.
    const me = await creator();
    await tokens(me.uid, 10);
    // A 20-second take is paid (the free one is ten seconds); the paid pool's day is smaller than one take.
    const full = await start(me, { seconds: 20 }, { ...process.env, AUDITION_TAPE_DAY_USD: "0.5" });
    expect(full).toMatchObject({ ok: false, status: 429, error: "busy" });
    expect(await tokensUsed(me.uid)).toBe(0);
    // The model refuses the job as it's queued: the take is ended, and the tokens and the ceiling come back.
    setRendererFetchForTests(async () => new Response(JSON.stringify({ detail: "no capacity" }), { status: 500 }));
    const refused = await start(me, { seconds: 20 });
    expect(refused).toMatchObject({ ok: false, status: 409, error: "not_queued" });
    expect(!refused.ok && refused.message).toContain("Nothing was charged");
    expect(await tokensUsed(me.uid)).toBe(0);
    expect((await tapeSpent(t.db)).paid).toMatchObject({ today: 0, items: 0 });
    // The route hands the status on as it is: a 409 with the words, for the panel to show.
    checkSays("CLOTHED", { down: true });
    const res = await panelPost(new Request(`${BASE_URL}/api/characters/${me.id}/tape`, { method: "POST", headers: { cookie: me.cookie, origin: BASE_URL, "content-type": "application/json" }, body: JSON.stringify({ seconds: 10 }) }), { params: Promise.resolve({ id: me.id }) });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: "check_down", message: expect.stringContaining("Nothing was charged") });
    // Every refusal this module can give is a 4xx (the type says so too).
    const src = readFileSync(new URL("../lib/audition-tape.ts", import.meta.url), "utf8");
    expect(src.match(/fail\((\d{3}),/g)?.every((m) => m.startsWith("fail(4"))).toBe(true);
  });

  it("isn't filmed from a portrait the picture check doesn't read as PG, or as an adult", async () => {
    const me = await creator();
    const job = fal();
    for (const [clothing, age] of [["REVEALING", "ADULTS"], ["SWIMWEAR", "ADULTS"], ["NUDITY", "ADULTS"], ["CLOTHED", "MINOR"], ["CLOTHED", "UNSURE"]] as const) {
      checkSays(clothing, { age });
      const r = await start(me);
      expect(r).toMatchObject({ ok: false, status: 409, error: "portrait_not_pg" });
      expect(!r.ok && r.message).toContain("Give them a new portrait");
    }
    expect(job.submitted).toHaveLength(0);
    expect((await tapeSpent(t.db)).free).toMatchObject({ today: 0, items: 0 });
    expect((await tapeState(t.db, me.uid, me.id))?.free).toBe(true);
  });

  it("cancels a take the model never finishes", async () => {
    const me = await creator();
    const job = fal();
    const r = await start(me);
    if (!r.ok) throw new Error("not started");
    const late = new Date(Date.now() + TAPE_TIMEOUT_MS + 60_000);
    expect((await collectTape(t.db, r.tape.id, process.env, late, TOOLS))?.status).toBe("failed");
    expect(job.cancelled).toBe(1);
    expect((await tapeSpent(t.db)).free).toMatchObject({ today: 0, items: 0 });
  });

  it("is collected by one request at a time", async () => {
    const me = await creator();
    const job = fal();
    const r = await start(me);
    if (!r.ok) throw new Error("not started");
    job.done = true;
    let entered = 0;
    let letGo: () => void = () => {};
    const gate = new Promise<void>((ok) => (letGo = ok));
    const slow: TapeTools = {
      frames: async () => {
        entered += 1;
        await gate;
        return [PNG];
      },
      brand: TOOLS.brand,
    };
    const one = collectTape(t.db, r.tape.id, process.env, new Date(), slow);
    await vi.waitFor(() => expect(entered).toBe(1));
    // A second ask meanwhile sees it still in the making and touches nothing.
    const asksBefore = job.statusAsks;
    expect((await collectTape(t.db, r.tape.id, process.env, new Date(), slow))?.status).toBe("making");
    expect(job.statusAsks).toBe(asksBefore);
    letGo();
    expect((await one)?.status).toBe("ready");
    expect(entered).toBe(1);
  });

  it("stops at the free pool's ceiling and at the connection's limit", async () => {
    fal();
    const a = await creator();
    const env = { ...process.env, AUDITION_TAPE_FREE_DAY_USD: "0.5" };
    expect((await start(a, { seconds: 10 }, env)).ok).toBe(true);
    const b = await creator();
    expect(await start(b, { seconds: 10 }, env)).toMatchObject({ ok: false, status: 429, error: "free_gone" });
    expect((await tapeState(t.db, b.uid, b.id, english, env))?.free).toBe(false);
    const c = await creator();
    expect(await startTape(t.db, { userId: c.uid, overFreeLimit: async () => true }, c.id, { seconds: 10 }, BASE_URL)).toMatchObject({ ok: false, status: 429, error: "free_limit" });
  });

  it("can be switched off, or kept to admins, who film free and can film the house cast", async () => {
    const me = await creator();
    fal();
    expect(await start(me, { seconds: 10 }, { ...process.env, AUDITION_TAPES: "0" })).toMatchObject({ ok: false, status: 409, error: "tapes_off" });
    expect(await start(me, { seconds: 10 }, { ...process.env, AUDITION_TAPES: "admins" })).toMatchObject({ ok: false, status: 409, error: "tapes_off" });
    expect((await tapeState(t.db, me.uid, me.id, english, { ...process.env, AUDITION_TAPES: "admins" }))?.blocked).toContain("aren't being filmed");
    const admin = crypto.randomUUID();
    await claimAdmin(t.db, admin);
    const house = await startTape(t.db, { userId: admin }, HOUSE_CHARACTERS[0].id, { seconds: 20 }, BASE_URL, { ...process.env, AUDITION_TAPES: "admins" });
    expect(house.ok && house.tape).toMatchObject({ status: "making", seconds: 20, tokens: 0, free: false });
    expect((await tapeState(t.db, admin, HOUSE_CHARACTERS[0].id))?.admin).toBe(true);
  });

  it("only ever asks fal's own queue about a job", async () => {
    await expect(falCheck("k", { status_url: "https://elsewhere.example/status", response_url: `${FAL_QUEUE}/x` })).rejects.toThrow("not a fal.ai queue job");
  });
});

describe("the routes", () => {
  const params = (id: string) => ({ params: Promise.resolve({ id }) });
  const get = (id: string, cookie: string) => panelGet(new Request(`${BASE_URL}/api/characters/${id}/tape`, { headers: { cookie } }), params(id));
  const post = (id: string, body: unknown, cookie: string) =>
    panelPost(new Request(`${BASE_URL}/api/characters/${id}/tape`, { method: "POST", headers: { "content-type": "application/json", cookie, "x-forwarded-for": "203.0.113.9" }, body: JSON.stringify(body) }), params(id));
  const file = (id: string, opts: { range?: string; download?: boolean; name?: string } = {}) =>
    tapeFileGet(new Request(`${BASE_URL}/api/audition-tape/${id}/${opts.name ?? "tape.mp4"}${opts.download ? "?download=1" : ""}`, { headers: opts.range ? { range: opts.range } : {} }), { params: Promise.resolve({ id, file: opts.name ?? "tape.mp4" }) });

  it("film a real clip end to end: asked for, landed by the panel's next ask with ffmpeg's frames and banner, then served", async () => {
    const me = await creator();
    const job = fal({ mp4: REAL_MP4 });
    expect((await get(me.id, signedInCookie(crypto.randomUUID()))).status).toBe(404);
    const before = await (await get(me.id, me.cookie)).json();
    expect(before).toMatchObject({ blocked: null, free: true, making: null, tapes: [], prices: TAPE_TOKENS });
    expect(before.line).toContain("Hi, I'm Pia.");
    expect((await post(me.id, { seconds: 30 }, me.cookie)).status).toBe(422);
    const started = await post(me.id, { seconds: 10 }, me.cookie);
    expect(started.status).toBe(202);
    const making = (await started.json()).making;
    expect(making).toMatchObject({ status: "making" });
    expect((await file(making.id)).status).toBe(404);
    job.done = true;
    const after = await (await get(me.id, me.cookie)).json();
    expect(after.making).toBeNull();
    expect(after.tapes[0]).toMatchObject({ id: making.id, status: "ready" });
    expect(after.free).toBe(false);

    const whole = await file(making.id);
    expect(whole.status).toBe(200);
    expect(whole.headers.get("content-type")).toBe("video/mp4");
    expect(whole.headers.get("cache-control")).toBe("public, max-age=3600");
    const bytes = Buffer.from(await whole.arrayBuffer());
    // The kept clip is a real video the size it was filmed at, with its sound, and no longer the model's own file (the banner is on it).
    expect(await videoInfo(bytes)).toMatchObject({ w: 240, h: 426, audio: true });
    expect(bytes.equals(REAL_MP4)).toBe(false);
    const part = await file(making.id, { range: "bytes=0-99" });
    expect(part.status).toBe(206);
    expect(part.headers.get("content-range")).toBe(`bytes 0-99/${bytes.length}`);
    const saved = await file(making.id, { download: true });
    expect(saved.headers.get("content-disposition")).toMatch(/^attachment; filename="pia-[a-z0-9]+-audition-tape\.mp4"$/);
    expect((await file(making.id, { name: "other.mp4" })).status).toBe(404);
  }, 60_000);

  it("show an admin what tapes have cost", async () => {
    const me = await creator();
    fal();
    await start(me);
    expect((await statusGet(new Request(`${BASE_URL}/api/admin/audition-tapes`, { headers: { cookie: me.cookie } }))).status).toBe(401);
    const admin = crypto.randomUUID();
    await claimAdmin(t.db, admin);
    const res = await statusGet(new Request(`${BASE_URL}/api/admin/audition-tapes`, { headers: { cookie: signedInCookie(admin) } }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ open_to: "everyone", model: TAPE_MODEL, free: { today: 0.5, ceilings: { day: 2, month: 20 } } });
    expect(body.latest[0]).toMatchObject({ character_id: me.id, status: "making", free: true });
  });
});

describe("the banner", () => {
  it("is laid over a clip without losing its sound or its size", async () => {
    const out = await overlayVideo(REAL_MP4, tapeBannerPng(), { width: 0.9, top: 0.075 });
    expect(await videoInfo(out)).toMatchObject({ w: 240, h: 426, audio: true });
    expect(out.equals(REAL_MP4)).toBe(false);
    expect(tapeCost(10)).toBe(0.5);
    expect(tapeCost(20)).toBe(1);
  }, 30_000);
});
