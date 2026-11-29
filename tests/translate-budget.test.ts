// 2026-11-28 audit, SEC-2: every save, edit, own-date line or text in another language was a call to the show's paid model,
// and nothing capped them (the OpenRouter credit is shared with OpenClaw and LiteLLM). lib/language-check.ts
// takeTranslation: per person where the caller says who, and across everyone; a cached translation is free; past either,
// the text is refused as unread, never let through.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  checkFieldsAnyLanguage,
  DEFAULT_TRANSLATE_ALL_LIMITS,
  DEFAULT_TRANSLATE_LIMITS,
  takeTranslation,
  translateAllLimits,
  translateLimits,
} from "@/lib/language-check";
import type { Model } from "@/lib/model";
import { startTestDb } from "./helpers";

/** A translator that answers every key with a plain English line, counting its calls. */
function translator() {
  const calls = { n: 0 };
  const model: Model = {
    async complete(messages) {
      calls.n++;
      const asked = JSON.parse(messages[1].content as string) as Record<string, string>;
      // Faithful: the source's numbers carried over (lib/language-check.ts faithful).
      return JSON.stringify(Object.fromEntries(Object.entries(asked).map(([k, v]) => [k, `A kind adult baker who loves the sea and long walks in the evening, number ${v.match(/\d+/)?.[0] ?? ""}.`])));
    },
  };
  return { model, calls };
}

/** A different Spanish sheet each time, so no translation comes from the cache. */
const spanish = (i: number) => `Una panadera adulta y amable que ama el mar y los paseos largos por la tarde, número ${i}.`;

// The counts live in the database (lib/limits.ts rate_hits), so each test starts from an empty one.
let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
});
afterEach(() => vi.unstubAllEnvs());

describe("the translation budget", () => {
  it("holds one person at their cap, as unread, and pays nothing more for them; someone else still translates", async () => {
    vi.stubEnv("TRANSLATE_PER_HOUR", "2");
    const { model, calls } = translator();
    expect(await checkFieldsAnyLanguage({ bio: spanish(1) }, { model, who: "u1" })).toMatchObject({ ok: true });
    expect(await checkFieldsAnyLanguage({ bio: spanish(2) }, { model, who: "u1" })).toMatchObject({ ok: true });
    expect(await checkFieldsAnyLanguage({ bio: spanish(3) }, { model, who: "u1" })).toMatchObject({ ok: false, reason: "unread", field: "bio" });
    expect(calls.n).toBe(2);
    // The same text again is the cache's, free and never held.
    expect(await checkFieldsAnyLanguage({ bio: spanish(1) }, { model, who: "u1" })).toMatchObject({ ok: true });
    expect(calls.n).toBe(2);
    expect(await checkFieldsAnyLanguage({ bio: spanish(4) }, { model, who: "u2" })).toMatchObject({ ok: true });
    expect(calls.n).toBe(3);
  });

  it("holds everyone at the site's cap, callers that don't say who included", async () => {
    vi.stubEnv("TRANSLATE_ALL_PER_HOUR", "3");
    const { model, calls } = translator();
    for (let i = 0; i < 3; i++) expect((await checkFieldsAnyLanguage({ text: spanish(10 + i) }, { model, who: `p${i}` })).ok).toBe(true);
    expect(await checkFieldsAnyLanguage({ text: spanish(20) }, { model })).toMatchObject({ ok: false, reason: "unread" });
    expect(await checkFieldsAnyLanguage({ text: spanish(21) }, { model, who: "fresh" })).toMatchObject({ ok: false, reason: "unread" });
    expect(calls.n).toBe(3);
    // English never needs a translation, so it's never held.
    expect(await checkFieldsAnyLanguage({ text: "A kind adult baker who loves the sea." }, { model })).toMatchObject({ ok: true });
  });

  it("counts by the hour and the day, and a person held doesn't use up the site's budget", async () => {
    vi.stubEnv("TRANSLATE_PER_HOUR", "1");
    vi.stubEnv("TRANSLATE_ALL_PER_DAY", "3");
    const t0 = Date.UTC(2026, 11, 1, 8, 0);
    expect(await takeTranslation("a", t0)).toBe(true);
    expect(await takeTranslation("a", t0 + 1000)).toBe(false);
    // An hour on, the person may again.
    expect(await takeTranslation("a", t0 + 61 * 60 * 1000)).toBe(true);
    // a's two count against the site's three for the day, the refused one doesn't: b takes the third.
    expect(await takeTranslation("b", t0 + 62 * 60 * 1000)).toBe(true);
    expect(await takeTranslation("c", t0 + 63 * 60 * 1000)).toBe(false);
    // The day over, everyone may.
    expect(await takeTranslation("c", t0 + 25 * 60 * 60 * 1000)).toBe(true);
  });

  it("keeps counting across a deploy: a fresh module instance still sees the earlier translations", async () => {
    vi.stubEnv("TRANSLATE_PER_HOUR", "2");
    const t0 = Date.UTC(2026, 11, 1, 8, 0);
    expect(await takeTranslation("a", t0, t.db)).toBe(true);
    expect(await takeTranslation("a", t0 + 1, t.db)).toBe(true);
    vi.resetModules();
    const fresh = await import("@/lib/language-check");
    expect(await fresh.takeTranslation("a", t0 + 2, t.db)).toBe(false);
    expect(await fresh.takeTranslation("b", t0 + 3, t.db)).toBe(true);
  });

  it("refuses when the count can't be read, never lets the call through", async () => {
    const broken = { query: async () => Promise.reject(new Error("down")) } as unknown as typeof t.db;
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(await takeTranslation("a", Date.now(), broken)).toBe(false);
    quiet.mockRestore();
  });

  it("reads its sizes from the environment, and keeps the defaults for nonsense", () => {
    expect(translateLimits({})).toEqual(DEFAULT_TRANSLATE_LIMITS);
    expect(translateAllLimits({})).toEqual(DEFAULT_TRANSLATE_ALL_LIMITS);
    expect(translateLimits({ TRANSLATE_PER_HOUR: "5", TRANSLATE_PER_DAY: "12.7" })).toEqual({ perHour: 5, perDay: 12 });
    expect(translateAllLimits({ TRANSLATE_ALL_PER_HOUR: "lots", TRANSLATE_ALL_PER_DAY: "-1" })).toEqual(DEFAULT_TRANSLATE_ALL_LIMITS);
    expect(translateAllLimits({ TRANSLATE_ALL_PER_HOUR: "0" })).toEqual({ perHour: 0, perDay: DEFAULT_TRANSLATE_ALL_LIMITS.perDay });
  });
});
