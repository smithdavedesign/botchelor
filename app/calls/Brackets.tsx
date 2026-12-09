import Link from "next/link";
import { getDb } from "@/lib/db";
import { english, type T } from "@/lib/i18n/translate";
import { soft } from "@/lib/soft";
import { listTournaments, type TournamentSummary } from "@/lib/tournaments";

/**
 * The brackets open to votes, on Calls (the 2026-12-08 site frame; David chose "fold them, keep the features" on
 * 2026-12-09): /tournaments had been a room of its own and now redirects here (lib/site-redirects.ts). Running ones
 * first, then what's coming up; a finished bracket keeps its own page. Nothing at all when none is on.
 */
export async function openBrackets(): Promise<TournamentSummary[]> {
  const db = await getDb();
  const all = await listTournaments(db).catch(soft("brackets on calls", [] as TournamentSummary[]));
  return all.filter((t) => t.status !== "finished").sort((a, b) => Number(b.status === "running") - Number(a.status === "running"));
}

export default function Brackets({ open, t = english }: { open: TournamentSummary[]; t?: T }) {
  if (open.length === 0) return null;
  return (
    <section className="calls-brackets" id="brackets" aria-labelledby="brackets-head">
      <h2 id="brackets-head">{t("Brackets")}</h2>
      <p className="muted small">{t("Characters go head to head, and the audience decides who goes through. One vote a match.")}</p>
      <ul className="list">
        {open.map((b) => (
          <li key={b.id} className="card">
            <Link href={b.path}>
              <strong>{b.title}</strong>
            </Link>{" "}
            <span className="muted">{b.status === "running" ? t("Voting now") : t("Coming up")}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
