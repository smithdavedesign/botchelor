import { getDb } from "@/lib/db";
import { contactEmail } from "@/lib/legal-entity";
import { podEpisodes, podFeed } from "@/lib/pod";
import { siteUrl } from "@/lib/site";

export const dynamic = "force-dynamic";

/**
 * The Botchelor Pod's feed (lib/pod.ts): what Apple Podcasts, Spotify and the rest read. One item per public episode,
 * newest first. The show's public contact address, where one is set, is the owner the directories write to when the
 * show is claimed. Fifteen minutes at the browser and the edge: the apps ask often and it changes once a week.
 */
export async function GET() {
  const episodes = await podEpisodes(await getDb());
  return new Response(podFeed(episodes, siteUrl(), contactEmail()), {
    headers: { "content-type": "application/rss+xml; charset=utf-8", "cache-control": "public, max-age=900, s-maxage=900" },
  });
}
