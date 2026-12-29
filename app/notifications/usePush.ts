"use client";

import { useEffect, useState } from "react";
import { queueEvent } from "@/app/engagement";
import { useT } from "@/app/I18nProvider";
import { platformOf } from "@/lib/pwa";

/** The VAPID public key (base64url) as the bytes a browser's PushManager wants. */
function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const pad = "=".repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob((base64url + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));

  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);

  return out;
}

/**
 * Where this browser stands with notifications. `install`: an iPhone or iPad outside the Home Screen app, where web push
 * only works once it's installed. `busy`: being read, or being switched.
 */
export type PushState = "unsupported" | "install" | "denied" | "off" | "on" | "busy";

/** This browser's notifications: where they stand, what went wrong turning them on, and the two switches. */
export type Push = { state: PushState; error: string | null; turnOn: () => Promise<void>; turnOff: () => Promise<void> };

/** An iPhone or iPad in the browser rather than the Home Screen app. */
function needsInstall(): boolean {
  // SAFETY: Safari on iOS adds `standalone` to navigator (true in the Home Screen app); other browsers leave it out.
  const nav = navigator as Navigator & { standalone?: boolean };
  const installed = window.matchMedia("(display-mode: standalone)").matches || nav.standalone === true;

  return !installed && platformOf(nav.userAgent, nav.maxTouchPoints) === "ios";
}

/**
 * This browser's notifications (lib/push.ts): reads where it stands, and turns them on (registers the service worker,
 * asks the browser, subscribes with the site's public key and stores the subscription) or off. One copy for the toggle
 * (./PushToggle.tsx) and the line under a chat (app/companion/[id]/TextMe.tsx). `place`: where it was turned on, for the
 * `push_subscribed` event. A null key (push isn't set up here) reads as unsupported.
 */
export function usePush(publicKey: string | null, place: string): Push {
  const t = useT();
  const [state, setState] = useState<PushState>("busy");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      if (!publicKey) return setState("unsupported");

      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return setState(needsInstall() ? "install" : "unsupported");

      if (Notification.permission === "denied") return setState("denied");
      const reg = await navigator.serviceWorker.getRegistration("/sw.js");
      const sub = await reg?.pushManager.getSubscription();
      setState(sub ? "on" : "off");
    })().catch(() => setState("unsupported"));
  }, [publicKey]);

  async function turnOn() {
    if (!publicKey) return;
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
      queueEvent("push_subscribed", { place });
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

  return { state, error, turnOn, turnOff };
}
