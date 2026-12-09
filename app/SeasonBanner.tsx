import IntentLink from "@/app/IntentLink";
import Icon from "@/app/Icon";
import { seasonArc, type SeasonFormatDef } from "@/lib/season-format";
import { isMonthlySeason, seasonBanner, seasonNumber } from "@/lib/season-ref";
import { nextSeasonStart, seasonIdOf, seasonLabel } from "@/lib/season-window";
import { fillNodes } from "@/app/fillNodes";
import { english, type T } from "@/lib/i18n/translate";

const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

/**
 * The season in the chrome, on home and /watch. For the first week of a month: "Season 1 is over: watch the recap"
 * (David 2026-11-01; lib/season-ref.ts BANNER_DAYS), linking the season that just closed to its finale page. The rest
 * of the month: the arc (the design system, 2026-11-11): which season, which night, how far through the month, this
 * season's format when the page knows it, linking to the Reunion. Pure dates, no database.
 *
 * On a lead format (`def`, The Botchelor) the finale it counts to is the final rose (lib/season-format.ts seasonArc),
 * and the layout passes the season's own page as `href` (docs/season-page.md): /reunion stays in the show's tabs.
 *
 * `next`: next month's format, when it is a different one (the layout passes it only for a lead format). Beside this
 * month's chip it reads "Open Season · December: The Botchelor", so a home page that bills Nell as December's
 * Botchelor under an "Open Season" strip says which is which (GPT review, 2026-11-16).
 *
 * In the chrome of every spectator page, so prefetched on intent only (app/IntentLink.tsx).
 */
export default function SeasonBanner({
  now = new Date(),
  format = null,
  def = null,
  href = "/reunion",
  next = null,
  t = english,
}: {
  now?: Date;
  format?: string | null;
  def?: SeasonFormatDef | null;
  href?: string;
  next?: string | null;
  t?: T;
}) {
  // A lead format's first week opens on its own lead, not on last month's recap (2026-12-02, Season 3: "Season 2 is
  // over" sat over Teo's season all week). The recap stays on /seasons and the season's page.
  const closed = def?.lead ? null : seasonBanner(now);
  if (closed) {
    return (
      <IntentLink href={closed.path} className="season-banner">
        <Icon name="clapper" />
        <span className="season-banner-text">
          <strong>{fillNodes(t("Season {number} is over"), { number: closed.number })}</strong> <span className="season-banner-sub">{fillNodes(t("{label}: how it all went"), { label: closed.label })}</span>
        </span>
        <span className="season-banner-cta">{t("Watch the recap →")}</span>
      </IntentLink>
    );
  }
  const id = seasonIdOf(now);
  const number = seasonNumber(id);
  if (!isMonthlySeason(id) || number === null) return null;
  const { night, nights, left, pct, to } = seasonArc(now, def);
  // After a lead format's final rose the season still has nights left: the arc counts those, not a finale to come.
  const after = to === "end";
  const nextMonth = next && next !== format ? seasonLabel(seasonIdOf(nextSeasonStart(now))).split(" ")[0] : null;
  const label = `Season ${number}, ${seasonLabel(id)}, night ${night} of ${nights}, ${after ? `${days(left)} left in the season` : left === 0 ? "the finale is tonight" : `${days(left)} to the finale`}${nextMonth ? `; ${nextMonth} is ${next}` : ""}`;
  return (
    <IntentLink href={href} className="season-arc" aria-label={label} data-track="season-arc">
      <span className="season-arc-name">
        <span className="season-arc-long">{fillNodes(t("Season {number}"), { number })}</span>
        <span className="season-arc-short">S{number}</span>
      </span>
      <span className="season-arc-sep" aria-hidden="true">
        ·
      </span>
      <span className="season-arc-month">{seasonLabel(id)}</span>
      <span className="season-arc-sep" aria-hidden="true">
        ·
      </span>
      <span className="season-arc-night">{fillNodes(t("Night {night}"), { night })}</span>
      <span className="season-arc-track" aria-hidden="true">
        <span style={{ width: `${pct}%` }} />
      </span>
      <span className="season-arc-left">
        {after ? (
          left === 0 ? (
            t("Last night")
          ) : (
            t("{days} left", { days: days(left) })
          )
        ) : left === 0 ? (
          t("Finale tonight")
        ) : (
          <>
            <span className="season-arc-long">{t("{days} to the finale", { days: days(left) })}</span>
            <span className="season-arc-short">{t("{days} left", { days: days(left) })}</span>
          </>
        )}
      </span>
      {format && <span className="chip season-arc-format">{format}</span>}
      {nextMonth && (
        <span className="chip season-arc-format season-arc-next">
          {nextMonth}: {next}
        </span>
      )}
    </IntentLink>
  );
}
