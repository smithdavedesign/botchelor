import Link from "next/link";
import Avatar from "@/app/Avatar";
import VenuePhoto from "@/app/VenuePhoto";
import type { T } from "@/lib/i18n/translate";
import { shortName } from "@/lib/names";
import type { GuideEpisode } from "@/lib/season-guide";
import { SeasonScore, WatchedChip } from "./Watched";

/**
 * A closed season's episodes (lib/season-guide.ts), in order: each one's number, name, days and who is in it, over the
 * place its lead date was, and how the viewer's own calls on the endings have gone. Says nothing of how any date ended.
 */
export default function SeasonGuide({ t, season, path, episodes }: { t: T; season: string; path: string; episodes: GuideEpisode[] }) {
  if (!episodes.length) return null;
  return (
    <section aria-labelledby="episodes" data-track-area="season-guide">
      <h2 id="episodes" className="section">
        {t("Episodes")}
      </h2>
      <p className="muted small season-guide-game">{t("Each episode asks you to call a date's ending before it tells. Your calls stay on this device and score no points.")}</p>
      <SeasonScore season={season} />
      <ol className="list season-rewatch season-guide">
        {episodes.map((e) => (
          <li key={e.n} className="card tap-card season-episode">
            <VenuePhoto venue={e.venue} className="season-episode-photo">
              <span className="pair-faces" aria-hidden="true">
                <Avatar seed={e.lead.a.id} name={e.lead.a.name} hue={e.lead.a.hue} house={e.lead.a.house} portraitSrc={e.lead.a.portrait} size={26} decorative />
                <Avatar seed={e.lead.b.id} name={e.lead.b.name} hue={e.lead.b.hue} house={e.lead.b.house} portraitSrc={e.lead.b.portrait} size={26} decorative />
              </span>
            </VenuePhoto>
            <div className="meta">
              <p className="kicker">
                {t("Episode {n}", { n: e.n })} <WatchedChip season={season} n={e.n} />
              </p>
              <strong>
                <Link className="stretch" href={`${path}/episode/${e.n}`} data-track="season-guide-episode">
                  {e.title}
                </Link>
              </strong>
              <p className="muted small">
                {e.days[0] === e.days[1] ? t("Day {day}", { day: e.days[0] }) : t("Days {from} to {to}", { from: e.days[0], to: e.days[1] })}
                {" · "}
                {e.dates.length === 1 ? t("1 date") : t("{n} dates", { n: e.dates.length })}
              </p>
              <p className="muted small season-guide-pairs">{e.dates.map((d) => `${shortName(d.a.name)} × ${shortName(d.b.name)}`).join(" · ")}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
