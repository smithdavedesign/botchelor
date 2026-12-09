"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { queueEvent } from "@/app/engagement";
import { installSteps, platformOf } from "@/lib/pwa";
import { okJson } from "@/lib/ok-json";
import Icon from "@/app/Icon";
import { useT } from "@/app/I18nProvider";
import { fillNodes } from "@/app/fillNodes";

/** The VAPID public key (base64url) as the bytes a browser's PushManager wants. */
function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const pad = "=".repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob((base64url + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

type State = "unsupported" | "install" | "denied" | "off" | "on" | "busy";

/** An iPhone or iPad in the browser rather than the Home Screen app: there, web push only works once it's installed. */
function needsInstall(): boolean {
  const nav = navigator as Navigator & { standalone?: boolean };
  const installed = window.matchMedia("(display-mode: standalone)").matches || nav.standalone === true;
  return !installed && platformOf(nav.userAgent, nav.maxTouchPoints) === "ios";
}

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
  const [state, setState] = useState<State>("busy");
  const [error, setError] = useState<string | null>(null);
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

  useEffect(() => {
    (async () => {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return setState(needsInstall() ? "install" : "unsupported");
      if (Notification.permission === "denied") return setState("denied");
      const reg = await navigator.serviceWorker.getRegistration("/sw.js");
      const sub = await reg?.pushManager.getSubscription();
      setState(sub ? "on" : "off");
    })().catch(() => setState("unsupported"));
  }, []);

  async function turnOn() {
    setState("busy");
    setError(null);
    try {
      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      const permission = await Notification.requestPermission();
      if (permission !== "granted") return setState(permission === "denied" ? "denied" : "off");
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) });
      const res = await fetch("/api/push", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(sub.toJSON()) });
      if (!res.ok) throw new Error("save failed");
      setState("on");
      queueEvent("push_subscribed", { place: place ?? (prompt ? "prompt" : "settings") });
    } catch {
      setError(t("Couldn't turn them on in this browser."));
      setState("off");
    }
  }

  async function turnOff() {
    setState("busy");
    const reg = await navigator.serviceWorker.getRegistration("/sw.js");
    const sub = await reg?.pushManager.getSubscription();
    if (sub) {
      await fetch("/api/push", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => {});
      await sub.unsubscribe().catch(() => {});
    }
    setState("off");
  }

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
