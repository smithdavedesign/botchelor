"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import DateConfirm from "@/app/DateConfirm";
import { refusalLinkOf, requestJson } from "@/app/request";
import { saySpent } from "@/app/spent";
import { shortName } from "@/lib/names";
import { useT } from "@/app/I18nProvider";
import { fillNodes } from "@/app/fillNodes";

/**
 * Books the date two matched characters both want (1 date, like any date) and opens it as it's filmed. Shared by the
 * couple page's match header and the thread's action bar. It asks first (2026-10-31 UX audit, B5): `ask` opens the
 * confirm sheet, which the caller renders as `sheet`.
 */
export function useBookDate(mine: { id: string; name: string }, them: { id: string; name: string }) {
  const t = useT();
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; shop?: boolean; link?: { href: string; label: string } } | null>(null);
  async function book() {
    setBusy(true);
    setMessage(null);
    const res = await requestJson("/api/episodes", { character_id: mine.id, partner_id: them.id }).catch(() => null);
    setBusy(false);
    if (!res) return setMessage({ text: t("Network error. Try again.") });
    if (res.ok && typeof res.data.id === "string") {
      saySpent();
      return router.push(`/episodes/${res.data.id}?play=1`);
    }
    setMessage({ text: res.message, shop: res.status === 402 || res.status === 429, link: refusalLinkOf(res.data, t) });
  }
  const a = shortName(mine.name);
  const b = shortName(them.name);
  const sheet = (
    <DateConfirm
      open={asking}
      onClose={() => {
        setAsking(false);
        setMessage(null);
      }}
      title={t("Book {a} and {b}'s date?", { a, b })}
      lede={
        <>
          {fillNodes(t("They both want one. Everything {b} and {b2} texted goes with them, and the show films it and decides how it ends."), { b: <strong>{a}</strong>, b2: <strong>{b}</strong> })}
        </>
      }
      sendLabel="📅 Book the date"
      busyLabel="Booking…"
      onSend={() => void book()}
      busy={busy}
      error={message}
    />
  );
  return { ask: () => setAsking(true), busy, sheet };
}
