"use client";

import { useState } from "react";
import { requestJson } from "@/app/request";
import Link from "next/link";
import { CORE_RATING_IDS, RATING_CATEGORIES, type RatingCategory } from "@/lib/rules";
import type { RatingCounts, RatingMine } from "@/lib/ratings";
import { trackConversion } from "@/app/conversion";
import { useT } from "@/app/I18nProvider";

type Props = {
  characterId: string;
  counts: RatingCounts;
  mine: RatingMine;
  isOwner: boolean;
  /** The row under the name in the page's header (Talk of the house, 2026-11-15): smaller chips, and the owner's note lives in the ⓘ beside it. */
  compact?: boolean;
};

/** In the header's compact row: the titles beside the two ratings, the ones people gave most (and the viewer's own), at most this many. */
const COMPACT_TITLES = 3;

/**
 * The audience rating control on a contestant card: a toggle chip per category, with live counts (none said at 0: "0
 * Likable" read as a verdict, 2026-11-28 design audit). The superlatives (Hottest, Biggest flirt…, the Heartsease world
 * PRD 2026-12-12) are votes like the two ratings; the compact row shows the leading ones and folds the rest.
 */
export default function RatingButtons({ characterId, counts, mine, isOwner, compact = false }: Props) {
  const [state, setState] = useState<{ counts: RatingCounts; mine: RatingMine }>({ counts, mine });
  const [busy, setBusy] = useState<RatingCategory | null>(null);
  const [error, setError] = useState<string | null>(null);
  const t = useT();

  async function toggle(category: RatingCategory) {
    setBusy(category);
    setError(null);
    const res = await requestJson(`/api/characters/${characterId}/ratings`, { category });
    setBusy(null);
    if (res.ok) {
      if (res.data.rated) trackConversion("character_rated", { category });
      setState((s) => ({
        counts: (res.data.counts as RatingCounts) ?? s.counts,
        mine: { ...s.mine, [category]: Boolean(res.data.rated) },
      }));
    } else {
      setError(res.message);
    }
  }

  if (isOwner) {
    return (
      <div className={compact ? "ratings ratings-compact" : "ratings"}>
        {RATING_CATEGORIES.filter((c) => CORE_RATING_IDS.includes(c.id) || state.counts[c.id] > 0).map((c) => (
          <span key={c.id} className="rating-chip is-count">
            {c.emoji} {state.counts[c.id]} {t(c.label).toLowerCase()}
          </span>
        ))}
        {!compact && <p className="muted">{t("Others rate your character: you can't rate your own.")}</p>}
      </div>
    );
  }

  const chip = (c: (typeof RATING_CATEGORIES)[number]) => (
    <button
      key={c.id}
      type="button"
      className={`rating-chip${state.mine[c.id] ? " on" : ""}`}
      disabled={busy === c.id}
      aria-pressed={state.mine[c.id]}
      onClick={() => toggle(c.id)}
    >
      <span aria-hidden>{c.emoji}</span> {state.counts[c.id] > 0 && `${state.counts[c.id]} `}<span>{t(c.label)}</span>
    </button>
  );
  // Compact: the two ratings, then the titles people gave most (and any the viewer gave), the rest folded.
  const titles = RATING_CATEGORIES.filter((c) => !CORE_RATING_IDS.includes(c.id));
  const leading = compact
    ? titles
        .filter((c) => state.counts[c.id] > 0 || state.mine[c.id])
        .sort((a, b) => state.counts[b.id] - state.counts[a.id])
        .slice(0, COMPACT_TITLES)
    : titles;
  const folded = titles.filter((c) => !leading.includes(c));
  return (
    <div className={compact ? "ratings ratings-compact" : "ratings"}>
      {RATING_CATEGORIES.filter((c) => CORE_RATING_IDS.includes(c.id)).map(chip)}
      {leading.map(chip)}
      {folded.length > 0 && (
        <details className="rating-more">
          <summary className="rating-chip">{t("+ Give a title")}</summary>
          {folded.map(chip)}
        </details>
      )}
      {!compact && (
        <Link className="small" href="/awards">
          {t("See who's winning every title")}
        </Link>
      )}
      {error && <span className="error">{error}</span>}
    </div>
  );
}
