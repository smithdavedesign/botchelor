"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import ShareButton from "@/app/ShareButton";
import { useT } from "@/app/I18nProvider";
import { requestJson } from "@/app/request";
import type { AdviceChair } from "@/lib/advice";

export type TakeCard = { who: string; name: string; first: string; archetype: string; chair: AdviceChair; text: string; votes: number; textHref: string; shareHref: string; face: ReactNode };

/**
 * The three takes on one Dear Botchelor question (lib/advice.ts), each with its vote, its "Text them" and its own link
 * to share. The counts show once this viewer has picked (or straight away when the page already knows their pick), so
 * a vote isn't just a vote for whoever is ahead.
 */
export default function AdviceTakes({ slug, question, takes, myPick, lead }: { slug: string; question: string; takes: TakeCard[]; myPick: string | null; lead: string | null }) {
  const t = useT();
  const [pick, setPick] = useState<string | null>(myPick);
  const [counts, setCounts] = useState<Record<string, number>>(Object.fromEntries(takes.map((x) => [x.who, x.votes])));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const chair: Record<AdviceChair, string> = { kind: t("The kind one"), blunt: t("The blunt one"), funny: t("The funny one") };

  async function vote(who: string) {
    if (busy || who === pick) return;
    setBusy(true);
    setError(null);
    try {
      const { ok, data, message } = await requestJson("/api/advice/vote", { slug, pick: who });
      if (ok && typeof data.pick === "string" && data.counts && typeof data.counts === "object") {
        setPick(data.pick);
        setCounts(data.counts as Record<string, number>);
      } else {
        setError(message);
      }
    } catch {
      setError(t("That vote didn't go through. Try again."));
    }
    setBusy(false);
  }

  return (
    <div className="advice-takes" data-track-area="advice-takes">
      {takes.map((x) => {
        const n = counts[x.who] ?? 0;
        const mine = pick === x.who;
        return (
          <article key={x.who} id={`take-${x.who}`} className={`card advice-take advice-take-${x.chair}${lead === x.who ? " advice-take-lead" : ""}`} data-chair={x.chair}>
            <header className="advice-take-head">
              {x.face}
              <div>
                <h2>
                  <Link href={`/characters/${x.who}`}>{x.name}</Link>
                </h2>
                <p className="muted small">{`${chair[x.chair]} · ${x.archetype}`}</p>
              </div>
            </header>
            <blockquote className="advice-take-text">{x.text}</blockquote>
            <p className="cta-row advice-take-actions">
              <button type="button" className={mine ? "button small" : "button secondary small"} aria-pressed={mine} disabled={busy} onClick={() => vote(x.who)} data-track="advice-vote">
                {mine ? `✓ ${t("Best take")}` : t("Best take")}
              </button>
              <Link className="button secondary small" href={x.textHref} rel="nofollow" data-track="advice-text">
                {t("Liked {name}'s take? Text {name}", { name: x.first })}
              </Link>
              <ShareButton track="share-advice-take" path={x.shareHref} title={t("{name} on: {question}", { name: x.first, question })} label={`🔗 ${t("Share")}`} />
            </p>
            {pick && (
              <p className="muted small advice-take-count" aria-live="polite">
                {t("{n} of {total} votes", { n, total })}
              </p>
            )}
          </article>
        );
      })}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
