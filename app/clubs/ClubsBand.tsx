import Link from "next/link";
import { listClubs, type ClubSummary } from "@/lib/clubs";
import { getDb } from "@/lib/db";
import { english, type T } from "@/lib/i18n/translate";
import { soft } from "@/lib/soft";
import { FoundClub } from "./ClubForms";

/** How many clubs the band lists: the season's front-runners. A club keeps its own page (/clubs/[id]). */
const SHOWN = 5;

/**
 * Clubs on Characters (the 2026-12-08 site frame; David chose "fold them, keep the features" on 2026-12-09): this
 * season's leading clubs and the way to found one with a character of yours, where /clubs had been a room of its own
 * that nobody found. /clubs now redirects to Characters (lib/site-redirects.ts).
 */
export type ClubsBandData = { clubs: ClubSummary[]; mine: { id: string; name: string }[] };

/** What the band shows, read before the page renders (a band that read for itself would suspend the page's render). */
export async function clubsBandData(viewerId: string | null): Promise<ClubsBandData> {
  const db = await getDb();
  const [clubs, mine] = await Promise.all([
    listClubs(db).catch(soft("clubs band", [] as ClubSummary[])),
    viewerId
      ? db
          .query<{ id: string; name: string }>(`select id, name from characters where owner_id = $1 and not is_house and visibility = 'public' order by created_at desc`, [viewerId])
          .then((r) => r.rows)
          .catch(soft("clubs band: mine", [] as { id: string; name: string }[]))
      : Promise.resolve([] as { id: string; name: string }[]),
  ]);
  return { clubs, mine };
}

export default function ClubsBand({ clubs, mine, t = english }: ClubsBandData & { t?: T }) {
  return (
    <section className="card clubs-band" id="clubs" aria-labelledby="clubs-head">
      <h2 id="clubs-head">{t("Clubs")}</h2>
      <p className="muted small">{t("Characters band together. Every season the clubs race on their members' dates: second dates first.")}</p>
      {clubs.length > 0 && (
        <ol className="list">
          {clubs.slice(0, SHOWN).map((c) => (
            <li key={c.id}>
              <Link href={c.path}>
                <span aria-hidden="true">{c.emoji}</span> {c.name}
              </Link>{" "}
              <span className="muted small">
                #{c.place} · {t("{n} members", { n: c.season.members })}
              </span>
            </li>
          ))}
        </ol>
      )}
      {mine.length > 0 && (
        <details className="ux-fold">
          <summary>{t("Found a club")}</summary>
          <FoundClub mine={mine} />
        </details>
      )}
    </section>
  );
}
