import { dateFilm } from "@/lib/date-film-read";
import { airIfDue } from "@/lib/air";
import { getDb } from "@/lib/db";
import { getEpisodeView, type EpisodeView } from "@/lib/game";
import { handle, json, userIdFromRequest } from "@/lib/http";
import { rescueStuckJob } from "@/lib/jobs";
import { HIDDEN_EPISODE_MESSAGE } from "@/lib/rules";

/** One episode as the viewer may see it. Creator names appear only after every creator consents. */
export const GET = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const db = await getDb();
  // Dates air by default once their prediction window closes (lib/air.ts): opening one that's due airs it.
  await airIfDue(db, id).catch(() => null);
  const episode = await getEpisodeView(db, id, userIdFromRequest(req));
  if (!episode) return json({ error: "episode_not_found" }, 404);
  if (episode.hidden && !episode.is_creator) {
    return json({ error: "episode_hidden", message: HIDDEN_EPISODE_MESSAGE }, 404);
  }
  // A date whose writer died (a deploy, a crash) restarts the moment anyone waiting on it polls, as get_episode already
  // did for agents (#253): before, the site's own poll waited for the cron (2026-11-14 feedback: 11 minutes at 3 lines).
  if (episode.status === "generating") await rescueStuckJob(db, id).catch(() => false);
  // The date on film (lib/date-film.ts), once it has aired: its scenes and filmed diary-cam lines, for the day's clip
  // (scripts/clips) and anyone reading the date. Nothing while the date isn't one a stranger may see.
  const film = episode.revealed ? await dateFilm(db, id) : null;
  // Each one's glam shot (lib/show-shots.ts): the picture the daily clip opens on.
  const glam = episode.revealed ? glamShots(episode) : null;
  return json({ ...episode, ...(film ? { film } : {}), ...(glam ? { glam } : {}) });
});

/** {character id: glam shot address} for the date's two, or null when neither has one this viewer may see. */
function glamShots({ characters }: EpisodeView): Record<string, string> | null {
  const glam = characters.flatMap((c) => (c.shots?.glam ? [[c.id, c.shots.glam]] : []));

  return glam.length ? Object.fromEntries(glam) : null;
}
