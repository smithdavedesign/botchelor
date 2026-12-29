import Link from "next/link";
import Avatar from "@/app/Avatar";
import Icon from "@/app/Icon";
import { english, msg, type T } from "@/lib/i18n/translate";
import { shortName } from "@/lib/names";
import type { SeasonRole } from "@/lib/season-rivalry";
import type { SeasonStorylines, Storyline } from "@/lib/season-storyline";

const ROLE_WORDS: Record<SeasonRole, string> = { villain: msg("The villain"), jealous: msg("The jealous one"), schemer: msg("The schemer") };

/** A suitor's week in words: her dates with the lead since the last ceremony (the season page's own words). */
function weekLine(s: Storyline, lead: string, t: T): string {
  return s.dates_this_week === 0
    ? t("No date with {name} yet this week", { name: lead })
    : s.dates_this_week === 1
      ? t("1 date with {name} this week", { name: lead })
      : t("{n} dates with {name} this week", { n: s.dates_this_week, name: lead });
}

/**
 * The season's lineup, at the top of Watch on a lead month (2026-12-12, the Watch audit: the show sat two and a half
 * screens down on a phone, and the cast were 40-pixel circles). The lead, then each suitor as a portrait card with her
 * storyline (lib/season-storyline.ts): roses held, her dates this week, who she is up against, the role she plays, who
 * is in danger on Sunday, and her messiest line to camera, which opens the date it is from. Those gone home stay, dimmed,
 * at the end. Never how a date ended: the storyline carries none.
 *
 * Once the finale has been held (2026-12-29: for the season's last days the block still read "Teo and the 2 still in"
 * and asked for a vote, two days after the final rose), the heading says who got it, nothing asks for a vote, and the
 * two finalists' cards drop the week's race: her dates this week, who she is up against.
 */
export default function CastLineup({ story, t = english }: { story: SeasonStorylines; t?: T }) {
  const lead = shortName(story.lead.name);
  const inPlay = story.cast.filter((s) => s.state === "in");
  const out = story.cast.filter((s) => s.state === "out");
  const name = new Map(story.cast.map((s) => [s.character_id, shortName(s.name)]));
  const chosen = story.final_rose;

  if (!story.cast.length) return null;

  return (
    <section className="watch-block cast-lineup" aria-labelledby="cast-lineup-head" data-track-area="cast-lineup">
      <div className="cast-lineup-top">
        <h2 id="cast-lineup-head" className="watch-block-head">
          <Icon name="rose" />{" "}
          {chosen && name.has(chosen) ? t("{lead} gave the final rose to {winner}", { lead, winner: name.get(chosen)! }) : t("{lead} and the {n} still in", { lead, n: inPlay.length })}
        </h2>
        {!chosen && (
          <a href="#rose-ceremony" className="button-ghost small" data-track="lineup-vote">
            {t("Who should {name} keep? Vote →", { name: lead })}
          </a>
        )}
      </div>
      <ul className="cast-lineup-row scroll-row">
        <li className="cast-card is-lead">
          <Link href={`/characters/${story.lead.id}`} className="cast-card-face">
            <Avatar seed={story.lead.id} name={story.lead.name} hue={story.lead.hue} house={story.lead.house} portraitSrc={story.lead.portrait} size={320} fill tall eager />
            <span className="cast-card-name">{lead}</span>
          </Link>
          <p className="cast-card-role small">{t("The lead")}</p>
        </li>
        {[...inPlay, ...out].map((s) => (
          <li key={s.character_id} className={`cast-card is-${s.state}${s.in_danger ? " is-danger" : ""}`}>
            <Link href={`/characters/${s.character_id}`} className="cast-card-face">
              <Avatar seed={s.character_id} name={s.name} hue={s.hue} house={s.house} portraitSrc={s.portrait} size={320} fill tall />
              {s.in_danger && <span className="cast-card-flag">{t("In danger on Sunday")}</span>}
              {s.state === "in" && s.roses > 0 && (
                <span className="cast-card-roses" aria-hidden>
                  {"🌹".repeat(Math.min(s.roses, 4))}
                </span>
              )}
              <span className="cast-card-name">{shortName(s.name)}</span>
            </Link>
            {s.state === "out" ? (
              s.out_week !== null && <p className="cast-card-line small">🥀 {t("Went home in week {week}", { week: s.out_week })}</p>
            ) : chosen ? (
              // The race is over: no week to count and nobody to be up against.
              s.character_id === chosen && <p className="cast-card-role small">🌹 {t("The final rose")}</p>
            ) : (
              <>
                {s.role && <p className="cast-card-role small">{t(ROLE_WORDS[s.role])}</p>}
                <p className="cast-card-line small">{weekLine(s, lead, t)}</p>
                {s.rival_id && name.has(s.rival_id) && <p className="cast-card-line small">{t("Up against {name}", { name: name.get(s.rival_id)! })}</p>}
              </>
            )}
            {s.messiest_line && s.episode_id && (
              <Link href={`/episodes/${s.episode_id}`} prefetch={false} className="cast-card-quote small" data-track="lineup-quote">
                “{s.messiest_line.length > 110 ? `${s.messiest_line.slice(0, 107).trimEnd()}…` : s.messiest_line}”
              </Link>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
