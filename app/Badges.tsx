import Link from "next/link";
import { invitePath } from "@/lib/leagues";
import { badgeLabel } from "@/lib/rules";
import { seasonWords } from "@/lib/season-clock";
import type { Badge, PodiumEntry } from "@/lib/seasons";
import { fillNodes } from "@/app/fillNodes";
import { english, type T } from "@/lib/i18n/translate";

/** A closed season's top 3 in one league (M4). Badges are free and carry no prizes. */
export function Podium({ entries, t = english }: { entries: PodiumEntry[]; t?: T }) {
  return (
    <ol className="podium">
      {entries.map((entry, i) => (
        <li key={i} className={entry.me ? "me" : undefined}>
          <span className={`medal medal-${entry.place}`}>{badgeLabel(entry.place)}</span> <strong>{entry.name}</strong>
          {entry.me && t(" (you)")} <span className="muted">{fillNodes(t("· {points} points"), { points: entry.points })}</span>
        </li>
      ))}
    </ol>
  );
}

/** The viewer's own badges, across their leagues, newest season first. */
export function BadgeList({ badges, t = english, locale = "en" }: { badges: Badge[]; t?: T; locale?: string }) {
  return (
    <ul className="list">
      {badges.map((badge) => (
        <li key={`${badge.season_id}-${badge.league_id}`} className="card">
          {fillNodes(t("{span} in {link} {span2}"), { span: <span className={`medal medal-${badge.place}`}>{badgeLabel(badge.place)}</span>, link: <Link href={invitePath(badge.league_id)}>
            <strong>{badge.league_name}</strong>
          </Link>, span2: <span className="muted">
            {fillNodes(t("· {seasonLabel} · {points} points"), { seasonLabel: seasonWords(badge.season_id, t, locale), points: badge.points })}
          </span> })}
        </li>
      ))}
    </ul>
  );
}
