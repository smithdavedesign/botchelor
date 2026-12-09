"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { requestJson } from "@/app/request";
import { JOB_GLYPH, JOB_INFO, type JobCard as JobCardView, type PlainError } from "@/lib/connections-shared";
import ConnectionCard, { type CardTone } from "./ConnectionCard";
import KeyForm, { type AlsoJob, type FlowProvider } from "./KeyForm";
import { useT } from "@/app/I18nProvider";

const TONE: Record<JobCardView["state"], CardTone> = { unset: "unset", connected: "ok", error: "error", over_cap: "warn", fallback: "warn" };

/**
 * The status line under the pill, without what the pill already says (2026-10-31 UX audit, D9: "✓ Connected" over "Your
 * OpenRouter key ✓", "Free model" over "Using: Botchelor's free model"). The account page's summary, with no pill, keeps
 * the whole line.
 */
export function statusUnderPill(card: Pick<JobCardView, "state" | "status">): string | null {
  if (card.state === "connected") return card.status.replace(" ✓", "");
  if (card.state !== "unset") return card.status;
  if (!card.status.startsWith("Not set up: ")) return null;
  const rest = card.status.slice("Not set up: ".length);
  return rest.charAt(0).toUpperCase() + rest.slice(1);
}

/**
 * One job's card on the Connections page, with what can be done from it: Connect (the flow opens under it), and for a
 * job with a key, Change, Check (test the stored key live again: the card says "Checking…" meanwhile) and going back
 * to no key (the free model, for dates).
 */
export default function JobCard({ card, providers, also }: { card: JobCardView; providers: FlowProvider[]; also: AlsoJob[] }) {
  const t = useT();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [checking, setChecking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [error, setError] = useState<PlainError | null>(null);
  const info = JOB_INFO[card.job];
  // A failed Check shows at once; once the page has caught up, the server's card (its state and pill) says it.
  const localOnly = error !== null && card.error === null;
  const shownError = card.error ?? error;

  async function checkNow() {
    if (!card.provider) return;
    setChecking(true);
    setNote(null);
    setError(null);
    const r = await requestJson("/api/me/connections/check", { provider: card.provider }).catch(() => null);
    setChecking(false);
    const d = (r?.data ?? {}) as { ok?: boolean; error?: PlainError };
    if (r?.ok && d.ok) {
      setNote({ ok: true, text: t("✓ Works: checked just now.") });
      router.refresh();
    } else if (d.error) {
      setError(d.error);
      router.refresh(); // the card's status and meta lines come from the server: "failed just now", no ✓
    } else setNote({ ok: false, text: r?.message ?? t("Couldn't reach Botchelor. Try again.") });
  }

  async function stop() {
    const back = info.free ? `back on ${info.free}` : "not set up again";
    if (!confirm(`Stop using your key for ${info.title}? It goes ${back}. The key stays stored for anything else it does.`)) return;
    setBusy(true);
    const r = await requestJson("/api/me/connections", { job: card.job }, "DELETE").catch(() => null);
    setBusy(false);
    if (r?.ok) router.refresh();
    else setNote({ ok: false, text: r?.message ?? t("Couldn't reach Botchelor. Try again.") });
  }

  return (
    <ConnectionCard t={t}
      id={info.anchor}
      title={card.title}
      subtitle={card.what}
      provider={card.provider}
      glyph={JOB_GLYPH[card.job]}
      level={3}
      tone={checking ? "checking" : localOnly ? "error" : card.state === "connected" && card.usage?.level === "warn" ? "warn" : TONE[card.state]}
      pill={checking ? "Checking…" : localOnly ? "Needs attention" : card.pill}
      status={statusUnderPill(card)}
      meta={card.meta}
      error={shownError}
      meter={
        card.usage && card.usage.cap !== null && card.usage.level !== "none"
          ? { spent: card.usage.spent, cap: card.usage.cap, level: card.usage.level, label: card.usage.line }
          : null
      }
    >
      <div className="connection-actions">
        {card.state === "unset" ? (
          <button type="button" className={open ? "link-button" : "secondary"} onClick={() => setOpen((o) => !o)} aria-expanded={open}>
            {open ? t("Cancel") : card.reusable.length ? t("Connect a key") : t("Connect")}
          </button>
        ) : (
          <>
            <button type="button" className={open ? "link-button" : "secondary"} onClick={() => setOpen((o) => !o)} aria-expanded={open}>
              {open ? t("Cancel") : t("Change")}
            </button>
            <button type="button" className="secondary" onClick={checkNow} disabled={checking}>
              {t("Check")}
            </button>
            <button type="button" className="link-button danger" onClick={stop} disabled={busy}>
              {info.free ? t("Use {free}", { free: info.free }) : t("Stop using it")}
            </button>
          </>
        )}
      </div>
      {note && <p className={`byok-status ${note.ok ? "ok" : "err"}`}>{note.text}</p>}
      {open && (
        <KeyForm
          job={card.job}
          jobTitle={card.title}
          providers={providers}
          current={{ provider: card.provider, model: card.model, feel: card.feel, cap: card.cap }}
          also={also}
          onDone={() => setOpen(false)}
        />
      )}
    </ConnectionCard>
  );
}
