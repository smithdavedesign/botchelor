"use client";

import Link from "next/link";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { CATEGORY_LABELS, FEEDBACK_CATEGORIES, FEEDBACK_EMAIL_MAX, FEEDBACK_MESSAGE_MAX, RATING_MAX, RATING_MIN, type FeedbackCategory } from "@/lib/user-feedback-shared";
import { okJson } from "@/lib/ok-json";
import { useT } from "@/app/I18nProvider";
import { fillNodes } from "@/app/fillNodes";

const SCALE = Array.from({ length: RATING_MAX - RATING_MIN + 1 }, (_, i) => RATING_MIN + i);
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([tabindex="-1"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

type Props = {
  open: boolean;
  onClose: () => void;
  /** The path it was opened on, sent with the note. */
  page: string;
};

/**
 * "Give us feedback" (lib/user-feedback-shared.ts): a 0-10 "would you recommend us", a category, a message and an optional
 * email for a reply. A centred dialog on a wide screen, a bottom sheet on a phone. A native modal <dialog>, so the page
 * behind is inert while it's open; Tab stays inside it and Escape closes it. What they've typed survives closing it and
 * a failed send; only a note that went through starts a fresh one.
 */
export default function FeedbackModal({ open, onClose, page }: Props) {
  const t = useT();
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const thanks = useRef<HTMLHeadingElement>(null);
  const messageBox = useRef<HTMLTextAreaElement>(null);
  const pressedBackdrop = useRef(false);
  const prefilled = useRef(false);
  const [rating, setRating] = useState<number | null>(null);
  const [category, setCategory] = useState<FeedbackCategory | null>(null);
  const [message, setMessage] = useState("");
  const [email, setEmail] = useState("");
  const [website, setWebsite] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  // The prop drives the native dialog: showModal() puts it in the top layer and makes everything behind it inert.
  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (open && !el.open) {
      el.showModal();
      (sent ? thanks : heading).current?.focus();
    } else if (!open && el.open) {
      el.close();
    }
  }, [open, sent]);

  // The page behind stays put while the sheet is up (a phone would scroll it under the sheet).
  useEffect(() => {
    if (!open) return;
    const root = document.documentElement;
    root.classList.add("feedback-open");
    return () => root.classList.remove("feedback-open");
  }, [open]);

  // A signed-in person's address, offered once for a reply (they can clear it). Anonymous visitors get nothing back.
  useEffect(() => {
    if (!open || prefilled.current) return;
    prefilled.current = true;
    fetch("/api/feedback", { cache: "no-store" })
      .then(okJson)
      .then((ctx: { email?: string | null } | null) => {
        if (ctx?.email) setEmail((typed) => typed || (ctx.email as string));
      })
      .catch(() => {});
  }, [open]);

  // Once a note is through and the sheet is closed, the next open starts a new one (the email stays).
  useEffect(() => {
    if (open || !sent) return;
    setRating(null);
    setCategory(null);
    setMessage("");
    setWebsite("");
    setSent(false);
  }, [open, sent]);

  useEffect(() => {
    if (sent) thanks.current?.focus();
  }, [sent]);

  // Tab and Shift+Tab wrap inside the dialog instead of leaving for the browser's own controls. The heading it opens on
  // isn't a stop of its own, so Shift+Tab from there wraps to the end too.
  const trap = (e: ReactKeyboardEvent<HTMLDialogElement>) => {
    if (e.key !== "Tab" || !dialog.current) return;
    const els = [...dialog.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
    if (!els.length) return;
    const first = els[0];
    const last = els[els.length - 1];
    const active = document.activeElement as HTMLElement | null;
    if (e.shiftKey && (active === first || !active || !els.includes(active))) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  // A tap on the dimmed page closes it; a drag that starts inside the sheet and ends outside doesn't. On the click, not
  // the pointer's release, so a phone's follow-up click can't land on whatever was under the backdrop.
  const backdropDown = (e: ReactPointerEvent<HTMLDialogElement>) => {
    pressedBackdrop.current = e.target === e.currentTarget;
  };
  const backdropClick = (e: ReactMouseEvent<HTMLDialogElement>) => {
    if (pressedBackdrop.current && e.target === e.currentTarget) onClose();
    pressedBackdrop.current = false;
  };

  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const words = message.trim();
    if (!words && rating === null) {
      setError(t("Write a few words, or pick a number from 0 to 10."));
      messageBox.current?.focus();
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          rating,
          category: category ?? undefined,
          message: words || undefined,
          email: email.trim() || undefined,
          page,
          viewport: `${window.innerWidth}x${window.innerHeight}`,
          website: website || undefined,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as { message?: string; issues?: { message: string }[] };
      if (res.ok) setSent(true);
      else setError(body.issues?.[0]?.message ?? body.message ?? t("That didn't send. Try again in a moment."));
    } catch {
      setError(t("That didn't send: check your connection and try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      className="feedback-dialog"
      aria-labelledby={`${id}-title`}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClose={() => {
        if (open) onClose();
      }}
      onKeyDown={trap}
      onPointerDown={backdropDown}
      onClick={backdropClick}
    >
      <div className="feedback-sheet">
        <div className="feedback-head">
          <h2 id={`${id}-title`} ref={heading} tabIndex={-1}>
            {t("Give us feedback")}
          </h2>
          <button type="button" className="feedback-x" aria-label={t("Close")} onClick={onClose}>
            ×
          </button>
        </div>
        {sent ? (
          <div className="feedback-thanks">
            <h3 ref={thanks} tabIndex={-1}>
              {t("Thank you!")}
            </h3>
            <p>{t("We read every note. Botchelor is in beta, and what you tell us decides what we fix and build next.")}</p>
            <button type="button" onClick={onClose}>
              {t("Close")}
            </button>
          </div>
        ) : (
          <form className="feedback-form" onSubmit={send}>
            <fieldset className="feedback-field">
              <legend>
                {fillNodes(t("How likely are you to recommend Botchelor to a friend? {span}{span2}"), { span: <span className="feedback-optional">{t("Optional")}</span>, span2: <span className="sr-only"> {t("0 is not at all likely, 10 is very likely.")}</span> })}
              </legend>
              <div className="feedback-scale">
                {SCALE.map((n) => (
                  <label key={n} className="feedback-choice">
                    <input type="radio" name={`${id}-rating`} value={n} checked={rating === n} onChange={() => setRating(n)} />
                    {n}
                  </label>
                ))}
              </div>
              <p className="feedback-scale-ends" aria-hidden="true">
                <span>{t("Not likely")}</span>
                <span>{t("Very likely")}</span>
              </p>
              {rating !== null && (
                <button type="button" className="link-button" onClick={() => setRating(null)}>
                  {t("Clear the number")}
                </button>
              )}
            </fieldset>

            <fieldset className="feedback-field">
              <legend>
                {fillNodes(t("What's it about? {span}"), { span: <span className="feedback-optional">{t("Optional")}</span> })}
              </legend>
              <div className="feedback-categories">
                {FEEDBACK_CATEGORIES.map((c) => (
                  <label key={c} className="feedback-choice">
                    <input type="radio" name={`${id}-category`} value={c} checked={category === c} onChange={() => setCategory(c)} />
                    {t(CATEGORY_LABELS[c])}
                  </label>
                ))}
              </div>
            </fieldset>

            <label htmlFor={`${id}-message`}>
              {fillNodes(t("What's on your mind? {span}"), { span: <span className="feedback-optional">{rating === null ? t("Needed unless you pick a number") : t("Optional")}</span> })}
            </label>
            <textarea
              id={`${id}-message`}
              ref={messageBox}
              rows={4}
              maxLength={FEEDBACK_MESSAGE_MAX}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              aria-describedby={`${id}-count`}
              placeholder={t("What worked, what didn't, what you'd love to see")}
            />
            <p id={`${id}-count`} className="feedback-count">
              {fillNodes(t("{length} / {n} characters"), { length: message.length, n: FEEDBACK_MESSAGE_MAX })}
            </p>

            <label htmlFor={`${id}-email`}>
              {fillNodes(t("Your email, if you'd like a reply {span}"), { span: <span className="feedback-optional">{t("Optional")}</span> })}
            </label>
            <input id={`${id}-email`} type="email" autoComplete="email" inputMode="email" maxLength={FEEDBACK_EMAIL_MAX} value={email} onChange={(e) => setEmail(e.target.value)} />

            {/* The honeypot: hidden from people and screen readers, so only a script filling every box fills it. */}
            <div className="feedback-hp" aria-hidden="true">
              <label htmlFor={`${id}-website`}>{t("Website")}</label>
              <input id={`${id}-website`} name="website" type="text" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
            </div>

            <p className="feedback-privacy">
              {fillNodes(t("We keep what you send, the page you're on, your screen size, the app version and your browser, linked to this browser's anonymous ID or your account. Your email only if you add it, and only to reply. Only the Botchelor team reads it. {link}"), { link: <Link href="/privacy" target="_blank" rel="noopener">
                {fillNodes(t("Privacy{span}"), { span: <span className="sr-only"> {t("(opens in a new tab)")}</span> })}
              </Link> })}
            </p>

            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <div className="feedback-actions">
              <button type="submit" disabled={busy}>
                {busy ? t("Sending…") : t("Send")}
              </button>
              <button type="button" className="secondary" onClick={onClose}>
                {t("Close")}
              </button>
            </div>
          </form>
        )}
      </div>
    </dialog>
  );
}
