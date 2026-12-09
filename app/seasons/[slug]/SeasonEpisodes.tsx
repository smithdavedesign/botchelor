import Link from "next/link";
import { getT } from "@/lib/i18n/server";

/** A lead season's episodes, one a held week, and its Tell All (lib/season-episode.ts, lib/tell-all.ts). Says nothing of how any ended. */
export default async function SeasonEpisodes({ path, weeks, tellAll }: { path: string; weeks: { week: number; finale: boolean }[]; tellAll: boolean }) {
  if (!weeks.length) return null;
  const t = await getT();
  return (
    <section className="card season-episodes" aria-labelledby="season-episodes-head" data-track-area="season-episodes">
      <h2 id="season-episodes-head">{t("Watch the season")}</h2>
      <p className="cta-row">
        {weeks.map((w) => (
          <Link key={w.week} className="button-ghost small" href={`${path}/week/${w.week}`} data-track="season-week">
            {w.finale ? t("The finale") : t("Week {n}", { n: w.week })}
          </Link>
        ))}
        {tellAll && (
          <Link className="button small" href={`${path}/tell-all`} data-track="season-tell-all">
            {t("The Suitors Tell All")}
          </Link>
        )}
      </p>
    </section>
  );
}
