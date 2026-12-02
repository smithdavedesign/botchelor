import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import Reader from "@/app/after-dark/[a]/[b]/Reader";
import { setAdultSwitch } from "@/lib/adult/characters";
import { looseChapterKey, placeReelShots, readerMedia, runningChapterKey } from "@/lib/adult/reader-media";
import type { Reel } from "@/lib/adult/reels";
import type { AdultNight } from "@/lib/adult/scenes";
import { setSeasonCastForTests } from "@/lib/season-cast";
import { randomUUID } from "node:crypto";
import { api, passBaseAge, signedInCookie, startTestDb, TEST_SESSION_SECRET, validCharacter } from "./helpers";

// The chapter reader's pictures and videos (David, 2026-12-01: "make sure if any assets were captured in the night they
// are in the read it too"): each under the line it belongs to, the line-less ones closing their chapter.

const filed = (id: string, chapter: number | null, at: string) => ({ id, chapter, created_at: at });
const saved = [filed("c1", 1, "2026-11-01T10:00:00.000Z"), filed("c2", 2, "2026-11-01T11:00:00.000Z"), filed("n2c1", 1, "2026-11-02T10:00:00.000Z")];
const shot = (line: number, media_id: string, status = "ready") => ({ line, who: "a", text: "x", motion: "y", status, media_id, frame_id: `f-${media_id}` }) as Reel["shots"][number];
const reel = (id: string, at: string, chapters: Reel["chapters"], shots: Reel["shots"], kind: Reel["kind"] = "night"): Reel => ({ id, status: "ready", tokens: 0, shots, created_at: at, kind, chapters });

describe("placing the night's media", () => {
  it("a video's shots go to their chapter and line, across the chapters it filmed; the newest video wins a line", () => {
    const night = reel("r1", "2026-11-01T12:00:00.000Z", [{ chapter: 1, night_id: "c1", lines: 3 }, { chapter: 2, night_id: "c2", lines: 4 }], [shot(1, "v-a"), shot(4, "v-b"), shot(5, "v-x", "failed")]);
    const again = reel("r2", "2026-11-01T13:00:00.000Z", [{ chapter: 2, night_id: "c2", lines: 4 }], [shot(1, "v-new")]);
    const clip = reel("r3", "2026-11-01T14:00:00.000Z", [{ chapter: 1, night_id: "c1", lines: 3 }], [shot(0, "v-clip")], "clip");
    expect(placeReelShots([night, again, clip], saved, null)).toEqual({
      c1: [{ kind: "video", id: "v-a", line: 1, poster: "f-v-a" }],
      c2: [{ kind: "video", id: "v-new", line: 1, poster: "f-v-new" }],
    });
  });

  it("a chapter filmed while it was being written is the one of that number filed after, or tonight's", () => {
    expect(runningChapterKey(1, "2026-11-02T09:00:00.000Z", saved, null)).toBe("n2c1");
    expect(runningChapterKey(2, "2026-11-01T10:30:00.000Z", saved, null)).toBe("c2");
    expect(runningChapterKey(3, "2026-11-03T09:00:00.000Z", saved, { chapter: 3 })).toBe("now");
    expect(runningChapterKey(3, "2026-11-03T09:00:00.000Z", saved, { chapter: 2 })).toBeNull();
    expect(runningChapterKey(null, "2026-11-03T09:00:00.000Z", saved, { chapter: 1 })).toBeNull();
  });

  it("a picture with no line belongs to the chapter of its number filed next, or tonight's", () => {
    expect(looseChapterKey(2, "2026-11-01T10:20:00.000Z", saved, null)).toBe("c2");
    expect(looseChapterKey(1, "2026-11-01T10:20:00.000Z", saved, null)).toBeNull();
    expect(looseChapterKey(1, "2026-11-02T09:00:00.000Z", saved, null)).toBe("n2c1");
    expect(looseChapterKey(2, "2026-11-03T09:00:00.000Z", saved, { chapter: 2 })).toBe("now");
    expect(looseChapterKey(2, "2026-11-03T09:00:00.000Z", saved, null)).toBeNull();
  });
});

