// The season as a novella (lib/novella.ts, scripts/novella/write-novella.mjs, 2026-12-11): which dates a book tells,
// what each chapter's prompt holds, what a written chapter must pass, a book from draft to public, and the Mac
// script's pure parts.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";

vi.mock("server-only", () => ({}));
const visitor = vi.hoisted(() => ({ locale: "en" }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (name === "bz_lang" ? { name, value: visitor.locale } : undefined), has: () => false, getAll: () => [] }),
  headers: async () => new Headers(),
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => ({ refresh() {}, push() {}, replace() {}, back() {}, prefetch() {} }),
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { GET as planRoute, POST as writeRoute } from "@/app/api/admin/novella/route";
import NovellaPage, { generateMetadata as bookMeta } from "@/app/novella/[season]/page";
import NovellaShelfPage, { generateMetadata as shelfMeta } from "@/app/novella/page";
import SeasonsPage from "@/app/shows/botchelor/page";
import { HOUSE_CHARACTERS } from "@/lib/house";
import { tFor } from "@/lib/i18n/server";
import {
  chapterIssue,
  NOVELLA_CHAPTER_MAX_WORDS,
  NOVELLA_DATES,
  novellaOf,
  novellaPath,
  novellaPlan,
  novellaPlanFor,
  novellaShelf,
  novellaTextHref,
  pickNovellaDates,
  publishNovella,
  saveNovella,
  tidyChapter,
  type NovellaDate,
} from "@/lib/novella";
import { lastClosedSeason, seasonRef } from "@/lib/season-ref";
import { seasonAt } from "@/lib/seasons";
import { seasonWindow } from "@/lib/season-window";
import { contentSitemap } from "@/lib/seo";
import { chapterRequest, NOVELLA_MIN_WORDS, novellaHtml, novellaMarkdown, tidyLocalChapter, wordsIn } from "../scripts/novella/write-novella.mjs";
import { BASE_URL, startTestDb } from "./helpers";

const KEY = ["owner", "pass", "novella"].join("-");
const [RAFE, JUNIPER, DEX, MARISOL, TEO, NELL] = ["house-rafe", "house-juniper", "house-dex", "house-marisol", "house-teo", "house-nell"];
const LINES = ["So you review fountains?", "Only the ones that deserve it.", "And this one?", "A four. It's trying too hard.", "Harsh.", "Fair."].map((dialogue, i) => ({ side: i % 2 ? "b" : "a", act: 0, dialogue, action: i === 0 ? "leans on the railing" : "", emotion: "curious", interest: 0.6 }));

const fake = (id: string, a: string, b: string, day: number, ending: NovellaDate["ending"] = "second_date"): NovellaDate => ({
  id,
  day,
  place: "the fountain",
  ending,
  a,
  b,
  best_line: "A four. It's trying too hard.",
  lines: LINES.map((l) => ({ who: l.side === "a" ? "A" : "B", text: l.dialogue, action: l.action })),
});

/** Prose a chapter could be: plain, PG, long enough. */
const prose = (n = 320, word = "fountain") => Array.from({ length: 8 }, (_, p) => Array.from({ length: Math.ceil(n / 8) }, (_, i) => (i % 9 === 0 ? `${word}${p}` : "walked")).join(" ") + ".").join("\n\n");

