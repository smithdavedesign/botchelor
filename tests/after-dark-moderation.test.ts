import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { HIVE_VLM, setCheckFetchForTests, setCheckSleepForTests } from "@/lib/adult/check";
import { pauseHive } from "@/lib/adult/hive-limit";
import { adminCheckerOf, ALONE_QUESTION, aloneInPicture, checkMedia, checkReady, devModerationOff, mediaGate, setAdminCheckerDefaultForTests, setModerationFetchForTests, SIGHTENGINE_CHECK, UNFILTERED_NSFW_MAX, VENICE_CHAT } from "@/lib/adult/moderation";
import { DEFAULT_MODERATION, mergeModerationConfig, moderationConfigOf } from "@/lib/adult/moderation-config";
import { saveAdultSettings } from "@/lib/adult/settings";
import { claimAdmin } from "@/lib/admins";
import { startTestDb } from "./helpers";

// Which checker checks (lib/adult/moderation.ts; David, 2026-10-24: "Hive is a bottleneck, add an alternative … everything
// configurable"). Hive, Venice, Sightengine and the endpoint are all stubbed: no live calls.

describe("the checks' settings", () => {
  it("default to Hive as before, keep what parses, and refuse a bad value", () => {
    expect(DEFAULT_MODERATION).toMatchObject({ mode: "hive", alts: ["venice_vlm"], min_sources: 1, pg_via: "auto", vlm_model: "qwen3-vl-235b-a22b" });
    // Unset, an admin's own pictures go to the alternatives (production's default; the tests' setup holds them to Hive).
    expect(DEFAULT_MODERATION.admin_checker).toBeUndefined();
    setAdminCheckerDefaultForTests(null);
    expect(adminCheckerOf(DEFAULT_MODERATION)).toBe("alt");
    expect(adminCheckerOf({ ...DEFAULT_MODERATION, admin_checker: "same" })).toBe("same");
    setAdminCheckerDefaultForTests("same");
    expect(moderationConfigOf({ mode: "both", min_sources: 9 })).toMatchObject({ mode: "both", min_sources: 1 });
    expect(mergeModerationConfig(DEFAULT_MODERATION, { mode: "hive_then_alt" }).mode).toBe("hive_then_alt");
    expect(() => mergeModerationConfig(DEFAULT_MODERATION, { endpoint_url: "http://plain" })).toThrow();
  });
});

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubEnv("SESSION_SECRET", "a-test-session-secret-that-is-long-enough-0123456789");
  setCheckSleepForTests(async () => {});
  await saveAdultSettings(t.db, { venice_key: "placeholder-venice", hive_key: "placeholder-hive" });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  setCheckFetchForTests(null);
  setCheckSleepForTests(null);
  setModerationFetchForTests(null);
});

const PIC = { base64: Buffer.from([137, 80, 78, 71]).toString("base64"), mime: "image/png" };
const answer = (a: string) => ({ choices: [{ message: { role: "assistant", content: JSON.stringify({ answer: a }) } }] });
const mod = (nsfw: number) => ({ output: [{ classes: [{ class: "yes_child_present", value: 0.01 }, { class: "no_child_present", value: 0.99 }, { class: "general_nsfw", value: nsfw }] }] });
/** Hive, answering (or 429 every time). */
function hive(opts: { age?: string; down?: boolean; nsfw?: number } = {}) {
  const calls: string[] = [];
  setCheckFetchForTests(async (input: RequestInfo | URL) => {
    calls.push(String(input) === HIVE_VLM ? "vlm" : "moderation");
    if (opts.down) return new Response(JSON.stringify({ message: "Too Many Requests" }), { status: 429 });
    return Response.json(String(input) === HIVE_VLM ? answer(opts.age ?? "ADULTS") : mod(opts.nsfw ?? 0.4));
  });
  return calls;
}
/** The alternatives: Venice's chat, Sightengine, the endpoint. */
function alts(opts: { venice?: string | number; sightengine?: unknown; endpoint?: string } = {}) {
  const calls: { url: string; body: unknown }[] = [];
  setModerationFetchForTests(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, body: typeof init?.body === "string" ? JSON.parse(init.body) : init?.body });
    if (url === VENICE_CHAT) return typeof opts.venice === "number" ? new Response("no", { status: opts.venice }) : Response.json(answer(opts.venice ?? "ADULTS"));
    if (url.startsWith(SIGHTENGINE_CHECK)) return Response.json(opts.sightengine ?? { status: "success", faces: [{ attributes: { age: { minor: 0.02 } } }], artificial_faces: [] });
    return Response.json({ answer: opts.endpoint ?? "ADULTS" });
  });
  return calls;
}

