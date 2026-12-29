"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useLocale, useT } from "@/app/I18nProvider";
import { usePush } from "@/app/notifications/usePush";
import { mayResend, type TextMeView, type TextMeWay, type TypedAddress } from "@/lib/companion-shared";
import { msg } from "@/lib/i18n/translate";

/** What the chat does with an address: the address typed, the same link once more, or (signed in) the account's own. */
export type WayBackAsk = { email: string } | { again: true } | { own: true };

/** Sends it, and answers with what went wrong, ready to show, or null when it went. */
export type SendWayBack = (ask: WayBackAsk) => Promise<string | null>;

/**
 * "Your email" and its button: where a character's texts should reach them (POST …/way-back, lib/way-back.ts). One box
 * and one button; what the button says is the caller's, since at the guest's wall it also brings more replies.
 */
export function WayBackBox({ button, loud = false, busy, onSend, track }: { button: string; loud?: boolean; busy: boolean; onSend: SendWayBack; track: string }) {
  const t = useT();
  const id = useId();
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = String(new FormData(event.currentTarget).get("email") ?? "").trim();

    if (!email) return;
    setSending(true);
    setError(null);
    setError(await onSend({ email }));
    setSending(false);
  }

  return (
    <form className="way-back-box" onSubmit={submit} data-way-back-box data-track={track}>
      <label className="sr-only" htmlFor={id}>
        {t("Your email")}
      </label>
      <input id={id} type="email" name="email" required maxLength={254} autoComplete="email" inputMode="email" placeholder={t("Your email")} aria-describedby={error ? `${id}-error` : undefined} />
      {/* Quiet under a chat's line; the one loud button at the guest's wall. */}
      <button type="submit" className={loud ? "primary" : "button-ghost small"} disabled={busy || sending}>
        {sending ? "…" : button}
      </button>
      {error && (
        <p className="error" role="alert" id={`${id}-error`}>
          {error}
        </p>
      )}
    </form>
  );
}

/** Where a text reaches them, as the line names it. */
const WAY_NAMES: Record<TextMeWay, string> = { email: msg("your email"), telegram: msg("Telegram"), discord: msg("Discord"), push: msg("this device's notifications") };

/** The places as one list in the reader's language ("this chat, your email and Telegram"). */
function placesSaid(locale: string, places: string[]): string {
  return new Intl.ListFormat(locale, { style: "long", type: "conjunction" }).format(places);
}

/** Where the link went, and what can be done about it. `again`: "Send it again" is offered (lib/companion-shared.ts mayResend). */
function SentTo({ address, name, pending, again: canResend, busy, onSend, onChange }: { address: string; name: string; pending: boolean; again: boolean; busy: boolean; onSend: SendWayBack; onChange: () => void }) {
  const t = useT();
  const [note, setNote] = useState<{ text: string; error: boolean } | null>(null);
  const [sending, setSending] = useState(false);

  async function again() {
    setSending(true);
    const wrong = await onSend({ again: true });
    setSending(false);
    setNote(wrong ? { text: wrong, error: true } : { text: t("Sent again."), error: false });
  }

  return (
    <div className="text-me-sent" data-text-me-sent>
      <p role="status">
        {pending
          ? t("Check {address} and press the button in our email: then {name}'s texts come there too.", { address, name })
          : t("Check {address}: the link opens this chat on any device, and that's where {name} texts you.", { address, name })}
      </p>
      <p className="text-me-ways">
        {canResend && (
          <button type="button" className="linklike small" onClick={() => void again()} disabled={busy || sending} data-track="companion-way-back-again">
            {sending ? "…" : t("Send it again")}
          </button>
        )}
        <button type="button" className="linklike small" onClick={onChange} disabled={busy} data-track="companion-way-back-change">
          {t("Change the address")}
        </button>
      </p>
      {note && (
        <p className={note.error ? "error" : "muted small"} role={note.error ? "alert" : "status"}>
          {note.text}
        </p>
      )}
    </div>
  );
}

/** This chat on this device asked to be left as it is: the box under the line stays folded away (nothing is sent anywhere). */
const HERE_ONLY_KEY = "bz_text_me_here";

function useHereOnly(threadId: string): [boolean, () => void] {
  const [only, setOnly] = useState(false);

  useEffect(() => {
    try {
      setOnly(localStorage.getItem(`${HERE_ONLY_KEY}:${threadId}`) === "1");
    } catch {
      /* storage blocked (a private window): asked again next time */
    }
  }, [threadId]);

  const keep = () => {
    setOnly(true);

    try {
      localStorage.setItem(`${HERE_ONLY_KEY}:${threadId}`, "1");
    } catch {
      /* storage blocked: it holds for this page */
    }
  };

  return [only, keep];
}

/**
 * The one line under a chat's newest reply (lib/text-me.ts, docs/companions.md "The way back"): "Want {name} to text you
 * tomorrow evening?", and once they've said yes, that it's coming and where it reaches them. A plain line and two quiet
 * buttons: no card, no picture, nothing loud. With nowhere but this page to reach them, it asks where else: one box for
 * an address, and under it the other two ways (Google for a guest, this device's notifications).
 *
 * `typed`: the address they gave here, whole, and when, in this tab only; the server only ever gives it back masked. `google`: where
 * "Continue with Google" goes, or null. It never takes the keyboard: after a Yes the focus goes to the sentence that
 * says what's true, which the next Tab leaves for the box.
 */