describe("which dates a book tells", () => {
  it("takes the four busiest couples' dates first, twelve at most, in the order they happened", () => {
    const dates = [
      ...Array.from({ length: 5 }, (_, i) => fake(`rj${i}`, RAFE, JUNIPER, 2 + i * 3)),
      ...Array.from({ length: 4 }, (_, i) => fake(`dm${i}`, MARISOL, DEX, 3 + i * 3)),
      ...Array.from({ length: 3 }, (_, i) => fake(`tn${i}`, TEO, NELL, 4 + i * 3)),
      fake("rd0", RAFE, DEX, 1),
      fake("jt0", JUNIPER, TEO, 20),
      fake("mn0", MARISOL, NELL, 21),
    ];
    const picked = pickNovellaDates(dates);
    expect(picked).toHaveLength(NOVELLA_DATES);
    expect(picked.map((d) => d.day)).toEqual([...picked.map((d) => d.day)].sort((x, y) => x - y));
    // The busiest three are whole; the single dates fill what's left.
    expect(picked.filter((d) => d.id.startsWith("rj"))).toHaveLength(5);
    expect(picked.filter((d) => d.id.startsWith("dm"))).toHaveLength(4);
    expect(picked.filter((d) => d.id.startsWith("tn"))).toHaveLength(3);
    expect(pickNovellaDates(dates.slice(0, 3))).toHaveLength(3);
  });

  it("plans an opening, a chapter a date and a closing, each with its own prompt, and never a dealbreaker", () => {
    const season = seasonRef(lastClosedSeason()!.id);
    const plan = novellaPlan(season, "Rafe baked. Juniper judged.", [fake("e1", RAFE, JUNIPER, 2), fake("e2", MARISOL, DEX, 5, "disaster")]);
    expect(plan.chapters.map((c) => c.kind)).toEqual(["opening", "date", "date", "closing"]);
    expect(plan.chapters.map((c) => c.n)).toEqual([1, 2, 3, 4]);
    expect(plan.title).toContain(season.label);
    expect(plan.cast.map((c) => c.id).sort()).toEqual([DEX, JUNIPER, MARISOL, RAFE].sort());
    const second = plan.chapters[2];
    expect(second.title).toBe("Dex and Marisol, the fountain".replace("Dex and Marisol", `${plan.cast.find((c) => c.id === MARISOL)!.name.split(" ")[0]} and Dex`));
    expect(second.episode_id).toBe("e2");
    const asked = second.messages.map((m) => m.content).join("\n");
    expect(asked).toContain("A four. It's trying too hard.");
    expect(asked).toContain("[leans on the railing]");
    expect(asked).toContain("it ends in a disaster");
    // What came before is told to the model; what comes after isn't.
    expect(asked).toContain("Day 2: Rafe and Juniper");
    expect(plan.chapters[1].messages[1].content).toContain("Nothing yet");
    expect(plan.chapters[3].messages[1].content).toContain("Rafe baked. Juniper judged.");
    const everything = JSON.stringify(plan);
    for (const c of HOUSE_CHARACTERS) expect(everything, c.id).not.toContain(c.dealbreaker);
    expect(JSON.stringify(plan.cast)).not.toContain("dealbreaker");
    // A season with nothing to tell has no book.
    expect(novellaPlan(season, "", []).chapters).toEqual([]);
  });
});

describe("what a written chapter must pass", () => {
  it("tidies a model's markup and thinking away", () => {
    const raw = "<think>plan the scene</think>\n## Chapter Two\n\nRafe **grinned**.\nHe had flour on him.\n\n\n\nJuniper did _not_.\n\nThe End";
    expect(tidyChapter(raw)).toBe("Rafe grinned. He had flour on him.\n\nJuniper did not.");
    expect(tidyLocalChapter(raw)).toBe(tidyChapter(raw));
  });

  it("refuses one that's too short, too long, not PG, or that tells a dealbreaker", () => {
    expect(chapterIssue(2, prose())).toBeNull();
    expect(chapterIssue(2, "Too short.")).toEqual({ n: 2, why: "short" });
    expect(chapterIssue(3, prose(NOVELLA_CHAPTER_MAX_WORDS + 200))).toEqual({ n: 3, why: "long" });
    expect(chapterIssue(4, `${prose()}\n\nShe was a 15 year old girl on a date.`)).toEqual({ n: 4, why: "refused" });
    const told = `${prose()}\n\nEveryone knew what Rafe couldn't forgive: ${HOUSE_CHARACTERS[0].dealbreaker.toLowerCase()}.`;
    expect(chapterIssue(5, told)).toEqual({ n: 5, why: "dealbreaker" });
  });
});

