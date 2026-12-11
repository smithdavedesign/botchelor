import { getDb } from "@/lib/db";
import { houseCamFeed } from "@/lib/house-cam";
import { handle, json } from "@/lib/http";

export const dynamic = "force-dynamic";

/**
 * What the house cam shows (lib/house-cam.ts): the season's latest aired house-cast dates, lines only, and the open
 * vote. Public, the same for everyone and all of it already on the site, so it is kept a few minutes at the edge: the
 * Mac's stream script (scripts/house-cam/stream.mjs) reads it every few minutes and costs the show next to nothing.
 */
export const GET = handle(async () => {
  const res = json(await houseCamFeed(await getDb()));
  res.headers.set("cache-control", "public, max-age=60, s-maxage=300, stale-while-revalidate=600");
  return res;
});
