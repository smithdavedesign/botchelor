// Wrapped, the small version (lib/wrapped.ts, 2026-12-11): a character's year on the show from the public record. The
// season it opens for, what kind of year it was, what is counted and what is never shown, the page, the picture and
// the door on a character's page.
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, has: () => false, getAll: () => [] }),
  headers: async () => new Headers(),
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => ({ refresh() {}, push() {}, replace() {}, back() {}, prefetch() {} }),
  usePathname: () => "/characters/x/wrapped",
  useSearchParams: () => new URLSearchParams(),
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));

import { GET as card } from "@/app/api/og/wrapped/[id]/route";
import { hubLinks } from "@/app/characters/[id]/CharacterHub";
import WrappedPage from "@/app/characters/[id]/wrapped/page";
import { characterWrapped, defaultWrappedYear, WRAPPED_WORDS, wrappedCardPath, wrappedKind, wrappedLineOf, wrappedPath, wrappedYear, type WrappedTally } from "@/lib/wrapped";
import { api, BASE_URL, HOUSE_PARTNER_ID, setupEpisode, startTestDb, TEST_SESSION_SECRET } from "./helpers";

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  await t.db.query(`delete from episodes`);
});

// The year the suite's dates air in: this one, so nothing here compares a fixed date with the real clock.
const YEAR = new Date().getUTCFullYear();
/** A date of the house partner's that aired in `month` of YEAR (1..12), public. */
async function aired(ending: "second_date" | "friends" | "disaster", month = 6) {
  const made = await setupEpisode(ending);
  expect((await api.reveal(made.episode.id, made.creator)).status).toBeLessThan(300);
  await t.db.query(`update episodes set revealed_at = $2 where id = $1`, [made.episode.id, `${YEAR}-${String(month).padStart(2, "0")}-15T12:00:00Z`]);
  return made;
}
const render = async (el: Promise<ReactElement>) => renderToStaticMarkup(await el);
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&[#\w]+;/g, " ").replace(/\s+/g, " ");

describe("the season and the kind of year", () => {
  it("opens from 1 December to 15 January, for the year that is ending", () => {
    expect(wrappedYear(new Date("2025-11-30T23:59:00Z"))).toBeNull();
    expect(wrappedYear(new Date("2025-12-01T00:00:00Z"))).toBe(2025);
    expect(wrappedYear(new Date("2026-01-15T12:00:00Z"))).toBe(2025);
    expect(wrappedYear(new Date("2026-01-16T00:00:00Z"))).toBeNull();
    expect(defaultWrappedYear(new Date("2026-06-01T00:00:00Z"))).toBe(2025);
    expect(defaultWrappedYear(new Date("2025-12-11T00:00:00Z"))).toBe(2025);
  });

  it("names the year by the first rule that fits, and every kind has its words", () => {
    const tally = (o: Partial<WrappedTally>): WrappedTally => ({ dates: 10, second_dates: 2, friends: 2, disasters: 1, partners: 4, top: null, ...o });
    expect(wrappedKind(tally({ dates: 1 }))).toBe("once");
    expect(wrappedKind(tally({ disasters: 4 }))).toBe("chaos");
    expect(wrappedKind(tally({ second_dates: 6 }))).toBe("magnet");
    expect(wrappedKind(tally({ top: { id: "x", name: "X", dates: 5 } }))).toBe("devoted");
    expect(wrappedKind(tally({ friends: 5 }))).toBe("friend");
    expect(wrappedKind(tally({ partners: 7 }))).toBe("busy");
    expect(wrappedKind(tally({}))).toBe("mixed");
    for (const w of Object.values(WRAPPED_WORDS)) {
      expect(w.title.length).toBeGreaterThan(5);
      expect(w.prediction).toContain("{next}");
    }
  });

  it("quotes a line only when the character said it, and never from a date's last lines", () => {
    const script = [
      { side: "a" as const, dialogue: "I brought a spare umbrella. I always do." },
      { side: "b" as const, dialogue: "That is the most romantic thing anyone has said to me this year." },
      { side: "a" as const, dialogue: "It's a low bar." },
      { side: "b" as const, dialogue: "So. Again on Thursday?" },
      { side: "a" as const, dialogue: "Thursday." },
    ];
    expect(wrappedLineOf(script, "b", "the most romantic thing anyone has said to me")).toBe(script[1].dialogue);
    expect(wrappedLineOf(script, "a", "the most romantic thing anyone has said to me")).toBeNull();
    expect(wrappedLineOf(script, "b", "Again on Thursday?")).toBeNull();
    expect(wrappedLineOf(script, "b", null)).toBeNull();
  });
});

describe("a character's year", () => {
  it("counts the year's aired public dates, as the character's page does", async () => {
    await aired("second_date", 3);
    await aired("second_date", 3);
    const last = await aired("disaster", 7);
    const w = await characterWrapped(t.db, HOUSE_PARTNER_ID, YEAR);
    expect(w).toMatchObject({ id: HOUSE_PARTNER_ID, year: YEAR, dates: 3, second_dates: 2, friends: 0, disasters: 1, partners: 3, kind: "magnet", busiest_month: 2, house: true });
    expect(w?.top?.dates).toBe(1);
    // The other side of a date has a year too.
    expect(await characterWrapped(t.db, last.character.id, YEAR)).toMatchObject({ dates: 1, disasters: 1, kind: "once", top: { id: HOUSE_PARTNER_ID } });
    // Another year, a date that hasn't aired, a private one, a private character, nobody: nothing.
    expect(await characterWrapped(t.db, HOUSE_PARTNER_ID, YEAR + 1)).toBeNull();
    expect(await characterWrapped(t.db, "nobody", YEAR)).toBeNull();
    await t.db.query(`update episodes set visibility = 'private' where id = $1`, [last.episode.id]);
    expect((await characterWrapped(t.db, HOUSE_PARTNER_ID, YEAR))?.dates).toBe(2);
    expect(await characterWrapped(t.db, last.character.id, YEAR)).toBeNull();
    await t.db.query(`update characters set visibility = 'private' where id = $1`, [HOUSE_PARTNER_ID]);
    expect(await characterWrapped(t.db, HOUSE_PARTNER_ID, YEAR)).toBeNull();
    await t.db.query(`update characters set visibility = 'public' where id = $1`, [HOUSE_PARTNER_ID]);
  });

  it("quotes their own line from a date, with who it was with", async () => {
    const made = await aired("friends");
    const script = [
      { side: "a", act: 1, dialogue: "Do you always fact-check the menu?", action: "", emotion: "" },
      { side: "b", act: 1, dialogue: "Only the parts that are wrong, which is most of it.", action: "", emotion: "" },
      { side: "a", act: 2, dialogue: "Fair.", action: "", emotion: "" },
      { side: "b", act: 3, dialogue: "Well. This was a date.", action: "", emotion: "" },
      { side: "a", act: 3, dialogue: "It was.", action: "", emotion: "" },
    ];
    await t.db.query(`update episodes set transcript = $2::jsonb, best_line = $3 where id = $1`, [made.episode.id, JSON.stringify(script), "Only the parts that are wrong, which is most of it."]);
    const side = (await t.db.query<{ a: string }>(`select character_a as a from episodes where id = $1`, [made.episode.id])).rows[0].a === HOUSE_PARTNER_ID ? "a" : "b";
    const house = await characterWrapped(t.db, HOUSE_PARTNER_ID, YEAR);
    const guest = await characterWrapped(t.db, made.character.id, YEAR);
    const [said, silent] = side === "b" ? [house, guest] : [guest, house];
    expect(said?.line).toMatchObject({ text: script[1].dialogue, episode_id: made.episode.id });
    expect(silent?.line).toBeNull();
  });
});

describe("the page, the picture and the door", () => {
  it("shows six things from the public record, a share and the way back to the character", async () => {
    await aired("second_date");
    await aired("friends");
    const html = await render(WrappedPage({ params: Promise.resolve({ id: HOUSE_PARTNER_ID }), searchParams: Promise.resolve({ year: String(YEAR) }) }));
    const words = text(html);
    expect(words).toContain(`Botchelor Wrapped ${YEAR}`);
    expect(words).toMatch(/2 aired dates/);
    expect(words).toMatch(/With 2 different people/);
    expect(words).toContain(`${YEAR + 1}:`);
    expect(html).toContain(wrappedCardPath(HOUSE_PARTNER_ID, YEAR).replace(/&/g, "&amp;"));
    expect(html).toContain(`href="/characters/${HOUSE_PARTNER_ID}"`);
    // Never the hidden half of a sheet.
    expect(words).not.toMatch(/dealbreaker/i);
    await expect(render(WrappedPage({ params: Promise.resolve({ id: HOUSE_PARTNER_ID }), searchParams: Promise.resolve({ year: String(YEAR + 1) }) }))).rejects.toThrow("NOT_FOUND");
  });

  it("the picture is a 4:5 image for a character with a year, a 404 for anyone else", async () => {
    await aired("disaster");
    const ok = await card(new Request(`${BASE_URL}${wrappedCardPath(HOUSE_PARTNER_ID, YEAR)}`), { params: Promise.resolve({ id: HOUSE_PARTNER_ID }) });
    expect(ok.status).toBe(200);
    expect(ok.headers.get("content-type")).toMatch(/^image\/png/);
    expect((await card(new Request(`${BASE_URL}${wrappedCardPath("nobody", YEAR)}`), { params: Promise.resolve({ id: "nobody" }) })).status).toBe(404);
  });

  it("the door is on a character's page only while the season is open", () => {
    const base = { id: "c1", text: "#character-actions", studio: false, looks: false, swipe: false, date: false, gallery: false, map: false };
    expect(hubLinks({ ...base, wrapped: 2026 }).map((l) => l.key)).toEqual(["text", "wrapped"]);
    expect(hubLinks({ ...base, wrapped: 2026 }).at(-1)?.href).toBe("/characters/c1/wrapped");
    expect(hubLinks({ ...base, wrapped: null }).map((l) => l.key)).toEqual(["text"]);
    expect(wrappedPath("c1", 2026)).toBe("/characters/c1/wrapped?year=2026");
  });
});