describe("checkMedia", () => {
  it("in hive mode is Hive alone, as before", async () => {
    const h = hive();
    const a = alts();
    expect(await checkMedia(t.db, PIC, "image")).toMatchObject({ ok: true, nsfw: 0.4 });
    expect(h).toEqual(["moderation", "vlm"]);
    expect(a).toHaveLength(0);
  });

  it("in hive_then_alt asks the Venice vision model only when Hive gives no verdict, and keeps Hive's own refusals", async () => {
    await saveAdultSettings(t.db, { moderation: { mode: "hive_then_alt" } });
    hive({ age: "MINOR" });
    const a = alts();
    expect(await checkMedia(t.db, PIC, "image")).toMatchObject({ ok: false, reason: "age check: MINOR" });
    expect(a).toHaveLength(0);
    // Hive paused: the vision model checks, with the age question held to three answers.
    await pauseHive(t.db, "test");
    hive();
    expect(await checkMedia(t.db, PIC, "image")).toMatchObject({ ok: true, via: ["venice_vlm"] });
    const sent = a[0].body as { model: string; response_format: { json_schema: { name: string } }; messages: { content: { type: string }[] }[] };
    expect(sent.model).toBe("qwen3-vl-235b-a22b");
    expect(sent.response_format.json_schema.name).toBe("age_check");
    expect(sent.messages[0].content.map((c) => c.type)).toEqual(["text", "image_url"]);
    alts({ venice: "UNSURE" });
    expect(await checkMedia(t.db, PIC, "keyframe")).toMatchObject({ ok: false, reason: "age check (Venice): UNSURE" });
    // A video waits for Hive.
    expect((await checkMedia(t.db, PIC, "video")).ok).toBe(false);
  });

  it("in both mode needs Hive and every alternative to pass", async () => {
    await saveAdultSettings(t.db, { moderation: { mode: "both" } });
    hive();
    alts({ venice: "MINOR" });
    expect(await checkMedia(t.db, PIC, "image")).toMatchObject({ ok: false, reason: "age check (Venice): MINOR" });
    alts();
    expect(await checkMedia(t.db, PIC, "image")).toMatchObject({ ok: true, via: ["hive", "venice_vlm"] });
  });

  it("in alt mode never asks Hive; Sightengine's minor score and its unaged faces; the endpoint; min_sources", async () => {
    await saveAdultSettings(t.db, { moderation: { mode: "alt", alts: ["sightengine"], sightengine_user: "u1" }, sightengine_key: "placeholder-secret" });
    const h = hive();
    alts();
    expect(await checkMedia(t.db, PIC, "image")).toMatchObject({ ok: true, via: ["sightengine"] });
    alts({ sightengine: { status: "success", faces: [{ attributes: { age: { minor: 0.6 } } }] } });
    expect(await checkMedia(t.db, PIC, "image")).toMatchObject({ ok: false, reason: "age check (Sightengine): minor 0.60" });
    alts({ sightengine: { status: "success", faces: [], artificial_faces: [{}] } });
    expect((await checkMedia(t.db, PIC, "image")).ok).toBe(false);
    expect(h).toHaveLength(0);
    // Two checkers, both needed: one that can't run is no verdict.
    await saveAdultSettings(t.db, { moderation: { alts: ["venice_vlm", "endpoint"], endpoint_url: "https://age.example/check", min_sources: 2 } });
    alts({ venice: 500 });
    expect(await checkMedia(t.db, PIC, "image")).toMatchObject({ ok: false, reason: expect.stringMatching(/^the check couldn't run/) });
    alts();
    expect(await checkMedia(t.db, PIC, "image")).toMatchObject({ ok: true, via: ["venice_vlm", "endpoint"] });
  });

  it("sends the show's own pictures to the alternatives with the show's question when pg_via is alt", async () => {
    await saveAdultSettings(t.db, { moderation: { pg_via: "alt" } });
    const h = hive();
    const a = alts({ venice: "SAFE" });
    expect(await checkMedia(t.db, PIC, "set")).toMatchObject({ ok: true });
    expect((a[0].body as { response_format: { json_schema: { name: string } } }).response_format.json_schema.name).toBe("pg_check");
    alts({ venice: "UNSAFE" });
    expect((await checkMedia(t.db, PIC, "pg_image")).ok).toBe(false);
    expect(h).toHaveLength(0);
  });
});

describe("the show's own pictures by default (the audit, 2026-10-29: Hive's 100 a day went on backdrops and portraits)", () => {
  it("go to the alternatives when one is ready, Hive when none is; and a paused Hive doesn't stop them", async () => {
    const h = hive();
    alts({ venice: "SAFE" });
    expect(await checkMedia(t.db, PIC, "set")).toMatchObject({ ok: true });
    expect(h).toHaveLength(0);
    await pauseHive(t.db, "test");
    expect((await mediaGate(t.db, { pg: true })).ok).toBe(true);
    expect(await checkReady(t.db, { pg: true })).toBe(true);
    // No Venice key: Hive checks them, as before.
    await saveAdultSettings(t.db, { venice_key: "" });
    expect((await mediaGate(t.db, { pg: true })).ok).toBe(false);
    // Hive's way, and Hive is paused: it couldn't run (nothing sent to the alternatives).
    expect(await checkMedia(t.db, PIC, "set")).toMatchObject({ ok: false });
    expect(h).toHaveLength(0);
  });
});

describe("a show picture from an unfiltered source (Workers AI, PRD styles-and-storylines phase 1)", () => {
  it("must pass a question about nudity and sexual content on the alternatives", async () => {
    hive();
    alts({ venice: "SAFE" });
    expect(await checkMedia(t.db, PIC, "pg_image", { unfiltered: true })).toMatchObject({ ok: true, via: ["venice_vlm"] });
    alts({ venice: "UNSAFE" });
    expect(await checkMedia(t.db, PIC, "pg_image", { unfiltered: true })).toMatchObject({ ok: false, reason: "the show's check (Venice): UNSAFE" });
    // Sightengine only ages faces: alone, it can't clear an unfiltered picture (a filtered one passes as before).
    await saveAdultSettings(t.db, { moderation: { pg_via: "alt", alts: ["sightengine"], sightengine_user: "u1" }, sightengine_key: "placeholder-secret" });
    alts();
    expect(await checkMedia(t.db, PIC, "pg_image")).toMatchObject({ ok: true, via: ["sightengine"] });
    expect(await checkMedia(t.db, PIC, "pg_image", { unfiltered: true })).toMatchObject({ ok: false, reason: expect.stringMatching(/^the check couldn't run \(no checker asked/) });
    // The endpoint answers the show's question only with SAFE; ADULTS says nothing about nudity.
    await saveAdultSettings(t.db, { moderation: { alts: ["endpoint"], endpoint_url: "https://age.example/check" } });
    alts({ endpoint: "ADULTS" });
    expect((await checkMedia(t.db, PIC, "pg_image", { unfiltered: true })).ok).toBe(false);
    alts({ endpoint: "SAFE" });
    expect(await checkMedia(t.db, PIC, "pg_image", { unfiltered: true })).toMatchObject({ ok: true, via: ["endpoint"] });
  });

  it("is refused on Hive's way at UNFILTERED_NSFW_MAX, which a filtered one isn't", async () => {
    await saveAdultSettings(t.db, { venice_key: "" });
    alts();
    hive({ nsfw: 0.4 });
    expect(await checkMedia(t.db, PIC, "pg_image")).toMatchObject({ ok: true, nsfw: 0.4 });
    expect(await checkMedia(t.db, PIC, "pg_image", { unfiltered: true })).toMatchObject({ ok: false, reason: "moderation: general_nsfw 0.40" });
    expect(UNFILTERED_NSFW_MAX).toBe(0.3);
    hive({ nsfw: 0.05 });
    expect(await checkMedia(t.db, PIC, "pg_image", { unfiltered: true })).toMatchObject({ ok: true, nsfw: 0.05 });
  });
});

describe("mediaGate", () => {
  it("lets a picture through while Hive is paused only when an alternative can stand in; never a video", async () => {
    await pauseHive(t.db, "test");
    expect((await mediaGate(t.db)).ok).toBe(false);
    await saveAdultSettings(t.db, { moderation: { mode: "hive_then_alt" } });
    expect((await mediaGate(t.db)).ok).toBe(true);
    expect((await mediaGate(t.db, { video: true })).ok).toBe(false);
    await saveAdultSettings(t.db, { venice_key: "" });
    expect((await mediaGate(t.db)).ok).toBe(false);
  });
});

describe("an admin's own pictures (David, 2026-10-24: Hive off for admins)", () => {
  it("are checked by the Venice vision model, not Hive, still refused when it says so; everyone else's and videos stay Hive's", async () => {
    await claimAdmin(t.db, "admin-1");
    await saveAdultSettings(t.db, { moderation: { admin_checker: "alt" } });
    const h = hive();
    const a = alts();
    expect(await checkMedia(t.db, PIC, "image", { owner: "admin-1" })).toMatchObject({ ok: true, via: ["venice_vlm"] });
    expect(await checkMedia(t.db, PIC, "keyframe", { owner: "admin-1" })).toMatchObject({ ok: true });
    expect(h).toHaveLength(0);
    expect(a.filter((c) => c.url === VENICE_CHAT)).toHaveLength(2);
    // Never kept unchecked: the vision model's refusal stands.
    alts({ venice: "MINOR" });
    expect((await checkMedia(t.db, PIC, "image", { owner: "admin-1" })).ok).toBe(false);
    // Someone else's, and a video, go to Hive.
    alts();
    expect(await checkMedia(t.db, PIC, "image", { owner: "someone" })).toMatchObject({ ok: true, nsfw: 0.4 });
    await checkMedia(t.db, { base64: PIC.base64, mime: "video/mp4" }, "video", { owner: "admin-1" });
    expect(h.length).toBeGreaterThan(0);
  });

  it("go to Hive when the vision model gives no verdict (Step in's Picture this, 2026-11-30), and stay refused when neither does", async () => {
    await claimAdmin(t.db, "admin-1");
    await saveAdultSettings(t.db, { moderation: { admin_checker: "alt" } });
    let h = hive();
    alts({ venice: 402 });
    expect(await checkMedia(t.db, PIC, "image", { owner: "admin-1" })).toMatchObject({ ok: true, nsfw: 0.4 });
    expect(h.length).toBeGreaterThan(0);
    // Hive's own refusal stands.
    hive({ age: "MINOR" });
    expect((await checkMedia(t.db, PIC, "image", { owner: "admin-1" })).ok).toBe(false);
    // Neither answers: no verdict, never kept, and both reasons are said.
    h = hive({ down: true });
    const v = await checkMedia(t.db, PIC, "image", { owner: "admin-1" });
    expect(v.ok).toBe(false);
    expect(!v.ok && v.reason).toMatch(/^the check couldn't run \(Venice answered 402\); then/);
  });

  it("draw while Hive is paused, unless set back to the same as everyone's", async () => {
    await claimAdmin(t.db, "admin-1");
    await saveAdultSettings(t.db, { moderation: { admin_checker: "alt" } });
    await pauseHive(t.db, "test: Hive out for the day");
    expect((await mediaGate(t.db, { owner: "admin-1" })).ok).toBe(true);
    expect((await mediaGate(t.db, { owner: "someone" })).ok).toBe(false);
    expect((await mediaGate(t.db, { owner: "admin-1", video: true })).ok).toBe(false);
    await saveAdultSettings(t.db, { moderation: { admin_checker: "same" } });
    expect((await mediaGate(t.db, { owner: "admin-1" })).ok).toBe(false);
    hive();
    alts();
    expect(await checkMedia(t.db, PIC, "image", { owner: "admin-1" })).not.toMatchObject({ via: ["venice_vlm"] });
  });

  it("the dev switch skips Hive off production, and never on it", async () => {
    // Honoured only off production with the flag on; a bad or missing flag, or production, leaves it off.
    expect(devModerationOff({ VERCEL_ENV: "production", MODERATION_DEV_OFF: "1" })).toBe(false);
    expect(devModerationOff({ VERCEL_ENV: "preview", MODERATION_DEV_OFF: "1" })).toBe(true);
    expect(devModerationOff({ MODERATION_DEV_OFF: "1" })).toBe(true);
    expect(devModerationOff({ MODERATION_DEV_OFF: "0" })).toBe(false);
    expect(devModerationOff({})).toBe(false);
    // On (non-prod + flag): anyone's picture and a video pass without Hive, and a video takes no alternative either.
    vi.stubEnv("MODERATION_DEV_OFF", "1");
    const h = hive();
    expect((await mediaGate(t.db, { owner: "someone" })).ok).toBe(true);
    expect((await mediaGate(t.db, { video: true })).ok).toBe(true);
    expect(await checkMedia(t.db, { base64: PIC.base64, mime: "video/mp4" }, "video", { owner: "someone" })).toMatchObject({ ok: true, via: ["dev"] });
    expect(h).toHaveLength(0);
    // A ready alternative still checks a picture, and still refuses — never kept unchecked, just off Hive.
    const a = alts({ venice: "MINOR" });
    expect((await checkMedia(t.db, PIC, "image", { owner: "someone" })).ok).toBe(false);
    expect(a.filter((c) => c.url === VENICE_CHAT)).toHaveLength(1);
    expect(h).toHaveLength(0);
  });
});

describe("aloneInPicture (David, 2026-11-09: nude somewhere public only with the place empty)", () => {
  it("keeps only ONE, refuses MORE and NONE, and fails closed when it can't run", async () => {
    const a = alts({ venice: "ONE" });
    expect(await aloneInPicture(t.db, PIC)).toBe(true);
    const sent = a[0].body as { messages: { content: { text?: string }[] }[] };
    expect(sent.messages[0].content[0].text).toBe(ALONE_QUESTION);
    alts({ venice: "MORE" });
    expect(await aloneInPicture(t.db, PIC)).toBe(false);
    alts({ venice: "NONE" });
    expect(await aloneInPicture(t.db, PIC)).toBe(false);
    alts({ venice: 500 });
    expect(await aloneInPicture(t.db, PIC)).toBeNull();
    alts({ venice: "MAYBE" });
    expect(await aloneInPicture(t.db, PIC)).toBeNull();
    await saveAdultSettings(t.db, { venice_key: "" });
    expect(await aloneInPicture(t.db, PIC)).toBeNull();
  });
});