export default function TextMe({
  line,
  threadId,
  name,
  guest,
  busy,
  typed,
  google,
  pushKey,
  onAnswer,
  onSend,
}: {
  line: TextMeView;
  threadId: string;
  name: string;
  guest: boolean;
  busy: boolean;
  typed: TypedAddress | null;
  google: string | null;
  pushKey: string | null;
  onAnswer: (answer: "yes" | "not_now") => void;
  onSend: SendWayBack;
}) {
  const t = useT();
  const locale = useLocale();
  const push = usePush(pushKey, "companion-text-me");
  const [changing, setChanging] = useState(false);
  const [adding, setAdding] = useState(false);
  const [hereOnly, keepHere] = useHereOnly(threadId);
  const [ownError, setOwnError] = useState<string | null>(null);
  const said = useRef<HTMLParagraphElement>(null);
  const was = useRef(line.state);
  const asks = useId();

  // They pressed Yes: the buttons are gone, so the keyboard's place is the sentence that took theirs.
  useEffect(() => {
    if (was.current !== "set" && line.state === "set") said.current?.focus({ preventScroll: true });
    was.current = line.state;
  }, [line.state]);

  // A new link went out, or the address was confirmed: the box is done with.
  useEffect(() => setChanging(false), [line.sent_to, typed]);

  if (line.state !== "set") {
    return (
      // One group to a screen reader: "Yes" and "Not now" are read as answers to the question beside them.
      <div className="text-me" role="group" aria-labelledby={asks} data-text-me={line.state}>
        <p className="text-me-ask">
          <span id={asks}>{line.state === "ask" ? t("Want {name} to text you tomorrow evening?", { name }) : t("Again tomorrow evening?")}</span>
          <span className="text-me-buttons">
            <button type="button" className="button-ghost small" onClick={() => onAnswer("yes")} disabled={busy} data-track="companion-text-me-yes">
              {t("Yes")}
            </button>
            <button type="button" className="button-ghost small" onClick={() => onAnswer("not_now")} disabled={busy} data-track="companion-text-me-no">
              {line.state === "ask" ? t("Not now") : t("No thanks")}
            </button>
          </span>
        </p>
      </div>
    );
  }

  const pushed = push.state === "on" && !line.reaches.includes("push");
  const reaches = [...line.reaches, ...(pushed ? (["push"] as const) : [])];
  const places = placesSaid(locale, [t("this chat"), ...reaches.map((way) => t(WAY_NAMES[way]))]);
  const nowhereElse = reaches.length === 0;
  // A link or a confirmation is on its way and unopened: said with the address as they typed it, when this tab did.
  const sent = !changing && line.sent_to ? (typed?.email ?? line.sent_to) : null;
  const boxOpen = line.can_email && !sent && (changing || adding || (nowhereElse && !hereOnly));

  async function own() {
    setOwnError(null);
    setOwnError(await onSend({ own: true }));
  }

  return (
    <div className="text-me" data-text-me="set">
      <p className="text-me-set" role="status" tabIndex={-1} ref={said}>
        {line.evening === "this" ? t("{name} will text you this evening.", { name }) : t("{name} will text you tomorrow evening.", { name })}{" "}
        {nowhereElse ? t("It comes here, in this chat.") : t("You'll get it in {places}.", { places })}
      </p>
      {sent && (
        <SentTo address={sent} name={name} pending={!guest} again={mayResend(typed)} busy={busy} onSend={onSend} onChange={() => setChanging(true)} />
      )}
      {boxOpen && (
        <div className="text-me-where" data-text-me-where>
          <p className="text-me-where-label">{nowhereElse ? t("Where else should it reach you?") : t("Where should the email go?")}</p>
          {line.own_email && !changing && (
            <p className="text-me-ways">
              <button type="button" className="secondary small" onClick={() => void own()} disabled={busy} data-track="companion-way-back-own">
                {t("Email me at {address}", { address: line.own_email })}
              </button>
            </p>
          )}
          {ownError && (
            <p className="error" role="alert">
              {ownError}
            </p>
          )}
          <WayBackBox button={t("Send me a link")} busy={busy} onSend={onSend} track="companion-way-back-line" />
          <p className="text-me-ways">
            {guest && google && (
              <a className="linklike small" href={google} data-track="companion-way-back-google">
                {t("or Continue with Google")}
              </a>
            )}
            {push.state === "off" && (
              <button type="button" className="linklike small" onClick={() => void push.turnOn()} data-track="companion-way-back-push">
                {t("or on this device")}
              </button>
            )}
            {nowhereElse && !changing && (
              <button type="button" className="linklike small muted" onClick={keepHere} data-track="companion-way-back-here">
                {t("Just here is fine")}
              </button>
            )}
          </p>
          {push.error && (
            <p className="error" role="alert">
              {push.error}
            </p>
          )}
        </div>
      )}
      {!boxOpen && !sent && line.can_email && (
        <p className="text-me-ways">
          <button type="button" className="linklike small muted" onClick={() => setAdding(true)} data-track="companion-way-back-add">
            {t("Add an email")}
          </button>
        </p>
      )}
    </div>
  );
}