describe("a book from draft to public", () => {
  let t: Awaited<ReturnType<typeof startTestDb>>;
  beforeAll(async () => {
    t = await startTestDb();
  });
  afterAll(async () => {
    await t.close();
  });
  beforeEach(async () => {
    await t.reset();
    vi.stubEnv("FRONTIER_PASSWORD", KEY);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const closed = () => lastClosedSeason()!.id;
  /** An aired public date between two of the house cast, `day` days into the season that just closed. */
  async function aired(a: string, b: string, day: number, ending = "second_date", seasonId = closed(), venue = "the fountain") {
    const id = crypto.randomUUID();
    const at = new Date(seasonWindow(new Date(`${seasonId}T00:00:00Z`)).start.getTime() + day * 86_400_000 + 3_600_000);
    await t.db.query(
      `insert into episodes (id, creator_id, character_a, character_b, setting, goals, scenes, twist, finale, status, ending, visibility, created_at, revealed_at, transcript, setup)
       values ($1, 'test-booker', $2, $3, 'A fountain', '[]', '[]', 'It rains.', 'They share an umbrella.', 'ready', $4, 'public', $5, $5, $6::jsonb, $7::jsonb)`,
      [id, a, b, ending, at.toISOString(), JSON.stringify(LINES), JSON.stringify({ venue })],
    );
    return id;
  }
  const admin = (path: string, init: RequestInit = {}, key: string | null = KEY) =>
    new Request(`${BASE_URL}${path}`, { ...init, headers: { ...(init.headers as Record<string, string> | undefined), ...(key ? { "x-frontier-key": key } : {}) } });
  const post = (body: Record<string, unknown>, key: string | null = KEY) => writeRoute(admin("/api/admin/novella", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }, key));
  const page = async (season: string) => renderToStaticMarkup((await NovellaPage({ params: Promise.resolve({ season }) })) as ReactElement).replace(/&#x27;/g, "'").replace(/&amp;/g, "&");

  it("plans only a closed season with house-cast dates in it", async () => {
    expect(await novellaPlanFor(t.db, "not-a-season")).toMatchObject({ ok: false, status: 404, error: "not_a_season" });
    expect(await novellaPlanFor(t.db, seasonAt(new Date()).id)).toMatchObject({ ok: false, status: 409, error: "season_running" });
    expect(await novellaPlanFor(t.db, closed())).toMatchObject({ ok: false, status: 409, error: "no_dates" });
    const first = await aired(RAFE, JUNIPER, 2);
    await aired(MARISOL, DEX, 5, "disaster");
    const planned = await novellaPlanFor(t.db, closed());
    expect(planned.ok && planned.plan.chapters.map((c) => c.kind)).toEqual(["opening", "date", "date", "closing"]);
    expect(planned.ok && planned.plan.chapters[1].episode_id).toBe(first);
    expect(planned.ok && planned.plan.chapters[1].messages[1].content).toContain("Rafe: So you review fountains?");
    // A stored venue id is told by its name, never as the id.
    await aired(TEO, NELL, 9, "second_date", closed(), "swan_pedalo");
    const named = await novellaPlanFor(t.db, closed());
    const swan = named.ok ? named.plan.chapters[3] : null;
    expect(swan?.title).toMatch(/^Teo and Nell, a swan pedal boat/);
    expect(JSON.stringify(swan)).not.toContain("swan_pedalo");
  });

  it("keeps a checked draft, shows nothing until it's published, and takes it down when it's written again", async () => {
    await aired(RAFE, JUNIPER, 2);
    await aired(MARISOL, DEX, 5, "disaster");
    const season = closed();
    expect(await saveNovella(t.db, season, { chapters: [prose()] })).toMatchObject({ ok: false, status: 422, error: "chapter_count" });
    const bad = await saveNovella(t.db, season, { chapters: [prose(), "Too short.", prose(), `${prose()}\n\nShe was a 15 year old girl on a date.`] });
    expect(bad).toMatchObject({ ok: false, status: 422, error: "chapters_refused", chapters: [{ n: 2, why: "short" }, { n: 4, why: "refused" }] });
    expect(await novellaOf(t.db, season, { drafts: true })).toBeNull();

    const chapters = [prose(320, "evening"), `## Chapter 2\n\n${prose(320, "fountain")}`, prose(320, "umbrella"), prose(320, "morning")];
    const saved = await saveNovella(t.db, season, { chapters, written_by: "qwen3:8b" });
    expect(saved.ok && saved.novella.chapters.map((c) => c.title)).toEqual(["Before the first date", "Rafe and Juniper, the fountain", "Marisol and Dex, the fountain", "After the last date"]);
    expect(saved.ok && saved.novella.chapters[1].text.startsWith("fountain0")).toBe(true);
    expect(saved.ok && saved.novella.words).toBeGreaterThan(1200);
    expect(saved.ok && saved.novella.published_at).toBeNull();

    // A draft is nobody's to read yet.
    expect(await novellaOf(t.db, season)).toBeNull();
    expect(await novellaShelf(t.db)).toEqual([]);
    await expect(page(season)).rejects.toThrow("NEXT_NOT_FOUND");
    expect((await bookMeta({ params: Promise.resolve({ season }) })).robots).toEqual({ index: false, follow: true });
    expect((await shelfMeta()).robots).toEqual({ index: false, follow: true });
    expect((await contentSitemap(t.db, BASE_URL)).some((e) => e.url.includes("/novella"))).toBe(false);
    const seasons = async () => renderToStaticMarkup((await SeasonsPage()) as ReactElement);
    expect(await seasons()).not.toContain('data-track="roundup-novella"');

    expect((await publishNovella(t.db, season, true))?.published_at).toBeTruthy();
    const html = await page(season);
    expect(html).toContain("Rafe and Juniper, the fountain");
    expect(html).toContain("umbrella3");
    expect(html).toContain("Written by an AI model (qwen3:8b)");
    expect(html).toContain('lang="en"');
    for (const id of [RAFE, JUNIPER, MARISOL, DEX]) expect(html).toContain(`href="${novellaTextHref(id)}"`);
    for (const c of HOUSE_CHARACTERS) expect(html).not.toContain(c.dealbreaker);
    expect((await bookMeta({ params: Promise.resolve({ season }) })).robots).toBeUndefined();
    expect(renderToStaticMarkup((await NovellaShelfPage()) as ReactElement)).toContain(`href="${novellaPath(season)}"`);
    const urls = (await contentSitemap(t.db, BASE_URL)).map((e) => e.url);
    expect(urls).toContain(`${BASE_URL}/novella`);
    expect(urls).toContain(`${BASE_URL}${novellaPath(season)}`);
    // The season's round-up on the show's page links to its book (David 2026-12-11: "How do I find the novella?").
    expect(await seasons()).toMatch(new RegExp(`<a data-track="roundup-novella" href="${novellaPath(season)}">Read the season as a book \\(\\d+ min\\) →</a>`));

    // The book itself is in English; who's in it is said in the reader's language.
    visitor.locale = "es";
    onTestFinished(() => void (visitor.locale = "en"));
    const read = await page(season);
    for (const { archetype } of HOUSE_CHARACTERS.filter((c) => [RAFE, JUNIPER, MARISOL, DEX].includes(c.id))) {
      expect(read).toContain(`>${tFor("es")(archetype)}<`);
      expect(read).not.toContain(archetype);
    }
    visitor.locale = "en";

    // Written again: a draft again, until someone has read the new one.
    expect((await saveNovella(t.db, season, { chapters })).ok).toBe(true);
    expect(await novellaOf(t.db, season)).toBeNull();
    expect(await publishNovella(t.db, "2020-01-01", true)).toBeNull();
    await expect(page("../../etc")).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("is the owner's desk: the plan, a save and a publish, each behind the admin key", async () => {
    expect((await planRoute(admin("/api/admin/novella", {}, null))).status).toBe(403);
    expect((await post({ action: "publish" }, null)).status).toBe(403);
    expect((await planRoute(admin("/api/admin/novella"))).status).toBe(409);
    await aired(TEO, NELL, 3, "friends");
    const got = await planRoute(admin("/api/admin/novella?season=last"));
    expect(got.status).toBe(200);
    const body = await got.json();
    expect(body.season).toBe(closed());
    expect(body.plan.chapters).toHaveLength(3);
    expect(body.novella).toBeNull();

    expect((await post({ action: "publish" })).status).toBe(404);
    expect((await post({ action: "save", chapters: [] })).status).toBe(422);
    const refused = await post({ action: "save", chapters: [prose(), "Short.", prose()] });
    expect(refused.status).toBe(422);
    expect((await refused.json()).chapters).toEqual([{ n: 2, why: "short" }]);
    const saved = await post({ action: "save", chapters: [prose(), prose(), prose()], written_by: "llama3.1" });
    expect(saved.status).toBe(200);
    expect((await saved.json()).novella.written_by).toBe("llama3.1");
    const out = await post({ action: "publish", season: closed() });
    expect((await out.json()).novella.path).toBe(novellaPath(closed()));
    expect((await novellaShelf(t.db)).map((n) => n.season.id)).toEqual([closed()]);
    expect((await (await post({ action: "unpublish" })).json()).novella.published_at).toBeNull();
  });
});

describe("the Mac script's pure parts", () => {
  const plan = { title: "Botchelor: <November>", blurb: "Dates & disasters.", chapters: [{ n: 1, title: "Before the first date" }, { n: 2, title: "Rafe & Juniper" }] };
  it("asks a local model for one chapter at a time, and counts what comes back", () => {
    const req = chapterRequest("qwen3:8b", [{ role: "user", content: "write" }]);
    expect(req).toMatchObject({ model: "qwen3:8b", stream: false, messages: [{ role: "user", content: "write" }] });
    expect(req.max_tokens).toBeGreaterThan(2000);
    expect(wordsIn("one two  three\nfour")).toBe(4);
    expect(NOVELLA_MIN_WORDS).toBeGreaterThanOrEqual(250);
  });

  it("makes the book's files, with the AI note and nothing unescaped", () => {
    const texts = ["It was <early>.\n\nNobody was ready.", "Rafe grinned."];
    const md = novellaMarkdown(plan, texts, "qwen3:8b");
    expect(md).toContain("## 2. Rafe & Juniper\n\nRafe grinned.");
    expect(md).toContain("Written by an AI model (qwen3:8b)");
    const html = novellaHtml(plan, texts, "qwen3:8b", "https://botchelor.test");
    expect(html).toContain("<title>Botchelor: &lt;November&gt;</title>");
    expect(html).toContain("<p>It was &lt;early&gt;.</p>\n<p>Nobody was ready.</p>");
    expect(html).toContain('<h2 id="chapter-2">2. Rafe &amp; Juniper</h2>');
    expect(html).toContain("Written by an AI model (qwen3:8b)");
    expect(html).toContain("https://botchelor.test/companion");
  });
});