const night = (id: string, chapter: number, at: string, lines: AdultNight["lines"]): AdultNight => ({ id, lines, place: null, stage: 0, date_setting: null, date_venue: null, set_place: null, chapter, created_at: at });
const say = (who: "a" | "b", text: string) => ({ who, text });

describe("the reader with media", () => {
  const props = {
    names: { a: "Ada Vale", b: "Bo Reyes" },
    base: "/after-dark/x/y",
    now: null,
    pick: "c1",
    saved: [night("c1", 1, "2026-11-01T10:00:00Z", [say("a", "First."), say("b", "Second."), say("a", "Third.")])],
  };
  it("shows each picture and video under its line, the line-less ones after the last, and counts them in the list", () => {
    const html = renderToStaticMarkup(
      createElement(Reader, {
        ...props,
        head: createElement("h1", null, "Ada × Bo"),
        media: {
          c1: [
            { kind: "picture", id: "p1", line: 0 },
            { kind: "picture", id: "p2", line: 1 },
            { kind: "video", id: "v1", line: 1, poster: "f1", trim: null },
            { kind: "picture", id: "p3", line: null },
          ],
        },
      }),
    );
    // The heading sits beside the chapters, above the chapter.
    expect(html.indexOf("Ada × Bo")).toBeLessThan(html.indexOf('aria-label="Chapters"'));
    expect(html.indexOf('aria-label="Chapters"')).toBeLessThan(html.indexOf("First."));
    expect(html).toContain("3 lines · 3 pictures · 1 video");
    const at = (s: string) => html.indexOf(s);
    expect(at("First.")).toBeLessThan(at("/media/p1?w=960"));
    expect(at("/media/p1?w=960")).toBeLessThan(at("Second."));
    expect(at("Second.")).toBeLessThan(at("/media/p2?w=960"));
    expect(at("/media/p2?w=960")).toBeLessThan(at('src="/api/admin/after-dark/media/v1"'));
    expect(at('src="/api/admin/after-dark/media/v1"')).toBeLessThan(at("Third."));
    expect(at("Third.")).toBeLessThan(at("/media/p3?w=960"));
    expect(html).toContain('poster="/api/admin/after-dark/media/f1?w=960"');
    expect(html).toContain('preload="none"');
  });

  it("is just the words with no media", () => {
    const html = renderToStaticMarkup(createElement(Reader, props));
    expect(html).not.toContain("data-reader-media");
    expect(html).toContain("3 lines</span>");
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
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
  setSeasonCastForTests([]);
});

async function pair() {
  const owner = randomUUID();
  const cookie = signedInCookie(owner);
  const a = ((await (await api.createCharacter(validCharacter({ name: "Mara Quell", pronouns: "she/her", age: 29 }), cookie)).json()) as { id: string }).id;
  const b = ((await (await api.createCharacter(validCharacter({ name: "Dex Orin", pronouns: "he/him", age: 31 }), cookie)).json()) as { id: string }).id;
  for (const id of [a, b]) {
    await passBaseAge(t.db, id);
    await setAdultSwitch(t.db, owner, id, true);
  }
  const [lo, hi] = [a, b].sort();
  await t.db.query(`insert into adult_scenes (id, owner_id, character_a, character_b, lines, stage, place, chapter) values ($1, $2, $3, $4, '[]'::jsonb, 4, 'her bedroom', 2)`, [`sc-${lo}`, owner, lo, hi]);
  return { owner, lo, hi };
}
async function picture(owner: string, lo: string, hi: string, id: string, opts: { chapter?: number | null; at?: string; superseded?: string; shoot?: boolean } = {}) {
  if (opts.shoot) {
    await t.db.query(`insert into adult_studio_shoots (id, owner_id, character_id, partner_id, kind, choices, status) values ($1, $2, $3, $4, 'pair', '{}'::jsonb, 'ready')`, [`sh-${id}`, owner, lo, hi]);
  }
  await t.db.query(
    `insert into adult_images (id, owner_id, character_id, character_b, kind, prompt, mime, data, status, scene_chapter, created_at, superseded_by, shoot_id)
     values ($1, $2, $3, $4, 'scene', 'p', 'image/png', $5, 'ready', $6, $7, $8, $9)`,
    [id, owner, lo, hi, Buffer.from([137, 80, 78, 71]), opts.chapter ?? null, opts.at ?? new Date().toISOString(), opts.superseded ?? null, opts.shoot ? `sh-${id}` : null],
  );
}
async function beat(owner: string, lo: string, hi: string, id: string, chapter: number, line: number, pictureId: string, nightId: string | null) {
  await t.db.query(
    `insert into adult_beats (id, owner_id, scene_id, character_a, character_b, chapter, line, act, kind, stage, place, status, picture_id, night_id) values ($1, $2, $3, $4, $5, $6, $7, 'kiss', 'position', 4, 'her bedroom', 'drawn', $8, $9)`,
    [id, owner, `sc-${lo}`, lo, hi, chapter, line, pictureId, nightId],
  );
}

describe("readerMedia", () => {
  it("finds the theater's pictures at their lines, the kept version of a fixed one, the others by chapter, and the videos' shots", async () => {
    const { owner, lo, hi } = await pair();
    await t.db.query(`insert into adult_nights (id, owner_id, character_a, character_b, lines, chapter, created_at) values ('c1', $1, $2, $3, '[]'::jsonb, 1, '2026-11-01T10:00:00Z')`, [owner, lo, hi]);
    // Chapter 1, filed: a moment at line 2 whose picture was fixed (the kept version shown), a menu picture, a Studio shoot (not the night's).
    await picture(owner, lo, hi, "fixed", { chapter: 1, at: "2026-11-01T09:10:00Z" });
    await picture(owner, lo, hi, "orig", { chapter: 1, at: "2026-11-01T09:00:00Z", superseded: "fixed" });
    await beat(owner, lo, hi, "b1", 1, 2, "orig", "c1");
    await picture(owner, lo, hi, "menu", { chapter: 1, at: "2026-11-01T09:30:00Z" });
    await picture(owner, lo, hi, "studio", { chapter: 1, at: "2026-11-01T09:40:00Z", shoot: true });
    // Tonight (chapter 2): a moment at line 0.
    await picture(owner, lo, hi, "live", { chapter: 2, at: "2026-11-01T11:00:00Z" });
    await beat(owner, lo, hi, "b2", 2, 0, "live", null);
    // A video of chapter 1, its one shot at line 1, trimmed.
    await t.db.query(
      `insert into adult_images (id, owner_id, character_id, character_b, kind, prompt, mime, data, status, trim) values ('vid', $1, $2, $3, 'video', 'v', 'video/mp4', $4, 'ready', $5::jsonb)`,
      [owner, lo, hi, Buffer.from([0]), JSON.stringify({ start: 1, end: 4, cuts: [] })],
    );
    await t.db.query(`insert into adult_reels (id, owner_id, character_a, character_b, status, shots, kind, scope, chapters, created_at) values ('r1', $1, $2, $3, 'ready', $4::jsonb, 'night', 'chapter', $5::jsonb, '2026-11-01T10:30:00Z')`, [
      owner,
      lo,
      hi,
      JSON.stringify([{ line: 1, who: "a", text: "x", motion: "y", status: "ready", media_id: "vid", frame_id: "kf" }]),
      JSON.stringify([{ chapter: 1, night_id: "c1", lines: 3 }]),
    ]);
    const media = await readerMedia(t.db, owner, lo, hi, [{ id: "c1", chapter: 1, created_at: "2026-11-01T10:00:00.000Z" }], { chapter: 2 });
    expect(media).toEqual({
      c1: [
        { kind: "video", id: "vid", line: 1, poster: "kf", trim: { start: 1, end: 4, cuts: [] } },
        { kind: "picture", id: "fixed", line: 2 },
        { kind: "picture", id: "menu", line: null },
      ],
      now: [{ kind: "picture", id: "live", line: 0 }],
    });
    // Nobody else's.
    expect(await readerMedia(t.db, randomUUID(), lo, hi, [], { chapter: 2 })).toEqual({});
  });
});
