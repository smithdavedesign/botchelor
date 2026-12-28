// The episode page's shared copy for people signed out (2026-11-28, before the Product Hunt launch: every view of a
// date waited on 3-4 database round trips and took ~15 of the pool's 10 connections). An aired public date is read once
// for everyone signed out (lib/shared-cache.ts sharedWhen, lib/episode-shared.ts); a private, unlisted, unaired or
// hidden one, and anything a signed-in viewer sees, is read live every time and never kept. Each test changes the
// date straight in the database (no clear of the cache), so a copy that was kept would show.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const jar = vi.hoisted(() => ({ cookies: new Map<string, string>() }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (jar.cookies.has(name) ? { name, value: jar.cookies.get(name)! } : undefined), has: (name: string) => jar.cookies.has(name), getAll: () => [] }),
  headers: async () => new Headers(),
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => ({ refresh() {}, push() {}, replace() {}, back() {}, prefetch() {} }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

import { renderToStaticMarkup } from "react-dom/server";
import { episodeShareable, episodeSharedKey } from "@/lib/episode-shared";
import type { EpisodeView } from "@/lib/game";
import { setSharedCacheForTests } from "@/lib/shared-cache";
import { api, setupEpisode, startTestDb } from "./helpers";

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.reset();
  jar.cookies.clear();
  vi.spyOn(console, "log").mockImplementation(() => {});
  setSharedCacheForTests(true);
});
afterEach(() => {
  setSharedCacheForTests(null);
  vi.restoreAllMocks();
});

const as = (cookie: string | null) => {
  jar.cookies.clear();
  if (cookie) jar.cookies.set(cookie.split("=")[0], cookie.split("=")[1]);
};
const page = async (id: string) =>
  renderToStaticMarkup(await (await import("@/app/episodes/[id]/page")).default({ params: Promise.resolve({ id }), searchParams: Promise.resolve({}) }));
const metadata = async (id: string) => (await import("@/app/episodes/[id]/page")).generateMetadata({ params: Promise.resolve({ id }), searchParams: Promise.resolve({}) });
const visibility = (id: string, v: string) => t.db.query(`update episodes set visibility = $2 where id = $1`, [id, v]);

/** A date between a new owner's character and a house character, public by default; `aired`: its finale is out. */
async function date(aired: boolean) {
  const { creator, episode } = await setupEpisode("friends");
  if (aired) expect((await api.reveal(episode.id, creator)).status).toBeLessThan(300);
  return { owner: creator, id: episode.id as string };
}

describe("the episode page's shared copy", () => {
  it("shares an aired public date between people signed out, until it's made private", async () => {
    const { owner, id } = await date(true);
    as(null);
    const first = await page(id);
    expect(first).toContain("episode-page");
    // Private straight in the database, the cache not told: the kept copy still serves (that's the shared copy at work).
    await visibility(id, "private");
    expect(await page(id)).toBe(first);
    // The host's own change (PATCH /api/episodes/:id/visibility) drops it at once (lib/graph-cache.ts invalidateGraph).
    await visibility(id, "public");
    expect((await api.setVisibility(id, "private", owner)).status).toBeLessThan(300);
    as(null);
    await expect(page(id)).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("never keeps an unlisted date", async () => {
    const { id } = await date(true);
    await visibility(id, "unlisted");
    as(null);
    expect(await page(id)).toContain("episode-page");
    await visibility(id, "private");
    await expect(page(id)).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("never keeps an unaired date (still in its prediction window)", async () => {
    const { id } = await date(false);
    as(null);
    expect(await page(id)).toContain("episode-page");
    await visibility(id, "private");
    await expect(page(id)).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("never serves a private date from it, nor keeps one", async () => {
    const { owner, id } = await date(true);
    await visibility(id, "private");
    as(null);
    await expect(page(id)).rejects.toThrow("NEXT_NOT_FOUND");
    // Its owner sees it (live), and what they saw is never kept for anyone else.
    as(owner);
    expect(await page(id)).toContain("episode-page");
    as(null);
    await expect(page(id)).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("keeps nothing a signed-in viewer saw, even of an aired public date", async () => {
    const { owner, id } = await date(true);
    as(owner);
    expect(await page(id)).toContain("episode-page");
    await visibility(id, "private");
    as(null);
    await expect(page(id)).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("airs a due date on its first view, as before, and shares it only from then", async () => {
    const { id } = await date(false);
    // Past its prediction window: the first view (signed out) airs it.
    await t.db.query(`update episodes set created_at = now() - interval '1 hour' where id = $1`, [id]);
    as(null);
    expect(await page(id)).toContain("episode-page");
    expect((await t.db.query<{ aired: boolean }>(`select revealed_at is not null as aired from episodes where id = $1`, [id])).rows[0].aired).toBe(true);
    // Aired and public now: this view's copy is kept.
    await visibility(id, "private");
    expect(await page(id)).toContain("episode-page");
  });

  it("does the same for the page's title and link preview", async () => {
    const aired = await date(true);
    const unlisted = await date(true);
    await visibility(unlisted.id, "unlisted");
    as(null);
    const shared = await metadata(aired.id);
    await metadata(unlisted.id);
    // Moved straight in the database, the cache not told: the kept copy still has the old place, the unlisted date's is read again.
    await t.db.query(`update episodes set setting = 'A lighthouse with one chair' where id = any($1::text[])`, [[aired.id, unlisted.id]]);
    expect((await metadata(aired.id)).description).toBe(shared.description);
    expect((await metadata(unlisted.id)).description).toContain("lighthouse");
  });

  it("gives a private date's title to nobody else, a kept copy or not", async () => {
    const { owner, id } = await date(true);
    as(null);
    expect((await metadata(id)).title).toContain("×");
    await visibility(id, "private");
    await expect(metadata(id)).rejects.toThrow("NEXT_NOT_FOUND");
    as(owner);
    await expect(metadata(id)).resolves.toBeDefined();
  });
});

describe("which dates may be shared (lib/episode-shared.ts)", () => {
  const view = (over: Partial<EpisodeView>) => ({ status: "ready", revealed: true, visibility: "public", hidden: false, is_creator: false, is_host: false, ...over }) as EpisodeView;
  it("only an aired, finished, public, unhidden date seen by no one in particular", () => {
    expect(episodeShareable(view({}))).toBe(true);
    expect(episodeShareable(view({ visibility: "private" }))).toBe(false);
    expect(episodeShareable(view({ visibility: "unlisted" }))).toBe(false);
    expect(episodeShareable(view({ revealed: false }))).toBe(false);
    expect(episodeShareable(view({ status: "generating" }))).toBe(false);
    expect(episodeShareable(view({ hidden: true }))).toBe(false);
    expect(episodeShareable(view({ is_creator: true }))).toBe(false);
    expect(episodeShareable(view({ is_host: true }))).toBe(false);
    expect(episodeShareable(null)).toBe(false);
    expect(episodeSharedKey("abc")).toBe("episode:abc");
  });
});
