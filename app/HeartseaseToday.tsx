import Link from "next/link";
import StoryAction from "@/app/StoryAction";
import type { T } from "@/lib/i18n/translate";
import type { TabloidIssue } from "@/lib/tabloid";
import { townOn } from "@/lib/town-map";

/** How many stories the row shows; the rest are on /pier-pressure. */
const SHOWN = 3;

/**
 * "Heartsease today" (docs/PRDs/heartsease-world.md): the one row for the whole town on home and Watch, so the world
 * doesn't grow a row per feature. Today's top stories from Pier Pressure, each with its one action, and the way in.
 */
export default function HeartseaseToday({ issue, t, where }: { issue: TabloidIssue | null; t: T; where: "home" | "watch" }) {
  if (!issue?.stories.length) return null;
  return (
    <section className="card heartsease-today" aria-labelledby="heartsease-today-title" data-track-area={`${where}-heartsease`}>
      <div className="section-head">
        <h2 id="heartsease-today-title">{t("Heartsease today")}</h2>
        <Link href="/pier-pressure" data-track="world-tabloid-open" data-track-where={where}>
          {t("Read Pier Pressure")} →
        </Link>
        {/* The walkable town (app/town): the same row's second way in, so the world still has one row. */}
        {townOn() && (
          <Link href="/town" data-track="town-walk-in" data-track-where={where}>
            {t("Walk the town")} →
          </Link>
        )}
      </div>
      <ul>
        {issue.stories.slice(0, SHOWN).map((s, i) => (
          <li key={`${s.kind}-${i}`}>
            <strong>{s.headline}</strong>
            <StoryAction t={t} action={s.action} className="small" />
          </li>
        ))}
      </ul>
    </section>
  );
}
