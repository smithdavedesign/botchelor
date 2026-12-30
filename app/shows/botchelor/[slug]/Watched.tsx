"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import Icon from "@/app/Icon";
import { useT } from "@/app/I18nProvider";
import { scoreOf, seasonCalls, watchedEpisodes } from "./watched-store";

/** The episodes this browser has played to the end, once the page is in it: the server draws the list for nobody in particular. */
function useWatched(season: string): number[] {
  const [seen, setSeen] = useState<number[]>([]);
  useEffect(() => setSeen(watchedEpisodes(season)), [season]);
  return seen;
}

/** "Watched", on an episode this browser has played through. */
export function WatchedChip({ season, n }: { season: string; n: number }) {
  const t = useT();
  return useWatched(season).includes(n) ? <span className="chip season-guide-watched">{t("Watched")}</span> : null;
}

/** The season's Play button: its first episode, or, coming back, the first one not watched yet. */
export function PlayNext({ season, path, episodes }: { season: string; path: string; episodes: number[] }) {
  const t = useT();
  const seen = useWatched(season);
  const next = episodes.find((n) => !seen.includes(n)) ?? episodes[0];
  return (
    <Link className="button" href={`${path}/episode/${next}`} data-track="season-guide-play">
      <Icon name="play" /> {seen.length && next !== episodes[0] ? t("Continue with episode {n}", { n: next }) : t("Play episode {n}", { n: next })}
    </Link>
  );
}

/** How this browser's calls on the season's endings have gone so far (the episodes ask, EpisodePlayer.tsx); nothing until one is settled. */
export function SeasonScore({ season }: { season: string }) {
  const t = useT();
  const [score, setScore] = useState({ called: 0, right: 0 });
  useEffect(() => setScore(scoreOf(seasonCalls(season))), [season]);
  return score.called ? <p className="season-guide-score">{t("Your calls this season: {right} of {n} right.", { right: score.right, n: score.called })}</p> : null;
}
