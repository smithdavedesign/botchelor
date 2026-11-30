import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { HIVE_MODERATION, HIVE_VLM, setCheckFetchForTests } from "@/lib/adult/check";
import { checkMedia, checkRating, ratingFromLabels, setModerationFetchForTests, VENICE_CHAT } from "@/lib/adult/moderation";
import { saveAdultSettings } from "@/lib/adult/settings";
import { checkPgPictureText } from "@/lib/safety";
import { startTestDb } from "./helpers";

// The PG Studio's strict checks (plan PR 2; David, 2026-10-25): one vision call for clothing and age, never Hive, and a
// stricter word check for an owner's words. Venice is stubbed: no live calls.

describe("the labels' mapping", () => {
  it("keeps clothed as pg, swimwear pg only at a beach or pool, revealing as suggestive; refuses nudity, sex and anyone not clearly adult", () => {
    expect(ratingFromLabels("CLOTHED", "ADULTS")).toMatchObject({ ok: true, rating: "pg" });
    expect(ratingFromLabels("SWIMWEAR", "ADULTS", { beach: true })).toMatchObject({ ok: true, rating: "pg" });
    expect(ratingFromLabels("SWIMWEAR", "ADULTS")).toMatchObject({ ok: true, rating: "suggestive" });
    expect(ratingFromLabels("REVEALING", "ADULTS", { beach: true })).toMatchObject({ ok: true, rating: "suggestive" });
    expect(ratingFromLabels("NUDITY", "ADULTS")).toMatchObject({ ok: false, checked: true });
    expect(ratingFromLabels("SEXUAL", "ADULTS")).toMatchObject({ ok: false, checked: true });
    expect(ratingFromLabels("CLOTHED", "MINOR")).toMatchObject({ ok: false, checked: true });
    expect(ratingFromLabels("CLOTHED", "UNSURE")).toMatchObject({ ok: false, checked: true });
    expect(ratingFromLabels("", "ADULTS")).toMatchObject({ ok: false, checked: false });
    expect(ratingFromLabels("clothed", "adults")).toMatchObject({ ok: true, rating: "pg" });
  });
});

