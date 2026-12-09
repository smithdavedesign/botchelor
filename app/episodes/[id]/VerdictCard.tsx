"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import Avatar from "@/app/Avatar";
import { queueEvent } from "@/app/engagement";
import PushToggle from "@/app/notifications/PushToggle";
import { requestJson } from "@/app/request";
import type { CharacterRef } from "@/lib/game";
import type { ShareNextCard } from "@/lib/share-next";
import AfterDarkBridge from "./AfterDarkBridge";
import { useT } from "@/app/I18nProvider";
import { fillNodes } from "@/app/fillNodes";
import CastingVerdictLine from "./CastingVerdictLine";
import ShareEnding from "./ShareEnding";
import ShareNext from "./ShareNext";

export type VerdictCardProps = {
  episodeId: string;
  endingLabel: string;
  /** The creator's own character (the one that will text), and the one it dated. */
  you: CharacterRef;
  partner: CharacterRef;
  /** Its own reflection on the date (episodes.reflections, best effort): the preview of the first text. */
  preview: string | null;
  /** The site's VAPID public key, when push is set up (lib/push.ts): the "Tell me when they text" row. */
  pushKey: string | null;
  onRestart: () => void;
  /**
   * The ending isn't final yet (GeneratingPoller.tsx passes it only then), so "Hear from" waits and says so. Once the
   * early verdict is in, POST /api/companion/after-date takes the date while it's still being finished (recap, texts,
   * reflections): the first text is the ending and the debrief, with no reflection yet.
   */
  pending?: boolean;
  /** The After Dark bridge's link, when this viewer sees the line on this date (lib/adult/bridge.ts); else nothing. */
  afterDark?: { href: string } | null;
  /** The date's report card (lib/report-card.ts), once it has aired: graded, with its own share. Else nothing. */
  reportCard?: string | null;
  /** The owner's "who should go next?" card (lib/share-next.ts), once it aired publicly: in place of the viewer's share. */
  shareNext?: ShareNextCard | null;
};

const firstNameOf = (name: string) => name.trim().split(/\s+/)[0] || name;

/**
 * The end of a creator's just-filmed date (the 2026-11-14 core plan, PR2): the one moment with feeling gets a next step.
 * The ending, who they dated, a line of what their character thought, and "Hear from {first}": the character texts them
 * about the date in its companion thread (POST /api/companion/after-date, lib/after-date-text.ts), which is also the
 * opt-in for its later texts. Under it, notifications for when it texts (email where push can't work here), the share
 * every viewer gets, and Watch again. Keeps `.theater-verdict` and `.ending`: scripts/clips/daily-clip.mjs records up to
 * them.
 */
export default function VerdictCard({ episodeId, endingLabel, you, partner, preview, pushKey, onRestart, pending = false, afterDark = null, reportCard = null, shareNext = null }: VerdictCardProps) {
  const router = useRouter();
  const first = firstNameOf(you.name);
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [signIn, setSignIn] = useState(false);

  async function hear() {
    setBusy(true);
    setError(null);
    setSignIn(false);
    try {
      const { ok, data, message } = await requestJson("/api/companion/after-date", { episode_id: episodeId });
      if (ok && typeof data.href === "string") {
        // The funnel's "Heard from their character" (lib/engagement.ts): the thread opened, with the text in it.
        queueEvent("after_date_text_opened", { sent: data.sent === true });
        router.push(data.href);
        return;
      }
      setError(message);
      setSignIn(data.error === "sign_in" || data.error === "guest_used_up");
    } catch {
      setError(t("Network error. Try again."));
    }
    setBusy(false);
  }

  return (
    <div className="theater-verdict verdict-card">
      <p className="ending">{endingLabel}</p>
      <div className="verdict-pair" aria-hidden="true">
        <Avatar seed={you.id} name={you.name} hue={you.hue} house={you.house} portraitSrc={you.portrait} size={44} round />
        <span className="verdict-x">×</span>
        <Avatar seed={partner.id} name={partner.name} hue={partner.hue} house={partner.house} portraitSrc={partner.portrait} size={44} round />
      </div>
      <p className="verdict-names">
        {fillNodes(t("{you} and {partner}"), { you: <strong>{you.name}</strong>, partner: <strong>{partner.name}</strong> })}
      </p>
      {preview ? (
        <blockquote className="verdict-preview">
          <span className="verdict-preview-who">{t("{name}, afterwards:", { name: first })}</span> “{preview}”
        </blockquote>
      ) : (
        <p className="verdict-will-text">{t("{name} will text you about it.", { name: first })}</p>
      )}
      <p className="verdict-actions">
        <button type="button" className="primary" onClick={() => void hear()} disabled={busy || pending} data-track="hear-from" aria-describedby={pending ? "verdict-pending" : undefined}>
          {busy ? t("Opening…") : t("Hear from {name}", { name: first })}
        </button>
      </p>
      {reportCard && (
        <p className="verdict-report">
          <Link className="button-ghost" href={reportCard} data-track="report-card-open">
            📝 {t("See its report card")}
          </Link>
        </p>
      )}
      <CastingVerdictLine episodeId={episodeId} />
      {pending && (
        <p className="muted small verdict-pending" id="verdict-pending" role="status">
          {t("Wrapping up the date; {name} can text you in a moment.", { name: first })}
        </p>
      )}
      {error && (
        <p className="error small">
          {error}
          {signIn && (
            <>
              {" "}
              <Link href={`/account?next=${encodeURIComponent(`/episodes/${episodeId}?play=1`)}`} data-track="hear-from-signup">
                {t("Make a free account")} →
              </Link>
            </>
          )}
        </p>
      )}
      {pushKey && (
        <PushToggle
          publicKey={pushKey}
          prompt
          emailFallback
          title={t("Tell me when {name} texts", { name: first })}
          body={t("One notification when your character texts you, even with the site closed.")}
        />
      )}
      <p className="muted verdict-again">
        {t("That's how it ended.")}{" "}
        <button type="button" className="linklike" onClick={onRestart}>
          {t("Watch again")}
        </button>
      </p>
      {/* The share where the feeling is (2026-11-11 growth plan): spoiler-free, like every viewer's share. */}
      {shareNext ? <ShareNext card={shareNext} place="theater" /> : <ShareEnding episodeId={episodeId} names={[you.name, partner.name]} kind="viewer" t={t} />}
      {afterDark && <AfterDarkBridge href={afterDark.href} />}
    </div>
  );
}
