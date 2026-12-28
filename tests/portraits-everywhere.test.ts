import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import Avatar from "@/app/Avatar";
import { recordAsset, reviewAsset } from "@/lib/assets";
import { portraitJpeg } from "@/lib/date-photo";
import { listOpenCharacters } from "@/lib/dating";
import { getEpisodeView, listFeed, listMyCharacters } from "@/lib/game";
import { listCast } from "@/lib/mechanics";
import { topRatedCharacters } from "@/lib/ratings";
import { api, newUserCookie, setupEpisode, startTestDb, userIdOf, validCharacter } from "./helpers";

/**
 * An OC's generated (BYOK) portrait used to show on its own card only: every other place the character appears
 * (the episode it dated in, the feed, the cast, the creator's list) drew the initials tile instead. Each list of
 * characters now carries `portrait` (lib/assets.ts portraitPathSql), and every <Avatar> passes it on.
 */
const PNG = `data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==`;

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

async function portrait(characterId: string, status: "approved" | "rejected" | "pending" = "approved"): Promise<string> {
  const id = await recordAsset(t.db, { content_rating: "pg", character_id: characterId, kind: "portrait", source_type: "generated", source_model: "openai:test", url: PNG });
  if (status !== "pending") await reviewAsset(t.db, id, status);
  return id;
}

describe("an OC's generated portrait shows wherever the character does", () => {
  it("in its episode (header, chat thread, scene), the feed, the creator's list, the cast and the leaderboard", async () => {
    const { creator, character, episode } = await setupEpisode();
    const path = `/api/assets/${await portrait(character.id)}`;
    await api.rateCharacter(character.id, "likable", newUserCookie());

    const view = await getEpisodeView(t.db, episode.id, null);
    expect(view?.characters.find((c) => c.id === character.id)?.portrait).toBe(path);
    expect((await listFeed(t.db, null))[0].characters.find((c) => c.id === character.id)?.portrait).toBe(path);
    expect((await listMyCharacters(t.db, userIdOf(creator)))[0].portrait).toBe(path);
    expect((await listCast(t.db)).find((c) => c.id === character.id)?.portrait).toBe(path);
    expect((await topRatedCharacters(t.db, "likable"))[0]).toMatchObject({ id: character.id, portrait: path });
  });

  it("in the creator's 'open to dates' picker", async () => {
    const other = await (await api.createCharacter(validCharacter({ name: "Otto Fenn", open_to_dates: true }), newUserCookie())).json();
    const path = `/api/assets/${await portrait(other.id)}`;
    expect((await listOpenCharacters(t.db, null)).find((c) => c.id === other.id)?.portrait).toBe(path);
  });

  it("only an approved portrait, and the newest one", async () => {
    const { character, episode } = await setupEpisode();
    const mine = async () => (await getEpisodeView(t.db, episode.id, null))?.characters.find((c) => c.id === character.id)?.portrait;
    await portrait(character.id, "pending");
    await portrait(character.id, "rejected");
    expect(await mine()).toBeNull();
    const older = await portrait(character.id);
    await t.db.query(`update character_assets set created_at = now() - interval '1 day' where id = $1`, [older]);
    const newest = await portrait(character.id);
    expect(await mine()).toBe(`/api/assets/${newest}`);
  });

  it("the avatar draws it, and a house character still uses its reviewed file", () => {
    const oc = renderToStaticMarkup(createElement(Avatar, { seed: "oc-1", name: "Cass Vega", portraitSrc: "/api/assets/abc" }));
    expect(oc).toContain('src="/api/assets/abc.webp?w=128&amp;cut=head"'); // the small copy for twice its default 48px (lib/portraits.ts sized)
    const house = renderToStaticMarkup(createElement(Avatar, { seed: "house-dex", name: "Dex Okafor", house: true, portraitSrc: "/api/assets/ledger-row" }));
    expect(house).toContain('src="/cast/house-dex-v5-128.webp"'); // the house look (lib/portraits.ts v5), its 128px copy at 48px
  });

  it("the share cards embed it as a small JPEG, whatever it's kept as: their rasterizer draws a webp as nothing", async () => {
    const { character } = await setupEpisode();
    const onCard = () => portraitJpeg(t.db, character.id, { width: 96, height: 96 });
    expect(await onCard()).toBeNull();
    for (const kept of ["png", "webp"] as const) {
      const bytes = await sharp({ create: { width: 200, height: 260, channels: 3, background: "#7a4a9c" } })[kept]().toBuffer();
      const id = await recordAsset(t.db, { content_rating: "pg", character_id: character.id, kind: "portrait", source_type: "generated", source_model: "x", url: `data:image/${kept};base64,${bytes.toString("base64")}` });
      await reviewAsset(t.db, id, "approved");
      const jpeg = /^data:image\/jpeg;base64,(.+)$/.exec((await onCard()) ?? "");
      expect(await sharp(Buffer.from(jpeg?.[1] ?? "", "base64")).metadata(), kept).toMatchObject({ width: 96, height: 96, format: "jpeg" });
      await t.db.query(`delete from character_assets where id = $1`, [id]);
    }
  });
});
