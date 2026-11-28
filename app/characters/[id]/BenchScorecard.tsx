"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useT } from "@/app/I18nProvider";
import { clientMsg } from "@/lib/i18n/translate";
import { okJson } from "@/lib/ok-json";

type Dims = Partial<Record<"chemistry" | "audience" | "in_character" | "craft" | "handles_rejection" | "plays_clean", number>>;
type Card = { day: string; headline: number | null; dims: Dims };

const LABELS: Record<keyof Dims, string> = {
  chemistry: clientMsg("Chemistry"),
  audience: clientMsg("Audience"),
  in_character: clientMsg("In character"),
  craft: clientMsg("Craft"),
  handles_rejection: clientMsg("Takes a no"),
  plays_clean: clientMsg("Plays clean"),
};

/**
 * The character's Bench scorecard (lib/bench.ts), read after the page loads so it never adds to the page's own reads.
 * Nothing shows until there's a scorecard with at least one score.
 */
export default function BenchScorecard({ characterId }: { characterId: string }) {
  const t = useT();
  const [card, setCard] = useState<Card | null>(null);
  useEffect(() => {
    fetch(`/api/characters/${characterId}/bench`)
      .then(okJson)
      .then((d) => d && setCard((d as { scorecard: Card | null }).scorecard))
      .catch(() => {});
  }, [characterId]);
  const entries = card ? (Object.keys(LABELS) as (keyof Dims)[]).filter((k) => typeof card.dims[k] === "number") : [];
  if (!card || entries.length === 0) return null;
  return (
    <div className="bench-scorecard">
      <h3>
        {t("Bench scorecard")}
        {card.headline != null && <span className="muted"> · {t("{n} out of 100", { n: card.headline })}</span>}
      </h3>
      <ul className="muted small">
        {entries.map((k) => (
          <li key={k}>
            {t(LABELS[k])}: {card.dims[k]}
          </li>
        ))}
      </ul>
      <p className="muted small">
        <Link href="/agents/bench">{t("See the board")}</Link>
      </p>
    </div>
  );
}