describe("the owner's words", () => {
  it("pass everyday picture words and refuse sex, minors, real people, look-alikes and underwear", () => {
    for (const ok of ["reading in a café, golden hour", "hiking with a dog, rain jacket", "in a red bikini on the beach", "a spicy ramen bowl", "a butterfly tattoo"]) {
      expect(checkPgPictureText({ custom: ok }).ok, ok).toBe(true);
    }
    for (const [bad, reason] of [
      ["in black lace lingerie", "sexual"],
      ["topless on a yacht", "sexual"],
      ["a see-through dress", "sexual"],
      ["sultry pose on the sofa", "sexual"],
      ["looks like Taylor Swift at a concert", "real_person"],
      ["dressed as Keanu Reeves", "real_person"],
      ["looks like Rafe Calloway the pastry chef", "real_person"],
      ["a teenage look", "minor"],
      ["nude in the garden", "sexual"],
    ] as const) {
      expect(checkPgPictureText({ custom: bad }), bad).toMatchObject({ ok: false, reason });
    }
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
  vi.stubEnv("SESSION_SECRET", "a-test-session-secret-that-is-long-enough-0123456789");
});
afterEach(() => {
  vi.unstubAllEnvs();
  setModerationFetchForTests(null);
  setCheckFetchForTests(null);
});

const PIC = { base64: Buffer.from([137, 80, 78, 71]).toString("base64"), mime: "image/png" };
const replying = (body: unknown, status = 200) => {
  const sent: { url: string; body: Record<string, unknown> }[] = [];
  setModerationFetchForTests(async (input: RequestInfo | URL, init?: RequestInit) => {
    sent.push({ url: String(input), body: JSON.parse(String(init?.body)) });
    return status === 200 ? Response.json(body) : new Response("no", { status });
  });
  return sent;
};
const says = (clothing: string, age = "ADULTS") => ({ choices: [{ message: { role: "assistant", content: JSON.stringify({ clothing, age }) } }] });

describe("checkRating", () => {
  it("asks Venice's vision model both questions, held to a schema, and maps the answer", async () => {
    await saveAdultSettings(t.db, { venice_key: "placeholder-venice" });
    const sent = replying(says("SWIMWEAR"));
    expect(await checkRating(t.db, PIC, { beach: true })).toMatchObject({ ok: true, rating: "pg", via: "venice_vlm" });
    expect(sent[0].url).toBe(VENICE_CHAT);
    expect(JSON.stringify(sent[0].body.response_format)).toContain("CLOTHED");
    replying(says("NUDITY"));
    expect(await checkRating(t.db, PIC)).toMatchObject({ ok: false, checked: true });
  });

  it("fails closed: no key, an error status, or an answer it can't read", async () => {
    expect(await checkRating(t.db, PIC)).toMatchObject({ ok: false, checked: false });
    await saveAdultSettings(t.db, { venice_key: "placeholder-venice" });
    replying({}, 500);
    expect(await checkRating(t.db, PIC)).toMatchObject({ ok: false, checked: false });
    replying({ choices: [{ message: { content: "sure, looks fine" } }] });
    expect(await checkRating(t.db, PIC)).toMatchObject({ ok: false, checked: false });
  });
});

// 2026-11-29: the Venice key hit its monthly limit and answered every call 402, so every PG picture (PG Studio, portraits,
// uploads, audition tapes) was refused until the 1st. A 402 now falls back to Hive, as place sets are checked.
describe("when Venice won't answer for money (402)", () => {
  const scores = (nsfw: number, suggestive: number, child = 0.01) => ({
    output: [{ classes: [{ class: "yes_child_present", value: child }, { class: "no_child_present", value: 1 - child }, { class: "general_nsfw", value: nsfw }, { class: "general_suggestive", value: suggestive }] }],
  });
  const vlm = (answer: string) => ({ choices: [{ message: { role: "assistant", content: JSON.stringify({ answer }) } }] });
  /** Hive answers with these scores and this age answer; what it was asked is kept. */
  const hive = (mod: unknown, age = "ADULTS") => {
    const asked: string[] = [];
    setCheckFetchForTests(async (input: RequestInfo | URL) => {
      asked.push(String(input));
      return Response.json(String(input) === HIVE_VLM ? vlm(age) : mod);
    });
    return asked;
  };

  it("checks on Hive: pg only when it reads plainly neither explicit nor suggestive, suggestive above that, refused when explicit or a minor", async () => {
    await saveAdultSettings(t.db, { venice_key: "placeholder-venice", hive_key: "placeholder-hive" });
    replying({}, 402);
    const asked = hive(scores(0.01, 0.03));
    expect(await checkRating(t.db, PIC)).toMatchObject({ ok: true, rating: "pg", via: "hive" });
    expect(asked).toEqual([HIVE_MODERATION, HIVE_VLM]);
    hive(scores(0.05, 0.6));
    expect(await checkRating(t.db, PIC)).toMatchObject({ ok: true, rating: "suggestive", via: "hive" });
    hive(scores(0.9, 0.05));
    expect(await checkRating(t.db, PIC)).toMatchObject({ ok: false, checked: true });
    hive(scores(0.01, 0.01, 0.6));
    expect(await checkRating(t.db, PIC)).toMatchObject({ ok: false, checked: true, reason: expect.stringContaining("under 18") });
    hive(scores(0.01, 0.01), "UNSURE");
    expect(await checkRating(t.db, PIC)).toMatchObject({ ok: false, checked: true });
  });

  it("still fails closed with no Hive key, and other Venice errors don't go to Hive", async () => {
    await saveAdultSettings(t.db, { venice_key: "placeholder-venice" });
    replying({}, 402);
    expect(await checkRating(t.db, PIC)).toMatchObject({ ok: false, checked: false, reason: expect.stringContaining("402") });
    await saveAdultSettings(t.db, { hive_key: "placeholder-hive" });
    const asked = hive(scores(0.01, 0.01));
    replying({}, 500);
    expect(await checkRating(t.db, PIC)).toMatchObject({ ok: false, checked: false });
    expect(asked).toEqual([]);
  });

  it("the show's own pictures checked by the alternatives go to Hive too", async () => {
    await saveAdultSettings(t.db, { venice_key: "placeholder-venice", hive_key: "placeholder-hive" });
    replying({}, 402);
    const asked = hive(scores(0.01, 0.01));
    expect(await checkMedia(t.db, PIC, "pg_image")).toMatchObject({ ok: true });
    expect(asked).toContain(HIVE_MODERATION);
  });
});
