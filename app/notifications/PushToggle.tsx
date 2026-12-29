"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { installSteps } from "@/lib/pwa";
import { okJson } from "@/lib/ok-json";
import Icon from "@/app/Icon";
import { useT } from "@/app/I18nProvider";
import { fillNodes } from "@/app/fillNodes";
import { usePush } from "./usePush";

/**
 * Browser notifications for this browser (lib/push.ts): registers the service worker, subscribes with the site's
 * public key, and stores the subscription. Off by default; the browser asks first. In ⚙ Settings it shows every state;
 * as a prompt above the list (2026-10-31 UX audit) it's one row while it's off and could be on, and goes once it's on.
 * At the peak (2026-11-01 audit, J3: "It's a match!", a creator's finished date) the prompt says what it's for, and
 * where this browser can't notify, offers email instead.
 */
export default function PushToggle({
  publicKey,
  prompt = false,
  title = "Hear it as it happens",
  body = "When they text, or a second date is booked, even with the site closed.",
  emailFallback = false,
  place,
}: {
  publicKey: string;
  prompt?: boolean;
  title?: string;
  body?: string;
  /** In the prompt: where push can't work here (unsupported, blocked, or an iPhone outside the Home Screen app), email. */
  emailFallback?: boolean;
  /** Where this toggle sits, for the `push_subscribed` event (the funnel's "Turned on texts"): "settings" or "prompt" unless named. */
  place?: string;
}) {
  const t = useT();
  const { state, error, turnOn, turnOff } = usePush(publicKey, place ?? (prompt ? "prompt" : "settings"));
  const [asked, setAsked] = useState(false);
  // Where this browser can't notify, email needs an account (app/api/me/email): whether this viewer has one, asked only
  // then (2026-11-22 audit: signed-in people were told "it needs a free account").
  const emailInstead = prompt && emailFallback && (state === "unsupported" || state === "denied" || state === "install");
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  useEffect(() => {
    if (!emailInstead || signedIn !== null) return;
    let live = true;
    fetch("/api/me", { cache: "no-store" })
      .then(okJson)
      .then((me) => {
        if (live) setSignedIn(me?.authenticated === true);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [emailInstead, signedIn]);

  if (prompt) {
    if (asked && state === "on") {
      return (
        <p className="push-prompt-done" role="status">
          {t("✓ Browser notifications are on. Turn them off in ⚙ Settings.")}
        </p>
      );
    }
    if (emailInstead) {
      return (
        <section className="card invite-row push-prompt" aria-label={t("Email notifications")}>
          <span className="invite-row-icon" aria-hidden="true">
            ✉️
          </span>
          <div className="invite-row-text">
            <strong>{title}</strong>
            <span className="muted small">
              {signedIn ? t("This browser can't notify you, but email can.") : t("This browser can't notify you, but email can (it needs a free account).")}
            </span>
          </div>
          {/* Signed in: straight to the email card on their account page; else the account page, to make one. */}
          <Link className="button-ghost small" href={signedIn ? "/account#email-notifications" : "/account"}>
            {t("Email me")}
          </Link>
        </section>
      );
    }
    if (state !== "off" && !(asked && state === "busy")) return null;
    return (
      <section className="card invite-row push-prompt" aria-label={t("Browser notifications")}>
        <span className="invite-row-icon" aria-hidden="true">
          <Icon name="bell" />
        </span>
        <div className="invite-row-text">
          <strong>{title}</strong>
          <span className="muted small">{body}</span>
          {error && <span className="error">{error}</span>}
        </div>
        <button
          type="button"
          className="secondary"
          onClick={() => {
            setAsked(true);
            void turnOn();
          }}
          disabled={state === "busy"}
        >
          {state === "busy" ? "…" : t("Turn on")}
        </button>
      </section>
    );
  }
  if (state === "unsupported") return null;
  return (
    <div className="notif-setting">
      <h3>{t("Browser notifications")}</h3>
      {state === "install" ? (
        <p className="muted">{fillNodes(t("On an iPhone they come through the Home Screen app. {installSteps}"), { installSteps: installSteps("ios") })}</p>
      ) : state === "denied" ? (
        <p className="muted">{t("This browser has notifications blocked for Botchelor. Allow them in the site settings to turn them on.")}</p>
      ) : state === "on" ? (
        <p>
          {t("On for this browser.")}{" "}
          <button type="button" className="link-button" onClick={turnOff}>
            {t("Turn off")}
          </button>
        </p>
      ) : (
        <>
          <p className="muted small">{t("Hear when they text, or when a second date is booked, even with the site closed.")}</p>
          <p>
            <button type="button" className="primary" onClick={turnOn} disabled={state === "busy"}>
              {state === "busy" ? "…" : t("Turn on browser notifications")}
            </button>
          </p>
        </>
      )}
      {error && <p className="error">{error}</p>}
    </div>
  );
}
