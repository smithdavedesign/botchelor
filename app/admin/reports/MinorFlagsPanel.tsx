"use client";

import { useEffect, useState } from "react";
import type { MinorFlag, MinorFlagList } from "@/lib/minor-flags";
import { okJson } from "@/lib/ok-json";

/**
 * People who said they're under 18, and where they said it (lib/minor-flags.ts): their companion chats, dates they step
 * into and After Dark are closed to them, and kept.
 * Confirm deletes the account and all its data; Clear lifts the flag. A plan that still renews is cancelled and refunded
 * first (the route answers 409 until the admin says it is). Newest first, with how many wait in all, and those past a few
 * a day from one address folded under them. For a signed-in admin account (lib/admin-auth.ts).
 */
export default function MinorFlagsPanel() {
  const [queue, setQueue] = useState<MinorFlagList | null>(null);
  const [folded, setFolded] = useState<MinorFlagList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  async function load() {
    setError(null);
    try {
      const body = await fetch("/api/admin/minor-flags").then(okJson);
      if (body) {
        setQueue(body);
        setFolded(body.folded);
      } else setError("Not authorized.");
    } catch {
      setError("Network error.");
    }
  }
  useEffect(() => {
    void load();
  }, []);

  async function decide(f: MinorFlag, decision: "confirm" | "clear") {
    const userId = f.user_id;
    if (decision === "confirm" && !window.confirm("Delete this account and all its data? This can't be undone.")) return;
    // A plan that still renews: the processor keeps charging a deleted account. Cancelled and refunded first, on purpose.
    const plansCancelled =
      decision === "confirm" && f.renewing.length > 0
        ? window.confirm(`${renewingLine(f)} Have you cancelled it with the processor and refunded what was paid?`)
        : undefined;
    if (plansCancelled === false) return;
    setBusy(userId);
    try {
      const res = await fetch("/api/admin/minor-flags", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ user_id: userId, decision, ...(plansCancelled ? { plans_cancelled: true } : {}) }),
      });
      if (res.status === 409) setError(((await res.json().catch(() => null)) as { message?: string } | null)?.message ?? "A plan still renews: cancel and refund it first.");
      else if (!(await okJson(res))) setError("That didn't work.");
      await load();
    } finally {
      setBusy(null);
    }
  }

  const card = (f: MinorFlag) => (
    <article key={f.user_id} className="card">
      <p>
        <strong>{f.account ? "An account" : f.surface === "mcp_companion" ? "An agent" : "A visitor without an account"}</strong> · in {f.said_in} ·{" "}
        {new Date(f.declared_at).toLocaleString()} · {f.characters} character{f.characters === 1 ? "" : "s"}
      </p>
      <p className="small muted">
        <code>{f.user_id}</code>
      </p>
      {f.renewing.length > 0 && <p className="error small">{renewingLine(f)} Cancel it and refund what was paid first.</p>}
      <div className="consent-actions">
        <button type="button" className="small" disabled={busy === f.user_id} onClick={() => decide(f, "confirm")}>
          Confirm and delete
        </button>
        <button type="button" className="secondary small" disabled={busy === f.user_id} onClick={() => decide(f, "clear")}>
          Clear the flag
        </button>
      </div>
    </article>
  );

  return (
    <section className="card" data-minor-flags>
      <h2>Said they&apos;re under 18</h2>
      <p className="muted small">
        Someone said they&apos;re under 18. Companion chats, dates they step into and After Dark closed to them when they said it and stay closed; nothing is deleted yet.
        Confirm deletes the account (or agent) and all its data, as the privacy notice promises; Clear lifts the flag if it was wrong.
      </p>
      <button type="button" className="secondary small" onClick={load}>
        Refresh
      </button>
      {error && <p className="error">{error}</p>}
      {queue && queue.total === 0 && <p>Nothing waiting. 🎉</p>}
      {queue && <Newest of={queue} />}
      {queue?.flags.map(card)}
      {folded && folded.total > 0 && (
        <details className="ux-fold">
          <summary>{folded.total} more from addresses that had already sent a few that day</summary>
          <p className="small muted">Usually a script, now and then a person on a busy network who was misread. They&apos;re closed the same, and nobody was told.</p>
          <Newest of={folded} />
          {folded.flags.map(card)}
        </details>
      )}
    </section>
  );
}

/** "The newest 200 of 340 waiting.", once the list is cut. */
function Newest({ of: { flags, total } }: { of: MinorFlagList }) {
  if (total <= flags.length) return null;

  return (
    <p className="small muted">
      The newest {flags.length} of {total} waiting.
    </p>
  );
}

/** "Still renews: Companion Plan (stripe sub_…)." */
function renewingLine(f: MinorFlag): string {
  return `Still renews: ${f.renewing.map((p) => `${p.what} (${p.provider}${p.subscription_id ? ` ${p.subscription_id}` : ""})`).join(", ")}.`;
}
