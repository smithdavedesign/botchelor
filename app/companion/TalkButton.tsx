"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useT } from "@/app/I18nProvider";
import { rememberAdult } from "@/app/rememberAdult";
import { requestJson } from "@/app/request";
import { LOCALE_HEADER } from "@/lib/i18n/paths";

/** What stopped the tap, each with its own way on: the 18+ question, a free account, or (plain trouble) trying again. */
type Stop = { kind: "age" } | { kind: "sign_in" | "error"; message: string };

type Look = {
  name: string;
  className?: string;
  /** The click's name in the engagement log: "verb-text" where it's a character's Text action (lib/character-verb.ts). */
  track?: string;
  /** Drawn inside the button above its label, so a whole face is the one tap that starts the thread (/chat's cast). */
  face?: ReactNode;
};

/** Starts (or reopens) your thread with a character (app/api/companion) and goes to it. */
export default function TalkButton({ characterId, label, ...look }: Look & { characterId: string; label?: string }) {
  const t = useT();

  return <OpenChat {...look} label={label ?? t("Talk with {name}", { name: look.name })} path="/api/companion" body={{ character_id: characterId }} back={`/characters/${characterId}?text=1`} />;
}

/**
 * Asks `path` for a thread (it answers `thread_id`) and goes to it. A guest past what they can try without an account (a
 * few characters, a few replies) gets the reason and the way on: a free account, and then `back`.
 *
 * The show's pages open without the 18+ question (proxy.ts), so this button is where a first visitor meets it. It's
 * asked right here and their yes opens the thread (2026-12-27: every first visitor's tap ended at "Confirm your age
 * first", in red, with nothing to press).
 */
export function OpenChat({
  path,
  body,
  back,
  name,
  label,
  className = "button secondary",
  track = "companion-open",
  face,
}: Look & { path: string; body: Readonly<Record<string, string | number | null>>; back: string; label: string }) {
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [stop, setStop] = useState<Stop | null>(null);
  const note = useRef<HTMLSpanElement>(null);
  const yes = useRef<HTMLButtonElement>(null);
  // What stopped the tap comes into view: it opens under the button, where a phone's tab bar may be (.talk-note keeps it
  // clear of that). The question takes the keyboard's place too: the button just pressed was switched off while it worked.
  useEffect(() => {
    if (!stop) return;

    note.current?.scrollIntoView({ block: "nearest" });

    if (stop.kind === "age") yes.current?.focus({ preventScroll: true });
  }, [stop]);

  async function talk(saidYes = false) {
    setBusy(true);
    setStop(null);

    try {
      // What it answers is in the page's language, whatever the browser's is.
      const { ok, data, message } = await requestJson(path, body, "POST", { headers: { [LOCALE_HEADER]: locale } });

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
        {face ? <span className="talk-label">{busy ? t("Opening…") : label}</span> : busy ? t("Opening…") : label}
      </button>
      {stop?.kind === "age" && (
        <span ref={note} className="notice small talk-note" role="group" aria-label={t("Are you 18 or older?")}>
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
        <span ref={note} className={`${stop.kind === "sign_in" ? "notice" : "error"} small talk-note`} role="alert">
          <span>{stop.message}</span>
          {stop.kind === "sign_in" && (
            <Link href={`/account?next=${encodeURIComponent(back)}`} data-track="companion-guest-signup">
              {t("Make a free account →")}
            </Link>
          )}
        </span>
      )}
    </>
  );
}
