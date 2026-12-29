"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { fillNodes } from "@/app/fillNodes";
import { useT } from "@/app/I18nProvider";
import { requestJson, type ApiResult } from "@/app/request";

/** What the link is and what its button would do (app/api/auth/link, lib/link-sign-in.ts LinkView). */
type LinkSeen = { email: string; signed_in: boolean; signed_in_as: string | null; switches: boolean; into: string | null } & (
  | { kind: "chat"; name: string | null; will: "account_made" | "signed_in" | "joined" | "in_account" | "cannot_join" | "sign_in_first"; href: string | null; brings: boolean }
  | { kind: "sign_in" }
);

/** A chat this browser asked a link for, which can be sent once more (lib/way-back.ts lastAsked). */
type Again = { thread: string; sent_to: string };

type State =
  | { at: "checking" }
  | { at: "no_link" }
  | { at: "ready"; token: string; link: LinkSeen }
  | { at: "dead"; token: string; message: string; signedIn: boolean; again: Again | null }
  | { at: "stopped"; message: string; href: string | null }
  | { at: "going" };

/** A refusal from the link's route, or from the chat's when a link is sent once more. */
type Refusal = { error: string; message?: string; href?: string | null; signed_in?: boolean; again?: Again | null };

/** What app/api/auth/link answers with: the link, where its button went, or a refusal. */
type LinkAnswer = LinkSeen | { outcome: string; href: string } | Refusal;

/** The link's secret, from after the # (lib/way-back.ts linkPage puts it there). */
const secretFromAddress = (): string | null => new URLSearchParams(window.location.hash.slice(1)).get("t");

/** The route's answer to "what is this link?" as the page's next state. */
function seen(r: ApiResult, token: string, fallback: string): State {
  // SAFETY: our own route's answer (app/api/auth/link/route.ts), in one of the shapes LinkAnswer names.
  const d = r.data as LinkAnswer;

  if (r.ok && "kind" in d) return { at: "ready", token, link: d };

  if ("error" in d && d.error === "invalid_link") return { at: "dead", token, message: d.message ?? fallback, signedIn: d.signed_in === true, again: d.again ?? null };

  return { at: "stopped", message: "error" in d ? (d.message ?? fallback) : fallback, href: null };
}

/**
 * What an emailed link is, said before anything happens, and the one button that does it. A chat's link signs this
 * browser in with the address it was sent to (making that address an account the first time) and opens the chat; a
 * sign-in link signs in. Each works once: a link that's used, old or replaced says so in the same words, with the next
 * step that fits this browser.
 */
