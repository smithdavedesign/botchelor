// "/" is the link posted to the launch sites, and it unfurled with the site's generic card: nothing of the season on
// now. While a season with a lead runs, its og:image is that season's poster, at the season page's poster address,
// which names the season and its phase, so a kept preview of "/" is fetched again when it changes.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { generateMetadata } from "@/app/page";
import { runningSeasonCard } from "@/app/seasons/season-poster";
import { setSeasonFormat } from "@/lib/season-format-store";
import { seasonRef } from "@/lib/season-ref";
import { SHARE_IMAGE } from "@/lib/seo";
import { startTestDb } from "./helpers";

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
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

const DECEMBER = "2026-12-01";
const NOV28 = new Date(Date.UTC(2026, 10, 28, 12));
const DEC5 = new Date(Date.UTC(2026, 11, 5, 12));
const poster = `${seasonRef(DECEMBER).path}/opengraph-image?phase=season`;

const ogImage = (m: Awaited<ReturnType<typeof generateMetadata>>) => {
  const images = m.openGraph?.images;
  return (Array.isArray(images) ? images[0] : images) as { url: string; width: number; height: number; type: string };
};

describe("the home page's link preview", () => {
  it("is the running lead season's poster, at an address naming the season and its phase", async () => {
    await setSeasonFormat(t.db, DECEMBER, "botchelor");
    expect(await runningSeasonCard(t.db, DEC5)).toMatchObject({ url: poster, width: 1200, height: 630, type: "image/jpeg" });
    // Not before it starts (November is still running), and not with the season page switched off.
    expect(await runningSeasonCard(t.db, NOV28)).toBeNull();
    vi.stubEnv("SEASON_PAGE_LIVE", "0");
    expect(await runningSeasonCard(t.db, DEC5)).toBeNull();
  });

  it("is the site's card when the season running has no lead", async () => {
    expect(await runningSeasonCard(t.db, DEC5)).toBeNull();
  });

  it("is what \"/\" names as its og:image", async () => {
    vi.useFakeTimers({ now: NOV28, toFake: ["Date"] });
    await setSeasonFormat(t.db, DECEMBER, "botchelor");
    expect(ogImage(await generateMetadata())).toEqual(SHARE_IMAGE);
    vi.setSystemTime(DEC5);
    const meta = await generateMetadata();
    expect(ogImage(meta).url).toBe(poster);
    expect(meta.title).toBeTruthy();
    expect(meta.alternates?.canonical).toBe("/");
  });
});
