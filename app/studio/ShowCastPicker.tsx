import CastList from "@/app/CastList";
import { getT } from "@/lib/i18n/server";
import { msg } from "@/lib/i18n/translate";
import type { PgShowCastMember } from "@/lib/studio/pg";

const GROUPS = [
  { id: "cast", label: msg("The cast") },
  { id: "originals", label: msg("Botchelor originals") },
];

/**
 * The show's own characters, for anyone's Studio (lib/studio/pg.ts pgShowsOwnSql; David, 2026-12-01: "Why are the new
 * characters the originals not available in the sfw studio?"): the house cast and the Botchelor originals, folded under
 * one line so the page's own Studio stays its one job, with a search across all of them. Each opens /studio for them.
 */
export default async function ShowCastPicker({ cast, current, open = false }: { cast: PgShowCastMember[]; current?: string; open?: boolean }) {
  if (!cast.length) return null;
  const t = await getT();
  return (
    <details className="card studio-show-cast" open={open || undefined} data-studio-show-cast>
      <summary>
        <strong>{t("📸 Shoot one of the show's characters")}</strong> <span className="muted small">{cast.length}</span>
      </summary>
      <p className="muted small">{t("The house cast and the Botchelor originals have a Studio for you too. What you make of them is yours: your gallery, and the showcase if you share it.")}</p>
      <CastList cast={cast} groups={GROUPS.map((g) => ({ ...g, label: t(g.label) }))} current={current} href="/studio?character=" cls="studio-cast" empty={t("Nobody here yet.")} />
    </details>
  );
}