export default function OpenLink() {
  const t = useT();
  const [state, setState] = useState<State>({ at: "checking" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [resent, setResent] = useState<{ text: string; error: boolean } | null>(null);
  // Read once: the address loses the secret straight after, and React's development double run mustn't read it twice.
  const secret = useRef<string | null | undefined>(undefined);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (secret.current === undefined) {
      secret.current = secretFromAddress();

      // Out of the address bar, the history and anything that reads the address later.
      if (window.location.hash) window.history.replaceState(null, "", window.location.pathname);
    }

    const token = secret.current;

    if (!token) {
      setState({ at: "no_link" });

      return;
    }

    const fallback = t("That didn't work. Try again in a moment.");

    requestJson("/api/auth/link", { t: token }).then(
      (r) => setState(seen(r, token, fallback)),
      () => setState({ at: "stopped", message: t("Network error. Try again."), href: null }),
    );
  }, [t]);

  // What the page turned out to be is where a screen reader starts.
  const at = state.at;

  useEffect(() => {
    if (at !== "checking") heading.current?.focus({ preventScroll: true });
  }, [at]);

  async function press() {
    if (state.at !== "ready" || busy) return;
    // Held until the next page loads: a second press would be told the link is used, though the first signed in.
    setBusy(true);
    setError(null);
    const r = await requestJson("/api/auth/link", { t: state.token, go: true }).catch(() => null);
    // SAFETY: the same route's answer to the button (app/api/auth/link/route.ts): where to go, or a refusal.
    const d = r ? (r.data as LinkAnswer) : null;

    if (r?.ok && d && "outcome" in d) {
      setState({ at: "going" });
      // A full load, so the nav is drawn for whoever is signed in now.
      window.location.assign(d.href);

      return;
    }

    setBusy(false);
    const refused = d && "error" in d ? d : null;

    if (!r || refused?.error === "not_now") setError(r?.message ?? t("Network error. Try again."));
    else if (refused?.error === "invalid_link") setState(seen(r, state.token, r.message));
    else setState({ at: "stopped", message: r.message, href: refused?.href ?? null });
  }

  async function sendAgain(again: Again) {
    setBusy(true);
    const r = await requestJson(`/api/companion/${again.thread}/way-back`, { again: true }).catch(() => null);
    setBusy(false);
    setResent(r?.ok ? { text: t("A new link is on its way to {address}.", { address: again.sent_to }), error: false } : { text: r?.message ?? t("Network error. Try again."), error: true });
  }

  /** A new link for this old one, to the address it came to (lib/way-back.ts linkAgainFrom): the same answer whatever it was. */
  async function sendAgainFromLink(token: string) {
    setBusy(true);
    const r = await requestJson("/api/auth/link", { t: token, again: true }).catch(() => null);
    setBusy(false);
    setResent({ text: r?.message ?? t("Network error. Try again."), error: !r?.ok });
  }

  const title = (words: string) => (
    <h1 ref={heading} tabIndex={-1}>
      {words}
    </h1>
  );

  if (state.at === "checking" || state.at === "going") {
    return (
      <>
        <h1>{t("One moment")}</h1>
        <p className="muted" aria-busy="true" role="status">
          {state.at === "going" ? t("Opening…") : t("Checking the link…")}
        </p>
      </>
    );
  }

  if (state.at === "no_link") {
    return (
      <>
        {title(t("Open this from our email"))}
        <p className="notice">{t("This page opens from the button in an email we sent you.")}</p>
        <p className="cta-row">
          <Link className="button" href="/account?signin=1">
            {t("Sign in")}
          </Link>
        </p>
      </>
    );
  }

  if (state.at === "dead") {
    const { again } = state;

    return (
      <>
        {title(t("This link is used up"))}
        <p className="notice" role="status">
          {state.message}
        </p>
        {again ? (
          <>
            <p className="cta-row">
              <button type="button" className="primary" onClick={() => void sendAgain(again)} disabled={busy || resent?.error === false} data-track="email-open-again">
                {busy ? "…" : t("Send a new link")}
              </button>
            </p>
            {resent && (
              <p className={resent.error ? "error" : "notice"} role={resent.error ? "alert" : "status"}>
                {resent.text}
              </p>
            )}
          </>
        ) : state.signedIn ? (
          <p className="cta-row">
            <Link className="button" href="/companion">
              {t("Open your chats")}
            </Link>
          </p>
        ) : (
          <>
            {/* Whoever holds an old link to a chat may ask for a new one to the same address. */}
            <p className="cta-row">
              <button type="button" className="primary" onClick={() => void sendAgainFromLink(state.token)} disabled={busy || resent?.error === false} data-track="email-open-again-from-link">
                {busy ? "…" : t("Send a new link")}
              </button>
            </p>
            {resent && (
              <p className={resent.error ? "error" : "notice"} role={resent.error ? "alert" : "status"}>
                {resent.text}
              </p>
            )}
            <p>{t("Get a new one on the sign-in page, under Email me a link.")}</p>
            <p className="cta-row">
              <Link className="button" href="/account?signin=1">
                {t("Sign in")}
              </Link>
            </p>
          </>
        )}
      </>
    );
  }

  if (state.at === "stopped") {
    return (
      <>
        {title(t("This link can't open here"))}
        <p className="notice" role="status">
          {state.message}
        </p>
        {state.href && (
          <p className="cta-row">
            <a className="button" href={state.href}>
              {t("Sign in")}
            </a>
          </p>
        )}
      </>
    );
  }

  const { link } = state;
  const chat = link.kind === "chat";
  const email = <strong>{link.email}</strong>;

  if (chat && link.will === "in_account") {
    return (
      <>
        {title(t("This chat is in an account"))}
        <p className="notice">{t("This chat is in an account now. Sign in to open it.")}</p>
        <p className="cta-row">
          <a className="button" href={link.href ?? "/account?signin=1"}>
            {t("Sign in")}
          </a>
        </p>
      </>
    );
  }

  if (chat && link.will === "cannot_join") {
    return (
      <>
        {title(t("This link can't open here"))}
        <p className="notice">{t("This chat can't join the account you're signed in to here. Sign out, then open the link again.")}</p>
        <p className="cta-row">
          <Link className="button" href="/account">
            {t("Go to your account")}
          </Link>
        </p>
      </>
    );
  }

  if (chat && link.will === "sign_in_first") {
    return (
      <>
        {title(t("This link can't open here"))}
        <p className="notice">{t("This address is on an account that signs in with its password or with Google. Sign in here, then open the link again and your chat comes with you.")}</p>
        <p className="cta-row">
          <a className="button" href={link.href ?? "/account?signin=1"}>
            {t("Sign in")}
          </a>
        </p>
      </>
    );
  }

  const joins = chat && link.will === "joined";

  const what = joins
    ? link.signed_in_as
      ? t("You're signed in as {handle} here, and the chat joins that account.", { handle: link.signed_in_as })
      : t("You're signed in here, and the chat joins your account.")
    : link.switches
      ? link.into
        ? // Out of one account and in to another: both by name, since the address may have been put on somebody else's.
          fillNodes(
            link.signed_in_as
              ? t("You're signed in as {handle} here. This button signs this browser in as {into} instead, the account that has {email}.", { handle: link.signed_in_as, into: link.into })
              : t("You're signed in to another account here. This button signs this browser in as {into} instead, the account that has {email}.", { into: link.into }),
            { email },
          )
        : fillNodes(
            link.signed_in_as
              ? t("You're signed in as {handle} here. This button signs this browser in with {email} instead.", { handle: link.signed_in_as })
              : t("You're signed in to another account here. This button signs this browser in with {email} instead."),
            { email },
          )
      : link.into
        ? // Whose account it is, by name: somebody else may have put this address on theirs.
          fillNodes(t("This signs you in here as {handle}, the account that has {email}.", { handle: link.into }), { email })
        : fillNodes(t("This signs you in here with {email}."), { email });

  return (
    <>
      {title(chat ? (link.name ? t("Open your chat with {name}?", { name: link.name }) : t("Open your chat with your character?")) : t("Sign in to Botchelor?"))}
      <p data-email-open-what>{what}</p>
      {chat && link.brings && <p data-email-open-brings>{t("Your chat goes into that account with you.")}</p>}
      {chat && (
        <p className="muted small">
          {fillNodes(t("By opening it you say you're 18 or older and agree to the {terms} and the {privacy}."), {
            terms: <Link href="/terms">{t("terms")}</Link>,
            privacy: <Link href="/privacy">{t("privacy notice")}</Link>,
          })}
        </p>
      )}
      <p className="cta-row">
        <button type="button" className="primary" onClick={() => void press()} disabled={busy} data-track={chat ? "email-open-chat" : "email-open-sign-in"} data-email-open-go>
          {busy ? "…" : chat ? t("Open the chat") : t("Sign in")}
        </button>
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
