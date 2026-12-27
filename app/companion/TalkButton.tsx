"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useT } from "@/app/I18nProvider";
import { rememberAdult } from "@/app/rememberAdult";
import { requestJson } from "@/app/request";

/** What stopped the tap, each with its own way on: the 18+ question, a free account, or (plain trouble) trying again. */
type Stop = { kind: "age" } | { kind: "sign_in" | "error"; message: string };

/**
 * Starts (or reopens) your thread with a character (app/api/companion) and goes to it. A guest past what they can try
 * without an account (a few characters, a few replies) gets the reason and the way on: a free account.
 *
 * The show's pages open without the 18+ question (proxy.ts), so this button is where a first visitor meets it. It's
 * asked right here and their yes opens the thread (2026-12-27: every first visitor's tap ended at "Confirm your age
 * first", in red, with nothing to press).
 */
export default function TalkButton({
  characterId,
  name,
  label,
  className = "button secondary",
  track = "companion-open",
  face,
}: {
  characterId: string;
  name: string;
  label?: string;
  className?: string;
  /** The click's name in the engagement log: "verb-text" where it's a character's Text action (lib/character-verb.ts). */
  track?: string;
  /** Drawn inside the button above its label, so a whole face is the one tap that starts the thread (/chat's cast). */
  face?: ReactNode;
}) {
  const t = useT();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [stop, setStop] = useState<Stop | null>(null);
  const yes = useRef<HTMLButtonElement>(null);
  const asking = stop?.kind === "age";
  // The question takes the keyboard's place on the page: the button just pressed was switched off while it worked.
  useEffect(() => {
    if (asking) yes.current?.focus({ preventScroll: true });
  }, [asking]);

  async function talk(saidYes = false) {
    setBusy(true);
    setStop(null);

    try {
      const { ok, data, message } = await requestJson("/api/companion", { character_id: characterId });

      if (ok && typeof data.thread_id === "string") {
        const thread = `/companion/${data.thread_id}`;

        // A whole page load after the answer: everything around this button was drawn for someone who hadn't given it.
        if (saidYes) window.location.assign(thread);
        else router.push(thread);

        return;
      }

      if (data.error === "age_gate" && !saidYes) setStop({ kind: "age" });
      else if (data.error === "age_gate") setStop({ kind: "error", message: t("Your browser didn't keep your answer. Allow cookies for this site, then try again.") });
      else setStop({ kind: data.error === "sign_in" || data.error === "guest_used_up" ? "sign_in" : "error", message });
    } catch {
      setStop({ kind: "error", message: t("Network error. Try again.") });
    }

    setBusy(false);
  }

  return (
    <>
      <button type="button" className={className} onClick={() => void talk()} disabled={busy} data-track={track}>
        {face}
        {face ? <span className="talk-label">{busy ? t("Opening…") : (label ?? t("Talk with {name}", { name }))}</span> : busy ? t("Opening…") : (label ?? t("Talk with {name}", { name }))}
      </button>
      {stop?.kind === "age" && (
        <span className="notice small talk-note" role="group" aria-label={t("Are you 18 or older?")}>
          <span>{t("Before you text {name}: are you 18 or older?", { name })}</span>
          <button
            ref={yes}
            type="button"
            className="button-ghost small"
            data-track="companion-age-yes"
            onClick={() => {
              rememberAdult();
              void talk(true);
            }}
          >
            {t("Yes, I'm 18 or older")}
          </button>
        </span>
      )}
      {stop && stop.kind !== "age" && (
        // Out of guest replies is a next step, not a failure: said as a notice, with the account that keeps it going.
        <span className={`${stop.kind === "sign_in" ? "notice" : "error"} small talk-note`} role="alert">
          <span>{stop.message}</span>
          {stop.kind === "sign_in" && (
            <Link href={`/account?next=${encodeURIComponent(`/characters/${characterId}?text=1`)}`} data-track="companion-guest-signup">
              {t("Make a free account →")}
            </Link>
          )}
        </span>
      )}
    </>
  );
}
