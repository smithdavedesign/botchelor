import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import EpisodeOg from "@/app/episodes/[id]/opengraph-image";
import CharacterOg from "@/app/characters/[id]/opengraph-image";
import StaticOg from "@/app/opengraph-image";
import { recordAsset, reviewAsset } from "@/lib/assets";
import { SHARE_IMAGE } from "@/lib/seo";
import { REPORT_HIDE_THRESHOLD } from "@/lib/rules";
import { portraitJpeg } from "@/lib/date-photo";
import { BEARD, fullLength, HAIR, share } from "./drawn-person";
import { api, HOUSE_PARTNER_ID, newUserCookie, setupEpisode, startTestDb } from "./helpers";

// The 8-byte PNG signature. ImageResponse renders lazily, so reading the body is what actually runs Satori
// — the exact step that crashed the episode card ("Expected <div> to have display: flex ... >1 child").
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const renderPng = async (res: Response) => {
  const buf = Buffer.from(await res.arrayBuffer());
  expect(buf.length).toBeGreaterThan(1000);
  expect(buf.subarray(0, 8)).toEqual(PNG_MAGIC);
};

describe("opengraph images render to PNG (next/og / Satori)", () => {
  let t: Awaited<ReturnType<typeof startTestDb>>;
  beforeAll(async () => { t = await startTestDb(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => { await t.reset(); });

  it("the episode box-score card renders AFTER the finale airs (the box-score branch)", async () => {
    const { creator, episode } = await setupEpisode("second_date");
    await api.reveal(episode.id, creator); // the box score becomes visible to spectators
    await renderPng(await EpisodeOg({ params: Promise.resolve({ id: episode.id }) }));
  });

  it("the episode card renders BEFORE the finale (the teaser branch)", async () => {
    const { episode } = await setupEpisode("friends");
    await renderPng(await EpisodeOg({ params: Promise.resolve({ id: episode.id }) }));
  });

  it("a date hidden after reports gets the plain card, with neither names nor box score", async () => {
    const { creator, episode } = await setupEpisode("second_date");
    await api.reveal(episode.id, creator);
    const bytes = async (id: string) => Buffer.from(await (await EpisodeOg({ params: Promise.resolve({ id }) })).arrayBuffer());
    const plain = await bytes("no-such-date");
    expect((await bytes(episode.id)).equals(plain)).toBe(false);
    for (let i = 0; i < REPORT_HIDE_THRESHOLD; i++) await api.report({ episode_id: episode.id }, newUserCookie());
    expect((await bytes(episode.id)).equals(plain)).toBe(true);
  });

  it("the character card renders", async () => {
    const { character } = await setupEpisode();
    await renderPng(await CharacterOg({ params: Promise.resolve({ id: character.id }) }));
  });

  it("both cards render with an OC's generated portrait embedded (and the house partner's, on the episode card)", async () => {
    const { character, episode } = await setupEpisode();
    const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
    await reviewAsset(t.db, await recordAsset(t.db, { content_rating: "pg", character_id: character.id, kind: "portrait", source_type: "generated", source_model: "openai:test", url: png }), "approved");
    await renderPng(await CharacterOg({ params: Promise.resolve({ id: character.id }) }));
    await renderPng(await EpisodeOg({ params: Promise.resolve({ id: episode.id }) }));
  });

  it("a made character's card has their whole head in it: it was cut off at the eyes (2026-12-28)", async () => {
    const { character } = await setupEpisode();
    await reviewAsset(t.db, await recordAsset(t.db, { content_rating: "pg", character_id: character.id, kind: "portrait", source_type: "generated", source_model: "test", url: `data:image/png;base64,${(await fullLength()).toString("base64")}` }), "approved");
    const card = Buffer.from(await (await CharacterOg({ params: Promise.resolve({ id: character.id }) })).arrayBuffer());
    // The tile is 300 px square, an eighth of the card.
    expect(await share(card, HAIR)).toBeGreaterThan(0.02 / 8);
    expect(await share(card, BEARD)).toBeGreaterThan(0.02 / 8);
  });

  it("a house character's face is on the date's card too, not their initials", async () => {
    expect(await portraitJpeg(t.db, HOUSE_PARTNER_ID, { width: 96, height: 96 })).toMatch(/^data:image\/jpeg;base64,/);
    const { episode } = await setupEpisode();
    expect((await EpisodeOg({ params: Promise.resolve({ id: episode.id }) })).headers.get("x-ai-generated")).toBeTruthy();
  });

  it("both cards are cached a day at the CDN, with or without a portrait (2026-11-01 audit, R7: 8–11 s, every unfurl)", async () => {
    const { character, episode } = await setupEpisode();
    for (const res of [await CharacterOg({ params: Promise.resolve({ id: character.id }) }), await EpisodeOg({ params: Promise.resolve({ id: episode.id }) })]) {
      expect(res.headers.get("cache-control")).toContain("s-maxage=86400");
    }
    const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
    await reviewAsset(t.db, await recordAsset(t.db, { content_rating: "pg", character_id: character.id, kind: "portrait", source_type: "generated", source_model: "openai:test", url: png }), "approved");
    expect((await CharacterOg({ params: Promise.resolve({ id: character.id }) })).headers.get("cache-control")).toContain("s-maxage=86400");
  });

  it("the site card renders", async () => {
    await renderPng(await StaticOg());
  });

  it("the site card every page names is a .png address, drawn at build time and kept by the CDN (2026-11-22 audit)", async () => {
    const card = await import("@/app/share-card.png/route");
    expect(card.dynamic).toBe("force-static");
    const res = await card.GET();
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("cache-control")).toBe("public, max-age=86400, s-maxage=604800");
    await renderPng(res);
    expect(SHARE_IMAGE.url).toBe("/share-card.png");
  });
});
